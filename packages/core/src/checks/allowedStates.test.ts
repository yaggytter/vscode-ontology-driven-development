import { describe, expect, it } from "vitest";
import { checkObjectOntology } from "../check";

// Ontology: actionTypes.diagnoseDocument

interface Parts {
  allowed?: string;
  validations?: string;
  examples?: string;
  head?: string;
  returnSets?: string;
}

const RESERVED = `      - { id: isReserved, description: d, expr: "loan.status == 'reserved'" }\n`;

const file = ({ allowed = "[reserved]", validations = RESERVED, examples = "", head = "exprLanguage: cel\n", returnSets = "status: returned" }: Parts = {}): string => `objectOntology: 1
${head}name: Loans
objectTypes:
  Loan:
    primaryKey: loanId
    properties:
      loanId: { type: string }
      status: { type: string, enum: [reserved, out, returned] }
      wanted: { type: string, enum: [reserved, out, returned] }
      startsAt: { type: timestamp }
linkTypes:
  sibling:
    from: { objectType: Loan, name: siblings, cardinality: many }
    to: { objectType: Loan, name: siblingOf, cardinality: many }
actionTypes:
  reserve:
    parameters: { loanId: { type: string } }
    rules: [{ op: createObject, objectType: Loan, set: { loanId: $loanId, status: reserved } }]
  handOut:
    allowedFrom:
      loan: { status: ${allowed} }
    parameters:
      loan: { type: objectRef, objectType: Loan, required: true }
      other: { type: objectRef, objectType: Loan }
      force: { type: boolean }
    rules: [{ op: modifyObject, objectType: Loan, object: loan, set: { status: out } }]
${validations ? `    validations:\n${validations}` : ""}${examples ? `    examples:\n${examples}` : ""}  giveBack:
    parameters: { loan: { type: objectRef, objectType: Loan, required: true } }
    rules: [{ op: modifyObject, objectType: Loan, object: loan, set: { ${returnSets} } }]
objects:
  Loan: [{ loanId: L-1, status: reserved, wanted: out, startsAt: "2026-01-05T10:00:00Z" }, { loanId: L-2, status: out, wanted: reserved, startsAt: "2026-01-05T10:00:00Z" }]
`;

function found(parts: Parts): string[] {
  const text = file(parts);
  return checkObjectOntology(text)
    .diagnostics.filter((d) => d.severity !== "info" || d.code === "allowed-from-unreachable")
    .map((d) => `${text.slice(0, d.range.start).split("\n").length} ${d.severity} ${d.code}: ${d.message}`);
}

const ex = (expr: string): string => `      - { description: d, expr: "${expr}" }\n`;
const missing = (values: string): string => `22 warning allowed-from-mismatch: allowedFrom of handOut does not name loan.status ${values}, but no validation always rejects it.`;
const rejected = (value: string, expr: string): string => `22 warning allowed-from-mismatch: handOut allows loan.status ${value}, but a validation always rejects it: ${expr}.`;

describe("REQ-081 diagnoseDocument: allowedFrom and the expressions", () => {
  it("REQ-081 diagnoseDocument: says nothing when they agree", () => {
    expect(found({})).toEqual([]);
  });

  it("REQ-081 diagnoseDocument: warns about a state too many and a state too few", () => {
    expect(found({ allowed: "[reserved, out]" })).toEqual([rejected('"out"', "loan.status == 'reserved'")]);
    expect(found({ allowed: "[reserved]", validations: ex("loan.status != 'returned'") })).toEqual([missing('"out"')]);
    expect(found({ allowed: "[returned]" })).toEqual([rejected('"returned"', "loan.status == 'reserved'"), missing('"reserved"')]);
    expect(found({ validations: "" })).toEqual([missing('"out" or "returned"')]);
  });

  it.each([
    ["!=", "loan.status != 'out' && loan.status != 'returned'"],
    ["in", "loan.status in ['reserved']"],
    ["not in", "!(loan.status in ['out', 'returned'])"],
    ["? :", "loan.status == 'out' ? false : loan.status != 'returned'"],
    ["the other way round", "'reserved' == loan.status"],
    ["a condition with other values", "loan.status == 'reserved' && now < loan.startsAt"],
    ["has", "has(loan.status) && loan.status == 'reserved'"],
    ["brackets", "loan['status'] == 'reserved'"],
    ["params", "params.loan.status == 'reserved'"],
    ["whether an optional object was passed", "!has(params.loan) || params.loan.status == 'reserved'"],
    ["another object of the parameters", "loan.status == 'reserved' && other.status != 'out'"],
    ["two validations", "loan.status != 'out'\\\" }\\n      - { description: d, expr: \\\"loan.status != 'returned'"],
  ])("REQ-081 diagnoseDocument: reads %s", (_, expr) => {
    expect(found({ validations: ex(expr.replaceAll('\\"', '"').replaceAll("\\n", "\n")) })).toEqual([]);
  });

  it("REQ-081 diagnoseDocument: counts a state that other values decide as allowed", () => {
    const validations = ex("loan.status == 'reserved' || (force && loan.status == 'out')");
    expect(found({ validations })).toEqual([missing('"out"')]);
    expect(found({ allowed: "[reserved, out]", validations })).toEqual([]);
  });

  it.each([
    ["another property", "loan.status == loan.wanted"],
    ["another object", "loan.status == other.status && loan.status != 'out'"],
    ["a function", "loan.status.startsWith('res')"],
    ["a list that is not written out", "loan.status in [loan.wanted]"],
    ["a loop over the object", "[loan, other].all(l, l.status == 'reserved')"],
    ["a loop over linked objects", "loan.siblings.all(l, l.status == 'reserved')"],
    ["a key that is worked out", "loan['sta' + 'tus'] == 'reserved'"],
    ["lists", "[loan.status] == ['reserved']"],
    ["a list in a list", "[loan.status] in [['reserved']]"],
    ["the state inside a loop", "['reserved'].exists(s, s == loan.status)"],
  ])("REQ-081 diagnoseDocument: does not guess when the state is compared with %s", (_, expr) => {
    expect(found({ validations: ex(expr) })).toEqual([]);
  });

  it("REQ-081 diagnoseDocument: still finds a state that is always rejected when another validation cannot be read", () => {
    expect(found({ allowed: "[reserved, out]", validations: ex("loan.status.startsWith('res')") + RESERVED })).toEqual([rejected('"out"', "loan.status == 'reserved'")]);
  });

  it("REQ-081 diagnoseDocument: leaves an enum of another type to its own warning", () => {
    const text = file().replace("wanted: { type: string, enum: [reserved, out, returned] }", "wanted: { type: integer, enum: [1, 2, 3] }").replace("loan: { status: [reserved] }", "loan: { wanted: [1] }").replace("loan.status == 'reserved'", "loan.wanted == 1").replaceAll(/, wanted: (out|reserved)/g, "");
    expect(new Set(checkObjectOntology(text).diagnostics.map((d) => d.code))).toEqual(new Set(["enum-not-string"]));
  });

  it("REQ-081 diagnoseDocument: does not compare without CEL, without all expressions, or with an error in one", () => {
    const allowed = "[reserved, out]";
    expect(found({ allowed, head: "" })).toEqual([]);
    expect(found({ allowed, validations: `${RESERVED}      - Somebody is there.\n` })).toEqual([]);
    expect(found({ allowed, validations: RESERVED + ex("loan.stat == 'x'") })).toEqual([expect.stringContaining("error expr-")]);
    expect(found({ allowed: "[reserved, lost]" })).toEqual([expect.stringContaining("error allowed-from-invalid")]);
  });
});

describe("REQ-081 diagnoseDocument: allowedFrom and the examples", () => {
  const accepted = (loan: string, more = ""): string => `      - { name: One, input: { loan: ${loan} }, ${more}expect: accepted }\n`;
  const text = 'Example "One" is accepted, but loan.status is "out", which allowedFrom of handOut does not name.';

  it("REQ-081 diagnoseDocument: warns about an accepted example in another state, also without CEL", () => {
    expect(found({ head: "", examples: accepted("L-2") })).toEqual([`30 warning allowed-from-mismatch: ${text}`]);
    expect(found({ head: "", examples: accepted("L-1") })).toEqual([]);
    expect(found({ head: "", examples: accepted("L-1", "given: { Loan: [{ loanId: L-1, status: out }] }, ") })).toEqual([`30 warning allowed-from-mismatch: ${text}`]);
  });

  it("REQ-081 diagnoseDocument: reads the actor and an object that only the example has", () => {
    const asActor = file({ head: "", examples: accepted("L-9", "actor: L-2, ").replace("input: { loan: L-9 }, ", "") }).replace("objectType: Loan, required: true }\n      other", "objectType: Loan, from: actor }\n      other");
    expect(checkObjectOntology(asActor).diagnostics.filter((d) => d.severity !== "info").map((d) => d.message)).toEqual([text]);
    expect(found({ head: "", examples: accepted("L-9", "given: { Loan: [{ loanId: L-9, status: out }] }, ") })).toEqual([`30 warning allowed-from-mismatch: ${text}`]);
  });

  it("REQ-081 diagnoseDocument: says it once when the expressions show the same", () => {
    expect(found({ validations: ex("loan.status != 'returned'"), examples: accepted("L-2") })).toEqual([missing('"out"')]);
  });

  it("REQ-081 diagnoseDocument: accepts a rejected example in any state, and an object without a state", () => {
    expect(found({ examples: "      - { name: One, input: { loan: L-2 }, expect: { rejectedBy: [isReserved] } }\n" })).toEqual([]);
    expect(found({ head: "", examples: accepted("L-1", "given: { Loan: [{ loanId: L-1, status: null }] }, ") })).toEqual([]);
  });
});

describe("REQ-081 diagnoseDocument: states that nothing reaches", () => {
  it("REQ-081 diagnoseDocument: tells about a state of a property that no action sets", () => {
    const wanted = file().replace("loan: { status: [reserved] }", "loan: { wanted: [out, returned] }").replace("loan.status == 'reserved'", "loan.wanted in ['out', 'returned']");
    const messages = (t: string): string[] => checkObjectOntology(t).diagnostics.filter((d) => d.code === "allowed-from-unreachable" || d.severity !== "info").map((d) => `${d.severity} ${d.message}`);
    expect(messages(wanted)).toEqual(['info No action and no example object gives Loan.wanted the value "returned", which allowedFrom of handOut names.']);
    expect(messages(wanted.replace("wanted: { type: string,", "wanted: { type: string, generated: true,"))).toEqual([]);
  });

  it("REQ-081 diagnoseDocument: leaves it to enum-value-unreachable when an action sets the property", () => {
    const text = file({ allowed: "[reserved, returned]", validations: ex("loan.status != 'out'"), returnSets: "status: out" });
    expect(checkObjectOntology(text).diagnostics.map((d) => d.code)).toEqual(["enum-value-unreachable"]);
  });
});
