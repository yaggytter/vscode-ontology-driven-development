import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { asksForHelp, EXIT_FAILED, EXIT_OK, EXIT_USAGE, parse, plural, REPORT_OPTIONS, reportFormat, UsageError, type CliIo } from "./args";
import { commitsCommand } from "./commits";
import { displayPath, filesToCheck, readOrThrow, requireObjectOntologyFile, statOrThrow } from "./files";
import { coverageCommand, traceCommand } from "./rootChecks";
import { reviewContextCommand } from "./reviewContext";
import {
  agentActionProblem,
  agentToolsJson,
  buildContextSummary,
  casesJson,
  objectOntologyToTurtle,
  checkObjectOntology,
  sharedNamespaceInfo,
  type ObjectOntology,
  type OoDiagnostic,
  type ParsedObjectOntology,
} from "@yaggytter/object-ontology-core";

/**
 * `oont`: validate Object Ontology files and export them, outside VS Code
 * (P1 spec 6). Works on local files only — no network access, no telemetry.
 */

export type { CliIo } from "./args";

const USAGE = `Usage:
  oont validate <path>... [--format text|json] [--strict]
  oont trace    <path>... --code <path>... [--test <path>...]
                [--format text|json] [--strict]
  oont coverage <path>... [--code <path>...] [--test <path>...]
                [--results <file>...] [--format text|json] [--strict]
  oont commits  <range> --ontology <file> --code <path>... [--since <commit>]
                [--format text|json]
  oont review-context <base>..<head> --ontology <file> [--code <path>...]
                [--since <commit>] [-o <out>]
  oont export tools   <file> [--actions <name>,...] [-o <out>]
  oont export summary <file> [-o <out>]
  oont export turtle  <file> [-o <out>]
  oont export cases   <file> [--actions <name>,...] [-o <out>]
  oont [<command>] --help
  oont --version

validate  Checks *.oont.yaml, *.oont.yml and *.oont.json files. A directory is
          searched recursively, skipping node_modules and dot directories.
          Exit code 0: no errors (with --strict: no warnings either),
          1: errors (with --strict: or warnings), 2: usage or file problems.
          Info, such as a namespace that two files share, never fails.
trace     Checks the ontologies against the Ontology: comments in the code
          under --code (e.g. "// Ontology: actionTypes.borrowItem"). Every
          action type needs a comment in its code and one in a test file
          (*.test.*, *.spec.*, test/ ...); a missing one is a warning. A
          comment naming an element of no ontology is an error. Files under
          --test count as test files whatever their names are. Ontologies
          are found as validate finds them, and the exit codes are the same.
coverage  Checks that each validation's requirement IDs are named, with the
          action type's API name, on a line of the test files whose
          Ontology: comments name the action (for example a test named
          "REQ-002 borrowItem: rejects ..."). A validation with an id needs
          its own name instead, as in "borrowItem/onLoan". A missing name is
          a warning.
          With --results, reads JUnit XML files that your tests wrote and
          looks for the names in the tests that passed; each example needs one
          too, named as in export cases. It does not run the tests.
          Other options and exit codes are as for trace.
commits   Checks Git commits in <range> (e.g. origin/main..HEAD; merges are
          skipped). A commit that changes a --code path needs an Ontology:
          trailer: "none", or elements (actionTypes.x, ...) that were in
          --ontology before the commit, plus Requirements: with IDs from its
          registry. Exit code 1 for any problem, 2 for Git or usage problems.
review-context
          Writes Markdown for reviewing <base>..<head> against the ontology:
          commits and trailers, the named elements as written at <head>,
          their requirements, commits that claim Ontology: none, and the
          ontology and code diffs. No LLM is called; an agent does the review.
export    Writes the agent tool definitions, the LLM context summary or the
          Turtle (RDF) projection, exactly as the VS Code extension does.
          "cases" writes the examples as JSON that tests of your code can run:
          the data before, the input, and what to expect.
          Nothing is written when the file has errors. The tools are the action
          types that agents may call (see callers); --actions keeps only the
          named ones, in tools and cases.
`;

const defaultIo: CliIo = {
  cwd: process.cwd(),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
};

type Command = (args: readonly string[], io: CliIo) => number | Promise<number>;

const COMMANDS: ReadonlyMap<string, Command> = new Map<string, Command>([
  ["validate", validateCommand],
  ["trace", traceCommand],
  ["coverage", coverageCommand],
  ["commits", commitsCommand],
  ["review-context", reviewContextCommand],
  ["export", exportCommand],
]);

// Ontology: objectTypes.ValidationRun, actionTypes.exportOntology, actionTypes.exportReviewContext (REQ-051)
export async function main(argv: readonly string[], io: CliIo = defaultIo): Promise<number> {
  try {
    const [command, ...rest] = argv;
    const run = command === undefined ? undefined : COMMANDS.get(command);
    if (run) {
      if (asksForHelp(rest)) {
        io.stdout(USAGE);
        return EXIT_OK;
      }
      return await run(rest, io);
    }
    switch (command) {
      case "--help":
      case "-h":
        io.stdout(USAGE);
        return EXIT_OK;
      case "--version":
      case "-v":
        io.stdout(`${packageVersion()}\n`);
        return EXIT_OK;
      case undefined:
        throw new UsageError("Missing command.");
      default:
        throw new UsageError(`Unknown command "${command}".`);
    }
  } catch (error) {
    if (error instanceof UsageError) {
      io.stderr(`oont: ${error.message}\n\n${USAGE}`);
      return EXIT_USAGE;
    }
    io.stderr(`oont: ${error instanceof Error ? error.message : String(error)}\n`);
    return EXIT_USAGE;
  }
}

function packageVersion(): string {
  const manifest = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8")) as { version: string };
  return manifest.version;
}

// ---------------------------------------------------------------- validate

interface CheckedFile {
  /** As shown to the user: relative to cwd when the file is under it. */
  path: string;
  text: string;
  parsed: ParsedObjectOntology;
  diagnostics: OoDiagnostic[];
}

// Ontology: actionTypes.validateOntologies (REQ-050, REQ-051)
function validateCommand(args: readonly string[], io: CliIo): number {
  const { values, positionals } = parse(args, REPORT_OPTIONS);
  const format = reportFormat(values.format);
  const read = filesToCheck("validate", positionals, io).map((absolute) => checkFile(absolute, io));
  const shared = sharedNamespaceInfo(read);
  const checked = read.map((file) => {
    const info = shared.get(file.path);
    return info ? { ...file, diagnostics: [...file.diagnostics, info] } : file;
  });

  const errors = count(checked, "error");
  const warnings = count(checked, "warning");
  const counts = { errors, warnings, info: count(checked, "info") };
  io.stdout(format === "json" ? jsonReport(checked, counts) : textReport(checked, counts));
  const failed = errors > 0 || (values.strict === true && warnings > 0);
  return failed ? EXIT_FAILED : EXIT_OK;
}

function checkFile(absolute: string, io: CliIo): CheckedFile {
  const path = displayPath(absolute, io);
  const text = readOrThrow(absolute, path);
  const parsed = checkObjectOntology(text, { fileExists: (source) => existsSync(resolve(dirname(absolute), source)) });
  return { path, text, parsed, diagnostics: parsed.diagnostics };
}

function count(files: readonly CheckedFile[], severity: OoDiagnostic["severity"]): number {
  return files.reduce((sum, file) => sum + file.diagnostics.filter((d) => d.severity === severity).length, 0);
}

/** 1-based line and column of a source offset (P1 spec 6.3). */
function position(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: offset - lineStart + 1 };
}

function diagnosticLine(file: CheckedFile, diagnostic: OoDiagnostic): string {
  const { line, column } = position(file.text, diagnostic.range.start);
  return `${file.path}:${line}:${column}: ${diagnostic.severity}: ${diagnostic.message} [${diagnostic.code}]`;
}

interface Counts {
  errors: number;
  warnings: number;
  /** Reported only when there is some. */
  info: number;
}

function textReport(files: readonly CheckedFile[], { errors, warnings, info }: Counts): string {
  const lines = files.flatMap((file) => file.diagnostics.map((d) => diagnosticLine(file, d)));
  lines.push(`${plural(files.length, "file")} checked: ${plural(errors, "error")}, ${plural(warnings, "warning")}${info > 0 ? `, ${info} info` : ""}`);
  return `${lines.join("\n")}\n`;
}

function jsonReport(files: readonly CheckedFile[], { errors, warnings, info }: Counts): string {
  const report = {
    files: files.map((file) => ({
      path: file.path,
      diagnostics: file.diagnostics.map((d) => ({
        severity: d.severity,
        code: d.code,
        message: d.message,
        range: { start: position(file.text, d.range.start), end: position(file.text, d.range.end) },
      })),
    })),
    summary: { files: files.length, errors, warnings, ...(info > 0 ? { info } : {}) },
  };
  return `${JSON.stringify(report, null, 2)}\n`;
}

// ------------------------------------------------------------------ export

interface ExportOptions {
  actions?: string[];
}

const EXPORTERS: Record<string, (ontology: ObjectOntology, options: ExportOptions) => string | Promise<string>> = {
  tools: agentToolsJson,
  summary: (ontology) => buildContextSummary(ontology),
  turtle: (ontology) => objectOntologyToTurtle(ontology),
  cases: casesJson,
};
const EXPORT_KINDS = "tools, summary, turtle or cases";

/** What is wrong with a name in `--actions`, or undefined. */
function actionProblem(kind: string, ontology: ObjectOntology, name: string): string | undefined {
  if (kind === "tools") {
    return agentActionProblem(ontology, name);
  }
  return ontology.actionTypes.some((a) => a.apiName === name) ? undefined : `The ontology has no action type "${name}".`;
}

function reportMissingExamples(ontology: ObjectOntology, actions: readonly string[] | undefined, io: CliIo): void {
  const chosen = ontology.actionTypes.filter((a) => actions?.includes(a.apiName) ?? true);
  if (chosen.every((a) => (a.examples ?? []).length === 0)) {
    io.stderr("oont: The action types have no examples, so there are no cases.\n");
  }
}

/** The names in `--actions a,b` (which may be repeated); undefined without the option. */
function actionNames(kind: string, values: readonly string[] | undefined): string[] | undefined {
  if (values === undefined) return undefined;
  if (kind !== "tools" && kind !== "cases") {
    throw new UsageError("--actions works only with export tools and export cases.");
  }
  const names = values.flatMap((value) => value.split(",")).map((name) => name.trim());
  if (names.includes("")) {
    throw new UsageError("--actions needs names separated by commas.");
  }
  return names;
}

// Ontology: actionTypes.exportOntology, actionTypes.exportCases (REQ-040, REQ-041, REQ-042, REQ-043, REQ-046, REQ-051, REQ-009)
async function exportCommand(args: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parse(args, {
    output: { type: "string", short: "o" },
    actions: { type: "string", multiple: true },
  });
  const [kind, file, ...extra] = positionals;
  if (kind === undefined || !(kind in EXPORTERS)) {
    throw new UsageError(kind === undefined ? `export needs a kind: ${EXPORT_KINDS}.` : `Unknown export "${kind}". Use ${EXPORT_KINDS}.`);
  }
  if (file === undefined || extra.length > 0) {
    throw new UsageError("export needs exactly one file.");
  }
  const actions = actionNames(kind, values.actions as string[] | undefined);
  const absolute = resolve(io.cwd, file);
  if (statOrThrow(absolute, file).isDirectory()) {
    throw new UsageError(`${file} is a directory; export needs one file.`);
  }
  requireObjectOntologyFile(absolute, file);
  const checked = checkFile(absolute, io);
  for (const diagnostic of checked.diagnostics) {
    io.stderr(`${diagnosticLine(checked, diagnostic)}\n`);
  }
  const { parsed } = checked;
  if (!parsed.ontology || checked.diagnostics.some((d) => d.severity === "error")) {
    return EXIT_FAILED;
  }
  const { ontology } = parsed;
  const problem = actions?.map((name) => actionProblem(kind, ontology, name)).find((p) => p !== undefined);
  if (problem !== undefined) {
    throw new UsageError(problem);
  }
  if (kind === "cases") {
    reportMissingExamples(ontology, actions, io);
  }
  const output = await EXPORTERS[kind](ontology, { actions });
  if (typeof values.output === "string") {
    writeFileSync(resolve(io.cwd, values.output), output);
  } else {
    io.stdout(output);
  }
  return EXIT_OK;
}
