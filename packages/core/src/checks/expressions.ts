import { isScalar, type Node } from "yaml";
import type { ObjectOntology, OoDiagnostic, OoValidation, SourceRange } from "../model";
import { syntaxProblem, type ExpressionProblem } from "./cel";

/** The expressions of the validations, when the file says that they are CEL. */
// Ontology: actionTypes.diagnoseDocument (REQ-074)
export function checkExpressions(ontology: ObjectOntology, nodes: ReadonlyMap<OoValidation, Node>): OoDiagnostic[] {
  if (ontology.exprLanguage !== "cel") {
    return [];
  }
  return ontology.actionTypes.flatMap((action) =>
    action.validations.flatMap((validation): OoDiagnostic[] => {
      const node = nodes.get(validation);
      const problem = validation.expr?.trim() ? syntaxProblem(validation.expr) : undefined;
      if (!node || !problem || !validation.expr) {
        return [];
      }
      return [{ message: problem.message, code: "expr-syntax", severity: "error", range: rangeInFile(node, validation.expr, problem) }];
    }),
  );
}

/** The part of the file with the problem, or the whole expression when YAML escapes or folds it so that the offsets differ. */
function rangeInFile(node: Node, expression: string, { start, end }: ExpressionProblem): SourceRange {
  if (!node.range) {
    return { start: 0, end: 0 };
  }
  const [from, to] = node.range;
  const quotes = isScalar(node) && (node.type === "QUOTE_DOUBLE" || node.type === "QUOTE_SINGLE") ? 1 : 0;
  // Every escape and every fold makes the text in the file longer than the value.
  if (to - from - 2 * quotes !== expression.length) {
    return { start: from, end: to };
  }
  // Something is missing at the end: point to the last character.
  const first = Math.min(start, expression.trimEnd().length - 1);
  return { start: from + quotes + first, end: from + quotes + Math.max(end, first + 1) };
}
