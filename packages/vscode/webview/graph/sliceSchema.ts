import type { DiagramSlice } from "../../src/objectOntology/diagramSlice";
import type { SchemaModel } from "../../src/rdf/schemaModel";

/** The part of the schema that a slice draws. The title and `isEmpty` stay those of the document. */
export function slicedSchema(schema: SchemaModel, slice: DiagramSlice): SchemaModel {
  const [whole, links] = [new Set(slice.wholeIds), new Set(slice.linkIds)];
  const partial = new Map(Object.entries(slice.partial).map(([id, properties]) => [id, new Set(properties)]));
  return {
    ...schema,
    entities: schema.entities.flatMap((entity) => {
      const properties = partial.get(entity.id);
      if (!properties) {
        return whole.has(entity.id) ? [entity] : [];
      }
      return [{ ...entity, properties: entity.properties.filter((p) => properties.has(p.iri)), isPartial: true as const }];
    }),
    // A type that is there in part does not show what it implements.
    relations: schema.relations.filter((r) => (r.kind === "linkType" ? links.has(r.id) : whole.has(r.source) && whole.has(r.target))),
  };
}
