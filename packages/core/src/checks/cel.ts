import { Environment, ParseError } from "@marcbachmann/cel-js";

/**
 * Everything the tools need from the CEL library. No other file may import
 * it, and none of its types may leave the package: it has one maintainer,
 * and this keeps it replaceable.
 */

/** Offsets into the expression. */
export interface ExpressionProblem {
  message: string;
  start: number;
  end: number;
}

const environment = new Environment();

/** What makes the expression unreadable, or undefined when it is valid CEL. Nothing is evaluated. */
export function syntaxProblem(expression: string): ExpressionProblem | undefined {
  try {
    environment.parse(expression);
    return undefined;
  } catch (error) {
    return problemOf(expression, error);
  }
}

function problemOf(expression: string, error: unknown): ExpressionProblem {
  if (error instanceof RangeError) {
    // The library limits nested parentheses, but not a long row of "!" or "-".
    return { message: "The expression is nested too deeply to read.", start: 0, end: expression.length };
  }
  if (!(error instanceof ParseError)) {
    throw error;
  }
  const { start = 0, end = expression.length } = error.range ?? {};
  const character = String.fromCodePoint(expression.codePointAt(start) ?? 0);
  // The library reads UTF-16 units, so it stops in the middle of an emoji.
  return character.length === 2 && end === start + 1
    ? { message: error.summary.replace(character[0], character), start, end: start + 2 }
    : { message: error.summary, start, end };
}
