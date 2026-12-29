import { isAlias, isMap, isScalar, isSeq, parseDocument, type Document, type Node, type YAMLMap } from "yaml";
import {
  OBJECT_ONTOLOGY_FORMAT_VERSION,
  PARAMETER_TYPES,
  PROPERTY_TYPES,
  RULE_OPS,
  APPROVERS,
  CALLERS,
  EXPR_LANGUAGES,
  TRIGGER_KINDS,
  type ObjectOntology,
  type OoActionType,
  type OoCardinality,
  type OoDiagnostic,
  type OoInterface,
  type OoLinkSide,
  type OoLinkType,
  type OoObjectRecord,
  type OoObjectType,
  type OoParameter,
  type OoParameterType,
  type OoProperty,
  type OoPropertyType,
  type OoRequirement,
  type OoValidation,
  type OoRule,
  type OoRuleOp,
  type OoSeverity,
  type OoApproval,
  type OoCaller,
  type OoExprLanguage,
  type OoTrigger,
  type OoTriggerKind,
  type SourceRange,
} from "./model";
import type { OoDiagnosticCode } from "./diagnosticCodes";
import { defaultNamespace, isValidApiName } from "./iris";
import type { FileExists } from "./checks/unused";
import { MAX_OBJECT_RECORDS } from "./limits";
import { validateOntology } from "./validate";

export interface ParsedObjectOntology {
  /** Undefined only when the text is not even a YAML/JSON mapping. */
  ontology?: ObjectOntology;
  diagnostics: OoDiagnostic[];
  /** The YAML document — kept for source locations and surgical edits. */
  document: Document.Parsed;
}

export interface ParseOptions {
  /** Whether a path relative to the ontology file names a file. Without it, the files that `source` names are not looked for. */
  fileExists?: FileExists;
}

/**
 * Bounds on untrusted input. YAML aliases let a few hundred bytes describe an
 * exponentially large tree ("billion laughs"); the yaml library's own alias
 * cap only guards `toJS()`, which this reader deliberately does not use, so
 * the walk counts the nodes it visits itself. Files beyond the size cap are
 * not hand-written ontologies and are reported instead of parsed.
 */
export const MAX_DOCUMENT_LENGTH = 5_000_000;
export const MAX_NODE_VISITS = 2_000_000;

class ParseBudgetExceeded extends Error {}

type Entry = { key: string; keyNode: Node; value: Node | null };

/** `x-` extension field keys (P1 spec 5.1). Unknown to tools, so never reported. */
export const EXTENSION_FIELD_PATTERN = /^x-[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/** Cap on aliases expanded while reading one extension value (see MAX_NODE_VISITS). */
const MAX_EXTENSION_ALIASES = 100;

/** Requirement IDs (P1 spec 4.1): unlike API names they may contain "-" and ".". */
export const REQUIREMENT_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]*$/;
export const MAX_REQUIREMENT_ID_LENGTH = 64;

export function isValidRequirementId(id: string): boolean {
  return id.length <= MAX_REQUIREMENT_ID_LENGTH && REQUIREMENT_ID_PATTERN.test(id);
}

/** A requirement ID written in an element's `requirements:` list. */
interface RequirementSite {
  id: string;
  node: Node;
}

class Reader {
  readonly diagnostics: OoDiagnostic[] = [];
  /** Every valid requirement reference, in reading order (for the registry checks). */
  readonly requirementSites: RequirementSite[] = [];
  /** The node of each expression, to point into it. */
  readonly exprNodes = new Map<OoValidation, Node>();
  private visits = 0;

  constructor(private readonly doc: Document.Parsed) {}

  report(node: Node | null | undefined, message: string, code: OoDiagnosticCode, severity: OoSeverity = "error"): void {
    this.diagnostics.push({ message, code, severity, range: rangeOf(node) });
  }

  /** Something worth knowing that needs no fix. */
  info(node: Node | null | undefined, message: string, code: OoDiagnosticCode): void {
    this.report(node, message, code, "info");
  }

  /**
   * An element's `requirements:` list (P1 spec 4.2). Invalid and repeated IDs
   * are reported here; the result keeps each valid ID once.
   */
  requirementRefs(entry: Entry | undefined, what: string): string[] {
    const out: string[] = [];
    for (const node of this.sequence(entry, `requirements of ${what}`)) {
      if (!isScalar(node) || node.value === null || typeof node.value === "object") {
        this.report(node, `Items of requirements of ${what} must be requirement IDs.`, "shape-invalid");
        continue;
      }
      const id = String(node.value);
      if (!isValidRequirementId(id)) {
        this.report(node, invalidRequirementIdMessage(id), "requirement-id-invalid");
        continue;
      }
      if (out.includes(id)) {
        this.report(node, `Requirement "${id}" is listed more than once.`, "requirement-duplicate-reference", "warning");
        continue;
      }
      out.push(id);
      this.requirementSites.push({ id, node });
    }
    return out;
  }

  resolve(node: unknown): Node | null {
    if (++this.visits > MAX_NODE_VISITS) {
      throw new ParseBudgetExceeded();
    }
    if (isAlias(node)) {
      return (node.resolve(this.doc) as Node | undefined) ?? null;
    }
    return (node as Node | null) ?? null;
  }

  /** Entries of a mapping node. A null node (an empty `key:`) reads as an empty map. */
  entries(node: Node | null, what: string): Entry[] {
    if (node === null || (isScalar(node) && node.value === null)) {
      return [];
    }
    if (!isMap(node)) {
      this.report(node, `${what} must be a mapping.`, "shape-invalid");
      return [];
    }
    const out: Entry[] = [];
    for (const pair of (node as YAMLMap<unknown, unknown>).items) {
      const keyNode = this.resolve(pair.key);
      if (!isScalar(keyNode) || typeof keyNode.value !== "string" && typeof keyNode.value !== "number") {
        this.report(keyNode, `Keys in ${what} must be plain names.`, "shape-invalid");
        continue;
      }
      out.push({ key: String(keyNode.value), keyNode, value: this.resolve(pair.value) });
    }
    return out;
  }

  fields(node: Node | null, what: string, allowed: readonly string[]): Map<string, Entry> {
    const map = new Map<string, Entry>();
    for (const entry of this.entries(node, what)) {
      if (!allowed.includes(entry.key) && !EXTENSION_FIELD_PATTERN.test(entry.key)) {
        this.report(entry.keyNode, `Unknown field "${entry.key}" in ${what}. Expected one of: ${allowed.join(", ")}.`, "field-unknown", "warning");
      }
      map.set(entry.key, entry);
    }
    return map;
  }

  /** The `x-` fields of a mapping read with `fields()`, as plain values; undefined when there are none. */
  extensions(fields: ReadonlyMap<string, Entry>): Record<string, unknown> | undefined {
    let out: Record<string, unknown> | undefined;
    for (const [key, entry] of fields) {
      if (!EXTENSION_FIELD_PATTERN.test(key)) {
        continue;
      }
      out ??= {};
      try {
        out[key] = entry.value === null ? null : entry.value.toJS(this.doc, { maxAliasCount: MAX_EXTENSION_ALIASES });
      } catch {
        this.report(entry.value, `The value of ${key} could not be read.`, "extension-unreadable", "warning");
      }
    }
    return out;
  }

  string(entry: Entry | undefined, what: string): string | undefined {
    if (!entry || entry.value === null) {
      return undefined;
    }
    if (isScalar(entry.value) && entry.value.value !== null && typeof entry.value.value !== "object") {
      return String(entry.value.value);
    }
    this.report(entry.value, `${what} must be a single value.`, "shape-invalid");
    return undefined;
  }

  boolean(entry: Entry | undefined, what: string): boolean | undefined {
    if (!entry || entry.value === null) {
      return undefined;
    }
    if (isScalar(entry.value) && typeof entry.value.value === "boolean") {
      return entry.value.value;
    }
    this.report(entry.value, `${what} must be true or false.`, "shape-invalid");
    return undefined;
  }

  stringList(entry: Entry | undefined, what: string): string[] {
    if (!entry || entry.value === null) {
      return [];
    }
    if (isScalar(entry.value) && entry.value.value !== null && typeof entry.value.value !== "object") {
      return [String(entry.value.value)];
    }
    if (!isSeq(entry.value)) {
      this.report(entry.value, `${what} must be a list.`, "shape-invalid");
      return [];
    }
    const out: string[] = [];
    for (const item of entry.value.items) {
      const node = this.resolve(item);
      if (isScalar(node) && node.value !== null && typeof node.value !== "object") {
        out.push(String(node.value));
      } else {
        this.report(node, `Items of ${what} must be single values.`, "shape-invalid");
      }
    }
    return out;
  }

  sequence(entry: Entry | undefined, what: string): Node[] {
    if (!entry || entry.value === null) {
      return [];
    }
    if (!isSeq(entry.value)) {
      this.report(entry.value, `${what} must be a list.`, "shape-invalid");
      return [];
    }
    return entry.value.items.map((item) => this.resolve(item)).filter((n): n is Node => n !== null);
  }

  apiName(entry: Entry, what: string): boolean {
    if (isValidApiName(entry.key)) {
      return true;
    }
    this.report(entry.keyNode, `${what} "${entry.key}" is not a valid API name (letters, digits and _ only, starting with a letter).`, "name-invalid");
    return false;
  }

  /** Plain JS value of an object-record field: a scalar or a list of scalars. */
  plainValue(node: Node | null): unknown {
    if (node === null) {
      return null;
    }
    if (isScalar(node)) {
      return node.value;
    }
    if (isSeq(node)) {
      return node.items.map((item) => {
        const resolved = this.resolve(item);
        return isScalar(resolved) ? resolved.value : undefined;
      });
    }
    this.report(node, "Object field values must be single values or lists of values.", "shape-invalid", "warning");
    return undefined;
  }
}

/** Spread into a model element: adds `extensions` only when the mapping has `x-` fields. */
function withExtensions(reader: Reader, fields: ReadonlyMap<string, Entry>): { extensions?: Record<string, unknown> } {
  const extensions = reader.extensions(fields);
  return extensions ? { extensions } : {};
}

export function rangeOf(node: Node | null | undefined): SourceRange {
  const range = node?.range;
  if (!range) {
    return { start: 0, end: 0 };
  }
  return { start: range[0], end: Math.max(range[0], range[1]) };
}

/** Splits `string[]` into its element type; anything unknown is reported by the caller. */
function parseTypeName(raw: string): { base: string; isArray: boolean } {
  const match = /^\s*([A-Za-z]+)\s*(\[\s*\])?\s*$/.exec(raw);
  if (!match) {
    return { base: raw, isArray: false };
  }
  return { base: match[1], isArray: match[2] !== undefined };
}

const PROPERTY_FIELDS = ["type", "displayName", "description", "unit", "enum", "required", "generated"];

function invalidRequirementIdMessage(id: string): string {
  return `Invalid requirement ID "${id}". Use letters, digits, "_", "-" or ".", starting with a letter.`;
}

interface RequirementRegistry {
  /** Valid entries in written order. */
  requirements: OoRequirement[];
  /** Every valid ID, including entries reported for a missing title. */
  keyNodes: Map<string, Node>;
}

function readRequirementRegistry(reader: Reader, node: Node | null): RequirementRegistry {
  const registry: RequirementRegistry = { requirements: [], keyNodes: new Map() };
  for (const entry of reader.entries(node, "requirements")) {
    if (!isValidRequirementId(entry.key)) {
      reader.report(entry.keyNode, invalidRequirementIdMessage(entry.key), "requirement-id-invalid");
      continue;
    }
    registry.keyNodes.set(entry.key, entry.keyNode);
    // Shorthand `REQ-001: Title` is accepted alongside `REQ-001: { title: Title }`.
    if (isScalar(entry.value) && entry.value.value !== null) {
      const title = reader.string(entry, `Title of requirement ${entry.key}`);
      if (title !== undefined) {
        registry.requirements.push({ id: entry.key, title });
      }
      continue;
    }
    const fields = reader.fields(entry.value, `requirement ${entry.key}`, ["title", "description", "source"]);
    const title = reader.string(fields.get("title"), "title");
    if (title === undefined) {
      reader.report(entry.keyNode, `Requirement "${entry.key}" needs a title.`, "requirement-title-missing");
      continue;
    }
    const description = reader.string(fields.get("description"), "description");
    const source = reader.string(fields.get("source"), "source");
    registry.requirements.push({
      id: entry.key,
      title,
      ...(description !== undefined ? { description } : {}),
      ...(source !== undefined ? { source } : {}),
      ...withExtensions(reader, fields),
    });
  }
  return registry;
}

/** Registry-level checks (P1 spec 4.3): undefined, missing registry, unreferenced. */
function checkRequirementReferences(reader: Reader, registry: RequirementRegistry | undefined): void {
  const sites = reader.requirementSites;
  if (!registry) {
    if (sites.length > 0) {
      const first = sites.reduce((a, b) => (rangeOf(b.node).start < rangeOf(a.node).start ? b : a));
      reader.report(first.node, "Requirement IDs are not checked because there is no top-level requirements registry.", "requirement-registry-missing", "warning");
    }
    return;
  }
  const referenced = new Set<string>();
  for (const site of sites) {
    referenced.add(site.id);
    if (!registry.keyNodes.has(site.id)) {
      reader.report(site.node, `Requirement "${site.id}" is not defined in requirements.`, "requirement-undefined");
    }
  }
  for (const [id, keyNode] of registry.keyNodes) {
    if (!referenced.has(id)) {
      reader.report(keyNode, `Requirement "${id}" is not referenced by any element.`, "requirement-unreferenced", "warning");
    }
  }
}

function readProperties(reader: Reader, node: Node | null, owner: string): OoProperty[] {
  const out: OoProperty[] = [];
  for (const entry of reader.entries(node, `properties of ${owner}`)) {
    if (!reader.apiName(entry, "Property")) {
      continue;
    }
    // Shorthand `name: string` is accepted alongside `name: { type: string }`.
    const shorthand = isScalar(entry.value) ? reader.string(entry, `Type of ${owner}.${entry.key}`) : undefined;
    const fields = shorthand === undefined ? reader.fields(entry.value, `property ${owner}.${entry.key}`, PROPERTY_FIELDS) : new Map<string, Entry>();
    const rawType = shorthand ?? reader.string(fields.get("type"), `type of ${owner}.${entry.key}`);
    if (rawType === undefined) {
      reader.report(entry.keyNode, `Property ${owner}.${entry.key} needs a type (${PROPERTY_TYPES.join(", ")}).`, "field-missing");
      continue;
    }
    const { base, isArray } = parseTypeName(rawType);
    if (!(PROPERTY_TYPES as readonly string[]).includes(base)) {
      reader.report(fields.get("type")?.value ?? entry.value, `Unknown property type "${rawType}". Use one of: ${PROPERTY_TYPES.join(", ")} (append [] for a list).`, "type-unknown");
      continue;
    }
    const enumValues = fields.has("enum") ? reader.stringList(fields.get("enum"), `enum of ${owner}.${entry.key}`) : undefined;
    out.push({
      apiName: entry.key,
      type: base as OoPropertyType,
      isArray,
      displayName: reader.string(fields.get("displayName"), "displayName"),
      description: reader.string(fields.get("description"), "description"),
      unit: reader.string(fields.get("unit"), "unit"),
      enumValues,
      required: reader.boolean(fields.get("required"), "required") ?? false,
      ...(!isEmpty(fields.get("generated")) && reader.boolean(fields.get("generated"), "generated") ? { generated: true as const } : {}),
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

const OBJECT_TYPE_FIELDS = [
  "displayName",
  "pluralDisplayName",
  "description",
  "primaryKey",
  "titleProperty",
  "icon",
  "color",
  "implements",
  "properties",
  "requirements",
];

function readObjectTypes(reader: Reader, node: Node | null): OoObjectType[] {
  const out: OoObjectType[] = [];
  for (const entry of reader.entries(node, "objectTypes")) {
    if (!reader.apiName(entry, "Object type")) {
      continue;
    }
    const fields = reader.fields(entry.value, `object type ${entry.key}`, OBJECT_TYPE_FIELDS);
    const primaryKey = reader.string(fields.get("primaryKey"), "primaryKey");
    if (primaryKey === undefined) {
      reader.report(entry.keyNode, `Object type ${entry.key} needs a primaryKey.`, "field-missing");
    }
    out.push({
      apiName: entry.key,
      displayName: reader.string(fields.get("displayName"), "displayName"),
      pluralDisplayName: reader.string(fields.get("pluralDisplayName"), "pluralDisplayName"),
      description: reader.string(fields.get("description"), "description"),
      primaryKey: primaryKey ?? "",
      titleProperty: reader.string(fields.get("titleProperty"), "titleProperty"),
      icon: reader.string(fields.get("icon"), "icon"),
      color: reader.string(fields.get("color"), "color"),
      implements: reader.stringList(fields.get("implements"), "implements"),
      properties: readProperties(reader, fields.get("properties")?.value ?? null, entry.key),
      requirements: reader.requirementRefs(fields.get("requirements"), `object type ${entry.key}`),
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

function readInterfaces(reader: Reader, node: Node | null): OoInterface[] {
  const out: OoInterface[] = [];
  for (const entry of reader.entries(node, "interfaces")) {
    if (!reader.apiName(entry, "Interface")) {
      continue;
    }
    const fields = reader.fields(entry.value, `interface ${entry.key}`, ["displayName", "description", "extends", "properties", "requirements"]);
    out.push({
      apiName: entry.key,
      displayName: reader.string(fields.get("displayName"), "displayName"),
      description: reader.string(fields.get("description"), "description"),
      extends: reader.stringList(fields.get("extends"), "extends"),
      properties: readProperties(reader, fields.get("properties")?.value ?? null, entry.key),
      requirements: reader.requirementRefs(fields.get("requirements"), `interface ${entry.key}`),
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

function readCardinality(reader: Reader, entry: Entry | undefined, what: string): OoCardinality {
  const raw = reader.string(entry, what)?.toLowerCase();
  if (raw === "one" || raw === "many") {
    return raw;
  }
  if (raw !== undefined) {
    reader.report(entry?.value, `${what} must be "one" or "many".`, "field-value-invalid");
  }
  return "many";
}

function readLinkSide(reader: Reader, entry: Entry | undefined, linkName: string, role: "from" | "to"): OoLinkSide | undefined {
  if (!entry) {
    return undefined;
  }
  const fields = reader.fields(entry.value, `${role} side of link ${linkName}`, ["objectType", "name", "displayName", "cardinality"]);
  const objectType = reader.string(fields.get("objectType"), "objectType");
  const name = reader.string(fields.get("name"), "name");
  if (objectType === undefined || name === undefined) {
    reader.report(entry.keyNode, `The ${role} side of link ${linkName} needs objectType and name.`, "field-missing");
    return undefined;
  }
  if (!isValidApiName(name)) {
    reader.report(fields.get("name")?.value, `Link side name "${name}" is not a valid API name.`, "name-invalid");
    return undefined;
  }
  return {
    objectType,
    name,
    displayName: reader.string(fields.get("displayName"), "displayName"),
    cardinality: readCardinality(reader, fields.get("cardinality"), "cardinality"),
    ...withExtensions(reader, fields),
  };
}

function readLinkTypes(reader: Reader, node: Node | null): OoLinkType[] {
  const out: OoLinkType[] = [];
  for (const entry of reader.entries(node, "linkTypes")) {
    if (!reader.apiName(entry, "Link type")) {
      continue;
    }
    const fields = reader.fields(entry.value, `link type ${entry.key}`, ["displayName", "description", "from", "to", "foreignKey", "requirements"]);
    const from = readLinkSide(reader, fields.get("from"), entry.key, "from");
    const to = readLinkSide(reader, fields.get("to"), entry.key, "to");
    if (!from || !to) {
      if (!fields.has("from") || !fields.has("to")) {
        reader.report(entry.keyNode, `Link type ${entry.key} needs both a from and a to side.`, "field-missing");
      }
      continue;
    }
    const rawForeignKey = reader.string(fields.get("foreignKey"), "foreignKey");
    let foreignKey: OoLinkType["foreignKey"];
    if (rawForeignKey !== undefined) {
      const [objectType, property, ...rest] = rawForeignKey.split(".");
      if (!objectType || !property || rest.length > 0) {
        reader.report(fields.get("foreignKey")?.value, `foreignKey must be written as Type.property.`, "field-value-invalid");
      } else {
        foreignKey = { objectType, property };
      }
    }
    out.push({
      apiName: entry.key,
      displayName: reader.string(fields.get("displayName"), "displayName"),
      description: reader.string(fields.get("description"), "description"),
      from,
      to,
      foreignKey,
      requirements: reader.requirementRefs(fields.get("requirements"), `link type ${entry.key}`),
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

/** Unlike other fields, one without a value is an error: the parameter would silently become an input again. */
// Ontology: actionTypes.diagnoseDocument (REQ-045)
function readParameterSource(reader: Reader, entry: Entry | undefined, name: string): "actor" | undefined {
  if (!entry) {
    return undefined;
  }
  if (isScalar(entry.value) && entry.value.value === "actor") {
    return "actor";
  }
  const isEmpty = entry.value === null || (isScalar(entry.value) && entry.value.value === null);
  reader.report(isEmpty ? entry.keyNode : entry.value, `The from of parameter ${name} must be actor, the person who acts. Leave from out when the caller gives the value.`, "parameter-from-invalid");
  return undefined;
}

function readParameters(reader: Reader, node: Node | null, actionName: string): OoParameter[] {
  const out: OoParameter[] = [];
  for (const entry of reader.entries(node, `parameters of ${actionName}`)) {
    if (!reader.apiName(entry, "Parameter")) {
      continue;
    }
    const fields = reader.fields(entry.value, `parameter ${actionName}.${entry.key}`, [
      "type",
      "objectType",
      "from",
      "required",
      "displayName",
      "description",
      "enum",
    ]);
    const rawType = reader.string(fields.get("type"), "type");
    if (rawType === undefined) {
      reader.report(entry.keyNode, `Parameter ${entry.key} of ${actionName} needs a type.`, "field-missing");
      continue;
    }
    const { base, isArray } = parseTypeName(rawType);
    if (!(PARAMETER_TYPES as readonly string[]).includes(base)) {
      reader.report(fields.get("type")?.value, `Unknown parameter type "${rawType}". Use one of: ${PARAMETER_TYPES.join(", ")}.`, "type-unknown");
      continue;
    }
    const from = readParameterSource(reader, fields.get("from"), entry.key);
    const required = reader.boolean(fields.get("required"), "required");
    if (from && required === false) {
      reader.report(fields.get("required")?.value, `${entry.key} has from: actor, so it is always required.`, "actor-optional");
    }
    out.push({
      id: entry.key,
      type: base as OoParameterType,
      isArray,
      objectType: reader.string(fields.get("objectType"), "objectType"),
      ...(from ? { from } : {}),
      required: from !== undefined || (required ?? false),
      displayName: reader.string(fields.get("displayName"), "displayName"),
      description: reader.string(fields.get("description"), "description"),
      enumValues: fields.has("enum") ? reader.stringList(fields.get("enum"), "enum") : undefined,
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

// Ontology: actionTypes.diagnoseDocument (REQ-008)
function readRuleDescription(reader: Reader, entry: Entry | undefined, actionName: string): string | undefined {
  if (!entry || entry.value === null || (isScalar(entry.value) && entry.value.value === null)) {
    return undefined;
  }
  if (!isScalar(entry.value) || typeof entry.value.value !== "string") {
    reader.report(entry.value, `A rule of ${actionName} needs a description that is text.`, "shape-invalid");
    return undefined;
  }
  const description = entry.value.value;
  if (description.trim() === "") {
    reader.report(entry.value, `A rule of ${actionName} has an empty description.`, "field-missing");
    return undefined;
  }
  return description;
}

function readRules(reader: Reader, entry: Entry | undefined, actionName: string): OoRule[] {
  const out: OoRule[] = [];
  for (const node of reader.sequence(entry, `rules of ${actionName}`)) {
    const fields = reader.fields(node, `a rule of ${actionName}`, ["op", "objectType", "linkType", "as", "object", "from", "to", "set", "description"]);
    const op = reader.string(fields.get("op"), "op");
    if (op === undefined || !(RULE_OPS as readonly string[]).includes(op)) {
      reader.report(fields.get("op")?.value ?? node, `A rule needs op: one of ${RULE_OPS.join(", ")}.`, missingOr(fields.get("op"), "field-value-invalid"));
      continue;
    }
    const set: Record<string, string> = {};
    for (const setEntry of reader.entries(fields.get("set")?.value ?? null, "set")) {
      const value = reader.string(setEntry, `set.${setEntry.key}`);
      if (value !== undefined) {
        set[setEntry.key] = value;
      }
    }
    const as = isEmpty(fields.get("as")) ? undefined : reader.string(fields.get("as"), "as");
    const description = readRuleDescription(reader, fields.get("description"), actionName);
    out.push({
      op: op as OoRuleOp,
      objectType: reader.string(fields.get("objectType"), "objectType"),
      linkType: reader.string(fields.get("linkType"), "linkType"),
      object: reader.string(fields.get("object"), "object"),
      from: reader.string(fields.get("from"), "from"),
      to: reader.string(fields.get("to"), "to"),
      set,
      ...(as !== undefined ? { as } : {}),
      ...(description !== undefined ? { description } : {}),
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

/** The id, or undefined when there is none that can be used. Adds it to `taken`. */
// Ontology: actionTypes.diagnoseDocument (REQ-076)
function readValidationId(reader: Reader, entry: Entry | undefined, actionName: string, taken: Set<string>): string | undefined {
  if (!entry) {
    return undefined;
  }
  if (isEmpty(entry)) {
    reader.report(entry.keyNode, `A validation of ${actionName} has an id without a value.`, "validation-id-invalid");
    return undefined;
  }
  if (!isScalar(entry.value)) {
    reader.string(entry, "id");
    return undefined;
  }
  const id = entry.value.value;
  if (typeof id !== "string" || !isValidApiName(id)) {
    reader.report(entry.value, `"${String(id)}" is not a valid validation id. Use letters, digits and "_", starting with a letter.`, "validation-id-invalid");
    return undefined;
  }
  if (taken.has(id)) {
    reader.report(entry.value, `${actionName} already has a validation with the id "${id}".`, "validation-id-invalid");
    return undefined;
  }
  taken.add(id);
  return id;
}

function readActionTypes(reader: Reader, node: Node | null): OoActionType[] {
  const out: OoActionType[] = [];
  for (const entry of reader.entries(node, "actionTypes")) {
    if (!reader.apiName(entry, "Action type")) {
      continue;
    }
    const fields = reader.fields(entry.value, `action type ${entry.key}`, [
      "displayName",
      "description",
      "parameters",
      "rules",
      "validations",
      "sideEffects",
      "trigger",
      "callers",
      "reversible",
      "reversedBy",
      "approval",
      "requirements",
    ]);
    const requirements = reader.requirementRefs(fields.get("requirements"), `action type ${entry.key}`);
    const trigger = readTrigger(reader, fields.get("trigger"), entry.key);
    const callers = readCallers(reader, fields.get("callers"), entry.key);
    const reversible = isEmpty(fields.get("reversible")) ? undefined : reader.boolean(fields.get("reversible"), "reversible");
    const reversedBy = readReversedBy(reader, fields.get("reversedBy"), entry.key);
    const approval = readApproval(reader, fields.get("approval"), entry.key);
    const validationIds = new Set<string>();
    const validations = reader.sequence(fields.get("validations"), "validations").flatMap((item): OoValidation[] => {
      if (isScalar(item) && item.value !== null) {
        return [{ description: String(item.value), requirements: [] }];
      }
      const v = reader.fields(item, "a validation", ["id", "description", "expr", "requirements"]);
      const id = readValidationId(reader, v.get("id"), entry.key, validationIds);
      const description = reader.string(v.get("description"), "description");
      if (description === undefined) {
        reader.report(item, "A validation needs a description.", "field-missing");
        return [];
      }
      const validation = {
        ...(id !== undefined ? { id } : {}),
        description,
        expr: reader.string(v.get("expr"), "expr"),
        requirements: reader.requirementRefs(v.get("requirements"), `a validation of ${entry.key}`),
        ...withExtensions(reader, v),
      };
      const exprNode = reader.resolve(v.get("expr")?.value);
      if (exprNode) {
        reader.exprNodes.set(validation, exprNode);
      }
      return [validation];
    });
    out.push({
      apiName: entry.key,
      displayName: reader.string(fields.get("displayName"), "displayName"),
      description: reader.string(fields.get("description"), "description"),
      parameters: readParameters(reader, fields.get("parameters")?.value ?? null, entry.key),
      rules: readRules(reader, fields.get("rules"), entry.key),
      validations,
      sideEffects: reader.stringList(fields.get("sideEffects"), "sideEffects"),
      ...(trigger ? { trigger } : {}),
      ...(callers ? { callers } : {}),
      ...(reversible !== undefined ? { reversible } : {}),
      ...(reversedBy ? { reversedBy } : {}),
      ...(approval ? { approval } : {}),
      requirements,
      ...withExtensions(reader, fields),
    });
  }
  return out;
}

/** A field that is not there has another fix than one with a wrong value. */
function missingOr(entry: Entry | undefined, code: OoDiagnosticCode): OoDiagnosticCode {
  return isEmpty(entry) ? "field-missing" : code;
}

/** True for a missing field and for one with no value (`trigger:` or `trigger: ~`). */
function isEmpty(entry: Entry | undefined): boolean {
  return !entry || entry.value === null || (isScalar(entry.value) && entry.value.value === null);
}

// Ontology: actionTypes.diagnoseDocument (REQ-044)
function readReversedBy(reader: Reader, entry: Entry | undefined, action: string): string[] | undefined {
  if (!entry || isEmpty(entry)) {
    return undefined;
  }
  const what = `reversedBy of ${action}`;
  if (!isSeq(entry.value)) {
    reader.report(entry.value, `${what} must be a list.`, "shape-invalid");
    return undefined;
  }
  if (entry.value.items.length === 0) {
    reader.report(entry.value, `${what} must name at least one action type.`, "field-missing");
    return undefined;
  }
  return reader.stringList(entry, what);
}

// Ontology: actionTypes.diagnoseDocument (REQ-044)
function readApproval(reader: Reader, entry: Entry | undefined, action: string): OoApproval | undefined {
  if (!entry || isEmpty(entry)) {
    return undefined;
  }
  if (!isMap(entry.value)) {
    reader.report(entry.value, `An approval of ${action} must be a mapping with by and description.`, "shape-invalid");
    return undefined;
  }
  const fields = reader.fields(entry.value, `the approval of ${action}`, ["by", "description"]);
  const byText = reader.string(fields.get("by"), "by");
  const by = APPROVERS.find((known) => known === byText);
  if (!by) {
    reader.report(fields.get("by")?.value ?? entry.value, `An approval of ${action} needs by: one of ${APPROVERS.join(", ")}.`, missingOr(fields.get("by"), "field-value-invalid"));
    return undefined;
  }
  const descriptionEntry = fields.get("description");
  const description = reader.string(descriptionEntry, "description");
  if (description === undefined || description.trim() === "") {
    // A description that is not a single value has been reported already.
    if (description !== undefined || isEmpty(descriptionEntry)) {
      reader.report(descriptionEntry?.value ?? entry.value, `An approval of ${action} needs a description.`, "field-missing");
    }
    return undefined;
  }
  return { by, description, ...withExtensions(reader, fields) };
}

/** The known values as written. After an error only those remain, so that a typo never lets an agent call the action. */
// Ontology: actionTypes.diagnoseDocument (REQ-009)
function readCallers(reader: Reader, entry: Entry | undefined, action: string): OoCaller[] | undefined {
  if (!entry || isEmpty(entry)) {
    return undefined;
  }
  const what = `callers of ${action}`;
  const out: OoCaller[] = [];
  if (isSeq(entry.value) && entry.value.items.length === 0) {
    reader.report(entry.value, `${what} must list at least one of ${CALLERS.join(", ")}.`, "field-missing");
  }
  for (const node of reader.sequence(entry, what)) {
    if (!isScalar(node) || typeof node.value !== "string") {
      reader.report(node, `Items of ${what} must be user, agent or system.`, "shape-invalid");
      continue;
    }
    const caller = CALLERS.find((known) => known === node.value);
    if (!caller) {
      reader.report(node, `Unknown caller "${node.value}" in ${what}. Use user, agent or system.`, "field-value-invalid");
    } else if (out.includes(caller)) {
      reader.report(node, `Caller "${caller}" is listed more than once in ${what}.`, "value-duplicate", "warning");
    } else {
      out.push(caller);
    }
  }
  return out;
}

// Ontology: actionTypes.diagnoseDocument (REQ-007)
function readTrigger(reader: Reader, entry: Entry | undefined, action: string): OoTrigger | undefined {
  if (!entry || isEmpty(entry)) {
    return undefined;
  }
  if (!isMap(entry.value)) {
    reader.report(entry.value, `A trigger of ${action} must be a mapping with kind and description.`, "shape-invalid");
    return undefined;
  }
  const fields = reader.fields(entry.value, `the trigger of ${action}`, ["kind", "description"]);
  const kind = reader.string(fields.get("kind"), "kind");
  const descriptionEntry = fields.get("description");
  const description = reader.string(descriptionEntry, "description");
  if (kind === undefined || !(TRIGGER_KINDS as readonly string[]).includes(kind)) {
    reader.report(fields.get("kind")?.value ?? entry.value, `A trigger of ${action} needs kind: one of ${TRIGGER_KINDS.join(", ")}.`, missingOr(fields.get("kind"), "field-value-invalid"));
    return undefined;
  }
  if (description === undefined || description.trim() === "") {
    // A description that is not a single value has been reported already.
    const reported = description === undefined && descriptionEntry !== undefined && descriptionEntry.value !== null;
    if (!reported) reader.report(descriptionEntry?.value ?? entry.value, `A trigger of ${action} needs a description.`, "field-missing");
    return undefined;
  }
  return { kind: kind as OoTriggerKind, description, ...withExtensions(reader, fields) };
}

const NON_ASCII = /\P{ASCII}/u;

/** The default namespace keeps only ASCII letters and digits, so names in other scripts easily end up with the same one. */
// Ontology: actionTypes.diagnoseDocument (REQ-002)
function checkDefaultNamespace(reader: Reader, name: string, nameNode: Node | null | undefined): void {
  if (NON_ASCII.test(name)) {
    reader.info(
      nameNode,
      `Only the ASCII letters and digits of name make the namespace "${defaultNamespace(name)}", so another ontology may get the same one. Write namespace to keep them apart.`,
      "namespace-ambiguous",
    );
  }
}

function readObjects(reader: Reader, node: Node | null): { records: OoObjectRecord[]; nodes: Node[] } {
  const records: OoObjectRecord[] = [];
  const nodes: Node[] = [];
  for (const entry of reader.entries(node, "objects")) {
    for (const item of reader.sequence(entry, `objects of ${entry.key}`)) {
      if (records.length >= MAX_OBJECT_RECORDS) {
        reader.report(item, `Only the first ${MAX_OBJECT_RECORDS} example objects are read.`, "objects-truncated", "warning");
        return { records, nodes };
      }
      const values = new Map<string, unknown>();
      for (const field of reader.entries(item, `an object of ${entry.key}`)) {
        values.set(field.key, reader.plainValue(field.value));
      }
      records.push({ objectType: entry.key, values });
      nodes.push(item);
    }
  }
  return { records, nodes };
}

const TOP_LEVEL_FIELDS = [
  "objectOntology",
  "name",
  "description",
  "namespace",
  "exprLanguage",
  "objectTypes",
  "interfaces",
  "linkTypes",
  "actionTypes",
  "objects",
  "requirements",
];

/** Unlike other fields, one without a value is an error: whoever wrote it expects the expressions to be checked. */
// Ontology: actionTypes.diagnoseDocument (REQ-074)
function readExprLanguage(reader: Reader, entry: Entry | undefined): OoExprLanguage | undefined {
  if (!entry) {
    return undefined;
  }
  const node = reader.resolve(entry.value);
  if (node !== null && !isScalar(node)) {
    reader.string(entry, "exprLanguage");
    return undefined;
  }
  const language = EXPR_LANGUAGES.find((name) => name === node?.value);
  if (!language) {
    reader.report(node, `exprLanguage must be ${EXPR_LANGUAGES.join(" or ")}.`, "expr-language-unknown");
  }
  return language;
}

/**
 * Parses and validates an Object Ontology document. Never throws: YAML
 * syntax errors, shape errors and semantic errors all come back as
 * diagnostics with source ranges, and a best-effort model is still returned
 * so the diagram can keep showing whatever is valid.
 */
export function parseObjectOntology(text: string, options: ParseOptions = {}): ParsedObjectOntology {
  if (text.length > MAX_DOCUMENT_LENGTH) {
    return {
      diagnostics: [
        {
          message: `This file is too large to read as an Object Ontology (over ${MAX_DOCUMENT_LENGTH.toLocaleString("en-US")} characters).`,
          code: "document-too-large",
          severity: "error",
          range: { start: 0, end: 0 },
        },
      ],
      document: parseDocument(""),
    };
  }
  const document = parseDocument(text, { prettyErrors: false, uniqueKeys: true, strict: false });
  try {
    return readDocument(document, options);
  } catch (error) {
    if (!(error instanceof ParseBudgetExceeded)) {
      throw error;
    }
    return {
      diagnostics: [
        {
          message: "This document has too many nodes to read (check for YAML aliases that reference each other).",
          code: "document-too-large",
          severity: "error",
          range: { start: 0, end: 0 },
        },
      ],
      document,
    };
  }
}

function readDocument(document: Document.Parsed, { fileExists }: ParseOptions): ParsedObjectOntology {
  const diagnostics: OoDiagnostic[] = [
    ...document.errors.map((e) => ({
      message: e.message.split("\n")[0],
      code: "yaml-syntax" as const,
      severity: "error" as const,
      range: { start: e.pos[0], end: Math.max(e.pos[0], e.pos[1]) },
    })),
    ...document.warnings.map((w) => ({
      message: w.message.split("\n")[0],
      code: "yaml-syntax" as const,
      severity: "warning" as const,
      range: { start: w.pos[0], end: Math.max(w.pos[0], w.pos[1]) },
    })),
  ];

  const reader = new Reader(document);
  const contents = reader.resolve(document.contents);
  if (!isMap(contents)) {
    diagnostics.push({
      message: "An Object Ontology document must be a mapping that starts with `objectOntology: 1`.",
      code: "document-invalid",
      severity: "error",
      range: rangeOf(contents),
    });
    return { diagnostics, document };
  }

  const top = reader.fields(contents, "the document", TOP_LEVEL_FIELDS);
  const versionEntry = top.get("objectOntology");
  const version = Number(reader.string(versionEntry, "objectOntology"));
  if (!versionEntry) {
    reader.report(contents, "Missing `objectOntology: 1` — the format version marker.", "document-invalid");
  } else if (version !== OBJECT_ONTOLOGY_FORMAT_VERSION) {
    reader.report(versionEntry.value, `Unsupported Object Ontology version. This extension reads version ${OBJECT_ONTOLOGY_FORMAT_VERSION}.`, "version-unsupported");
  }

  const name = reader.string(top.get("name"), "name") ?? "Untitled ontology";
  let namespace = reader.string(top.get("namespace"), "namespace");
  if (namespace !== undefined && !/^[A-Za-z][A-Za-z0-9+.-]*:\S*[#/:]$/.test(namespace)) {
    reader.report(top.get("namespace")?.value, "namespace must be an absolute IRI ending in #, / or :.", "namespace-invalid");
    namespace = undefined;
  } else if (!top.has("namespace")) {
    checkDefaultNamespace(reader, name, top.get("name")?.value);
  }

  const exprLanguage = readExprLanguage(reader, top.get("exprLanguage"));
  const objects = readObjects(reader, top.get("objects")?.value ?? null);
  const registryEntry = top.get("requirements");
  const registry = registryEntry ? readRequirementRegistry(reader, registryEntry.value) : undefined;
  const ontology: ObjectOntology = {
    version: Number.isFinite(version) ? version : OBJECT_ONTOLOGY_FORMAT_VERSION,
    name,
    description: reader.string(top.get("description"), "description"),
    namespace: namespace ?? defaultNamespace(name),
    ...(exprLanguage ? { exprLanguage } : {}),
    objectTypes: readObjectTypes(reader, top.get("objectTypes")?.value ?? null),
    interfaces: readInterfaces(reader, top.get("interfaces")?.value ?? null),
    linkTypes: readLinkTypes(reader, top.get("linkTypes")?.value ?? null),
    actionTypes: readActionTypes(reader, top.get("actionTypes")?.value ?? null),
    objects: objects.records,
    requirements: registry?.requirements ?? [],
    ...withExtensions(reader, top),
  };
  checkRequirementReferences(reader, registry);

  diagnostics.push(...reader.diagnostics, ...validateOntology(ontology, document, { objectNodes: objects.nodes, exprNodes: reader.exprNodes, readDiagnostics: reader.diagnostics, fileExists }));
  return { ontology, diagnostics, document };
}
