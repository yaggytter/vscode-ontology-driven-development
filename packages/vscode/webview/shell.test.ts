import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_TEMPLATE } from "./shell";

// Paths below are relative to the extension package, whatever the cwd.
const PACKAGE_ROOT = join(__dirname, "..");

/**
 * The template's element ids are the contract main.ts looks up with
 * `getElementById`, and a mismatch fails at runtime inside a webview where it
 * is awkward to notice — the control simply never appears. main.ts is not unit
 * testable (it wires a live DOM and a cytoscape instance at import time), so
 * this checks the one thing that binds the two files together.
 */
describe("APP_TEMPLATE", () => {
  const templateIds = new Set([...APP_TEMPLATE.matchAll(/id="([^"]+)"/g)].map((match) => match[1]));
  const mainSource = readFileSync(join(PACKAGE_ROOT, "webview/main.ts"), "utf8");
  const lookedUpIds = [...mainSource.matchAll(/getElementById\("([^"]+)"\)/g)].map((match) => match[1]);

  it("declares every id main.ts looks up", () => {
    const missing = lookedUpIds.filter((id) => id !== "app" && !templateIds.has(id));
    expect(missing).toEqual([]);
  });

  it("references every id it declares from either main.ts or the stylesheet", () => {
    // An id nothing points at is dead markup, or a control that was wired up
    // and then lost. Styling by id is legitimate, so the stylesheet counts.
    const styleSheet = readFileSync(join(PACKAGE_ROOT, "webview/style.css"), "utf8");
    const unused = [...templateIds].filter(
      (id) => !lookedUpIds.includes(id) && !styleSheet.includes(`#${id}`),
    );
    expect(unused).toEqual([]);
  });

  it("carries the schema-statements switch as a labelled checkbox", () => {
    // A pressed button expressed an on/off weakly and, in the sibling browser
    // package, had no styling behind its active state at all.
    expect(APP_TEMPLATE).toMatch(/id="schema-statements-checkbox" type="checkbox"/);
  });

  it("offers Explore and All as a group of two buttons", () => {
    expect(APP_TEMPLATE).toMatch(/id="triples-mode-toggle" class="view-toggle" role="group"/);
    expect(templateIds.has("triples-explore-btn")).toBe(true);
    expect(templateIds.has("triples-all-btn")).toBe(true);
  });

  it("interpolates nothing, so untrusted ontology content cannot reach it", () => {
    expect(APP_TEMPLATE).not.toContain("${");
  });
});
