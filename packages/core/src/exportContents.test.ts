import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Parser } from "n3";
import { agentToolsJson, buildAgentTools } from "./export/agentTools";
import { buildContextSummary } from "./export/contextSummary";
import { objectOntologyToTurtle } from "./export/turtle";
import { parseObjectOntology } from "./parse";
import { objectOntologyToQuads } from "./toQuads";

// Ontology: actionTypes.exportOntology

const NS = "urn:test:rooms#";
const OONT = "urn:object-ontology:vocab#";
const XSD = "http://www.w3.org/2001/XMLSchema#";

const HEAD = `objectOntology: 1
name: Rooms
namespace: "${NS}"
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Booking:
    primaryKey: bookingId
    properties: { bookingId: string, status: string, memo: string, n: integer, paid: boolean, startsAt: timestamp }
linkTypes:
  bookingOrganizer:
    from: { objectType: Booking, name: organizer, cardinality: one }
    to: { objectType: Member, name: bookings, cardinality: many }
actionTypes:
  act:
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
      organizer: { type: objectRef, objectType: Member, required: true }
      startsAt: { type: timestamp }
`;

function read(rest: string) {
  const { ontology, diagnostics } = parseObjectOntology(HEAD + rest);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return ontology!;
}
const setting = (set: string) => read(`    rules:\n      - { op: modifyObject, objectType: Booking, object: booking, set: { ${set} } }\n`);
const validation = (yaml: string) => read(`    validations:\n${yaml}`);
const triples = (ontology: ReturnType<typeof read>, subject: string) =>
  objectOntologyToQuads(ontology)
    .filter((q) => q.subject.value === NS + subject)
    .map((q) => [q.predicate.value.replace(OONT, "oont:"), q.object.value.replace(NS, ":").replace(OONT, "oont:")]);

describe("set values", () => {
  it.each([
    ["status: cancelled", "status = cancelled"],
    ["startsAt: $startsAt", "startsAt = $startsAt"],
    ['memo: "a, b = c"', 'memo = "a, b = c"'],
    ['memo: ""', 'memo = ""'],
    ["memo: 取消済み", "memo = 取消済み"],
    ["memo: キャンセル", "memo = キャンセル"],
    ['memo: "say \\"hi\\""', 'memo = "say \\"hi\\""'],
    ["n: 0, paid: true", "n = 0, paid = true"],
    ['startsAt: "2026-05-12T10:30:00+09:00"', "startsAt = 2026-05-12T10:30:00+09:00"],
  ])("REQ-040 exportOntology: writes %s as %s in the tools and the summary", (set, text) => {
    const ontology = setting(set);
    expect(buildAgentTools(ontology).tools[0].description).toContain(`Effects: modifyObject Booking setting ${text}.`);
    expect(buildContextSummary(ontology)).toContain(`  - modifyObject Booking (sets ${text})\n`);
  });

  it("REQ-042 exportOntology: writes one oont:Assignment per property, next to oont:sets", () => {
    const ontology = setting("status: cancelled, startsAt: $startsAt");
    expect(triples(ontology, "action/act/rule/1")).toEqual(
      expect.arrayContaining([
        ["oont:sets", ":Booking.status"],
        ["oont:assignment", ":action/act/rule/1/set/status"],
        ["oont:assignment", ":action/act/rule/1/set/startsAt"],
      ]),
    );
    const type = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
    expect(triples(ontology, "action/act/rule/1/set/status")).toEqual([[type, "oont:Assignment"], ["oont:property", ":Booking.status"], ["oont:value", "cancelled"]]);
    expect(triples(ontology, "action/act/rule/1/set/startsAt")).toEqual([
      [type, "oont:Assignment"],
      ["oont:property", ":Booking.startsAt"],
      ["oont:valueParameter", ":action/act/parameter/startsAt"],
    ]);
  });

  it("REQ-042 exportOntology: types a fixed value by its property", () => {
    const datatypes = objectOntologyToQuads(setting('n: 0, paid: true, memo: ""'))
      .filter((q) => q.predicate.value === `${OONT}value`)
      .map((q) => [q.object.value, q.object.termType === "Literal" && q.object.datatype.value]);
    expect(datatypes).toEqual([["0", `${XSD}integer`], ["true", `${XSD}boolean`], ["", `${XSD}string`]]);
  });
});

describe("link rules", () => {
  it.each(["from: booking, to: organizer", "from: $booking, to: $organizer"])("REQ-040 exportOntology: names the parameters that %s connects", (ends) => {
    const ontology = read(`    rules:\n      - { op: createLink, linkType: bookingOrganizer, ${ends} }\n`);
    const text = "createLink bookingOrganizer (Booking $booking → Member $organizer)";
    expect(buildAgentTools(ontology).tools[0].description).toContain(`Effects: ${text}.`);
    expect(buildContextSummary(ontology)).toContain(`  - ${text}\n`);
  });

  it("REQ-040 exportOntology: names only the types when the rule does not say which objects", () => {
    const ontology = read("    rules:\n      - { op: deleteLink, linkType: bookingOrganizer, from: booking }\n");
    expect(buildAgentTools(ontology).tools[0].description).toContain("deleteLink bookingOrganizer (Booking $booking → Member).");
  });
});

describe("expressions", () => {
  const WITH = '      - { description: Only once., expr: "booking.status == \'reserved\'" }\n';
  const MULTI = "      - description: Two lines.\n        expr: |\n          booking.n > 0 && // note\n            booking.paid\n";

  it("REQ-041 exportOntology: writes the expression under its validation in the summary, and never in the tools", () => {
    const ontology = validation(WITH);
    expect(buildContextSummary(ontology)).toContain("Rejected unless:\n  - Only once.\n    expr: booking.status == 'reserved'\n");
    expect(agentToolsJson(ontology)).not.toContain("reserved");
  });

  it("REQ-041, REQ-042 exportOntology: adds nothing for a validation without an expression", () => {
    const ontology = validation("      - Only once.\n      - { description: Empty., expr: \"  \" }\n");
    expect(buildContextSummary(ontology)).not.toContain("expr:");
    expect(objectOntologyToQuads(ontology).some((q) => q.predicate.value === `${OONT}expr`)).toBe(false);
    expect(triples(ontology, "action/act")).toContainEqual(["oont:validationRule", ":action/act/validation/1"]);
  });

  it("REQ-041, REQ-042 exportOntology: keeps the lines of an expression apart", async () => {
    const ontology = validation(MULTI);
    expect(buildContextSummary(ontology)).toContain("    expr: booking.n > 0 && // note\n            booking.paid\n");
    const back = new Parser().parse(await objectOntologyToTurtle(ontology)).find((q) => q.predicate.value === `${OONT}expr`);
    expect(back?.object.value).toBe("booking.n > 0 && // note\n  booking.paid");
  });
});

describe("triggers", () => {
  it("REQ-007 exportOntology: writes a trigger to Turtle only for the action that has one", () => {
    const ontology = read("    trigger: { kind: schedule, description: Every minute. }\n  other: {}\n");
    expect(triples(ontology, "action/act")).toContainEqual(["oont:trigger", ":action/act/trigger"]);
    expect(triples(ontology, "action/act/trigger").map(([, o]) => o)).toEqual(["oont:Trigger", "schedule", "Every minute."]);
    expect(objectOntologyToQuads(ontology).filter((q) => q.predicate.value === `${OONT}trigger`)).toHaveLength(1);
  });
});

it("REQ-043 exportOntology: exports the same from YAML and JSON", () => {
  const data = {
    objectOntology: 1,
    name: "A",
    objectTypes: { T: { primaryKey: "id", properties: { id: "string", n: "integer" } } },
    actionTypes: { act: { rules: [{ op: "createObject", objectType: "T", set: { id: "x y", n: 1 } }], validations: [{ description: "D.", expr: "n > 0" }] } },
  };
  const yaml = `objectOntology: 1\nname: A\nobjectTypes:\n  T: { primaryKey: id, properties: { id: string, n: integer } }\nactionTypes:\n  act:\n    rules:\n      - { op: createObject, objectType: T, set: { id: x y, n: 1 } }\n    validations:\n      - { description: D., expr: "n > 0" }\n`;
  const [a, b] = [JSON.stringify(data), yaml].map((text) => parseObjectOntology(text).ontology!);
  expect(buildContextSummary(a)).toContain('(sets id = "x y", n = 1)');
  expect(buildContextSummary(a)).toBe(buildContextSummary(b));
  expect(agentToolsJson(a)).toBe(agentToolsJson(b));
});

it("exports the meeting room sample's cancelBooking as documented", () => {
  const text = readFileSync(join(__dirname, "../../vscode/samples/room-booking.oont.yaml"), "utf8");
  const ontology = parseObjectOntology(text).ontology!;
  const tool = buildAgentTools(ontology).tools.find((t) => t.name === "cancelBooking");
  expect(tool?.description).toContain("\nEffects: modifyObject Booking setting status = cancelled.\n");
  expect(buildContextSummary(ontology)).toContain("    expr: booking.organizer == requestedBy\n");
});

it("REQ-042 exportOntology: types a value by the property of an interface too", () => {
  const ontology = parseObjectOntology(
    "objectOntology: 1\nname: A\ninterfaces:\n  Counted:\n    properties: { n: integer }\nactionTypes:\n  act:\n    rules:\n      - { op: createObject, objectType: Counted, set: { n: 1 } }\n",
  ).ontology!;
  const value = objectOntologyToQuads(ontology).find((q) => q.predicate.value === `${OONT}value`)?.object;
  expect(value?.termType === "Literal" && value.datatype.value).toBe("http://www.w3.org/2001/XMLSchema#integer");
});
