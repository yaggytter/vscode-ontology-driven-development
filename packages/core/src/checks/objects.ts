import { isSeq, type Document, type Node } from "yaml";
import type { OoDiagnosticCode } from "../diagnosticCodes";
import { MAX_OBJECT_RECORDS } from "../limits";
import { nodeAt, pairAt, resolveNode } from "../locate";
import { foreignKeyEnd, type ObjectOntology, type OoDiagnostic, type OoLinkSide, type OoObjectType, type OoProperty, type OoSeverity, type SourceRange } from "../model";
import { enumOf, listValues, typeHint, typeText, valueFits } from "./values";

/** An example that has a type and a key of its own, so that it can be checked further. */
interface Example {
  type: OoObjectType;
  key: string;
  values: ReadonlyMap<string, unknown>;
  node: Node | undefined;
}

type ReportAt = (node: Node | null | undefined, message: string, code: OoDiagnosticCode, severity: OoSeverity) => void;

interface ExampleContext {
  ontology: ObjectOntology;
  document: Document;
  examples: readonly Example[];
  /** The keys of the examples of each type; no entry for a type without examples. */
  keysByType: ReadonlyMap<string, ReadonlySet<string>>;
  report: ReportAt;
}

function isPresent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

/** The example objects against their types and each other. `nodes` has the source of each, in the same order. */
// Ontology: actionTypes.diagnoseDocument (REQ-002, REQ-072)
export function checkObjects(ontology: ObjectOntology, document: Document, nodes: readonly Node[]): OoDiagnostic[] {
  const diagnostics: OoDiagnostic[] = [];
  const report: ReportAt = (node, message, code, severity) => {
    const range: SourceRange = node?.range ? { start: node.range[0], end: node.range[1] } : { start: 0, end: 0 };
    diagnostics.push({ message, code, severity, range });
  };
  const examples = identifyExamples(ontology, document, nodes, report);
  const keysByType = new Map<string, Set<string>>();
  for (const { type, key } of examples) {
    keysByType.set(type.apiName, (keysByType.get(type.apiName) ?? new Set<string>()).add(key));
  }
  const context: ExampleContext = { ontology, document, examples, keysByType, report };
  const linked = checkLinks(context);
  for (const example of examples) {
    checkFields(context, example, linked);
  }
  return diagnostics;
}

function fieldNode(document: Document, example: Pick<Example, "node">, field: string): Node | null | undefined {
  return resolveNode(document, pairAt(document, example.node ?? null, field)?.value) ?? example.node;
}

/** The name of the type under `objects:`. */
function keyNode(document: Document, typeName: string): Node | undefined {
  return pairAt(document, nodeAt(document, ["objects"]) ?? null, typeName)?.key;
}

/** Reports examples of an unknown type and without a key, and repeated keys; returns the rest. */
function identifyExamples(ontology: ObjectOntology, document: Document, nodes: readonly Node[], report: ReportAt): Example[] {
  const types = new Map(ontology.objectTypes.map((t) => [t.apiName, t]));
  const unknownTypes = new Set<string>();
  const seen = new Set<string>();
  return ontology.objects.flatMap((record, index): Example[] => {
    const node: Node | undefined = nodes[index];
    const type = types.get(record.objectType);
    if (!type) {
      if (!unknownTypes.has(record.objectType)) {
        unknownTypes.add(record.objectType);
        report(keyNode(document, record.objectType) ?? node, `Objects listed for unknown object type "${record.objectType}".`, "reference-unknown", "error");
      }
      return [];
    }
    const key = record.values.get(type.primaryKey);
    if (!isPresent(key)) {
      report(node, `An object of ${type.apiName} is missing its primary key "${type.primaryKey}".`, "object-key-missing", "error");
      return [];
    }
    const example = { type, key: String(key), values: record.values, node };
    const id = JSON.stringify([type.apiName, example.key]);
    if (seen.has(id)) {
      report(fieldNode(document, example, type.primaryKey), `Duplicate primary key ${example.key} for ${type.apiName}.`, "object-key-duplicate", "error");
    }
    seen.add(id);
    return [example];
  });
}

/** One end of a link type, seen from an object of its type. */
interface End {
  id: string;
  side: OoLinkSide;
  other: OoLinkSide;
  otherId: string;
  /** The fields of an example that name objects on the other side. */
  fields: string[];
}

function linkEnds(ontology: ObjectOntology): End[] {
  return ontology.linkTypes.flatMap((link): End[] => {
    const { apiName, from, to, foreignKey } = link;
    const holder = foreignKeyEnd(link);
    const [fromId, toId] = [`${apiName}/from`, `${apiName}/to`];
    return [
      { id: fromId, side: from, other: to, otherId: toId, fields: [from.name, ...(foreignKey && holder === "from" ? [foreignKey.property] : [])] },
      { id: toId, side: to, other: from, otherId: fromId, fields: [to.name, ...(foreignKey && holder === "to" ? [foreignKey.property] : [])] },
    ];
  });
}

/** The objects that each end of each object is linked to, written on either side. */
class Links {
  private readonly targets = new Map<string, Set<string>>();

  add(endId: string, key: string, target: string): void {
    const id = JSON.stringify([endId, key]);
    this.targets.set(id, (this.targets.get(id) ?? new Set<string>()).add(target));
  }

  count(endId: string, key: string): number {
    return this.targets.get(JSON.stringify([endId, key]))?.size ?? 0;
  }
}

/** Whether a property that stores a link has its link written another way. */
type IsLinked = (example: Example, property: OoProperty) => boolean;

function checkLinks({ ontology, document, examples, keysByType, report }: ExampleContext): IsLinked {
  const ends = linkEnds(ontology);
  const links = new Links();
  // Past the limit, a linked example may be among those that were not read.
  const allRead = ontology.objects.length < MAX_OBJECT_RECORDS;
  for (const example of examples) {
    for (const end of ends.filter((e) => e.side.objectType === example.type.apiName)) {
      const known = allRead ? keysByType.get(end.other.objectType) : undefined;
      const missing = new Set<string>();
      for (const field of end.fields) {
        const value = example.values.get(field);
        const property = example.type.properties.find((p) => p.apiName === field);
        // A list in a property for one value is reported as that.
        if (property && Array.isArray(value) && !property.isArray) {
          continue;
        }
        const node = fieldNode(document, example, field);
        const items = Array.isArray(value) ? value : [value];
        items.forEach((item: unknown, index) => {
          // A value of the wrong type is reported as that, not also as a missing object.
          if (!isPresent(item) || (property && !valueFits(property.type, item))) {
            return;
          }
          links.add(end.id, example.key, String(item));
          links.add(end.otherId, String(item), example.key);
          if (known && !known.has(String(item)) && !missing.has(String(item))) {
            missing.add(String(item));
            report(itemNode(document, node, index), `No example of ${end.other.objectType} has the key ${String(item)}.`, "object-link-missing", "info");
          }
        });
      }
    }
  }
  for (const example of examples) {
    for (const end of ends.filter((e) => e.side.objectType === example.type.apiName && e.side.cardinality === "one")) {
      const count = links.count(end.id, example.key);
      if (count > 1) {
        const field = end.fields.find((name) => isPresent(example.values.get(name)));
        report(
          field === undefined ? example.node : fieldNode(document, example, field),
          `${example.type.apiName} ${example.key} has ${count} objects at ${end.side.name}, but ${linkNameOf(end)} allows one.`,
          "object-link-cardinality",
          "info",
        );
      }
    }
  }
  return (example, property) =>
    ends.some((end) => end.side.objectType === example.type.apiName && end.fields.includes(property.apiName) && links.count(end.id, example.key) > 0);
}

function linkNameOf(end: End): string {
  return end.id.slice(0, end.id.indexOf("/"));
}

function itemNode(document: Document, node: Node | null | undefined, index: number): Node | null | undefined {
  return isSeq(node) ? resolveNode(document, node.items[index]) : node;
}

function checkFields({ ontology, document, report }: ExampleContext, example: Example, isLinked: IsLinked): void {
  const { type, values, node } = example;
  const ends = new Set(ontology.linkTypes.flatMap((l) => [l.from, l.to]).filter((side) => side.objectType === type.apiName).map((side) => side.name));
  const properties = new Map(type.properties.map((p) => [p.apiName, p]));
  for (const [field, value] of values) {
    const property = properties.get(field);
    if (property) {
      checkValue(`${type.apiName}.${field}`, property, value, (index) => itemNode(document, fieldNode(document, example, field), index), () => fieldNode(document, example, field), report);
    } else if (!ends.has(field)) {
      report(pairAt(document, node ?? null, field)?.key ?? node, `${type.apiName} has no property or link named "${field}".`, "object-field-unknown", "warning");
    }
  }
  const missing = type.properties.filter((p) => p.required && p.apiName !== type.primaryKey && (values.get(p.apiName) === null || !values.has(p.apiName)) && !isLinked(example, p));
  if (missing.length > 0) {
    report(node, `This ${type.apiName} has no value for what is required: ${missing.map((p) => p.apiName).join(", ")}.`, "object-required-missing", "info");
  }
}

function checkValue(
  name: string,
  property: OoProperty,
  value: unknown,
  itemAt: (index: number) => Node | null | undefined,
  valueAt: () => Node | null | undefined,
  report: ReportAt,
): void {
  if (value === null || value === undefined) {
    return;
  }
  if (Array.isArray(value) !== property.isArray) {
    report(valueAt(), `${name} is ${typeText(property)}, but this is ${Array.isArray(value) ? "a list" : "one value"}.`, "object-value-type", "info");
    return;
  }
  const allowed = enumOf(property);
  (Array.isArray(value) ? value : [value]).forEach((item: unknown, index) => {
    const at = (): Node | null | undefined => (property.isArray ? itemAt(index) : valueAt());
    if (item === null || item === undefined) {
      return;
    }
    if (!valueFits(property.type, item)) {
      report(at(), `${name} is ${typeText(property)}, but ${JSON.stringify(item)} is not ${typeText({ ...property, isArray: false })}.${typeHint(property.type)}`, "object-value-type", "info");
    } else if (allowed && !allowed.includes(String(item))) {
      report(at(), `"${String(item)}" is not a value of ${name}. Use one of: ${listValues(allowed)}.`, "object-enum-value", "info");
    }
  });
}
