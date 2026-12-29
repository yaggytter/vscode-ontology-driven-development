// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology
import { describe, expect, it } from "vitest";
import { agentToolsJson, buildAgentTools } from "./export/agentTools";
import { buildContextSummary } from "./export/contextSummary";
import { objectOntologyToTurtle } from "./export/turtle";
import { parseObjectOntology } from "./parse";

const WITHOUT = `objectOntology: 1
exprLanguage: cel
name: Rooms
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string, role: string } }
  Booking:
    primaryKey: bookingId
    properties: { bookingId: string, status: string, cancelledBy: string }
linkTypes:
  bookingOrganizer:
    from: { objectType: Booking, name: organizer, cardinality: one }
    to: { objectType: Member, name: bookings, cardinality: many }
actionTypes:
  cancelBooking:
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
      requestedBy: { type: objectRef, objectType: Member, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: cancelled, cancelledBy: $requestedBy } }
      - { op: createLink, linkType: bookingOrganizer, from: booking, to: requestedBy }
    validations:
      - description: Only the organizer can cancel.
        expr: "booking.organizer == requestedBy"
`;
const PARAMETER = "requestedBy: { type: objectRef, objectType: Member, required: true }";
const withParameter = (parameter: string, action = ""): string => WITHOUT.replace(PARAMETER, parameter).replace("    rules:\n", `${action}    rules:\n`);
const ACTOR = "requestedBy: { type: objectRef, objectType: Member, from: actor }";

function found(text: string): string[] {
  return parseObjectOntology(text).diagnostics.map((d) => `${d.severity} ${d.code} ${text.slice(d.range.start, d.range.end)}`);
}

const ontologyOf = (text: string) => parseObjectOntology(text).ontology!;

describe("from: actor", () => {
  it("REQ-045 diagnoseDocument: is used like any other parameter in expressions, set and rules", () => {
    expect(found(withParameter(ACTOR))).toEqual([]);
    expect(ontologyOf(withParameter(ACTOR)).actionTypes[0].parameters[1]).toMatchObject({ from: "actor", required: true });
  });

  it("REQ-045 diagnoseDocument: reads JSON the same way", () => {
    const json = JSON.stringify({
      objectOntology: 1,
      name: "Rooms",
      objectTypes: { Member: { primaryKey: "id", properties: { id: "string" } } },
      actionTypes: { leave: { parameters: { me: { type: "objectRef", objectType: "Member", from: "agent" } }, rules: [{ op: "deleteObject", objectType: "Member", object: "me" }] } },
    });
    expect(found(json)).toEqual(['error parameter-from-invalid "agent"']);
    expect(found(json.replace('"agent"', '"actor"'))).toEqual([]);
  });

  it.each([
    ["another source", ACTOR.replace("actor", "agent"), "error parameter-from-invalid agent"],
    ["a list as the source", ACTOR.replace("actor", "[actor]"), "error parameter-from-invalid [actor]"],
    ["a plain type", "requestedBy: { type: string, from: actor }", "error actor-type string"],
    ["a list of objects", ACTOR.replace("objectRef,", '"objectRef[]",'), 'error actor-type "objectRef[]"'],
    ["required: false", ACTOR.replace("from:", "required: false, from:"), "error actor-optional false"],
  ])("REQ-045 diagnoseDocument: rejects %s", (_, parameter, expected) => {
    expect(found(withParameter(parameter))).toContain(expected);
  });

  it("REQ-045 diagnoseDocument: an empty from is an error, because the parameter would become an input again", () => {
    expect(found(withParameter("requestedBy:\n        type: objectRef\n        objectType: Member\n        from:\n"))).toEqual(["error parameter-from-invalid from"]);
  });

  it("REQ-045 diagnoseDocument: accepts required: true", () => {
    expect(found(withParameter(ACTOR.replace("from:", "required: true, from:")))).toEqual([]);
  });

  it("REQ-045 diagnoseDocument: rejects a second person who acts", () => {
    expect(found(withParameter(`${ACTOR}\n      approver: { type: objectRef, objectType: Member, from: actor }`))).toEqual(["error actor-duplicate actor"]);
  });

  it.each([
    ["callers: [system]", "    callers: [system]\n"],
    ["callers: [user, system]", "    callers: [user, system]\n"],
    ["a trigger", "    trigger: { kind: schedule, description: Every night. }\n"],
    ["both", "    callers: [system]\n    trigger: { kind: schedule, description: Every night. }\n"],
  ])("REQ-045 diagnoseDocument: warns once about %s", (_, action) => {
    expect(found(withParameter(ACTOR, action))).toEqual(["warning actor-without-person actor"]);
    expect(found(withParameter(PARAMETER, action))).toEqual([]);
  });
});

describe("the exports", () => {
  it("REQ-045 exportOntology: leaves the parameter out of the inputs of the tool, and says who fills it", () => {
    const [tool] = buildAgentTools(ontologyOf(withParameter(ACTOR))).tools;
    expect(Object.keys(tool.inputSchema.properties!)).toEqual(["booking"]);
    expect(tool.inputSchema.required).toEqual(["booking"]);
    const lines = tool.description.split("\n");
    const at = lines.indexOf("Filled by the server: requestedBy (Member) is the signed-in user, not an input.");
    expect(at).toBeGreaterThan(0);
    expect(lines[at + 1]).toMatch(/^Effects: .*cancelledBy = \$requestedBy/);
  });

  it("REQ-045 exportOntology: adds the description of the parameter", () => {
    const [tool] = buildAgentTools(ontologyOf(withParameter(ACTOR.replace("from:", "description: Who cancels, from:")))).tools;
    expect(tool.description).toContain("is the signed-in user, not an input. — Who cancels\n");
  });

  it("REQ-045 exportOntology: a tool may have no inputs at all", () => {
    const text = withParameter(ACTOR).replace(/      booking: .*\n/, "").replace(/      - \{ op: modify.*\n      - \{ op: createLink.*\n/, "      - { op: deleteObject, objectType: Member, object: requestedBy }\n");
    expect(buildAgentTools(ontologyOf(text)).tools[0].inputSchema).toEqual({ type: "object", properties: {}, required: [], additionalProperties: false });
  });

  it("REQ-045 exportOntology: the summary and Turtle say it", async () => {
    const ontology = ontologyOf(withParameter(ACTOR));
    expect(buildContextSummary(ontology)).toContain("  - requestedBy: Member (by primary key), filled by the server with the signed-in user; not an input\n");
    const turtle = await objectOntologyToTurtle(ontology);
    const block = turtle.split("\n\n").join("\n").split(/\.\n/).find((part) => part.includes("parameter/requestedBy> a "))!;
    expect(block).toContain('oont:from "actor"');
    expect(block).toMatch(/oont:required true/);
  });

  it("REQ-045 exportOntology: nothing changes without from", async () => {
    const ontology = ontologyOf(WITHOUT);
    const all = [agentToolsJson(ontology), buildContextSummary(ontology), await objectOntologyToTurtle(ontology)].join("\n");
    expect(all).not.toMatch(/illed by the server|oont:from "actor"/);
    expect(buildAgentTools(ontology).tools[0].inputSchema.required).toEqual(["booking", "requestedBy"]);
  });
});
