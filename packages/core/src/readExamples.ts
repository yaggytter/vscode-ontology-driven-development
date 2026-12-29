import { isMap, isScalar, isSeq, type Node } from "yaml";
import type { OoExample, OoExampleSetup, OoExpectation, OoObjectRecord } from "./model";
import { isEmpty, withExtensions, type Entry, type Reader } from "./reader";

/** Reads `examples:` and `exampleDefaults:` of an action type. */

const SETUP_FIELDS = ["input", "actor", "now", "given"];

// Ontology: actionTypes.diagnoseDocument (REQ-077)
export function readExampleDefaults(reader: Reader, entry: Entry | undefined, actionName: string): OoExampleSetup | undefined {
  return isEmpty(entry) ? undefined : readSetup(reader, reader.fields(entry?.value ?? null, `exampleDefaults of ${actionName}`, SETUP_FIELDS), actionName);
}

// Ontology: actionTypes.diagnoseDocument (REQ-077)
export function readExamples(reader: Reader, entry: Entry | undefined, actionName: string): OoExample[] | undefined {
  if (isEmpty(entry)) {
    return undefined;
  }
  const names = new Set<string>();
  const examples: OoExample[] = [];
  const items = isSeq(entry?.value) ? entry.value.items : reader.sequence(entry, `examples of ${actionName}`);
  items.forEach((raw, index) => {
    const item = reader.resolve(raw);
    if (!isMap(item)) {
      reader.report(item, `An example of ${actionName} must be a mapping with name and expect.`, "shape-invalid");
      return;
    }
    const fields = reader.fields(item, `an example of ${actionName}`, ["name", "expect", ...SETUP_FIELDS]);
    const name = readName(reader, fields.get("name"), item, actionName, names);
    const expect = readExpectation(reader, fields.get("expect"), item, name ?? "");
    const example = { name: name ?? "", ...(expect ? { expect } : {}), ...readSetup(reader, fields, actionName) };
    reader.exampleIndexes.set(example, index);
    examples.push(example);
  });
  return examples;
}

function readName(reader: Reader, entry: Entry | undefined, item: Node, actionName: string, names: Set<string>): string | undefined {
  const name = reader.string(entry, "name");
  if (name === undefined && !isEmpty(entry)) {
    return undefined; // Reported as the wrong shape.
  }
  if (name === undefined || name.trim() === "") {
    reader.report(entry?.value && !isEmpty(entry) ? entry.value : item, `An example of ${actionName} needs a name.`, "field-missing");
    return undefined;
  }
  if (/[\r\n]/.test(name.trim())) {
    reader.report(entry?.value, "The name of an example must be one line: it is the name of a test.", "field-value-invalid");
  }
  if (names.has(name)) {
    reader.report(entry?.value, `${actionName} already has an example with the name "${name}".`, "name-duplicate");
  }
  names.add(name);
  return name;
}

function readExpectation(reader: Reader, entry: Entry | undefined, item: Node, name: string): OoExpectation | undefined {
  if (!entry) {
    reader.report(item, `Example "${name}" needs expect: accepted or { rejectedBy: [id, ...] }.`, "field-missing");
    return undefined;
  }
  const { value } = entry;
  const invalid = (node: Node | null | undefined): undefined => {
    reader.report(node ?? entry.keyNode, "expect must be accepted or { rejectedBy: [id, ...] }.", "example-expect-invalid");
    return undefined;
  };
  if (isScalar(value) && value.value === "accepted") {
    return { outcome: "accepted" };
  }
  if (!isMap(value)) {
    return invalid(isEmpty(entry) ? undefined : value);
  }
  const list = reader.fields(value, "expect", ["rejectedBy"]).get("rejectedBy");
  if (!list || !isSeq(list.value) || list.value.items.length === 0) {
    return invalid(list?.value && !isEmpty(list) ? list.value : value);
  }
  const rejectedBy: string[] = [];
  for (const raw of list.value.items) {
    const node = reader.resolve(raw);
    if (!isScalar(node) || typeof node.value !== "string") {
      return invalid(node);
    }
    if (rejectedBy.includes(node.value)) {
      reader.report(node, `"${node.value}" is listed more than once in rejectedBy.`, "value-duplicate", "warning");
    } else {
      rejectedBy.push(node.value);
    }
  }
  return { outcome: "rejected", rejectedBy };
}

function readSetup(reader: Reader, fields: ReadonlyMap<string, Entry>, actionName: string): OoExampleSetup {
  const input = new Map(reader.entries(fields.get("input")?.value ?? null, `input of an example of ${actionName}`).map((field) => [field.key, exampleValue(reader, field)]));
  const single = (name: "actor" | "now"): Record<string, unknown> => {
    const entry = fields.get(name);
    return entry && !isEmpty(entry) ? { [name]: exampleValue(reader, entry) } : {};
  };
  const given = fields.get("given");
  return {
    input,
    ...single("actor"),
    ...single("now"),
    ...(isEmpty(given) ? {} : { given: readGiven(reader, given?.value ?? null) }),
    ...withExtensions(reader, fields),
  };
}

/** One value or a list. Anything else is an error here: in `objects:` it is a warning, but an example without a value says something else. */
function exampleValue(reader: Reader, { key, value }: Entry): unknown {
  const node = reader.resolve(value);
  const wrong = (isSeq(node) ? node.items : [node]).map((item) => reader.resolve(item)).find((item) => item !== null && !isScalar(item));
  if (wrong) {
    reader.report(wrong, `${key} must be one value or a list of values. An object is written as its primary key.`, "example-value-invalid");
    return undefined;
  }
  return reader.plainValue(value);
}

function readGiven(reader: Reader, node: Node | null): OoObjectRecord[] {
  return reader.entries(node, "given").flatMap((entry) =>
    reader.sequence(entry, `given objects of ${entry.key}`).map((item) => ({
      objectType: entry.key,
      values: new Map(reader.entries(item, `a given object of ${entry.key}`).map((field) => [field.key, exampleValue(reader, field)])),
    })),
  );
}
