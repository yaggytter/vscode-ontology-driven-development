import type { DocumentLayout, NodePosition } from "../../src/preview/layoutStore";
import type { LayoutNamespace } from "../../src/shared/messages";

export function savedLayoutKey(mode: LayoutNamespace, nodeId: string): string {
  return `${mode}:${nodeId}`;
}

export function viewportBecameRenderable(wasZeroSize: boolean, width: number, height: number): boolean {
  return wasZeroSize && width > 0 && height > 0;
}

export function restorationPlan(
  nodeIds: readonly string[],
  mode: LayoutNamespace,
  layout: DocumentLayout,
): { positions: Map<string, NodePosition>; needsAutomaticLayout: boolean } {
  const positions = new Map<string, NodePosition>();
  for (const nodeId of nodeIds) {
    const position = layout[savedLayoutKey(mode, nodeId)];
    if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
      positions.set(nodeId, { ...position });
    }
  }
  return { positions, needsAutomaticLayout: positions.size !== nodeIds.length };
}

/** True when two nodes would be drawn over each other. */
export function positionsOverlap(nodes: ReadonlyArray<{ position: NodePosition; width: number; height: number }>): boolean {
  return nodes.some((a, index) =>
    nodes.slice(index + 1).some((b) => Math.abs(a.position.x - b.position.x) * 2 < a.width + b.width && Math.abs(a.position.y - b.position.y) * 2 < a.height + b.height),
  );
}

type SchemaNamespace = Extract<LayoutNamespace, "schema" | "area" | "slice">;

export interface SchemaLayoutPlan {
  /** Where nodes go before the pass; an automatic layout keeps them there. */
  positions: Map<string, NodePosition>;
  pass: "none" | "saved" | "automatic";
}

/**
 * Where the nodes of the schema view go. What is on the screen counts only
 * within one namespace. Positions saved in different areas or slices do not
 * know of each other, so that they can overlap: then all are laid out again.
 */
// Ontology: objectTypes.DiagramLayout (REQ-013, REQ-017)
export function planSchemaLayout(
  nodes: ReadonlyArray<{ id: string; width: number; height: number }>,
  namespace: SchemaNamespace,
  previous: { namespace: SchemaNamespace; positions: ReadonlyMap<string, NodePosition> } | undefined,
  layout: DocumentLayout,
): SchemaLayoutPlan {
  const onScreen: ReadonlyMap<string, NodePosition> = previous?.namespace === namespace ? previous.positions : new Map<string, NodePosition>();
  const saved = restorationPlan(nodes.map((n) => n.id), namespace, layout);
  const isDrawn = nodes.every((n) => onScreen.has(n.id));
  const positions = new Map(nodes.flatMap(({ id }) => {
    const position = saved.positions.get(id) ?? onScreen.get(id);
    return position ? [[id, position] as const] : [];
  }));
  const isSameDrawing = isDrawn && onScreen.size === nodes.length;
  const boxes = nodes.flatMap(({ id, width, height }) => {
    const position = positions.get(id);
    return position ? [{ position, width, height }] : [];
  });
  if (namespace !== "schema" && !isSameDrawing && positionsOverlap(boxes)) {
    return { positions: new Map(), pass: "automatic" };
  }
  if (isDrawn) {
    return { positions, pass: "none" };
  }
  return { positions, pass: saved.needsAutomaticLayout ? "automatic" : "saved" };
}

export function collectViewPositions(
  mode: LayoutNamespace,
  nodes: readonly { id: string; position: NodePosition }[],
): DocumentLayout {
  return Object.fromEntries(nodes.map((node) => [savedLayoutKey(mode, node.id), { ...node.position }]));
}
