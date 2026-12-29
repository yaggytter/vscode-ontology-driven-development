import { actionTypeIri, linkTypeIri, memberIri, sliceScope, type ObjectOntology, type SliceStart, typeIri } from "@yaggytter/object-ontology-core";

/** What the schema view draws when it shows only what belongs to some elements. Ids are those of the diagram. */
export interface DiagramSlice {
  starts: Array<{ id: string; name: string }>;
  wholeIds: string[];
  /** The properties that are there, by the id of a type that only shows who the other side is. */
  partial: Record<string, string[]>;
  linkIds: string[];
  actionIds: string[];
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
// Ontology: actionTypes.setDiagramSlice (REQ-016, REQ-059)
export function buildDiagramSlice(ontology: ObjectOntology, startIds: readonly string[]): DiagramSlice | undefined {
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
