import { Environment, type ASTNode } from "@marcbachmann/cel-js";
import { isValidApiName } from "../iris";
import type { OoParameterType } from "../model";
import { valueFits } from "./values";

/**
 * What checking and evaluating an expression share. Only the files cel*.ts
 * may import the CEL library, and none of its types may leave them: it has
 * one maintainer, and this keeps it replaceable.
 */

/** The type of a variable, a property or a link end. */
export interface ExprType {
  type: OoParameterType;
  isArray: boolean;
  /** For an objectRef; the checks accept anything when the table does not have the type. */
  objectType?: string;
  enumValues?: readonly string[];
}

export interface ExprObjectType {
  /** Properties and link ends. Without it, not all of them are known, and the checks accept any name. */
  fields?: ReadonlyMap<string, ExprType>;
  /** The interfaces it implements or extends: `==` may compare it with an object of one of them. */
  interfaces?: readonly string[];
}

/** The time when the action runs. */
export const NOW = "now";
/** The inputs that were passed: has(params.reason). A parameter with this name hides it. */
export const PARAMS = "params";
/** Not a name that a type of an ontology can have. */
export const PARAMS_TYPE = "action.params";
export const TIMESTAMP = "google.protobuf.Timestamp";
export const DURATION = "google.protobuf.Duration";
/** No name of an ontology can hide these: those all start with OBJECT_PREFIX. */
export const DATE = "calendar.Date";
export const OBJECT_PREFIX = "oont.";
export const ANY = "dyn";
export const MACROS_WITH_VARIABLE = new Set(["all", "exists", "exists_one", "filter", "map"]);

const CEL_TYPES: Readonly<Record<Exclude<OoParameterType, "objectRef">, string>> = {
  string: "string",
  integer: "int",
  decimal: "double",
  double: "double",
  boolean: "bool",
  date: DATE,
  timestamp: TIMESTAMP,
  geopoint: ANY,
};

/** The library gives every node the type it found, but does not declare it. */
export type CheckedNode = ASTNode & { checkedType?: { name: string } };

export type Types = ReadonlyMap<string, ExprObjectType>;

/** Which object an instance stands for. Instances made for a type and for its interface can be the same object. */
const IDENTITY = Symbol("identity");

export interface CelObject {
  [IDENTITY]: string;
  [field: string]: unknown;
}

export interface CelWorld {
  environment: Environment;
  /** An object without fields yet; `id` tells it from all others. */
  newObject: (typeName: string, id: string) => CelObject;
}

/** Without the members that every object inherits: `toString` must not look like a value. */
function objectClass(): new () => object {
  const Class = class {};
  Object.setPrototypeOf(Class.prototype, null);
  return Class;
}

export function identityOf(value: unknown): string | undefined {
  return typeof value === "object" && value !== null && IDENTITY in value ? String(value[IDENTITY]) : undefined;
}

function isSameObject(a: CelObject, b: CelObject): boolean {
  return a[IDENTITY] === b[IDENTITY];
}

function isInList(item: CelObject, list: Iterable<CelObject>): boolean {
  return [...list].some((other) => isSameObject(item, other));
}

const DAY = 24 * 60 * 60 * 1000;

/** Making a format is slow, and expressions name few time zones. */
const dayFormats = new Map<string, Intl.DateTimeFormat>();
const MAX_DAY_FORMATS = 50;

function dayFormat(timeZone: string): Intl.DateTimeFormat {
  const known = dayFormats.get(timeZone);
  if (known) {
    return known;
  }
  const format = new Intl.DateTimeFormat("en-US", { timeZone, calendar: "gregory", year: "numeric", month: "2-digit", day: "2-digit" });
  if (dayFormats.size < MAX_DAY_FORMATS) {
    dayFormats.set(timeZone, format);
  }
  return format;
}

/** A day without a time, counted from 1970-01-01. */
export class CalendarDate {
  constructor(readonly day: number) {}

  static parse(text: string): CalendarDate {
    if (!valueFits("date", text)) {
      throw new Error(`"${text}" is not a date.`);
    }
    return new CalendarDate(Date.parse(`${text}T00:00:00Z`) / DAY);
  }

  static inZone(time: Date, timeZone: string): CalendarDate {
    let parts: Record<string, string>;
    try {
      parts = Object.fromEntries(dayFormat(timeZone).formatToParts(time).map(({ type, value }) => [type, value]));
    } catch {
      throw new Error(`"${timeZone}" is not a time zone. Write one such as Asia/Tokyo.`);
    }
    return CalendarDate.parse(`${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`);
  }

  toString(): string {
    return new Date(this.day * DAY).toISOString().slice(0, 10);
  }
}

const ParamsClass = objectClass();

/** The variables of one action: its parameters, and `params` with all of them. */
export function declareVariables(environment: Environment, variables: ReadonlyMap<string, ExprType>, types: Types, isReserved: (name: string) => boolean): void {
  for (const [name, type] of variables) {
    if (isValidApiName(name) && !isReserved(name)) {
      environment.registerVariable(name, celType(type, types));
    }
  }
  const inputs = types.get(PARAMS_TYPE)?.fields;
  if (inputs) {
    const fields = Object.assign(Object.create(null), Object.fromEntries([...inputs].map(([name, type]) => [name, celType(type, types)])));
    environment.registerType(OBJECT_PREFIX + PARAMS_TYPE, { ctor: ParamsClass, fields });
    environment.registerVariable(PARAMS, OBJECT_PREFIX + PARAMS_TYPE);
  }
}

/** The library reads the constructor of a value to find its type, so an input with this name would hide it. */
function canBeInParams(name: string): boolean {
  return isValidApiName(name) && name !== "constructor";
}

/** The types with that of `params`. A parameter with this name keeps its meaning. */
export function withParams(types: Types, variables: ReadonlyMap<string, ExprType>): Types {
  return variables.has(PARAMS) ? types : new Map([...types, [PARAMS_TYPE, { fields: new Map([...variables].filter(([name]) => canBeInParams(name))) }]]);
}

/** The value of `params`: an input that was not passed is not there. */
export function paramsObject(values: Iterable<readonly [string, unknown]>): object {
  return Object.assign(new ParamsClass(), Object.fromEntries([...values].filter(([name, value]) => value !== undefined && canBeInParams(name))));
}

/** The environment for the types, and what makes the objects that it can evaluate. */
export function createEnvironment(types: Types): CelWorld {
  const environment = new Environment();
  const classes = new Map([...types.keys()].map((name) => [name, objectClass()]));
  environment.registerType(DATE, { ctor: CalendarDate, fields: {} });
  const comparisons: Array<[string, (a: number, b: number) => boolean]> = [
    ["==", (a, b) => a === b],
    ["<", (a, b) => a < b],
    ["<=", (a, b) => a <= b],
    [">", (a, b) => a > b],
    [">=", (a, b) => a >= b],
  ];
  for (const [operator, compare] of comparisons) {
    environment.registerOperator(`${DATE} ${operator} ${DATE}`, (a: CalendarDate, b: CalendarDate) => compare(a.day, b.day));
  }
  environment.registerFunction(`date(string): ${DATE}`, (text: string) => CalendarDate.parse(text));
  environment.registerFunction(`dateIn(${TIMESTAMP}, string): ${DATE}`, (time: Date, zone: string) => CalendarDate.inZone(time, zone));
  environment.registerFunction(`daysBetween(${DATE}, ${DATE}): int`, (from: CalendarDate, to: CalendarDate) => BigInt(to.day - from.day));
  environment.registerFunction("abs(int): int", (n: bigint) => (n < 0n ? -n : n));
  environment.registerFunction("abs(double): double", (n: number) => Math.abs(n));
  environment.registerVariable(NOW, TIMESTAMP);
  const known = [...types].filter(([name]) => name.split(".").every(isValidApiName));
  for (const [name, { fields }] of known) {
    // Types point to each other, so each needs a class of its own before the fields are resolved.
    const schema = fields && Object.assign(Object.create(null), Object.fromEntries([...fields].map(([field, type]) => [field, celType(type, types)])));
    environment.registerType(OBJECT_PREFIX + name, { ctor: classes.get(name) ?? class {}, ...(schema ? { fields: schema } : {}) });
  }
  const compared = new Set<string>();
  for (const [name, { interfaces = [] }] of known) {
    environment.registerOperator(`${OBJECT_PREFIX}${name} == ${OBJECT_PREFIX}${name}`, isSameObject);
    for (const other of interfaces.filter((i) => i !== name && types.has(i))) {
      // Two interfaces may extend each other by mistake, and each pair can be registered only once.
      const pair = [name, other].sort().join(" ");
      if (compared.has(pair)) {
        continue;
      }
      compared.add(pair);
      // The library adds the other direction.
      environment.registerOperator(`${OBJECT_PREFIX}${name} == ${OBJECT_PREFIX}${other}`, isSameObject);
      environment.registerOperator(`${OBJECT_PREFIX}${name} in list<${OBJECT_PREFIX}${other}>`, isInList);
      environment.registerOperator(`${OBJECT_PREFIX}${other} in list<${OBJECT_PREFIX}${name}>`, isInList);
    }
  }
  return {
    environment,
    newObject: (typeName, id) => {
      const Class = classes.get(typeName);
      if (!Class) {
        throw new Error(`Unknown type ${typeName}.`);
      }
      return Object.assign(new Class(), { [IDENTITY]: id });
    },
  };
}

export function celType({ type, isArray, objectType }: ExprType, types: Types): string {
  const single = type !== "objectRef" ? CEL_TYPES[type] : objectType !== undefined && types.has(objectType) ? OBJECT_PREFIX + objectType : ANY;
  return isArray ? `list<${single}>` : single;
}

/** `room.capacity` or `room['capacity']`. */
export interface Member {
  owner: ASTNode;
  name: string;
  start: number;
  end: number;
}

export function memberOf(node: ASTNode): Member | undefined {
  if (node.op === ".") {
    return { owner: node.args[0], name: node.args[1], start: node.pos, end: node.end };
  }
  if (node.op !== "[]") {
    return undefined;
  }
  const [owner, key] = node.args;
  return key.op === "value" && typeof key.args === "string" ? { owner, name: key.args, start: key.start, end: key.end } : undefined;
}

/** The name of a type as the ontology writes it. */
export function ownNames(text: string): string {
  return text.replaceAll(OBJECT_PREFIX + PARAMS_TYPE, PARAMS).replaceAll(OBJECT_PREFIX, "").replaceAll(TIMESTAMP, "timestamp").replaceAll(DURATION, "duration").replaceAll(DATE, "date");
}

export function childrenOf(node: ASTNode): ASTNode[] {
  return ([node.args] as unknown[]).flat(3).filter(isNode);
}

export function isNode(value: unknown): value is ASTNode {
  return typeof value === "object" && value !== null && "op" in value;
}
