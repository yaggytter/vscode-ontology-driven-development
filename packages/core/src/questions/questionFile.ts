import { API_NAME_PATTERN } from "../iris";
import { MappingReader, parseMappingFile, type Fields } from "../mappingReader";
import { APPROVERS, CALLERS, PROPERTY_TYPES, TRIGGER_KINDS } from "../model";

/** A file of questions about an ontology, with the answers that a person confirmed (REQ-090). It has no place for expressions or commands. */

export const QUESTION_FINDS = ["actionTypes", "properties"] as const;
export type QuestionFind = (typeof QUESTION_FINDS)[number];

/** `Booking.status` with some of its values. */
export interface StateCondition {
  objectType: string;
  property: string;
  values: string[];
}

/** All that are written must hold; one value of a list is enough. */
export interface ActionConditions {
  /** One property that a rule sets must fit both. Properties are `Booking.price`. */
  sets?: { property?: string[]; unit?: string[] };
  creates?: string[];
  modifies?: string[];
  deletes?: string[];
  allowedFrom?: StateCondition[];
  callers?: string[];
  reversible?: boolean;
  approval?: string[];
  trigger?: string[];
  requirements?: string[];
}

export interface PropertyConditions {
  objectType?: string[];
  type?: string[];
  unit?: string[];
}

const ACTION_WITHOUT = ["approval", "allowedFrom", "reversible", "trigger"] as const;
const PROPERTY_WITHOUT = ["unit", "enum", "description"] as const;

export interface Reviewed {
  /** The fingerprint of the action type when a person confirmed it. */
  fingerprint: string;
  on?: string;
}

/** What a person confirmed: names only, or names with fingerprints. Undefined when nobody has answered yet. */
export type ConfirmedAnswer = { kind: "expect"; names: string[] } | { kind: "reviewed"; entries: ReadonlyMap<string, Reviewed> };

interface QuestionBase {
  name: string;
  /** The question for people. */
  ask: string;
  confirmed?: ConfirmedAnswer;
}
export type ActionQuestion = QuestionBase & { find: "actionTypes"; where: ActionConditions; without: Array<(typeof ACTION_WITHOUT)[number]> };
export type PropertyQuestion = QuestionBase & { find: "properties"; where: PropertyConditions; without: Array<(typeof PROPERTY_WITHOUT)[number]> };
export type Question = ActionQuestion | PropertyQuestion;

export interface QuestionFile {
  /** The ontology file, from the folder of the file with the questions. */
  ontology: string;
  questions: Question[];
}

export type ParsedQuestions = { ok: true; file: QuestionFile } | { ok: false; problems: string[] };

const PROPERTY_NAME = /^[A-Za-z][A-Za-z0-9_]*\.[A-Za-z][A-Za-z0-9_]*$/;
const FINGERPRINT = /^\d+:[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const orList = (words: readonly string[]): string => (words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`);

function isOneOf<T extends string>(value: string, known: readonly T[]): value is T {
  return known.some((k) => k === value);
}

/** One value, or a list of them. A state or a unit may look like a number. */
function values(reader: MappingReader, fields: Fields, name: string, where: string): string[] | undefined {
  if (!fields.has(name)) {
    return undefined;
  }
  const value = fields.get(name);
  const items: unknown[] = Array.isArray(value) ? value : [value];
  const texts = items.flatMap((item) => (["string", "number", "boolean"].includes(typeof item) && String(item).trim() !== "" ? [String(item)] : []));
  if (texts.length === 0 || texts.length < items.length) {
    reader.problems.push(`${where}.${name} must be a value or a list of values.`);
    return undefined;
  }
  return texts;
}

/** Values of a fixed set of words. */
function words(reader: MappingReader, fields: Fields, name: string, where: string, known: readonly string[]): string[] | undefined {
  const found = values(reader, fields, name, where);
  const unknown = found?.filter((value) => !known.includes(value)) ?? [];
  reader.problems.push(...unknown.map((value) => `${where}.${name} has an unknown value "${value}". Use ${orList(known)}.`));
  return found;
}

function propertyNames(reader: MappingReader, fields: Fields, name: string, where: string): string[] | undefined {
  const found = values(reader, fields, name, where);
  if (found?.some((value) => !PROPERTY_NAME.test(value))) {
    reader.problems.push(`${where}.${name} needs names such as Booking.price.`);
  }
  return found;
}

function readSets(reader: MappingReader, fields: Fields, where: string): ActionConditions["sets"] {
  if (!fields.has("sets")) {
    return undefined;
  }
  const at = `${where}.sets`;
  const before = reader.problems.length;
  const sets = reader.fields(fields.get("sets"), at, ["property", "unit"]);
  if (sets.size === 0 && reader.problems.length === before) {
    reader.problems.push(`${at} needs property or unit.`);
  }
  return { property: propertyNames(reader, sets, "property", at), unit: values(reader, sets, "unit", at) };
}

function readStates(reader: MappingReader, fields: Fields, where: string): StateCondition[] | undefined {
  if (!fields.has("allowedFrom")) {
    return undefined;
  }
  const at = `${where}.allowedFrom`;
  const value = fields.get("allowedFrom");
  if (!(value instanceof Map) || value.size === 0 || ![...value.keys()].every((key) => typeof key === "string" && PROPERTY_NAME.test(key))) {
    reader.problems.push(`${at} must be a mapping such as { Booking.status: [reserved] }.`);
    return undefined;
  }
  const states = reader.entries(value, at);
  return [...states.keys()].map((key) => {
    const [objectType, property] = key.split(".");
    return { objectType, property, values: values(reader, states, key, at) ?? [] };
  });
}

function readActionConditions(reader: MappingReader, value: unknown, where: string): ActionConditions {
  const fields = reader.fields(value, where, ["sets", "creates", "modifies", "deletes", "allowedFrom", "callers", "reversible", "approval", "trigger", "requirements"]);
  const reversible = fields.get("reversible");
  if (fields.has("reversible") && typeof reversible !== "boolean") {
    reader.problems.push(`${where}.reversible must be true or false.`);
  }
  return {
    sets: readSets(reader, fields, where),
    creates: values(reader, fields, "creates", where),
    modifies: values(reader, fields, "modifies", where),
    deletes: values(reader, fields, "deletes", where),
    allowedFrom: readStates(reader, fields, where),
    callers: words(reader, fields, "callers", where, CALLERS),
    reversible: typeof reversible === "boolean" ? reversible : undefined,
    approval: words(reader, fields, "approval", where, APPROVERS),
    trigger: words(reader, fields, "trigger", where, TRIGGER_KINDS),
    requirements: values(reader, fields, "requirements", where),
  };
}

function readPropertyConditions(reader: MappingReader, value: unknown, where: string): PropertyConditions {
  const fields = reader.fields(value, where, ["objectType", "type", "unit"]);
  return {
    objectType: values(reader, fields, "objectType", where),
    type: words(reader, fields, "type", where, PROPERTY_TYPES),
    unit: values(reader, fields, "unit", where),
  };
}

function readWithout<T extends string>(reader: MappingReader, fields: Fields, where: string, known: readonly T[]): T[] {
  return (words(reader, fields, "without", where, known) ?? []).filter((value): value is T => isOneOf(value, known));
}

function readExpect(reader: MappingReader, value: unknown, where: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string" && item.trim() !== "")) {
    reader.problems.push(`${where}.expect must be a list of names. Write [] when there should be none.`);
    return [];
  }
  const names = value as string[];
  const twice = names.filter((name, index) => names.indexOf(name) !== index);
  reader.problems.push(...[...new Set(twice)].map((name) => `${where}.expect names ${name} twice.`));
  return names;
}

function readReviewed(reader: MappingReader, value: unknown, where: string): ReadonlyMap<string, Reviewed> {
  if (!(value instanceof Map)) {
    reader.problems.push(`${where}.reviewed must be a mapping of names. Write {} when there should be none.`);
    return new Map();
  }
  return new Map(
    [...reader.entries(value, `${where}.reviewed`)].map(([key, item]): [string, Reviewed] => {
      const at = `${where}.reviewed.${key}`;
      const fields = reader.fields(item, at, ["fingerprint", "on"]);
      const fingerprint = reader.requiredText(fields, "fingerprint", `${at}.`);
      if (fingerprint !== "" && !FINGERPRINT.test(fingerprint)) {
        reader.problems.push(`${at}.fingerprint must look like "1:3f9c0a12b4de". oont questions writes it.`);
      }
      const on = reader.text(fields, "on", `${at}.`);
      if (on !== undefined && !DAY.test(on)) {
        reader.problems.push(`${at}.on must be a day such as 2026-12-02.`);
      }
      return [key, { fingerprint, ...(on === undefined ? {} : { on }) }];
    }),
  );
}

function readConfirmed(reader: MappingReader, fields: Fields, where: string, find: QuestionFind): ConfirmedAnswer | undefined {
  if (fields.has("expect") && fields.has("reviewed")) {
    reader.problems.push(`${where} has expect and reviewed. Write one of them.`);
    return undefined;
  }
  if (fields.has("reviewed")) {
    if (find === "properties") {
      reader.problems.push(`${where}.reviewed works only with find: actionTypes, because properties have no fingerprint. Write expect.`);
      return undefined;
    }
    return { kind: "reviewed", entries: readReviewed(reader, fields.get("reviewed"), where) };
  }
  return fields.has("expect") ? { kind: "expect", names: readExpect(reader, fields.get("expect"), where) } : undefined;
}

function readQuestion(reader: MappingReader, name: string, value: unknown): Question | undefined {
  const where = `questions.${name}`;
  if (!API_NAME_PATTERN.test(name)) {
    reader.problems.push(`"${name}" cannot name a question. Use letters, digits and _, and start with a letter.`);
  }
  const before = reader.problems.length;
  const fields = reader.fields(value, where, ["ask", "find", "where", "without", "expect", "reviewed"]);
  if (fields.size === 0) {
    // Not a mapping, which has been reported, or an empty one.
    reader.problems.push(...(reader.problems.length === before ? [`${where} is empty.`] : []));
    return undefined;
  }
  const ask = reader.requiredText(fields, "ask", `${where}.`);
  const find = fields.get("find");
  if (typeof find !== "string" || !isOneOf(find, QUESTION_FINDS)) {
    reader.problems.push(`${where}.find must be ${orList(QUESTION_FINDS)}.`);
    return undefined;
  }
  const conditions = fields.get("where");
  if ((!fields.has("where") && !fields.has("without")) || (conditions instanceof Map && conditions.size === 0)) {
    reader.problems.push(`${where} needs a condition in where or without.`);
  }
  const confirmed = readConfirmed(reader, fields, where, find);
  const base = { name, ask, ...(confirmed ? { confirmed } : {}) };
  const written = fields.has("where") ? conditions : new Map();
  return find === "actionTypes"
    ? { ...base, find, where: readActionConditions(reader, written, `${where}.where`), without: readWithout(reader, fields, where, ACTION_WITHOUT) }
    : { ...base, find, where: readPropertyConditions(reader, written, `${where}.where`), without: readWithout(reader, fields, where, PROPERTY_WITHOUT) };
}

/** The questions, or everything that is wrong with the file. */
// Ontology: actionTypes.askQuestions (REQ-090)
export function parseQuestions(text: string): ParsedQuestions {
  const parsed = parseMappingFile(text);
  if (!parsed.ok) {
    return parsed;
  }
  const reader = new MappingReader();
  const fields = reader.fields(parsed.value, "The file", ["ontologyQuestions", "ontology", "questions"]);
  if (fields.size === 0) {
    return { ok: false, problems: reader.problems.length > 0 ? reader.problems : ["The file is empty."] };
  }
  if (fields.get("ontologyQuestions") !== 1) {
    reader.problems.push(fields.has("ontologyQuestions") ? "ontologyQuestions must be 1, the version of this file." : "ontologyQuestions is missing. Write ontologyQuestions: 1.");
  }
  const ontology = reader.requiredText(fields, "ontology", "");
  const written = fields.get("questions");
  if (!(written instanceof Map) || written.size === 0) {
    reader.problems.push("questions must be a mapping with at least one question.");
  }
  const questions = written instanceof Map ? [...reader.entries(written, "questions")].flatMap(([name, value]) => readQuestion(reader, name, value) ?? []) : [];
  return reader.problems.length > 0 ? { ok: false, problems: reader.problems } : { ok: true, file: { ontology, questions } };
}
