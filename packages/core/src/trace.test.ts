import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "./parse";
import { checkTrace, type TraceProblem } from "./trace";

/** REQ-052: checks x-implementedBy and x-tests (gate G2). */
const HEAD = "objectOntology: 1\nname: Lending\nnamespace: urn:test:lending#\n";
const FILES = new Set(["src/borrow.ts", "src/borrow.test.ts", "src/item.ts", "src/lending"]);
const exists = (path: string): boolean => FILES.has(path);

function problems(body: string): TraceProblem[] {
  const { ontology } = parseObjectOntology(HEAD + body);
  if (!ontology) throw new Error("test ontology did not parse");
  return checkTrace(ontology, exists);
}

function action(fields: string): string {
  return `actionTypes:\n  borrowItem:\n${fields}    parameters:\n      itemId: { type: string }\n`;
}

describe("checkTrace", () => {
  it("REQ-052 checkTrace: accepts an action type whose code and tests exist", () => {
    expect(problems(action('    x-implementedBy: [src/borrow.ts, src/lending]\n    x-tests: src/borrow.test.ts\n'))).toEqual([]);
  });

  it("REQ-052 checkTrace: warns when an action type has no x-implementedBy or x-tests", () => {
    expect(problems(action(""))).toEqual([
      { severity: "warning", element: "actionTypes.borrowItem", field: "x-implementedBy", message: "actionTypes.borrowItem has no x-implementedBy." },
      { severity: "warning", element: "actionTypes.borrowItem", field: "x-tests", message: "actionTypes.borrowItem has no x-tests." },
    ]);
  });

  it("REQ-052 checkTrace: reports a listed path that does not exist as an error", () => {
    expect(problems(action("    x-implementedBy: [src/gone.ts]\n    x-tests: [src/borrow.test.ts]\n"))).toEqual([
      {
        severity: "error",
        element: "actionTypes.borrowItem",
        field: "x-implementedBy",
        path: "src/gone.ts",
        message: 'x-implementedBy of actionTypes.borrowItem: "src/gone.ts" does not exist.',
      },
    ]);
  });

  it("REQ-052 checkTrace: checks paths on object types without requiring them", () => {
    const body = `objectTypes:
  Item:
    x-implementedBy: [src/item.ts]
    primaryKey: id
    properties: { id: string }
  Member:
    primaryKey: id
    properties: { id: string }
  Loan:
    x-implementedBy: src/loan.ts
    primaryKey: id
    properties: { id: string }
`;
    expect(problems(body).map((p) => [p.severity, p.element, p.path])).toEqual([["error", "objectTypes.Loan", "src/loan.ts"]]);
  });

  it("REQ-052 checkTrace: rejects absolute paths, paths outside the root and non-string values", () => {
    const fields = "    x-implementedBy: [/etc/passwd, 'C:\\src\\a.ts', src/../../other.ts]\n    x-tests: [42]\n";
    expect(problems(action(fields)).map((p) => p.message)).toEqual([
      'x-implementedBy of actionTypes.borrowItem: "/etc/passwd" must be relative to the root.',
      'x-implementedBy of actionTypes.borrowItem: "C:\\src\\a.ts" must be relative to the root.',
      'x-implementedBy of actionTypes.borrowItem: "src/../../other.ts" points outside the root.',
      "x-tests of actionTypes.borrowItem must be a path or a list of paths.",
    ]);
  });

  it("REQ-052 checkTrace: normalizes ./ and inner .. before asking whether a path exists", () => {
    expect(problems(action("    x-implementedBy: [./src/lib/../borrow.ts]\n    x-tests: [src/borrow.test.ts]\n"))).toEqual([]);
  });
});
