import { execFileSync } from "node:child_process";
import { posix } from "node:path";
import { checkCommit, parseObjectOntology, type CommitProblem, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, plural, reportFormat, UsageError } from "./args";
import type { CliIo } from "./args";

/**
 * `oont commits`: gate G3 over a Git history. Reads commits with the local
 * `git` only (no fetch, no network) and checks each one with core's checkCommit.
 */

/** Git output can be large for long histories; this is far above any commit list or ontology. */
const GIT_MAX_BUFFER = 64 * 1024 * 1024;

class Git {
  constructor(private readonly cwd: string) {}

  run(args: readonly string[]): string {
    try {
      return execFileSync("git", [...args], { cwd: this.cwd, encoding: "utf8", maxBuffer: GIT_MAX_BUFFER, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      const stderr = (error as { stderr?: unknown }).stderr;
      const reason = typeof stderr === "string" && stderr.trim() !== "" ? stderr.trim().split("\n")[0] : String(error);
      throw new UsageError(`git ${args[0]} failed: ${reason}`);
    }
  }

  /** `undefined` instead of an error, for lookups that may legitimately miss. */
  tryRun(args: readonly string[]): string | undefined {
    try {
      return this.run(args);
    } catch {
      return undefined;
    }
  }
}

/** A path given relative to the current directory, as a path relative to the repository root ("" for the root). */
function fromRepoRoot(prefix: string, path: string): string {
  const joined = posix.normalize(posix.join(prefix, path.replace(/\\/g, "/")));
  if (joined === "." || joined === "./") return "";
  if (joined.startsWith("../") || joined === ".." || posix.isAbsolute(joined)) {
    throw new UsageError(`${path} is outside the Git repository.`);
  }
  return joined.replace(/\/+$/, "");
}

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

/** Non-merge commits in the range, oldest first, without those before --since. */
function listCommits(git: Git, range: string, since: string | undefined): string[] {
  const exclude: string[] = [];
  if (since !== undefined) {
    git.run(["rev-parse", "--verify", "--end-of-options", `${since}^{commit}`]);
    if (git.tryRun(["rev-parse", "--verify", "--quiet", "--end-of-options", `${since}^`]) !== undefined) {
      exclude.push(`^${since}^`);
    }
  }
  const out = git.run(["rev-list", "--no-merges", "--topo-order", "--reverse", "--abbrev-commit", "--end-of-options", range, ...exclude]);
  return out.split("\n").filter((line) => line !== "");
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
  const [subject, trailers = ""] = git.run(["show", "-s", "--format=%s%x00%(trailers:only,unfold)", sha]).split("\0");
  const files = git.run(["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha]).split("\n").filter((f) => f !== "");
  const commit = { sha, subject: subject.trim(), trailers, changesCode: changesCode(files, options.codePaths) };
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
