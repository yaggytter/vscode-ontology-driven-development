import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main, type CliIo } from "./cli";

// Ontology: actionTypes.exportReviewContext

/** REQ-055: `oont review-context` writes the review material for a Git range. */
const ONTOLOGY = `objectOntology: 1
name: Lending
requirements:
  REQ-001: Borrow an item
actionTypes:
  borrowItem:
    requirements: [REQ-001]
    parameters:
      itemId: { type: string }
`;

let root: string;
let repo: string;
const sha: Record<string, string> = {};

function git(...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], {
    cwd: repo,
    encoding: "utf8",
  }).trim();
}

function commit(name: string, files: Record<string, string>, message: string): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(repo, path, ".."), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  git("add", "-A");
  git("commit", "-q", "-m", message);
  sha[name] = git("rev-parse", "--short", "HEAD");
}

async function run(args: string[], cwd = repo): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: CliIo = { cwd, stdout: (text) => (out += text), stderr: (text) => (err += text) };
  return { code: await main(args, io), out, err };
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "oont-review-"));
  repo = join(root, "repo");
  mkdirSync(repo);
  git("init", "-q", "-b", "main");
  commit("base", { "README.md": "# app\n" }, "chore: start");
  commit("ontology", { "ontology/app.oont.yaml": ONTOLOGY }, "docs(ontology): add borrowItem\n\nOntology: actionTypes.borrowItem\nRequirements: REQ-001");
  commit("code", { "src/borrow.ts": "export function borrow() {}\n", "docs/notes.md": "notes\n" }, "feat: borrow\n\nOntology: actionTypes.borrowItem\nRequirements: REQ-001");
  commit("tidy", { "src/borrow.ts": "export function borrow(): void {}\n" }, "refactor: types\n\nOntology: none");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("oont review-context", () => {
  it("REQ-055 exportReviewContext: writes commits, the named element, its requirement and both diffs", async () => {
    const result = await run(["review-context", `${sha.base}..${sha.tidy}`, "--ontology", "ontology/app.oont.yaml", "--code", "src"]);
    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    expect(result.out).toContain(`# Review context: ${sha.base}..${sha.tidy}\n`);
    expect(result.out).toContain(`| \`${sha.code}\` | feat: borrow | actionTypes.borrowItem | REQ-001 |`);
    expect(result.out).toContain("### actionTypes.borrowItem\n\n```yaml\n  borrowItem:\n    requirements: [REQ-001]\n");
    expect(result.out).toContain("- **REQ-001** Borrow an item\n");
    expect(result.out).toContain(`## Commits that claim no behavior change\n\n- \`${sha.tidy}\` refactor: types\n`);
    expect(result.out).toContain("+  borrowItem:");
    expect(result.out).toContain("+export function borrow(): void {}");
    expect(result.out).not.toContain("notes");
  });

  it("REQ-055 exportReviewContext: diffs every file but the ontology without --code, and writes to -o", async () => {
    const result = await run(["review-context", `${sha.ontology}..${sha.code}`, "--ontology", "ontology/app.oont.yaml", "-o", "review.md"]);
    expect(result).toEqual({ code: 0, out: "", err: "" });
    const written = readFileSync(join(repo, "review.md"), "utf8");
    expect(written).toContain("## Code diff (all files except the ontology)");
    expect(written).toContain("+notes");
    expect(written).toContain("## Ontology diff (`ontology/app.oont.yaml`)\n\nNo changes.\n");
    rmSync(join(repo, "review.md"));
  });

  it("REQ-055 exportReviewContext: keeps the ontology out of the code diff when there is no --code", async () => {
    const result = await run(["review-context", `${sha.base}..${sha.code}`, "--ontology", "ontology/app.oont.yaml"]);
    const [ontologyPart, codePart] = result.out.split("## Code diff");
    expect(ontologyPart).toContain("+objectOntology: 1");
    expect(codePart).toContain("+export function borrow() {}");
    expect(codePart).not.toContain("objectOntology");
  });

  it("REQ-055 exportReviewContext: takes absolute paths", async () => {
    const absolute = await run(["review-context", `${sha.base}..${sha.tidy}`, "--ontology", join(repo, "ontology/app.oont.yaml"), "--code", join(repo, "src")]);
    expect(absolute.out).toContain("actionTypes.borrowItem");
    expect(absolute).toEqual(await run(["review-context", `${sha.base}..${sha.tidy}`, "--ontology", "ontology/app.oont.yaml", "--code", "src"]));
  });

  it("REQ-055 exportReviewContext: leaves out commits before --since", async () => {
    const result = await run(["review-context", `${sha.base}..${sha.tidy}`, "--ontology", "ontology/app.oont.yaml", "--since", sha.tidy]);
    expect(result.out).not.toContain(`\`${sha.code}\``);
    expect(result.out).toContain(`\`${sha.tidy}\``);
  });

  it("REQ-055, REQ-057, REQ-058 exportReviewContext: lists what the ontology change of the branch reaches, without later changes in the base", async () => {
    git("switch", "-q", "-c", "impact-branch", sha.tidy);
    commit("branch", { "ontology/app.oont.yaml": ONTOLOGY.replace("itemId: { type: string }", "itemId: { type: integer }") }, "docs(ontology): number the items");
    git("switch", "-q", "main");
    commit("later", { "ontology/app.oont.yaml": ONTOLOGY.replace("name: Lending", "name: Lending desk"), "docs/later.md": "work of others\n" }, "docs(ontology): rename");
    const { code, out } = await run(["review-context", "main..impact-branch", "--ontology", "ontology/app.oont.yaml"]);
    const section = out.split("## Impact of the ontology change\n")[1].split("## Ontology diff")[0];
    expect(code).toBe(0);
    expect(section).toContain("```text\nChanged (1)\n  actionTypes.borrowItem   ");
    expect(section).toContain("[breaks tools]");
    expect(section).toContain("Affected action types (1)\n  borrowItem   direct");
    expect(section).not.toContain("Code (");
    expect(section).not.toContain("problems.");
    const diff = out.split("## Ontology diff")[1];
    expect(diff).toContain("+      itemId: { type: integer }");
    expect(diff).not.toContain("Lending desk");
    expect(diff).not.toContain("work of others");
  });

  it("REQ-055, REQ-051 exportReviewContext: exits 2 when the two ends have no common commit", async () => {
    git("switch", "-q", "--orphan", "unrelated");
    commit("unrelated", { "other.md": "x\n" }, "chore: another history");
    git("switch", "-q", "main");
    const result = await run(["review-context", "main..unrelated", "--ontology", "ontology/app.oont.yaml"]);
    expect([result.code, result.out, result.err]).toEqual([2, "", expect.stringContaining("main and unrelated have no common commit here. In a shallow clone")]);
  });

  it("REQ-055 exportReviewContext: says why a version cannot be compared, and writes the rest", async () => {
    git("switch", "-q", "-c", "broken", sha.tidy);
    commit("broken", { "ontology/app.oont.yaml": ONTOLOGY.replace("type: string", "type: strnig") }, "docs(ontology): mistype");
    const broken = await run(["review-context", `${sha.tidy}..broken`, "--ontology", "ontology/app.oont.yaml"]);
    expect(broken.code).toBe(0);
    expect(broken.out).toContain("## Impact of the ontology change\n\n");
    expect(broken.out).toContain("Not compared: ontology/app.oont.yaml@broken has errors");
    expect(broken.out).toContain("+      itemId: { type: strnig }");
    const none = await run(["review-context", `${sha.base}..${sha.tidy}`, "--ontology", "ontology/none.oont.yaml"]);
    expect([none.code, none.out]).toEqual([0, expect.stringContaining(`Not compared: ontology/none.oont.yaml does not exist in ${sha.tidy}.`)]);
    git("switch", "-q", "main");
  });

  it("REQ-055 exportReviewContext: gives the same text whatever the user's git diff settings", async () => {
    const args = ["review-context", `${sha.base}..${sha.tidy}`, "--ontology", "ontology/app.oont.yaml"];
    const plain = await run(args);
    git("config", "color.ui", "always");
    git("config", "diff.external", "echo EXTERNAL");
    git("config", "core.abbrev", "12");
    try {
      const configured = await run(args);
      expect(configured.out).toBe(plain.out);
    } finally {
      for (const key of ["color.ui", "diff.external", "core.abbrev"]) git("config", "--unset", key);
    }
  });

  it("REQ-051, REQ-055 exportReviewContext: exits 2 unless the range is base..head in a Git repository", async () => {
    for (const [args, cwd] of [
      [["review-context", "main", "--ontology", "ontology/app.oont.yaml"], repo],
      [["review-context", `${sha.base}...${sha.tidy}`, "--ontology", "ontology/app.oont.yaml"], repo],
      [["review-context", `..${sha.tidy}`, "--ontology", "ontology/app.oont.yaml"], repo],
      [["review-context", `no-such..${sha.tidy}`, "--ontology", "ontology/app.oont.yaml"], repo],
      [["review-context", `${sha.base}..${sha.tidy}`], repo],
      [["review-context", `${sha.base}..${sha.tidy}`, "--ontology", "ontology/app.oont.yaml", "--since", "no-such"], repo],
      [["review-context", `${sha.base}..${sha.tidy}`, "--ontology", "ontology/app.oont.yaml"], root],
    ] as const) {
      expect((await run([...args], cwd)).code, `${args.join(" ")} in ${cwd}`).toBe(2);
    }
  });
});
