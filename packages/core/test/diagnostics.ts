import type { OoDiagnosticCode } from "../src/diagnosticCodes";
import type { OoDiagnostic } from "../src/model";

const UNUSED: readonly OoDiagnosticCode[] = ["enum-value-unreachable", "action-no-rules", "validation-no-expr", "requirement-source-missing"];

/** Leaves out what may only be unfinished (REQ-073), for tests about other diagnostics whose ontologies are kept short. */
export function withoutUnused(diagnostics: readonly OoDiagnostic[]): OoDiagnostic[] {
  return diagnostics.filter((d) => !UNUSED.includes(d.code));
}
