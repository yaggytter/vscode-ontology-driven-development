import { buildAgentTools, type AgentToolDefinition, type JsonSchema } from "../export/agentTools";
import { actionCallers, type ObjectOntology, type OoAllowedFrom } from "../model";
import type { Renames } from "./renames";

export interface ToolChange {
  /** The API name of the action type. */
  name: string;
  /** `reordered`: it says the same in another order, so an exported file is out of date. */
  change: "added" | "removed" | "modified" | "renamed" | "reordered";
  renamedFrom?: string;
  /** What differs in a modified or renamed tool. */
  parts: Array<"description" | "inputSchema" | "annotations">;
  /** Why the tool came or went although its action type is there in both versions. */
  reason?: "callers";
  /** An agent that calls it as the old definition says can fail (REQ-058). */
  breaks: boolean;
}

const PARTS = ["description", "inputSchema", "annotations"] as const;

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function sortedStates(allowedFrom: readonly OoAllowedFrom[]): OoAllowedFrom[] {
  return allowedFrom.map((a) => ({ ...a, values: [...a.values].sort(byText) })).sort((a, b) => byText(`${a.parameter}.${a.property}`, `${b.parameter}.${b.property}`));
}

/** The ontology with everything in a fixed order whose order says nothing. */
function sorted(ontology: ObjectOntology): ObjectOntology {
  return {
    ...ontology,
    actionTypes: ontology.actionTypes.map((action) => ({
      ...action,
      parameters: [...action.parameters].map((p) => ({ ...p, ...(p.enumValues ? { enumValues: [...p.enumValues].sort(byText) } : {}) })).sort((a, b) => byText(a.id, b.id)),
      validations: [...action.validations].sort((a, b) => byText(a.description, b.description)),
      rules: action.rules.map((rule) => ({ ...rule, set: Object.fromEntries(Object.entries(rule.set).sort(([a], [b]) => byText(a, b))) })),
      sideEffects: [...action.sideEffects].sort(byText),
      ...(action.allowedFrom ? { allowedFrom: sortedStates(action.allowedFrom) } : {}),
      ...(action.reversedBy ? { reversedBy: [...action.reversedBy].sort(byText) } : {}),
    })),
  };
}

/** The tools by the API name of their action type, which is longer than the name of the tool can be. */
function toolsOf(ontology: ObjectOntology): Map<string, AgentToolDefinition> {
  const names = ontology.actionTypes.filter((a) => actionCallers(a).includes("agent")).map((a) => a.apiName);
  return new Map(buildAgentTools(ontology).tools.map((tool, i) => [names[i], tool]));
}

function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Tools that exist in one version only because `callers` names agents there. */
function callersReason(name: string, other: ObjectOntology): Pick<ToolChange, "reason"> {
  return other.actionTypes.some((a) => a.apiName === name && !actionCallers(a).includes("agent")) ? { reason: "callers" } : {};
}

function typeOfSchema({ type, format, items }: JsonSchema): string {
  return JSON.stringify([type, format, items && [items.type, items.format]]);
}

/** Whether a call that fits the old schema can be refused by the new one. */
function breaksCalls(old: JsonSchema, current: JsonSchema): boolean {
  const added = (current.required ?? []).filter((name) => !old.required?.includes(name));
  const isRefused = ([name, before]: [string, JsonSchema]): boolean => {
    const after = current.properties?.[name];
    if (!after || typeOfSchema(before) !== typeOfSchema(after)) {
      return true;
    }
    const [oldValues, newValues] = [before, after].map((schema) => schema.enum ?? schema.items?.enum);
    return newValues !== undefined && (oldValues === undefined || oldValues.some((value) => !newValues.includes(value)));
  };
  return added.length > 0 || Object.entries(old.properties ?? {}).some(isRefused);
}

/** The schema has the type of the key only, not what kind of object it names. */
function takesOtherObjects(name: string, old: ObjectOntology, after: ObjectOntology): boolean {
  const typesIn = (version: ObjectOntology): ReadonlyMap<string, string | undefined> => new Map(version.actionTypes.find((a) => a.apiName === name)?.parameters.map((p) => [p.id, p.objectType]));
  const current = typesIn(after);
  return [...typesIn(old)].some(([id, type]) => type !== undefined && current.get(id) !== undefined && current.get(id) !== type);
}

/** `old` is `before` with the new names. */
// Ontology: actionTypes.analyzeImpact (REQ-057, REQ-058)
export function toolChanges(before: ObjectOntology, old: ObjectOntology, after: ObjectOntology, renames: Renames): { tools: ToolChange[]; /** The same tools come in another order. */ isListReordered: boolean } {
  const renamedFrom = new Map([...renames.elements.actionTypes].map(([from, name]) => [name, from]));
  const newName = (name: string): string => renames.elements.actionTypes.get(name) ?? name;
  /** By the new names, but with the content that agents have. */
  const [written, writtenSorted] = [before, sorted(before)].map((version) => new Map([...toolsOf(version)].map(([name, tool]) => [newName(name), tool])));
  const [current, currentSorted] = [toolsOf(after), toolsOf(sorted(after))];
  const earlier = (name: string): Pick<ToolChange, "renamedFrom"> => (renamedFrom.has(name) ? { renamedFrom: renamedFrom.get(name) } : {});

  const removed = [...written.keys()].filter((name) => !current.has(name)).map((name): ToolChange => ({ name, change: "removed", ...earlier(name), parts: [], ...callersReason(name, after), breaks: true }));
  const others = [...current].flatMap(([name, tool]): ToolChange[] => {
    const previous = written.get(name);
    if (!previous) {
      return [{ name, change: "added", ...earlier(name), parts: [], ...callersReason(name, old), breaks: false }];
    }
    const parts = PARTS.filter((part) => !isSame(writtenSorted.get(name)?.[part], currentSorted.get(name)?.[part]));
    const isRenamed = renamedFrom.has(name);
    if (parts.length === 0 && !isRenamed) {
      return isSame(previous, tool) ? [] : [{ name, change: "reordered", parts: [], breaks: false }];
    }
    const breaks = isRenamed || breaksCalls(previous.inputSchema, tool.inputSchema) || takesOtherObjects(name, old, after);
    return [{ name, change: isRenamed ? "renamed" : "modified", ...earlier(name), parts, breaks }];
  });
  const kept = (from: ReadonlyMap<string, unknown>, other: ReadonlyMap<string, unknown>): string[] => [...from.keys()].filter((name) => other.has(name));
  return { tools: [...removed, ...others], isListReordered: !isSame(kept(written, current), kept(current, written)) };
}
