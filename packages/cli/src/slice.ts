import { statSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { buildContextSummary, checkObjectOntology, sliceOntology } from "@yaggytter/object-ontology-core";
import { EXIT_OK, parse, UsageError, type CliIo } from "./args";
import { requireObjectOntologyFile, statOrThrow } from "./files";
import { checkFile, diagnosticLine } from "./validate";

/** `oont slice`: the part of an ontology that belongs to some elements, for people and agents to read. */

function isSameFile(a: string, b: string): boolean {
  // Not by the path: a link, or other letters on some file systems, name the same file.
  const [one, other] = [a, b].map((path) => statSync(path, { bigint: true, throwIfNoEntry: false }));
  return one !== undefined && other !== undefined && one.dev === other.dev && one.ino === other.ino;
}

/** The slice as `oont export summary` would write it, with what the reader must know above. */
function summaryOf(text: string, notes: readonly string[]): string {
  const { ontology } = checkObjectOntology(text);
  if (!ontology) {
    throw new Error("The slice could not be read. This is a bug in oont.");
  }
  return `${notes.map((note) => `> ${note}\n`).join("")}\n${buildContextSummary(ontology)}`;
}

// Ontology: actionTypes.sliceOntology (REQ-059, REQ-051)
export function sliceCommand(args: readonly string[], io: CliIo): number {
  const { values, positionals } = parse(args, {
    requirement: { type: "string", multiple: true },
    objects: { type: "boolean", default: false },
    format: { type: "string", default: "yaml" },
    output: { type: "string", short: "o" },
  });
  const [file, ...names] = positionals;
  if (file === undefined) {
    throw new UsageError("slice needs a file and the name of an element.");
  }
  if (values.format !== "yaml" && values.format !== "summary") {
    throw new UsageError(`Unknown format "${String(values.format)}". Use yaml or summary.`);
  }
  const absolute = resolve(io.cwd, file);
  if (statOrThrow(absolute, file).isDirectory()) {
    throw new UsageError(`${file} is a directory; slice needs one file.`);
  }
  requireObjectOntologyFile(absolute, file);
  const output = typeof values.output === "string" ? resolve(io.cwd, values.output) : undefined;
  if (output !== undefined && isSameFile(output, absolute)) {
    throw new UsageError(`-o names ${file} itself. A slice does not replace its source.`);
  }
  const checked = checkFile(absolute, io);
  const errors = checked.diagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0) {
    errors.forEach((d) => io.stderr(`${diagnosticLine(checked, d)}\n`));
    throw new UsageError(`${file} has errors, so there is no slice.`);
  }
  const result = sliceOntology(checked.parsed, { sourceName: basename(absolute), names, requirements: (values.requirement as string[] | undefined) ?? [], includeObjects: values.objects === true });
  if (!result.ok) {
    throw new UsageError(result.problem);
  }
  const text = values.format === "summary" ? summaryOf(result.text, result.notes) : result.text;
  if (output === undefined) {
    io.stdout(text);
  } else {
    writeFileSync(output, text);
  }
  return EXIT_OK;
}
