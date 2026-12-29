import type { ChangedElement, Impact, ToolChange } from "@yaggytter/object-ontology-core";
import { plural } from "./args";

/** The text report of `oont impact`. */

type Part = ChangedElement["parts"][number];
type Row = readonly [string, string];

/** Longer values, such as descriptions and expressions, are only called changed. */
const MAX_VALUE_LENGTH = 24;

function isShort(value: unknown): boolean {
  const text = String(value);
  return text.length <= MAX_VALUE_LENGTH && !text.includes("\n");
}

/** Text to add to an element or a part that came when another one with the same content went. */
function hint(name: string | undefined): string {
  return name === undefined ? "" : ` (looks renamed; write renamedFrom: ${name})`;
}

function partText({ text, change, values, items, looksRenamedFrom }: Part): string {
  if (change === "renamed") {
    return `${text} renamed from ${values?.old}`;
  }
  if (items) {
    const list = (values: readonly string[]): string => (values.every(isShort) ? values.join(", ") : String(values.length));
    const added = items.added.length > 0 ? [`added ${list(items.added)}`] : [];
    const removed = items.removed.length > 0 ? [`removed ${list(items.removed)}`] : [];
    return `${text}: ${[...added, ...removed].join("; ")}`;
  }
  if (values && isShort(values.old) && isShort(values.new)) {
    return `${text}: ${values.old} → ${values.new}`;
  }
  return `${text} ${change === "modified" ? "changed" : change}${hint(looksRenamedFrom)}`;
}

function changedText({ change, renamedFrom, looksRenamedFrom, parts, breaks, isBehavior }: ChangedElement): string {
  const differences = [...(renamedFrom === undefined ? [] : [`renamed from ${renamedFrom}`]), ...parts.map(partText)];
  const marks = [...breaks.map((who) => ` [breaks ${who}]`), ...(isBehavior ? [" [behavior]"] : [])];
  return `${change === "modified" ? differences.join("; ") : `${change}${hint(looksRenamedFrom)}`}${marks.join("")}`;
}

function toolText({ change, renamedFrom, parts, reason, breaks }: ToolChange): string {
  if (change === "reordered") {
    return "order only";
  }
  const differences = [...(change === "renamed" ? [`renamed from ${renamedFrom}`] : []), ...(parts.length > 0 ? [`${parts.join(", ")} changed`] : [])];
  return `${change === "added" || change === "removed" ? change : differences.join("; ")}${reason ? " (callers)" : ""}${breaks ? " [breaks tools]" : ""}`;
}

function withoutSection(element: string): string {
  return element.replace(/^actionTypes\./, "");
}

const CERTAINTY_TEXT = { direct: "direct", indirect: "indirect", expression: "expression", textMatch: "text match" } as const;

function codeRows({ code = [], affected, untraced = [] }: Impact): Row[] {
  const at = (element: string, isTest: boolean): string => code.filter((c) => c.element === element && c.test === isTest).map((c) => `${c.path}:${c.line}`).join(", ");
  const elements = [...new Set([...code.map((c) => c.element), ...affected.map((a) => a.element)])];
  return elements.map((element): Row => (untraced.includes(element) ? [element, "(no comment names it)"] : [element, `${at(element, false) || "(no code)"}; tests: ${at(element, true) || "(none)"}`]));
}

function section(title: string, rows: readonly Row[]): string[] {
  const width = Math.max(0, ...rows.map(([name]) => name.length));
  return rows.length === 0 ? [] : [[`${title} (${rows.length})`, ...rows.map(([name, text]) => `  ${name.padEnd(width)}   ${text}`)].join("\n")];
}

/** "2 breaking changes (1 data, 1 tools)" */
export function breakingText({ data, tools }: Impact["breaking"]): string {
  return `${plural(data + tools, "breaking change")} (${data} data, ${tools} tools)`;
}

/** What changed and what it reaches, without what `--fail-on` says about it. */
// Ontology: actionTypes.analyzeImpact, actionTypes.exportReviewContext (REQ-057, REQ-058, REQ-055)
export function impactSections(impact: Impact): string {
  const { changed, affected, requirements, tools, isToolListReordered, breaking } = impact;
  const sections = [
    ...section("Changed", changed.map((c): Row => [c.element, changedText(c)])),
    ...section("Affected action types", affected.map((a): Row => [withoutSection(a.element), `${CERTAINTY_TEXT[a.certainty]} (${a.reasons.join("; ")})`])),
    ...(requirements.length > 0 ? [`Requirements (${requirements.length})\n  ${requirements.join(", ")}`] : []),
    ...(impact.code ? section("Code", codeRows(impact)) : []),
    ...section("Agent tools", tools.map((t): Row => [t.name, toolText(t)])),
    ...(changed.some((c) => c.element === "ontology" && c.parts.some((p) => p.text === "namespace")) ? ["The namespace changed, so every IRI in the Turtle export changes."] : []),
    ...(isToolListReordered ? ["The agent tools come in another order."] : []),
    ...(breaking.data + breaking.tools > 0 ? [`${breakingText(breaking)}.`] : []),
  ];
  return (sections.length > 0 ? sections : ["No changes."]).join("\n\n");
}

// Ontology: actionTypes.analyzeImpact (REQ-057, REQ-058)
export function impactText(impact: Impact, problems: readonly string[]): string {
  const end = `${plural(problems.length, "problem")}${problems.length > 0 ? `: ${problems.join("; ")}` : ""}.`;
  return `${impactSections(impact)}\n\n${end}\n`;
}
