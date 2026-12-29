// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseObjectOntology, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { describe, expect, it, vi } from "vitest";
import { buildActionViews } from "../../src/objectOntology/actionView";
import type { SchemaEntity, SchemaModel } from "../../src/rdf/schemaModel";
import type { UiStrings } from "../../src/shared/messages";
import { renderActionCards } from "./actionCard";
import { renderEntitySelection, type InspectorCallbacks } from "./inspector";

// Ontology: actionTypes.setDiagramSlice

const TEMPLATES: Record<string, string> = { cardChanges: "Changes {0}", cardCreates: "Creates {0}", cardLinks: "Links: {0}" };
const strings = new Proxy({} as UiStrings, { get: (_, key) => TEMPLATES[String(key)] ?? String(key) });
const ontology = parseObjectOntology(readFileSync(join(__dirname, "..", "..", "samples", "room-booking.oont.yaml"), "utf8")).ontology as ObjectOntology;
const actions = buildActionViews(ontology);

function cardOf(apiName: string): HTMLElement {
  const container = document.createElement("div");
  renderActionCards(container, strings, actions.filter((a) => a.apiName === apiName), vi.fn());
  return container;
}

describe("the page of an action type", () => {
  it("REQ-016 setDiagramSlice: says what it does, changes, needs and causes, in this order", () => {
    const card = cardOf("reserveRoom");
    expect(Array.from(card.querySelectorAll("h5")).map((e) => e.textContent)).toEqual(["cardDoesLabel", "cardEffectsLabel", "actionAllowedFromLabel", "actionValidationsLabel", "actionSideEffectsLabel", "requirementsLabel", "actionExamplesLabel"].filter((label) => card.textContent?.includes(label)));
    expect(card.textContent).toContain("Creates Booking");
    expect(card.textContent).toContain("Links: ");
  });

  it("REQ-016 setDiagramSlice: says in which states the action can run", () => {
    expect(cardOf("cancelBooking").textContent).toContain("booking.status = reserved");
  });

  it("REQ-016 setDiagramSlice: folds the expressions away", () => {
    const card = cardOf("cancelBooking");
    const folded = card.querySelector("details");
    expect(folded?.open).toBe(false);
    expect(folded?.textContent).toContain("booking.startsAt");
    folded?.remove();
    expect(card.textContent).not.toContain("now < booking.startsAt");
  });
});

describe("a type that only shows who the other side is", () => {
  const entity = { id: "urn:x#Room", name: "Room", icon: "R", isPartial: true, origin: "objectType", properties: [{ iri: "urn:x#Room.roomId", name: "roomId", type: "string", provenance: "declared" }], instanceCount: 0 } as unknown as SchemaEntity;
  const schema: SchemaModel = { entities: [entity], relations: [], unattachedProperties: [], isEmpty: false };

  it("REQ-016 setDiagramSlice: has nothing to edit, and a button to see what belongs to it", () => {
    const container = document.createElement("div");
    const onClick = vi.fn();
    renderEntitySelection(container, strings, schema, entity, { onRevealInSource: vi.fn(), sliceButtons: () => [{ label: "expand", onClick }] } as unknown as InspectorCallbacks, true);
    expect(container.querySelectorAll("input, textarea, select, .inspector-delete-btn, .inspector-add-property-btn")).toHaveLength(0);
    expect(container.textContent).toContain("slicePartialHint");
    Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "expand")?.click();
    expect(onClick).toHaveBeenCalledOnce();
  });
});
