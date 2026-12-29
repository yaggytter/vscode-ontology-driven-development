import type { OoDiagnosticCode } from "./diagnosticCodes";
/**
 * Domain model for "Object Ontology" documents (`*.oont.yaml` / `*.oont.json`):
 * an object-centric ontology in the style popularized by operational
 * platforms such as Palantir Foundry — object types with typed properties,
 * link types between them, interfaces that object types implement, and
 * action types that describe the changes users (or AI agents) may make.
 *
 * Unlike the RDF side of the extension, identity here is closed-world and
 * key-based: an object type is identified by its API name, an object by its
 * primary-key value. IRIs are minted deterministically from those names (see
 * ./iris.ts) only so the shared diagram/query machinery has stable ids.
 */

export const OBJECT_ONTOLOGY_FORMAT_VERSION = 1;

export const PROPERTY_TYPES = [
  "string",
  "integer",
  "decimal",
  "double",
  "boolean",
  "date",
  "timestamp",
  "geopoint",
] as const;
export type OoPropertyType = (typeof PROPERTY_TYPES)[number];

export type OoParameterType = OoPropertyType | "objectRef";
export const PARAMETER_TYPES: readonly OoParameterType[] = [...PROPERTY_TYPES, "objectRef"];

export const RULE_OPS = ["createObject", "modifyObject", "deleteObject", "createLink", "deleteLink"] as const;
export type OoRuleOp = (typeof RULE_OPS)[number];

export type OoCardinality = "one" | "many";

/** Offsets into the source text, `end` exclusive. */
export interface SourceRange {
  start: number;
  end: number;
}

export interface OoProperty {
  apiName: string;
  /** The name before the last renaming (REQ-079). */
  renamedFrom?: string;
  type: OoPropertyType;
  isArray: boolean;
  displayName?: string;
  description?: string;
  unit?: string;
  enumValues?: string[];
  required: boolean;
  /** The system makes the value when the object is created (REQ-070). Absent when the file does not say so. */
  generated?: true;
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
}

export interface OoObjectType {
  apiName: string;
  /** The name before the last renaming (REQ-079). */
  renamedFrom?: string;
  displayName?: string;
  pluralDisplayName?: string;
  description?: string;
  primaryKey: string;
  titleProperty?: string;
  icon?: string;
  color?: string;
  implements: string[];
  properties: OoProperty[];
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
  /** Requirement IDs this element realizes (P1 F1); empty when none are written. */
  requirements: string[];
}

export interface OoInterface {
  apiName: string;
  /** The name before the last renaming (REQ-079). */
  renamedFrom?: string;
  displayName?: string;
  description?: string;
  extends: string[];
  properties: OoProperty[];
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
  /** Requirement IDs this element realizes (P1 F1); empty when none are written. */
  requirements: string[];
}

export interface OoLinkSide {
  objectType: string;
  /** How this side's object type refers to the *other* side, e.g. `Shipment.vehicle`. */
  name: string;
  displayName?: string;
  /** How many objects of the other side one object of this side links to. */
  cardinality: OoCardinality;
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
}

export interface OoLinkType {
  apiName: string;
  /** The name before the last renaming (REQ-079). */
  renamedFrom?: string;
  displayName?: string;
  description?: string;
  from: OoLinkSide;
  to: OoLinkSide;
  /** `Type.property` holding the other side's primary key, when the link is foreign-key backed. */
  foreignKey?: { objectType: string; property: string };
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
  /** Requirement IDs this element realizes (P1 F1); empty when none are written. */
  requirements: string[];
}

export interface OoParameter {
  id: string;
  /** The name before the last renaming (REQ-079). */
  renamedFrom?: string;
  type: OoParameterType;
  isArray: boolean;
  objectType?: string;
  /** The server fills it with the person who acts; callers cannot give it (REQ-045). Always `required`. */
  from?: "actor";
  required: boolean;
  displayName?: string;
  description?: string;
  enumValues?: string[];
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
}

export interface OoRule {
  op: OoRuleOp;
  objectType?: string;
  linkType?: string;
  /** The name later rules use for the object a createObject rule creates (REQ-070). */
  as?: string;
  /** Parameter id naming the object a modify/delete rule acts on. */
  object?: string;
  /** Parameter ids naming the two ends of a createLink/deleteLink rule. */
  from?: string;
  to?: string;
  /** Property API name -> value expression (`$param` or a literal), kept as text. */
  set: Record<string, string>;
  /** What op and set cannot say, in plain language: a condition, a computed value, an upsert, a cascade (REQ-008). */
  description?: string;
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
}

export interface OoValidation {
  /** Names the validation inside its action type, as in `reserveRoom/capacity` (REQ-076). */
  id?: string;
  description: string;
  expr?: string;
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
  /** Requirement IDs this element realizes (P1 F1); empty when none are written. */
  requirements: string[];
}

export const TRIGGER_KINDS = ["event", "schedule"] as const;
export type OoTriggerKind = (typeof TRIGGER_KINDS)[number];

/** What runs an action type when no user does (REQ-007). */
export interface OoTrigger {
  kind: OoTriggerKind;
  /** One line: when it runs. */
  description: string;
  extensions?: Record<string, unknown>;
}

export const APPROVERS = ["requester", "reviewer"] as const;
/** The person who asked for the action, or someone else. */
export type OoApprover = (typeof APPROVERS)[number];

/** An approval that an action type needs before it runs (REQ-044). */
export interface OoApproval {
  by: OoApprover;
  /** One line: what the approver checks. */
  description: string;
  extensions?: Record<string, unknown>;
}

export const CALLERS = ["user", "agent", "system"] as const;
/** Who may call an action type (REQ-009): a person, an AI agent through a tool, or the system itself. */
export type OoCaller = (typeof CALLERS)[number];
const DEFAULT_CALLERS: readonly OoCaller[] = ["user", "agent"];

/** What an example of an action type starts from (REQ-077). Values are as written; `null` takes one away. */
export interface OoExampleSetup {
  /** Parameter id -> value; an object is written as its primary key. */
  input: ReadonlyMap<string, unknown>;
  /** The primary key of the person who acts. */
  actor?: unknown;
  /** The time when the action runs. */
  now?: unknown;
  /** Objects put on top of `objects:`, by primary key. */
  given?: OoObjectRecord[];
  extensions?: Record<string, unknown>;
}

/** `rejectedBy` has the ids of the validations that are false. */
export type OoExpectation = { outcome: "accepted" } | { outcome: "rejected"; rejectedBy: string[] };

export interface OoExample extends OoExampleSetup {
  name: string;
  /** Absent only when it could not be read, which is an error. */
  expect?: OoExpectation;
}

/** States of one object in which an action can run (REQ-080). */
export interface OoAllowedFrom {
  /** The id of a parameter with one object. */
  parameter: string;
  /** A property of its type that has an enum. */
  property: string;
  values: string[];
}

export interface OoActionType {
  apiName: string;
  /** The name before the last renaming (REQ-079). */
  renamedFrom?: string;
  displayName?: string;
  description?: string;
  parameters: OoParameter[];
  rules: OoRule[];
  validations: OoValidation[];
  sideEffects: string[];
  /** Absent when a user (or an agent) runs the action. */
  trigger?: OoTrigger;
  /** As written; absent when the file does not say. Read it with `actionCallers`. */
  callers?: OoCaller[];
  /** Whether an action type can undo it (REQ-044). Absent when the file does not say, which is not the same as true. */
  reversible?: boolean;
  /** API names of the action types that undo it. */
  reversedBy?: string[];
  approval?: OoApproval;
  /** Each of them must hold. It declares what the validations enforce; absent when the file does not say. */
  allowedFrom?: OoAllowedFrom[];
  /** What every example starts from. */
  exampleDefaults?: OoExampleSetup;
  examples?: OoExample[];
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
  /** Requirement IDs this element realizes (P1 F1); empty when none are written. */
  requirements: string[];
}

export interface OoObjectRecord {
  objectType: string;
  /** Raw field values keyed by property API name or link-side name. */
  values: ReadonlyMap<string, unknown>;
}

/** An entry of the top-level requirements registry (P1 F1). */
export interface OoRequirement {
  id: string;
  title: string;
  description?: string;
  /** Where the requirement text lives: a URL or a path relative to the ontology file. */
  source?: string;
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
}

export const EXPR_LANGUAGES = ["cel"] as const;
export type OoExprLanguage = (typeof EXPR_LANGUAGES)[number];

export interface ObjectOntology {
  version: number;
  name: string;
  description?: string;
  namespace: string;
  /** The language of the `expr` of every validation. Absent when the file does not say; then nothing reads them. */
  exprLanguage?: OoExprLanguage;
  objectTypes: OoObjectType[];
  interfaces: OoInterface[];
  linkTypes: OoLinkType[];
  actionTypes: OoActionType[];
  objects: OoObjectRecord[];
  /** The requirements registry in written order; empty when the file has none. */
  requirements: OoRequirement[];
  /** `x-` extension fields (P1 F2), keyed as written. Absent when there are none. */
  extensions?: Record<string, unknown>;
}

/** `info` never fails a check, not even with --strict (REQ-002). */
export type OoSeverity = "error" | "warning" | "info";

export interface OoDiagnostic {
  message: string;
  severity: OoSeverity;
  range: SourceRange;
  /** Which kind of diagnostic this is; docs/<language>/reference/diagnostics.md explains each. */
  code: OoDiagnosticCode;
}

/** Object types and interfaces share one name space — both become schema entities. */
export function findSchemaType(ontology: ObjectOntology, apiName: string): OoObjectType | OoInterface | undefined {
  return ontology.objectTypes.find((t) => t.apiName === apiName) ?? ontology.interfaces.find((i) => i.apiName === apiName);
}

/** The property of a type, and the interface it comes from when an interface inherits it. */
export function findProperty(ontology: ObjectOntology, typeName: string, name: string): { owner: string; property: OoProperty } | undefined {
  const search = (current: string, seen: ReadonlySet<string>): { owner: string; property: OoProperty } | undefined => {
    const type = seen.has(current) ? undefined : findSchemaType(ontology, current);
    const property = type?.properties.find((p) => p.apiName === name);
    if (!type || property) {
      return property && { owner: current, property };
    }
    const parents = "extends" in type ? type.extends : [];
    return parents.reduce<ReturnType<typeof search>>((found, parent) => found ?? search(parent, new Set([...seen, current])), undefined);
  };
  return search(typeName, new Set());
}

/** Who may call the action: what the file says, or users and agents when it says nothing. */
export function actionCallers(action: OoActionType): readonly OoCaller[] {
  return action.callers ?? DEFAULT_CALLERS;
}

/**
 * The end of the link whose objects hold the foreign key; undefined without one.
 * Between objects of one type it is the end with one object, because a single key cannot name many.
 */
export function foreignKeyEnd(link: OoLinkType): "from" | "to" | undefined {
  const { foreignKey, from, to } = link;
  if (!foreignKey) {
    return undefined;
  }
  if (from.objectType === to.objectType && foreignKey.objectType === from.objectType) {
    return from.cardinality === "many" && to.cardinality === "one" ? "to" : "from";
  }
  return foreignKey.objectType === from.objectType ? "from" : foreignKey.objectType === to.objectType ? "to" : undefined;
}

/** Every object type and interface an action's parameters and rules touch. */
export function actionAffectedTypes(ontology: ObjectOntology, action: OoActionType): string[] {
  const affected = new Set<string>();
  for (const parameter of action.parameters) {
    if (parameter.objectType) {
      affected.add(parameter.objectType);
    }
  }
  for (const rule of action.rules) {
    if (rule.objectType) {
      affected.add(rule.objectType);
    }
    const link = rule.linkType ? ontology.linkTypes.find((l) => l.apiName === rule.linkType) : undefined;
    if (link) {
      affected.add(link.from.objectType);
      affected.add(link.to.objectType);
    }
  }
  return [...affected].filter((name) => findSchemaType(ontology, name) !== undefined).sort();
}

export type OoRequirementElementKind = "objectType" | "interface" | "linkType" | "actionType" | "validation";

export interface OoRequirementElement {
  kind: OoRequirementElementKind;
  /** The element's API name; for a validation, the API name of the action type that owns it. */
  apiName: string;
  /** Position of the validation in its action type's list. */
  validationIndex?: number;
}

/**
 * For every registry entry, the elements that reference it, in document
 * model order. A validation's references count for the validation only;
 * they are not inherited by its action type (P1 spec 4.2).
 */
export function requirementCoverage(ontology: ObjectOntology): Array<{ requirement: OoRequirement; elements: OoRequirementElement[] }> {
  const byId = new Map<string, OoRequirementElement[]>(ontology.requirements.map((r) => [r.id, []]));
  const add = (ids: readonly string[], element: OoRequirementElement): void => {
    for (const id of ids) {
      byId.get(id)?.push(element);
    }
  };
  for (const type of ontology.objectTypes) {
    add(type.requirements, { kind: "objectType", apiName: type.apiName });
  }
  for (const iface of ontology.interfaces) {
    add(iface.requirements, { kind: "interface", apiName: iface.apiName });
  }
  for (const link of ontology.linkTypes) {
    add(link.requirements, { kind: "linkType", apiName: link.apiName });
  }
  for (const action of ontology.actionTypes) {
    add(action.requirements, { kind: "actionType", apiName: action.apiName });
    action.validations.forEach((validation, validationIndex) => {
      add(validation.requirements, { kind: "validation", apiName: action.apiName, validationIndex });
    });
  }
  return ontology.requirements.map((requirement) => ({ requirement, elements: byId.get(requirement.id) ?? [] }));
}
