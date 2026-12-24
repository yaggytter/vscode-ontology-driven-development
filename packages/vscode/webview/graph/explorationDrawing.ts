import type cytoscape from "cytoscape";
import type { DocumentLayout } from "../../src/preview/layoutStore";
import type { ExploredView } from "./exploreTriples";
import { anchorsForNewNodes, explorationElements, ringPositions, ringRadius } from "./explorationElements";
import { restorationPlan } from "./layoutPersistence";

/**
 * Puts the triples exploration on the canvas. Kept out of main.ts, which
 * only supplies what it owns: the saved layout, the readable fit, and where
 * positions are persisted.
 */
export interface ExplorationDrawingDeps {
  getView: () => ExploredView;
  /** Template with `{0}` for the count and `{1}` for the predicate. */
  getGroupLabel: () => string;
  getEditableIds: () => ReadonlySet<string>;
  getLayout: () => DocumentLayout;
  fitReadable: (instance: cytoscape.Core, elements: cytoscape.CollectionReturnValue, padding: number) => void;
  /** Saves every node's position in the "explore" namespace. */
  persistPositions: (instance: cytoscape.Core) => void;
}

/** Half of a card's larger side. */
function cardReach(node: cytoscape.NodeSingular): number {
  return Math.max(node.width(), node.height()) / 2;
}

/** Whether `node`, put at `position`, would come closer than `gap` to a card in `others`. */
function overlapsAny(
  node: cytoscape.NodeSingular,
  position: cytoscape.Position,
  others: readonly cytoscape.NodeSingular[],
  gap = 0,
): boolean {
  return others.some((other) => {
    const { x, y } = other.position();
    return (
      Math.abs(position.x - x) < (node.outerWidth() + other.outerWidth()) / 2 + gap &&
      Math.abs(position.y - y) < (node.outerHeight() + other.outerHeight()) / 2 + gap
    );
  });
}

/** Room left between a newly placed card and the others. */
const CARD_GAP = 12;

/** How far a card moves outward at a time while it looks for free space. */
const OUTWARD_STEP = 40;

/** The first free place from `start` outward, on the line from `center` through it. */
function freePositionOutward(
  node: cytoscape.NodeSingular,
  center: cytoscape.Position,
  start: cytoscape.Position,
  others: readonly cytoscape.NodeSingular[],
): cytoscape.Position {
  const distance = Math.hypot(start.x - center.x, start.y - center.y) || 1;
  const step = { x: ((start.x - center.x) / distance) * OUTWARD_STEP, y: ((start.y - center.y) / distance) * OUTWARD_STEP };
  let position = start;
  // Ends: `others` is finite, and every step leads further away from it.
  while (overlapsAny(node, position, others, CARD_GAP)) {
    position = { x: position.x + step.x, y: position.y + step.y };
  }
  return position;
}

/**
 * Places every node that has no position yet: where the user left it before
 * (saved per document in the "explore" namespace), or on a ring around the
 * placed node it hangs off, level by level outward. The rings are sized from
 * the cards, so neighbors do not land on each other, and a card whose place is
 * taken moves outward. A saved position that would overlap another card is not
 * used: positions saved from different drawings can collide, and earlier
 * versions could save a whole drawing collapsed onto one point.
 */
function placeOnRings(
  instance: cytoscape.Core,
  elements: readonly cytoscape.ElementDefinition[],
  placedIds: Set<string>,
  deps: ExplorationDrawingDeps,
): void {
  const nodesById = new Map<string, cytoscape.NodeSingular>();
  instance.nodes().forEach((node) => {
    nodesById.set(node.id(), node);
  });
  const saved = restorationPlan([...nodesById.keys()].filter((id) => !placedIds.has(id)), "explore", deps.getLayout()).positions;
  const placedNodes = (): cytoscape.NodeSingular[] => [...nodesById.values()].filter((node) => placedIds.has(node.id()));
  saved.forEach((position, id) => {
    const node = nodesById.get(id);
    if (node && !overlapsAny(node, position, placedNodes())) {
      node.position(position);
      placedIds.add(id);
    }
  });

  for (;;) {
    const anchors = anchorsForNewNodes(elements, placedIds);
    if (anchors.size === 0) {
      break;
    }
    const byAnchor = new Map<string, cytoscape.NodeSingular[]>();
    anchors.forEach((anchorId, id) => {
      const node = nodesById.get(id);
      if (node) {
        byAnchor.set(anchorId, [...(byAnchor.get(anchorId) ?? []), node]);
      }
    });
    byAnchor.forEach((nodes, anchorId) => {
      const anchor = nodesById.get(anchorId);
      if (!anchor) {
        return;
      }
      const radius = ringRadius(cardReach(anchor), nodes.map(cardReach));
      const center = { ...anchor.position() };
      ringPositions(center, nodes.length, radius).forEach((position, i) => {
        nodes[i].position(freePositionOutward(nodes[i], center, position, placedNodes()));
        placedIds.add(nodes[i].id());
      });
    });
  }
}

/**
 * The first drawing of an exploration: the root in the middle (or where it
 * was saved), everything else on rings around what it hangs off.
 */
function layoutExplorationRings(
  instance: cytoscape.Core,
  elements: readonly cytoscape.ElementDefinition[],
  deps: ExplorationDrawingDeps,
): void {
  const rootId = deps.getView().nodes.find((n) => n.isRoot)?.id;
  const placed = new Set<string>();
  if (rootId) {
    const savedRoot = restorationPlan([rootId], "explore", deps.getLayout()).positions.get(rootId);
    instance.getElementById(rootId).position(savedRoot ?? { x: 0, y: 0 });
    placed.add(rootId);
  }
  placeOnRings(instance, elements, placed, deps);
  instance.layout({ name: "preset", fit: false }).run();
  deps.fitReadable(instance, instance.elements(), 40);
  deps.persistPositions(instance);
}

/**
 * Puts new nodes on rings around the nodes they hang off, clear of every
 * other card. Nodes already drawn stay where they are, so no layout algorithm
 * runs here: with the rest pinned, fCoSE pushed the new cards onto them.
 */
function placeNewExplorationNodes(
  instance: cytoscape.Core,
  fresh: cytoscape.NodeCollection,
  elements: readonly cytoscape.ElementDefinition[],
  deps: ExplorationDrawingDeps,
): void {
  const freshIds = new Set(fresh.map((n) => n.id()));
  const placed = new Set(instance.nodes().map((n) => n.id()).filter((id) => !freshIds.has(id)));
  placeOnRings(instance, elements, placed, deps);
  instance.layout({ name: "preset", fit: false }).run();
  deps.fitReadable(instance, fresh.union(fresh.neighborhood()), 60);
  deps.persistPositions(instance);
}

/**
 * Draws the exploration (REQ-015) into `instance`. The first drawing, or one
 * that shares no node with what is drawn, puts the root in the middle and its
 * neighbors on rings; other steps keep every drawn node where it is and place
 * only the new ones, next to the node they hang off. The toolbar's algorithm applies when the user re-runs the layout.
 * Returns true when it drew from scratch.
 */
// Ontology: actionTypes.setExplorationRoot (REQ-015)
export function drawExploration(instance: cytoscape.Core, isInitial: boolean, deps: ExplorationDrawingDeps): boolean {
  const elements = explorationElements(deps.getView(), { groupLabel: deps.getGroupLabel() }, deps.getEditableIds());
  const nextIds = new Set(elements.map((e) => e.data.id as string));
  const hasSharedNode = instance.nodes().toArray().some((n) => nextIds.has(n.id()));
  if (isInitial || !hasSharedNode) {
    instance.elements().remove();
    instance.add(elements);
    layoutExplorationRings(instance, elements, deps);
    return true;
  }

  instance.elements().filter((e) => !nextIds.has(e.id())).remove();
  const keptIds = new Set(instance.nodes().map((n) => n.id()));
  for (const element of elements) {
    const existing = instance.getElementById(element.data.id as string);
    if (existing.nonempty()) {
      existing.data(element.data);
      existing.classes(element.classes ?? "");
    } else {
      instance.add(element);
    }
  }
  const fresh = instance.nodes().filter((n) => !keptIds.has(n.id()));
  if (fresh.nonempty()) {
    placeNewExplorationNodes(instance, fresh, elements, deps);
  }
  return false;
}
