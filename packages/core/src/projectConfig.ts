import { MappingReader, parseMappingFile } from "./mappingReader";

/** `oont.config.yaml`, which says what `oont check` runs (REQ-056). It has no place for commands to run. */

export const CONFIG_FILE_NAME = "oont.config.yaml";
export const EXPORT_KINDS_IN_CONFIG = ["tools", "summary", "turtle", "states", "cases"] as const;
/** What `oont commits --fail-on` takes. */
export const COMMIT_FAILURES = ["none"] as const;
export type CommitFailure = (typeof COMMIT_FAILURES)[number];

export function isCommitFailure(value: string): value is CommitFailure {
  return COMMIT_FAILURES.some((known) => known === value);
}
type ConfigExportKind = (typeof EXPORT_KINDS_IN_CONFIG)[number];

export interface ConfigExport {
  kind: ConfigExportKind;
  ontology: string;
  file: string;
  actions?: string[];
  /** The property of a state diagram, as `Booking.status`. */
  type?: string;
}

export interface ProjectConfig {
  ontology: string[];
  code: string[];
  tests: string[];
  results: string[];
  strict: boolean;
  exports: ConfigExport[];
  /** Files with questions about an ontology (REQ-090). */
  questions: string[];
  commits?: { ontology: string; since?: string; /** Paths whose changes need a trailer. */ code: string[]; /** What fails although it is only info. */ failOn?: CommitFailure[] };
}

export type ParsedConfig = { ok: true; config: ProjectConfig } | { ok: false; problems: string[] };

const KINDS_WITH_ACTIONS: readonly string[] = ["tools", "cases"];

const EXAMPLES: Readonly<Record<string, string>> = { actions: "reserveRoom", failOn: "none", questions: "ontology/app.questions.yaml" };

function readExports(reader: MappingReader, value: unknown): ConfigExport[] {
  if (!Array.isArray(value) || value.length === 0) {
    reader.problems.push("exports must be a list of mappings with kind, ontology and file.");
    return [];
  }
  return value.map((item: unknown, index) => {
    const where = `exports[${index}]`;
    const fields = reader.fields(item, where, ["kind", "ontology", "file", "actions", "type"]);
    const kind = fields.get("kind");
    const isKind = (name: unknown): name is ConfigExportKind => EXPORT_KINDS_IN_CONFIG.some((k) => k === name);
    if (!isKind(kind)) {
      reader.problems.push(`${where}.kind must be ${EXPORT_KINDS_IN_CONFIG.slice(0, -1).join(", ")} or ${EXPORT_KINDS_IN_CONFIG.slice(-1)[0]}.`);
    } else if (fields.has("actions") && !KINDS_WITH_ACTIONS.includes(kind)) {
      reader.problems.push(`${where}.actions works only with kind tools and kind cases.`);
    } else if (fields.has("type") && kind !== "states") {
      reader.problems.push(`${where}.type works only with kind states.`);
    }
    const type = reader.text(fields, "type", `${where}.`);
    const actions = reader.texts(fields, "actions", `${where}.`);
    return {
      kind: isKind(kind) ? kind : "tools",
      ontology: reader.requiredText(fields, "ontology", `${where}.`),
      file: reader.requiredText(fields, "file", `${where}.`),
      ...(actions.length > 0 ? { actions } : {}),
      ...(type === undefined ? {} : { type }),
    };
  });
}

/** The configuration, or everything that is wrong with it. An unknown field is an error, so that no check gets lost by a typing mistake. */
// Ontology: actionTypes.checkProject (REQ-056)
export function parseProjectConfig(text: string): ParsedConfig {
  const parsed = parseMappingFile(text);
  if (!parsed.ok) {
    return parsed;
  }
  const reader = new MappingReader(EXAMPLES);
  const known = ["oontConfig", "ontology", "code", "tests", "results", "strict", "exports", "questions", "commits"];
  const fields = reader.fields(parsed.value, "The file", known);
  if (fields.size === 0) {
    return { ok: false, problems: reader.problems.length > 0 ? reader.problems : ["The file is empty."] };
  }
  if (fields.get("oontConfig") !== 1) {
    reader.problems.push(fields.has("oontConfig") ? "oontConfig must be 1, the version of this file." : "oontConfig is missing. Write oontConfig: 1.");
  }
  if (!fields.has("ontology")) {
    reader.problems.push("ontology is missing. Write the files and directories, such as ontology: [ontology].");
  }
  const strict = fields.get("strict") ?? false;
  if (typeof strict !== "boolean" || (fields.has("strict") && fields.get("strict") === null)) {
    reader.problems.push("strict must be true or false.");
  }
  const commits = fields.has("commits") ? reader.fields(fields.get("commits"), "commits", ["ontology", "since", "code", "failOn"]) : undefined;
  const since = commits && reader.text(commits, "since", "commits.");
  const code = reader.texts(fields, "code");
  const failOn = commits ? reader.texts(commits, "failOn", "commits.") : [];
  failOn.filter((value) => !isCommitFailure(value)).forEach((value) => reader.problems.push(`commits.failOn has an unknown value "${value}". Use ${COMMIT_FAILURES.join(" or ")}.`));
  const config: ProjectConfig = {
    ontology: reader.texts(fields, "ontology"),
    code,
    tests: reader.texts(fields, "tests"),
    results: reader.texts(fields, "results"),
    strict: strict === true,
    exports: fields.has("exports") ? readExports(reader, fields.get("exports")) : [],
    questions: reader.texts(fields, "questions"),
    ...(commits
      ? { commits: { ontology: reader.requiredText(commits, "ontology", "commits."), ...(since === undefined ? {} : { since }), code: commits.has("code") ? reader.texts(commits, "code", "commits.") : code, ...(failOn.length > 0 ? { failOn: failOn.filter(isCommitFailure) } : {}) } }
      : {}),
  };
  if (fields.has("tests") && !fields.has("code")) {
    reader.problems.push("tests needs code: without it, no check reads the tests.");
  }
  if (commits && !fields.has("code") && !commits.has("code")) {
    reader.problems.push("commits needs code: without it, no commit changes the code.");
  }
  return reader.problems.length > 0 ? { ok: false, problems: reader.problems } : { ok: true, config };
}
