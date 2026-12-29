import { existsSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { analyzeImpact, buildContextSummary, checkObjectOntology, sliceOntology, type ParsedObjectOntology } from "@yaggytter/object-ontology-core";
import { EXIT_OK, parse, UsageError, type CliIo } from "./args";
import { requireObjectOntologyFile, statOrThrow } from "./files";
import { splitRange } from "./git";
import { readRange } from "./ontologyVersions";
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

interface Source {
  parsed: ParsedObjectOntology;
  name: string;
  /** What changed in the range. Without one, nothing. */
  starts: string[];
  remarks: string[];
}

const CAN_START = /^(?:objectTypes|interfaces|linkTypes|actionTypes)\./;

/** Git takes paths from the working directory. Real paths, because a link such as /tmp would look like another place. */
function fromWorkingDirectory(file: string, cwd: string): string {
  if (!isAbsolute(file)) {
    return file;
  }
  const folder = dirname(file);
  return join(relative(realpathSync(cwd), existsSync(folder) ? realpathSync(folder) : folder), basename(file));
}

/** The file at `<head>`, and what changed since the branch started. */
function readChanged(file: string, range: string, io: CliIo): Source {
  const versions = readRange("slice", range, fromWorkingDirectory(file, io.cwd), io);
  const { changed } = analyzeImpact(versions.old?.ontology, versions.new.ontology);
  const starts = changed.filter((c) => c.change !== "removed" && CAN_START.test(c.element)).map((c) => c.element);
  const others = changed.filter((c) => !starts.includes(c.element)).map((c) => (c.change === "removed" ? `${c.element} (removed)` : c.element));
  return { parsed: versions.new.parsed, name: `${basename(file)}@${splitRange("slice", range).head}`, starts, remarks: others.length > 0 ? [`Changed in ${range}, but not a start: ${others.join(", ")}.`] : [] };
}

function readSource(file: string, absolute: string, io: CliIo): Source {
  if (statOrThrow(absolute, file).isDirectory()) {
    throw new UsageError(`${file} is a directory; slice needs one file.`);
  }
  requireObjectOntologyFile(absolute, file);
  const checked = checkFile(absolute, io);
  const errors = checked.diagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0) {
    errors.forEach((d) => io.stderr(`${diagnosticLine(checked, d)}\n`));
    throw new UsageError(`${file} has errors, so there is no slice.`);
  }
  return { parsed: checked.parsed, name: basename(absolute), starts: [], remarks: [] };
}

// Ontology: actionTypes.sliceOntology (REQ-059, REQ-051)
export function sliceCommand(args: readonly string[], io: CliIo): number {
  const { values, positionals } = parse(args, {
    requirement: { type: "string", multiple: true },
    changed: { type: "string" },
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
  const output = typeof values.output === "string" ? resolve(io.cwd, values.output) : undefined;
  if (output !== undefined && isSameFile(output, absolute)) {
    throw new UsageError(`-o names ${file} itself. A slice does not replace its source.`);
  }
  const range = values.changed as string | undefined;
  const requirements = (values.requirement as string[] | undefined) ?? [];
  const source = range === undefined ? readSource(file, absolute, io) : readChanged(file, range, io);
  if (range !== undefined && names.length + requirements.length + source.starts.length === 0) {
    io.stderr(`oont: ${source.remarks[0] ?? `No element changed in ${range}, so there is no slice.`}\n`);
    return EXIT_OK;
  }
  const result = sliceOntology(source.parsed, { sourceName: source.name, names: [...names, ...source.starts], requirements, includeObjects: values.objects === true, remarks: source.remarks });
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
