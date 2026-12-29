// Ontology: actionTypes.diagnoseDocument
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DIAGNOSTIC_CODES, diagnosticDocsUrl } from "./diagnosticCodes";
import { MAX_OBJECT_RECORDS } from "./limits";
import { checkObjectOntology } from "./check";
import { MAX_DOCUMENT_LENGTH } from "./parse";
import { sharedNamespaceInfo } from "./sharedNamespaces";

const HEADER = "objectOntology: 1\nname: Example\n";

/** The sections of the page by code, each with its example when it has one. */
function sections(language: string): Map<string, { text: string; example?: string }> {
  const page = readFileSync(fileURLToPath(new URL(`../../../docs/${language}/reference/diagnostics.md`, import.meta.url)), "utf8");
  return new Map(
    [...page.matchAll(/^### `([^`]+)`\n(.*?)(?=^#|$(?![\s\S]))/gms)].map(([, code, text]) => [code, { text, example: /```yaml\n(.*?)```/s.exec(text)?.[1] }]),
  );
}

function codesOf(text: string): string[] {
  return checkObjectOntology(text, { fileExists: (path) => path === "requirements.md" }).diagnostics.map((d) => d.code);
}

function withHeader(example: string): string {
  if (example.startsWith("objectOntology:") || example.startsWith("- ")) {
    return example;
  }
  return example.startsWith("name:") ? `objectOntology: 1\n${example}` : HEADER + example;
}

/** Too large, or needing two files, to be an example on the page. */
const WITHOUT_EXAMPLE = ["document-too-large", "extension-unreadable", "namespace-shared", "objects-truncated"];

describe("diagnostic codes", () => {
  for (const language of ["en", "ja"]) {
    const page = sections(language);

    it(`REQ-002 diagnoseDocument: the ${language} page explains every code, in the same order`, () => {
      expect([...page.keys()]).toEqual([...DIAGNOSTIC_CODES]);
      expect([...page].filter(([, { example }]) => example === undefined).map(([code]) => code).sort()).toEqual(WITHOUT_EXAMPLE);
    });

    for (const [code, { example }] of page) {
      if (example !== undefined) {
        it(`REQ-002 diagnoseDocument: the ${language} example of ${code} gives only that diagnostic`, () => {
          expect(new Set(codesOf(withHeader(example)))).toEqual(new Set([code]));
        });
      }
    }
  }

  it("REQ-002 diagnoseDocument: codes for what is too large to read", () => {
    const rooms = Array.from({ length: MAX_OBJECT_RECORDS + 1 }, (_, i) => `    - { roomId: R-${i} }`).join("\n");
    expect(codesOf(" ".repeat(MAX_DOCUMENT_LENGTH + 1))).toEqual(["document-too-large"]);
    expect(codesOf(`${HEADER}objectTypes:\n  Room: { primaryKey: roomId, properties: { roomId: string } }\nobjects:\n  Room:\n${rooms}\n`)).toEqual(["objects-truncated"]);
    const aliases = Array.from({ length: 9 }, (_, i) => `  - &a${i + 1} [${`*a${i}, `.repeat(9)}]`).join("\n");
    expect(codesOf(`${HEADER}x-list:\n  - &a0 [x]\n${aliases}\n`)).toEqual(["extension-unreadable"]);
  });

  it("REQ-050 validateOntologies: a code for files that share a namespace", () => {
    const parsed = checkObjectOntology(HEADER);
    const found = sharedNamespaceInfo([{ path: "a", parsed }, { path: "b", parsed }]);
    expect(found.get("a")?.code).toBe("namespace-shared");
  });

  it("REQ-002 links a code to its section, in the language of the editor", () => {
    expect(diagnosticDocsUrl("field-unknown", "ja")).toMatch(/\/docs\/ja\/reference\/diagnostics\.md#field-unknown$/);
    expect(diagnosticDocsUrl("field-unknown", "en")).toMatch(/\/docs\/en\/reference\/diagnostics\.md#field-unknown$/);
    expect(diagnosticDocsUrl("field-unknown", "fr")).toMatch(/\/docs\/en\//);
  });
});

describe("a field that takes only certain values", () => {
  const RULES = "    parameters: { room: { type: objectRef, objectType: Room } }\n    rules:\n      - { op: modifyObject, objectType: Room, object: room }\n";
  const action = (body: string) => `${HEADER}objectTypes:\n  Room: { primaryKey: roomId, properties: { roomId: string } }\nactionTypes:\n  close:\n${body}`;
  const cases = [
    ["op", (value: string) => `    rules:\n      - { ${value} }\n`],
    ["by", (value: string) => `    approval: { ${value} description: The manager approves. }\n${RULES}`],
    ["kind", (value: string) => `    trigger: { ${value} description: Every night. }\n${RULES}`],
  ] as const;
  for (const [field, body] of cases) {
    it(`REQ-002 diagnoseDocument: tells a missing ${field} from a wrong one`, () => {
      expect(codesOf(action(body("")))).toEqual(["field-missing"]);
      expect(codesOf(action(body(`${field}: ,`)))).toContain("field-missing");
      expect(codesOf(action(body(`${field}: other,`)))).toEqual(["field-value-invalid"]);
    });
  }
});
