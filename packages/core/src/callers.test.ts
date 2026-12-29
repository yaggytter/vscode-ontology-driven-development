import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "./parse";
import { actionCallers, type ObjectOntology } from "./model";
import { agentActionProblem, agentToolsJson, buildAgentTools } from "./export/agentTools";
import { buildContextSummary } from "./export/contextSummary";
import { objectOntologyToTurtle } from "./export/turtle";
import { withoutUnused } from "../test/diagnostics";

// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology

/** REQ-009: an action type may state who can call it. */
function withCallers(callers: string): string {
  return `objectOntology: 1
name: Booking
namespace: urn:test:booking#
actionTypes:
  releaseNoShow:
    displayName: Release a no-show booking
${callers}    parameters:
      bookingId: { type: string, required: true }
  reserveRoom:
    parameters:
      roomId: { type: string, required: true }
  cancelBooking:
    parameters:
      bookingId: { type: string, required: true }
`;
}

function read(callers: string): { ontology: ObjectOntology; found: [string, string][] } {
  const { ontology, diagnostics } = parseObjectOntology(withCallers(callers));
  if (!ontology) throw new Error("test ontology did not parse");
  return { ontology, found: withoutUnused(diagnostics).map((d) => [d.severity, d.message]) };
}

const toolNames = (ontology: ObjectOntology, actions?: string[]): string[] => buildAgentTools(ontology, { actions }).tools.map((t) => t.name);

describe("callers", () => {
  it("REQ-009 diagnoseDocument: reads the list, and treats an action type without one as callable by users and agents", () => {
    const { ontology, found } = read("    callers: [system, user]\n");
    expect(found).toEqual([]);
    expect(ontology.actionTypes[0].callers).toEqual(["system", "user"]);
    expect(ontology.actionTypes[1].callers).toBeUndefined();
    expect(actionCallers(ontology.actionTypes[1])).toEqual(["user", "agent"]);
  });

  it("REQ-009 diagnoseDocument: treats callers with no value as absent", () => {
    const { ontology, found } = read("    callers:\n");
    expect(found).toEqual([]);
    expect(ontology.actionTypes[0].callers).toBeUndefined();
  });

  it("REQ-009 diagnoseDocument: reports an empty list, an unknown value and a value that is not a list as errors", () => {
    const needs = "callers of releaseNoShow must list at least one of user, agent, system.";
    expect(read("    callers: []\n").found).toEqual([["error", needs]]);
    expect(read("    callers: [robot]\n").found).toEqual([["error", 'Unknown caller "robot" in callers of releaseNoShow. Use user, agent or system.']]);
    expect(read("    callers: system\n").found).toEqual([["error", "callers of releaseNoShow must be a list."]]);
    expect(read("    callers: [[agent]]\n").found).toEqual([["error", "Items of callers of releaseNoShow must be user, agent or system."]]);
    expect(read("    callers: [~]\n").found).toEqual([["error", "Items of callers of releaseNoShow must be user, agent or system."]]);
  });

  it("REQ-009 diagnoseDocument: warns about a repeated value and keeps it once", () => {
    const { ontology, found } = read("    callers: [agent, agent]\n");
    expect(found).toEqual([["warning", 'Caller "agent" is listed more than once in callers of releaseNoShow.']]);
    expect(ontology.actionTypes[0].callers).toEqual(["agent"]);
  });

  it("REQ-009 exportOntology: a mistyped list never makes an action an agent tool", () => {
    for (const callers of ["[]", "[robot]", "system"]) {
      expect(toolNames(read(`    callers: ${callers}\n`).ontology), callers).toEqual(["reserveRoom", "cancelBooking"]);
    }
  });
});

describe("callers in exports", () => {
  const system = read("    callers: [system]\n").ontology;

  it("REQ-009 exportOntology: leaves an action that agents may not call out of the tools", () => {
    expect(toolNames(system)).toEqual(["reserveRoom", "cancelBooking"]);
    expect(toolNames(read("    callers: [system, agent]\n").ontology)).toEqual(["releaseNoShow", "reserveRoom", "cancelBooking"]);
  });

  it("REQ-009 exportOntology: a trigger alone does not take an action out of the tools", () => {
    const { ontology } = read("    trigger: { kind: schedule, description: Every minute. }\n");
    expect(toolNames(ontology)).toContain("releaseNoShow");
  });

  it("REQ-009 exportOntology: writes callers into the summary and Turtle only for the action types that state them", async () => {
    const both = read("    callers: [user, system]\n").ontology;
    expect(buildContextSummary(both).match(/^Callers: .*$/gm)).toEqual(["Callers: user, system"]);
    const turtle = await objectOntologyToTurtle(both);
    expect(turtle.match(/oont:callers [^;.]*/g)).toEqual(['oont:callers "user", "system"']);
    const without = read("").ontology;
    expect(buildContextSummary(without)).not.toContain("Callers");
    expect(await objectOntologyToTurtle(without)).not.toContain("callers");
  });

  it("REQ-040 exportOntology: writes only the named action types, in the order of the ontology", () => {
    expect(toolNames(system, ["cancelBooking", "reserveRoom", "cancelBooking"])).toEqual(["reserveRoom", "cancelBooking"]);
    expect(JSON.parse(agentToolsJson(system, { actions: ["cancelBooking"] })).tools).toHaveLength(1);
  });

  it("REQ-040 exportOntology: says why a name cannot be exported as a tool", () => {
    expect(agentActionProblem(system, "reserveRoom")).toBeUndefined();
    expect(agentActionProblem(system, "noSuchAction")).toBe('The ontology has no action type "noSuchAction".');
    expect(agentActionProblem(system, "releaseNoShow")).toBe('Agents may not call releaseNoShow: its callers are system.');
  });
});
