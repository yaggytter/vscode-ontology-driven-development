import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "./parse";
import { buildAgentTools } from "./export/agentTools";
import { buildContextSummary } from "./export/contextSummary";
import { objectOntologyToTurtle } from "./export/turtle";

// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology

/** REQ-008: a rule may say in plain language what op and set cannot. */
function withRule(rule: string): string {
  return `objectOntology: 1
name: Booking
namespace: urn:test:booking#
objectTypes:
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: { type: string, required: true }
      version: integer
actionTypes:
  confirmBooking:
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
      nextVersion: { type: integer, required: true }
    rules:
${rule}      - { op: deleteObject, objectType: Booking, object: booking }
`;
}

const DESCRIBED = withRule(
  "      - { op: modifyObject, objectType: Booking, object: booking, set: { version: $nextVersion }, description: One more than the current version. }\n",
);

function diagnostics(rule: string): [string, string][] {
  return parseObjectOntology(withRule(rule)).diagnostics.map((d) => [d.severity, d.message]);
}

describe("rule description", () => {
  it("REQ-008 diagnoseDocument: reads the description, and leaves rules without one alone", () => {
    const { ontology, diagnostics: found } = parseObjectOntology(DESCRIBED);
    expect(found).toEqual([]);
    const [described, plain] = ontology?.actionTypes[0].rules ?? [];
    expect(described.description).toBe("One more than the current version.");
    expect(plain.description).toBeUndefined();
  });

  it("REQ-008 diagnoseDocument: reports an empty or non-string description and keeps the rule", () => {
    const empty = parseObjectOntology(withRule('      - { op: deleteObject, objectType: Booking, object: booking, description: "" }\n'));
    expect(empty.diagnostics.map((d) => [d.severity, d.message])).toEqual([["error", "A rule of confirmBooking has an empty description."]]);
    expect(empty.ontology?.actionTypes[0].rules).toHaveLength(2);
    for (const value of ["[a, b]", "{ a: b }"]) {
      expect(diagnostics(`      - { op: deleteObject, objectType: Booking, object: booking, description: ${value} }\n`)).toEqual([
        ["error", "A rule of confirmBooking needs a description that is text."],
      ]);
    }
    expect(diagnostics('      - { op: deleteObject, objectType: Booking, object: booking, description: "   " }\n')).toEqual([
      ["error", "A rule of confirmBooking has an empty description."],
    ]);
  });

  it("REQ-008 diagnoseDocument: reports a number or a boolean as a description that is not text", () => {
    for (const value of ["42", "true"]) {
      expect(diagnostics(`      - { op: deleteObject, objectType: Booking, object: booking, description: ${value} }\n`)).toEqual([
        ["error", "A rule of confirmBooking needs a description that is text."],
      ]);
    }
  });

  it("REQ-008 diagnoseDocument: treats a description with no value as absent", () => {
    const { ontology, diagnostics: found } = parseObjectOntology(withRule("      - { op: deleteObject, objectType: Booking, object: booking, description: }\n"));
    expect(found).toEqual([]);
    expect(ontology?.actionTypes[0].rules[0].description).toBeUndefined();
  });
});

describe("rule description in exports", () => {
  const ontology = parseObjectOntology(DESCRIBED).ontology;
  if (!ontology) throw new Error("test ontology did not parse");

  it("REQ-008 exportOntology: writes the description after its rule in the summary", () => {
    expect(buildContextSummary(ontology)).toContain("  - modifyObject Booking (sets version = $nextVersion) — One more than the current version.");
  });

  it("REQ-008 exportOntology: writes the description after its rule in the tool description", () => {
    expect(buildAgentTools(ontology).tools[0].description).toContain("modifyObject Booking setting version = $nextVersion (One more than the current version.); deleteObject Booking.");
  });

  it("REQ-008 exportOntology: writes the description as the rule's rdfs:comment in Turtle", async () => {
    expect(await objectOntologyToTurtle(ontology)).toMatch(/rdfs:comment "One more than the current version\."/);
  });
});
