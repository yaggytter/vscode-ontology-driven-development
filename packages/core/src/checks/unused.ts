import type { YamlPath } from "../locate";
import type { ObjectOntology, OoObjectType, OoProperty } from "../model";
import { resolveReference, typesFit } from "./references";
import type { Report } from "./report";
import { enumOf, listValues } from "./values";

export interface UnusedReports {
  /** Reports at the value at the path. */
  atValue: Report;
  /** Reports at the key: for an element whose value is a whole block. */
  atKey: Report;
  /** Whether the part of the file at the path has an error, so that some of it may be missing from the model. */
  hasErrorIn: (path: YamlPath) => boolean;
}

/** Tells whether a path relative to the ontology file names a file. */
export type FileExists = (path: string) => boolean;

/** What may have been forgotten. None of it has to be a mistake. */
// Ontology: actionTypes.diagnoseDocument (REQ-073)
export function checkUnused(ontology: ObjectOntology, { atValue, atKey, hasErrorIn }: UnusedReports, fileExists?: FileExists): void {
  // A rule that could not be read may set any value.
  for (const type of hasErrorIn(["actionTypes"]) ? [] : ontology.objectTypes) {
    for (const property of type.properties) {
      const values = unreachableValues(ontology, type, property);
      if (values.length > 0) {
        const names = values.length === 2 ? values.join(" or ") : listValues(values);
        atValue(
          ["objectTypes", type.apiName, "properties", property.apiName, "enum"],
          `No action sets ${type.apiName}.${property.apiName} to ${names}, and no example has ${values.length > 1 ? "them" : "it"}.`,
          "enum-value-unreachable",
          "info",
        );
      }
    }
  }
  for (const action of ontology.actionTypes) {
    const path = ["actionTypes", action.apiName];
    if (action.rules.length === 0 && !hasErrorIn([...path, "rules"])) {
      atKey(path, `${action.apiName} has no rules, so the ontology does not say what it changes.`, "action-no-rules", "info");
    }
    const all = action.validations.length;
    const without = action.validations.filter((v) => !v.expr?.trim()).length;
    if (without > 0 && !hasErrorIn([...path, "validations"])) {
      atKey(
        [...path, "validations"],
        `${without} of the ${all} validation${all === 1 ? "" : "s"} of ${action.apiName} ${without === 1 ? "has" : "have"} no expr.`,
        "validation-no-expr",
        "info",
      );
    }
  }
  if (fileExists) {
    checkSources(ontology, atValue, fileExists);
  }
}

export interface ReachedValues {
  /** What the actions set, and what the example objects have. */
  values: ReadonlySet<string>;
  isSetByAction: boolean;
  /** An action sets it to a value that callers choose freely. */
  isAnyValue: boolean;
}

export function reachedValues(ontology: ObjectOntology, type: OoObjectType, property: Pick<OoProperty, "apiName">): ReachedValues {
  const values = new Set<string>();
  let [isSetByAction, isAnyValue] = [false, false];
  for (const action of ontology.actionTypes) {
    for (const [index, rule] of action.rules.entries()) {
      if (rule.objectType === undefined || !Object.hasOwn(rule.set, property.apiName) || !typesFit(ontology, type.apiName, rule.objectType)) {
        continue;
      }
      isSetByAction = true;
      const value = rule.set[property.apiName];
      if (!value.startsWith("$")) {
        values.add(value);
        continue;
      }
      const source = resolveReference(action, index, value);
      const choices = source?.kind === "parameter" && source.parameter.type === "string" && source.parameter.enumValues?.length ? source.parameter.enumValues : undefined;
      isAnyValue ||= choices === undefined;
      choices?.forEach((choice) => values.add(choice));
    }
  }
  for (const record of ontology.objects.filter((o) => o.objectType === type.apiName)) {
    [record.values.get(property.apiName)].flat().forEach((item) => values.add(String(item)));
  }
  return { values, isSetByAction, isAnyValue };
}

/** Empty also when no action sets the property, or when one sets it to a value that callers choose freely. */
export function unreachableValues(ontology: ObjectOntology, type: OoObjectType, property: OoProperty): string[] {
  const values = enumOf(property);
  if (!values) {
    return [];
  }
  const reached = reachedValues(ontology, type, property);
  return reached.isSetByAction && !reached.isAnyValue ? values.filter((value) => !reached.values.has(value)) : [];
}

/** URLs, absolute paths and network shares, which are never looked up: a check must not reach outside (NFR-001). */
const NOT_A_RELATIVE_PATH = /^(?:[A-Za-z][A-Za-z0-9+.-]*:|[/\\])/;

function checkSources(ontology: ObjectOntology, report: Report, fileExists: FileExists): void {
  for (const { id, source } of ontology.requirements) {
    const path = source?.split("#")[0].trim();
    if (path && !NOT_A_RELATIVE_PATH.test(path) && !fileExists(path)) {
      report(["requirements", id, "source"], `The file "${path}" does not exist next to this ontology.`, "requirement-source-missing", "info");
    }
  }
}
