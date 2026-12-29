import {
  actionAffectedTypes,
  actionTypeIri,
  describeAlias,
  describeAllowedFrom,
  describeExampleSetup,
  describeSetValues,
  type ObjectOntology,
  type OoApprover,
  type OoCaller,
  type OoRule,
  typeIri,
} from "@yaggytter/object-ontology-core";

/**
 * What the webview's Actions panel needs to show one action type. Plain
 * data only (it crosses the postMessage boundary), with every reference to
 * an object type already resolved to its diagram node id.
 */
export interface ActionParameterView {
  id: string;
  name: string;
  type: string;
  required: boolean;
  /** The server fills it with the person who acts (REQ-045); absent for an input. */
  isActor?: true;
  description?: string;
  /** The name before it was renamed (REQ-079). */
  renamedFrom?: string;
  objectTypeId?: string;
  objectTypeName?: string;
}

export interface ActionView {
  id: string;
  apiName: string;
  name: string;
  /** The API name before it was renamed (REQ-079). */
  renamedFrom?: string;
  description?: string;
  parameters: ActionParameterView[];
  /** One human-readable line per logic rule, e.g. "modifyObject Order · set: status = served", followed by the rule's description (REQ-008). */
  rules: string[];
  validations: string[];
  sideEffects: string[];
  /** What each example says itself, without the defaults (REQ-077); `rejectedBy` is absent when it is accepted. */
  examples?: { name: string; setup: string; rejectedBy?: string[] }[];
  /** "schedule · Every minute" when the action has a trigger (REQ-007); absent when a user runs it. */
  trigger?: string;
  /** Who may call the action, as the file says (REQ-009); absent when it does not say. */
  callers?: OoCaller[];
  /** Whether the action can be undone, and by which action types (REQ-044); absent when the file does not say. */
  reversible?: { value: boolean; by: string[] };
  /** Whose approval it needs, and what they check (REQ-044). */
  approval?: { by: OoApprover; description: string };
  /** The states in which it can run, such as `booking.status = reserved` (REQ-080). */
  allowedFrom?: string[];
  affectedTypeIds: string[];
  /** The rules and conditions in parts, for the page that people of the business read (REQ-016). */
  effects: { op: OoRule["op"]; target: string; values?: string; description?: string }[];
  conditions: { description: string; expr?: string }[];
  /** "REQ-001 Title" per requirement the action realizes (P1 F1); absent when there are none. */
  requirements?: string[];
}

function describeRule(rule: OoRule): string {
  const target = rule.objectType ?? rule.linkType ?? "";
  const sets = describeSetValues(rule);
  const ends = rule.from || rule.to ? ` (${rule.from ?? "?"} → ${rule.to ?? "?"})` : "";
  const line = `${rule.op} ${target}${describeAlias(rule)}${ends}${sets ? ` · set: ${sets}` : ""}`.trim();
  return rule.description ? `${line} — ${rule.description}` : line;
}

export function buildActionViews(ontology: ObjectOntology): ActionView[] {
  const ns = ontology.namespace;
  const nameOf = (apiName: string): string | undefined => {
    const type = ontology.objectTypes.find((t) => t.apiName === apiName) ?? ontology.interfaces.find((i) => i.apiName === apiName);
    return type ? type.displayName ?? type.apiName : undefined;
  };
  const linkNameOf = (apiName: string | undefined): string | undefined => ontology.linkTypes.find((l) => l.apiName === apiName)?.displayName ?? apiName;
  const language = ontology.exprLanguage === "cel" ? "CEL: " : "";
  const titles = new Map(ontology.requirements.map((r) => [r.id, r.title]));
  const requirementLine = (id: string): string => (titles.get(id) ? `${id} ${titles.get(id)}` : id);
  return ontology.actionTypes.map((action) => ({
    id: actionTypeIri(ns, action.apiName),
    apiName: action.apiName,
    name: action.displayName ?? action.apiName,
    ...(action.renamedFrom === undefined ? {} : { renamedFrom: action.renamedFrom }),
    description: action.description,
    parameters: action.parameters.map((p) => ({
      id: p.id,
      name: p.displayName ?? p.id,
      type: `${p.type === "objectRef" ? p.objectType ?? "objectRef" : p.type}${p.isArray ? "[]" : ""}`,
      required: p.required,
      ...(p.from === "actor" ? { isActor: true as const } : {}),
      ...(p.renamedFrom === undefined ? {} : { renamedFrom: p.renamedFrom }),
      description: p.description,
      objectTypeId: p.objectType && nameOf(p.objectType) ? typeIri(ns, p.objectType) : undefined,
      objectTypeName: p.objectType ? nameOf(p.objectType) : undefined,
    })),
    rules: action.rules.map(describeRule),
    validations: action.validations.map(
      (v) => `${v.id ? `[${v.id}] ` : ""}${v.expr ? `${v.description} (${language}${v.expr})` : v.description}${v.requirements.length ? ` [${v.requirements.join(", ")}]` : ""}`,
    ),
    sideEffects: action.sideEffects,
    ...(action.examples?.length
      ? {
          examples: action.examples.map((example) => ({
            name: example.name,
            setup: describeExampleSetup(ontology, action, example),
            ...(example.expect?.outcome === "rejected" ? { rejectedBy: example.expect.rejectedBy } : {}),
          })),
        }
      : {}),
    ...(action.trigger ? { trigger: `${action.trigger.kind} · ${action.trigger.description}` } : {}),
    ...(action.callers ? { callers: action.callers } : {}),
    ...(action.reversible !== undefined ? { reversible: { value: action.reversible, by: action.reversedBy ?? [] } } : {}),
    ...(action.approval ? { approval: { by: action.approval.by, description: action.approval.description } } : {}),
    ...(action.allowedFrom ? { allowedFrom: describeAllowedFrom(action) } : {}),
    effects: action.rules.map((rule) => {
      const values = describeSetValues(rule);
      return {
        op: rule.op,
        target: (rule.objectType && nameOf(rule.objectType)) ?? linkNameOf(rule.linkType) ?? "",
        ...(values ? { values } : {}),
        ...(rule.description ? { description: rule.description } : {}),
      };
    }),
    conditions: action.validations.map(({ description, expr }) => ({ description, ...(expr ? { expr } : {}) })),
    affectedTypeIds: actionAffectedTypes(ontology, action).map((name) => typeIri(ns, name)),
    ...(action.requirements.length ? { requirements: action.requirements.map(requirementLine) } : {}),
  }));
}
