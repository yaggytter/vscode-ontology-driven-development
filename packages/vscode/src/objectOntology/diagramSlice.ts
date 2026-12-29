import { actionTypeIri, linkTypeIri, memberIri, sliceScope, type ObjectOntology, type SliceStart, typeIri } from "@yaggytter/object-ontology-core";
import { type DiagramArea, findArea } from "./diagramAreas";

/** What the schema view draws when it shows only what belongs to some elements. Ids are those of the diagram. */
export interface DiagramSlice {
  starts: Array<{ id: string; name: string }>;
  wholeIds: string[];
  /** The properties that are there, by the id of a type that only shows who the other side is. */
  partial: Record<string, string[]>;
  linkIds: string[];
  actionIds: string[];
  /** Set when an area of the map is drawn, and not what belongs to some elements. */
  area?: DiagramArea;
}

function elementIds({ namespace: ns, objectTypes, interfaces, linkTypes, actionTypes }: ObjectOntology): Array<SliceStart & { id: string; name: string }> {
  const sections = [
    ["objectTypes", objectTypes, typeIri],
    ["interfaces", interfaces, typeIri],
    ["linkTypes", linkTypes, linkTypeIri],
    ["actionTypes", actionTypes, actionTypeIri],
  ] as const;
  return sections.flatMap(([section, elements, iriOf]) => elements.map(({ apiName, displayName }) => ({ section, apiName, id: iriOf(ns, apiName), name: displayName ?? apiName })));
}

/** Undefined when the document has none of the starts, so that the diagram shows everything. */
// Ontology: actionTypes.setDiagramSlice, actionTypes.openArea (REQ-016, REQ-017, REQ-059)
export function buildDiagramSlice(ontology: ObjectOntology, startIds: readonly string[]): DiagramSlice | undefined {
  const area = startIds.length === 1 ? findArea(ontology, startIds[0]) : undefined;
  if (area) {
    return { starts: [{ id: area.id, name: area.name }], wholeIds: area.drawnIds, partial: {}, linkIds: area.linkIds, actionIds: area.actionIds, area };
  }
  const elements = elementIds(ontology);
  const starts = startIds.flatMap((id) => elements.filter((e) => e.id === id));
  if (starts.length === 0) {
    return undefined;
  }
  const { whole, partial, links, actions } = sliceScope(ontology, starts, false);
  const ns = ontology.namespace;
  return {
    starts: starts.map(({ id, name }) => ({ id, name })),
    wholeIds: [...whole].map((name) => typeIri(ns, name)),
    partial: Object.fromEntries([...partial].map(([type, properties]) => [typeIri(ns, type), [...properties].map((property) => memberIri(ns, type, property))])),
    linkIds: [...links].map((name) => linkTypeIri(ns, name)),
    actionIds: [...actions].map((name) => actionTypeIri(ns, name)),
  };
}
