import { parseArgs, type ParseArgsConfig } from "node:util";

/** Shared by the `oont` commands: exit codes, usage errors and argument parsing. */

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_USAGE = 2;

export interface CliIo {
  /** Directory that relative paths are resolved against and reported from. */
  cwd: string;
  stdout(text: string): void;
  stderr(text: string): void;
}

/** --format and --strict, shared by the commands that check ontology files. */
export const REPORT_OPTIONS = {
  format: { type: "string", default: "text" },
  strict: { type: "boolean", default: false },
} as const;

/** Raised for problems that end the run with exit code 2. */
export class UsageError extends Error {}

export function parse(args: readonly string[], options: NonNullable<ParseArgsConfig["options"]>) {
  try {
    return parseArgs({ args: [...args], options, allowPositionals: true, strict: true });
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

/** True when --help or -h is among the options, that is, before any `--`. */
export function asksForHelp(args: readonly string[]): boolean {
  const end = args.indexOf("--");
  const options = end === -1 ? args : args.slice(0, end);
  return options.includes("--help") || options.includes("-h");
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
