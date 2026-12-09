// Ontology: actionTypes.setExplorationRoot
// Ontology: actionTypes.expandNode
// Ontology: actionTypes.stepBackExploration
import { describe, expect, it } from "vitest";
import {
  emptySession,
  expandNode,
  MAX_HISTORY,
  setExplorationRoot,
  stepBackExploration,
  type ExplorationContext,
  type ExplorationSession,
} from "./exploration";

const EXPLORING: ExplorationContext = { view: "triples", triplesMode: "explore" };
const anything = (): boolean => true;
const nothing = (): boolean => false;

function rooted(rootId: string): ExplorationSession {
  const outcome = setExplorationRoot(emptySession(), EXPLORING, rootId, anything);
  if (!outcome.ok) {
    throw new Error(outcome.reason);
  }
  return outcome.session;
}

describe("setExplorationRoot", () => {
  it("REQ-015 setExplorationRoot: sets the root, clears expansions and remembers the previous state", () => {
    const first = rooted("a");
    const expanded = expandNode(first, EXPLORING, "b", anything);
    if (!expanded.ok) {
      throw new Error(expanded.reason);
    }
    const outcome = setExplorationRoot(expanded.session, EXPLORING, "c", anything);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.session.current).toEqual({ rootId: "c", expandedIds: [], revealedGroupIds: [] });
      expect(outcome.session.history.at(-1)).toEqual(expanded.session.current);
    }
  });

  it("REQ-015 setExplorationRoot: rejects when the triples view is not exploring", () => {
    expect(setExplorationRoot(emptySession(), { view: "triples", triplesMode: "all" }, "a", anything)).toEqual({
      ok: false,
      reason: "notExploring",
    });
    expect(setExplorationRoot(emptySession(), { view: "schema", triplesMode: "explore" }, "a", anything)).toEqual({
      ok: false,
      reason: "notExploring",
    });
  });

  it("REQ-015 setExplorationRoot: rejects an element that cannot be explored", () => {
    expect(setExplorationRoot(emptySession(), EXPLORING, "_:literal:x", nothing)).toEqual({
      ok: false,
      reason: "notExplorable",
    });
  });

  it("leaves the session alone when the root is already the bare root", () => {
    const session = rooted("a");
    const outcome = setExplorationRoot(session, EXPLORING, "a", anything);
    expect(outcome.ok && outcome.session).toBe(session);
  });
});

describe("expandNode", () => {
  it("REQ-015 expandNode: adds the node to the expanded ones and remembers the previous state", () => {
    const session = rooted("a");
    const outcome = expandNode(session, EXPLORING, "b", anything);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.session.current.expandedIds).toEqual(["b"]);
      expect(outcome.session.history.at(-1)).toEqual(session.current);
    }
  });

  it("REQ-015 expandNode: reveals a collapsed +N group", () => {
    const outcome = expandNode(rooted("a"), EXPLORING, "group:out|p|a", anything);
    expect(outcome.ok && outcome.session.current.revealedGroupIds).toEqual(["group:out|p|a"]);
  });

  it("REQ-015 expandNode: rejects when the triples view is not exploring", () => {
    expect(expandNode(rooted("a"), { view: "triples", triplesMode: "all" }, "b", anything)).toEqual({
      ok: false,
      reason: "notExploring",
    });
  });

  it("REQ-015 expandNode: rejects a node that is not drawn", () => {
    expect(expandNode(rooted("a"), EXPLORING, "z", nothing)).toEqual({ ok: false, reason: "notDrawn" });
  });

  it("leaves the session alone when the node is the root, which is always expanded", () => {
    const session = rooted("a");
    const outcome = expandNode(session, EXPLORING, "a", anything);
    expect(outcome.ok && outcome.session).toBe(session);
  });

  it("leaves the session alone when the node is already expanded", () => {
    const once = expandNode(rooted("a"), EXPLORING, "b", anything);
    if (!once.ok) {
      throw new Error(once.reason);
    }
    const twice = expandNode(once.session, EXPLORING, "b", anything);
    expect(twice.ok && twice.session).toBe(once.session);
  });

  it(`keeps at most ${MAX_HISTORY} steps of history`, () => {
    let session = rooted("a");
    for (let i = 0; i < MAX_HISTORY + 5; i++) {
      const outcome = expandNode(session, EXPLORING, `n${i}`, anything);
      if (!outcome.ok) {
        throw new Error(outcome.reason);
      }
      session = outcome.session;
    }
    expect(session.history).toHaveLength(MAX_HISTORY);
  });
});

describe("stepBackExploration", () => {
  it("REQ-015 stepBackExploration: restores the previous root and expansions", () => {
    const first = rooted("a");
    const expanded = expandNode(first, EXPLORING, "b", anything);
    if (!expanded.ok) {
      throw new Error(expanded.reason);
    }
    const outcome = stepBackExploration(expanded.session);
    expect(outcome.ok && outcome.session.current).toEqual(first.current);
    expect(outcome.ok && outcome.session.history).toEqual(first.history);
  });

  it("REQ-015 stepBackExploration: rejects when there is no history", () => {
    expect(stepBackExploration(emptySession())).toEqual({ ok: false, reason: "noHistory" });
  });
});
