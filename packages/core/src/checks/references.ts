import { findSchemaType, type ObjectOntology, type OoActionType, type OoParameter, type OoRule } from "../model";

/** A rule may name a parameter or a created object with or without the leading `$`. */
export function referenceName(reference: string): string {
  return reference.replace(/^\$/, "");
}

/** What a name in a rule stands for. */
export type Reference =
  | { kind: "parameter"; parameter: OoParameter }
  /** An object that an earlier rule of the action creates. */
  | { kind: "created"; objectType: string }
  /** The rule that gives this name with `as` does not come before. */
  | { kind: "tooEarly" };

/** Undefined when the action has neither a parameter nor a created object of that name, or the rule does not say what it creates. */
export function resolveReference(action: OoActionType, ruleIndex: number, reference: string): Reference | undefined {
  const name = referenceName(reference);
  const parameter = action.parameters.find((p) => p.id === name);
  if (parameter) {
    return { kind: "parameter", parameter };
  }
  const isNamed = (rule: OoRule): boolean => rule.op === "createObject" && rule.as === name;
  const created = action.rules.slice(0, ruleIndex).find(isNamed);
  if (created) {
    return created.objectType === undefined ? undefined : { kind: "created", objectType: created.objectType };
  }
  return action.rules.some(isNamed) ? { kind: "tooEarly" } : undefined;
}

/** The types that an earlier rule creates with this parameter as the primary key, so that the parameter names the new object. */
export function createdWithKey(ontology: ObjectOntology, action: OoActionType, ruleIndex: number, parameterId: string): string[] {
  return action.rules.slice(0, ruleIndex).flatMap((rule) => {
    const type = rule.op === "createObject" ? ontology.objectTypes.find((t) => t.apiName === rule.objectType) : undefined;
    return type && rule.set[type.primaryKey] === `$${parameterId}` ? [type.apiName] : [];
  });
}

/** The type itself and every interface it implements or extends. */
function withInterfaces(ontology: ObjectOntology, apiName: string, seen: ReadonlySet<string> = new Set()): ReadonlySet<string> {
  if (seen.has(apiName)) {
    return seen;
  }
  const type = findSchemaType(ontology, apiName);
  const parents = type === undefined ? [] : "implements" in type ? type.implements : type.extends;
  return parents.reduce((all, parent) => withInterfaces(ontology, parent, all), new Set([...seen, apiName]) as ReadonlySet<string>);
}

/** Every interface that the type implements or extends. */
export function interfacesAbove(ontology: ObjectOntology, apiName: string): ReadonlySet<string> {
  return new Set([...withInterfaces(ontology, apiName)].filter((name) => name !== apiName));
}

/** An interface fits the types that implement it, in both directions. */
export function typesFit(ontology: ObjectOntology, a: string, b: string): boolean {
  return withInterfaces(ontology, a).has(b) || withInterfaces(ontology, b).has(a);
}
