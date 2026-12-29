import { checkCommit, COMMIT_FAILURES, isCommitFailure, OBJECT_ONTOLOGY_FILE_PATTERN, parseObjectOntology, type CodeFile, type CommitFailure, type CommitProblem, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, plural, reportFormat, UsageError } from "./args";
import type { CliIo } from "./args";
import { printResult, type CheckResult } from "./report";
import { commitSubjectAndTrailers, fromRepoRoot, Git, listCommits } from "./git";

/**
 * `oont commits`: gate G3 over a Git history. Reads commits with the local
 * `git` only (no fetch, no network) and checks each one with core's checkCommit.
 */

function isCode(file: string, codePaths: readonly string[]): boolean {
  return codePaths.some((code) => code === "" || file === code || file.startsWith(`${code}/`));
}

/** The lines with `Ontology:` of the files at a revision. One call of Git, however many files there are. */
function ontologyLines(git: Git, revision: string, files: ReadonlySet<string>, codePaths: readonly string[]): CodeFile[] {
  const paths = codePaths.map((code) => `:(top,literal)${code}`);
  // --text: attributes that call a file binary say nothing about its comments.
  const found = git.grep(["--text", "-z", "--full-name", "-F", "-e", "Ontology:", revision, "--", ...paths]);
  return found.split(/\r?\n/).flatMap((line): CodeFile[] => {
    const [name, text] = line.split("\0");
    const path = name.slice(revision.length + 1);
    return text !== undefined && files.has(path) ? [{ path, text }] : [];
  });
}

function readOptions(args: readonly string[]): CommitOptions & { format: "text" | "json" } {
  const { values, positionals } = parse(args, {
    ontology: { type: "string" },
    code: { type: "string", multiple: true },
    since: { type: "string" },
    "fail-on": { type: "string", multiple: true },
    format: { type: "string", default: "text" },
  });
  const format = reportFormat(values.format);
  if (positionals.length !== 1) {
    throw new UsageError("commits needs exactly one commit range, for example origin/main..HEAD.");
  }
  const ontology = values.ontology as string | undefined;
  const code = (values.code as string[] | undefined) ?? [];
  if (ontology === undefined) {
    throw new UsageError("commits needs --ontology <file>.");
  }
  if (code.length === 0) {
    throw new UsageError("commits needs at least one --code <path>.");
  }
  const failOn = (values["fail-on"] as string[] | undefined) ?? [];
  const unknown = failOn.find((value) => !isCommitFailure(value));
  if (unknown !== undefined) {
    throw new UsageError(`Unknown value "${unknown}" of --fail-on. Use ${COMMIT_FAILURES.join(" or ")}.`);
  }
  return { range: positionals[0], ontology, code, since: values.since as string | undefined, failOn: failOn.filter(isCommitFailure), format };
}

/** The ontology at a revision, parsed once; `undefined` when the file or the revision does not exist. */
function ontologyReader(git: Git, path: string): (revision: string) => ObjectOntology | undefined {
  const cache = new Map<string, ObjectOntology | undefined>();
  return (revision) => {
    if (!cache.has(revision)) {
      const text = git.tryRun(["show", `${revision}:${path}`]);
      cache.set(revision, text === undefined ? undefined : parseObjectOntology(text).ontology);
    }
    return cache.get(revision);
  };
}

function checkOne(git: Git, sha: string, codePaths: readonly string[], ontologyAt: (revision: string) => ObjectOntology | undefined): CommitProblem[] {
  const { subject, trailers } = commitSubjectAndTrailers(git, sha);
  const files = git.run(["diff-tree", "--no-commit-id", "--name-only", "-z", "-r", "--root", sha]).split("\0").filter((f) => f !== "" && isCode(f, codePaths));
  const changedFiles = (): CodeFile[] => {
    const read = new Set(files.filter((file) => !OBJECT_ONTOLOGY_FILE_PATTERN.test(file)));
    const parent = git.tryRun(["rev-parse", "--verify", "--quiet", `${sha}^`]) === undefined ? [] : [`${sha}^`];
    return [...parent, sha].flatMap((revision) => ontologyLines(git, revision, read, codePaths));
  };
  const commit = { sha, subject, trailers, changesCode: files.length > 0, changedFiles };
  return checkCommit(commit, (when) => ontologyAt(when === "parent" ? `${sha}^` : sha));
}

export interface CommitOptions {
  range: string;
  /** From the current directory, as the paths of the code. */
  ontology: string;
  code: readonly string[];
  since?: string;
  /** What is an error although it is only info otherwise. */
  failOn?: readonly CommitFailure[];
}

// Ontology: actionTypes.checkCommits (REQ-053, REQ-051)
export function checkCommits({ range, ontology, code, since, failOn = [] }: CommitOptions, io: CliIo): CheckResult {
  const git = new Git(io.cwd);
  const prefix = git.run(["rev-parse", "--show-prefix"]).trim();
  const codePaths = code.map((path) => fromRepoRoot(prefix, path));
  const ontologyAt = ontologyReader(git, fromRepoRoot(prefix, ontology));
  const shas = listCommits(git, range, since);
  const found = shas.flatMap((sha) => checkOne(git, sha, codePaths, ontologyAt));
  const problems = failOn.includes("none") ? found.map((p): CommitProblem => ({ ...p, severity: "error" })) : found;
  const errors = problems.filter((p) => p.severity === "error").length;
  const info = problems.length - errors;
  return {
    exitCode: errors > 0 ? EXIT_FAILED : EXIT_OK,
    problems: problems.map((p) => `${p.sha} ${p.subject}: ${p.severity}: ${p.message}`),
    summary: [`${plural(shas.length, "commit")} checked: ${plural(errors, "error")}${info > 0 ? `, ${info} info` : ""}`],
    json: { problems, summary: { commits: shas.length, errors, ...(info > 0 ? { info } : {}) } },
  };
}

export function commitsCommand(args: readonly string[], io: CliIo): number {
  const { format, ...options } = readOptions(args);
  return printResult(io, format, checkCommits(options, io));
}
