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

function partText({ text, change, values, items }: Part): string {
  if (items) {
    const list = (values: readonly string[]): string => (values.every(isShort) ? values.join(", ") : String(values.length));
    const added = items.added.length > 0 ? [`added ${list(items.added)}`] : [];
    const removed = items.removed.length > 0 ? [`removed ${list(items.removed)}`] : [];
    return `${text}: ${[...added, ...removed].join("; ")}`;
  }
  if (values && isShort(values.old) && isShort(values.new)) {
    return `${text}: ${values.old} → ${values.new}`;
  }
  return `${text} ${change === "modified" ? "changed" : change}`;
}

function toolText({ change, parts, reason }: ToolChange): string {
  if (change === "reordered") {
    return "order only";
  }
  return `${change === "modified" ? `${parts.join(", ")} changed` : change}${reason ? " (callers)" : ""}`;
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

// Ontology: actionTypes.analyzeImpact (REQ-057)
export function impactText(impact: Impact, problems: readonly string[]): string {
  const { changed, affected, requirements, tools, isToolListReordered } = impact;
  const sections = [
    ...section("Changed", changed.map((c): Row => [c.element, c.change === "modified" ? c.parts.map(partText).join("; ") : c.change])),
    ...section("Affected action types", affected.map((a): Row => [withoutSection(a.element), `${CERTAINTY_TEXT[a.certainty]} (${a.reasons.join("; ")})`])),
    ...(requirements.length > 0 ? [`Requirements (${requirements.length})\n  ${requirements.join(", ")}`] : []),
    ...(impact.code ? section("Code", codeRows(impact)) : []),
    ...section("Agent tools", tools.map((t): Row => [t.name, toolText(t)])),
    ...(isToolListReordered ? ["The agent tools come in another order."] : []),
  ];
  const body = sections.length > 0 ? sections : ["No changes."];
  const end = `${plural(problems.length, "problem")}${problems.length > 0 ? `: ${problems.join("; ")}` : ""}.`;
  return `${[...body, end].join("\n\n")}\n`;
}
