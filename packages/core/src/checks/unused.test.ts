// Ontology: actionTypes.diagnoseDocument, actionTypes.checkTrace
import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "../parse";
import { checkTraceComments } from "../trace";

function found(text: string, fileExists?: (path: string) => boolean): string[] {
  return parseObjectOntology(text, { fileExists }).diagnostics.map((d) => `${d.severity} ${d.code}: ${d.message}`);
}

const HEAD = "objectOntology: 1\nname: Tasks\nobjectTypes:\n  Task: { primaryKey: id, properties: { id: string, status: { type: string, enum: [open, closed, lost] } } }\n";

function closing(set: string, parameters = "", rest = ""): string {
  return `${HEAD}actionTypes:\n  close:\n    parameters: { task: { type: objectRef, objectType: Task }${parameters} }\n    rules:\n      - { op: modifyObject, objectType: Task, object: task, set: { ${set} } }\n${rest}`;
}

describe("enum values that nothing reaches", () => {
  it("REQ-073 diagnoseDocument: lists them once per property, without the values of the examples", () => {
    expect(found(closing("status: closed"))).toEqual(["info enum-value-unreachable: No action sets Task.status to open or lost, and no example has them."]);
    expect(found(closing("status: closed", "", "objects:\n  Task:\n    - { id: T-1, status: open }\n"))).toEqual([
      "info enum-value-unreachable: No action sets Task.status to lost, and no example has it.",
    ]);
  });

  it("REQ-073 diagnoseDocument: counts every value a parameter can have", () => {
    expect(found(closing("status: $to", ", to: { type: string, enum: [open, closed, lost] }"))).toEqual([]);
    expect(found(closing("status: $to", ", to: { type: string }")).map((line) => line.split(":")[0])).toEqual(["info set-parameter-open"]);
  });

  it("REQ-073 diagnoseDocument: says nothing about a property that no action sets", () => {
    expect(found(HEAD)).toEqual([]);
  });

  it("REQ-073 diagnoseDocument: counts what a rule sets through an interface", () => {
    const text = closing("status: closed")
      .replace("objectTypes:", "interfaces:\n  Closable: { properties: { status: { type: string, enum: [open, closed, lost] } } }\nobjectTypes:")
      .replace("primaryKey: id,", "primaryKey: id, implements: [Closable],")
      .replace("objectType: Task, object: task", "objectType: Closable, object: task");
    expect(found(text)).toEqual(["info enum-value-unreachable: No action sets Task.status to open or lost, and no example has them."]);
  });
});

it("REQ-073 diagnoseDocument: tells of an action without rules and of validations without an expression", () => {
  expect(found(`${HEAD}actionTypes:\n  look: { sideEffects: [Nothing changes.] }\n`)).toEqual(["info action-no-rules: look has no rules, so the ontology does not say what it changes."]);
  const text = closing("id: x").replace("    rules:", "    validations:\n      - Only open tasks.\n      - { description: Not lost., expr: task.status != 'lost' }\n      - { description: By its owner. }\n    rules:");
  expect(found(text)).toEqual(["info validation-no-expr: 2 of the 3 validations of close have no expr."]);
});

describe("what could not be read", () => {
  const codes = (text: string) => parseObjectOntology(text).diagnostics.map((d) => d.code);
  const reopening = (rule: string) => `${closing("status: closed")}  reopen:\n    parameters: { task: { type: objectRef, objectType: Task } }\n    rules:\n      - ${rule}\n`;

  it.each([
    ["{ op: modifyObjekt, objectType: Task, object: task, set: { status: open } }", "field-value-invalid"],
    ["{ op: modifyObject, objectType: Task, object: task, set: { status: [open] } }", "shape-invalid"],
    ["{ op: modifyObject, objectType: Tasks, object: task, set: { status: open } }", "reference-unknown"],
    ["{ op: modifyObject, object: task, set: { status: open } }", "field-missing"],
  ])("REQ-073 diagnoseDocument: a rule with an error may reach any value: %s", (rule, code) => {
    expect(codes(reopening(rule))).toEqual([code]);
  });

  it("REQ-073 diagnoseDocument: an expression of the wrong shape is not a missing one", () => {
    expect(codes(closing("id: x").replace("    rules:", "    validations:\n      - { description: Open., expr: [a] }\n    rules:"))).toEqual(["shape-invalid"]);
  });
});

describe("the source of a requirement", () => {
  const text = (source: string) => `${HEAD.replace("primaryKey: id,", "requirements: [REQ-001], primaryKey: id,")}requirements:\n  REQ-001: { title: Tasks, source: "${source}" }\n`;

  it("REQ-073 diagnoseDocument: looks for the file, without the part after #", () => {
    const asked: string[] = [];
    const exists = (path: string) => asked.push(path) > 1;
    expect(found(text("docs/a.md#req-1"), exists)).toEqual(['info requirement-source-missing: The file "docs/a.md" does not exist next to this ontology.']);
    expect(found(text("docs/a.md"), exists)).toEqual([]);
    expect(asked).toEqual(["docs/a.md", "docs/a.md"]);
  });

  it.each(["https://example.com/a.md", "mailto:a@example.com", "/etc/a.md", "//server/share/a.md", "\\\\\\\\server\\\\share", "#req-1"])("REQ-073, NFR-001 diagnoseDocument: does not look for %s", (source) => {
    expect(
      found(text(source), () => {
        throw new Error("asked");
      }),
    ).toEqual([]);
  });

  it("REQ-073 diagnoseDocument: looks for nothing when nobody can tell, as for an untitled document", () => {
    expect(found(text("docs/a.md"))).toEqual([]);
  });
});

describe("comments in the middle of a line", () => {
  const { ontology } = parseObjectOntology(closing("status: closed"));
  const problems = (line: string) => checkTraceComments([ontology!], [{ path: "a.js", text: `\n${line}\n` }]);

  it.each(["function f(){} // Ontology: actionTypes.close", "f(); /* Ontology: actionTypes.noSuch */", "x = 1  # Ontology: objectTypes.Task (REQ-001)", `f();${" ".repeat(60)}//   Ontology: actionTypes.close`, "f(); /** Ontology: actionTypes.close */"])("REQ-052 checkTrace: tells that it ignores %s", (line) => {
    expect(problems(line)).toEqual([
      {
        severity: "info",
        kind: "ignoredComment",
        element: line.includes("noSuch") ? "actionTypes.noSuch" : line.includes("Task") ? "objectTypes.Task" : "actionTypes.close",
        path: "a.js",
        line: 2,
        message: "This Ontology: comment is ignored. Put it at the start of its own line.",
      },
    ]);
  });

  it.each(['const a = "// Ontology: actionTypes.close";', "write `// Ontology: actionTypes.close`", "f(); // Ontology: see the guide", "// Ontology: actionTypes.close"])("REQ-052 checkTrace: says nothing about %s", (line) => {
    expect(problems(line)).toEqual([]);
  });
});
