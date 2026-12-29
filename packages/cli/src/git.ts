import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, posix, relative } from "node:path";
import { UsageError } from "./args";

/**
 * The local `git`, as `oont commits` and `oont review-context` use it.
 * Read-only commands only; nothing is fetched and nothing goes over the network.
 */

/** Git output can be large for long histories; this is far above any commit list or ontology. */
const GIT_MAX_BUFFER = 64 * 1024 * 1024;

/** Abbreviated commit names have this many digits at least, whatever `core.abbrev` says, so the output does not depend on it. */
export const ABBREV_LENGTH = 7;

/** Never fetch missing objects in a partial clone (NFR-001), and never prompt. */
const GIT_ENV = { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" };

function failure(command: string, error: unknown): UsageError {
  const stderr = (error as { stderr?: unknown }).stderr;
  const reason = typeof stderr === "string" && stderr.trim() !== "" ? stderr.trim().split("\n")[0] : String(error);
  return new UsageError(`git ${command} failed: ${reason}`);
}

export class Git {
  constructor(readonly cwd: string) {}

  run(args: readonly string[]): string {
    try {
      return execFileSync("git", [...args], { cwd: this.cwd, encoding: "utf8", maxBuffer: GIT_MAX_BUFFER, env: GIT_ENV, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      throw failure(args[0], error);
    }
  }

  /**
   * `git grep`, without the colors and columns of the user's configuration.
   * Exit code 1 means that nothing was found, but Git gives it, or 0, also
   * when it could not read a file, as in a partial clone. Only stderr tells.
   */
  grep(args: readonly string[]): string {
    const env = { ...GIT_ENV, LC_ALL: "C" };
    const { stdout, stderr, status, error } = spawnSync("git", ["grep", "--no-color", "--no-line-number", "--no-column", ...args], { cwd: this.cwd, encoding: "utf8", maxBuffer: GIT_MAX_BUFFER, env });
    if (error || (status !== 0 && status !== 1) || /^(?:error|fatal):/m.test(stderr)) {
      throw failure("grep", error ?? { stderr });
    }
    return stdout;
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

/** A path given as the user writes it, absolute or from the current directory, as a path from the repository root ("" for the root). */
export function repoPaths(git: Git): (path: string) => string {
  const prefix = git.run(["rev-parse", "--show-prefix"]).trim();
  return (path) => {
    const fromCwd = isAbsolute(path) ? relative(realpathSync(git.cwd), realPath(path)) : path;
    const joined = posix.normalize(posix.join(prefix, fromCwd.replace(/\\/g, "/")));
    if (joined === "." || joined === "./") return "";
    if (joined.startsWith("../") || joined === ".." || posix.isAbsolute(joined)) {
      throw new UsageError(`${path} is outside the Git repository.`);
    }
    return joined.replace(/\/+$/, "");
  };
}

/** Real paths, because a link such as /tmp would look like another place. What is not there any more may still be in the history. */
function realPath(path: string): string {
  return existsSync(path) || dirname(path) === path ? realpathSync(path) : join(realPath(dirname(path)), basename(path));
}

/** `base..head` with both ends; `...` and single revisions are refused. */
export function splitRange(command: string, range: string): { base: string; head: string } {
  const match = /^([^.].*?)\.\.([^.].*)$/.exec(range);
  if (!match || range.includes("...")) {
    throw new UsageError(`${command} needs a range of the form <base>..<head>, not "${range}".`);
  }
  return { base: match[1], head: match[2] };
}

/** The commit where the two histories parted, so that later changes in `base` do not show up reversed. */
export function mergeBase(git: Git, base: string, head: string): string {
  const [baseCommit, headCommit] = [base, head].map((revision) => git.run(["rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`]).trim());
  const found = git.tryRun(["merge-base", baseCommit, headCommit])?.trim();
  if (!found) {
    throw new UsageError(`${base} and ${head} have no common commit here. In a shallow clone, fetch the whole history (fetch-depth: 0 for actions/checkout).`);
  }
  return found;
}

/** Non-merge commits in the range, oldest first, without those before --since. */
export function listCommits(git: Git, range: string, since: string | undefined): string[] {
  const exclude: string[] = [];
  if (since !== undefined) {
    git.run(["rev-parse", "--verify", "--end-of-options", `${since}^{commit}`]);
    if (git.tryRun(["rev-parse", "--verify", "--quiet", "--end-of-options", `${since}^`]) !== undefined) {
      exclude.push(`^${since}^`);
    }
  }
  const out = git.run(["rev-list", "--no-merges", "--topo-order", "--reverse", "--abbrev-commit", `--abbrev=${ABBREV_LENGTH}`, "--end-of-options", range, ...exclude]);
  return out.split("\n").filter((line) => line !== "");
}

export function commitSubjectAndTrailers(git: Git, sha: string): { subject: string; trailers: string } {
  const [subject, trailers = ""] = git.run(["show", "-s", "--format=%s%x00%(trailers:only,unfold)", sha]).split("\0");
  return { subject: subject.trim(), trailers };
}
