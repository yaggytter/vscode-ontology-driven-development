import { checkCommit, parseObjectOntology, type CommitProblem, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, plural, reportFormat, UsageError } from "./args";
import type { CliIo } from "./args";
import { commitSubjectAndTrailers, fromRepoRoot, Git, listCommits } from "./git";

/**
 * `oont commits`: gate G3 over a Git history. Reads commits with the local
 * `git` only (no fetch, no network) and checks each one with core's checkCommit.
 */

function changesCode(files: readonly string[], codePaths: readonly string[]): boolean {
  return files.some((file) => codePaths.some((code) => code === "" || file === code || file.startsWith(`${code}/`)));
}

interface Options {
  range: string;
  ontologyPath: string;
  codePaths: string[];
  since?: string;
  format: "text" | "json";
}

function readOptions(args: readonly string[], git: Git): Options {
  const { values, positionals } = parse(args, {
    ontology: { type: "string" },
    code: { type: "string", multiple: true },
    since: { type: "string" },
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
  const prefix = git.run(["rev-parse", "--show-prefix"]).trim();
  return {
    range: positionals[0],
    ontologyPath: fromRepoRoot(prefix, ontology),
    codePaths: code.map((path) => fromRepoRoot(prefix, path)),
    since: values.since as string | undefined,
    format,
  };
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

function checkOne(git: Git, sha: string, options: Options, ontologyAt: (revision: string) => ObjectOntology | undefined): CommitProblem[] {
  const { subject, trailers } = commitSubjectAndTrailers(git, sha);
  const files = git.run(["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha]).split("\n").filter((f) => f !== "");
  const commit = { sha, subject, trailers, changesCode: changesCode(files, options.codePaths) };
  return checkCommit(commit, (when) => ontologyAt(when === "parent" ? `${sha}^` : sha));
}

function textReport(problems: readonly CommitProblem[], commits: number): string {
  const lines = problems.map((p) => `${p.sha} ${p.subject}: error: ${p.message}`);
  lines.push(`${plural(commits, "commit")} checked: ${plural(problems.length, "error")}`);
  return `${lines.join("\n")}\n`;
}

function jsonReport(problems: readonly CommitProblem[], commits: number): string {
  return `${JSON.stringify({ problems, summary: { commits, errors: problems.length } }, null, 2)}\n`;
}

// Ontology: actionTypes.checkCommits (REQ-053, REQ-051)
export function commitsCommand(args: readonly string[], io: CliIo): number {
  const git = new Git(io.cwd);
  const options = readOptions(args, git);
  const shas = listCommits(git, options.range, options.since);
  const ontologyAt = ontologyReader(git, options.ontologyPath);
  const problems = shas.flatMap((sha) => checkOne(git, sha, options, ontologyAt));
  io.stdout(options.format === "json" ? jsonReport(problems, shas.length) : textReport(problems, shas.length));
  return problems.length > 0 ? EXIT_FAILED : EXIT_OK;
}
