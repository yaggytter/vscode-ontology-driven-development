import { resolve } from "node:path";
import { analyzeImpact, checkObjectOntology, detectObjectOntology, type Impact, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, reportFormat, UsageError, type CliIo } from "./args";
import { displayPath, readOrThrow, requireObjectOntologyFile, statOrThrow } from "./files";
import { ABBREV_LENGTH, fromRepoRoot, Git, splitRange } from "./git";
import { breakingText, impactText } from "./impactText";
import { readCode } from "./rootChecks";

/**
 * `oont impact`: what a change of the ontology reaches (REQ-057). It reads
 * files and the local `git`; nothing goes over the network.
 */

const FAIL_ON = ["breaking", "tools", "untraced", "requirements"] as const;
type FailOn = (typeof FAIL_ON)[number];

interface Version {
  /** What the reports call it: a path, or `path@revision`. */
  label: string;
  ontology: ObjectOntology;
}

interface Versions {
  /** Undefined when the file was not there yet. */
  old?: Version;
  new: Version;
}

const PROBLEMS: Readonly<Record<FailOn, (impact: Impact) => string | undefined>> = {
  breaking: ({ breaking }) => (breaking.data + breaking.tools > 0 ? `${breakingText(breaking)} (--fail-on breaking)` : undefined),
  tools: ({ tools, isToolListReordered }) => (tools.length > 0 || isToolListReordered ? "the agent tools changed (--fail-on tools)" : undefined),
  untraced: ({ untraced = [] }) => (untraced.length > 0 ? `no comment in the code names ${untraced.join(", ")} (--fail-on untraced)` : undefined),
  requirements: ({ changed }) => {
    const ids = changed.filter((c) => c.element.startsWith("requirements.") && c.change !== "added").map((c) => c.element.slice("requirements.".length));
    return ids.length > 0 ? `${ids.join(", ")} changed or ${ids.length === 1 ? "is" : "are"} gone (--fail-on requirements)` : undefined;
  },
};

function failOnOf(values: readonly string[], hasCode: boolean): FailOn[] {
  const unknown = values.find((value) => !(FAIL_ON as readonly string[]).includes(value));
  if (unknown !== undefined) {
    throw new UsageError(`Unknown value "${unknown}" for --fail-on. Use ${FAIL_ON.join(", ")}.`);
  }
  if (values.includes("untraced") && !hasCode) {
    throw new UsageError("--fail-on untraced needs at least one --code <path>.");
  }
  return FAIL_ON.filter((value) => values.includes(value));
}

function readVersion(text: string, label: string): Version {
  const { ontology, document, diagnostics } = checkObjectOntology(text);
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (!ontology || document.errors.length > 0 || errors.length > 0) {
    throw new UsageError(`${label} has errors, so it cannot be compared${errors.length > 0 ? `. The first is: ${errors[0].message}` : ""} Run oont validate on this version for details.`);
  }
  return { label, ontology };
}

function readFile(path: string, io: CliIo): Version {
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

function readRange(range: string, ontology: string | undefined, io: CliIo): Versions {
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

function readVersions(positionals: readonly string[], ontology: string | undefined, io: CliIo): Versions {
  if (positionals.length === 1) {
    return readRange(positionals[0], ontology, io);
  }
  if (positionals.length !== 2 || ontology !== undefined) {
    throw new UsageError("impact needs two files, or a range <base>..<head> with --ontology <file>.");
  }
  return { old: readFile(positionals[0], io), new: readFile(positionals[1], io) };
}

// Ontology: actionTypes.analyzeImpact (REQ-057, REQ-058, REQ-051)
export function impactCommand(args: readonly string[], io: CliIo): number {
  const list = { type: "string", multiple: true } as const;
  const { values, positionals } = parse(args, { format: { type: "string", default: "text" }, ontology: { type: "string" }, code: list, "fail-on": list });
  const format = reportFormat(values.format);
  const code = (values.code as string[] | undefined) ?? [];
  const failOn = failOnOf((values["fail-on"] as string[] | undefined) ?? [], code.length > 0);
  const versions = readVersions(positionals, values.ontology as string | undefined, io);
  const impact = analyzeImpact(versions.old?.ontology, versions.new.ontology, code.length > 0 ? readCode(code, [], io) : undefined);
  const problems = failOn.flatMap((value) => PROBLEMS[value](impact) ?? []);
  io.stdout(format === "json" ? `${JSON.stringify(report(versions, impact, problems), null, 2)}\n` : impactText(impact, problems));
  return problems.length > 0 ? EXIT_FAILED : EXIT_OK;
}

function report(versions: Versions, impact: Impact, problems: readonly string[]): object {
  return {
    old: versions.old?.label ?? null,
    new: versions.new.label,
    changed: impact.changed.map(({ element, change, renamedFrom, looksRenamedFrom, parts, breaks, isBehavior }) => ({
      element,
      change,
      ...(renamedFrom === undefined ? {} : { renamedFrom }),
      ...(looksRenamedFrom === undefined ? {} : { looksRenamedFrom }),
      parts: parts.map((part) => part.text),
      breaks,
      behavior: isBehavior,
    })),
    affected: impact.affected.map(({ element, via, certainty, reasons }) => ({ element, via, certainty, reasons })),
    requirements: impact.requirements,
    ...(impact.code ? { code: impact.code, untraced: impact.untraced } : {}),
    tools: impact.tools,
    toolListReordered: impact.isToolListReordered,
    breaking: impact.breaking,
    problems,
  };
}
