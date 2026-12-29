// Ontology: actionTypes.checkProject
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main, type CliIo } from "./cli";

/** REQ-056: `oont check` runs the checks that oont.config.yaml asks for. */
const ONTOLOGY = `objectOntology: 1
exprLanguage: cel
name: Lending
requirements: { REQ-001: Borrow an item }
actionTypes:
  borrowItem:
    requirements: [REQ-001]
    parameters: { count: { type: integer, required: true } }
    validations: [{ id: few, description: Few., expr: count <= 3 }]
    examples:
      - { name: Three, input: { count: 3 }, expect: accepted }
      - { name: Four, input: { count: 4 }, expect: { rejectedBy: [few] } }
`;
// Built at run time so that the line does not count as a comment of this test file.
const NAMED = `// Ontology: ${"actionTypes"}.borrowItem\n`;
const CONFIG = "oontConfig: 1\nontology: [ontology]\nstrict: true\n";
const JUNIT = '<testsuite><testcase name="borrowItem: Three"/><testcase name="borrowItem/few: Four"/></testsuite>';

let dir: string;
const write = (path: string, text: string): void => writeFileSync(join(dir, path), text);

async function run(args: string[], cwd = dir): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: CliIo = { cwd, stdout: (text) => (out += text), stderr: (text) => (err += text) };
  return { code: await main(args, io), out, err };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "oont-check-"));
  for (const name of ["ontology", "src", "test", "agent"]) mkdirSync(join(dir, name));
  write("ontology/app.oont.yaml", ONTOLOGY);
  write("src/borrow.ts", NAMED);
  write("test/borrow.ts", NAMED);
  write("junit.xml", JUNIT);
  write("oont.config.yaml", CONFIG);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const ALL = `${CONFIG}code: [src]\ntests: [test]\nresults: [junit.xml]\nexports: [{ kind: tools, ontology: ontology/app.oont.yaml, file: agent/tools.json, actions: [borrowItem] }]\n`;

describe("oont check", () => {
  it("REQ-056 checkProject: says what did not run", async () => {
    expect(await run(["check"])).toEqual({
      code: 0,
      err: "",
      out: [
        "validate:",
        "  ontology/app.oont.yaml:6:3: info: borrowItem has no rules, so the ontology does not say what it changes. [action-no-rules]",
        "",
        "validate  1 file checked: 0 errors, 0 warnings, 1 info",
        "trace     not run (no code in the configuration)",
        "coverage  not run (no code or results in the configuration)",
        "exports   not run (no exports in the configuration)",
        "questions not run (no questions in the configuration)",
        "commits   not run (no --commits <range>)",
        "1 of 1 check passed; not run: trace, coverage, exports, questions, commits",
        "",
      ].join("\n"),
    });
  });

  it("REQ-056 checkProject: runs everything, and all of it when one fails", async () => {
    write("oont.config.yaml", ALL);
    await run(["export", "tools", "ontology/app.oont.yaml", "-o", "agent/tools.json"]);
    const good = await run(["check"]);
    expect(good.out).toContain("4 of 4 checks passed; not run: questions, commits");
    expect(good.code).toBe(0);
    write("agent/tools.json", readFileSync(join(dir, "agent/tools.json"), "utf8").replace(/\n/g, "\r\n"));
    expect((await run(["check"])).code).toBe(0);

    rmSync(join(dir, "src/borrow.ts"));
    write("agent/tools.json", "{}\n");
    write("junit.xml", JUNIT.replace('Four"/>', 'Four"><failure/></testcase>'));
    const bad = await run(["check"]);
    expect(bad.code).toBe(1);
    expect(bad.out).toContain("trace:\n  ontology/app.oont.yaml: warning: actionTypes.borrowItem has no implementation");
    expect(bad.out).toContain("coverage:\n  ontology/app.oont.yaml: warning: validations[0]");
    expect(bad.out).toContain("exports:\n  error: agent/tools.json is out of date. Run: oont export tools ontology/app.oont.yaml --actions borrowItem -o agent/tools.json\n");
    expect(bad.out).toContain("1 of 4 checks passed; failed: trace, coverage, exports; not run: questions, commits\n");
    expect(readFileSync(join(dir, "agent/tools.json"), "utf8")).toBe("{}\n");
  });

  it("REQ-056 checkProject: a file that was never exported fails without strict too", async () => {
    write("oont.config.yaml", `oontConfig: 1\nontology: [ontology]\nexports: [{ kind: cases, ontology: ontology/app.oont.yaml, file: my cases.json }]\n`);
    const result = await run(["check"]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("my cases.json does not exist. Run: oont export cases ontology/app.oont.yaml -o 'my cases.json'");
  });

  it("REQ-056 checkProject: an example that does not fit fails validate, and the export cannot be compared", async () => {
    write("oont.config.yaml", ALL);
    write("ontology/app.oont.yaml", ONTOLOGY.replace("count <= 3", "count < 3"));
    const result = await run(["check"]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("[example-mismatch]");
    expect(result.out).toContain("agent/tools.json cannot be compared, because ontology/app.oont.yaml has errors:\n    ontology/app.oont.yaml:");
  });

  it("REQ-056, REQ-051 checkProject: exits 2 when a check cannot run, and still runs the rest", async () => {
    write("oont.config.yaml", ALL.replace("junit.xml", "missing.xml"));
    const result = await run(["check"]);
    expect(result.code).toBe(2);
    expect(result.out).toContain("coverage  could not run: Cannot read missing.xml: no such file or directory.");
    expect(result.out).toContain("2 of 4 checks passed; failed: exports; could not run: coverage; not run: questions, commits");
  });

  it("REQ-056, REQ-051 checkProject: exits 2 without a usable configuration, and runs nothing", async () => {
    mkdirSync(join(dir, "below"));
    const missing = await run(["check"], join(dir, "below"));
    expect([missing.code, missing.out]).toEqual([2, ""]);
    expect(missing.err).toContain("Cannot read oont.config.yaml: no such file.");
    write("oont.config.yaml", `${CONFIG}testCommand: npm test\nresult: [junit.xml]\n`);
    const unknown = await run(["check"]);
    expect(unknown).toEqual({
      code: 2,
      out: "",
      err: 'oont: oont.config.yaml cannot be used:\n  The file has an unknown field "testCommand".\n  The file has an unknown field "result". Did you mean "results"?\n',
    });
    expect((await run(["check", "ontology"])).code).toBe(2);
  });

  it("REQ-056 checkProject: takes another file, whose paths start at its folder", async () => {
    write("ontology/ci.yaml", "oontConfig: 1\nontology: [app.oont.yaml]\n");
    expect((await run(["check", "--config", "ontology/ci.yaml"])).code).toBe(0);
    write("ontology/ci.yaml", "oontConfig: 1\nontology: [app.oont.yaml]\nexports: [{ kind: tools, ontology: app.oont.yaml, file: ../agent/tools.json }]\n");
    const command = /Run: oont (.*)/.exec((await run(["check", "--config", "ontology/ci.yaml"])).out)?.[1] ?? "";
    expect(command).toBe("export tools ontology/app.oont.yaml -o agent/tools.json");
    await run(command.split(" "));
    expect((await run(["check", "--config", "ontology/ci.yaml"])).code).toBe(0);
  });

  it("REQ-082 checkProject: compares a state diagram, and wants no file when there is nothing to draw", async () => {
    const loans = "objectOntology: 1\nname: Loans\nobjectTypes:\n  Loan: { primaryKey: id, properties: { id: string, status: { type: string, enum: [out, back] } } }\nactionTypes:\n  giveBack:\n    allowedFrom: { loan: { status: [out] } }\n    parameters: { loan: { type: objectRef, objectType: Loan } }\n    rules: [{ op: modifyObject, objectType: Loan, object: loan, set: { status: back } }]\n";
    write("ontology/loans.oont.yaml", loans);
    write("oont.config.yaml", "oontConfig: 1\nontology: [ontology/loans.oont.yaml]\nexports: [{ kind: states, ontology: ontology/loans.oont.yaml, file: loan.mmd, type: Loan.status }]\n");
    const command = /Run: oont (.*)/.exec((await run(["check"])).out)?.[1] ?? "";
    expect(command).toBe("export states ontology/loans.oont.yaml --type Loan.status -o loan.mmd");
    await run(command.split(" "));
    expect((await run(["check"])).code).toBe(0);
    write("ontology/loans.oont.yaml", loans.replace("    allowedFrom: { loan: { status: [out] } }\n", ""));
    const stale = await run(["check"]);
    expect([stale.code, stale.out]).toEqual([1, expect.stringContaining("loan.mmd is out of date. Delete it: No allowedFrom names Loan.status, so there is no diagram.")]);
    rmSync(join(dir, "loan.mmd"));
    expect((await run(["check"])).code).toBe(0);
  });

  it("REQ-056, REQ-051 checkProject: compares the other exports when one cannot be read", async () => {
    write("agent/tools.json", "{}\n");
    write("oont.config.yaml", `${CONFIG}exports: [{ kind: tools, ontology: missing.oont.yaml, file: a.json }, { kind: tools, ontology: ontology/app.oont.yaml, file: agent/tools.json, actions: [lend] }, { kind: tools, ontology: ontology/app.oont.yaml, file: agent/tools.json }]\n`);
    const result = await run(["check"]);
    expect(result.code).toBe(2);
    expect(result.out).toContain("a.json cannot be compared: Cannot read missing.oont.yaml");
    expect(result.out).toContain('agent/tools.json cannot be compared: The ontology has no action type "lend".');
    expect(result.out).toContain("agent/tools.json is out of date.");
    expect(result.out).toContain("exports   3 exported files compared: 3 problems\n");
    expect(result.out).toContain("could not run: exports");
  });

  it("REQ-056 checkProject: writes the reports of the commands as JSON", async () => {
    write("oont.config.yaml", ALL.replace("junit.xml", "missing.xml"));
    const report = JSON.parse((await run(["check", "--format", "json"])).out) as { checks: Record<string, object>; summary: object };
    expect(Object.keys(report.checks)).toEqual(["validate", "trace", "coverage", "exports", "questions", "commits"]);
    expect(report.checks.validate).toEqual(JSON.parse((await run(["validate", "ontology", "--format", "json"])).out));
    expect(report.checks.coverage).toEqual({ error: "Cannot read missing.xml: no such file or directory." });
    expect(report.checks.commits).toEqual({ notRun: "no --commits <range>" });
    expect(report.summary).toEqual({ passed: ["validate", "trace"], failed: ["exports"], couldNotRun: ["coverage"], notRun: ["questions", "commits"] });
  });

  it("REQ-056, REQ-090 checkProject: asks the questions, also without strict, and names files from where the user is", async () => {
    const question = "ontologyQuestions: 1\nontology: app.oont.yaml\nquestions:\n  callable: { ask: What can an agent do?, find: actionTypes, where: { callers: agent }, ANSWER }\n";
    write("ontology/app.questions.yaml", question.replace("ANSWER", "expect: [borrowItem]"));
    write("ontology/ci.yaml", "oontConfig: 1\nontology: [app.oont.yaml]\nquestions: [app.questions.yaml]\n");
    const args = ["check", "--config", "ontology/ci.yaml"];
    expect(await run(args)).toMatchObject({ code: 0, out: expect.stringContaining("questions 1 question: 1 unchanged\n") as string });
    write("ontology/app.questions.yaml", question.replace("ANSWER", 'reviewed: { borrowItem: { fingerprint: "1:643546cae0da" } }'));
    const changed = await run(args);
    expect(changed.code).toBe(1);
    expect(changed.out).toContain("questions:\n  callable: What can an agent do?\n    changed   borrowItem  differs from what was reviewed\n");
    expect(changed.out).toContain("oont impact <base>..<head> --ontology ontology/app.oont.yaml\n\nvalidate  ");
    write("ontology/app.questions.yaml", question.replace("ANSWER", "expct: []"));
    expect(await run(args)).toMatchObject({ code: 2, out: expect.stringContaining("questions could not run: app.questions.yaml cannot be used:") as string });
  });

  it("REQ-056, REQ-051 checkProject: checks the commits of --commits", async () => {
    const git = (...args: string[]): string => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
    write("oont.config.yaml", `${CONFIG}code: [src]\ncommits: { ontology: ontology/app.oont.yaml }\n`);
    git("init", "-q");
    git("add", ".");
    git("-c", "user.name=a", "-c", "user.email=a@example.com", "commit", "-q", "-m", "first");
    write("src/more.ts", "export {};\n");
    git("add", ".");
    git("-c", "user.name=a", "-c", "user.email=a@example.com", "commit", "-q", "-m", "second");
    const result = await run(["check", "--commits", "HEAD~1..HEAD"]);
    expect(result.out).toContain("commits   1 commit checked: 1 error");
    write("oont.config.yaml", `${CONFIG}code: [src]\ncommits: { ontology: ontology/app.oont.yaml, code: [test] }\n`);
    expect((await run(["check", "--commits", "HEAD~1..HEAD"])).out).toContain("commits   1 commit checked: 0 errors");
    expect((await run(["check", "--commits", "nowhere..HEAD"])).code).toBe(2);
    write("oont.config.yaml", CONFIG);
    write("src/named.ts", "// Ontology: actionTypes.borrow\n");
    git("add", "-A");
    git("-c", "user.name=a", "-c", "user.email=a@example.com", "commit", "-q", "-m", "refactor: x\n\nOntology: none");
    write("oont.config.yaml", `${CONFIG}code: [src]\ncommits: { ontology: ontology/app.oont.yaml }\n`);
    expect((await run(["check", "--commits", "HEAD~1..HEAD"])).out).toContain("commits   1 commit checked: 0 errors, 1 info");
    write("oont.config.yaml", `${CONFIG}code: [src]\ncommits: { ontology: ontology/app.oont.yaml, failOn: [none] }\n`);
    expect((await run(["check", "--commits", "HEAD~1..HEAD"])).out).toContain("commits   1 commit checked: 1 error");
    write("oont.config.yaml", CONFIG);
    const without = await run(["check", "--commits", "HEAD~1..HEAD"]);
    expect(without.code).toBe(2);
    expect(without.out).toContain("commits   could not run: --commits needs commits in the configuration");
  }, 30_000);
});
