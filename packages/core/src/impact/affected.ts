import { createReferenceReader } from "../checks/celReferences";
import { typeTable, variablesOf } from "../checks/expressions";
import type { ObjectOntology, OoActionType, OoRule } from "../model";
import type { ChangedElement } from "./changed";
import { newMemberName, newTypeName, reversed, type Renames } from "./renames";

/** Which action types a change reaches, why, and how certain that is. */

/** `indirect` goes through an interface; `textMatch` may be a match of the same word for something else. */
export type Certainty = "direct" | "indirect" | "expression" | "textMatch";
const CERTAINTIES: readonly Certainty[] = ["direct", "indirect", "expression", "textMatch"];

export interface AffectedAction {
  /** `actionTypes.reserveRoom` */
  element: string;
  /** The strongest of its reasons. */
  certainty: Certainty;
  /** What changed, such as `objectTypes.Room.capacity`. */
  via: string[];
  /** "sets Booking.status", the strongest first. */
  reasons: string[];
}

type TargetKind = "type" | "creators" | "property" | "link" | "requirement";

/** Something that changed, as an action can refer to it. */
interface Target {
  kind: TargetKind;
  /** `Room`, `Room.capacity`, `bookingRoom`, `REQ-001`. */
  name: string;
  via: string;
  /** The interface between the change and the action. */
  through?: string;
}

interface Reason {
  certainty: Certainty;
  via: string;
  text: string;
}

/** What a type says about itself that no action depends on. */
const PARTS_WITHOUT_EFFECT = new Set(["requirements", "icon", "color", "pluralDisplayName", "titleProperty"]);

const RULE_VERBS: Readonly<Record<OoRule["op"], string>> = { createObject: "creates", modifyObject: "modifies", deleteObject: "deletes", createLink: "links", deleteLink: "unlinks" };

function sectionAndName(element: string): [string, string] {
  const dot = element.indexOf(".");
  return dot < 0 ? [element, ""] : [element.slice(0, dot), element.slice(dot + 1)];
}

function typeOf(ontology: ObjectOntology, name: string) {
  return ontology.objectTypes.find((t) => t.apiName === name) ?? ontology.interfaces.find((i) => i.apiName === name);
}

function typeTargets(changed: ChangedElement, name: string, versions: readonly ObjectOntology[]): Target[] {
  const whole: Target = { kind: "type", name, via: changed.element };
  if (changed.change !== "modified") {
    return [whole];
  }
  const renamed = changed.renamedFrom === undefined ? [] : [whole];
  const inParts = changed.parts.flatMap(({ path: [part, property, field], change }): Target[] => {
    if (part !== "properties") {
      return PARTS_WITHOUT_EFFECT.has(part) ? [] : [whole];
    }
    const via = `${changed.element}.${property}`;
    const types = versions.flatMap((version) => typeOf(version, name) ?? []);
    const isKey = types.some((type) => "primaryKey" in type && type.primaryKey === property);
    const isRequired = types.some((type) => type.properties.some((p) => p.apiName === property && p.required));
    // An action that creates the object must know when a value starts or stops being required.
    const concernsCreators = field === "required" || (change !== "modified" && field === undefined && isRequired);
    return [
      { kind: "property", name: `${name}.${property}`, via },
      ...(isKey ? [{ ...whole, via }] : []),
      ...(concernsCreators ? [{ kind: "creators" as const, name, via }] : []),
    ];
  });
  return [...renamed, ...inParts];
}

function targetsOf(changed: ChangedElement, versions: readonly ObjectOntology[]): Target[] {
  const [section, name] = sectionAndName(changed.element);
  switch (section) {
    case "objectTypes":
    case "interfaces":
      return typeTargets(changed, name, versions);
    case "linkTypes":
      return changed.renamedFrom === undefined && changed.parts.length > 0 && changed.parts.every(({ path }) => path[0] === "requirements") ? [] : [{ kind: "link", name, via: changed.element }];
    case "requirements":
      return [{ kind: "requirement", name, via: changed.element }];
    default:
      return [];
  }
}

/** The types that implement or extend the interface, and the interfaces of the type, in one version. */
function relatedTypes(ontology: ObjectOntology, name: string): Array<{ name: string; through: string }> {
  const parents = (type: string): string[] => {
    const found = typeOf(ontology, type);
    return !found ? [] : "implements" in found ? found.implements : found.extends;
  };
  const reach = (type: string, seen: ReadonlySet<string>): ReadonlySet<string> => parents(type).reduce((all, parent) => (all.has(parent) ? all : reach(parent, new Set([...all, parent]))), seen);
  const all = [...ontology.objectTypes, ...ontology.interfaces].map((t) => t.apiName);
  const above = [...reach(name, new Set())].map((other) => ({ name: other, through: other }));
  const below = all.filter((other) => other !== name && reach(other, new Set()).has(name)).map((other) => ({ name: other, through: name }));
  return [...above, ...below].filter((other) => other.name !== name);
}

function withInterfaces(target: Target, ontology: ObjectOntology): Target[] {
  if (target.kind === "link" || target.kind === "requirement") {
    return [target];
  }
  const [type, property] = sectionAndName(target.name);
  const others = relatedTypes(ontology, type).filter((other) => property === "" || typeOf(ontology, other.name)?.properties.some((p) => p.apiName === property));
  return [target, ...others.map((other) => ({ ...target, name: property === "" ? other.name : `${other.name}.${property}`, through: other.through }))];
}

/** A version, with what is needed to read the expressions, which keep the old names. */
interface Version {
  /** With the new names. */
  ontology: ObjectOntology;
  written: ObjectOntology;
  /** `Room.capacity` as the new version calls it. */
  newName(name: string): string;
  /** The word that the expressions of this version use for the member. */
  writtenWord(name: string): string;
}

/** What an action type refers to, in one version. */
interface References {
  /** The reason by `<kind> <name>`. */
  stated: Array<{ kind: TargetKind; name: string; text: string }>;
  /** `Room.capacity` for each property and link that an expression reads. */
  inExpressions: ReadonlySet<string>;
  /** Expressions that could only be read as text. */
  texts: string[];
}

function referencesOf(action: OoActionType, written: OoActionType, version: Version, read: ReturnType<typeof createReferenceReader>): References {
  const inputs = action.parameters.flatMap((p) => (p.objectType === undefined ? [] : [{ kind: "type" as const, name: p.objectType, text: `takes ${p.objectType}` }]));
  const rules = action.rules.flatMap((rule): References["stated"] => {
    const verb = RULE_VERBS[rule.op];
    if (rule.op === "createLink" || rule.op === "deleteLink") {
      return [{ kind: "link", name: rule.linkType ?? "", text: `${verb} ${rule.linkType ?? ""}` }];
    }
    const type = rule.objectType ?? "";
    return [
      { kind: "type", name: type, text: `${verb} ${type}` },
      ...(rule.op === "createObject" ? [{ kind: "creators" as const, name: type, text: `creates ${type}` }] : []),
      ...Object.keys(rule.set).map((property) => ({ kind: "property" as const, name: `${type}.${property}`, text: `sets ${type}.${property}` })),
    ];
  });
  const states = (action.allowedFrom ?? []).map(({ parameter, property }) => {
    const name = `${action.parameters.find((p) => p.id === parameter)?.objectType ?? ""}.${property}`;
    return { kind: "property" as const, name, text: `allowed from ${name}` };
  });
  const ids = new Set([...action.requirements, ...action.validations.flatMap((v) => v.requirements)]);
  const expressions = written.validations.flatMap((v) => (v.expr?.trim() ? [v.expr] : []));
  const parsed = expressions.map((expression) => ({ expression, found: version.written.exprLanguage === "cel" ? read(expression, variablesOf(written)) : undefined }));
  return {
    stated: [...rules, ...states, ...inputs, ...[...ids].map((id) => ({ kind: "requirement" as const, name: id, text: `names ${id}` }))],
    inExpressions: new Set(parsed.flatMap(({ found }) => [...(found ?? [])].map(version.newName))),
    texts: parsed.flatMap(({ expression, found }) => (found ? [] : [expression])),
  };
}

/** What an expression writes to reach the target: `Room.capacity`, or the ends of a link. */
function namesInExpressions(target: Target, ontology: ObjectOntology): string[] {
  if (target.kind === "property") {
    return [target.name];
  }
  const link = target.kind === "link" ? ontology.linkTypes.find((l) => l.apiName === target.name) : undefined;
  return link ? [`${link.from.objectType}.${link.from.name}`, `${link.to.objectType}.${link.to.name}`] : [];
}

function reasonsFor(target: Target, references: References, { ontology, writtenWord }: Version): Reason[] {
  const { via, through } = target;
  const suffix = through === undefined ? "" : `, through ${through}`;
  const stated = references.stated.filter(({ kind, name }) => kind === target.kind && name === target.name).map(({ text }): Reason => ({ certainty: through === undefined ? "direct" : "indirect", via, text: text + suffix }));
  const names = namesInExpressions(target, ontology);
  const read = names.filter((name) => references.inExpressions.has(name)).map((name): Reason => ({ certainty: "expression", via, text: `expression uses ${name}${suffix}` }));
  const words = [...new Set(names.map(writtenWord))].filter((word) => references.texts.some((text) => new RegExp(`\\.${word}\\b`).test(text)));
  return [...stated, ...read, ...words.map((word): Reason => ({ certainty: "textMatch", via, text: `text match: an expression has ".${word}"` }))];
}

function reasonsIn(version: Version, changed: readonly ChangedElement[], versions: readonly ObjectOntology[]): Map<string, Reason[]> {
  const { ontology, written } = version;
  const targets = changed.flatMap((c) => targetsOf(c, versions)).flatMap((target) => withInterfaces(target, ontology));
  const read = createReferenceReader(typeTable(written, () => false));
  return new Map(
    ontology.actionTypes.map((action, i) => {
      const references = referencesOf(action, written.actionTypes[i], version, read);
      return [action.apiName, targets.flatMap((target) => reasonsFor(target, references, version))];
    }),
  );
}

function oldVersion(written: ObjectOntology, ontology: ObjectOntology, renames: Renames): Version {
  const typesByNewName = new Map([...reversed(renames.elements.objectTypes), ...reversed(renames.elements.interfaces)]);
  const newName = (name: string): string => {
    const [type, member] = sectionAndName(name);
    return `${newTypeName(renames, type)}.${newMemberName(renames, type, member)}`;
  };
  const writtenWord = (name: string): string => {
    const [type, member] = sectionAndName(name);
    return reversed(renames.properties.get(typesByNewName.get(type) ?? type) ?? new Map()).get(member) ?? member;
  };
  return { ontology, written, newName, writtenWord };
}

/** The action types of the new version that the changes reach, in the order of the file. `old` is `before` with the new names. */
// Ontology: actionTypes.analyzeImpact (REQ-057)
export function affectedActions(before: ObjectOntology, old: ObjectOntology, after: ObjectOntology, renames: Renames, changed: readonly ChangedElement[]): AffectedAction[] {
  const current: Version = { ontology: after, written: after, newName: (name) => name, writtenWord: (name) => sectionAndName(name)[1] };
  const [inOld, inNew] = [oldVersion(before, old, renames), current].map((version) => reasonsIn(version, changed, [old, after]));
  const own = new Map(changed.map((c) => [c.element, c.change]));
  return after.actionTypes.flatMap(({ apiName }): AffectedAction[] => {
    const element = `actionTypes.${apiName}`;
    const change = own.get(element);
    const itself: Reason[] = change ? [{ certainty: "direct", via: element, text: change === "added" ? "is new" : "changed itself" }] : [];
    // What a new action refers to says nothing more about the change.
    const others = change === "added" ? [] : [...(inNew.get(apiName) ?? []), ...(inOld.get(apiName) ?? [])];
    const reasons = [...itself, ...others].sort((a, b) => CERTAINTIES.indexOf(a.certainty) - CERTAINTIES.indexOf(b.certainty));
    if (reasons.length === 0) {
      return [];
    }
    return [{ element, certainty: reasons[0].certainty, via: [...new Set(reasons.map((r) => r.via))], reasons: [...new Set(reasons.map((r) => r.text))] }];
  });
}
