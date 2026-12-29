import { OBJECT_ONTOLOGY_FORMAT_VERSION, type ObjectOntology } from "../model";
import { ontologyComments, type CodeFile } from "../trace";
import { affectedActions, type AffectedAction, type ChangedElement } from "./affected";
import { elementTrees, TYPE_SECTIONS } from "./elements";
import { toolChanges, type ToolChange } from "./tools";
import { diffTrees, partText } from "./tree";

/**
 * What a change of the ontology reaches: action types, requirements, code
 * and agent tools (REQ-057). It shows where to look; it does not judge the
 * change. This module does no I/O.
 */

export interface CodeLocation {
  element: string;
  path: string;
  /** 1-based. */
  line: number;
  test: boolean;
}

export interface Impact {
  changed: ChangedElement[];
  affected: AffectedAction[];
  /** IDs, sorted. */
  requirements: string[];
  /** Undefined when no code was given. */
  code?: CodeLocation[];
  /** Affected action types that no comment in the code names. Undefined when no code was given. */
  untraced?: string[];
  tools: ToolChange[];
  isToolListReordered: boolean;
}

const NOTHING: ObjectOntology = { version: OBJECT_ONTOLOGY_FORMAT_VERSION, name: "", namespace: "", objectTypes: [], interfaces: [], linkTypes: [], actionTypes: [], objects: [], requirements: [] };

function changedElements(before: ObjectOntology | undefined, after: ObjectOntology): ChangedElement[] {
  const [old, current] = [before ? elementTrees(before) : new Map<string, never>(), elementTrees(after)];
  const removed = [...old.keys()].filter((element) => !current.has(element)).map((element): ChangedElement => ({ element, change: "removed", parts: [] }));
  const others = [...current].flatMap(([element, tree]): ChangedElement[] => {
    const previous = old.get(element);
    if (previous === undefined) {
      return [{ element, change: "added", parts: [] }];
    }
    const parts = diffTrees(previous, tree).map((part) => ({ ...part, text: partText(part.path) }));
    return parts.length > 0 ? [{ element, change: "modified", parts }] : [];
  });
  return [...removed, ...others];
}

function requirementIds(changed: readonly ChangedElement[], affected: readonly AffectedAction[], versions: readonly ObjectOntology[]): string[] {
  const elements = new Set([...changed, ...affected].map((e) => e.element));
  const ids = versions.flatMap((version) => [
    ...TYPE_SECTIONS.flatMap((section) => version[section].filter((e) => elements.has(`${section}.${e.apiName}`)).flatMap((e) => e.requirements)),
    ...version.actionTypes.filter((a) => elements.has(`actionTypes.${a.apiName}`)).flatMap((a) => a.validations.flatMap((v) => v.requirements)),
    ...version.requirements.map((r) => r.id).filter((id) => elements.has(`requirements.${id}`)),
  ]);
  return [...new Set(ids)].sort();
}

/** Without `previous`, everything is new. */
// Ontology: actionTypes.analyzeImpact (REQ-057)
export function analyzeImpact(previous: ObjectOntology | undefined, after: ObjectOntology, code?: readonly CodeFile[]): Impact {
  const changed = changedElements(previous, after);
  const before = previous ?? NOTHING;
  const affected = affectedActions(before, after, changed);
  const { tools, isListReordered } = toolChanges(before, after);
  const result: Impact = { changed, affected, requirements: requirementIds(changed, affected, [before, after]), tools, isToolListReordered: isListReordered };
  if (!code) {
    return result;
  }
  const elements = [...new Set([...changed, ...affected].map((e) => e.element))];
  const comments = code.flatMap((file) => ontologyComments(file).flatMap((c) => c.elements.map((element): CodeLocation => ({ element, path: file.path, line: c.line, test: file.isTest === true }))));
  const locations = elements.flatMap((element) => comments.filter((c) => c.element === element).sort((a, b) => Number(a.test) - Number(b.test) || (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line)));
  const traced = new Set(locations.map((l) => l.element));
  return { ...result, code: locations, untraced: affected.map((a) => a.element).filter((element) => !traced.has(element)) };
}
