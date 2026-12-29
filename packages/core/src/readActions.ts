import { isMap, isScalar, isSeq, type Node } from "yaml";
import { isValidApiName } from "./iris";
import {
  APPROVERS,
  CALLERS,
  PARAMETER_TYPES,
  RULE_OPS,
  TRIGGER_KINDS,
  type OoActionType,
  type OoApproval,
  type OoCaller,
  type OoParameter,
  type OoParameterType,
  type OoRule,
  type OoRuleOp,
  type OoTrigger,
  type OoTriggerKind,
  type OoValidation,
} from "./model";
import { readAllowedFrom } from "./readAllowedFrom";
import { readExampleDefaults, readExamples } from "./readExamples";
import { isEmpty, missingOr, parseTypeName, readRenamedFrom, withExtensions, type Entry, type Reader } from "./reader";

/** Reads `actionTypes:`. */

/** Unlike other fields, one without a value is an error: the parameter would silently become an input again. */
// Ontology: actionTypes.diagnoseDocument (REQ-045)
function readParameterSource(reader: Reader, entry: Entry | undefined, name: string): "actor" | undefined {
  if (!entry) {
    return undefined;
  }
  if (isScalar(entry.value) && entry.value.value === "actor") {
    return "actor";
  }
  const isEmpty = entry.value === null || (isScalar(entry.value) && entry.value.value === null);
  reader.report(isEmpty ? entry.keyNode : entry.value, `The from of parameter ${name} must be actor, the person who acts. Leave from out when the caller gives the value.`, "parameter-from-invalid");
  return undefined;
}

function readParameters(reader: Reader, node: Node | null, actionName: string): OoParameter[] {
  const out: OoParameter[] = [];
  for (const entry of reader.entries(node, `parameters of ${actionName}`)) {
    if (!reader.apiName(entry, "Parameter")) {
      continue;
    }
    const fields = reader.fields(entry.value, `parameter ${actionName}.${entry.key}`, [
      "type",
      "objectType",
      "from",
      "required",
      "displayName",
      "description",
      "enum",
      "renamedFrom",
    ]);
    const rawType = reader.string(fields.get("type"), "type");
    if (rawType === undefined) {
      reader.report(entry.keyNode, `Parameter ${entry.key} of ${actionName} needs a type.`, "field-missing");
      continue;
    }
    const { base, isArray } = parseTypeName(rawType);
    if (!(PARAMETER_TYPES as readonly string[]).includes(base)) {
      reader.report(fields.get("type")?.value, `Unknown parameter type "${rawType}". Use one of: ${PARAMETER_TYPES.join(", ")}.`, "type-unknown");
      continue;
    }
    const from = readParameterSource(reader, fields.get("from"), entry.key);
    const required = reader.boolean(fields.get("required"), "required");
    if (from && required === false) {
      reader.report(fields.get("required")?.value, `${entry.key} has from: actor, so it is always required.`, "actor-optional");
    }
    out.push({
      id: entry.key,
      type: base as OoParameterType,
      isArray,
      objectType: reader.string(fields.get("objectType"), "objectType"),
      ...(from ? { from } : {}),
      required: from !== undefined || (required ?? false),
      displayName: reader.string(fields.get("displayName"), "displayName"),
      description: reader.string(fields.get("description"), "description"),
      enumValues: fields.has("enum") ? reader.stringList(fields.get("enum"), "enum") : undefined,
      ...readRenamedFrom(reader, fields, `parameter ${actionName}.${entry.key}`),
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

// Ontology: actionTypes.diagnoseDocument (REQ-008)
function readRuleDescription(reader: Reader, entry: Entry | undefined, actionName: string): string | undefined {
  if (!entry || entry.value === null || (isScalar(entry.value) && entry.value.value === null)) {
    return undefined;
  }
  if (!isScalar(entry.value) || typeof entry.value.value !== "string") {
    reader.report(entry.value, `A rule of ${actionName} needs a description that is text.`, "shape-invalid");
    return undefined;
  }
  const description = entry.value.value;
  if (description.trim() === "") {
    reader.report(entry.value, `A rule of ${actionName} has an empty description.`, "field-missing");
    return undefined;
  }
  return description;
}

function readRules(reader: Reader, entry: Entry | undefined, actionName: string): OoRule[] {
  const out: OoRule[] = [];
  for (const node of reader.sequence(entry, `rules of ${actionName}`)) {
    const fields = reader.fields(node, `a rule of ${actionName}`, ["op", "objectType", "linkType", "as", "object", "from", "to", "set", "description"]);
    const op = reader.string(fields.get("op"), "op");
    if (op === undefined || !(RULE_OPS as readonly string[]).includes(op)) {
      reader.report(fields.get("op")?.value ?? node, `A rule needs op: one of ${RULE_OPS.join(", ")}.`, missingOr(fields.get("op"), "field-value-invalid"));
      continue;
    }
    const set: Record<string, string> = {};
    for (const setEntry of reader.entries(fields.get("set")?.value ?? null, "set")) {
      const value = reader.string(setEntry, `set.${setEntry.key}`);
      if (value !== undefined) {
        set[setEntry.key] = value;
      }
    }
    const as = isEmpty(fields.get("as")) ? undefined : reader.string(fields.get("as"), "as");
    const description = readRuleDescription(reader, fields.get("description"), actionName);
    out.push({
      op: op as OoRuleOp,
      objectType: reader.string(fields.get("objectType"), "objectType"),
      linkType: reader.string(fields.get("linkType"), "linkType"),
      object: reader.string(fields.get("object"), "object"),
      from: reader.string(fields.get("from"), "from"),
      to: reader.string(fields.get("to"), "to"),
      set,
      ...(as !== undefined ? { as } : {}),
      ...(description !== undefined ? { description } : {}),
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

/** The id, or undefined when there is none that can be used. Adds it to `taken`. */
// Ontology: actionTypes.diagnoseDocument (REQ-076)
function readValidationId(reader: Reader, entry: Entry | undefined, actionName: string, taken: Set<string>): string | undefined {
  if (!entry) {
    return undefined;
  }
  if (isEmpty(entry)) {
    reader.report(entry.keyNode, `A validation of ${actionName} has an id without a value.`, "validation-id-invalid");
    return undefined;
  }
  if (!isScalar(entry.value)) {
    reader.string(entry, "id");
    return undefined;
  }
  const id = entry.value.value;
  if (typeof id !== "string" || !isValidApiName(id)) {
    reader.report(entry.value, `"${String(id)}" is not a valid validation id. Use letters, digits and "_", starting with a letter.`, "validation-id-invalid");
    return undefined;
  }
  if (taken.has(id)) {
    reader.report(entry.value, `${actionName} already has a validation with the id "${id}".`, "validation-id-invalid");
    return undefined;
  }
  taken.add(id);
  return id;
}

export function readActionTypes(reader: Reader, node: Node | null): OoActionType[] {
  const out: OoActionType[] = [];
  for (const entry of reader.entries(node, "actionTypes")) {
    if (!reader.apiName(entry, "Action type")) {
      continue;
    }
    const fields = reader.fields(entry.value, `action type ${entry.key}`, [
      "displayName",
      "description",
      "parameters",
      "rules",
      "validations",
      "sideEffects",
      "trigger",
      "callers",
      "reversible",
      "reversedBy",
      "approval",
      "allowedFrom",
      "exampleDefaults",
      "examples",
      "requirements",
      "renamedFrom",
    ]);
    const requirements = reader.requirementRefs(fields.get("requirements"), `action type ${entry.key}`);
    const trigger = readTrigger(reader, fields.get("trigger"), entry.key);
    const callers = readCallers(reader, fields.get("callers"), entry.key);
    const reversible = isEmpty(fields.get("reversible")) ? undefined : reader.boolean(fields.get("reversible"), "reversible");
    const reversedBy = readReversedBy(reader, fields.get("reversedBy"), entry.key);
    const approval = readApproval(reader, fields.get("approval"), entry.key);
    const allowedFrom = readAllowedFrom(reader, fields.get("allowedFrom"), entry.key);
    const validationIds = new Set<string>();
    const validations = reader.sequence(fields.get("validations"), "validations").flatMap((item): OoValidation[] => {
      if (isScalar(item) && item.value !== null) {
        return [{ description: String(item.value), requirements: [] }];
      }
      const v = reader.fields(item, "a validation", ["id", "description", "expr", "requirements"]);
      const id = readValidationId(reader, v.get("id"), entry.key, validationIds);
      const description = reader.string(v.get("description"), "description");
      if (description === undefined) {
        reader.report(item, "A validation needs a description.", "field-missing");
        return [];
      }
      const validation = {
        ...(id !== undefined ? { id } : {}),
        description,
        expr: reader.string(v.get("expr"), "expr"),
        requirements: reader.requirementRefs(v.get("requirements"), `a validation of ${entry.key}`),
        ...withExtensions(reader, v),
      };
      const exprNode = reader.resolve(v.get("expr")?.value);
      if (exprNode) {
        reader.exprNodes.set(validation, exprNode);
      }
      return [validation];
    });
    const exampleDefaults = readExampleDefaults(reader, fields.get("exampleDefaults"), entry.key);
    const examples = readExamples(reader, fields.get("examples"), entry.key);
    out.push({
      apiName: entry.key,
      displayName: reader.string(fields.get("displayName"), "displayName"),
      description: reader.string(fields.get("description"), "description"),
      parameters: readParameters(reader, fields.get("parameters")?.value ?? null, entry.key),
      rules: readRules(reader, fields.get("rules"), entry.key),
      validations,
      sideEffects: reader.stringList(fields.get("sideEffects"), "sideEffects"),
      ...(trigger ? { trigger } : {}),
      ...(callers ? { callers } : {}),
      ...(reversible !== undefined ? { reversible } : {}),
      ...(reversedBy ? { reversedBy } : {}),
      ...(approval ? { approval } : {}),
      ...(allowedFrom ? { allowedFrom } : {}),
      ...(exampleDefaults ? { exampleDefaults } : {}),
      ...(examples ? { examples } : {}),
      requirements,
      ...readRenamedFrom(reader, fields, `action type ${entry.key}`),
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

// Ontology: actionTypes.diagnoseDocument (REQ-044)
function readReversedBy(reader: Reader, entry: Entry | undefined, action: string): string[] | undefined {
  if (!entry || isEmpty(entry)) {
    return undefined;
  }
  const what = `reversedBy of ${action}`;
  if (!isSeq(entry.value)) {
    reader.report(entry.value, `${what} must be a list.`, "shape-invalid");
    return undefined;
  }
  if (entry.value.items.length === 0) {
    reader.report(entry.value, `${what} must name at least one action type.`, "field-missing");
    return undefined;
  }
  return reader.stringList(entry, what);
}

// Ontology: actionTypes.diagnoseDocument (REQ-044)
function readApproval(reader: Reader, entry: Entry | undefined, action: string): OoApproval | undefined {
  if (!entry || isEmpty(entry)) {
    return undefined;
  }
  if (!isMap(entry.value)) {
    reader.report(entry.value, `An approval of ${action} must be a mapping with by and description.`, "shape-invalid");
    return undefined;
  }
  const fields = reader.fields(entry.value, `the approval of ${action}`, ["by", "description"]);
  const byText = reader.string(fields.get("by"), "by");
  const by = APPROVERS.find((known) => known === byText);
  if (!by) {
    reader.report(fields.get("by")?.value ?? entry.value, `An approval of ${action} needs by: one of ${APPROVERS.join(", ")}.`, missingOr(fields.get("by"), "field-value-invalid"));
    return undefined;
  }
  const descriptionEntry = fields.get("description");
  const description = reader.string(descriptionEntry, "description");
  if (description === undefined || description.trim() === "") {
    // A description that is not a single value has been reported already.
    if (description !== undefined || isEmpty(descriptionEntry)) {
      reader.report(descriptionEntry?.value ?? entry.value, `An approval of ${action} needs a description.`, "field-missing");
    }
    return undefined;
  }
  return { by, description, ...withExtensions(reader, fields) };
}

/** The known values as written. After an error only those remain, so that a typo never lets an agent call the action. */
// Ontology: actionTypes.diagnoseDocument (REQ-009)
function readCallers(reader: Reader, entry: Entry | undefined, action: string): OoCaller[] | undefined {
  if (!entry || isEmpty(entry)) {
    return undefined;
  }
  const what = `callers of ${action}`;
  const out: OoCaller[] = [];
  if (isSeq(entry.value) && entry.value.items.length === 0) {
    reader.report(entry.value, `${what} must list at least one of ${CALLERS.join(", ")}.`, "field-missing");
  }
  for (const node of reader.sequence(entry, what)) {
    if (!isScalar(node) || typeof node.value !== "string") {
      reader.report(node, `Items of ${what} must be user, agent or system.`, "shape-invalid");
      continue;
    }
    const caller = CALLERS.find((known) => known === node.value);
    if (!caller) {
      reader.report(node, `Unknown caller "${node.value}" in ${what}. Use user, agent or system.`, "field-value-invalid");
    } else if (out.includes(caller)) {
      reader.report(node, `Caller "${caller}" is listed more than once in ${what}.`, "value-duplicate", "warning");
    } else {
      out.push(caller);
    }
  }
  return out;
}

// Ontology: actionTypes.diagnoseDocument (REQ-007)
function readTrigger(reader: Reader, entry: Entry | undefined, action: string): OoTrigger | undefined {
  if (!entry || isEmpty(entry)) {
    return undefined;
  }
  if (!isMap(entry.value)) {
    reader.report(entry.value, `A trigger of ${action} must be a mapping with kind and description.`, "shape-invalid");
    return undefined;
  }
  const fields = reader.fields(entry.value, `the trigger of ${action}`, ["kind", "description"]);
  const kind = reader.string(fields.get("kind"), "kind");
  const descriptionEntry = fields.get("description");
  const description = reader.string(descriptionEntry, "description");
  if (kind === undefined || !(TRIGGER_KINDS as readonly string[]).includes(kind)) {
    reader.report(fields.get("kind")?.value ?? entry.value, `A trigger of ${action} needs kind: one of ${TRIGGER_KINDS.join(", ")}.`, missingOr(fields.get("kind"), "field-value-invalid"));
    return undefined;
  }
  if (description === undefined || description.trim() === "") {
    // A description that is not a single value has been reported already.
    const reported = description === undefined && descriptionEntry !== undefined && descriptionEntry.value !== null;
    if (!reported) reader.report(descriptionEntry?.value ?? entry.value, `A trigger of ${action} needs a description.`, "field-missing");
    return undefined;
  }
  return { kind: kind as OoTriggerKind, description, ...withExtensions(reader, fields) };
}
