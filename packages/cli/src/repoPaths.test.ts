import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Git, repoPaths } from "./git";

// Ontology: actionTypes.checkCommits, actionTypes.exportReviewContext, actionTypes.analyzeImpact

/** The paths of --ontology and --code (REQ-053, REQ-055, REQ-057). */
let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "oont-paths-"));
  mkdirSync(join(root, "repo", "src"), { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: join(root, "repo") });
  symlinkSync(join(root, "repo"), join(root, "link"));
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("REQ-053, REQ-055, REQ-057: paths from the repository root", () => {
  it.each([
    ["the root", "", "repo", ""],
    ["the root with a slash", "", "repo/", ""],
    ["a link to the root", "", "link", ""],
    ["the root, from below it", "src", "repo", ""],
    ["a folder", "src", "repo/src", "src"],
    ["a file that is gone", "", "repo/gone/deeper/x.ts", "gone/deeper/x.ts"],
    ["a file that is gone, through a link", "src", "link/gone/x.ts", "gone/x.ts"],
  ])("takes the absolute path of %s", (_, cwd, path, expected) => {
    expect(repoPaths(new Git(join(root, "repo", cwd)))(`${root}/${path}`)).toBe(expected);
  });

  it("takes paths from the current directory", () => {
    const paths = repoPaths(new Git(join(root, "repo", "src")));
    expect([".", "..", "x.ts", "../a.ts"].map(paths)).toEqual(["src", "", "src/x.ts", "a.ts"]);
  });

  it("names the path as it was written when it is outside", () => {
    const paths = repoPaths(new Git(join(root, "repo")));
    expect(() => paths(join(root, "other"))).toThrow(`${join(root, "other")} is outside the Git repository.`);
    expect(() => paths("../other")).toThrow("../other is outside the Git repository.");
  });
});
