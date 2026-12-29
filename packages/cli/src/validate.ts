import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { checkObjectOntology, sharedNamespaceInfo, type OoDiagnostic, type ParsedObjectOntology } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, plural, REPORT_OPTIONS, reportFormat, type CliIo } from "./args";
import { displayPath, filesToCheck, readOrThrow } from "./files";
import { printResult, type CheckResult } from "./report";

/** `oont validate`: the diagnostics of Object Ontology files. */

export interface CheckedFile {
  /** As shown to the user: relative to cwd when the file is under it. */
  path: string;
  text: string;
  lineStarts: number[];
  parsed: ParsedObjectOntology;
  diagnostics: OoDiagnostic[];
}

// Ontology: actionTypes.validateOntologies (REQ-050, REQ-051)
export function validateCommand(args: readonly string[], io: CliIo): number {
  const { values, positionals } = parse(args, REPORT_OPTIONS);
  const format = reportFormat(values.format);
  return printResult(io, format, validateFiles(positionals, values.strict === true, io));
}

export function validateFiles(paths: readonly string[], strict: boolean, io: CliIo): CheckResult {
  const read = filesToCheck("validate", paths, io).map((absolute) => checkFile(absolute, io));
  const shared = sharedNamespaceInfo(read);
  const checked = read.map((file) => {
    const info = shared.get(file.path);
    return info ? { ...file, diagnostics: [...file.diagnostics, info] } : file;
  });
  const [errors, warnings, info] = (["error", "warning", "info"] as const).map((severity) => count(checked, severity));
  return {
    exitCode: errors > 0 || (strict && warnings > 0) ? EXIT_FAILED : EXIT_OK,
    problems: checked.flatMap((file) => file.diagnostics.map((d) => diagnosticLine(file, d))),
    summary: [`${plural(checked.length, "file")} checked: ${plural(errors, "error")}, ${plural(warnings, "warning")}${info > 0 ? `, ${info} info` : ""}`],
    json: {
      files: checked.map(fileReport),
      summary: { files: checked.length, errors, warnings, ...(info > 0 ? { info } : {}) },
    },
  };
}

export function checkFile(absolute: string, io: CliIo): CheckedFile {
  const path = displayPath(absolute, io);
  const text = readOrThrow(absolute, path);
  const parsed = checkObjectOntology(text, { fileExists: (source) => existsSync(resolve(dirname(absolute), source)) });
  return { path, text, lineStarts: lineStartsOf(text), parsed, diagnostics: parsed.diagnostics };
}

function count(files: readonly CheckedFile[], severity: OoDiagnostic["severity"]): number {
  return files.reduce((sum, file) => sum + file.diagnostics.filter((d) => d.severity === severity).length, 0);
}

/** Where each line starts. Made once for a file, because a large one can have thousands of diagnostics. */
function lineStartsOf(text: string): number[] {
  const starts = [0];
  for (let end = text.indexOf("\n"); end !== -1; end = text.indexOf("\n", end + 1)) {
    starts.push(end + 1);
  }
  return starts;
}

/** 1-based line and column of a source offset (P1 spec 6.3). */
function position({ lineStarts }: CheckedFile, offset: number): { line: number; column: number } {
  let low = 0;
  let high = lineStarts.length;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    [low, high] = lineStarts[middle] <= offset ? [middle, high] : [low, middle];
  }
  return { line: low + 1, column: offset - lineStarts[low] + 1 };
}

export function diagnosticLine(file: CheckedFile, diagnostic: OoDiagnostic): string {
  const { line, column } = position(file, diagnostic.range.start);
  return `${file.path}:${line}:${column}: ${diagnostic.severity}: ${diagnostic.message} [${diagnostic.code}]`;
}

function fileReport(file: CheckedFile): object {
  return {
    path: file.path,
    diagnostics: file.diagnostics.map((d) => ({
      severity: d.severity,
      code: d.code,
      message: d.message,
      range: { start: position(file, d.range.start), end: position(file, d.range.end) },
    })),
  };
}
