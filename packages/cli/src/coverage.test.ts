import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main, type CliIo } from "./cli";

// Ontology: actionTypes.checkCoverage

/** REQ-054: `oont coverage` checks that validations are named in their action's tests. */
const ONTOLOGY = `objectOntology: 1
name: Lending
requirements:
  REQ-001: Borrow an item
  REQ-002: One loan per item
actionTypes:
  borrowItem:
    requirements: [REQ-001]
    parameters:
      itemId: { type: string }
    validations:
      - description: The item is not on loan.
        requirements: [REQ-002]
      - description: The borrower is a member.
        requirements: [REQ-001]
`;

let dir: string;
// Built at run time so that the line does not count as a comment of this test file.
const NAMED = `// Ontology: ${"actionTypes"}.borrowItem\n`;

async function run(args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: CliIo = { cwd: dir, stdout: (text) => (out += text), stderr: (text) => (err += text) };
  return { code: await main(args, io), out, err };
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "oont-coverage-"));
  mkdirSync(join(dir, "ontology"));
  mkdirSync(join(dir, "test", "nested"), { recursive: true });
  mkdirSync(join(dir, "test", "node_modules"), { recursive: true });
  writeFileSync(join(dir, "ontology", "app.oont.yaml"), ONTOLOGY);
  writeFileSync(join(dir, "test", "borrow.test.ts"), `${NAMED}it("REQ-002 borrowItem: rejects an item on loan", () => {});\n`);
  writeFileSync(join(dir, "test", "node_modules", "x.test.ts"), `${NAMED}it("REQ-001 borrowItem: not counted", () => {});\n`);
  writeFileSync(join(dir, "test", "unnamed.test.ts"), 'it("REQ-001 borrowItem: not counted without a comment", () => {});\n');
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("oont coverage", () => {
  it("REQ-054 checkCoverage: warns about an untested validation, and fails only with --strict", async () => {
    const lenient = await run(["coverage", "--code", "test", "ontology"]);
    expect(lenient).toEqual({
      code: 0,
      out:
        `${join("ontology", "app.oont.yaml")}: warning: validations[1] of actionTypes.borrowItem ("The borrower is a member.") has no test that names REQ-001 with borrowItem.\n` +
        "1 file checked against 2 code files: 0 errors, 1 warning\n" +
        "0 action types with validations not checked (no test file names them)\n",
      err: "",
    });
    expect((await run(["coverage", "--strict", "--code", "test", "ontology"])).code).toBe(1);
  });

  it("REQ-054 checkCoverage: searches --code directories recursively", async () => {
    writeFileSync(join(dir, "test", "nested", "member.test.ts"), `${NAMED}it("REQ-001 borrowItem: rejects a non-member", () => {});\n`);
    const result = await run(["coverage", "--strict", "--format", "json", "--code", ".", "ontology"]);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out)).toEqual({
      files: [{ path: join("ontology", "app.oont.yaml"), problems: [] }],
      summary: { files: 1, codeFiles: 3, errors: 0, warnings: 0, uncheckedActionTypes: 0 },
    });
    rmSync(join(dir, "test", "nested", "member.test.ts"));
  });

  it("REQ-054 checkCoverage: counts an action type that no test file names, without a warning", async () => {
    const result = await run(["coverage", "--strict", "--code", "ontology", "ontology"]);
    expect(result).toEqual({
      code: 0,
      out: "1 file checked against 0 code files: 0 errors, 0 warnings\n1 action type with validations not checked (no test file names it)\n",
      err: "",
    });
    const json = await run(["coverage", "--strict", "--format", "json", "--code", "ontology", "ontology"]);
    expect(json.code).toBe(0);
    expect(JSON.parse(json.out).summary).toEqual({ files: 1, codeFiles: 0, errors: 0, warnings: 0, uncheckedActionTypes: 1 });
  });

  it("REQ-051, REQ-054 checkCoverage: exits 2 without --code, for a missing path or a file that is not an Object Ontology", async () => {
    writeFileSync(join(dir, "plain.yaml"), "just: yaml\n");
    for (const args of [
      ["coverage"],
      ["coverage", "ontology"],
      ["coverage", "--code", "test", "missing.oont.yaml"],
      ["coverage", "--code", "no-such-dir", "ontology"],
      ["coverage", "--code", "test", "plain.yaml"],
    ]) {
      expect((await run(args)).code, args.join(" ")).toBe(2);
    }
  });

  it("REQ-051, REQ-054 checkCoverage: exits 2 for a file that cannot be read as an Object Ontology, and points to oont validate", async () => {
    mkdirSync(join(dir, "broken"), { recursive: true });
    writeFileSync(join(dir, "broken", "yaml.oont.yaml"), "objectOntology: 1\nname: [unclosed\n");
    writeFileSync(join(dir, "broken", "json.oont.json"), '{"objectOntology": 1,');
    for (const file of ["broken/yaml.oont.yaml", "broken/json.oont.json"]) {
      const result = await run(["coverage", "--code", "test", file]);
      expect(result.code, file).toBe(2);
      expect(result.err, file).toContain(`${file} cannot be read as an Object Ontology; run oont validate for details.`);
    }
    expect((await run(["coverage", "--code", "test", "ontology"])).code).toBe(0);
  });
});

describe("oont coverage --results", () => {
  const junit = (...names: string[]): string => `<testsuites>${names.map((name) => `<testcase name="${name}"/>`).join("")}</testsuites>`;

  it("REQ-054 checkCoverage: reads the results of the tests, without --code", async () => {
    writeFileSync(join(dir, "a.xml"), junit("REQ-002 borrowItem: rejects an item on loan"));
    writeFileSync(join(dir, "b.xml"), junit("REQ-001 borrowItem: rejects a guest"));
    const one = await run(["coverage", "ontology", "--strict", "--results", "a.xml"]);
    expect([one.code, one.err]).toEqual([1, ""]);
    expect(one.out).toContain("has no passing test that names REQ-001 with borrowItem.");
    const both = await run(["coverage", "ontology", "--strict", "--results", "a.xml", "--results", "b.xml"]);
    expect(both).toEqual({ code: 0, err: "", out: "1 file checked against 2 test results (2 passed, 0 failed, 0 skipped): 0 errors, 0 warnings\n" });
    const json = JSON.parse((await run(["coverage", "ontology", "--format", "json", "--results", "a.xml"])).out) as { summary: unknown };
    expect(json.summary).toEqual({ files: 1, codeFiles: 0, tests: { passed: 1, failed: 0, skipped: 0 }, errors: 0, warnings: 1, uncheckedActionTypes: 0 });
  });

  it("REQ-051 checkCoverage: exits 2 for results it cannot use", async () => {
    writeFileSync(join(dir, "empty.xml"), junit());
    writeFileSync(join(dir, "doctype.xml"), `<!DOCTYPE x>${junit("a")}`);
    for (const [args, reason] of [
      [["--results", "empty.xml"], "Cannot use empty.xml as test results (JUnit XML): it has no tests (testcase)."],
      [["--results", "doctype.xml"], "it has a DOCTYPE"],
      [["--results", "missing.xml"], "Cannot read missing.xml"],
      [["--results", "test"], "test is a directory; --results needs a JUnit XML file."],
      [[], "coverage needs at least one --code <path> or --results <file>."],
      [["--test", "test"], "coverage needs at least one --code <path> or --results <file>."],
    ] as const) {
      const result = await run(["coverage", "ontology", ...args]);
      expect([result.code, result.out], args.join(" ")).toEqual([2, ""]);
      expect(result.err).toContain(reason);
    }
  });

  it("REQ-054 checkCoverage: --test makes test files of files with other names", async () => {
    mkdirSync(join(dir, "checks"));
    writeFileSync(join(dir, "checks", "borrow.ts"), `${NAMED}check("REQ-001 borrowItem: a guest");\ncheck("REQ-002 borrowItem: on loan");\n`);
    expect((await run(["coverage", "ontology", "--code", "checks"])).out).toContain("1 action type with validations not checked");
    expect((await run(["coverage", "ontology", "--strict", "--code", "checks", "--test", "checks"])).code).toBe(0);
  });
});

// Ontology: actionTypes.checkTrace
describe("oont trace --test", () => {
  it("REQ-052, REQ-051 checkTrace: reads the files as tests, and needs --code and paths that exist", async () => {
    mkdirSync(join(dir, "src"));
    mkdirSync(join(dir, "scenarios"));
    writeFileSync(join(dir, "src", "borrow.ts"), NAMED);
    writeFileSync(join(dir, "scenarios", "borrow.ts"), NAMED);
    expect((await run(["trace", "ontology", "--code", "src"])).out).toContain("has no tests");
    expect((await run(["trace", "ontology", "--strict", "--code", "src", "--test", "scenarios"])).out).toBe("1 file checked against 2 code files: 0 errors, 0 warnings\n");
    expect((await run(["trace", "ontology", "--test", "scenarios"])).err).toContain("trace needs at least one --code <path>.");
    expect((await run(["trace", "ontology", "--code", "src", "--test", "missing"])).code).toBe(2);
    expect((await run(["trace", "ontology", "--code", "src", "--results", "a.xml"])).code).toBe(2);
  });
});
