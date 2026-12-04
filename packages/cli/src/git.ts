import { execFileSync } from "node:child_process";
import { posix } from "node:path";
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

export class Git {
  constructor(private readonly cwd: string) {}

  run(args: readonly string[]): string {
    try {
      return execFileSync("git", [...args], { cwd: this.cwd, encoding: "utf8", maxBuffer: GIT_MAX_BUFFER, env: GIT_ENV, stdio: ["ignore", "pipe", "pipe"] });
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
export function fromRepoRoot(prefix: string, path: string): string {
  const joined = posix.normalize(posix.join(prefix, path.replace(/\\/g, "/")));
  if (joined === "." || joined === "./") return "";
  if (joined.startsWith("../") || joined === ".." || posix.isAbsolute(joined)) {
    throw new UsageError(`${path} is outside the Git repository.`);
  }
  return joined.replace(/\/+$/, "");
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
