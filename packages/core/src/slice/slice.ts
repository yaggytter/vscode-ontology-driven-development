import { Document, isMap, isScalar, isSeq, visit, type Node, type Pair, type YAMLMap } from "yaml";
import { suggestion } from "../checks/suggestion";
import type { ObjectOntology } from "../model";
import type { ParsedObjectOntology } from "../parse";
import { sliceScope, writableEnds, type SliceScope, type SliceSection, type SliceStart } from "./scope";

/**
 * `oont slice`: the part of an ontology that belongs to some elements, as an
 * ontology of its own. It is for reading; the source stays the only place to
 * edit. This module does no I/O.
 */

export interface SliceRequest {
  /** Shown in the comment at the top. */
  sourceName: string;
  /** API names, or `<section>.<apiName>`. */
  names: readonly string[];
  /** Everything that names one of these is a start. */
  requirements: readonly string[];
  /** Whether to include example objects, and the examples that use them. */
  includeObjects: boolean;
  /** Lines for the comment at the top, after the first. */
  remarks?: readonly string[];
}

export type SliceResult = { ok: true; text: string; /** What the reader must know: where it comes from, and what is not there. */ notes: string[] } | { ok: false; problem: string };

const SECTIONS: readonly SliceSection[] = ["objectTypes", "interfaces", "linkTypes", "actionTypes"];
const FILE_FIELDS = new Set(["objectOntology", "name", "namespace", "exprLanguage"]);
const PARTIAL_FIELDS = new Set(["displayName", "primaryKey", "properties"]);
const EXAMPLE_FIELDS = new Set(["exampleDefaults", "examples"]);

const labelOf = ({ section, apiName }: SliceStart): string => `${section}.${apiName}`;

function elementsOf(ontology: ObjectOntology): Array<SliceStart & { requirements: string[] }> {
  return SECTIONS.flatMap((section) =>
    ontology[section].map((element) => ({
      section,
      apiName: element.apiName,
      requirements: [...element.requirements, ...("validations" in element ? element.validations.flatMap((v) => v.requirements) : [])],
    })),
  );
}

/** The elements to start from, in the order of the file, or what is wrong with the request. */
function findStarts(ontology: ObjectOntology, { names, requirements }: SliceRequest): SliceStart[] | string {
  if (names.length + requirements.length === 0) {
    return "A slice needs the name of an element or a requirement.";
  }
  const elements = elementsOf(ontology);
  for (const name of names) {
    const found = elements.filter((e) => e.apiName === name || labelOf(e) === name);
    if (found.length === 0) {
      return `The ontology has no element "${name}".${suggestion(name, elements.flatMap((e) => (name.includes(".") ? [labelOf(e)] : [e.apiName])))}`;
    }
    if (found.length > 1) {
      return `"${name}" is the name of ${found.length} elements. Write ${found.map(labelOf).join(" or ")}.`;
    }
  }
  for (const id of requirements) {
    if (!ontology.requirements.some((r) => r.id === id)) {
      return `The ontology has no requirement "${id}".${suggestion(id, ontology.requirements.map((r) => r.id))}`;
    }
    if (!elements.some((e) => e.requirements.includes(id))) {
      return `No element names requirement ${id}.`;
    }
  }
  return elements.filter((e) => names.includes(e.apiName) || names.includes(labelOf(e)) || e.requirements.some((id) => requirements.includes(id)));
}

const keyOf = (pair: Pair): string => (isScalar(pair.key) ? String(pair.key.value) : String(pair.key));

/** Removes entries of a map of our own copy. A comment above the first entry belongs to the map in the library, so it goes with that entry. */
function filterMap(node: unknown, isKept: (key: string, pair: Pair) => boolean): void {
  if (!isMap(node) || node.items.length === 0) {
    return;
  }
  const [first] = node.items;
  const last = node.items[node.items.length - 1];
  node.items = node.items.filter((pair) => isKept(keyOf(pair), pair));
  if (node.items[0] !== first) {
    node.commentBefore = undefined;
    const top: unknown = node.items[0]?.key;
    if (isScalar(top)) {
      top.spaceBefore = false;
    }
  }
  if (node.items[node.items.length - 1] !== last) {
    node.comment = undefined;
  }
}

const valueAt = (node: unknown, key: string): unknown => (isMap(node) ? node.get(key, true) : undefined);

class AliasLoop extends Error {}

/** The aliases are resolved where they are written: an anchor name can come again, and a copied alias is nowhere in the document. */
function withoutAliases<T extends Node | Document>(original: T, document: Document, within: readonly unknown[] = []): T {
  if (within.includes(original)) {
    throw new AliasLoop();
  }
  const targets: Array<Node | undefined> = [];
  visit(original, { Alias: (_, alias) => void targets.push(alias.resolve(document) as Node | undefined) });
  const copy = original.clone() as T;
  visit(copy, {
    Alias: () => {
      const target = targets.shift();
      return target && withoutAliases(target, document, [...within, original]);
    },
  });
  return copy;
}

/** A copy to cut from: in block style, and without aliases, whose anchors may be cut away. */
function copyOf({ document }: ParsedObjectOntology): Document | undefined {
  let copy: Document;
  try {
    copy = withoutAliases(document as Document, document as Document);
  } catch (error) {
    if (error instanceof AliasLoop) {
      return undefined;
    }
    throw error;
  }
  visit(copy, {
    Node: (_, node) => {
      if ("anchor" in node) {
        node.anchor = undefined;
      }
    },
  });
  const isJson = isMap(copy.contents) && copy.contents.flow === true;
  return isJson ? new Document(copy.toJS()) : copy;
}

/** Cuts the values of link ends whose other side is not there, and returns the ends as `Booking.room`. */
function cutRecords(node: unknown, ontology: ObjectOntology, scope: SliceScope): string[] {
  filterMap(node, (type) => scope.whole.has(type));
  const lost = new Set<string>();
  for (const pair of isMap(node) ? node.items : []) {
    const ends = writableEnds(ontology, scope, keyOf(pair));
    const properties = new Set(ontology.objectTypes.find((t) => t.apiName === keyOf(pair))?.properties.map((p) => p.apiName));
    if (isSeq(pair.value)) {
      const isKept = (key: string): boolean => properties.has(key) || !ends.all.has(key) || ends.kept.has(key);
      for (const record of pair.value.items) {
        (isMap(record) ? record.items.map(keyOf) : []).filter((key) => !isKept(key)).forEach((key) => lost.add(`${keyOf(pair)}.${key}`));
        filterMap(record, isKept);
      }
    }
  }
  return [...lost];
}

function cutAction(name: string, node: unknown, ontology: ObjectOntology, scope: SliceScope): string[] {
  const hasExamples = scope.withExamples.has(name);
  const undo = ontology.actionTypes.find((a) => a.apiName === name)?.reversedBy ?? [];
  const lostUndo = undo.filter((other) => !scope.actions.has(other));
  const lostExamples = !hasExamples && [...EXAMPLE_FIELDS].some((field) => valueAt(node, field) !== undefined);
  filterMap(node, (key) => (hasExamples || !EXAMPLE_FIELDS.has(key)) && !(key === "reversedBy" && lostUndo.length === undo.length));
  const reversedBy = valueAt(node, "reversedBy");
  if (isSeq(reversedBy)) {
    reversedBy.items = reversedBy.items.filter((item) => !lostUndo.includes(String(isScalar(item) ? item.value : item)));
  }
  const examples = valueAt(node, "examples");
  const lostEnds = new Set([valueAt(node, "exampleDefaults"), ...(isSeq(examples) ? examples.items : [])].flatMap((setup) => cutRecords(valueAt(setup, "given"), ontology, scope)));
  return [...(lostUndo.length > 0 ? [`${lostUndo.join(", ")} in reversedBy of ${name}`] : []), ...(lostExamples ? [`the examples of ${name}`] : []), ...(lostEnds.size > 0 ? [`${[...lostEnds].join(", ")} in the examples of ${name}`] : [])];
}

function cutTypes(node: unknown, scope: SliceScope): void {
  filterMap(node, (name) => scope.whole.has(name) || scope.partial.has(name));
  for (const pair of isMap(node) ? node.items : []) {
    const properties = scope.partial.get(keyOf(pair));
    if (properties) {
      filterMap(pair.value, (field) => PARTIAL_FIELDS.has(field));
      filterMap(valueAt(pair.value, "properties"), (property) => properties.has(property));
    }
  }
}

function requirementsIn(ontology: ObjectOntology, scope: SliceScope): ReadonlySet<string> {
  const isThere: Record<SliceSection, ReadonlySet<string>> = { objectTypes: scope.whole, interfaces: scope.whole, linkTypes: scope.links, actionTypes: scope.actions };
  return new Set(elementsOf(ontology).filter((e) => isThere[e.section].has(e.apiName)).flatMap((e) => e.requirements));
}

// Ontology: actionTypes.sliceOntology (REQ-059)
export function sliceOntology(source: ParsedObjectOntology, request: SliceRequest): SliceResult {
  const { ontology, diagnostics } = source;
  if (!ontology || diagnostics.some((d) => d.severity === "error")) {
    return { ok: false, problem: "The file has errors." };
  }
  const starts = findStarts(ontology, request);
  if (typeof starts === "string") {
    return { ok: false, problem: starts };
  }
  const scope = sliceScope(ontology, starts, request.includeObjects);
  const document = copyOf(source);
  if (!document) {
    return { ok: false, problem: "An alias in the file contains itself, so there is no slice." };
  }
  const root = document.contents as YAMLMap;

  cutTypes(root.get("objectTypes", true), scope);
  filterMap(root.get("interfaces", true), (name) => scope.whole.has(name));
  filterMap(root.get("linkTypes", true), (name) => scope.links.has(name));
  const actions = root.get("actionTypes", true);
  filterMap(actions, (name) => scope.actions.has(name));
  const leftOut = isMap(actions) ? actions.items.flatMap((pair) => cutAction(keyOf(pair), pair.value, ontology, scope)) : [];
  const requirements = requirementsIn(ontology, scope);
  filterMap(root.get("requirements", true), (id) => requirements.has(id));
  const lostEnds = request.includeObjects ? cutRecords(root.get("objects", true), ontology, scope) : [];
  if (lostEnds.length > 0) {
    leftOut.push(`${lostEnds.join(", ")} in the example objects`);
  }
  const isFilled = (value: unknown): boolean => isMap(value) && value.items.length > 0;
  const isSection = (key: string): boolean => [...SECTIONS, "requirements", ...(request.includeObjects ? ["objects"] : [])].includes(key);
  filterMap(root, (key, pair) => FILE_FIELDS.has(key) || (isSection(key) && isFilled(pair.value)));

  const chosen = [...starts.filter((s) => request.names.includes(s.apiName) || request.names.includes(labelOf(s))).map(labelOf), ...ontology.requirements.map((r) => r.id).filter((id) => request.requirements.includes(id))];
  const notes = [
    `Slice of ${request.sourceName}: ${chosen.join(", ")}. Do not edit; edit the source.`,
    ...(request.remarks ?? []),
    ...(scope.partial.size > 0 ? [`Only in part: ${[...scope.partial.keys()].join(", ")}.`] : []),
    ...(leftOut.length > 0 ? [`Left out: ${leftOut.join("; ")}.`] : []),
  ];
  document.commentBefore = null;
  document.comment = null;
  root.commentBefore = null;
  const [first] = root.items;
  if (first && isScalar(first.key)) {
    first.key.commentBefore = undefined;
    first.key.spaceBefore = false;
  }
  return { ok: true, text: `${notes.map((line) => `# ${line}\n`).join("")}${document.toString({ lineWidth: 0 })}`, notes };
}
