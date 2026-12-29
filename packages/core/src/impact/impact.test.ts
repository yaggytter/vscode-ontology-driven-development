import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkObjectOntology } from "../check";
import type { ObjectOntology } from "../model";
import { analyzeImpact, type Impact } from "./impact";

// Ontology: actionTypes.analyzeImpact

const BOOKING = readFileSync(join(__dirname, "../../../vscode/samples/room-booking.oont.yaml"), "utf8");

function read(text: string): ObjectOntology {
  const { ontology, diagnostics } = checkObjectOntology(text);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return ontology as ObjectOntology;
}

/** The text with each `[old, new]` replaced; every old text must be there. */
function replaced(text: string, ...edits: Array<[string, string]>): string {
  return edits.reduce((result, [from, to]) => {
    expect(result).toContain(from);
    return result.replace(from, () => to);
  }, text);
}

function impactOf(before: string, after: string): Impact {
  return analyzeImpact(read(before), read(after));
}

function changes({ changed }: Impact): string[] {
  return changed.flatMap(({ element, change, parts }) => (parts.length === 0 ? [`${element} ${change}`] : parts.map((p) => `${element} ${p.text} ${p.change}`)));
}

function actions({ affected }: Impact): Record<string, string> {
  return Object.fromEntries(affected.map((a) => [a.element.slice("actionTypes.".length), `${a.certainty}: ${a.reasons.join("; ")}`]));
}

const LENDING = `objectOntology: 1
name: Lending
interfaces:
  Tracked:
    properties:
      state: { type: string, enum: [in, out] }
objectTypes:
  Item:
    implements: [Tracked]
    primaryKey: itemId
    properties:
      itemId: { type: string }
      state: { type: string, enum: [in, out] }
      weight: { type: integer }
  Shelf:
    primaryKey: shelfId
    properties:
      shelfId: { type: string }
      weight: { type: integer }
linkTypes:
  itemShelf:
    from: { objectType: Item, name: shelf, cardinality: one }
    to: { objectType: Shelf, name: items, cardinality: many }
actionTypes:
  addItem:
    parameters:
      itemId: { type: string, required: true }
      shelf: { type: objectRef, objectType: Shelf, required: true }
    rules:
      - { op: createObject, objectType: Item, set: { itemId: $itemId, state: in } }
      - { op: createLink, linkType: itemShelf, from: itemId, to: shelf }
    validations:
      - { description: Not too heavy., expr: "shelf.weight < 100" }
      - { description: The shelf is not full., expr: "shelf.items.size() < 10" }
  lendItem:
    parameters:
      item: { type: objectRef, objectType: Item, required: true }
    rules:
      - { op: modifyObject, objectType: Item, object: item, set: { state: out } }
    validations:
      - { description: Light enough., expr: "item.weight < 5" }
`;
const LENDING_CEL = LENDING.replace("name: Lending\n", "name: Lending\nexprLanguage: cel\n");

describe("REQ-057 analyzeImpact: what changed", () => {
  it("REQ-057 analyzeImpact: finds nothing between a version and itself", () => {
    expect(impactOf(BOOKING, BOOKING)).toEqual({ changed: [], affected: [], requirements: [], tools: [], isToolListReordered: false, breaking: { data: 0, tools: 0 } });
  });

  it("REQ-057 analyzeImpact: names a changed expression by the id of the validation, and leaves the tools as they are", () => {
    const impact = impactOf(BOOKING, replaced(BOOKING, ['"attendees <= room.capacity"', '"attendees <= room.capacity + 0"']));
    expect(changes(impact)).toEqual(["actionTypes.reserveRoom validations.capacity.expr modified"]);
    expect(actions(impact)).toEqual({ reserveRoom: "direct: changed itself" });
    expect(impact.requirements).toContain("REQ-003");
    expect(impact.tools).toEqual([]);
  });

  it("REQ-057 analyzeImpact: a condition added at the start is one addition", () => {
    const first = '      - { description: Not too heavy., expr: "shelf.weight < 100" }\n';
    const impact = impactOf(LENDING, replaced(LENDING, [first, `      - { description: The shelf is usable., expr: "shelf.weight > 0" }\n${first}`]));
    expect(changes(impact)).toEqual(["actionTypes.addItem validations[0] added"]);
  });

  it("REQ-057 analyzeImpact: a condition that gets an id is not a new condition", () => {
    const impact = impactOf(LENDING, replaced(LENDING, ["- { description: Not too heavy.", "- { id: weight, description: Not too heavy."]));
    expect(changes(impact)).toEqual(["actionTypes.addItem validations.weight.id added"]);
  });

  it("REQ-057 analyzeImpact: a changed condition without an id is found by its number", () => {
    const impact = impactOf(LENDING, replaced(LENDING, ["shelf.items.size() < 10", "shelf.items.size() < 20"]));
    expect(changes(impact)).toEqual(["actionTypes.addItem validations[1].expr modified"]);
  });

  it("REQ-057 analyzeImpact: another order of conditions, parameters and enum values is no change, only the tools say so", () => {
    const [first, second] = ['      - { description: Not too heavy., expr: "shelf.weight < 100" }\n', '      - { description: The shelf is not full., expr: "shelf.items.size() < 10" }\n'];
    const impact = impactOf(LENDING, replaced(LENDING, [first + second, second + first], ["enum: [in, out]", "enum: [out, in]"]));
    expect(impact).toMatchObject({ changed: [], affected: [], tools: [{ name: "addItem", change: "reordered", parts: [] }] });
  });

  it("REQ-057 analyzeImpact: another order of action types only changes the list of tools", () => {
    const start = LENDING.indexOf("  addItem:");
    const middle = LENDING.indexOf("  lendItem:");
    const swapped = LENDING.slice(0, start) + LENDING.slice(middle) + LENDING.slice(start, middle);
    expect(impactOf(LENDING, swapped)).toMatchObject({ changed: [], tools: [], isToolListReordered: true });
  });

  it("REQ-057 analyzeImpact: another order of rules is a change", () => {
    const rules = ["      - { op: createObject, objectType: Item, set: { itemId: $itemId, state: in } }\n", "      - { op: createLink, linkType: itemShelf, from: itemId, to: shelf }\n"];
    const impact = impactOf(LENDING, replaced(LENDING, [rules.join(""), [...rules].reverse().join("")]));
    expect(changes(impact)).toEqual(["actionTypes.addItem rules.order modified"]);
  });

  it.each([
    ["exprLanguage", LENDING, LENDING_CEL, "ontology exprLanguage added"],
    ["a unit", LENDING, replaced(LENDING, ["weight: { type: integer }", "weight: { type: integer, unit: kg }"]), "objectTypes.Item properties.weight.unit added"],
    ["a list type", LENDING, replaced(LENDING, ["weight: { type: integer }", 'weight: { type: "integer[]" }']), "objectTypes.Item properties.weight.type modified"],
    ["a side of a link", LENDING, replaced(LENDING, ["name: shelf, cardinality: one", "name: shelf, cardinality: many"]), "linkTypes.itemShelf from.cardinality modified"],
    ["a value that is set", LENDING, replaced(LENDING, ["set: { state: out }", "set: { state: in }"]), "actionTypes.lendItem rules[0].set.state modified"],
    ["callers", LENDING, replaced(LENDING, ["  lendItem:\n", "  lendItem:\n    callers: [user]\n"]), "actionTypes.lendItem callers added"],
    ["a trigger", LENDING, replaced(LENDING, ["  lendItem:\n", "  lendItem:\n    callers: [system]\n    trigger: { kind: event, description: At noon. }\n"]), "actionTypes.lendItem trigger added"],
    ["an example", BOOKING, replaced(BOOKING, ["input: { attendees: 4 }", "input: { attendees: 3 }"]), "actionTypes.reserveRoom examples.定員ちょうどは通る.input.attendees modified"],
    ["an object", BOOKING, replaced(BOOKING, ["capacity: 4", "capacity: 6"], ["input: { attendees: 5 }", "input: { attendees: 7 }"]), "objects.Room R-A.capacity modified"],
  ])("REQ-057 analyzeImpact: compares %s", (_, before, after, expected) => {
    expect(changes(impactOf(before, after))).toContain(expected);
  });

  it("REQ-057 analyzeImpact: ignores x- fields and layout", () => {
    expect(impactOf(LENDING, `# A comment\n${LENDING.replace("  lendItem:\n", "  lendItem:\n    x-owner: desk\n\n")}`).changed).toEqual([]);
  });

  it("REQ-057 analyzeImpact: sees a value for a property that has the name of a field of the format", () => {
    const named = replaced(LENDING, ["weight: { type: integer }", "weight: { type: integer }\n      extensions: { type: string }\n      isArray: { type: string }\n      enumValues: { type: string }"]);
    const withSet = (value: string): string => replaced(named, ["set: { state: out }", `set: { state: out, extensions: ${value}, isArray: ${value}, enumValues: ${value} }`]);
    expect(changes(impactOf(withSet("a"), withSet("b")))).toEqual(["extensions", "isArray", "enumValues"].map((name) => `actionTypes.lendItem rules[0].set.${name} modified`));
  });

  it("REQ-057 analyzeImpact: the order of given objects and of linked objects is no change, that of a list property is", () => {
    const withData = (given: string, items: string, tags: string): string =>
      `${replaced(LENDING, ["weight: { type: integer }", 'weight: { type: integer }\n      tags: { type: "string[]" }'], ["  lendItem:\n", `  lendItem:\n    examples:\n      - { name: a, given: { Item: [${given}] }, input: { item: I-1 }, expect: accepted }\n`])}objects:
  Item:
    - { itemId: I-1, state: in, tags: [${tags}] }
    - { itemId: I-2, state: in }
  Shelf:
    - { shelfId: S-1, items: [${items}] }
`;
    const [first, second] = ["{ itemId: I-1, state: in }", "{ itemId: I-2, state: out }"];
    const before = withData(`${first}, ${second}`, "I-1, I-2", "a, b");
    expect(changes(impactOf(before, withData(`${second}, ${first}`, "I-2, I-1", "a, b")))).toEqual([]);
    expect(changes(impactOf(before, withData(`${first}, { itemId: I-2, state: in }`, "I-1", "b, a")))).toEqual([
      "actionTypes.lendItem examples.a.given.Item.I-2.state modified",
      "objects.Item I-1.tags modified",
      "objects.Shelf S-1.items modified",
    ]);
  });

  it("REQ-057 analyzeImpact: keeps apart objects without a key or with the same key", () => {
    const objects = (weight: number): string => `${LENDING}objects:\n  Item:\n    - { itemId: I-1, weight: 1 }\n    - { itemId: I-1, weight: ${weight} }\n`;
    const [before, after] = [2, 3].map((weight) => checkObjectOntology(objects(weight)).ontology as ObjectOntology);
    expect(changes(analyzeImpact(before, after))).toEqual(["objects.Item [1].weight modified"]);
  });

  it("REQ-057 analyzeImpact: everything is new without an earlier version", () => {
    const impact = analyzeImpact(undefined, read(LENDING));
    expect(changes(impact)).toEqual(["ontology added", "objectTypes.Item added", "objectTypes.Shelf added", "interfaces.Tracked added", "linkTypes.itemShelf added", "actionTypes.addItem added", "actionTypes.lendItem added"]);
    expect(impact.tools.map((t) => `${t.name} ${t.change}`)).toEqual(["addItem added", "lendItem added"]);
  });
});

describe("REQ-057 analyzeImpact: the action types affected", () => {
  it("REQ-057 analyzeImpact: a property reaches those that set it or read it, and no others", () => {
    const impact = impactOf(BOOKING, replaced(BOOKING, ["enum: [active, suspended]", "enum: [active, suspended, closed]"]));
    expect(actions(impact)).toEqual({ reserveRoom: "direct: allowed from Room.status; expression uses Room.status", suspendRoom: "direct: sets Room.status" });
  });

  it("REQ-057 analyzeImpact: a status reaches every action that sets it", () => {
    const impact = impactOf(BOOKING, replaced(BOOKING, ["enum: [reserved, inUse, cancelled, released]", "enum: [reserved, inUse, cancelled, released, lost]"]));
    expect(Object.keys(actions(impact))).toEqual(["reserveRoom", "cancelBooking", "checkIn", "releaseNoShow"]);
    expect(actions(impact).cancelBooking).toBe("direct: sets Booking.status; allowed from Booking.status; expression uses Booking.status");
  });

  it("REQ-057 analyzeImpact: a description reaches the expression that reads the property, not the tools", () => {
    const impact = impactOf(BOOKING, replaced(BOOKING, ["Maximum number of attendees.", "Seats."]));
    expect(actions(impact)).toEqual({ reserveRoom: "expression: expression uses Room.capacity" });
    expect(impact.affected[0].via).toEqual(["objectTypes.Room.capacity"]);
    expect(impact.tools).toEqual([]);
  });

  it("REQ-057 analyzeImpact: follows expressions by type in CEL, and only by the word elsewhere", () => {
    const edit: [string, string] = ["weight: { type: integer }", "weight: { type: integer, unit: kg }"];
    expect(actions(impactOf(LENDING_CEL, replaced(LENDING_CEL, edit)))).toEqual({ lendItem: "expression: expression uses Item.weight" });
    expect(actions(impactOf(LENDING, replaced(LENDING, edit)))).toEqual({
      addItem: 'textMatch: text match: an expression has ".weight"',
      lendItem: 'textMatch: text match: an expression has ".weight"',
    });
  });

  it("REQ-057 analyzeImpact: sees what is read inside has() and exists()", () => {
    const withMacros = replaced(LENDING_CEL, ["shelf.items.size() < 10", "!shelf.items.exists(i, has(i.weight) && i.state == 'out')"]);
    expect(actions(impactOf(withMacros, replaced(withMacros, ["weight: { type: integer }", "weight: { type: integer, unit: kg }"]))).addItem).toBe("expression: expression uses Item.weight");
  });

  it("REQ-057 analyzeImpact: a link reaches those that make it and those that read either end", () => {
    const impact = impactOf(LENDING_CEL, replaced(LENDING_CEL, ["  itemShelf:\n", "  itemShelf:\n    description: Where it is.\n"]));
    expect(actions(impact)).toEqual({ addItem: "direct: links itemShelf; expression uses Shelf.items" });
  });

  it("REQ-057 analyzeImpact: an interface reaches the actions of the types that implement it", () => {
    const impact = impactOf(LENDING, replaced(LENDING, ["  Tracked:\n    properties:\n      state: { type: string,", "  Tracked:\n    properties:\n      state: { type: string, description: Where.,"]));
    expect(actions(impact)).toEqual({ addItem: "indirect: sets Item.state, through Tracked", lendItem: "indirect: sets Item.state, through Tracked" });
  });

  it("REQ-057 analyzeImpact: a property that becomes required reaches those that create the object", () => {
    const impact = impactOf(LENDING_CEL, replaced(LENDING_CEL, ["weight: { type: integer }", "weight: { type: integer, required: true }"]));
    expect(actions(impact).addItem).toBe("direct: creates Item");
  });

  it("REQ-057 analyzeImpact: the primary key reaches those that take the object", () => {
    const impact = impactOf(LENDING, replaced(LENDING, ["shelfId: { type: string }", "shelfId: { type: integer }"]));
    expect(actions(impact).addItem).toBe("direct: takes Shelf");
    expect(impact.tools).toEqual([{ name: "addItem", change: "modified", parts: ["inputSchema"], breaks: true }]);
  });

  it("REQ-057 analyzeImpact: a requirement reaches the actions and conditions that name it", () => {
    const impact = impactOf(BOOKING, replaced(BOOKING, ["  REQ-006:", "  REQ-099: { title: New }\n  REQ-006:"], ["requirements: [REQ-005]\n        expr", "requirements: [REQ-005, REQ-099]\n        expr"]));
    expect(actions(impact)).toEqual({ checkIn: "direct: changed itself; names REQ-099" });
    expect(impact.requirements).toEqual(["REQ-005", "REQ-099"]);
  });

  it("REQ-057 analyzeImpact: a removed link reaches the action that used to make it", () => {
    const without = replaced(LENDING, [LENDING.slice(LENDING.indexOf("linkTypes:"), LENDING.indexOf("actionTypes:")), ""], ["      - { op: createLink, linkType: itemShelf, from: itemId, to: shelf }\n", ""]);
    expect(actions(impactOf(LENDING, without)).addItem).toContain("links itemShelf");
  });
});

describe("REQ-057 analyzeImpact: code and tools", () => {
  const after = replaced(LENDING, ["set: { state: out }", "set: { state: in }"], ["Not too heavy.", "Light."]);
  const file = (path: string, text: string, isTest = false) => ({ path, text, isTest });

  it("REQ-057 analyzeImpact: gives the places that name the elements, and the actions that no comment names", () => {
    const code = [file("b.test.ts", "\n// Ontology: actionTypes.lendItem", true), file("a.ts", "// Ontology: actionTypes.lendItem, objectTypes.Shelf")];
    const impact = analyzeImpact(read(LENDING), read(after), code);
    expect(impact.code).toEqual([
      { element: "actionTypes.lendItem", path: "a.ts", line: 1, test: false },
      { element: "actionTypes.lendItem", path: "b.test.ts", line: 2, test: true },
    ]);
    expect(impact.untraced).toEqual(["actionTypes.addItem"]);
  });

  it("REQ-057 analyzeImpact: says that a tool is gone because of callers, and that it came for the same reason", () => {
    const forUsers = replaced(LENDING, ["  lendItem:\n", "  lendItem:\n    callers: [user]\n"]);
    expect(impactOf(LENDING, forUsers).tools).toEqual([{ name: "lendItem", change: "removed", parts: [], reason: "callers", breaks: true }]);
    expect(impactOf(forUsers, LENDING).tools).toEqual([{ name: "lendItem", change: "added", parts: [], reason: "callers", breaks: false }]);
  });

  it("REQ-057 analyzeImpact: compares the description, the inputs and the annotations of a tool", () => {
    const changed = replaced(LENDING, ["  lendItem:\n    parameters:\n", "  lendItem:\n    reversible: false\n    parameters:\n      note: { type: string }\n"]);
    expect(impactOf(LENDING, changed).tools).toEqual([{ name: "lendItem", change: "modified", parts: ["description", "inputSchema", "annotations"], breaks: false }]);
  });
});
