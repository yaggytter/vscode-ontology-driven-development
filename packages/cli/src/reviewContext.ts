import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { analyzeImpact, buildReviewContext, type ReviewImpact } from "@yaggytter/object-ontology-core";
import { EXIT_OK, parse, UsageError, type CliIo } from "./args";
import { ABBREV_LENGTH, commitSubjectAndTrailers, fromRepoRoot, Git, listCommits, mergeBase, splitRange } from "./git";
import { impactSections } from "./impactText";
import { readRange } from "./ontologyVersions";

/** The same history gives the same text: no colors, external diff tools, text conversion or abbreviation length from the user's config. */
const PLAIN_DIFF = ["--no-color", "--no-ext-diff", "--no-textconv", `--abbrev=${ABBREV_LENGTH}`];

/**
 * `oont review-context`: the material for an ontology-grounded review of a
 * Git range (gate G7). Deterministic Markdown from the local `git`; no LLM.
 */

/** As `oont impact` says it, or why the versions cannot be compared: the rest of the material is still useful. */
// Ontology: actionTypes.exportReviewContext (REQ-055, REQ-057, REQ-058)
function impactOf(range: string, ontology: string, io: CliIo): ReviewImpact {
  try {
    const versions = readRange("review-context", range, ontology, io);
    return { text: impactSections(analyzeImpact(versions.old?.ontology, versions.new.ontology)) };
  } catch (error) {
    if (error instanceof UsageError) {
      return { problem: error.message };
    }
    throw error;
  }
}

// Ontology: actionTypes.exportReviewContext (REQ-055, REQ-051)
export function reviewContextCommand(args: readonly string[], io: CliIo): number {
  const { values, positionals } = parse(args, {
    ontology: { type: "string" },
    code: { type: "string", multiple: true },
    since: { type: "string" },
    output: { type: "string", short: "o" },
  });
  if (positionals.length !== 1) {
    throw new UsageError("review-context needs exactly one range, for example origin/main..HEAD.");
  }
  const ontology = values.ontology as string | undefined;
  if (ontology === undefined) {
    throw new UsageError("review-context needs --ontology <file>.");
  }
  const range = positionals[0];
  const { base, head } = splitRange("review-context", range);
  const git = new Git(io.cwd);
  const prefix = git.run(["rev-parse", "--show-prefix"]).trim();
  for (const revision of [base, head]) {
    git.run(["rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`]);
  }
  const start = mergeBase(git, base, head);
  const ontologyPath = fromRepoRoot(prefix, ontology);
  const codePaths = ((values.code as string[] | undefined) ?? []).map((path) => fromRepoRoot(prefix, path));
  const codeSpec = codePaths.length > 0 ? codePaths.map((p) => (p === "" ? ":/" : `:/${p}`)) : [":/", `:(top,exclude)${ontologyPath}`];

  const text = buildReviewContext({
    range,
    ontologyPath,
    codePaths,
    commits: listCommits(git, range, values.since as string | undefined).map((sha) => ({ sha, ...commitSubjectAndTrailers(git, sha) })),
    ontologyText: git.tryRun(["show", "--no-textconv", `${head}:${ontologyPath}`]),
    impact: impactOf(range, ontology, io),
    ontologyDiff: git.run(["diff", ...PLAIN_DIFF, start, head, "--", `:/${ontologyPath}`]),
    codeDiff: git.run(["diff", ...PLAIN_DIFF, start, head, "--", ...codeSpec]),
  });

  const output = values.output as string | undefined;
  if (output === undefined) {
    io.stdout(text);
  } else {
    writeFileSync(resolve(io.cwd, output), text);
  }
  return EXIT_OK;
}
