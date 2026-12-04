import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  checkCoverage,
  checkTrace,
  normalizeRelativePath,
  parseObjectOntology,
  type ObjectOntology,
  type OoSeverity,
} from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, plural, REPORT_OPTIONS, reportFormat, UsageError, type CliIo } from "./args";
import { displayPath, filesToCheck, readOrThrow, resolveRoot, walk } from "./files";

/**
 * `oont trace` and `oont coverage`: checks of an ontology against the files
 * under a root directory. Both read files only; nothing goes over the network.
 */

interface RootProblem {
  severity: OoSeverity;
  message: string;
}

interface CheckedFile {
  path: string;
  problems: RootProblem[];
}

type RootCheck = (ontology: ObjectOntology, root: string) => RootProblem[];

function runRootCheck(command: string, args: readonly string[], io: CliIo, check: RootCheck): number {
  const { values, positionals } = parse(args, { ...REPORT_OPTIONS, root: { type: "string" } });
  const format = reportFormat(values.format);
  const root = resolveRoot(values.root as string | undefined, io);
  const checked = filesToCheck(command, positionals, io).map((absolute): CheckedFile => {
    const path = displayPath(absolute, io);
    const { ontology, document } = parseObjectOntology(readOrThrow(absolute, path));
    // Ontology: actionTypes.checkTrace, actionTypes.checkCoverage (REQ-051): a file that is not valid YAML or JSON is refused, not checked in part.
    if (!ontology || document.errors.length > 0) {
      throw new UsageError(`${path} cannot be read as an Object Ontology; run oont validate for details.`);
    }
    return { path, problems: check(ontology, root) };
  });

  const count = (severity: OoSeverity): number => checked.reduce((sum, file) => sum + file.problems.filter((p) => p.severity === severity).length, 0);
  const errors = count("error");
  const warnings = count("warning");
  io.stdout(format === "json" ? jsonReport(checked, errors, warnings) : textReport(checked, errors, warnings));
  const failed = errors > 0 || (values.strict === true && warnings > 0);
  return failed ? EXIT_FAILED : EXIT_OK;
}

function textReport(files: readonly CheckedFile[], errors: number, warnings: number): string {
  const lines = files.flatMap((file) => file.problems.map((p) => `${file.path}: ${p.severity}: ${p.message}`));
  lines.push(`${plural(files.length, "file")} checked: ${plural(errors, "error")}, ${plural(warnings, "warning")}`);
  return `${lines.join("\n")}\n`;
}

function jsonReport(files: readonly CheckedFile[], errors: number, warnings: number): string {
  return `${JSON.stringify({ files, summary: { files: files.length, errors, warnings } }, null, 2)}\n`;
}

// Ontology: actionTypes.checkTrace (REQ-052, REQ-051)
export function traceCommand(args: readonly string[], io: CliIo): number {
  return runRootCheck("trace", args, io, (ontology, root) => checkTrace(ontology, (path) => existsSync(join(root, path))));
}

/** The texts of the files at x-tests paths under `root`, directories searched; `undefined` if a path is invalid or missing. */
function testTexts(root: string, paths: readonly string[]): string[] | undefined {
  const files: string[] = [];
  for (const path of paths) {
    const normalized = normalizeRelativePath(path);
    if (!normalized.ok) return undefined;
    const absolute = join(root, normalized.path);
    if (!existsSync(absolute)) return undefined;
    files.push(...(statSync(absolute).isDirectory() ? walk(absolute, () => true) : [absolute]));
  }
  return files.map((file) => readFileSync(file, "utf8"));
}

// Ontology: actionTypes.checkCoverage (REQ-054, REQ-051)
export function coverageCommand(args: readonly string[], io: CliIo): number {
  return runRootCheck("coverage", args, io, (ontology, root) => checkCoverage(ontology, (paths) => testTexts(root, paths)));
}
