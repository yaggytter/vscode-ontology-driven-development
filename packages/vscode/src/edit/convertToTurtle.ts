import * as vscode from "vscode";
import { detectFormatFromLanguageId, parseOntology } from "../rdf/parse";
import { serializeToTurtle, turtleObstacle, type TurtleObstacle } from "./turtleObstacle";

function obstacleMessage(obstacle: TurtleObstacle): string {
  switch (obstacle) {
    case "namedGraph":
      return vscode.l10n.t("This file was not converted: it has a named graph, which Turtle cannot express.");
    case "formula":
      return vscode.l10n.t("This file was not converted: it has a rule, a formula or a variable, which Turtle cannot express.");
    case "subject":
      return vscode.l10n.t("This file was not converted: it has a literal as a subject, which Turtle cannot express.");
    case "predicate":
      return vscode.l10n.t("This file was not converted: it has a predicate that is not an IRI, which Turtle cannot express.");
  }
}

/**
 * Converts the active document (any other Semantic Web format) to Turtle and opens the
 * result as a new untitled document, so the user can continue editing (and
 * get diagram write-back) there. Never touches the original file — v1 keeps
 * write-back scoped to Turtle only (see DevPlan.md §2), so this is the
 * documented path for bringing a view-only format into the editable one.
 */
// Ontology: actionTypes.convertForEditing (REQ-023)
export async function convertActiveDocumentToTurtle(): Promise<void> {
  const document = vscode.window.activeTextEditor?.document;
  if (!document) {
    void vscode.window.showWarningMessage(vscode.l10n.t("Open an ontology file first."));
    return;
  }

  const format = detectFormatFromLanguageId(document.languageId);
  if (!format || format === "turtle") {
    void vscode.window.showInformationMessage(vscode.l10n.t("This file is already Turtle."));
    return;
  }

  const baseIRI = document.uri.toString();
  const parsed = await parseOntology(document.getText(), format, baseIRI, { keepNonIriPredicates: true });
  if (parsed.errors.length > 0) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("Could not convert: {0}", parsed.errors[0].message),
    );
    return;
  }
  if (parsed.quads.length === 0) {
    void vscode.window.showWarningMessage(vscode.l10n.t("This file has no triples to convert."));
    return;
  }

  const obstacle = turtleObstacle(parsed.quads, format);
  if (obstacle) {
    void vscode.window.showErrorMessage(obstacleMessage(obstacle));
    return;
  }

  const turtle = await serializeToTurtle(parsed.quads, parsed.prefixes);
  if (turtle === undefined) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("This file was not converted: the result could not be read back as the same statements."),
    );
    return;
  }
  const converted = await vscode.workspace.openTextDocument({ language: "turtle", content: turtle });
  await vscode.window.showTextDocument(converted, vscode.ViewColumn.Beside);
  void vscode.window.showInformationMessage(
    vscode.l10n.t("Converted to Turtle in a new untitled file. Save it to keep editing and use the diagram."),
  );
}
