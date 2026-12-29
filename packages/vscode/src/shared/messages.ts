import type { OntologyGraph } from "../rdf/graphModel";
import type { PropertyType, SchemaModel } from "../rdf/schemaModel";
import type { DocumentLayout } from "../preview/layoutStore";
import type { SparqlResult } from "../sparql/resultModel";
import type { ActionView } from "../objectOntology/actionView";
import type { DiagramArea } from "../objectOntology/diagramAreas";
import type { DiagramSlice } from "../objectOntology/diagramSlice";

/** Which reader produced the model: RDF serializations, or an Object Ontology (`*.oont.yaml`). */
export type DocumentKindName = "rdf" | "objectOntology";

export type ViewMode = "schema" | "triples";
/** How the triples view draws: explore from one root, or every triple at once. */
export type TriplesMode = "explore" | "all";
/**
 * Saved node positions are kept apart per drawing: the schema view, the
 * triples view's "all" drawing, and its exploration. Each has unrelated
 * layouts, so sharing one would relocate nodes across them. An ontology with a
 * map also keeps the map with its areas, and the slices, apart from the whole.
 */
export type LayoutNamespace = ViewMode | "explore" | "area" | "slice";

/**
 * A ready-to-run example query offered by the SPARQL panel's picker. Built
 * host-side (see src/preview/sparqlSamples.ts) so its name/description can be
 * localized; `query` is language-neutral SPARQL.
 */
export interface SparqlSample {
  id: string;
  name: string;
  description: string;
  query: string;
}

/**
 * Wire protocol between the extension host (src/preview/previewPanel.ts)
 * and the webview UI (webview/main.ts). Type-only on both sides so it costs
 * nothing at runtime in either bundle — each esbuild target tree-shakes the
 * `import type` away.
 */

export interface UiStrings {
  loading: string;
  parseError: string;
  readOnlyBanner: string;
  convertToTurtle: string;
  layoutSelectLabel: string;
  emptyGraph: string;
  schemaViewLabel: string;
  triplesViewLabel: string;
  schemaEmptyBanner: string;
  /** Template with a single `{0}` placeholder for the count, replaced client-side. */
  unattachedPropertiesBanner: string;
  entitiesLabel: string;
  relationsLabel: string;
  propertiesLabel: string;
  /** Heading for the requirements an Object Ontology element realizes. */
  requirementsLabel: string;
  /** Template with a single `{0}` placeholder for the count, replaced client-side. */
  instancesLabel: string;
  unattachedHeading: string;
  revealInSource: string;
  nameFieldLabel: string;
  searchPlaceholder: string;
  clearSearchLabel: string;
  noSearchResultsLabel: string;
  exportPngLabel: string;
  inspectorEyebrowLabel: string;
  detailsLabel: string;
  showDetailsLabel: string;
  closeDetailsLabel: string;
  overviewLabel: string;
  graphControlsLabel: string;
  zoomInLabel: string;
  zoomOutLabel: string;
  resetZoomLabel: string;
  fitViewLabel: string;
  runLayoutLabel: string;
  inspectorEmptyTitle: string;
  inspectorEmptyHint: string;
  legendTitle: string;
  legendInferredHint: string;
  legendColorHint: string;
  connectionGroupLabel: string;
  customColorLabel: string;
  legendClass: string;
  legendSkosConcept: string;
  legendInferredEntity: string;
  legendRelation: string;
  legendSubClassOf: string;
  legendSkosBroader: string;
  addClassLabel: string;
  connectLabel: string;
  connectHintPickSource: string;
  connectHintPickTarget: string;
  promptClassNameLabel: string;
  promptRelationNameLabel: string;
  okLabel: string;
  cancelLabel: string;
  commentFieldLabel: string;
  commentFieldPlaceholder: string;
  commentClearUnsupported: string;
  commentNotEditableHint: string;
  addPropertyLabel: string;
  promptPropertyNameLabel: string;
  propertyTypeLabel: string;
  propertyNotEditableHint: string;
  /** Tooltip/aria-label for the small delete button next to a declared property row or a declared relation's Inspector panel. */
  deleteLabel: string;
  // --- SPARQL panel ---
  sparqlToggleLabel: string;
  sparqlPanelTitle: string;
  sparqlQueryPlaceholder: string;
  sparqlRunLabel: string;
  sparqlRunningLabel: string;
  sparqlClearLabel: string;
  sparqlModeLabel: string;
  sparqlModeHighlight: string;
  sparqlModeFilter: string;
  sparqlModeOff: string;
  sparqlAskResultTrue: string;
  sparqlAskResultFalse: string;
  /** Template with a single `{0}` placeholder for the row count. */
  sparqlResultCount: string;
  sparqlNoResults: string;
  sparqlConstructHeading: string;
  sparqlSamplesLabel: string;
  sparqlSamplesPlaceholder: string;
  // --- Triples view exploration (REQ-015) ---
  triplesExploreLabel: string;
  triplesAllLabel: string;
  triplesModeLabel: string;
  schemaStatementsLabel: string;
  schemaStatementsHint: string;
  explorationBackLabel: string;
  explorationChooseRootLabel: string;
  explorationStartTitle: string;
  explorationStartHint: string;
  explorationFilterPlaceholder: string;
  explorationSparqlMatchesLabel: string;
  explorationCandidatesLabel: string;
  explorationNoCandidates: string;
  explorationNoInstances: string;
  explorationConnectionCount: string;
  explorationConnectionsTitle: string;
  explorationSelectHint: string;
  explorationExpandLabel: string;
  explorationMakeRootLabel: string;
  explorationTypesLabel: string;
  explorationValuesLabel: string;
  explorationOutgoingLabel: string;
  explorationIncomingLabel: string;
  explorationGroupLabel: string;
  explorationShowMoreLabel: string;
  explorationStatus: string;
  /** Template with `{0}` for the node count; suggests the schema view for large graphs. */
  triplesLargeGraphBanner: string;
  switchToSchemaLabel: string;
  // --- Object Ontology ---
  legendObjectType: string;
  legendInterface: string;
  legendLinkType: string;
  legendImplements: string;
  legendExtends: string;
  actionsToggleLabel: string;
  actionsPanelTitle: string;
  actionsEmpty: string;
  actionsHint: string;
  actionParametersLabel: string;
  actionRulesLabel: string;
  actionValidationsLabel: string;
  actionSideEffectsLabel: string;
  actionTriggerLabel: string;
  actionCallersLabel: string;
  /** Shown when the callers of an action do not include agents. */
  actionNotAgentTool: string;
  actionActorLabel: string;
  actionReversibleLabel: string;
  actionReversibleYes: string;
  actionReversibleNo: string;
  actionApprovalLabel: string;
  actionApprovalRequester: string;
  actionApprovalReviewer: string;
  actionExamplesLabel: string;
  actionExampleAccepted: string;
  actionExampleRejected: string;
  actionRequiredLabel: string;
  actionAllowedFromLabel: string;
  /** Badge of a property whose value the system makes. */
  generatedLabel: string;
  generatedHint: string;
  /** Before the name an element had until it was renamed. */
  renamedFromLabel: string;
  actionExportToolsLabel: string;
  // --- Only what belongs to an element (REQ-016) ---
  sliceStartLabel: string;
  sliceExpandLabel: string;
  sliceAllLabel: string;
  /** Template with `{0}` for the names of the starts. */
  sliceTitle: string;
  slicePartialHint: string;
  sliceEmpty: string;
  // --- The map of a large ontology (REQ-017) ---
  areaMapLabel: string;
  /** Templates with `{0}` for a name. */
  areaMapTitle: string;
  areaAutoLabel: string;
  areaRestLabel: string;
  /** Template with `{0}` types and `{1}` actions. */
  areaCounts: string;
  areaLinkCount: string;
  areaKindLabel: string;
  areaListLabel: string;
  areaListHint: string;
  areaActionsLabel: string;
  legendPartial: string;
  cardDoesLabel: string;
  cardEffectsLabel: string;
  cardExpressionsLabel: string;
  /** Templates with `{0}` for the type or link. */
  cardCreates: string;
  cardChanges: string;
  cardDeletes: string;
  cardLinks: string;
  cardUnlinks: string;
}

export interface HostToWebviewInit {
  type: "init";
  generation: number;
  documentKind: DocumentKindName;
  graph: OntologyGraph;
  schema: SchemaModel;
  /** Action types (Object Ontology documents only; empty for RDF). */
  actions: ActionView[];
  slice?: DiagramSlice;
  areas?: DiagramArea[];
  layout: DocumentLayout;
  editableNodeIds: string[];
  /** Subset of entities whose rdfs:comment is a simple single-line form the Inspector's comment field can safely overwrite. */
  commentEditableNodeIds: string[];
  isEditableDocument: boolean;
  defaultLayoutAlgorithm: "fcose" | "dagre";
  defaultViewMode: ViewMode;
  strings: UiStrings;
  /** Ready-to-run example queries for the SPARQL panel's picker. */
  sparqlSamples: SparqlSample[];
  parseErrorMessage?: string;
}

export interface HostToWebviewUpdate {
  type: "update";
  generation: number;
  graph: OntologyGraph;
  schema: SchemaModel;
  actions: ActionView[];
  slice?: DiagramSlice;
  areas?: DiagramArea[];
  editableNodeIds: string[];
  commentEditableNodeIds: string[];
  parseErrorMessage?: string;
}

export interface HostToWebviewEditResult {
  type: "editResult";
  requestId: string;
  ok: boolean;
  message?: string;
  /** Set on a successful addClass/addRelation — the newly minted entity/relation IRI. */
  newIri?: string;
}

/**
 * Reply to a {@link WebviewToHostRunSparql}. On success carries the
 * normalized result (for the text table) plus the resources the query matched
 * and their types, from which the webview decides what to light up (see
 * webview/graph/sparqlHighlight.ts — only the view knows which ids it drew).
 * On failure carries a user-facing `errorMessage`.
 */
export interface HostToWebviewSparqlResult {
  type: "sparqlResult";
  requestId: string;
  ok: boolean;
  result?: SparqlResult;
  /** Resources the query matched, for diagram highlight/filter. Empty for ASK. */
  highlightIris?: string[];
  /**
   * `rdf:type` IRIs per matched resource, used when the current view has no
   * node for the resource itself (an individual on a class-centric diagram).
   */
  highlightTypeFallback?: Record<string, string[]>;
  errorMessage?: string;
}

/** The reply to `setSlice`: what the schema view draws now. Without `slice`, everything. */
export interface HostToWebviewSlice {
  type: "slice";
  slice?: DiagramSlice;
}

export type HostToWebviewMessage =
  | HostToWebviewSlice
  | HostToWebviewInit
  | HostToWebviewUpdate
  | HostToWebviewEditResult
  | HostToWebviewSparqlResult;

export interface WebviewToHostReady {
  type: "ready";
}

export interface WebviewToHostNodeMoved {
  type: "nodeMoved";
  nodeId: string;
  x: number;
  y: number;
  /**
   * The schema and triples views share an id space for class/entity IRIs but
   * have unrelated layouts, so positions are stored per view mode (the host
   * namespaces its DocumentLayout keys by this field) — otherwise dragging a
   * node in one view silently relocates it in the other. The triples view's
   * exploration has its own namespace too (see LayoutNamespace).
   */
  viewMode: LayoutNamespace;
}

export interface WebviewToHostLayoutChanged {
  type: "layoutChanged";
  /** Namespaced positions for one completed schema/triples layout pass. */
  layout: DocumentLayout;
}

export interface WebviewToHostJumpToNode {
  type: "jumpToNode";
  nodeId: string;
}

export interface WebviewToHostEditLabel {
  type: "editLabel";
  requestId: string;
  nodeId: string;
  newLabel: string;
}

export interface WebviewToHostConvertToTurtle {
  type: "convertToTurtle";
}

export interface WebviewToHostSetLayoutAlgorithm {
  type: "setLayoutAlgorithm";
  algorithm: "fcose" | "dagre";
}

export interface WebviewToHostExportPng {
  type: "exportPng";
  /** A `cy.png({ output: "base64uri" })` result — the host can't render canvas itself. */
  dataUri: string;
}

export interface WebviewToHostEditComment {
  type: "editComment";
  requestId: string;
  subjectIri: string;
  newComment: string;
}

export interface WebviewToHostAddClass {
  type: "addClass";
  requestId: string;
  name: string;
  description?: string;
}

export interface WebviewToHostAddRelation {
  type: "addRelation";
  requestId: string;
  sourceIri: string;
  targetIri: string;
  name: string;
}

export interface WebviewToHostAddProperty {
  type: "addProperty";
  requestId: string;
  entityIri: string;
  name: string;
  propertyType: PropertyType;
}

export interface WebviewToHostUpdatePropertyType {
  type: "updatePropertyType";
  requestId: string;
  propertyIri: string;
  propertyType: PropertyType;
}

export interface WebviewToHostDeleteDeclaration {
  type: "deleteDeclaration";
  requestId: string;
  /** The property's or object-property relation's own IRI — its whole declaration is removed as one block. */
  iri: string;
}

/**
 * A SPARQL query the webview wants executed against the current document's
 * parsed quads. The host replies with a matching {@link HostToWebviewSparqlResult}
 * carrying the same `requestId`.
 */
export interface WebviewToHostRunSparql {
  type: "runSparql";
  requestId: string;
  query: string;
}

/** Asks the host to export the document's action types as agent tool definitions (Object Ontology only). */
export interface WebviewToHostExportAgentTools {
  type: "exportAgentTools";
}

/** Draw only what belongs to these elements, or everything when there are none. */
export interface WebviewToHostSetSlice {
  type: "setSlice";
  starts: string[];
}

export type WebviewToHostMessage =
  | WebviewToHostSetSlice
  | WebviewToHostReady
  | WebviewToHostNodeMoved
  | WebviewToHostLayoutChanged
  | WebviewToHostJumpToNode
  | WebviewToHostEditLabel
  | WebviewToHostConvertToTurtle
  | WebviewToHostSetLayoutAlgorithm
  | WebviewToHostExportPng
  | WebviewToHostEditComment
  | WebviewToHostAddClass
  | WebviewToHostAddRelation
  | WebviewToHostAddProperty
  | WebviewToHostUpdatePropertyType
  | WebviewToHostDeleteDeclaration
  | WebviewToHostRunSparql
  | WebviewToHostExportAgentTools;
