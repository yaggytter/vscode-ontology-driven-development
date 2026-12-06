import { describe, expect, it } from "vitest";
import { ALL_ONTOLOGY_LANGUAGES, isEditableLanguage } from "./languages";

// Ontology: actionTypes.editFromDiagram

describe("diagram editability", () => {
  it("REQ-020, REQ-023 editFromDiagram: Turtle is the only RDF language editable from the diagram", () => {
    expect(isEditableLanguage("turtle")).toBe(true);
    for (const language of ALL_ONTOLOGY_LANGUAGES.filter((id) => id !== "turtle")) {
      expect(isEditableLanguage(language), language).toBe(false);
    }
    expect(isEditableLanguage("plaintext")).toBe(false);
  });
});
