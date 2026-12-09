// Ontology: actionTypes.setExplorationRoot
// Ontology: actionTypes.expandNode
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { objectOntologyToQuads, parseObjectOntology } from "@yaggytter/object-ontology-core";
import { parseOntology } from "../../src/rdf/parse";
import { buildGraphModel, type OntologyGraph } from "../../src/rdf/graphModel";
import {
  buildExplorationIndex,
  explorationCandidates,
  exploreView,
  GROUP_THRESHOLD,
  groupId,
  neighborGroups,
} from "./exploreTriples";
import { emptyExploration, type ExplorationState } from "./exploration";

const PACKAGE_ROOT = join(__dirname, "..", "..");
const EX = "http://ex.org/";

async function graphFor(ttl: string): Promise<OntologyGraph> {
  const { quads } = await parseOntology(`@prefix ex: <${EX}> .\n${ttl}`, "turtle", "http://ex.org/doc");
  return buildGraphModel(quads);
}

function state(partial: Partial<ExplorationState>): ExplorationState {
  return { ...emptyExploration(), ...partial };
}

const ALL_OPTIONS = { showSchemaStatements: false, instancesOnly: false };

describe("exploreView", () => {
  it("draws nothing until a root is chosen", async () => {
    const index = buildExplorationIndex(await graphFor(`ex:a ex:knows ex:b .`), ALL_OPTIONS);
    expect(exploreView(index, emptyExploration()).nodes).toEqual([]);
  });

  it("draws the root and the elements one edge away in either direction", async () => {
    const index = buildExplorationIndex(
      await graphFor(`ex:a ex:knows ex:b . ex:c ex:knows ex:a . ex:b ex:knows ex:d .`),
      ALL_OPTIONS,
    );
    const view = exploreView(index, state({ rootId: `${EX}a` }));
    expect(view.nodes.map((n) => n.id).sort()).toEqual([`${EX}a`, `${EX}b`, `${EX}c`]);
    expect(view.nodes.find((n) => n.id === `${EX}a`)?.isRoot).toBe(true);
    expect(view.edges).toHaveLength(2);
    // ex:d is behind ex:b, so ex:b advertises one more neighbor.
    expect(view.nodes.find((n) => n.id === `${EX}b`)?.hiddenNeighborCount).toBe(1);
  });

  it("adds the neighbors of an expanded node and keeps the rest", async () => {
    const index = buildExplorationIndex(await graphFor(`ex:a ex:knows ex:b . ex:b ex:knows ex:d .`), ALL_OPTIONS);
    const view = exploreView(index, state({ rootId: `${EX}a`, expandedIds: [`${EX}b`] }));
    expect(view.nodes.map((n) => n.id).sort()).toEqual([`${EX}a`, `${EX}b`, `${EX}d`]);
    expect(view.nodes.find((n) => n.id === `${EX}b`)?.isExpanded).toBe(true);
  });

  it("writes literal values as rows on the card instead of nodes", async () => {
    const index = buildExplorationIndex(
      await graphFor(`ex:a ex:name "Alice" ; ex:age 30 ; ex:knows ex:b .`),
      ALL_OPTIONS,
    );
    const view = exploreView(index, state({ rootId: `${EX}a` }));
    expect(view.nodes.map((n) => n.id).sort()).toEqual([`${EX}a`, `${EX}b`]);
    expect(view.nodes.find((n) => n.id === `${EX}a`)?.rows).toEqual(["name: Alice", "age: 30"]);
  });

  it("shows rdf:type as a type chip and does not pull the class in", async () => {
    const index = buildExplorationIndex(
      await graphFor(`
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        ex:Person a rdfs:Class ; rdfs:label "Person" .
        ex:alice a ex:Person ; ex:knows ex:bob .
      `),
      ALL_OPTIONS,
    );
    const view = exploreView(index, state({ rootId: `${EX}alice` }));
    expect(view.nodes.map((n) => n.id).sort()).toEqual([`${EX}alice`, `${EX}bob`]);
    expect(view.nodes.find((n) => n.id === `${EX}alice`)?.typeChips).toEqual([{ id: `${EX}Person`, label: "Person", explorable: true }]);
  });

  it("draws a class's instances when the class is the root", async () => {
    const index = buildExplorationIndex(
      await graphFor(`
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        ex:Person a rdfs:Class .
        ex:alice a ex:Person . ex:bob a ex:Person .
      `),
      ALL_OPTIONS,
    );
    const view = exploreView(index, state({ rootId: `${EX}Person` }));
    expect(view.nodes.map((n) => n.id).sort()).toEqual([`${EX}Person`, `${EX}alice`, `${EX}bob`]);
    expect(view.edges.every((e) => e.target === `${EX}Person`)).toBe(true);
  });

  it("hides domain, range, subClassOf and subPropertyOf unless asked", async () => {
    const ttl = `
      @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
      ex:knows rdfs:domain ex:Person ; rdfs:range ex:Person ; rdfs:subPropertyOf ex:related .
      ex:Person rdfs:subClassOf ex:Agent .
    `;
    const hidden = exploreView(buildExplorationIndex(await graphFor(ttl), ALL_OPTIONS), state({ rootId: `${EX}knows` }));
    expect(hidden.nodes.map((n) => n.id)).toEqual([`${EX}knows`]);

    const shown = exploreView(
      buildExplorationIndex(await graphFor(ttl), { ...ALL_OPTIONS, showSchemaStatements: true }),
      state({ rootId: `${EX}knows` }),
    );
    expect(shown.nodes.map((n) => n.id).sort()).toEqual([`${EX}Person`, `${EX}knows`, `${EX}related`]);
  });

  it("folds standard-vocabulary objects into rows", async () => {
    const index = buildExplorationIndex(
      await graphFor(`
        @prefix owl: <http://www.w3.org/2002/07/owl#> .
        ex:a ex:status owl:Thing ; ex:knows ex:b .
      `),
      ALL_OPTIONS,
    );
    const view = exploreView(index, state({ rootId: `${EX}a` }));
    expect(view.nodes.map((n) => n.id).sort()).toEqual([`${EX}a`, `${EX}b`]);
    expect(view.nodes.find((n) => n.id === `${EX}a`)?.rows).toEqual(["status: Thing"]);
  });

  it(`collapses more than ${GROUP_THRESHOLD} edges of one predicate into a +N group`, async () => {
    const many = Array.from({ length: GROUP_THRESHOLD + 3 }, (_, i) => `ex:hub ex:has ex:item${i} .`).join("\n");
    const index = buildExplorationIndex(await graphFor(`${many}\nex:hub ex:owner ex:alice .`), ALL_OPTIONS);
    const view = exploreView(index, state({ rootId: `${EX}hub` }));
    expect(view.nodes.map((n) => n.id).sort()).toEqual([`${EX}alice`, `${EX}hub`]);
    expect(view.groups).toEqual([
      expect.objectContaining({ ownerId: `${EX}hub`, count: GROUP_THRESHOLD + 3, predicateLabel: "has", direction: "out" }),
    ]);

    const revealed = exploreView(index, state({ rootId: `${EX}hub`, revealedGroupIds: [view.groups[0].id] }));
    expect(revealed.groups).toEqual([]);
    expect(revealed.nodes).toHaveLength(GROUP_THRESHOLD + 5);
  });

  it("names predicates by the property's label when the document gives one", async () => {
    const index = buildExplorationIndex(
      await graphFor(`
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        ex:knows rdfs:label "knows well" . ex:name rdfs:label "full name" .
        ex:a ex:knows ex:b ; ex:name "Alice" .
      `),
      ALL_OPTIONS,
    );
    const view = exploreView(index, state({ rootId: `${EX}a` }));
    expect(view.edges.find((e) => e.target === `${EX}b`)?.predicateLabel).toBe("knows well");
    expect(view.nodes.find((n) => n.id === `${EX}a`)?.rows).toEqual(["full name: Alice"]);
  });

  it("records which vocabulary values each card's rows carry, for SPARQL", async () => {
    const index = buildExplorationIndex(await graphFor(`
        @prefix owl: <http://www.w3.org/2002/07/owl#> .
        ex:a ex:status owl:Thing ; ex:knows ex:b ; ex:name "A" .
      `), ALL_OPTIONS);
    const view = exploreView(index, state({ rootId: `${EX}a` }));
    expect(view.nodes.find((n) => n.isRoot)?.rowValueIds).toEqual(["http://www.w3.org/2002/07/owl#Thing"]);
  });

  it("counts the root as expanded, so it offers no Expand and no (+N) hint", async () => {
    const many = Array.from({ length: GROUP_THRESHOLD + 1 }, (_, i) => `ex:hub ex:has ex:item${i} .`).join("\n");
    const index = buildExplorationIndex(await graphFor(many), ALL_OPTIONS);
    const view = exploreView(index, state({ rootId: `${EX}hub` }));
    expect(view.nodes.find((n) => n.isRoot)?.isExpanded).toBe(true);
  });

  it("does not repeat a group when the root is also listed as expanded", async () => {
    const many = Array.from({ length: GROUP_THRESHOLD + 1 }, (_, i) => `ex:hub ex:has ex:item${i} .`).join("\n");
    const index = buildExplorationIndex(await graphFor(many), ALL_OPTIONS);
    const view = exploreView(index, state({ rootId: `${EX}hub`, expandedIds: [`${EX}hub`] }));
    expect(view.groups).toHaveLength(1);
  });

  it("shows types the document does not declare as chips that cannot be explored", async () => {
    const index = buildExplorationIndex(
      await graphFor(`
        @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
        ex:a a skos:Concept, ex:Undeclared ; ex:knows ex:b .
      `),
      ALL_OPTIONS,
    );
    const view = exploreView(index, state({ rootId: `${EX}a` }));
    expect(view.nodes.find((n) => n.id === `${EX}a`)?.typeChips).toEqual([
      { id: "http://www.w3.org/2004/02/skos/core#Concept", label: "skos:Concept", explorable: false },
      { id: `${EX}Undeclared`, label: "Undeclared", explorable: false },
    ]);
  });

  it("names a group by owner, direction and predicate", () => {
    expect(groupId("a", "out", "p")).toBe("group:out|p|a");
  });

  it("draws only example objects and their classes for an Object Ontology", () => {
    const text = readFileSync(join(PACKAGE_ROOT, "samples", "room-booking.oont.yaml"), "utf8");
    const parsed = parseObjectOntology(text);
    const graph = buildGraphModel(objectOntologyToQuads(parsed.ontology!));
    const index = buildExplorationIndex(graph, { showSchemaStatements: false, instancesOnly: true });
    const candidates = explorationCandidates(index, "", 1000);
    expect(candidates.length).toBeGreaterThan(0);
    // No action types, parameters, rules, requirements or properties.
    expect(candidates.every((c) => !c.id.includes("/action/") && c.kind !== "property")).toBe(true);
    const root = candidates.find((c) => c.kind === "individual")!;
    const view = exploreView(index, state({ rootId: root.id }));
    expect(view.nodes.length).toBeGreaterThan(1);
    expect(view.nodes.find((n) => n.id === root.id)?.typeChips.length).toBe(1);
    // The format's bookkeeping (oont:apiName) is not shown as a value.
    expect(view.nodes.flatMap((n) => n.rows).some((row) => row.startsWith("apiName"))).toBe(false);
  });
});

describe("explorationCandidates", () => {
  it("lists the best connected elements first and filters by label", async () => {
    const index = buildExplorationIndex(
      await graphFor(`ex:hub ex:p ex:a , ex:b , ex:c . ex:a ex:p ex:b .`),
      ALL_OPTIONS,
    );
    expect(explorationCandidates(index, "", 2).map((c) => c.id)).toEqual([`${EX}hub`, `${EX}a`]);
    expect(explorationCandidates(index, "HU", 10).map((c) => c.id)).toEqual([`${EX}hub`]);
  });

  it("leaves blank nodes out of the list", async () => {
    const index = buildExplorationIndex(await graphFor(`ex:a ex:p [ ex:q ex:b ] .`), ALL_OPTIONS);
    expect(explorationCandidates(index, "", 10).every((c) => !c.id.startsWith("_:"))).toBe(true);
    expect(index.nodes.size).toBe(3);
  });
});

describe("neighborGroups", () => {
  it("lists outgoing and incoming neighbors by predicate", async () => {
    const index = buildExplorationIndex(
      await graphFor(`ex:a ex:knows ex:b , ex:c . ex:d ex:likes ex:a .`),
      ALL_OPTIONS,
    );
    expect(neighborGroups(index, `${EX}a`)).toEqual([
      {
        direction: "out",
        predicateLabel: "knows",
        groupId: groupId(`${EX}a`, "out", `${EX}knows`),
        items: [{ id: `${EX}b`, label: "b" }, { id: `${EX}c`, label: "c" }],
      },
      { direction: "in", predicateLabel: "likes", groupId: groupId(`${EX}a`, "in", `${EX}likes`), items: [{ id: `${EX}d`, label: "d" }] },
    ]);
  });
});
