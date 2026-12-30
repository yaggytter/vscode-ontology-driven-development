// Ontology: actionTypes.askQuestions
import { describe, expect, it } from "vitest";
import { checkObjectOntology } from "../check";
import type { ObjectOntology } from "../model";
import { askQuestion, type QuestionResult } from "./askQuestions";
import { parseQuestions } from "./questionFile";

/** REQ-090: what fits a question, and how it differs from the confirmed answer. */
const CLAIMS = `objectOntology: 1
name: Claims
requirements: { REQ-001: Money, REQ-002: Payment, NFR-001: Local }
interfaces:
  Payable: { properties: { fee: { type: decimal, unit: JPY } } }
objectTypes:
  Claim:
    requirements: [REQ-001]
    implements: [Payable]
    primaryKey: claimId
    properties:
      claimId: { type: string, description: The key. }
      amount: { type: integer, unit: JPY }
      fee: { type: decimal, unit: JPY }
      days: { type: integer }
      ratings: { type: "integer[]" }
      status: { type: string, enum: [draft, approved, paid] }
  Note:
    primaryKey: noteId
    properties: { noteId: { type: string }, text: { type: string } }
actionTypes:
  write:
    callers: [user]
    parameters: { claimId: { type: string, required: true }, amount: { type: integer } }
    rules:
      - { op: createObject, objectType: Claim, as: made, set: { claimId: $claimId, amount: $amount, status: draft } }
      - { op: modifyObject, objectType: Claim, object: made, set: { days: 1 } }
  edit:
    reversible: true
    reversedBy: [write]
    parameters: { claim: { type: objectRef, objectType: Claim, required: true }, amount: { type: integer } }
    allowedFrom: { claim: { status: [draft] } }
    rules: [{ op: modifyObject, objectType: Claim, object: claim, set: { amount: $amount } }]
  pay:
    reversible: false
    approval: { by: reviewer, description: The amount. }
    parameters: { claim: { type: objectRef, objectType: Claim, required: true } }
    allowedFrom: { claim: { status: [approved] } }
    rules: [{ op: modifyObject, objectType: Claim, object: claim, set: { status: paid } }]
    validations: [{ description: Once., requirements: [REQ-002] }]
  charge:
    trigger: { kind: schedule, description: Each day. }
    parameters: { item: { type: objectRef, objectType: Payable, required: true } }
    rules: [{ op: modifyObject, objectType: Payable, object: item, set: { fee: 5 } }]
  remove:
    parameters: { claim: { type: objectRef, objectType: Claim, required: true } }
    rules: [{ op: deleteObject, objectType: Claim, object: claim }]
  comment:
    requirements: [NFR-001]
    parameters: { claim: { type: objectRef, objectType: Claim, required: true }, noteId: { type: string, required: true } }
    rules: [{ op: createObject, objectType: Note, set: { noteId: $noteId } }]
`;

function read(text: string): ObjectOntology {
  const { ontology, diagnostics } = checkObjectOntology(text);
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (!ontology || errors.length > 0) throw new Error(errors.map((e) => e.message).join("\n"));
  return ontology;
}

const PRINTS = new Map(["write", "edit", "pay", "charge", "remove", "comment"].map((name, i) => [name, `1:${String(i).repeat(12)}`]));

function ask(question: string, text = CLAIMS, prints: ReadonlyMap<string, string> = PRINTS): QuestionResult {
  const parsed = parseQuestions(`ontologyQuestions: 1\nontology: a\nquestions: { q: { ask: Which?, ${question} } }\n`);
  if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
  return askQuestion(read(text), parsed.file.questions[0], prints);
}

const actions = (conditions: string): string[] => ask(`find: actionTypes, ${conditions}`).answer;
const properties = (conditions: string): string[] => ask(`find: properties, ${conditions}`).answer;

describe("REQ-090 askQuestions: what fits", () => {
  it.each([
    ["sets: { unit: JPY }", ["charge", "edit", "write"]],
    ["sets: { property: Claim.amount }", ["edit", "write"]],
    ["sets: { property: [Claim.days, Claim.status] }", ["pay", "write"]],
    // The same property must have the unit: status is set, and JPY is set, but no status in JPY.
    ["sets: { property: Claim.status, unit: JPY }", []],
    ["sets: { property: Claim.fee }", ["charge"]],
    ["creates: Claim", ["write"]],
    ["creates: [Claim, Note]", ["comment", "write"]],
    ["modifies: Claim", ["charge", "edit", "pay", "write"]],
    ["modifies: Payable", ["charge", "edit", "pay", "write"]],
    ["deletes: Claim", ["remove"]],
    ["callers: agent", ["charge", "comment", "edit", "pay", "remove"]],
    ["reversible: false", ["pay"]],
    ["reversible: true", ["edit"]],
    ["approval: [requester, reviewer]", ["pay"]],
    ["trigger: schedule", ["charge"]],
    ["requirements: REQ-002", ["pay"]],
    ["requirements: [REQ-002, NFR-001]", ["comment", "pay"]],
    ["modifies: Claim, callers: user, reversible: true", ["edit"]],
  ])("REQ-090 askQuestions: where { %s }", (where, expected) => {
    expect(actions(`where: { ${where} }`)).toEqual(expected);
  });

  it("REQ-090 askQuestions: counts an action that changes such an object without allowedFrom, but not one that only creates or reads it", () => {
    const result = ask("find: actionTypes, where: { allowedFrom: { Claim.status: [approved, paid] } }");
    expect(result.new.map(({ name, because }) => [name, ...because])).toEqual([["charge", "(no allowedFrom)"], ["pay"], ["remove", "(no allowedFrom)"]]);
    expect(actions("where: { allowedFrom: { Claim.status: draft } }")).toEqual(["charge", "edit", "remove"]);
  });

  it("REQ-090 askQuestions: looks at each object that the action changes", () => {
    const merge = `  merge:
    parameters: { from: { type: objectRef, objectType: Claim, required: true }, into: { type: objectRef, objectType: Claim, required: true } }
    allowedFrom: { from: { status: [draft] } }
    rules: [{ op: deleteObject, objectType: Claim, object: from }, { op: modifyObject, objectType: Claim, object: into, set: { amount: 1 } }]
`;
    const found = ask("find: actionTypes, where: { allowedFrom: { Claim.status: paid } }", CLAIMS + merge).new;
    expect(found.find((f) => f.name === "merge")?.because).toEqual(["(no allowedFrom)"]);
  });

  it("REQ-090 askQuestions: an object that the action has just created is no existing one, whichever way a rule names it", () => {
    const byKey = `  open:
    parameters: { claimId: { type: string, required: true } }
    rules: [{ op: createObject, objectType: Claim, set: { claimId: $claimId, status: draft } }, { op: modifyObject, objectType: Claim, object: claimId, set: { days: 1 } }]
`;
    expect(ask("find: actionTypes, where: { allowedFrom: { Claim.status: paid } }", CLAIMS + byKey).answer).toEqual(["charge", "remove"]);
  });

  /** One object can be a Base and a Priced, although neither names the other. */
  const SIBLINGS = `objectOntology: 1
name: Siblings
interfaces:
  Base: { properties: { amount: { type: integer }, status: { type: string, enum: [open, closed] } } }
  Priced: { properties: { amount: { type: integer, unit: USD } } }
objectTypes:
  Order: { implements: [Base, Priced], primaryKey: id, properties: { id: { type: string }, amount: { type: integer }, status: { type: string, enum: [open, closed] } } }
  Invoice: { implements: [Base], primaryKey: id, properties: { id: { type: string }, amount: { type: integer }, status: { type: string, enum: [open, closed] } } }
actionTypes:
  setBase:
    parameters: { item: { type: objectRef, objectType: Base, required: true } }
    rules: [{ op: modifyObject, objectType: Base, object: item, set: { amount: 1 } }]
  setInvoice:
    parameters: { invoice: { type: objectRef, objectType: Invoice, required: true } }
    rules: [{ op: modifyObject, objectType: Invoice, object: invoice, set: { amount: 1 } }]
  bill:
    parameters: { order: { type: objectRef, objectType: Order, required: true } }
    rules: [{ op: createObject, objectType: Invoice, set: { id: $order, status: open } }, { op: modifyObject, objectType: Base, object: order, set: { status: closed } }]
`;

  it.each([
    ["the unit", "sets: { unit: USD }", ["setBase"]],
    ["the property", "sets: { property: Priced.amount }", ["setBase"]],
    ["the type", "modifies: Priced", ["bill", "setBase"]],
    ["the unit of a type without it", "modifies: Invoice, sets: { unit: USD }", ["setBase"]],
  ])("REQ-090 askQuestions: finds %s through another interface of the same object", (_, where, answer) => {
    expect(ask(`find: actionTypes, where: { ${where} }`, SIBLINGS).answer).toEqual(answer);
  });

  it("REQ-090 askQuestions: an object that the input names is an existing one, also when its key becomes that of a new object", () => {
    expect(ask("find: actionTypes, where: { allowedFrom: { Order.status: closed } }", SIBLINGS).answer).toEqual(["bill", "setBase"]);
  });

  const NARROW = `${SIBLINGS.replace("Invoice: { implements: [Base], primaryKey: id, properties: { id: { type: string }, amount: { type: integer }", "Invoice: { implements: [Base], primaryKey: id, properties: { id: { type: string }, amount: { type: integer, unit: JPY }")}  orderAsBase:
    allowedFrom: { order: { status: [open] } }
    parameters: { order: { type: objectRef, objectType: Order, required: true } }
    rules: [{ op: modifyObject, objectType: Base, object: order, set: { amount: 1 } }]
`;

  it.each([
    ["modifies: Invoice", ["setBase", "setInvoice"]],
    ["allowedFrom: { Invoice.status: closed }", ["setBase", "setInvoice"]],
    ["sets: { unit: JPY }", ["setBase", "setInvoice"]],
    ["sets: { unit: USD }", ["orderAsBase", "setBase"]],
    ["sets: { property: Priced.amount, unit: JPY }", []],
    ["sets: { property: Priced.amount, unit: USD }", ["orderAsBase", "setBase"]],
  ])("REQ-090 askQuestions: takes only objects that the input can name: %s", (where, answer) => {
    expect(ask(`find: actionTypes, where: { ${where} }`, NARROW).answer).toEqual(answer);
  });

  it.each([
    ["an input", "parameters: { it: { type: objectRef, objectType: Invoice, required: true } }", ""],
    ["an object created with as", "parameters: { id: { type: string, required: true } }", "{ op: createObject, objectType: Invoice, as: it, set: { id: $id, status: open } }, "],
  ])("REQ-090 askQuestions: takes both types when the type of %s does not fit the rule, and the narrower one when it does", (_, parameters, create) => {
    const action = (type: string): string => `${NARROW}  odd:\n    ${parameters}\n    rules: [${create}{ op: modifyObject, objectType: ${type}, object: it, set: { amount: 1 } }]\n`;
    const changes = (type: string, text: string): string[] => ask(`find: actionTypes, where: { modifies: ${type} }`, text).answer;
    expect(changes("Invoice", action("Order"))).toContain("odd");
    expect(changes("Order", action("Order"))).toContain("odd");
    expect(ask("find: actionTypes, where: { sets: { unit: JPY } }", action("Order")).answer).toContain("odd");
    expect(changes("Invoice", action("Base"))).toContain("odd");
    expect(changes("Order", action("Base"))).not.toContain("odd");
  });

  it("REQ-090 askQuestions: an interface that nobody implements fits itself and those above it", () => {
    const text = SIBLINGS.replace("interfaces:\n", "interfaces:\n  Later: { extends: [Base], properties: { amount: { type: integer, unit: EUR }, status: { type: string, enum: [open, closed] } } }\n") +
      "  setLater:\n    parameters: { later: { type: objectRef, objectType: Later, required: true } }\n    rules: [{ op: modifyObject, objectType: Later, object: later, set: { amount: 1 } }]\n";
    expect(ask("find: actionTypes, where: { modifies: Later }", text).answer).toEqual(["setBase", "setLater"]);
    expect(ask("find: actionTypes, where: { modifies: Base }", text).answer).toContain("setLater");
    expect(ask("find: actionTypes, where: { modifies: Order }", text).answer).not.toContain("setLater");
    expect(ask("find: actionTypes, where: { sets: { unit: EUR } }", text).answer).toEqual(["setBase", "setLater"]);
  });

  it("REQ-090 askQuestions: asks about a unit quickly when thousands of types share an interface", () => {
    const names = Array.from({ length: 1500 }, (_, i) => `T${i}`);
    const text = `objectOntology: 1\nname: Many\ninterfaces: { Base: { properties: { amount: { type: integer } } } }\nobjectTypes:\n${names.map((n) => `  ${n}: { implements: [Base], primaryKey: id, properties: { id: { type: string }, amount: { type: integer, unit: JPY } } }\n`).join("")}actionTypes:\n${names.map((n, i) => `  set${n}:\n    parameters: { x: { type: objectRef, objectType: ${i % 2 ? "Base" : n}, required: true } }\n    rules: [{ op: modifyObject, objectType: ${i % 2 ? "Base" : n}, object: x, set: { amount: 1 } }]\n`).join("")}`;
    const ontology = read(text);
    const start = performance.now();
    const parsed = parseQuestions("ontologyQuestions: 1\nontology: a\nquestions: { q: { ask: x, find: actionTypes, where: { sets: { unit: JPY } } } }\n");
    if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
    expect(askQuestion(ontology, parsed.file.questions[0], new Map()).answer).toHaveLength(1500);
    expect(performance.now() - start).toBeLessThan(5_000);
  }, 60_000);

  it("REQ-090 askQuestions: reads the unit from the interface or from the type that implements it", () => {
    const [onInterface, onType] = ["fee: { type: decimal, unit: JPY } } }\nobjectTypes", "fee: { type: decimal, unit: JPY }\n"];
    const money = "find: actionTypes, where: { sets: { unit: JPY, property: Claim.fee } }";
    expect(ask(money, CLAIMS.replace(onInterface, "fee: { type: decimal } } }\nobjectTypes")).answer).toEqual(["charge"]);
    const throughType = CLAIMS.replace("objectType: Payable, required: true", "objectType: Claim, required: true").replace("objectType: Payable, object: item", "objectType: Claim, object: item");
    expect(ask(money, throughType.replace(onType, "fee: { type: decimal }\n")).answer).toEqual(["charge"]);
    expect(ask("find: actionTypes, where: { sets: { unit: JPY } }", CLAIMS.replace(onInterface, "fee: { type: decimal } } }\nobjectTypes").replace(onType, "fee: { type: decimal }\n")).answer).toEqual(["edit", "write"]);
  });

  it("REQ-090 askQuestions: states of another property or type do not count, and all states must fit", () => {
    const more = CLAIMS.replace("days: { type: integer }", "days: { type: integer }\n      level: { type: string, enum: [low, paid] }").replace("text: { type: string }", "text: { type: string }, status: { type: string, enum: [draft, paid] }");
    const other = more.replace("allowedFrom: { claim: { status: [approved] } }", "allowedFrom: { claim: { status: [approved], level: [paid] } }");
    const states = (conditions: string, text: string): string[] => ask(`find: actionTypes, where: { allowedFrom: { ${conditions} } }`, text).answer;
    expect(states("Claim.status: paid", other)).toEqual(["charge", "remove"]);
    expect(states("Claim.status: approved, Claim.level: low", other)).toEqual(["charge", "remove"]);
    expect(states("Claim.status: approved, Claim.level: paid", other)).toEqual(["charge", "pay", "remove"]);
    expect(states("Note.status: [draft, paid]", other)).toEqual([]);
  });

  it.each([
    ["approval, trigger", ["comment", "edit", "remove", "write"]],
    ["reversible", ["charge", "comment", "remove", "write"]],
    ["allowedFrom", ["charge", "comment", "remove", "write"]],
  ])("REQ-090 askQuestions: actions without %s", (without, expected) => {
    expect(actions(`without: [${without}]`)).toEqual(expected);
  });

  it.each([
    ["where: { type: [integer, decimal] }, without: unit", ["Claim.days", "Claim.ratings"]],
    ["where: { unit: JPY }", ["Claim.amount", "Claim.fee", "Payable.fee"]],
    ["where: { objectType: Claim }, without: [description, enum, unit]", ["Claim.days", "Claim.ratings"]],
    ["where: { objectType: [Note, Payable] }", ["Note.noteId", "Note.text", "Payable.fee"]],
  ])("REQ-090 askQuestions: properties, %s", (conditions, expected) => {
    expect(properties(conditions)).toEqual(expected);
  });
});

describe("REQ-090 askQuestions: names that the ontology does not have", () => {
  it.each([
    ["find: actionTypes, where: { sets: { unit: JYP } }", 'the ontology has no unit "JYP".'],
    ["find: actionTypes, where: { sets: { property: Claim.amout } }", 'Claim has no property "amout". Did you mean "amount"?'],
    ["find: actionTypes, where: { sets: { property: Clam.amount } }", 'the ontology has no object type or interface "Clam". Did you mean "Claim"?'],
    ["find: actionTypes, where: { modifies: [Claim, Clain] }", 'the ontology has no object type or interface "Clain". Did you mean "Claim"?'],
    ["find: actionTypes, where: { creates: Clain }", 'the ontology has no object type or interface "Clain".'],
    ["find: actionTypes, where: { deletes: Clain }", 'the ontology has no object type or interface "Clain".'],
    ["find: actionTypes, where: { allowedFrom: { Claim.status: [payed] } }", 'Claim.status has no value "payed" in its enum. It has draft, approved, paid.'],
    ["find: actionTypes, where: { allowedFrom: { Claim.days: 1 } }", "Claim.days has no enum, so it has no states."],
    ["find: actionTypes, where: { requirements: REQ-009 }", 'the ontology has no requirement "REQ-009".'],
    ["find: properties, where: { unit: USD }", 'the ontology has no unit "USD".'],
    ["find: properties, where: { objectType: Clams }", 'the ontology has no object type or interface "Clams".'],
  ])("REQ-090 askQuestions: %s cannot be asked, also when nothing is expected", (question, problem) => {
    const result = ask(`${question}, expect: []`);
    expect(result).toMatchObject({ status: "cannotAsk", answer: [], new: [], gone: [], changed: [] });
    expect(result.problems[0].startsWith(problem)).toBe(true);
    expect(result.problems).toHaveLength(1);
  });

  it("REQ-090 askQuestions: a unit that is gone from the whole ontology is no empty answer", () => {
    expect(ask("find: actionTypes, where: { sets: { unit: JPY } }, expect: [charge, edit, write]", CLAIMS.replaceAll("unit: JPY", "unit: 円")).status).toBe("cannotAsk");
  });
});

describe("REQ-090 askQuestions: the confirmed answer", () => {
  const money = "find: actionTypes, where: { sets: { unit: JPY } }";
  const reviewed = (entries: Record<string, string>): string => `reviewed: { ${Object.entries(entries).map(([name, print]) => `${name}: { fingerprint: "${print}", on: 2026-12-02 }`).join(", ")} }`;
  const all = { write: "1:000000000000", edit: "1:111111111111", charge: "1:333333333333" };

  it("REQ-090 askQuestions: is the same whatever the order", () => {
    expect(ask(`${money}, expect: [write, edit, charge]`)).toMatchObject({ status: "same", confirmedAs: "expect", answer: ["charge", "edit", "write"] });
    expect(ask(`${money}, ${reviewed(all)}`)).toMatchObject({ status: "same", confirmedAs: "reviewed", changed: [] });
    const [head, ...blocks] = CLAIMS.split(/(?=^ {2}(?:write|edit|pay|charge|remove|comment):)/m);
    expect(ask(`${money}, expect: [charge, edit, write]`, head + blocks.reverse().join(""))).toEqual(ask(`${money}, expect: [charge, edit, write]`));
  });

  it("REQ-090 askQuestions: tells what is new and what is gone", () => {
    const result = ask(`${money}, expect: [write, transfer, edit, close]`);
    expect(result).toMatchObject({ status: "different", new: [{ name: "charge", because: ["sets Payable.fee"], fingerprint: "1:333333333333" }], gone: ["close", "transfer"] });
    expect(ask("find: actionTypes, where: { deletes: Claim }, expect: []").status).toBe("different");
  });

  it("REQ-090 askQuestions: tells that nothing is left", () => {
    const result = ask(`${money}, expect: [edit]`, CLAIMS.replace("set: { amount: $amount }", "set: { days: $amount }").replace("amount: $amount, status", "status").replace("{ fee: 5 }", "{}"));
    expect(result).toMatchObject({ status: "different", answer: [], gone: ["edit"] });
  });

  it("REQ-090, REQ-083 askQuestions: tells when the content of a reviewed action changed, and expect does not", () => {
    const prints = new Map([...PRINTS, ["edit", "1:aaaaaaaaaaaa"]]);
    const result = ask(`${money}, ${reviewed(all)}`, CLAIMS, prints);
    expect(result).toMatchObject({ status: "different", new: [], gone: [] });
    expect(result.changed).toEqual([{ name: "edit", fingerprint: "1:aaaaaaaaaaaa", reviewed: "1:111111111111", on: "2026-12-02", reason: "content" }]);
    expect(ask(`${money}, expect: [charge, edit, write]`, CLAIMS, prints).status).toBe("same");
  });

  it("REQ-090, REQ-083 askQuestions: tells a fingerprint of another version apart", () => {
    const result = ask(`${money}, ${reviewed(all)}`, CLAIMS, new Map([...PRINTS].map(([name, print]) => [name, print.replace("1:", "2:")])));
    expect(result.changed.map((c) => c.reason)).toEqual(["version", "version", "version"]);
    expect(result.status).toBe("different");
  });

  it("REQ-090 askQuestions: adds the earlier name, and still does not pass", () => {
    const renamed = CLAIMS.replace("  edit:\n", "  correct:\n    renamedFrom: edit\n");
    const result = ask(`${money}, expect: [charge, edit, write]`, renamed);
    expect(result).toMatchObject({ status: "different", new: [{ name: "correct", renamedFrom: "edit" }], gone: ["edit"] });
    const property = ask("find: properties, where: { objectType: Claim, type: boolean }, expect: []", CLAIMS.replace("days: { type: integer }", "late: { type: boolean, renamedFrom: days }").replace("{ days: 1 }", "{}"));
    expect(property.new).toEqual([{ name: "Claim.late", because: [], renamedFrom: "Claim.days" }]);
  });

  it("REQ-090 askQuestions: a question without an answer does not pass, not even when nothing fits", () => {
    expect(ask(money)).toMatchObject({ status: "noAnswer", answer: ["charge", "edit", "write"] });
    expect(ask(money).confirmedAs).toBeUndefined();
    expect(ask("find: properties, where: { type: geopoint }")).toMatchObject({ status: "noAnswer", answer: [] });
  });
});
