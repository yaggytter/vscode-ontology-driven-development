import { EvaluationError, type ASTNode, type Environment } from "@marcbachmann/cel-js";
import { valueText } from "../export/ruleText";
import { isReservedName } from "./cel";
import {
  CalendarDate,
  childrenOf,
  createEnvironment,
  declareVariables,
  identityOf,
  isNode,
  MACROS_WITH_VARIABLE,
  memberOf,
  NOW,
  ownNames,
  PARAMS,
  paramsObject,
  type CelObject,
  type CheckedNode,
  type ExprType,
  type Types,
  withParams,
} from "./celEnvironment";
import { valueFits } from "./values";

/** Evaluates expressions with the data of an example. */

/**
 * How much work is left. It counts turns of loops and objects, not time, so
 * that a file has the same result everywhere.
 */
export class Budget {
  private left: number;

  /** `stepCost` is what one turn of a loop counts: more than 1 when it may have to read long texts. */
  constructor(
    limit: number,
    readonly stepCost = 1,
  ) {
    this.left = limit;
  }

  get isSpent(): boolean {
    return this.left < 0;
  }

  spend(steps: number): void {
    this.left -= steps;
    if (this.isSpent) {
      throw new Error("The limit of steps is reached.");
    }
  }
}

export type Outcome =
  | { kind: "value"; value: boolean; /** "attendees = 4, room.capacity = 3" */ details: string }
  | { kind: "error"; message: string }
  | { kind: "stopped" };

export type Values = ReadonlyMap<string, unknown>;

export interface CompiledExpression {
  usesMatches: boolean;
  /** `inputs` by the name of their parameter, without those that are not passed. */
  run: (inputs: Values, now?: unknown) => Outcome;
}

export interface Evaluator {
  newObject: (typeName: string, id: string) => CelObject;
  /** For an expression that the checks have found valid. Undefined when it is too deeply nested to count its steps. */
  compile: (expression: string, variables: ReadonlyMap<string, ExprType>) => CompiledExpression | undefined;
}

/** Names of our own, which no expression that was checked can use. */
const STEP = "oontStep";
const ITEM = "oontItem";
const COUNT = "oontCount";
const MAX_DETAILS = 6;
/** What a call costs, in steps, as measured. Reading a time in a time zone is the slowest. */
const ZONE_COST = 200;
const DATE_IN_COST = 15;
const CALL_COST = 5;

// Ontology: actionTypes.diagnoseDocument (REQ-078)
export function createEvaluator(types: Types, budget: Budget): Evaluator {
  const { environment, newObject } = createEnvironment(types);
  environment.registerFunction(`${STEP}(int): bool`, (cost: bigint) => {
    budget.spend(Number(cost));
    return true;
  });
  environment.registerFunction(`${COUNT}(dyn): dyn`, (value: unknown) => {
    budget.spend(Array.isArray(value) ? value.length * budget.stepCost : 0);
    return value;
  });
  return {
    newObject,
    compile: (expression, variables) => {
      const scoped = environment.clone();
      declareVariables(scoped, variables, withParams(types, variables), (name) => isReservedName(name, "variable"));
      return compile(scoped, expression, budget, !variables.has(PARAMS));
    },
  };
}

function compile(environment: Environment, expression: string, budget: Budget, hasParams: boolean): CompiledExpression | undefined {
  const plain = environment.parse(expression);
  // This gives the nodes their types.
  plain.check();
  const cost = budget.stepCost + callCost(plain.ast);
  let counted: ReturnType<Environment["parse"]>;
  try {
    counted = environment.parse(withSteps(expression, plain.ast, cost));
  } catch {
    return undefined; // Counting makes it deeper, and the library has a limit.
  }
  const paths = pathsIn(plain.ast);
  return {
    usesMatches: callsMatches(plain.ast),
    run: (inputs, now) => {
      const context = { ...Object.fromEntries(inputs), ...(hasParams ? { [PARAMS]: paramsObject(inputs) } : {}), ...(now === undefined ? {} : { [NOW]: now }) };
      try {
        budget.spend(cost);
        const value: unknown = counted(context);
        // An error inside || or exists() can be hidden by the rest of the expression.
        if (budget.isSpent) {
          return { kind: "stopped" };
        }
        return typeof value === "boolean"
          ? { kind: "value", value, details: detailsOf(environment, paths, context) }
          : { kind: "error", message: "the result is not true or false." };
      } catch (error) {
        return budget.isSpent ? { kind: "stopped" } : { kind: "error", message: errorMessage(() => plain(context), error) };
      }
    },
  };
}

/**
 * The same expression, in which every list that is looped over, searched,
 * compared or joined first counts its items: `(list).filter(oontItem, oontStep(1))`.
 * What may be a list or not is given to a function that counts: `oontCount(value)`.
 */
function withSteps(expression: string, ast: ASTNode, cost: number): string {
  const lists: ASTNode[] = [];
  const typeOf = (node: ASTNode): string => (node as CheckedNode).checkedType?.name ?? "dyn";
  const isList = (node: ASTNode): boolean => typeOf(node) === "dyn" || typeOf(node).startsWith("list");
  const visit = (node: ASTNode): void => {
    if (node.op === "rcall" && MACROS_WITH_VARIABLE.has(node.args[0])) {
      lists.push(node.args[1]);
    } else if (node.op === "in" || node.op === "==" || node.op === "!=" || node.op === "+") {
      lists.push(...node.args.filter(isList));
    }
    childrenOf(node).forEach(visit);
  };
  visit(ast);
  const inserts = [...new Set(lists)].flatMap((node) => {
    const isDynamic = typeOf(node) === "dyn";
    const size = node.end - node.start;
    return [
      { at: node.start, order: size, text: isDynamic ? `${COUNT}(` : "(" },
      { at: node.end, order: -size, text: isDynamic ? ")" : `).filter(${ITEM}, ${STEP}(${cost}))` },
    ];
  });
  // From the end, so that the offsets before stay right. At one place the inner node opens last and closes first.
  return inserts.sort((a, b) => b.at - a.at || a.order - b.order).reduce((text, { at, text: insert }) => text.slice(0, at) + insert + text.slice(at), expression);
}

/** What the calls of the expression cost in one turn of a loop. All count, also those outside the loop. */
function callCost(node: ASTNode): number {
  const inner = childrenOf(node).reduce((sum, child) => sum + callCost(child), 0);
  if (node.op === "call") {
    return inner + (node.args[0] === "dateIn" ? DATE_IN_COST : CALL_COST);
  }
  if (node.op === "rcall" && !MACROS_WITH_VARIABLE.has(node.args[0])) {
    return inner + (node.args[0].startsWith("get") && node.args[2].length > 0 ? ZONE_COST : CALL_COST);
  }
  return inner;
}

function callsMatches(node: ASTNode): boolean {
  return ((node.op === "rcall" || node.op === "call") && node.args[0] === "matches") || childrenOf(node).some(callsMatches);
}

/** The parameters, and the values reached from them by name, that the expression uses. */
function pathsIn(ast: ASTNode): string[] {
  const paths = new Set<string>();
  const visit = (node: ASTNode, scope: ReadonlySet<string>): void => {
    if (isPath(node)) {
      if (!scope.has(rootOf(node))) {
        paths.add(node.input.slice(node.start, node.end));
      }
      return;
    }
    if (node.op === "rcall" && MACROS_WITH_VARIABLE.has(node.args[0])) {
      const [, receiver, [variable, ...rest]] = node.args;
      visit(receiver, scope);
      const inner = variable?.op === "id" ? new Set([...scope, variable.args]) : scope;
      rest.forEach((arg) => visit(arg, inner));
      return;
    }
    childrenOf(node).forEach((child) => visit(child, scope));
  };
  visit(ast, new Set());
  return [...paths];
}

function isPath(node: ASTNode): boolean {
  return node.op === "id" || (node.op === "." && isPath(node.args[0]));
}

function rootOf(node: ASTNode): string {
  return node.op === "id" ? node.args : node.op === "." ? rootOf(node.args[0]) : "";
}

function detailsOf(environment: Environment, paths: readonly string[], context: Record<string, unknown>): string {
  const read = (path: string): string => {
    try {
      return showValue(environment.evaluate(path, context));
    } catch {
      return "no value";
    }
  };
  const shown = paths.slice(0, MAX_DETAILS).map((path) => `${path} = ${read(path)}`);
  return [...shown, ...(paths.length > MAX_DETAILS ? ["..."] : [])].join(", ");
}

/** The text of the times and dates as the file has them. */
const writtenAs = new WeakMap<object, string>();

function showValue(value: unknown): string {
  if (Array.isArray(value)) {
    return `${value.length} ${value.length === 1 ? "item" : "items"}`;
  }
  const id = identityOf(value);
  if (id !== undefined) {
    return valueText(String((JSON.parse(id) as unknown[])[1]));
  }
  if (value instanceof Date) {
    return writtenAs.get(value) ?? value.toISOString();
  }
  return valueText(String(value));
}

/** A value of the file as the CEL library has it. One that does not fit the type stays as it is, and gives an error when it is used. */
export function celValue({ type, isArray }: Pick<ExprType, "type" | "isArray">, value: unknown): unknown {
  if (isArray) {
    return Array.isArray(value) ? value.map((item) => celValue({ type, isArray: false }, item)) : value;
  }
  if (type === "objectRef" || !valueFits(type, value)) {
    return value;
  }
  switch (type) {
    case "string":
      return String(value);
    case "integer":
      return BigInt(value as number);
    case "timestamp": {
      const time = new Date(String(value));
      writtenAs.set(time, String(value));
      return time;
    }
    case "date":
      return CalendarDate.parse(String(value));
    default:
      return value;
  }
}

/** `run` evaluates the expression as it is written, so that the places in the error are right. */
function errorMessage(run: () => unknown, original: unknown): string {
  let error = original;
  try {
    run();
  } catch (again) {
    error = again;
  }
  if (!(error instanceof EvaluationError)) {
    return error instanceof Error ? error.message : String(error);
  }
  const node: unknown = error.node;
  if (isNode(node)) {
    const text = node.input.slice(node.start, node.end);
    if (error.code === "unknown_variable") {
      return `${text} has no value, because the example does not pass it.`;
    }
    if (error.code === "no_such_key" && memberOf(node)) {
      return `${text} has no value. Use has(${text}).`;
    }
  }
  const summary = ownNames(error.summary);
  return /[.!?]$/.test(summary) ? summary : `${summary}.`;
}
