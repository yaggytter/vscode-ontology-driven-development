// Ontology: actionTypes.diagnoseDocument
import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "../parse";
import { createChecker } from "./cel";
import type { ExprObjectType } from "./celEnvironment";

const ONTOLOGY = `objectOntology: 1
exprLanguage: cel
name: Rooms
interfaces:
  Bookable: { properties: { status: string }, extends: [Named] }
  Named: { properties: { label: string } }
objectTypes:
  Room:
    primaryKey: roomId
    implements: [Bookable]
    properties:
      roomId: string
      label: string
      status: { type: string, enum: [active, suspended] }
      tags: { type: "string[]", enum: [quiet, large] }
      capacity: integer
      price: decimal
      place: geopoint
  Booking:
    primaryKey: bookingId
    properties: { bookingId: string, startsAt: timestamp, placedOn: date, checkedInAt: timestamp, status: { type: string, enum: [reserved, cancelled] } }
  Member: { primaryKey: memberId, properties: { memberId: string, role: { type: string, enum: [member, admin] } } }
  T: { primaryKey: id, properties: { id: string } }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
  bookingOrganizer:
    from: { objectType: Booking, name: organizer, cardinality: one }
    to: { objectType: Member, name: organized, cardinality: many }
actionTypes:
  act:
    parameters:
      room: { type: objectRef, objectType: Room }
      rooms: { type: "objectRef[]", objectType: Room }
      booking: { type: objectRef, objectType: Booking }
      bookable: { type: objectRef, objectType: Bookable }
      bookables: { type: "objectRef[]", objectType: Bookable }
      named: { type: objectRef, objectType: Named }
      requestedBy: { type: objectRef, objectType: Member }
      t: { type: objectRef, objectType: T }
      attendees: { type: integer, required: true }
      name: { type: string }
      reason: { type: string, enum: [broken, cleaning] }
      sendsMail: { type: boolean }
      placedOn: { type: date }
    rules:
      - { op: deleteObject, objectType: Room, object: room }
    validations:
      - description: As written.
        expr: "EXPR"
`;

function found(expression: string, ontology = ONTOLOGY): string[] {
  const text = ontology.replace("EXPR", expression);
  return parseObjectOntology(text)
    .diagnostics.filter((d) => d.code.startsWith("expr-"))
    .map((d) => `${d.severity} ${d.code} ${text.slice(d.range.start, d.range.end)} | ${d.message}`);
}

const codes = (expression: string, ontology?: string) => found(expression, ontology).map((line) => line.split(" | ")[0]);

it.each([
  "attendees <= room.capacity",
  "booking.organizer.role == 'admin'",
  "room.bookings.exists(b, b.status == 'reserved' && b.startsAt < now)",
  "booking.room.bookings.exists(b, b.organizer == requestedBy)",
  "booking.organizer == requestedBy && booking.organizer != requestedBy",
  "room in rooms",
  "bookable == room && room == bookable && bookable in rooms",
  "bookable == named && named != bookable && named in bookables && bookable in [named] && room == named",
  "now - booking.startsAt > duration('0')",
  "bookable.label == name && bookable.status == 'anything'",
  "room.price > 1 && room.price == 1.0 && room.price * 2.0 > 1.0",
  "now - booking.startsAt >= duration('15m')",
  "booking.startsAt - duration('15m') <= now && now <= booking.startsAt + duration('1h30m')",
  "now.getHours('Asia/Tokyo') >= 9",
  "now < timestamp('2026-12-29T09:00:00+09:00')",
  "placedOn >= date('2026-12-01') && placedOn != booking.placedOn",
  "daysBetween(placedOn, dateIn(now, 'Asia/Tokyo')) <= 30",
  "abs(attendees - room.capacity) <= 5 && abs(room.price) > 1.0",
  "has(booking.checkedInAt) && has(booking.room.capacity)",
  "!has(params.name) || name.size() > 0",
  "params.room.capacity > 1 && params.rooms.exists(r, r == room)",
  "rooms.exists(params, params.capacity > 1)",
  "room.place.lat > 1",
  "room.place",
  "sendsMail",
  "t.id == name",
  "room.tags.exists(tag, tag == 'quiet') && 'large' in room.tags",
  "reason in ['broken'] || reason == name",
  "room.bookings.size() > 0 && size(name) <= 300",
])("REQ-075 diagnoseDocument: accepts %s", (expression) => {
  expect(found(expression)).toEqual([]);
});

describe("names", () => {
  it.each([
    ["attendee <= room.capacity", 'attendee | Unknown name "attendee". Did you mean "attendees"?'],
    ["attendees <= room.capasity", 'capasity | Room has no property or link "capasity". Did you mean "capacity"?'],
    ["booking.room.bookings.exists(b, b.organizer.rol == 'admin')", 'rol | Member has no property or link "rol". Did you mean "role"?'],
    ["has(params.nam)", 'nam | The action has no parameter "nam". Did you mean "name"?'],
    ["params.nam == 'x'", 'nam | The action has no parameter "nam". Did you mean "name"?'],
    ["has(params.room.capacty)", 'capacty | Room has no property or link "capacty". Did you mean "capacity"?'],
    ["has(booking.checkedIn)", 'checkedIn | Booking has no property or link "checkedIn". Did you mean "checkedInAt"?'],
    ["room.bookings.exists(b, has(b.rooom.capacity))", 'rooom | Booking has no property or link "rooom". Did you mean "room"?'],
    ["room['capasity'] > 1", '\'capasity\' | Room has no property or link "capasity". Did you mean "capacity"?'],
    ["bookable.capacity > 1", 'capacity | Bookable has no property or link "capacity".'],
    ["hr.Employee == requestedBy", 'hr | Unknown name "hr". Start from a parameter, and follow its links by name.'],
    ["Room == room", 'Room | Unknown name "Room". Did you mean "room"?'],
  ])("REQ-075 diagnoseDocument: %s", (expression, expected) => {
    expect(found(expression)).toEqual([`error expr-unknown-name ${expected}`]);
  });

  it.each([
    ["room.capacity.foo == 1", 'foo | A value of type int has no property or link "foo".'],
    ["rooms.capacity > 1", 'capacity | A value of type list<Room> has no property or link "capacity".'],
    ["booking.startsAt.foo == 1", 'foo | A value of type timestamp has no property or link "foo".'],
    ["placedOn.year == 2026", 'year | A value of type date has no property or link "year".'],
    ["has(now.foo)", 'foo | A value of type timestamp has no property or link "foo".'],
    ["has(room.capacity.foo)", 'foo | A value of type int has no property or link "foo".'],
    ["has(booking.room.status.foo)", 'foo | A value of type string has no property or link "foo".'],
    ["has(rooms.capacity)", 'capacity | A value of type list<Room> has no property or link "capacity".'],
    ["has(room.bookings.status)", 'status | A value of type list<Booking> has no property or link "status".'],
  ])("REQ-075 diagnoseDocument: %s goes on after a value without properties", (expression, expected) => {
    expect(found(expression)).toEqual([`error expr-type ${expected}`]);
  });

  it("REQ-075 diagnoseDocument: has() accepts anything in a geopoint", () => {
    expect(found("has(room.place.lat) && has(room.place.a.b)")).toEqual([]);
  });

  it("REQ-075 diagnoseDocument: the name that as gives is not there before the rules run", () => {
    const text = ONTOLOGY.replace("    rules:\n", "    rules:\n      - { op: createObject, objectType: T, as: made, set: { id: x } }\n");
    expect(codes("made.id == name", text)).toEqual(["error expr-unknown-name made"]);
  });
});

describe("functions and types", () => {
  it.each([
    ["later(now)", "expr-unknown-function"],
    ["abs(name) > 1", "expr-unknown-function"],
    ["name.shout() == name", "expr-unknown-function"],
    ["room == booking", "expr-type"],
    ["room == 'R-A'", "expr-type"],
    ["booking in rooms", "expr-type"],
    ["room.price == 1", "expr-type"],
    ["placedOn < now", "expr-type"],
    ["booking.checkedInAt == null", "expr-type"],
    ["attendees && sendsMail", "expr-type"],
    ["room.bookings.exists(b, b.status)", "expr-type"],
    ["attendees + 1", "expr-not-boolean"],
    ["room", "expr-not-boolean"],
    ["room.status == 'banana'", "expr-enum-value"],
    ["room['status'] == 'banana'", "expr-enum-value"],
    ["'banana' != room.status", "expr-enum-value"],
    ["room.bookings.exists(b, b.status in ['reserved', 'x'])", "expr-enum-value"],
    ["params.reason == 'x'", "expr-enum-value"],
    ["room.tags.exists(tag, tag == 'loud')", "expr-enum-value"],
    ["'loud' in room.tags", "expr-enum-value"],
    ["reason == 'other'", "expr-enum-value"],
    ["timestamp('2026-01-01') < now", "expr-literal-invalid"],
    ["now - booking.startsAt > duration('1d')", "expr-literal-invalid"],
    ["placedOn < date('2026-02-30')", "expr-literal-invalid"],
  ])("REQ-075 diagnoseDocument: %s", (expression, code) => {
    expect(found(expression).map((line) => line.split(" ").slice(0, 2).join(" "))).toEqual([`error ${code}`]);
  });

  it("REQ-075 diagnoseDocument: messages use the type names of the ontology", () => {
    expect(found("room == booking")[0]).toContain("Room == Booking");
    expect(found("placedOn + now == now")[0]).toMatch(/date \+ timestamp$/);
    expect(found("attendees + 1")[0]).toBe("error expr-not-boolean attendees + 1 | An expression must be true or false, but this is int.");
    expect(found("room.status == 'banana'")[0]).toBe("error expr-enum-value 'banana' | \"banana\" is not a value of Room.status. Use one of: active, suspended.");
    expect(found("reason == 'other'")[0]).toContain('"other" is not a value of reason.');
  });

  it.each(["1 == 2", "true", "[1, 2].exists(n, n == 3)"])("REQ-075 diagnoseDocument: warns that %s never changes", (expression) => {
    expect(found(expression)).toEqual([`warning expr-constant ${expression} | This expression uses no parameter, so its result is always the same.`]);
  });

  it("REQ-075 diagnoseDocument: an iteration variable hides a parameter of the same name", () => {
    expect(found("room.bookings.exists(reason, reason.status == 'reserved')")).toEqual([]);
    expect(codes("room.bookings.exists(reason, reason.status == 'broken')")).toEqual(["error expr-enum-value 'broken'"]);
  });

  it("REQ-075 diagnoseDocument: a long row of operators is an error, not a crash", () => {
    expect(codes(`${"!".repeat(4000)}sendsMail`).filter((code) => !code.startsWith("error expr-syntax"))).toEqual([]);
  });
});

describe("names that expressions cannot use", () => {
  it("REQ-075 diagnoseDocument: warns about parameters, properties and link ends", () => {
    const text = ONTOLOGY.replace("      name: { type: string }\n", "      name: { type: string }\n      package: { type: string }\n      in: { type: string }\n      now: { type: string }\n")
      .replace("      capacity: integer\n", "      capacity: integer\n      in: string\n      package: string\n")
      .replace("name: organized,", "name: \"true\",");
    expect(codes("room.package == name", text)).toEqual(["warning expr-reserved-name in", "warning expr-reserved-name \"true\"", "warning expr-reserved-name package", "warning expr-reserved-name in", "warning expr-reserved-name now"]);
  });

  it.each(["type", "int", "string", "bytes", "list", "map", "null_type", "google", "optional", "cel"])("REQ-075 diagnoseDocument: warns about a parameter named %s", (name) => {
    const text = ONTOLOGY.replace("      name: { type: string }\n", `      name: { type: string }\n      ${name}: { type: string }\n`);
    expect(codes("sendsMail", text)).toEqual([`warning expr-reserved-name ${name}`]);
  });

  it("REQ-075 diagnoseDocument: a parameter with the name params keeps its meaning", () => {
    const text = ONTOLOGY.replace("      name: { type: string }", "      params: { type: string }");
    expect(found("params == 'x'", text)).toEqual([
      "warning expr-reserved-name params | In the expressions of this action, params is this parameter. They cannot ask which inputs were passed.",
    ]);
    expect(codes("has(params.reason)", text)).toEqual(["warning expr-reserved-name params", "error expr-type reason"]);
  });

  it("REQ-075 diagnoseDocument: params accepts any name when a parameter could not be read", () => {
    const text = ONTOLOGY.replace("name: { type: string }", "name: { type: strin }");
    expect(found("has(params.name) || has(params.other)", text)).toEqual([]);
    expect(found("params == 'x' && params > 1", ONTOLOGY.replace("name: { type: string }", "params: { type: strin }"))).toEqual([]);
  });

  it("REQ-075 diagnoseDocument: says nothing without exprLanguage", () => {
    expect(codes("package", ONTOLOGY.replace("exprLanguage: cel\n", "").replace("      name: { type: string }\n", "      now: { type: string }\n"))).toEqual([]);
  });
});

describe("types that could not be read", () => {
  it.each([
    ["implements", ONTOLOGY.replace("implements: [Bookable]", "implements: [Bookabel]"), "bookable == room"],
    ["extends", ONTOLOGY.replace("extends: [Named]", "extends: [Namde]"), "bookable == named && room == named"],
  ])("REQ-075 diagnoseDocument: a mistake in %s gives no second diagnostic in a comparison", (_, text, expression) => {
    expect(parseObjectOntology(text.replace("EXPR", expression)).diagnostics.map((d) => d.code)).toEqual(["reference-unknown"]);
  });

  it("REQ-075 diagnoseDocument: types and interfaces with the same names are reported, not a crash", () => {
    const text = ONTOLOGY.replace("interfaces:\n", "interfaces:\n  T: { properties: { id: string } }\n  U: { properties: { id: string } }\n")
      .replace("  T: { primaryKey: id,", "  U: { primaryKey: id, implements: [T], properties: { id: string } }\n  T: { primaryKey: id, implements: [U],");
    const { diagnostics } = parseObjectOntology(text.replace("EXPR", "sendsMail"));
    expect(diagnostics.filter((d) => d.severity === "error").map((d) => d.code)).toEqual(["name-duplicate", "name-duplicate"]);
  });

  const all = (text: string) => parseObjectOntology(text.replace("EXPR", "booking.room.floor == name && attendees > 1")).diagnostics.map((d) => d.code);

  it.each([
    ["an unknown type at the end of a link", ONTOLOGY.replace("objectType: Room, name: bookings", "objectType: Rooom, name: bookings"), "reference-unknown"],
    ["a property of an unknown type", ONTOLOGY.replace("      capacity: integer\n", "      capacity: integer\n      floor: strng\n"), "type-unknown"],
    ["a parameter of an unknown type", ONTOLOGY.replace("room.floor", "").replace("attendees: { type: integer,", "attendees: { type: number,").replace("      capacity: integer\n", "      floor: string\n"), "type-unknown"],
    ["a parameter of an unknown object type", ONTOLOGY.replace("booking: { type: objectRef, objectType: Booking }", "booking: { type: objectRef, objectType: Bookng }"), "reference-unknown"],
  ])("REQ-075 diagnoseDocument: %s gives no second diagnostic in an expression", (_, text, code) => {
    expect(all(text)).toEqual([code]);
  });
});

it("REQ-075 diagnoseDocument: a type table can hold types with a dot in their name, for ontologies that borrow types", () => {
  const check = createChecker(
    new Map<string, ExprObjectType>([
      ["hr.Employee", { fields: new Map([["status", { type: "string", isArray: false }]]) }],
      ["Booking", { fields: new Map([["organizer", { type: "objectRef", objectType: "hr.Employee", isArray: false }]]) }],
    ]),
  );
  const variables = new Map([["booking", { type: "objectRef", objectType: "Booking", isArray: false }]] as const);
  expect(check("booking.organizer.status == 'active'", variables)).toEqual([]);
  expect(check("booking.organizer.statu == 'active'", variables)).toMatchObject([{ code: "expr-unknown-name", message: 'hr.Employee has no property or link "statu". Did you mean "status"?' }]);
});
