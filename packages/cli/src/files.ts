import { readFileSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { detectObjectOntology, OBJECT_ONTOLOGY_FILE_PATTERN } from "@yaggytter/object-ontology-core";
import { UsageError, type CliIo } from "./args";

/** Finding and reading the files the `oont` commands work on. */

/** The Object Ontology files named or found under the positional paths (exit code 2 when there are none). */
export function filesToCheck(command: string, positionals: readonly string[], io: CliIo): string[] {
  if (positionals.length === 0) {
    throw new UsageError(`${command} needs at least one file or directory.`);
  }
  const files = positionals.flatMap((path) => collectFiles(path, io));
  if (files.length === 0) {
    throw new UsageError(`No Object Ontology files (*.oont.yaml, *.oont.yml, *.oont.json) found in ${positionals.join(", ")}.`);
  }
  return files;
}

/** Files named on the command line are checked as given; directories are searched. */
function collectFiles(path: string, io: CliIo): string[] {
  const absolute = resolve(io.cwd, path);
  const stats = statOrThrow(absolute, path);
  if (stats.isDirectory()) {
    return walk(absolute, (name) => OBJECT_ONTOLOGY_FILE_PATTERN.test(name));
  }
  requireObjectOntologyFile(absolute, path);
  return [absolute];
}

/** Exit code 2 for a file that is neither named *.oont.* nor starts with objectOntology (P1 spec 6.4). */
export function requireObjectOntologyFile(absolute: string, shown: string): void {
  const text = readOrThrow(absolute, shown);
  if (detectObjectOntology(absolute, absolute.endsWith(".json") ? "json" : "yaml", text) === undefined) {
    throw new UsageError(`${shown} is not an Object Ontology file (expected *.oont.yaml|yml|json or a first key objectOntology).`);
  }
}

/** Files under `directory` whose names pass `accept`, sorted, skipping node_modules and dot directories. */
export function walk(directory: string, accept: (name: string) => boolean): string[] {
  const out: string[] = [];
  const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && !entry.name.startsWith(".")) {
        out.push(...walk(path, accept));
      }
    } else if (entry.isFile() && accept(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

export function statOrThrow(absolute: string, shown: string) {
  try {
    return statSync(absolute);
  } catch {
    throw new UsageError(`Cannot read ${shown}: no such file or directory.`);
  }
}

export function readOrThrow(absolute: string, shown: string): string {
  try {
    return readFileSync(absolute, "utf8");
  } catch (error) {
    throw new UsageError(`Cannot read ${shown}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function displayPath(absolute: string, io: CliIo): string {
  const fromCwd = relative(io.cwd, absolute);
  return fromCwd && !fromCwd.startsWith("..") && !isAbsolute(fromCwd) ? fromCwd : absolute;
}

/** The directory that paths in x- fields are relative to: --root, or the current directory. */
export function resolveRoot(root: string | undefined, io: CliIo): string {
  if (root === undefined) {
    return io.cwd;
  }
  const absolute = resolve(io.cwd, root);
  if (!statOrThrow(absolute, root).isDirectory()) {
    throw new UsageError(`--root ${root} is not a directory.`);
  }
  return absolute;
}
