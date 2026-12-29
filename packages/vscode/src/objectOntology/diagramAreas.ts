import { actionTypeIri, areasOf, linkTypeIri, type ObjectOntology, typeIri } from "@yaggytter/object-ontology-core";

/** One area of a large ontology. Ids are those of the diagram. */
export interface DiagramArea {
  id: string;
  /** Of the type that the most actions touch. */
  name: string;
  /** The types that nothing holds together. */
  isRest: boolean;
  typeIds: string[];
  /** The types, and the interfaces that they implement, with their parents. */
  drawnIds: string[];
  /** The links with both ends in the area. */
  linkIds: string[];
  actionIds: string[];
}

/** From this many object types on, a diagram of everything is hard to read. No study says 30: it is a setting. */
export const DEFAULT_AREA_MAP_THRESHOLD = 30;

const AREA_PREFIX = "area:";

/** The interfaces, with those that they extend. */
function withParents(ontology: ObjectOntology, names: readonly string[]): Set<string> {
  const found = new Set<string>();
  const visit = (name: string): void => {
    if (!found.has(name)) {
      found.add(name);
      ontology.interfaces.find((i) => i.apiName === name)?.extends.forEach(visit);
    }
  };
  names.forEach(visit);
  return found;
}

/** Every area of the ontology, however small it is. */
// Ontology: actionTypes.showAreaMap, actionTypes.openArea (REQ-017)
export function diagramAreas(ontology: ObjectOntology): DiagramArea[] {
  const ns = ontology.namespace;
  const types = new Map(ontology.objectTypes.map((t) => [t.apiName, t]));
  return areasOf(ontology).map((area) => {
    const isInside = new Set(area.types);
    const interfaces = withParents(ontology, area.types.flatMap((name) => types.get(name)?.implements ?? []));
    return {
      id: AREA_PREFIX + typeIri(ns, area.name),
      name: types.get(area.name)?.displayName ?? area.name,
      isRest: area.isRest,
      typeIds: area.types.map((name) => typeIri(ns, name)),
      drawnIds: [...area.types, ...interfaces].map((name) => typeIri(ns, name)),
      linkIds: ontology.linkTypes.filter((l) => isInside.has(l.from.objectType) && isInside.has(l.to.objectType)).map((l) => linkTypeIri(ns, l.apiName)),
      actionIds: area.actions.map((name) => actionTypeIri(ns, name)),
    };
  });
}

/** The areas of the map; undefined when the diagram starts with everything. */
export function buildAreaMap(ontology: ObjectOntology, threshold: number): DiagramArea[] | undefined {
  if (ontology.objectTypes.length <= threshold) {
    return undefined;
  }
  const areas = diagramAreas(ontology);
  return areas.length > 1 ? areas : undefined;
}

/** The area that now has the type that gave it its name. */
export function findArea(ontology: ObjectOntology, id: string): DiagramArea | undefined {
  return id.startsWith(AREA_PREFIX) ? diagramAreas(ontology).find((area) => area.typeIds.includes(id.slice(AREA_PREFIX.length))) : undefined;
}
