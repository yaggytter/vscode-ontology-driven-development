import { nodeAt } from "./locate";
import type { OoDiagnostic } from "./model";
import { rangeOf, type ParsedObjectOntology } from "./parse";

/** Files named in one message before the rest are only counted. */
const MAX_NAMED_FILES = 3;

export interface NamedOntology {
  /** As shown to the user; two entries with the same path are the same file. */
  path: string;
  parsed: ParsedObjectOntology;
}

function listed(paths: readonly string[]): string {
  const rest = paths.length - MAX_NAMED_FILES;
  return `${paths.slice(0, MAX_NAMED_FILES).join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`;
}

/**
 * For each file whose namespace another file also has, the diagnostic that
 * says so. It needs all the files, so only `oont validate` reports it; the
 * extension reads one document at a time.
 */
// Ontology: actionTypes.validateOntologies (REQ-050)
export function sharedNamespaceInfo(files: readonly NamedOntology[]): Map<string, OoDiagnostic> {
  // After a syntax error the namespace line may be missing from the model.
  const readable = files.filter(({ parsed }) => parsed.document.errors.length === 0);
  const pathsByNamespace = new Map<string, Set<string>>();
  for (const { path, parsed } of readable) {
    if (parsed.ontology) {
      const { namespace } = parsed.ontology;
      pathsByNamespace.set(namespace, new Set([...(pathsByNamespace.get(namespace) ?? []), path]));
    }
  }
  const found = new Map<string, OoDiagnostic>();
  for (const { path, parsed } of readable) {
    const namespace = parsed.ontology?.namespace;
    const others = [...(pathsByNamespace.get(namespace ?? "") ?? [])].filter((other) => other !== path);
    if (namespace === undefined || others.length === 0) {
      continue;
    }
    found.set(path, {
      severity: "info",
      code: "namespace-shared",
      message: `The namespace "${namespace}" is also used by ${listed(others)}. Elements with the same name get the same IRI.`,
      range: rangeOf(nodeAt(parsed.document, ["namespace"]) ?? nodeAt(parsed.document, ["name"])),
    });
  }
  return found;
}
