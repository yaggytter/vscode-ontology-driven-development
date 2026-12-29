import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkObjectOntology } from "../check";
import type { ObjectOntology } from "../model";
import { sliceOntology, type SliceRequest } from "./slice";

// Ontology: actionTypes.sliceOntology

const ROOT = join(__dirname, "..", "..", "..", "..");
const SAMPLES = join(ROOT, "packages", "vscode", "samples");
const sampleText = (name: string): string => readFileSync(join(SAMPLES, `${name}.oont.yaml`), "utf8");
const BOOKING = sampleText("room-booking");

function slice(text: string, request: Partial<SliceRequest>): string {
  const result = sliceOntology(checkObjectOntology(text), { sourceName: "source.oont.yaml", names: [], requirements: [], includeObjects: false, ...request });
  if (!result.ok) {
    throw new Error(result.problem);
  }
  return result.text;
}

function problemOf(text: string, request: Partial<SliceRequest>): string | undefined {
  const result = sliceOntology(checkObjectOntology(text), { sourceName: "source.oont.yaml", names: [], requirements: [], includeObjects: false, ...request });
  return result.ok ? undefined : result.problem;
}

function read(text: string): ObjectOntology {
  const { ontology, diagnostics } = checkObjectOntology(text);
  expect(diagnostics.filter((d) => d.severity !== "info")).toEqual([]);
  return ontology as ObjectOntology;
}

const names = (elements: ReadonlyArray<{ apiName: string }>): string[] => elements.map((e) => e.apiName);
const propertiesOf = (ontology: ObjectOntology, type: string): string[] => names(ontology.objectTypes.find((t) => t.apiName === type)?.properties ?? []);

const SOURCES: Array<[string, string]> = [
  ...["cafe-orders", "delivery-ops", "plant-maintenance", "room-booking", "support-desk"].map((name): [string, string] => [name, sampleText(name)]),
  ["this repository", readFileSync(join(ROOT, "ontology", "odd-extension.oont.yaml"), "utf8")],
  ["the starter", readFileSync(join(ROOT, "skills", "ontology-driven-development", "assets", "starter.oont.yaml"), "utf8")],
];

describe("REQ-059 sliceOntology: a slice of a valid file is valid", () => {
  it("REQ-059 sliceOntology: covers every sample", () => {
    expect(readdirSync(SAMPLES).filter((name) => name.endsWith(".oont.yaml")).length).toBe(SOURCES.length - 2);
  });

  const EVERY = SOURCES.flatMap(([name, text]) => ["elements", "requirements"].flatMap((starts) => [false, true].map((includeObjects) => ({ name, text, starts, includeObjects }))));

  it.each(EVERY)("REQ-059 sliceOntology: $name from all $starts, objects: $includeObjects", ({ text, starts, includeObjects }) => {
    const source = checkObjectOntology(text);
    const ontology = source.ontology as ObjectOntology;
    const elements = (["objectTypes", "interfaces", "linkTypes", "actionTypes"] as const).flatMap((section) => ontology[section].map((e) => `${section}.${e.apiName}`));
    const requests = starts === "elements" ? elements.map((name) => ({ names: [name], requirements: [] })) : ontology.requirements.map(({ id }) => ({ names: [], requirements: [id] }));
    for (const request of requests) {
      const result = sliceOntology(source, { sourceName: "s", includeObjects, ...request });
      const label = [...request.names, ...request.requirements].join();
      expect(result.ok, label).toBe(true);
      const { diagnostics } = checkObjectOntology(result.ok ? result.text : "");
      expect(diagnostics.filter((d) => d.severity !== "info").map((d) => d.message), label).toEqual([]);
    }
  }, 20_000);
});

describe("REQ-059 sliceOntology: what belongs to a start", () => {
  it("REQ-059 sliceOntology: an action type with the types and links of its rules", () => {
    const text = slice(BOOKING, { names: ["reserveRoom"] });
    const ontology = read(text);
    expect(names(ontology.objectTypes)).toEqual(["Member", "Room", "Booking"]);
    expect(names(ontology.linkTypes)).toEqual(["bookingRoom", "bookingOrganizer"]);
    expect(names(ontology.actionTypes)).toEqual(["reserveRoom"]);
    expect(ontology.objects).toEqual([]);
    expect(text.split("\n").slice(0, 2)).toEqual([
      "# Slice of source.oont.yaml: actionTypes.reserveRoom. Do not edit; edit the source.",
      "# Left out: cancelBooking in reversedBy of reserveRoom; the examples of reserveRoom.",
    ]);
    expect(text).not.toContain("Only in part");
  });

  it("REQ-059 sliceOntology: an action type with a link that only a condition reads", () => {
    const ontology = read(slice(BOOKING, { names: ["cancelBooking"] }));
    expect(names(ontology.linkTypes)).toEqual(["bookingOrganizer"]);
    expect(propertiesOf(ontology, "Member")).toEqual(["memberId", "name", "role"]);
  });

  it("REQ-059 sliceOntology: an object type with its links and the actions that change it, the rest only in part", () => {
    const text = slice(BOOKING, { names: ["Room"] });
    const ontology = read(text);
    expect(names(ontology.actionTypes)).toEqual(["suspendRoom"]);
    expect(names(ontology.linkTypes)).toEqual(["bookingRoom"]);
    // The condition of suspendRoom reads the role.
    expect(propertiesOf(ontology, "Member")).toEqual(["memberId", "role"]);
    expect(propertiesOf(ontology, "Booking")).toEqual(["bookingId"]);
    expect(text).toContain("# Only in part: Member, Booking.\n");
  });

  it("REQ-059 sliceOntology: keeps the foreign key of a link in a type that is there in part", () => {
    const ontology = read(slice(sampleText("delivery-ops"), { names: ["Depot"] }));
    expect(propertiesOf(ontology, "Vehicle")).toEqual(expect.arrayContaining(["vehicleId", "depotId"]));
    expect(propertiesOf(ontology, "Vehicle")).not.toContain("plate");
  });

  it("REQ-059 sliceOntology: an interface with the types that implement it, without their links", () => {
    const ontology = read(slice(sampleText("delivery-ops"), { names: ["Trackable"] }));
    expect(names(ontology.interfaces)).toEqual(["Trackable"]);
    expect(names(ontology.objectTypes)).toEqual(expect.arrayContaining(["Depot", "Vehicle"]));
    expect(ontology.linkTypes).toEqual([]);
    expect(ontology.actionTypes).toEqual([]);
  });

  it("REQ-059 sliceOntology: a link type with its ends and the actions that make it", () => {
    const ontology = read(slice(BOOKING, { names: ["bookingRoom"] }));
    expect(names(ontology.actionTypes)).toEqual(["reserveRoom"]);
    expect(names(ontology.linkTypes)).toEqual(["bookingRoom", "bookingOrganizer"]);
  });

  it("REQ-059 sliceOntology: a requirement with what refers to it, also from a validation", () => {
    const text = slice(BOOKING, { requirements: ["REQ-002"] });
    const ontology = read(text);
    expect(names(ontology.actionTypes)).toContain("reserveRoom");
    expect(ontology.requirements.map((r) => r.id)).toContain("REQ-002");
    expect(text).toContain("# Slice of source.oont.yaml: REQ-002. ");
  });

  it("REQ-059 sliceOntology: keeps only requirements that something names", () => {
    expect(read(slice(BOOKING, { names: ["suspendRoom"] })).requirements.map((r) => r.id)).not.toContain("REQ-005");
  });

  it("REQ-059 sliceOntology: the order of the starts changes nothing, and whole wins over part", () => {
    const text = slice(BOOKING, { names: ["Room", "cancelBooking"] });
    expect(slice(BOOKING, { names: ["cancelBooking", "Room", "actionTypes.cancelBooking"] })).toBe(text);
    expect(propertiesOf(read(text), "Member")).toEqual(["memberId", "name", "role"]);
  });
});

const TAGGED = `# The whole file
objectOntology: 1
name: Tags
description: About everything.
x-owner: ops
objectTypes:
  # First type
  Tag:
    primaryKey: tagId
    x-note: keep me
    properties:
      tagId: string # the key
      label: { type: string, x-color: red }
  # Second type
  Shelf:
    primaryKey: shelfId
    implements: [Placed]
    properties: { shelfId: string, floor: integer }
  Item:
    primaryKey: itemId
    properties: { itemId: string, weight: integer, state: { type: string, enum: [in, out] } }
interfaces:
  Placed: { properties: { floor: integer } }
linkTypes:
  itemPlace:
    from: { objectType: Item, name: place, cardinality: one }
    to: { objectType: Shelf, name: items, cardinality: many }
  itemTag:
    from: { objectType: Item, name: tags, cardinality: many }
    to: { objectType: Tag, name: items, cardinality: many }
actionTypes:
  tag:
    parameters: { item: { type: objectRef, objectType: Item }, tag: { type: objectRef, objectType: Tag } }
    rules: [{ op: createLink, linkType: itemTag, from: item, to: tag }]
  measure:
    parameters: { shelf: { type: objectRef, objectType: Shelf }, item: { type: objectRef, objectType: Item } }
    rules: [{ op: modifyObject, objectType: Shelf, object: shelf, set: { floor: 1 } }]
    validations: [{ description: Light., expr: "item.weight < 3 and item.place == shelf" }]
objects:
  Item: [{ itemId: I-1, state: in, tags: [T-1], place: S-1 }]
  Tag: [{ tagId: T-1, items: [I-1] }]
  Shelf: [{ shelfId: S-1, floor: 2 }]
`;

describe("REQ-059 sliceOntology: what stays as written", () => {
  it("REQ-059 sliceOntology: x- fields and comments of the elements stay, those of others and of the file go", () => {
    const text = slice(TAGGED, { names: ["Tag"] });
    expect(text).toContain("x-note: keep me");
    expect(text).toContain("x-color: red");
    expect(text).toContain("# the key");
    expect(text).toContain("# First type");
    expect(text).not.toMatch(/whole file|About everything|x-owner|Second type/);
    expect(slice(TAGGED, { names: ["Shelf"] })).not.toContain("First type");
    expect(slice(BOOKING, { names: ["Room"] })).toContain("\nactionTypes:\n  suspendRoom:\n");
  });

  it("REQ-059 sliceOntology: finds what a condition in another language reads by the text", () => {
    const ontology = read(slice(TAGGED, { names: ["measure"] }));
    expect(names(ontology.linkTypes)).toEqual(["itemPlace"]);
    expect(propertiesOf(read(slice(TAGGED, { names: ["Shelf"] })), "Item")).toEqual(["itemId", "weight"]);
  });

  it("REQ-059 sliceOntology: a type stays whole when a parameter takes its interface", () => {
    const ontology = read(slice(TAGGED.replace("actionTypes:", "actionTypes:\n  weigh: { parameters: { at: { type: objectRef, objectType: Placed }, item: { type: objectRef, objectType: Item } }, rules: [{ op: modifyObject, objectType: Item, object: item, set: { weight: 1 } }] }"), { names: ["Item"] }));
    expect(propertiesOf(ontology, "Shelf")).toEqual(["shelfId", "floor"]);
  });

  it("REQ-059 sliceOntology: resolves aliases, whose anchor may be gone", () => {
    const text = TAGGED.replace("tagId: string # the key", "tagId: &key { type: string, description: A key. }").replace("itemId: string, weight: integer", "itemId: *key, weight: integer");
    expect(read(slice(text, { names: ["measure"] })).objectTypes.find((t) => t.apiName === "Item")?.properties[0]).toMatchObject({ type: "string", description: "A key." });
  });

  it("REQ-059 sliceOntology: resolves an alias to the anchor before it, when the name is used again", () => {
    const again = `objectOntology: 1
name: Again
objectTypes:
  A: { primaryKey: a, properties: { a: &t { type: string } } }
  B: { primaryKey: b, properties: { b: *t, n: &t { type: integer }, m: *t } }
`;
    expect(read(slice(again, { names: ["B"] })).objectTypes[0].properties.map((p) => p.type)).toEqual(["string", "integer", "integer"]);
  });

  it("REQ-059 sliceOntology: writes YAML for a JSON file", () => {
    const json = JSON.stringify(checkObjectOntology(TAGGED).document.toJS());
    const text = slice(json, { names: ["Tag"] });
    expect(text).toContain("\nobjectTypes:\n  Tag:\n");
    expect(names(read(text).objectTypes)).toEqual(names(read(slice(TAGGED, { names: ["Tag"] })).objectTypes));
  });
});

describe("REQ-059 sliceOntology: the example objects", () => {
  it("REQ-059 sliceOntology: includes those of whole types, without values for what is not there", () => {
    const { objects } = read(slice(TAGGED, { names: ["Tag", "Item"], includeObjects: true }));
    expect(objects.map((o) => [o.objectType, Object.fromEntries(o.values)])).toEqual([
      ["Item", { itemId: "I-1", state: "in", tags: ["T-1"] }],
      ["Tag", { tagId: "T-1", items: ["I-1"] }],
    ].sort());
  });

  it("REQ-059 sliceOntology: keeps the examples of an action when all their data is there", () => {
    expect(read(slice(BOOKING, { names: ["cancelBooking"], includeObjects: true })).actionTypes[0].examples).toHaveLength(4);
    expect(read(slice(BOOKING, { names: ["cancelBooking"] })).actionTypes[0].examples).toBeUndefined();
    const text = slice(BOOKING, { names: ["Room"], includeObjects: true });
    expect(read(text).actionTypes[0].examples).toBeUndefined();
    expect(text).toContain("the examples of suspendRoom");
  });
});

describe("REQ-059 sliceOntology: what cannot be a start", () => {
  const TWICE = TAGGED.replace("  tag:\n", "  itemTag:\n");

  it("REQ-059 sliceOntology: an unknown name", () => {
    expect(problemOf(BOOKING, { names: ["reserveRom"] })).toBe('The ontology has no element "reserveRom". Did you mean "reserveRoom"?');
    expect(problemOf(BOOKING, { names: ["objectTypes.reserveRoom"] })).toContain('no element "objectTypes.reserveRoom"');
  });

  it("REQ-059 sliceOntology: a name of two elements", () => {
    expect(problemOf(TWICE, { names: ["itemTag"] })).toBe('"itemTag" is the name of 2 elements. Write linkTypes.itemTag or actionTypes.itemTag.');
    expect(problemOf(TWICE, { names: ["linkTypes.itemTag"] })).toBeUndefined();
  });

  it("REQ-059 sliceOntology: a requirement that is unknown or that nothing names", () => {
    expect(problemOf(BOOKING, { requirements: ["REQ-999"] })).toBe('The ontology has no requirement "REQ-999".');
    expect(problemOf(BOOKING.replace("requirements:\n", "requirements:\n  REQ-900: Later\n"), { requirements: ["REQ-900"] })).toBe("No element names requirement REQ-900.");
  });

  it("REQ-059 sliceOntology: an alias that contains itself", () => {
    expect(problemOf(TAGGED.replace("objectTypes:\n", "x-loop: &loop { again: *loop }\nobjectTypes:\n"), { names: ["Item"] })).toContain("contains itself");
  });

  it("REQ-059 sliceOntology: nothing at all, or a file with errors", () => {
    expect(problemOf(BOOKING, {})).toBe("A slice needs the name of an element or a requirement.");
    expect(problemOf(BOOKING.replace("objectType: Room, name: bookings", "objectType: Rom, name: bookings"), { names: ["Room"] })).toBe("The file has errors.");
  });
});

describe("REQ-059 sliceOntology: a condition that reads a foreign key", () => {
  const KEYED = `objectOntology: 1
name: Keyed
exprLanguage: cel
interfaces:
  Placed: { properties: { roomKey: { type: string } } }
objectTypes:
  Room: { primaryKey: roomId, properties: { roomId: { type: string } } }
  Booking:
    implements: [Placed]
    primaryKey: bookingId
    properties: { bookingId: { type: string }, roomKey: { type: string }, note: { type: string } }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
    foreignKey: Booking.roomKey
actionTypes:
  annotate:
    parameters: { booking: { type: objectRef, objectType: Booking, required: true } }
    rules: [{ op: modifyObject, objectType: Booking, object: booking, set: { note: seen } }]
    validations: [{ id: inRoomOne, description: Only for room r1., expr: "booking.roomKey == 'r1'" }]
    examples:
      - { name: in room one, input: { booking: b1 }, expect: accepted }
      - { name: in room two, input: { booking: b2 }, expect: { rejectedBy: [inRoomOne] } }
objects:
  Room: [{ roomId: r1 }, { roomId: r2 }]
  Booking: [{ bookingId: b1, room: r1 }, { bookingId: b2, room: r2 }]
`;

  it.each([
    ["an object type", KEYED],
    ["an interface", KEYED.replace("objectType: Booking, required", "objectType: Placed, required")],
  ])("REQ-059 sliceOntology: keeps the link that fills the key, read from %s", (_, text) => {
    read(text);
    const result = read(slice(text, { names: ["annotate"], includeObjects: true }));
    expect(names(result.linkTypes)).toEqual(["bookingRoom"]);
    expect(result.actionTypes[0].examples).toHaveLength(2);
  });

  it("REQ-059 sliceOntology: says which link values are not in the example objects", () => {
    const text = slice(KEYED.replace("booking.roomKey == 'r1'", "booking.bookingId == 'b1'"), { names: ["annotate"], includeObjects: true });
    expect(text).toContain("# Left out: Booking.room in the example objects.\n");
    expect(text).not.toContain("room: r1");
  });
});
