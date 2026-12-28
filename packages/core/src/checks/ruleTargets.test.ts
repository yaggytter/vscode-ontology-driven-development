// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentToolsJson } from "../export/agentTools";
import { buildContextSummary } from "../export/contextSummary";
import { parseObjectOntology } from "../parse";
import { objectOntologyToQuads } from "../toQuads";
import { withoutUnused } from "../../test/diagnostics";

const TYPES = `objectOntology: 1
name: Booking
interfaces:
  Closable: { properties: { status: string } }
objectTypes:
  Room: { primaryKey: roomId, implements: [Closable], properties: { roomId: string, status: string } }
  Booking:
    primaryKey: bookingId
    properties: { bookingId: string, attendees: { type: integer, required: true }, roomKey: string, status: string }
  Ticket:
    primaryKey: ticketId
    properties: { ticketId: { type: string, generated: true }, issuedAt: { type: timestamp, required: true, generated: true }, note: string }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
`;

const CREATE = "{ op: createObject, objectType: Booking, set: { bookingId: $bookingId, attendees: 1 } }";
const PARAMETERS = "{ bookingId: { type: string }, room: { type: objectRef, objectType: Room }, booking: { type: objectRef, objectType: Booking } }";

function action(...rules: string[]): string {
  return `${TYPES}actionTypes:\n  act:\n    parameters: ${PARAMETERS}\n    rules:\n${rules.map((rule) => `      - ${rule}\n`).join("")}`;
}

function found(text: string): Array<[string, string, string]> {
  return parseObjectOntology(text).diagnostics.map((d) => [d.severity, d.code, text.slice(d.range.start, d.range.end)]);
}

describe("naming a created object", () => {
  it("REQ-070 diagnoseDocument: a later rule may use the name that as gives", () => {
    expect(
      found(
        action(
          "{ op: createObject, objectType: Booking, as: newBooking, set: { bookingId: $bookingId, attendees: 1 } }",
          "{ op: createLink, linkType: bookingRoom, from: newBooking, to: room }",
          "{ op: modifyObject, objectType: Booking, object: $newBooking, set: { status: open } }",
          "{ op: createObject, objectType: Ticket, set: { note: $newBooking } }",
        ),
      ),
    ).toEqual([]);
  });

  it.each([
    ["on another op", ["{ op: modifyObject, objectType: Booking, object: booking, as: changed, set: { status: open } }"], "changed"],
    ["not an API name", [CREATE.replace("set:", "as: new-booking, set:")], "new-booking"],
    ["the name of a parameter", [CREATE.replace("set:", "as: room, set:")], "room"],
    ["used twice", [CREATE.replace("set:", "as: a, set:"), "{ op: createObject, objectType: Ticket, as: a }"], "a"],
    ["used before it is created", ["{ op: createLink, linkType: bookingRoom, from: made, to: room }", CREATE.replace("set:", "as: made, set:")], "made"],
    ["used in its own set", ["{ op: createObject, objectType: Ticket, as: made, set: { note: $made } }"], "$made"],
  ])("REQ-070 diagnoseDocument: rejects as %s", (_, rules, at) => {
    expect(found(action(...rules))).toEqual([["error", "rule-alias-invalid", at]]);
  });

  it("REQ-070 diagnoseDocument: does not call a name too early because its rule has no objectType", () => {
    const codes = found(action("{ op: createObject, as: made }", "{ op: modifyObject, objectType: Booking, object: made, set: { status: x } }")).map(([, code]) => code);
    expect(codes).toEqual(["field-missing"]);
  });

  it("REQ-070 diagnoseDocument: warns when set gives a generated property a value", () => {
    expect(found(action("{ op: createObject, objectType: Ticket, set: { ticketId: $bookingId } }"))).toEqual([["warning", "generated-property-set", "$bookingId"]]);
    expect(found(action("{ op: createObject, objectType: Ticket }"))).toEqual([]);
  });
});

describe("targets and link ends", () => {
  it("REQ-071 diagnoseDocument: a parameter in the primary key names the created object, but only afterwards", () => {
    const link = "{ op: createLink, linkType: bookingRoom, from: bookingId, to: room }";
    expect(found(action(CREATE, link))).toEqual([]);
    expect(found(action(link, CREATE))).toEqual([["info", "rule-reference-type", "bookingId"]]);
  });

  it.each([
    ["a link end of another type", "{ op: createLink, linkType: bookingRoom, from: room, to: room }", "rule-reference-type", "room"],
    ["an object of another type", "{ op: modifyObject, objectType: Booking, object: room, set: { status: x } }", "rule-reference-type", "room"],
  ])("REQ-071 diagnoseDocument: reports %s", (_, rule, code, at) => {
    expect(found(action(rule))).toEqual([["info", code, at]]);
  });

  it.each([
    ["no object to modify", "{ op: modifyObject, objectType: Booking, set: { status: x } }", "rule-object-missing"],
    ["no object to delete", "{ op: deleteObject, objectType: Booking }", "rule-object-missing"],
    ["a link without an end", "{ op: createLink, linkType: bookingRoom, from: booking }", "rule-end-missing"],
    ["a created object without its key", "{ op: createObject, objectType: Booking, set: { attendees: 1 } }", "create-key-unset"],
    ["a created object without a required property", "{ op: createObject, objectType: Booking, set: { bookingId: $bookingId } }", "create-required-unset"],
  ])("REQ-071 diagnoseDocument: reports %s", (_, rule, code) => {
    expect(found(action(rule))).toEqual([["info", code, rule]]);
  });

  it("REQ-071 diagnoseDocument: an interface fits the types that implement it", () => {
    expect(found(action("{ op: modifyObject, objectType: Closable, object: room, set: { status: x } }"))).toEqual([]);
    expect(found(action("{ op: modifyObject, objectType: Closable, object: booking, set: { status: x } }"))).toEqual([["info", "rule-reference-type", "booking"]]);
  });

  it("REQ-071 diagnoseDocument: a required foreign key may be filled by a link", () => {
    const text = action(CREATE, "{ op: createLink, linkType: bookingRoom, from: bookingId, to: room }")
      .replace("roomKey: string", "roomKey: { type: string, required: true }")
      .replace("  bookingRoom:\n", "  bookingRoom:\n    foreignKey: Booking.roomKey\n");
    expect(found(text)).toEqual([]);
  });

  it("REQ-071 diagnoseDocument: a primary key that is also a foreign key may be filled by a link", () => {
    const text = `objectOntology: 1
name: Profiles
objectTypes:
  User: { primaryKey: userId, properties: { userId: string } }
  Profile: { primaryKey: userId, properties: { userId: string, bio: string } }
linkTypes:
  profileUser:
    foreignKey: Profile.userId
    from: { objectType: Profile, name: user, cardinality: one }
    to: { objectType: User, name: profile, cardinality: one }
actionTypes:
  addProfile:
    parameters: { user: { type: objectRef, objectType: User }, bio: { type: string } }
    rules:
      - { op: createObject, objectType: Profile, as: made, set: { bio: $bio } }
      - { op: createLink, linkType: profileUser, from: made, to: user }
`;
    expect(found(text)).toEqual([]);
  });

  it("REQ-071 diagnoseDocument: a foreign key has the type of the key it holds", () => {
    const text = TYPES.replace("  bookingRoom:\n", "  bookingRoom:\n    foreignKey: Booking.attendees\n");
    expect(found(text)).toEqual([["info", "foreign-key-type", "Booking.attendees"]]);
    expect(parseObjectOntology(text).diagnostics[0].message).toBe("Booking.attendees is an integer, but it holds Room.roomId, which is a string.");
  });

  it("REQ-071 diagnoseDocument: a name that does not exist is reported once", () => {
    expect(found(action("{ op: modifyObject, objectType: Booking, object: nobody, set: { status: x } }")).map(([, code]) => code)).toEqual(["reference-unknown"]);
    expect(found(action("{ op: createLink, linkType: nothing, from: room, to: room }")).map(([, code]) => code)).toEqual(["reference-unknown"]);
  });
});

describe("exports of as and generated", () => {
  const ontology = parseObjectOntology(
    action("{ op: createObject, objectType: Booking, as: made, set: { bookingId: $bookingId, attendees: 1 } }", "{ op: createLink, linkType: bookingRoom, from: made, to: room }", "{ op: createObject, objectType: Ticket, set: { note: $made } }"),
  ).ontology!;
  const triples = objectOntologyToQuads(ontology).map((q) => [q.subject.value, q.predicate.value, q.object.value].map((v) => v.replace(/^.*#/, "")));

  it("REQ-070 exportOntology: names the created object in the tools and the summary", () => {
    const line = "createObject Booking as made (sets bookingId = $bookingId, attendees = 1)";
    expect(buildContextSummary(ontology)).toContain(`  - ${line}\n  - createLink bookingRoom (Booking $made → Room $room)\n`);
    expect(agentToolsJson(ontology)).toContain("createObject Booking as made setting bookingId = $bookingId, attendees = 1; createLink");
  });

  it("REQ-070 exportOntology: marks generated properties in the summary, not in the tools", () => {
    expect(buildContextSummary(ontology)).toContain("  - ticketId: string (primary key, generated by the system)\n");
    expect(agentToolsJson(ontology)).not.toContain("generated");
  });

  it("REQ-070 exportOntology: writes both to Turtle, and a value that is a created object as its rule", () => {
    expect(triples.filter(([, p]) => p === "as").map(([, , o]) => o)).toEqual(["made"]);
    expect(triples.filter(([, p]) => p === "generated").map(([s, , o]) => [s, o])).toEqual([["Ticket.ticketId", "true"], ["Ticket.issuedAt", "true"]]);
    expect(triples.filter(([, p]) => p === "valueRule").map(([, , o]) => o)).toEqual([triples.find(([, p]) => p === "as")![0]]);
    expect(triples.filter(([, p, o]) => p === "valueParameter" && o.includes("made"))).toEqual([]);
  });
});

it("REQ-070 exportOntology: a parameter named undefined is still a parameter", () => {
  const text = `${TYPES}actionTypes:\n  act:\n    parameters: { undefined: { type: string } }\n    rules:\n      - { op: createObject, objectType: Ticket, set: { note: $undefined } }\n`;
  const predicates = objectOntologyToQuads(parseObjectOntology(text).ontology!).map((q) => q.predicate.value.replace(/^.*#/, ""));
  expect(predicates).toContain("valueParameter");
  expect(predicates).not.toContain("valueRule");
});

it("REQ-071 diagnoseDocument: the samples, the starter and this project's ontology have nothing to fix", () => {
  const root = join(__dirname, "../../../..");
  const files = ["cafe-orders", "delivery-ops", "plant-maintenance", "room-booking", "support-desk"].map((name) => `packages/vscode/samples/${name}.oont.yaml`);
  for (const file of [...files, "skills/ontology-driven-development/assets/starter.oont.yaml", "ontology/odd-extension.oont.yaml"]) {
    expect(withoutUnused(parseObjectOntology(readFileSync(join(root, file), "utf8")).diagnostics), file).toEqual([]);
  }
});
