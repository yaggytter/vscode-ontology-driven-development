import { findProperty, findSchemaType, type ObjectOntology, type OoActionType, type OoAllowedFrom } from "../model";
import type { Report } from "./report";

function problemOf({ parameter, property }: OoAllowedFrom, action: OoActionType, ontology: ObjectOntology): string | undefined {
  const names = `allowedFrom of ${action.apiName} names`;
  const object = action.parameters.find((p) => p.id === parameter);
  if (!object) {
    return `${names} ${parameter}, which is not a parameter of it.`;
  }
  if (object.type !== "objectRef" || object.isArray) {
    return `${names} ${parameter}, which is not one object. It needs a parameter with type: objectRef.`;
  }
  const type = findSchemaType(ontology, object.objectType ?? "");
  if (!type) {
    // The parameter has been reported.
    return undefined;
  }
  const state = findProperty(ontology, type.apiName, property)?.property;
  const needed = "It needs a property with one value of an enum.";
  if (!state) {
    return `${names} ${parameter}.${property}, but ${type.apiName} has no property ${property}.`;
  }
  if (state.isArray) {
    return `${names} ${parameter}.${property}, which is a list. ${needed}`;
  }
  return state.enumValues ? undefined : `${names} ${parameter}.${property}, which has no enum. ${needed}`;
}

/** Every state that `allowedFrom` names exists: a parameter with one object, a property with an enum, values of it. */
// Ontology: actionTypes.diagnoseDocument (REQ-080)
export function checkAllowedFrom(ontology: ObjectOntology, atValue: Report, atKey: Report): void {
  for (const action of ontology.actionTypes) {
    for (const allowed of action.allowedFrom ?? []) {
      const { parameter, property, values } = allowed;
      const path = ["actionTypes", action.apiName, "allowedFrom", parameter, property];
      const problem = problemOf(allowed, action, ontology);
      if (problem) {
        atKey(path, problem, "allowed-from-invalid", "error");
        continue;
      }
      const type = action.parameters.find((p) => p.id === parameter)?.objectType ?? "";
      const known = findProperty(ontology, type, property)?.property.enumValues;
      for (const value of known ? values.filter((v) => !known.includes(v)) : []) {
        atValue(path, `"${value}" is not in the enum of ${type}.${property}: ${known?.join(", ")}.`, "allowed-from-invalid", "error");
      }
    }
  }
}
