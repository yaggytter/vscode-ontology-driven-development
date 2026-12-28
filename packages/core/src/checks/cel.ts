import { Environment, ParseError, TypeError as CelTypeError, type ASTNode } from "@marcbachmann/cel-js";
import type { OoDiagnosticCode } from "../diagnosticCodes";
import { isValidApiName } from "../iris";
import type { OoParameterType } from "../model";
import { durationHint, functionHint, operatorHint, syntaxHint, type Operand } from "./expressionHints";
import { listValues, valueFits } from "./values";

/**
 * Everything the tools need from the CEL library. No other file may import
 * it, and none of its types may leave the package: it has one maintainer,
 * and this keeps it replaceable. Nothing here evaluates an expression of the
 * user, except for literals such as duration('15m').
 */

/** The type of a variable, a property or a link end. */
export interface ExprType {
  type: OoParameterType;
  isArray: boolean;
  /** For an objectRef; the checks accept anything when the table does not have the type. */
  objectType?: string;
  enumValues?: readonly string[];
}

export interface ExprObjectType {
  /** Properties and link ends. Without it, not all of them are known, and the checks accept any name. */
  fields?: ReadonlyMap<string, ExprType>;
  /** The interfaces it implements or extends: `==` may compare it with an object of one of them. */
  interfaces?: readonly string[];
}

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

/** The time when the action runs. */
const NOW = "now";
const TIMESTAMP = "google.protobuf.Timestamp";
const DURATION = "google.protobuf.Duration";
/** No name of an ontology can hide these: those all start with OBJECT_PREFIX. */
const DATE = "calendar.Date";
const OBJECT_PREFIX = "oont.";
const ANY = "dyn";
const MACROS_WITH_VARIABLE = new Set(["all", "exists", "exists_one", "filter", "map"]);

const CEL_TYPES: Readonly<Record<Exclude<OoParameterType, "objectRef">, string>> = {
  string: "string",
  integer: "int",
  decimal: "double",
  double: "double",
  boolean: "bool",
  date: DATE,
  timestamp: TIMESTAMP,
  geopoint: ANY,
};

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

/** The library gives every node the type it found, but does not declare it. */
type CheckedNode = ASTNode & { checkedType?: { name: string } };

type Types = ReadonlyMap<string, ExprObjectType>;

// Ontology: actionTypes.diagnoseDocument (REQ-074, REQ-075)
export function createChecker(types: Types): ExpressionChecker {
  const environment = environmentFor(types);
  return (expression, variables, { anyVariable = false } = {}) => {
    try {
      const scoped = environment.clone({ unlistedVariablesAreDyn: anyVariable });
      for (const [name, type] of variables) {
        if (isValidApiName(name) && !isReservedName(name, "variable")) {
          scoped.registerVariable(name, celType(type, types));
        }
      }
      const parsed = scoped.parse(expression);
      const result = parsed.check();
      if (!result.valid) {
        return [typeProblem(expression, result.error, types, [...variables.keys(), NOW])];
      }
      return new Inspection(types, variables).run(parsed.ast, result.type ?? ANY);
    } catch (error) {
      return [syntaxProblem(expression, error)];
    }
  };
}

function environmentFor(types: Types): Environment {
  const environment = new Environment();
  const never = (): never => {
    throw new Error("Expressions are only checked, never evaluated.");
  };
  environment.registerType(DATE, { ctor: class {}, fields: {} });
  for (const operator of ["==", "<", "<=", ">", ">="]) {
    environment.registerOperator(`${DATE} ${operator} ${DATE}`, never);
  }
  environment.registerFunction(`date(string): ${DATE}`, never);
  environment.registerFunction(`dateIn(${TIMESTAMP}, string): ${DATE}`, never);
  environment.registerFunction(`daysBetween(${DATE}, ${DATE}): int`, never);
  environment.registerFunction("abs(int): int", never);
  environment.registerFunction("abs(double): double", never);
  environment.registerVariable(NOW, TIMESTAMP);
  const known = [...types].filter(([name]) => name.split(".").every(isValidApiName));
  for (const [name, { fields }] of known) {
    // Types point to each other, so each needs a class of its own before the fields are resolved.
    const schema = fields && Object.assign(Object.create(null), Object.fromEntries([...fields].map(([field, type]) => [field, celType(type, types)])));
    environment.registerType(OBJECT_PREFIX + name, { ctor: class {}, ...(schema ? { fields: schema } : {}) });
  }
  const compared = new Set<string>();
  for (const [name, { interfaces = [] }] of known) {
    environment.registerOperator(`${OBJECT_PREFIX}${name} == ${OBJECT_PREFIX}${name}`, never);
    for (const other of interfaces.filter((i) => i !== name && types.has(i))) {
      // Two interfaces may extend each other by mistake, and each pair can be registered only once.
      const pair = [name, other].sort().join(" ");
      if (compared.has(pair)) {
        continue;
      }
      compared.add(pair);
      // The library adds the other direction.
      environment.registerOperator(`${OBJECT_PREFIX}${name} == ${OBJECT_PREFIX}${other}`, never);
      environment.registerOperator(`${OBJECT_PREFIX}${name} in list<${OBJECT_PREFIX}${other}>`, never);
      environment.registerOperator(`${OBJECT_PREFIX}${other} in list<${OBJECT_PREFIX}${name}>`, never);
    }
  }
  return environment;
}

function celType({ type, isArray, objectType }: ExprType, types: Types): string {
  const single = type !== "objectRef" ? CEL_TYPES[type] : objectType !== undefined && types.has(objectType) ? OBJECT_PREFIX + objectType : ANY;
  return isArray ? `list<${single}>` : single;
}

/** The name of a type as the ontology writes it. */
function ownNames(text: string): string {
  return text.replaceAll(OBJECT_PREFIX, "").replaceAll(TIMESTAMP, "timestamp").replaceAll(DURATION, "duration").replaceAll(DATE, "date");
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
  return { code, message: (node && hintFor(node)) ?? ownNames(error.summary), start, end };
}

function hintFor(node: ASTNode): string | undefined {
  if (node.op === "call") {
    return functionHint(node.args[0], node.args[1].map(operand), node.input.slice(0, node.start), node.input.slice(node.end));
  }
  const parts: unknown = node.args;
  return Array.isArray(parts) && parts.length === 2 && parts.every(isNode) ? operatorHint(node.op, operand(parts[0]), operand(parts[1])) : undefined;
}

const SIMPLE_NODES: ReadonlySet<string> = new Set(["id", "value", ".", "[]", "call", "rcall", "list"]);

function operand(node: ASTNode): Operand {
  return {
    text: node.input.slice(node.start, node.end).replace(/\s+/g, " "),
    type: ownNames((node as CheckedNode).checkedType?.name ?? ANY),
    isField: node.op === "." && objectTypeOf(node.args[0]) !== undefined,
    isSimple: SIMPLE_NODES.has(node.op),
  };
}

const MEMBER_ERRORS: ReadonlySet<string> = new Set(["no_such_key", "cannot_index_type", "invalid_index_type"]);

/** `room.capacity` or `room['capacity']`. */
interface Member {
  owner: ASTNode;
  name: string;
  start: number;
  end: number;
}

function memberOf(node: ASTNode): Member | undefined {
  if (node.op === ".") {
    return { owner: node.args[0], name: node.args[1], start: node.pos, end: node.end };
  }
  if (node.op !== "[]") {
    return undefined;
  }
  const [owner, key] = node.args;
  return key.op === "value" && typeof key.args === "string" ? { owner, name: key.args, start: key.start, end: key.end } : undefined;
}

function unknownMember({ name, start, end }: Member, ownerType: string, types: Types): ExpressionProblem {
  return ownerType.startsWith(OBJECT_PREFIX)
    ? { code: "expr-unknown-name", message: unknownField(name, ownerType.slice(OBJECT_PREFIX.length), types), start, end }
    : { code: "expr-type", message: `A value of type ${ownNames(ownerType)} has no property or link "${name}".`, start, end };
}

function unknownVariable(name: string, variables: readonly string[]): string {
  return `Unknown name "${name}".${suggestion(name, variables) || " Start from a parameter, and follow its links by name."}`;
}

function unknownField(name: string, owner: string, types: Types): string {
  return `${owner} has no property or link "${name}".${suggestion(name, [...(types.get(owner)?.fields?.keys() ?? [])])}`;
}

function suggestion(name: string, candidates: readonly string[]): string {
  const limit = Math.max(1, Math.floor(name.length / 3));
  const [best] = candidates
    .map((candidate) => ({ candidate, distance: editDistance(name.toLowerCase(), candidate.toLowerCase()) }))
    .filter(({ distance }) => distance <= limit)
    .sort((a, b) => a.distance - b.distance);
  return best ? ` Did you mean "${best.candidate}"?` : "";
}

/** How many characters to add, remove or replace to get from one name to the other. */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length];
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
      return choices(`${owner}.${member.name}`, this.types.get(owner)?.fields?.get(member.name));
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

function childrenOf(node: ASTNode): ASTNode[] {
  return ([node.args] as unknown[]).flat(3).filter(isNode);
}

function isNode(value: unknown): value is ASTNode {
  return typeof value === "object" && value !== null && "op" in value;
}
