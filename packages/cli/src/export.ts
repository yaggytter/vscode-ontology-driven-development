import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { agentActionProblem, agentToolsJson, buildContextSummary, buildStateDiagram, casesJson, objectOntologyToTurtle, stateTypeProblem, type ObjectOntology } from "@yaggytter/object-ontology-core";
import { EXIT_FAILED, EXIT_OK, parse, UsageError, type CliIo } from "./args";
import { requireObjectOntologyFile, statOrThrow } from "./files";
import { checkFile, diagnosticLine, type CheckedFile } from "./validate";

/** `oont export`: what other tools read, made from an Object Ontology file. */

interface ExportOptions {
  actions?: readonly string[];
  type?: string;
}

const EXPORTERS: Record<string, (ontology: ObjectOntology, options: ExportOptions) => string | Promise<string>> = {
  tools: agentToolsJson,
  summary: (ontology) => buildContextSummary(ontology),
  turtle: (ontology) => objectOntologyToTurtle(ontology),
  states: (ontology, { type }) => buildStateDiagram(ontology, type),
  cases: casesJson,
};
export const EXPORT_KINDS = "tools, summary, turtle, states or cases";

/** Why there is no state diagram. */
export function noStates(type: string | undefined): string {
  return `No allowedFrom names ${type ?? "a property"}, so there is no diagram.`;
}

/** What is wrong with a name in `--actions`, or undefined. */
function actionProblem(kind: string, ontology: ObjectOntology, name: string): string | undefined {
  if (kind === "tools") {
    return agentActionProblem(ontology, name);
  }
  return ontology.actionTypes.some((a) => a.apiName === name) ? undefined : `The ontology has no action type "${name}".`;
}

function reportMissingExamples(ontology: ObjectOntology, actions: readonly string[] | undefined, io: CliIo): void {
  const chosen = ontology.actionTypes.filter((a) => actions?.includes(a.apiName) ?? true);
  if (chosen.every((a) => (a.examples ?? []).length === 0)) {
    io.stderr("oont: The action types have no examples, so there are no cases.\n");
  }
}

/** The names in `--actions a,b` (which may be repeated); undefined without the option. */
function actionNames(kind: string, values: readonly string[] | undefined): string[] | undefined {
  if (values === undefined) return undefined;
  if (kind !== "tools" && kind !== "cases") {
    throw new UsageError("--actions works only with export tools and export cases.");
  }
  const names = values.flatMap((value) => value.split(",")).map((name) => name.trim());
  if (names.includes("")) {
    throw new UsageError("--actions needs names separated by commas.");
  }
  return names;
}

export interface ExportRequest {
  kind: string;
  file: string;
  /** Undefined for all action types. */
  actions?: readonly string[];
  /** The property that a state diagram shows. Undefined for all. */
  type?: string;
}

export type Exported = { ok: true; output: string; ontology: ObjectOntology; checked: CheckedFile } | { ok: false; checked: CheckedFile; /** What is wrong with `actions` or `type`. Without it, the file has errors. */ problem?: string };

/** Makes the output without writing it. Not ok when the file has errors. */
// Ontology: actionTypes.exportOntology, actionTypes.exportCases (REQ-040, REQ-041, REQ-042, REQ-043, REQ-046, REQ-051, REQ-009, REQ-082)
export async function makeExport({ kind, file, actions, type }: ExportRequest, io: CliIo): Promise<Exported> {
  const absolute = resolve(io.cwd, file);
  if (statOrThrow(absolute, file).isDirectory()) {
    throw new UsageError(`${file} is a directory; export needs one file.`);
  }
  requireObjectOntologyFile(absolute, file);
  const checked = checkFile(absolute, io);
  const { ontology } = checked.parsed;
  if (!ontology || checked.diagnostics.some((d) => d.severity === "error")) {
    return { ok: false, checked };
  }
  const problem = actions?.map((name) => actionProblem(kind, ontology, name)).find((p) => p !== undefined) ?? (type === undefined ? undefined : stateTypeProblem(ontology, type));
  if (problem !== undefined) {
    return { ok: false, checked, problem };
  }
  return { ok: true, output: await EXPORTERS[kind](ontology, { actions, type }), ontology, checked };
}

function printDiagnostics(checked: CheckedFile, io: CliIo): void {
  for (const diagnostic of checked.diagnostics) {
    io.stderr(`${diagnosticLine(checked, diagnostic)}\n`);
  }
}

export async function exportCommand(args: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parse(args, {
    output: { type: "string", short: "o" },
    actions: { type: "string", multiple: true },
    type: { type: "string" },
  });
  const [kind, file, ...extra] = positionals;
  if (kind === undefined || !(kind in EXPORTERS)) {
    throw new UsageError(kind === undefined ? `export needs a kind: ${EXPORT_KINDS}.` : `Unknown export "${kind}". Use ${EXPORT_KINDS}.`);
  }
  if (file === undefined || extra.length > 0) {
    throw new UsageError("export needs exactly one file.");
  }
  const actions = actionNames(kind, values.actions as string[] | undefined);
  const type = values.type as string | undefined;
  if (type !== undefined && kind !== "states") {
    throw new UsageError("--type works only with export states.");
  }
  const exported = await makeExport({ kind, file, actions, type }, io);
  printDiagnostics(exported.checked, io);
  if (!exported.ok) {
    if (exported.problem !== undefined) {
      throw new UsageError(exported.problem);
    }
    return EXIT_FAILED;
  }
  if (kind === "cases") {
    reportMissingExamples(exported.ontology, actions, io);
  }
  if (kind === "states" && exported.output === "") {
    io.stderr(`oont: ${noStates(type)}\n`);
    return EXIT_OK;
  }
  if (typeof values.output === "string") {
    writeFileSync(resolve(io.cwd, values.output), exported.output);
  } else {
    io.stdout(exported.output);
  }
  return EXIT_OK;
}
