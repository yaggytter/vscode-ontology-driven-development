import { celEvaluator } from "./cel.ts";
import type { Check, CheckContext, Checks } from "./guards.ts";
import type { ActionType, ObjectRecord, ObjectType, Ontology, Parameter, Rule, Validation } from "./ontology.ts";
import { followLink, getObject, linkField, linkSidesOf, type Store } from "./store.ts";

/**
 * Runs one action type the way the ontology declares it:
 *
 * 1. fill the parameters with `from: actor` with the person who acts, and
 *    refuse a call that passes one;
 * 2. check the arguments against the parameters (required, type, enum, and
 *    that every object reference exists);
 * 3. check every precondition (see ./cel.ts and ./guards.ts) and report *all*
 *    that fail, so the agent can pick a better option in one step;
 * 4. apply the action's rules to a copy of the store, so a call is applied
 *    completely or not at all;
 * 5. record the call in the audit log and its side effects in the outbox.
 *
 * Rejections are part of the normal flow, not errors: they come back to the
 * agent as text it can read and act on.
 */

export interface ActionOutcome {
  applied: boolean;
  text: string;
  store: Store;
}

class RuleError extends Error {}

function show(value: unknown): string {
  return value === undefined ? "(none)" : JSON.stringify(value);
}

function callText(name: string, args: Record<string, unknown>): string {
  return `${name}(${Object.entries(args).map(([key, value]) => `${key}: ${show(value)}`).join(", ")})`;
}

function typeMatches(parameter: Parameter, value: unknown): boolean {
  switch (parameter.type) {
    case "integer":
      return Number.isInteger(value);
    case "decimal":
    case "double":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    default:
      return typeof value === "string";
  }
}

/** Without the arguments that have no value. An empty text is a value only for a parameter that takes any text. */
function passedArguments(action: ActionType, args: Record<string, unknown>): Record<string, unknown> {
  const takesText = new Set(action.parameters.filter((p) => p.type === "string" && !p.enumValues).map((p) => p.id));
  return Object.fromEntries(Object.entries(args).filter(([key, value]) => value !== undefined && value !== null && (value !== "" || takesText.has(key))));
}

/** Why the server cannot fill the parameters with `from: actor`. A claim is refused, not overwritten, so that the log shows it. */
function actorProblems(action: ActionType, args: Record<string, unknown>, actor: string | undefined): string[] {
  const filled = action.parameters.filter((p) => p.from === "actor");
  const claimed = filled.filter((p) => p.id in args);
  if (claimed.length > 0) {
    return claimed.map((p) => `"${p.id}" is filled by the server from the signed-in user. Do not pass it.`);
  }
  return filled.length > 0 && !actor ? ["Nobody is signed in."] : [];
}

function argumentProblems(ontology: Ontology, store: Store, action: ActionType, args: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const known = new Set(action.parameters.map((p) => p.id));
  for (const key of Object.keys(args)) {
    if (!known.has(key)) {
      problems.push(`Unknown argument "${key}".`);
    }
  }
  for (const parameter of action.parameters) {
    const value = args[parameter.id];
    if (value === undefined || value === null || value === "") {
      if (parameter.required) {
        problems.push(`Missing required argument "${parameter.id}".`);
      }
      continue;
    }
    if (!typeMatches(parameter, value)) {
      problems.push(`"${parameter.id}" must be of type ${parameter.type === "objectRef" ? "string" : parameter.type}.`);
      continue;
    }
    if (parameter.enumValues && !parameter.enumValues.includes(String(value))) {
      problems.push(`"${parameter.id}" must be one of: ${parameter.enumValues.join(", ")}.`);
    }
    if (parameter.type === "objectRef" && parameter.objectType && !getObject(store, parameter.objectType, String(value))) {
      problems.push(`There is no ${parameter.objectType} "${value}".`);
    }
    if (parameter.type === "objectRef" && parameter.objectType && !ontology.objectTypes.has(parameter.objectType)) {
      problems.push(`The ontology has no object type "${parameter.objectType}".`);
    }
  }
  return problems;
}

function checkContext(ontology: Ontology, store: Store, action: ActionType, args: Record<string, unknown>, now: Date): CheckContext {
  const typeOfParameter = (parameterId: string): string => {
    const parameter = action.parameters.find((p) => p.id === parameterId);
    if (!parameter?.objectType) {
      throw new Error(`"${parameterId}" is not an object reference of ${action.apiName}`);
    }
    return parameter.objectType;
  };
  const ref = (parameterId: string): ObjectRecord => {
    const record = getObject(store, typeOfParameter(parameterId), String(args[parameterId]));
    if (!record) {
      throw new Error(`no object for "${parameterId}"`);
    }
    return record;
  };
  const linked = (parameterId: string, sideName: string): string[] =>
    followLink(ontology, store, typeOfParameter(parameterId), String(args[parameterId]), sideName);
  const linkedObjects = (parameterId: string, sideName: string): ObjectRecord[] => {
    const entry = linkSidesOf(ontology, typeOfParameter(parameterId)).get(sideName);
    if (!entry) {
      throw new Error(`${typeOfParameter(parameterId)} has no link "${sideName}"`);
    }
    const otherType = entry.isFrom ? entry.link.to.objectType : entry.link.from.objectType;
    return linked(parameterId, sideName).flatMap((id): ObjectRecord[] => {
      const record = getObject(store, otherType, id);
      return record ? [record] : [];
    });
  };
  return { args, ref, linked, linkedObjects, now };
}

function failedPreconditions(ontology: Ontology, store: Store, checks: Checks, guardsFile: string, action: ActionType, context: CheckContext): string[] {
  const failures: string[] = [];
  let evaluate: ((expression: string) => boolean) | undefined;
  /** The expression itself when it is CEL, else the function in the guards module. */
  const checkFor = ({ expr, description }: Validation): Check | undefined => {
    if (expr === undefined || ontology.exprLanguage !== "cel") {
      const key = expr ?? description;
      return Object.hasOwn(checks, key) ? checks[key] : undefined;
    }
    return ({ args, now }) => (evaluate ??= celEvaluator(ontology, store, action, args, now))(expr);
  };
  for (const validation of action.validations) {
    const key = validation.expr ?? validation.description;
    const check = checkFor(validation);
    if (!check) {
      failures.push(
        `${validation.description} (The server has no check for "${key}" yet, so it refuses the action instead of skipping the rule. ${validation.expr === undefined && ontology.exprLanguage === "cel" ? `Write it as an expr in the ontology, or implement it in ${guardsFile}.` : `Implement it in ${guardsFile}.`})`,
      );
      continue;
    }
    let passed = false;
    try {
      passed = check(context) === true;
    } catch (error) {
      failures.push(`${validation.description} (The check failed to run: ${(error instanceof Error ? error.message : String(error)).split("\n")[0]}.)`);
      continue;
    }
    if (!passed) {
      failures.push(validation.description);
    }
  }
  return failures;
}

function resolveValue(value: unknown, args: Record<string, unknown>): unknown {
  return typeof value === "string" && value.startsWith("$") ? args[value.slice(1)] : value;
}

/** The key of a new object when the rule does not set one, because the system makes it (`generated: true`). */
function newKey(objectType: ObjectType, table: Record<string, ObjectRecord>): string | number {
  const key = (n: number) => (objectType.properties[objectType.primaryKey] === "integer" ? n : `${objectType.apiName}-${n}`);
  let n = Object.keys(table).length + 1;
  while (table[key(n)]) {
    n += 1;
  }
  return key(n);
}

/** Applies one rule. Returns the key of the object that it created, if any. */
function applyRule(ontology: Ontology, store: Store, rule: Rule, args: Record<string, unknown>, changes: string[]): string | undefined {
  if (rule.op === "createLink" || rule.op === "deleteLink") {
    const link = ontology.linkTypes.find((l) => l.apiName === rule.linkType);
    if (!link || !rule.from || !rule.to) {
      throw new RuleError(`The rule refers to an unknown link type "${rule.linkType}".`);
    }
    const fromId = String(args[rule.from]);
    const toId = String(args[rule.to]);
    const owner = getObject(store, link.from.objectType, fromId);
    if (!owner) {
      throw new RuleError(`There is no ${link.from.objectType} "${fromId}" to link from.`);
    }
    const field = linkField(link);
    const before = owner[field];
    if (link.from.cardinality === "one") {
      if (rule.op === "createLink") {
        owner[field] = toId;
      } else if (before === toId) {
        delete owner[field];
      } else {
        throw new RuleError(`${link.from.objectType} ${fromId} is not linked to ${toId} through ${link.apiName} (it is linked to ${show(before)}).`);
      }
    } else {
      const ids = Array.isArray(before) ? before.map(String) : [];
      if (rule.op === "createLink") {
        owner[field] = ids.includes(toId) ? ids : [...ids, toId];
      } else if (ids.includes(toId)) {
        owner[field] = ids.filter((id) => id !== toId);
      } else {
        throw new RuleError(`${link.from.objectType} ${fromId} is not linked to ${toId} through ${link.apiName}.`);
      }
    }
    changes.push(`${link.from.objectType} ${fromId}: ${link.from.name} ${show(before)} → ${show(owner[field])}`);
    return;
  }

  const type = rule.objectType ?? "";
  const objectType = ontology.objectTypes.get(type);
  if (!objectType) {
    throw new RuleError(`The rule refers to an unknown object type "${type}".`);
  }
  const table = (store.objects[type] ??= {});
  const values = Object.fromEntries(Object.entries(rule.set).map(([key, value]) => [key, resolveValue(value, args)]));

  if (rule.op === "createObject") {
    const key = values[objectType.primaryKey] ?? newKey(objectType, table);
    const id = String(key);
    if (table[id]) {
      throw new RuleError(`${type} ${id} already exists.`);
    }
    const created = { ...values, [objectType.primaryKey]: key };
    table[id] = created;
    changes.push(`${type} ${id}: created ${show(created)}`);
    return id;
  }

  const id = String(args[rule.object ?? ""]);
  const record = table[id];
  if (!record) {
    throw new RuleError(`There is no ${type} "${id}".`);
  }
  if (rule.op === "deleteObject") {
    delete table[id];
    changes.push(`${type} ${id}: deleted`);
    return;
  }
  for (const [key, value] of Object.entries(values)) {
    changes.push(`${type} ${id}: ${key} ${show(record[key])} → ${show(value)}`);
    record[key] = value;
  }
}

export function executeAction(
  ontology: Ontology,
  checks: Checks,
  guardsFile: string,
  store: Store,
  name: string,
  args: Record<string, unknown>,
  now: Date,
  /** Primary key of the person who acts. It must come from the connection, never from the arguments. */
  actor?: string,
): ActionOutcome {
  const call = { at: now.toISOString(), action: name, ...(actor ? { actor } : {}), arguments: args };
  const reject = (reasons: string[]): ActionOutcome => {
    const next = structuredClone(store);
    next.log.push({ ...call, outcome: "rejected", details: reasons });
    return {
      applied: false,
      text: [`Rejected: ${callText(name, args)} was not applied.`, ...reasons.map((r) => `- ${r}`)].join("\n"),
      store: next,
    };
  };

  const action = ontology.actionTypes.get(name);
  if (!action) {
    return reject([`The ontology has no action type "${name}". Re-export the tools after renaming an action.`]);
  }
  const unfilled = actorProblems(action, args, actor);
  if (unfilled.length > 0) {
    return reject(unfilled);
  }
  // From here on, the person who acts is a parameter like any other.
  const complete = { ...passedArguments(action, args), ...Object.fromEntries(action.parameters.filter((p) => p.from === "actor").map((p) => [p.id, actor])) };
  const problems = argumentProblems(ontology, store, action, complete);
  if (problems.length > 0) {
    return reject(problems);
  }
  const failures = failedPreconditions(ontology, store, checks, guardsFile, action, checkContext(ontology, store, action, complete, now));
  if (failures.length > 0) {
    return reject(failures);
  }

  const next = structuredClone(store);
  const changes: string[] = [];
  try {
    // Later rules use the name in `as` like a parameter that holds the new object's key.
    let known: Record<string, unknown> = complete;
    for (const rule of action.rules) {
      const createdKey = applyRule(ontology, next, rule, known, changes);
      if (rule.as && createdKey !== undefined) {
        known = { ...known, [rule.as]: createdKey };
      }
    }
  } catch (error) {
    if (error instanceof RuleError) {
      return reject([error.message]);
    }
    throw error;
  }
  next.log.push({ ...call, outcome: "applied", details: changes });
  for (const sideEffect of action.sideEffects) {
    next.outbox.push({ ...call, sideEffect });
  }
  const lines = [`Applied: ${callText(name, args)}`, "Changes:", ...changes.map((c) => `- ${c}`)];
  if (action.sideEffects.length > 0) {
    lines.push("Side effects (simulated; recorded in the outbox of state.json):", ...action.sideEffects.map((s) => `- ${s}`));
  }
  return { applied: true, text: lines.join("\n"), store: next };
}
