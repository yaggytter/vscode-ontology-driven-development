import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv from "ajv";
import { parse } from "yaml";
import { checkObjectOntology } from "./check";

// Ontology: actionTypes.diagnoseDocument

/**
 * P1 acceptance criterion A5: the JSON Schema (used by editors for
 * completion and validation) accepts the existing samples and the P1
 * worked example.
 */
const CORE_ROOT = join(__dirname, "..");
const REPO_ROOT = join(CORE_ROOT, "..", "..");
const schema = JSON.parse(readFileSync(join(CORE_ROOT, "schemas", "object-ontology.schema.json"), "utf8"));
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

const samplesDir = join(REPO_ROOT, "packages", "vscode", "samples");
const files = [
  ...readdirSync(samplesDir)
    .filter((name) => name.endsWith(".oont.yaml"))
    .map((name) => join(samplesDir, name)),
  join(REPO_ROOT, "examples", "claude-code", "object-ontology-mcp", "delivery", "delivery-ops.oont.yaml"),
  join(REPO_ROOT, "examples", "claude-code", "object-ontology-mcp", "support", "support-desk.oont.yaml"),
  join(CORE_ROOT, "fixtures", "room-booking.p1.oont.yaml"),
];

describe("JSON Schema accepts existing and P1 files (A5)", () => {
  it("finds the bundled samples", () => {
    expect(files.length).toBeGreaterThanOrEqual(7);
  });

  for (const file of files) {
    it(file.slice(REPO_ROOT.length + 1), () => {
      const ok = validate(parse(readFileSync(file, "utf8")));
      expect(validate.errors ?? []).toEqual([]);
      expect(ok).toBe(true);
    });
  }

  it("REQ-070 diagnoseDocument: accepts as and generated, and rejects a name that is not an API name", () => {
    const file = (as: string) => ({
      objectOntology: 1,
      name: "Tickets",
      objectTypes: { Ticket: { primaryKey: "id", properties: { id: { type: "string", generated: true } } } },
      actionTypes: { open: { rules: [{ op: "createObject", objectType: "Ticket", as }] } },
    });
    expect(validate(file("newTicket"))).toBe(true);
    expect(validate(file("new-ticket"))).toBe(false);
  });

  it("REQ-079 diagnoseDocument: accepts renamedFrom on everything that can be renamed, and rejects what is not an API name", () => {
    const file = (renamedFrom: string | null) => ({
      objectOntology: 1,
      name: "Tickets",
      interfaces: { Named: { renamedFrom, properties: {} } },
      objectTypes: { Ticket: { renamedFrom, primaryKey: "id", properties: { id: { type: "string", renamedFrom } } } },
      linkTypes: { next: { renamedFrom, from: { objectType: "Ticket", name: "next" }, to: { objectType: "Ticket", name: "previous" } } },
      actionTypes: { open: { renamedFrom, parameters: { note: { type: "string", renamedFrom } } } },
    });
    expect(validate(file("old"))).toBe(true);
    expect(validate(file(null))).toBe(true);
    expect(validate(file("old-name"))).toBe(false);
  });

  it("REQ-007, REQ-009, REQ-044 diagnoseDocument: accepts trigger, callers, reversible, reversedBy and approval without a value, as the parser does", () => {
    const text = "objectOntology: 1\nname: T\nactionTypes:\n  open:\n    trigger:\n    callers:\n    reversible:\n    reversedBy:\n    approval:\n";
    expect(checkObjectOntology(text).diagnostics.filter((d) => d.severity !== "info")).toEqual([]);
    expect(validate(parse(text))).toBe(true);
    expect(validate(parse(text.replace("callers:", "callers: []")))).toBe(false);
  });

  it("REQ-080 diagnoseDocument: accepts allowedFrom, and rejects what names no property or no value", () => {
    const file = (allowedFrom: unknown) => ({
      objectOntology: 1,
      name: "Tickets",
      objectTypes: { Ticket: { primaryKey: "id", properties: { id: { type: "string" }, status: { type: "string", enum: ["open", "done"] } } } },
      actionTypes: { close: { allowedFrom, parameters: { ticket: { type: "objectRef", objectType: "Ticket" } } } },
    });
    expect([{ ticket: { status: ["open"] } }, null].map((v) => validate(file(v)))).toEqual([true, true]);
    expect([{}, { ticket: {} }, { ticket: { status: [] } }, { ticket: { status: "open" } }, ["ticket"]].map((v) => validate(file(v)))).toEqual([false, false, false, false, false]);
  });

  it("rejects an invalid requirement ID and an unknown non-x field", () => {
    const bad = {
      objectOntology: 1,
      name: "Bad",
      requirements: { "REQ 1": "space in id" },
      "y-field": 1,
    };
    expect(validate(bad)).toBe(false);
  });

  it("REQ-007 diagnoseDocument: accepts a trigger with kind and description, and rejects other shapes", () => {
    const withTrigger = (trigger: unknown) => ({
      objectOntology: 1,
      name: "Booking",
      actionTypes: { releaseNoShow: { parameters: { bookingId: { type: "string" } }, trigger } },
    });
    expect(validate(withTrigger({ kind: "schedule", description: "Every minute.", "x-note": 1 }))).toBe(true);
    expect(validate(withTrigger({ kind: "cron", description: "Every minute." }))).toBe(false);
    expect(validate(withTrigger({ kind: "event" }))).toBe(false);
    expect(validate(withTrigger({ kind: "event", description: " " })), "a blank description").toBe(false);
    expect(validate(withTrigger({ kind: "event", description: "On cancel.", every: "1m" }))).toBe(false);
    expect(validate(withTrigger("every minute"))).toBe(false);
  });

  it("REQ-009 diagnoseDocument: accepts a non-empty list of known callers, and rejects other shapes", () => {
    const withCallers = (callers: unknown) => ({
      objectOntology: 1,
      name: "Booking",
      actionTypes: { releaseNoShow: { parameters: { bookingId: { type: "string" } }, callers } },
    });
    expect(validate(withCallers(["system"]))).toBe(true);
    expect(validate(withCallers(["user", "agent", "system"]))).toBe(true);
    expect(validate(withCallers(["agent", "agent"])), "a repeated value is only a warning").toBe(true);
    for (const bad of [[], ["robot"], "system"]) {
      expect(validate(withCallers(bad)), JSON.stringify(bad)).toBe(false);
    }
  });

  it("REQ-044 diagnoseDocument: accepts reversible, reversedBy and approval, and rejects other shapes", () => {
    const withFields = (fields: object) => ({
      objectOntology: 1,
      name: "Booking",
      actionTypes: { reserveRoom: { parameters: { bookingId: { type: "string" } }, ...fields } },
    });
    const approval = { by: "reviewer", description: "Another admin agrees." };
    for (const good of [{ reversible: false }, { reversible: true, reversedBy: ["cancelBooking"] }, { approval }, { approval: { ...approval, by: "requester", "x-note": 1 } }]) {
      expect(validate(withFields(good)), JSON.stringify(good)).toBe(true);
    }
    for (const bad of [
      { reversible: "no" },
      { reversible: true, reversedBy: [] },
      { reversible: true, reversedBy: "cancelBooking" },
      { approval: { ...approval, by: "human" } },
      { approval: { by: "reviewer" } },
      { approval: { by: "reviewer", description: " " } },
      { approval: { ...approval, role: "admin" } },
      { approval: "reviewer" },
    ]) {
      expect(validate(withFields(bad)), JSON.stringify(bad)).toBe(false);
    }
  });

  it("REQ-074 diagnoseDocument: accepts cel as the exprLanguage, and nothing else", () => {
    expect(validate({ objectOntology: 1, exprLanguage: "cel" })).toBe(true);
    for (const exprLanguage of ["sql", "", null, ["cel"]]) {
      expect(validate({ objectOntology: 1, exprLanguage }), String(exprLanguage)).toBe(false);
    }
  });

  it("REQ-008 diagnoseDocument: accepts a rule with a non-empty description, and rejects an empty one", () => {
    const withRule = (rule: unknown) => ({
      objectOntology: 1,
      name: "Booking",
      actionTypes: { cancelBooking: { parameters: { bookingId: { type: "string" } }, rules: [rule] } },
    });
    expect(validate(withRule({ op: "deleteObject", objectType: "Booking", object: "bookingId", description: "Only when nobody checked in." }))).toBe(true);
    expect(validate(withRule({ op: "deleteObject", objectType: "Booking", object: "bookingId", description: "" }))).toBe(false);
    expect(validate(withRule({ op: "deleteObject", objectType: "Booking", object: "bookingId", description: ["a"] }))).toBe(false);
    expect(validate(withRule({ op: "deleteObject", objectType: "Booking", object: "bookingId", description: "   " }))).toBe(false);
    expect(validate(withRule({ op: "deleteObject", objectType: "Booking", object: "bookingId", description: 42 }))).toBe(false);
  });
});
