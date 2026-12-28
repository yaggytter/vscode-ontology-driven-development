import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "./parse";
import { checkCoverage, uncheckedActionTypes, type CoverageProblem } from "./coverage";
import type { CodeFile } from "./trace";

// Ontology: actionTypes.checkCoverage

/** REQ-054: gate G4, each validation's requirements are named in a test of its action. */
const ONTOLOGY = `objectOntology: 1
name: Lending
requirements:
  REQ-001: Borrow an item
  REQ-002: One loan per item
  REQ-003: Members only
actionTypes:
  borrowItem:
    requirements: [REQ-001]
    parameters:
      itemId: { type: string }
    validations:
      - description: The item is not on loan.
        requirements: [REQ-002]
      - description: The borrower is a member.
        requirements: [REQ-003, REQ-001]
      - description: Without requirements.
  returnItem:
    requirements: [REQ-001]
    parameters:
      itemId: { type: string }
    validations:
      - description: Untested but has no test comment.
        requirements: [REQ-001]
`;

// Built at run time so that the line does not count as a comment of this test file.
const BORROW_COMMENT = `// Ontology: ${"actionTypes"}.borrowItem\n`;

/** Test files keyed by path; each one names borrowItem in an Ontology: comment unless `named` is false. */
function problems(tests: Record<string, string>, named = true): CoverageProblem[] {
  const { ontology } = parseObjectOntology(ONTOLOGY);
  if (!ontology) throw new Error("test ontology did not parse");
  const files: CodeFile[] = Object.entries(tests).map(([path, text]) => ({ path, text: named ? BORROW_COMMENT + text : text }));
  return checkCoverage(ontology, files);
}

describe("checkCoverage", () => {
  it("REQ-054 checkCoverage: accepts validations whose requirement IDs are named with the action in a test", () => {
    const test = [
      'it("REQ-002 borrowItem: rejects an item on loan", () => {});',
      'it("REQ-003 borrowItem: rejects a non-member", () => {});',
      'it("REQ-001 borrowItem: accepts a member", () => {});',
    ].join("\n");
    expect(problems({ "test/borrow.test.ts": test }).map((p) => p.message)).toEqual([
      'validations[2] of actionTypes.borrowItem ("Without requirements.") has no requirements, so no test can be matched to it.',
    ]);
  });

  it("REQ-054 checkCoverage: warns for each requirement ID that no test line names with the action", () => {
    const test = 'it("REQ-002 borrowItem: rejects", () => {});\nit("REQ-003 returnItem: other action", () => {});\n';
    expect(problems({ "test/borrow.test.ts": test })).toEqual([
      {
        severity: "warning",
        element: "actionTypes.borrowItem",
        validation: 1,
        requirement: "REQ-003",
        message: 'validations[1] of actionTypes.borrowItem ("The borrower is a member.") has no test that names REQ-003 with borrowItem.',
      },
      {
        severity: "warning",
        element: "actionTypes.borrowItem",
        validation: 1,
        requirement: "REQ-001",
        message: 'validations[1] of actionTypes.borrowItem ("The borrower is a member.") has no test that names REQ-001 with borrowItem.',
      },
      {
        severity: "warning",
        element: "actionTypes.borrowItem",
        validation: 2,
        message: 'validations[2] of actionTypes.borrowItem ("Without requirements.") has no requirements, so no test can be matched to it.',
      },
    ]);
  });

  it("REQ-054 checkCoverage: matches whole words only", () => {
    const test = "REQ-0021 borrowItemX\nREQ-002 borrowItems\nxREQ-002 borrowItem\nREQ-003-b borrowItem\n";
    expect(problems({ "test/borrow.test.ts": test }).map((p) => p.requirement)).toEqual(["REQ-002", "REQ-003", "REQ-001", undefined]);
  });

  it("REQ-054 checkCoverage: skips action types that no test file names", () => {
    expect(problems({ "test/borrow.test.ts": "" }, false)).toEqual([]);
  });

  it("REQ-054 checkCoverage: reads only the test files that name the action", () => {
    const named: CodeFile = { path: "test/borrow.test.ts", text: BORROW_COMMENT };
    const other: CodeFile = { path: "test/other.test.ts", text: "REQ-002 borrowItem\nREQ-003 borrowItem\nREQ-001 borrowItem\n" };
    const implementation: CodeFile = { path: "src/borrow.ts", text: BORROW_COMMENT + "REQ-002 borrowItem\n" };
    const { ontology } = parseObjectOntology(ONTOLOGY);
    if (!ontology) throw new Error("test ontology did not parse");
    expect(checkCoverage(ontology, [named, other, implementation]).map((p) => p.requirement)).toEqual(["REQ-002", "REQ-003", "REQ-001", undefined]);
  });
});

describe("uncheckedActionTypes", () => {
  it("REQ-054 checkCoverage: lists the action types that have validations but no tests", () => {
    const { ontology } = parseObjectOntology(`${ONTOLOGY}  renewItem:\n    requirements: [REQ-001]\n`);
    if (!ontology) throw new Error("test ontology did not parse");
    expect(uncheckedActionTypes(ontology, [])).toEqual(["actionTypes.borrowItem", "actionTypes.returnItem"]);
    expect(uncheckedActionTypes(ontology, [{ path: "test/borrow.test.ts", text: BORROW_COMMENT }])).toEqual(["actionTypes.returnItem"]);
    expect(uncheckedActionTypes(ontology, [{ path: "src/borrow.ts", text: BORROW_COMMENT }])).toEqual(["actionTypes.borrowItem", "actionTypes.returnItem"]);
  });
});
