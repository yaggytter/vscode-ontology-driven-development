import * as vscode from "vscode";
import { stringify } from "yaml";
import { detectDocumentObjectOntology } from "./detectDocument";
import {
  agentToolsJson,
  buildAgentTools,
  buildContextSummary,
  buildStateDiagram,
  checkObjectOntology,
  type ObjectOntology,
  objectOntologyToTurtle,
} from "@yaggytter/object-ontology-core";

/**
 * Command implementations for Object Ontology documents. Every export opens
 * its result as a new *untitled* document rather than writing a file: the
 * user reviews it, then saves or copies it wherever their agent setup needs
 * it. Nothing is ever sent anywhere — the extension makes no network calls.
 */

async function targetDocument(uri: vscode.Uri | undefined): Promise<vscode.TextDocument | undefined> {
  const document = uri ? await vscode.workspace.openTextDocument(uri) : vscode.window.activeTextEditor?.document;
  if (!document || !detectDocumentObjectOntology(document)) {
    void vscode.window.showWarningMessage(vscode.l10n.t("Open an Object Ontology file (*.oont.yaml) first."));
    return undefined;
  }
  return document;
}

/** The ontology to export, or undefined when it has errors: the same rule as `oont export` (REQ-043). */
async function loadOntology(uri: vscode.Uri | undefined): Promise<ObjectOntology | undefined> {
  const document = await targetDocument(uri);
  if (!document) {
    return undefined;
  }
  const parsed = checkObjectOntology(document.getText());
  const errorCount = parsed.diagnostics.filter((d) => d.severity === "error").length;
  if (!parsed.ontology || errorCount > 0) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("Nothing was exported because the ontology has errors ({0}). Fix them first; the Problems panel lists them.", String(errorCount)),
    );
    return undefined;
  }
  return parsed.ontology;
}

async function showUntitled(language: string, content: string, message: string): Promise<void> {
  const document = await vscode.workspace.openTextDocument({ language, content });
  await vscode.window.showTextDocument(document, vscode.ViewColumn.Beside);
  void vscode.window.showInformationMessage(message);
}

// Ontology: actionTypes.exportOntology (REQ-040, REQ-043, REQ-009)
export async function exportAgentTools(uri?: vscode.Uri): Promise<void> {
  const ontology = await loadOntology(uri);
  if (!ontology) {
    return;
  }
  const tools = buildAgentTools(ontology);
  if (tools.tools.length === 0) {
    void vscode.window.showInformationMessage(
      ontology.actionTypes.length === 0
        ? vscode.l10n.t("This ontology declares no action types to export.")
        : vscode.l10n.t("This ontology has no action types that agents may call (see callers)."),
    );
    return;
  }
  await showUntitled(
    "json",
    agentToolsJson(ontology),
    vscode.l10n.t("Exported {0} action types as agent tool definitions (MCP / function-calling JSON Schema).", String(tools.tools.length)),
  );
}

// Ontology: actionTypes.exportOntology (REQ-041, REQ-043)
export async function exportContextSummary(uri?: vscode.Uri): Promise<void> {
  const ontology = await loadOntology(uri);
  if (!ontology) {
    return;
  }
  await showUntitled(
    "markdown",
    buildContextSummary(ontology),
    vscode.l10n.t("Exported an LLM context summary. Paste it into a system prompt, project knowledge or CLAUDE.md."),
  );
}

// Ontology: actionTypes.exportOntology (REQ-042, REQ-043)
export async function exportTurtle(uri?: vscode.Uri): Promise<void> {
  const ontology = await loadOntology(uri);
  if (!ontology) {
    return;
  }
  await showUntitled(
    "turtle",
    await objectOntologyToTurtle(ontology),
    vscode.l10n.t("Exported the ontology as Turtle (OWL + oont: vocabulary)."),
  );
}

// Ontology: actionTypes.exportOntology (REQ-082, REQ-043)
export async function exportStateDiagram(uri?: vscode.Uri): Promise<void> {
  const ontology = await loadOntology(uri);
  if (!ontology) {
    return;
  }
  const diagram = buildStateDiagram(ontology);
  if (diagram === "") {
    void vscode.window.showInformationMessage(vscode.l10n.t("There is nothing to draw: no action type says with allowedFrom in which states it can run."));
    return;
  }
  await showUntitled("plaintext", diagram, vscode.l10n.t("Exported a state diagram as Mermaid text. Paste it into a mermaid code block in Markdown."));
}

// Ontology: actionTypes.convertForEditing (REQ-023)
export async function convertToYaml(uri?: vscode.Uri): Promise<void> {
  const document = await targetDocument(uri);
  if (!document) {
    return;
  }
  if (detectDocumentObjectOntology(document) === "yaml") {
    void vscode.window.showInformationMessage(vscode.l10n.t("This file is already YAML."));
    return;
  }
  let data: unknown;
  try {
    data = JSON.parse(document.getText());
  } catch (error) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("Could not convert: {0}", error instanceof Error ? error.message : String(error)),
    );
    return;
  }
  await showUntitled(
    "yaml",
    stringify(data, { lineWidth: 0 }),
    vscode.l10n.t("Converted to YAML in a new untitled file. Save it as *.oont.yaml to edit it from the diagram."),
  );
}
