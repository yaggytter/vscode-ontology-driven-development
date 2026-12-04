import type { ObjectOntology, OoSeverity } from "./model";

/**
 * Traceability check (gate G2 of ontology-driven development): every action
 * type names the code that implements it and the tests that check it, and
 * every path an element lists in `x-implementedBy` or `x-tests` exists.
 *
 * Paths are relative to a root directory chosen by the caller. This module
 * does no I/O; the caller passes `exists`, so it stays usable outside Node.
 */

export type TraceField = "x-implementedBy" | "x-tests";

export interface TraceProblem {
  /** `warning` for a missing field on an action type, `error` for a bad path. */
  severity: OoSeverity;
  /** The element, as `<section>.<apiName>`, e.g. `actionTypes.borrowItem`. */
  element: string;
  field: TraceField;
  /** The path as written, when the problem is about one path. */
  path?: string;
  message: string;
}

/** Whether a path, already normalized and relative to the root, exists. */
export type PathExists = (path: string) => boolean;

const TRACE_FIELDS: readonly TraceField[] = ["x-implementedBy", "x-tests"];
const SECTIONS = ["objectTypes", "interfaces", "linkTypes", "actionTypes"] as const;

export type NormalizedPath = { ok: true; path: string } | { ok: false; reason: string };

/** Normalizes `a/./b/../c` to `a/c` without touching the file system; rejects empty, absolute and outside paths. */
export function normalizeRelativePath(path: string): NormalizedPath {
  if (path.trim() === "") {
    return { ok: false, reason: "is empty" };
  }
  if (/^[\\/]/.test(path) || /^[A-Za-z]:/.test(path)) {
    return { ok: false, reason: "must be relative to the root" };
  }
  const segments: string[] = [];
  for (const segment of path.split(/[\\/]+/)) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) return { ok: false, reason: "points outside the root" };
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  return segments.length === 0 ? { ok: false, reason: "is the root itself" } : { ok: true, path: segments.join("/") };
}

/** A trace field as a list of paths; a single string is one path; `undefined` for anything else. */
function tracePaths(value: unknown): readonly string[] | undefined {
  if (value === undefined) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) return value as string[];
  return undefined;
}

function checkField(element: string, field: TraceField, value: unknown, required: boolean, exists: PathExists): TraceProblem[] {
  const paths = tracePaths(value);
  if (paths === undefined) {
    return [{ severity: "error", element, field, message: `${field} of ${element} must be a path or a list of paths.` }];
  }
  if (paths.length === 0) {
    return required ? [{ severity: "warning", element, field, message: `${element} has no ${field}.` }] : [];
  }
  return paths.flatMap((path): TraceProblem[] => {
    const normalized = normalizeRelativePath(path);
    const reason = !normalized.ok ? normalized.reason : exists(normalized.path) ? undefined : "does not exist";
    return reason === undefined ? [] : [{ severity: "error", element, field, path, message: `${field} of ${element}: "${path}" ${reason}.` }];
  });
}

// Ontology: actionTypes.checkTrace (REQ-052)
export function checkTrace(ontology: ObjectOntology, exists: PathExists): TraceProblem[] {
  return SECTIONS.flatMap((section) =>
    ontology[section].flatMap((element) =>
      TRACE_FIELDS.flatMap((field) =>
        checkField(`${section}.${element.apiName}`, field, element.extensions?.[field], section === "actionTypes", exists),
      ),
    ),
  );
}
