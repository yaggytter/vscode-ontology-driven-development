/**
 * The words of a name that someone typed: separated by anything that is not
 * an ASCII letter or digit, and by the capitals inside a word, so that
 * `wateringFrequency` and `watering frequency` give the same words.
 * An abbreviation is one word (`URLValue` -> `URL`, `Value`; `IDs` -> `IDs`: a
 * single `s` after capitals is a plural).
 */
function wordsOf(name: string): string[] {
  return name
    .normalize("NFKC")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z](?!s(?![a-z]))[a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

// Ontology: actionTypes.editFromDiagram (REQ-021, REQ-022)
/** `"delivery route"` -> `DeliveryRoute` / `deliveryRoute`; empty when nothing ASCII survives. */
export function joinWords(name: string, style: "PascalCase" | "camelCase"): string {
  return wordsOf(name)
    .map((word, i) => (i === 0 && style === "camelCase" ? word.toLowerCase() : word[0].toUpperCase() + word.slice(1)))
    .join("");
}
