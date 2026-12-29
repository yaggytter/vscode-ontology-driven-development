import { describe, expect, it } from "vitest";
import { checkObjectOntology } from "../check";
import type { ObjectOntology } from "../model";
import { analyzeImpact, type Impact } from "./impact";

// Ontology: actionTypes.analyzeImpact

const V1 = `objectOntology: 1
name: Lending
exprLanguage: cel
interfaces:
  Tracked:
    properties:
      note: { type: string }
objectTypes:
  Item:
    primaryKey: itemId
    titleProperty: label
    properties:
      itemId: { type: string }
      label: { type: string }
      state: { type: string, enum: [in, out] }
      weight: { type: integer }
  Shelf:
    primaryKey: shelfId
    properties:
      shelfId: { type: string }
linkTypes:
  itemShelf:
    from: { objectType: Item, name: shelf, cardinality: many }
    to: { objectType: Shelf, name: items, cardinality: many }
actionTypes:
  lendItem:
    reversible: true
    reversedBy: [returnItem]
    parameters:
      item: { type: objectRef, objectType: Item, required: true }
      reason: { type: string, enum: [work, home] }
      days: { type: integer }
    rules:
      - { op: modifyObject, objectType: Item, object: item, set: { state: out } }
    validations:
      - { id: isIn, description: The item is in., expr: "item.state == 'in'" }
    examples:
      - { name: a, input: { item: I-1, days: 3 }, expect: accepted }
  returnItem:
    parameters:
      item: { type: objectRef, objectType: Item, required: true }
    rules:
      - { op: modifyObject, objectType: Item, object: item, set: { state: in } }
objects:
  Item:
    - { itemId: I-1, label: Lamp, state: in }
`;

type Edit = [string | RegExp, string];

function edited(...edits: Edit[]): string {
  return edits.reduce((text, [from, to]) => {
    const result = text.replace(from, () => to);
    expect(result).not.toBe(text);
    return result;
  }, V1);
}

function impactOf(after: string, before = V1): Impact {
  const [old, current] = [before, after].map((text) => {
    const { ontology, diagnostics } = checkObjectOntology(text);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return ontology as ObjectOntology;
  });
  return analyzeImpact(old, current);
}

/** "objectTypes.Item: data" for each changed element, and the tools that break. */
function marks(impact: Impact): string[] {
  return [
    ...impact.changed.map((c) => `${c.element}: ${[...c.breaks, ...(c.isBehavior ? ["behavior"] : [])].join(", ") || "-"}`),
    ...impact.tools.filter((t) => t.breaks).map((t) => `tool ${t.name}`),
  ];
}

describe("REQ-058 analyzeImpact: marks for breaking changes", () => {
  it.each<[string, Edit[], string[]]>([
    ["a value taken from enum", [["enum: [in, out]", "enum: [in, out, lost]"]], ["objectTypes.Item: -"]],
    ["an optional property", [["weight: { type: integer }", "weight: { type: integer }\n      color: { type: string }"]], ["objectTypes.Item: -"]],
    ["a description", [["weight: { type: integer }", "weight: { type: integer, description: In kg. }"]], ["objectTypes.Item: -"]],
    ["a property that is gone", [["      weight: { type: integer }\n", ""]], ["objectTypes.Item: data"]],
    ["a type", [["weight: { type: integer }", "weight: { type: string }"]], ["objectTypes.Item: data"]],
    ["a list", [["weight: { type: integer }", 'weight: { type: "integer[]" }']], ["objectTypes.Item: data"]],
    ["a new enum", [["label: { type: string }", "label: { type: string, enum: [Lamp] }"]], ["objectTypes.Item: data"]],
    ["a property that becomes required", [["label: { type: string }", "label: { type: string, required: true }"]], ["objectTypes.Item: data"]],
    ["a property that is no longer required", [["label: { type: string }", "label: { type: string, required: false }"]], []],
    ["a new required property", [["weight: { type: integer }", "weight: { type: integer }\n      color: { type: string, required: true }"], ["label: Lamp,", "label: Lamp, color: red,"]], ["objectTypes.Item: data", "objects.Item: -"]],
    ["the primary key", [["primaryKey: itemId", "primaryKey: label"], ["item: I-1", "item: Lamp"]], ["objectTypes.Item: data", "actionTypes.lendItem: -", "objects.Item: -"]],
    ["one instead of many", [["name: shelf, cardinality: many", "name: shelf, cardinality: one"]], ["linkTypes.itemShelf: data"]],
    ["the end of a link", [["{ objectType: Shelf, name: items", "{ objectType: Item, name: items"]], ["linkTypes.itemShelf: data"]],
    ["a link that is gone", [[/linkTypes:[^]*?(?=actionTypes:)/, ""]], ["linkTypes.itemShelf: data"]],
    ["a property of an interface", [["note: { type: string }", "note: { type: integer }"]], ["interfaces.Tracked: -"]],
    ["a condition", [["item.state == 'in'", "item.state != 'out'"]], ["actionTypes.lendItem: behavior"]],
    ["a side effect", [["    examples:\n", "    sideEffects: [Sends a mail.]\n    examples:\n"]], ["actionTypes.lendItem: behavior"]],
    ["what a rule sets", [["set: { state: in }", "set: { state: out }"]], ["actionTypes.returnItem: behavior"]],
    ["the requirement of a condition", [["id: isIn, description: The item is in.,", "id: isIn, description: The item is in., requirements: [REQ-1],"], ["exprLanguage: cel\n", "exprLanguage: cel\nrequirements: { REQ-1: Lend }\n"]], ["requirements.REQ-1: -", "actionTypes.lendItem: -"]],
    ["the id of a condition", [["id: isIn,", "id: mustBeIn,"]], ["actionTypes.lendItem: -"]],
    ["the id and the requirement of a condition", [["id: isIn, description: The item is in.,", "id: mustBeIn, description: The item is in., requirements: [REQ-1],"], ["exprLanguage: cel\n", "exprLanguage: cel\nrequirements: { REQ-1: Lend }\n"]], ["requirements.REQ-1: -", "actionTypes.lendItem: -"]],
    ["the id and the expression of a condition", [["id: isIn, description: The item is in., expr: \"item.state == 'in'\"", "id: mustBeIn, description: The item is in., expr: \"item.state != 'out'\""]], ["actionTypes.lendItem: behavior"]],
    ["the name of a link end", [["name: items,", "name: things,"]], ["linkTypes.itemShelf: -"]],
    ["an optional input", [["days: { type: integer }", "days: { type: integer }\n      note: { type: string }"]], ["actionTypes.lendItem: -"]],
    ["an input that is gone", [["      reason: { type: string, enum: [work, home] }\n", ""]], ["actionTypes.lendItem: tools", "tool lendItem"]],
    ["the type of an input", [["days: { type: integer }", "days: { type: decimal }"]], ["actionTypes.lendItem: tools", "tool lendItem"]],
    ["an input that becomes required", [["days: { type: integer }", "days: { type: integer, required: true }"]], ["actionTypes.lendItem: tools", "tool lendItem"]],
    ["a value of an input that is gone", [["enum: [work, home]", "enum: [work]"]], ["actionTypes.lendItem: tools", "tool lendItem"]],
    ["a new value of an input", [["enum: [work, home]", "enum: [work, home, trip]"]], ["actionTypes.lendItem: -"]],
    ["the person who acts", [["days: { type: integer }", "days: { type: integer }\n      by: { type: objectRef, objectType: Shelf, from: actor }"], ["name: a, input", "name: a, actor: S-1, input"], ["objects:\n", "objects:\n  Shelf: [{ shelfId: S-1 }]\n"]], ["objects.Shelf: -", "actionTypes.lendItem: -"]],
    ["an action that agents may no longer call", [["  returnItem:\n", "  returnItem:\n    callers: [user]\n"]], ["actionTypes.returnItem: tools", "tool returnItem"]],
    ["the type that an input takes", [["  returnItem:\n    parameters:\n      item: { type: objectRef, objectType: Item, required: true }\n    rules:\n      - { op: modifyObject, objectType: Item, object: item, set: { state: in } }", "  returnItem:\n    parameters:\n      item: { type: objectRef, objectType: Shelf, required: true }"]], ["actionTypes.returnItem: tools, behavior", "tool returnItem"]],
  ])("REQ-058 analyzeImpact: %s", (_, edits, expected) => {
    const found = marks(edits.length > 0 && _ === "a property that is no longer required" ? impactOf(V1.replace("label: { type: string }", "label: { type: string, required: false }")) : impactOf(edited(...edits)));
    expect([...found].sort()).toEqual([...expected].sort());
  });

  it("REQ-058 analyzeImpact: a key of another type breaks the tools that take the object, although their actions did not change", () => {
    const impact = impactOf(edited(["itemId: { type: string }", "itemId: { type: integer }"], ["item: I-1", "item: 1"], ["itemId: I-1", "itemId: 1"]));
    expect(marks(impact)).toEqual(expect.arrayContaining(["objectTypes.Item: data", "tool lendItem", "tool returnItem"]));
    expect(impact.breaking).toEqual({ data: 1, tools: 2 });
  });
});

describe("REQ-058 analyzeImpact: another id for a condition", () => {
  it("REQ-058 analyzeImpact: shows the old and the new id", () => {
    expect(impactOf(edited(["id: isIn,", "id: mustBeIn,"])).changed[0].parts).toEqual([{ path: ["validations", "mustBeIn", "id"], change: "modified", values: { old: "isIn", new: "mustBeIn" }, text: "validations.mustBeIn.id" }]);
  });
});

describe("REQ-058 analyzeImpact: renamed elements", () => {
  const RENAMED_ACTION: Edit[] = [["  returnItem:\n", "  bringBack:\n    renamedFrom: returnItem\n"], ["reversedBy: [returnItem]", "reversedBy: [bringBack]"]];

  it("REQ-058 analyzeImpact: an action is one change, and those that refer to it did not change", () => {
    const impact = impactOf(edited(...RENAMED_ACTION));
    expect(impact.changed).toEqual([{ element: "actionTypes.bringBack", change: "modified", renamedFrom: "returnItem", parts: [], breaks: ["tools"], isBehavior: false }]);
    expect(impact.affected.map((a) => a.element)).toEqual(["actionTypes.bringBack"]);
    expect(impact.tools).toEqual([
      { name: "lendItem", change: "modified", parts: ["description"], breaks: false },
      { name: "bringBack", change: "renamed", renamedFrom: "returnItem", parts: ["description"], breaks: true },
    ]);
  });

  it("REQ-058 analyzeImpact: what else changed in a renamed action still shows", () => {
    const impact = impactOf(edited(...RENAMED_ACTION, ["set: { state: in }", "set: { state: out }"]));
    expect(impact.changed[0]).toMatchObject({ renamedFrom: "returnItem", parts: [{ text: "rules[0].set.state" }], breaks: ["tools"], isBehavior: true });
  });

  it("REQ-058 analyzeImpact: a type and a property are followed through links, rules, parameters and data", () => {
    const renamed = V1.replaceAll("objectType: Item", "objectType: Thing")
      .replace("  Item:\n    primaryKey", "  Thing:\n    renamedFrom: Item\n    primaryKey")
      .replace("objects:\n  Item:", "objects:\n  Thing:")
      .replace("state: { type: string, enum", "status: { type: string, renamedFrom: state, enum")
      .replaceAll("set: { state:", "set: { status:")
      .replace("label: Lamp, state: in", "label: Lamp, status: in")
      .replace("item.state ==", "item.status ==");
    const impact = impactOf(renamed);
    expect(impact.changed.map((c) => [c.element, c.renamedFrom, c.parts.map((p) => `${p.text} ${p.change}`)])).toEqual([
      ["objectTypes.Thing", "Item", ["properties.status renamed"]],
      ["actionTypes.lendItem", undefined, ["validations.isIn.expr modified"]],
    ]);
    expect(impact.changed[0].breaks).toEqual(["data"]);
    expect(impact.affected.map((a) => [a.element, a.reasons])).toEqual([
      ["actionTypes.lendItem", ["changed itself", "modifies Thing", "takes Thing", "sets Thing.status", "expression uses Thing.status"]],
      ["actionTypes.returnItem", ["modifies Thing", "takes Thing", "sets Thing.status"]],
    ]);
  });

  it("REQ-058 analyzeImpact: a key, a title and a parameter keep their references", () => {
    const renamed = V1.replace("primaryKey: itemId\n    titleProperty: label", "primaryKey: id\n    titleProperty: title")
      .replace("itemId: { type: string }\n      label: { type: string }", "id: { type: string, renamedFrom: itemId }\n      title: { type: string, renamedFrom: label }")
      .replace("- { itemId: I-1, label:", "- { id: I-1, title:")
      .replace("days: { type: integer }", "length: { type: integer, renamedFrom: days }")
      .replace("days: 3", "length: 3");
    const impact = impactOf(renamed);
    expect(impact.changed.map((c) => [c.element, c.parts.map((p) => `${p.values?.old} → ${p.values?.new}`), c.breaks])).toEqual([
      ["objectTypes.Item", ["itemId → id", "label → title"], ["data"]],
      ["actionTypes.lendItem", ["days → length"], ["tools"]],
    ]);
  });

  it("REQ-058 analyzeImpact: a link is one change", () => {
    const impact = impactOf(edited(["  itemShelf:\n", "  storedOn:\n    renamedFrom: itemShelf\n"]));
    expect(impact.changed).toEqual([{ element: "linkTypes.storedOn", change: "modified", renamedFrom: "itemShelf", parts: [], breaks: ["data"], isBehavior: false }]);
  });

  it("REQ-058 analyzeImpact: ignores renamedFrom when the earlier version does not have the name, or already has the new one", () => {
    const [once] = [edited(...RENAMED_ACTION)];
    expect(impactOf(once, once).changed).toEqual([]);
    expect(impactOf(once.replace("    renamedFrom: returnItem\n", ""), once).changed).toEqual([]);
    const both = edited(["objects:\n", "  bringBack:\n    parameters:\n      item: { type: objectRef, objectType: Item, required: true }\nobjects:\n"]);
    expect(impactOf(once, both).changed.map((c) => `${c.element} ${c.change} ${c.renamedFrom}`)).toEqual(["actionTypes.returnItem removed undefined", "actionTypes.lendItem modified undefined", "actionTypes.bringBack modified undefined"]);
  });

  it("REQ-058 analyzeImpact: suggests renamedFrom for one that went and one that came with the same content", () => {
    const without = impactOf(edited(["  returnItem:\n", "  bringBack:\n"], ["reversedBy: [returnItem]", "reversedBy: [bringBack]"]));
    expect(without.changed.find((c) => c.element === "actionTypes.bringBack")).toMatchObject({ change: "added", looksRenamedFrom: "returnItem" });
    const property = impactOf(edited(["weight: { type: integer }", "mass: { type: integer }"]));
    expect(property.changed[0].parts).toEqual([
      { path: ["properties", "weight"], change: "removed", text: "properties.weight" },
      { path: ["properties", "mass"], change: "added", text: "properties.mass", looksRenamedFrom: "weight" },
    ]);
  });

  it("REQ-058 analyzeImpact: suggests nothing when the content differs or two could be meant", () => {
    const differs = impactOf(edited(["weight: { type: integer }", "mass: { type: decimal }"]));
    const two = impactOf(edited(["weight: { type: integer }", "mass: { type: integer }\n      load: { type: integer }"]));
    expect([differs, two].flatMap((i) => i.changed[0].parts).filter((p) => p.looksRenamedFrom)).toEqual([]);
  });

  it("REQ-058 analyzeImpact: gives the code that still names the earlier name", () => {
    const [before, after] = [V1, edited(...RENAMED_ACTION)].map((t) => checkObjectOntology(t).ontology as ObjectOntology);
    const impact = analyzeImpact(before, after, [{ path: "a.ts", text: "// Ontology: actionTypes.returnItem", isTest: false }]);
    expect(impact.code).toEqual([{ element: "actionTypes.returnItem", path: "a.ts", line: 1, test: false }]);
    expect(impact.untraced).toEqual(["actionTypes.bringBack"]);
  });
});
