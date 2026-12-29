import { referenceName, typesFit } from "../checks/references";
import { readSetValue } from "../checks/values";
import { exampleObjects, type CompleteExample } from "../examples";
import { foreignKeyEnd, type ObjectOntology, type OoActionType, type OoCardinality, type OoLinkType, type OoObjectRecord, type OoObjectType, type OoProperty, type OoRule } from "../model";

/** The objects of each type: their properties, and each link on one side only. */
export type CaseData = Record<string, Array<Record<string, unknown>>>;

/** Why the rules alone do not say what the data is afterwards. */
export class Undetermined extends Error {}

interface Item {
  type: OoObjectType;
  /** Undefined when the system makes it. */
  key: unknown;
  values: Map<string, unknown>;
}

interface Holder {
  end: "from" | "to";
  name: string;
  cardinality: OoCardinality;
  foreignKey: OoProperty | undefined;
}

/** The end whose objects have the link in the output: the one with a single object, else `from`. */
function holderOf(ontology: ObjectOntology, link: OoLinkType): Holder {
  const end = foreignKeyEnd(link) ?? (link.to.cardinality === "one" && link.from.cardinality === "many" ? "to" : "from");
  const { objectType, name, cardinality } = link[end];
  const type = ontology.objectTypes.find((t) => t.apiName === objectType);
  return { end, name, cardinality, foreignKey: link.foreignKey && type?.properties.find((p) => p.apiName === link.foreignKey?.property) };
}

function present(value: unknown): unknown[] {
  return (Array.isArray(value) ? value : [value]).filter((item) => item !== undefined && item !== null && item !== "");
}

/** The data of one example, which the rules of its action can change. It is made for one case and not shared. */
export class CaseWorld {
  private readonly items = new Map<string, Map<string, Item>>();
  private readonly links = new Map<string, Array<{ from: string; to: string }>>();
  private readonly ignored = new Set<string>();
  private created = 0;

  constructor(
    private readonly ontology: ObjectOntology,
    given: readonly OoObjectRecord[],
  ) {
    ontology.objectTypes.forEach((t) => this.items.set(t.apiName, new Map()));
    ontology.linkTypes.forEach((l) => this.links.set(l.apiName, []));
    const records = exampleObjects(ontology, given);
    for (const { objectType, values } of records) {
      const type = ontology.objectTypes.find((t) => t.apiName === objectType);
      if (type) {
        const own = new Map([...values].filter(([name, value]) => value !== null && type.properties.some((p) => p.apiName === name) && !this.isForeignKey(type, name)));
        this.itemsOf(objectType).set(String(values.get(type.primaryKey)), { type, key: values.get(type.primaryKey), values: own });
      }
    }
    records.forEach((record) => this.readLinks(record));
  }

  private itemsOf(typeName: string): Map<string, Item> {
    return this.items.get(typeName) ?? new Map<string, Item>();
  }

  private isForeignKey(type: OoObjectType, property: string): boolean {
    return this.linkOfForeignKey(type, property) !== undefined;
  }

  private linkOfForeignKey(type: OoObjectType, property: string): OoLinkType | undefined {
    return this.ontology.linkTypes.find((l) => l.foreignKey?.property === property && foreignKeyEnd(l) !== undefined && l.foreignKey.objectType === type.apiName);
  }

  private readLinks({ objectType, values }: OoObjectRecord): void {
    const type = this.ontology.objectTypes.find((t) => t.apiName === objectType);
    const own = String(values.get(type?.primaryKey ?? ""));
    for (const link of this.ontology.linkTypes) {
      const holder = foreignKeyEnd(link);
      for (const end of ["from", "to"] as const) {
        if (link[end].objectType === objectType) {
          const targets = [...present(values.get(link[end].name)), ...(holder === end ? present(values.get(link.foreignKey?.property ?? "")) : [])];
          targets.forEach((target) => this.addPair(link, end === "from" ? { from: own, to: String(target) } : { from: String(target), to: own }));
        }
      }
    }
  }

  private addPair(link: OoLinkType, pair: { from: string; to: string }): void {
    const pairs = this.links.get(link.apiName) ?? [];
    if (!pairs.some((p) => p.from === pair.from && p.to === pair.to)) {
      this.links.set(link.apiName, [...pairs, pair]);
    }
  }

  /** An object at this end has one link: the file says so, or its foreign key has room for one. */
  private hasOneLink(link: OoLinkType, end: "from" | "to"): boolean {
    const holder = holderOf(this.ontology, link);
    return link[end].cardinality === "one" || (holder.end === end && holder.foreignKey !== undefined && !holder.foreignKey.isArray);
  }

  /** Where an end allows one object, a new link takes the place of the old one. */
  private connect(link: OoLinkType, pair: { from: string; to: string }): void {
    const [oneFrom, oneTo] = [this.hasOneLink(link, "from"), this.hasOneLink(link, "to")];
    const kept = (this.links.get(link.apiName) ?? []).filter((p) => !(oneFrom && p.from === pair.from) && !(oneTo && p.to === pair.to));
    this.links.set(link.apiName, kept);
    this.addPair(link, pair);
  }

  /** Throws Undetermined when the rules leave something open. */
  apply(action: OoActionType, { input, actor }: CompleteExample): void {
    if (action.rules.length === 0) {
      throw new Undetermined("The action type has no rules.");
    }
    const named = new Map<string, unknown>(input);
    action.parameters.filter((p) => p.from === "actor").forEach((p) => named.set(p.id, actor));
    const aliases = new Map<string, { id: string; key: unknown }>();
    for (const rule of action.rules) {
      const what = `${rule.op} ${rule.objectType ?? rule.linkType ?? ""}`;
      if (rule.description !== undefined) {
        throw new Undetermined(`${what} says more in words: ${rule.description}`);
      }
      new RuleRun(this, rule, what, named, aliases).run();
    }
  }

  create(type: OoObjectType, key: unknown, what: string): { id: string; item: Item } {
    const property = type.properties.find((p) => p.apiName === type.primaryKey);
    if (key === undefined && !property?.generated) {
      throw new Undetermined(`${what} does not set the primary key.`);
    }
    // No key of a file can start with this character.
    const id = key === undefined ? `\u0000${++this.created}` : String(key);
    if (this.itemsOf(type.apiName).has(id)) {
      throw new Undetermined(`${what}: ${id} is already there.`);
    }
    const item: Item = { type, key, values: new Map() };
    this.itemsOf(type.apiName).set(id, item);
    return { id, item };
  }

  ignoreGenerated(type: OoObjectType, written: ReadonlySet<string>): void {
    type.properties.filter((p) => p.generated && !written.has(p.apiName)).forEach((p) => this.ignored.add(`${type.apiName}.${p.apiName}`));
  }

  /** The object of the type, or of one that implements the interface. */
  find(typeName: string, id: string): Item | undefined {
    const own = this.itemsOf(typeName).get(id);
    if (own) {
      return own;
    }
    const implementing = this.ontology.objectTypes.filter((t) => t.apiName !== typeName && typesFit(this.ontology, t.apiName, typeName));
    const found = implementing.flatMap((t) => this.itemsOf(t.apiName).get(id) ?? []);
    if (found.length > 1) {
      throw new Undetermined(`${id} can be ${found.map((item) => item.type.apiName).join(" or ")}: both implement ${typeName}.`);
    }
    return found[0];
  }

  setValue(item: Item, id: string, property: string, value: unknown): void {
    const link = this.linkOfForeignKey(item.type, property);
    if (!link) {
      item.values.set(property, value);
      return;
    }
    const end = foreignKeyEnd(link) ?? "from";
    this.links.set(link.apiName, (this.links.get(link.apiName) ?? []).filter((p) => p[end] !== id));
    present(value).forEach((target) => this.connect(link, end === "from" ? { from: id, to: String(target) } : { from: String(target), to: id }));
  }

  remove(item: Item, id: string, what: string): void {
    const isLinked = this.ontology.linkTypes.some((link) =>
      (this.links.get(link.apiName) ?? []).some((p) => (link.from.objectType === item.type.apiName && p.from === id) || (link.to.objectType === item.type.apiName && p.to === id)),
    );
    if (isLinked) {
      throw new Undetermined(`${what}: ${id} has links, and the rules do not say what happens to them.`);
    }
    this.itemsOf(item.type.apiName).delete(id);
  }

  changeLink(rule: OoRule, what: string, from: readonly string[], to: readonly string[]): void {
    const link = this.ontology.linkTypes.find((l) => l.apiName === rule.linkType);
    if (!link) {
      return;
    }
    const missing = [...from.filter((id) => !this.find(link.from.objectType, id)), ...to.filter((id) => !this.find(link.to.objectType, id))];
    if (missing.length > 0) {
      throw new Undetermined(`${what}: there is no ${missing.join(", ")}.`);
    }
    for (const pair of from.flatMap((f) => to.map((t) => ({ from: f, to: t })))) {
      if (rule.op === "createLink") {
        this.connect(link, pair);
      } else {
        this.links.set(link.apiName, (this.links.get(link.apiName) ?? []).filter((p) => p.from !== pair.from || p.to !== pair.to));
      }
    }
  }

  /** `Type.link` for each link that the data has as a list. The order of such a list says nothing. */
  get listsOfLinks(): string[] {
    return this.ontology.linkTypes.flatMap((link) => {
      const holder = holderOf(this.ontology, link);
      return holder.cardinality === "many" ? [holder.name, ...(holder.foreignKey?.isArray ? [holder.foreignKey.apiName] : [])].map((name) => `${link[holder.end].objectType}.${name}`) : [];
    });
  }

  objectType(name: string | undefined): OoObjectType | undefined {
    return this.ontology.objectTypes.find((t) => t.apiName === name);
  }

  get ignoredFields(): string[] {
    return [...this.ignored];
  }

  toData(): CaseData {
    return Object.fromEntries(this.ontology.objectTypes.map((type) => [type.apiName, [...this.itemsOf(type.apiName)].map(([id, item]) => this.toObject(type, id, item))]));
  }

  private toObject(type: OoObjectType, id: string, { key, values }: Item): Record<string, unknown> {
    const properties = type.properties.filter((p) => values.has(p.apiName)).map((p): [string, unknown] => [p.apiName, values.get(p.apiName)]);
    const links = this.ontology.linkTypes.flatMap((link): Array<[string, unknown]> => {
      const holder = holderOf(this.ontology, link);
      const other = holder.end === "from" ? "to" : "from";
      const targets = link[holder.end].objectType === type.apiName ? (this.links.get(link.apiName) ?? []).filter((p) => p[holder.end] === id).map((p) => p[other]) : [];
      if (targets.length === 0) {
        return [];
      }
      const keys = targets.map((target) => this.keyOf(link[other].objectType, target, `${type.apiName} ${key === undefined ? "" : String(key)}`.trim()));
      const { foreignKey } = holder;
      return [
        ...(foreignKey ? [[foreignKey.apiName, foreignKey.isArray ? keys.map((k) => typed(foreignKey, k)) : typed(foreignKey, keys[0])] as [string, unknown]] : []),
        [holder.name, holder.cardinality === "many" ? keys : keys[0]],
      ];
    });
    return Object.fromEntries([...properties, ...links]);
  }

  private keyOf(typeName: string, id: string, holder: string): unknown {
    const item = this.itemsOf(typeName).get(id);
    if (item && item.key === undefined) {
      throw new Undetermined(`${holder} links to an object whose key the system makes.`);
    }
    return item?.key ?? id;
  }
}

/** The key as the property that stores it has it. */
function typed(property: Pick<OoProperty, "type">, value: unknown): unknown {
  if (property.type === "string") {
    return String(value);
  }
  return typeof value === "string" ? readSetValue(value) : value;
}

/** One rule of the action. */
class RuleRun {
  constructor(
    private readonly world: CaseWorld,
    private readonly rule: OoRule,
    private readonly what: string,
    private readonly input: ReadonlyMap<string, unknown>,
    /** The names that `as` gives; this run may add one. */
    private readonly aliases: Map<string, { id: string; key: unknown }>,
  ) {}

  run(): void {
    switch (this.rule.op) {
      case "createObject":
        this.create();
        return;
      case "modifyObject":
      case "deleteObject":
        this.change();
        return;
      default:
        if (this.rule.from === undefined || this.rule.to === undefined) {
          throw new Undetermined(`${this.what} does not say which objects.`);
        }
        this.world.changeLink(this.rule, this.what, this.idsOf(this.rule.from), this.idsOf(this.rule.to));
    }
  }

  private create(): void {
    const type = this.world.objectType(this.rule.objectType);
    if (!type) {
      throw new Undetermined(`${this.what}: the type of the new object is not known.`);
    }
    const values = Object.entries(this.rule.set).flatMap(([name, text]): Array<[string, unknown]> => {
      const value = this.valueOf(type, name, text);
      return value === undefined ? [] : [[name, value]];
    });
    const { id, item } = this.world.create(type, values.find(([name]) => name === type.primaryKey)?.[1], this.what);
    values.forEach(([name, value]) => this.world.setValue(item, id, name, value));
    this.world.ignoreGenerated(type, new Set(values.map(([name]) => name)));
    if (this.rule.as !== undefined) {
      this.aliases.set(this.rule.as, { id, key: item.key });
    }
  }

  private change(): void {
    const { op, object, objectType = "", set } = this.rule;
    if (object === undefined) {
      throw new Undetermined(`${this.what} does not say which object.`);
    }
    for (const id of this.idsOf(object)) {
      const item = this.world.find(objectType, id);
      if (!item) {
        throw new Undetermined(`${this.what}: there is no ${id}.`);
      }
      if (op === "deleteObject") {
        this.world.remove(item, id, this.what);
        continue;
      }
      for (const [name, text] of Object.entries(set)) {
        const value = this.valueOf(item.type, name, text);
        if (value === undefined) {
          throw new Undetermined(`${this.what} sets ${name} to ${referenceName(text)}, which the example does not pass: the old value may stay or go.`);
        }
        if (name === item.type.primaryKey && String(value) !== id) {
          throw new Undetermined(`${this.what} changes the primary key.`);
        }
        this.world.setValue(item, id, name, value);
      }
    }
  }

  private idsOf(reference: string): string[] {
    const name = referenceName(reference);
    const alias = this.aliases.get(name);
    if (alias !== undefined) {
      return [alias.id];
    }
    if (!this.input.has(name)) {
      throw new Undetermined(`${this.what} uses ${name}, which the example does not pass.`);
    }
    return present(this.input.get(name)).map(String);
  }

  private valueOf(type: OoObjectType, name: string, text: string): unknown {
    if (!text.startsWith("$")) {
      const property = type.properties.find((p) => p.apiName === name);
      return property ? typed(property, text) : text;
    }
    const alias = this.aliases.get(text.slice(1));
    if (alias === undefined) {
      return this.input.get(text.slice(1));
    }
    if (alias.key === undefined) {
      throw new Undetermined(`${this.what} uses the key of ${text.slice(1)}, which the system makes.`);
    }
    return alias.key;
  }
}
