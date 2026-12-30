import { interfacesAbove } from "../checks/references";
import type { ObjectOntology, OoActionType, OoRule } from "../model";

/**
 * What a question compares: the kinds of objects that a rule can change, and
 * not the names of the types. One object can be of several types at once, so a
 * rule on one of its interfaces reaches it as much as a rule on another.
 */
export interface ObjectKinds {
  /** The object types that an object of the type can have. An interface that nobody implements yet is a kind of its own. */
  of(typeName: string | undefined): ReadonlySet<string>;
  /** The kinds that the rule can change. An input, or an object created with `as`, has only its own type. */
  changedBy(action: OoActionType, rule: OoRule, objectName: string): ReadonlySet<string>;
  /** The units that the kind or one of its interfaces writes for a property. */
  units(kind: string, property: string): ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();

export function shareOne(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  const [few, many] = a.size < b.size ? [a, b] : [b, a];
  for (const item of few) {
    if (many.has(item)) {
      return true;
    }
  }
  return false;
}

function add(map: Map<string, Set<string>>, key: string, value: string): void {
  map.set(key, (map.get(key) ?? new Set()).add(value));
}

export function objectKinds(ontology: ObjectOntology): ObjectKinds {
  const kindsOf = new Map<string, Set<string>>();
  const typesOf = new Map<string, string[]>();
  const addKind = (kind: string): void => {
    typesOf.set(kind, [kind, ...interfacesAbove(ontology, kind)]);
    typesOf.get(kind)?.forEach((type) => add(kindsOf, type, kind));
  };
  ontology.objectTypes.forEach((type) => addKind(type.apiName));
  ontology.interfaces.filter((type) => !kindsOf.has(type.apiName)).map((type) => type.apiName).forEach(addKind);

  const writtenUnits = new Map<string, string>();
  for (const type of [...ontology.interfaces, ...ontology.objectTypes]) {
    type.properties.forEach((p) => p.unit !== undefined && writtenUnits.set(`${type.apiName}.${p.apiName}`, p.unit));
  }
  const knownUnits = new Map<string, ReadonlySet<string>>();

  const of = (typeName: string | undefined): ReadonlySet<string> => kindsOf.get(typeName ?? "") ?? NONE;
  return {
    of,
    changedBy: (action, rule, objectName) => {
      const kinds = of(rule.objectType);
      const named = action.parameters.find((p) => p.id === objectName)?.objectType ?? action.rules.find((r) => r.as !== undefined && r.as === objectName)?.objectType;
      if (named === undefined) {
        return kinds;
      }
      const narrowed = new Set([...of(named)].filter((kind) => kinds.has(kind)));
      // When the two do not fit each other, nobody knows which one is right: rather too many than none.
      return narrowed.size > 0 ? narrowed : new Set([...of(named), ...kinds]);
    },
    units: (kind, property) => {
      const key = `${kind}.${property}`;
      const units = knownUnits.get(key) ?? new Set((typesOf.get(kind) ?? []).flatMap((type) => writtenUnits.get(`${type}.${property}`) ?? []));
      knownUnits.set(key, units);
      return units;
    },
  };
}
