// Ontology: actionTypes.diagnoseDocument
import { describe, expect, it } from "vitest";
import { createChecker } from "./cel";
import type { ExprObjectType, ExprType } from "./celEnvironment";
import { syntaxHint } from "./expressionHints";

const one = (type: ExprType["type"], objectType?: string): ExprType => ({ type, isArray: false, objectType });
const many = (objectType: string): ExprType => ({ type: "objectRef", isArray: true, objectType });

const check = createChecker(
  new Map<string, ExprObjectType>([
    ["Room", { fields: new Map([["bookings", many("Booking")], ["status", one("string")], ["price", one("decimal")]]) }],
    ["Booking", { fields: new Map([["startsAt", one("timestamp")], ["checkedInAt", one("timestamp")], ["x", one("boolean")]]) }],
    ["Item", { fields: new Map([["available", one("boolean")]]) }],
    ["Machine", { fields: new Map() }],
    ["Part", { fields: new Map([["fits", many("Machine")]]) }],
  ]),
);
const variables = new Map<string, ExprType>([
  ["room", one("objectRef", "Room")],
  ["booking", one("objectRef", "Booking")],
  ["items", many("Item")],
  ["part", one("objectRef", "Part")],
  ["machine", one("objectRef", "Machine")],
  ["attendees", one("integer")],
  ["price", one("decimal")],
  ["placedOn", one("date")],
  ["from", one("timestamp")],
  ["to", one("timestamp")],
  ["name", one("string")],
  ["a", one("integer")],
  ["ok", one("boolean")],
]);

function found(expression: string): string[] {
  return check(expression, variables).map(({ message, start, end }) => `${expression.slice(start, end)} | ${message}`);
}

describe("REQ-075 diagnoseDocument: says how to write", () => {
  it.each([
    ["none(room.bookings, b => b.x)", '=> | CEL has no "=>". Write !room.bookings.exists(b, b.x).'],
    ["all(items, item => item.available)", '=> | CEL has no "=>". Write items.all(item, item.available).'],
    ["ok && any(room.bookings, (b) => (b.x || ')' == name)) && ok", "=> | CEL has no \"=>\". Write room.bookings.exists(b, (b.x || ')' == name))."],
    ["room.bookings.some(b => b.x)", '=> | CEL has no "=>". Write room.bookings.exists(b, b.x).'],
    ["none(room.bookings, b => any(items, i => i.available))", '=> | CEL has no "=>". Write list.exists(item, condition).'],
    ["room.bookings[0].others.some(b => b.x)", '=> | CEL has no "=>". Write list.exists(item, condition).'],
    ["attendees => 1", '=> | CEL has no "=>". Use >= to compare, or list.exists(item, condition) for a list.'],
    ["ok && (attendees => 1)", '=> | CEL has no "=>". Use >= to compare, or list.exists(item, condition) for a list.'],
    ["name !== 'x'", "!== | Use != to compare."],
    ["attendees =< 5", "=< | Use <= to compare."],
    ["name not in ['a']", "not in | Write !(item in list)."],
    ["room.status = 'active'", "= | Use == to compare."],
    ["room.status === 'active'", "=== | Use == to compare."],
    ["attendees > 0 and a > 0", 'and | Use && instead of "and".'],
    ["attendees > 0 OR a > 0", 'OR | Use || instead of "OR".'],
    ["ok and ok", 'and | Use && instead of "and".'],
    ["not ok", 'not | Use ! instead of "not".'],
    ["ok && not (a > 1)", 'not (a > 1) | Use ! instead of "not".'],
    ["now() < booking.startsAt", "now() | now is a variable. Remove the parentheses."],
    ["minutesBetween(from, to) >= 15", "minutesBetween(from, to) | Write to - from >= duration('15m')."],
    ["ok && minutesBetween(from, to) < 30 && ok", "minutesBetween(from, to) | Write to - from < duration('30m')."],
    ["hoursBetween(from, now + duration('1h')) >= 2", "hoursBetween(from, now + duration('1h')) | Write (now + duration('1h')) - from >= duration('2h')."],
    ["abs(minutesBetween(from, to)) <= 15", "minutesBetween(from, to) | Subtract the times: to - from. Compare the result with a duration, such as duration('15m')."],
    ["!(minutesBetween(from, to) + 1 > 15)", "minutesBetween(from, to) | Subtract the times: to - from. Compare the result with a duration, such as duration('15m')."],
    ["daysSince(placedOn) <= 30", "daysSince(placedOn) | Write daysBetween(placedOn, dateIn(now, 'Asia/Tokyo'))."],
    ["count(room.bookings) > 1", "count(room.bookings) | Use room.bookings.size()."],
    ["len(name) > 1", "len(name) | Use name.size()."],
    ["contains(part.fits, machine)", "contains(part.fits, machine) | Write machine in part.fits."],
    ["contains(name, 'a')", "contains(name, 'a') | Write name.contains('a')."],
    ["$attendees > 1", '$attendees | Write the parameter name without "$".'],
    ["price == 1", "price == 1 | price is a decimal. Write 1.0."],
    ["-3 < room.price * 1.0 && 2 * room.price > 1.0", "2 * room.price | room.price is a decimal. Write 2.0."],
    ["booking.checkedInAt == null", "booking.checkedInAt == null | Use !has(booking.checkedInAt)."],
    ["null != booking.checkedInAt", "null != booking.checkedInAt | Use has(booking.checkedInAt)."],
    ["attendees == null", "attendees == null | Use !has(params.attendees)."],
    ["null != name", "null != name | Use has(params.name)."],
    ["ok && has(name)", "name | has() takes a value after a dot. Use has(params.name)."],
    ["placedOn < now", "placedOn < now | Compare dates: placedOn < dateIn(now, 'Asia/Tokyo')."],
    ["now >= placedOn", "now >= placedOn | Compare dates: dateIn(now, 'Asia/Tokyo') >= placedOn."],
    ["now - from > duration('1d')", "'1d' | Durations have no days. Write duration('24h')."],
    ["now - from > duration('30d')", "'30d' | Durations have no days. Write duration('720h')."],
  ])("%s", (expression, expected) => {
    expect(found(expression)).toEqual([expected]);
  });

  it.each(["だいたい定員くらい", "attendees は1以上", "定員以下(目安)。", "about the capacity", "booking is cancelled", "guests and capacity match"])("moves a note to the description: %s", (expression) => {
    expect(found(expression)[0]).toContain("This is not a CEL expression. If it is a note, move it to description and remove expr.");
  });

  it.each([
    ["later(now)", "later(now) | found no matching overload for 'later(timestamp)'"],
    ["attendees == name", "attendees == name | no such overload: int == string"],
    ["hoursBetween(placedOn, placedOn) > 2", "x | found no matching overload for 'hoursBetween(date, date)'"],
    ["count(a) > 1", "x | found no matching overload for 'count(int)'"],
    ["contains(a, 1)", "x | found no matching overload for 'contains(int, int)'"],
    ["price % 2 == 0.0", "x | no such overload: double % int"],
    ["room.status is active", "x | Unexpected character: 's'"],
    ["price > 1.0 かつ ok", "x | Unexpected character: か"],
    ["a >== 1", "x | Unexpected character: ="],
    ["now == null", "now == null | no such overload: timestamp == null"],
    ["has(now)", "now | has() invalid argument"],
    ["items.exists(a, a == null)", "a == null | no such overload: Item == null"],
    ["attendees == price", "attendees == price | no such overload: int == double"],
    ["(ok", "k | Expected RPAREN, got EOF"],
  ])("and keeps the message of the library for anything else: %s", (expression, expected) => {
    const [line] = found(expression);
    expect(line.split(" | ")[1]).toBe(expected.split(" | ")[1]);
  });
});

it("REQ-075 diagnoseDocument: what a message says to write is valid itself", () => {
  const expressions = [
    "none(room.bookings, b => b.x)",
    "ok && any(room.bookings, (b) => (b.x || ')' == name)) && ok",
    "room.bookings.some(b => b.x)",
    "minutesBetween(from, to) <= 15",
    "hoursBetween(from, now + duration('1h')) >= 2",
    "contains(part.fits, machine)",
    "contains(name, 'a')",
  ];
  const suggestions = expressions.map((expression) => /Write (.*)\.$/.exec(found(expression)[0])?.[1] ?? "no suggestion");
  expect(suggestions.flatMap(found)).toEqual([]);
  expect(found("daysBetween(placedOn, dateIn(now, 'Asia/Tokyo')) <= 30")).toEqual([]);
});

it.each([`${"a.".repeat(20_000)}b => 1`, `f(${" ".repeat(20_000)}=> 1`, `${"a ".repeat(20_000)}=> 1`])("REQ-075 diagnoseDocument: a very long expression takes no time (%#)", (expression) => {
  const started = performance.now();
  syntaxHint(expression, expression.indexOf("=>"));
  expect(performance.now() - started).toBeLessThan(200);
});
