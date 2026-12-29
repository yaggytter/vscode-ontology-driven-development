import { createReferenceReader } from "../checks/celReferences";
import { typeTable, variablesOf } from "../checks/expressions";
import { findProperty, type ObjectOntology, type OoActionType, type OoLinkType } from "../model";
import { elementTrees } from "./elements";
import { canonicalText, isSteps, type Tree } from "./tree";

/**
 * What a person confirms when they confirm an action type, as one text: the
 * action itself, and the properties and links that its rules and expressions
 * use. A hash of it is the fingerprint of the action (REQ-083).
 *
 * Changing what is in here, or its form, makes everyone confirm again. Raise
 * the version when you do. A field that the format gets later must not
 * change the text of a file that does not use it.
 */
export const CONTENT_VERSION = 1;

const STRINGS = [/[rR][bB]?'''[^]*?'''/, /[rR][bB]?"""[^]*?"""/, /[rR][bB]?'[^']*'/, /[rR][bB]?"[^"]*"/, /'''(?:\\[^]|[^\\])*?'''/, /"""(?:\\[^]|[^\\])*?"""/, /'(?:\\[^]|[^'\\])*'/, /"(?:\\[^]|[^"\\])*"/];
const TOKEN = new RegExp(`(${STRINGS.map((s) => s.source).join("|")})|((?:\\s|//[^\\n]*)+)|[^]`, "gu");
const WORD_END = /[\p{L}\p{N}_]$/u;
const WORD_START = /^[\p{L}\p{N}_]/u;

/** Without comments and the spaces that mean nothing. It does not parse, so that a new version of the CEL library changes nothing. */
export function normalizedExpression(expression: string): string {
  const tokens = [...expression.trim().matchAll(TOKEN)].map(([text, , space]) => (space === undefined ? text : " "));
  return tokens.reduce((done, token, i) => done + (token === " " && !(WORD_END.test(done) && WORD_START.test(tokens[i + 1] ?? "")) ? "" : token), "");
}

function without(tree: Tree, ...names: string[]): Tree {
  return tree instanceof Map ? new Map([...tree].filter(([key]) => !names.includes(key))) : tree;
}

function isEmpty(tree: Tree): boolean {
  return tree instanceof Map || tree instanceof Set ? tree.size === 0 : isSteps(tree) && tree.items.length === 0;
}

/**
 * One field of an action type, without what is not part of its content. An expression
 * in another language stays as written: `//` need not be a comment there.
 */
function contentOf(field: string, tree: Tree, isCel: boolean): Tree {
  if (field === "parameters" && tree instanceof Map) {
    return new Map([...tree].map(([id, parameter]) => [id, without(parameter, "displayName")]));
  }
  if (field !== "validations" || !isSteps(tree)) {
    return tree;
  }
  const items = tree.items.map((item) => {
    const kept = without(item.tree, "requirements");
    const expr = kept instanceof Map ? kept.get("expr") : undefined;
    return { ...item, tree: isCel && kept instanceof Map && typeof expr === "string" ? new Map([...kept, ["expr", normalizedExpression(expr)]]) : kept };
  });
  return { ...tree, items };
}

function linkContent({ from, to }: OoLinkType): Tree {
  return new Map([from, to].map((end, i) => [i === 0 ? "from" : "to", new Map([["objectType", end.objectType], ["name", end.name], ["cardinality", end.cardinality]])]));
}

/** The content of each action type by its name. The name itself is not in it. */
// Ontology: actionTypes.analyzeImpact (REQ-083)
export function actionContents(ontology: ObjectOntology): ReadonlyMap<string, string> {
  const isCel = ontology.exprLanguage === "cel";
  const trees = elementTrees(ontology);
  const read = createReferenceReader(typeTable(ontology, () => false));
  const links = new Map(ontology.linkTypes.map((link) => [link.apiName, link]));
  const linksByEnd = new Map(ontology.linkTypes.flatMap((link) => [link.from, link.to].map((end) => [`${end.objectType}.${end.name}`, link])));

  const usedBy = (action: OoActionType): Map<string, Tree> => {
    const isSet = action.rules.flatMap((rule) => Object.keys(rule.set).map((property) => `${rule.objectType ?? ""}.${property}`));
    const isRead = isCel ? action.validations.flatMap((v) => (v.expr?.trim() ? [...(read(v.expr, variablesOf(action)) ?? [])] : [])) : [];
    const isState = (action.allowedFrom ?? []).map(({ parameter, property }) => `${action.parameters.find((p) => p.id === parameter)?.objectType ?? ""}.${property}`);
    const names = [...new Set([...isSet, ...isRead, ...isState])];
    const properties = names.flatMap((name): Array<[string, Tree]> => {
      const [typeName, propertyName] = name.split(".");
      const property = findProperty(ontology, typeName, propertyName)?.property;
      if (!property) {
        return [];
      }
      const { type, isArray, enumValues, required, unit } = property;
      return [[name, new Map<string, Tree>([["type", isArray ? `${type}[]` : type], ["required", required], ...(enumValues ? [["enum", new Set(enumValues)] as const] : []), ...(unit === undefined ? [] : [["unit", unit] as const])])]];
    });
    const used = [...action.rules.map((rule) => links.get(rule.linkType ?? "")), ...names.map((name) => linksByEnd.get(name))].filter((link) => link !== undefined);
    return new Map([...properties, ...used.map((link): [string, Tree] => [`link ${link.from.objectType}.${link.from.name}`, linkContent(link)])]);
  };

  return new Map(
    ontology.actionTypes.map((action) => {
      const tree = trees.get(`actionTypes.${action.apiName}`);
      const fields = tree instanceof Map ? [...without(tree, "displayName", "requirements") as ReadonlyMap<string, Tree>] : [];
      const own = new Map(fields.map(([field, value]) => [field, contentOf(field, value, isCel)] as const).filter(([, value]) => !isEmpty(value)));
      return [action.apiName, canonicalText(new Map<string, Tree>([["action", own], ["uses", usedBy(action)]]))];
    }),
  );
}
