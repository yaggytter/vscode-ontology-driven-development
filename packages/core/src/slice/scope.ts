import { createReferenceReader } from "../checks/celReferences";
import { typeTable, variablesOf } from "../checks/expressions";
import { interfacesAbove } from "../checks/references";
import type { ObjectOntology, OoActionType, OoLinkType } from "../model";

/** What belongs to the elements that a slice starts from. */

export type SliceSection = "objectTypes" | "interfaces" | "linkTypes" | "actionTypes";

export interface SliceStart {
  section: SliceSection;
  apiName: string;
}

export interface SliceScope {
  /** Object types and interfaces that are there as written. */
  whole: ReadonlySet<string>;
  /** The properties of the object types that only show who the other side is. */
  partial: ReadonlyMap<string, ReadonlySet<string>>;
  links: ReadonlySet<string>;
  actions: ReadonlySet<string>;
  /** Action types whose examples have all their data in whole types. */
  withExamples: ReadonlySet<string>;
}

/** The members, as `Room.capacity`, that the conditions of an action read. */
type Reads = (action: OoActionType) => ReadonlySet<string>;

function typesOf(action: OoActionType): { ofParameters: string[]; ofRules: string[] } {
  const given = <T>(values: ReadonlyArray<T | undefined>): T[] => values.filter((v) => v !== undefined);
  return { ofParameters: given(action.parameters.map((p) => p.objectType)), ofRules: given(action.rules.map((r) => r.objectType)) };
}

/** Without `exprLanguage`, a member counts when an expression has `.name`, so some can be missed and some are too many. */
function readsByText(ontology: ObjectOntology, action: OoActionType): ReadonlySet<string> {
  const words = new Set(action.validations.flatMap((v) => [...(v.expr ?? "").matchAll(/\.\s*([A-Za-z_][A-Za-z0-9_]*)/g)].map(([, word]) => word)));
  const { ofParameters, ofRules } = typesOf(action);
  const types = new Set([...ofParameters, ...ofRules]);
  const reads = new Set<string>();
  // A set can grow while it is walked: the types behind the links come at the end.
  for (const type of types) {
    const properties = [...ontology.objectTypes, ...ontology.interfaces].find((t) => t.apiName === type)?.properties ?? [];
    properties.filter((p) => words.has(p.apiName)).forEach((p) => reads.add(`${type}.${p.apiName}`));
    for (const { from, to } of ontology.linkTypes) {
      for (const [side, other] of [[from, to], [to, from]]) {
        if (side.objectType === type && words.has(side.name)) {
          reads.add(`${type}.${side.name}`);
          types.add(other.objectType);
        }
      }
    }
  }
  return reads;
}

function readsIn(ontology: ObjectOntology): Reads {
  if (ontology.exprLanguage !== "cel") {
    return (action) => readsByText(ontology, action);
  }
  const read = createReferenceReader(typeTable(ontology, () => false));
  return (action) => new Set(action.validations.flatMap((v) => (v.expr?.trim() ? [...(read(v.expr, variablesOf(action)) ?? [])] : [])));
}

/** The object types that a parameter of this type can name. */
export function implementers(ontology: ObjectOntology, name: string): string[] {
  return ontology.objectTypes.filter((t) => t.apiName === name || interfacesAbove(ontology, t.apiName).has(name)).map((t) => t.apiName);
}

/** The links that give a member its value: the link of an end, or those that fill a foreign key. */
function linksIn(ontology: ObjectOntology): (member: string) => OoLinkType[] {
  const byMember = new Map<string, OoLinkType[]>();
  for (const link of ontology.linkTypes) {
    const { from, to, foreignKey: key } = link;
    for (const member of [`${from.objectType}.${from.name}`, `${to.objectType}.${to.name}`, ...(key ? [`${key.objectType}.${key.property}`] : [])]) {
      byMember.set(member, [...(byMember.get(member) ?? []), link]);
    }
  }
  return (member) => {
    const [type, name] = member.split(".");
    return implementers(ontology, type).flatMap((t) => byMember.get(`${t}.${name}`) ?? []);
  };
}

export function sliceScope(ontology: ObjectOntology, starts: readonly SliceStart[], includeObjects: boolean): SliceScope {
  const readsOf = readsIn(ontology);
  const linksOf = linksIn(ontology);
  const typesRead = (member: string): string[] => [member.split(".")[0], ...linksOf(member).flatMap((l) => [l.from.objectType, l.to.objectType])];
  const [whole, links, actions] = [new Set<string>(), new Set<string>(), new Set<string>()];
  const addAll = (set: Set<string>, names: Iterable<string | undefined>): void => [...names].forEach((name) => name !== undefined && set.add(name));

  const keepAction = (action: OoActionType): void => {
    actions.add(action.apiName);
    addAll(whole, typesOf(action).ofRules);
    addAll(links, action.rules.map((r) => r.linkType));
  };
  const startAt: Record<SliceSection, (name: string) => void> = {
    actionTypes: (name) => {
      for (const action of ontology.actionTypes.filter((a) => a.apiName === name)) {
        keepAction(action);
        addAll(whole, typesOf(action).ofParameters);
        addAll(whole, [...readsOf(action)].flatMap(typesRead));
      }
    },
    objectTypes: (name) => {
      whole.add(name);
      addAll(links, ontology.linkTypes.filter((l) => l.from.objectType === name || l.to.objectType === name).map((l) => l.apiName));
      ontology.actionTypes.filter((a) => a.rules.some((r) => r.objectType === name)).forEach(keepAction);
    },
    interfaces: (name) => addAll(whole, [name, ...implementers(ontology, name)]),
    linkTypes: (name) => {
      links.add(name);
      addAll(whole, ontology.linkTypes.filter((l) => l.apiName === name).flatMap((l) => [l.from.objectType, l.to.objectType]));
      ontology.actionTypes.filter((a) => a.rules.some((r) => r.linkType === name)).forEach(keepAction);
    },
  };
  starts.forEach(({ section, apiName }) => startAt[section](apiName));

  // What the kept elements name must be there too, at least in part.
  const kept = ontology.actionTypes.filter((a) => actions.has(a.apiName));
  const members = kept.flatMap((action) => [
    ...readsOf(action),
    ...(action.allowedFrom ?? []).map((a) => `${action.parameters.find((p) => p.id === a.parameter)?.objectType ?? ""}.${a.property}`),
  ]);
  addAll(links, members.flatMap(linksOf).map((l) => l.apiName));
  const keptLinks = ontology.linkTypes.filter((l) => links.has(l.apiName));
  const properties = [...members, ...keptLinks.flatMap(({ foreignKey: key }) => (key ? [`${key.objectType}.${key.property}`] : []))].map((m) => m.split("."));
  const named = new Set([...kept.flatMap((a) => typesOf(a).ofParameters), ...keptLinks.flatMap((l) => [l.from.objectType, l.to.objectType]), ...properties.map(([type]) => type)]);
  const isInterface = (name: string): boolean => ontology.interfaces.some((i) => i.apiName === name);
  // In part, a type does not say what it implements. So it stays whole when a parameter counts on that.
  const isNeededWhole = (name: string): boolean => isInterface(name) || [...interfacesAbove(ontology, name)].some((i) => named.has(i));
  addAll(whole, [...named].filter(isNeededWhole));
  addAll(whole, [...whole].flatMap((name) => [...interfacesAbove(ontology, name)]));

  const partial = ontology.objectTypes
    .filter((t) => named.has(t.apiName) && !whole.has(t.apiName))
    .map((t): [string, ReadonlySet<string>] => [t.apiName, new Set([t.primaryKey, ...properties.filter(([type]) => type === t.apiName).map(([, property]) => property)])]);

  const isWhole = (name: string): boolean => implementers(ontology, name).every((type) => whole.has(type));
  const usesOnlyWhole = (action: OoActionType): boolean => {
    const { ofParameters, ofRules } = typesOf(action);
    const read = [...readsOf(action)].flatMap(typesRead);
    const given = [action.exampleDefaults, ...(action.examples ?? [])].flatMap((e) => (e?.given ?? []).map((g) => g.objectType));
    return [...ofParameters, ...ofRules, ...read, ...given].every(isWhole);
  };
  return { whole, partial: new Map(partial), links, actions, withExamples: new Set(includeObjects ? kept.filter(usesOnlyWhole).map((a) => a.apiName) : []) };
}

/** The link ends of a type that example objects can still write: the objects at the other side are there. */
export function writableEnds(ontology: ObjectOntology, { whole, links }: SliceScope, type: string): { all: ReadonlySet<string>; kept: ReadonlySet<string> } {
  const ends = ontology.linkTypes.flatMap((link) =>
    [[link.from, link.to], [link.to, link.from]].filter(([side]) => side.objectType === type).map(([side, other]) => ({ name: side.name, isKept: links.has(link.apiName) && whole.has(other.objectType) })),
  );
  return { all: new Set(ends.map((e) => e.name)), kept: new Set(ends.filter((e) => e.isKept).map((e) => e.name)) };
}
