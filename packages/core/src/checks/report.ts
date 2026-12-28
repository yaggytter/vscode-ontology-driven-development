import type { OoDiagnosticCode } from "../diagnosticCodes";
import type { YamlPath } from "../locate";
import type { OoSeverity } from "../model";

/** Adds a diagnostic at the value at `path`: the value is what does not fit, not its key. */
export type Report = (path: YamlPath, message: string, code: OoDiagnosticCode, severity: OoSeverity) => void;

/** "a Room", "an integer". */
export function withArticle(name: string): string {
  return `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
}
