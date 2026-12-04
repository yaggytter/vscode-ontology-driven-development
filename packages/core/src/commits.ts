import type { ObjectOntology } from "./model";

/**
 * Ontology-first check (gate G3 of ontology-driven development): a commit that
 * changes code names, in its `Ontology:` trailer, elements that were already in
 * the ontology before it, and the requirements they realize in `Requirements:`.
 *
 * This module does no I/O. The caller reads the commits from Git and passes
 * a lookup for the ontology as of the commit and as of its parent.
 */

export type OntologyTrailer = { kind: "none" } | { kind: "elements"; elements: string[] };

export interface CommitTrailers {
  /** Absent when the commit has no `Ontology:` trailer. */
  ontology?: OntologyTrailer;
  /** Absent when the commit has no `Requirements:` trailer. */
  requirements?: string[];
}

export interface CommitToCheck {
  sha: string;
  subject: string;
  /** The commit's trailer block, one `Key: value` per line. */
  trailers: string;
  /** Whether the commit changes any of the paths treated as code. */
  changesCode: boolean;
}

export interface CommitProblem {
  sha: string;
  subject: string;
  message: string;
}

/** The ontology as of the commit's parent or the commit itself; `undefined` when the file does not exist there. */
export type OntologyAt = (when: "parent" | "commit") => ObjectOntology | undefined;

const ELEMENT_SECTIONS = ["objectTypes", "interfaces", "linkTypes", "actionTypes"] as const;
type ElementSection = (typeof ELEMENT_SECTIONS)[number];
const ELEMENT_PATH = /^(objectTypes|interfaces|linkTypes|actionTypes)\.([A-Za-z_][A-Za-z0-9_]*)$/;
const TRAILER_LINE = /^([A-Za-z][A-Za-z0-9-]*)\s*:\s*(.*)$/;
const NONE = /^none\b/i;

function splitList(value: string): string[] {
  return value
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

/** Reads `Ontology:` and `Requirements:` (keys are case-insensitive; repeated trailers are joined). */
export function parseCommitTrailers(trailers: string): CommitTrailers {
  const ontologyValues: string[] = [];
  const requirementValues: string[] = [];
  for (const line of trailers.split(/\r?\n/)) {
    const match = TRAILER_LINE.exec(line.trim());
    if (!match) continue;
    const key = match[1].toLowerCase();
    if (key === "ontology") ontologyValues.push(match[2].trim());
    if (key === "requirements") requirementValues.push(match[2].trim());
  }
  const result: CommitTrailers = {};
  if (ontologyValues.length > 0) {
    result.ontology = ontologyValues.some((value) => NONE.test(value))
      ? { kind: "none" }
      : { kind: "elements", elements: ontologyValues.flatMap(splitList) };
  }
  if (requirementValues.length > 0) {
    result.requirements = requirementValues.flatMap(splitList);
  }
  return result;
}

function hasElement(ontology: ObjectOntology | undefined, section: ElementSection, apiName: string): boolean {
  return ontology?.[section].some((element) => element.apiName === apiName) ?? false;
}

function hasRequirement(ontology: ObjectOntology | undefined, id: string): boolean {
  return ontology?.requirements.some((requirement) => requirement.id === id) ?? false;
}

const ADDED_HERE = "was added in this commit; commit the ontology change before the code.";

function elementProblems(elements: readonly string[], commit: CommitToCheck, at: OntologyAt): string[] {
  const checked = commit.changesCode ? at("parent") : at("commit");
  const where = commit.changesCode ? "is not in the ontology before this commit." : "is not in the ontology.";
  return elements.flatMap((path): string[] => {
    const match = ELEMENT_PATH.exec(path);
    if (!match) {
      return [`Ontology: "${path}" is not an element path (<section>.<apiName>, section one of ${ELEMENT_SECTIONS.join(", ")}).`];
    }
    const [section, apiName] = [match[1] as ElementSection, match[2]];
    if (hasElement(checked, section, apiName)) return [];
    const addedHere = commit.changesCode && hasElement(at("commit"), section, apiName);
    return [`Ontology: ${path} ${addedHere ? ADDED_HERE : where}`];
  });
}

function requirementProblems(ids: readonly string[], commit: CommitToCheck, at: OntologyAt): string[] {
  const checked = commit.changesCode ? at("parent") : at("commit");
  const where = commit.changesCode ? "is not in the requirements registry before this commit." : "is not in the requirements registry.";
  return ids.flatMap((id): string[] => {
    if (hasRequirement(checked, id)) return [];
    const addedHere = commit.changesCode && hasRequirement(at("commit"), id);
    return [`Requirements: ${id} ${addedHere ? ADDED_HERE : where}`];
  });
}

function commitMessages(commit: CommitToCheck, at: OntologyAt): string[] {
  const { ontology, requirements } = parseCommitTrailers(commit.trailers);
  if (ontology === undefined) {
    return commit.changesCode ? ["Changes code but has no Ontology: trailer. Use Ontology: none for a change without behavior change."] : [];
  }
  if (ontology.kind === "none") {
    return [];
  }
  const missingRequirements = requirements === undefined ? ["Names ontology elements but has no Requirements: trailer."] : [];
  return [
    ...elementProblems(ontology.elements, commit, at),
    ...missingRequirements,
    ...requirementProblems(requirements ?? [], commit, at),
  ];
}

// Ontology: actionTypes.checkCommits (REQ-053)
export function checkCommit(commit: CommitToCheck, at: OntologyAt): CommitProblem[] {
  return commitMessages(commit, at).map((message) => ({ sha: commit.sha, subject: commit.subject, message }));
}
