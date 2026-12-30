// Ontology: actionTypes.checkProject
import Ajv from "ajv";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { parseProjectConfig } from "./projectConfig";

const schema = JSON.parse(readFileSync(join(__dirname, "..", "schemas", "oont-config.schema.json"), "utf8")) as object;
const fitsSchema = new Ajv({ strict: false }).compile(schema);
const START = "oontConfig: 1\nontology: [ontology]\n";

describe("oont.config.yaml", () => {
  it("REQ-056 checkProject: reads every field", () => {
    const text = `${START}code: [src]
tests: [test]
results: [reports/junit.xml]
strict: true
exports: [{ kind: tools, ontology: ontology/a.oont.yaml, file: tools.json, actions: [reserve] }, { kind: cases, ontology: o, file: f }, { kind: states, ontology: o, file: s, type: Booking.status }]
questions: [ontology/a.questions.yaml]
commits: { ontology: ontology/a.oont.yaml, since: 3a91ff4 }
`;
    expect(fitsSchema(parse(text))).toBe(true);
    expect(parseProjectConfig(text)).toEqual({
      ok: true,
      config: {
        ontology: ["ontology"],
        code: ["src"],
        tests: ["test"],
        results: ["reports/junit.xml"],
        strict: true,
        exports: [
          { kind: "tools", ontology: "ontology/a.oont.yaml", file: "tools.json", actions: ["reserve"] },
          { kind: "cases", ontology: "o", file: "f" },
          { kind: "states", ontology: "o", file: "s", type: "Booking.status" },
        ],
        questions: ["ontology/a.questions.yaml"],
        commits: { ontology: "ontology/a.oont.yaml", since: "3a91ff4", code: ["src"] },
      },
    });
    expect(parseProjectConfig(START)).toEqual({ ok: true, config: { ontology: ["ontology"], code: [], tests: [], results: [], strict: false, exports: [], questions: [] } });
  });

  it("REQ-056 checkProject: commits can fail on a claim of no change", () => {
    const parsed = parseProjectConfig(`${START}code: [src]\ncommits: { ontology: o, failOn: [none] }\n`);
    expect(parsed.ok && parsed.config.commits?.failOn).toEqual(["none"]);
  });

  it("REQ-056 checkProject: commits can have code of its own", () => {
    for (const text of [`${START}commits: { ontology: o, code: [packages] }\n`, `${START}code: [src]\ncommits: { ontology: o, code: [packages] }\n`]) {
      const parsed = parseProjectConfig(text);
      expect(parsed.ok && parsed.config.commits?.code).toEqual(["packages"]);
      expect(fitsSchema(parse(text))).toBe(true);
    }
  });

  it.each([
    ["a typing mistake", `${START}result: [a.xml]\n`, 'The file has an unknown field "result". Did you mean "results"?'],
    ["a command", `${START}testCommand: npm test\n`, 'The file has an unknown field "testCommand".'],
    ["no version", "ontology: [o]\n", "oontConfig is missing. Write oontConfig: 1."],
    ["another version", "oontConfig: 2\nontology: [o]\n", "oontConfig must be 1, the version of this file."],
    ["no ontology", "oontConfig: 1\n", "ontology is missing. Write the files and directories, such as ontology: [ontology]."],
    ["one text for a list", `${START}code: src\n`, "code must be a list of texts, such as [src]."],
    ["an empty list", `${START}code: []\n`, "code must be a list of texts, such as [src]."],
    ["a field without a value", `${START}results:\n`, "results must be a list of texts, such as [src]."],
    ["strict as text", `${START}strict: "yes"\n`, "strict must be true or false."],
    ["strict without a value", `${START}strict:\n`, "strict must be true or false."],
    ["tests without code", `${START}tests: [test]\n`, "tests needs code: without it, no check reads the tests."],
    ["commits without code", `${START}commits: { ontology: o }\n`, "commits needs code: without it, no commit changes the code."],
    ["an empty code of commits", `${START}code: [src]\ncommits: { ontology: o, code: [] }\n`, "commits.code must be a list of texts, such as [src]."],
    ["commits without an ontology", `${START}code: [src]\ncommits: { sinse: a }\n`, 'commits has an unknown field "sinse". Did you mean "since"?|commits.ontology is missing.'],
    ["an unknown value of failOn", `${START}code: [src]\ncommits: { ontology: o, failOn: [nome] }\n`, 'commits.failOn has an unknown value "nome". Use none.'],
    ["a commit that is a number", `${START}code: [src]\ncommits: { ontology: o, since: 1234567 }\n`, "commits.since must be text. Put it in quotes."],
    ["another kind of export", `${START}exports: [{ kind: pdf, ontology: o, file: f }]\n`, "exports[0].kind must be tools, summary, turtle, states or cases."],
    ["actions for a summary", `${START}exports: [{ kind: summary, ontology: o, file: f, actions: [a] }]\n`, "exports[0].actions works only with kind tools and kind cases."],
    ["a type for tools", `${START}exports: [{ kind: tools, ontology: o, file: f, type: A.b }]\n`, "exports[0].type works only with kind states."],
    ["an export without a file", `${START}exports: [{ kind: tools, ontology: o }]\n`, "exports[0].file is missing."],
    ["exports as a mapping", `${START}exports: { kind: tools }\n`, "exports must be a list of mappings with kind, ontology and file."],
    ["one text for questions", `${START}questions: a.yaml\n`, "questions must be a list of texts, such as [ontology/app.questions.yaml]."],
    ["a list", "- a\n", "The file must be a mapping."],
    ["nothing", "# empty\n", "The file must be a mapping."],
  ])("REQ-056, REQ-051 checkProject: refuses %s", (_, text, problems) => {
    expect(fitsSchema(parse(text))).toBe(false);
    expect(parseProjectConfig(text)).toEqual({ ok: false, problems: problems.split("|") });
  });

  it("REQ-056, REQ-051 checkProject: refuses text that is not YAML", () => {
    const result = parseProjectConfig("oontConfig: 1\noontConfig: [\n");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems.join(" ")).toMatch(/line \d/);
  });
});

describe("the templates", () => {
  it.each([
    ["skills", "ontology-driven-development", "assets", "oont.config.yaml"],
    ["oont.config.yaml"],
    ["examples", "cases-nodejs", "oont.config.yaml"],
  ])("REQ-056 checkProject: %s can be read", (...path) => {
    const text = readFileSync(join(__dirname, "..", "..", "..", ...path), "utf8");
    expect(parseProjectConfig(text).ok).toBe(true);
    expect(fitsSchema(parse(text))).toBe(true);
  });
});
