import type cytoscape from "cytoscape";

/** Layout defaults tuned for card-shaped nodes and readable edge labels. */
// Ontology: actionTypes.changeDiagramView (REQ-010)
/** Half of a node's larger side: how far its card reaches from its center. */
function reach(node: cytoscape.NodeSingular): number {
  return Math.max(node.width(), node.height()) / 2;
}

/**
 * Edge length for tall, multi-line cards (the triples exploration writes
 * values onto them): the gap the labels need plus how far both cards reach,
 * so two neighbors do not land on top of each other.
 */
export function cardEdgeLength(edge: cytoscape.EdgeSingular): number {
  return CARD_EDGE_GAP + reach(edge.source()) + reach(edge.target());
}

const CARD_EDGE_GAP = 90;

export function graphLayoutOptions(
  name: "fcose" | "dagre",
  animate = false,
  cards = false,
): cytoscape.LayoutOptions {
  const common = {
    name,
    animate,
    animationDuration: animate ? 280 : undefined,
    fit: false,
    padding: 0,
  };

  if (name === "dagre") {
    return {
      ...common,
      nodeSep: 86,
      edgeSep: 34,
      rankSep: 118,
    } as cytoscape.LayoutOptions;
  }

  return {
    ...common,
    quality: "default",
    idealEdgeLength: cards ? cardEdgeLength : 145,
    nodeRepulsion: cards ? 20_000 : 8_200,
    nodeSeparation: 76,
  } as cytoscape.LayoutOptions;
}
