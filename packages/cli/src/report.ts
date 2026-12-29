import type { CliIo } from "./args";

/** What one check of `oont` found. The commands print it, and `oont check` puts several together. */
export interface CheckResult {
  exitCode: number;
  /** One line for each problem. */
  problems: string[];
  /** What was checked, and how many problems there are. */
  summary: string[];
  /** The report of --format json. */
  json: object;
}

export function printResult(io: CliIo, format: "text" | "json", { exitCode, problems, summary, json }: CheckResult): number {
  io.stdout(format === "json" ? `${JSON.stringify(json, null, 2)}\n` : `${[...problems, ...summary].join("\n")}\n`);
  return exitCode;
}
