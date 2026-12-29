import type { Node } from "yaml";
import { completeExample, exampleObjects, linkEnds, type CompleteExample } from "../examples";
import { MAX_EXAMPLE_STEPS, MAX_OBJECT_RECORDS } from "../limits";
import type { YamlPath } from "../locate";
import type { ObjectOntology, OoActionType, OoExample, OoObjectRecord, OoPropertyType, OoValidation } from "../model";
import { Budget, celValue, createEvaluator, type CompiledExpression, type Evaluator, type Outcome, type Values } from "./celEvaluator";
import { identityOf, type CelObject, type ExprObjectType, type ExprType } from "./celEnvironment";
import { typeTable, variablesOf } from "./expressions";
import type { Report } from "./report";

export interface EvaluationInputs {
  exprNodes: ReadonlyMap<OoValidation, Node>;
  exampleIndexes: ReadonlyMap<OoExample, number>;
  atKey: Report;
  atValue: Report;
  hasErrorIn: (path: YamlPath) => boolean;
  hasErrorAt: (node: Node | undefined) => boolean;
}

const MAX_EXPRESSION_IN_MESSAGE = 200;
/** A turn of a loop counts once more for every so many characters of the longest text. */
const LONG_TEXT = 1000;

/** Runs the examples through the expressions, and tells where the result is not the one they expect. */
// Ontology: actionTypes.diagnoseDocument (REQ-078)
export function evaluateExamples(ontology: ObjectOntology, inputs: EvaluationInputs): void {
  const actions = ontology.actionTypes.filter((a) => a.examples?.length && a.validations.length > 0);
  if (ontology.exprLanguage !== "cel") {
    for (const { apiName } of inputs.hasErrorIn(["exprLanguage"]) ? [] : actions) {
      const message = `The examples of ${apiName} were not compared with its validations, because the file does not say exprLanguage: cel.`;
      inputs.atKey(["actionTypes", apiName, "examples"], message, "example-not-evaluated", "info");
    }
    return;
  }
  // Without all types, links and objects, the result would say nothing about the file.
  if (["objectTypes", "interfaces", "linkTypes", "objects"].some((section) => inputs.hasErrorIn([section]))) {
    return;
  }
  if (ontology.objects.length >= MAX_OBJECT_RECORDS) {
    for (const { apiName } of actions) {
      const message = `The examples of ${apiName} were not compared with its validations, because only the first ${MAX_OBJECT_RECORDS} objects of the file are read.`;
      inputs.atKey(["actionTypes", apiName, "examples"], message, "example-not-evaluated", "info");
    }
    return;
  }
  const budget = new Budget(MAX_EXAMPLE_STEPS, 1 + Math.floor(longestText(ontology) / LONG_TEXT));
  const types = typeTable(ontology, () => false);
  const evaluator = createEvaluator(types, budget);
  const data = new ExampleData(ontology, evaluator, types, budget);
  for (const action of actions) {
    const path = ["actionTypes", action.apiName];
    if (!["parameters", "exampleDefaults"].some((field) => inputs.hasErrorIn([...path, field]))) {
      evaluateAction(action, { ...inputs, evaluator, data });
    }
  }
}

function longestText({ objects, actionTypes }: ObjectOntology): number {
  const setups = actionTypes.flatMap((a) => [...(a.exampleDefaults ? [a.exampleDefaults] : []), ...(a.examples ?? [])]);
  const records = [...objects, ...setups.flatMap((s) => s.given ?? [])].map((o) => o.values);
  const values = [...records, ...setups.map((s) => s.input)].flatMap((v) => [...v.values()].flat());
  const texts = [...values, ...actionTypes.flatMap((a) => a.validations.map((v) => v.expr))];
  return texts.reduce<number>((longest, text) => (typeof text === "string" ? Math.max(longest, text.length) : longest), 0);
}

interface ActionInputs extends EvaluationInputs {
  evaluator: Evaluator;
  data: ExampleData;
}

interface Condition {
  validation: OoValidation;
  expr: string;
  compiled: CompiledExpression;
}

function evaluateAction(action: OoActionType, { evaluator, data, exprNodes, exampleIndexes, atKey, atValue, hasErrorIn, hasErrorAt }: ActionInputs): void {
  const variables = variablesOf(action);
  const skipped: string[] = [];
  const conditions = action.validations.flatMap((validation): Condition[] => {
    const expr = validation.expr?.trim();
    if (!expr) {
      skipped.push(`${labelOf(validation)} (no expr)`);
      return [];
    }
    if (hasErrorAt(exprNodes.get(validation))) {
      return []; // Its own diagnostic says why.
    }
    const compiled = evaluator.compile(expr, variables);
    if (!compiled) {
      skipped.push(`${labelOf(validation)} (too deeply nested)`);
      return [];
    }
    if (compiled.usesMatches) {
      skipped.push(`${labelOf(validation)} (uses matches)`);
      return [];
    }
    return [{ validation, expr, compiled }];
  });
  let isStopped = false;
  for (const example of action.examples ?? []) {
    const path = ["actionTypes", action.apiName, "examples", exampleIndexes.get(example) ?? 0];
    if (!example.expect || hasErrorIn(path)) {
      continue;
    }
    const values = data.valuesFor(action, completeExample(action, example));
    const results = values ? conditions.map((condition) => ({ condition, outcome: condition.compiled.run(values.inputs, values.now) })) : [];
    if (!values || results.some(({ outcome }) => outcome.kind === "stopped")) {
      isStopped = true;
      break;
    }
    const at = [...path, "expect"];
    const failures = results.flatMap(({ condition, outcome }) => (outcome.kind === "error" ? [`${labelOf(condition.validation)} failed: ${outcome.message}`] : []));
    if (failures.length > 0) {
      atValue(at, `Example "${example.name}": ${failures.join(" ")}`, "example-expr-error", "error");
    }
    const differences = results.flatMap((result) => differenceOf(example, result));
    if (differences.length > 0) {
      atValue(at, `Example "${example.name}" expects ${expectationText(example)}, but ${differences.join("; ")}.`, "example-mismatch", "error");
    }
  }
  const notes = [
    ...(skipped.length > 0 ? [`${skipped.length} of ${action.validations.length} validations of ${action.apiName} were not compared with its examples: ${skipped.join(", ")}.`] : []),
    ...(isStopped ? [`Not all examples of ${action.apiName} were compared with its validations: the examples of the file take more than ${MAX_EXAMPLE_STEPS.toLocaleString("en-US")} steps.`] : []),
  ];
  if (notes.length > 0) {
    atKey(["actionTypes", action.apiName, "examples"], notes.join(" "), "example-not-evaluated", "info");
  }
}

function differenceOf({ expect }: OoExample, { condition: { validation, expr }, outcome }: { condition: Condition; outcome: Outcome }): string[] {
  const isExpected = expect?.outcome !== "rejected" || validation.id === undefined || !expect.rejectedBy.includes(validation.id);
  if (outcome.kind !== "value" || outcome.value === isExpected) {
    return [];
  }
  return [`${labelOf(validation)} is ${outcome.value}: ${expressionInMessage(expr)}${outcome.details ? ` (${outcome.details})` : ""}`];
}

/** The expression on one line, cut when it is long. */
export function expressionInMessage(expr: string): string {
  const text = expr.replace(/\s+/g, " ");
  return text.length > MAX_EXPRESSION_IN_MESSAGE ? `${text.slice(0, MAX_EXPRESSION_IN_MESSAGE)}...` : text;
}

function expectationText({ expect }: OoExample): string {
  return expect?.outcome === "rejected" ? `rejectedBy: [${expect.rejectedBy.join(", ")}]` : "accepted";
}

function labelOf({ id, description }: OoValidation): string {
  return id ?? `"${description}"`;
}

type ObjectsByType = ReadonlyMap<string, ReadonlyMap<string, CelObject>>;

/** The objects of an example, linked in both directions. */
class ExampleData {
  /** Most examples start from the same data. */
  private last: { given: readonly OoObjectRecord[]; objects: ObjectsByType } | undefined;

  constructor(
    private readonly ontology: ObjectOntology,
    private readonly evaluator: Evaluator,
    private readonly types: ReadonlyMap<string, ExprObjectType>,
    private readonly budget: Budget,
  ) {}

  /** The variables of the expressions; undefined when there are more objects than the limit allows. */
  valuesFor(action: OoActionType, { input, actor, now, given }: CompleteExample): { inputs: Values; now?: unknown } | undefined {
    const objects = this.objectsFor(given);
    if (!objects) {
      return undefined;
    }
    const values = action.parameters.flatMap((parameter): Array<[string, unknown]> => {
      const written = parameter.from === "actor" ? actor : input.get(parameter.id);
      return written === undefined ? [] : [[parameter.id, this.valueOf(parameter, written, objects)]];
    });
    return { inputs: new Map(values), ...(now === undefined ? {} : { now: celValue({ type: "timestamp", isArray: false }, now) }) };
  }

  private valueOf(parameter: ExprType, written: unknown, objects: ObjectsByType): unknown {
    const { type, isArray, objectType } = parameter;
    if (type !== "objectRef" || objectType === undefined) {
      return celValue(parameter, written);
    }
    const find = (key: unknown): CelObject | undefined => objects.get(objectType)?.get(String(key)) ?? this.asInterface(objectType, String(key), objects);
    return isArray && Array.isArray(written) ? written.flatMap((key) => find(key) ?? []) : find(written);
  }

  /** The object as its interface shows it. It stays the same object for `==`. */
  private asInterface(name: string, key: string, objects: ObjectsByType): CelObject | undefined {
    const typeName = [...objects.keys()].find((t) => this.types.get(t)?.interfaces?.includes(name) && objects.get(t)?.has(key));
    const object = typeName === undefined ? undefined : objects.get(typeName)?.get(key);
    if (typeName === undefined || !object) {
      return undefined;
    }
    const fields = [...(this.types.get(name)?.fields?.keys() ?? [])].filter((field) => object[field] !== undefined);
    return Object.assign(this.evaluator.newObject(name, idOf(typeName, key)), Object.fromEntries(fields.map((field) => [field, object[field]])));
  }

  private objectsFor(given: readonly OoObjectRecord[]): ObjectsByType | undefined {
    if (this.last && (this.last.given === given || (this.last.given.length === 0 && given.length === 0))) {
      return this.last.objects;
    }
    try {
      this.budget.spend(this.ontology.objects.length + given.length);
    } catch {
      return undefined;
    }
    const objects = this.link(exampleObjects(this.ontology, given));
    this.last = { given, objects };
    return objects;
  }

  private link(records: readonly OoObjectRecord[]): ObjectsByType {
    const { objectTypes } = this.ontology;
    const objects = new Map(objectTypes.map((t) => [t.apiName, new Map<string, CelObject>()]));
    const ends = linkEnds(this.ontology);
    const keyed = records.flatMap((record) => {
      const type = objectTypes.find((t) => t.apiName === record.objectType);
      return type ? [{ type, key: String(record.values.get(type.primaryKey)), values: record.values }] : [];
    });
    for (const { type, key, values } of keyed) {
      const written = type.properties.filter((p) => values.get(p.apiName) !== undefined && values.get(p.apiName) !== null);
      const properties = Object.fromEntries(written.map((p) => [p.apiName, celValue(p, values.get(p.apiName))]));
      objects.get(type.apiName)?.set(key, Object.assign(this.evaluator.newObject(type.apiName, idOf(type.apiName, key)), properties));
    }
    const linked = new Map(ends.map((end) => [end.id, new Map<string, Set<string>>()]));
    const add = (endId: string, from: string, to: string): void => {
      const targets = linked.get(endId);
      targets?.set(from, (targets.get(from) ?? new Set<string>()).add(to));
    };
    for (const { type, key, values } of keyed) {
      for (const end of ends.filter((e) => e.side.objectType === type.apiName)) {
        for (const target of end.fields.flatMap((field) => values.get(field) ?? [])) {
          add(end.id, key, String(target));
          add(end.otherId, String(target), key);
        }
      }
    }
    for (const { id, side, other, fields } of ends) {
      const foreignKey = fields.find((field) => field !== side.name);
      for (const [key, object] of objects.get(side.objectType) ?? []) {
        const targets = [...(linked.get(id)?.get(key) ?? [])].flatMap((target) => objects.get(other.objectType)?.get(target) ?? []);
        if (side.cardinality === "many") {
          Object.assign(object, { [side.name]: targets });
        } else if (targets.length > 0) {
          Object.assign(object, { [side.name]: targets[0] });
        }
        this.fillForeignKey(object, side.objectType, foreignKey, targets);
      }
    }
    return objects;
  }

  /** A link that is written by its name, or from the other side, has a foreign key too. */
  private fillForeignKey(object: CelObject, typeName: string, foreignKey: string | undefined, targets: readonly CelObject[]): void {
    const property = this.ontology.objectTypes.find((t) => t.apiName === typeName)?.properties.find((p) => p.apiName === foreignKey);
    if (!property || targets.length === 0 || object[property.apiName] !== undefined) {
      return;
    }
    const keys = targets.map((target) => keyValue(property.type, target));
    Object.assign(object, { [property.apiName]: property.isArray ? keys : keys[0] });
  }
}

/** The primary key of an object, as a property of this type has it. */
function keyValue(type: OoPropertyType, object: CelObject): unknown {
  const key = keyOf(object);
  return celValue({ type, isArray: false }, type === "integer" && /^-?\d+$/.test(key) ? Number(key) : key);
}

function idOf(typeName: string, key: string): string {
  return JSON.stringify([typeName, key]);
}

function keyOf(object: CelObject): string {
  return String((JSON.parse(identityOf(object) ?? '["", ""]') as unknown[])[1]);
}
