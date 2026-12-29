import type { CoverageProblem } from "./coverage";
import { caseTitle } from "./export/cases";
import type { TestResult } from "./junit";
import type { ObjectOntology, OoActionType, OoExample, OoValidation } from "./model";
import { spaced, titlePattern, wholeWord } from "./testNames";

/**
 * `oont coverage --results`: the same names as in coverage.ts, looked for in
 * the names of the tests that passed. Whether a test checks anything, and
 * whether the results are of the current code, cannot be seen here.
 */

/** Why there is no passing test: nothing, or tests that did not pass. */
function reasonWithout(tests: readonly TestResult[]): string {
  const other = tests.find((t) => t.status === "failed") ?? tests[0];
  return other === undefined ? "no passing test" : `only a ${other.status} test`;
}

const hasPassed = (tests: readonly TestResult[]): boolean => tests.some((t) => t.status === "passed");

function validationProblems(action: OoActionType, validation: OoValidation, index: number, tests: readonly TestResult[]): CoverageProblem[] {
  const base = { severity: "warning" as const, element: `actionTypes.${action.apiName}`, validation: index };
  const label = `validations[${index}] of ${base.element} ("${validation.description}")`;
  if (validation.id !== undefined) {
    // Groups can come before and after it: TestRooms/reserveRoom/capacity, reserveRoom/capacity.full
    const name = `${action.apiName}/${validation.id}`;
    const pattern = wholeWord(name);
    const named = tests.filter((t) => pattern.test(t.name));
    return hasPassed(named) ? [] : [{ ...base, id: validation.id, message: `${label} has ${reasonWithout(named)} that names ${name}.` }];
  }
  if (validation.requirements.length === 0) {
    return [{ ...base, message: `${label} has no requirements, so no test can be matched to it.` }];
  }
  const actionName = wholeWord(action.apiName);
  return validation.requirements.flatMap((requirement) => {
    const id = wholeWord(requirement);
    const named = tests.filter((t) => [t.name, spaced(t.name)].some((name) => actionName.test(name) && id.test(name)));
    return hasPassed(named) ? [] : [{ ...base, requirement, message: `${label} has ${reasonWithout(named)} that names ${requirement} with ${action.apiName}.` }];
  });
}

/** The tests of each example. A test belongs to the longest title in its name: "a: Fits" is also in "a: Fits (late)". */
function testsOfExamples(ontology: ObjectOntology, tests: readonly TestResult[]): ReadonlyMap<OoExample, readonly TestResult[]> {
  const examples = ontology.actionTypes
    .flatMap((action) => (action.examples ?? []).map((example) => ({ example, action: spaced(action.apiName), title: caseTitle(action, example) })))
    .map((e) => ({ ...e, pattern: titlePattern(e.title) }))
    .sort((a, b) => b.title.length - a.title.length);
  const found = new Map<OoExample, TestResult[]>();
  for (const test of examples.length > 0 ? tests : []) {
    const name = spaced(test.name);
    const owner = examples.find(({ action, pattern }) => name.includes(action) && pattern.test(name))?.example;
    if (owner) {
      const own = found.get(owner) ?? [];
      own.push(test);
      found.set(owner, own);
    }
  }
  return found;
}

function exampleProblems(action: OoActionType, tests: ReadonlyMap<OoExample, readonly TestResult[]>): CoverageProblem[] {
  const examples = action.examples ?? [];
  const missing = examples.filter((example) => !hasPassed(tests.get(example) ?? []));
  if (missing.length === 0) {
    return [];
  }
  const element = `actionTypes.${action.apiName}`;
  const listed = missing.map((example) => `"${example.name}" (${reasonWithout(tests.get(example) ?? [])})`);
  const verb = missing.length === 1 ? "has" : "have";
  return [
    {
      severity: "warning",
      element,
      examples: missing.map((e) => e.name),
      message: `${missing.length} of ${examples.length} examples of ${element} ${verb} no passing test: ${listed.join(", ")}.`,
    },
  ];
}

// Ontology: actionTypes.checkCoverage (REQ-054)
export function checkCoverageResults(ontology: ObjectOntology, tests: readonly TestResult[]): CoverageProblem[] {
  const examples = testsOfExamples(ontology, tests);
  return ontology.actionTypes.flatMap((action) => [
    ...action.validations.flatMap((validation, index) => validationProblems(action, validation, index, tests)),
    ...exampleProblems(action, examples),
  ]);
}
