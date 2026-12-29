import type { YamlPath } from "../locate";
import { findSchemaType, type ObjectOntology, type OoActionType, type OoProperty, type OoPropertyType } from "../model";
import { resolveReference } from "./references";
import type { Report } from "./report";
import { mismatchedForeignKeys } from "./ruleTargets";
import { enumOf, listValues, readSetValue, typeHint, typeText, valueFits } from "./values";

/** The property of a rule's `set`, as the messages name it. */
interface Target {
  name: string;
  property: OoProperty;
}

/** What a `$name` in `set` gives. */
interface Source {
  type: OoPropertyType;
  isArray: boolean;
  enumValues?: string[];
  /** Set when the value is the primary key of an object, e.g. "Room.roomId". */
  key?: string;
}

/** The values of `set` against the properties they go into. */
// Ontology: actionTypes.diagnoseDocument (REQ-072)
export function checkSetValues(ontology: ObjectOntology, report: Report): void {
  const mismatched = new Set(mismatchedForeignKeys(ontology).map(({ holder, target }) => `${holder} ${target}`));
  for (const action of ontology.actionTypes) {
    action.rules.forEach((rule, index) => {
      const properties = rule.objectType === undefined ? [] : findSchemaType(ontology, rule.objectType)?.properties ?? [];
      for (const property of properties) {
        if (!Object.hasOwn(rule.set, property.apiName)) {
          continue;
        }
        const value = rule.set[property.apiName];
        const path = ["actionTypes", action.apiName, "rules", index, "set", property.apiName];
        const target = { name: `${rule.objectType}.${property.apiName}`, property };
        if (value.startsWith("$")) {
          const source = sourceOf(ontology, action, index, value);
          // A foreign key of the wrong type is reported at the link, not again for every rule that fills it.
          if (source && !mismatched.has(`${target.name} ${source.key}`)) {
            checkSource(target, value, source, path, report);
          }
        } else {
          checkFixedValue(target, value, path, report);
        }
      }
    });
  }
}

function checkFixedValue({ name, property }: Target, value: string, path: YamlPath, report: Report): void {
  // `set` has no way to write a list.
  if (property.isArray) {
    return;
  }
  if (!valueFits(property.type, readSetValue(value))) {
    report(path, `${name} is ${typeText(property)}, but the rule sets it to "${value}".${typeHint(property.type)}`, "set-value-type", "info");
    return;
  }
  const values = enumOf(property);
  if (values && !values.includes(value)) {
    report(path, `"${value}" is not a value of ${name}. Use one of: ${listValues(values)}.`, "set-enum-value", "info");
  }
}

function keySource(ontology: ObjectOntology, typeName: string | undefined, isArray: boolean): Source | undefined {
  const type = ontology.objectTypes.find((t) => t.apiName === typeName);
  const key = type?.properties.find((p) => p.apiName === type.primaryKey);
  return type && key ? { type: key.type, isArray, enumValues: key.enumValues, key: `${type.apiName}.${key.apiName}` } : undefined;
}

/** Undefined when the name is unknown, or when nothing is known about its type. */
function sourceOf(ontology: ObjectOntology, action: OoActionType, ruleIndex: number, reference: string): Source | undefined {
  const resolved = resolveReference(action, ruleIndex, reference);
  if (!resolved || resolved.kind === "tooEarly") {
    return undefined;
  }
  if (resolved.kind === "created") {
    return keySource(ontology, resolved.objectType, false);
  }
  const { type, isArray, objectType, enumValues } = resolved.parameter;
  return type === "objectRef" ? keySource(ontology, objectType, isArray) : { type, isArray, enumValues };
}

function typeAccepts(target: OoPropertyType, source: OoPropertyType): boolean {
  if (target === "decimal" || target === "double") {
    return ["integer", "decimal", "double"].includes(source);
  }
  return target === source;
}

function checkSource({ name, property }: Target, reference: string, source: Source, path: YamlPath, report: Report): void {
  if (property.isArray !== source.isArray || !typeAccepts(property.type, source.type)) {
    const what = source.key ? `holds ${source.key}, which is ${typeText({ ...source, isArray: false })}${source.isArray ? ", for several objects" : ""}` : `is ${typeText(source)}`;
    report(path, `${name} is ${typeText(property)}, but ${reference} ${what}.`, "set-parameter-type", "info");
    return;
  }
  const allowed = enumOf(property);
  if (!allowed) {
    return;
  }
  const given = enumOf(source);
  if (!given) {
    report(path, `${name} takes only some values, but ${reference} can be any string. Give the parameter the same enum if callers choose the value.`, "set-parameter-open", "info");
    return;
  }
  const outside = given.filter((value) => !allowed.includes(value));
  if (outside.length > 0) {
    report(path, `${reference} can be ${listValues(outside)}, which ${name} does not take. Use only: ${listValues(allowed)}.`, "set-parameter-type", "info");
  }
}
