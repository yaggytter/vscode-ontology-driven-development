import { readFileSync } from "node:fs";
import { basename, isAbsolute, relative, resolve } from "node:path";
import {
  checkCoverage,
  checkTrace,
  checkTraceComments,
  isTestPath,
  OBJECT_ONTOLOGY_FILE_PATTERN,
  parseObjectOntology,
  traceElements,
  uncheckedActionTypes,
  type CodeFile,
  type ObjectOntology,
  type OoSeverity,
} from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, plural, REPORT_OPTIONS, reportFormat, UsageError, type CliIo } from "./args";
import { displayPath, filesToCheck, readOrThrow, statOrThrow, walk } from "./files";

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

interface Inputs {
  format: "text" | "json";
  strict: boolean;
  ontologies: { path: string; ontology: ObjectOntology }[];
  code: CodeFile[];
}

function readInputs(command: string, args: readonly string[], io: CliIo): Inputs {
  const { values, positionals } = parse(args, { ...REPORT_OPTIONS, code: { type: "string", multiple: true } });
  const format = reportFormat(values.format);
  const codePaths = (values.code as string[] | undefined) ?? [];
  // Ontology: actionTypes.checkTrace, actionTypes.checkCoverage (REQ-051): no --code, or a missing path, ends with exit code 2.
  if (codePaths.length === 0) {
    throw new UsageError(`${command} needs at least one --code <path>.`);
  }
  const ontologies = filesToCheck(command, positionals, io).map((absolute) => {
    const path = displayPath(absolute, io);
    const { ontology, document } = parseObjectOntology(readOrThrow(absolute, path));
    // Ontology: actionTypes.checkTrace, actionTypes.checkCoverage (REQ-051): a file that is not valid YAML or JSON is refused, not checked in part.
    if (!ontology || document.errors.length > 0) {
      throw new UsageError(`${path} cannot be read as an Object Ontology; run oont validate for details.`);
    }
    return { path, ontology };
  });
  return { format, strict: values.strict === true, ontologies, code: readCode(codePaths, io) };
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

/** Text files under the --code paths, once each, skipping Object Ontology files and files with NUL bytes. */
function readCode(codePaths: readonly string[], io: CliIo): CodeFile[] {
  const found = codePaths.flatMap((path): FoundFile[] => {
    const absolute = resolve(io.cwd, path);
    const files = statOrThrow(absolute, path).isDirectory() ? walk(absolute, () => true) : [absolute];
    return files
      .filter((file) => !OBJECT_ONTOLOGY_FILE_PATTERN.test(basename(file)))
      .map((file) => ({ absolute: file, judgedBy: insideOf(io.cwd, file) ?? insideOf(absolute, file) ?? basename(file) }));
  });
  const unique = [...new Map(found.map((file) => [file.absolute, file])).values()];
  return unique.flatMap(({ absolute, judgedBy }): CodeFile[] => {
    const text = readFileSync(absolute, "utf8");
    return text.includes("\0") ? [] : [{ path: displayPath(absolute, io).split("\\").join("/"), text, isTest: isTestPath(judgedBy) }];
  });
}

function count(problems: readonly Problem[], severity: OoSeverity): number {
  return problems.filter((p) => p.severity === severity).length;
}

interface Extras {
  /** More top-level fields of the json report. */
  report?: Record<string, unknown>;
  /** More fields of the json summary. */
  summary?: Record<string, number>;
  /** More lines after the summary line of the text report. */
  lines?: readonly string[];
}

function finish(io: CliIo, inputs: Inputs, files: readonly CheckedFile[], code: readonly CodeProblem[], extras: Extras): number {
  const all = [...files.flatMap((f) => f.problems), ...code];
  const errors = count(all, "error");
  const warnings = count(all, "warning");
  const info = count(all, "info");
  if (inputs.format === "json") {
    const summary = { files: files.length, codeFiles: inputs.code.length, errors, warnings, ...(info > 0 ? { info } : {}), ...extras.summary };
    io.stdout(`${JSON.stringify({ files, ...extras.report, summary }, null, 2)}\n`);
  } else {
    const lines = [
      ...files.flatMap((file) => file.problems.map((p) => `${file.path}: ${p.severity}: ${p.message}`)),
      ...code.map((p) => `${p.path ?? ""}:${p.line ?? 0}: ${p.severity}: ${p.message}`),
      `${plural(files.length, "file")} checked against ${plural(inputs.code.length, "code file")}: ${plural(errors, "error")}, ${plural(warnings, "warning")}${info > 0 ? `, ${info} info` : ""}`,
      ...(extras.lines ?? []),
    ];
    io.stdout(`${lines.join("\n")}\n`);
  }
  return errors > 0 || (inputs.strict && warnings > 0) ? EXIT_FAILED : EXIT_OK;
}

// Ontology: actionTypes.checkTrace (REQ-052, REQ-051)
export function traceCommand(args: readonly string[], io: CliIo): number {
  const inputs = readInputs("trace", args, io);
  const files = inputs.ontologies.map(({ path, ontology }) => ({ path, problems: checkTrace(ontology, inputs.code) }));
  const code = checkTraceComments(
    inputs.ontologies.map((o) => o.ontology),
    inputs.code,
  );
  const elements = Object.fromEntries(traceElements(inputs.code));
  return finish(io, inputs, files, code, { report: { code, elements } });
}

// Ontology: actionTypes.checkCoverage (REQ-054, REQ-051)
export function coverageCommand(args: readonly string[], io: CliIo): number {
  const inputs = readInputs("coverage", args, io);
  const files = inputs.ontologies.map(({ path, ontology }) => ({ path, problems: checkCoverage(ontology, inputs.code) }));
  const unchecked = inputs.ontologies.reduce((sum, { ontology }) => sum + uncheckedActionTypes(ontology, inputs.code).length, 0);
  const line = `${plural(unchecked, "action type")} with validations not checked (no test file names ${unchecked === 1 ? "it" : "them"})`;
  return finish(io, inputs, files, [], { summary: { uncheckedActionTypes: unchecked }, lines: [line] });
}
