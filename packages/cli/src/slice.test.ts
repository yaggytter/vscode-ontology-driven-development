import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyFileSync, existsSync, linkSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main, type CliIo } from "./cli";

// Ontology: actionTypes.sliceOntology

const SAMPLE = join(__dirname, "..", "..", "vscode", "samples", "room-booking.oont.yaml");
let cwd: string;

beforeAll(() => {
  cwd = mkdtempSync(join(tmpdir(), "oont-slice-"));
  copyFileSync(SAMPLE, join(cwd, "booking.oont.yaml"));
  writeFileSync(join(cwd, "broken.oont.yaml"), readFileSync(SAMPLE, "utf8").replace("objectType: Room, name: bookings", "objectType: Rom, name: bookings"));
  writeFileSync(join(cwd, "notes.txt"), "hello\n");
});
afterAll(() => rmSync(cwd, { recursive: true, force: true }));

async function run(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: CliIo = { cwd, stdout: (text) => (out += text), stderr: (text) => (err += text) };
  return { code: await main(args, io), out, err };
}

describe("REQ-059 sliceOntology: oont slice", () => {
  it("REQ-059 sliceOntology: writes a file that validates without a warning", async () => {
    expect(await run("slice", "booking.oont.yaml", "cancelBooking", "--objects", "-o", "cancel.oont.yaml")).toEqual({ code: 0, out: "", err: "" });
    expect(readFileSync(join(cwd, "cancel.oont.yaml"), "utf8")).toMatch(/^# Slice of booking\.oont\.yaml: actionTypes\.cancelBooking\. /);
    expect(await run("validate", "--strict", "cancel.oont.yaml")).toEqual({ code: 0, out: "1 file checked: 0 errors, 0 warnings\n", err: "" });
  });

  it("REQ-059, REQ-041 sliceOntology: writes the summary of the slice", async () => {
    const { code, out } = await run("slice", "booking.oont.yaml", "Room", "--format", "summary");
    expect(code).toBe(0);
    expect(out).toMatch(/^> Slice of booking\.oont\.yaml: objectTypes\.Room\..*\n> Only in part: Member, Booking\.\n> Left out: .*\n\n# Ontology: Meeting Room Booking\n/);
    expect(out).toContain("suspendRoom");
    expect(out).not.toContain("checkIn");
  });

  it("REQ-059 sliceOntology: starts from requirements", async () => {
    const { code, out } = await run("slice", "booking.oont.yaml", "--requirement", "REQ-006", "--requirement", "REQ-004");
    expect(code).toBe(0);
    expect(out).toMatch(/^# Slice of booking\.oont\.yaml: REQ-004, REQ-006\. /);
    expect(out).toContain("  releaseNoShow:");
  });

  it.each<[string, string[], string]>([
    ["REQ-059 sliceOntology: rejects a missing file", ["slice"], "slice needs a file and the name of an element."],
    ["REQ-059 sliceOntology: rejects no name", ["slice", "booking.oont.yaml"], "A slice needs the name of an element or a requirement."],
    ["REQ-059 sliceOntology: rejects an unknown name", ["slice", "booking.oont.yaml", "Rooom"], 'no element "Rooom". Did you mean "Room"?'],
    ["REQ-059 sliceOntology: rejects an unknown requirement", ["slice", "booking.oont.yaml", "--requirement", "REQ-999"], 'no requirement "REQ-999"'],
    ["REQ-059 sliceOntology: rejects another kind of file", ["slice", "notes.txt", "Room"], "notes.txt is not an Object Ontology file"],
    ["REQ-059 sliceOntology: rejects a directory", ["slice", ".", "Room"], "is a directory"],
    ["REQ-059 sliceOntology: rejects an unknown format", ["slice", "booking.oont.yaml", "Room", "--format", "json"], 'Unknown format "json". Use yaml or summary.'],
    ["REQ-059 sliceOntology: rejects its source as the output", ["slice", "booking.oont.yaml", "Room", "-o", "./booking.oont.yaml"], "A slice does not replace its source."],
  ])("%s with exit code 2 (REQ-051 sliceOntology)", async (_, args, message) => {
    const { code, out, err } = await run(...args);
    expect({ code, out }).toEqual({ code: 2, out: "" });
    expect(err).toContain(message);
  });

  it("REQ-059, REQ-051 sliceOntology: writes nothing for a file with errors, and shows them", async () => {
    const { code, err } = await run("slice", "broken.oont.yaml", "Member", "-o", "never.oont.yaml");
    expect(code).toBe(2);
    expect(err).toContain('refers to unknown object type "Rom"');
    expect(existsSync(join(cwd, "never.oont.yaml"))).toBe(false);
  });

  it("REQ-059 sliceOntology: rejects its source under another name too (REQ-051 sliceOntology)", async () => {
    const source = readFileSync(join(cwd, "booking.oont.yaml"), "utf8");
    linkSync(join(cwd, "booking.oont.yaml"), join(cwd, "hard.yaml"));
    // The other case is the same file only where the file system does not tell them apart.
    const others = ["hard.yaml", ...(existsSync(join(cwd, "BOOKING.oont.yaml")) ? ["BOOKING.oont.yaml"] : [])];
    for (const other of others) {
      expect((await run("slice", "booking.oont.yaml", "Room", "-o", other)).code).toBe(2);
    }
    expect(readFileSync(join(cwd, "booking.oont.yaml"), "utf8")).toBe(source);
  });

  it("REQ-051 sliceOntology: --help writes nothing else", async () => {
    const { code, out } = await run("slice", "booking.oont.yaml", "Room", "--help");
    expect(code).toBe(0);
    expect(out).toMatch(/^Usage:/m);
  });
});
