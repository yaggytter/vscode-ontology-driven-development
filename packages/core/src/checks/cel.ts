import { Environment, ParseError, TypeError as CelTypeError, type ASTNode } from "@marcbachmann/cel-js";
import type { OoDiagnosticCode } from "../diagnosticCodes";
import {
  ANY,
  celType,
  childrenOf,
  createEnvironment,
  declareVariables,
  DURATION,
  isNode,
  MACROS_WITH_VARIABLE,
  memberOf,
  NOW,
  OBJECT_PREFIX,
  ownNames,
  PARAMS,
  PARAMS_TYPE,
  TIMESTAMP,
  type CheckedNode,
  type ExprType,
  type Member,
  type Types,
  withParams,
} from "./celEnvironment";
import { durationHint, functionHint, operatorHint, syntaxHint, type Operand } from "./expressionHints";
import { suggestion } from "./suggestion";
import { listValues, valueFits } from "./values";

/** Checks an expression without evaluating it, except for literals such as duration('15m'). */

/** Offsets into the expression. */
export interface ExpressionProblem {
  code: OoDiagnosticCode;
  message: string;
  start: number;
  end: number;
}

export interface CheckOptions {
  /** Not all variables are known: accept any name. */
  anyVariable?: boolean;
}

/** An empty list when the expression is valid CEL and fits the types. */
export type ExpressionChecker = (expression: string, variables: ReadonlyMap<string, ExprType>, options?: CheckOptions) => ExpressionProblem[];


const plain = new Environment({ unlistedVariablesAreDyn: true });
/** The library accepts any name after a value of these types. */
const TYPES_WITHOUT_MEMBERS: ReadonlySet<string | undefined> = new Set([TIMESTAMP, DURATION]);

/** Whether CEL keeps the name for itself, as a variable or after a dot. */
export function isReservedName(name: string, use: "variable" | "field"): boolean {
  try {
    if (use === "field") {
      plain.parse(`x.${name}`);
      return false;
    }
    // The names of CEL's own types, such as "type", can be read but not declared.
    plain.clone().registerVariable(name, ANY);
    return name === NOW || plain.parse(name).ast.op !== "id";
  } catch {
    return true;
  }
}

/** Whether the expression needs the time when the action runs. False when it cannot be read. */
export function usesNow(expression: string): boolean {
  const find = (node: ASTNode): boolean => (node.op === "id" && node.args === NOW) || childrenOf(node).some(find);
  try {
    return find(plain.parse(expression).ast);
  } catch {
    return false;
  }
}

// Ontology: actionTypes.diagnoseDocument (REQ-074, REQ-075)
export function createChecker(types: Types): ExpressionChecker {
  const { environment } = createEnvironment(types);
  return (expression, variables, { anyVariable = false } = {}) => {
    // When some parameters could not be read, params may be one of them.
    const known = anyVariable ? types : withParams(types, variables);
    try {
      const scoped = environment.clone({ unlistedVariablesAreDyn: anyVariable });
      declareVariables(scoped, variables, known, (name) => isReservedName(name, "variable"));
      const parsed = scoped.parse(expression);
      const result = parsed.check();
      if (!result.valid) {
        return [typeProblem(expression, result.error, known, [...variables.keys(), NOW])];
      }
      return new Inspection(known, variables).run(parsed.ast, result.type ?? ANY);
    } catch (error) {
      return [syntaxProblem(expression, error)];
    }
  };
}

function syntaxProblem(expression: string, error: unknown): ExpressionProblem {
  const code = "expr-syntax";
  if (error instanceof RangeError) {
    // The library limits nested parentheses, but not a long row of "!" or "-".
    return { code, message: "The expression is nested too deeply to read.", start: 0, end: expression.length };
  }
  if (!(error instanceof ParseError)) {
    throw error;
  }
  const { start = 0, end = expression.length } = error.range ?? {};
  const hint = syntaxHint(expression, start);
  if (hint) {
    return { code, ...hint };
  }
  const character = String.fromCodePoint(expression.codePointAt(start) ?? 0);
  // The library reads UTF-16 units, so it stops in the middle of an emoji.
  return character.length === 2 && end === start + 1
    ? { code, message: error.summary.replace(character[0], character), start, end: start + 2 }
    : { code, message: error.summary, start, end };
}

function typeProblem(expression: string, error: unknown, types: Types, variables: readonly string[]): ExpressionProblem {
  if (!(error instanceof CelTypeError)) {
    return syntaxProblem(expression, error);
  }
  const { start = 0, end = expression.length } = error.range ?? {};
  const node = error.node as CheckedNode | undefined;
  if (error.code === "unknown_variable") {
    const name = expression.slice(start, end);
    return { code: "expr-unknown-name", message: unknownVariable(name, variables), start, end };
  }
  const member = node && MEMBER_ERRORS.has(error.code) ? memberOf(node) : undefined;
  if (member) {
    return unknownMember(member, typeNameOf(member.owner) ?? ANY, types);
  }
  const code = error.code === "no_matching_overload" ? "expr-unknown-function" : "expr-type";
  return { code, message: (node && hintFor(node, types.has(PARAMS_TYPE) ? variables.filter((name) => name !== NOW) : [])) ?? ownNames(error.summary), start, end };
}

/** `parameters` are the names that can follow `params.`. */
function hintFor(node: ASTNode, parameters: readonly string[]): string | undefined {
  // Inside items.exists(a, ...), a is not the parameter.
  const inputs = parameters.filter((name) => !new RegExp(`\\(\\s*${name}\\s*,`).test(node.input));
  if (node.op === "id" && inputs.includes(node.args) && isInsideHas(node)) {
    return `has() takes a value after a dot. Use has(${PARAMS}.${node.args}).`;
  }
  const operand = (part: ASTNode): Operand => operandOf(part, inputs);
  if (node.op === "call") {
    return functionHint(node.args[0], node.args[1].map(operand), node.input.slice(0, node.start), node.input.slice(node.end));
  }
  const parts: unknown = node.args;
  return Array.isArray(parts) && parts.length === 2 && parts.every(isNode) ? operatorHint(node.op, operand(parts[0]), operand(parts[1])) : undefined;
}

const SIMPLE_NODES: ReadonlySet<string> = new Set(["id", "value", ".", "[]", "call", "rcall", "list"]);

function isInsideHas(node: ASTNode): boolean {
  return /\bhas\(\s*$/.test(node.input.slice(0, node.start));
}

function operandOf(node: ASTNode, inputs: readonly string[]): Operand {
  const text = node.input.slice(node.start, node.end).replace(/\s+/g, " ");
  const isField = node.op === "." && objectTypeOf(node.args[0]) !== undefined;
  return {
    text,
    type: ownNames((node as CheckedNode).checkedType?.name ?? ANY),
    presence: isField ? text : node.op === "id" && inputs.includes(node.args) ? `${PARAMS}.${text}` : undefined,
    isSimple: SIMPLE_NODES.has(node.op),
  };
}

const MEMBER_ERRORS: ReadonlySet<string> = new Set(["no_such_key", "cannot_index_type", "invalid_index_type"]);

function unknownMember({ name, start, end }: Member, ownerType: string, types: Types): ExpressionProblem {
  return ownerType.startsWith(OBJECT_PREFIX)
    ? { code: "expr-unknown-name", message: unknownField(name, ownerType.slice(OBJECT_PREFIX.length), types), start, end }
    : { code: "expr-type", message: `A value of type ${ownNames(ownerType)} has no property or link "${name}".`, start, end };
}

function unknownVariable(name: string, variables: readonly string[]): string {
  return `Unknown name "${name}".${suggestion(name, variables) || " Start from a parameter, and follow its links by name."}`;
}

function unknownField(name: string, owner: string, types: Types): string {
  const missing = owner === PARAMS_TYPE ? `The action has no parameter "${name}".` : `${owner} has no property or link "${name}".`;
  return `${missing}${suggestion(name, [...(types.get(owner)?.fields?.keys() ?? [])])}`;
}

function typeNameOf(node: ASTNode): string | undefined {
  return (node as CheckedNode).checkedType?.name;
}

function objectTypeOf(node: ASTNode): string | undefined {
  const name = typeNameOf(node);
  return name?.startsWith(OBJECT_PREFIX) ? name.slice(OBJECT_PREFIX.length) : undefined;
}

/** The values that a property, a parameter or an item of a list can have. */
interface Choices {
  label: string;
  values: readonly string[];
}

/** Variables of `exists` and the like; undefined for one whose values are open. */
type Scope = ReadonlyMap<string, Choices | undefined>;

/** What the library lets through although it cannot be right, in an expression whose types fit. */
class Inspection {
  private readonly problems: ExpressionProblem[] = [];
  private usesVariable = false;

  constructor(
    private readonly types: Types,
    private readonly variables: ReadonlyMap<string, ExprType>,
  ) {}

  run(ast: ASTNode, resultType: string): ExpressionProblem[] {
    this.visit(ast, new Map());
    if (this.problems.length > 0) {
      return this.problems;
    }
    const whole = { start: 0, end: ast.input.length };
    if (resultType !== "bool" && resultType !== ANY) {
      return [{ code: "expr-not-boolean", message: `An expression must be true or false, but this is ${ownNames(resultType)}.`, ...whole }];
    }
    if (!this.usesVariable) {
      return [{ code: "expr-constant", message: "This expression uses no parameter, so its result is always the same.", ...whole }];
    }
    return [];
  }

  private report(code: OoDiagnosticCode, message: string, { start, end }: { start: number; end: number }): void {
    this.problems.push({ code, message, start, end });
  }

  private visit(node: ASTNode, scope: Scope): void {
    switch (node.op) {
      case "id":
        this.usesVariable ||= !scope.has(node.args);
        return;
      case "==":
      case "!=":
        this.compare(node.args[0], node.args[1], scope);
        this.compare(node.args[1], node.args[0], scope);
        break;
      case "in":
        this.compare(node.args[0], node.args[1], scope);
        this.compare(node.args[1], node.args[0], scope);
        break;
      case ".":
      case "[]": {
        const member = memberOf(node);
        const ownerType = member && typeNameOf(member.owner);
        if (member && ownerType !== undefined && TYPES_WITHOUT_MEMBERS.has(ownerType)) {
          this.problems.push(unknownMember(member, ownerType, this.types));
        }
        break;
      }
      case "call":
        this.checkLiteral(node.args[0], node.args[1]);
        if (node.args[0] === "has" && node.args[1][0]) {
          this.pathType(node.args[1][0], scope);
          return;
        }
        break;
      case "rcall": {
        const [name, receiver, args] = node.args;
        const [variable, ...rest] = args;
        if (MACROS_WITH_VARIABLE.has(name) && variable?.op === "id" && rest.length > 0) {
          this.visit(receiver, scope);
          const inner = new Map(scope).set(variable.args, this.choicesOf(receiver, scope));
          rest.forEach((arg) => this.visit(arg, inner));
          return;
        }
        break;
      }
    }
    childrenOf(node).forEach((child) => this.visit(child, scope));
  }

  /** Reports the literal texts in `other`, or in the list it is, that `subject` can never have. */
  private compare(subject: ASTNode, other: ASTNode, scope: Scope): void {
    const literals = (other.op === "list" ? other.args : [other]).filter((n) => n.op === "value" && typeof n.args === "string");
    const choices = literals.length > 0 ? this.choicesOf(subject, scope) : undefined;
    for (const literal of choices ? literals : []) {
      const text = String(literal.args);
      if (choices && !choices.values.includes(text)) {
        this.report("expr-enum-value", `"${text}" is not a value of ${choices.label}. Use one of: ${listValues(choices.values)}.`, literal);
      }
    }
  }

  private choicesOf(node: ASTNode, scope: Scope): Choices | undefined {
    if (node.op === "id") {
      return scope.has(node.args) ? scope.get(node.args) : choices(node.args, this.variables.get(node.args));
    }
    const member = memberOf(node);
    const owner = member && objectTypeOf(member.owner);
    if (member && owner !== undefined) {
      return choices(`${ownNames(OBJECT_PREFIX + owner)}.${member.name}`, this.types.get(owner)?.fields?.get(member.name));
    }
    // An item of a list has the values of the list.
    return node.op === "[]" && !member ? this.choicesOf(node.args[0], scope) : undefined;
  }

  /** The library accepts any path inside has(). Gives the type at its end, or undefined when it may be anything. */
  private pathType(node: ASTNode, scope: Scope): string | undefined {
    const member = memberOf(node);
    if (!member) {
      this.visit(node, scope);
      return typeNameOf(node);
    }
    const ownerType = this.pathType(member.owner, scope);
    if (ownerType === undefined || ownerType === ANY || ownerType.startsWith("map<")) {
      return undefined;
    }
    const owner = ownerType.startsWith(OBJECT_PREFIX) ? this.types.get(ownerType.slice(OBJECT_PREFIX.length)) : undefined;
    if (owner && !owner.fields) {
      return undefined;
    }
    const field = owner?.fields?.get(member.name);
    if (!field) {
      this.problems.push(unknownMember(member, ownerType, this.types));
      return undefined;
    }
    return celType(field, this.types);
  }

  private checkLiteral(name: string, args: readonly ASTNode[]): void {
    const [literal] = args;
    if (args.length !== 1 || literal.op !== "value" || typeof literal.args !== "string" || isReadable(name, literal.args)) {
      return;
    }
    const hint = name === "duration" ? durationHint(literal.args) : undefined;
    this.report("expr-literal-invalid", hint ?? `"${literal.args}" is not a ${name}. ${LITERAL_HINTS[name]}`, literal);
  }
}

const LITERAL_HINTS: Readonly<Record<string, string>> = {
  timestamp: "Write a time with its offset, such as 2026-12-29T10:00:00+09:00.",
  duration: "Write a duration such as 15m or 1h30m.",
  date: "Write a date such as 2026-12-29.",
};

/** Whether the text can be given to timestamp(), duration() or date(). */
function isReadable(name: string, text: string): boolean {
  if (name === "date") {
    return valueFits("date", text);
  }
  if (name !== "timestamp" && name !== "duration") {
    return true;
  }
  if (name === "duration" && /^[+-]?0$/.test(text)) {
    // CEL allows 0 without a unit; the library does not.
    return true;
  }
  if (name === "timestamp" && !valueFits("timestamp", text)) {
    return false;
  }
  try {
    plain.evaluate(`${name}(text)`, { text });
    return true;
  } catch {
    return false;
  }
}

function choices(label: string, type: ExprType | undefined): Choices | undefined {
  return type?.type === "string" && type.enumValues?.length ? { label, values: type.enumValues } : undefined;
}
