import type { ASTNode } from "@marcbachmann/cel-js";
import { isReservedName } from "./cel";
import { celType, childrenOf, createEnvironment, declareVariables, memberOf, OBJECT_PREFIX, withParams, type CheckedNode, type ExprType, type Types } from "./celEnvironment";

/**
 * The properties and link ends that an expression reads, as `Room.capacity`.
 * Undefined when the expression is not valid.
 */
export type ReferenceReader = (expression: string, variables: ReadonlyMap<string, ExprType>) => ReadonlySet<string> | undefined;

// Ontology: actionTypes.analyzeImpact (REQ-057)
export function createReferenceReader(types: Types): ReferenceReader {
  const { environment } = createEnvironment(types);
  return (expression, variables) => {
    const known = withParams(types, variables);
    try {
      const scoped = environment.clone();
      declareVariables(scoped, variables, known, (name) => isReservedName(name, "variable"));
      const parsed = scoped.parse(expression);
      return parsed.check().valid ? referencesIn(parsed.ast, known) : undefined;
    } catch {
      return undefined;
    }
  };
}

function referencesIn(ast: ASTNode, types: Types): ReadonlySet<string> {
  const found = new Set<string>();
  /** The library does not give a type to what is inside has(). */
  const typeOf = (node: ASTNode): string | undefined => {
    const checked = (node as CheckedNode).checkedType?.name;
    if (checked !== undefined) {
      return checked;
    }
    const member = memberOf(node);
    const owner = member && typeOf(member.owner);
    const field = owner?.startsWith(OBJECT_PREFIX) ? types.get(owner.slice(OBJECT_PREFIX.length))?.fields?.get(member?.name ?? "") : undefined;
    return field && celType(field, types);
  };
  const visit = (node: ASTNode): void => {
    const member = memberOf(node);
    const owner = member && typeOf(member.owner);
    if (member && owner?.startsWith(OBJECT_PREFIX)) {
      found.add(`${owner.slice(OBJECT_PREFIX.length)}.${member.name}`);
    }
    childrenOf(node).forEach(visit);
  };
  visit(ast);
  return found;
}
