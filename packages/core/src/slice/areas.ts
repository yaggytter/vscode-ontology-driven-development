import type { ObjectOntology } from "../model";
import { implementers } from "./scope";

/** Object types that the same actions touch, to look at a large ontology part by part. Nothing of it is in the file. */
export interface Area {
  /** Of the type that the most actions touch: the areas have no names of their own. */
  name: string;
  types: string[];
  /** The action types that touch one of the types. */
  actions: string[];
  /** The types that nothing holds together. */
  isRest: boolean;
}

/** Below this, a gain is rounding. */
const EPSILON = 1e-9;

type Weights = Map<string, Map<string, number>>;

function add(weights: Weights, from: string, to: string, value: number): void {
  const row = weights.get(from) ?? new Map<string, number>();
  weights.set(from, row.set(to, (row.get(to) ?? 0) + value));
}

/** The object types of each action, without the person who only acts. */
function touchedTypes(ontology: ObjectOntology): Map<string, string[]> {
  const links = new Map(ontology.linkTypes.map((l) => [l.apiName, [l.from.objectType, l.to.objectType]]));
  const typesOf = new Map(ontology.objectTypes.map((t) => [t.apiName, [t.apiName]]));
  ontology.interfaces.forEach((i) => typesOf.set(i.apiName, implementers(ontology, i.apiName)));
  return new Map(
    ontology.actionTypes.map((action) => {
      const ends = action.rules.flatMap((rule) => links.get(rule.linkType ?? "") ?? []);
      const names = [...action.parameters.filter((p) => p.from !== "actor").map((p) => p.objectType), ...action.rules.map((r) => r.objectType), ...ends];
      return [action.apiName, [...new Set(names.flatMap((name) => typesOf.get(name ?? "") ?? []))]];
    }),
  );
}

/**
 * Joins groups while that gains modularity, always those that are the best for
 * each other. It needs no number of groups, and equal gains go by the order in
 * the file, so that a file always gives the same groups. The weights have to be
 * symmetric: each name in a row has a row of its own.
 */
function group(weights: Weights): string[][] {
  const members = new Map([...weights.keys()].map((type): [string, string[]] => [type, [type]]));
  const between: Weights = new Map([...weights].map(([type, row]) => [type, new Map(row)]));
  const strength = new Map([...weights].map(([type, row]) => [type, [...row.values()].reduce((a, b) => a + b, 0)]));
  const total = [...strength.values()].reduce((a, b) => a + b, 0);

  const bestOf = (into: string): { other: string; gain: number } | undefined => {
    let best: { other: string; gain: number } | undefined;
    for (const [other, weight] of between.get(into) ?? []) {
      const gain = weight / total - ((strength.get(into) ?? 0) * (strength.get(other) ?? 0)) / total ** 2;
      if (other !== into && gain > (best?.gain ?? 0) + EPSILON) {
        best = { other, gain };
      }
    }
    return best;
  };
  const join = (into: string, from: string): void => {
    for (const [other, weight] of between.get(from) ?? []) {
      between.get(other)?.delete(from);
      if (other !== into && other !== from) {
        add(between, into, other, weight);
        add(between, other, into, weight);
      }
    }
    between.delete(from);
    strength.set(into, (strength.get(into) ?? 0) + (strength.get(from) ?? 0));
    members.set(into, [...(members.get(into) ?? []), ...(members.get(from) ?? [])]);
    members.delete(from);
  };

  for (;;) {
    const best = new Map(
      [...between.keys()].flatMap((name) => {
        const found = bestOf(name);
        return found ? [[name, found] as const] : [];
      }),
    );
    if (best.size === 0) {
      return [...members.values()];
    }
    const place = new Map([...best.keys()].map((name, index) => [name, index]));
    const mutual = [...best].filter(([name, { other }]) => best.get(other)?.other === name && (place.get(name) ?? 0) < (place.get(other) ?? 0));
    // Equal gains can go round in a ring, so that no two are the best for each other.
    const [first] = [...best].sort(([, a], [, b]) => b.gain - a.gain);
    (mutual.length > 0 ? mutual : [first]).forEach(([name, { other }]) => join(name, other));
  }
}

/** Groups the types by the actions that touch them together, then by links, and gathers the rest. */
function groups(ontology: ObjectOntology, touched: Iterable<readonly string[]>): { held: string[][]; rest: string[] } {
  const together: Weights = new Map();
  for (const types of touched) {
    // An action that touches many types says less about each pair.
    types.forEach((a) => types.filter((b) => b !== a).forEach((b) => add(together, a, b, 1 / (types.length - 1))));
  }
  const linked: Weights = new Map();
  const names = new Set(ontology.objectTypes.map((t) => t.apiName));
  for (const { from, to } of ontology.linkTypes) {
    // While a link is typed, an end may name no type.
    if (from.objectType !== to.objectType && names.has(from.objectType) && names.has(to.objectType)) {
      add(linked, from.objectType, to.objectType, 1);
      add(linked, to.objectType, from.objectType, 1);
    }
  }
  const held = group(together);
  const groupOf = new Map(held.flatMap((types, index) => types.map((type) => [type, index] as const)));
  const waiting = new Set([...names].filter((name) => !groupOf.has(name)));
  // Each type that finds its group can bring those that are linked only to it.
  for (let isMoving = true; isMoving; ) {
    isMoving = false;
    for (const type of waiting) {
      const links = new Map<number, number>();
      for (const [other, count] of linked.get(type) ?? []) {
        const index = groupOf.get(other);
        if (index !== undefined) {
          links.set(index, (links.get(index) ?? 0) + count);
        }
      }
      const [best] = [...links].sort(([a, m], [b, n]) => n - m || a - b);
      if (best) {
        held[best[0]].push(type);
        groupOf.set(type, best[0]);
        waiting.delete(type);
        isMoving = true;
      }
    }
  }
  const byLinks = group(new Map([...linked].filter(([type]) => waiting.has(type))));
  const isHeld = new Set(byLinks.flat());
  return { held: [...held, ...byLinks], rest: [...waiting].filter((type) => !isHeld.has(type)) };
}

// Ontology: actionTypes.showAreaMap, actionTypes.openArea (REQ-017)
export function areasOf(ontology: ObjectOntology): Area[] {
  const touched = touchedTypes(ontology);
  const order = new Map(ontology.objectTypes.map((t, index) => [t.apiName, index]));
  const at = (name: string): number => order.get(name) ?? 0;
  const { held, rest } = groups(ontology, touched.values());
  const touchedBy = new Map<string, string[]>();
  touched.forEach((names, action) => names.forEach((name) => touchedBy.set(name, [...(touchedBy.get(name) ?? []), action])));
  const count = (type: string): number => touchedBy.get(type)?.length ?? 0;
  const areaOf = (unordered: readonly string[], isRest: boolean): Area => {
    const types = [...unordered].sort((a, b) => at(a) - at(b));
    const actions = new Set(types.flatMap((type) => touchedBy.get(type) ?? []));
    const [name] = [...types].sort((a, b) => count(b) - count(a) || at(a) - at(b));
    return { name, types, actions: ontology.actionTypes.map((a) => a.apiName).filter((action) => actions.has(action)), isRest };
  };
  return [...held.map((types) => areaOf(types, false)).sort((a, b) => at(a.types[0]) - at(b.types[0])), ...(rest.length > 0 ? [areaOf(rest, true)] : [])];
}
