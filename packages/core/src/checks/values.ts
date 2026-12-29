import type { OoProperty, OoPropertyType } from "../model";
import { withArticle } from "./report";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** ISO 8601 with an offset: without one, the time means something else on every machine. */
const TIMESTAMP = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const NUMBER = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
const MAX_LISTED_VALUES = 10;

function isDate(text: string): boolean {
  const match = DATE.exec(text);
  if (!match) {
    return false;
  }
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC moves February 30 to March instead of rejecting it.
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isTimestamp(text: string): boolean {
  const match = TIMESTAMP.exec(text);
  return match !== null && isDate(match[1]) && !Number.isNaN(Date.parse(text));
}

/** Whether one value, as YAML or JSON reads it, fits the type. A list is checked item by item. */
export function valueFits(type: OoPropertyType, value: unknown): boolean {
  switch (type) {
    case "string":
    case "geopoint":
      return true;
    case "integer":
      return Number.isInteger(value);
    case "decimal":
    case "double":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "date":
      return typeof value === "string" && isDate(value);
    case "timestamp":
      return typeof value === "string" && isTimestamp(value);
  }
}

/** A value of `set`, which the model keeps as text, as the value it was written as. */
export function readSetValue(text: string): unknown {
  if (text === "true" || text === "false") {
    return text === "true";
  }
  return NUMBER.test(text) ? Number(text) : text;
}

const HINTS: Partial<Record<OoPropertyType, string>> = {
  date: " Write a date such as 2026-12-29.",
  timestamp: " Write a time with its offset, such as 2026-12-29T10:00:00+09:00.",
};

export function typeHint(type: OoPropertyType): string {
  return HINTS[type] ?? "";
}

/** "an integer", "a list of integer". */
export function typeText({ type, isArray }: Pick<OoProperty, "type" | "isArray">): string {
  return isArray ? `a list of ${type}` : withArticle(type);
}

/** The values of an enum; undefined for a property that takes any value of its type. */
export function enumOf(property: Pick<OoProperty, "type" | "enumValues">): readonly string[] | undefined {
  return property.type === "string" && property.enumValues?.length ? property.enumValues : undefined;
}

export function listValues(values: readonly string[]): string {
  const rest = values.length - MAX_LISTED_VALUES;
  return `${values.slice(0, MAX_LISTED_VALUES).join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`;
}
