import type { OoActionType } from "./model";

/** How the names of tests point to the ontology. */

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Matches `word` not preceded or followed by a letter, digit, `_`, `$` or `-`. */
export function wholeWord(word: string): RegExp {
  return new RegExp(`(?<![\\w$-])${escapeRegExp(word)}(?![\\w$-])`);
}

/** Matches `borrowItem/onLoan`, but not as part of a path such as `../src/borrowItem/onLoan.json`. */
export function validationName(action: OoActionType, id: string): { name: string; pattern: RegExp } {
  const name = `${action.apiName}/${id}`;
  return { name, pattern: new RegExp(`(?<![\\w$./-])${escapeRegExp(name)}(?![\\w$/-]|\\.\\w)`) };
}

/** Matches the title of an example in the name of a test, but not a part of a longer word. Both must be `spaced`. */
export function titlePattern(title: string): RegExp {
  return new RegExp(`(?<![\\w$-])${escapeRegExp(spaced(title))}(?![\\p{L}\\p{N}])`, "u");
}

/** With one space between words. Go writes `_` for a space in the names of tests. */
export function spaced(text: string): string {
  return text.replace(/[\s_]+/g, " ").trim();
}
