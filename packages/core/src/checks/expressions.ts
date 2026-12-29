import { isScalar, type Node } from "yaml";
import type { YamlPath } from "../locate";
import type { ObjectOntology, OoActionType, OoDiagnostic, OoProperty, OoValidation, SourceRange } from "../model";
import { createChecker, isReservedName, type ExpressionProblem } from "./cel";
import { PARAMS, type ExprObjectType, type ExprType } from "./celEnvironment";
import type { Report } from "./report";

export interface ExpressionInputs {
  /** The node of each expression that is written. */
  nodes: ReadonlyMap<OoValidation, Node>;
  /** Whether the part of the file at the path has an error, so that some of it may be missing from the model. */
  hasErrorIn: (path: YamlPath) => boolean;
  /** Reports at the key. */
  atKey: Report;
  /** Reports at the value. */
  atValue: Report;
}

/** The expressions of the validations, when the file says that they are CEL. */
// Ontology: actionTypes.diagnoseDocument (REQ-074, REQ-075)
export function checkExpressions(ontology: ObjectOntology, inputs: ExpressionInputs): OoDiagnostic[] {
  if (ontology.exprLanguage !== "cel") {
    return [];
  }
  checkNames(ontology, inputs);
  const check = createChecker(typeTable(ontology, inputs.hasErrorIn));
  return ontology.actionTypes.flatMap((action) => {
    const variables = variablesOf(action);
    const anyVariable = inputs.hasErrorIn(["actionTypes", action.apiName, "parameters"]);
    return action.validations.flatMap((validation): OoDiagnostic[] => {
      const { expr } = validation;
      const node = inputs.nodes.get(validation);
      if (!node || !expr?.trim()) {
        return [];
      }
      return check(expr, variables, { anyVariable }).map((problem) => ({
        message: problem.message,
        code: problem.code,
        severity: problem.code === "expr-constant" ? "warning" : "error",
        range: rangeInFile(node, expr, problem),
      }));
    });
  });
}

export function variablesOf(action: OoActionType): Map<string, ExprType> {
  return new Map(action.parameters.map((p) => [p.id, p]));
}

/**
 * The object types and interfaces as expressions see them. The checks take
 * only this table, so that types of other files can be added to it later.
 */
export function typeTable(ontology: ObjectOntology, hasErrorIn: ExpressionInputs["hasErrorIn"]): Map<string, ExprObjectType> {
  const table = new Map<string, ExprObjectType>();
  // A link that could not be read may be any name on any type.
  const hasAllLinks = !hasErrorIn(["linkTypes"]);
  const hasAllInterfaces = !hasErrorIn(["interfaces"]);
  const allInterfaces = ontology.interfaces.map((i) => i.apiName);
  for (const { apiName } of ontology.interfaces) {
    const extended = interfacesOf(ontology, [apiName]);
    const isWhole = hasAllInterfaces && hasAllLinks;
    table.set(apiName, {
      interfaces: hasAllInterfaces ? extended.map((i) => i.apiName) : allInterfaces,
      ...(isWhole ? { fields: new Map(extended.flatMap((i) => i.properties.map(field))) } : {}),
    });
  }
  for (const type of ontology.objectTypes) {
    const isRead = !hasErrorIn(["objectTypes", type.apiName]);
    table.set(type.apiName, {
      interfaces: isRead && hasAllInterfaces ? interfacesOf(ontology, type.implements).map((i) => i.apiName) : allInterfaces,
      ...(isRead && hasAllLinks ? { fields: new Map([...type.properties.map(field), ...linkEnds(ontology, type.apiName)]) } : {}),
    });
  }
  return table;
}

function field(property: OoProperty): [string, ExprType] {
  return [property.apiName, property];
}

function linkEnds(ontology: ObjectOntology, typeName: string): Array<[string, ExprType]> {
  return ontology.linkTypes.flatMap(({ from, to }) =>
    [{ side: from, other: to }, { side: to, other: from }]
      .filter(({ side }) => side.objectType === typeName)
      .map(({ side, other }): [string, ExprType] => [side.name, { type: "objectRef", objectType: other.objectType, isArray: side.cardinality === "many" }]),
  );
}

/** The interfaces with the names, and those they extend. */
function interfacesOf(ontology: ObjectOntology, names: readonly string[]): ObjectOntology["interfaces"] {
  const found = new Set<string>();
  const add = (name: string): void => {
    if (!found.has(name)) {
      found.add(name);
      ontology.interfaces.find((i) => i.apiName === name)?.extends.forEach(add);
    }
  };
  names.forEach(add);
  return ontology.interfaces.filter((i) => found.has(i.apiName));
}

/** Names that are fine in the ontology, but that no expression can use. */
function checkNames(ontology: ObjectOntology, { atKey, atValue }: ExpressionInputs): void {
  const check = (report: Report, path: YamlPath, name: string, use: "variable" | "field"): void => {
    if (isReservedName(name, use)) {
      const reason = name === "now" ? "there it is the current time" : "CEL reserves the name";
      report(path, `Expressions cannot use "${name}": ${reason}.`, "expr-reserved-name", "warning");
    }
  };
  for (const section of ["interfaces", "objectTypes"] as const) {
    for (const type of ontology[section]) {
      type.properties.forEach((p) => check(atKey, [section, type.apiName, "properties", p.apiName], p.apiName, "field"));
    }
  }
  for (const link of ontology.linkTypes) {
    check(atValue, ["linkTypes", link.apiName, "from", "name"], link.from.name, "field");
    check(atValue, ["linkTypes", link.apiName, "to", "name"], link.to.name, "field");
  }
  for (const action of ontology.actionTypes) {
    for (const { id } of action.parameters) {
      const path = ["actionTypes", action.apiName, "parameters", id];
      if (id === PARAMS) {
        const message = `In the expressions of this action, ${PARAMS} is this parameter. They cannot ask which inputs were passed.`;
        atKey(path, message, "expr-reserved-name", "warning");
      } else {
        check(atKey, path, id, "variable");
      }
    }
  }
}

/** The part of the file with the problem, or the whole expression when YAML escapes or folds it so that the offsets differ. */
function rangeInFile(node: Node, expression: string, { start, end }: ExpressionProblem): SourceRange {
  if (!node.range) {
    return { start: 0, end: 0 };
  }
  const [from, to] = node.range;
  const quotes = isScalar(node) && (node.type === "QUOTE_DOUBLE" || node.type === "QUOTE_SINGLE") ? 1 : 0;
  // Every escape and every fold makes the text in the file longer than the value.
  if (to - from - 2 * quotes !== expression.length) {
    return { start: from, end: to };
  }
  // Something is missing at the end: point to the last character.
  const first = Math.min(start, expression.trimEnd().length - 1);
  return { start: from + quotes + first, end: from + quotes + Math.max(end, first + 1) };
}
