#!/usr/bin/env node
// Traceability check (gate G2 in guides/odd-workflow): every action type names
// the code that implements it and the tests that check it, and every path that
// an element lists in x-implementedBy or x-tests exists.
//
// Usage: node scripts/check-ontology-trace.mjs <file.oont.yaml>...
// Paths in the ontology are relative to the current directory (the repo root).
// Needs a built packages/core (npm run build). Exit code: 0 ok, 1 problems, 2 usage.

import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, normalize } from "node:path";
import { pathToFileURL } from "node:url";

const TRACE_FIELDS = ["x-implementedBy", "x-tests"];
const SECTIONS = ["objectTypes", "interfaces", "linkTypes", "actionTypes"];

/** Reads a trace field as a list of strings; a single string counts as one path. */
function tracePaths(value) {
  if (value === undefined) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value) && value.every((v) => typeof v === "string")) return value;
  return null;
}

function checkPath(path) {
  if (path.trim() === "") return "is empty";
  if (isAbsolute(path)) return "must be relative to the repository root";
  if (normalize(path).startsWith("..")) return "points outside the repository";
  return undefined;
}

/**
 * Returns the traceability problems of a parsed ontology, as messages.
 * `exists` decides whether a path exists; it is injected so tests need no files.
 */
export function checkTrace(ontology, exists) {
  const problems = [];
  for (const section of SECTIONS) {
    for (const element of ontology[section] ?? []) {
      const where = `${section}.${element.apiName}`;
      const extensions = element.extensions ?? {};
      for (const field of TRACE_FIELDS) {
        const paths = tracePaths(extensions[field]);
        if (paths === null) {
          problems.push(`${where}: ${field} must be a path or a list of paths`);
          continue;
        }
        if (section === "actionTypes" && paths.length === 0) {
          problems.push(`${where}: ${field} is missing`);
        }
        for (const path of paths) {
          const invalid = checkPath(path);
          if (invalid) problems.push(`${where}: ${field} "${path}" ${invalid}`);
          else if (!exists(path)) problems.push(`${where}: ${field} "${path}" does not exist`);
        }
      }
    }
  }
  return problems;
}

async function main(files) {
  if (files.length === 0) {
    console.error("usage: check-ontology-trace <file.oont.yaml>...");
    return 2;
  }
  const { default: core } = await import("../packages/core/dist/index.js");
  let problemCount = 0;
  for (const file of files) {
    if (!existsSync(file)) {
      console.error(`${file}: file not found`);
      return 2;
    }
    const { ontology } = core.parseObjectOntology(readFileSync(file, "utf8"));
    if (!ontology) {
      console.error(`${file}: not an Object Ontology`);
      return 2;
    }
    const problems = checkTrace(ontology, existsSync);
    for (const problem of problems) console.log(`${file}: ${problem}`);
    problemCount += problems.length;
  }
  console.log(`traceability: ${files.length} file(s) checked, ${problemCount} problem(s)`);
  return problemCount === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
