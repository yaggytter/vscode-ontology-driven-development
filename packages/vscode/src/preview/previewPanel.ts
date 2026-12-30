import * as vscode from "vscode";
import * as path from "node:path";
import { randomBytes } from "node:crypto";
import { buildPositionIndex } from "../rdf/positionIndex";
import { getDocumentLayout, mergeDocumentLayout } from "./layoutStore";
import type {
  DocumentKindName,
  HostToWebviewMessage,
  LayoutNamespace,
  UiStrings,
  ViewMode,
  WebviewToHostMessage,
} from "../shared/messages";
import { isEditableLanguage } from "../util/languages";
import { documentSlice, loadDocumentModel, resolveDocumentKind } from "./documentModel";
import { handleObjectOntologyEdit, isObjectOntologyEditMessage } from "./objectOntologyEditHandlers";
import { locateObjectOntologyElement } from "./objectOntologyLocate";
import {
  handleAddClass,
  handleAddProperty,
  handleAddRelation,
  handleDeleteDeclaration,
  handleEditComment,
  handleEditLabel,
  handleUpdatePropertyType,
} from "./editHandlers";
import { handleRunSparql } from "./sparqlHandler";
import { sparqlSampleQueries } from "./sparqlSamples";

interface PanelState {
  /** The elements that the schema view starts from; empty when it draws everything. */
  sliceStarts: string[];
  panel: vscode.WebviewPanel;
  document: vscode.TextDocument;
  disposables: vscode.Disposable[];
  debounceTimer?: ReturnType<typeof setTimeout>;
  algorithm: "fcose" | "dagre";
  defaultViewMode: ViewMode;
}

/** Namespaces saved node positions by view mode — see WebviewToHostNodeMoved. */
function layoutKey(viewMode: LayoutNamespace, nodeId: string): string {
  return `${viewMode}:${nodeId}`;
}

const panels = new Map<string, PanelState>();

export function uiStrings(kind: DocumentKindName): UiStrings {
  const base: UiStrings = {
    loading: vscode.l10n.t("Loading diagram..."),
    parseError: vscode.l10n.t("This file has a syntax error — showing only what could be read."),
    readOnlyBanner: vscode.l10n.t("This format is view-only in the diagram."),
    convertToTurtle: vscode.l10n.t("Convert to Turtle to edit"),
    layoutSelectLabel: vscode.l10n.t("Layout:"),
    emptyGraph: vscode.l10n.t("No classes, properties, or individuals found yet."),
    schemaViewLabel: vscode.l10n.t("Schema"),
    triplesViewLabel: vscode.l10n.t("Triples"),
    schemaEmptyBanner: vscode.l10n.t(
      "This document has no classes to show as a schema diagram — showing the raw triples instead.",
    ),
    unattachedPropertiesBanner: vscode.l10n.t(
      "Unattached properties (not shown in the schema diagram): {0}",
    ),
    entitiesLabel: vscode.l10n.t("Entities"),
    relationsLabel: vscode.l10n.t("Relations"),
    propertiesLabel: vscode.l10n.t("Properties"),
    requirementsLabel: vscode.l10n.t("Requirements"),
    instancesLabel: vscode.l10n.t("{0} instances"),
    unattachedHeading: vscode.l10n.t("Unattached properties"),
    revealInSource: vscode.l10n.t("Reveal in source"),
    nameFieldLabel: vscode.l10n.t("Name"),
    searchPlaceholder: vscode.l10n.t("Search entities, relations, properties..."),
    clearSearchLabel: vscode.l10n.t("Clear search"),
    noSearchResultsLabel: vscode.l10n.t("No matching ontology elements"),
    exportPngLabel: vscode.l10n.t("Export PNG"),
    inspectorEyebrowLabel: vscode.l10n.t("Ontology"),
    detailsLabel: vscode.l10n.t("Details"),
    showDetailsLabel: vscode.l10n.t("Show details"),
    closeDetailsLabel: vscode.l10n.t("Close details"),
    overviewLabel: vscode.l10n.t("Ontology overview"),
    graphControlsLabel: vscode.l10n.t("Graph controls"),
    zoomInLabel: vscode.l10n.t("Zoom in"),
    zoomOutLabel: vscode.l10n.t("Zoom out"),
    resetZoomLabel: vscode.l10n.t("Reset zoom to 100%"),
    fitViewLabel: vscode.l10n.t("Fit to view"),
    runLayoutLabel: vscode.l10n.t("Re-run layout"),
    inspectorEmptyTitle: vscode.l10n.t("Explore the ontology"),
    inspectorEmptyHint: vscode.l10n.t("Select a node to see its details."),
    legendTitle: vscode.l10n.t("Legend"),
    legendInferredHint: vscode.l10n.t("Dashed = inferred, not directly stated in the document."),
    legendColorHint: vscode.l10n.t(
      "Similar colors indicate entities that are close in the relationship graph; separated color families are disconnected groups.",
    ),
    connectionGroupLabel: vscode.l10n.t("Connection group {0}/{1} · {2} entities"),
    customColorLabel: vscode.l10n.t("Custom document color overrides the automatic family color."),
    legendClass: vscode.l10n.t("Class"),
    legendSkosConcept: vscode.l10n.t("SKOS Concept"),
    legendInferredEntity: vscode.l10n.t("Inferred (referenced but undeclared)"),
    legendRelation: vscode.l10n.t("Relation"),
    legendSubClassOf: vscode.l10n.t("Subclass of"),
    legendSkosBroader: vscode.l10n.t("Broader (SKOS)"),
    addClassLabel: vscode.l10n.t("+ Class"),
    connectLabel: vscode.l10n.t("Connect"),
    connectHintPickSource: vscode.l10n.t("Click the source node for the new relation (Esc to cancel)."),
    connectHintPickTarget: vscode.l10n.t("Now click the target node."),
    promptClassNameLabel: vscode.l10n.t("Class name"),
    promptRelationNameLabel: vscode.l10n.t("Relation name"),
    okLabel: vscode.l10n.t("OK"),
    cancelLabel: vscode.l10n.t("Cancel"),
    commentFieldLabel: vscode.l10n.t("Description"),
    commentFieldPlaceholder: vscode.l10n.t("Add a description..."),
    commentClearUnsupported: vscode.l10n.t("Clearing a description isn't supported yet — edit it directly in the text editor."),
    commentNotEditableHint: vscode.l10n.t("This description is not in a simple single-line form; edit it directly in the text editor."),
    addPropertyLabel: vscode.l10n.t("+ Property"),
    promptPropertyNameLabel: vscode.l10n.t("Property name"),
    propertyTypeLabel: vscode.l10n.t("Type"),
    propertyNotEditableHint: vscode.l10n.t(
      "This property is inferred from usage and has no declaration to edit — add one in the text editor.",
    ),
    deleteLabel: vscode.l10n.t("Delete"),
    sparqlToggleLabel: vscode.l10n.t("SPARQL"),
    sparqlPanelTitle: vscode.l10n.t("SPARQL query"),
    sparqlQueryPlaceholder: vscode.l10n.t("SELECT ?s WHERE { ?s ?p ?o } LIMIT 20"),
    sparqlRunLabel: vscode.l10n.t("Run"),
    sparqlRunningLabel: vscode.l10n.t("Running..."),
    sparqlClearLabel: vscode.l10n.t("Clear"),
    sparqlModeLabel: vscode.l10n.t("On match:"),
    sparqlModeHighlight: vscode.l10n.t("Highlight"),
    sparqlModeFilter: vscode.l10n.t("Filter"),
    sparqlModeOff: vscode.l10n.t("No graph effect"),
    sparqlAskResultTrue: vscode.l10n.t("Result: true"),
    sparqlAskResultFalse: vscode.l10n.t("Result: false"),
    sparqlResultCount: vscode.l10n.t("{0} rows"),
    sparqlNoResults: vscode.l10n.t("No results."),
    sparqlConstructHeading: vscode.l10n.t("Constructed triples"),
    sparqlSamplesLabel: vscode.l10n.t("Examples:"),
    sparqlSamplesPlaceholder: vscode.l10n.t("Pick an example query..."),
    triplesExploreLabel: vscode.l10n.t("Explore"),
    triplesAllLabel: vscode.l10n.t("All"),
    triplesModeLabel: vscode.l10n.t("How to draw the triples"),
    schemaStatementsLabel: vscode.l10n.t("Schema statements"),
    schemaStatementsHint: vscode.l10n.t("Also draw rdfs:domain, rdfs:range, rdfs:subClassOf and rdfs:subPropertyOf edges. The Schema view shows them as classes and relations."),
    explorationBackLabel: vscode.l10n.t("Back"),
    explorationChooseRootLabel: vscode.l10n.t("Choose start"),
    explorationStartTitle: vscode.l10n.t("Where do you want to start?"),
    explorationStartHint: vscode.l10n.t("Pick an element. The diagram shows it and what is one edge away. Click a node to expand it."),
    explorationFilterPlaceholder: vscode.l10n.t("Filter by name"),
    explorationSparqlMatchesLabel: vscode.l10n.t("SPARQL matches"),
    explorationCandidatesLabel: vscode.l10n.t("Most connected"),
    explorationNoCandidates: vscode.l10n.t("No elements match."),
    explorationNoInstances: vscode.l10n.t("This document has no example objects to explore. Choose All to see the format's definitions as triples."),
    explorationConnectionCount: vscode.l10n.t("{0} connections"),
    explorationConnectionsTitle: vscode.l10n.t("Connections"),
    explorationSelectHint: vscode.l10n.t("Select a node to see its types, values and connections."),
    explorationExpandLabel: vscode.l10n.t("Expand (+{0})"),
    explorationMakeRootLabel: vscode.l10n.t("Start from here"),
    explorationTypesLabel: vscode.l10n.t("Types"),
    explorationValuesLabel: vscode.l10n.t("Values"),
    explorationOutgoingLabel: vscode.l10n.t("Points to"),
    explorationIncomingLabel: vscode.l10n.t("Pointed at by"),
    explorationGroupLabel: vscode.l10n.t("+{0} more: {1}"),
    explorationShowMoreLabel: vscode.l10n.t("Show {0} more"),
    explorationStatus: vscode.l10n.t("{0} of {1} elements"),
    triplesLargeGraphBanner: vscode.l10n.t(
      "This document draws {0} nodes as raw triples. The Schema view shows the same ontology as classes and relations.",
    ),
    switchToSchemaLabel: vscode.l10n.t("Switch to Schema view"),
    legendObjectType: vscode.l10n.t("Object type"),
    legendInterface: vscode.l10n.t("Interface"),
    legendLinkType: vscode.l10n.t("Link type"),
    legendImplements: vscode.l10n.t("Implements"),
    legendExtends: vscode.l10n.t("Extends"),
    actionsToggleLabel: vscode.l10n.t("Actions"),
    actionsPanelTitle: vscode.l10n.t("Action types"),
    actionsEmpty: vscode.l10n.t("This ontology declares no action types."),
    actionsHint: vscode.l10n.t(
      "Actions are the only declared ways to change data. An AI agent may call them as tools, except those whose callers leave agents out. Select one to highlight the object types it touches.",
    ),
    actionParametersLabel: vscode.l10n.t("Parameters"),
    actionRulesLabel: vscode.l10n.t("Effects"),
    actionValidationsLabel: vscode.l10n.t("Rejected unless"),
    actionSideEffectsLabel: vscode.l10n.t("Side effects"),
    actionTriggerLabel: vscode.l10n.t("Trigger"),
    actionCallersLabel: vscode.l10n.t("Callers"),
    actionNotAgentTool: vscode.l10n.t("Not exported as an agent tool"),
    actionActorLabel: vscode.l10n.t("the person who acts; filled by the server"),
    actionReversibleLabel: vscode.l10n.t("Undo"),
    actionReversibleYes: vscode.l10n.t("Can be undone"),
    actionReversibleNo: vscode.l10n.t("Cannot be undone by any action"),
    actionApprovalLabel: vscode.l10n.t("Approval"),
    actionApprovalRequester: vscode.l10n.t("The person who asks confirms first"),
    actionApprovalReviewer: vscode.l10n.t("Another person approves first"),
    actionExamplesLabel: vscode.l10n.t("Examples"),
    actionExampleAccepted: vscode.l10n.t("accepted"),
    actionExampleRejected: vscode.l10n.t("rejected by"),
    actionRequiredLabel: vscode.l10n.t("required"),
    generatedLabel: vscode.l10n.t("generated"),
    generatedHint: vscode.l10n.t("The system makes this value when the object is created."),
    actionAllowedFromLabel: vscode.l10n.t("Allowed from"),
    renamedFromLabel: vscode.l10n.t("Earlier name"),
    actionExportToolsLabel: vscode.l10n.t("Export as agent tools"),
    sliceStartLabel: vscode.l10n.t("Show only what belongs to it"),
    sliceExpandLabel: vscode.l10n.t("Also show what belongs to it"),
    sliceAllLabel: vscode.l10n.t("Show all"),
    sliceTitle: vscode.l10n.t("Only what belongs to {0}"),
    slicePartialHint: vscode.l10n.t("Shown only in part, to say who the other side is. It cannot be edited here."),
    sliceEmpty: vscode.l10n.t("No object type belongs to it."),
    areaMapLabel: vscode.l10n.t("Map"),
    areaMapTitle: vscode.l10n.t("Areas of {0}"),
    areaAutoLabel: vscode.l10n.t("{0} (auto)"),
    areaRestLabel: vscode.l10n.t("Others"),
    areaCounts: vscode.l10n.t("Types: {0} · Actions: {1}"),
    areaLinkCount: vscode.l10n.t("Number of links: {0}"),
    areaKindLabel: vscode.l10n.t("Area"),
    areaListLabel: vscode.l10n.t("Areas"),
    areaListHint: vscode.l10n.t("Types that the same actions touch are grouped automatically. An area has the name of the type that most of its actions touch."),
    areaActionsLabel: vscode.l10n.t("Actions of this area"),
    legendPartial: vscode.l10n.t("Shown only in part"),
    cardDoesLabel: vscode.l10n.t("What it does"),
    cardEffectsLabel: vscode.l10n.t("What changes"),
    cardExpressionsLabel: vscode.l10n.t("Expressions"),
    cardCreates: vscode.l10n.t("Creates {0}"),
    cardChanges: vscode.l10n.t("Changes {0}"),
    cardDeletes: vscode.l10n.t("Deletes {0}"),
    cardLinks: vscode.l10n.t("Links: {0}"),
    cardUnlinks: vscode.l10n.t("Unlinks: {0}"),
  };
  if (kind !== "objectOntology") {
    return base;
  }
  return {
    ...base,
    readOnlyBanner: vscode.l10n.t("Object Ontology JSON is view-only in the diagram."),
    convertToTurtle: vscode.l10n.t("Convert to YAML to edit"),
    emptyGraph: vscode.l10n.t("No object types found yet."),
    schemaEmptyBanner: vscode.l10n.t("This document has no object types yet — showing its raw RDF projection instead."),
    addClassLabel: vscode.l10n.t("+ Object type"),
    promptClassNameLabel: vscode.l10n.t("Object type name"),
    promptRelationNameLabel: vscode.l10n.t("Link name"),
    connectHintPickSource: vscode.l10n.t("Click the object type the new link starts from (Esc to cancel)."),
    entitiesLabel: vscode.l10n.t("Types"),
    relationsLabel: vscode.l10n.t("Links"),
    instancesLabel: vscode.l10n.t("{0} example objects"),
    triplesViewLabel: vscode.l10n.t("RDF"),
    propertyNotEditableHint: vscode.l10n.t("Edit this property directly in the text editor."),
  };
}

// Ontology: actionTypes.openPreview (REQ-010, REQ-005, NFR-001)
export async function openPreview(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument | undefined,
): Promise<void> {
  if (!document) {
    void vscode.window.showWarningMessage(vscode.l10n.t("Open an ontology file first."));
    return;
  }
  if (!resolveDocumentKind(document)) {
    void vscode.window.showWarningMessage(vscode.l10n.t("This file is not a recognized ontology format."));
    return;
  }

  const key = document.uri.toString();
  const existing = panels.get(key);
  if (existing) {
    existing.panel.reveal(vscode.ViewColumn.Beside);
    return;
  }

  const panel = vscode.window.createWebviewPanel(
    "ontologyDrivenDevelopment.preview",
    vscode.l10n.t("Diagram: {0}", path.basename(document.fileName)),
    vscode.ViewColumn.Beside,
    {
      enableScripts: true,
      retainContextWhenHidden: false,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "dist")],
    },
  );

  const config = vscode.workspace.getConfiguration("ontologyDrivenDevelopment");
  const state: PanelState = {
    panel,
    document,
    disposables: [],
    algorithm: config.get<"fcose" | "dagre">("preview.layout", "fcose"),
    sliceStarts: [],
    defaultViewMode: config.get<ViewMode>("preview.defaultView", "schema"),
  };
  panels.set(key, state);

  panel.webview.html = buildHtml(panel.webview, context.extensionUri);

  panel.onDidDispose(
    () => {
      state.disposables.forEach((d) => d.dispose());
      panels.delete(key);
    },
    null,
    state.disposables,
  );

  panel.webview.onDidReceiveMessage(
    (message: WebviewToHostMessage) => void handleWebviewMessage(context, state, message),
    null,
    state.disposables,
  );

  state.disposables.push(
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== key) {
        return;
      }
      // No echo-suppression flag here (deliberately — see handleEditLabel):
      // every change, including our own edits, refreshes the webview. The
      // webview's own `generation` guard (document.version, monotonic) is
      // what prevents a stale render, not a fragile "ignore the very next
      // event" flag that a concurrent edit could steal from under us.
      scheduleRefresh(state);
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      if (doc.uri.toString() === key) {
        panel.dispose();
      }
    }),
  );
}

async function handleWebviewMessage(
  context: vscode.ExtensionContext,
  state: PanelState,
  message: WebviewToHostMessage,
): Promise<void> {
  const kind = resolveDocumentKind(state.document)?.kind;
  if (kind === "objectOntology") {
    if (isObjectOntologyEditMessage(message)) {
      if (await handleObjectOntologyEdit(state.panel, state.document, message)) {
        await pushUpdate(state);
      }
      return;
    }
    if (message.type === "convertToTurtle") {
      await vscode.commands.executeCommand("ontologyDrivenDevelopment.convertObjectOntologyToYaml", state.document.uri);
      return;
    }
    if (message.type === "exportAgentTools") {
      await vscode.commands.executeCommand("ontologyDrivenDevelopment.exportAgentTools", state.document.uri);
      return;
    }
  }
  switch (message.type) {
    case "ready":
      await sendInit(context, state);
      return;
    case "nodeMoved": {
      await mergeDocumentLayout(context, state.document.uri, {
        [layoutKey(message.viewMode, message.nodeId)]: { x: message.x, y: message.y },
      });
      return;
    }
    case "layoutChanged": {
      await mergeDocumentLayout(context, state.document.uri, message.layout);
      return;
    }
    case "jumpToNode":
      await jumpToNode(state.document, message.nodeId);
      return;
    case "editLabel":
      if (await handleEditLabel(state.panel, state.document, message.requestId, message.nodeId, message.newLabel)) {
        await pushUpdate(state);
      }
      return;
    case "editComment":
      if (await handleEditComment(state.panel, state.document, message.requestId, message.subjectIri, message.newComment)) {
        await pushUpdate(state);
      }
      return;
    case "addClass":
      if (await handleAddClass(state.panel, state.document, message.requestId, message.name, message.description)) {
        await pushUpdate(state);
      }
      return;
    case "addRelation":
      if (
        await handleAddRelation(state.panel, state.document, message.requestId, message.sourceIri, message.targetIri, message.name)
      ) {
        await pushUpdate(state);
      }
      return;
    case "addProperty":
      if (
        await handleAddProperty(
          state.panel,
          state.document,
          message.requestId,
          message.entityIri,
          message.name,
          message.propertyType,
        )
      ) {
        await pushUpdate(state);
      }
      return;
    case "updatePropertyType":
      if (
        await handleUpdatePropertyType(state.panel, state.document, message.requestId, message.propertyIri, message.propertyType)
      ) {
        await pushUpdate(state);
      }
      return;
    case "deleteDeclaration":
      if (await handleDeleteDeclaration(state.panel, state.document, message.requestId, message.iri)) {
        await pushUpdate(state);
      }
      return;
    case "convertToTurtle":
      await vscode.commands.executeCommand("ontologyDrivenDevelopment.convertToTurtle");
      return;
    case "setLayoutAlgorithm":
      state.algorithm = message.algorithm;
      return;
    case "setSlice":
      state.sliceStarts = message.starts;
      await sendSlice(state);
      return;
    case "exportPng":
      await exportDiagramPng(state, message.dataUri);
      return;
    case "runSparql":
      await handleRunSparql(state.panel, state.document, message.requestId, message.query);
      return;
    case "exportAgentTools":
      return;
  }
}

async function exportDiagramPng(state: PanelState, dataUri: string): Promise<void> {
  const prefix = "base64,";
  const commaIndex = dataUri.indexOf(prefix);
  if (commaIndex === -1) {
    return;
  }
  const base64 = dataUri.slice(commaIndex + prefix.length);

  const defaultUri = vscode.Uri.file(`${state.document.uri.fsPath}.diagram.png`);
  const target = await vscode.window.showSaveDialog({ defaultUri, filters: { PNG: ["png"] } });
  if (!target) {
    return;
  }
  await vscode.workspace.fs.writeFile(target, Buffer.from(base64, "base64"));
  void vscode.window.showInformationMessage(vscode.l10n.t("Diagram exported to {0}.", target.fsPath));
}

async function sendInit(context: vscode.ExtensionContext, state: PanelState): Promise<void> {
  const model = await loadDocumentModel(state.document, state.sliceStarts);
  if (!model) {
    return;
  }
  const message: HostToWebviewMessage = {
    type: "init",
    generation: state.document.version,
    documentKind: model.kind.kind,
    graph: model.graph,
    schema: model.schema,
    actions: model.actions,
    slice: model.slice,
    areas: model.areas,
    layout: getDocumentLayout(context, state.document.uri),
    editableNodeIds: model.editableNodeIds,
    commentEditableNodeIds: model.commentEditableNodeIds,
    isEditableDocument: model.isEditableDocument,
    defaultLayoutAlgorithm: state.algorithm,
    defaultViewMode: state.defaultViewMode,
    strings: uiStrings(model.kind.kind),
    sparqlSamples: sparqlSampleQueries(model.kind.kind),
    parseErrorMessage: model.parseErrorMessage,
  };
  await state.panel.webview.postMessage(message);
}

function scheduleRefresh(state: PanelState): void {
  if (state.debounceTimer) {
    clearTimeout(state.debounceTimer);
  }
  const debounceMs = vscode.workspace
    .getConfiguration("ontologyDrivenDevelopment")
    .get<number>("preview.autoRefreshDebounceMs", 300);
  state.debounceTimer = setTimeout(() => void pushUpdate(state), debounceMs);
}

async function pushUpdate(state: PanelState): Promise<void> {
  const model = await loadDocumentModel(state.document, state.sliceStarts);
  if (!model) {
    return;
  }
  const message: HostToWebviewMessage = {
    type: "update",
    generation: state.document.version,
    graph: model.graph,
    schema: model.schema,
    actions: model.actions,
    slice: model.slice,
    areas: model.areas,
    editableNodeIds: model.editableNodeIds,
    commentEditableNodeIds: model.commentEditableNodeIds,
    parseErrorMessage: model.parseErrorMessage,
  };
  await state.panel.webview.postMessage(message);
}

// Ontology: actionTypes.setDiagramSlice, actionTypes.stepBackSlice, actionTypes.openArea (REQ-016, REQ-017)
async function sendSlice(state: PanelState): Promise<void> {
  const slice = documentSlice(state.document, state.sliceStarts);
  await state.panel.webview.postMessage({ type: "slice", slice } satisfies HostToWebviewMessage);
}

async function jumpToNode(document: vscode.TextDocument, nodeId: string): Promise<void> {
  let range: vscode.Range | undefined = locateObjectOntologyElement(document, nodeId);

  if (!range && isEditableLanguage(document.languageId)) {
    const index = buildPositionIndex(document.getText(), document.uri.toString());
    if (!index.degraded) {
      const match =
        index.statements.find((s) => s.subject.value === nodeId) ??
        index.statements.find((s) => s.object.value === nodeId);
      const span = match?.subject.value === nodeId ? match.subject.span : match?.object.span;
      if (span) {
        range = new vscode.Range(span.start.line, span.start.character, span.end.line, span.end.character);
      }
    }
  }

  if (!range) {
    const local = nodeId.split(/[/#]/).pop() ?? nodeId;
    const offset = document.getText().indexOf(local);
    if (offset >= 0) {
      const pos = document.positionAt(offset);
      range = new vscode.Range(pos, pos.translate(0, local.length));
    }
  }

  const editor = await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, preserveFocus: true });
  if (range) {
    editor.selection = new vscode.Selection(range.start, range.end);
    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }
}

function buildHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const nonce = randomBytes(16).toString("base64");
  const documentLanguage = vscode.env.language.toLowerCase().startsWith("ja") ? "ja" : "en";
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "dist", "webview.js"));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "dist", "style.css"));
  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
    `font-src ${webview.cspSource}`,
  ].join("; ");

  return `<!doctype html>
<html lang="${documentLanguage}">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<link rel="stylesheet" href="${styleUri}" />
<title>Ontology Diagram</title>
</head>
<body>
<div id="app"></div>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}
