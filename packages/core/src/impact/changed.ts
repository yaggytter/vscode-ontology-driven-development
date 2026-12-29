import type { ObjectOntology } from "../model";
import { elementTrees, TYPE_SECTIONS } from "./elements";
import type { Renames } from "./renames";
import { diffTrees, looksRenamed, partText, type PartChange } from "./tree";

/** What differs between two versions, and which of it breaks existing data (REQ-057, REQ-058). */

/** Who fails after the change, if there are any: data that exists, or agents that use the old tool definitions. */
export type Breaks = "data" | "tools";

export interface ChangedElement {
  /** `objectTypes.Room`, `requirements.REQ-001`, `objects.Room` or `ontology`. */
  element: string;
  change: "added" | "removed" | "modified";
  /** The name in the old version, when `renamedFrom` gives it. */
  renamedFrom?: string;
  /** The name of an element that is gone and had the same content; the file does not say that it was renamed. */
  looksRenamedFrom?: string;
  /** What differs in a modified element; `text` is the path as `validations.capacity.expr`. */
  parts: Array<PartChange & { text: string }>;
  breaks: Breaks[];
  /** Nothing breaks, but the action does something else. */
  isBehavior: boolean;
}

/** `old` has the new names already. */
export function changedElements(old: ObjectOntology | undefined, after: ObjectOntology, renames: Renames): ChangedElement[] {
  const [previous, current] = [old ? elementTrees(old) : new Map<string, never>(), elementTrees(after)];
  const earlierNames = renamedElements(renames);
  const gone = [...previous.keys()].filter((element) => !current.has(element));
  const looks = new Map(
    TYPE_SECTIONS.flatMap((section) => {
      const inSection = (elements: Iterable<string>): string[] => [...elements].filter((e) => e.startsWith(`${section}.`));
      return [...looksRenamed(inSection(gone), inSection(current.keys()).filter((e) => !previous.has(e)), previous, current)];
    }),
  );
  const change = (element: string, kind: ChangedElement["change"], parts: ChangedElement["parts"] = []): ChangedElement => {
    const renamedFrom = earlierNames.get(element);
    const lookalike = looks.get(element);
    const changed = { element, change: kind, ...(renamedFrom === undefined ? {} : { renamedFrom }), ...(lookalike === undefined ? {} : { looksRenamedFrom: nameOf(lookalike) }), parts };
    return { ...changed, breaks: breaksData(changed, after) ? ["data"] : [], isBehavior: isBehavior(changed) };
  };
  const others = [...current].flatMap(([element, tree]): ChangedElement[] => {
    const before = previous.get(element);
    if (before === undefined) {
      return [change(element, "added")];
    }
    const parts = [...renamedParts(element, earlierNames.get(element), renames), ...diffTrees(before, tree)].map((part) => ({ ...part, text: partText(part.path) }));
    return parts.length > 0 || earlierNames.has(element) ? [change(element, "modified", parts)] : [];
  });
  return [...gone.map((element) => change(element, "removed")), ...others];
}

function nameOf(element: string): string {
  return element.slice(element.indexOf(".") + 1);
}

/** The old name by the new path. */
function renamedElements({ elements }: Renames): Map<string, string> {
  return new Map(TYPE_SECTIONS.flatMap((section) => [...elements[section]].map(([old, name]) => [`${section}.${name}`, old] as const)));
}

function renamedParts(element: string, renamedFrom: string | undefined, { properties, parameters }: Renames): PartChange[] {
  const isAction = element.startsWith("actionTypes.");
  if (!isAction && !/^(?:objectTypes|interfaces)\./.test(element)) {
    return [];
  }
  const names = (isAction ? parameters : properties).get(renamedFrom ?? nameOf(element)) ?? new Map<string, string>();
  return [...names].map(([old, name]) => ({ path: [isAction ? "parameters" : "properties", name], change: "renamed", values: { old, new: name } }));
}

type Difference = Pick<ChangedElement, "element" | "change" | "renamedFrom" | "parts">;

function breaksData({ element, change, renamedFrom, parts }: Difference, after: ObjectOntology): boolean {
  const isType = element.startsWith("objectTypes.");
  if (!isType && !element.startsWith("linkTypes.")) {
    return false;
  }
  const type = isType ? after.objectTypes.find((t) => t.apiName === nameOf(element)) : undefined;
  const isRequired = (name: string): boolean => type?.properties.some((p) => p.apiName === name && p.required) ?? false;
  return change === "removed" || renamedFrom !== undefined || parts.some((part) => (isType ? partOfTypeBreaksData(part, isRequired) : partOfLinkBreaksData(part)));
}

function partOfTypeBreaksData({ path, change, values, items }: PartChange, isRequired: (name: string) => boolean): boolean {
  const [part, property, field] = path;
  if (part !== "properties") {
    return part === "primaryKey";
  }
  switch (field) {
    case undefined:
      return change === "removed" || change === "renamed" || isRequired(property);
    case "type":
      return true;
    case "enum":
      return change === "added" || (items?.removed.length ?? 0) > 0;
    case "required":
      return values?.new === true;
    default:
      return false;
  }
}

function partOfLinkBreaksData({ path: [, field], values }: PartChange): boolean {
  return field === "objectType" || (field === "cardinality" && values?.new === "one");
}

const BEHAVIOR_PARTS = new Set(["rules", "validations", "sideEffects", "approval", "trigger", "allowedFrom"]);
/** What a validation says about itself, not about when it rejects. */
const NAMES_OF_VALIDATION = new Set(["id", "requirements"]);

function isBehavior({ element, parts }: Difference): boolean {
  return element.startsWith("actionTypes.") && parts.some(({ path: [part, , field] }) => BEHAVIOR_PARTS.has(part) && !(part === "validations" && NAMES_OF_VALIDATION.has(field)));
}
