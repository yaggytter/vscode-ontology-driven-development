import { completeExample } from "../examples";
import { MAX_OBJECT_RECORDS } from "../limits";
import type { YamlPath } from "../locate";
import { findProperty, type ObjectOntology, type OoActionType, type OoAllowedFrom, type OoExample, type OoObjectRecord, type OoProperty } from "../model";
import { createStateReader, type StateVerdict } from "./celStates";
import { expressionInMessage } from "./evaluateExamples";
import { typesFit } from "./references";
import type { Report } from "./report";
import { reachedValues, unreachableValues } from "./unused";
import { enumOf } from "./values";

export interface AllowedStatesInputs {
  exampleIndexes: ReadonlyMap<OoExample, number>;
  atKey: Report;
  atValue: Report;
  hasErrorIn: (path: YamlPath) => boolean;
}

/** One property in the `allowedFrom` of one action type. */
interface Allowed extends OoAllowedFrom {
  action: OoActionType;
  /** The object type or interface of the parameter. */
  typeName: string;
  state: OoProperty;
  path: YamlPath;
}

const quoted = (values: readonly string[]): string => values.map((v) => JSON.stringify(v)).join(" or ");

/** Compares `allowedFrom` with what the validations and the examples say. */
// Ontology: actionTypes.diagnoseDocument (REQ-081)
export function checkAllowedStates(ontology: ObjectOntology, inputs: AllowedStatesInputs): void {
  // With a type or an interface missing, all that follows could be wrong.
  if (["objectTypes", "interfaces"].some((section) => inputs.hasErrorIn([section]))) {
    return;
  }
  for (const action of ontology.actionTypes) {
    const path = ["actionTypes", action.apiName];
    if (["allowedFrom", "parameters", "validations"].some((field) => inputs.hasErrorIn([...path, field]))) {
      continue;
    }
    for (const allowed of action.allowedFrom ?? []) {
      const typeName = action.parameters.find((p) => p.id === allowed.parameter)?.objectType;
      const state = typeName === undefined ? undefined : findProperty(ontology, typeName, allowed.property)?.property;
      // An enum of another type has a warning of its own, and expressions would see other values.
      if (typeName !== undefined && state && enumOf(state)) {
        const entry = { ...allowed, action, typeName, state, path: [...path, "allowedFrom", allowed.parameter, allowed.property] };
        const told = ontology.exprLanguage === "cel" ? checkExpressions(entry, inputs) : new Set<string>();
        checkExamples(ontology, entry, told, inputs);
        checkReachable(ontology, entry, inputs);
      }
    }
  }
}

/** The states that a warning says are missing from `allowedFrom`. */
function checkExpressions({ action, parameter, property, values, state, path }: Allowed, { atKey }: AllowedStatesInputs): ReadonlySet<string> {
  const parameters = new Set(action.parameters.map((p) => p.id));
  const expressions = action.validations.map((v) => v.expr?.trim() ?? "");
  const readers = expressions.map((expression) => ({ expression, read: expression ? createStateReader(expression, { parameter, property, parameters }) : undefined }));
  if (readers.some(({ read }) => read === undefined)) {
    return new Set();
  }
  const verdicts = (value: string): StateVerdict[] => readers.map(({ read }) => read?.(value) ?? "unclear");
  const name = `${parameter}.${property}`;

  const rejecting = values.flatMap((value) => {
    const index = verdicts(value).indexOf("rejects");
    return index < 0 ? [] : [{ value, expression: expressionInMessage(expressions[index]) }];
  });
  for (const expression of new Set(rejecting.map((r) => r.expression))) {
    const rejected = rejecting.filter((r) => r.expression === expression).map((r) => r.value);
    atKey(path, `${action.apiName} allows ${name} ${quoted(rejected)}, but a validation always rejects it: ${expression}.`, "allowed-from-mismatch", "warning");
  }
  const missing = (state.enumValues ?? []).filter((value) => !values.includes(value) && verdicts(value).every((v) => v === "open"));
  if (missing.length > 0) {
    atKey(path, `allowedFrom of ${action.apiName} does not name ${name} ${quoted(missing)}, but no validation always rejects it.`, "allowed-from-mismatch", "warning");
  }
  return new Set(missing);
}

function checkExamples(ontology: ObjectOntology, { action, parameter, property, values, typeName }: Allowed, told: ReadonlySet<string>, { atValue, exampleIndexes, hasErrorIn }: AllowedStatesInputs): void {
  const path = ["actionTypes", action.apiName];
  if (["objects", "linkTypes"].some((section) => hasErrorIn([section])) || hasErrorIn([...path, "exampleDefaults"])) {
    return;
  }
  const isActor = action.parameters.some((p) => p.id === parameter && p.from === "actor");
  for (const example of action.examples ?? []) {
    const at = [...path, "examples", exampleIndexes.get(example) ?? 0];
    if (example.expect?.outcome !== "accepted" || hasErrorIn(at)) {
      continue;
    }
    const { input, actor, given } = completeExample(action, example);
    const state = stateOf(ontology, given, typeName, isActor ? actor : input.get(parameter), property);
    if (state !== undefined && !values.includes(state) && !told.has(state)) {
      atValue([...at, "expect"], `Example "${example.name}" is accepted, but ${parameter}.${property} is "${state}", which allowedFrom of ${action.apiName} does not name.`, "allowed-from-mismatch", "warning");
    }
  }
}

/** What `given` says about the object goes before `objects:`; a null there takes the value away. */
function stateOf(ontology: ObjectOntology, given: readonly OoObjectRecord[], typeName: string, key: unknown, property: string): string | undefined {
  const keys = new Map(ontology.objectTypes.filter((t) => typesFit(ontology, t.apiName, typeName)).map((t) => [t.apiName, t.primaryKey]));
  const isObject = ({ objectType, values }: OoObjectRecord): boolean => {
    const primaryKey = keys.get(objectType);
    return primaryKey !== undefined && key !== undefined && String(values.get(primaryKey)) === String(key);
  };
  const changed = given.find((record) => isObject(record) && record.values.has(property));
  const value = (changed ?? ontology.objects.find(isObject))?.values.get(property);
  return value === undefined || value === null ? undefined : String(value);
}

function checkReachable(ontology: ObjectOntology, { action, property, values, typeName, state, path }: Allowed, { atValue, hasErrorIn }: AllowedStatesInputs): void {
  if (state.generated || hasErrorIn(["actionTypes"]) || hasErrorIn(["objects"]) || ontology.objects.length >= MAX_OBJECT_RECORDS) {
    return;
  }
  const types = ontology.objectTypes.filter((t) => typesFit(ontology, t.apiName, typeName));
  const reached = types.map((type) => reachedValues(ontology, type, { ...state, apiName: property }));
  if (reached.some((r) => r.isAnyValue)) {
    return;
  }
  const given = ontology.actionTypes.flatMap((a) => [a.exampleDefaults, ...(a.examples ?? [])]).flatMap((setup) => setup?.given ?? []);
  const inExamples = given.filter((o) => types.some((t) => t.apiName === o.objectType)).map((o) => String(o.values.get(property)));
  // enum-value-unreachable has told about these at the property.
  const told = types.flatMap((type) => unreachableValues(ontology, type, state));
  const unreached = values.filter((value) => !inExamples.includes(value) && !told.includes(value) && !reached.some((r) => r.values.has(value)));
  if (unreached.length > 0) {
    atValue(path, `No action and no example object gives ${typeName}.${property} the value ${quoted(unreached)}, which allowedFrom of ${action.apiName} names.`, "allowed-from-unreachable", "info");
  }
}
