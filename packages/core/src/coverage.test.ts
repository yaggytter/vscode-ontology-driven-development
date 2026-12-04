import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "./parse";
import { checkCoverage, type CoverageProblem, type TestTexts } from "./coverage";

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
    x-tests: [test/borrow.test.ts]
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
      - description: Untested but has no x-tests.
        requirements: [REQ-001]
`;

function problems(tests: Record<string, string> | undefined): CoverageProblem[] {
  const { ontology } = parseObjectOntology(ONTOLOGY);
  if (!ontology) throw new Error("test ontology did not parse");
  const texts: TestTexts = (paths) => (tests === undefined ? undefined : paths.map((p) => tests[p] ?? ""));
  return checkCoverage(ontology, texts);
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

  it("REQ-054 checkCoverage: skips action types whose tests cannot be read", () => {
    expect(problems(undefined)).toEqual([]);
  });
});
