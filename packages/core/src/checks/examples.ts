import type { OoDiagnosticCode } from "../diagnosticCodes";
import { completeExample, exampleObjects, linkEnds, type LinkEnd } from "../examples";
import type { YamlPath } from "../locate";
import type { ObjectOntology, OoActionType, OoExample, OoExampleSetup, OoObjectRecord, OoObjectType, OoParameter, OoProperty, OoValidation } from "../model";
import { MAX_OBJECT_RECORDS } from "../limits";
import { usesNow } from "./cel";
import { typesFit } from "./references";
import type { Report } from "./report";
import { suggestion } from "./suggestion";
import { enumOf, listValues, typeHint, typeText, valueFits } from "./values";

export interface ExampleInputs {
  /** The place of each example in its list. */
  indexes: ReadonlyMap<OoExample, number>;
  atValue: Report;
  atKey: Report;
  /** Whether the part of the file at the path has an error, so that some of it may be missing from the model. */
  hasErrorIn: (path: YamlPath) => boolean;
}

/** What can be told about the examples without evaluating an expression. */
// Ontology: actionTypes.diagnoseDocument (REQ-077)
export function checkExamples(ontology: ObjectOntology, inputs: ExampleInputs): void {
  const ends = linkEnds(ontology);
  // With a type or a link missing from the model, a value that is right would be reported.
  const hasTypes = !["objectTypes", "interfaces", "linkTypes"].some((section) => inputs.hasErrorIn([section]));
  for (const action of ontology.actionTypes) {
    const { examples = [], exampleDefaults } = action;
    if (examples.length === 0 && !exampleDefaults) {
      continue;
    }
    const path = ["actionTypes", action.apiName];
    if (!inputs.hasErrorIn([...path, "validations"])) {
      checkExpectations(action, inputs);
    }
    if (hasTypes && !inputs.hasErrorIn([...path, "parameters"])) {
      new ActionExamples(ontology, action, ends, inputs).check();
    }
  }
}

/** The values of the examples of one action type. */
class ActionExamples {
  private readonly path: YamlPath;
  private readonly actor: OoParameter | undefined;
  private readonly usesNow: OoValidation | undefined;
  /** The defaults belong to every example, but each mistake in them is reported once. */
  private readonly reported = new Set<string>();

  constructor(
    private readonly ontology: ObjectOntology,
    private readonly action: OoActionType,
    private readonly ends: readonly LinkEnd[],
    private readonly inputs: ExampleInputs,
  ) {
    this.path = ["actionTypes", action.apiName];
    this.actor = action.parameters.find((p) => p.from === "actor");
    this.usesNow = ontology.exprLanguage === "cel" ? action.validations.find((v) => v.expr !== undefined && usesNow(v.expr)) : undefined;
  }

  check(): void {
    const { exampleDefaults, examples = [] } = this.action;
    if (exampleDefaults) {
      this.checkSetup(exampleDefaults, [...this.path, "exampleDefaults"]);
    }
    for (const example of examples) {
      const path = [...this.path, "examples", this.inputs.indexes.get(example) ?? 0];
      this.checkSetup(example, path);
      this.checkComplete(example, path);
    }
  }

  private report(path: YamlPath, message: string, code: OoDiagnosticCode, isKey = false): void {
    const id = JSON.stringify([path, code]);
    if (!this.reported.has(id)) {
      this.reported.add(id);
      (isKey ? this.inputs.atKey : this.inputs.atValue)(path, message, code, "error");
    }
  }

  /** What is wrong with the values themselves, wherever they are written. */
  private checkSetup(setup: OoExampleSetup, path: YamlPath): void {
    for (const [id, value] of setup.input) {
      const at = [...path, "input", id];
      const parameter = this.action.parameters.find((p) => p.id === id);
      if (!parameter) {
        const names = this.action.parameters.filter((p) => p !== this.actor).map((p) => p.id);
        this.report(at, `${this.action.apiName} has no parameter "${id}".${suggestion(id, names)}`, "reference-unknown", true);
      } else if (parameter === this.actor) {
        this.report(at, `Write actor instead of input: ${id} is filled by the server.`, "example-actor-invalid", true);
      } else {
        this.checkValue(at, id, this.typeOf(parameter), value);
      }
    }
    if (setup.actor !== undefined) {
      const at = [...path, "actor"];
      if (this.actor) {
        this.checkValue(at, "actor", this.typeOf(this.actor), setup.actor);
      } else {
        this.report(at, `${this.action.apiName} has no parameter with from: actor, so an example cannot say who acts.`, "example-actor-invalid");
      }
    }
    if (setup.now !== undefined) {
      this.checkValue([...path, "now"], "now", { type: "timestamp", isArray: false }, setup.now);
    }
    this.checkGiven(setup.given ?? [], [...path, "given"]);
  }

  /** A parameter as the property whose values it takes: an object is written as its primary key. */
  private typeOf(parameter: OoParameter): Pick<OoProperty, "type" | "isArray" | "enumValues"> | undefined {
    if (parameter.type !== "objectRef") {
      return { type: parameter.type, isArray: parameter.isArray, enumValues: parameter.enumValues };
    }
    const keys = this.typesOf(parameter).map((t) => t.properties.find((p) => p.apiName === t.primaryKey)?.type);
    // The types that implement an interface may have keys of different types.
    return keys[0] && keys.every((type) => type === keys[0]) ? { type: keys[0], isArray: parameter.isArray } : undefined;
  }

  private typesOf({ objectType }: Pick<OoParameter, "objectType">): OoObjectType[] {
    return this.ontology.objectTypes.filter((t) => objectType !== undefined && (t.apiName === objectType || (!this.isObjectType(objectType) && typesFit(this.ontology, t.apiName, objectType))));
  }

  private isObjectType(name: string): boolean {
    return this.ontology.objectTypes.some((t) => t.apiName === name);
  }

  private checkValue(path: YamlPath, name: string, type: Pick<OoProperty, "type" | "isArray" | "enumValues"> | undefined, value: unknown): void {
    if (!type || value === null || value === undefined) {
      return;
    }
    const problem = valueProblem(name, type, value);
    if (problem) {
      this.report(problem.index === undefined ? path : [...path, problem.index], problem.message, "example-value-invalid");
    }
  }

  private checkGiven(given: readonly OoObjectRecord[], path: YamlPath): void {
    const places = new Map<string, number>();
    const seen = new Set<string>();
    for (const { objectType, values } of given) {
      const index = places.get(objectType) ?? 0;
      places.set(objectType, index + 1);
      const at = [...path, objectType, index];
      const type = this.ontology.objectTypes.find((t) => t.apiName === objectType);
      if (!type) {
        this.report([...path, objectType], `Unknown object type "${objectType}" in given.${suggestion(objectType, this.ontology.objectTypes.map((t) => t.apiName))}`, "reference-unknown", true);
        continue;
      }
      const key = values.get(type.primaryKey);
      if (key === undefined || key === null || key === "") {
        this.report(at, `A given ${objectType} needs its primary key "${type.primaryKey}".`, "object-key-missing");
        continue;
      }
      const id = JSON.stringify([objectType, String(key)]);
      if (seen.has(id)) {
        this.report([...at, type.primaryKey], `${objectType} ${String(key)} is in given twice.`, "object-key-duplicate");
      }
      seen.add(id);
      const links = this.ends.filter((e) => e.side.objectType === objectType);
      for (const [field, value] of values) {
        const property = type.properties.find((p) => p.apiName === field);
        const link = links.find((e) => e.side.name === field);
        if (link) {
          this.checkLink([...at, field], link, value);
        } else if (property) {
          this.checkValue([...at, field], `${objectType}.${field}`, property, value);
        } else {
          const names = [...type.properties.map((p) => p.apiName), ...links.map((e) => e.side.name)];
          this.report([...at, field], `${objectType} has no property or link named "${field}".${suggestion(field, names)}`, "property-unknown", true);
        }
      }
    }
  }

  /** A list may be written for one object too, as long as it has one. */
  private checkLink(path: YamlPath, { side, other }: LinkEnd, value: unknown): void {
    const target = this.ontology.objectTypes.find((t) => t.apiName === other.objectType);
    const type = target?.properties.find((p) => p.apiName === target.primaryKey)?.type;
    const name = `${side.objectType}.${side.name}`;
    if (side.cardinality === "one" && Array.isArray(value) && value.length > 1) {
      this.report(path, `${name} links to one ${other.objectType}, but this is a list of ${value.length}.`, "example-value-invalid");
    } else if (type) {
      this.checkValue(path, name, { type, isArray: Array.isArray(value) }, value);
    }
  }

  /** What can only be told with the defaults and the data in place. */
  private checkComplete(example: OoExample, path: YamlPath): void {
    const complete = completeExample(this.action, example);
    const from = (isOwn: boolean): YamlPath => (isOwn ? path : [...this.path, "exampleDefaults"]);
    const missing = this.action.parameters.filter((p) => p.required && p !== this.actor && !complete.input.has(p.id)).map((p) => p.id);
    if (missing.length > 0) {
      this.report(path, `Example "${example.name}" has no ${missing.join(", ")}. Write ${missing.length > 1 ? "them" : "it"} in input or exampleDefaults.`, "example-input-missing");
    }
    if (this.actor && complete.actor === undefined && !complete.input.has(this.actor.id)) {
      this.report(path, `Write actor: ${this.actor.id} is filled by the server, not an input.`, "example-actor-invalid");
    }
    if (this.usesNow && complete.now === undefined) {
      this.report(path, `${labelOf(this.usesNow)} uses now. Write now in the example.`, "example-now-missing");
    }
    // Past the limit, an object may be among those that were not read.
    if (this.inputs.hasErrorIn(["objects"]) || this.ontology.objects.length >= MAX_OBJECT_RECORDS) {
      return;
    }
    const keys = new Set(exampleObjects(this.ontology, complete.given).map((o) => this.idOf(o)));
    const checkKeys = (at: YamlPath, types: readonly OoObjectType[], value: unknown): void => {
      (Array.isArray(value) ? value : [value]).forEach((item: unknown, index) => {
        const isKey = item !== undefined && item !== null && types.some((t) => valueFits(t.properties.find((p) => p.apiName === t.primaryKey)?.type ?? "string", item));
        if (isKey && !types.some((t) => keys.has(JSON.stringify([t.apiName, String(item)])))) {
          this.report(Array.isArray(value) ? [...at, index] : at, `There is no ${types.map((t) => t.apiName).join(" or ")} "${String(item)}" in objects or given.`, "example-object-missing");
        }
      });
    };
    for (const parameter of this.action.parameters.filter((p) => p.type === "objectRef" && p !== this.actor)) {
      checkKeys([...from(example.input.has(parameter.id)), "input", parameter.id], this.typesOf(parameter), complete.input.get(parameter.id));
    }
    if (this.actor) {
      checkKeys([...from(example.actor !== undefined), "actor"], this.typesOf(this.actor), complete.actor);
    }
    this.checkGivenLinks(complete.given, [...from(example.given !== undefined), "given"], checkKeys);
  }

  private checkGivenLinks(given: readonly OoObjectRecord[], path: YamlPath, checkKeys: (at: YamlPath, types: readonly OoObjectType[], value: unknown) => void): void {
    const places = new Map<string, number>();
    for (const { objectType, values } of given) {
      const index = places.get(objectType) ?? 0;
      places.set(objectType, index + 1);
      for (const end of this.ends.filter((e) => e.side.objectType === objectType)) {
        const types = this.ontology.objectTypes.filter((t) => t.apiName === end.other.objectType);
        end.fields.filter((field) => values.has(field)).forEach((field) => checkKeys([...path, objectType, index, field], types, values.get(field)));
      }
    }
  }

  private idOf({ objectType, values }: OoObjectRecord): string {
    const key = this.ontology.objectTypes.find((t) => t.apiName === objectType)?.primaryKey ?? "";
    return JSON.stringify([objectType, String(values.get(key))]);
  }
}

function valueProblem(name: string, type: Pick<OoProperty, "type" | "isArray" | "enumValues">, value: unknown): { message: string; index?: number } | undefined {
  if (Array.isArray(value) !== type.isArray) {
    return { message: `${name} must be ${typeText(type)}, but this is ${Array.isArray(value) ? "a list" : "one value"}.` };
  }
  const allowed = enumOf(type);
  const items: unknown[] = Array.isArray(value) ? value : [value];
  for (const [position, item] of items.entries()) {
    const index = type.isArray ? { index: position } : {};
    if (!valueFits(type.type, item)) {
      return { message: `${name} must be ${typeText({ ...type, isArray: false })}, but is ${JSON.stringify(item) ?? "not one value"}.${typeHint(type.type)}`, ...index };
    }
    if (allowed && !allowed.includes(String(item))) {
      return { message: `"${String(item)}" is not a value of ${name}. Use one of: ${listValues(allowed)}.`, ...index };
    }
  }
  return undefined;
}

function labelOf(validation: OoValidation): string {
  return validation.id ?? `"${validation.description}"`;
}

function checkExpectations(action: OoActionType, { indexes, atValue, atKey }: ExampleInputs): void {
  const { examples = [], validations } = action;
  const ids = validations.flatMap((v) => v.id ?? []);
  let isComplete = examples.length > 0;
  for (const example of examples) {
    if (example.expect?.outcome !== "rejected") {
      isComplete &&= example.expect !== undefined;
      continue;
    }
    for (const id of example.expect.rejectedBy.filter((name) => !ids.includes(name))) {
      isComplete = false;
      const list = ["actionTypes", action.apiName, "examples", indexes.get(example) ?? 0, "expect", "rejectedBy"];
      atValue([...list, example.expect.rejectedBy.indexOf(id)], `${action.apiName} has no validation "${id}".${suggestion(id, ids)}`, "example-rejected-by-unknown", "error");
    }
  }
  if (!isComplete) {
    return;
  }
  const rejects = (example: OoExample, { id }: OoValidation): boolean => example.expect?.outcome === "rejected" && id !== undefined && example.expect.rejectedBy.includes(id);
  const neverFalse = validations.filter((v) => !examples.some((e) => rejects(e, v)));
  const neverTrue = validations.filter((v) => examples.every((e) => rejects(e, v)));
  const messages = [
    ...(neverFalse.length > 0 ? [`No example of ${action.apiName} is rejected by ${neverFalse.map(labelOf).join(", ")}.`] : []),
    ...(neverTrue.length > 0 ? [`No example of ${action.apiName} passes ${neverTrue.map(labelOf).join(", ")}.`] : []),
  ];
  if (messages.length > 0) {
    atKey(["actionTypes", action.apiName, "examples"], messages.join(" "), "validation-example-missing", "info");
  }
}
