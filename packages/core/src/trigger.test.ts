import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "./parse";
import { buildAgentTools } from "./export/agentTools";
import { buildContextSummary } from "./export/contextSummary";
import { objectOntologyToTurtle } from "./export/turtle";
import { withoutUnused } from "../test/diagnostics";

// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology

/** REQ-007: an action type may state what runs it when no user does. */
function withTrigger(trigger: string): string {
  return `objectOntology: 1
name: Booking
namespace: urn:test:booking#
actionTypes:
  releaseNoShow:
    displayName: Release a no-show booking
${trigger}    parameters:
      bookingId: { type: string, required: true }
  reserveRoom:
    parameters:
      roomId: { type: string, required: true }
`;
}

const SCHEDULED = withTrigger('    trigger: { kind: schedule, description: "Every minute, for bookings 15 minutes past their start." }\n');

function diagnostics(trigger: string): [string, string][] {
  return withoutUnused(parseObjectOntology(withTrigger(trigger)).diagnostics).map((d) => [d.severity, d.message]);
}

describe("trigger", () => {
  it("REQ-007 diagnoseDocument: reads kind and description, and leaves action types without a trigger alone", () => {
    const { ontology, diagnostics: found } = parseObjectOntology(SCHEDULED);
    expect(withoutUnused(found)).toEqual([]);
    expect(ontology?.actionTypes[0].trigger).toEqual({ kind: "schedule", description: "Every minute, for bookings 15 minutes past their start." });
    expect(ontology?.actionTypes[1].trigger).toBeUndefined();
  });

  it("REQ-007 diagnoseDocument: accepts an event trigger with x- fields", () => {
    const { ontology, diagnostics: found } = parseObjectOntology(withTrigger("    trigger:\n      kind: event\n      description: When a booking is cancelled.\n      x-source: calendar\n"));
    expect(withoutUnused(found)).toEqual([]);
    expect(ontology?.actionTypes[0].trigger).toEqual({ kind: "event", description: "When a booking is cancelled.", extensions: { "x-source": "calendar" } });
  });

  it("REQ-007 diagnoseDocument: reports a missing or unknown kind and a missing description as errors", () => {
    expect(diagnostics("    trigger: { description: Every minute. }\n")).toEqual([["error", "A trigger of releaseNoShow needs kind: one of event, schedule."]]);
    expect(diagnostics("    trigger: { kind: cron, description: Every minute. }\n")).toEqual([["error", "A trigger of releaseNoShow needs kind: one of event, schedule."]]);
    expect(diagnostics("    trigger: { kind: schedule }\n")).toEqual([["error", "A trigger of releaseNoShow needs a description."]]);
    expect(diagnostics("    trigger: { kind: schedule, description: [a, b] }\n")).toEqual([["error", "description must be a single value."]]);
    expect(diagnostics('    trigger: { kind: schedule, description: "" }\n')).toEqual([["error", "A trigger of releaseNoShow needs a description."]]);
  });

  it("REQ-007 diagnoseDocument: treats a trigger with no value as absent", () => {
    const { ontology, diagnostics: found } = parseObjectOntology(withTrigger("    trigger:\n"));
    expect(withoutUnused(found)).toEqual([]);
    expect(ontology?.actionTypes[0].trigger).toBeUndefined();
  });

  it("REQ-007 diagnoseDocument: reports a trigger that is not a mapping, and warns about unknown fields", () => {
    expect(diagnostics("    trigger: every minute\n")).toEqual([["error", "A trigger of releaseNoShow must be a mapping with kind and description."]]);
    expect(diagnostics("    trigger: { kind: schedule, description: Every minute., every: 1m }\n")).toEqual([
      ["warning", 'Unknown field "every" in the trigger of releaseNoShow. Expected one of: kind, description.'],
    ]);
  });
});

describe("trigger in exports", () => {
  const ontology = parseObjectOntology(SCHEDULED).ontology;
  if (!ontology) throw new Error("test ontology did not parse");

  it("REQ-007 exportOntology: writes the trigger into the summary", () => {
    expect(buildContextSummary(ontology)).toContain("Trigger (schedule): Every minute, for bookings 15 minutes past their start.");
  });

  it("REQ-007 exportOntology: writes the trigger into the tool description", () => {
    const [release, reserve] = buildAgentTools(ontology).tools;
    expect(release.description).toContain("Trigger (schedule): Every minute, for bookings 15 minutes past their start.");
    expect(reserve.description).not.toContain("Trigger");
  });

  it("REQ-007 exportOntology: writes the trigger to the Turtle projection", async () => {
    expect(await objectOntologyToTurtle(ontology)).toContain("Every minute");
  });
});
