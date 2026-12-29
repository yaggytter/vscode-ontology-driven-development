/**
 * The kinds of diagnostics. A code is a public promise: it keeps its meaning,
 * and one code has one way to fix it. docs/<language>/reference/diagnostics.md
 * explains each of them, with an example that the tests run.
 */
// Ontology: objectTypes.Diagnostic (REQ-002)
export const DIAGNOSTIC_CODES = [
  "yaml-syntax",
  "document-too-large",
  "document-invalid",
  "version-unsupported",
  "namespace-invalid",
  "shape-invalid",
  "field-unknown",
  "field-missing",
  "field-value-invalid",
  "value-duplicate",
  "extension-unreadable",
  "name-invalid",
  "name-duplicate",
  "type-unknown",
  "enum-not-string",
  "reference-unknown",
  "property-unknown",
  "foreign-key-holder",
  "interface-property-missing",
  "reversed-by-invalid",
  "approval-with-trigger",
  "rule-alias-invalid",
  "generated-property-set",
  "rule-reference-type",
  "rule-object-missing",
  "rule-end-missing",
  "create-key-unset",
  "create-required-unset",
  "foreign-key-type",
  "set-value-type",
  "set-enum-value",
  "set-parameter-type",
  "set-parameter-open",
  "object-key-missing",
  "object-key-duplicate",
  "object-field-unknown",
  "object-value-type",
  "object-enum-value",
  "object-required-missing",
  "object-link-missing",
  "object-link-cardinality",
  "objects-truncated",
  "requirement-undefined",
  "requirement-registry-missing",
  "requirement-unreferenced",
  "requirement-duplicate-reference",
  "requirement-id-invalid",
  "requirement-title-missing",
  "expr-language-unknown",
  "expr-syntax",
  "expr-unknown-name",
  "expr-unknown-function",
  "expr-type",
  "expr-not-boolean",
  "expr-enum-value",
  "expr-literal-invalid",
  "expr-constant",
  "expr-reserved-name",
  "enum-value-unreachable",
  "action-no-rules",
  "validation-no-expr",
  "requirement-source-missing",
  "namespace-ambiguous",
  "namespace-shared",
] as const;

export type OoDiagnosticCode = (typeof DIAGNOSTIC_CODES)[number];

const DOCS_URL = "https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs";

/** Where the code is explained. Only a link: nothing is fetched. */
export function diagnosticDocsUrl(code: OoDiagnosticCode, language: string): string {
  return `${DOCS_URL}/${/^ja\b/i.test(language) ? "ja" : "en"}/reference/diagnostics.md#${code}`;
}
