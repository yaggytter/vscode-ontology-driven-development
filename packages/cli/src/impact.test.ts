import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main, type CliIo } from "./cli";

// Ontology: actionTypes.analyzeImpact

/** REQ-057: `oont impact` between two files and between two commits. */
const V1 = `objectOntology: 1
name: Lending
exprLanguage: cel
requirements:
  REQ-001: Lend an item
objectTypes:
  Item:
    primaryKey: itemId
    properties:
      itemId: { type: string }
      state: { type: string, enum: [in, out] }
actionTypes:
  lendItem:
    requirements: [REQ-001]
    parameters:
      item: { type: objectRef, objectType: Item, required: true }
    rules:
      - { op: modifyObject, objectType: Item, object: item, set: { state: out } }
    validations:
      - { id: isIn, description: The item is in., requirements: [REQ-001], expr: "item.state == 'in'" }
`;
const V2 = V1.replace("[in, out]", "[in, out, lost]");
const V3 = V1.replace("The item is in.", "The item is here.");
const BROKEN = V1.replace("objectType: Item, object: item", "objectType: Thing, object: item");

let root: string;
let repo: string;

function git(...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8" }).trim();
}

function write(path: string, text: string): void {
  mkdirSync(join(repo, path, ".."), { recursive: true });
  writeFileSync(join(repo, path), text);
}

function commit(message: string, files: Record<string, string>): void {
  Object.entries(files).forEach(([path, text]) => write(path, text));
  git("add", "-A");
  git("commit", "-q", "-m", message);
}

async function run(args: string[], cwd = repo): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: CliIo = { cwd, stdout: (text) => (out += text), stderr: (text) => (err += text) };
  const code = await main(["impact", ...args], io);
  return { code, out, err };
}

const FILE = "ontology/app.oont.yaml";

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "oont-impact-"));
  repo = join(root, "repo");
  mkdirSync(repo);
  git("init", "-q", "-b", "main");
  commit("start", { "README.md": "Lending\n" });
  git("tag", "empty");
  commit("ontology", { [FILE]: V1, "src/lend.ts": "// Ontology: actionTypes.lendItem\n", "src/lend.test.ts": "\n// Ontology: actionTypes.lendItem\n" });
  git("tag", "v1");
  git("checkout", "-q", "-b", "work");
  commit("work", { [FILE]: V2 });
  git("checkout", "-q", "main");
  commit("someone else", { [FILE]: V3 });
  git("checkout", "-q", "-b", "broken", "v1");
  commit("broken", { [FILE]: BROKEN });
  git("checkout", "-q", "--orphan", "apart");
  commit("apart", { [FILE]: V1 });
  git("checkout", "-q", "main");
  write("v1.oont.yaml", V1);
  write("v2.oont.yaml", V2);
  write("v3.oont.yaml", V3);
  write("broken.oont.yaml", BROKEN);
  write("notes.yaml", "a: 1\n");
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("REQ-057 analyzeImpact: two files", () => {
  it("REQ-057 analyzeImpact: writes what changed, what it reaches and where it is", async () => {
    expect(await run(["v1.oont.yaml", "v2.oont.yaml", "--code", "src"])).toEqual({
      code: 0,
      err: "",
      out: `Changed (1)
  objectTypes.Item   properties.state.enum: added lost

Affected action types (1)
  lendItem   direct (sets Item.state; expression uses Item.state)

Requirements (1)
  REQ-001

Code (1)
  actionTypes.lendItem   src/lend.ts:1; tests: src/lend.test.ts:2

0 problems.
`,
    });
  });

  it("REQ-057, REQ-051 analyzeImpact: says that nothing changed", async () => {
    expect(await run(["v1.oont.yaml", "v1.oont.yaml"])).toEqual({ code: 0, err: "", out: "No changes.\n\n0 problems.\n" });
  });

  it("REQ-057 analyzeImpact: writes JSON with the same fields in the same order", async () => {
    const { out } = await run(["v1.oont.yaml", "v3.oont.yaml", "--code", "src", "--format", "json"]);
    expect(out).toBe(`${JSON.stringify(
      {
        old: "v1.oont.yaml",
        new: "v3.oont.yaml",
        changed: [{ element: "actionTypes.lendItem", change: "modified", parts: ["validations.isIn.description"], breaks: [], behavior: true }],
        affected: [{ element: "actionTypes.lendItem", via: ["actionTypes.lendItem"], certainty: "direct", reasons: ["changed itself"], fingerprint: { old: "1:74ff8a38b9aa", new: "1:1545fde04408" } }],
        requirements: ["REQ-001"],
        code: [
          { element: "actionTypes.lendItem", path: "src/lend.ts", line: 1, test: false },
          { element: "actionTypes.lendItem", path: "src/lend.test.ts", line: 2, test: true },
        ],
        untraced: [],
        tools: [{ name: "lendItem", change: "modified", parts: ["description"], breaks: false }],
        toolListReordered: false,
        breaking: { data: 0, tools: 0 },
        problems: [],
      },
      null,
      2,
    )}\n`);
  });

  it("REQ-057, REQ-051 analyzeImpact: --fail-on makes the named kinds exit 1", async () => {
    write("v4.oont.yaml", V1.replace("Lend an item", "Lend one item"));
    write("other/x.ts", "\n");
    expect((await run(["v1.oont.yaml", "v3.oont.yaml", "--fail-on", "tools"])).code).toBe(1);
    expect((await run(["v1.oont.yaml", "v2.oont.yaml", "--fail-on", "tools", "--fail-on", "requirements"])).code).toBe(0);
    const requirement = await run(["v1.oont.yaml", "v4.oont.yaml", "--fail-on", "requirements"]);
    expect(requirement).toMatchObject({ code: 1, out: expect.stringContaining("1 problem: REQ-001 changed or is gone (--fail-on requirements).") });
    const untraced = await run(["v1.oont.yaml", "v2.oont.yaml", "--code", "other", "--fail-on", "untraced"]);
    expect(untraced).toMatchObject({ code: 1, out: expect.stringContaining("actionTypes.lendItem   (no comment names it)") });
    expect((await run(["v1.oont.yaml", "v2.oont.yaml", "--code", "src", "--fail-on", "untraced"])).code).toBe(0);
  });

  it("REQ-057 analyzeImpact: says nothing about code when no --code was given", async () => {
    expect((await run(["v1.oont.yaml", "v2.oont.yaml"])).out).not.toContain("Code (");
  });

  it("REQ-058 analyzeImpact: marks what breaks, and follows renamedFrom", async () => {
    write("renamed.oont.yaml", V1.replace("  lendItem:\n", "  handOut:\n    renamedFrom: lendItem\n").replace("[in, out]", "[in, out, lost]").replace("state == 'in'", "state != 'out'").replace("state: { type: string", "state: { type: string, required: true"));
    const { code, out } = await run(["v1.oont.yaml", "renamed.oont.yaml", "--fail-on", "breaking"]);
    expect({ code, out }).toEqual({
      code: 1,
      out: `Changed (2)
  objectTypes.Item      properties.state.enum: added lost; properties.state.required: false → true [breaks data]
  actionTypes.handOut   renamed from lendItem; validations.isIn.expr: item.state == 'in' → item.state != 'out' [breaks tools] [behavior]

Affected action types (1)
  handOut   direct (changed itself; sets Item.state; expression uses Item.state)

Requirements (1)
  REQ-001

Agent tools (1)
  handOut   renamed from lendItem; description changed [breaks tools]

2 breaking changes (1 data, 1 tools).

1 problem: 2 breaking changes (1 data, 1 tools) (--fail-on breaking).
`,
    });
    expect((await run(["v1.oont.yaml", "v2.oont.yaml", "--fail-on", "breaking"])).code).toBe(0);
  });

  it("REQ-058 analyzeImpact: suggests renamedFrom, and says that the namespace changes every IRI", async () => {
    write("plain.oont.yaml", V1.replace("  lendItem:\n", "  handOut:\n").replace("name: Lending\n", 'name: Lending\nnamespace: "urn:x#"\n'));
    const { out } = await run(["v1.oont.yaml", "plain.oont.yaml"]);
    expect(out).toContain("actionTypes.handOut    added (looks renamed; write renamedFrom: lendItem)\n");
    expect(out).toContain("actionTypes.lendItem   removed [breaks tools]\n");
    expect(out).toContain("The namespace changed, so every IRI in the Turtle export changes.");
  });

  it.each([
    ["no file", [], "needs two files, or a range"],
    ["one file", ["v1.oont.yaml"], "needs two files, or a range"],
    ["three files", ["v1.oont.yaml", "v2.oont.yaml", "v3.oont.yaml"], "needs two files, or a range"],
    ["files and --ontology", ["v1.oont.yaml", "v2.oont.yaml", "--ontology", FILE], "needs two files, or a range"],
    ["a missing file", ["v1.oont.yaml", "gone.oont.yaml"], "Cannot read gone.oont.yaml"],
    ["a directory", ["v1.oont.yaml", "src"], "src is a directory"],
    ["another kind of file", ["v1.oont.yaml", "notes.yaml"], "notes.yaml is not an Object Ontology file"],
    ["errors in the old version", ["broken.oont.yaml", "v1.oont.yaml"], "broken.oont.yaml has errors"],
    ["errors in the new version", ["v1.oont.yaml", "broken.oont.yaml"], "broken.oont.yaml has errors"],
    ["an unknown --fail-on", ["v1.oont.yaml", "v2.oont.yaml", "--fail-on", "all"], 'Unknown value "all" for --fail-on'],
    ["untraced without --code", ["v1.oont.yaml", "v2.oont.yaml", "--fail-on", "untraced"], "--fail-on untraced needs at least one --code"],
  ])("REQ-051, REQ-057 analyzeImpact: exits 2 for %s", async (_, args, message) => {
    const result = await run(args);
    expect(result).toMatchObject({ code: 2, out: "" });
    expect(result.err).toContain(message);
  });
});

describe("REQ-057 analyzeImpact: a Git range", () => {
  it("REQ-057 analyzeImpact: compares with the commit where the branch left, so work of others does not show up", async () => {
    const { code, out } = await run(["main..work", "--ontology", FILE, "--format", "json"]);
    const report = JSON.parse(out);
    expect(code).toBe(0);
    expect(report.changed).toEqual([{ element: "objectTypes.Item", change: "modified", parts: ["properties.state.enum"], breaks: [], behavior: false }]);
    expect(report).toMatchObject({ old: `${FILE}@${git("rev-parse", "v1").slice(0, 7)}`, new: `${FILE}@work` });
  });

  it("REQ-083 analyzeImpact: gives the same fingerprint when only other things changed, and follows a new name", async () => {
    write("before.oont.yaml", V1);
    const fingerprints = async (text: string): Promise<unknown> => {
      write("after.oont.yaml", text);
      return JSON.parse((await run(["before.oont.yaml", "after.oont.yaml", "--format", "json"])).out).affected.map((a: { fingerprint: unknown }) => a.fingerprint);
    };
    const same = [{ old: "1:74ff8a38b9aa", new: "1:74ff8a38b9aa" }];
    expect(await fingerprints(V1.replace("REQ-001: Lend an item", "REQ-001: Lend one item"))).toEqual(same);
    expect(await fingerprints(V1.replace("  lendItem:\n", "  handOut:\n    renamedFrom: lendItem\n"))).toEqual(same);
    expect(await fingerprints(V1.replace("  lendItem:\n", "  handOut:\n"))).toEqual([{ old: null, new: "1:74ff8a38b9aa" }]);
  });

  it("REQ-057 analyzeImpact: takes --ontology from the current directory", async () => {
    expect((await run(["v1..work", "--ontology", "app.oont.yaml"], join(repo, "ontology"))).out).toContain("added lost");
  });

  it("REQ-057 analyzeImpact: takes an absolute path of --ontology, also from a directory below the root", async () => {
    expect((await run(["v1..work", "--ontology", join(repo, FILE)], join(repo, "ontology"))).out).toContain("added lost");
    expect(await run(["v1..work", "--ontology", join(root, "elsewhere.oont.yaml")])).toMatchObject({ code: 2, err: expect.stringContaining("is outside the Git repository") });
  });

  it("REQ-057 analyzeImpact: everything is added when the file is new", async () => {
    const { code, out } = await run(["empty..v1", "--ontology", FILE, "--format", "json"]);
    expect(code).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ old: null, changed: [{ change: "added" }, { change: "added" }, { change: "added" }, { change: "added" }], affected: [{ reasons: ["is new"] }] });
  });

  it.each([
    ["no --ontology", ["v1..work"], "with --ontology <file>"],
    ["three dots", ["v1...work", "--ontology", FILE], "<base>..<head>"],
    ["an unknown revision", ["v1..nowhere", "--ontology", FILE], "git rev-parse failed"],
    ["a file that is gone", ["v1..empty", "--ontology", FILE], `${FILE} does not exist in empty`],
    ["errors in the new version", ["v1..broken", "--ontology", FILE], `${FILE}@broken has errors`],
    ["branches without a common commit", ["v1..apart", "--ontology", FILE], "fetch-depth: 0"],
    ["another kind of file", ["empty..v1", "--ontology", "README.md"], "README.md@v1 is not an Object Ontology file"],
  ])("REQ-051, REQ-057 analyzeImpact: exits 2 for %s", async (_, args, message) => {
    const result = await run(args);
    expect(result).toMatchObject({ code: 2, out: "" });
    expect(result.err).toContain(message);
  });

  it("REQ-051, REQ-057 analyzeImpact: exits 2 in a clone without the history", async () => {
    const shallow = join(root, "shallow");
    git("clone", "-q", "--depth", "1", "--no-single-branch", `file://${repo}`, shallow);
    const result = await run(["origin/main..origin/work", "--ontology", FILE], shallow);
    expect(result).toMatchObject({ code: 2, out: "" });
    expect(result.err).toContain("fetch-depth: 0");
  });

  it("REQ-051, REQ-057 analyzeImpact: exits 2 outside a repository", async () => {
    expect((await run(["a..b", "--ontology", FILE], root)).code).toBe(2);
  });
});
