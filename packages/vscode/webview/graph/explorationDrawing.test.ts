// Ontology: actionTypes.setExplorationRoot
// Ontology: objectTypes.DiagramLayout
import cytoscape from "cytoscape";
import fcose from "cytoscape-fcose";
import { describe, expect, it, vi } from "vitest";
import type { OntologyGraph } from "../../src/rdf/graphModel";
import type { DocumentLayout } from "../../src/preview/layoutStore";
import { drawExploration, type ExplorationDrawingDeps } from "./explorationDrawing";
import { buildExplorationIndex, exploreView } from "./exploreTriples";
import { savedLayoutKey } from "./layoutPersistence";

cytoscape.use(fcose);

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

function deps(root: string, layout: DocumentLayout = {}): ExplorationDrawingDeps {
  const view = exploreView(INDEX, { rootId: `${EX}${root}`, expandedIds: [], revealedGroupIds: [] });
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
});
