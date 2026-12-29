import { checkCommit, parseObjectOntology, type CommitProblem, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, plural, reportFormat, UsageError } from "./args";
import type { CliIo } from "./args";
import { printResult, type CheckResult } from "./report";
import { commitSubjectAndTrailers, fromRepoRoot, Git, listCommits } from "./git";

/**
 * `oont commits`: gate G3 over a Git history. Reads commits with the local
 * `git` only (no fetch, no network) and checks each one with core's checkCommit.
 */

function changesCode(files: readonly string[], codePaths: readonly string[]): boolean {
  return files.some((file) => codePaths.some((code) => code === "" || file === code || file.startsWith(`${code}/`)));
}

function readOptions(args: readonly string[]): CommitOptions & { format: "text" | "json" } {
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
  return { range: positionals[0], ontology, code, since: values.since as string | undefined, format };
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
  const files = git.run(["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha]).split("\n").filter((f) => f !== "");
  const commit = { sha, subject, trailers, changesCode: changesCode(files, codePaths) };
  return checkCommit(commit, (when) => ontologyAt(when === "parent" ? `${sha}^` : sha));
}

export interface CommitOptions {
  range: string;
  /** From the current directory, as the paths of the code. */
  ontology: string;
  code: readonly string[];
  since?: string;
}

// Ontology: actionTypes.checkCommits (REQ-053, REQ-051)
export function checkCommits({ range, ontology, code, since }: CommitOptions, io: CliIo): CheckResult {
  const git = new Git(io.cwd);
  const prefix = git.run(["rev-parse", "--show-prefix"]).trim();
  const codePaths = code.map((path) => fromRepoRoot(prefix, path));
  const ontologyAt = ontologyReader(git, fromRepoRoot(prefix, ontology));
  const shas = listCommits(git, range, since);
  const problems = shas.flatMap((sha) => checkOne(git, sha, codePaths, ontologyAt));
  return {
    exitCode: problems.length > 0 ? EXIT_FAILED : EXIT_OK,
    problems: problems.map((p) => `${p.sha} ${p.subject}: error: ${p.message}`),
    summary: [`${plural(shas.length, "commit")} checked: ${plural(problems.length, "error")}`],
    json: { problems, summary: { commits: shas.length, errors: problems.length } },
  };
}

export function commitsCommand(args: readonly string[], io: CliIo): number {
  const { format, ...options } = readOptions(args);
  return printResult(io, format, checkCommits(options, io));
}
