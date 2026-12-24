import type cytoscape from "cytoscape";
import type { DocumentLayout } from "../../src/preview/layoutStore";
import type { ExploredView } from "./exploreTriples";
import { anchorsForNewNodes, explorationElements, ringPositions, ringRadius } from "./explorationElements";
import { graphLayoutOptions } from "./layoutOptions";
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

/** Two nodes share a key only when they sit on exactly the same point. */
function positionKey({ x, y }: cytoscape.Position): string {
  return `${x},${y}`;
}

/**
 * Places every node that has no position yet: where the user left it before
 * (saved per document in the "explore" namespace), or on a ring around the
 * placed node it hangs off, level by level outward. The rings are sized from
 * the cards, so neighbors do not land on each other. A saved position that is
 * exactly another node's is not used: earlier versions could save a whole
 * drawing collapsed onto one point. Returns the ids it placed on rings.
 */
function placeOnRings(
  instance: cytoscape.Core,
  elements: readonly cytoscape.ElementDefinition[],
  placedIds: Set<string>,
  deps: ExplorationDrawingDeps,
): Set<string> {
  const nodesById = new Map<string, cytoscape.NodeSingular>();
  instance.nodes().forEach((node) => {
    nodesById.set(node.id(), node);
  });
  const saved = restorationPlan([...nodesById.keys()].filter((id) => !placedIds.has(id)), "explore", deps.getLayout()).positions;
  const taken = new Set([...placedIds].flatMap((id) => {
    const node = nodesById.get(id);
    return node ? [positionKey(node.position())] : [];
  }));
  saved.forEach((position, id) => {
    if (taken.has(positionKey(position))) {
      return;
    }
    taken.add(positionKey(position));
    nodesById.get(id)?.position(position);
    placedIds.add(id);
  });

  const ringed = new Set<string>();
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
      ringPositions({ ...anchor.position() }, nodes.length, radius).forEach((position, i) => {
        nodes[i].position(position);
        placedIds.add(nodes[i].id());
        ringed.add(nodes[i].id());
      });
    });
  }
  return ringed;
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
 * Puts new nodes on rings around the nodes they hang off, then lets fCoSE
 * tidy up any overlap with the rest, every node that was already drawn
 * pinned in place — whichever algorithm the toolbar names, since Dagre cannot
 * keep existing positions.
 */
function placeNewExplorationNodes(
  instance: cytoscape.Core,
  fresh: cytoscape.NodeCollection,
  elements: readonly cytoscape.ElementDefinition[],
  deps: ExplorationDrawingDeps,
): void {
  const freshIds = new Set(fresh.map((n) => n.id()));
  const placed = new Set(instance.nodes().map((n) => n.id()).filter((id) => !freshIds.has(id)));
  const ringed = placeOnRings(instance, elements, placed, deps);

  const pinned: { nodeId: string; position: cytoscape.Position }[] = [];
  instance.nodes().forEach((n) => {
    if (!ringed.has(n.id())) {
      pinned.push({ nodeId: n.id(), position: { ...n.position() } });
    }
  });
  instance.one("layoutstop", () => {
    deps.fitReadable(instance, fresh.union(fresh.neighborhood()), 60);
    deps.persistPositions(instance);
  });
  instance
    .layout({
      ...graphLayoutOptions("fcose", true, true),
      randomize: false,
      fixedNodeConstraint: pinned,
      // fCoSE's own option, missing from cytoscape's typings.
    } as unknown as cytoscape.LayoutOptions)
    .run();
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
