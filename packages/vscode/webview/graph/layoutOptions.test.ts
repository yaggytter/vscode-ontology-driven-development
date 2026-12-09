import { describe, expect, it } from "vitest";
import type cytoscape from "cytoscape";
import { cardEdgeLength, graphLayoutOptions } from "./layoutOptions";

// Ontology: actionTypes.changeDiagramView

describe("graphLayoutOptions", () => {
  it("gives card nodes enough room for relationship labels", () => {
    const options = graphLayoutOptions("fcose") as unknown as Record<string, unknown>;
    expect(options.fit).toBe(false);
    expect(options.idealEdgeLength).toBeGreaterThanOrEqual(140);
    expect(options.nodeSeparation).toBeGreaterThanOrEqual(70);
  });

  it("keeps hierarchical layouts spacious too", () => {
    const options = graphLayoutOptions("dagre", true) as unknown as Record<string, unknown>;
    expect(options.animate).toBe(true);
    expect(options.rankSep).toBeGreaterThanOrEqual(110);
    expect(options.nodeSep).toBeGreaterThanOrEqual(80);
  });

  it("lengthens edges between big cards so they do not overlap", () => {
    const node = (w: number, h: number) => ({ width: () => w, height: () => h });
    const edge = { source: () => node(300, 120), target: () => node(100, 200) } as unknown as cytoscape.EdgeSingular;
    expect(cardEdgeLength(edge)).toBe(90 + 150 + 100);
    const options = graphLayoutOptions("fcose", false, true) as unknown as Record<string, unknown>;
    expect(options.idealEdgeLength).toBe(cardEdgeLength);
  });
});
