/**
 * How to write common mistakes in CEL. The messages of the library say what it
 * could not read, not what to write instead. Every function returns undefined
 * when the mistake is not one of these, and the library's message stays.
 */

export interface SyntaxHint {
  message: string;
  start: number;
  end: number;
}

/** A part of an expression, with its type as CEL names it: "int", "date", "list<Room>". */
export interface Operand {
  text: string;
  type: string;
  /** What has() takes to tell whether it has a value, if that can be asked. */
  presence?: string;
  /** Whether it stays one value next to an operator without parentheses. */
  isSimple: boolean;
}

const WORD_OPERATORS: Readonly<Record<string, string>> = { and: "&&", or: "||", not: "!" };
const NOT_A_NOTE = "(?:and|or|not|in)\\b";
const TWO_WORDS = new RegExp(`(?<![\\w.])(?!${NOT_A_NOTE})[a-z]\\w*\\s+(?!${NOT_A_NOTE})[a-z]`, "i");
/** A condition with one mistake in it is not a note: nobody should remove it. */
const LOOKS_LIKE_CODE = /[=<>!&|+*/%[\]{}"$~?:^]|\w\.\w/;
const NOTE = "This is not a CEL expression. If it is a note, move it to description and remove expr.";

const LIST_MACROS: Readonly<Record<string, string>> = {
  none: "exists",
  any: "exists",
  some: "exists",
  exists: "exists",
  all: "all",
  every: "all",
  filter: "filter",
  map: "map",
};
const MACRO = `(${Object.keys(LIST_MACROS).join("|")})`;
/** `b` or `(b)` before the arrow. Each space can match in one place only, or a long row of them takes seconds. */
const ITEM = "\\s*(?:\\(\\s*)?(\\w+)\\s*(?:\\)\\s*)?$";
const ARROW_ITEM = new RegExp(`(?:\\w\\(|,)${ITEM}`);
/** `none(room.bookings, b` before the arrow. */
const FUNCTION_ARROW = new RegExp(`(?<![\\w.])${MACRO}\\(\\s*([\\w.]+)\\s*,${ITEM}`);
/** `room.bookings.some(b` before the arrow, but not the end of `rooms[0].bookings.some(b`. */
const METHOD_ARROW = new RegExp(`(?<![\\w.\\])])([\\w.]+)\\.${MACRO}\\(${ITEM}`);
const ANY_LIST = "list.exists(item, condition)";

/** `at` is the offset where the library stopped. */
export function syntaxHint(expression: string, at: number): SyntaxHint | undefined {
  if (expression.startsWith("=>", at)) {
    const advice = ARROW_ITEM.test(expression.slice(0, at)) ? `Write ${withoutArrow(expression, at)}.` : `Use >= to compare, or ${ANY_LIST} for a list.`;
    return { message: `CEL has no "=>". ${advice}`, start: at, end: at + 2 };
  }
  if (expression[at] === "=") {
    return equalsHint(expression, at);
  }
  if (expression[at] === "$") {
    const [name] = /^\$\w*/.exec(expression.slice(at)) ?? ["$"];
    return { message: 'Write the parameter name without "$".', start: at, end: at + name.length };
  }
  const character = String.fromCodePoint(expression.codePointAt(at) ?? 0);
  const isLetterOutsideAscii = character > "\u007f" && /\p{L}/u.test(character);
  if (!LOOKS_LIKE_CODE.test(expression) && (isLetterOutsideAscii || TWO_WORDS.test(expression))) {
    return { message: NOTE, start: 0, end: expression.length };
  }
  const word = wordAt(expression, at);
  const [notIn] = (word && /^not\s+in\b/i.exec(expression.slice(word.start))) ?? [];
  if (word && notIn) {
    return { message: "Write !(item in list).", start: word.start, end: word.start + notIn.length };
  }
  const operator = word && WORD_OPERATORS[word.text.toLowerCase()];
  return word && operator ? { message: `Use ${operator} instead of "${word.text}".`, start: word.start, end: word.end } : undefined;
}

/** The library reads the first two characters of "===" and "!==" as an operator, and stops at the third. */
function equalsHint(expression: string, at: number): SyntaxHint | undefined {
  if (expression[at + 1] === "<") {
    return { message: "Use <= to compare.", start: at, end: at + 2 };
  }
  const before = expression.slice(0, at);
  const operator = ["==", "!="].find((candidate) => before.endsWith(candidate));
  if (!operator && /[<>+*/%-]=?$/.test(before)) {
    return undefined;
  }
  return { message: `Use ${operator ?? "=="} to compare.`, start: operator ? at - 2 : at, end: at + 1 };
}

/** The word at the offset, or else the one just before it: after "not", the library stops at the next word. */
function wordAt(expression: string, at: number): { text: string; start: number; end: number } | undefined {
  const words = [...expression.matchAll(/(?<![\w.])[A-Za-z]\w*/g)].map(({ 0: text, index }) => ({ text, start: index, end: index + text.length }));
  const here = words.find(({ start, end }) => start <= at && at < end);
  const before = words.find(({ end }) => end <= at && expression.slice(end, at).trim() === "");
  return [here, before].find((word) => word && Object.hasOwn(WORD_OPERATORS, word.text.toLowerCase()));
}

function withoutArrow(expression: string, at: number): string {
  const before = expression.slice(0, at);
  const body = bodyFrom(expression, at + 2);
  const [, functionName, functionList, functionItem] = FUNCTION_ARROW.exec(before) ?? [];
  const [, methodList, methodName, methodItem] = METHOD_ARROW.exec(before) ?? [];
  const [name, list, item] = functionName ? [functionName, functionList, functionItem] : [methodName, methodList, methodItem];
  // The arrow of a list inside the condition would be wrong again.
  if (!name || !body || body.includes("=>")) {
    return ANY_LIST;
  }
  return `${name === "none" ? "!" : ""}${list}.${LIST_MACROS[name]}(${item}, ${body})`;
}

/** The text up to the parenthesis that closes the call, on one line. */
function bodyFrom(expression: string, start: number): string | undefined {
  let depth = 0;
  let quote = "";
  for (let i = start; i < expression.length; i++) {
    const character = expression[i];
    if (quote) {
      quote = character === quote ? "" : quote;
    } else if (character === "'" || character === '"') {
      quote = character;
    } else if (character === "(") {
      depth++;
    } else if (character === ")" && depth-- === 0) {
      return expression.slice(start, i).trim().replace(/\s+/g, " ");
    }
  }
  return undefined;
}

const UNITS_BETWEEN: Readonly<Record<string, string>> = { secondsBetween: "s", minutesBetween: "m", hoursBetween: "h" };
/** The call is a whole side of a comparison with a number: `ok && minutesBetween(a, b) <= 15 && ok`. */
const STARTS_CONDITION = /(?:^|&&|\|\||(?<!\w)\()\s*$/;
const COMPARED_WITH_NUMBER = /^\s*(<=|>=|<|>|==|!=)\s*(\d+)\s*(?:$|&&|\|\||\))/;
const ARITHMETIC_OR_COMPARISON = /^(?:[-+*/<>]|[<>=!]=)$/;
const COUNT_FUNCTIONS = new Set(["count", "len", "length"]);
const TIME_ZONE = "'Asia/Tokyo'";

/** A function that CEL does not have, or not with these arguments. `before` and `after` are the expression around the call. */
export function functionHint(name: string, args: readonly Operand[], before: string, after: string): string | undefined {
  const [first, second] = args;
  if (name === "now" && args.length === 0) {
    return "now is a variable. Remove the parentheses.";
  }
  if (args.length === 1) {
    if (name === "not") {
      return 'Use ! instead of "not".';
    }
    if (COUNT_FUNCTIONS.has(name) && /^(?:string|list<|map<)/.test(first.type)) {
      return `Use ${grouped(first)}.size().`;
    }
    return name === "daysSince" && first.type === "date" ? `Write daysBetween(${first.text}, dateIn(now, ${TIME_ZONE})).` : undefined;
  }
  if (args.length !== 2) {
    return undefined;
  }
  if (Object.hasOwn(UNITS_BETWEEN, name)) {
    return first.type === "timestamp" && second.type === "timestamp" ? differenceHint(`${grouped(second)} - ${grouped(first)}`, UNITS_BETWEEN[name], before, after) : undefined;
  }
  if (name !== "contains") {
    return undefined;
  }
  if (first.type === "string") {
    return `Write ${grouped(first)}.contains(${second.text}).`;
  }
  return first.type.startsWith("list<") ? `Write ${grouped(second)} in ${grouped(first)}.` : undefined;
}

/** Gives the whole comparison only when it is certain what is compared: advice that turns the condition around is worse than none. */
function differenceHint(difference: string, unit: string, before: string, after: string): string {
  const [, operator, count] = COMPARED_WITH_NUMBER.exec(after) ?? [];
  return operator && STARTS_CONDITION.test(before)
    ? `Write ${difference} ${operator} duration('${count}${unit}').`
    : `Subtract the times: ${difference}. Compare the result with a duration, such as duration('15${unit}').`;
}

/** An operator between two values that do not go together. */
export function operatorHint(operator: string, left: Operand, right: Operand): string | undefined {
  const nullOperand = [left, right].find(({ type }) => type === "null");
  if (nullOperand) {
    const other = nullOperand === left ? right : left;
    return other.presence && (operator === "==" || operator === "!=") ? `Use ${operator === "==" ? "!" : ""}has(${other.presence}).` : undefined;
  }
  const whole = [left, right].find(({ text, type }) => type === "int" && /^-?\d+$/.test(text));
  const decimal = [left, right].find(({ type }) => type === "double");
  if (whole && decimal && ARITHMETIC_OR_COMPARISON.test(operator)) {
    return `${decimal.text} is a decimal. Write ${whole.text}.0.`;
  }
  const types = new Set([left.type, right.type]);
  if (types.has("date") && types.has("timestamp") && /^[<>=!]=?$/.test(operator)) {
    const asDate = ({ text, type }: Operand): string => (type === "timestamp" ? `dateIn(${text}, ${TIME_ZONE})` : text);
    return `Compare dates: ${asDate(left)} ${operator} ${asDate(right)}.`;
  }
  return undefined;
}

export function durationHint(text: string): string | undefined {
  const [, days] = /^(\d{1,6})d$/.exec(text) ?? [];
  return days ? `Durations have no days. Write duration('${Number(days) * 24}h').` : undefined;
}

function grouped({ text, isSimple }: Operand): string {
  return isSimple ? text : `(${text})`;
}
