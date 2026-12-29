import type { ObjectOntology, OoActionType, OoExampleSetup, OoObjectRecord, OoRule } from "../model";
import { TYPE_SECTIONS } from "./elements";

/** Which elements of the new version had another name in the old one, by `renamedFrom` (REQ-058). */

/** The new name by the old one. */
type NameMap = ReadonlyMap<string, string>;
type Section = (typeof TYPE_SECTIONS)[number];

export interface Renames {
  elements: Readonly<Record<Section, NameMap>>;
  /** Of object types and interfaces, by the old name of the type. */
  properties: ReadonlyMap<string, NameMap>;
  /** By the old name of the action type. */
  parameters: ReadonlyMap<string, NameMap>;
}

interface Named {
  name: string;
  renamedFrom?: string;
}

const NONE: NameMap = new Map();

/** Only when the old name is gone and the new one was not there yet; anything else is history. */
function renamedIn(before: readonly string[], after: readonly Named[]): NameMap {
  const [old, current] = [new Set(before), new Set(after.map((e) => e.name))];
  return new Map(after.flatMap(({ name, renamedFrom }) => (renamedFrom !== undefined && old.has(renamedFrom) && !current.has(renamedFrom) && !old.has(name) ? [[renamedFrom, name] as const] : [])));
}

const byApiName = (elements: ReadonlyArray<{ apiName: string; renamedFrom?: string }>): Named[] => elements.map((e) => ({ name: e.apiName, renamedFrom: e.renamedFrom }));

export function findRenames(before: ObjectOntology, after: ObjectOntology): Renames {
  const inSection = (section: Section): NameMap => renamedIn(before[section].map((e) => e.apiName), byApiName(after[section]));
  const elements = { objectTypes: inSection("objectTypes"), interfaces: inSection("interfaces"), linkTypes: inSection("linkTypes"), actionTypes: inSection("actionTypes") };
  const properties = (["objectTypes", "interfaces"] as const).flatMap((section) =>
    before[section].map(({ apiName, properties: old }) => {
      const current = after[section].find((t) => t.apiName === (elements[section].get(apiName) ?? apiName));
      return [apiName, renamedIn(old.map((p) => p.apiName), byApiName(current?.properties ?? []))] as const;
    }),
  );
  const parameters = before.actionTypes.map(({ apiName, parameters: old }) => {
    const current = after.actionTypes.find((a) => a.apiName === (elements.actionTypes.get(apiName) ?? apiName));
    return [apiName, renamedIn(old.map((p) => p.id), (current?.parameters ?? []).map((p) => ({ name: p.id, renamedFrom: p.renamedFrom })))] as const;
  });
  return { elements, properties: new Map(properties), parameters: new Map(parameters) };
}

/** The old name by the new one. */
export function reversed(names: NameMap): NameMap {
  return new Map([...names].map(([old, current]) => [current, old]));
}

/** `Room` or `Room.capacity` as the new version calls it. */
export function newTypeName({ elements }: Renames, type: string): string {
  return elements.objectTypes.get(type) ?? elements.interfaces.get(type) ?? type;
}

export function newMemberName(renames: Renames, type: string, member: string): string {
  return renames.properties.get(type)?.get(member) ?? member;
}

/**
 * The old version with the new names, in every reference too, so that only
 * the renamed element differs and not all that refer to it. Expressions and
 * descriptions stay as they are.
 */
export function withNewNames(before: ObjectOntology, renames: Renames): ObjectOntology {
  const typeName = (name: string): string => newTypeName(renames, name);
  const memberName = (type: string, name: string): string => newMemberName(renames, type, name);
  const record = ({ objectType, values }: OoObjectRecord): OoObjectRecord => ({
    objectType: typeName(objectType),
    values: new Map([...values].map(([key, value]) => [memberName(objectType, key), value])),
  });
  return {
    ...before,
    objectTypes: before.objectTypes.map((type) => ({
      ...type,
      apiName: typeName(type.apiName),
      primaryKey: memberName(type.apiName, type.primaryKey),
      ...(type.titleProperty === undefined ? {} : { titleProperty: memberName(type.apiName, type.titleProperty) }),
      implements: type.implements.map(typeName),
      properties: type.properties.map((p) => ({ ...p, apiName: memberName(type.apiName, p.apiName) })),
    })),
    interfaces: before.interfaces.map((type) => ({
      ...type,
      apiName: typeName(type.apiName),
      extends: type.extends.map(typeName),
      properties: type.properties.map((p) => ({ ...p, apiName: memberName(type.apiName, p.apiName) })),
    })),
    linkTypes: before.linkTypes.map((link) => ({
      ...link,
      apiName: renames.elements.linkTypes.get(link.apiName) ?? link.apiName,
      from: { ...link.from, objectType: typeName(link.from.objectType) },
      to: { ...link.to, objectType: typeName(link.to.objectType) },
      ...(link.foreignKey ? { foreignKey: { objectType: typeName(link.foreignKey.objectType), property: memberName(link.foreignKey.objectType, link.foreignKey.property) } } : {}),
    })),
    actionTypes: before.actionTypes.map((action) => actionWithNewNames(action, renames, record)),
    objects: before.objects.map(record),
  };
}

function actionWithNewNames(action: OoActionType, renames: Renames, record: (record: OoObjectRecord) => OoObjectRecord): OoActionType {
  const parameters = renames.parameters.get(action.apiName) ?? NONE;
  const actionName = (name: string): string => renames.elements.actionTypes.get(name) ?? name;
  const parameterName = (name: string): string => parameters.get(name) ?? name;
  const typeOf = (id: string): string => action.parameters.find((p) => p.id === id)?.objectType ?? "";
  /** `$item` and `item`. */
  const reference = (text: string): string => (text.startsWith("$") ? `$${parameterName(text.slice(1))}` : parameterName(text));
  const setup = <T extends OoExampleSetup>(example: T): T => ({
    ...example,
    input: new Map([...example.input].map(([key, value]) => [parameterName(key), value])),
    ...(example.given ? { given: example.given.map(record) } : {}),
  });
  const rule = (old: OoRule): OoRule => ({
    ...old,
    ...(old.objectType === undefined ? {} : { objectType: newTypeName(renames, old.objectType) }),
    ...(old.linkType === undefined ? {} : { linkType: renames.elements.linkTypes.get(old.linkType) ?? old.linkType }),
    ...(old.object === undefined ? {} : { object: reference(old.object) }),
    ...(old.from === undefined ? {} : { from: reference(old.from) }),
    ...(old.to === undefined ? {} : { to: reference(old.to) }),
    set: Object.fromEntries(Object.entries(old.set).map(([key, value]) => [newMemberName(renames, old.objectType ?? "", key), value.startsWith("$") ? reference(value) : value])),
  });
  return {
    ...action,
    apiName: actionName(action.apiName),
    parameters: action.parameters.map((p) => ({ ...p, id: parameterName(p.id), ...(p.objectType === undefined ? {} : { objectType: newTypeName(renames, p.objectType) }) })),
    rules: action.rules.map(rule),
    ...(action.allowedFrom ? { allowedFrom: action.allowedFrom.map((a) => ({ ...a, parameter: parameterName(a.parameter), property: newMemberName(renames, typeOf(a.parameter), a.property) })) } : {}),
    ...(action.reversedBy ? { reversedBy: action.reversedBy.map(actionName) } : {}),
    ...(action.exampleDefaults ? { exampleDefaults: setup(action.exampleDefaults) } : {}),
    ...(action.examples ? { examples: action.examples.map(setup) } : {}),
  };
}
