// Ontology: actionTypes.setExplorationRoot
// Ontology: actionTypes.expandNode
// Ontology: objectTypes.DiagramLayout
import cytoscape from "cytoscape";
import { describe, expect, it, vi } from "vitest";
import type { OntologyGraph } from "../../src/rdf/graphModel";
import type { DocumentLayout } from "../../src/preview/layoutStore";
import { drawExploration, type ExplorationDrawingDeps } from "./explorationDrawing";
import { buildExplorationIndex, exploreView } from "./exploreTriples";
import { savedLayoutKey } from "./layoutPersistence";

const EX = "http://ex/";

/** Two islands: b — a — c, and x — y, x — z; b — d hangs off the first. */
const EDGES = [
  ["a", "b"],
  ["a", "c"],
  ["b", "d"],
  ["x", "y"],
  ["x", "z"],
] as const;
const GRAPH: OntologyGraph = {
  nodes: ["a", "b", "c", "d", "x", "y", "z"].map((id) => ({
    id: `${EX}${id}`,
    kind: "individual" as const,
    label: id,
    isBlankNode: false,
  })),
  edges: EDGES.map(([source, target]) => ({
    id: `${source}-${target}`,
    source: `${EX}${source}`,
    target: `${EX}${target}`,
    predicate: `${EX}p`,
    predicateLabel: "p",
  })),
};
const INDEX = buildExplorationIndex(GRAPH, { showSchemaStatements: false, instancesOnly: false });

function deps(root: string, layout: DocumentLayout = {}, expanded: readonly string[] = []): ExplorationDrawingDeps {
  const view = exploreView(INDEX, { rootId: `${EX}${root}`, expandedIds: expanded.map((id) => `${EX}${id}`), revealedGroupIds: [] });
  return {
    getView: () => view,
    getGroupLabel: () => "+{0} {1}",
    getEditableIds: () => new Set(),
    getLayout: () => layout,
    fitReadable: vi.fn(),
    persistPositions: vi.fn(),
  };
}

function headless(): cytoscape.Core {
  return cytoscape({ headless: true, styleEnabled: true });
}

/** How many different places the drawn nodes occupy. */
function spotCount(cy: cytoscape.Core): number {
  return new Set(cy.nodes().map((n) => `${Math.round(n.position().x)},${Math.round(n.position().y)}`)).size;
}

function overlapCount(cy: cytoscape.Core): number {
  const nodes = cy.nodes().toArray();
  return nodes.flatMap((a, i) =>
    nodes.slice(i + 1).filter((b) => {
      const dx = Math.abs(a.position().x - b.position().x);
      const dy = Math.abs(a.position().y - b.position().y);
      return dx < (a.outerWidth() + b.outerWidth()) / 2 && dy < (a.outerHeight() + b.outerHeight()) / 2;
    }),
  ).length;
}

function savedAt(ids: readonly string[], position: cytoscape.Position): DocumentLayout {
  return Object.fromEntries(ids.map((id) => [savedLayoutKey("explore", `${EX}${id}`), position]));
}

describe("drawExploration", () => {
  it("REQ-015 setExplorationRoot: lays out from scratch when the new root shares nothing with the drawing", () => {
    const cy = headless();
    drawExploration(cy, true, deps("a"));
    const next = deps("x");

    const fromScratch = drawExploration(cy, false, next);

    expect(cy.nodes().map((n) => n.id()).sort()).toEqual([`${EX}x`, `${EX}y`, `${EX}z`]);
    expect(spotCount(cy)).toBe(3);
    expect(fromScratch).toBe(true);
    expect(next.persistPositions).toHaveBeenCalled();
  });

  it("REQ-015 setExplorationRoot: keeps shared nodes where they are", () => {
    const cy = headless();
    drawExploration(cy, true, deps("a"));
    const before = { ...cy.getElementById(`${EX}b`).position() };

    const fromScratch = drawExploration(cy, false, deps("b"));

    expect(fromScratch).toBe(false);
    expect(cy.getElementById(`${EX}b`).position()).toEqual(before);
    expect(spotCount(cy)).toBe(3);
  });

  it("REQ-015 expandNode: adds a card clear of the ones already drawn, which stay put", () => {
    const cy = headless();
    // c was dragged to where b's ring would put d.
    drawExploration(cy, true, deps("b"));
    const dOffset = cy.getElementById(`${EX}d`).position("y") - cy.getElementById(`${EX}b`).position("y");
    const layout = { ...savedAt(["a"], { x: 400, y: 0 }), ...savedAt(["b"], { x: 0, y: 0 }) };
    cy.elements().remove();
    drawExploration(cy, true, deps("a", { ...layout, ...savedAt(["c"], { x: 0, y: -Math.abs(dOffset) }) }));
    const before = new Map(cy.nodes().map((n) => [n.id(), { ...n.position() }]));

    drawExploration(cy, false, deps("a", layout, ["b"]));

    expect(cy.nodes()).toHaveLength(4);
    before.forEach((position, id) => expect(cy.getElementById(id).position()).toEqual(position));
    expect(overlapCount(cy)).toBe(0);
  });

  it("REQ-013 DiagramLayout: spreads out a saved drawing that collapsed onto one point", () => {
    const cy = headless();
    drawExploration(cy, true, deps("x", savedAt(["x", "y", "z"], { x: 0, y: 0 })));
    expect(spotCount(cy)).toBe(3);
  });

  it("REQ-013 DiagramLayout: does not restore a node onto one that is already drawn", () => {
    const cy = headless();
    drawExploration(cy, true, deps("a"));
    const taken = { ...cy.getElementById(`${EX}b`).position() };

    drawExploration(cy, false, deps("b", savedAt(["d"], taken)));

    expect(spotCount(cy)).toBe(3);
  });

  it("REQ-013 DiagramLayout: restores saved positions that differ", () => {
    const cy = headless();
    const layout = { ...savedAt(["x"], { x: 10, y: 20 }), ...savedAt(["y"], { x: 300, y: 40 }), ...savedAt(["z"], { x: -200, y: 5 }) };
    drawExploration(cy, true, deps("x", layout));
    expect(cy.getElementById(`${EX}y`).position()).toEqual({ x: 300, y: 40 });
    expect(cy.getElementById(`${EX}z`).position()).toEqual({ x: -200, y: 5 });
  });

  it("REQ-015 setExplorationRoot: keeps new cards off a neighbor restored from another drawing", () => {
    const fresh = headless();
    drawExploration(fresh, true, deps("x"));
    const firstRingSpot = { ...fresh.getElementById(`${EX}y`).position() };
    const cy = headless();
    drawExploration(cy, true, deps("a"));

    // z was saved (nearly) where the ring puts y, the one neighbor left to place.
    for (const offset of [0, 5]) {
      const zSaved = { x: firstRingSpot.x, y: firstRingSpot.y + offset };
      drawExploration(cy, false, deps("x", savedAt(["z"], zSaved)));
      expect(cy.getElementById(`${EX}z`).position()).toEqual(zSaved);
      expect(overlapCount(cy)).toBe(0);
      drawExploration(cy, false, deps("a"));
    }
  });

  it("REQ-013 DiagramLayout: re-places a saved node that would partly cover another card", () => {
    const cy = headless();
    const layout = { ...savedAt(["y"], { x: 300, y: 0 }), ...savedAt(["z"], { x: 310, y: 5 }) };
    drawExploration(cy, true, deps("x", layout));
    expect(cy.getElementById(`${EX}y`).position()).toEqual({ x: 300, y: 0 });
    expect(overlapCount(cy)).toBe(0);
  });
});
