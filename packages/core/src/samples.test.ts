// Ontology: actionTypes.createSample
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "./parse";

const ROOT = join(__dirname, "..", "..", "..");
const SAMPLES = join(ROOT, "packages", "vscode", "samples");
const SKILL = join(ROOT, "skills", "ontology-driven-development");

/** The YAML blocks of a page that are a whole ontology. */
function ontologiesIn(page: string): string[] {
  return [...readFileSync(page, "utf8").matchAll(/```yaml\n([\s\S]*?)```/g)].map(([, yaml]) => yaml).filter((yaml) => /^objectOntology:/m.test(yaml) && /^\s+expr:/m.test(yaml));
}

/** examples/claude-code has copies of these, and its server finds its checks by the text of each expression. */
const NOT_YET_CEL = ["delivery-ops.oont.yaml", "support-desk.oont.yaml"];
const files = readdirSync(SAMPLES).filter((name) => name.endsWith(".oont.yaml") && !NOT_YET_CEL.includes(name));
const ontologies: Array<[string, string]> = [
  ...files.map((name): [string, string] => [name, readFileSync(join(SAMPLES, name), "utf8")]),
  ["starter.oont.yaml", readFileSync(join(SKILL, "assets", "starter.oont.yaml"), "utf8")],
  ...ontologiesIn(join(SKILL, "references", "object-ontology-cheatsheet.md")).map((text): [string, string] => ["the cheatsheet", text]),
];

describe("the expressions people copy", () => {
  it("REQ-060 createSample: covers samples, the starter and the cheatsheet", () => {
    expect(ontologies.map(([name]) => name)).toEqual([...files, "starter.oont.yaml", "the cheatsheet"]);
    expect(files).toEqual(expect.arrayContaining(["cafe-orders.oont.yaml", "plant-maintenance.oont.yaml", "room-booking.oont.yaml"]));
  });

  it.each(ontologies)("REQ-060 createSample: %s is written in CEL, without a mistake", (_, text) => {
    const { ontology, diagnostics } = parseObjectOntology(text);
    expect(ontology?.exprLanguage).toBe("cel");
    expect(diagnostics.filter((d) => d.severity !== "info")).toEqual([]);
  });
});
