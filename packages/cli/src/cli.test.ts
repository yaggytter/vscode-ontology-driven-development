import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  agentToolsJson,
  buildContextSummary,
  objectOntologyToTurtle,
  parseObjectOntology,
  type CasesDocument,
} from "@yaggytter/object-ontology-core";
import { main, type CliIo } from "./cli";

// Ontology: actionTypes.exportOntology, actionTypes.validateOntologies, actionTypes.checkTrace

/** P1 spec 6.2-6.4: `oont validate` and `oont export` (acceptance criteria A7, A8). */
const REPO_ROOT = join(__dirname, "..", "..", "..");
const P1_EXAMPLE = join(REPO_ROOT, "packages", "core", "fixtures", "room-booking.p1.oont.yaml");
const SAMPLE = join(REPO_ROOT, "packages", "vscode", "samples", "delivery-ops.oont.yaml");

const CLEAN = `objectOntology: 1
name: Clean
requirements:
  REQ-001: Book a room
objectTypes:
  Room:
    requirements: [REQ-001]
    primaryKey: id
    properties:
      id: string
`;
// Each file has its own name, so that no namespace-shared info is reported.
const WARNING_ONLY = CLEAN.replace("name: Clean", "name: Warning only").replace("  REQ-001: Book a room\n", "  REQ-001: Book a room\n  REQ-008: Nobody uses this\n");
const WITH_ERROR = CLEAN.replace("name: Clean", "name: With error").replace("requirements: [REQ-001]", "requirements: [REQ-001, REQ-010]");

let dir: string;

async function runAsync(args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: CliIo = { cwd: dir, stdout: (text) => (out += text), stderr: (text) => (err += text) };
  const code = await main(args, io);
  return { code, out, err };
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "oont-cli-"));
  writeFileSync(join(dir, "clean.oont.yaml"), CLEAN);
  writeFileSync(join(dir, "warning.oont.yaml"), WARNING_ONLY);
  writeFileSync(join(dir, "error.oont.yaml"), WITH_ERROR);
  writeFileSync(join(dir, "plain.yaml"), "just: yaml\n");
  writeFileSync(join(dir, "marker.yaml"), CLEAN);
  mkdirSync(join(dir, "tree", "nested"), { recursive: true });
  mkdirSync(join(dir, "tree", "node_modules"), { recursive: true });
  mkdirSync(join(dir, "tree", ".hidden"), { recursive: true });
  mkdirSync(join(dir, "empty"), { recursive: true });
  writeFileSync(join(dir, "tree", "a.oont.yaml"), CLEAN);
  writeFileSync(join(dir, "tree", "nested", "b.oont.yml"), WARNING_ONLY);
  writeFileSync(join(dir, "tree", "nested", "c.oont.json"), JSON.stringify({ objectOntology: 1, name: "Json" }));
  writeFileSync(join(dir, "tree", "nested", "ignored.yaml"), "not: checked\n");
  writeFileSync(join(dir, "tree", "node_modules", "x.oont.yaml"), WITH_ERROR);
  writeFileSync(join(dir, "tree", ".hidden", "y.oont.yaml"), WITH_ERROR);
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("oont validate (A7)", () => {
  it("exits 0 and prints only the summary for a clean file", async () => {
    const result = await runAsync(["validate", "clean.oont.yaml"]);
    expect(result).toEqual({ code: 0, out: "1 file checked: 0 errors, 0 warnings\n", err: "" });
  });

  it("prints path:line:col: severity: message [code] and exits 1 on errors", async () => {
    const result = await runAsync(["validate", "error.oont.yaml"]);
    expect(result.code).toBe(1);
    const line = WITH_ERROR.split("\n").findIndex((l) => l.includes("REQ-010")) + 1;
    const column = WITH_ERROR.split("\n")[line - 1].indexOf("REQ-010") + 1;
    expect(result.out).toBe(
      `error.oont.yaml:${line}:${column}: error: Requirement "REQ-010" is not defined in requirements. [requirement-undefined]\n` +
        "1 file checked: 1 error, 0 warnings\n",
    );
  });

  it("exits 0 with warnings only, and 1 with --strict", async () => {
    const lenient = await runAsync(["validate", "warning.oont.yaml"]);
    expect(lenient.code).toBe(0);
    expect(lenient.out).toMatch(/^warning\.oont\.yaml:5:3: warning: Requirement "REQ-008" is not referenced by any element\. \[requirement-unreferenced\]\n/);
    expect(lenient.out).toContain("1 file checked: 0 errors, 1 warning\n");
    expect((await runAsync(["validate", "--strict", "warning.oont.yaml"])).code).toBe(1);
    expect((await runAsync(["validate", "--strict", "clean.oont.yaml"])).code).toBe(0);
  });

  it("REQ-050 validateOntologies: counts lines and columns in the first and the last line, also with CRLF", async () => {
    writeFileSync(join(dir, "ends.oont.yaml"), "foo: 1\r\nobjectOntology: 1\r\nname: Ends\r\n\r\nbar: 2");
    const { files } = JSON.parse((await runAsync(["validate", "ends.oont.yaml", "--format", "json"])).out) as { files: Array<{ diagnostics: Array<{ range: { start: object } }> }> };
    expect(files[0].diagnostics.map((d) => d.range.start)).toEqual([{ line: 1, column: 1 }, { line: 5, column: 1 }]);
  });

  it("REQ-050 validateOntologies: takes no time for the positions of thousands of diagnostics", async () => {
    writeFileSync(join(dir, "many.oont.yaml"), `objectOntology: 1\nname: Many\n${Array.from({ length: 1000 }, (_, i) => `unknown${i}: ${"x".repeat(2000)}\n`).join("")}`);
    const result = await runAsync(["validate", "many.oont.yaml"]);
    expect(result.out).toContain("many.oont.yaml:1002:1: warning: ");
  }, 10_000);

  it("REQ-002 validateOntologies: every line ends with the code of its diagnostic", async () => {
    writeFileSync(join(dir, "legacy.oont.yaml"), "objectOntology: 1\nname: Legacy\nfoo: 1\n");
    const result = await runAsync(["validate", "legacy.oont.yaml"]);
    expect(result.out.split("\n")[0]).toMatch(/^legacy\.oont\.yaml:3:1: warning: Unknown field "foo" in the document\. Expected one of: .*\. \[field-unknown\]$/);
  });

  it("walks directories for *.oont.yaml|yml|json, skipping node_modules and dot directories", async () => {
    const result = await runAsync(["validate", "tree"]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("3 files checked: 0 errors, 1 warning\n");
    expect(result.out).toContain(join("tree", "nested", "b.oont.yml"));
    expect(result.out).not.toContain("node_modules");
    expect(result.out).not.toContain(".hidden");
  });

  it("accepts several paths and counts every file", async () => {
    const result = await runAsync(["validate", "clean.oont.yaml", "error.oont.yaml", "warning.oont.yaml"]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("3 files checked: 1 error, 1 warning\n");
  });

  it("writes the json format of P1 spec 6.3", async () => {
    const result = await runAsync(["validate", "--format", "json", "error.oont.yaml", "clean.oont.yaml"]);
    expect(result.code).toBe(1);
    const report = JSON.parse(result.out);
    const line = WITH_ERROR.split("\n").findIndex((l) => l.includes("REQ-010")) + 1;
    const column = WITH_ERROR.split("\n")[line - 1].indexOf("REQ-010") + 1;
    expect(report).toEqual({
      files: [
        {
          path: "error.oont.yaml",
          diagnostics: [
            {
              severity: "error",
              code: "requirement-undefined",
              message: 'Requirement "REQ-010" is not defined in requirements.',
              range: { start: { line, column }, end: { line, column: column + "REQ-010".length } },
            },
          ],
        },
        { path: "clean.oont.yaml", diagnostics: [] },
      ],
      summary: { files: 2, errors: 1, warnings: 0 },
    });
  });

  it("REQ-050, REQ-051 validateOntologies: accepts a named file without the .oont name when it starts with objectOntology", async () => {
    expect((await runAsync(["validate", "marker.yaml"])).code).toBe(0);
  });

  it("REQ-050, REQ-051 validateOntologies: exits 2 for a named file that is neither *.oont.* nor starts with objectOntology", async () => {
    const result = await runAsync(["validate", "plain.yaml"]);
    expect(result.code).toBe(2);
    expect(result.err).toContain("plain.yaml is not an Object Ontology file");
  });

  it("REQ-051 validateOntologies: exits 2 when a path does not exist, even next to one that does", async () => {
    const result = await runAsync(["validate", "clean.oont.yaml", "missing.oont.yaml"]);
    expect(result.code).toBe(2);
    expect(result.err).toContain("Cannot read missing.oont.yaml: no such file or directory.");
  });

  it("exits 2 for usage errors, unreadable paths, non-ontology files and empty directories", async () => {
    for (const args of [
      ["validate"],
      ["validate", "--format", "xml", "clean.oont.yaml"],
      ["validate", "--nope", "clean.oont.yaml"],
      ["validate", "missing.oont.yaml"],
      ["validate", "plain.yaml"],
      ["validate", "empty"],
      ["frobnicate"],
      [],
    ]) {
      const result = await runAsync(args);
      expect(result.code, args.join(" ")).toBe(2);
      expect(result.err, args.join(" ")).not.toBe("");
    }
  });

  it("checks the P1 worked example with no errors and no warnings (A2)", async () => {
    const result = await runAsync(["validate", "--strict", P1_EXAMPLE]);
    expect(result.code).toBe(0);
    expect(result.out).toMatch(/^1 file checked: 0 errors, 0 warnings(, \d+ info)?$/m);
  });
});

describe("oont export (A8)", () => {
  for (const file of [SAMPLE, P1_EXAMPLE]) {
    const text = readFileSync(file, "utf8");
    const ontology = parseObjectOntology(text).ontology!;

    it(`tools matches the extension export for ${file.split("/").pop()}`, async () => {
      const result = await runAsync(["export", "tools", file]);
      expect(result.code).toBe(0);
      expect(result.out).toBe(agentToolsJson(ontology));
    });

    it(`summary matches the extension export for ${file.split("/").pop()}`, async () => {
      const result = await runAsync(["export", "summary", file]);
      expect(result.code).toBe(0);
      expect(result.out).toBe(buildContextSummary(ontology));
    });

    it(`turtle matches the extension export for ${file.split("/").pop()}`, async () => {
      const result = await runAsync(["export", "turtle", file]);
      expect(result.code).toBe(0);
      expect(result.out).toBe(await objectOntologyToTurtle(ontology));
    });
  }

  it("writes to -o instead of stdout", async () => {
    const result = await runAsync(["export", "summary", "clean.oont.yaml", "-o", "out.md"]);
    expect(result.code).toBe(0);
    expect(result.out).toBe("");
    expect(readFileSync(join(dir, "out.md"), "utf8")).toBe(buildContextSummary(parseObjectOntology(CLEAN).ontology!));
  });

  it("REQ-043, REQ-051 exportOntology: writes nothing and exits 1 when the input has errors, reporting them on stderr", async () => {
    const result = await runAsync(["export", "summary", "error.oont.yaml"]);
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toContain("[requirement-undefined]");
  });

  it("REQ-043, REQ-051 exportOntology: still exports with warnings, reporting them on stderr", async () => {
    const result = await runAsync(["export", "tools", "warning.oont.yaml"]);
    expect(result.code).toBe(0);
    expect(result.out).toBe(agentToolsJson(parseObjectOntology(WARNING_ONLY).ontology!));
    expect(result.err).toContain("[requirement-unreferenced]");
  });

  it("REQ-040, REQ-041, REQ-042, REQ-051 exportOntology: exits 2 and writes nothing for a file that is not an Object Ontology", async () => {
    for (const kind of ["tools", "summary", "turtle"]) {
      const result = await runAsync(["export", kind, "plain.yaml", "-o", "never.out"]);
      expect(result.code, kind).toBe(2);
      expect(result.err, kind).toContain("plain.yaml is not an Object Ontology file");
      expect(existsSync(join(dir, "never.out")), kind).toBe(false);
    }
  });

  it("exits 2 for a missing kind, an unknown kind or a missing file", async () => {
    for (const args of [
      ["export"],
      ["export", "pdf", "clean.oont.yaml"],
      ["export", "tools"],
      ["export", "tools", "missing.oont.yaml"],
      ["export", "summary", "plain.yaml"],
      ["export", "summary", "tree"],
    ]) {
      expect((await runAsync(args)).code, args.join(" ")).toBe(2);
    }
  });
});

/** REQ-052: `oont trace` checks the ontology against the Ontology: comments under --code. */
describe("oont trace", () => {
  const TRACED = `objectOntology: 1
name: Traced
actionTypes:
  borrowItem:
    parameters:
      itemId: { type: string }
`;
  const UNTRACED = TRACED.replace("borrowItem:", "returnItem:");
  // Built at run time so that these lines do not count as comments of this test file.
  const named = (element: string): string => `// Ontology: ${element} (REQ-001)\n`;

  beforeAll(() => {
    mkdirSync(join(dir, "trace", "ontology"), { recursive: true });
    mkdirSync(join(dir, "trace", "src", "node_modules"), { recursive: true });
    mkdirSync(join(dir, "trace", "stale"), { recursive: true });
    writeFileSync(join(dir, "trace", "src", "borrow.ts"), named("actionTypes.borrowItem"));
    writeFileSync(join(dir, "trace", "src", "borrow.test.ts"), named("actionTypes.borrowItem"));
    writeFileSync(join(dir, "trace", "src", "node_modules", "dep.ts"), named("actionTypes.ignored"));
    writeFileSync(join(dir, "trace", "src", "image.bin"), `\0${named("actionTypes.binary")}`);
    writeFileSync(join(dir, "trace", "stale", "lend.ts"), `\n${named("actionTypes.lendItem")}`);
    writeFileSync(join(dir, "trace", "ontology", "traced.oont.yaml"), TRACED);
    writeFileSync(join(dir, "trace", "untraced.oont.yaml"), UNTRACED);
  });

  it("REQ-052 checkTrace: exits 0 when each action type is named in its code and a test", async () => {
    const result = await runAsync(["trace", "--code", join("trace", "src"), join("trace", "ontology")]);
    expect(result).toEqual({ code: 0, out: "1 file checked against 2 code files: 0 errors, 0 warnings\n", err: "" });
  });

  it("REQ-052 checkTrace: warns about an action type without code or tests, and fails on it only with --strict", async () => {
    const file = join("trace", "untraced.oont.yaml");
    const lenient = await runAsync(["trace", "--code", join("trace", "src"), file]);
    expect(lenient.code).toBe(1);
    expect(lenient.out).toBe(
      `${file}: warning: actionTypes.returnItem has no implementation: no code has an Ontology: comment that names it.\n` +
        `${file}: warning: actionTypes.returnItem has no tests: no test file has an Ontology: comment that names it.\n` +
        "trace/src/borrow.test.ts:1: error: actionTypes.borrowItem is not in the ontology.\n" +
        "trace/src/borrow.ts:1: error: actionTypes.borrowItem is not in the ontology.\n" +
        "1 file checked against 2 code files: 2 errors, 2 warnings\n",
    );
    const both = await runAsync(["trace", "--code", join("trace", "src"), "trace"]);
    expect(both.code).toBe(0);
    expect(both.out).toContain("2 warnings");
    expect((await runAsync(["trace", "--strict", "--code", join("trace", "src"), "trace"])).code).toBe(1);
  });

  it("REQ-052 checkTrace: judges test files outside the current directory by the path under --code", async () => {
    const outside = mkdtempSync(join(tmpdir(), "oont-outside-"));
    try {
      mkdirSync(join(outside, "spec", "src"), { recursive: true });
      writeFileSync(join(outside, "spec", "src", "borrow.ts"), named("actionTypes.borrowItem"));
      writeFileSync(join(outside, "spec", "src", "borrow.test.ts"), named("actionTypes.borrowItem"));
      const result = await runAsync(["trace", "--strict", "--code", join(outside, "spec", "src"), join("trace", "ontology")]);
      expect(result).toEqual({ code: 0, out: "1 file checked against 2 code files: 0 errors, 0 warnings\n", err: "" });
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("REQ-052 checkTrace: does not read an Object Ontology file named directly with --code", async () => {
    writeFileSync(join(dir, "trace", "stale", "notes.oont.yaml"), named("actionTypes.lendItem"));
    const result = await runAsync(["trace", "--code", join("trace", "src"), "--code", join("trace", "stale", "notes.oont.yaml"), join("trace", "ontology")]);
    expect(result).toEqual({ code: 0, out: "1 file checked against 2 code files: 0 errors, 0 warnings\n", err: "" });
    rmSync(join(dir, "trace", "stale", "notes.oont.yaml"));
  });

  it("REQ-052 checkTrace: reports a comment naming an unknown element as an error, with its file and line", async () => {
    const result = await runAsync(["trace", "--code", join("trace", "src"), "--code", join("trace", "stale"), join("trace", "ontology")]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("trace/stale/lend.ts:2: error: actionTypes.lendItem is not in the ontology.\n");
  });

  it("REQ-052 checkTrace: writes json with the files that implement and test each element", async () => {
    const result = await runAsync(["trace", "--format", "json", "--code", join("trace", "src"), join("trace", "ontology")]);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out)).toEqual({
      files: [{ path: join("trace", "ontology", "traced.oont.yaml"), problems: [] }],
      code: [],
      elements: { "actionTypes.borrowItem": { implementedBy: ["trace/src/borrow.ts"], tests: ["trace/src/borrow.test.ts"] } },
      summary: { files: 1, codeFiles: 2, errors: 0, warnings: 0 },
    });
  });

  it("REQ-052 checkTrace: tells about a comment in the middle of a line, without failing, and coverage does not repeat it", async () => {
    const file = join(dir, "trace", "stale", "inline.ts");
    writeFileSync(file, `borrow(); ${named("actionTypes.borrowItem")}`);
    const args = ["--strict", "--code", join("trace", "src"), "--code", join("trace", "stale", "inline.ts"), join("trace", "ontology")];
    const text = await runAsync(["trace", ...args]);
    expect(text.code).toBe(0);
    expect(text.out).toBe(
      "trace/stale/inline.ts:1: info: This Ontology: comment is ignored. Put it at the start of its own line.\n1 file checked against 3 code files: 0 errors, 0 warnings, 1 info\n",
    );
    const json = JSON.parse((await runAsync(["trace", "--format", "json", ...args])).out);
    expect(json.code).toMatchObject([{ kind: "ignoredComment", severity: "info", line: 1 }]);
    expect(json.summary).toEqual({ files: 1, codeFiles: 3, errors: 0, warnings: 0, info: 1 });
    expect((await runAsync(["coverage", ...args])).out).not.toContain("ignored");
    rmSync(file);
  });

  it("REQ-075 validateOntologies: reports an unknown name in an expression at its place in the file", async () => {
    const file = join(dir, "expr.oont.yaml");
    const lines = [
      "objectOntology: 1",
      "exprLanguage: cel",
      "name: Notes",
      "objectTypes:",
      "  Note: { primaryKey: id, properties: { id: string, pages: integer } }",
      "actionTypes:",
      "  drop:",
      "    parameters: { note: { type: objectRef, objectType: Note } }",
      "    rules: [{ op: deleteObject, objectType: Note, object: note }]",
      "    validations: [{ description: Short notes only., expr: 'note.page < 3' }]",
    ];
    writeFileSync(file, `${lines.join("\n")}\n`);
    const result = await runAsync(["validate", "expr.oont.yaml"]);
    expect(result.code).toBe(1);
    expect(result.out).toContain('expr.oont.yaml:10:65: error: Note has no property or link "page". Did you mean "pages"? [expr-unknown-name]\n');
    rmSync(file);
  });

  it("REQ-073 validateOntologies: looks for the source of a requirement next to the ontology, not in the current directory", async () => {
    const text = (source: string) => `${"objectOntology: 1\nname: Notes\nrequirements:\n  REQ-001: { title: Notes, source: "}${source} }\nobjectTypes:\n  Note: { requirements: [REQ-001], primaryKey: id, properties: { id: string } }\n`;
    mkdirSync(join(dir, "sources"));
    writeFileSync(join(dir, "sources", "requirements.md"), "# Notes\n");
    writeFileSync(join(dir, "sources", "notes.oont.yaml"), text("requirements.md#notes"));
    expect(await runAsync(["validate", "--strict", "sources"])).toEqual({ code: 0, out: "1 file checked: 0 errors, 0 warnings\n", err: "" });
    writeFileSync(join(dir, "sources", "notes.oont.yaml"), text("sources/requirements.md"));
    const missing = await runAsync(["validate", "--strict", "sources"]);
    expect(missing.code).toBe(0);
    expect(missing.out).toContain("[requirement-source-missing]");
    rmSync(join(dir, "sources"), { recursive: true });
  });

  it("REQ-051, REQ-052 checkTrace: exits 2 without --code, for a missing path or a file that is not an Object Ontology", async () => {
    for (const args of [
      ["trace"],
      ["trace", "clean.oont.yaml"],
      ["trace", "--code", ".", "missing.oont.yaml"],
      ["trace", "--code", "no-such-dir", "clean.oont.yaml"],
      ["trace", "--code", ".", "plain.yaml"],
      ["trace", "--code", ".", "--format", "xml", "clean.oont.yaml"],
      ["trace", "--root", ".", "--code", ".", "clean.oont.yaml"],
    ]) {
      expect((await runAsync(args)).code, args.join(" ")).toBe(2);
    }
  });

  it("REQ-051, REQ-052 checkTrace: exits 2 for a file that cannot be read as an Object Ontology, and points to oont validate", async () => {
    mkdirSync(join(dir, "broken"), { recursive: true });
    writeFileSync(join(dir, "broken", "yaml.oont.yaml"), "objectOntology: 1\nname: [unclosed\n");
    writeFileSync(join(dir, "broken", "json.oont.json"), '{"objectOntology": 1,');
    writeFileSync(join(dir, "broken", "list.oont.yaml"), "- objectOntology\n");
    for (const file of ["broken/yaml.oont.yaml", "broken/json.oont.json", "broken/list.oont.yaml"]) {
      const result = await runAsync(["trace", "--code", join("trace", "src"), file]);
      expect(result.code, file).toBe(2);
      expect(result.out, file).toBe("");
      expect(result.err, file).toContain(`${file} cannot be read as an Object Ontology; run oont validate for details.`);
    }
  });
});

describe("oont --help and --version", () => {
  it("prints usage and the package version", async () => {
    const help = await runAsync(["--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("oont validate <path>...");
    expect(help.out).toContain("oont export tools");
    expect(help.out).toContain("oont trace    <path>... --code <path>...");
    expect(help.out).toContain("oont coverage <path>... [--code <path>...]");
    const version = await runAsync(["--version"]);
    expect(version.code).toBe(0);
    expect(version.out).toBe(`${JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8")).version}\n`);
  });
});

describe("oont validate: info", () => {
  const JAPANESE = CLEAN.replace("name: Clean", "name: 会議室予約");
  const OTHER = CLEAN.replace("name: Clean", "name: 人事");

  beforeAll(() => {
    mkdirSync(join(dir, "japanese"), { recursive: true });
    writeFileSync(join(dir, "japanese", "hr.oont.yaml"), OTHER);
    writeFileSync(join(dir, "japanese", "rooms.oont.yaml"), JAPANESE);
  });

  it("REQ-050 validateOntologies: prints info with its code and count, and exits 0 even with --strict", async () => {
    const result = await runAsync(["validate", "--strict", "japanese/rooms.oont.yaml"]);
    expect(result.code).toBe(0);
    const [line, summary] = result.out.trimEnd().split("\n");
    expect(line).toMatch(/^japanese\/rooms\.oont\.yaml:2:7: info: .* \[namespace-ambiguous\]$/);
    expect(summary).toBe("1 file checked: 0 errors, 0 warnings, 1 info");
  });

  it("REQ-050 validateOntologies: tells which files share a namespace", async () => {
    const { code, out } = await runAsync(["validate", "--strict", "japanese"]);
    expect(code).toBe(0);
    expect(out).toContain(`also used by ${join("japanese", "rooms.oont.yaml")}. Elements with the same name get the same IRI. [namespace-shared]`);
    expect(out.trimEnd().split("\n").pop()).toBe("2 files checked: 0 errors, 0 warnings, 4 info");
    const report = JSON.parse((await runAsync(["validate", "--format", "json", "japanese"])).out);
    expect(report.summary).toEqual({ files: 2, errors: 0, warnings: 0, info: 4 });
    expect(report.files[0].diagnostics.map((d: { severity: string; code: string }) => [d.severity, d.code])).toEqual([
      ["info", "namespace-ambiguous"],
      ["info", "namespace-shared"],
    ]);
  });

  it("REQ-050 validateOntologies: leaves the count of info out when there is none", async () => {
    expect((await runAsync(["validate", "clean.oont.yaml"])).out).toBe("1 file checked: 0 errors, 0 warnings\n");
    expect(JSON.parse((await runAsync(["validate", "--format", "json", "clean.oont.yaml"])).out).summary).toEqual({ files: 1, errors: 0, warnings: 0 });
  });

  it("REQ-050 validateOntologies: does not compare a file with itself when it is given twice", async () => {
    expect((await runAsync(["validate", "clean.oont.yaml", "./clean.oont.yaml"])).out).not.toContain("namespace-shared");
  });

  it("REQ-051 exportOntology: info does not stop an export", async () => {
    const result = await runAsync(["export", "summary", "japanese/rooms.oont.yaml"]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("# Ontology: 会議室予約");
  });
});

describe("oont export tools --actions", () => {
  it("REQ-040, REQ-051 exportOntology: shows the warnings of the file before a wrong name", async () => {
    writeFileSync(join(dir, "warn.oont.yaml"), "objectOntology: 1\nname: W\nrequirements: { REQ-001: Not used }\n");
    const { code, err } = await runAsync(["export", "tools", "warn.oont.yaml", "--actions", "nope"]);
    expect(code).toBe(2);
    expect(err).toMatch(/requirement-unreferenced[\s\S]*no action type "nope"/);
  });

  const ROOM = join(REPO_ROOT, "packages", "vscode", "samples", "room-booking.oont.yaml");
  const names = (out: string): string[] => (JSON.parse(out) as { tools: { name: string }[] }).tools.map((t) => t.name);

  it("REQ-009 exportOntology: the room-booking sample does not offer releaseNoShow to agents", async () => {
    const result = await runAsync(["export", "tools", ROOM]);
    expect(result.code).toBe(0);
    expect(names(result.out)).toEqual(["reserveRoom", "cancelBooking", "checkIn", "suspendRoom"]);
  });

  it("REQ-040 exportOntology: writes only the named action types", async () => {
    const result = await runAsync(["export", "tools", ROOM, "--actions", "checkIn, reserveRoom"]);
    expect(result.code).toBe(0);
    expect(names(result.out)).toEqual(["reserveRoom", "checkIn"]);
    expect(names((await runAsync(["export", "tools", ROOM, "--actions", "checkIn", "--actions", "reserveRoom"])).out)).toEqual(["reserveRoom", "checkIn"]);
  });

  it("REQ-009, REQ-040, REQ-051 exportOntology: exits 2 and writes nothing for a name that is not an agent's action, or for another export", async () => {
    for (const [args, reason] of [
      [["tools", ROOM, "--actions", "reserveRoom,noSuchAction"], 'The ontology has no action type "noSuchAction".'],
      [["tools", ROOM, "--actions", "releaseNoShow"], "Agents may not call releaseNoShow: its callers are system."],
      [["tools", ROOM, "--actions", ""], "--actions needs names separated by commas."],
      [["tools", ROOM, "--actions", "reserveRoom,"], "--actions needs names separated by commas."],
      [["summary", ROOM, "--actions", "reserveRoom"], "--actions works only with export tools and export cases."],
    ] as const) {
      const result = await runAsync(["export", ...args, "-o", "actions.out"]);
      expect(result.code, args.join(" ")).toBe(2);
      expect(result.err).toContain(reason);
      expect(result.out).toBe("");
      expect(existsSync(join(dir, "actions.out"))).toBe(false);
    }
  });
});

describe("oont and approvals", () => {
  it("REQ-044 validateOntologies: an approval next to a trigger fails only with --strict", async () => {
    const action = "actionTypes:\n  purgeRoom:\n    approval: { by: reviewer, description: X }\n    trigger: { kind: event, description: Y }\n";
    writeFileSync(join(dir, "approval.oont.yaml"), CLEAN + action);
    expect((await runAsync(["validate", "approval.oont.yaml"])).code).toBe(0);
    expect((await runAsync(["validate", "--strict", "approval.oont.yaml"])).code).toBe(1);
  });

  it("REQ-044 exportOntology: writes nothing when reversedBy names an unknown action type", async () => {
    writeFileSync(join(dir, "undo.oont.yaml"), `${CLEAN}actionTypes:\n  closeRoom: { reversible: true, reversedBy: [openRoom] }\n`);
    const result = await runAsync(["export", "tools", "undo.oont.yaml"]);
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
  });
});

describe("oont <command> --help", () => {
  it("REQ-051 validateOntologies: every command prints the usage on stdout and exits 0", async () => {
    const usage = (await runAsync(["--help"])).out;
    for (const command of ["validate", "trace", "coverage", "commits", "review-context", "export"]) {
      for (const flag of ["--help", "-h"]) {
        expect(await runAsync([command, flag]), `${command} ${flag}`).toEqual({ code: 0, out: usage, err: "" });
      }
    }
  });

  it("REQ-051 validateOntologies: help wins over other arguments, and nothing runs", async () => {
    const usage = (await runAsync(["--help"])).out;
    for (const args of [
      ["validate", "error.oont.yaml", "--help"],
      ["validate", "--no-such-option", "-h"],
      ["export", "tools", "clean.oont.yaml", "-o", "help.json", "--help"],
    ]) {
      expect(await runAsync(args), args.join(" ")).toEqual({ code: 0, out: usage, err: "" });
    }
    expect(existsSync(join(dir, "help.json"))).toBe(false);
  });

  it("REQ-051 validateOntologies: after -- it is a path, and an unknown command is still an error", async () => {
    expect((await runAsync(["validate", "--", "--help"])).code).toBe(2);
    expect((await runAsync(["no-such-command", "--help"])).code).toBe(2);
  });
});

describe("oont export states", () => {
  const STATES = `objectOntology: 1
name: Loans
objectTypes:
  Loan: { primaryKey: id, properties: { id: string, status: { type: string, enum: [out, returned] } } }
actionTypes:
  giveBack:
    allowedFrom: { loan: { status: [out] } }
    parameters: { loan: { type: objectRef, objectType: Loan } }
    rules: [{ op: modifyObject, objectType: Loan, object: loan, set: { status: returned } }]
objects:
  Loan: [{ id: L-1, status: out }]
`;
  const DIAGRAM = "stateDiagram-v2\n  %% Loan.status\n  out --> returned: giveBack\n  %% No action leaves: returned\n";

  it("REQ-082 exportOntology: writes the diagram, also for one property", async () => {
    writeFileSync(join(dir, "loans.oont.yaml"), STATES);
    expect(await runAsync(["export", "states", "loans.oont.yaml"])).toEqual({ code: 0, out: DIAGRAM, err: "" });
    expect((await runAsync(["export", "states", "loans.oont.yaml", "--type", "Loan.status", "-o", "loan.mmd"])).code).toBe(0);
    expect(readFileSync(join(dir, "loan.mmd"), "utf8")).toBe(DIAGRAM);
  });

  it("REQ-082 exportOntology: writes nothing, and says so, when there is nothing to draw", async () => {
    writeFileSync(join(dir, "loans.oont.yaml"), STATES);
    for (const [args, name] of [[["clean.oont.yaml"], "a property"], [["loans.oont.yaml", "--type", "Loan.id"], "Loan.id"]] as const) {
      const result = await runAsync(["export", "states", ...args, "-o", "none.mmd"]);
      expect(result).toEqual({ code: 0, out: "", err: `oont: No allowedFrom names ${name}, so there is no diagram.\n` });
      expect(existsSync(join(dir, "none.mmd"))).toBe(false);
    }
  });

  it("REQ-082, REQ-051 exportOntology: exits 2 for an unknown type, and for --type with another export", async () => {
    writeFileSync(join(dir, "loans.oont.yaml"), STATES);
    const unknown = await runAsync(["export", "states", "loans.oont.yaml", "--type", "Loans.status"]);
    expect([unknown.code, unknown.err]).toEqual([2, expect.stringContaining('The ontology has no object type or interface "Loans". Did you mean "Loan"?')]);
    const other = await runAsync(["export", "summary", "loans.oont.yaml", "--type", "Loan.status"]);
    expect([other.code, other.err]).toEqual([2, expect.stringContaining("--type works only with export states.")]);
  });
});

// Ontology: actionTypes.exportCases
describe("oont export cases", () => {
  const EXAMPLES = join(REPO_ROOT, "packages", "vscode", "samples", "room-booking.oont.yaml");
  const titles = (out: string): string[] => (JSON.parse(out) as CasesDocument).cases.map((c) => c.title);

  it("REQ-046 exportCases: writes the examples, or those of the named action types", async () => {
    const all = await runAsync(["export", "cases", EXAMPLES]);
    expect([all.code, all.err]).toEqual([0, ""]);
    expect(titles(all.out)).toHaveLength(28);
    expect(all.out).not.toContain("afterOmitted");
    const some = await runAsync(["export", "cases", EXAMPLES, "--actions", "suspendRoom,checkIn", "-o", "cases.json"]);
    expect([some.code, some.out]).toEqual([0, ""]);
    expect(new Set(titles(readFileSync(join(dir, "cases.json"), "utf8")).map((t) => t.split(/[/:]/)[0]))).toEqual(new Set(["checkIn", "suspendRoom"]));
  });

  it("REQ-046 exportCases: says when there are no examples", async () => {
    const result = await runAsync(["export", "cases", "clean.oont.yaml"]);
    expect(result.code).toBe(0);
    expect(titles(result.out)).toEqual([]);
    expect(result.err).toBe("oont: The action types have no examples, so there are no cases.\n");
  });

  it("REQ-046, REQ-051 exportCases: exits 2 for an unknown action type or a file of another format", async () => {
    const unknown = await runAsync(["export", "cases", EXAMPLES, "--actions", "noSuchAction"]);
    expect([unknown.code, unknown.out]).toEqual([2, ""]);
    expect(unknown.err).toContain('The ontology has no action type "noSuchAction".');
    writeFileSync(join(dir, "other.yaml"), "name: X\n");
    expect((await runAsync(["export", "cases", "other.yaml"])).code).toBe(2);
  });

  it("REQ-046, REQ-051 exportCases: exits 1 and writes nothing for an example that does not fit", async () => {
    writeFileSync(join(dir, "wrong-example.oont.yaml"), readFileSync(EXAMPLES, "utf8").replace("attendees <= room.capacity", "attendees < room.capacity"));
    const result = await runAsync(["export", "cases", "wrong-example.oont.yaml"]);
    expect([result.code, result.out]).toEqual([1, ""]);
    expect(result.err).toContain("[example-mismatch]");
  });
});

describe("oont and examples", () => {
  const WRONG = `objectOntology: 1
exprLanguage: cel
name: Examples
actionTypes:
  join:
    parameters: { seats: { type: integer, required: true } }
    validations: [{ id: capacity, description: Fits., expr: seats < 4 }]
    examples: [{ name: Four fit, input: { seats: 4 }, expect: accepted }]
`;

  it("REQ-051 validateOntologies, exportOntology: an example that does not fit the expressions fails both", async () => {
    writeFileSync(join(dir, "wrong.oont.yaml"), WRONG);
    const validated = await runAsync(["validate", "wrong.oont.yaml"]);
    expect(validated.code).toBe(1);
    expect(validated.out).toContain('wrong.oont.yaml:8:63: error: Example "Four fit" expects accepted, but capacity is false: seats < 4 (seats = 4). [example-mismatch]');
    const exported = await runAsync(["export", "summary", "wrong.oont.yaml"]);
    expect([exported.code, exported.out]).toEqual([1, ""]);
    writeFileSync(join(dir, "wrong.oont.yaml"), WRONG.replace("seats < 4", "seats <= 4"));
    expect((await runAsync(["validate", "--strict", "wrong.oont.yaml"])).code).toBe(0);
  });
});
