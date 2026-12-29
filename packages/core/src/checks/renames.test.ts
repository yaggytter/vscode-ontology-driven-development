import { describe, expect, it } from "vitest";
import { buildAgentTools, buildContextSummary, objectOntologyToQuads, parseObjectOntology } from "../index";

// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology

const FILE = `objectOntology: 1
name: Lending
interfaces:
  Tracked:
    renamedFrom: Traced
    properties:
      state: { type: string }
objectTypes:
  Item:
    renamedFrom: Thing
    implements: [Tracked]
    primaryKey: itemId
    properties:
      itemId: { type: string }
      state: { type: string, renamedFrom: status }
  Shelf:
    primaryKey: shelfId
    properties:
      shelfId: { type: string }
linkTypes:
  itemShelf:
    renamedFrom: thingShelf
    from: { objectType: Item, name: shelf, cardinality: one }
    to: { objectType: Shelf, name: items, cardinality: many }
actionTypes:
  lendItem:
    renamedFrom: lendThing
    parameters:
      item: { type: objectRef, objectType: Item, required: true, renamedFrom: thing }
    rules:
      - { op: modifyObject, objectType: Item, object: item, set: { state: out } }
  returnItem:
    parameters:
      item: { type: objectRef, objectType: Item, required: true }
    rules:
      - { op: modifyObject, objectType: Item, object: item, set: { state: in } }
`;

/** `[text of the range, message]` of each error. */
function errorsIn(text: string): Array<[string, string]> {
  return parseObjectOntology(text)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => {
      expect(d.code).toBe("renamed-from-invalid");
      return [text.slice(d.range.start, d.range.end), d.message];
    });
}

describe("REQ-079 renamedFrom", () => {
  it("REQ-079 diagnoseDocument: reads the earlier name of each kind of element", () => {
    const { ontology, diagnostics } = parseObjectOntology(FILE);
    expect(diagnostics.filter((d) => d.severity !== "info")).toEqual([]);
    expect(ontology?.interfaces[0].renamedFrom).toBe("Traced");
    expect(ontology?.objectTypes[0].renamedFrom).toBe("Thing");
    expect(ontology?.objectTypes[0].properties[1].renamedFrom).toBe("status");
    expect(ontology?.linkTypes[0].renamedFrom).toBe("thingShelf");
    expect(ontology?.actionTypes[0].renamedFrom).toBe("lendThing");
    expect(ontology?.actionTypes[0].parameters[0].renamedFrom).toBe("thing");
    expect(ontology?.actionTypes[1]).not.toHaveProperty("renamedFrom");
  });

  it("REQ-079 diagnoseDocument: takes one without a value as not written", () => {
    const { ontology, diagnostics } = parseObjectOntology(FILE.replace("renamedFrom: lendThing", "renamedFrom:"));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(ontology?.actionTypes[0]).not.toHaveProperty("renamedFrom");
  });

  it.each([
    ["not a name", ["renamedFrom: lendThing", "renamedFrom: lend thing"], "lend thing", 'renamedFrom of action type lendItem must be the earlier API name, not "lend thing".'],
    ["its own name", ["renamedFrom: lendThing", "renamedFrom: lendItem"], "lendItem", "renamedFrom of lendItem is its name now. Write the earlier name."],
    ["an action that is still there", ["renamedFrom: lendThing", "renamedFrom: returnItem"], "returnItem", "renamedFrom of lendItem names returnItem, which is still there. Only a name that is gone can be an earlier name."],
    ["a property that is still there", ["renamedFrom: status", "renamedFrom: itemId"], "itemId", "renamedFrom of state names itemId, which is still there. Only a name that is gone can be an earlier name."],
  ])("REQ-079 diagnoseDocument: reports %s", (_, [from, to], at, message) => {
    expect(errorsIn(FILE.replace(from, to))).toEqual([[at, message]]);
  });

  it("REQ-079 diagnoseDocument: reports two elements with the same earlier name, at the second", () => {
    expect(errorsIn(FILE.replace("  returnItem:\n", "  returnItem:\n    renamedFrom: lendThing\n"))).toEqual([["lendThing", "lendItem also has renamedFrom: lendThing. One element can become only one."]]);
  });

  it("REQ-079 diagnoseDocument: the same name in another list is no problem", () => {
    expect(errorsIn(FILE.replace("renamedFrom: lendThing", "renamedFrom: Item").replace("renamedFrom: thing ", "renamedFrom: state "))).toEqual([]);
  });

  it("REQ-079 exportOntology: writes it to Turtle, not to the summary or the tools", () => {
    const ontology = parseObjectOntology(FILE).ontology!;
    const names = objectOntologyToQuads(ontology).filter((q) => q.predicate.value.endsWith("#renamedFrom")).map((q) => q.object.value);
    expect(names.sort()).toEqual(["Thing", "Traced", "lendThing", "status", "thing", "thingShelf"]);
    expect(`${buildContextSummary(ontology)}${JSON.stringify(buildAgentTools(ontology))}`).not.toMatch(/renamed|Traced|\b[tT]hing|status/);
  });
});
