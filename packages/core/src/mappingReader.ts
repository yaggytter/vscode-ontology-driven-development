import { isMap, isScalar, parseDocument } from "yaml";
import { suggestion } from "./checks/suggestion";

/** Reads the small YAML files of `oont` that are no ontologies. An unknown field is a problem, so that no check gets lost by a typing mistake. */

export function parseMappingFile(text: string): { ok: true; value: unknown } | { ok: false; problems: string[] } {
  const document = parseDocument(text, { prettyErrors: true });
  if (document.errors.length > 0) {
    return { ok: false, problems: document.errors.map((e) => e.message.split("\n")[0].replace(/:$/, ".")) };
  }
  return { ok: true, value: isMap(document.contents) || isScalar(document.contents) ? document.toJS({ mapAsMap: true }) : undefined };
}

export type Fields = ReadonlyMap<string, unknown>;

/** Reads values and keeps what is wrong with them. One is made for each file. */
export class MappingReader {
  readonly problems: string[] = [];

  /** `examples` has a value to show for the fields where `src` would not fit. */
  constructor(private readonly examples: Readonly<Record<string, string>> = {}) {}

  fields(value: unknown, where: string, known: readonly string[]): Fields {
    if (!(value instanceof Map)) {
      this.problems.push(`${where} must be a mapping.`);
      return new Map();
    }
    const fields = this.entries(value, where);
    for (const name of fields.keys()) {
      if (!known.includes(name)) {
        this.problems.push(`${where} has an unknown field "${name}".${suggestion(name, known)}`);
      }
    }
    return fields;
  }

  /** The entries of a mapping with names of its own. A key such as `[expect]` would read as `expect` and win over it. */
  entries(value: ReadonlyMap<unknown, unknown>, where: string): Fields {
    const isText = (entry: [unknown, unknown]): entry is [string, unknown] => typeof entry[0] === "string";
    if (![...value].every(isText)) {
      this.problems.push(`${where} has a name that is not text.`);
    }
    return new Map([...value].filter(isText));
  }

  text(fields: Fields, name: string, where: string): string | undefined {
    const value = fields.get(name);
    if (typeof value === "string" && value.trim() !== "") {
      return value;
    }
    if (fields.has(name)) {
      this.problems.push(`${where}${name} must be text.${typeof value === "number" ? " Put it in quotes." : ""}`);
    }
    return undefined;
  }

  requiredText(fields: Fields, name: string, where: string): string {
    if (!fields.has(name)) {
      this.problems.push(`${where}${name} is missing.`);
    }
    return this.text(fields, name, where) ?? "";
  }

  texts(fields: Fields, name: string, where = ""): string[] {
    const value = fields.get(name);
    if (!fields.has(name)) {
      return [];
    }
    if (!Array.isArray(value) || value.length === 0 || !value.every((item) => typeof item === "string" && item.trim() !== "")) {
      this.problems.push(`${where}${name} must be a list of texts, such as [${this.examples[name] ?? "src"}].`);
      return [];
    }
    return value as string[];
  }
}
