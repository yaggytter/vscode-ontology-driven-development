import * as vscode from "vscode";
import { setTranslator } from "./util/translate";
import { ALL_ONTOLOGY_LANGUAGES, EDITABLE_LANGUAGES } from "./util/languages";
import { detectDocumentObjectOntology } from "./objectOntology/detectDocument";

/**
 * `ontologyDrivenDevelopment.isObjectOntology` covers what a `resourceFilename` when-clause
 * cannot: an untitled YAML document (e.g. a freshly opened sample) whose first
 * key is `objectOntology`.
 */
let lastObjectOntologyContext: boolean | undefined;

function updateObjectOntologyContext(editor: vscode.TextEditor | undefined): void {
  const document = editor?.document;
  const isObjectOntology = document !== undefined && detectDocumentObjectOntology(document) !== undefined;
  if (isObjectOntology === lastObjectOntologyContext) {
    return;
  }
  lastObjectOntologyContext = isObjectOntology;
  void vscode.commands.executeCommand("setContext", "ontologyDrivenDevelopment.isObjectOntology", isObjectOntology);
}

export function activate(context: vscode.ExtensionContext): void {
  setTranslator((message, ...args) => vscode.l10n.t(message, ...args));
  // Drives the `editorLangId in ontologyDrivenDevelopment.viewableLanguages` / `...editableLanguages`
  // `when`-clause guards used by package.json (commands, menus, keybinding).
  void vscode.commands.executeCommand("setContext", "ontologyDrivenDevelopment.viewableLanguages", ALL_ONTOLOGY_LANGUAGES);
  void vscode.commands.executeCommand("setContext", "ontologyDrivenDevelopment.editableLanguages", EDITABLE_LANGUAGES);
  void vscode.commands.executeCommand(
    "setContext",
    "ontologyDrivenDevelopment.viewOnlyLanguages",
    ALL_ONTOLOGY_LANGUAGES.filter((id) => !(EDITABLE_LANGUAGES as readonly string[]).includes(id)),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("ontologyDrivenDevelopment.openPreview", async () => {
      const { openPreview } = await import("./preview/previewPanel");
      await openPreview(context, vscode.window.activeTextEditor?.document);
    }),
    vscode.commands.registerCommand("ontologyDrivenDevelopment.convertToTurtle", async () => {
      const { convertActiveDocumentToTurtle } = await import("./edit/convertToTurtle");
      await convertActiveDocumentToTurtle();
    }),
    vscode.commands.registerCommand("ontologyDrivenDevelopment.exportLayout", async () => {
      const { exportActiveLayout } = await import("./preview/layoutStore");
      await exportActiveLayout(context);
    }),
    vscode.commands.registerCommand("ontologyDrivenDevelopment.newSample", async () => {
      const { createSampleOntology } = await import("./util/samples");
      await createSampleOntology(context.extensionUri);
    }),
    vscode.commands.registerCommand("ontologyDrivenDevelopment.exportAgentTools", async (uri?: vscode.Uri) => {
      const { exportAgentTools } = await import("./objectOntology/commands");
      await exportAgentTools(uri instanceof vscode.Uri ? uri : undefined);
    }),
    vscode.commands.registerCommand("ontologyDrivenDevelopment.exportContextSummary", async (uri?: vscode.Uri) => {
      const { exportContextSummary } = await import("./objectOntology/commands");
      await exportContextSummary(uri instanceof vscode.Uri ? uri : undefined);
    }),
    vscode.commands.registerCommand("ontologyDrivenDevelopment.exportObjectOntologyTurtle", async (uri?: vscode.Uri) => {
      const { exportTurtle } = await import("./objectOntology/commands");
      await exportTurtle(uri instanceof vscode.Uri ? uri : undefined);
    }),
    vscode.commands.registerCommand("ontologyDrivenDevelopment.exportStateDiagram", async (uri?: vscode.Uri) => {
      const { exportStateDiagram } = await import("./objectOntology/commands");
      await exportStateDiagram(uri instanceof vscode.Uri ? uri : undefined);
    }),
    vscode.commands.registerCommand("ontologyDrivenDevelopment.convertObjectOntologyToYaml", async (uri?: vscode.Uri) => {
      const { convertToYaml } = await import("./objectOntology/commands");
      await convertToYaml(uri instanceof vscode.Uri ? uri : undefined);
    }),
    vscode.window.onDidChangeActiveTextEditor(updateObjectOntologyContext),
    vscode.workspace.onDidChangeTextDocument((e) => {
      // Only untitled documents can change kind by editing (the marker sniff);
      // a named file's kind is fixed by its file name.
      if (e.document.isUntitled && e.document === vscode.window.activeTextEditor?.document) {
        updateObjectOntologyContext(vscode.window.activeTextEditor);
      }
    }),
  );
  updateObjectOntologyContext(vscode.window.activeTextEditor);

  registerLanguageFeatures(context);
}

function registerLanguageFeatures(context: vscode.ExtensionContext): void {
  // Deferred to keep activation fast; modules are only imported when a
  // matching document is actually opened. See src/language/*.
  import("./language/register").then((mod) => mod.registerLanguageFeatures(context));
}

export function deactivate(): void {
  // No-op: all disposables are owned by context.subscriptions.
}
