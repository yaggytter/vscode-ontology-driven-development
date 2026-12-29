import type { ObjectRecord } from "./ontology.ts";

/**
 * The preconditions that the server cannot evaluate from the ontology.
 *
 * With `exprLanguage: cel`, ./cel.ts evaluates each validation's `expr`, and
 * nothing has to be written here. A validation without an `expr`, such as one
 * that needs a weather service, gets a function in ./guards/<ontology>.ts,
 * under its exact `description`. In an ontology without `exprLanguage: cel`
 * every validation needs one, under its exact `expr` (or its description when
 * it has none).
 *
 * A validation with neither makes its action fail closed: the server refuses
 * to run it rather than skip a rule it cannot check.
 */

export interface CheckContext {
  /** The tool call's arguments. */
  args: Record<string, unknown>;
  /** The object an `objectRef` parameter points to. */
  ref(parameterId: string): ObjectRecord;
  /** Primary keys reached from an `objectRef` parameter through a link side, e.g. `linked("vehicle", "depot")`. */
  linked(parameterId: string, sideName: string): string[];
  /** The objects reached through a link side, e.g. `linkedObjects("ticket", "refunds")`. */
  linkedObjects(parameterId: string, sideName: string): ObjectRecord[];
  /** The server's clock (fixed by `now` in workspace.json, so the scenario stays reproducible). */
  now: Date;
}

export type Check = (context: CheckContext) => boolean;

/** Description (or `expr`, see above) -> implementation. */
export type Checks = Record<string, Check>;
