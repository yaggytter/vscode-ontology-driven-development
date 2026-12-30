import { dirname, resolve } from "node:path";
import { askQuestion, parseQuestions, type NewAnswer, type QuestionFile, type QuestionResult, type QuestionStatus } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, plural, reportFormat, UsageError, type CliIo } from "./args";
import { displayPath, readOrThrow, requireObjectOntologyFile, statOrThrow } from "./files";
import { actionFingerprints } from "./fingerprint";
import { printResult, type CheckResult } from "./report";
import { checkFile, diagnosticLine, type CheckedFile } from "./validate";

/** `oont questions`: asks the questions of a file and compares with the confirmed answers. It never writes to the file. */

/** The questions of one file, with the ontology that they are about. */
interface Asked {
  path: string;
  /** The ontology file as a command of the user names it. */
  ontologyPath: string;
  checked: CheckedFile;
  /** Undefined when the ontology has errors. */
  results?: QuestionResult[];
}

function readQuestions(absolute: string, shown: string): QuestionFile {
  if (statOrThrow(absolute, shown).isDirectory()) {
    throw new UsageError(`${shown} is a directory; questions needs files.`);
  }
  const parsed = parseQuestions(readOrThrow(absolute, shown));
  if (!parsed.ok) {
    throw new UsageError(`${shown} cannot be used:\n${parsed.problems.map((p) => `  ${p}`).join("\n")}`);
  }
  return parsed.file;
}

function askFile(path: string, io: CliIo, current: string): Asked {
  const absolute = resolve(io.cwd, path);
  const { ontology: file, questions } = readQuestions(absolute, path);
  const target = resolve(dirname(absolute), file);
  const shown = displayPath(target, io);
  if (statOrThrow(target, shown).isDirectory()) {
    throw new UsageError(`${shown} is a directory; the ontology of ${path} must be one file.`);
  }
  requireObjectOntologyFile(target, shown);
  const checked = checkFile(target, io);
  const ontologyPath = displayPath(target, { ...io, cwd: current });
  const { ontology, document } = checked.parsed;
  if (!ontology || document.errors.length > 0) {
    throw new UsageError(`${shown} could not be read as an Object Ontology. Run oont validate on it for details.`);
  }
  if (checked.diagnostics.some((d) => d.severity === "error")) {
    return { path, ontologyPath, checked };
  }
  const fingerprints = actionFingerprints(ontology);
  return { path, ontologyPath, checked, results: questions.map((question) => askQuestion(ontology, question, fingerprints)) };
}

const line = (word: string, text: string): string => `  ${word.padEnd(8)}  ${text}`;

function foundLine(word: string, { name, because, renamedFrom }: NewAnswer): string {
  return line(word, [name, ...because, ...(renamedFrom === undefined ? [] : [`renamed from ${renamedFrom}`])].join("  "));
}

function reviewedLines(entries: ReadonlyArray<{ name: string; fingerprint?: string }>): string[] {
  return entries.map(({ name, fingerprint = "" }) => `      ${name}: { fingerprint: "${fingerprint}", on: <date> }`);
}

const expectLine = (answer: readonly string[]): string => `    expect: [${answer.join(", ")}]`;

/** What to write into the file once a person has looked. Nothing writes it for them. */
function correction(result: QuestionResult): string[] {
  const { confirmedAs, answer, gone } = result;
  if (confirmedAs === undefined) {
    const isAction = result.find === "actionTypes" && answer.length > 0;
    return ["  After a person has checked the answer, write:", expectLine(answer), ...(isAction ? ["  or, to notice also when their content changes, under reviewed:", ...reviewedLines(result.new)] : [])];
  }
  if (confirmedAs === "expect") {
    return ["  After a person has checked them, write:", expectLine(answer)];
  }
  if (answer.length === 0) {
    return ["  After a person has checked them, write:", "    reviewed: {}"];
  }
  const entries = [...result.new, ...result.changed].sort((a, b) => (a.name < b.name ? -1 : 1));
  return [
    ...(entries.length > 0 ? ["  After a person has checked them, write under reviewed:", ...reviewedLines(entries)] : []),
    ...(gone.length > 0 ? [`  After a person has checked them, delete under reviewed: ${gone.join(", ")}`] : []),
  ];
}

function questionLines(result: QuestionResult, ontologyPath: string): string[] {
  if (result.status === "cannotAsk") {
    return result.problems.map((problem) => `  cannot ask: ${problem}`);
  }
  const lines = [
    ...(result.status === "noAnswer" ? ["  no answer yet"] : []),
    ...result.new.map((found) => foundLine(result.status === "noAnswer" ? "found" : "new", found)),
    ...result.gone.map((name) => line("gone", name)),
    ...result.changed.map(({ name, on, reason }) =>
      line("changed", `${name}  ${reason === "content" ? `differs from what was reviewed${on === undefined ? "" : ` on ${on}`}` : "was reviewed with another version of oont, which made fingerprints in another way"}`),
    ),
    ...correction(result),
  ];
  return result.changed.some((c) => c.reason === "content") ? [...lines, `  To see what changed: oont impact <base>..<head> --ontology ${ontologyPath}`] : lines;
}

const TOTALS: ReadonlyArray<[QuestionStatus, string]> = [["same", "unchanged"], ["different", "different"], ["cannotAsk", "cannot be asked"], ["noAnswer", "without an answer"]];

/** What `oont` did not read may be missing from the answers. It does not fail: `oont validate --strict` is there for that. */
function unknownFields(checked: CheckedFile): string[] {
  return checked.diagnostics.filter((d) => d.code === "field-unknown").map((d) => diagnosticLine(checked, d));
}

function unknownFieldLines(checked: CheckedFile, prefix: string): string[] {
  const lines = unknownFields(checked);
  return lines.length === 0 ? [] : [`${prefix}the answers may miss something, because ${checked.path} has fields that oont does not know:`, ...lines.map((text) => `  ${text}`), ""];
}

function textOf({ path, ontologyPath, checked, results }: Asked, isOnly: boolean): string[] {
  const prefix = isOnly ? "" : `${path}: `;
  if (!results) {
    const errors = checked.diagnostics.filter((d) => d.severity === "error").map((d) => `  ${diagnosticLine(checked, d)}`);
    return [`${prefix}the questions were not asked, because ${checked.path} has errors:`, ...errors, ""];
  }
  return [...unknownFieldLines(checked, prefix), ...results.filter((r) => r.status !== "same").flatMap((r) => [`${prefix}${r.name}: ${r.ask}`, ...questionLines(r, ontologyPath), ""])];
}

/** Paths start at `io.cwd`. `current` is where the user is, for the command that it shows. */
// Ontology: actionTypes.askQuestions (REQ-090, REQ-051)
export function askFiles(paths: readonly string[], io: CliIo, current = io.cwd): CheckResult {
  const asked = paths.map((path) => askFile(path, io, current));
  const results = asked.flatMap((a) => a.results ?? []);
  const counts = new Map(TOTALS.map(([status]) => [status, results.filter((r) => r.status === status).length]));
  const notAsked = asked.filter((a) => !a.results).length;
  const totals = TOTALS.flatMap(([status, text]) => ((counts.get(status) ?? 0) > 0 || status === "same" ? [`${counts.get(status) ?? 0} ${text}`] : []));
  return {
    exitCode: notAsked > 0 || results.some((r) => r.status !== "same") ? EXIT_FAILED : EXIT_OK,
    problems: asked.flatMap((a) => textOf(a, asked.length === 1)),
    summary: [`${plural(results.length, "question")}: ${totals.join(", ")}${notAsked > 0 ? `; ${plural(notAsked, "file")} not asked` : ""}`],
    json: {
      files: asked.map(({ path, checked, results: found }) => ({
        path,
        ontology: checked.path,
        warnings: unknownFields(checked),
        ...(found ? { questions: found } : { errors: checked.diagnostics.filter((d) => d.severity === "error").map((d) => diagnosticLine(checked, d)) }),
      })),
      summary: { questions: results.length, ...Object.fromEntries(counts), filesNotAsked: notAsked },
    },
  };
}

export function questionsCommand(args: readonly string[], io: CliIo): number {
  const { values, positionals } = parse(args, { format: { type: "string", default: "text" } });
  const format = reportFormat(values.format);
  if (positionals.length === 0) {
    throw new UsageError("questions needs at least one file with questions.");
  }
  return printResult(io, format, askFiles(positionals, io));
}
