import { Environment } from "@marcbachmann/cel-js";
import type { ActionType, ObjectRecord, Ontology } from "./ontology.ts";
import { followLink, linkSidesOf, type Store } from "./store.ts";

/**
 * Evaluates the expressions of an ontology that says `exprLanguage: cel`,
 * with the server's data. `oont validate` has already checked that they are
 * written correctly and, where there are examples, that they give the result
 * the examples expect. This file only connects them to the store:
 *
 * - an `integer` is a CEL int, a `timestamp` a CEL timestamp;
 * - a property without a value is not there, and reading it is an error;
 * - a value that does not fit its type stays as it is, so that every
 *   condition that uses it fails instead of getting a value nobody wrote;
 * - a link leads to the object on the other side, or to a list of them;
 * - `==` between two objects compares their primary keys;
 * - `params` has the inputs that were passed: `has(params.reason)`.
 */

const TIMESTAMP = "google.protobuf.Timestamp";
const DATE = "calendar.Date";
const DAY = 86_400_000;
const CEL_TYPES: Record<string, string> = { string: "string", integer: "int", decimal: "double", double: "double", boolean: "bool", timestamp: TIMESTAMP, date: DATE };

/** A day without a time, counted from 1970-01-01. */
class CalendarDate {
  readonly day: number;
  constructor(text: string) {
    if (!isDate(text)) {
      throw new Error(`"${text}" is not a date`);
    }
    this.day = Date.parse(`${text}T00:00:00Z`) / DAY;
  }
}

/** ISO 8601 with an offset: without one, the time means something else on every machine. */
const TIME = /^(\d{4}-\d\d-\d\d)T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;

/** `2026-04-31` is not a date, although JavaScript reads it as May 1. */
function isDate(text: string): boolean {
  const time = Date.parse(`${text}T00:00:00Z`);
  return /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

/** `string[]` -> `list<string>`. A type that is not in the table stays open. */
function celType(type: string): string {
  const single = CEL_TYPES[type.replace("[]", "")] ?? "dyn";
  return type.endsWith("[]") ? `list<${single}>` : single;
}

function celValue(type: string, value: unknown): unknown {
  if (type.endsWith("[]")) {
    return Array.isArray(value) ? value.map((item) => celValue(type.slice(0, -2), item)) : value;
  }
  switch (type) {
    case "integer":
      return Number.isInteger(value) ? BigInt(value as number) : value;
    case "timestamp": {
      const day = TIME.exec(String(value))?.[1];
      return day && isDate(day) && !Number.isNaN(Date.parse(String(value))) ? new Date(String(value)) : value;
    }
    case "date":
      return isDate(String(value)) ? new CalendarDate(String(value)) : value;
    default:
      return value;
  }
}

/** The four functions that the format adds to CEL. */
function registerFunctions(environment: Environment): void {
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
  environment.registerFunction(`date(string): ${DATE}`, (text: string) => new CalendarDate(text));
  // The Swedish format is the ISO one: 2026-05-10.
  environment.registerFunction(`dateIn(${TIMESTAMP}, string): ${DATE}`, (time: Date, timeZone: string) => new CalendarDate(time.toLocaleDateString("sv-SE", { timeZone })));
  environment.registerFunction(`daysBetween(${DATE}, ${DATE}): int`, (from: CalendarDate, to: CalendarDate) => BigInt(to.day - from.day));
  environment.registerFunction("abs(int): int", (n: bigint) => (n < 0n ? -n : n));
  environment.registerFunction("abs(double): double", (n: number) => Math.abs(n));
}

type CelObject = Record<string, unknown>;

/** Every object of the store, with its links leading to the objects themselves. */
function connectedObjects(ontology: Ontology, store: Store, classes: Map<string, new () => CelObject>): (type: string, id: string) => CelObject | undefined {
  const objects = new Map<string, Map<string, CelObject>>();
  for (const [type, { properties }] of ontology.objectTypes) {
    const Class = classes.get(type)!;
    const own = Object.entries(store.objects[type] ?? {}).map(([id, record]: [string, ObjectRecord]): [string, CelObject] => {
      const known = Object.entries(properties).filter(([name]) => record[name] !== undefined && record[name] !== null);
      return [id, Object.assign(new Class(), Object.fromEntries(known.map(([name, propertyType]) => [name, celValue(propertyType, record[name])])))];
    });
    objects.set(type, new Map(own));
  }
  for (const [type, own] of objects) {
    for (const [name, { link, side, isFrom }] of linkSidesOf(ontology, type)) {
      const others = objects.get(isFrom ? link.to.objectType : link.from.objectType);
      for (const [id, object] of own) {
        const linked = followLink(ontology, store, type, id, name).map((otherId) => others?.get(otherId)).filter((other) => other !== undefined);
        if (side.cardinality === "many") {
          object[name] = linked;
        } else if (linked.length > 0) {
          object[name] = linked[0];
        }
      }
    }
  }
  return (type, id) => objects.get(type)?.get(id);
}

/** Returns a function that evaluates an expression of the action. It throws when the expression cannot be evaluated. */
export function celEvaluator(ontology: Ontology, store: Store, action: ActionType, args: Record<string, unknown>, now: Date): (expression: string) => boolean {
  const classes = new Map([...ontology.objectTypes.keys()].map((type) => [type, class {} as new () => CelObject]));
  const environment = new Environment();
  registerFunctions(environment);
  for (const [type, { properties, primaryKey }] of ontology.objectTypes) {
    const links = [...linkSidesOf(ontology, type)].map(([name, { link, side, isFrom }]) => {
      const other = `oont.${isFrom ? link.to.objectType : link.from.objectType}`;
      return [name, side.cardinality === "many" ? `list<${other}>` : other];
    });
    const fields = Object.fromEntries([...Object.entries(properties).map(([name, propertyType]) => [name, celType(propertyType)]), ...links]);
    environment.registerType(`oont.${type}`, { ctor: classes.get(type)!, fields });
    environment.registerOperator(`oont.${type} == oont.${type}`, (a: CelObject, b: CelObject) => a[primaryKey] === b[primaryKey]);
  }
  const objectOf = connectedObjects(ontology, store, classes);
  const Params = class {} as new () => CelObject;
  const passed = new Params();
  const types: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  environment.registerVariable("now", TIMESTAMP);
  for (const { id, type, objectType } of action.parameters) {
    types[id] = type === "objectRef" ? `oont.${objectType}` : celType(type);
    environment.registerVariable(id, types[id]);
    const value = Object.hasOwn(args, id) ? args[id] : undefined;
    if (value !== undefined && value !== null) {
      values[id] = type === "objectRef" ? objectOf(objectType ?? "", String(value)) : celValue(type, value);
      // The CEL library finds the type of an object by its constructor.
      if (id !== "constructor") {
        passed[id] = values[id];
      }
    }
  }
  // A parameter with this name keeps its meaning.
  if (!Object.hasOwn(types, "params")) {
    values.params = passed;
    environment.registerType("oont.action.params", { ctor: Params, fields: types });
    environment.registerVariable("params", "oont.action.params");
  }
  values.now = now;
  return (expression) => {
    const result: unknown = environment.evaluate(expression, values);
    if (typeof result !== "boolean") {
      throw new Error("the result is not true or false");
    }
    return result;
  };
}
