import { referenceName, resolveReference, typesFit } from "../checks/references";
import { suggestion } from "../checks/suggestion";
import { findProperty, findSchemaType, type ObjectOntology, type OoActionType } from "../model";

/** `oont export states`: a Mermaid diagram of how actions change a property that `allowedFrom` names. */

/** A property with states, as `Booking.status`. */
interface Subject {
  typeName: string;
  property: string;
}

interface Transition {
  /** Undefined where an object comes into being. */
  from?: string;
  /** Undefined where it is deleted. */
  to?: string;
  action: string;
}

/** What one action does to the state of one object. */
interface Effect {
  /** The parameter, or the names of the object that the action creates. */
  names: string[];
  isNew: boolean;
  /** Undefined when no rule sets the state. */
  values?: readonly string[];
  isDeleted: boolean;
}

interface Machine {
  subject: Subject;
  states: string[];
  transitions: Transition[];
  /** Change the state, but do not say from which one. */
  withoutAllowedFrom: string[];
  /** Create an object without a state. */
  withoutState: string[];
}

const INDENT = "  ";
/** Words that Mermaid may read as something other than the name of a state, in one version or another. */
const MERMAID_WORDS: ReadonlySet<string> = new Set(
  "accdescr acctitle as choice class classdef click default direction end fork hide href join left note of over right scale start state statediagram style title".split(" "),
);
const MERMAID_NAME = /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$/;

const nameOf = ({ typeName, property }: Subject): string => `${typeName}.${property}`;

/** What is wrong with a property as `--type` takes it, or undefined. */
export function stateTypeProblem(ontology: ObjectOntology, name: string): string | undefined {
  const [typeName, property, ...rest] = name.split(".");
  if (!typeName || !property || rest.length > 0) {
    return `Write the object type and its property, such as Booking.status, instead of "${name}".`;
  }
  const type = findSchemaType(ontology, typeName);
  if (!type) {
    const names = [...ontology.objectTypes, ...ontology.interfaces].map((t) => t.apiName);
    return `The ontology has no object type or interface "${typeName}".${suggestion(typeName, names)}`;
  }
  return findProperty(ontology, typeName, property) ? undefined : `${typeName} has no property "${property}".${suggestion(property, type.properties.map((p) => p.apiName))}`;
}

/** Empty when no `allowedFrom` names a property, or none names the one in `type` (as `Booking.status`). */
// Ontology: actionTypes.exportOntology (REQ-082)
export function buildStateDiagram(ontology: ObjectOntology, type?: string): string {
  const named = subjects(ontology);
  const [typeName = "", property = ""] = type?.split(".") ?? [];
  const isNamed = named.some((s) => s.property === property && typesFit(ontology, s.typeName, typeName));
  const chosen = type === undefined ? named : isNamed ? [{ typeName, property }] : [];
  if (chosen.length === 0) {
    return "";
  }
  const machines = chosen.map((subject) => machineOf(ontology, subject));
  const lines = machines.length === 1 ? [`%% ${nameOf(machines[0].subject)}`, ...machineLines(machines[0])] : machines.flatMap(framedLines);
  return `${["stateDiagram-v2", ...lines.map((line) => INDENT + line)].join("\n")}\n`;
}

function subjects(ontology: ObjectOntology): Subject[] {
  const all = ontology.actionTypes.flatMap((action) =>
    (action.allowedFrom ?? []).flatMap(({ parameter, property }): Subject[] => {
      const typeName = action.parameters.find((p) => p.id === parameter)?.objectType;
      return typeName === undefined ? [] : [{ typeName, property }];
    }),
  );
  return [...new Map(all.map((subject) => [nameOf(subject), subject])).values()];
}

function machineOf(ontology: ObjectOntology, subject: Subject): Machine {
  const enumValues = findProperty(ontology, subject.typeName, subject.property)?.property.enumValues ?? [];
  const transitions: Transition[] = [];
  const withoutAllowedFrom = new Set<string>();
  const withoutState = new Set<string>();
  for (const action of ontology.actionTypes) {
    const { apiName } = action;
    const allowed = allowedStates(ontology, action, subject);
    for (const { names, isNew, values, isDeleted } of effectsOf(ontology, action, subject, enumValues, [...allowed.keys()])) {
      const from = names.map((name) => allowed.get(name)).find((states) => states !== undefined);
      if (isNew && !isDeleted) {
        values?.forEach((to) => transitions.push({ to, action: apiName }));
        if (!values) {
          withoutState.add(apiName);
        }
      } else if (!isNew && from) {
        transitions.push(...from.flatMap((state) => (isDeleted ? [{ from: state, action: apiName }] : (values ?? [state]).map((to) => ({ from: state, to, action: apiName })))));
      } else if (!isNew && (isDeleted || values)) {
        withoutAllowedFrom.add(apiName);
      }
    }
  }
  const used = transitions.flatMap(({ from, to }) => [from, to]).filter((state) => state !== undefined);
  return { subject, states: [...new Set([...enumValues, ...used])], transitions, withoutAllowedFrom: [...withoutAllowedFrom], withoutState: [...withoutState] };
}

/** The states that `allowedFrom` names, by parameter. */
function allowedStates(ontology: ObjectOntology, action: OoActionType, { typeName, property }: Subject): Map<string, readonly string[]> {
  const isSubject = (parameter: string): boolean => {
    const objectType = action.parameters.find((p) => p.id === parameter)?.objectType;
    return objectType !== undefined && typesFit(ontology, objectType, typeName);
  };
  return new Map((action.allowedFrom ?? []).filter((a) => a.property === property && isSubject(a.parameter)).map((a) => [a.parameter, a.values]));
}

/** The rules of an action run in order, so the last value counts. An object that `allowedFrom` names keeps its state when no rule changes it. */
function effectsOf(ontology: ObjectOntology, action: OoActionType, { typeName, property }: Subject, enumValues: readonly string[], allowed: readonly string[]): Effect[] {
  const valuesOf = (index: number): readonly string[] | undefined => {
    const { set } = action.rules[index];
    if (!Object.hasOwn(set, property)) {
      return undefined;
    }
    const value = set[property];
    if (!value.startsWith("$")) {
      return [value];
    }
    const source = resolveReference(action, index, value);
    return source?.kind === "parameter" && source.parameter.enumValues?.length ? source.parameter.enumValues : enumValues;
  };
  return action.rules.reduce<Effect[]>(
    (effects, rule, index) => {
      if (rule.objectType === undefined || !typesFit(ontology, rule.objectType, typeName)) {
        return effects;
      }
      const values = valuesOf(index);
      if (rule.op === "createObject") {
        const key = rule.set[ontology.objectTypes.find((t) => t.apiName === rule.objectType)?.primaryKey ?? ""];
        const names = [rule.as, key?.startsWith("$") ? referenceName(key) : undefined].filter((name) => name !== undefined);
        return [...effects, { names, isNew: true, values, isDeleted: false }];
      }
      if (rule.object === undefined || (rule.op !== "modifyObject" && rule.op !== "deleteObject")) {
        return effects;
      }
      const name = referenceName(rule.object);
      // The rule may name an interface, but the parameter an object of another type.
      const objectType = action.parameters.find((p) => p.id === name)?.objectType;
      if (objectType !== undefined && !typesFit(ontology, objectType, typeName)) {
        return effects;
      }
      const known = effects.find((effect) => effect.names.includes(name)) ?? { names: [name], isNew: false, isDeleted: false };
      const changed = { ...known, values: values ?? known.values, isDeleted: rule.op === "deleteObject" };
      return effects.includes(known) ? effects.map((effect) => (effect === known ? changed : effect)) : [...effects, changed];
    },
    allowed.map((name) => ({ names: [name], isNew: false, isDeleted: false })),
  );
}

/** A name that Mermaid accepts for each state: the state itself where it can be. */
function mermaidNames(states: readonly string[], prefix: string): ReadonlyMap<string, string> {
  const canBeName = (state: string): boolean => MERMAID_NAME.test(state) && !MERMAID_WORDS.has(state.toLowerCase());
  const taken = new Set(states);
  return new Map(
    states.map((state, index) => {
      if (canBeName(state)) {
        return [state, prefix + state];
      }
      const free = (name: string): string => (taken.has(name) ? free(`${name}x`) : name);
      return [state, prefix + free(`state${index + 1}`)];
    }),
  );
}

const oneLine = (text: string): string => text.replace(/\s+/g, " ");
/** Mermaid reads these as its own marks, also inside quotes. */
const label = (text: string): string => `"${oneLine(text).replace(/[#<>[\]%]/g, (mark) => `#${mark.charCodeAt(0)};`).replaceAll('"', "#quot;")}"`;

function machineLines({ states, transitions, withoutAllowedFrom, withoutState }: Machine, prefix = ""): string[] {
  const names = mermaidNames(states, prefix);
  const end = (state: string | undefined): string => (state === undefined ? "[*]" : (names.get(state) ?? state));
  const declared = states.filter((state) => names.get(state) !== state);
  const drawn = new Set([...declared, ...transitions.flatMap(({ from, to }) => [from, to])]);
  const ends = states.filter((state) => !transitions.some(({ from, to }) => from === state && to !== state));
  const note = (text: string, items: readonly string[]): string[] => (items.length > 0 ? [`%% ${text}: ${items.map(oneLine).join(", ")}`] : []);
  return [
    ...declared.map((state) => `state ${label(state)} as ${end(state)}`),
    ...new Set(transitions.map(({ from, to, action }) => `${end(from)} --> ${end(to)}: ${action}`)),
    ...states.filter((state) => !drawn.has(state)).map(end),
    ...note("Not drawn (no allowedFrom)", withoutAllowedFrom),
    ...note("Not drawn (sets no state)", withoutState),
    ...note(withoutAllowedFrom.length > 0 ? "No drawn action leaves" : "No action leaves", ends),
  ];
}

/** Several properties share one diagram, where every name has to be different. */
function framedLines(machine: Machine): string[] {
  const name = `${machine.subject.typeName}_${machine.subject.property}`;
  return [`state ${label(nameOf(machine.subject))} as ${name} {`, ...machineLines(machine, `${name}_`).map((line) => INDENT + line), "}"];
}
