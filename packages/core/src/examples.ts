import { foreignKeyEnd, type ObjectOntology, type OoActionType, type OoExample, type OoLinkSide, type OoObjectRecord } from "./model";

/** What an example says together with the `exampleDefaults` of its action type (REQ-077). */
export interface CompleteExample {
  /** Without the inputs that are null. */
  input: ReadonlyMap<string, unknown>;
  actor?: unknown;
  now?: unknown;
  given: readonly OoObjectRecord[];
}

// Ontology: actionTypes.diagnoseDocument (REQ-077)
export function completeExample(action: OoActionType, example: OoExample): CompleteExample {
  const defaults = action.exampleDefaults;
  return {
    input: withoutNulls(new Map([...(defaults?.input ?? []), ...example.input])),
    actor: example.actor ?? defaults?.actor,
    now: example.now ?? defaults?.now,
    given: example.given ?? defaults?.given ?? [],
  };
}

/** One end of a link type, seen from an object of its type. */
export interface LinkEnd {
  id: string;
  side: OoLinkSide;
  other: OoLinkSide;
  otherId: string;
  /** The fields of an object that name objects on the other side. */
  fields: string[];
}

export function linkEnds(ontology: Pick<ObjectOntology, "linkTypes">): LinkEnd[] {
  return ontology.linkTypes.flatMap((link): LinkEnd[] => {
    const { apiName, from, to, foreignKey } = link;
    const holder = foreignKeyEnd(link);
    const [fromId, toId] = [`${apiName}/from`, `${apiName}/to`];
    return [
      { id: fromId, side: from, other: to, otherId: toId, fields: [from.name, ...(foreignKey && holder === "from" ? [foreignKey.property] : [])] },
      { id: toId, side: to, other: from, otherId: fromId, fields: [to.name, ...(foreignKey && holder === "to" ? [foreignKey.property] : [])] },
    ];
  });
}

type Values = ReadonlyMap<string, unknown>;

/** `objects:` with the objects of `given` on top, by primary key. Returns new records; the ontology stays as it is. */
// Ontology: actionTypes.diagnoseDocument (REQ-077)
export function exampleObjects(ontology: ObjectOntology, given: readonly OoObjectRecord[]): OoObjectRecord[] {
  const keys = new Map(ontology.objectTypes.map((t) => [t.apiName, t.primaryKey]));
  const keyOf = ({ objectType, values }: OoObjectRecord): string => String(values.get(keys.get(objectType) ?? ""));
  const idOf = (record: OoObjectRecord): string => JSON.stringify([record.objectType, keyOf(record)]);
  const ends = linkEnds(ontology);
  const changed = new Map(given.map((record) => [idOf(record), record]));
  const known = new Set(ontology.objects.map(idOf));
  const written = writtenLinks(ends, given, keyOf);
  const merged = ontology.objects.map((record): OoObjectRecord => {
    const values = withoutReplacedLinks(record, keyOf(record), ends, written);
    const change = changed.get(idOf(record));
    return { ...record, values: change ? overlay(values, change, ends) : values };
  });
  const added = given.filter((record) => !known.has(idOf(record))).map((record) => ({ ...record, values: overlay(new Map(), record, ends) }));
  return [...merged, ...added];
}

/** What `given` says about the links at one end. */
interface WrittenLinks {
  /** The objects at this end whose links `given` writes: all their old links go. */
  owners: ReadonlySet<string>;
  /** The objects that others link to from the other side. Where this end allows one link, their old one goes. */
  targets: ReadonlySet<string>;
}

function writtenLinks(ends: readonly LinkEnd[], given: readonly OoObjectRecord[], keyOf: (record: OoObjectRecord) => string): ReadonlyMap<string, WrittenLinks> {
  const writes = (end: LinkEnd): OoObjectRecord[] => given.filter((g) => g.objectType === end.side.objectType && end.fields.some((f) => g.values.has(f)));
  return new Map(
    ends.map((end) => {
      const opposite = ends.find((e) => e.id === end.otherId);
      const targets = opposite ? writes(opposite).flatMap(({ values }) => opposite.fields.flatMap((f) => values.get(f) ?? [])) : [];
      return [end.id, { owners: new Set(writes(end).map(keyOf)), targets: new Set(end.side.cardinality === "one" ? targets.map(String) : []) }];
    }),
  );
}

/** Takes away the links that `given` replaces, whichever side of the link has them. */
function withoutReplacedLinks(record: OoObjectRecord, own: string, ends: readonly LinkEnd[], written: ReadonlyMap<string, WrittenLinks>): Values {
  return ends
    .filter((end) => end.side.objectType === record.objectType)
    .reduce((values, end) => {
      const isAnew = (id: string, key: string): boolean => written.get(id)?.owners.has(key) === true || written.get(id)?.targets.has(key) === true;
      const isReplaced = (key: string): boolean => isAnew(end.id, own) || isAnew(end.otherId, key);
      return end.fields.reduce((rest, field) => withoutKeys(rest, field, isReplaced), values);
    }, record.values);
}

function withoutKeys(values: Values, field: string, isReplaced: (key: string) => boolean): Values {
  const value = values.get(field);
  if (Array.isArray(value)) {
    return value.some((item) => isReplaced(String(item))) ? new Map(values).set(field, value.filter((item) => !isReplaced(String(item)))) : values;
  }
  if (value === undefined || value === null || !isReplaced(String(value))) {
    return values;
  }
  return new Map([...values].filter(([name]) => name !== field));
}

function overlay(base: Values, change: OoObjectRecord, ends: readonly LinkEnd[]): Values {
  // A link and its foreign key are two ways to write the same thing.
  const replaced = new Set(ends.filter((e) => e.side.objectType === change.objectType && e.fields.some((f) => change.values.has(f))).flatMap((e) => e.fields));
  const kept = [...base].filter(([name]) => !replaced.has(name) || change.values.has(name));
  return withoutNulls(new Map([...kept, ...change.values]));
}

function withoutNulls(values: Values): Values {
  return new Map([...values].filter(([, value]) => value !== null));
}
