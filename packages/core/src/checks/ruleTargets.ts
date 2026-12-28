import type { YamlPath } from "../locate";
import { findSchemaType, foreignKeyEnd, type ObjectOntology, type OoActionType, type OoObjectType, type OoRule } from "../model";
import { isValidApiName } from "../iris";
import { createdWithKey, referenceName, resolveReference, typesFit } from "./references";
import { withArticle, type Report } from "./report";

interface RuleContext {
  ontology: ObjectOntology;
  action: OoActionType;
  rule: OoRule;
  index: number;
  path: YamlPath;
  report: Report;
}

/** What the rules create, change and link, against the types they name. */
// Ontology: actionTypes.diagnoseDocument (REQ-070, REQ-071)
export function checkRuleTargets(ontology: ObjectOntology, report: Report): void {
  for (const action of ontology.actionTypes) {
    action.rules.forEach((rule, index) => {
      const context: RuleContext = { ontology, action, rule, index, path: ["actionTypes", action.apiName, "rules", index], report };
      checkAlias(context);
      checkAliasUses(context);
      if (rule.op === "createLink" || rule.op === "deleteLink") {
        checkEnds(context);
      } else if (rule.op === "createObject") {
        checkCreated(context);
      } else {
        checkObject(context);
      }
      checkGenerated(context);
    });
  }
  checkForeignKeys(ontology, report);
}

function aliasProblem(action: OoActionType, rule: OoRule, index: number, alias: string): string | undefined {
  if (rule.op !== "createObject") {
    return `as names the object that a createObject rule creates; ${rule.op} creates none.`;
  }
  if (!isValidApiName(alias)) {
    return `as "${alias}" is not a valid name (letters, digits and _ only, starting with a letter).`;
  }
  if (action.parameters.some((p) => p.id === alias)) {
    return `as "${alias}" is also a parameter of ${action.apiName}. Use another name.`;
  }
  if (action.rules.slice(0, index).some((earlier) => earlier.as === alias)) {
    return `as "${alias}" is already used by an earlier rule. Use another name.`;
  }
  return undefined;
}

function checkAlias({ action, rule, index, path, report }: RuleContext): void {
  const problem = rule.as === undefined ? undefined : aliasProblem(action, rule, index, rule.as);
  if (problem) {
    report([...path, "as"], problem, "rule-alias-invalid", "error");
  }
}

function checkAliasUses({ action, rule, index, path, report }: RuleContext): void {
  const uses: Array<[YamlPath, string | undefined]> = [
    ...(["object", "from", "to"] as const).map((field): [YamlPath, string | undefined] => [[...path, field], rule[field]]),
    ...Object.entries(rule.set).map(([property, value]): [YamlPath, string | undefined] => [[...path, "set", property], value.startsWith("$") ? value : undefined]),
  ];
  for (const [at, reference] of uses) {
    if (reference !== undefined && resolveReference(action, index, reference)?.kind === "tooEarly") {
      report(at, `${referenceName(reference)} is not created yet. Only later rules can use the name that as gives.`, "rule-alias-invalid", "error");
    }
  }
}

/** Reports a reference that stands for something other than an object of `expected`. */
function checkReferenceType({ ontology, action, index, path, report }: RuleContext, field: "object" | "from" | "to", reference: string, expected: string): void {
  const resolved = resolveReference(action, index, reference);
  if (!resolved || resolved.kind === "tooEarly" || !findSchemaType(ontology, expected)) {
    return; // Reported where names are checked.
  }
  const name = referenceName(reference);
  let actual: string;
  if (resolved.kind === "created") {
    actual = resolved.objectType;
  } else if (resolved.parameter.type === "objectRef") {
    if (!resolved.parameter.objectType) {
      return;
    }
    actual = resolved.parameter.objectType;
  } else {
    if (createdWithKey(ontology, action, index, name).some((type) => typesFit(ontology, type, expected))) {
      return;
    }
    report(
      [...path, field],
      `${field} must be ${withArticle(expected)}, but ${name} is ${withArticle(resolved.parameter.type)}. Use a parameter of type objectRef, or name a created object with as.`,
      "rule-reference-type",
      "info",
    );
    return;
  }
  if (findSchemaType(ontology, actual) && !typesFit(ontology, actual, expected)) {
    report([...path, field], `${field} must be ${withArticle(expected)}, but ${name} is ${withArticle(actual)}.`, "rule-reference-type", "info");
  }
}

function checkEnds(context: RuleContext): void {
  const { ontology, rule, path, report } = context;
  const link = ontology.linkTypes.find((l) => l.apiName === rule.linkType);
  if (!link) {
    return;
  }
  const missing = (["from", "to"] as const).filter((end) => rule[end] === undefined);
  if (missing.length > 0) {
    report(path, `This ${rule.op} rule does not say which objects to link: ${missing.join(" and ")} of ${link.apiName} ${missing.length > 1 ? "are" : "is"} missing.`, "rule-end-missing", "info");
  }
  for (const end of ["from", "to"] as const) {
    const reference = rule[end];
    if (reference !== undefined) {
      checkReferenceType(context, end, reference, link[end].objectType);
    }
  }
}

function checkObject(context: RuleContext): void {
  const { ontology, rule, path, report } = context;
  if (rule.objectType === undefined || !findSchemaType(ontology, rule.objectType)) {
    return;
  }
  if (rule.object === undefined) {
    report(
      path,
      `This ${rule.op} rule does not say which ${rule.objectType} it changes. Add object: with a parameter (an objectRef[] for several objects).`,
      "rule-object-missing",
      "info",
    );
    return;
  }
  checkReferenceType(context, "object", rule.object, rule.objectType);
}

/** Properties that a link rule of the same action fills, because the link is stored in them. */
function filledByLinks({ ontology, action }: RuleContext, type: OoObjectType): ReadonlySet<string> {
  return new Set(
    action.rules.flatMap((rule) => {
      const key = rule.op === "createLink" ? ontology.linkTypes.find((l) => l.apiName === rule.linkType)?.foreignKey : undefined;
      return key?.objectType === type.apiName ? [key.property] : [];
    }),
  );
}

function checkCreated(context: RuleContext): void {
  const { ontology, rule, path, report } = context;
  const type = ontology.objectTypes.find((t) => t.apiName === rule.objectType);
  if (!type) {
    return;
  }
  const linked = filledByLinks(context, type);
  const unset = type.properties.filter((p) => !p.generated && !linked.has(p.apiName) && !Object.hasOwn(rule.set, p.apiName));
  if (unset.some((p) => p.apiName === type.primaryKey)) {
    report(
      path,
      `This rule creates ${withArticle(type.apiName)} without its primary key ${type.primaryKey}. Set it, or add generated: true to the property when the system makes the value.`,
      "create-key-unset",
      "info",
    );
  }
  const required = unset.filter((p) => p.required && p.apiName !== type.primaryKey).map((p) => p.apiName);
  if (required.length > 0) {
    report(path, `This rule creates ${withArticle(type.apiName)} without a value that is required: ${required.join(", ")}.`, "create-required-unset", "info");
  }
}

function checkGenerated({ ontology, rule, path, report }: RuleContext): void {
  const properties = rule.objectType === undefined ? [] : findSchemaType(ontology, rule.objectType)?.properties ?? [];
  for (const property of properties) {
    if (property.generated && Object.hasOwn(rule.set, property.apiName)) {
      report([...path, "set", property.apiName], `The system makes the value of ${rule.objectType}.${property.apiName} (generated: true), so a rule cannot set it.`, "generated-property-set", "warning");
    }
  }
}

interface MismatchedKey {
  linkType: string;
  /** The property that stores the link, e.g. "Booking.roomKey". */
  holder: string;
  holderType: string;
  /** The primary key it should hold, e.g. "Room.roomId". */
  target: string;
  targetType: string;
}

/** Foreign keys with another type than the primary key they hold. */
export function mismatchedForeignKeys(ontology: ObjectOntology): MismatchedKey[] {
  return ontology.linkTypes.flatMap((link): MismatchedKey[] => {
    const key = link.foreignKey;
    const end = foreignKeyEnd(link);
    if (!key || !end) {
      return [];
    }
    const other = link[end === "from" ? "to" : "from"].objectType;
    const holder = ontology.objectTypes.find((t) => t.apiName === key.objectType)?.properties.find((p) => p.apiName === key.property);
    const targetType = ontology.objectTypes.find((t) => t.apiName === other);
    const target = targetType?.properties.find((p) => p.apiName === targetType.primaryKey);
    if (!holder || !target || holder.type === target.type) {
      return [];
    }
    return [{ linkType: link.apiName, holder: `${key.objectType}.${key.property}`, holderType: holder.type, target: `${other}.${target.apiName}`, targetType: target.type }];
  });
}

function checkForeignKeys(ontology: ObjectOntology, report: Report): void {
  for (const { linkType, holder, holderType, target, targetType } of mismatchedForeignKeys(ontology)) {
    const message = `${holder} is ${withArticle(holderType)}, but it holds ${target}, which is ${withArticle(targetType)}.`;
    report(["linkTypes", linkType, "foreignKey"], message, "foreign-key-type", "info");
  }
}
