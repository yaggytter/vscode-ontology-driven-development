import type { DiagramArea } from "../../src/objectOntology/diagramAreas";
import { COLOR_PALETTE_SIZE } from "../../src/rdf/appearance";
import type { SchemaEntity, SchemaModel, SchemaRelation } from "../../src/rdf/schemaModel";
import type { UiStrings } from "../../src/shared/messages";

/** The areas have no names of their own, so the name says that it was chosen automatically. */
export function areaName({ name, isRest }: Pick<DiagramArea, "name" | "isRest">, strings: UiStrings): string {
  return isRest ? strings.areaRestLabel : strings.areaAutoLabel.replace("{0}", () => name);
}

export function areaCounts({ typeIds, actionIds }: DiagramArea, strings: UiStrings): string {
  return strings.areaCounts.replace("{0}", String(typeIds.length)).replace("{1}", String(actionIds.length));
}

/** The map: a box for each area, and between two of them the number of links. */
// Ontology: actionTypes.showAreaMap (REQ-017)
export function areaMapSchema(schema: SchemaModel, areas: readonly DiagramArea[], strings: UiStrings): SchemaModel {
  const names = new Map(schema.entities.map((e) => [e.id, e.name]));
  const areaOf = new Map(areas.flatMap((area) => area.typeIds.map((id) => [id, area.id] as const)));
  const order = new Map(areas.map((area, index) => [area.id, index]));
  const counts = new Map<string, { source: string; target: string; count: number }>();
  for (const { kind, source, target } of schema.relations) {
    const ends = [areaOf.get(source), areaOf.get(target)].filter((id): id is string => id !== undefined).sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    if (kind === "linkType" && ends.length === 2 && ends[0] !== ends[1]) {
      const id = `links:${ends.join(" ")}`;
      counts.set(id, { source: ends[0], target: ends[1], count: (counts.get(id)?.count ?? 0) + 1 });
    }
  }
  const entities = areas.map((area, index): SchemaEntity => ({
    id: area.id,
    name: areaName(area, strings),
    origin: "objectType",
    properties: [],
    instanceCount: 0,
    icon: "",
    colorIndex: index % COLOR_PALETTE_SIZE,
    connectionGroup: { index: 1, count: 1, size: areas.length },
    area: { counts: areaCounts(area, strings), typeIds: area.typeIds, typeNames: area.typeIds.flatMap((id) => names.get(id) ?? []) },
  }));
  const relations = [...counts].map(([id, { source, target, count }]): SchemaRelation => ({
    id,
    name: strings.areaLinkCount.replace("{0}", String(count)),
    source,
    target,
    kind: "areaLinks",
    cardinality: "unspecified",
    provenance: "declared",
  }));
  return { ...schema, entities, relations };
}
