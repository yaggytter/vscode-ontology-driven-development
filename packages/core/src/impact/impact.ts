import { OBJECT_ONTOLOGY_FORMAT_VERSION, type ObjectOntology } from "../model";
import { ontologyComments, type CodeFile } from "../trace";
import { affectedActions, type AffectedAction } from "./affected";
import { changedElements, type ChangedElement } from "./changed";
import { TYPE_SECTIONS } from "./elements";
import { findRenames, withNewNames } from "./renames";
import { toolChanges, type ToolChange } from "./tools";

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
  /** How many elements break existing data, and how many tools break the agents that use their old definitions (REQ-058). */
  breaking: { data: number; tools: number };
}

const NOTHING: ObjectOntology = { version: OBJECT_ONTOLOGY_FORMAT_VERSION, name: "", namespace: "", objectTypes: [], interfaces: [], linkTypes: [], actionTypes: [], objects: [], requirements: [] };

function requirementIds(changed: readonly ChangedElement[], affected: readonly AffectedAction[], versions: readonly ObjectOntology[]): string[] {
  const elements = new Set([...changed, ...affected].map((e) => e.element));
  const ids = versions.flatMap((version) => [
    ...TYPE_SECTIONS.flatMap((section) => version[section].filter((e) => elements.has(`${section}.${e.apiName}`)).flatMap((e) => e.requirements)),
    ...version.actionTypes.filter((a) => elements.has(`actionTypes.${a.apiName}`)).flatMap((a) => a.validations.flatMap((v) => v.requirements)),
    ...version.requirements.map((r) => r.id).filter((id) => elements.has(`requirements.${id}`)),
  ]);
  return [...new Set(ids)].sort();
}

/** Comments in the code can still have the earlier name. */
function namesOf({ element, renamedFrom }: ChangedElement): string[] {
  return renamedFrom === undefined ? [element] : [element, `${element.slice(0, element.indexOf("."))}.${renamedFrom}`];
}

/** Without `previous`, everything is new. */
// Ontology: actionTypes.analyzeImpact (REQ-057, REQ-058)
export function analyzeImpact(previous: ObjectOntology | undefined, after: ObjectOntology, code?: readonly CodeFile[]): Impact {
  const before = previous ?? NOTHING;
  const renames = findRenames(before, after);
  const old = withNewNames(before, renames);
  const { tools, isListReordered } = toolChanges(before, old, after, renames);
  const brokenTools = new Set(tools.filter((t) => t.breaks).map((t) => `actionTypes.${t.name}`));
  const changed = changedElements(previous && old, after, renames).map((c): ChangedElement => (brokenTools.has(c.element) ? { ...c, breaks: [...c.breaks, "tools"] } : c));
  const affected = affectedActions(before, old, after, renames, changed);
  const breaking = { data: changed.filter((c) => c.breaks.includes("data")).length, tools: brokenTools.size };
  const result: Impact = { changed, affected, requirements: requirementIds(changed, affected, [old, after]), tools, isToolListReordered: isListReordered, breaking };
  if (!code) {
    return result;
  }
  const elements = [...new Set([...changed.flatMap(namesOf), ...affected.map((e) => e.element)])];
  const comments = code.flatMap((file) => ontologyComments(file).flatMap((c) => c.elements.map((element): CodeLocation => ({ element, path: file.path, line: c.line, test: file.isTest === true }))));
  const locations = elements.flatMap((element) => comments.filter((c) => c.element === element).sort((a, b) => Number(a.test) - Number(b.test) || (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line)));
  const traced = new Set(locations.map((l) => l.element));
  return { ...result, code: locations, untraced: affected.map((a) => a.element).filter((element) => !traced.has(element)) };
}
