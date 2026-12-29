// Ontology: actionTypes.diagnoseDocument
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkObjectOntology } from "./check";
import { parseObjectOntology } from "./parse";

interface Parts {
  validations?: string;
  examples?: string;
  head?: string;
  objects?: string;
}

const document = ({
  validations = '      - { id: capacity, description: Fits., expr: "attendees <= room.capacity" }\n',
  examples = "      - { name: Fits, expect: accepted }\n",
  head = "exprLanguage: cel\n",
  objects = "",
}: Parts = {}): string => `objectOntology: 1
${head}name: Rooms
interfaces:
  Place: { properties: { capacity: integer } }
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string, boss: string } }
  Desk: { primaryKey: deskId, implements: [Place], properties: { deskId: string, capacity: integer } }
  Room:
    primaryKey: roomId
    implements: [Place]
    properties: { roomId: string, capacity: integer, price: decimal, opened: date, tags: "string[]", constructor: string }
  Booking:
    primaryKey: bookingId
    properties: { bookingId: string, startsAt: timestamp, checkedInAt: timestamp, status: string }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
  boss:
    from: { objectType: Member, name: manager, cardinality: one }
    to: { objectType: Member, name: reports, cardinality: many }
    foreignKey: Member.boss
actionTypes:
  reserve:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
      attendees: { type: integer }
      note: { type: string }
      place: { type: objectRef, objectType: Place }
      others: { type: "objectRef[]", objectType: Member }
      me: { type: objectRef, objectType: Member, from: actor }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
    validations:
${validations}    exampleDefaults: { now: "2026-11-19T15:00:00+09:00", actor: M-1, input: { room: R-1, attendees: 4 } }
    examples:
${examples}objects:
  Member: [{ memberId: M-1, boss: M-2 }, { memberId: M-2 }]
  Desk: [{ deskId: D-1, capacity: 1 }]
  Room: [{ roomId: R-1, capacity: 4, price: 0.3, opened: 2026-11-01, tags: [quiet, big] }, { roomId: R-2, capacity: 8 }]
  Booking: [{ bookingId: B-1, room: R-1, startsAt: "2026-11-19T15:00:00+09:00", status: reserved }]
${objects}`;

const validation = (expr: string, id = "rule"): string => `      - { id: ${id}, description: Rule., expr: ${JSON.stringify(expr)} }\n`;
const IGNORED = new Set(["validation-example-missing", "enum-value-unreachable"]);
const found = (parts: Parts): string[] =>
  checkObjectOntology(document(parts))
    .diagnostics.filter((d) => !IGNORED.has(d.code))
    .map((d) => `${d.severity} ${d.code}: ${d.message}`);
/** Whether the expression is true, with the usual data. */
const holds = (expr: string, input = ""): boolean => {
  const result = found({ validations: validation(expr), examples: `      - { name: a, ${input ? `input: { ${input} }, ` : ""}expect: accepted }\n` });
  if (result.length > 0 && !result[0].startsWith("error example-mismatch")) {
    throw new Error(result.join("\n"));
  }
  return result.length === 0;
};

describe("examples against the expressions", () => {
  it("REQ-078 diagnoseDocument: tells when the result is not what the example expects, with the values", () => {
    expect(found({})).toEqual([]);
    const text = document({ examples: "      - { name: One more, input: { attendees: 5 }, expect: accepted }\n" });
    const [diagnostic] = checkObjectOntology(text).diagnostics.filter((d) => d.code === "example-mismatch");
    expect(diagnostic).toMatchObject({
      severity: "error",
      message: 'Example "One more" expects accepted, but capacity is false: attendees <= room.capacity (attendees = 5, room.capacity = 4).',
    });
    expect(text.slice(diagnostic.range.start, diagnostic.range.end)).toBe("accepted");
  });

  it("REQ-078 diagnoseDocument: the false conditions must be exactly those of rejectedBy", () => {
    const validations = validation("attendees < 5", "few") + validation("attendees < 4", "fewer");
    const run = (expected: string): string[] => found({ validations, examples: `      - { name: a, input: { attendees: 5 }, expect: { rejectedBy: [${expected}] } }\n` });
    expect(run("few, fewer")).toEqual([]);
    expect(run("few")).toEqual(["error example-mismatch: Example \"a\" expects rejectedBy: [few], but fewer is false: attendees < 4 (attendees = 5)."]);
    expect(found({ validations, examples: "      - { name: a, input: { attendees: 4 }, expect: { rejectedBy: [few, fewer] } }\n" })).toEqual([
      'error example-mismatch: Example "a" expects rejectedBy: [few, fewer], but few is true: attendees < 5 (attendees = 4).',
    ]);
  });

  it("REQ-078 diagnoseDocument: parsing alone does not evaluate, so that the diagram can still be edited", () => {
    const text = document({ examples: "      - { name: a, input: { attendees: 5 }, expect: accepted }\n" });
    expect(parseObjectOntology(text).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(checkObjectOntology("- not an ontology").ontology).toBeUndefined();
  });

  it.each([
    ["an earlier time", "now == timestamp('2026-11-19T06:00:00Z')", true],
    ["a length of time", "now - room.bookings[0].startsAt <= duration('0s')", true],
    ["a link and back", "room.bookings[0].room == room", true],
    ["a link by its foreign key", "me.manager.memberId == 'M-2' && me.manager.reports[0] == me", true],
    ["a link that is not there", "has(me.manager.manager)", false],
    ["no linked objects", "me.reports.size() == 0", true],
    ["an object in a list", "room.bookings.exists(b, b.room == room)", true],
    ["a list of values", "'quiet' in room.tags && !('dark' in room.tags)", true],
    ["a decimal", "room.price == 0.3", true],
    ["decimals are not exact", "0.1 + 0.2 <= room.price", false],
    ["a date", "room.opened < date('2026-11-02') && room.opened == date('2026-11-01')", true],
    ["the date in a time zone", "dateIn(timestamp('2026-11-18T15:00:00Z'), 'Asia/Tokyo') == date('2026-11-19') && attendees == 4", true],
    ["days between", "daysBetween(room.opened, dateIn(now, 'Asia/Tokyo')) == 18", true],
    ["a distance", "abs(attendees - 9) == 5 && abs(room.price - 1.3) == 1.0", true],
    ["a missing value next to a true one", "note == 'x' || attendees == 4", true],
    ["nested loops", "room.bookings.all(a, room.bookings.filter(b, b == a).size() == 1)", true],
    ["lists that are equal", "room.tags.map(t, t) == room.tags && room.tags + ['x'] != room.tags", true],
    ["a list in parentheses", "(room.tags + ['x']).exists_one(t, t == 'x')", true],
  ])("REQ-078 diagnoseDocument: %s", (_, expr, expected) => {
    expect(holds(expr)).toBe(expected);
  });

  it("REQ-075 diagnoseDocument: has(params.x) tells whether the input was passed", () => {
    expect(holds("has(params.note)")).toBe(false);
    expect(holds("has(params.note)", "note: ''")).toBe(true);
    expect(holds("!has(params.note) || note.size() > 0", "note: x")).toBe(true);
    expect(holds("!has(params.note) || note.size() > 0", "note: ''")).toBe(false);
    expect(holds("params.room == room && params.room.bookings[0].room == params.room")).toBe(true);
    expect(() => holds("params.note == 'x'")).toThrow("params.note has no value. Use has(params.note).");
  });

  it.each([
    ["now", "has(params.now) && params.now == 'x'", "now: x"],
    ["constructor", "constructor == 'b' && has(params.room)", "constructor: b"],
    ["constructor", "has(params.room)", ""],
    ["toString", "!has(params.toString)", ""],
  ])("REQ-075 diagnoseDocument: params with a parameter named %s: %s", (name, expr, input) => {
    const text = document({ validations: validation(expr), examples: `      - { name: a, ${input ? `input: { ${input} }, ` : ""}expect: accepted }\n` }).replace("      note: ", `      ${name}: { type: string }\n      note: `);
    const messages = checkObjectOntology(text).diagnostics.filter((d) => d.code.startsWith("example-") && d.severity === "error").map((d) => d.message);
    expect(messages).toEqual([]);
  });

  it("REQ-075 diagnoseDocument: a parameter named params that is not passed has no value", () => {
    const text = document({ validations: validation("params == 'x'"), examples: "      - { name: a, expect: accepted }\n" }).replace("      note: ", "      params: { type: string }\n      note: ");
    const [error] = checkObjectOntology(text).diagnostics.filter((d) => d.code === "example-expr-error");
    expect(error.message).toContain("params has no value, because the example does not pass it.");
  });

  it("REQ-078 diagnoseDocument: a parameter with an interface, and one with a list", () => {
    expect(holds("place.capacity == 1 && place != room", "place: D-1")).toBe(true);
    expect(holds("place == room", "place: R-1")).toBe(true);
    expect(holds("others.exists(o, o == me) && others.size() == 2", "others: [M-1, M-2]")).toBe(true);
  });

  it("REQ-078 diagnoseDocument: given is used for its example only", () => {
    const examples =
      "      - { name: Smaller, given: { Room: [{ roomId: R-1, capacity: 3 }] }, expect: { rejectedBy: [capacity] } }\n" +
      "      - { name: As in objects, expect: accepted }\n";
    expect(found({ examples })).toEqual([]);
  });

  it("REQ-078 diagnoseDocument: tells when an expression uses a value that is not there", () => {
    const run = (expr: string): string[] => found({ validations: validation(expr), examples: "      - { name: a, expect: accepted }\n" });
    expect(run("room.bookings[0].checkedInAt < now")).toEqual([
      'error example-expr-error: Example "a": rule failed: room.bookings[0].checkedInAt has no value. Use has(room.bookings[0].checkedInAt).',
    ]);
    expect(run("note == 'x'")).toEqual(['error example-expr-error: Example "a": rule failed: note has no value, because the example does not pass it.']);
    expect(run("room.constructor == 'x'")[0]).toContain("example-expr-error");
    expect(run("1 / (attendees - 4) == 1")[0]).toMatch(/example-expr-error: Example "a": rule failed: .*zero/);
    expect(run("dateIn(now, 'Tokyo') == room.opened")[0]).toContain('"Tokyo" is not a time zone');
  });
});

describe("what is not evaluated", () => {
  it("REQ-078 diagnoseDocument: tells about conditions without an expression and with matches, and compares the rest", () => {
    const validations = "      - { id: polite, description: Be polite. }\n" + validation("room.roomId.matches('^(a+)+$')", "code") + validation("attendees < 4", "few");
    expect(found({ validations, examples: "      - { name: a, expect: { rejectedBy: [polite] } }\n" })).toEqual([
      "info validation-no-expr: 1 of 3 validations of reserve has no expr: polite.",
      "error example-mismatch: Example \"a\" expects rejectedBy: [polite], but few is false: attendees < 4 (attendees = 4).",
      "info example-not-evaluated: 2 of 3 validations of reserve were not compared with its examples: polite (no expr), code (uses matches).",
    ].map((line) => (line.startsWith("info validation-no-expr") ? expect.stringContaining("validation-no-expr") : line)));
  });

  it("REQ-078 diagnoseDocument: tells when the file does not say that the expressions are CEL", () => {
    expect(found({ head: "", examples: "      - { name: a, input: { attendees: 5 }, expect: accepted }\n" })).toEqual([
      "info example-not-evaluated: The examples of reserve were not compared with its validations, because the file does not say exprLanguage: cel.",
    ]);
  });

  it("REQ-078 diagnoseDocument: an example or an expression with a mistake gives only that", () => {
    expect(found({ examples: "      - { name: a, input: { attendees: five }, expect: accepted }\n" })).toHaveLength(1);
    expect(found({ examples: "      - { name: a, input: { attendees: 5 }, expect: { rejectedBy: [capasity] } }\n" })).toHaveLength(1);
    expect(found({ validations: validation("attendees <= room.capasity"), examples: "      - { name: a, expect: accepted }\n" })).toHaveLength(1);
  });

  it.each([
    ["loops over objects", "room.bookings.all(a, room.bookings.all(b, room.bookings.all(c, a.status == c.status)))"],
    ["loops over one list", "[room.bookings].all(l, l.all(a, l.all(b, l.all(c, true))))"],
    ["a search in a loop", "[room.bookings].all(l, l.all(a, l.all(b, l.all(c, c in l))))"],
    ["a day in a time zone", "room.bookings.all(a, room.bookings.all(b, dateIn(now, 'Asia/Tokyo') > date('2000-01-01')))"],
    ["an hour in a time zone", "room.bookings.all(a, room.bookings.all(b, now.getHours('Asia/Tokyo') >= 0))"],
    ["a search in a value of an unknown type", "room.bookings.all(a, room.bookings.all(b, a in dyn(room.bookings)))"],
    ["a search in a long text", `room.bookings.all(a, room.bookings.all(b, !'${"a".repeat(20_000)}'.contains('b')))`],
    ["loops that hide their errors", "room.bookings.exists(a, room.bookings.exists(b, room.bookings.exists(c, a.status == 'x' || c.status == 'x'))) || true"],
  ])("REQ-078 diagnoseDocument: stops after a number of steps: %s", (_, expr) => {
    const bookings = Array.from({ length: 1500 }, (_unused, i) => `    - { bookingId: X-${i}, room: R-1, status: a }`).join("\n");
    const objects = document().split("  Booking: [")[0].split("objects:\n")[1];
    const text = `${document({ validations: validation(expr), examples: "      - { name: a, expect: accepted }\n" }).split("objects:\n")[0]}objects:\n${objects}  Booking:\n${bookings}\n`;
    const result = checkObjectOntology(text).diagnostics.filter((d) => d.code.startsWith("example-"));
    expect(result.map((d) => `${d.severity} ${d.message}`)).toEqual([
      "info Not all examples of reserve were compared with its validations: the examples of the file take more than 1,000,000 steps.",
    ]);
  }, 30_000);
});

describe("examples with unusual data", () => {
  it("REQ-078 diagnoseDocument: says when an expression is too deeply nested", () => {
    const deep = `room.tags${" + room.tags".repeat(248)} != []`;
    expect(found({ validations: validation(deep) + validation("attendees < 4", "few") })).toEqual([
      "error example-mismatch: Example \"Fits\" expects accepted, but few is false: attendees < 4 (attendees = 4).",
      "info example-not-evaluated: 1 of 2 validations of reserve were not compared with its examples: rule (too deeply nested).",
    ]);
  });

  it("REQ-078 diagnoseDocument: counts what may be a list, and leaves its value as it is", () => {
    expect(holds("4 in dyn([4]) && dyn([1]) + dyn([2]) == dyn([1, 2]) && dyn(attendees) == 4")).toBe(true);
    expect(holds("'loud' in dyn(room.tags)")).toBe(false);
  });

  it("REQ-078 diagnoseDocument: a link has its foreign key, whichever side has it", () => {
    const moved = (given: string): string[] =>
      found({ validations: validation("me.boss == me.manager.memberId && me.boss == 'M-3'"), examples: `      - { name: a, expect: accepted, given: { Member: [${given}] } }\n` });
    expect(moved("{ memberId: M-3, reports: [M-1] }")).toEqual([]);
    expect(moved("{ memberId: M-3 }, { memberId: M-1, manager: M-3 }")).toEqual([]);
    expect(moved("{ memberId: M-3 }, { memberId: M-1, boss: M-3 }")).toEqual([]);
    expect(moved("{ memberId: M-3 }, { memberId: M-1, boss: null }")).toEqual([
      'error example-expr-error: Example "a": rule failed: me.boss has no value. Use has(me.boss).',
    ]);
  });

  it("REQ-078 diagnoseDocument: does not compare when not all objects are read", () => {
    const rooms = Array.from({ length: 5000 }, (_, i) => `    - { roomId: X-${i} }`).join("\n");
    const text = `${document().split("objects:\n  Member")[0]}objects:\n  Room:\n${rooms}\n    - { roomId: R-1, capacity: 1 }\n`;
    expect(checkObjectOntology(text).diagnostics.filter((d) => d.code.startsWith("example-")).map((d) => `${d.severity} ${d.message}`)).toEqual([
      "info The examples of reserve were not compared with its validations, because only the first 5000 objects of the file are read.",
    ]);
  });
});

describe("the examples of the meeting room", () => {
  const FIXTURE = readFileSync(join(__dirname, "..", "..", "vscode", "samples", "room-booking.oont.yaml"), "utf8");
  const mismatches = (text: string): number => checkObjectOntology(text).diagnostics.filter((d) => d.code === "example-mismatch").length;

  it("REQ-078 diagnoseDocument: 28 examples fit the expressions", () => {
    const { ontology, diagnostics } = checkObjectOntology(FIXTURE);
    expect(ontology!.actionTypes.flatMap((a) => a.examples ?? [])).toHaveLength(28);
    expect(diagnostics.map((d) => d.code)).toEqual([]);
  });

  it.each([
    ["attendees <= room.capacity", "attendees < room.capacity"],
    ["attendees <= room.capacity", "attendees > room.capacity"],
    ["attendees <= room.capacity", "attendees == 1"],
    ["endsAt > startsAt", "endsAt >= startsAt"],
    ["b.startsAt < endsAt", "b.startsAt <= endsAt"],
    ["now < booking.startsAt", "now <= booking.startsAt"],
    [">= duration('15m')", "> duration('15m')"],
    ["requestedBy.role == 'admin'", "requestedBy.role != 'admin'"],
  ])("REQ-078 diagnoseDocument: notices %s written as %s", (right, wrong) => {
    expect(FIXTURE).toContain(right);
    expect(mismatches(FIXTURE.replace(right, wrong))).toBeGreaterThan(0);
  });
});
