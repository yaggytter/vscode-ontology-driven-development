import { createdWithKey, referenceName, resolveReference } from "../checks/references";
import { actionCallers, type ObjectOntology, type OoActionType, type OoProperty, type OoRule, type OoRuleOp } from "../model";
import { objectKinds, shareOne, type ObjectKinds } from "./objectKinds";
import type { ActionQuestion, ConfirmedAnswer, PropertyQuestion, Question, StateCondition } from "./questionFile";
import { unknownNames, writtenProperties } from "./unknownNames";

/** Asks the questions of a file and compares with what a person confirmed (REQ-090). It does not say whether an answer is right. */

/** One element that fits a question. */
interface Found {
  name: string;
  /** Why it fits, where the question alone does not say it. */
  because: string[];
  renamedFrom?: string;
}

export interface NewAnswer extends Found {
  /** For action types. */
  fingerprint?: string;
}

export interface ChangedAnswer {
  name: string;
  /** The fingerprint now, and the confirmed one. */
  fingerprint: string;
  reviewed: string;
  on?: string;
  /** `version`: another version of `oont` made the confirmed fingerprint in another way, so nobody can say whether the content changed. */
  reason: "content" | "version";
}

export type QuestionStatus = "same" | "different" | "cannotAsk" | "noAnswer";

export interface QuestionResult {
  name: string;
  ask: string;
  find: Question["find"];
  status: QuestionStatus;
  /** How the confirmed answer is written. */
  confirmedAs?: ConfirmedAnswer["kind"];
  /** The names that fit now, sorted. */
  answer: string[];
  /** Everything in `answer`, when nobody has confirmed an answer yet. */
  new: NewAnswer[];
  gone: string[];
  changed: ChangedAnswer[];
  /** Why the question cannot be asked. */
  problems: string[];
}

const byName = (a: { name: string }, b: { name: string }): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** Whether something is written for the condition and fits; a condition that is not written fits everything. */
function fitsOne(wanted: readonly string[] | undefined, written: readonly string[]): boolean {
  return wanted === undefined || wanted.some((value) => written.includes(value));
}

type StateAnswer = "yes" | "no" | "notWritten";

/** Whether the action can run in one of the states. Without `allowedFrom` it counts as possible, so that a forgotten one shows up. */
function runsIn(ontology: ObjectOntology, action: OoActionType, { objectType, property, values }: StateCondition, kinds: ObjectKinds): StateAnswer {
  const wanted = kinds.of(objectType);
  const typeOf = new Map(action.parameters.map((p) => [p.id, p.objectType]));
  const written = (action.allowedFrom ?? []).filter((a) => a.property === property && shareOne(kinds.of(typeOf.get(a.parameter)), wanted));
  if (written.some((a) => a.values.some((value) => values.includes(value)))) {
    return "yes";
  }
  const isUnlisted = action.rules.some((rule, index) => {
    const name = referenceName(rule.object ?? "");
    if ((rule.op !== "modifyObject" && rule.op !== "deleteObject") || !shareOne(kinds.changedBy(action, rule, name), wanted)) {
      return false;
    }
    // An object that the action has just created has no state to start from.
    const isInput = typeOf.get(name) !== undefined;
    const isCreatedHere =
      resolveReference(action, index, name)?.kind === "created" ||
      (!isInput && createdWithKey(ontology, action, index, name).some((type) => shareOne(kinds.of(type), kinds.of(rule.objectType))));
    return !isCreatedHere && !written.some((a) => a.parameter === name);
  });
  return isUnlisted ? "notWritten" : "no";
}

function findActions(ontology: ObjectOntology, { where, without }: ActionQuestion): Found[] {
  const kinds = objectKinds(ontology);
  const changedBy = (action: OoActionType, rule: OoRule): ReadonlySet<string> => kinds.changedBy(action, rule, referenceName(rule.object ?? ""));
  const touches = (action: OoActionType, op: OoRuleOp, types: readonly string[] | undefined): boolean =>
    types === undefined || action.rules.some((rule) => rule.op === op && types.some((type) => shareOne(changedBy(action, rule), kinds.of(type))));
  const wantedProperties = where.sets?.property?.map((text) => text.split(".")).map(([type, name]) => ({ name, kinds: kinds.of(type) }));
  const isSet = (kind: string, name: string): boolean =>
    (wantedProperties?.some((wanted) => wanted.name === name && wanted.kinds.has(kind)) ?? true) && fitsOne(where.sets?.unit, [...kinds.units(kind, name)]);
  const setsOf = (action: OoActionType): string[] =>
    action.rules.flatMap((rule) => {
      const changed = [...changedBy(action, rule)];
      return Object.keys(rule.set).flatMap((name) => (changed.some((kind) => isSet(kind, name)) ? [`${rule.objectType ?? ""}.${name}`] : []));
    });

  return ontology.actionTypes.flatMap((action): Found[] => {
    const sets = where.sets ? [...new Set(setsOf(action))] : [];
    const states = (where.allowedFrom ?? []).map((state) => runsIn(ontology, action, state, kinds));
    const isFound =
      (!where.sets || sets.length > 0) &&
      touches(action, "createObject", where.creates) &&
      touches(action, "modifyObject", where.modifies) &&
      touches(action, "deleteObject", where.deletes) &&
      !states.includes("no") &&
      fitsOne(where.callers, actionCallers(action)) &&
      (where.reversible === undefined || action.reversible === where.reversible) &&
      fitsOne(where.approval, action.approval ? [action.approval.by] : []) &&
      fitsOne(where.trigger, action.trigger ? [action.trigger.kind] : []) &&
      fitsOne(where.requirements, [...action.requirements, ...action.validations.flatMap((v) => v.requirements)]) &&
      without.every((field) => action[field] === undefined);
    if (!isFound) {
      return [];
    }
    const because = [...(sets.length > 0 ? [`sets ${sets.join(", ")}`] : []), ...(states.includes("notWritten") ? ["(no allowedFrom)"] : [])];
    return [{ name: action.apiName, because, ...(action.renamedFrom === undefined ? {} : { renamedFrom: action.renamedFrom }) }];
  });
}

function findProperties(ontology: ObjectOntology, { where, without }: PropertyQuestion): Found[] {
  const isWritten: Record<(typeof without)[number], (p: OoProperty) => boolean> = {
    unit: (p) => p.unit !== undefined,
    enum: (p) => p.enumValues !== undefined,
    description: (p) => p.description !== undefined,
  };
  return writtenProperties(ontology).flatMap(({ type, property }): Found[] => {
    const isFound =
      fitsOne(where.objectType, [type.apiName]) &&
      fitsOne(where.type, [property.type]) &&
      fitsOne(where.unit, property.unit === undefined ? [] : [property.unit]) &&
      without.every((field) => !isWritten[field](property));
    const isRenamed = type.renamedFrom !== undefined || property.renamedFrom !== undefined;
    const renamedFrom = `${type.renamedFrom ?? type.apiName}.${property.renamedFrom ?? property.apiName}`;
    return isFound ? [{ name: `${type.apiName}.${property.apiName}`, because: [], ...(isRenamed ? { renamedFrom } : {}) }] : [];
  });
}

const versionOf = (fingerprint: string): string => fingerprint.split(":")[0];

/** Asks one question. `fingerprints` has the one of each action type by its name. */
// Ontology: actionTypes.askQuestions (REQ-090)
export function askQuestion(ontology: ObjectOntology, question: Question, fingerprints: ReadonlyMap<string, string>): QuestionResult {
  const { name, ask, find, confirmed } = question;
  const base = { name, ask, find, ...(confirmed ? { confirmedAs: confirmed.kind } : {}), answer: [], new: [], gone: [], changed: [], problems: [] };
  const problems = unknownNames(ontology, question);
  if (problems.length > 0) {
    return { ...base, status: "cannotAsk", problems };
  }
  const found = (question.find === "actionTypes" ? findActions(ontology, question) : findProperties(ontology, question)).sort(byName);
  const answer = found.map((f) => f.name);
  const known = confirmed?.kind === "reviewed" ? [...confirmed.entries.keys()] : (confirmed?.names ?? []);
  const added = found
    .filter((f) => !known.includes(f.name))
    .map((f): NewAnswer => {
      const fingerprint = find === "actionTypes" ? fingerprints.get(f.name) : undefined;
      return { ...f, ...(fingerprint === undefined ? {} : { fingerprint }) };
    });
  if (!confirmed) {
    return { ...base, status: "noAnswer", answer, new: added };
  }
  const gone = known.filter((k) => !answer.includes(k)).sort();
  const entries = confirmed.kind === "reviewed" ? confirmed.entries : new Map<string, never>();
  const changed = answer.flatMap((actionName): ChangedAnswer[] => {
    const reviewed = entries.get(actionName);
    const fingerprint = fingerprints.get(actionName) ?? "";
    if (!reviewed || reviewed.fingerprint === fingerprint) {
      return [];
    }
    const reason = versionOf(reviewed.fingerprint) === versionOf(fingerprint) ? "content" : "version";
    return [{ name: actionName, fingerprint, reviewed: reviewed.fingerprint, ...(reviewed.on === undefined ? {} : { on: reviewed.on }), reason }];
  });
  return { ...base, status: added.length + gone.length + changed.length > 0 ? "different" : "same", answer, new: added, gone, changed };
}
