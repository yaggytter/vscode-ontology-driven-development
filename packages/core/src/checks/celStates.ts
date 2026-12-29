import { Environment, type ASTNode } from "@marcbachmann/cel-js";
import { childrenOf, memberOf, PARAMS } from "./celEnvironment";

/**
 * Whether a condition can hold when one property of one object has a value
 * and nothing else is known. It follows the operators that compare with
 * values written in the expression, and takes everything else as unknown.
 */

/** The property of the object that a parameter names. */
export interface StateReference {
  parameter: string;
  property: string;
  /** The parameters of the action. Any other name in an expression is the variable of a loop. */
  parameters: ReadonlySet<string>;
}

/**
 * - `rejects`: it is false whatever the other values are.
 * - `open`: it can be true, or other values decide.
 * - `unclear`: it uses the property in a way that is not followed here.
 */
export type StateVerdict = "rejects" | "open" | "unclear";

export type StateReader = (value: string) => StateVerdict;

/** `usesState`: the unknown value depends on the state. */
type Known = { isKnown: true; value: unknown } | { isKnown: false; usesState: boolean };

const plain = new Environment({ unlistedVariablesAreDyn: true });

const known = (value: unknown): Known => ({ isKnown: true, value });
const unknown = (parts: readonly Known[]): Known => ({ isKnown: false, usesState: parts.some((p) => !p.isKnown && p.usesState) });
const isValue = (part: Known, value: boolean): boolean => part.isKnown && part.value === value;

/** Undefined when the expression cannot be read. */
// Ontology: actionTypes.diagnoseDocument (REQ-081)
export function createStateReader(expression: string, state: StateReference): StateReader | undefined {
  try {
    const { ast } = plain.parse(expression);
    return (value) => {
      const result = new StateEvaluation(state, value).evaluate(ast);
      return isValue(result, false) ? "rejects" : !result.isKnown && result.usesState ? "unclear" : "open";
    };
  } catch {
    return undefined;
  }
}

class StateEvaluation {
  constructor(
    private readonly state: StateReference,
    private readonly value: string,
  ) {}

  evaluate(node: ASTNode): Known {
    if (this.isState(node)) {
      return known(this.value);
    }
    switch (node.op) {
      case "value":
        return known(node.args);
      case "list": {
        const items = node.args.map((item) => this.evaluate(item));
        return items.every((item) => item.isKnown) ? known(items.map((item) => item.value)) : this.notFollowed(node);
      }
      case "==":
      case "!=":
        return this.both(node, (a, b) => (typeof a === typeof b && !Array.isArray(a) ? (a === b) === (node.op === "==") : undefined));
      case "in":
        return this.both(node, (item, list) => (Array.isArray(list) && list.every((i) => typeof i === typeof item && !Array.isArray(i)) ? list.includes(item) : undefined));
      case "!_": {
        const operand = this.evaluate(node.args);
        return operand.isKnown ? known(operand.value !== true) : operand;
      }
      case "&&":
        return this.logical(node.args, false);
      case "||":
        return this.logical(node.args, true);
      case "?:":
        return this.choice(node.args);
      case "call":
        return node.args[0] === "has" && node.args[1].length === 1 && (this.isState(node.args[1][0]) || this.isObject(node.args[1][0])) ? known(true) : this.notFollowed(node);
      default:
        return this.notFollowed(node);
    }
  }

  /** `booking.status` or `booking['status']`. */
  private isState(node: ASTNode): boolean {
    const member = memberOf(node);
    return member !== undefined && member.name === this.state.property && this.isObject(member.owner);
  }

  /** `booking` or `params.booking`. */
  private isObject(node: ASTNode): boolean {
    const { parameter } = this.state;
    const member = memberOf(node);
    return (node.op === "id" && node.args === parameter) || (member?.name === parameter && this.isParams(member.owner));
  }

  private isParams(node: ASTNode): boolean {
    return node.op === "id" && node.args === PARAMS && !this.state.parameters.has(PARAMS);
  }

  /** `compare` returns undefined for values that it cannot compare. */
  private both(node: ASTNode & { args: readonly [ASTNode, ASTNode] }, compare: (a: unknown, b: unknown) => boolean | undefined): Known {
    const [a, b] = node.args.map((operand) => this.evaluate(operand));
    const result = a.isKnown && b.isKnown ? compare(a.value, b.value) : undefined;
    return result === undefined ? this.notFollowed(node) : known(result);
  }

  /** One operand with `decisive` decides, whatever the other is. */
  private logical(operands: readonly [ASTNode, ASTNode], decisive: boolean): Known {
    const parts = operands.map((operand) => this.evaluate(operand));
    if (parts.some((part) => isValue(part, decisive))) {
      return known(decisive);
    }
    return parts.every((part) => part.isKnown) ? known(!decisive) : unknown(parts);
  }

  private choice([condition, yes, no]: readonly [ASTNode, ASTNode, ASTNode]): Known {
    const chosen = this.evaluate(condition);
    if (chosen.isKnown) {
      return this.evaluate(chosen.value === true ? yes : no);
    }
    const [a, b] = [this.evaluate(yes), this.evaluate(no)];
    return a.isKnown && b.isKnown && a.value === b.value ? a : unknown([chosen, a, b]);
  }

  private notFollowed(node: ASTNode): Known {
    return { isKnown: false, usesState: this.mentionsState(node) };
  }

  /** Whether the state may matter: it is there, or the whole object is, or a loop reads the property of objects that may include it. */
  private mentionsState(node: ASTNode): boolean {
    if (this.isState(node) || this.isObject(node) || this.isParams(node)) {
      return true;
    }
    const member = memberOf(node);
    if (!member) {
      return childrenOf(node).some((child) => this.mentionsState(child));
    }
    const { owner, name } = member;
    if (this.isObject(owner) || this.isParams(owner)) {
      return false;
    }
    return (name === this.state.property && owner.op === "id" && !this.state.parameters.has(owner.args)) || this.mentionsState(owner);
  }
}
