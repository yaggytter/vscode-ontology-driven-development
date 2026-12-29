import * as assert from "node:assert";
import * as path from "node:path";
import * as vscode from "vscode";
import { parseObjectOntology } from "@yaggytter/object-ontology-core";
import { planAddObjectType, planAddProperty, planSetPropertyType } from "../objectOntology/edit/operations";

// Ontology: actionTypes.openPreview, actionTypes.convertForEditing, actionTypes.exportOntology

const EXTENSION_ID = "AkihiroYAGASAKI.ontology-driven-development";
const SAMPLES_DIR = path.join(__dirname, "..", "..", "..", "samples");

async function waitFor<T>(probe: () => T | undefined, timeoutMs = 5000): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = probe();
    if (value !== undefined) {
      return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return undefined;
}

async function applySplice(doc: vscode.TextDocument, plan: ReturnType<typeof planAddObjectType>): Promise<void> {
  assert.ok(plan.ok, plan.ok ? "" : plan.reason);
  if (!plan.ok) {
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, new vscode.Range(doc.positionAt(plan.splice.start), doc.positionAt(plan.splice.end)), plan.splice.newText);
  assert.ok(await vscode.workspace.applyEdit(edit), "VS Code should accept the edit");
}

/** A diagnostic links its code to the page that explains it. */
function codeOf(diagnostic: vscode.Diagnostic): unknown {
  return typeof diagnostic.code === "object" ? diagnostic.code.value : diagnostic.code;
}

suite("Ontology-Driven Development — Object Ontology", () => {
  suiteSetup(async () => {
    await vscode.extensions.getExtension(EXTENSION_ID)?.activate();
  });

  test("registers the Object Ontology commands", async () => {
    const commands = await vscode.commands.getCommands(true);
    for (const id of [
      "ontologyDrivenDevelopment.exportAgentTools",
      "ontologyDrivenDevelopment.exportContextSummary",
      "ontologyDrivenDevelopment.exportObjectOntologyTurtle",
      "ontologyDrivenDevelopment.exportStateDiagram",
      "ontologyDrivenDevelopment.convertObjectOntologyToYaml",
    ]) {
      assert.ok(commands.includes(id), `expected command ${id} to be registered`);
    }
  });

  test("keeps the yaml language id for *.oont.yaml files", async () => {
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(path.join(SAMPLES_DIR, "cafe-orders.oont.yaml")));
    assert.strictEqual(doc.languageId, "yaml");
  });

  test("opens the diagram preview for a sample", async () => {
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(path.join(SAMPLES_DIR, "cafe-orders.oont.yaml")));
    await vscode.window.showTextDocument(doc);
    await vscode.commands.executeCommand("ontologyDrivenDevelopment.openPreview");
  });

  test("provides an outline of object types, links and actions", async () => {
    const uri = vscode.Uri.file(path.join(SAMPLES_DIR, "cafe-orders.oont.yaml"));
    await vscode.workspace.openTextDocument(uri);
    const symbols = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>("vscode.executeDocumentSymbolProvider", uri);
    const names = (symbols ?? []).map((s) => s.name);
    for (const expected of ["MenuItem", "orderItems", "placeOrder"]) {
      assert.ok(names.includes(expected), `outline should include ${expected}; got ${names.join(", ")}`);
    }
  });

  test("reports broken references in the Problems panel", async () => {
    const doc = await vscode.workspace.openTextDocument({
      language: "yaml",
      content: "objectOntology: 1\nobjectTypes:\n  A: { primaryKey: missing, properties: { id: string } }\n",
    });
    const diagnostics = await waitFor(() => {
      const found = vscode.languages.getDiagnostics(doc.uri).filter((d) => d.source === "Object Ontology");
      return found.length > 0 ? found : undefined;
    });
    assert.ok(diagnostics, "expected Object Ontology diagnostics for an untitled document");
    assert.match(diagnostics![0].message, /primaryKey "missing"/);
    const { code } = diagnostics![0];
    assert.ok(typeof code === "object", "expected the code to link to its explanation");
    assert.strictEqual(code.value, "property-unknown");
    assert.match(code.target.toString(true), /\/reference\/diagnostics\.md#property-unknown$/);
  });

  test("reports requirement diagnostics with their code (P1)", async () => {
    const doc = await vscode.workspace.openTextDocument({
      language: "yaml",
      content:
        "objectOntology: 1\nrequirements:\n  REQ-001: Book a room\nobjectTypes:\n  A:\n    requirements: [REQ-001, REQ-010]\n    primaryKey: id\n    properties: { id: string }\n",
    });
    const diagnostics = await waitFor(() => {
      const found = vscode.languages.getDiagnostics(doc.uri).filter((d) => codeOf(d) === "requirement-undefined");
      return found.length > 0 ? found : undefined;
    });
    assert.ok(diagnostics, "expected a requirement-undefined diagnostic");
    assert.match(diagnostics![0].message, /REQ-010/);
    assert.strictEqual(diagnostics![0].severity, vscode.DiagnosticSeverity.Error);
  });

  test("REQ-002 diagnoseDocument: shows info as Information, with its code", async () => {
    const doc = await vscode.workspace.openTextDocument({ language: "yaml", content: "objectOntology: 1\nname: 会議室予約\n" });
    const diagnostics = await waitFor(() => {
      const found = vscode.languages.getDiagnostics(doc.uri).filter((d) => codeOf(d) === "namespace-ambiguous");
      return found.length > 0 ? found : undefined;
    });
    assert.ok(diagnostics, "expected a namespace-ambiguous diagnostic");
    assert.strictEqual(diagnostics![0].severity, vscode.DiagnosticSeverity.Information);
  });

  test("diagram edits round-trip through real WorkspaceEdits", async () => {
    const doc = await vscode.workspace.openTextDocument({ language: "yaml", content: "objectOntology: 1\nname: Fleet\n" });
    await applySplice(doc, planAddObjectType(doc.getText(), "Truck", "A delivery truck."));
    const ns = parseObjectOntology(doc.getText()).ontology!.namespace;
    await applySplice(doc, planAddProperty(doc.getText(), `${ns}Truck`, "capacity", "integer"));
    await applySplice(doc, planSetPropertyType(doc.getText(), `${ns}Truck.capacity`, "double"));
    const parsed = parseObjectOntology(doc.getText());
    assert.deepStrictEqual(parsed.diagnostics, []);
    const truck = parsed.ontology!.objectTypes.find((t) => t.apiName === "Truck");
    assert.strictEqual(truck?.description, "A delivery truck.");
    assert.strictEqual(truck?.properties.find((p) => p.apiName === "capacity")?.type, "double");
  });

  test("REQ-023 convertForEditing: converts Object Ontology JSON to a new untitled YAML document", async () => {
    const doc = await vscode.workspace.openTextDocument({ language: "json", content: '{"objectOntology": 1, "name": "Converted JSON"}' });
    await vscode.commands.executeCommand("ontologyDrivenDevelopment.convertObjectOntologyToYaml", doc.uri);
    const converted = await waitFor(() =>
      vscode.workspace.textDocuments.find((d) => d.isUntitled && d.languageId === "yaml" && d.getText().includes("name: Converted JSON")),
    );
    assert.ok(converted, "expected an untitled YAML document");
  });

  test("REQ-023 convertForEditing: refuses Object Ontology JSON that does not parse", async () => {
    const doc = await vscode.workspace.openTextDocument({ language: "json", content: '{"objectOntology": 1, "name": "Broken JSON",' });
    const before = vscode.workspace.textDocuments.filter((d) => d.isUntitled && d.languageId === "yaml").length;
    await vscode.commands.executeCommand("ontologyDrivenDevelopment.convertObjectOntologyToYaml", doc.uri);
    assert.strictEqual(vscode.workspace.textDocuments.filter((d) => d.isUntitled && d.languageId === "yaml").length, before);
  });

  test("exports agent tools as an untitled JSON document", async () => {
    const uri = vscode.Uri.file(path.join(SAMPLES_DIR, "cafe-orders.oont.yaml"));
    await vscode.commands.executeCommand("ontologyDrivenDevelopment.exportAgentTools", uri);
    const exported = await waitFor(() =>
      vscode.workspace.textDocuments.find((d) => d.isUntitled && d.languageId === "json" && d.getText().includes('"tools"')),
    );
    assert.ok(exported, "expected an untitled JSON document with tool definitions");
    const tools = JSON.parse(exported!.getText()) as { tools: { name: string }[] };
    assert.deepStrictEqual(
      tools.tools.map((t) => t.name),
      ["placeOrder", "markServed", "restockIngredient"],
    );
  });

  const EXPORTS = ["exportAgentTools", "exportContextSummary", "exportObjectOntologyTurtle", "exportStateDiagram"];
  const EXPORTABLE =
    "objectOntology: 1\nname: Fleet\nobjectTypes:\n  Truck: { primaryKey: id, properties: { id: string, status: { type: string, enum: [idle, sold] } } }\nactionTypes:\n  sellTruck:\n    allowedFrom: { truck: { status: [idle] } }\n    parameters: { truck: { type: objectRef, objectType: Truck } }\n    rules: [{ op: modifyObject, objectType: Truck, object: truck, set: { status: sold } }]\n  addTruck:\n    parameters: { id: { type: string } }\n    rules:\n      - { op: createObject, objectType: Truck, set: { id: $id } }\n";

  async function untitledDocumentsAfterExport(command: string, content: string): Promise<number> {
    const source = await vscode.workspace.openTextDocument({ language: "yaml", content });
    await vscode.window.showTextDocument(source);
    const before = new Set(vscode.workspace.textDocuments);
    await vscode.commands.executeCommand(`ontologyDrivenDevelopment.${command}`);
    return vscode.workspace.textDocuments.filter((d) => d.isUntitled && !before.has(d)).length;
  }

  test("REQ-082 exportOntology: opens no document when no action type has allowedFrom", async () => {
    assert.strictEqual(await untitledDocumentsAfterExport("exportStateDiagram", EXPORTABLE.replace("    allowedFrom: { truck: { status: [idle] } }\n", "")), 0);
  });

  test("REQ-082, REQ-043 exportOntology: opens the same state diagram as the CLI", async () => {
    await untitledDocumentsAfterExport("exportStateDiagram", EXPORTABLE);
    assert.strictEqual(vscode.window.activeTextEditor?.document.getText(), "stateDiagram-v2\n  %% Truck.status\n  idle --> sold: sellTruck\n  %% Not drawn (sets no state): addTruck\n  %% No action leaves: sold\n");
  });

  for (const command of EXPORTS) {
    test(`REQ-043 exportOntology: ${command} opens nothing when the ontology has errors`, async () => {
      assert.strictEqual(await untitledDocumentsAfterExport(command, EXPORTABLE.replace("objectType: Truck, set", "objectType: Trukc, set")), 0);
    });

    test(`REQ-043 exportOntology: ${command} opens nothing when an example does not fit the expressions`, async () => {
      const action = "  weigh:\n    parameters: { kg: { type: integer } }\n    validations: [{ id: light, description: Light., expr: kg < 4 }]\n    examples: [{ name: Four, input: { kg: 4 }, expect: accepted }]\n";
      const content = `${EXPORTABLE.replace("objectOntology: 1\n", "objectOntology: 1\nexprLanguage: cel\n").replace("actionTypes:\n", `actionTypes:\n${action}`)}`;
      assert.ok(content.includes("exprLanguage: cel") && content.includes("weigh:"));
      assert.strictEqual(await untitledDocumentsAfterExport(command, content), 0);
    });

    test(`REQ-043 exportOntology: ${command} opens nothing when the YAML has a syntax error`, async () => {
      assert.strictEqual(await untitledDocumentsAfterExport(command, `${EXPORTABLE}name: Twice\n`), 0);
    });

    test(`REQ-043 exportOntology: ${command} still exports when there are only warnings`, async () => {
      assert.strictEqual(await untitledDocumentsAfterExport(command, `${EXPORTABLE}requirements:\n  REQ-001: Not referenced\n`), 1);
    });
  }
});
