import { afterEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { planAddLinkType, planDeleteElement } from "../objectOntology/edit/operations";
import { planAndVerifyAddClass } from "../edit/addClass";
import { formatMessage, setTranslator, t } from "./translate";

// Ontology: actionTypes.editFromDiagram

const SRC = join(__dirname, "..");
const bundle = JSON.parse(readFileSync(join(SRC, "../l10n/bundle.l10n.ja.json"), "utf8")) as Record<string, string>;

const DOC = `objectOntology: 1
name: Fleet
objectTypes:
  Vehicle:
    primaryKey: vehicleId
    properties:
      vehicleId: { type: string }
`;
const VEHICLE = "urn:object-ontology:fleet#Vehicle";

function sourcesIn(dir: string): string[] {
  return readdirSync(join(SRC, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith("test"))
    .map((f) => join(SRC, dir, f));
}

describe("t", () => {
  afterEach(() => setTranslator(formatMessage));

  it("fills in the values without a translator", () => {
    expect(t("{0} uses {1}", "a", "b")).toBe("a uses b");
  });

  it("REQ-020 editFromDiagram: gives the reason for a refusal in the display language", async () => {
    setTranslator((message, ...args) => formatMessage(bundle[message] ?? message, ...args));
    const link = planAddLinkType(DOC, VEHICLE, VEHICLE, " ");
    expect(link).toEqual({ ok: false, reason: "リンクには名前が必要です。" });
    const key = planDeleteElement(DOC, `${VEHICLE}.vehicleId`);
    expect(key.ok ? "" : key.reason).toContain("primaryKey");
    expect(key.ok ? "" : key.reason).toMatch(/[ぁ-ん]/);
    const addClass = await planAndVerifyAddClass("", "file:///a.ttl", [], " ", undefined);
    expect(addClass.reason).toMatch(/[ぁ-ん]/);
  });
});

describe("NFR-002: every message has a translation", () => {
  it("finds each translated text of the source in the bundle", () => {
    const missing = sourcesIn(".").flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)]
        .map((match) => JSON.parse(`"${match[1]}"`) as string)
        .filter((message) => !(message in bundle)),
    );
    expect(missing).toEqual([]);
  });

  it("has no reason for a refused edit that is only in English", () => {
    const untranslated = [...sourcesIn("edit"), ...sourcesIn("objectOntology/edit")].flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/(?:reason: |error: |undefined : |^\s*: )(["`][A-Za-z$"][^\n]*)/gm)].map((match) => match[1]),
    );
    expect(untranslated).toEqual([]);
  });
});
