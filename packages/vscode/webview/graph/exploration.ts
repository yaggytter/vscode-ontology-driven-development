import type { TriplesMode, ViewMode } from "../../src/shared/messages";

/**
 * Where the triples view's exploration stands: the root it started from, the
 * nodes the user expanded since, and the collapsed "+N" groups they opened.
 * An empty `rootId` means no root has been chosen yet.
 */
export interface ExplorationState {
  rootId?: string;
  expandedIds: readonly string[];
  revealedGroupIds: readonly string[];
}

/** The current state plus the earlier ones "Back" can return to (oldest first). */
export interface ExplorationSession {
  current: ExplorationState;
  history: readonly ExplorationState[];
}

/** The parts of the preview an exploration step depends on. */
export interface ExplorationContext {
  view: ViewMode;
  triplesMode: TriplesMode;
}

export type ExplorationRejection = "notExploring" | "notExplorable" | "notDrawn" | "noHistory";

export type ExplorationOutcome =
  | { ok: true; session: ExplorationSession }
  | { ok: false; reason: ExplorationRejection };

/** Enough to walk back through a long exploration without growing forever. */
export const MAX_HISTORY = 50;

/** Ids of collapsed "+N" groups start with this, so expanding one reveals it. */
export const GROUP_ID_PREFIX = "group:";

export function emptyExploration(): ExplorationState {
  return { expandedIds: [], revealedGroupIds: [] };
}

export function emptySession(): ExplorationSession {
  return { current: emptyExploration(), history: [] };
}

function isExploring(context: ExplorationContext): boolean {
  return context.view === "triples" && context.triplesMode === "explore";
}

function advance(session: ExplorationSession, next: ExplorationState): ExplorationSession {
  const history = [...session.history, session.current].slice(-MAX_HISTORY);
  return { current: next, history };
}

/**
 * Starts the exploration again from `rootId`: draws the root and what is one
 * edge away from it, and forgets earlier expansions. The previous state goes
 * onto the history so "Back" can return to it.
 */
// Ontology: actionTypes.setExplorationRoot (REQ-015, NFR-003)
export function setExplorationRoot(
  session: ExplorationSession,
  context: ExplorationContext,
  rootId: string,
  isExplorable: (id: string) => boolean,
): ExplorationOutcome {
  if (!isExploring(context)) {
    return { ok: false, reason: "notExploring" };
  }
  if (!isExplorable(rootId)) {
    return { ok: false, reason: "notExplorable" };
  }
  const { current } = session;
  if (current.rootId === rootId && current.expandedIds.length === 0 && current.revealedGroupIds.length === 0) {
    return { ok: true, session };
  }
  return { ok: true, session: advance(session, { rootId, expandedIds: [], revealedGroupIds: [] }) };
}

/**
 * Adds what is one edge away from a drawn node, or opens a collapsed "+N"
 * group when `nodeId` is a group's id.
 */
// Ontology: actionTypes.expandNode (REQ-015, REQ-013, NFR-003)
export function expandNode(
  session: ExplorationSession,
  context: ExplorationContext,
  nodeId: string,
  isDrawn: (id: string) => boolean,
): ExplorationOutcome {
  if (!isExploring(context)) {
    return { ok: false, reason: "notExploring" };
  }
  if (!isDrawn(nodeId)) {
    return { ok: false, reason: "notDrawn" };
  }
  const { current } = session;
  const isGroup = nodeId.startsWith(GROUP_ID_PREFIX);
  const already = isGroup ? current.revealedGroupIds : current.expandedIds;
  // The root always shows its neighbors; expanding it again would only add a
  // step that Back undoes without changing anything.
  if (already.includes(nodeId) || nodeId === current.rootId) {
    return { ok: true, session };
  }
  const next: ExplorationState = isGroup
    ? { ...current, revealedGroupIds: [...current.revealedGroupIds, nodeId] }
    : { ...current, expandedIds: [...current.expandedIds, nodeId] };
  return { ok: true, session: advance(session, next) };
}

/** Undoes the last root change or expansion. */
// Ontology: actionTypes.stepBackExploration (REQ-015, NFR-003)
export function stepBackExploration(session: ExplorationSession): ExplorationOutcome {
  const previous = session.history.at(-1);
  if (!previous) {
    return { ok: false, reason: "noHistory" };
  }
  return { ok: true, session: { current: previous, history: session.history.slice(0, -1) } };
}
