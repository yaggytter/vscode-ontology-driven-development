// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology
import { describe, expect, it } from "vitest";
import { buildAgentTools } from "../export/agentTools";
import { buildContextSummary } from "../export/contextSummary";
import { parseObjectOntology } from "../parse";
import { objectOntologyToQuads } from "../toQuads";

const TYPES = "objectTypes:\n  Room: { primaryKey: roomId, properties: { roomId: string, capacity: integer } }\n";

/** An ontology with one validation; `scalar` is the expression as written in YAML. */
function withExpr(scalar: string, language = "exprLanguage: cel\n"): string {
  return `objectOntology: 1\nname: Rooms\n${language}${TYPES}actionTypes:\n  close:\n    parameters: { room: { type: objectRef, objectType: Room } }\n    rules:\n      - { op: deleteObject, objectType: Room, object: room }\n    validations:\n      - description: Small rooms only.\n        expr: ${scalar}\n`;
}

function found(text: string): string[] {
  return parseObjectOntology(text).diagnostics.map((d) => `${d.severity} ${d.code} ${text.slice(d.range.start, d.range.end)} | ${d.message}`);
}

describe("exprLanguage", () => {
  it.each(["sql", "CEL", ""])("REQ-074 diagnoseDocument: rejects %j", (value) => {
    const lines = found(withExpr("a =", `exprLanguage: ${value}\n`));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^error expr-language-unknown .*exprLanguage must be cel\.$/s);
  });

  it("REQ-074 diagnoseDocument: a list is reported once, as a wrong shape", () => {
    expect(found(withExpr("a =", "exprLanguage: [cel]\n")).map((line) => line.split(" ")[1])).toEqual(["shape-invalid"]);
  });

  it("REQ-074 diagnoseDocument: without it, expressions are not checked, and nothing says so", () => {
    expect(found(withExpr("none(room.x, b => b)", ""))).toEqual([]);
  });
});

describe("the syntax of expressions", () => {
  it.each(["room.capacity <= 4", "'room.capacity <= 4'", '""', "|\n          room.capacity <= 4 // seats\n          && true"])("REQ-074 diagnoseDocument: accepts %j", (scalar) => {
    expect(found(withExpr(scalar)).filter((line) => line.startsWith("error"))).toEqual([]);
  });

  it.each([
    ["room.capacity = 4", "="],
    ['"room.capacity = 4"', "="],
    ["'room.capacity = 4'", "="],
    ["だいたい4人", "だ"],
    ["😀 == 1", "😀"],
  ])("REQ-074 diagnoseDocument: points to what is wrong in %s", (scalar, part) => {
    expect(found(withExpr(scalar))).toEqual([`error expr-syntax ${part} | Unexpected character: ${part}`]);
  });

  it("REQ-074 diagnoseDocument: points to the last character when the expression ends too early", () => {
    expect(found(withExpr("room.capacity >"))).toEqual(["error expr-syntax > | Unexpected token: EOF"]);
  });

  it.each(["room.capacity\n          = 4", '"\\x72oom.capacity = 4"', "'room.id = ''a'''", "|-\n          room.capacity = 4"])(
    "REQ-074 diagnoseDocument: points to the whole expression when its text differs from the file: %j",
    (scalar) => {
      const text = withExpr(scalar);
      const [diagnostic] = parseObjectOntology(text).diagnostics;
      expect(diagnostic.code).toBe("expr-syntax");
      expect(text.slice(diagnostic.range.start, diagnostic.range.end).trim()).toBe(scalar);
    },
  );

  it("REQ-074 diagnoseDocument: an expression that is too deep is an error, not a crash", () => {
    for (const character of ["(", "!", "-"]) {
      const lines = found(withExpr(`"${character.repeat(20_000)}x"`));
      expect(lines.map((line) => line.split(" ")[1])).toEqual(["expr-syntax"]);
    }
  });
});

describe("exprLanguage in exports", () => {
  const read = (language?: string) => parseObjectOntology(withExpr("room.capacity <= 4", language)).ontology!;

  it("REQ-074 exportOntology: the summary and Turtle name the language, the tools do not", () => {
    expect(buildContextSummary(read()).match(/^Expressions are written in CEL\.$/gm)).toHaveLength(1);
    expect(objectOntologyToQuads(read()).filter((q) => q.predicate.value.endsWith("#exprLanguage")).map((q) => q.object.value)).toEqual(["cel"]);
    expect(buildAgentTools(read())).toEqual(buildAgentTools(read("")));
  });

  it("REQ-074 exportOntology: nothing changes without it", () => {
    expect(buildContextSummary(read(""))).not.toContain("CEL");
    expect(objectOntologyToQuads(read("")).some((q) => q.predicate.value.endsWith("#exprLanguage"))).toBe(false);
  });
});
