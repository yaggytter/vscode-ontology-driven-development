// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology
import { describe, expect, it } from "vitest";
import { completeExample, exampleObjects } from "./examples";
import { agentToolsJson } from "./export/agentTools";
import { buildContextSummary } from "./export/contextSummary";
import { objectOntologyToTurtle } from "./export/turtle";
import { MAX_OBJECT_RECORDS } from "./limits";
import { parseObjectOntology } from "./parse";

const EXAMPLES = `    exampleDefaults:
      now: "2026-11-19T14:59:59+09:00"
      actor: U-02
      input: { booking: B-1, seats: 2 }
    examples:
      - { name: 開始の1秒前は取り消せる, expect: accepted }
      - { name: ほかの人は取り消せない, actor: U-01, expect: { rejectedBy: [organizerOnly] } }
      - name: 取消済みは断る
        given: { Booking: [{ bookingId: B-1, status: cancelled }] }
        expect: { rejectedBy: [notStarted] }
`;
const document = (examples = EXAMPLES): string => `objectOntology: 1
exprLanguage: cel
name: Rooms
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room: { primaryKey: roomId, properties: { roomId: string } }
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: timestamp
      seats: integer
      tags: "string[]"
      status: { type: string, enum: [reserved, cancelled] }
linkTypes:
  bookingOrganizer:
    from: { objectType: Booking, name: organizer, cardinality: one }
    to: { objectType: Member, name: bookings, cardinality: many }
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
actionTypes:
  cancelBooking:
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
      seats: { type: integer, required: true }
      why: { type: string, enum: [sick, late] }
      requestedBy: { type: objectRef, objectType: Member, from: actor }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: cancelled } }
    validations:
      - { id: organizerOnly, description: Only the organizer., expr: booking.organizer == requestedBy }
      - { id: notStarted, description: Not started., expr: "booking.status == 'reserved' && now < booking.startsAt" }
${examples}objects:
  Member: [{ memberId: U-01 }, { memberId: U-02 }]
  Room: [{ roomId: R-1, bookings: [B-1] }, { roomId: R-2 }]
  Booking: [{ bookingId: B-1, status: reserved, startsAt: "2026-11-19T15:00:00+09:00", organizer: U-02 }]
`;
const DEFAULTS = EXAMPLES.slice(0, EXAMPLES.indexOf("    examples:"));
/** One example after the usual defaults. */
const one = (example: string, defaults = DEFAULTS): string => document(`${defaults}    examples:\n      - ${example}\n`);
/** Without the info about validations that have no example. */
const found = (text: string): string[] =>
  parseObjectOntology(text)
    .diagnostics.filter((d) => d.code !== "validation-example-missing")
    .map((d) => `${d.severity} ${d.code} ${text.slice(d.range.start, d.range.end)}`);
const actionOf = (text: string) => parseObjectOntology(text).ontology!.actionTypes[0];
const ontologyOf = (text: string) => parseObjectOntology(text).ontology!;

describe("reading examples", () => {
  it("REQ-077 diagnoseDocument: reads examples and puts them on top of the defaults", () => {
    expect(found(document())).toEqual([]);
    const action = actionOf(document());
    expect(action.examples?.map((e) => [e.name, e.expect])).toEqual([
      ["開始の1秒前は取り消せる", { outcome: "accepted" }],
      ["ほかの人は取り消せない", { outcome: "rejected", rejectedBy: ["organizerOnly"] }],
      ["取消済みは断る", { outcome: "rejected", rejectedBy: ["notStarted"] }],
    ]);
    const merged = completeExample(action, action.examples![1]);
    expect(Object.fromEntries(merged.input)).toEqual({ booking: "B-1", seats: 2 });
    expect([merged.actor, merged.now]).toEqual(["U-01", "2026-11-19T14:59:59+09:00"]);
  });

  it("REQ-077 diagnoseDocument: a null input takes the default away", () => {
    const text = one("{ name: a, input: { seats: null }, expect: accepted }");
    expect(completeExample(actionOf(text), actionOf(text).examples![0]).input.has("seats")).toBe(false);
    expect(found(text)).toEqual(["error example-input-missing { name: a, input: { seats: null }, expect: accepted }"]);
  });

  it("REQ-077 diagnoseDocument: given changes fields, adds objects and removes values, only for its example", () => {
    const text = one("{ name: a, given: { Booking: [{ bookingId: B-1, startsAt: null, room: R-2 }, { bookingId: B-2, organizer: U-01 }] }, expect: accepted }");
    expect(found(text)).toEqual([]);
    const ontology = ontologyOf(text);
    const objects = exampleObjects(ontology, ontology.actionTypes[0].examples![0].given!);
    const rows = (type: string) => objects.filter((o) => o.objectType === type).map((o) => Object.fromEntries(o.values));
    expect(rows("Booking")).toEqual([
      { bookingId: "B-1", status: "reserved", organizer: "U-02", room: "R-2" },
      { bookingId: "B-2", organizer: "U-01" },
    ]);
    // The room that had the booking does not keep it.
    expect(rows("Room")).toEqual([{ roomId: "R-1", bookings: [] }, { roomId: "R-2" }]);
    expect(ontology.objects.find((o) => o.values.get("roomId") === "R-1")?.values.get("bookings")).toEqual(["B-1"]);
  });
});

describe("links that given replaces", () => {
  const LINKS = `objectOntology: 1
name: A
objectTypes:
  Room: { primaryKey: id, properties: { id: string } }
  Booking: { primaryKey: id, properties: { id: string, roomId: string } }
  Person: { primaryKey: id, properties: { id: string } }
linkTypes:
  room:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
    foreignKey: Booking.roomId
  boss:
    from: { objectType: Person, name: boss, cardinality: one }
    to: { objectType: Person, name: reports, cardinality: many }
actionTypes:
  act: { examples: [{ name: a, expect: accepted, given: GIVEN }] }
objects: OBJECTS
`;
  it.each([
    ["the other side is written", "{ Room: [{ id: R2, bookings: [B1] }] }", "{ Room: [{ id: R1 }, { id: R2 }], Booking: [{ id: B1, roomId: R1 }] }", { R1: {}, R2: { bookings: ["B1"] }, B1: {} }],
    ["the old link is on the same side", "{ Room: [{ id: R2, bookings: [B1] }] }", "{ Room: [{ id: R1, bookings: [B1, B2] }, { id: R2 }], Booking: [{ id: B1 }, { id: B2 }] }", { R1: { bookings: ["B2"] }, R2: { bookings: ["B1"] }, B1: {}, B2: {} }],
    ["the foreign key is written", "{ Booking: [{ id: B1, roomId: R2 }] }", "{ Room: [{ id: R1, bookings: [B1] }, { id: R2 }], Booking: [{ id: B1, room: R1 }] }", { R1: { bookings: [] }, R2: {}, B1: { roomId: "R2" } }],
    ["a link is taken away", "{ Booking: [{ id: B1, room: null }] }", "{ Room: [{ id: R1, bookings: [B1] }], Booking: [{ id: B1, roomId: R1 }] }", { R1: { bookings: [] }, B1: {} }],
    ["both ends have one type", "{ Person: [{ id: P1, boss: P3 }] }", "{ Person: [{ id: P1, boss: P2, reports: [P4] }, { id: P2, reports: [P1, P5] }, { id: P3 }] }", { P1: { reports: ["P4"], boss: "P3" }, P2: { reports: ["P5"] }, P3: {} }],
  ])("REQ-077 diagnoseDocument: %s", (_, given, objects, expected) => {
    const ontology = ontologyOf(LINKS.replace("GIVEN", given).replace("OBJECTS", objects));
    const merged = exampleObjects(ontology, ontology.actionTypes[0].examples![0].given!);
    expect(Object.fromEntries(merged.map(({ values }) => [values.get("id"), Object.fromEntries([...values].filter(([name]) => name !== "id"))]))).toEqual(expected);
  });
});

describe("mistakes in examples", () => {
  it.each([
    ["no name", "{ expect: accepted }", "error field-missing { expect: accepted }"],
    ["an empty name", '{ name: "", expect: accepted }', 'error field-missing ""'],
    ["a name of two lines", '{ name: "a\\nb", expect: accepted }', 'error field-value-invalid "a\\nb"'],
    ["no expect", "{ name: a }", "error field-missing { name: a }"],
    ["expect without a value", "{ name: a, expect: }", "error example-expect-invalid expect"],
    ["another expect", "{ name: a, expect: rejected }", "error example-expect-invalid rejected"],
    ["an empty rejectedBy", "{ name: a, expect: { rejectedBy: [] } }", "error example-expect-invalid []"],
    ["no rejectedBy", "{ name: a, expect: {} }", "error example-expect-invalid {}"],
    ["an unknown id", "{ name: a, expect: { rejectedBy: [notStartd] } }", "error example-rejected-by-unknown notStartd"],
    ["the same id twice", "{ name: a, expect: { rejectedBy: [notStarted, notStarted] } }", "warning value-duplicate notStarted"],
    ["a text for a number", "{ name: a, input: { seats: four }, expect: accepted }", "error example-value-invalid four"],
    ["a list for one value", "{ name: a, input: { seats: [1] }, expect: accepted }", "error example-value-invalid [1]"],
    ["a value outside the enum", "{ name: a, input: { why: bored }, expect: accepted }", "error example-value-invalid bored"],
    ["an unknown input", "{ name: a, input: { seat: 1 }, expect: accepted }", "error reference-unknown seat"],
    ["an object that is not there", "{ name: a, input: { booking: B-9 }, expect: accepted }", "error example-object-missing B-9"],
    ["a person who is not there", "{ name: a, actor: U-9, expect: accepted }", "error example-object-missing U-9"],
    ["the person as an input", "{ name: a, input: { requestedBy: U-01 }, expect: accepted }", "error example-actor-invalid requestedBy"],
    ["a time without an offset", '{ name: a, now: "2026-11-19T15:00:00", expect: accepted }', 'error example-value-invalid "2026-11-19T15:00:00"'],
    ["an unknown type in given", "{ name: a, given: { Bookings: [{ id: 1 }] }, expect: accepted }", "error reference-unknown Bookings"],
    ["an unknown field in given", "{ name: a, given: { Booking: [{ bookingId: B-1, statu: x }] }, expect: accepted }", "error property-unknown statu"],
    ["given without a key", "{ name: a, given: { Booking: [{ status: reserved }] }, expect: accepted }", "error object-key-missing { status: reserved }"],
    ["a value in given", "{ name: a, given: { Booking: [{ bookingId: B-1, status: gone }] }, expect: accepted }", "error example-value-invalid gone"],
    ["a link in given", "{ name: a, given: { Booking: [{ bookingId: B-1, room: R-9 }] }, expect: accepted }", "error example-object-missing R-9"],
    ["a mapping as a value", "{ name: a, input: { booking: { bookingId: B-1 } }, expect: accepted }", "error example-value-invalid { bookingId: B-1 }"],
    ["a mapping in a list of given", "{ name: a, given: { Room: [{ roomId: R-1, bookings: [{ x: 1 }] }] }, expect: accepted }", "error example-value-invalid { x: 1 }"],
    ["a list for a link to one", "{ name: a, given: { Booking: [{ bookingId: B-1, room: [R-1, R-2] }] }, expect: accepted }", "error example-value-invalid [R-1, R-2]"],
    ["the same object twice in given", "{ name: a, given: { Room: [{ roomId: R-1 }, { roomId: R-1 }] }, expect: accepted }", "error object-key-duplicate R-1"],
    ["given that is not a list", "{ name: a, given: { Booking: { bookingId: B-1 } }, expect: accepted }", "error shape-invalid { bookingId: B-1 }"],
    ["an unknown field", "{ name: a, expected: 1, expect: accepted }", "warning field-unknown expected"],
  ])("REQ-077 diagnoseDocument: %s", (_, example, expected) => {
    expect(found(one(example))).toEqual([expected]);
  });

  it("REQ-077 diagnoseDocument: a link is written as a key of the right type", () => {
    const text = one("{ name: a, given: { Booking: [{ bookingId: B-1, room: R one }] }, expect: accepted }").replace("roomId: string", "roomId: integer").replace(/Room: \[.*/, "Room: [{ roomId: 1 }]");
    expect(found(text)).toEqual(["error example-value-invalid R one"]);
  });

  it("REQ-077 diagnoseDocument: the person as an input is one mistake, also without actor", () => {
    const defaults = DEFAULTS.replace("      actor: U-02\n", "");
    expect(found(one("{ name: a, input: { requestedBy: U-01 }, expect: accepted }", defaults))).toEqual(["error example-actor-invalid requestedBy"]);
  });

  it("REQ-077 diagnoseDocument: an object past the limit may be among those that were not read", () => {
    const rooms = Array.from({ length: MAX_OBJECT_RECORDS + 1 }, (_, i) => `{ roomId: X-${i} }`).join(", ");
    const text = one(`{ name: a, given: { Booking: [{ bookingId: B-1, room: X-${MAX_OBJECT_RECORDS} }] }, expect: accepted }`).replace("Room: [", `Room: [${rooms}, `);
    expect(found(text).filter((d) => d.includes("example-"))).toEqual([]);
  });

  it("REQ-077 diagnoseDocument: a name may be used once in an action", () => {
    expect(found(one("{ name: a, expect: accepted }\n      - { name: a, expect: accepted }"))).toEqual(["error name-duplicate a"]);
  });

  it("REQ-077 diagnoseDocument: needs the person who acts, and only when the action has one", () => {
    const defaults = DEFAULTS.replace("      actor: U-02\n", "");
    expect(found(one("{ name: a, expect: accepted }", defaults))).toEqual(["error example-actor-invalid { name: a, expect: accepted }"]);
    const input = document().replace("from: actor", "required: true");
    expect(found(input).filter((d) => d.includes("actor-invalid"))).toEqual(["error example-actor-invalid U-02", "error example-actor-invalid U-01"]);
  });

  it("REQ-077 diagnoseDocument: needs now only when an expression uses it", () => {
    const defaults = DEFAULTS.replace(/      now: .*\n/, "");
    const text = one("{ name: a, expect: accepted }", defaults);
    expect(found(text)).toEqual(["error example-now-missing { name: a, expect: accepted }"]);
    expect(found(text.replace(" && now < booking.startsAt", ""))).toEqual([]);
    expect(found(text.replace("now < booking.startsAt", "booking.bookingId != 'now'"))).toEqual([]);
    expect(found(text.replace("exprLanguage: cel\n", ""))).toEqual([]);
  });

  it("REQ-077 diagnoseDocument: a mistake in the defaults is reported once", () => {
    const defaults = DEFAULTS.replace("seats: 2", "seats: two").replace("B-1", "B-9");
    const text = one("{ name: a, expect: accepted }\n      - { name: b, expect: accepted }", defaults);
    expect(found(text).sort()).toEqual(["error example-object-missing B-9", "error example-value-invalid two"]);
  });

  it("REQ-077 diagnoseDocument: a mistake elsewhere gives no second diagnostic", () => {
    expect(found(document().replace("seats: { type: integer, required: true }", "seats: { type: integr }"))).toEqual(["error type-unknown integr"]);
    expect(found(document().replace("id: notStarted", "id: not-started"))).toEqual(["error validation-id-invalid not-started"]);
  });

  it("REQ-077 diagnoseDocument: examples without defaults, and an empty list", () => {
    expect(found(document("    examples:\n"))).toEqual([]);
    expect(found(document("    examples: []\n"))).toEqual([]);
    expect(found(document("    examples: { a: 1 }\n"))).toEqual(["error shape-invalid { a: 1 }"]);
  });
});

describe("validations without an example", () => {
  const missing = (text: string): string[] => parseObjectOntology(text).diagnostics.filter((d) => d.code === "validation-example-missing").map((d) => `${d.severity} ${d.message}`);

  it("REQ-077 diagnoseDocument: tells once per action, and only for actions with examples", () => {
    expect(missing(document())).toEqual([]);
    expect(missing(document(""))).toEqual([]);
    expect(missing(one("{ name: a, expect: accepted }"))).toEqual(["info No example of cancelBooking is rejected by organizerOnly, notStarted."]);
    expect(missing(one("{ name: a, expect: { rejectedBy: [organizerOnly, notStarted] } }"))).toEqual(["info No example of cancelBooking passes organizerOnly, notStarted."]);
  });
});

describe("the exports of examples", () => {
  it("REQ-077 exportOntology: the summary has every example with its defaults", () => {
    expect(buildContextSummary(ontologyOf(document()))).toContain(
      [
        "Examples:",
        '  - 開始の1秒前は取り消せる: booking = B-1, seats = 2, actor = U-02, now = 2026-11-19T14:59:59+09:00 → accepted',
        '  - ほかの人は取り消せない: booking = B-1, seats = 2, actor = U-01, now = 2026-11-19T14:59:59+09:00 → rejected by organizerOnly',
        '  - 取消済みは断る: booking = B-1, seats = 2, actor = U-02, now = 2026-11-19T14:59:59+09:00, given Booking B-1 (status = cancelled) → rejected by notStarted',
        "",
      ].join("\n"),
    );
  });

  it("REQ-077 exportOntology: Turtle has the name and what is expected", async () => {
    const turtle = await objectOntologyToTurtle(ontologyOf(document()));
    const block = turtle.split(/\.\n/).find((part) => part.includes("example/2> a oont:Example"))!;
    expect(block).toContain('rdfs:label "ほかの人は取り消せない"');
    expect(block).toContain('oont:expects "rejected"');
    expect(block).toMatch(/oont:rejectedBy <[^>]*cancelBooking\/validation\/1>/);
    expect(block).not.toContain("U-01");
  });

  it("REQ-077 exportOntology: the tools have none, and nothing changes without examples", async () => {
    expect(agentToolsJson(ontologyOf(document()))).toBe(agentToolsJson(ontologyOf(document(""))));
    expect(buildContextSummary(ontologyOf(document("")))).not.toContain("Examples:");
    expect(await objectOntologyToTurtle(ontologyOf(document("")))).not.toContain("oont:example");
  });
});
