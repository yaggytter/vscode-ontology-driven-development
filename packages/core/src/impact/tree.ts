/**
 * Two versions of an element as plain trees, and what differs between them.
 * The order of a set or of named parts means nothing; that of a list of
 * steps can.
 */

export type Scalar = string | number | boolean | null;

/** The rules or the validations of an action type. */
export interface Steps {
  /** Whether another order is a change, as for rules. */
  isOrdered: boolean;
  items: ReadonlyArray<{ id?: string; tree: Tree }>;
}

export type Tree = Scalar | ReadonlySet<string> | ReadonlyMap<string, Tree> | Steps;

export type ChangeKind = "added" | "removed" | "modified" | "renamed";

export interface PartChange {
  /** `["properties", "status", "enum"]`; the number of a step is written as `[2]`. */
  path: readonly string[];
  change: ChangeKind;
  /** For a single value that is there in both versions, and for the two names of a renamed part. */
  values?: { old: Scalar; new: Scalar };
  /** For a set. */
  items?: { added: string[]; removed: string[] };
  /** For an added part: the name of one that is gone and had the same content. */
  looksRenamedFrom?: string;
}

export function isSteps(tree: Tree): tree is Steps {
  return typeof tree === "object" && tree !== null && "isOrdered" in tree;
}

/** The same text for trees that do not differ. Fingerprints depend on it: see CONTENT_VERSION. */
export function canonicalText(tree: Tree): string {
  const plain = (value: Tree): unknown => {
    if (value instanceof Set) {
      return ["set", ...[...value].sort()];
    }
    if (value instanceof Map) {
      return ["map", ...[...value].map(([key, item]) => [key, plain(item)] as const).sort(([a], [b]) => (a < b ? -1 : 1))];
    }
    if (!isSteps(value)) {
      return value;
    }
    const items = value.items.map((item) => [item.id ?? null, plain(item.tree)]);
    return ["steps", ...(value.isOrdered ? items : items.map((item) => JSON.stringify(item)).sort())];
  };
  return JSON.stringify(plain(tree));
}

export function diffTrees(before: Tree, after: Tree, path: readonly string[] = []): PartChange[] {
  if (before instanceof Map && after instanceof Map) {
    return diffMaps(before, after, path);
  }
  if (before instanceof Set && after instanceof Set) {
    const added = [...after].filter((item) => !before.has(item));
    const removed = [...before].filter((item) => !after.has(item));
    return added.length + removed.length > 0 ? [{ path, change: "modified", items: { added, removed } }] : [];
  }
  if (isSteps(before) && isSteps(after)) {
    return diffSteps(before, after, path);
  }
  if (canonicalText(before) === canonicalText(after)) {
    return [];
  }
  return [{ path, change: "modified", ...(isScalar(before) && isScalar(after) ? { values: { old: before, new: after } } : {}) }];
}

function isScalar(tree: Tree): tree is Scalar {
  return typeof tree !== "object" || tree === null;
}

/** Parts that `renamedFrom` can follow. */
const LISTS_OF_NAMES = new Set(["properties", "parameters"]);

/** The old key by the new one, for those with the same content, when no other could be meant. */
export function looksRenamed(removed: readonly string[], added: readonly string[], before: ReadonlyMap<string, Tree>, after: ReadonlyMap<string, Tree>): Map<string, string> {
  const byContent = (keys: readonly string[], trees: ReadonlyMap<string, Tree>): Map<string, string[]> => {
    const groups = new Map<string, string[]>();
    for (const key of keys) {
      const content = canonicalText(trees.get(key) as Tree);
      groups.set(content, [...(groups.get(content) ?? []), key]);
    }
    return groups;
  };
  const old = byContent(removed, before);
  return new Map(
    [...byContent(added, after)].flatMap(([content, [name, ...others]]) => {
      const [from, ...more] = old.get(content) ?? [];
      return from !== undefined && others.length + more.length === 0 ? [[name, from] as const] : [];
    }),
  );
}

function diffMaps(before: ReadonlyMap<string, Tree>, after: ReadonlyMap<string, Tree>, path: readonly string[]): PartChange[] {
  const keys = [...new Set([...before.keys(), ...after.keys()])];
  const isOfNames = path.length === 1 && LISTS_OF_NAMES.has(path[0]);
  const looks = isOfNames ? looksRenamed(keys.filter((key) => !after.has(key)), keys.filter((key) => !before.has(key)), before, after) : undefined;
  return keys.flatMap((key): PartChange[] => {
    const [old, current] = [before.get(key), after.get(key)];
    if (old === undefined || current === undefined) {
      const lookalike = looks?.get(key);
      return [{ path: [...path, key], change: old === undefined ? "added" : "removed", ...(lookalike === undefined ? {} : { looksRenamedFrom: lookalike }) }];
    }
    return diffTrees(old, current, [...path, key]);
  });
}

type Item = Steps["items"][number];

function withoutRequirements(tree: Tree): string {
  return canonicalText(tree instanceof Map ? new Map([...tree].filter(([key]) => key !== "requirements")) : tree);
}

/**
 * Pairs the steps: first those with the same id, then those with the same
 * content (at least apart from the requirements), then what is left by its place. So a step that is added at the
 * start does not make all others look changed.
 */
function pairSteps(before: readonly Item[], after: readonly Item[]): Map<number, number> {
  const pairs = new Map<number, number>();
  const taken = new Set<number>();
  const pairWhere = (fits: (old: Item, current: Item, oldIndex: number, index: number) => boolean): void => {
    before.forEach((old, oldIndex) => {
      const index = pairs.has(oldIndex) ? -1 : after.findIndex((current, i) => !taken.has(i) && fits(old, current, oldIndex, i));
      if (index >= 0) {
        pairs.set(oldIndex, index);
        taken.add(index);
      }
    });
  };
  const hasOneName = (old: Item, current: Item): boolean => old.id === undefined || current.id === undefined;
  pairWhere((old, current) => old.id !== undefined && old.id === current.id);
  pairWhere((old, current) => canonicalText(old.tree) === canonicalText(current.tree));
  pairWhere((old, current) => withoutRequirements(old.tree) === withoutRequirements(current.tree));
  pairWhere((old, current, oldIndex, index) => hasOneName(old, current) && oldIndex === index);
  return pairs;
}

function idChange(old: string | undefined, current: string | undefined, path: readonly string[]): PartChange {
  if (old === undefined || current === undefined) {
    return { path: [...path], change: old === undefined ? "added" : "removed" };
  }
  return { path: [...path], change: "modified", values: { old, new: current } };
}

function diffSteps(before: Steps, after: Steps, path: readonly string[]): PartChange[] {
  const pairs = pairSteps(before.items, after.items);
  const nameOf = (item: Item, index: number): string => item.id ?? `[${index}]`;
  const paired = new Set(pairs.values());
  const changed = [...pairs].flatMap(([oldIndex, index]): PartChange[] => {
    const [old, current] = [before.items[oldIndex], after.items[index]];
    const own = [...path, nameOf(current, index)];
    const named = old.id === current.id ? [] : [idChange(old.id, current.id, [...own, "id"])];
    return [...named, ...diffTrees(old.tree, current.tree, own)];
  });
  const removed = before.items.flatMap((item, i): PartChange[] => (pairs.has(i) ? [] : [{ path: [...path, nameOf(item, i)], change: "removed" }]));
  const added = after.items.flatMap((item, i): PartChange[] => (paired.has(i) ? [] : [{ path: [...path, nameOf(item, i)], change: "added" }]));
  const order = [...pairs].sort(([a], [b]) => a - b).map(([, index]) => index);
  const isMoved = after.isOrdered && order.some((index, i) => i > 0 && index < order[i - 1]);
  return [...changed, ...removed, ...added, ...(isMoved ? [{ path: [...path, "order"], change: "modified" as const }] : [])];
}

/** `validations.capacity.expr`, `rules[1].set.status`. */
export function partText(path: readonly string[]): string {
  return path.reduce((text, part) => (text === "" || part.startsWith("[") ? text + part : `${text}.${part}`), "");
}
