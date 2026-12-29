import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main, type CliIo } from "./cli";

// Ontology: actionTypes.checkCommits

/** REQ-053: `oont commits` checks Ontology:/Requirements: trailers against the Git history. */
const BEFORE = `objectOntology: 1
name: Lending
requirements:
  REQ-001: Borrow an item
actionTypes:
  borrowItem:
    requirements: [REQ-001]
    parameters:
      itemId: { type: string }
`;
const AFTER = BEFORE.replace("  REQ-001: Borrow an item\n", "  REQ-001: Borrow an item\n  REQ-002: Return an item\n").concat(
  "  returnItem:\n    requirements: [REQ-002]\n    parameters:\n      itemId: { type: string }\n",
);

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
  const code = await main(args, io);
  return { code, out, err };
}

const BASE_ARGS = ["--ontology", "ontology/app.oont.yaml", "--code", "src"];

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "oont-commits-"));
  repo = join(root, "repo");
  mkdirSync(repo);
  git("init", "-q", "-b", "main");
  commit("ontology", { "ontology/app.oont.yaml": BEFORE }, "docs(ontology): add borrowItem\n\nOntology: actionTypes.borrowItem\nRequirements: REQ-001");
  commit("code", { "src/borrow.ts": "export {};\n" }, "feat: borrow\n\nOntology: actionTypes.borrowItem\nRequirements: REQ-001");
  commit("docs", { "README.md": "# app\n" }, "docs: readme");
  git("checkout", "-q", "-b", "side");
  commit("refactor", { "src/util.ts": "export {};\n" }, "refactor: util\n\nOntology: none (no behavior change)");
  git("checkout", "-q", "main");
  git("merge", "-q", "--no-ff", "-m", "Merge side", "side");
  commit("together", { "ontology/app.oont.yaml": AFTER, "src/return.ts": "export {};\n" }, "feat: return\n\nOntology: actionTypes.returnItem\nRequirements: REQ-002");
  commit("bare", { "src/borrow.ts": "export const x = 1;\n" }, "fix: borrow");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("oont commits", () => {
  it("REQ-053 checkCommits: passes a history where the ontology came first, skipping merges", async () => {
    const result = await run(["commits", `${sha.ontology}~0..${sha.docs}`, ...BASE_ARGS]);
    expect(result).toEqual({ code: 0, out: "2 commits checked: 0 errors\n", err: "" });
    expect((await run(["commits", `${sha.docs}..main~2`, ...BASE_ARGS])).out).toBe("1 commit checked: 0 errors\n");
  });

  it("REQ-053 checkCommits: reports code added with its ontology and code without a trailer", async () => {
    const result = await run(["commits", "main", ...BASE_ARGS]);
    expect(result.code).toBe(1);
    expect(result.out).toBe(
      `${sha.together} feat: return: error: Ontology: actionTypes.returnItem was added in this commit; commit the ontology change before the code.\n` +
        `${sha.together} feat: return: error: Requirements: REQ-002 was added in this commit; commit the ontology change before the code.\n` +
        `${sha.bare} fix: borrow: error: Changes code but has no Ontology: trailer. Use Ontology: none for a change without behavior change.\n` +
        "6 commits checked: 3 errors\n",
    );
  });

  it("REQ-053 checkCommits: skips commits before --since", async () => {
    const result = await run(["commits", "main", ...BASE_ARGS, "--since", sha.bare]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("1 commit checked: 1 error\n");
  });

  it("REQ-053 checkCommits: treats only --code paths as code", async () => {
    const result = await run(["commits", "main", "--ontology", "ontology/app.oont.yaml", "--code", "lib"]);
    expect(result).toEqual({ code: 0, out: "6 commits checked: 0 errors\n", err: "" });
  });

  it("REQ-053 checkCommits: resolves --ontology and --code from a subdirectory", async () => {
    const result = await run(["commits", "main", "--ontology", "../ontology/app.oont.yaml", "--code", "."], join(repo, "src"));
    expect(result.code).toBe(1);
    expect(result.out).toContain("6 commits checked: 3 errors\n");
  });

  it("REQ-053 checkCommits: takes absolute paths", async () => {
    const [absolute, fromRoot] = [["commits", "main", "--ontology", join(repo, "ontology/app.oont.yaml"), "--code", join(repo, "src")], ["commits", "main", "--ontology", "ontology/app.oont.yaml", "--code", "src"]];
    const result = await run(absolute);
    expect(result.out).toContain("6 commits checked: ");
    expect(result).toEqual(await run(fromRoot));
  });

  it("REQ-053 checkCommits: writes json", async () => {
    const result = await run(["commits", "main", ...BASE_ARGS, "--since", sha.bare, "--format", "json"]);
    expect(JSON.parse(result.out)).toEqual({
      problems: [
        {
          sha: sha.bare,
          subject: "fix: borrow",
          severity: "error", message: "Changes code but has no Ontology: trailer. Use Ontology: none for a change without behavior change.",
        },
      ],
      summary: { commits: 1, errors: 1 },
    });
  });

  it("REQ-051 checkCommits: exits 2 for missing options, a bad range or revision, and outside a repository", async () => {
    for (const [args, cwd] of [
      [["commits", ...BASE_ARGS], repo],
      [["commits", "main", "--code", "src"], repo],
      [["commits", "main", "--ontology", "ontology/app.oont.yaml"], repo],
      [["commits", "no-such-branch..main", ...BASE_ARGS], repo],
      [["commits", "main", ...BASE_ARGS, "--since", "no-such-commit"], repo],
      [["commits", "main", ...BASE_ARGS, "--format", "xml"], repo],
      [["commits", "main", ...BASE_ARGS], root],
    ] as const) {
      expect((await run([...args], cwd)).code, `${args.join(" ")} in ${cwd}`).toBe(2);
    }
  });

  describe("Ontology: none", () => {
    beforeAll(() => {
      git("checkout", "-q", "-b", "none");
      commit("silent", { "src/borrow.ts": "// Ontology: actionTypes.borrowItem (REQ-001)\nexport {};\n", "test/borrow.ts": "// Ontology: actionTypes.borrowItem\n" }, "refactor: name the element\n\nOntology: none (a comment)");
      commit("onlyTest", { "test/borrow.ts": "// Ontology: actionTypes.borrowItem\nexport {};\n" }, "test: borrow\n\nOntology: none");
      git("checkout", "-q", "main");
    });

    const only = (name: string, ...more: string[]) => run(["commits", `${sha[name]}^..${sha[name]}`, "--ontology", "ontology/app.oont.yaml", "--code", "src", "--code", "test", ...more]);
    const message = () => `${sha.silent} refactor: name the element: info: Says Ontology: none, but changes code that implements the ontology: src/borrow.ts (actionTypes.borrowItem). Reason given: a comment.`;

    it("REQ-053 checkCommits: tells when the commit changes a file with an Ontology: comment", async () => {
      expect(await only("silent")).toMatchObject({ code: 0, out: `${message()}\n1 commit checked: 0 errors, 1 info\n` });
      const json = JSON.parse((await only("silent", "--format", "json")).out);
      expect(json.problems).toEqual([expect.objectContaining({ sha: sha.silent, severity: "info" })]);
      expect(json.summary).toEqual({ commits: 1, errors: 0, info: 1 });
    });

    it("REQ-053 checkCommits: sees a comment that the commit removes, from a directory below the root too", async () => {
      git("checkout", "-q", "-b", "gone", sha.silent);
      commit("gone", { "src/borrow.ts": "export {};\n" }, "refactor: shorter\n\nOntology: none");
      git("checkout", "-q", "main");
      const result = await run(["commits", `${sha.gone}^..${sha.gone}`, "--ontology", "../ontology/app.oont.yaml", "--code", "."], join(repo, "src"));
      expect(result.out).toContain("src/borrow.ts (actionTypes.borrowItem). No reason given.");
    });

    it("REQ-053 checkCommits: says nothing about tests and about files without a comment", async () => {
      expect((await only("onlyTest")).out).toBe("1 commit checked: 0 errors\n");
      expect((await only("refactor")).out).toBe("1 commit checked: 0 errors\n");
    });

    it.each([["color.grep", "always"], ["grep.lineNumber", "true"], ["grep.column", "true"]])("REQ-053 checkCommits: does not depend on %s in the configuration of Git", async (name, value) => {
      git("config", name, value);
      const result = await only("silent");
      git("config", "--unset", name);
      expect(result.out).toBe(`${message()}\n1 commit checked: 0 errors, 1 info\n`);
    });

    it("REQ-053 checkCommits: reads files that .gitattributes calls binary, as oont trace does", async () => {
      mkdirSync(join(repo, ".git/info"), { recursive: true });
      writeFileSync(join(repo, ".git/info/attributes"), "*.ts binary\n");
      const result = await only("silent");
      rmSync(join(repo, ".git/info/attributes"));
      expect(result.out).toContain(message());
    });

    it("REQ-051, REQ-053 checkCommits: exits 2 when Git cannot read the files", async () => {
      const blob = git("rev-parse", `${sha.silent}:src/borrow.ts`);
      const path = join(repo, ".git/objects", blob.slice(0, 2), blob.slice(2));
      const content = readFileSync(path);
      rmSync(path, { force: true });
      const result = await only("silent");
      writeFileSync(path, content);
      expect(result).toMatchObject({ code: 2, out: "" });
      expect(result.err).toContain("git grep failed");
    });

    it("REQ-053 checkCommits: reads the first commit of a repository", async () => {
      expect((await run(["commits", sha.ontology, "--ontology", "ontology/app.oont.yaml", "--code", "."])).code).toBe(1);
      git("checkout", "-q", "--orphan", "other");
      commit("root", { "src/borrow.ts": "// Ontology: actionTypes.borrowItem\n" }, "refactor: start\n\nOntology: none (moved)");
      git("checkout", "-q", "main");
      expect((await run(["commits", sha.root, "--ontology", "ontology/app.oont.yaml", "--code", "src"])).out).toContain("src/borrow.ts (actionTypes.borrowItem). Reason given: moved.");
    });

    it("REQ-053, REQ-051 checkCommits: --fail-on none makes it an error", async () => {
      const result = await only("silent", "--fail-on", "none");
      expect(result).toMatchObject({ code: 1, out: `${message().replace(": info:", ": error:")}\n1 commit checked: 1 error\n` });
      expect((await only("silent", "--fail-on", "nome")).code).toBe(2);
    });
  });
});
