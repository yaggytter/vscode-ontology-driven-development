import { parseArgs, type ParseArgsConfig } from "node:util";

/** Shared by the `oont` commands: exit codes, usage errors and argument parsing. */

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_USAGE = 2;

/** Raised for problems that end the run with exit code 2. */
export class UsageError extends Error {}

export function parse(args: readonly string[], options: NonNullable<ParseArgsConfig["options"]>) {
  try {
    return parseArgs({ args: [...args], options, allowPositionals: true, strict: true });
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

export function reportFormat(value: unknown): "text" | "json" {
  if (value !== "text" && value !== "json") {
    throw new UsageError(`Unknown format "${String(value)}". Use text or json.`);
  }
  return value;
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
