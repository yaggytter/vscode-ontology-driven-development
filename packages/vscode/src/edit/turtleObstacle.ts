import * as N3 from "n3";
import type { Quad, Term } from "n3";
import { WELL_KNOWN_PREFIXES } from "@yaggytter/object-ontology-core";
import { parseOntology, type OntologyFormat } from "../rdf/parse";

/** What a document says that Turtle has no syntax for. */
export type TurtleObstacle = "namedGraph" | "formula" | "subject" | "predicate";

/** The types of n3 leave out that a term can be a triple (RDF 1.2). */
function asTriple(term: Term): Quad | undefined {
  return (term.termType as string) === "Quad" ? (term as unknown as Quad) : undefined;
}

function obstacleInTriple(triple: Quad): TurtleObstacle | undefined {
  const [subject, predicate, object] = [triple.subject, triple.predicate, triple.object] as Term[];
  if ([subject, predicate, object].some((term) => term.termType === "Variable")) {
    return "formula";
  }
  if (subject.termType === "Literal") {
    return "subject";
  }
  if (predicate.termType !== "NamedNode") {
    return "predicate";
  }
  for (const nested of [asTriple(subject), asTriple(object)]) {
    const obstacle = nested && obstacleInTriple(nested);
    if (obstacle) {
      return obstacle;
    }
  }
  return undefined;
}

/**
 * The first thing in `quads` that Turtle cannot express. The N3 writer writes
 * these anyway, and the result does not parse as Turtle.
 */
export function turtleObstacle(quads: readonly Quad[], format: OntologyFormat): TurtleObstacle | undefined {
  for (const quad of quads) {
    if (quad.graph.termType !== "DefaultGraph") {
      // Notation3 has no named graphs: the parser puts the content of `{ }` into a graph of its own.
      return format === "notation3" ? "formula" : "namedGraph";
    }
    const obstacle = obstacleInTriple(quad);
    if (obstacle) {
      return obstacle;
    }
  }
  return undefined;
}

/** `quads` as Turtle, or `undefined` when the text does not read back as the same number of statements. */
export async function serializeToTurtle(quads: Quad[], prefixes: Record<string, string>): Promise<string | undefined> {
  const turtle = await new Promise<string>((resolve, reject) => {
    const writer = new N3.Writer({ prefixes: { ...WELL_KNOWN_PREFIXES, ...prefixes } });
    writer.addQuads(quads);
    writer.end((error, result) => (error ? reject(error) : resolve(result)));
  });
  const { quads: written, errors } = await parseOntology(turtle, "turtle", "urn:converted");
  return errors.length === 0 && written.length === quads.length ? turtle : undefined;
}
