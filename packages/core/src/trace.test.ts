import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "./parse";
import { checkTrace, checkTraceComments, isTestPath, ontologyComments, traceElements, type CodeFile } from "./trace";
import type { ObjectOntology } from "./model";

// Ontology: actionTypes.checkTrace

/** REQ-052: traces each action type to code and tests through Ontology: comments (gate G2). */
const ONTOLOGY = `objectOntology: 1
name: Lending
namespace: urn:test:lending#
objectTypes:
  Item:
    primaryKey: id
    properties: { id: string }
actionTypes:
  borrowItem:
    parameters:
      itemId: { type: string }
  returnItem:
    parameters:
      itemId: { type: string }
`;

function ontology(text = ONTOLOGY): ObjectOntology {
  const parsed = parseObjectOntology(text).ontology;
  if (!parsed) throw new Error("test ontology did not parse");
  return parsed;
}

// Comment lines are built with this so that they do not count as comments of this test file.
const comment = (marker: string, rest: string): string => `${marker} Ontology: ${rest}`;

describe("isTestPath", () => {
  it("REQ-052 checkTrace: recognizes test files by directory and by name", () => {
    const tests = ["src/borrow.test.ts", "src/borrow.spec.js", "pkg/borrow_test.go", "tests/test_borrow.py", "src/test/java/BorrowTest.java", "a/__tests__/b.ts", "x/BorrowTests.cs"];
    const code = ["src/borrow.ts", "src/testing.ts", "src/latest.ts", "src/contest/a.ts"];
    expect(tests.filter(isTestPath)).toEqual(tests);
    expect(code.filter(isTestPath)).toEqual([]);
  });
});

describe("ontologyComments", () => {
  it("REQ-052 checkTrace: reads the elements named after a comment marker at the start of a line", () => {
    const text = [
      comment("//", "actionTypes.borrowItem (REQ-001)"),
      `  ${comment("#", "actionTypes.returnItem, objectTypes.Item: prose")}`,
      comment(" *", "linkTypes.loanItem"),
      comment("<!--", "interfaces.Named -->"),
      comment("--", "actionTypes.borrowItem actionTypes.borrowItem"),
      comment("//", "none"),
      `const s = "${comment("//", "actionTypes.notAComment")}";`,
      "Ontology: actionTypes.commitTrailer",
    ].join("\n");
    expect(ontologyComments({ path: "a.ts", text })).toEqual([
      { path: "a.ts", line: 1, elements: ["actionTypes.borrowItem"] },
      { path: "a.ts", line: 2, elements: ["actionTypes.returnItem", "objectTypes.Item"] },
      { path: "a.ts", line: 3, elements: ["linkTypes.loanItem"] },
      { path: "a.ts", line: 4, elements: ["interfaces.Named"] },
      { path: "a.ts", line: 5, elements: ["actionTypes.borrowItem"] },
    ]);
  });
});

describe("checkTrace", () => {
  const borrowCode: CodeFile = { path: "src/borrow.ts", text: `${comment("//", "actionTypes.borrowItem")}\nexport {};\n` };
  const borrowTest: CodeFile = { path: "src/borrow.test.ts", text: `${comment("//", "actionTypes.borrowItem")}\n` };
  const returnBoth: CodeFile = { path: "src/return.ts", text: `${comment("//", "actionTypes.returnItem")}\n` };
  const returnTest: CodeFile = { path: "test/return.ts", text: `${comment("//", "actionTypes.returnItem")}\n` };

  it("REQ-052 checkTrace: accepts action types named by an implementation comment and a test comment", () => {
    expect(checkTrace(ontology(), [borrowCode, borrowTest, returnBoth, returnTest])).toEqual([]);
  });

  it("REQ-052 checkTrace: warns when an action type has no implementation or no tests", () => {
    expect(checkTrace(ontology(), [borrowCode, returnTest])).toEqual([
      {
        severity: "warning",
        kind: "noTests",
        element: "actionTypes.borrowItem",
        message: "actionTypes.borrowItem has no tests: no test file has an Ontology: comment that names it.",
      },
      {
        severity: "warning",
        kind: "noImplementation",
        element: "actionTypes.returnItem",
        message: "actionTypes.returnItem has no implementation: no code has an Ontology: comment that names it.",
      },
    ]);
  });

  it("REQ-052 checkTrace: does not require comments for object types", () => {
    expect(checkTrace(ontology(), [borrowCode, borrowTest, returnBoth, returnTest]).some((p) => p.element.startsWith("objectTypes."))).toBe(false);
  });

  it("REQ-052 checkTrace: lets the caller decide which files are tests", () => {
    const decided: CodeFile[] = [
      { ...borrowCode, path: "/home/spec/src/borrow.ts", isTest: false },
      { ...borrowTest, path: "/home/spec/src/borrow.test.ts", isTest: true },
    ];
    expect(Object.fromEntries(traceElements(decided))).toEqual({
      "actionTypes.borrowItem": { implementedBy: ["/home/spec/src/borrow.ts"], tests: ["/home/spec/src/borrow.test.ts"] },
    });
  });

  it("REQ-052 checkTrace: lists implementation and test files per element, sorted", () => {
    const extra: CodeFile = { path: "src/a.ts", text: `${comment("//", "actionTypes.borrowItem, objectTypes.Item")}\n` };
    expect(Object.fromEntries(traceElements([borrowTest, borrowCode, extra]))).toEqual({
      "actionTypes.borrowItem": { implementedBy: ["src/a.ts", "src/borrow.ts"], tests: ["src/borrow.test.ts"] },
      "objectTypes.Item": { implementedBy: ["src/a.ts"], tests: [] },
    });
  });
});

describe("checkTraceComments", () => {
  it("REQ-052 checkTrace: reports a comment that names an element of no ontology as an error", () => {
    const file: CodeFile = { path: "src/a.ts", text: `\n${comment("//", "actionTypes.borrowItem, actionTypes.lendItem")}\n` };
    expect(checkTraceComments([ontology()], [file])).toEqual([
      { severity: "error", kind: "unknownElement", element: "actionTypes.lendItem", path: "src/a.ts", line: 2, message: "actionTypes.lendItem is not in the ontology." },
    ]);
  });

  it("REQ-052 checkTrace: accepts an element that any of the ontologies has", () => {
    const other = ontology("objectOntology: 1\nname: Other\nactionTypes:\n  lendItem:\n    parameters:\n      itemId: { type: string }\n");
    const file: CodeFile = { path: "src/a.ts", text: comment("//", "actionTypes.borrowItem, actionTypes.lendItem") };
    expect(checkTraceComments([ontology(), other], [file])).toEqual([]);
  });
});
