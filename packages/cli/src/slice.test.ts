import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

describe("REQ-059 sliceOntology: oont slice --changed", () => {
  const FILE = "ontology/booking.oont.yaml";
  let repo: string;

  function git(...args: string[]): void {
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: repo });
  }

  function commit(text: string): void {
    writeFileSync(join(repo, FILE), text);
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", "change");
  }

  async function changed(range: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
    let out = "";
    let err = "";
    const code = await main(["slice", FILE, "--changed", range, ...args], { cwd: repo, stdout: (text) => (out += text), stderr: (text) => (err += text) });
    return { code, out, err };
  }

  beforeAll(() => {
    repo = join(cwd, "repo");
    mkdirSync(join(repo, "ontology"), { recursive: true });
    const text = readFileSync(SAMPLE, "utf8");
    git("init", "-q", "-b", "main");
    commit(text);
    git("tag", "start");
    git("checkout", "-q", "-b", "work");
    const work = text.replace("now < booking.startsAt", "now <= booking.startsAt").replace("now: \"2026-11-19T15:00:00+09:00\", expect: { rejectedBy: [notStarted] }", "now: \"2026-11-19T15:00:01+09:00\", expect: { rejectedBy: [notStarted] }");
    commit(work);
    git("checkout", "-q", "-b", "removal");
    commit(work.replace(/ {2}suspendRoom:[\s\S]*?\n(?=objects:)/, "").replace("REQ-007: 総務は", "REQ-007: 管理者は").replace(/ {2}REQ-008.*\n/, ""));
    git("checkout", "-q", "main");
    commit(text.replace("Start using a booked room", "Use a booked room"));
  });

  it("REQ-059 sliceOntology: starts from what the branch changed, not from later work in the base", async () => {
    const { code, out, err } = await changed("main..work");
    expect({ code, err }).toEqual({ code: 0, err: "" });
    expect(out).toMatch(/^# Slice of booking\.oont\.yaml@work: actionTypes\.cancelBooking\. /);
    expect(out).toContain("now <= booking.startsAt");
    expect(out).not.toContain("checkIn");
  });

  it("REQ-059 sliceOntology: names the file, also when the branch name has a slash", async () => {
    git("branch", "feat/work", "work");
    expect((await changed("main..feat/work")).out).toMatch(/^# Slice of booking\.oont\.yaml@feat\/work: /);
  });

  it("REQ-059 sliceOntology: takes an absolute path too", async () => {
    let out = "";
    const code = await main(["slice", join(repo, FILE), "--changed", "main..work"], { cwd: join(repo, "ontology"), stdout: (text) => (out += text), stderr: () => undefined });
    expect(code).toBe(0);
    expect(out).toContain("actionTypes.cancelBooking");
  });

  it("REQ-059 sliceOntology: names what is gone, and what cannot be a start", async () => {
    expect((await changed("start..removal")).out).toContain("# Changed in start..removal, but not a start: requirements.REQ-008 (removed), actionTypes.suspendRoom (removed), requirements.REQ-007.\n");
  });

  it("REQ-059 sliceOntology: adds the named elements", async () => {
    expect((await changed("main..work", "suspendRoom")).out).toContain("actionTypes.cancelBooking, actionTypes.suspendRoom.");
  });

  it("REQ-059 sliceOntology: writes nothing when no element changed", async () => {
    expect(await changed("start..start", "-o", "none.oont.yaml")).toEqual({ code: 0, out: "", err: "oont: No element changed in start..start, so there is no slice.\n" });
    expect(existsSync(join(repo, "none.oont.yaml"))).toBe(false);
  });

  it.each([
    ["REQ-059 sliceOntology: rejects something else than a range", "main", "slice needs a range of the form <base>..<head>"],
    ["REQ-059 sliceOntology: rejects an unknown commit", "main..nowhere", "git rev-parse failed"],
  ])("%s with exit code 2 (REQ-051 sliceOntology)", async (_, range, message) => {
    const { code, out, err } = await changed(range);
    expect({ code, out }).toEqual({ code: 2, out: "" });
    expect(err).toContain(message);
  });
});
