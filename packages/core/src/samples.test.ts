// Ontology: actionTypes.createSample
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildStateDiagram } from "./export/stateDiagram";
import { parseObjectOntology } from "./parse";

const ROOT = join(__dirname, "..", "..", "..");
const SAMPLES = join(ROOT, "packages", "vscode", "samples");
const SKILL = join(ROOT, "skills", "ontology-driven-development");

/** The YAML blocks of a page that are a whole ontology. */
function ontologiesIn(page: string): string[] {
  return [...readFileSync(page, "utf8").matchAll(/```yaml\n([\s\S]*?)```/g)].map(([, yaml]) => yaml).filter((yaml) => /^objectOntology:/m.test(yaml) && /^\s+expr:/m.test(yaml));
}

const files = readdirSync(SAMPLES).filter((name) => name.endsWith(".oont.yaml"));
const ontologies: Array<[string, string]> = [
  ...files.map((name): [string, string] => [name, readFileSync(join(SAMPLES, name), "utf8")]),
  ["starter.oont.yaml", readFileSync(join(SKILL, "assets", "starter.oont.yaml"), "utf8")],
  ...ontologiesIn(join(SKILL, "references", "object-ontology-cheatsheet.md")).map((text): [string, string] => ["the cheatsheet", text]),
];

describe("the expressions people copy", () => {
  it("REQ-060 createSample: covers samples, the starter and the cheatsheet", () => {
    expect(ontologies.map(([name]) => name)).toEqual([...files, "starter.oont.yaml", "the cheatsheet"]);
    expect(files).toEqual(expect.arrayContaining(["cafe-orders.oont.yaml", "delivery-ops.oont.yaml", "plant-maintenance.oont.yaml", "room-booking.oont.yaml", "support-desk.oont.yaml"]));
  });

  it.each(ontologies)("REQ-060 createSample: %s is written in CEL, without a mistake", (_, text) => {
    const { ontology, diagnostics } = parseObjectOntology(text);
    expect(ontology?.exprLanguage).toBe("cel");
    expect(diagnostics.filter((d) => d.severity !== "info")).toEqual([]);
  });

  it.each(ontologies.filter(([name]) => ["room-booking.oont.yaml", "starter.oont.yaml", "the cheatsheet"].includes(name)))("REQ-060 createSample: every condition of %s has an example that passes and one that only it rejects", (_, text) => {
    const { ontology, diagnostics } = parseObjectOntology(text);
    const actions = (ontology?.actionTypes ?? []).filter((action) => action.validations.length > 0);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) {
      const rejectedBy = (action.examples ?? []).map(({ expect: expected }) => (expected?.outcome === "rejected" ? expected.rejectedBy.join() : expected?.outcome));
      expect(rejectedBy, action.apiName).toEqual(expect.arrayContaining(["accepted", ...action.validations.map(({ id }) => id)]));
    }
    expect(diagnostics.map((d) => d.code)).not.toContain("example-not-evaluated");
  });

  it.each(["room-booking.oont.yaml", "starter.oont.yaml"])("REQ-060 createSample: each action of %s that checks a state has allowedFrom", (name) => {
    const { ontology } = parseObjectOntology(new Map(ontologies).get(name) ?? "");
    const checksState = (ontology?.actionTypes ?? []).filter((action) => action.validations.some(({ expr }) => action.parameters.some((p) => p.objectType !== undefined && expr?.includes(`${p.id}.status`))));
    expect(checksState.length).toBeGreaterThan(0);
    expect(checksState.filter((action) => !action.allowedFrom).map((action) => action.apiName)).toEqual([]);
  });

  it("REQ-060 createSample: the states of a booking in the room booking sample", () => {
    const { ontology } = parseObjectOntology(new Map(ontologies).get("room-booking.oont.yaml") ?? "");
    expect(ontology && buildStateDiagram(ontology, "Booking.status")).toBe(`stateDiagram-v2
  %% Booking.status
  [*] --> reserved: reserveRoom
  reserved --> cancelled: cancelBooking
  reserved --> inUse: checkIn
  reserved --> released: releaseNoShow
  %% No action leaves: inUse, cancelled, released
`);
  });
});
