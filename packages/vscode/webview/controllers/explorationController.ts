import type { TriplesMode, UiStrings, ViewMode } from "../../src/shared/messages";
import type { OntologyGraph } from "../../src/rdf/graphModel";
import {
  buildExplorationIndex,
  explorationCandidates,
  exploreView,
  neighborGroups,
  type ExplorationIndex,
  type ExploredView,
} from "../graph/exploreTriples";
import {
  emptySession,
  expandNode,
  GROUP_ID_PREFIX,
  setExplorationRoot,
  stepBackExploration,
  type ExplorationOutcome,
  type ExplorationSession,
} from "../graph/exploration";
import { renderConnections, renderExplorationStart } from "../panels/exploration";

/** How many roots the start list offers before the filter narrows it. */
const MAX_CANDIDATES = 40;

/** What survives a hidden webview tab: see WebviewState in main.ts. */
export interface ExplorationSnapshot {
  triplesMode: TriplesMode;
  showSchemaStatements: boolean;
  session: ExplorationSession;
}

export interface ExplorationElements {
  modeGroup: HTMLElement;
  exploreButton: HTMLButtonElement;
  allButton: HTMLButtonElement;
  backButton: HTMLButtonElement;
  startButton: HTMLButtonElement;
  schemaToggle: HTMLLabelElement;
  schemaCheckbox: HTMLInputElement;
  schemaLabel: HTMLElement;
  startOverlay: HTMLElement;
  connections: HTMLElement;
}

export interface ExplorationControllerDeps {
  elements: ExplorationElements;
  /** The view actually on screen (the schema view can fall back to triples). */
  getRenderedView: () => ViewMode | undefined;
  getSparqlMatchIris: () => readonly string[];
  /** The drawing mode or the schema-statements switch changed: redraw the triples view from scratch. */
  onModeChange: () => void;
  /** The exploration moved (root, expansion, back): patch the drawing. */
  onExplorationChange: () => void;
  onRevealInSource: (id: string) => void;
  /** Whether the Inspector, which holds the connections list, is open. */
  isListVisible: () => boolean;
  /** Puts keyboard focus on the diagram, where Enter and Backspace keep exploring. */
  focusCanvas: () => void;
}

export interface ExplorationController {
  install: (strings: UiStrings) => void;
  /** Re-indexes when the document's graph changes. */
  setGraph: (graph: OntologyGraph, isObjectOntology: boolean) => void;
  isExploring: () => boolean;
  /** How many elements the exploration could draw in this document. */
  explorableCount: () => number;
  view: () => ExploredView;
  select: (id: string | undefined) => void;
  /** The node whose connections the side list shows. */
  selectedId: () => string | undefined;
  pickRoot: (id: string) => void;
  /**
   * A toolbar search hit while exploring: roots the first of `ids` that can be
   * explored, or else opens the start list filtered by `label`.
   */
  rootFromSearch: (ids: readonly string[], label: string) => void;
  expand: (id: string) => void;
  back: () => void;
  /** Closes the start list opened over a drawing; true when there was one to close. */
  closeStart: () => boolean;
  /** Shows or hides the toolbar controls, the start list and the connections list. */
  refreshChrome: () => void;
  snapshot: () => ExplorationSnapshot;
  restore: (snapshot: ExplorationSnapshot) => void;
}

/**
 * Owns the triples view's exploration (REQ-015): the drawing mode, the
 * schema-statements switch, the exploration session with its history, and
 * the start list and connections list. main.ts only draws what `view()`
 * returns, the same way the SPARQL and actions controllers keep their state.
 */
export function createExplorationController(deps: ExplorationControllerDeps): ExplorationController {
  const el = deps.elements;
  let strings: UiStrings | undefined;
  let triplesMode: TriplesMode = "explore";
  let showSchemaStatements = false;
  let session: ExplorationSession = emptySession();
  let graph: OntologyGraph = { nodes: [], edges: [] };
  let isObjectOntology = false;
  let index: ExplorationIndex = buildExplorationIndex(graph, { showSchemaStatements, instancesOnly: false });
  let currentView: ExploredView = { nodes: [], edges: [], groups: [] };
  let selectedId: string | undefined;
  let query = "";
  /** The start list opened over a drawing; it changes nothing until a root is picked. */
  let startOpen = false;

  const context = () => ({ view: deps.getRenderedView() ?? "schema", triplesMode });
  const isExploring = (): boolean => deps.getRenderedView() === "triples" && triplesMode === "explore";

  const reindex = (): void => {
    index = buildExplorationIndex(graph, { showSchemaStatements, instancesOnly: isObjectOntology });
    currentView = exploreView(index, session.current);
  };

  const apply = (outcome: ExplorationOutcome): void => {
    if (!outcome.ok || outcome.session === session) {
      return;
    }
    session = outcome.session;
    currentView = exploreView(index, session.current);
    if (selectedId && !currentView.nodes.some((n) => n.id === selectedId)) {
      selectedId = undefined;
    }
    deps.onExplorationChange();
    refreshChrome();
  };

  /**
   * The list is rebuilt after each step, which drops the focused button. Put
   * focus on the selected node's heading so a keyboard user carries on from
   * the list instead of the top of the page (NFR-003). Focusing the list while
   * the Inspector is closed would scroll the whole panel to its off-screen
   * position, so the diagram takes focus instead.
   */
  const focusList = (): void => {
    if (!deps.isListVisible()) {
      deps.focusCanvas();
      return;
    }
    el.connections.querySelector<HTMLElement>(".exploration-title")?.focus();
  };

  const pickRoot = (id: string): void => {
    selectedId = id;
    startOpen = false;
    apply(setExplorationRoot(session, context(), id, (candidate) => index.nodes.has(candidate)));
    refreshChrome();
  };

  // Ontology: actionTypes.setExplorationRoot (REQ-015)
  const rootFromSearch = (ids: readonly string[], label: string): void => {
    const target = ids.find((id) => index.nodes.has(id));
    if (target) {
      pickRoot(target);
      return;
    }
    query = label;
    startOpen = true;
    refreshChrome();
  };

  /** Picking a root from a list keeps focus in the connections list. */
  const pickRootFromList = (id: string): void => {
    pickRoot(id);
    focusList();
  };

  const expand = (id: string): void => {
    // A node with nothing behind it has nothing to add: skip, so clicking it
    // to read its connections leaves no empty step for Back.
    const node = currentView.nodes.find((n) => n.id === id);
    if (node && node.hiddenNeighborCount === 0) {
      return;
    }
    const drawn = (candidate: string): boolean =>
      currentView.nodes.some((n) => n.id === candidate) || currentView.groups.some((g) => g.id === candidate);
    apply(expandNode(session, context(), id, drawn));
  };

  /** Expanding from the connections list also selects the node, so its list follows. */
  const expandFromList = (id: string): void => {
    if (!id.startsWith(GROUP_ID_PREFIX)) {
      selectedId = id;
    }
    expand(id);
    renderSide();
    focusList();
  };

  const renderStart = (): void => {
    if (!strings) {
      return;
    }
    const sparqlMatches = deps
      .getSparqlMatchIris()
      .filter((iri) => index.nodes.has(iri))
      .map((iri) => ({ id: iri, label: index.nodes.get(iri)!.label }));
    renderExplorationStart(
      el.startOverlay,
      strings,
      {
        query,
        candidates: explorationCandidates(index, query, MAX_CANDIDATES),
        sparqlMatches,
        hasNoInstances: isObjectOntology && index.nodes.size === 0,
      },
      {
        onQuery: (next) => {
          query = next;
          renderStart();
        },
        onPickRoot: pickRootFromList,
      },
    );
  };

  const renderSide = (): void => {
    if (!strings) {
      return;
    }
    const node = currentView.nodes.find((n) => n.id === selectedId);
    renderConnections(
      el.connections,
      strings,
      node,
      node ? neighborGroups(index, node.id) : [],
      { onPickRoot: pickRootFromList, onExpand: expandFromList, onRevealInSource: deps.onRevealInSource },
      {
        neighbor: (id) => currentView.nodes.find((n) => n.id === id),
        collapsedCount: (id) => currentView.groups.find((g) => g.id === id)?.count ?? 0,
      },
    );
  };

  function refreshChrome(): void {
    const inTriples = deps.getRenderedView() === "triples";
    const exploring = isExploring();
    el.modeGroup.hidden = !inTriples;
    el.exploreButton.setAttribute("aria-pressed", String(triplesMode === "explore"));
    el.allButton.setAttribute("aria-pressed", String(triplesMode === "all"));
    el.backButton.hidden = !exploring;
    el.backButton.disabled = session.history.length === 0;
    el.startButton.hidden = !exploring || currentView.nodes.length === 0;
    el.startButton.setAttribute("aria-pressed", String(startOpen));
    el.schemaToggle.hidden = !exploring;
    el.schemaCheckbox.checked = showSchemaStatements;
    const showStart = exploring && (startOpen || currentView.nodes.length === 0);
    const wasHidden = el.startOverlay.hidden;
    el.startOverlay.hidden = !showStart;
    el.connections.hidden = !exploring;
    if (showStart) {
      renderStart();
      if (wasHidden) {
        el.startOverlay.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
      }
    }
    if (exploring) {
      renderSide();
    }
  }

  // Ontology: actionTypes.changeDiagramView (REQ-010, REQ-015)
  const setMode = (mode: TriplesMode): void => {
    if (mode === triplesMode) {
      return;
    }
    triplesMode = mode;
    selectedId = undefined;
    startOpen = false;
    deps.onModeChange();
    refreshChrome();
  };

  el.exploreButton.addEventListener("click", () => setMode("explore"));
  el.allButton.addEventListener("click", () => setMode("all"));
  el.backButton.addEventListener("click", () => apply(stepBackExploration(session)));
  el.startButton.addEventListener("click", () => {
    startOpen = !startOpen;
    refreshChrome();
  });
  // Ontology: actionTypes.changeDiagramView (REQ-010, REQ-015)
  el.schemaCheckbox.addEventListener("change", () => {
    showSchemaStatements = el.schemaCheckbox.checked;
    reindex();
    deps.onModeChange();
    refreshChrome();
  });

  return {
    install: (next) => {
      strings = next;
      el.modeGroup.setAttribute("aria-label", next.triplesModeLabel);
      el.exploreButton.textContent = next.triplesExploreLabel;
      el.allButton.textContent = next.triplesAllLabel;
      el.backButton.textContent = `← ${next.explorationBackLabel}`;
      el.backButton.setAttribute("aria-label", next.explorationBackLabel);
      el.startButton.textContent = next.explorationChooseRootLabel;
      el.schemaLabel.textContent = next.schemaStatementsLabel;
      el.schemaToggle.title = next.schemaStatementsHint;
      el.schemaCheckbox.setAttribute("aria-label", `${next.schemaStatementsLabel} — ${next.schemaStatementsHint}`);
      // A fresh install drops the old start list, including its filter input.
      el.startOverlay.replaceChildren();
    },
    setGraph: (nextGraph, nextIsObjectOntology) => {
      graph = nextGraph;
      isObjectOntology = nextIsObjectOntology;
      reindex();
    },
    isExploring,
    explorableCount: () => index.nodes.size,
    view: () => currentView,
    select: (id) => {
      selectedId = id;
      if (isExploring()) {
        renderSide();
      }
    },
    selectedId: () => selectedId,
    pickRoot,
    rootFromSearch,
    expand,
    back: () => apply(stepBackExploration(session)),
    closeStart: () => {
      if (!startOpen) {
        return false;
      }
      startOpen = false;
      refreshChrome();
      return true;
    },
    refreshChrome,
    snapshot: () => ({ triplesMode, showSchemaStatements, session }),
    restore: (snapshot) => {
      triplesMode = snapshot.triplesMode;
      showSchemaStatements = snapshot.showSchemaStatements;
      session = snapshot.session;
      reindex();
    },
  };
}
