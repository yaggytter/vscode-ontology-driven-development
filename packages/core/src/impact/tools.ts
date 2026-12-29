import { buildAgentTools, type AgentToolDefinition } from "../export/agentTools";
import { actionCallers, type ObjectOntology } from "../model";

export interface ToolChange {
  name: string;
  /** `reordered`: it says the same in another order, so an exported file is out of date. */
  change: "added" | "removed" | "modified" | "reordered";
  /** Of a modified tool. */
  parts: Array<"description" | "inputSchema" | "annotations">;
  /** Why the tool came or went although its action type is there in both versions. */
  reason?: "callers";
}

const PARTS = ["description", "inputSchema", "annotations"] as const;

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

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
      ...(action.reversedBy ? { reversedBy: [...action.reversedBy].sort(byText) } : {}),
    })),
  };
}

function toolsOf(ontology: ObjectOntology): Map<string, AgentToolDefinition> {
  return new Map(buildAgentTools(ontology).tools.map((tool) => [tool.name, tool]));
}

function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Tools that exist in one version only because `callers` names agents there. */
function callersReason(name: string, other: ObjectOntology): Pick<ToolChange, "reason"> {
  return other.actionTypes.some((a) => a.apiName === name && !actionCallers(a).includes("agent")) ? { reason: "callers" } : {};
}

// Ontology: actionTypes.analyzeImpact (REQ-057)
export function toolChanges(before: ObjectOntology, after: ObjectOntology): { tools: ToolChange[]; /** The same tools come in another order. */ isListReordered: boolean } {
  const [old, current, oldSorted, currentSorted] = [toolsOf(before), toolsOf(after), toolsOf(sorted(before)), toolsOf(sorted(after))];
  const removed = [...old.keys()].filter((name) => !current.has(name)).map((name): ToolChange => ({ name, change: "removed", parts: [], ...callersReason(name, after) }));
  const others = [...current].flatMap(([name, tool]): ToolChange[] => {
    const previous = old.get(name);
    if (!previous) {
      return [{ name, change: "added", parts: [], ...callersReason(name, before) }];
    }
    const parts = PARTS.filter((part) => !isSame(oldSorted.get(name)?.[part], currentSorted.get(name)?.[part]));
    return parts.length > 0 ? [{ name, change: "modified", parts }] : isSame(previous, tool) ? [] : [{ name, change: "reordered", parts: [] }];
  });
  const kept = (from: ReadonlyMap<string, unknown>, other: ReadonlyMap<string, unknown>): string[] => [...from.keys()].filter((name) => other.has(name));
  return { tools: [...removed, ...others], isListReordered: !isSame(kept(old, current), kept(current, old)) };
}
