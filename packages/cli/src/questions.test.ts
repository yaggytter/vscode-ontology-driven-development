// Ontology: actionTypes.askQuestions
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main, type CliIo } from "./cli";

/** REQ-090: `oont questions`. */
const ONTOLOGY = `objectOntology: 1
name: Claims
objectTypes:
  Claim:
    primaryKey: claimId
    properties:
      claimId: { type: string }
      amount: { type: integer, unit: JPY }
      days: { type: integer }
actionTypes:
  edit:
    parameters: { claim: { type: objectRef, objectType: Claim, required: true }, amount: { type: integer } }
    rules: [{ op: modifyObject, objectType: Claim, object: claim, set: { amount: $amount } }]
    validations: [{ id: owner, description: Only the owner. }]
`;
const MORE = `  pay:
    parameters: { claim: { type: objectRef, objectType: Claim, required: true } }
    rules: [{ op: modifyObject, objectType: Claim, object: claim, set: { amount: 0 } }]
`;
const START = "ontologyQuestions: 1\nontology: app.oont.yaml\nquestions:\n";
const MONEY = "  money:\n    ask: Which actions change money?\n    find: actionTypes\n    where: { sets: { unit: JPY } }\n";
const BARE = "  bare: { ask: Which numbers have no unit?, find: properties, where: { type: integer }, without: unit, expect: [Claim.days] }\n";
const FILE = "ontology/app.questions.yaml";

let dir: string;
const write = (path: string, text: string): void => writeFileSync(join(dir, path), text);

async function run(args: string[], cwd = dir): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: CliIo = { cwd, stdout: (text) => (out += text), stderr: (text) => (err += text) };
  return { code: await main(["questions", ...args], io), out, err };
}

/** The fingerprint of `edit` as the command writes it. */
async function printOfEdit(): Promise<string> {
  write("ontology/none.questions.yaml", START + MONEY);
  return /edit: \{ fingerprint: "([^"]+)"/.exec((await run(["ontology/none.questions.yaml"])).out)?.[1] ?? "";
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "oont-questions-"));
  mkdirSync(join(dir, "ontology"));
  write("ontology/app.oont.yaml", ONTOLOGY);
  write(FILE, `${START}${MONEY}    expect: [edit]\n${BARE}`);
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("REQ-090 askQuestions: oont questions", () => {
  it("REQ-090, REQ-051 askQuestions: exits 0 when all answers are as confirmed", async () => {
    expect(await run([FILE])).toEqual({ code: 0, out: "2 questions: 2 unchanged\n", err: "" });
  });

  it("REQ-090 askQuestions: shows an answer that nobody confirmed, ready to paste", async () => {
    const print = await printOfEdit();
    expect(print).toMatch(/^1:[0-9a-f]{12}$/);
    write(FILE, `${START}${MONEY}${BARE.replace(", expect: [Claim.days]", "")}`);
    expect(await run([FILE])).toMatchObject({
      code: 1,
      out: `money: Which actions change money?
  no answer yet
  found     edit  sets Claim.amount
  After a person has checked the answer, write:
    expect: [edit]
  or, to notice also when their content changes, under reviewed:
      edit: { fingerprint: "${print}", on: <date> }

bare: Which numbers have no unit?
  no answer yet
  found     Claim.days
  After a person has checked the answer, write:
    expect: [Claim.days]

2 questions: 0 unchanged, 2 without an answer
`,
    });
  });

  it("REQ-090, REQ-083 askQuestions: shows what is new, gone and changed, and writes nothing", async () => {
    const print = await printOfEdit();
    const text = `${START}${MONEY}    reviewed:\n      edit: { fingerprint: "${print}", on: 2026-12-02 }\n      old: { fingerprint: "${print}" }\n${BARE}`;
    write(FILE, text);
    write("ontology/app.oont.yaml", ONTOLOGY.replace("Only the owner.", "Only the owner or an accountant.").replace("days: { type: integer }", "days: { type: integer, unit: day }") + MORE);
    const { code, out } = await run([FILE]);
    expect(code).toBe(1);
    expect(out.replace(/"1:[0-9a-f]{12}"/g, '"1:x"')).toBe(`money: Which actions change money?
  new       pay  sets Claim.amount
  gone      old
  changed   edit  differs from what was reviewed on 2026-12-02
  After a person has checked them, write under reviewed:
      edit: { fingerprint: "1:x", on: <date> }
      pay: { fingerprint: "1:x", on: <date> }
  After a person has checked them, delete under reviewed: old
  To see what changed: oont impact <base>..<head> --ontology ontology/app.oont.yaml

bare: Which numbers have no unit?
  gone      Claim.days
  After a person has checked them, write:
    expect: []

2 questions: 0 unchanged, 2 different
`);
    expect(readFileSync(join(dir, FILE), "utf8")).toBe(text);
  });

  it("REQ-090 askQuestions: takes what it wrote, after the date is filled in", async () => {
    const block = (await run([await printOfEdit().then(() => "ontology/none.questions.yaml")])).out.split("\n").find((l) => l.includes("fingerprint")) ?? "";
    write(FILE, `${START}${MONEY}    reviewed:\n  ${block.replace("<date>", "2026-12-30")}\n`);
    expect(await run([FILE])).toMatchObject({ code: 0, out: "1 question: 1 unchanged\n" });
  });

  it("REQ-090, REQ-083 askQuestions: says that a fingerprint was made in another way", async () => {
    write(FILE, `${START}${MONEY}    reviewed: { edit: { fingerprint: "0:643546cae0da" } }\n`);
    const { code, out } = await run([FILE]);
    expect(code).toBe(1);
    expect(out).toContain("  changed   edit  was reviewed with another version of oont, which made fingerprints in another way\n");
    expect(out).not.toContain("oont impact");
  });

  it("REQ-090, REQ-051 askQuestions: a question that cannot be asked fails, and the others are still asked", async () => {
    write(FILE, `${START}${MONEY.replace("JPY", "JYP")}    expect: []\n${BARE}`);
    expect(await run([FILE])).toMatchObject({ code: 1, out: 'money: Which actions change money?\n  cannot ask: the ontology has no unit "JYP". It has JPY.\n\n2 questions: 1 unchanged, 1 cannot be asked\n' });
  });

  it("REQ-090 askQuestions: writes JSON", async () => {
    write(FILE, `${START}${MONEY}    expect: [old]\n`);
    const { code, out } = await run([FILE, "--format", "json"]);
    expect(code).toBe(1);
    expect(JSON.parse(out)).toEqual({
      files: [
        {
          path: FILE,
          ontology: "ontology/app.oont.yaml",
          warnings: [],
          questions: [
            {
              name: "money",
              ask: "Which actions change money?",
              find: "actionTypes",
              status: "different",
              confirmedAs: "expect",
              answer: ["edit"],
              new: [{ name: "edit", because: ["sets Claim.amount"], fingerprint: expect.stringMatching(/^1:/) as string }],
              gone: ["old"],
              changed: [],
              problems: [],
            },
          ],
        },
      ],
      summary: { questions: 1, same: 0, different: 1, cannotAsk: 0, noAnswer: 0, filesNotAsked: 0 },
    });
  });

  it("REQ-090 askQuestions: names the file when there are more, and finds the ontology from each", async () => {
    write("ontology/more.questions.yaml", `${START}${MONEY}    expect: []\n`);
    const { code, out } = await run(["app.questions.yaml", "more.questions.yaml"], join(dir, "ontology"));
    expect(code).toBe(1);
    expect(out).toContain("more.questions.yaml: money: Which actions change money?\n  new       edit");
    expect(out).toContain("3 questions: 2 unchanged, 1 different\n");
  });

  it("REQ-090 askQuestions: says that the answers may miss something when the ontology has unknown fields", async () => {
    write("ontology/app.oont.yaml", ONTOLOGY.replace("actionTypes:", "actionType:"));
    write(FILE, `${START}${MONEY}    expect: []\n`);
    const { code, out } = await run([FILE]);
    expect(code).toBe(0);
    expect(out).toMatch(/^the answers may miss something, because ontology\/app\.oont\.yaml has fields that oont does not know:\n {2}ontology\/app\.oont\.yaml:\d+:1: warning: Unknown field "actionType"/);
    expect(out).toContain("\n\n1 question: 1 unchanged\n");
  });

  it("REQ-090 askQuestions: offers an empty reviewed when nothing is left", async () => {
    write(FILE, `${START}  gone: { ask: What is deleted?, find: actionTypes, where: { deletes: Claim }, reviewed: { drop: { fingerprint: "1:643546cae0da" } } }\n`);
    expect((await run([FILE])).out).toBe("gone: What is deleted?\n  gone      drop\n  After a person has checked them, write:\n    reviewed: {}\n\n1 question: 0 unchanged, 1 different\n");
  });

  it("REQ-090, REQ-051 askQuestions: does not ask an ontology with errors", async () => {
    write("ontology/app.oont.yaml", ONTOLOGY.replace("object: claim", "object: clam"));
    const { code, out } = await run([FILE]);
    expect(code).toBe(1);
    expect(out).toMatch(/^the questions were not asked, because ontology\/app\.oont\.yaml has errors:\n {2}ontology\/app\.oont\.yaml:\d+:\d+: error: /);
    expect(out).toContain("0 questions: 0 unchanged; 1 file not asked\n");
  });

  it.each([
    ["no file", [], "questions needs at least one file with questions."],
    ["a file that is not there", ["none.yaml"], "Cannot read none.yaml"],
    ["a directory", ["ontology"], "ontology is a directory; questions needs files."],
    ["an unknown field", ["ontology/bad.yaml"], 'ontology/bad.yaml cannot be used:\n  questions.q has an unknown field "whre". Did you mean "where"?'],
    ["an ontology that is not there", ["ontology/lost.yaml"], "Cannot read ontology/none.oont.yaml"],
    ["an ontology that is not YAML", ["ontology/broken.yaml"], "ontology/broken.oont.yaml could not be read as an Object Ontology. Run oont validate on it"],
    ["another kind of file as the ontology", ["ontology/self.yaml"], "is not an Object Ontology file"],
    ["an unknown format", [FILE, "--format", "xml"], 'Unknown format "xml"'],
    ["an option to accept all", [FILE, "--update"], "Unknown option '--update'"],
  ])("REQ-090, REQ-051 askQuestions: exits 2 for %s", async (_, args, message) => {
    const of = (ontology: string): string => `${START.replace("app.oont.yaml", ontology)}${BARE}`;
    write("ontology/bad.yaml", `${START}  q: { ask: a, find: properties, whre: {}, without: unit }\n`);
    write("ontology/lost.yaml", of("none.oont.yaml"));
    write("ontology/broken.yaml", of("broken.oont.yaml"));
    write("ontology/broken.oont.yaml", "objectOntology: [\n");
    write("ontology/self.yaml", of("self.yaml"));
    expect(await run(args)).toMatchObject({ code: 2, out: "", err: expect.stringContaining(message) as string });
  });

  it("REQ-090 askQuestions: the questions of the sample and of the template of the skill have the answers they say", async () => {
    const root = join(__dirname, "..", "..", "..");
    expect(await run([join(root, "packages/vscode/samples/room-booking.questions.yaml")])).toMatchObject({ code: 0, out: "3 questions: 3 unchanged\n" });
    const assets = join(root, "skills/ontology-driven-development/assets");
    const template = readFileSync(join(assets, "questions.yaml"), "utf8").replace("ontology: <project>.oont.yaml", "ontology: starter.oont.yaml");
    write("ontology/starter.oont.yaml", readFileSync(join(assets, "starter.oont.yaml"), "utf8"));
    write("ontology/template.questions.yaml", template);
    expect(await run(["ontology/template.questions.yaml"])).toMatchObject({ code: 0, out: "1 question: 1 unchanged\n" });
    write("ontology/template.questions.yaml", template.replace(/^ {2}# (?= {2}\S|\w+:$)/gm, "  "));
    const commented = await run(["ontology/template.questions.yaml"]);
    expect(commented.err).toBe("");
    expect(commented.out).toContain("3 questions: ");
  });
});
