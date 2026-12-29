import { readFileSync } from "node:fs";
import { join } from "node:path";
import { actionTypeIri, linkTypeIri, memberIri, parseObjectOntology, typeIri, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { describe, expect, it } from "vitest";
import { slicedSchema } from "../../webview/graph/sliceSchema";
import { schemaToElements } from "../../webview/graph/elements";
import { buildDiagramSlice, type DiagramSlice } from "./diagramSlice";
import { objectOntologyToSchemaModel } from "./toSchemaModel";

// Ontology: actionTypes.setDiagramSlice

const ontology = parseObjectOntology(readFileSync(join(__dirname, "..", "..", "samples", "room-booking.oont.yaml"), "utf8")).ontology as ObjectOntology;
const ns = ontology.namespace;
const schema = objectOntologyToSchemaModel(ontology);
const sliceOf = (...starts: string[]): DiagramSlice => buildDiagramSlice(ontology, starts) as DiagramSlice;

describe("buildDiagramSlice", () => {
  it("REQ-016 setDiagramSlice: an action type with its types, links and conditions, as oont slice", () => {
    const slice = sliceOf(actionTypeIri(ns, "cancelBooking"));
    expect(slice.starts).toEqual([{ id: actionTypeIri(ns, "cancelBooking"), name: "Cancel booking" }]);
    expect(slice.wholeIds).toEqual(expect.arrayContaining([typeIri(ns, "Booking"), typeIri(ns, "Member")]));
    expect(slice.linkIds).toEqual([linkTypeIri(ns, "bookingOrganizer")]);
    expect(slice.actionIds).toEqual([actionTypeIri(ns, "cancelBooking")]);
  });

  it("REQ-016 setDiagramSlice: several starts give all that belongs to any of them", () => {
    expect(sliceOf(actionTypeIri(ns, "cancelBooking"), typeIri(ns, "Room")).linkIds).toEqual(expect.arrayContaining([linkTypeIri(ns, "bookingRoom"), linkTypeIri(ns, "bookingOrganizer")]));
  });

  it("REQ-016 setDiagramSlice: an element that the document does not have is no start", () => {
    const room = typeIri(ns, "Room");
    expect(sliceOf(room, typeIri(ns, "Gone")).starts.map((s) => s.id)).toEqual([room]);
    expect(buildDiagramSlice(ontology, [typeIri(ns, "Gone")])).toBeUndefined();
    expect(buildDiagramSlice(ontology, [])).toBeUndefined();
  });
});

describe("slicedSchema", () => {
  const room = sliceOf(typeIri(ns, "Room"));
  const drawn = slicedSchema(schema, room);

  it("REQ-016 setDiagramSlice: draws only the types and links of the slice", () => {
    expect(new Set(drawn.entities.map((e) => e.id))).toEqual(new Set([...room.wholeIds, ...Object.keys(room.partial)]));
    expect(drawn.relations.filter((r) => r.kind === "linkType").map((r) => r.id)).toEqual(room.linkIds);
    expect(drawn.isEmpty).toBe(false);
  });

  it("REQ-016 setDiagramSlice: a type that only shows who the other side is has few properties and cannot be edited", () => {
    const booking = drawn.entities.find((e) => e.id === typeIri(ns, "Booking"));
    expect(booking?.isPartial).toBe(true);
    expect(booking?.properties.map((p) => p.iri)).toContain(memberIri(ns, "Booking", "bookingId"));
    expect(booking?.properties.length).toBeLessThan(schema.entities.find((e) => e.id === booking?.id)?.properties.length ?? 0);
    const classes = new Map(schemaToElements(drawn, new Set(drawn.entities.map((e) => e.id))).map((e) => [e.data.id, e.classes]));
    expect(classes.get(typeIri(ns, "Booking"))).toBe("partial");
    expect(classes.get(typeIri(ns, "Room"))).toBe("editable");
  });

  it("REQ-016 setDiagramSlice: every element of the document can be a start", () => {
    for (const id of [...schema.entities.map((e) => e.id), ...ontology.linkTypes.map((l) => linkTypeIri(ns, l.apiName)), ...ontology.actionTypes.map((a) => actionTypeIri(ns, a.apiName))]) {
      const { entities, relations } = slicedSchema(schema, sliceOf(id));
      const ids = new Set(entities.map((e) => e.id));
      expect(relations.every((r) => ids.has(r.source) && ids.has(r.target)), id).toBe(true);
    }
  });
});
