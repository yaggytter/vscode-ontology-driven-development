import { describe, expect, it } from "vitest";
import type { ObjectOntology } from "./model";
import { parseObjectOntology } from "./parse";
import { checkCommit, parseCommitTrailers, type CommitToCheck, type OntologyAt } from "./commits";

// Ontology: actionTypes.checkCommits

/** REQ-053: gate G3, the ontology is committed before the code that implements it. */
const BEFORE = `objectOntology: 1
name: Lending
requirements:
  REQ-001: Borrow an item
objectTypes:
  Item:
    requirements: [REQ-001]
    primaryKey: id
    properties: { id: string }
actionTypes:
  borrowItem:
    requirements: [REQ-001]
    parameters:
      itemId: { type: string }
`;
const AFTER = BEFORE.replace("  REQ-001: Borrow an item\n", "  REQ-001: Borrow an item\n  REQ-002: Return an item\n").concat(
  "  returnItem:\n    requirements: [REQ-002]\n    parameters:\n      itemId: { type: string }\n",
);

function ontology(text: string): ObjectOntology {
  const parsed = parseObjectOntology(text).ontology;
  if (!parsed) throw new Error("test ontology did not parse");
  return parsed;
}

/** The parent has BEFORE; the commit itself has AFTER (it adds returnItem and REQ-002). */
const at: OntologyAt = (when) => ontology(when === "parent" ? BEFORE : AFTER);

function commit(trailers: string, changesCode = true): CommitToCheck {
  return { sha: "abc1234", subject: "feat: borrow", trailers, changesCode };
}

function messages(c: CommitToCheck, lookup: OntologyAt = at): string[] {
  return checkCommit(c, lookup).map((p) => p.message);
}

describe("parseCommitTrailers", () => {
  it("REQ-053 checkCommits: reads elements and IDs, joining repeated trailers", () => {
    expect(parseCommitTrailers("Ontology: actionTypes.borrowItem,objectTypes.Item\nontology: actionTypes.x\nRequirements: REQ-001, REQ-002\n")).toEqual({
      ontology: { kind: "elements", elements: ["actionTypes.borrowItem", "objectTypes.Item", "actionTypes.x"] },
      requirements: ["REQ-001", "REQ-002"],
    });
  });

  it("REQ-053 checkCommits: reads none with a reason, and nothing when there is no trailer", () => {
    expect(parseCommitTrailers("Ontology: none (refactoring only)\n")).toEqual({ ontology: { kind: "none", reason: "refactoring only" } });
    expect(parseCommitTrailers("Ontology: none - a (small) change.\n").ontology).toEqual({ kind: "none", reason: "a (small) change." });
    expect(parseCommitTrailers("Ontology: none\n").ontology).toEqual({ kind: "none", reason: "" });
    expect(parseCommitTrailers("Signed-off-by: someone\n")).toEqual({});
  });
});

describe("checkCommit", () => {
  it("REQ-053 checkCommits: accepts a code commit whose elements and IDs exist before it", () => {
    expect(messages(commit("Ontology: actionTypes.borrowItem, objectTypes.Item\nRequirements: REQ-001\n"))).toEqual([]);
  });

  it("REQ-053 checkCommits: accepts Ontology: none on a code commit", () => {
    expect(messages(commit("Ontology: none\n"))).toEqual([]);
  });

  it("REQ-053 checkCommits: rejects a code commit without an Ontology: trailer", () => {
    expect(messages(commit("Requirements: REQ-001\n"))).toEqual(["Changes code but has no Ontology: trailer. Use Ontology: none for a change without behavior change."]);
  });

  it("REQ-053 checkCommits: accepts a commit that does not change code and has no trailer", () => {
    expect(messages(commit("", false))).toEqual([]);
  });

  it("REQ-053 checkCommits: rejects an element added in the same commit as the code", () => {
    expect(messages(commit("Ontology: actionTypes.returnItem\nRequirements: REQ-002\n"))).toEqual([
      "Ontology: actionTypes.returnItem was added in this commit; commit the ontology change before the code.",
      "Requirements: REQ-002 was added in this commit; commit the ontology change before the code.",
    ]);
  });

  it("REQ-053 checkCommits: checks a commit without code against its own ontology", () => {
    expect(messages(commit("Ontology: actionTypes.returnItem\nRequirements: REQ-002\n", false))).toEqual([]);
    expect(messages(commit("Ontology: actionTypes.lendItem\nRequirements: REQ-009\n", false))).toEqual([
      "Ontology: actionTypes.lendItem is not in the ontology.",
      "Requirements: REQ-009 is not in the requirements registry.",
    ]);
  });

  it("REQ-053 checkCommits: rejects an unknown element, a malformed path and a missing Requirements: trailer", () => {
    expect(messages(commit("Ontology: actionTypes.lendItem, borrowItem, rules.x\n"))).toEqual([
      "Ontology: actionTypes.lendItem is not in the ontology before this commit.",
      'Ontology: "borrowItem" is not an element path (<section>.<apiName>, section one of objectTypes, interfaces, linkTypes, actionTypes).',
      'Ontology: "rules.x" is not an element path (<section>.<apiName>, section one of objectTypes, interfaces, linkTypes, actionTypes).',
      "Names ontology elements but has no Requirements: trailer.",
    ]);
  });

  it("REQ-053 checkCommits: reports elements as missing when the ontology file does not exist yet", () => {
    expect(messages(commit("Ontology: actionTypes.borrowItem\nRequirements: REQ-001\n"), () => undefined)).toEqual([
      "Ontology: actionTypes.borrowItem is not in the ontology before this commit.",
      "Requirements: REQ-001 is not in the requirements registry before this commit.",
    ]);
  });

  it.each([
    ["none (a) and (b)", "(a) and (b)."],
    ["none (why).", "why."],
    ["none: rename!?", "rename!?"],
    ["none - 理由。", "理由。"],
    ["none (see f(x) (twice))", "see f(x) (twice)."],
    ["none", undefined],
  ])("REQ-053 checkCommits: shows the reason of %s", (trailer, reason) => {
    const claim = { ...commit(`Ontology: ${trailer}\n`), changedFiles: () => [{ path: "src/a.ts", text: "// Ontology: actionTypes.borrowItem" }] };
    const [problem] = checkCommit(claim, at);
    expect(problem.message.split("(actionTypes.borrowItem). ")[1]).toBe(reason === undefined ? "No reason given." : `Reason given: ${reason}`);
  });

  it("REQ-053 checkCommits: carries the commit's sha and subject on each problem", () => {
    expect(checkCommit(commit(""), at)).toEqual([
      {
        sha: "abc1234",
        subject: "feat: borrow",
        severity: "error", message: "Changes code but has no Ontology: trailer. Use Ontology: none for a change without behavior change.",
      },
    ]);
  });
});
