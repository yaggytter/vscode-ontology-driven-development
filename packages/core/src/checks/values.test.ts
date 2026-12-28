// Ontology: actionTypes.diagnoseDocument
import { describe, expect, it } from "vitest";
import { MAX_OBJECT_RECORDS } from "../limits";
import { parseObjectOntology } from "../parse";
import { objectOntologyToQuads } from "../toQuads";
import { withoutUnused } from "../../test/diagnostics";

const HEAD = `objectOntology: 1
name: Booking
objectTypes:
  Room:
    primaryKey: roomId
    properties: { roomId: string, capacity: integer, status: { type: string, enum: [active, suspended] } }
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      attendees: { type: integer, required: true }
      price: decimal
      paid: boolean
      day: date
      startsAt: timestamp
      place: geopoint
      note: string
      tags: string[]
      seats: integer[]
      roomKey: string
      status: { type: string, enum: [reserved, cancelled] }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
`;

function found(text: string): string[] {
  return withoutUnused(parseObjectOntology(text).diagnostics).map((d) => `${d.severity} ${d.code} ${text.slice(d.range.start, d.range.end)}`);
}

function set(field: string, parameters = "{ x: { type: string } }"): string[] {
  return found(`${HEAD}actionTypes:\n  act:\n    parameters: ${parameters}\n    rules:\n      - { op: modifyObject, objectType: Booking, object: b, set: { ${field} } }\n`.replace("parameters: {", "parameters: { b: { type: objectRef, objectType: Booking },"));
}

describe("fixed values in set", () => {
  it.each(["attendees: 4", "price: 4.5", "price: 4", "paid: true", "day: 2026-12-29", "startsAt: 2026-12-29T10:00:00+09:00", 'startsAt: "2026-12-29T10:00Z"', "place: anywhere", "note: 4", "status: cancelled", "tags: x"])(
    "REQ-072 diagnoseDocument: accepts %s",
    (field) => {
      expect(set(field)).toEqual([]);
    },
  );

  it.each(["attendees: four", "attendees: 4.5", "price: cheap", "paid: yes", "day: 2026-02-30", "day: 2026-12-29T10:00:00Z", "startsAt: 2026-12-29T10:00:00", "startsAt: 2026-13-01T10:00:00Z", "startsAt: 2026-02-30T10:00:00Z"])(
    "REQ-072 diagnoseDocument: reports %s",
    (field) => {
      expect(set(field)).toEqual([`info set-value-type ${field.slice(field.indexOf(":") + 2)}`]);
    },
  );

  it("REQ-072 diagnoseDocument: names the values of an enum", () => {
    expect(set("status: banana")).toEqual(["info set-enum-value banana"]);
    const text = `${HEAD}actionTypes:\n  act:\n    rules:\n      - { op: createObject, objectType: Booking, set: { bookingId: B, attendees: 1, status: banana } }\n`;
    expect(parseObjectOntology(text).diagnostics[0].message).toBe('"banana" is not a value of Booking.status. Use one of: reserved, cancelled.');
  });
});

describe("parameters in set", () => {
  it.each([
    ["price: $x", "integer"],
    ["price: $x", "double"],
    ["note: $x", "string"],
    ["tags: $x", '"string[]"'],
    ["startsAt: $x", "timestamp"],
    ["note: $x", "objectRef, objectType: Room"],
    ["tags: $x", '"objectRef[]", objectType: Room'],
    ["status: $x", "string, enum: [reserved]"],
  ])("REQ-072 diagnoseDocument: accepts %s from %s", (field, type) => {
    expect(set(field, `{ x: { type: ${type} } }`)).toEqual([]);
  });

  it.each([
    ["attendees: $x", "decimal"],
    ["attendees: $x", "string"],
    ["note: $x", "integer"],
    ["startsAt: $x", "date"],
    ["startsAt: $x", "objectRef, objectType: Room"],
    ["note: $x", '"string[]"'],
    ["tags: $x", "string"],
    ["status: $x", "string, enum: [reserved, lost]"],
  ])("REQ-072 diagnoseDocument: reports %s from %s", (field, type) => {
    expect(set(field, `{ x: { type: ${type} } }`)).toEqual(["info set-parameter-type $x"]);
  });

  it("REQ-072 diagnoseDocument: has a separate code for a parameter that can be any string", () => {
    expect(set("status: $x")).toEqual(["info set-parameter-open $x"]);
  });

  it("REQ-072 diagnoseDocument: reports a property or parameter that does not exist only once", () => {
    expect(set("nothing: 4").map((line) => line.split(" ")[1])).toEqual(["property-unknown"]);
    expect(set("attendees: $nobody").map((line) => line.split(" ")[1])).toEqual(["reference-unknown"]);
  });
});

function objects(booking: string, rooms = "    - { roomId: R-1, capacity: 4 }\n", head = HEAD): string[] {
  return found(`${head}objects:\n  Room:\n${rooms}  Booking:\n    - { bookingId: B-1, ${booking} }\n`);
}

describe("example objects", () => {
  it("REQ-072 diagnoseDocument: accepts values that fit, and lists for list properties", () => {
    expect(objects('attendees: 4, price: 4.5, paid: false, day: 2026-12-29, startsAt: "2026-12-29T10:00:00Z", tags: [a, b], seats: [1, 2], status: reserved, room: R-1, note: null')).toEqual([]);
  });

  it.each([
    ['attendees: "4"', "object-value-type", '"4"'],
    ["attendees: 1, startsAt: 2026-12-29T10:00:00", "object-value-type", "2026-12-29T10:00:00"],
    ["attendees: 1, seats: [1, two]", "object-value-type", "two"],
    ["attendees: 1, seats: 1", "object-value-type", "1"],
    ["attendees: [1, 2]", "object-value-type", "[1, 2]"],
    ["attendees: 1, status: lost", "object-enum-value", "lost"],
    ["attendees: 1, room: R-NOPE", "object-link-missing", "R-NOPE"],
    ["attendees: 1, room: [R-1, R-2]", "object-link-cardinality", "[R-1, R-2]"],
    ["attendees: 1, colour: red", "object-field-unknown", "colour"],
  ])("REQ-072 diagnoseDocument: reports %s at the value", (fields, code, at) => {
    const rooms = "    - { roomId: R-1, capacity: 4 }\n    - { roomId: R-2, capacity: 4 }\n";
    expect(objects(fields, rooms)).toEqual([`${code === "object-field-unknown" ? "warning" : "info"} ${code} ${at}`]);
  });

  it("REQ-072 diagnoseDocument: reports a required property without a value at the record", () => {
    expect(objects("note: x")).toEqual(["info object-required-missing { bookingId: B-1, note: x }"]);
  });

  it("REQ-072 diagnoseDocument: does not look for a link when the other type has no examples", () => {
    expect(found(`${HEAD}objects:\n  Booking:\n    - { bookingId: B-1, attendees: 1, room: R-9 }\n`)).toEqual([]);
  });

  it("REQ-072 diagnoseDocument: counts a link written from either side", () => {
    const rooms = "    - { roomId: R-1 }\n    - { roomId: R-2, bookings: [B-1] }\n";
    expect(objects("attendees: 1, room: R-2", rooms)).toEqual([]);
    expect(objects("attendees: 1, room: R-1", rooms)).toEqual(["info object-link-cardinality R-1"]);
  });

  it("REQ-072 diagnoseDocument: checks foreign keys like links", () => {
    const head = HEAD.replace("roomKey: string", "roomKey: { type: string, required: true }").replace("  bookingRoom:\n", "  bookingRoom:\n    foreignKey: Booking.roomKey\n");
    expect(objects("attendees: 1, roomKey: R-9", undefined, head)).toEqual(["info object-link-missing R-9"]);
    expect(objects("attendees: 1, room: R-1", undefined, head)).toEqual([]);
    expect(objects("attendees: 1", undefined, head)).toEqual(["info object-required-missing { bookingId: B-1, attendees: 1 }"]);
  });
});

describe("one mistake, one diagnostic", () => {
  const withKey = (type: string) => HEAD.replace("roomKey: string", `roomKey: ${type}`).replace("  bookingRoom:\n", "  bookingRoom:\n    foreignKey: Booking.roomKey\n");
  const codes = (lines: string[]) => lines.map((line) => line.split(" ")[1]);

  it("REQ-072 diagnoseDocument: a foreign key of the wrong type is not reported again in set", () => {
    const text = `${withKey("integer")}actionTypes:\n  act:\n    parameters: { b: { type: objectRef, objectType: Booking }, r: { type: objectRef, objectType: Room } }\n    rules:\n      - { op: modifyObject, objectType: Booking, object: b, set: { roomKey: $r } }\n`;
    expect(codes(found(text))).toEqual(["foreign-key-type"]);
  });

  it.each([
    ['attendees: ""', ["object-value-type"]],
    ["attendees: { n: 1 }", ["shape-invalid"]],
    ["attendees: null", ["object-required-missing"]],
    ["attendees: 1, roomKey: [R-1, R-2]", ["object-value-type"]],
    ["attendees: 1, roomKey: R-9, room: R-9", ["object-link-missing"]],
  ])("REQ-072 diagnoseDocument: %s", (fields, expected) => {
    expect(codes(objects(fields, "    - { roomId: R-1 }\n    - { roomId: R-2 }\n", withKey("string")))).toEqual(expected);
  });

  it("REQ-072 diagnoseDocument: does not look for linked examples when not all of them were read", () => {
    const rooms = Array.from({ length: MAX_OBJECT_RECORDS }, (_, i) => `    - { roomId: R-${i + 1} }`).join("\n");
    const text = `${HEAD}objects:\n  Booking:\n    - { bookingId: B-1, attendees: 1, room: R-${MAX_OBJECT_RECORDS} }\n  Room:\n${rooms}\n`;
    expect(parseObjectOntology(text).diagnostics.map((d) => d.code)).toEqual(["objects-truncated"]);
  });
});

it("REQ-072 diagnoseDocument, exportOntology: on a link between objects of one type, the end with cardinality one holds the key", () => {
  const text = `objectOntology: 1
name: Staff
objectTypes:
  Employee: { primaryKey: id, properties: { id: string, managerId: string } }
linkTypes:
  reporting:
    foreignKey: Employee.managerId
    from: { objectType: Employee, name: reports, cardinality: many }
    to: { objectType: Employee, name: manager, cardinality: one }
objects:
  Employee:
    - { id: E1 }
    - { id: E2, managerId: E1 }
    - { id: E3, managerId: E1 }
`;
  expect(found(text)).toEqual([]);
  const links = objectOntologyToQuads(parseObjectOntology(text).ontology!).map((q) => [q.subject.value, q.predicate.value, q.object.value].map((v) => v.replace(/^.*#/, "")).join(" "));
  expect(links).toContain("Employee/E2 Employee.manager Employee/E1");
  expect(links).not.toContain("Employee/E1 Employee.manager Employee/E2");
});

it("REQ-072 diagnoseDocument: points to the type when the examples are of an unknown type", () => {
  expect(found("objectOntology: 1\nname: A\nobjects:\n  Room:\n    - { roomId: R-1 }\n")).toEqual(["error reference-unknown Room"]);
});
