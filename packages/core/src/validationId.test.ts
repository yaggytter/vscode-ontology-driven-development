// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology, actionTypes.checkCoverage
import { describe, expect, it } from "vitest";
import { checkCoverage } from "./coverage";
import { agentToolsJson } from "./export/agentTools";
import { buildContextSummary } from "./export/contextSummary";
import { objectOntologyToTurtle } from "./export/turtle";
import { parseObjectOntology } from "./parse";

const text = (first = "id: organizerOnly, ", second = "id: notStarted, "): string => `objectOntology: 1
name: Rooms
requirements: { REQ-004: The organizer can cancel }
objectTypes:
  Booking: { primaryKey: bookingId, properties: { bookingId: string } }
actionTypes:
  cancelBooking:
    parameters: { booking: { type: objectRef, objectType: Booking, required: true } }
    rules: [{ op: deleteObject, objectType: Booking, object: booking }]
    validations:
      - { ${first}description: Only the organizer., requirements: [REQ-004], expr: a }
      - { ${second}description: Not started., requirements: [REQ-004], expr: b }
`;
const found = (source: string): string[] => parseObjectOntology(source).diagnostics.map((d) => `${d.severity} ${d.code} ${source.slice(d.range.start, d.range.end)}`);
const ontologyOf = (source: string) => parseObjectOntology(source).ontology!;

describe("the id of a validation", () => {
  it("REQ-076 diagnoseDocument: is read, and may be left out", () => {
    expect(found(text())).toEqual([]);
    expect(ontologyOf(text()).actionTypes[0].validations.map((v) => v.id)).toEqual(["organizerOnly", "notStarted"]);
    expect(found(text("", ""))).toEqual([]);
    expect(ontologyOf(text("", "")).actionTypes[0].validations[0]).not.toHaveProperty("id");
  });

  it.each([
    ["a hyphen", "id: cap-1, ", "cap-1"],
    ["a digit first", "id: 1st, ", "1st"],
    ["a number", "id: 4, ", "4"],
    ["true", "id: true, ", "true"],
    ["an empty text", 'id: "", ', '""'],
    ["no value", "id: , ", "id"],
    ["null", "id: null, ", "id"],
  ])("REQ-076 diagnoseDocument: rejects %s", (_, id, at) => {
    expect(found(text(id))).toEqual([`error validation-id-invalid ${at}`]);
  });

  it("REQ-076 diagnoseDocument: a list is reported once", () => {
    expect(found(text("id: [a], "))).toEqual(["error shape-invalid [a]"]);
  });

  it("REQ-076 diagnoseDocument: rejects the same id twice in one action, not in two", () => {
    expect(found(text("id: same, ", "id: same, "))).toEqual(["error validation-id-invalid same"]);
    const two = text().replace("actionTypes:\n", "actionTypes:\n  other:\n    rules: [{ op: createObject, objectType: Booking, set: { bookingId: x } }]\n    validations: [{ id: notStarted, description: Same name., expr: a }]\n");
    expect(found(two)).toEqual([]);
  });
});

describe("the exports", () => {
  it("REQ-076 exportOntology: the summary and Turtle have the id, the tools do not", async () => {
    const ontology = ontologyOf(text());
    expect(buildContextSummary(ontology)).toContain("  - [organizerOnly] Only the organizer. (requirements: REQ-004)\n");
    expect(await objectOntologyToTurtle(ontology)).toContain('oont:validationId "organizerOnly"');
    expect(agentToolsJson(ontology)).toBe(agentToolsJson(ontologyOf(text("", ""))));
  });

  it("REQ-076 exportOntology: nothing changes without ids", async () => {
    const ontology = ontologyOf(text("", ""));
    expect(buildContextSummary(ontology)).toContain("  - Only the organizer. (requirements: REQ-004)\n");
    expect(await objectOntologyToTurtle(ontology)).not.toContain("validationId");
  });
});

describe("coverage by id", () => {
  // Built at run time so that the line does not count as a comment of this test file.
  const COMMENT = `// Ontology: ${"actionTypes"}.cancelBooking\n`;
  const messages = (test: string, source = text()): string[] => checkCoverage(ontologyOf(source), [{ path: "test/a.test.ts", text: COMMENT + test }]).map((p) => p.message);

  it("REQ-076 checkCoverage: two validations of one requirement need a test each", () => {
    const one = 'it("REQ-004 cancelBooking/organizerOnly: rejects", ...)\n';
    expect(messages(one, text("", ""))).toEqual([]);
    expect(checkCoverage(ontologyOf(text()), [{ path: "test/a.test.ts", text: COMMENT + one }])).toEqual([
      {
        severity: "warning",
        element: "actionTypes.cancelBooking",
        validation: 1,
        id: "notStarted",
        message: 'validations[1] of actionTypes.cancelBooking ("Not started.") has no test that names cancelBooking/notStarted.',
      },
    ]);
    expect(messages(`${one}cancelBooking/notStarted\n`)).toEqual([]);
  });

  it("REQ-076 checkCoverage: matches the whole name, and does not count the requirement ID", () => {
    expect(messages("REQ-004 cancelBooking\nxcancelBooking/organizerOnly\ncancelBooking/notStartedYet\ncancelBooking/organizerOnly-2\n")).toHaveLength(2);
  });

  it("REQ-076 checkCoverage: a path is not a name", () => {
    const paths = 'import a from "../src/cancelBooking/organizerOnly";\nimport b from "cancelBooking/notStarted.json";\nread("cancelBooking/notStarted/x");\n';
    expect(messages(paths)).toHaveLength(2);
    expect(messages("cancelBooking/organizerOnly: rejects\n(cancelBooking/notStarted). Then")).toEqual([]);
  });

  it("REQ-076 checkCoverage: an id is enough without requirements", () => {
    expect(messages("cancelBooking/organizerOnly cancelBooking/notStarted", text().replaceAll("requirements: [REQ-004], ", ""))).toEqual([]);
  });
});
