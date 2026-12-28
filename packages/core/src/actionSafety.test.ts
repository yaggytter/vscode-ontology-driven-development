import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { parseObjectOntology } from "./parse";
import type { ObjectOntology } from "./model";
import { buildAgentTools, type AgentToolDefinition } from "./export/agentTools";
import { buildContextSummary } from "./export/contextSummary";
import { objectOntologyToTurtle } from "./export/turtle";
import { withoutUnused } from "../test/diagnostics";

// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology

/** REQ-044: an action type may state whether it can be undone and whose approval it needs. */
const CREATE = "{ op: createObject, objectType: Booking, set: { bookingId: $bookingId } }";
const MODIFY = "{ op: modifyObject, objectType: Booking, object: booking, set: { bookingId: $bookingId } }";

function source(fields: string, rules: readonly string[] = [CREATE]): string {
  return `objectOntology: 1
name: Booking
namespace: urn:test:booking#
objectTypes:
  Booking: { primaryKey: bookingId, properties: { bookingId: string } }
actionTypes:
  reserveRoom:
${fields}    parameters:
      booking: { type: objectRef, objectType: Booking }
      bookingId: { type: string, required: true }
    rules: [${rules.join(", ")}]
  cancelBooking:
    parameters:
      bookingId: { type: string, required: true }
`;
}

function read(text: string): { ontology: ObjectOntology; found: [string, string][] } {
  const { ontology, diagnostics } = parseObjectOntology(text);
  if (!ontology) throw new Error("test ontology did not parse");
  return { ontology, found: withoutUnused(diagnostics).map((d) => [d.severity, d.message]) };
}

const found = (fields: string): [string, string][] => read(source(fields)).found;
const tool = (fields: string, rules?: readonly string[]): AgentToolDefinition => buildAgentTools(read(source(fields, rules)).ontology).tools[0];

describe("reversible, reversedBy and approval", () => {
  it("REQ-044 diagnoseDocument: reads them, and leaves action types without them alone", () => {
    const { ontology, found: none } = read(source("    reversible: true\n    reversedBy: [cancelBooking]\n    approval: { by: reviewer, description: Another admin agrees., x-note: 1 }\n"));
    expect(none).toEqual([]);
    expect(ontology.actionTypes[0]).toMatchObject({
      reversible: true,
      reversedBy: ["cancelBooking"],
      approval: { by: "reviewer", description: "Another admin agrees.", extensions: { "x-note": 1 } },
    });
    for (const field of ["reversible", "reversedBy", "approval"]) {
      expect(ontology.actionTypes[1]).not.toHaveProperty(field);
    }
  });

  it("REQ-044 diagnoseDocument: treats them with no value as absent", () => {
    const { ontology, found: none } = read(source("    reversible:\n    reversedBy:\n    approval:\n"));
    expect(none).toEqual([]);
    expect(ontology.actionTypes[0]).not.toHaveProperty("reversible");
    expect(ontology.actionTypes[0]).not.toHaveProperty("reversedBy");
    expect(ontology.actionTypes[0]).not.toHaveProperty("approval");
  });

  it("REQ-044 diagnoseDocument: reports a reversible that is not true or false", () => {
    expect(found("    reversible: maybe\n")).toEqual([["error", "reversible must be true or false."]]);
  });

  it("REQ-044 diagnoseDocument: reports reversedBy without reversible: true, with unknown names, with itself, or empty", () => {
    const needsTrue = "reversedBy of reserveRoom needs reversible: true.";
    expect(found("    reversible: false\n    reversedBy: [cancelBooking]\n")).toEqual([["error", needsTrue]]);
    expect(found("    reversedBy: [cancelBooking]\n")).toEqual([["error", needsTrue]]);
    expect(found("    reversible: true\n    reversedBy: [noSuchAction]\n")).toEqual([["error", 'reversedBy of reserveRoom names unknown action type "noSuchAction".']]);
    expect(found("    reversible: true\n    reversedBy: [reserveRoom]\n")).toEqual([["error", "reserveRoom cannot be in its own reversedBy."]]);
    expect(found("    reversible: true\n    reversedBy: []\n")).toEqual([["error", "reversedBy of reserveRoom must name at least one action type."]]);
    expect(found("    reversible: true\n    reversedBy: cancelBooking\n")).toEqual([["error", "reversedBy of reserveRoom must be a list."]]);
  });

  it("REQ-044 diagnoseDocument: reports an approval without a known by or without a description", () => {
    const by = "An approval of reserveRoom needs by: one of requester, reviewer.";
    const description = "An approval of reserveRoom needs a description.";
    expect(found("    approval: { by: human, description: X }\n")).toEqual([["error", by]]);
    expect(found("    approval: { by: admin, description: X }\n")).toEqual([["error", by]]);
    expect(found("    approval: { description: X }\n")).toEqual([["error", by]]);
    expect(found("    approval: { by: reviewer }\n")).toEqual([["error", description]]);
    expect(found('    approval: { by: reviewer, description: "  " }\n')).toEqual([["error", description]]);
    expect(found("    approval: { by: reviewer, description: [a] }\n")).toEqual([["error", "description must be a single value."]]);
    expect(found("    approval: reviewer\n")).toEqual([["error", "An approval of reserveRoom must be a mapping with by and description."]]);
  });

  it("REQ-044 diagnoseDocument: warns about an approval on an action that the system runs", () => {
    expect(found("    approval: { by: reviewer, description: X }\n    trigger: { kind: event, description: On cancel. }\n")).toEqual([
      ["warning", "reserveRoom has both approval and trigger: the system would wait for a person's approval."],
    ]);
  });
});

describe("reversible, reversedBy and approval in exports", () => {
  const TRIGGER = "    trigger: { kind: event, description: On cancel. }\n";

  it("REQ-044 exportOntology: says in the tool that an action cannot be undone, before the trigger", () => {
    const lines = tool(`    reversible: false\n${TRIGGER}`).description.split("\n");
    expect(lines.slice(-2)).toEqual(["Irreversible: this action cannot be undone by any action in this ontology.", "Trigger (event): On cancel."]);
  });

  it("REQ-044 exportOntology: names the actions that undo it", () => {
    expect(tool("    reversible: true\n    reversedBy: [cancelBooking]\n").description).toContain("\nReversible by: cancelBooking.");
    expect(tool("    reversible: true\n").description).not.toContain("eversible");
  });

  it("REQ-044 exportOntology: tells the agent whose approval it needs", () => {
    expect(tool("    approval: { by: requester, description: Check the date. }\n").description).toContain(
      "\nRequires confirmation before it is called: Check the date. Ask the user to confirm first.",
    );
    expect(tool("    approval: { by: reviewer, description: Another admin agrees. }\n").description).toContain(
      "\nRequires approval by another person before it is called: Another admin agrees. The user's own confirmation is not enough.",
    );
  });

  it("REQ-044 exportOntology: sets destructiveHint from the rules, not from reversible", () => {
    const approval = "    approval: { by: requester, description: X }\n";
    expect(tool("    reversible: false\n", [CREATE]).annotations).toEqual({ destructiveHint: false });
    expect(tool("    reversible: true\n", [CREATE, MODIFY]).annotations).toEqual({ destructiveHint: true });
    expect(tool(approval, ["{ op: deleteObject, objectType: Booking, object: booking }"]).annotations).toEqual({ destructiveHint: true });
    expect(tool(approval, []).annotations).toBeUndefined();
    expect(tool("", [MODIFY])).not.toHaveProperty("annotations");
  });

  it("REQ-044 exportOntology: writes them into the summary", () => {
    const summary = (fields: string): string => buildContextSummary(read(source(fields)).ontology);
    expect(summary("    reversible: false\n")).toContain("\nReversible: no\n");
    expect(summary("    reversible: true\n")).toContain("\nReversible: yes\n");
    expect(summary("    reversible: true\n    reversedBy: [cancelBooking]\n")).toContain("\nReversible: yes (by cancelBooking)\n");
    expect(summary("    approval: { by: reviewer, description: X }\n")).toContain("\nApproval (reviewer): X\n");
    expect(summary("")).not.toMatch(/Reversible|Approval/);
  });

  it("REQ-044 exportOntology: writes them into Turtle", async () => {
    const turtle = await objectOntologyToTurtle(read(source("    reversible: true\n    reversedBy: [cancelBooking]\n    approval: { by: requester, description: X }\n")).ontology);
    expect(turtle).toContain("oont:reversible true");
    expect(turtle).toMatch(/oont:reversedBy <urn:test:booking#action\/cancelBooking>/);
    expect(turtle).toContain('oont:approvalBy "requester"');
    expect(turtle).toContain('oont:approvalDescription "X"');
    expect(await objectOntologyToTurtle(read(source("")).ontology)).not.toMatch(/reversible|reversedBy|approval/);
  });

  it("REQ-044 exportOntology: reads JSON as it reads YAML", () => {
    const text = source("    reversible: false\n    approval: { by: reviewer, description: X }\n");
    const json = JSON.stringify(parseYaml(text));
    expect(buildAgentTools(read(json).ontology)).toEqual(buildAgentTools(read(text).ontology));
  });
});
