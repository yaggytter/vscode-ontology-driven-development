import type { ObjectOntology, OoSeverity } from "./model";

/**
 * Traceability check (gate G2 of ontology-driven development). The ontology
 * holds no code paths; the code points back at the ontology with comments
 * such as `// Ontology: actionTypes.borrowItem (REQ-001)`. A comment in a
 * test file traces an element to its tests; any other comment, to its
 * implementation. Every action type needs both, and every element a comment
 * names must exist.
 *
 * This module does no I/O; the caller passes the files' paths and texts.
 */

/** A file under the code paths. `path` uses `/` and is what reports show. */
export interface CodeFile {
  path: string;
  text: string;
  /** Whether it is a test file; when absent, `isTestPath(path)` decides. */
  isTest?: boolean;
}

/** One `Ontology:` comment: the elements it names, as `<section>.<apiName>`. */
export interface OntologyComment {
  path: string;
  /** 1-based. */
  line: number;
  elements: string[];
}

/** Where an element is implemented and tested, as sorted file paths. */
export interface ElementTrace {
  implementedBy: string[];
  tests: string[];
}

export type TraceProblemKind = "noImplementation" | "noTests" | "unknownElement" | "ignoredComment";

export interface TraceProblem {
  /** `warning` for an action type without code or tests, `error` for a comment naming an unknown element, `info` for a comment that does not count. */
  severity: OoSeverity;
  kind: TraceProblemKind;
  /** The element, as `<section>.<apiName>`, e.g. `actionTypes.borrowItem`. */
  element: string;
  /** The file and line of the comment, for `unknownElement` and `ignoredComment`. */
  path?: string;
  line?: number;
  message: string;
}

const SECTIONS = ["objectTypes", "interfaces", "linkTypes", "actionTypes"] as const;

/** A line whose first non-blank text is a comment marker followed by `Ontology:`. */
const COMMENT_PATTERN = /^\s*(?:\/\/+|#+|\/\*+|\*+|--+|<!--|;+)\s*Ontology:(.*)$/;
const COMMENT_NAME = "Ontology:";
/** The comment marker right before `Ontology:`. */
const MARKER_AT_END = /(?:\/\/+|#+|\/\*+|--+|<!--|;+)$/;
/** How far back the marker is looked for, so that a minified line stays cheap. */
const MARKER_LOOKBACK = 40;
const ELEMENT_PATTERN = /\b(objectTypes|interfaces|linkTypes|actionTypes)\.([A-Za-z][A-Za-z0-9_]*)/g;
const TEST_DIRECTORIES = new Set(["test", "tests", "__tests__", "spec"]);
const TEST_FILE_PATTERNS: readonly RegExp[] = [/\.(?:test|spec)\.[^.]+$/, /_test\.[^.]+$/, /^test_/, /Tests?\.[^.]+$/];

/** Whether a path names a test file: in a test directory, or named like one. */
export function isTestPath(path: string): boolean {
  const segments = path.split(/[\\/]+/);
  const name = segments[segments.length - 1] ?? "";
  return segments.slice(0, -1).some((segment) => TEST_DIRECTORIES.has(segment)) || TEST_FILE_PATTERNS.some((pattern) => pattern.test(name));
}

/** The `Ontology:` comments of a file, with the elements each one names. */
export function ontologyComments(file: CodeFile): OntologyComment[] {
  return file.text.split(/\r?\n/).flatMap((text, index): OntologyComment[] => {
    const match = COMMENT_PATTERN.exec(text);
    if (!match) return [];
    const elements = [...new Set(Array.from(match[1].matchAll(ELEMENT_PATTERN), (m) => `${m[1]}.${m[2]}`))];
    return elements.length === 0 ? [] : [{ path: file.path, line: index + 1, elements }];
  });
}

/** The implementation and test files that name each element, keyed by element. */
export function traceElements(files: readonly CodeFile[]): Map<string, ElementTrace> {
  const sets = new Map<string, { implementedBy: Set<string>; tests: Set<string> }>();
  for (const file of files) {
    const side = (file.isTest ?? isTestPath(file.path)) ? "tests" : "implementedBy";
    for (const comment of ontologyComments(file)) {
      for (const element of comment.elements) {
        const entry = sets.get(element) ?? { implementedBy: new Set<string>(), tests: new Set<string>() };
        entry[side].add(file.path);
        sets.set(element, entry);
      }
    }
  }
  const sorted = [...sets.entries()].sort(([a], [b]) => a.localeCompare(b));
  return new Map(sorted.map(([element, entry]) => [element, { implementedBy: [...entry.implementedBy].sort(), tests: [...entry.tests].sort() }]));
}

function elementsOf(ontology: ObjectOntology): string[] {
  return SECTIONS.flatMap((section) => ontology[section].map((element) => `${section}.${element.apiName}`));
}

/** Warnings for each action type that no implementation comment, or no test comment, names. */
// Ontology: actionTypes.checkTrace (REQ-052)
export function checkTrace(ontology: ObjectOntology, files: readonly CodeFile[]): TraceProblem[] {
  const traces = traceElements(files);
  return ontology.actionTypes.flatMap((action): TraceProblem[] => {
    const element = `actionTypes.${action.apiName}`;
    const trace = traces.get(element);
    const problems: TraceProblem[] = [];
    if (!trace || trace.implementedBy.length === 0) {
      problems.push({ severity: "warning", kind: "noImplementation", element, message: `${element} has no implementation: no code has an Ontology: comment that names it.` });
    }
    if (!trace || trace.tests.length === 0) {
      problems.push({ severity: "warning", kind: "noTests", element, message: `${element} has no tests: no test file has an Ontology: comment that names it.` });
    }
    return problems;
  });
}

/** Info for each comment that names an element but does not start its line, so that it traces nothing. */
// Ontology: actionTypes.checkTrace (REQ-052)
function ignoredComments(file: CodeFile): TraceProblem[] {
  return file.text.split(/\r?\n/).flatMap((text, index): TraceProblem[] => {
    const at = text.indexOf(COMMENT_NAME);
    if (at < 0 || COMMENT_PATTERN.test(text)) return [];
    const before = text.slice(0, at).trimEnd();
    // A quote before it means that the comment is an example in a string.
    const isComment = !/["'`]/.test(before) && MARKER_AT_END.test(before.slice(-MARKER_LOOKBACK));
    const element = isComment ? text.slice(at + COMMENT_NAME.length).match(ELEMENT_PATTERN)?.[0] : undefined;
    if (element === undefined) return [];
    const message = "This Ontology: comment is ignored. Put it at the start of its own line.";
    return [{ severity: "info", kind: "ignoredComment", element, path: file.path, line: index + 1, message }];
  });
}

/** Errors for each comment that names an element found in none of the ontologies, and info for the comments that do not count. */
export function checkTraceComments(ontologies: readonly ObjectOntology[], files: readonly CodeFile[]): TraceProblem[] {
  const known = new Set(ontologies.flatMap(elementsOf));
  const ignored = files.flatMap(ignoredComments);
  const unknown = files.flatMap((file) =>
    ontologyComments(file).flatMap((comment) =>
      comment.elements
        .filter((element) => !known.has(element))
        .map((element): TraceProblem => ({
          severity: "error",
          kind: "unknownElement",
          element,
          path: comment.path,
          line: comment.line,
          message: `${element} is not in the ontology.`,
        })),
    ),
  );
  return [...unknown, ...ignored];
}
