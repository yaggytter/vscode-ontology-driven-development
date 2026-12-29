import type { ObjectOntology, OoAllowedFrom, OoObjectRecord, OoObjectType } from "../model";
import type { Scalar, Tree } from "./tree";

/**
 * The elements of an ontology as trees. It takes every field of the model
 * except those below, so that a field that the format gets later is compared
 * without a change here.
 */

/** Notes that `oont` never reads, and the name that an element had before (see ./renames). */
const IGNORED = new Set(["extensions", "renamedFrom"]);
/** Lists whose items have a name, and the field with the name. */
const NAMED_LISTS: Readonly<Record<string, string>> = { properties: "apiName", parameters: "id", examples: "name" };
/** The names in the file, where the model has others. */
const FILE_NAMES: Readonly<Record<string, string>> = { enumValues: "enum" };

type Fields = Readonly<Record<string, unknown>>;
type Types = ReadonlyMap<string, OoObjectType>;

function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null;
}

function scalar(value: unknown): Scalar {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : JSON.stringify(value);
}

/** Values by names that the file chose, as in `input` and `set`: no name there is a field of the format. */
function valuesTree(values: Iterable<readonly [string, unknown]>): Tree {
  return new Map([...values].map(([key, value]) => [key, scalar(value)]));
}

/** A list in a property is one value, whose order can matter. The objects at the end of a link have none. */
function recordTree({ values }: OoObjectRecord, type: OoObjectType | undefined): Tree {
  const isProperty = (key: string): boolean => type === undefined || type.properties.some((p) => p.apiName === key);
  return new Map([...values].map(([key, value]) => [key, Array.isArray(value) && !isProperty(key) ? new Set(value.map(String)) : scalar(value)]));
}

/** The objects by type and primary key. */
function recordsTree(records: readonly OoObjectRecord[], types: Types): Map<string, Map<string, Tree>> {
  const byType = new Map<string, Map<string, Tree>>();
  for (const record of records) {
    const type = types.get(record.objectType);
    const own = byType.get(record.objectType) ?? new Map<string, Tree>();
    const key = record.values.get(type?.primaryKey ?? "");
    // A missing key, or one that is there twice, must not hide an object.
    const name = key === undefined || key === null || own.has(String(key)) ? `[${own.size}]` : String(key);
    byType.set(record.objectType, own.set(name, recordTree(record, type)));
  }
  return byType;
}

/** The values by parameter and property. */
function allowedFromTree(allowedFrom: readonly OoAllowedFrom[]): Tree {
  const inParameter = (id: string): Tree => new Map(allowedFrom.filter((a) => a.parameter === id).map((a) => [a.property, new Set(a.values)]));
  return new Map(allowedFrom.map(({ parameter }) => [parameter, inParameter(parameter)]));
}

function listTree(key: string, items: readonly unknown[], types: Types): Tree {
  const name = NAMED_LISTS[key];
  if (name) {
    return new Map(items.filter(isFields).map((item) => [String(item[name]), fieldsTree(item, types, name)]));
  }
  if (key === "rules" || key === "validations") {
    return { isOrdered: key === "rules", items: items.filter(isFields).map((item) => ({ ...(item.id === undefined ? {} : { id: String(item.id) }), tree: fieldsTree(item, types, "id") })) };
  }
  if (key === "allowedFrom") {
    return allowedFromTree(items as readonly OoAllowedFrom[]);
  }
  return key === "given" ? recordsTree(items as readonly OoObjectRecord[], types) : new Set(items.map(String));
}

function valueTree(key: string, value: unknown, types: Types): Tree {
  if (Array.isArray(value)) {
    return listTree(key, value, types);
  }
  if (value instanceof Map) {
    return valuesTree(value);
  }
  if (!isFields(value)) {
    return scalar(value);
  }
  if (key === "foreignKey") {
    return `${String(value.objectType)}.${String(value.property)}`;
  }
  return key === "set" ? valuesTree(Object.entries(value)) : fieldsTree(value, types);
}

function fieldsTree(fields: Fields, types: Types, nameField?: string): Tree {
  const { isArray, ...rest } = fields;
  const entries = Object.entries(rest).filter(([key, value]) => key !== nameField && value !== undefined && !IGNORED.has(key));
  return new Map(entries.map(([key, value]) => [FILE_NAMES[key] ?? key, key === "type" && isArray === true ? `${String(value)}[]` : valueTree(key, value, types)]));
}

export const TYPE_SECTIONS = ["objectTypes", "interfaces", "linkTypes", "actionTypes"] as const;
/** The name of the element for what the file says about itself. */
export const FILE_ELEMENT = "ontology";

/** Every element by its path, such as `actionTypes.reserveRoom`, in the order of the file. */
export function elementTrees(ontology: ObjectOntology): Map<string, Tree> {
  const { requirements, objectTypes, interfaces, linkTypes, actionTypes, objects, ...file } = ontology;
  const sections = { objectTypes, interfaces, linkTypes, actionTypes };
  const types: Types = new Map(objectTypes.map((t) => [t.apiName, t]));
  const treeOf = (element: object, nameField?: string): Tree => fieldsTree(element as Fields, types, nameField);
  return new Map<string, Tree>([
    [FILE_ELEMENT, treeOf(file)],
    ...requirements.map((r): [string, Tree] => [`requirements.${r.id}`, treeOf(r, "id")]),
    ...TYPE_SECTIONS.flatMap((section) => sections[section].map((e): [string, Tree] => [`${section}.${e.apiName}`, treeOf(e, "apiName")])),
    ...[...recordsTree(objects, types)].map(([type, own]): [string, Tree] => [`objects.${type}`, own]),
  ]);
}
