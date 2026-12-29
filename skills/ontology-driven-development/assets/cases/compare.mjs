// Compares what an implementation did with what the example expects (caseFormat 1 of `oont export cases`).
import { isDeepStrictEqual } from "node:util";

const TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;

/** Times are compared as moments. */
function comparable(value) {
  if (Array.isArray(value)) return value.map(comparable);
  const moment = typeof value === "string" && TIMESTAMP.test(value) ? Date.parse(value) : NaN;
  return Number.isNaN(moment) ? value : { moment };
}

/** The order of linked objects says nothing; that of another list does. */
function inOrder(value, isLink) {
  const list = comparable(value);
  return isLink && Array.isArray(list) ? list.sort((a, b) => (String(a) < String(b) ? -1 : 1)) : list;
}

/** The rows of each type, in an order of their own, without the fields that the system makes. A missing link, an empty list and null are the same. */
function rows(data, ignore, links) {
  const types = Object.entries(data).filter(([, objects]) => objects.length > 0);
  return Object.fromEntries(
    types.map(([type, objects]) => [
      type,
      objects
        .map((object) => {
          const fields = Object.entries(object).filter(
            ([name, value]) => value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0) && !ignore.includes(`${type}.${name}`),
          );
          return JSON.stringify(fields.map(([name, value]) => [name, inOrder(value, links.includes(`${type}.${name}`))]).sort(([a], [b]) => (a < b ? -1 : 1)));
        })
        .sort(),
    ]),
  );
}

/** What is wrong, or undefined. `links` comes from cases.json. `result` is `{ outcome, rejectedBy?, after? }` from the adapter. */
export function problem(expected, given, result, links = []) {
  if (result?.outcome !== expected.outcome) {
    return `expected ${expected.outcome}, got ${result?.outcome}${result?.rejectedBy ? ` by ${result.rejectedBy.join(", ")}` : ""}`;
  }
  if (expected.outcome === "rejected") {
    const by = result.rejectedBy ?? [];
    if (by.length === 0 || !by.every((id) => expected.rejectedBy.includes(id))) {
      return `rejected by ${by.join(", ") || "nothing the adapter names"}, expected ${expected.rejectedBy.join(", ")}`;
    }
  }
  const after = expected.outcome === "rejected" ? given : expected.after;
  if (!after || !result.after) return undefined;
  const [want, got] = [after, result.after].map((data) => rows(data, expected.ignore ?? [], links));
  if (isDeepStrictEqual(got, want)) return undefined;
  const type = [...new Set([...Object.keys(want), ...Object.keys(got)])].find((t) => !isDeepStrictEqual(got[t], want[t]));
  const lines = (from, other, sign) => (from[type] ?? []).filter((row) => !(other[type] ?? []).includes(row)).map((row) => `\n  ${sign} ${row}`);
  return [`the ${type} data after the action differs (- expected, + actual)`, ...lines(want, got, "-"), ...lines(got, want, "+")].join("");
}

/** Why the data after the action was not compared, or undefined. */
export function notCompared(expected, result) {
  if (expected.afterOmitted) return `The data afterwards is not compared: ${expected.afterOmitted}`;
  return result?.after ? undefined : "The data afterwards is not compared: the adapter does not return it.";
}
