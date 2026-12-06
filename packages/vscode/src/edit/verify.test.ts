import { describe, expect, it } from "vitest";
import { verifyProposedText } from "./verify";
import { planAndVerifyDeleteStatement } from "./deleteStatement";

// Ontology: actionTypes.editFromDiagram

/** The checks every diagram edit passes before it is written back (editFromDiagram). */
const BASE = "http://example.org/doc";
const VALID = `@prefix ex: <http://example.org/> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
ex:Book a owl:Class .
ex:Shelf a owl:Class .
`;

describe("verifyProposedText", () => {
  it("REQ-020 editFromDiagram: accepts a proposed text that reparses and matches the intended change", async () => {
    const result = await verifyProposedText(VALID, BASE, (quads) => ({ ok: quads.length === 2 }));
    expect(result).toEqual({ ok: true });
  });

  it("REQ-020 editFromDiagram: rejects a proposed text that does not reparse, before checking the change", async () => {
    let checked = false;
    const result = await verifyProposedText(`${VALID}ex:Broken a `, BASE, () => {
      checked = true;
      return { ok: true };
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/^edit would produce invalid Turtle: /);
    expect(checked).toBe(false);
  });

  it("REQ-020 editFromDiagram: rejects a proposed text whose model is not the intended change", async () => {
    const result = await verifyProposedText(VALID, BASE, () => ({ ok: false, reason: "unexpected triples" }));
    expect(result).toEqual({ ok: false, reason: "unexpected triples" });
  });
});

describe("planAndVerifyDeleteStatement on a broken document", () => {
  it("REQ-020 editFromDiagram: refuses to edit a Turtle document that does not parse before the edit", async () => {
    const result = await planAndVerifyDeleteStatement(`${VALID}ex:Broken a `, BASE, "http://example.org/Book");
    expect(result.verified).toBe(false);
  });
});
