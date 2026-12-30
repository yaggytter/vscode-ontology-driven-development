import { describe, expect, it } from "vitest";
import { parseOntology, type OntologyFormat } from "../rdf/parse";
import { serializeToTurtle, turtleObstacle } from "./turtleObstacle";

// Ontology: actionTypes.convertForEditing

const EX = "@prefix ex: <http://example.org/> .\n";

async function obstacleIn(format: OntologyFormat, text: string) {
  const parsed = await parseOntology(text, format, "file:///doc", { keepNonIriPredicates: true });
  expect(parsed.errors).toEqual([]);
  expect(parsed.quads.length).toBeGreaterThan(0);
  return turtleObstacle(parsed.quads, format);
}

describe("REQ-023 convertForEditing: what Turtle cannot say", () => {
  it("accepts TriG that has only the default graph", async () => {
    expect(await obstacleIn("trig", `${EX}{ ex:a ex:b ex:c }`)).toBeUndefined();
  });

  it("accepts Notation3 without rules, with lists and blank nodes", async () => {
    expect(await obstacleIn("notation3", `${EX}ex:a ex:b (1 2), [ ex:c "d" ] .`)).toBeUndefined();
  });

  it("rejects a named graph in TriG", async () => {
    expect(await obstacleIn("trig", `${EX}ex:x ex:y ex:z . ex:g { ex:a ex:b ex:c }`)).toBe("namedGraph");
  });

  it("rejects a named graph in JSON-LD", async () => {
    const text = '{ "@id": "http://example.org/g", "@graph": [{ "@id": "http://example.org/a", "http://example.org/b": "c" }] }';
    expect(await obstacleIn("jsonld", text)).toBe("namedGraph");
  });

  it("rejects a rule and a formula in Notation3", async () => {
    expect(await obstacleIn("notation3", `${EX}{ ?x ex:b ?y } => { ?y ex:c ?x } .`)).toBe("formula");
    expect(await obstacleIn("notation3", `${EX}ex:a ex:says { ex:x ex:y ex:z } .`)).toBe("formula");
  });

  it("rejects a variable outside a formula", async () => {
    expect(await obstacleIn("notation3", `${EX}?x ex:b ex:c .`)).toBe("formula");
  });

  it("rejects a literal as a subject and a blank node as a predicate", async () => {
    expect(await obstacleIn("notation3", `${EX}1 ex:b ex:c .`)).toBe("subject");
    expect(await obstacleIn("notation3", `${EX}ex:a _:p ex:c .`)).toBe("predicate");
  });

  it("rejects the same inside a triple term", async () => {
    expect(await obstacleIn("notation3", `${EX}ex:a ex:p <<(1 ex:b ex:c)>> .`)).toBe("subject");
    expect(await obstacleIn("notation3", `${EX}ex:a ex:p <<(ex:x _:p ex:c)>> .`)).toBe("predicate");
  });

  it("rejects a blank node as a predicate in JSON-LD, which the parser leaves out of the diagram", async () => {
    const text = '{ "@id": "http://a.example/a", "_:p": "x", "http://a.example/q": "y" }';
    expect(await obstacleIn("jsonld", text)).toBe("predicate");
    expect((await parseOntology(text, "jsonld", "file:///doc")).quads).toHaveLength(1);
  });

  it("writes Turtle only when it reads back as the same number of statements", async () => {
    const { quads } = await parseOntology(`${EX}ex:a ex:b (1 2), [ ex:c "d" ] .`, "turtle", "file:///doc");
    expect(await serializeToTurtle(quads, {})).toContain("http://example.org/a");
    const named = await parseOntology(`${EX}ex:g { ex:a ex:b ex:c }`, "trig", "file:///doc");
    expect(await serializeToTurtle(named.quads, {})).toBeUndefined();
  });
});
