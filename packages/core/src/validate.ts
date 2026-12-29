import type { Document, Node } from "yaml";
import type { OoDiagnosticCode } from "./diagnosticCodes";
import type { ObjectOntology, OoActionType, OoDiagnostic, OoObjectType, OoProperty, OoSeverity, SourceRange } from "./model";
import type { Report as CheckReport } from "./checks/report";
import { checkRuleTargets } from "./checks/ruleTargets";
import { keyRangeAt, nodeAt, type YamlPath } from "./locate";

type Report = (path: YamlPath, message: string, code: OoDiagnosticCode, severity?: OoSeverity) => void;

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/**
 * Cross-reference checks that need the whole model: every name an element
 * refers to must exist, keys must be unique across the shared name spaces,
 * and example objects must fit their types. Shape errors are reported by the
 * parser; this only sees well-formed elements.
 */
// Ontology: actionTypes.diagnoseDocument (REQ-002, REQ-003, REQ-004, REQ-044)
export function validateOntology(ontology: ObjectOntology, document: Document, objectNodes: readonly Node[]): OoDiagnostic[] {
  const diagnostics: OoDiagnostic[] = [];
  const at: Report = (path, message, code, severity = "error") => {
    diagnostics.push({ message, code, severity, range: keyRangeAt(document, path) ?? valueRange(document, path) });
  };

  const objectTypes = new Map(ontology.objectTypes.map((t) => [t.apiName, t]));
  const interfaces = new Map(ontology.interfaces.map((i) => [i.apiName, i]));
  const linkTypes = new Map(ontology.linkTypes.map((l) => [l.apiName, l]));

  for (const iface of ontology.interfaces) {
    if (objectTypes.has(iface.apiName)) {
      at(["interfaces", iface.apiName], `"${iface.apiName}" is both an object type and an interface; names must be unique.`, "name-duplicate");
    }
    for (const parent of iface.extends) {
      if (!interfaces.has(parent)) {
        at(["interfaces", iface.apiName, "extends"], `Interface ${iface.apiName} extends unknown interface "${parent}".`, "reference-unknown");
      }
    }
  }

  for (const type of ontology.objectTypes) {
    validateObjectType(type, interfaces, at);
  }

  // Link-side names become members of their object type, next to its properties.
  const memberNames = new Map<string, Set<string>>();
  const membersOf = (typeName: string): Set<string> => {
    let set = memberNames.get(typeName);
    if (!set) {
      set = new Set(objectTypes.get(typeName)?.properties.map((p) => p.apiName) ?? []);
      memberNames.set(typeName, set);
    }
    return set;
  };
  for (const link of ontology.linkTypes) {
    const base = ["linkTypes", link.apiName];
    for (const [role, side] of [["from", link.from], ["to", link.to]] as const) {
      if (!objectTypes.has(side.objectType)) {
        at([...base, role, "objectType"], `Link ${link.apiName} refers to unknown object type "${side.objectType}".`, "reference-unknown");
        continue;
      }
      const members = membersOf(side.objectType);
      if (members.has(side.name)) {
        at([...base, role, "name"], `"${side.name}" is already a property or link name on ${side.objectType}.`, "name-duplicate");
      }
      members.add(side.name);
    }
    if (link.foreignKey) {
      const holder = objectTypes.get(link.foreignKey.objectType);
      if (!holder || ![link.from.objectType, link.to.objectType].includes(holder.apiName)) {
        at([...base, "foreignKey"], `foreignKey must name a property of ${link.from.objectType} or ${link.to.objectType}.`, "foreign-key-holder");
      } else if (!holder.properties.some((p) => p.apiName === link.foreignKey!.property)) {
        at([...base, "foreignKey"], `${holder.apiName} has no property "${link.foreignKey.property}".`, "property-unknown");
      }
    }
  }

  const actionNames = new Set(ontology.actionTypes.map((a) => a.apiName));
  for (const action of ontology.actionTypes) {
    validateUndoAndApproval(action, actionNames, at);
    const base = ["actionTypes", action.apiName];
    // A created object that has a name with `as` can be used like a parameter; ruleTargets checks from where.
    const names = new Set([...action.parameters.map((p) => p.id), ...action.rules.flatMap((r) => (r.op === "createObject" && r.as !== undefined ? [r.as] : []))]);
    for (const parameter of action.parameters) {
      if (parameter.type === "objectRef") {
        if (!parameter.objectType) {
          at([...base, "parameters", parameter.id], `Parameter ${parameter.id} is an objectRef and needs objectType.`, "field-missing");
        } else if (!objectTypes.has(parameter.objectType) && !interfaces.has(parameter.objectType)) {
          at([...base, "parameters", parameter.id, "objectType"], `Unknown object type "${parameter.objectType}".`, "reference-unknown");
        }
      }
    }
    action.rules.forEach((rule, index) => {
      const rulePath = [...base, "rules", index];
      const checkParam = (field: "object" | "from" | "to"): void => {
        const ref = rule[field];
        if (ref !== undefined && !names.has(ref.replace(/^\$/, ""))) {
          at([...rulePath, field], `Rule refers to unknown parameter "${ref}".`, "reference-unknown");
        }
      };
      if (rule.op === "createLink" || rule.op === "deleteLink") {
        if (!rule.linkType) {
          at(rulePath, `A ${rule.op} rule needs linkType.`, "field-missing");
        } else if (!linkTypes.has(rule.linkType)) {
          at([...rulePath, "linkType"], `Unknown link type "${rule.linkType}".`, "reference-unknown");
        }
        checkParam("from");
        checkParam("to");
        return;
      }
      if (!rule.objectType) {
        at(rulePath, `A ${rule.op} rule needs objectType.`, "field-missing");
        return;
      }
      const target = objectTypes.get(rule.objectType);
      if (!target && !interfaces.has(rule.objectType)) {
        at([...rulePath, "objectType"], `Unknown object type "${rule.objectType}".`, "reference-unknown");
        return;
      }
      checkParam("object");
      const knownProperties = new Set((target ?? interfaces.get(rule.objectType))!.properties.map((p) => p.apiName));
      for (const [property, value] of Object.entries(rule.set)) {
        if (!knownProperties.has(property)) {
          at([...rulePath, "set", property], `${rule.objectType} has no property "${property}".`, "property-unknown");
        }
        if (value.startsWith("$") && !names.has(value.slice(1))) {
          at([...rulePath, "set", property], `Unknown parameter "${value}".`, "reference-unknown");
        }
      }
    });
  }

  const atValue: CheckReport = (path, message, code, severity) => {
    diagnostics.push({ message, code, severity, range: valueRange(document, path) });
  };
  checkRuleTargets(ontology, atValue);
  validateObjects(ontology, objectTypes, objectNodes, diagnostics);
  return diagnostics;
}

function valueRange(document: Document, path: YamlPath): SourceRange {
  for (let depth = path.length; depth >= 0; depth--) {
    const node = nodeAt(document, path.slice(0, depth));
    if (node?.range) {
      return { start: node.range[0], end: node.range[1] };
    }
  }
  return { start: 0, end: 0 };
}

function validateUndoAndApproval(
  action: OoActionType,
  actionNames: ReadonlySet<string>,
  at: Report,
): void {
  const base = ["actionTypes", action.apiName];
  const undoPath = [...base, "reversedBy"];
  if (action.reversedBy && action.reversible !== true) {
    at(undoPath, `reversedBy of ${action.apiName} needs reversible: true.`, "reversed-by-invalid");
  }
  for (const name of action.reversedBy ?? []) {
    if (name === action.apiName) {
      at(undoPath, `${action.apiName} cannot be in its own reversedBy.`, "reversed-by-invalid");
    } else if (!actionNames.has(name)) {
      at(undoPath, `reversedBy of ${action.apiName} names unknown action type "${name}".`, "reference-unknown");
    }
  }
  if (action.approval && action.trigger) {
    at([...base, "approval"], `${action.apiName} has both approval and trigger: the system would wait for a person's approval.`, "approval-with-trigger", "warning");
  }
}

function validateObjectType(
  type: OoObjectType,
  interfaces: ReadonlyMap<string, { properties: OoProperty[]; extends: string[] }>,
  at: Report,
): void {
  const base = ["objectTypes", type.apiName];
  const names = new Set(type.properties.map((p) => p.apiName));
  if (type.primaryKey && !names.has(type.primaryKey)) {
    at([...base, "primaryKey"], `primaryKey "${type.primaryKey}" is not a property of ${type.apiName}.`, "property-unknown");
  }
  if (type.titleProperty && !names.has(type.titleProperty)) {
    at([...base, "titleProperty"], `titleProperty "${type.titleProperty}" is not a property of ${type.apiName}.`, "property-unknown");
  }
  if (type.color !== undefined && !HEX_COLOR.test(type.color)) {
    at([...base, "color"], `color must be a hex color such as #3a7bd5.`, "field-value-invalid", "warning");
  }
  for (const property of type.properties) {
    if (property.enumValues && property.type !== "string") {
      at([...base, "properties", property.apiName], `enum is only meaningful on string properties.`, "enum-not-string", "warning");
    }
  }
  for (const name of type.implements) {
    const iface = interfaces.get(name);
    if (!iface) {
      at([...base, "implements"], `${type.apiName} implements unknown interface "${name}".`, "reference-unknown");
      continue;
    }
    for (const required of collectInterfaceProperties(name, interfaces)) {
      if (!names.has(required.apiName)) {
        at([...base, "implements"], `${type.apiName} implements ${name} but has no property "${required.apiName}".`, "interface-property-missing", "warning");
      }
    }
  }
}

function collectInterfaceProperties(
  name: string,
  interfaces: ReadonlyMap<string, { properties: OoProperty[]; extends: string[] }>,
  seen = new Set<string>(),
): OoProperty[] {
  if (seen.has(name)) {
    return [];
  }
  seen.add(name);
  const iface = interfaces.get(name);
  if (!iface) {
    return [];
  }
  return [...iface.properties, ...iface.extends.flatMap((parent) => collectInterfaceProperties(parent, interfaces, seen))];
}

function validateObjects(
  ontology: ObjectOntology,
  objectTypes: ReadonlyMap<string, OoObjectType>,
  objectNodes: readonly Node[],
  diagnostics: OoDiagnostic[],
): void {
  const seenKeys = new Map<string, Set<string>>();
  const sidesByType = new Map<string, Set<string>>();
  for (const link of ontology.linkTypes) {
    for (const side of [link.from, link.to]) {
      const set = sidesByType.get(side.objectType) ?? new Set<string>();
      set.add(side.name);
      sidesByType.set(side.objectType, set);
    }
  }
  const unknownTypes = new Set<string>();

  ontology.objects.forEach((record, index) => {
    const node = objectNodes[index];
    const range: SourceRange = node?.range ? { start: node.range[0], end: node.range[1] } : { start: 0, end: 0 };
    const type = objectTypes.get(record.objectType);
    if (!type) {
      if (!unknownTypes.has(record.objectType)) {
        unknownTypes.add(record.objectType);
        diagnostics.push({ message: `Objects listed for unknown object type "${record.objectType}".`, code: "reference-unknown", severity: "error", range });
      }
      return;
    }
    const key = record.values.get(type.primaryKey);
    if (key === undefined || key === null || key === "") {
      diagnostics.push({ message: `An object of ${type.apiName} is missing its primary key "${type.primaryKey}".`, code: "object-key-missing", severity: "error", range });
      return;
    }
    const keys = seenKeys.get(type.apiName) ?? new Set<string>();
    if (keys.has(String(key))) {
      diagnostics.push({ message: `Duplicate primary key ${String(key)} for ${type.apiName}.`, code: "object-key-duplicate", severity: "error", range });
    }
    keys.add(String(key));
    seenKeys.set(type.apiName, keys);

    const properties = new Set(type.properties.map((p) => p.apiName));
    const sides = sidesByType.get(type.apiName) ?? new Set<string>();
    for (const field of record.values.keys()) {
      if (!properties.has(field) && !sides.has(field)) {
        diagnostics.push({ message: `${type.apiName} has no property or link named "${field}".`, code: "object-field-unknown", severity: "warning", range });
      }
    }
  });
}
