// Ontology: actionTypes.askQuestions
import Ajv from "ajv";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { parseQuestions } from "./questionFile";

/** REQ-090: the file of questions, and the JSON Schema for it. */
const schema = JSON.parse(readFileSync(join(__dirname, "..", "..", "schemas", "ontology-questions.schema.json"), "utf8")) as object;
const fitsSchema = new Ajv({ strict: false }).compile(schema);
const START = "ontologyQuestions: 1\nontology: app.oont.yaml\n";
const actions = (rest: string): string => `${START}questions: { q: { ask: Which?, find: actionTypes, ${rest} } }\n`;
const properties = (rest: string): string => `${START}questions: { q: { ask: Which?, find: properties, ${rest} } }\n`;

describe("REQ-090 askQuestions: the file of questions", () => {
  it("REQ-090 askQuestions: reads every field, one value or a list", () => {
    const text = `${START}questions:
  money:
    ask: Which actions change money?
    find: actionTypes
    where:
      sets: { unit: JPY, property: [Claim.amount] }
      creates: Claim
      modifies: [Claim]
      deletes: [Claim]
      allowedFrom: { Claim.status: [paid, approved], Claim.level: 3 }
      callers: agent
      reversible: false
      approval: reviewer
      trigger: [event]
      requirements: REQ-001
    without: [approval]
    reviewed:
      pay: { fingerprint: "1:643546cae0da", on: 2026-12-02 }
      fix: { fingerprint: 1:111111111111 }
  bare:
    ask: Which numbers have no unit?
    find: properties
    where: { type: [integer, decimal], objectType: Claim, unit: JPY }
    without: unit
    expect: []
  open: { ask: Which?, find: properties, without: [enum, description] }
`;
    expect(fitsSchema(parse(text))).toBe(true);
    const parsed = parseQuestions(text);
    if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
    const [money, bare, open] = parsed.file.questions;
    expect(money).toEqual({
      name: "money",
      ask: "Which actions change money?",
      find: "actionTypes",
      where: {
        sets: { unit: ["JPY"], property: ["Claim.amount"] },
        creates: ["Claim"],
        modifies: ["Claim"],
        deletes: ["Claim"],
        allowedFrom: [
          { objectType: "Claim", property: "status", values: ["paid", "approved"] },
          { objectType: "Claim", property: "level", values: ["3"] },
        ],
        callers: ["agent"],
        reversible: false,
        approval: ["reviewer"],
        trigger: ["event"],
        requirements: ["REQ-001"],
      },
      without: ["approval"],
      confirmed: { kind: "reviewed", entries: new Map([["pay", { fingerprint: "1:643546cae0da", on: "2026-12-02" }], ["fix", { fingerprint: "1:111111111111" }]]) },
    });
    expect(bare).toMatchObject({ find: "properties", where: { type: ["integer", "decimal"], objectType: ["Claim"], unit: ["JPY"] }, without: ["unit"], confirmed: { kind: "expect", names: [] } });
    expect(open).toMatchObject({ without: ["enum", "description"] });
    expect(open.confirmed).toBeUndefined();
  });

  const ok = "where: { creates: A }";
  it.each([
    ["an empty file", "# nothing\n", "The file must be a mapping."],
    ["no version", "ontology: a\nquestions: { q: { ask: a, find: properties, without: unit } }\n", "ontologyQuestions is missing. Write ontologyQuestions: 1."],
    ["another version", "ontologyQuestions: 2\nontology: a\nquestions: { q: { ask: a, find: properties, without: unit } }\n", "ontologyQuestions must be 1, the version of this file."],
    ["no ontology", "ontologyQuestions: 1\nquestions: { q: { ask: a, find: properties, without: unit } }\n", "ontology is missing."],
    ["no questions", `${START}questions: {}\n`, "questions must be a mapping with at least one question."],
    ["a command", `${START}run: npm test\nquestions: { q: { ask: a, find: properties, without: unit } }\n`, 'The file has an unknown field "run".'],
    ["a name with a hyphen", `${START}questions: { my-q: { ask: a, find: properties, without: unit } }\n`, '"my-q" cannot name a question. Use letters, digits and _, and start with a letter.'],
    ["a question without a value", `${START}questions: { q: }\n`, "questions.q must be a mapping."],
    ["an empty question", `${START}questions: { q: {} }\n`, "questions.q is empty."],
    ["no ask", `${START}questions: { q: { find: actionTypes, ${ok} } }\n`, "questions.q.ask is missing."],
    ["another find", `${START}questions: { q: { ask: a, find: linkTypes, ${ok} } }\n`, "questions.q.find must be actionTypes or properties."],
    ["no condition", `${START}questions: { q: { ask: a, find: actionTypes } }\n`, "questions.q needs a condition in where or without."],
    ["an empty where", actions("where: {}"), "questions.q needs a condition in where or without."],
    ["a where without a value", actions("where: "), "questions.q.where must be a mapping."],
    ["an unknown condition", actions("where: { set: { unit: JPY } }"), 'questions.q.where has an unknown field "set". Did you mean "sets"?'],
    ["a condition of the other find", properties("where: { creates: A }"), 'questions.q.where has an unknown field "creates".'],
    ["an empty sets", actions("where: { sets: {} }"), "questions.q.where.sets needs property or unit."],
    ["an empty list", actions("where: { creates: [] }"), "questions.q.where.creates must be a value or a list of values."],
    ["a condition without a value", actions("where: { creates: }"), "questions.q.where.creates must be a value or a list of values."],
    ["a property without its type", actions("where: { sets: { property: amount } }"), "questions.q.where.sets.property needs names such as Booking.price."],
    ["states of no property", actions("where: { allowedFrom: { status: [paid] } }"), "questions.q.where.allowedFrom must be a mapping such as { Booking.status: [reserved] }."],
    ["states without a value", actions("where: { allowedFrom: { A.status: [] } }"), "questions.q.where.allowedFrom.A.status must be a value or a list of values."],
    ["an unknown caller", actions("where: { callers: [agnt] }"), 'questions.q.where.callers has an unknown value "agnt". Use user, agent or system.'],
    ["reversible as text", actions('where: { reversible: "no" }'), "questions.q.where.reversible must be true or false."],
    ["an unknown property type", properties("where: { type: int }"), 'questions.q.where.type has an unknown value "int". Use string, integer, decimal, double, boolean, date, timestamp or geopoint.'],
    ["an unknown field in without", actions("without: [unit]"), 'questions.q.without has an unknown value "unit". Use approval, allowedFrom, reversible or trigger.'],
    ["both answers", actions(`${ok}, expect: [], reviewed: {}`), "questions.q has expect and reviewed. Write one of them."],
    ["reviewed properties", properties("without: unit, reviewed: {}"), "questions.q.reviewed works only with find: actionTypes, because properties have no fingerprint. Write expect."],
    ["expect without a value", actions(`${ok}, expect: `), "questions.q.expect must be a list of names. Write [] when there should be none."],
    ["a name twice", actions(`${ok}, expect: [a, a]`), "questions.q.expect names a twice."],
    ["reviewed as a list", actions(`${ok}, reviewed: [a]`), "questions.q.reviewed must be a mapping of names. Write {} when there should be none."],
    ["no fingerprint", actions(`${ok}, reviewed: { a: { on: 2026-12-02 } }`), "questions.q.reviewed.a.fingerprint is missing."],
    ["a short fingerprint", actions(`${ok}, reviewed: { a: { fingerprint: "1:abc" } }`), 'questions.q.reviewed.a.fingerprint must look like "1:3f9c0a12b4de". oont questions writes it.'],
    ["the date to fill in", actions(`${ok}, reviewed: { a: { fingerprint: "1:643546cae0da", on: <date> } }`), "questions.q.reviewed.a.on must be a day such as 2026-12-02."],
    ["a key that is a list", actions(`${ok}, expect: [], [expect]: [a, b]`), "questions.q has a name that is not text."],
    ["a person", actions(`${ok}, reviewed: { a: { fingerprint: "1:643546cae0da", by: me } }`), 'questions.q.reviewed.a has an unknown field "by".'],
  ])("REQ-090, REQ-051 askQuestions: refuses %s", (_, text, problem) => {
    expect(parseQuestions(text)).toEqual({ ok: false, problems: [problem] });
    expect(fitsSchema(parse(text))).toBe(false);
  });

  it("REQ-090, REQ-051 askQuestions: refuses text that is not YAML", () => {
    const result = parseQuestions("ontologyQuestions: 1\nquestions: [\n");
    expect(!result.ok && result.problems.join(" ")).toMatch(/line \d/);
  });
});
