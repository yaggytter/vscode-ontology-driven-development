import { existsSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { CONFIG_FILE_NAME, parseProjectConfig, type ConfigExport, type ProjectConfig } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, EXIT_USAGE, parse, plural, reportFormat, UsageError, type CliIo } from "./args";
import { checkCommits } from "./commits";
import { makeExport, noStates } from "./export";
import { readOrThrow } from "./files";
import { askFiles } from "./questions";
import type { CheckResult } from "./report";
import { coverageFiles, traceFiles, type RootOptions } from "./rootChecks";
import { diagnosticLine, validateFiles } from "./validate";

/**
 * `oont check`: the checks that oont.config.yaml asks for. It reads files and
 * the local git only: it runs no tests and no commands of the configuration.
 */

/** A configuration that cannot be used. Unlike a UsageError it does not show the usage of all commands. */
export class ConfigError extends Error {}

type Outcome = { kind: "done"; result: CheckResult } | { kind: "error"; message: string } | { kind: "notRun"; reason: string };

interface Step {
  name: string;
  /** Why the check does not run; undefined when it does. */
  notRun?: string;
  run: () => CheckResult | Promise<CheckResult>;
}

function readConfig(absolute: string, shown: string): ProjectConfig {
  if (!existsSync(absolute)) {
    throw new ConfigError(`Cannot read ${shown}: no such file. oont check needs a configuration; the first lines can be "oontConfig: 1" and "ontology: [ontology]".`);
  }
  const parsed = parseProjectConfig(readOrThrow(absolute, shown));
  if (!parsed.ok) {
    throw new ConfigError(`${shown} cannot be used:\n${parsed.problems.map((p) => `  ${p}`).join("\n")}`);
  }
  return parsed.config;
}

function quoted(path: string): string {
  return /^[\w./@%+:,-]+$/.test(path) ? path : `'${path.replace(/'/g, "'\\''")}'`;
}

/** Where the user runs `oont check`, and the folder of the configuration, where its paths start. */
interface Folders {
  current: string;
  config: string;
}

function exportCommandOf({ kind, ontology: from, file: to, actions, type }: ConfigExport, { current, config }: Folders): string {
  const [ontology, file] = [from, to].map((path) => relative(current, resolve(config, path)));
  return ["oont export", kind, quoted(ontology), ...(actions ? [`--actions ${actions.join(",")}`] : []), ...(type === undefined ? [] : [`--type ${type}`]), `-o ${quoted(file)}`].join(" ");
}

const withoutCarriageReturns = (text: string): string => text.replace(/\r\n/g, "\n");

interface ExportProblem {
  file: string;
  message: string;
  exitCode: number;
}

async function exportProblem(item: ConfigExport, folders: Folders, io: CliIo): Promise<ExportProblem | undefined> {
  const failed = (message: string, exitCode = EXIT_FAILED): ExportProblem => ({ file: item.file, message: `${item.file} ${message}`, exitCode });
  try {
    const exported = await makeExport({ kind: item.kind, file: item.ontology, actions: item.actions, type: item.type }, io);
    if (!exported.ok && exported.problem !== undefined) {
      return failed(`cannot be compared: ${exported.problem}`, EXIT_USAGE);
    }
    if (!exported.ok) {
      const errors = exported.checked.diagnostics.filter((d) => d.severity === "error").map((d) => `\n  ${diagnosticLine(exported.checked, d)}`);
      return failed(`cannot be compared, because ${item.ontology} has errors:${errors.join("")}`);
    }
    const absolute = resolve(folders.config, item.file);
    if (item.kind === "states" && exported.output === "") {
      return existsSync(absolute) ? failed(`is out of date. Delete it: ${noStates(item.type)}`) : undefined;
    }
    if (!existsSync(absolute)) {
      return failed(`does not exist. Run: ${exportCommandOf(item, folders)}`);
    }
    const isSame = withoutCarriageReturns(readOrThrow(absolute, item.file)) === withoutCarriageReturns(exported.output);
    return isSame ? undefined : failed(`is out of date. Run: ${exportCommandOf(item, folders)}`);
  } catch (error) {
    return failed(`cannot be compared: ${error instanceof Error ? error.message : String(error)}`, EXIT_USAGE);
  }
}

async function compareExports(items: readonly ConfigExport[], folders: Folders, io: CliIo): Promise<CheckResult> {
  const found = await Promise.all(items.map((item) => exportProblem(item, folders, io)));
  const problems = found.filter((problem) => problem !== undefined);
  return {
    exitCode: Math.max(EXIT_OK, ...problems.map((p) => p.exitCode)),
    problems: problems.flatMap((p) => `error: ${p.message}`.split("\n")),
    summary: [`${plural(items.length, "exported file")} compared: ${plural(problems.length, "problem")}`],
    json: { problems: problems.map(({ file, message }) => ({ file, message })), summary: { files: items.length, errors: problems.length } },
  };
}

function stepsOf(config: ProjectConfig, range: string | undefined, folders: Folders, io: CliIo): Step[] {
  const { ontology, code, tests, results, strict, exports, questions, commits } = config;
  const roots: RootOptions = { paths: ontology, code, test: tests, results: [], strict };
  const without = (has: boolean, what: string): string | undefined => (has ? undefined : `no ${what} in the configuration`);
  return [
    { name: "validate", run: () => validateFiles(ontology, strict, io) },
    { name: "trace", notRun: without(code.length > 0, "code"), run: () => traceFiles(roots, io) },
    { name: "coverage", notRun: without(code.length > 0 || results.length > 0, "code or results"), run: () => coverageFiles({ ...roots, results }, io) },
    { name: "exports", notRun: without(exports.length > 0, "exports"), run: () => compareExports(exports, folders, io) },
    { name: "questions", notRun: without(questions.length > 0, "questions"), run: () => askFiles(questions, io, folders.current) },
    {
      name: "commits",
      notRun: range === undefined ? "no --commits <range>" : undefined,
      run: () => {
        if (!commits || range === undefined) {
          throw new UsageError("--commits needs commits in the configuration, such as commits: { ontology: ontology/app.oont.yaml }.");
        }
        return checkCommits({ range, ...commits }, io);
      },
    },
  ];
}

async function outcomeOf({ notRun, run }: Step): Promise<Outcome> {
  if (notRun !== undefined) {
    return { kind: "notRun", reason: notRun };
  }
  try {
    return { kind: "done", result: await run() };
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

type Outcomes = ReadonlyArray<{ name: string; outcome: Outcome }>;

const LABEL_WIDTH = 10;

function summaryLines({ name, outcome }: Outcomes[number]): string[] {
  const label = (text: string, index: number): string => `${(index === 0 ? name : "").padEnd(LABEL_WIDTH)}${text}`;
  switch (outcome.kind) {
    case "done":
      return outcome.result.summary.map(label);
    case "error":
      return [label(`could not run: ${outcome.message}`, 0)];
    default:
      return [label(`not run (${outcome.reason})`, 0)];
  }
}

interface Totals {
  passed: string[];
  failed: string[];
  couldNotRun: string[];
  notRun: string[];
}

function totalsOf(outcomes: Outcomes): Totals {
  const names = (test: (outcome: Outcome) => boolean): string[] => outcomes.filter(({ outcome }) => test(outcome)).map(({ name }) => name);
  return {
    passed: names((o) => o.kind === "done" && o.result.exitCode === EXIT_OK),
    failed: names((o) => o.kind === "done" && o.result.exitCode === EXIT_FAILED),
    couldNotRun: names((o) => o.kind === "error" || (o.kind === "done" && o.result.exitCode === EXIT_USAGE)),
    notRun: names((o) => o.kind === "notRun"),
  };
}

function indented(lines: readonly string[]): string[] {
  return (lines[lines.length - 1] === "" ? lines.slice(0, -1) : lines).map((text) => (text === "" ? "" : `  ${text}`));
}

function textReport(outcomes: Outcomes, { passed, failed, couldNotRun, notRun }: Totals): string {
  const problems = outcomes.flatMap(({ name, outcome }) => (outcome.kind === "done" && outcome.result.problems.length > 0 ? [`${name}:`, ...indented(outcome.result.problems), ""] : []));
  const last = [
    `${passed.length} of ${plural(outcomes.length - notRun.length, "check")} passed`,
    ...(failed.length > 0 ? [`failed: ${failed.join(", ")}`] : []),
    ...(couldNotRun.length > 0 ? [`could not run: ${couldNotRun.join(", ")}`] : []),
    ...(notRun.length > 0 ? [`not run: ${notRun.join(", ")}`] : []),
  ].join("; ");
  return `${[...problems, ...outcomes.flatMap(summaryLines), last].join("\n")}\n`;
}

function jsonReport(outcomes: Outcomes, totals: Totals): string {
  const report = (outcome: Outcome): object => (outcome.kind === "done" ? outcome.result.json : outcome.kind === "error" ? { error: outcome.message } : { notRun: outcome.reason });
  return `${JSON.stringify({ checks: Object.fromEntries(outcomes.map(({ name, outcome }) => [name, report(outcome)])), summary: totals }, null, 2)}\n`;
}

// Ontology: actionTypes.checkProject (REQ-056, REQ-051)
export async function checkCommand(args: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parse(args, { config: { type: "string" }, commits: { type: "string" }, format: { type: "string", default: "text" } });
  const format = reportFormat(values.format);
  if (positionals.length > 0) {
    throw new UsageError("check takes no paths: they are in the configuration file.");
  }
  const shown = (values.config as string | undefined) ?? CONFIG_FILE_NAME;
  const absolute = resolve(io.cwd, shown);
  const config = readConfig(absolute, shown);
  const folders: Folders = { current: io.cwd, config: dirname(absolute) };
  const outcomes: Array<Outcomes[number]> = [];
  for (const step of stepsOf(config, values.commits as string | undefined, folders, { ...io, cwd: folders.config })) {
    outcomes.push({ name: step.name, outcome: await outcomeOf(step) });
  }
  const totals = totalsOf(outcomes);
  io.stdout(format === "json" ? jsonReport(outcomes, totals) : textReport(outcomes, totals));
  return totals.couldNotRun.length > 0 ? EXIT_USAGE : totals.failed.length > 0 ? EXIT_FAILED : EXIT_OK;
}
