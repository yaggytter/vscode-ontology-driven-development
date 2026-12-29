import { isMap, isScalar, parseDocument, type Document, type Node } from "yaml";
import {
  EXPR_LANGUAGES,
  OBJECT_ONTOLOGY_FORMAT_VERSION,
  PROPERTY_TYPES,
  type ObjectOntology,
  type OoCardinality,
  type OoDiagnostic,
  type OoExprLanguage,
  type OoInterface,
  type OoLinkSide,
  type OoLinkType,
  type OoObjectRecord,
  type OoObjectType,
  type OoProperty,
  type OoPropertyType,
  type OoRequirement,
} from "./model";
import { defaultNamespace, isValidApiName } from "./iris";
import type { FileExists } from "./checks/unused";
import { MAX_OBJECT_RECORDS } from "./limits";
import { readActionTypes } from "./readActions";
import { invalidRequirementIdMessage, isEmpty, isValidRequirementId, MAX_DOCUMENT_LENGTH, parseTypeName, ParseBudgetExceeded, rangeOf, Reader, readRenamedFrom, withExtensions, type Entry } from "./reader";
import { validateOntology, type ValidationInputs } from "./validate";

export { EXTENSION_FIELD_PATTERN, isValidRequirementId, MAX_DOCUMENT_LENGTH, MAX_NODE_VISITS, MAX_REQUIREMENT_ID_LENGTH, rangeOf, REQUIREMENT_ID_PATTERN } from "./reader";

export interface ParsedObjectOntology {
  /** Undefined only when the text is not even a YAML/JSON mapping. */
  ontology?: ObjectOntology;
  diagnostics: OoDiagnostic[];
  /** The YAML document — kept for source locations and surgical edits. */
  document: Document.Parsed;
  /** Where some elements are written, for `checkObjectOntology`. */
  sources?: Pick<ValidationInputs, "exprNodes" | "exampleIndexes">;
}

export interface ParseOptions {
  /** Whether a path relative to the ontology file names a file. Without it, the files that `source` names are not looked for. */
  fileExists?: FileExists;
}

const PROPERTY_FIELDS = ["type", "displayName", "description", "unit", "enum", "required", "generated", "renamedFrom"];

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
      ...readRenamedFrom(reader, fields, `property ${owner}.${entry.key}`),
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
  "renamedFrom",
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
      ...readRenamedFrom(reader, fields, `object type ${entry.key}`),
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
    const fields = reader.fields(entry.value, `interface ${entry.key}`, ["displayName", "description", "extends", "properties", "requirements", "renamedFrom"]);
    out.push({
      apiName: entry.key,
      displayName: reader.string(fields.get("displayName"), "displayName"),
      description: reader.string(fields.get("description"), "description"),
      extends: reader.stringList(fields.get("extends"), "extends"),
      properties: readProperties(reader, fields.get("properties")?.value ?? null, entry.key),
      requirements: reader.requirementRefs(fields.get("requirements"), `interface ${entry.key}`),
      ...readRenamedFrom(reader, fields, `interface ${entry.key}`),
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
    const fields = reader.fields(entry.value, `link type ${entry.key}`, ["displayName", "description", "from", "to", "foreignKey", "requirements", "renamedFrom"]);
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
      ...readRenamedFrom(reader, fields, `link type ${entry.key}`),
      ...withExtensions(reader, fields),
    });
  }
  return out;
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

  diagnostics.push(...reader.diagnostics, ...validateOntology(ontology, document, { objectNodes: objects.nodes, exprNodes: reader.exprNodes, exampleIndexes: reader.exampleIndexes, readDiagnostics: reader.diagnostics, fileExists }));
  return { ontology, diagnostics, document, sources: { exprNodes: reader.exprNodes, exampleIndexes: reader.exampleIndexes } };
}
