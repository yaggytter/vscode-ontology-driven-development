import type { Node } from "yaml";
import { checkAllowedStates } from "./checks/allowedStates";
import { evaluateExamples } from "./checks/evaluateExamples";
import type { Report } from "./checks/report";
import { keyRangeAt, nodeAt, type YamlPath } from "./locate";
import type { OoDiagnostic } from "./model";
import { parseObjectOntology, type ParsedObjectOntology, type ParseOptions } from "./parse";
import { valueRange } from "./validate";

/**
 * Everything that can be told about a file: what `parseObjectOntology` finds,
 * and what the examples and allowedFrom show about the expressions. Edits from the diagram
 * use only the first, so that a wrong example does not stop the edit that
 * repairs it.
 */
// Ontology: actionTypes.diagnoseDocument, actionTypes.validateOntologies (REQ-078, REQ-081)
export function checkObjectOntology(text: string, options: ParseOptions = {}): ParsedObjectOntology {
  const parsed = parseObjectOntology(text, options);
  const { ontology, document, sources } = parsed;
  if (!ontology || !sources) {
    return parsed;
  }
  const found: OoDiagnostic[] = [];
  const errors = parsed.diagnostics.filter((d) => d.severity === "error");
  const hasErrorAt = (node: Node | null | undefined): boolean => {
    const range = node?.range;
    return range != null && errors.some((d) => d.range.start >= range[0] && d.range.end <= range[2]);
  };
  const atValue: Report = (path, message, code, severity) => {
    found.push({ message, code, severity, range: valueRange(document, path) });
  };
  const atKey: Report = (path, message, code, severity) => {
    found.push({ message, code, severity, range: keyRangeAt(document, path) ?? valueRange(document, path) });
  };
  const hasErrorIn = (path: YamlPath): boolean => hasErrorAt(nodeAt(document, path));
  evaluateExamples(ontology, { ...sources, atKey, atValue, hasErrorAt, hasErrorIn });
  checkAllowedStates(ontology, { ...sources, atKey, atValue, hasErrorIn });
  return { ...parsed, diagnostics: [...parsed.diagnostics, ...found] };
}
