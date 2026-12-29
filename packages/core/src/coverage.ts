import type { ObjectOntology, OoActionType, OoValidation } from "./model";
import { traceElements, type CodeFile } from "./trace";

/**
 * Validation coverage (gate G4 of ontology-driven development): for each
 * validation of an action type, every requirement ID it realizes is named,
 * together with the action's API name, on some line of the action's tests,
 * as in `it("REQ-002 borrowItem: rejects an item on loan", ...)`. The action's
 * tests are the test files whose `Ontology:` comments name it (see trace.ts).
 * A validation with an `id` is counted by its own name, `borrowItem/onLoan`,
 * so that two validations of one requirement need a test each.
 *
 * Only names are matched, so any test framework works; whether the test is
 * right is not checked. This module does no I/O: the caller passes the files.
 */

export interface CoverageProblem {
  severity: "warning";
  /** The action type, e.g. `actionTypes.borrowItem`. */
  element: string;
  /** Index of the validation in the action type's list. */
  validation: number;
  /** The id of the validation, when it has one: then the id is counted, not the requirements. */
  id?: string;
  /** The requirement ID without a test; absent when the validation has an id or no requirements. */
  requirement?: string;
  message: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Matches `word` not preceded or followed by a letter, digit, `_`, `$` or `-`. */
function wholeWord(word: string): RegExp {
  return new RegExp(`(?<![\\w$-])${escapeRegExp(word)}(?![\\w$-])`);
}

/** Matches `borrowItem/onLoan`, but not as part of a path such as `../src/borrowItem/onLoan.json`. */
function validationName(action: OoActionType, id: string): { name: string; pattern: RegExp } {
  const name = `${action.apiName}/${id}`;
  return { name, pattern: new RegExp(`(?<![\\w$./-])${escapeRegExp(name)}(?![\\w$/-]|\\.\\w)`) };
}

function validationProblems(action: OoActionType, validation: OoValidation, index: number, lines: readonly string[]): CoverageProblem[] {
  const element = `actionTypes.${action.apiName}`;
  const label = `validations[${index}] of ${element} ("${validation.description}")`;
  if (validation.id !== undefined) {
    const { name, pattern } = validationName(action, validation.id);
    const isNamed = lines.some((line) => pattern.test(line));
    return isNamed ? [] : [{ severity: "warning", element, validation: index, id: validation.id, message: `${label} has no test that names ${name}.` }];
  }
  const requirements = validation.requirements;
  if (requirements.length === 0) {
    return [{ severity: "warning", element, validation: index, message: `${label} has no requirements, so no test can be matched to it.` }];
  }
  const actionName = wholeWord(action.apiName);
  const actionLines = lines.filter((line) => actionName.test(line));
  return requirements
    .filter((id) => !actionLines.some((line) => wholeWord(id).test(line)))
    .map((id) => ({
      severity: "warning" as const,
      element,
      validation: index,
      requirement: id,
      message: `${label} has no test that names ${id} with ${action.apiName}.`,
    }));
}

/**
 * The action types that have validations but no test file naming them, so
 * checkCoverage says nothing about them. As elements, e.g. `actionTypes.borrowItem`.
 */
// Ontology: actionTypes.checkCoverage (REQ-054)
export function uncheckedActionTypes(ontology: ObjectOntology, files: readonly CodeFile[]): string[] {
  const traces = traceElements(files);
  return ontology.actionTypes
    .filter((action) => action.validations.length > 0)
    .map((action) => `actionTypes.${action.apiName}`)
    .filter((element) => (traces.get(element)?.tests ?? []).length === 0);
}

// Ontology: actionTypes.checkCoverage (REQ-054)
export function checkCoverage(ontology: ObjectOntology, files: readonly CodeFile[]): CoverageProblem[] {
  const traces = traceElements(files);
  const textOf = new Map(files.map((file) => [file.path, file.text]));
  return ontology.actionTypes.flatMap((action) => {
    const tests = traces.get(`actionTypes.${action.apiName}`)?.tests ?? [];
    if (tests.length === 0 || action.validations.length === 0) return [];
    const lines = tests.flatMap((path) => (textOf.get(path) ?? "").split(/\r?\n/));
    return action.validations.flatMap((validation, index) => validationProblems(action, validation, index, lines));
  });
}
