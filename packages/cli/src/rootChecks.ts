import { readFileSync } from "node:fs";
import { basename, isAbsolute, relative, resolve } from "node:path";
import {
  checkCoverage,
  checkCoverageResults,
  checkTrace,
  checkTraceComments,
  isTestPath,
  JunitError,
  OBJECT_ONTOLOGY_FILE_PATTERN,
  parseJunit,
  parseObjectOntology,
  traceElements,
  uncheckedActionTypes,
  type CodeFile,
  type ObjectOntology,
  type OoSeverity,
  type TestResult,
} from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, plural, REPORT_OPTIONS, reportFormat, UsageError, type CliIo } from "./args";
import { displayPath, filesToCheck, readOrThrow, statOrThrow, walk } from "./files";
import { printResult, type CheckResult } from "./report";

/**
 * `oont trace` and `oont coverage`: checks of ontologies against the
 * `Ontology:` comments in the code under `--code`. Both read files only;
 * nothing goes over the network.
 */

interface Problem {
  severity: OoSeverity;
  message: string;
}

interface CheckedFile {
  path: string;
  problems: Problem[];
}

/** A problem with a comment in the code, located by file and line. */
interface CodeProblem extends Problem {
  path?: string;
  line?: number;
}

export interface RootOptions {
  /** The ontology files and directories. */
  paths: readonly string[];
  code: readonly string[];
  test: readonly string[];
  /** Only for coverage: JUnit XML files. */
  results: readonly string[];
  strict: boolean;
}

interface Inputs {
  strict: boolean;
  ontologies: { path: string; ontology: ObjectOntology }[];
  code: CodeFile[];
  /** The tests of --results; undefined without the option. */
  results?: TestResult[];
}

function readOptions(command: string, args: readonly string[]): RootOptions & { format: "text" | "json" } {
  const paths = { type: "string", multiple: true } as const;
  const { values, positionals } = parse(args, { ...REPORT_OPTIONS, code: paths, test: paths, ...(command === "coverage" ? { results: paths } : {}) });
  const list = (name: string): string[] => (values[name] as string[] | undefined) ?? [];
  return { format: reportFormat(values.format), paths: positionals, code: list("code"), test: list("test"), results: list("results"), strict: values.strict === true };
}

function readInputs(command: string, { paths, code, test, results, strict }: RootOptions, io: CliIo): Inputs {
  // Ontology: actionTypes.checkTrace, actionTypes.checkCoverage (REQ-051): nothing to read, or a missing path, ends with exit code 2.
  if (code.length === 0 && results.length === 0) {
    throw new UsageError(`${command} needs at least one --code <path>${command === "coverage" ? " or --results <file>" : ""}.`);
  }
  const ontologies = filesToCheck(command, paths, io).map((absolute) => {
    const path = displayPath(absolute, io);
    const { ontology, document } = parseObjectOntology(readOrThrow(absolute, path));
    // Ontology: actionTypes.checkTrace, actionTypes.checkCoverage (REQ-051): a file that is not valid YAML or JSON is refused, not checked in part.
    if (!ontology || document.errors.length > 0) {
      throw new UsageError(`${path} cannot be read as an Object Ontology; run oont validate for details.`);
    }
    return { path, ontology };
  });
  return { strict, ontologies, code: readCode(code, test, io), ...(results.length > 0 ? { results: results.flatMap((path) => readResults(path, io)) } : {}) };
}

function readResults(path: string, io: CliIo): TestResult[] {
  const absolute = resolve(io.cwd, path);
  if (statOrThrow(absolute, path).isDirectory()) {
    throw new UsageError(`${path} is a directory; --results needs a JUnit XML file.`);
  }
  try {
    return parseJunit(readOrThrow(absolute, path));
  } catch (error) {
    throw error instanceof JunitError ? new UsageError(`Cannot use ${path} as test results (JUnit XML): ${error.message}`) : error;
  }
}

interface FoundFile {
  absolute: string;
  /** The path that decides whether it is a test file: from the cwd when inside it, else from the --code directory. */
  judgedBy: string;
}

function insideOf(base: string, absolute: string): string | undefined {
  const path = relative(base, absolute);
  return path && !path.startsWith("..") && !isAbsolute(path) ? path : undefined;
}

/** Text files under the --code and --test paths, once each, skipping Object Ontology files and files with NUL bytes. */
export function readCode(codePaths: readonly string[], testPaths: readonly string[], io: CliIo): CodeFile[] {
  const find = (path: string): FoundFile[] => {
    const absolute = resolve(io.cwd, path);
    const files = statOrThrow(absolute, path).isDirectory() ? walk(absolute, () => true) : [absolute];
    return files
      .filter((file) => !OBJECT_ONTOLOGY_FILE_PATTERN.test(basename(file)))
      .map((file) => ({ absolute: file, judgedBy: insideOf(io.cwd, file) ?? insideOf(absolute, file) ?? basename(file) }));
  };
  const tests = testPaths.flatMap(find);
  const named = new Set(tests.map((file) => file.absolute));
  const unique = [...new Map([...codePaths.flatMap(find), ...tests].map((file) => [file.absolute, file])).values()];
  return unique.flatMap(({ absolute, judgedBy }): CodeFile[] => {
    const text = readFileSync(absolute, "utf8");
    return text.includes("\0") ? [] : [{ path: displayPath(absolute, io).split("\\").join("/"), text, isTest: named.has(absolute) || isTestPath(judgedBy) }];
  });
}

function count(problems: readonly Problem[], severity: OoSeverity): number {
  return problems.filter((p) => p.severity === severity).length;
}

function countTests(tests: readonly TestResult[]): Record<TestResult["status"], number> {
  const countOf = (status: TestResult["status"]): number => tests.filter((t) => t.status === status).length;
  return { passed: countOf("passed"), failed: countOf("failed"), skipped: countOf("skipped") };
}

function checkedAgainst({ code, results }: Inputs): string {
  if (!results) {
    return plural(code.length, "code file");
  }
  const { passed, failed, skipped } = countTests(results);
  return `${plural(results.length, "test result")} (${passed} passed, ${failed} failed, ${skipped} skipped)`;
}

interface Extras {
  /** More top-level fields of the json report. */
  report?: Record<string, unknown>;
  /** More fields of the json summary. */
  summary?: Record<string, number>;
  /** More lines after the summary line of the text report. */
  lines?: readonly string[];
}

function resultOf(inputs: Inputs, files: readonly CheckedFile[], code: readonly CodeProblem[], extras: Extras): CheckResult {
  const all = [...files.flatMap((f) => f.problems), ...code];
  const [errors, warnings, info] = (["error", "warning", "info"] as const).map((severity) => count(all, severity));
  const tests = inputs.results ? { tests: countTests(inputs.results) } : {};
  const summary = { files: files.length, codeFiles: inputs.code.length, ...tests, errors, warnings, ...(info > 0 ? { info } : {}), ...extras.summary };
  return {
    exitCode: errors > 0 || (inputs.strict && warnings > 0) ? EXIT_FAILED : EXIT_OK,
    problems: [
      ...files.flatMap((file) => file.problems.map((p) => `${file.path}: ${p.severity}: ${p.message}`)),
      ...code.map((p) => `${p.path ?? ""}:${p.line ?? 0}: ${p.severity}: ${p.message}`),
    ],
    summary: [
      `${plural(files.length, "file")} checked against ${checkedAgainst(inputs)}: ${plural(errors, "error")}, ${plural(warnings, "warning")}${info > 0 ? `, ${info} info` : ""}`,
      ...(extras.lines ?? []),
    ],
    json: { files, ...extras.report, summary },
  };
}

export function traceCommand(args: readonly string[], io: CliIo): number {
  const options = readOptions("trace", args);
  return printResult(io, options.format, traceFiles(options, io));
}

// Ontology: actionTypes.checkTrace (REQ-052, REQ-051)
export function traceFiles(options: RootOptions, io: CliIo): CheckResult {
  const inputs = readInputs("trace", options, io);
  const files = inputs.ontologies.map(({ path, ontology }) => ({ path, problems: checkTrace(ontology, inputs.code) }));
  const code = checkTraceComments(
    inputs.ontologies.map((o) => o.ontology),
    inputs.code,
  );
  const elements = Object.fromEntries(traceElements(inputs.code));
  return resultOf(inputs, files, code, { report: { code, elements } });
}

export function coverageCommand(args: readonly string[], io: CliIo): number {
  const options = readOptions("coverage", args);
  return printResult(io, options.format, coverageFiles(options, io));
}

// Ontology: actionTypes.checkCoverage (REQ-054, REQ-051)
export function coverageFiles(options: RootOptions, io: CliIo): CheckResult {
  const inputs = readInputs("coverage", options, io);
  const { results, code } = inputs;
  const files = inputs.ontologies.map(({ path, ontology }) => ({ path, problems: results ? checkCoverageResults(ontology, results) : checkCoverage(ontology, code) }));
  if (results) {
    return resultOf(inputs, files, [], { summary: { uncheckedActionTypes: 0 } });
  }
  const unchecked = inputs.ontologies.reduce((sum, { ontology }) => sum + uncheckedActionTypes(ontology, code).length, 0);
  const line = `${plural(unchecked, "action type")} with validations not checked (no test file names ${unchecked === 1 ? "it" : "them"})`;
  return resultOf(inputs, files, [], { summary: { uncheckedActionTypes: unchecked }, lines: [line] });
}
