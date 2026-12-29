import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ObjectOntology } from "../model";
import { parseObjectOntology } from "../parse";
import { actionContents, normalizedExpression } from "./content";

// Ontology: actionTypes.analyzeImpact

const FILE = `objectOntology: 1
exprLanguage: cel
name: Rooms
interfaces:
  Place: { properties: { floor: { type: integer } } }
objectTypes:
  Room:
    primaryKey: roomId
    description: A room.
    properties:
      roomId: { type: string }
      capacity: { type: integer, unit: people, description: Seats. }
      color: { type: string }
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: { type: string }
      status: { type: string, enum: [reserved, cancelled] }
      note: { type: string }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
actionTypes:
  reserve:
    displayName: Reserve
    description: Reserves a room.
    requirements: [REQ-1]
    parameters:
      bookingId: { type: string, displayName: Number }
      room: { type: objectRef, objectType: Room }
      people: { type: integer }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, status: reserved } }
      - { op: createLink, linkType: bookingRoom, from: bookingId, to: room }
    validations:
      - { id: fits, description: Fits., expr: "people <= room.capacity" }
      - { id: some, description: Some., expr: "people > 0", requirements: [REQ-1] }
  cancel:
    parameters: { booking: { type: objectRef, objectType: Booking } }
    rules: [{ op: modifyObject, objectType: Booking, object: booking, set: { status: cancelled } }]
    validations: [{ description: Free., expr: "booking.room.floor == 1 || booking.status != 'can celled'" }]
requirements:
  REQ-1: Reserve
`.replace("      color: { type: string }\n", "      color: { type: string }\n      floor: { type: integer }\n");

const contents = (text: string): ReadonlyMap<string, string> => actionContents(parseObjectOntology(text).ontology as ObjectOntology);

/** The action types whose content differs after the replacement. */
function changedBy(from: string | RegExp, to: string, text = FILE): string[] {
  const next = text.replace(from, to);
  expect(next).not.toBe(text);
  const [before, after] = [contents(text), contents(next)];
  return [...after].filter(([name, content]) => before.get(name) !== content).map(([name]) => name);
}

describe("REQ-083 analyzeImpact: the content of an action type", () => {
  it.each<[string, string | RegExp, string]>([
    ["displayName of the action", "displayName: Reserve", "displayName: Book"],
    ["displayName of a parameter", "displayName: Number", "displayName: No."],
    ["requirements", "requirements: [REQ-1]\n    parameters", "parameters"],
    ["requirements of a validation", ", requirements: [REQ-1] }", " }"],
    ["an x- field", "    displayName: Reserve\n", "    displayName: Reserve\n    x-owner: me\n"],
    ["renamedFrom", "    displayName: Reserve\n", "    displayName: Reserve\n    renamedFrom: book\n"],
    ["the order of parameters", /(      room: .*\n)(      people: .*\n)/, "$2$1"],
    ["the order of validations", /(      - \{ id: fits.*\n)(      - \{ id: some.*\n)/, "$2$1"],
    ["the order of an enum", "[reserved, cancelled]", "[cancelled, reserved]"],
    ["spaces in an expression", "people <= room.capacity", "people<=  room.capacity"],
    ["a property that is not used", "      note: { type: string }\n", "      note: { type: integer }\n      other: { type: string }\n"],
    ["descriptions of types and properties", "description: Seats.", "description: Chairs."],
  ])("REQ-083 analyzeImpact: stays the same with another %s", (_, from, to) => {
    expect(changedBy(from, to)).toEqual([]);
  });

  it.each<[string, string | RegExp, string, string[]]>([
    ["an expression", "people > 0", "people > 1", ["reserve"]],
    ["a space in a text", "'can celled'", "'can  celled'", ["cancel"]],
    ["a value in set", "status: reserved }", "status: cancelled }", ["reserve"]],
    ["the description of the action", "Reserves a room.", "Reserves one room.", ["reserve"]],
    ["the description of a validation", "Fits.", "Has room.", ["reserve"]],
    ["the id of a validation", "id: fits", "id: capacity", ["reserve"]],
    ["the order of the rules", /(      - \{ op: createObject.*\n)(      - \{ op: createLink.*\n)/, "$2$1", ["reserve"]],
    ["a new enum value", "[reserved, cancelled]", "[reserved, held, cancelled]", ["reserve", "cancel"]],
    ["the type of a property that an expression reads", "capacity: { type: integer", "capacity: { type: double", ["reserve"]],
    ["the unit", "unit: people", "unit: seats", ["reserve"]],
    ["the cardinality of a link", "name: bookings, cardinality: many", "name: bookings, cardinality: one", ["reserve", "cancel"]],
    ["a property that a rule sets", "bookingId: { type: string }\n      status", "bookingId: { type: string, required: true }\n      status", ["reserve"]],
  ])("REQ-083 analyzeImpact: differs with %s", (_, from, to, names) => {
    expect(changedBy(from, to)).toEqual(names);
  });

  it("REQ-083 analyzeImpact: includes only what the rules set when the expressions are not CEL", () => {
    const text = FILE.replace("exprLanguage: cel\n", "");
    expect(changedBy("capacity: { type: integer", "capacity: { type: double", text)).toEqual([]);
    expect(changedBy("[reserved, cancelled]", "[reserved, held, cancelled]", text)).toEqual(["reserve", "cancel"]);
  });

  it("REQ-083 analyzeImpact: reads a value named like a field as a value", () => {
    const text = FILE.replace("note: { type: string }", "displayName: { type: string }").replace("status: reserved }", 'status: reserved, displayName: "A" }');
    expect(changedBy('displayName: "A"', 'displayName: "B"', text)).toEqual(["reserve"]);
  });

  it("REQ-083 analyzeImpact: does not change by itself: a new version of the content needs a new number", () => {
    expect(contents(FILE).get("cancel")).toBe(
      `["map",["action",["map",["parameters",["map",["booking",["map",["objectType","Booking"],["required",false],["type","objectRef"]]]]],["rules",["steps",[null,["map",["object","booking"],["objectType","Booking"],["op","modifyObject"],["set",["map",["status","cancelled"]]]]]]],["validations",["steps","[null,[\\"map\\",[\\"description\\",\\"Free.\\"],[\\"expr\\",\\"booking.room.floor==1||booking.status!='can celled'\\"]]]"]]]],["uses",["map",["Booking.status",["map",["enum",["set","cancelled","reserved"]],["required",false],["type","string"]]],["Room.floor",["map",["required",false],["type","integer"]]],["link Booking.room",["map",["from",["map",["cardinality","one"],["name","room"],["objectType","Booking"]]],["to",["map",["cardinality","many"],["name","bookings"],["objectType","Room"]]]]]]]]`,
    );
  });

  it("REQ-083 analyzeImpact: is the same for a sample with another comment", () => {
    const sample = readFileSync(join(__dirname, "..", "..", "..", "vscode", "samples", "room-booking.oont.yaml"), "utf8");
    expect(contents(sample)).toEqual(contents(`# comment\n${sample}`));
  });
});

describe("REQ-083 analyzeImpact: everything in an action type counts", () => {
  const FULL = `objectOntology: 1
name: Doors
objectTypes:
  Door:
    primaryKey: doorId
    properties: { doorId: { type: string }, state: { type: string, enum: [open, locked] }, note: { type: string } }
linkTypes:
  doorNext:
    from: { objectType: Door, name: before, cardinality: one }
    to: { objectType: Door, name: after, cardinality: one }
actionTypes:
  connect:
    parameters: { door: { type: objectRef, objectType: Door }, other: { type: objectRef, objectType: Door } }
    rules: [{ op: createLink, linkType: doorNext, from: door, to: other }]
  inspect:
    callers: [user]
    reversible: false
    approval: { by: reviewer, description: Agrees. }
    allowedFrom: { door: { state: [open] } }
    exampleDefaults: { input: { door: D-1 } }
    examples:
      - { name: Open, given: { Door: [{ doorId: D-1, state: open }] }, expect: accepted }
    parameters: { door: { type: objectRef, objectType: Door } }
    rules: [{ op: modifyObject, objectType: Door, object: door, set: { note: seen }, description: Notes it. }]
    validations: [{ id: isOpen, description: Open., expr: "door.state = 'open'" }]
    sideEffects: [Tells the owner.]
  nightly:
    trigger: { kind: schedule, description: At night. }
    callers: [system]
    parameters: { door: { type: objectRef, objectType: Door } }
    rules: [{ op: modifyObject, objectType: Door, object: door, set: { note: checked } }]
objects:
  Door:
    - { doorId: D-1, state: open }
`;

  it.each<[string, string, string, string[]]>([
    ["callers", "callers: [user]", "callers: [user, agent]", ["inspect"]],
    ["approval", "by: reviewer", "by: requester", ["inspect"]],
    ["allowedFrom", "state: [open] } }\n    exampleDefaults", "state: [open, locked] } }\n    exampleDefaults", ["inspect"]],
    ["an example", "name: Open,", "name: Is open,", ["inspect"]],
    ["the data of an example", "{ doorId: D-1, state: open }] }", "{ doorId: D-1, state: locked }] }", ["inspect"]],
    ["exampleDefaults", "input: { door: D-1 }", "input: { door: D-2 }", ["inspect"]],
    ["the description of a rule", "Notes it.", "Writes it.", ["inspect"]],
    ["a side effect", "Tells the owner.", "Tells no one.", ["inspect"]],
    ["the trigger", "At night.", "At noon.", ["nightly"]],
    ["a new state of a property that only allowedFrom names", "enum: [open, locked]", "enum: [open, locked, broken]", ["inspect"]],
    ["the names of the ends of a link", "name: before", "name: prior", ["connect"]],
    ["a space in an expression that is not CEL", "door.state = ", "door.state  = ", ["inspect"]],
    ["the objects, which are not in it", "    - { doorId: D-1, state: open }", "    - { doorId: D-1, state: locked }", []],
  ])("REQ-083 analyzeImpact: %s", (_, from, to, names) => {
    expect(changedBy(from, to, FULL)).toEqual(names);
  });

  it("REQ-083 analyzeImpact: a new name for a link that only an expression uses is no change", () => {
    const text = FILE.replace(/ {6}- \{ op: createLink.*\n/, "");
    expect(changedBy("  bookingRoom:\n", "  roomOfBooking:\n    renamedFrom: bookingRoom\n", text)).toEqual([]);
  });

  it("REQ-083 analyzeImpact: the content with every field; a new form of it needs a new number", () => {
    expect(contents(FULL).get("inspect")).toBe(`["map",["action",["map",["allowedFrom",["map",["door",["map",["state",["set","open"]]]]]],["approval",["map",["by","reviewer"],["description","Agrees."]]],["callers",["set","user"]],["exampleDefaults",["map",["input",["map",["door","D-1"]]]]],["examples",["map",["Open",["map",["expect",["map",["outcome","accepted"]]],["given",["map",["Door",["map",["D-1",["map",["doorId","D-1"],["state","open"]]]]]]],["input",["map"]]]]]],["parameters",["map",["door",["map",["objectType","Door"],["required",false],["type","objectRef"]]]]],["reversible",false],["rules",["steps",[null,["map",["description","Notes it."],["object","door"],["objectType","Door"],["op","modifyObject"],["set",["map",["note","seen"]]]]]]],["sideEffects",["set","Tells the owner."]],["validations",["steps","[\\"isOpen\\",[\\"map\\",[\\"description\\",\\"Open.\\"],[\\"expr\\",\\"door.state = 'open'\\"]]]"]]]],["uses",["map",["Door.note",["map",["required",false],["type","string"]]],["Door.state",["map",["enum",["set","locked","open"]],["required",false],["type","string"]]]]]]`);
  });
});

describe("normalizedExpression", () => {
  it.each([
    ["a  &&\n b", "a&&b"],
    ["x in  ['a  b', \"c '  d\"]", "x in['a  b',\"c '  d\"]"],
    ["a // b  c\n && d", "a&&d"],
    ["a == '// no  comment'", "a=='// no  comment'"],
    [String.raw`a == 'it\'s  1'  || b`, String.raw`a=='it\'s  1'||b`],
    [String.raw`x.matches(r'\')  && y == ' '`, String.raw`x.matches(r'\')&&y==' '`],
    ["a in r'x  y'", "a in r'x  y'"],
    ["x == '''a  'b'  c'''  ", "x=='''a  'b'  c'''"],
  ])("REQ-083 analyzeImpact: %s", (expression, expected) => {
    expect(normalizedExpression(expression)).toBe(expected);
  });
});
