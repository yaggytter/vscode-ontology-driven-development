import type { Node } from "yaml";
import { parseCommitTrailers } from "./commits";
import { nodeAt, pairAt } from "./locate";
import type { ObjectOntology } from "./model";
import { parseObjectOntology } from "./parse";

/**
 * The material for an ontology-grounded review of a change (gate G7 of
 * ontology-driven development): the commits and their trailers, the named
 * elements as written in the ontology, their requirements, and the diffs.
 *
 * Deterministic Markdown; no LLM and no I/O. An agent reviews against it,
 * following the review guide of the ODD agent skill.
 */

export interface ReviewCommit {
  sha: string;
  subject: string;
  /** The commit's trailer block, one `Key: value` per line. */
  trailers: string;
}

/** What the change of the ontology reaches, or why that cannot be told. */
export type ReviewImpact = { text: string } | { problem: string };

export interface ReviewContextInput {
  /** The range as given, e.g. `origin/main..HEAD`. */
  range: string;
  ontologyPath: string;
  /** Paths the code diff is limited to; empty for every file except the ontology. */
  codePaths: readonly string[];
  /** Oldest first, merges excluded. */
  commits: readonly ReviewCommit[];
  /** The ontology file at the head of the range; `undefined` when it does not exist there. */
  ontologyText: string | undefined;
  impact?: ReviewImpact;
  ontologyDiff: string;
  codeDiff: string;
}

const ELEMENT_PATH = /^(objectTypes|interfaces|linkTypes|actionTypes)\.([A-Za-z_][A-Za-z0-9_]*)$/;

/** A fenced block whose fence is longer than any run of backticks in `content`. */
function fenced(content: string, language: string): string {
  const longestRun = Math.max(0, ...(content.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}${language}\n${content.replace(/\n+$/, "")}\n${fence}\n`;
}

type Parsed = ReturnType<typeof parseObjectOntology>;

/** The element's lines as written (key line to the end of its value), or `undefined` when it is absent. */
function elementSource(text: string, document: Parsed["document"], path: string): string | undefined {
  const match = ELEMENT_PATH.exec(path);
  if (!match) return undefined;
  const pair = pairAt(document, nodeAt(document, [match[1]]) ?? null, match[2]);
  const key = pair?.key as Node | undefined;
  const value = pair?.value as Node | null | undefined;
  if (!key?.range || !value?.range) return undefined;
  const start = text.lastIndexOf("\n", key.range[0] - 1) + 1;
  return text.slice(start, value.range[1]).replace(/\s+$/, "");
}

function elementRequirements(ontology: ObjectOntology | undefined, path: string): string[] {
  const match = ELEMENT_PATH.exec(path);
  if (!ontology || !match) return [];
  const section = match[1] as "objectTypes" | "interfaces" | "linkTypes" | "actionTypes";
  return ontology[section].find((element) => element.apiName === match[2])?.requirements ?? [];
}

function unique(items: readonly string[]): string[] {
  return [...new Set(items)];
}

/** A Markdown table row; an empty cell is written as `| |`. */
function tableRow(cells: readonly string[]): string {
  return `|${cells.map((cell) => (cell === "" ? " " : ` ${cell.replace(/\|/g, "\\|")} `)).join("|")}|`;
}

function commitsTable(commits: readonly ReviewCommit[]): string {
  const rows = commits.map((commit) => {
    const { ontology, requirements } = parseCommitTrailers(commit.trailers);
    const named = ontology === undefined ? "(missing)" : ontology.kind === "none" ? "none" : ontology.elements.join(", ");
    return tableRow([`\`${commit.sha}\``, commit.subject, named, (requirements ?? []).join(", ")]);
  });
  return ["| Commit | Subject | Ontology | Requirements |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

function elementsSection(paths: readonly string[], text: string | undefined, parsed: Parsed | undefined): string {
  if (paths.length === 0) return "No elements are named in the commits.\n";
  return paths
    .map((path) => {
      const source = text !== undefined && parsed?.ontology ? elementSource(text, parsed.document, path) : undefined;
      return `### ${path}\n\n${source === undefined ? "Not in the ontology at the head of the range.\n" : fenced(source, "yaml")}`;
    })
    .join("\n");
}

function requirementsSection(ids: readonly string[], ontology: ObjectOntology | undefined): string {
  if (ids.length === 0) return "No requirements are named.\n";
  return ids
    .map((id) => {
      const requirement = ontology?.requirements.find((r) => r.id === id);
      if (!requirement) return `- **${id}** not in the requirements registry at the head of the range.`;
      return `- **${id}** ${requirement.title}${requirement.source ? ` (source: ${requirement.source})` : ""}`;
    })
    .join("\n")
    .concat("\n");
}

function noneSection(commits: readonly ReviewCommit[]): string {
  const claims = commits.filter((commit) => parseCommitTrailers(commit.trailers).ontology?.kind === "none");
  return claims.length === 0 ? "None.\n" : `${claims.map((c) => `- \`${c.sha}\` ${c.subject}`).join("\n")}\n`;
}

function impactLines(impact: ReviewImpact | undefined): string[] {
  if (!impact) return [];
  const body = "text" in impact ? fenced(impact.text, "text") : `Not compared: ${impact.problem}\n`;
  return [
    "## Impact of the ontology change",
    "",
    "What the change reaches, as `oont impact` tells it. Look also at the affected action types that no commit names.",
    "",
    body,
  ];
}

function diffSection(diff: string): string {
  return diff.trim() === "" ? "No changes.\n" : fenced(diff, "diff");
}

// Ontology: actionTypes.exportReviewContext (REQ-055)
export function buildReviewContext(input: ReviewContextInput): string {
  const parsed = input.ontologyText === undefined ? undefined : parseObjectOntology(input.ontologyText);
  const ontology = parsed?.ontology;
  const trailers = input.commits.map((commit) => parseCommitTrailers(commit.trailers));
  const elements = unique(trailers.flatMap((t) => (t.ontology?.kind === "elements" ? t.ontology.elements : [])));
  const requirementIds = unique([...trailers.flatMap((t) => t.requirements ?? []), ...elements.flatMap((path) => elementRequirements(ontology, path))]);
  const codeScope = input.codePaths.length === 0 ? "all files except the ontology" : input.codePaths.map((p) => `\`${p}\``).join(", ");
  return [
    `# Review context: ${input.range}`,
    "",
    "Generated by `oont review-context`. Review the code diff against the ontology elements and requirements below: every behavior in the diff should be described by a named element, and commits that claim no behavior change should not change behavior.",
    "",
    "## Commits",
    "",
    commitsTable(input.commits),
    "",
    "## Ontology elements named in the commits",
    "",
    elementsSection(elements, input.ontologyText, parsed),
    "## Requirements",
    "",
    requirementsSection(requirementIds, ontology),
    "## Commits that claim no behavior change",
    "",
    noneSection(input.commits),
    ...impactLines(input.impact),
    `## Ontology diff (\`${input.ontologyPath}\`)`,
    "",
    diffSection(input.ontologyDiff),
    `## Code diff (${codeScope})`,
    "",
    diffSection(input.codeDiff),
  ].join("\n");
}
