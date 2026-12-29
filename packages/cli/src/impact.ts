import { analyzeImpact, type Impact } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, reportFormat, UsageError, type CliIo } from "./args";
import { actionFingerprints } from "./fingerprint";
import { breakingText, impactText } from "./impactText";
import { readFile, readRange, type Versions } from "./ontologyVersions";
import { readCode } from "./rootChecks";

/**
 * `oont impact`: what a change of the ontology reaches (REQ-057). It reads
 * files and the local `git`; nothing goes over the network.
 */

const FAIL_ON = ["breaking", "tools", "untraced", "requirements"] as const;
type FailOn = (typeof FAIL_ON)[number];

const PROBLEMS: Readonly<Record<FailOn, (impact: Impact) => string | undefined>> = {
  breaking: ({ breaking }) => (breaking.data + breaking.tools > 0 ? `${breakingText(breaking)} (--fail-on breaking)` : undefined),
  tools: ({ tools, isToolListReordered }) => (tools.length > 0 || isToolListReordered ? "the agent tools changed (--fail-on tools)" : undefined),
  untraced: ({ untraced = [] }) => (untraced.length > 0 ? `no comment in the code names ${untraced.join(", ")} (--fail-on untraced)` : undefined),
  requirements: ({ changed }) => {
    const ids = changed.filter((c) => c.element.startsWith("requirements.") && c.change !== "added").map((c) => c.element.slice("requirements.".length));
    return ids.length > 0 ? `${ids.join(", ")} changed or ${ids.length === 1 ? "is" : "are"} gone (--fail-on requirements)` : undefined;
  },
};

function failOnOf(values: readonly string[], hasCode: boolean): FailOn[] {
  const unknown = values.find((value) => !(FAIL_ON as readonly string[]).includes(value));
  if (unknown !== undefined) {
    throw new UsageError(`Unknown value "${unknown}" for --fail-on. Use ${FAIL_ON.join(", ")}.`);
  }
  if (values.includes("untraced") && !hasCode) {
    throw new UsageError("--fail-on untraced needs at least one --code <path>.");
  }
  return FAIL_ON.filter((value) => values.includes(value));
}

function readVersions(positionals: readonly string[], ontology: string | undefined, io: CliIo): Versions {
  if (positionals.length === 1) {
    if (ontology === undefined) {
      throw new UsageError("impact needs two files, or a range <base>..<head> with --ontology <file>.");
    }
    return readRange("impact", positionals[0], ontology, io);
  }
  if (positionals.length !== 2 || ontology !== undefined) {
    throw new UsageError("impact needs two files, or a range <base>..<head> with --ontology <file>.");
  }
  return { old: readFile(positionals[0], io), new: readFile(positionals[1], io) };
}

// Ontology: actionTypes.analyzeImpact (REQ-057, REQ-058, REQ-051)
export function impactCommand(args: readonly string[], io: CliIo): number {
  const list = { type: "string", multiple: true } as const;
  const { values, positionals } = parse(args, { format: { type: "string", default: "text" }, ontology: { type: "string" }, code: list, "fail-on": list });
  const format = reportFormat(values.format);
  const code = (values.code as string[] | undefined) ?? [];
  const failOn = failOnOf((values["fail-on"] as string[] | undefined) ?? [], code.length > 0);
  const versions = readVersions(positionals, values.ontology as string | undefined, io);
  const impact = analyzeImpact(versions.old?.ontology, versions.new.ontology, code.length > 0 ? readCode(code, [], io) : undefined);
  const problems = failOn.flatMap((value) => PROBLEMS[value](impact) ?? []);
  io.stdout(format === "json" ? `${JSON.stringify(report(versions, impact, problems), null, 2)}\n` : impactText(impact, problems));
  return problems.length > 0 ? EXIT_FAILED : EXIT_OK;
}

/** What people confirmed can be compared by it; the element has its new name. */
function fingerprintsOf(versions: Versions, { changed }: Impact): (element: string) => { old: string | null; new: string | null } {
  const [before, after] = [versions.old, versions.new].map((version) => (version ? actionFingerprints(version.ontology) : new Map<string, string>()));
  const oldNames = new Map(changed.map((c) => [c.element, c.renamedFrom]));
  return (element) => {
    const name = element.slice("actionTypes.".length);
    return { old: before.get(oldNames.get(element) ?? name) ?? null, new: after.get(name) ?? null };
  };
}

function report(versions: Versions, impact: Impact, problems: readonly string[]): object {
  const fingerprintOf = fingerprintsOf(versions, impact);
  return {
    old: versions.old?.label ?? null,
    new: versions.new.label,
    changed: impact.changed.map(({ element, change, renamedFrom, looksRenamedFrom, parts, breaks, isBehavior }) => ({
      element,
      change,
      ...(renamedFrom === undefined ? {} : { renamedFrom }),
      ...(looksRenamedFrom === undefined ? {} : { looksRenamedFrom }),
      parts: parts.map((part) => part.text),
      breaks,
      behavior: isBehavior,
    })),
    affected: impact.affected.map(({ element, via, certainty, reasons }) => ({ element, via, certainty, reasons, fingerprint: fingerprintOf(element) })),
    requirements: impact.requirements,
    ...(impact.code ? { code: impact.code, untraced: impact.untraced } : {}),
    tools: impact.tools,
    toolListReordered: impact.isToolListReordered,
    breaking: impact.breaking,
    problems,
  };
}
