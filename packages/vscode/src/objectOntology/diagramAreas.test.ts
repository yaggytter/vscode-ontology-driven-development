// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { actionTypeIri, linkTypeIri, parseObjectOntology, typeIri, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { describe, expect, it, vi } from "vitest";
import type { UiStrings } from "../shared/messages";
import { areaMapSchema } from "../../webview/graph/areaSchema";
import { schemaToElements } from "../../webview/graph/elements";
import { slicedSchema } from "../../webview/graph/sliceSchema";
import { renderAreaActions, renderAreaList } from "../../webview/panels/areas";
import { searchSchema } from "../../webview/searchModel";
import { buildActionViews } from "./actionView";
import { buildAreaMap, diagramAreas } from "./diagramAreas";
import { buildDiagramSlice, type DiagramSlice } from "./diagramSlice";
import { objectOntologyToSchemaModel } from "./toSchemaModel";

// Ontology: actionTypes.showAreaMap, actionTypes.openArea

const ontology = parseObjectOntology(readFileSync(join(__dirname, "..", "..", "samples", "support-desk.oont.yaml"), "utf8")).ontology as ObjectOntology;
const ns = ontology.namespace;
const schema = objectOntologyToSchemaModel(ontology);
const areas = diagramAreas(ontology);
const strings = new Proxy({} as UiStrings, { get: (_, key) => ({ areaAutoLabel: "{0} (auto)", areaCounts: "{0} types, {1} actions", areaLinkCount: "{0} links" })[String(key)] ?? String(key) });

describe("buildAreaMap", () => {
  const count = ontology.objectTypes.length;

  it("REQ-017 showAreaMap: only when there are more object types than the setting says", () => {
    expect(buildAreaMap(ontology, count)).toBeUndefined();
    expect(buildAreaMap(ontology, count - 1)).toEqual(areas);
  });

  it("REQ-017 showAreaMap: one area is no map", () => {
    const booking = parseObjectOntology(readFileSync(join(__dirname, "..", "..", "samples", "room-booking.oont.yaml"), "utf8")).ontology as ObjectOntology;
    expect(diagramAreas(booking)).toHaveLength(1);
    expect(buildAreaMap(booking, 0)).toBeUndefined();
  });
});

describe("an area", () => {
  const sliceOf = (id: string): DiagramSlice | undefined => buildDiagramSlice(ontology, [id]);

  it("REQ-017 openArea: draws its types as they are and the links inside it", () => {
    for (const area of areas) {
      const drawn = slicedSchema(schema, sliceOf(area.id) as DiagramSlice);
      expect(drawn.entities.map((e) => e.id)).toEqual(expect.arrayContaining(area.typeIds));
      expect(drawn.entities.some((e) => e.isPartial)).toBe(false);
      const ids = new Set(drawn.entities.map((e) => e.id));
      const inside = ontology.linkTypes.filter((l) => ids.has(typeIri(ns, l.from.objectType)) && ids.has(typeIri(ns, l.to.objectType)));
      expect(drawn.relations.filter((r) => r.kind === "linkType").map((r) => r.id).sort()).toEqual(inside.map((l) => linkTypeIri(ns, l.apiName)).sort());
    }
  });

  it("REQ-017 openArea: is found by any of its types after an edit gave it another name", () => {
    const [{ typeIds, id }] = areas;
    for (const type of typeIds) {
      expect(sliceOf(`area:${type}`)?.area?.id).toBe(id);
    }
    expect(sliceOf(`area:${typeIri(ns, "Gone")}`)).toBeUndefined();
  });
});

describe("the interfaces of an area", () => {
  it("REQ-017 openArea: are those that its types implement, with their parents", () => {
    const text = `objectOntology: 1
name: Test
interfaces:
  Thing: { properties: { id: { type: string } } }
  Tracked: { extends: [Thing], properties: { id: { type: string } } }
  Unused: { properties: { id: { type: string } } }
objectTypes:
  A: { primaryKey: id, implements: [Tracked], properties: { id: { type: string } } }
`;
    const tracked = parseObjectOntology(text).ontology as ObjectOntology;
    expect(diagramAreas(tracked)[0].drawnIds).toEqual(["A", "Tracked", "Thing"].map((name) => typeIri(tracked.namespace, name)));
  });
});

describe("the map", () => {
  const map = areaMapSchema(schema, areas, strings);

  it("REQ-017 showAreaMap: has a box for each area, with what is in it", () => {
    expect(map.entities.map((e) => e.name)).toEqual(areas.map((a) => `${a.name} (auto)`));
    const [node] = schemaToElements(map, new Set());
    expect(node.data.displayLabel).toBe(`${areas[0].name} (auto)\n${areas[0].typeIds.length} types, ${areas[0].actionIds.length} actions`);
    expect(node.data.rowValueIds).toEqual(areas[0].typeIds);
    expect(node.classes).toBe("area");
  });

  it("REQ-017 showAreaMap: counts the links between two areas, in both directions", () => {
    const areaOf = (type: string): string | undefined => areas.find((a) => a.typeIds.includes(typeIri(ns, type)))?.id;
    const between = ontology.linkTypes.filter((l) => areaOf(l.from.objectType) !== areaOf(l.to.objectType));
    expect(between.length).toBeGreaterThan(0);
    expect(map.relations.map((r) => r.name)).toEqual([`${between.length} links`]);
  });

  it("REQ-017 showAreaMap: the search finds areas as areas", () => {
    expect(searchSchema(map, areas[0].name)[0]).toMatchObject({ id: areas[0].id, isArea: true, meta: map.entities[0].area?.counts });
  });

  it("REQ-017 showAreaMap, openArea: areas and actions are buttons", () => {
    const [container, onPick] = [document.createElement("div"), vi.fn()];
    renderAreaList(container, strings, areas, onPick);
    container.querySelectorAll("button")[1].click();
    renderAreaActions(container, strings, areas[0], buildActionViews(ontology), onPick);
    expect(container.querySelectorAll("button")).toHaveLength(areas[0].actionIds.length);
    container.querySelector("button")?.click();
    expect(onPick.mock.calls).toEqual([[areas[1].id], [areas[0].actionIds[0]]]);
    expect(areas[0].actionIds[0]).toBe(actionTypeIri(ns, ontology.actionTypes.map((a) => a.apiName).find((n) => areas[0].actionIds.includes(actionTypeIri(ns, n))) ?? ""));
  });
});
