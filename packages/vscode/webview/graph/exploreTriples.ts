import {
  isKnownVocabularyIri,
  lookupKnownTerm,
  OONT,
  RDF_TYPE,
  RDFS_DOMAIN,
  RDFS_RANGE,
  RDFS_SUBCLASS_OF,
  RDFS_SUBPROPERTY_OF,
} from "@yaggytter/object-ontology-core";
import { LITERAL_NODE_PREFIX, type NodeKind, type OntologyEdge, type OntologyGraph, type OntologyNode } from "../../src/rdf/graphModel";
import { GROUP_ID_PREFIX, type ExplorationState } from "./exploration";

/**
 * The triples view's exploration (REQ-015): instead of every triple at once,
 * one root and what is one edge away, grown by expanding nodes.
 *
 * Why: measured on the bundled samples, half or more of the raw triples
 * view's nodes were literal values (67 of 80 in glossary-skos.ttl), and the
 * schema statements (domain, range, subClassOf) made up most of the edges of
 * a schema-heavy file. Drawing all of it at once could not be read even at
 * ~100 nodes. Here, values become rows on their subject's card, types become
 * chips, schema statements are hidden unless asked for, and the user only
 * sees the part of the graph they walked to.
 *
 * Everything here is pure, so it is tested without cytoscape.
 */

/** More edges than this of one predicate and direction collapse into "+N". */
export const GROUP_THRESHOLD = 8;

/** Schema statements, hidden by default because the schema view shows them better. */
const SCHEMA_PREDICATES: ReadonlySet<string> = new Set([RDFS_DOMAIN, RDFS_RANGE, RDFS_SUBCLASS_OF, RDFS_SUBPROPERTY_OF]);

export type Direction = "out" | "in";

export interface ExplorationIndexOptions {
  /** Draw domain, range, subClassOf and subPropertyOf edges. */
  showSchemaStatements: boolean;
  /**
   * Keep only instances of the document's own classes, and those classes.
   * Used for Object Ontology documents, whose projection also carries the
   * format's own definitions (properties, link sides, parameters, rules).
   */
  instancesOnly: boolean;
}

export interface TypeChip {
  id: string;
  label: string;
}

/** A type on a card. Only a type the exploration can draw can become the root. */
export interface TypeBadge extends TypeChip {
  explorable: boolean;
}

interface Neighbor {
  id: string;
  edgeId: string;
  predicate: string;
  predicateLabel: string;
  direction: Direction;
}

export interface ExplorationIndex {
  nodes: ReadonlyMap<string, OntologyNode>;
  rows: ReadonlyMap<string, readonly string[]>;
  /** Vocabulary IRIs folded into each node's rows, so SPARQL can find the card. */
  rowValueIds: ReadonlyMap<string, readonly string[]>;
  typeChips: ReadonlyMap<string, readonly TypeBadge[]>;
  adjacency: ReadonlyMap<string, readonly Neighbor[]>;
  edges: ReadonlyMap<string, OntologyEdge>;
}

export interface ExploredNode {
  id: string;
  label: string;
  kind: NodeKind;
  comment: string;
  rows: readonly string[];
  rowValueIds: readonly string[];
  typeChips: readonly TypeBadge[];
  isRoot: boolean;
  isExpanded: boolean;
  /** Neighbors not drawn yet, so the card can say there is more behind it. */
  hiddenNeighborCount: number;
}

export interface ExploredGroup {
  id: string;
  ownerId: string;
  direction: Direction;
  predicateLabel: string;
  /** Members not drawn yet. */
  count: number;
}

export interface ExploredView {
  nodes: ExploredNode[];
  edges: OntologyEdge[];
  groups: ExploredGroup[];
}

export interface NeighborGroup {
  direction: Direction;
  predicateLabel: string;
  /** The id a collapsed "+N" group of these neighbors has; see groupId(). */
  groupId: string;
  items: TypeChip[];
}

export function groupId(ownerId: string, direction: Direction, predicate: string): string {
  return `${GROUP_ID_PREFIX}${direction}|${predicate}|${ownerId}`;
}

function iriTail(iri: string): string {
  const cut = Math.max(iri.lastIndexOf("#"), iri.lastIndexOf("/"));
  return cut >= 0 && cut < iri.length - 1 ? iri.slice(cut + 1) : iri;
}

function isDocumentClassIri(iri: string): boolean {
  return !isKnownVocabularyIri(iri) && !iri.startsWith(OONT);
}

/** Which nodes the exploration may draw at all. */
function explorableIds(graph: OntologyGraph, options: ExplorationIndexOptions): Set<string> {
  const outgoing = new Set(graph.edges.map((e) => e.source));
  const isSink = (node: OntologyNode): boolean =>
    node.id.startsWith(LITERAL_NODE_PREFIX) || (!node.isBlankNode && isKnownVocabularyIri(node.id) && !outgoing.has(node.id));
  const candidates = graph.nodes.filter((node) => !isSink(node));
  if (!options.instancesOnly) {
    return new Set(candidates.map((n) => n.id));
  }
  const ids = new Set<string>();
  for (const node of candidates) {
    const classes = (node.types ?? []).filter(isDocumentClassIri);
    if (classes.length > 0) {
      ids.add(node.id);
      classes.forEach((c) => ids.add(c));
    }
  }
  const known = new Set(candidates.map((n) => n.id));
  return new Set([...ids].filter((id) => known.has(id)));
}

function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const existing = map.get(key);
  if (existing) {
    existing.push(value);
  } else {
    map.set(key, [value]);
  }
}

/** Indexes the graph once per document and setting; views are cheap to recompute from it. */
export function buildExplorationIndex(graph: OntologyGraph, options: ExplorationIndexOptions): ExplorationIndex {
  const allNodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const keep = explorableIds(graph, options);
  const nodes = new Map([...keep].map((id) => [id, allNodes.get(id)!]));
  const rows = new Map<string, string[]>();
  const rowValueIds = new Map<string, string[]>();
  const adjacency = new Map<string, Neighbor[]>();
  const edges = new Map<string, OntologyEdge>();
  const typeChips = new Map<string, TypeBadge[]>();

  // A property declared in the document reads better by its rdfs:label
  // ("booking ID") than by its IRI's tail ("Booking.bookingId").
  const named = (edge: OntologyEdge): OntologyEdge => {
    const property = allNodes.get(edge.predicate);
    return property && property.label !== edge.predicateLabel ? { ...edge, predicateLabel: property.label } : edge;
  };

  const link = (edge: OntologyEdge): void => {
    edges.set(edge.id, edge);
    const { predicate, predicateLabel } = edge;
    pushTo(adjacency, edge.source, { id: edge.target, edgeId: edge.id, predicate, predicateLabel, direction: "out" });
    pushTo(adjacency, edge.target, { id: edge.source, edgeId: edge.id, predicate, predicateLabel, direction: "in" });
  };

  for (const raw of graph.edges) {
    const edge = named(raw);
    if (!keep.has(edge.source) || edge.source === edge.target) {
      continue;
    }
    // The format's own bookkeeping (oont:apiName and friends) is not about the domain.
    if (options.instancesOnly && edge.predicate.startsWith(OONT)) {
      continue;
    }
    if (SCHEMA_PREDICATES.has(edge.predicate) && !options.showSchemaStatements) {
      continue;
    }
    if (keep.has(edge.target)) {
      link(edge);
      continue;
    }
    const target = allNodes.get(edge.target);
    const isValue = target && (edge.target.startsWith(LITERAL_NODE_PREFIX) || isKnownVocabularyIri(edge.target));
    if (isValue) {
      pushTo(rows, edge.source, `${edge.predicateLabel}: ${target.label}`);
      if (!edge.target.startsWith(LITERAL_NODE_PREFIX)) {
        pushTo(rowValueIds, edge.source, edge.target);
      }
    }
  }

  const typeLabel = lookupKnownTerm(RDF_TYPE)?.label ?? "rdf:type";
  for (const node of nodes.values()) {
    for (const type of node.types ?? []) {
      if (type === node.id) {
        continue;
      }
      // A type the document never declares (skos:Concept, or a class defined
      // elsewhere) still says what the node is, but it cannot become the root.
      if (!nodes.has(type)) {
        const label = allNodes.get(type)?.label ?? lookupKnownTerm(type)?.label ?? iriTail(type);
        pushTo(typeChips, node.id, { id: type, label, explorable: false });
        continue;
      }
      pushTo(typeChips, node.id, { id: type, label: nodes.get(type)!.label, explorable: true });
      // Only the class side lists the instance: expanding an instance must not
      // pull its class in (the chip stands for it), but a class as root shows
      // its instances.
      const edge: OntologyEdge = {
        id: `type|${node.id}|${type}`,
        source: node.id,
        predicate: RDF_TYPE,
        predicateLabel: typeLabel,
        target: type,
      };
      edges.set(edge.id, edge);
      pushTo(adjacency, type, { id: node.id, edgeId: edge.id, predicate: RDF_TYPE, predicateLabel: typeLabel, direction: "in" });
    }
  }

  return { nodes, rows, rowValueIds, typeChips, adjacency, edges };
}

interface Frontier {
  drawn: Set<string>;
  groups: ExploredGroup[];
}

function grow(index: ExplorationIndex, state: ExplorationState, rootId: string): Frontier {
  const drawn = new Set([rootId]);
  const groups: ExploredGroup[] = [];
  const revealed = new Set(state.revealedGroupIds);
  for (const ownerId of new Set([rootId, ...state.expandedIds])) {
    if (!drawn.has(ownerId)) {
      continue;
    }
    const byKey = new Map<string, Neighbor[]>();
    for (const neighbor of index.adjacency.get(ownerId) ?? []) {
      pushTo(byKey, groupId(ownerId, neighbor.direction, neighbor.predicate), neighbor);
    }
    for (const [id, members] of byKey) {
      const memberIds = [...new Set(members.map((m) => m.id))];
      if (memberIds.length > GROUP_THRESHOLD && !revealed.has(id)) {
        const count = memberIds.filter((m) => !drawn.has(m)).length;
        if (count > 0) {
          groups.push({ id, ownerId, direction: members[0].direction, predicateLabel: members[0].predicateLabel, count });
        }
        continue;
      }
      memberIds.forEach((m) => drawn.add(m));
    }
  }
  return { drawn, groups };
}

/** What to draw for one exploration state. Empty when the root is unset or gone. */
export function exploreView(index: ExplorationIndex, state: ExplorationState): ExploredView {
  const { rootId } = state;
  if (!rootId || !index.nodes.has(rootId)) {
    return { nodes: [], edges: [], groups: [] };
  }
  const { drawn, groups } = grow(index, state, rootId);
  const expanded = new Set(state.expandedIds);
  const nodes = [...drawn].map((id): ExploredNode => {
    const node = index.nodes.get(id)!;
    const neighborIds = new Set((index.adjacency.get(id) ?? []).map((n) => n.id));
    return {
      id,
      label: node.label,
      kind: node.kind,
      comment: node.comment ?? "",
      rows: index.rows.get(id) ?? [],
      rowValueIds: index.rowValueIds.get(id) ?? [],
      typeChips: index.typeChips.get(id) ?? [],
      isRoot: id === rootId,
      // The root always shows its neighbors; its "+N" groups open on their own.
      isExpanded: id === rootId || expanded.has(id),
      hiddenNeighborCount: [...neighborIds].filter((n) => !drawn.has(n)).length,
    };
  });
  const edges = [...index.edges.values()].filter((e) => drawn.has(e.source) && drawn.has(e.target));
  return { nodes, edges, groups };
}

/**
 * Roots to offer when none is chosen: the best connected first, filtered by
 * label. Blank nodes are left out — they are structure (RDF lists,
 * restrictions) with no name to recognize, and crowded the top of the list on
 * delivery-ops.ttl — but they can still be reached by walking to them.
 */
export function explorationCandidates(index: ExplorationIndex, query: string, limit: number): ExploredNode[] {
  const needle = query.trim().toLowerCase();
  const degree = (id: string): number => new Set((index.adjacency.get(id) ?? []).map((n) => n.id)).size;
  return [...index.nodes.values()]
    .filter((node) => !node.isBlankNode)
    .filter((node) => !needle || node.label.toLowerCase().includes(needle) || node.id.toLowerCase().includes(needle))
    .map((node) => ({ node, degree: degree(node.id) }))
    .sort((a, b) => b.degree - a.degree || a.node.label.localeCompare(b.node.label))
    .slice(0, limit)
    .map(({ node, degree: count }) => ({
      id: node.id,
      label: node.label,
      kind: node.kind,
      comment: node.comment ?? "",
      rows: [],
      rowValueIds: [],
      typeChips: index.typeChips.get(node.id) ?? [],
      isRoot: false,
      isExpanded: false,
      hiddenNeighborCount: count,
    }));
}

/** A node's neighbors by direction and predicate, outgoing first, for the side list. */
export function neighborGroups(index: ExplorationIndex, nodeId: string): NeighborGroup[] {
  const groups = new Map<string, NeighborGroup>();
  const ordered = [...(index.adjacency.get(nodeId) ?? [])].sort((a, b) =>
    a.direction === b.direction ? 0 : a.direction === "out" ? -1 : 1,
  );
  for (const neighbor of ordered) {
    const key = `${neighbor.direction}|${neighbor.predicate}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        direction: neighbor.direction,
        predicateLabel: neighbor.predicateLabel,
        groupId: groupId(nodeId, neighbor.direction, neighbor.predicate),
        items: [],
      };
      groups.set(key, group);
    }
    if (!group.items.some((item) => item.id === neighbor.id)) {
      group.items.push({ id: neighbor.id, label: index.nodes.get(neighbor.id)?.label ?? neighbor.id });
    }
  }
  return [...groups.values()];
}
