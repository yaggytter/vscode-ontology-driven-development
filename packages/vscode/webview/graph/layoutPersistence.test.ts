import { describe, expect, it } from "vitest";
import { collectViewPositions, planSchemaLayout, positionsOverlap, restorationPlan, viewportBecameRenderable } from "./layoutPersistence";

// Ontology: actionTypes.changeDiagramView

describe("restorationPlan", () => {
  const cache = {
    "schema:A": { x: 10, y: 20 },
    "schema:B": { x: 30, y: 40 },
    "triples:A": { x: 100, y: 200 },
  };

  it("skips automatic layout when every node has a saved position", () => {
    expect(restorationPlan(["A", "B"], "schema", cache)).toEqual({
      positions: new Map([
        ["A", { x: 10, y: 20 }],
        ["B", { x: 30, y: 40 }],
      ]),
      needsAutomaticLayout: false,
    });
  });

  it("keeps known nodes but requests layout for newly added nodes", () => {
    const plan = restorationPlan(["A", "C"], "schema", cache);
    expect(plan.positions).toEqual(new Map([["A", { x: 10, y: 20 }]]));
    expect(plan.needsAutomaticLayout).toBe(true);
  });

  it("never mixes schema and triples positions", () => {
    expect(restorationPlan(["A"], "triples", cache).positions.get("A")).toEqual({ x: 100, y: 200 });
  });

  it("ignores non-finite saved coordinates instead of restoring nodes off-canvas", () => {
    const plan = restorationPlan(["A"], "schema", {
      "schema:A": { x: Number.NaN, y: 20 },
    });
    expect(plan.positions.size).toBe(0);
    expect(plan.needsAutomaticLayout).toBe(true);
  });
});

describe("viewportBecameRenderable", () => {
  it("requests recovery when a hidden webview receives a usable viewport", () => {
    expect(viewportBecameRenderable(true, 900, 600)).toBe(true);
  });

  it("does not repeatedly recover ordinary non-zero resizes", () => {
    expect(viewportBecameRenderable(false, 900, 600)).toBe(false);
  });

  it("waits while either viewport dimension is zero", () => {
    expect(viewportBecameRenderable(true, 900, 0)).toBe(false);
  });
});

describe("collectViewPositions", () => {
  it("namespaces a completed layout for bulk persistence", () => {
    expect(
      collectViewPositions(
        "schema",
        [
          { id: "A", position: { x: 1, y: 2 } },
          { id: "B", position: { x: 3, y: 4 } },
        ],
      ),
    ).toEqual({ "schema:A": { x: 1, y: 2 }, "schema:B": { x: 3, y: 4 } });
  });
});

describe("positionsOverlap", () => {
  const box = (x: number, y: number): { position: { x: number; y: number }; width: number; height: number } => ({ position: { x, y }, width: 100, height: 50 });

  it("REQ-017 openArea: finds boxes that would be drawn over each other", () => {
    expect(positionsOverlap([box(0, 0), box(500, 0), box(99, 49)])).toBe(true);
    expect(positionsOverlap([box(0, 0), box(100, 0), box(0, 50)])).toBe(false);
  });
});

describe("planSchemaLayout", () => {
  const at = (x: number, y = 0): { x: number; y: number } => ({ x, y });
  const boxes = (...ids: string[]): { id: string; width: number; height: number }[] => ids.map((id) => ({ id, width: 100, height: 50 }));
  const onScreen = (namespace: "schema" | "area" | "slice", positions: Record<string, { x: number; y: number }>): { namespace: typeof namespace; positions: Map<string, { x: number; y: number }> } => ({ namespace, positions: new Map(Object.entries(positions)) });

  it("REQ-017 openArea: positions of an area do not move to the whole diagram or to a slice", () => {
    for (const namespace of ["schema", "slice"] as const) {
      const plan = planSchemaLayout(boxes("A", "B"), namespace, onScreen("area", { A: at(5000), B: at(6000) }), {});
      expect([plan.positions.size, plan.pass]).toEqual([0, "automatic"]);
    }
  });

  it("REQ-017 openArea: lays out again when saved positions overlap, also when every node was on the screen", () => {
    const layout = { "slice:A": at(100), "slice:B": at(100) };
    const plan = planSchemaLayout(boxes("A", "B"), "slice", onScreen("area", { A: at(0), B: at(300), C: at(600) }), layout);
    expect([plan.positions.size, plan.pass]).toEqual([0, "automatic"]);
  });

  it("REQ-013 moveNode: takes saved positions, and keeps the drawing as it is when nothing was added", () => {
    const layout = { "area:A": at(1), "area:B": at(300) };
    expect(planSchemaLayout(boxes("A", "B"), "area", undefined, layout)).toEqual({ positions: new Map([["A", at(1)], ["B", at(300)]]), pass: "saved" });
    // Dragged onto each other on purpose, then the text was edited.
    expect(planSchemaLayout(boxes("A", "B"), "area", onScreen("area", { A: at(0), B: at(10) }), {}).pass).toBe("none");
    expect(planSchemaLayout(boxes("A"), "schema", onScreen("schema", { A: at(0), B: at(10) }), {}).pass).toBe("none");
  });

  it("REQ-013 moveNode: a new type is placed around those that are there", () => {
    const plan = planSchemaLayout(boxes("A", "New"), "schema", onScreen("schema", { A: at(7) }), {});
    expect([plan.positions, plan.pass]).toEqual([new Map([["A", at(7)]]), "automatic"]);
  });
});
