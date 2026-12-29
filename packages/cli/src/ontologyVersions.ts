import { resolve } from "node:path";
import { checkObjectOntology, detectObjectOntology, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { UsageError, type CliIo } from "./args";
import { displayPath, readOrThrow, requireObjectOntologyFile, statOrThrow } from "./files";
import { ABBREV_LENGTH, fromRepoRoot, Git, splitRange } from "./git";

/** Two versions of an ontology, from files or from the local `git`. */

export interface Version {
  /** What the reports call it: a path, or `path@revision`. */
  label: string;
  ontology: ObjectOntology;
}

export interface Versions {
  /** Undefined when the file was not there yet. */
  old?: Version;
  new: Version;
}

function readVersion(text: string, label: string): Version {
  const { ontology, document, diagnostics } = checkObjectOntology(text);
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (!ontology || document.errors.length > 0 || errors.length > 0) {
    throw new UsageError(`${label} has errors, so it cannot be compared${errors.length > 0 ? `. The first is: ${errors[0].message}` : ""} Run oont validate on this version for details.`);
  }
  return { label, ontology };
}

/** The version of a file on the disk. */
export function readFile(path: string, io: CliIo): Version {
  const absolute = resolve(io.cwd, path);
  if (statOrThrow(absolute, path).isDirectory()) {
    throw new UsageError(`${path} is a directory; impact compares two files.`);
  }
  requireObjectOntologyFile(absolute, path);
  const shown = displayPath(absolute, io);
  return readVersion(readOrThrow(absolute, shown), shown);
}

/** The commit where the two histories parted, so that later changes in `base` do not show up reversed. */
function mergeBase(git: Git, base: string, head: string): string {
  const [baseCommit, headCommit] = [base, head].map((revision) => git.run(["rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`]).trim());
  const found = git.tryRun(["merge-base", baseCommit, headCommit])?.trim();
  if (!found) {
    throw new UsageError(`${base} and ${head} have no common commit here. In a shallow clone, fetch the whole history (fetch-depth: 0 for actions/checkout).`);
  }
  return found;
}

/** Undefined when the commit does not have the file. A file that Git cannot read is an error. */
function readAt(git: Git, commit: string, path: string, label: string): Version | undefined {
  const entry = git.run(["ls-tree", "-z", "--full-tree", commit, "--", path]).split("\0")[0];
  const [, type, object] = entry.split(/[ \t]/);
  if (type !== "blob") {
    return undefined;
  }
  const text = git.run(["cat-file", "blob", object]);
  if (detectObjectOntology(path, path.endsWith(".json") ? "json" : "yaml", text) === undefined) {
    throw new UsageError(`${label} is not an Object Ontology file (expected *.oont.yaml|yml|json or a first key objectOntology).`);
  }
  return readVersion(text, label);
}

/** The file where the branch left `<base>`, and at `<head>`. */
export function readRange(range: string, ontology: string | undefined, io: CliIo): Versions {
  if (ontology === undefined) {
    throw new UsageError("impact needs two files, or a range <base>..<head> with --ontology <file>.");
  }
  const { base, head } = splitRange("impact", range);
  const git = new Git(io.cwd);
  const path = fromRepoRoot(git.run(["rev-parse", "--show-prefix"]).trim(), ontology);
  const start = mergeBase(git, base, head);
  const headCommit = git.run(["rev-parse", "--verify", "--end-of-options", `${head}^{commit}`]).trim();
  const current = readAt(git, headCommit, path, `${path}@${head}`);
  if (!current) {
    throw new UsageError(`${path} does not exist in ${head}.`);
  }
  return { old: readAt(git, start, path, `${path}@${start.slice(0, ABBREV_LENGTH)}`), new: current };
}
