import type { ObjectOntology, OoActionType, OoValidation } from "./model";

/**
 * Validation coverage (gate G4 of ontology-driven development): for each
 * validation of an action type, every requirement ID it realizes is named,
 * together with the action's API name, on some line of the action's tests,
 * as in `it("REQ-002 borrowItem: rejects an item on loan", ...)`.
 *
 * Only names are matched, so any test framework works; whether the test is
 * right is not checked. This module does no I/O: the caller reads the files.
 */

export interface CoverageProblem {
  severity: "warning";
  /** The action type, e.g. `actionTypes.borrowItem`. */
  element: string;
  /** Index of the validation in the action type's list. */
  validation: number;
  /** The requirement ID without a test; absent when the validation has no requirements. */
  requirement?: string;
  message: string;
}

/**
 * The texts of the files at the given x-tests paths (directories expanded by
 * the caller), or `undefined` when they cannot be read; such actions are
 * skipped, because `oont trace` reports missing paths.
 */
export type TestTexts = (paths: readonly string[]) => readonly string[] | undefined;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Matches `word` not preceded or followed by a letter, digit, `_`, `$` or `-`. */
function wholeWord(word: string): RegExp {
  return new RegExp(`(?<![\\w$-])${escapeRegExp(word)}(?![\\w$-])`);
}

function testPaths(action: OoActionType): string[] {
  const value = action.extensions?.["x-tests"];
  if (typeof value === "string") return [value];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function validationProblems(action: OoActionType, validation: OoValidation, index: number, lines: readonly string[]): CoverageProblem[] {
  const element = `actionTypes.${action.apiName}`;
  const label = `validations[${index}] of ${element} ("${validation.description}")`;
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

// Ontology: actionTypes.checkCoverage (REQ-054)
export function checkCoverage(ontology: ObjectOntology, testTexts: TestTexts): CoverageProblem[] {
  return ontology.actionTypes.flatMap((action) => {
    const paths = testPaths(action);
    if (paths.length === 0 || action.validations.length === 0) return [];
    const texts = testTexts(paths);
    if (texts === undefined) return [];
    const lines = texts.flatMap((text) => text.split(/\r?\n/));
    return action.validations.flatMap((validation, index) => validationProblems(action, validation, index, lines));
  });
}
