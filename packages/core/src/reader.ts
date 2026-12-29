import { isAlias, isMap, isScalar, isSeq, type Document, type Node, type YAMLMap } from "yaml";
import type { OoDiagnosticCode } from "./diagnosticCodes";
import { isValidApiName } from "./iris";
import type { OoDiagnostic, OoExample, OoSeverity, OoValidation, SourceRange } from "./model";

/** Reads the YAML tree into plain values, and reports what does not have the right shape. */

/**
 * Bounds on untrusted input. YAML aliases let a few hundred bytes describe an
 * exponentially large tree ("billion laughs"); the yaml library's own alias
 * cap only guards `toJS()`, which this reader deliberately does not use, so
 * the walk counts the nodes it visits itself. Files beyond the size cap are
 * not hand-written ontologies and are reported instead of parsed.
 */
export const MAX_DOCUMENT_LENGTH = 5_000_000;
export const MAX_NODE_VISITS = 2_000_000;

export class ParseBudgetExceeded extends Error {}

export type Entry = { key: string; keyNode: Node; value: Node | null };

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
export interface RequirementSite {
  id: string;
  node: Node;
}

export class Reader {
  readonly diagnostics: OoDiagnostic[] = [];
  /** Every valid requirement reference, in reading order (for the registry checks). */
  readonly requirementSites: RequirementSite[] = [];
  /** The node of each expression, to point into it. */
  readonly exprNodes = new Map<OoValidation, Node>();
  /** The place of each example in its list, which may also have items that could not be read. */
  readonly exampleIndexes = new Map<OoExample, number>();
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

/** Spread into a model element: adds `renamedFrom` only when the file says so. */
// Ontology: actionTypes.diagnoseDocument (REQ-079)
export function readRenamedFrom(reader: Reader, fields: ReadonlyMap<string, Entry>, what: string): { renamedFrom?: string } {
  const entry = fields.get("renamedFrom");
  const name = isEmpty(entry) ? undefined : reader.string(entry, `renamedFrom of ${what}`);
  if (name === undefined) {
    return {};
  }
  if (!isValidApiName(name)) {
    reader.report(entry?.value, `renamedFrom of ${what} must be the earlier API name, not "${name}".`, "renamed-from-invalid");
    return {};
  }
  return { renamedFrom: name };
}

/** Spread into a model element: adds `extensions` only when the mapping has `x-` fields. */
export function withExtensions(reader: Reader, fields: ReadonlyMap<string, Entry>): { extensions?: Record<string, unknown> } {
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
export function parseTypeName(raw: string): { base: string; isArray: boolean } {
  const match = /^\s*([A-Za-z]+)\s*(\[\s*\])?\s*$/.exec(raw);
  if (!match) {
    return { base: raw, isArray: false };
  }
  return { base: match[1], isArray: match[2] !== undefined };
}

export function invalidRequirementIdMessage(id: string): string {
  return `Invalid requirement ID "${id}". Use letters, digits, "_", "-" or ".", starting with a letter.`;
}

/** A field that is not there has another fix than one with a wrong value. */
export function missingOr(entry: Entry | undefined, code: OoDiagnosticCode): OoDiagnosticCode {
  return isEmpty(entry) ? "field-missing" : code;
}

/** True for a missing field and for one with no value (`trigger:` or `trigger: ~`). */
export function isEmpty(entry: Entry | undefined): boolean {
  return !entry || entry.value === null || (isScalar(entry.value) && entry.value.value === null);
}
