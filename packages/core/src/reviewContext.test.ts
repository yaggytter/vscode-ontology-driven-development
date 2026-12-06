import { describe, expect, it } from "vitest";
import { buildReviewContext, type ReviewContextInput } from "./reviewContext";

// Ontology: actionTypes.exportReviewContext

/** REQ-055: the material an agent reviews a change against (gate G7). */
const ONTOLOGY = `objectOntology: 1
name: Lending
requirements:
  REQ-001: { title: Borrow an item, source: requirements.md }
  REQ-002: Return an item
actionTypes:
  borrowItem:
    requirements: [REQ-001]
    # a comment inside the element
    parameters:
      itemId: { type: string }
    sideEffects:
      - Sends a return date notice.
  returnItem:
    requirements: [REQ-002]
    parameters:
      itemId: { type: string }
`;

function input(overrides: Partial<ReviewContextInput> = {}): ReviewContextInput {
  return {
    range: "abc..def",
    ontologyPath: "ontology/app.oont.yaml",
    codePaths: ["src"],
    commits: [
      { sha: "1111111", subject: "docs(ontology): add borrowItem", trailers: "Ontology: actionTypes.borrowItem\nRequirements: REQ-001\n" },
      { sha: "2222222", subject: "feat: borrow", trailers: "Ontology: actionTypes.borrowItem, actionTypes.lendItem\nRequirements: REQ-001, REQ-009\n" },
      { sha: "3333333", subject: "refactor: tidy", trailers: "Ontology: none (rename only)\n" },
      { sha: "4444444", subject: "chore: no trailers", trailers: "" },
    ],
    ontologyText: ONTOLOGY,
    ontologyDiff: "+  borrowItem:\n",
    codeDiff: "+export function borrow() {}\n",
    ...overrides,
  };
}

describe("buildReviewContext", () => {
  it("REQ-055 exportReviewContext: lists each commit with its trailers", () => {
    const text = buildReviewContext(input());
    expect(text).toContain("| `2222222` | feat: borrow | actionTypes.borrowItem, actionTypes.lendItem | REQ-001, REQ-009 |");
    expect(text).toContain("| `3333333` | refactor: tidy | none | |");
    expect(text).toContain("| `4444444` | chore: no trailers | (missing) | |");
  });

  it("REQ-055 exportReviewContext: quotes each named element once, as written in the ontology at head", () => {
    const text = buildReviewContext(input());
    expect(text).toContain(
      "### actionTypes.borrowItem\n\n```yaml\n  borrowItem:\n    requirements: [REQ-001]\n    # a comment inside the element\n    parameters:\n      itemId: { type: string }\n    sideEffects:\n      - Sends a return date notice.\n```\n",
    );
    expect(text.match(/### actionTypes\.borrowItem/g)).toHaveLength(1);
    expect(text).not.toContain("### actionTypes.returnItem");
  });

  it("REQ-055 exportReviewContext: says when a named element or requirement is not in the ontology", () => {
    const text = buildReviewContext(input());
    expect(text).toContain("### actionTypes.lendItem\n\nNot in the ontology at the head of the range.\n");
    expect(text).toContain("- **REQ-001** Borrow an item (source: requirements.md)\n");
    expect(text).toContain("- **REQ-009** not in the requirements registry at the head of the range.\n");
  });

  it("REQ-055 exportReviewContext: lists the commits that claim no behavior change", () => {
    expect(buildReviewContext(input())).toContain("## Commits that claim no behavior change\n\n- `3333333` refactor: tidy\n");
  });

  it("REQ-055 exportReviewContext: includes both diffs in fences longer than any backtick run inside", () => {
    const text = buildReviewContext(input({ codeDiff: "+const s = ```;\n" }));
    expect(text).toContain("## Ontology diff (`ontology/app.oont.yaml`)\n\n```diff\n+  borrowItem:\n```\n");
    expect(text).toContain("## Code diff (`src`)\n\n````diff\n+const s = ```;\n````\n");
  });

  it("REQ-055 exportReviewContext: works without an ontology at head and without changes", () => {
    const text = buildReviewContext(input({ ontologyText: undefined, ontologyDiff: "", codeDiff: "", codePaths: [] }));
    expect(text).toContain("### actionTypes.borrowItem\n\nNot in the ontology at the head of the range.\n");
    expect(text).toContain("## Ontology diff (`ontology/app.oont.yaml`)\n\nNo changes.\n");
    expect(text).toContain("## Code diff (all files except the ontology)\n\nNo changes.\n");
  });

  it("REQ-055 exportReviewContext: gives the same text for the same input", () => {
    expect(buildReviewContext(input())).toBe(buildReviewContext(input()));
  });
});
