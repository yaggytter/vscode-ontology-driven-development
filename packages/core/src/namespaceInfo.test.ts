import { describe, expect, it } from "vitest";
import { parseObjectOntology } from "./parse";
import { sharedNamespaceInfo, type NamedOntology } from "./sharedNamespaces";

// Ontology: actionTypes.diagnoseDocument, actionTypes.validateOntologies

const AMBIGUOUS = "namespace-ambiguous";
const file = (head: string): string => `objectOntology: 1\n${head}objectTypes:\n  Room: { primaryKey: id, properties: { id: string } }\n`;
const read = (head: string) => parseObjectOntology(file(head));

describe("namespace-ambiguous", () => {
  it("REQ-002 diagnoseDocument: tells that a name in another script gives a namespace that others may share", () => {
    const text = file("name: 会議室予約\n");
    const { diagnostics } = parseObjectOntology(text);
    expect(diagnostics).toEqual([
      {
        severity: "info",
        code: AMBIGUOUS,
        message: 'Only the ASCII letters and digits of name make the namespace "urn:object-ontology:ontology#", so another ontology may get the same one. Write namespace to keep them apart.',
        range: { start: text.indexOf("会"), end: text.indexOf("会") + 5 },
      },
    ]);
    expect(read("name: 会議室 Booking\n").diagnostics.map((d) => d.code)).toEqual([AMBIGUOUS]);
  });

  it("REQ-002 diagnoseDocument: reports only the error for a namespace with no value", () => {
    expect(read("name: 人事\nnamespace:\n").diagnostics.map((d) => [d.severity, d.message])).toEqual([["error", "namespace must be a single value."]]);
  });

  it("REQ-002 diagnoseDocument: says nothing for an ASCII name, a missing name or a written namespace", () => {
    expect(read("name: Meeting Room (v2) - Tokyo & Osaka\n").diagnostics).toEqual([]);
    expect(read("").diagnostics).toEqual([]);
    expect(read('name: 人事\nnamespace: "urn:example:hr#"\n').diagnostics).toEqual([]);
  });

  it("REQ-002 diagnoseDocument: reports only the error for a namespace that is not an IRI", () => {
    expect(read("name: 人事\nnamespace: hr\n").diagnostics.map((d) => d.severity)).toEqual(["error"]);
  });

  it("REQ-002 diagnoseDocument: does not change how the namespace is made", () => {
    expect(read("name: 会議室予約\n").ontology?.namespace).toBe("urn:object-ontology:ontology#");
    expect(read("name: 会議室 Booking\n").ontology?.namespace).toBe("urn:object-ontology:booking#");
  });
});

describe("namespace-shared", () => {
  const named = (path: string, head: string): NamedOntology => ({ path, parsed: read(head) });

  it("REQ-050 validateOntologies: tells each file which others have its namespace", () => {
    const found = sharedNamespaceInfo([named("a", "name: 会議室予約\n"), named("b", 'name: B\nnamespace: "urn:b#"\n'), named("c", "name: 人事\n")]);
    expect([...found.keys()]).toEqual(["a", "c"]);
    expect(found.get("a")).toMatchObject({
      severity: "info",
      code: "namespace-shared",
      message: 'The namespace "urn:object-ontology:ontology#" is also used by c. Elements with the same name get the same IRI.',
    });
    expect(found.get("c")?.message).toContain("also used by a.");
  });

  it("REQ-050 validateOntologies: points at the written namespace, else at the name, else at the start", () => {
    const written = 'name: A\nnamespace: "urn:x#"\n';
    const found = sharedNamespaceInfo([named("a", written), named("b", written)]);
    expect(found.get("a")?.range.start).toBe(file(written).indexOf('"urn:x#"'));
    const byName = sharedNamespaceInfo([named("a", "name: 予約\n"), named("b", "name: 人事\n")]);
    expect(byName.get("a")?.range.start).toBe(file("name: 予約\n").indexOf("予"));
    expect(sharedNamespaceInfo([named("a", ""), named("b", "")]).get("a")?.range.start).toBe(0);
  });

  it("REQ-050 validateOntologies: names three files and counts the rest", () => {
    const found = sharedNamespaceInfo(["a", "b", "c", "d", "e", "f"].map((path) => named(path, "name: 予約\n")));
    expect(found.get("a")?.message).toContain("also used by b, c, d and 2 more.");
  });

  it("REQ-050 validateOntologies: leaves out files that cannot be read as an ontology", () => {
    const broken: NamedOntology = { path: "x", parsed: parseObjectOntology("just text") };
    expect(sharedNamespaceInfo([broken, { ...broken, path: "y" }, named("a", "name: A\n")]).size).toBe(0);
    const syntaxError = named("z", "name: A\ndescription: x\ndescription: y\n");
    expect(syntaxError.parsed.ontology).toBeDefined();
    expect(sharedNamespaceInfo([named("a", "name: A\n"), syntaxError]).size).toBe(0);
  });
});
