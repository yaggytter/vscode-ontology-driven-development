import { describe, expect, it } from "vitest";
import { schemaStyle } from "./style";
import { tripleStyle } from "./tripleStyle";

// Ontology: objectTypes.DiagramPreview

describe("REQ-010: a dashed border does not mean editable", () => {
  it.each([["schema", schemaStyle], ["triples", tripleStyle]])("in the %s view", (_name, style) => {
    const editable = style().filter((rule) => rule.selector === "node.editable");
    expect(editable).toHaveLength(1);
    expect(editable[0].style).not.toHaveProperty("border-style");
  });
});
