import { completeExample } from "../examples";
import { actionCallers, type ObjectOntology, type OoActionType, type OoCaller, type OoExample } from "../model";
import { CaseWorld, Undetermined, type CaseData } from "./caseData";

/** The examples in a form that tests of an implementation can run (REQ-046). */

export const CASE_FORMAT_VERSION = 1;

export type CaseExpectation =
  | {
      outcome: "accepted";
      /** All data after the rules. */
      after?: CaseData;
      /** Why there is no `after`. */
      afterOmitted?: string;
      /** `Type.property` that the system makes: leave them out on both sides before comparing. */
      ignore?: string[];
    }
  | { outcome: "rejected"; rejectedBy: string[] };

export interface ExampleCase {
  title: string;
  action: string;
  callers: readonly OoCaller[];
  now?: unknown;
  actor?: unknown;
  input: Record<string, unknown>;
  given: CaseData;
  expect: CaseExpectation;
}

export interface CasesDocument {
  caseFormat: typeof CASE_FORMAT_VERSION;
  ontology: string;
  /** `Type.link` for each link that is a list in the data: compare it without its order. */
  links: string[];
  cases: ExampleCase[];
}

export interface CasesOptions {
  /** API names of the action types; all of them when absent. */
  actions?: readonly string[];
}

/** For an ontology without errors: `checkObjectOntology` tells. */
// Ontology: actionTypes.exportCases (REQ-046)
export function buildCases(ontology: ObjectOntology, { actions }: CasesOptions = {}): CasesDocument {
  const chosen = ontology.actionTypes.filter((a) => actions?.includes(a.apiName) ?? true);
  return {
    caseFormat: CASE_FORMAT_VERSION,
    ontology: ontology.name,
    links: new CaseWorld(ontology, []).listsOfLinks,
    cases: chosen.flatMap((action) => (action.examples ?? []).map((example) => buildCase(ontology, action, example))),
  };
}

export function casesJson(ontology: ObjectOntology, options: CasesOptions = {}): string {
  return `${JSON.stringify(buildCases(ontology, options), null, 2)}\n`;
}

function buildCase(ontology: ObjectOntology, action: OoActionType, example: OoExample): ExampleCase {
  const complete = completeExample(action, example);
  const { input, actor, now, given } = complete;
  return {
    title: caseTitle(action, example),
    action: action.apiName,
    callers: actionCallers(action),
    ...(now === undefined ? {} : { now }),
    ...(actor === undefined ? {} : { actor }),
    input: Object.fromEntries(input),
    given: new CaseWorld(ontology, given).toData(),
    expect: example.expect?.outcome === "rejected" ? { outcome: "rejected", rejectedBy: example.expect.rejectedBy } : accepted(),
  };

  function accepted(): CaseExpectation {
    try {
      const world = new CaseWorld(ontology, given);
      world.apply(action, complete);
      const after = world.toData();
      return { outcome: "accepted", after, ...(world.ignoredFields.length > 0 ? { ignore: world.ignoredFields } : {}) };
    } catch (error) {
      if (error instanceof Undetermined) {
        return { outcome: "accepted", afterOmitted: error.message };
      }
      throw error;
    }
  }
}

/** The name of the test. With one validation it is also the name that `oont coverage` looks for. */
export function caseTitle(action: OoActionType, { name, expect }: OoExample): string {
  const ids = expect?.outcome === "rejected" ? expect.rejectedBy : [];
  const suffix = ids.length === 0 ? "" : ids.length === 1 ? `/${ids[0]}` : `/(${ids.join(", ")})`;
  return `${action.apiName}${suffix}: ${name}`;
}
