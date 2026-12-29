import { DataFactory, type Quad } from "n3";
import {
  OWL_CLASS,
  OWL_DATATYPE_PROPERTY,
  OWL_FUNCTIONAL_PROPERTY,
  OWL_INVERSE_OF,
  OWL_OBJECT_PROPERTY,
  OWL_ONTOLOGY,
  RDF_TYPE,
  RDFS_COMMENT,
  RDFS_DOMAIN,
  RDFS_LABEL,
  RDFS_RANGE,
  RDFS_SUBCLASS_OF,
  XSD,
  XSD_DATATYPE,
} from "./vocabulary";
import type { ObjectOntology, OoActionType, OoLinkSide, OoLinkType, OoObjectType, OoProperty, OoRule } from "./model";
import { actionAffectedTypes, findProperty, findSchemaType, foreignKeyEnd } from "./model";
import { actionTypeIri, allowedFromIri, assignmentIri, exampleIri, linkTypeIri, memberIri, objectIri, OONT, parameterIri, requirementIri, ruleIri, triggerIri, typeIri, validationIri } from "./iris";

const { namedNode, literal, quad } = DataFactory;

/** Prefixes for Turtle export and the SPARQL examples. */
export function objectOntologyPrefixes(ontology: ObjectOntology): Record<string, string> {
  return {
    "": ontology.namespace,
    oont: OONT,
    owl: "http://www.w3.org/2002/07/owl#",
    rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
    rdfs: "http://www.w3.org/2000/01/rdf-schema#",
    xsd: XSD,
  };
}

class QuadSink {
  readonly quads: Quad[] = [];

  iri(subject: string, predicate: string, object: string): void {
    this.quads.push(quad(namedNode(subject), namedNode(predicate), namedNode(object)));
  }

  text(subject: string, predicate: string, value: string | undefined): void {
    if (value !== undefined && value !== "") {
      this.quads.push(quad(namedNode(subject), namedNode(predicate), literal(value)));
    }
  }

  typed(subject: string, predicate: string, value: string, datatype: string): void {
    this.quads.push(quad(namedNode(subject), namedNode(predicate), literal(value, namedNode(datatype))));
  }
}

function emitProperty(sink: QuadSink, ns: string, owner: string, property: OoProperty, primaryKey?: string): void {
  const iri = memberIri(ns, owner, property.apiName);
  sink.iri(iri, RDF_TYPE, OWL_DATATYPE_PROPERTY);
  sink.iri(iri, RDF_TYPE, `${OONT}Property`);
  sink.iri(iri, RDFS_DOMAIN, typeIri(ns, owner));
  sink.iri(iri, RDFS_RANGE, XSD_DATATYPE[property.type]);
  sink.text(iri, RDFS_LABEL, property.displayName ?? property.apiName);
  sink.text(iri, RDFS_COMMENT, property.description);
  sink.text(iri, `${OONT}apiName`, property.apiName);
  sink.text(iri, `${OONT}renamedFrom`, property.renamedFrom);
  sink.text(iri, `${OONT}dataType`, property.isArray ? `${property.type}[]` : property.type);
  sink.text(iri, `${OONT}unit`, property.unit);
  for (const value of property.enumValues ?? []) {
    sink.text(iri, `${OONT}enumValue`, value);
  }
  if (property.required || property.apiName === primaryKey) {
    sink.typed(iri, `${OONT}required`, "true", `${XSD}boolean`);
  }
  if (property.generated) {
    sink.typed(iri, `${OONT}generated`, "true", `${XSD}boolean`);
  }
}

function emitObjectType(sink: QuadSink, ns: string, type: OoObjectType): void {
  const iri = typeIri(ns, type.apiName);
  sink.iri(iri, RDF_TYPE, OWL_CLASS);
  sink.iri(iri, RDF_TYPE, `${OONT}ObjectType`);
  sink.text(iri, RDFS_LABEL, type.displayName ?? type.apiName);
  sink.text(iri, RDFS_COMMENT, type.description);
  sink.text(iri, `${OONT}apiName`, type.apiName);
  sink.text(iri, `${OONT}renamedFrom`, type.renamedFrom);
  sink.text(iri, `${OONT}pluralDisplayName`, type.pluralDisplayName);
  if (type.primaryKey) {
    sink.iri(iri, `${OONT}primaryKey`, memberIri(ns, type.apiName, type.primaryKey));
  }
  if (type.titleProperty) {
    sink.iri(iri, `${OONT}titleProperty`, memberIri(ns, type.apiName, type.titleProperty));
  }
  for (const iface of type.implements) {
    sink.iri(iri, `${OONT}implements`, typeIri(ns, iface));
    // Lets plain RDFS-aware queries ("every Trackable") see implementers too.
    sink.iri(iri, RDFS_SUBCLASS_OF, typeIri(ns, iface));
  }
  for (const property of type.properties) {
    emitProperty(sink, ns, type.apiName, property, type.primaryKey);
  }
}

function emitLinkSide(sink: QuadSink, ns: string, link: OoLinkType, side: OoLinkSide, other: OoLinkSide): void {
  const iri = memberIri(ns, side.objectType, side.name);
  sink.iri(iri, RDF_TYPE, OWL_OBJECT_PROPERTY);
  sink.iri(iri, RDF_TYPE, `${OONT}LinkSide`);
  if (side.cardinality === "one") {
    sink.iri(iri, RDF_TYPE, OWL_FUNCTIONAL_PROPERTY);
  }
  sink.iri(iri, RDFS_DOMAIN, typeIri(ns, side.objectType));
  sink.iri(iri, RDFS_RANGE, typeIri(ns, other.objectType));
  sink.iri(iri, OWL_INVERSE_OF, memberIri(ns, other.objectType, other.name));
  sink.iri(iri, `${OONT}linkType`, linkTypeIri(ns, link.apiName));
  sink.text(iri, RDFS_LABEL, side.displayName ?? side.name);
  sink.text(iri, `${OONT}apiName`, side.name);
  sink.text(iri, `${OONT}cardinality`, side.cardinality);
}

function emitLinkType(sink: QuadSink, ns: string, link: OoLinkType): void {
  const iri = linkTypeIri(ns, link.apiName);
  sink.iri(iri, RDF_TYPE, `${OONT}LinkType`);
  sink.text(iri, RDFS_LABEL, link.displayName ?? link.apiName);
  sink.text(iri, RDFS_COMMENT, link.description);
  sink.text(iri, `${OONT}apiName`, link.apiName);
  sink.text(iri, `${OONT}renamedFrom`, link.renamedFrom);
  sink.iri(iri, `${OONT}fromType`, typeIri(ns, link.from.objectType));
  sink.iri(iri, `${OONT}toType`, typeIri(ns, link.to.objectType));
  sink.iri(iri, `${OONT}fromSide`, memberIri(ns, link.from.objectType, link.from.name));
  sink.iri(iri, `${OONT}toSide`, memberIri(ns, link.to.objectType, link.to.name));
  emitLinkSide(sink, ns, link, link.from, link.to);
  emitLinkSide(sink, ns, link, link.to, link.from);
}

/** `<element> oont:satisfies <requirement>` for each referenced requirement (P1 spec 4.6). */
function satisfies(sink: QuadSink, ns: string, subject: string, requirementIds: readonly string[]): void {
  for (const id of requirementIds) {
    sink.iri(subject, `${OONT}satisfies`, requirementIri(ns, id));
  }
}

function emitRequirements(sink: QuadSink, ontology: ObjectOntology): void {
  const ns = ontology.namespace;
  for (const requirement of ontology.requirements) {
    const iri = requirementIri(ns, requirement.id);
    sink.iri(iri, RDF_TYPE, `${OONT}Requirement`);
    sink.text(iri, `${OONT}requirementId`, requirement.id);
    sink.text(iri, RDFS_LABEL, requirement.title);
    sink.text(iri, RDFS_COMMENT, requirement.description);
    sink.text(iri, `${OONT}source`, requirement.source);
  }
}

/** What each property of a rule's `set` becomes: a value typed by the property, a parameter, or an object that another rule creates. */
// Ontology: actionTypes.exportOntology (REQ-042)
function emitAssignments(sink: QuadSink, ontology: ObjectOntology, action: OoActionType, ruleIndex: number, rule: OoRule): void {
  if (!rule.objectType) {
    return;
  }
  const ns = ontology.namespace;
  const actionName = action.apiName;
  const r = ruleIri(ns, actionName, ruleIndex);
  const properties = findSchemaType(ontology, rule.objectType)?.properties ?? [];
  for (const [name, value] of Object.entries(rule.set)) {
    const property = memberIri(ns, rule.objectType, name);
    const a = assignmentIri(ns, actionName, ruleIndex, name);
    sink.iri(r, `${OONT}sets`, property);
    sink.iri(r, `${OONT}assignment`, a);
    sink.iri(a, RDF_TYPE, `${OONT}Assignment`);
    sink.iri(a, `${OONT}property`, property);
    const creator = action.rules.findIndex((other) => other.op === "createObject" && other.as !== undefined && value === `$${other.as}`);
    if (creator >= 0) {
      sink.iri(a, `${OONT}valueRule`, ruleIri(ns, actionName, creator));
    } else if (value.startsWith("$")) {
      sink.iri(a, `${OONT}valueParameter`, parameterIri(ns, actionName, value.slice(1)));
    } else {
      sink.typed(a, `${OONT}value`, value, XSD_DATATYPE[properties.find((p) => p.apiName === name)?.type ?? "string"]);
    }
  }
}

/** Only what an example is about: its data is made up, and would look like objects of the ontology. */
// Ontology: actionTypes.exportOntology (REQ-077)
function emitExamples(sink: QuadSink, { namespace: ns }: ObjectOntology, action: OoActionType): void {
  action.examples?.forEach(({ name, expect }, index) => {
    const e = exampleIri(ns, action.apiName, index);
    sink.iri(actionTypeIri(ns, action.apiName), `${OONT}example`, e);
    sink.iri(e, RDF_TYPE, `${OONT}Example`);
    sink.text(e, RDFS_LABEL, name);
    sink.text(e, `${OONT}expects`, expect?.outcome);
    for (const id of expect?.outcome === "rejected" ? expect.rejectedBy : []) {
      const validation = action.validations.findIndex((v) => v.id === id);
      if (validation >= 0) {
        sink.iri(e, `${OONT}rejectedBy`, validationIri(ns, action.apiName, validation));
      }
    }
  });
}

function emitActions(sink: QuadSink, ontology: ObjectOntology): void {
  const ns = ontology.namespace;
  for (const action of ontology.actionTypes) {
    const iri = actionTypeIri(ns, action.apiName);
    sink.iri(iri, RDF_TYPE, `${OONT}ActionType`);
    sink.text(iri, RDFS_LABEL, action.displayName ?? action.apiName);
    sink.text(iri, RDFS_COMMENT, action.description);
    sink.text(iri, `${OONT}apiName`, action.apiName);
    sink.text(iri, `${OONT}renamedFrom`, action.renamedFrom);
    for (const typeName of actionAffectedTypes(ontology, action)) {
      sink.iri(iri, `${OONT}affects`, typeIri(ns, typeName));
    }
    for (const parameter of action.parameters) {
      const p = parameterIri(ns, action.apiName, parameter.id);
      sink.iri(iri, `${OONT}parameter`, p);
      sink.iri(p, RDF_TYPE, `${OONT}Parameter`);
      sink.text(p, RDFS_LABEL, parameter.displayName ?? parameter.id);
      sink.text(p, RDFS_COMMENT, parameter.description);
      sink.text(p, `${OONT}apiName`, parameter.id);
      sink.text(p, `${OONT}renamedFrom`, parameter.renamedFrom);
      sink.text(p, `${OONT}dataType`, parameter.isArray ? `${parameter.type}[]` : parameter.type);
      sink.typed(p, `${OONT}required`, String(parameter.required), `${XSD}boolean`);
      sink.text(p, `${OONT}from`, parameter.from);
      if (parameter.objectType) {
        sink.iri(p, `${OONT}objectType`, typeIri(ns, parameter.objectType));
      }
    }
    action.rules.forEach((rule, index) => {
      const r = ruleIri(ns, action.apiName, index);
      sink.iri(iri, `${OONT}rule`, r);
      sink.iri(r, RDF_TYPE, `${OONT}Rule`);
      sink.text(r, `${OONT}op`, rule.op);
      sink.text(r, `${OONT}as`, rule.as);
      sink.text(r, RDFS_COMMENT, rule.description);
      if (rule.objectType) {
        sink.iri(r, `${OONT}objectType`, typeIri(ns, rule.objectType));
      }
      if (rule.linkType) {
        sink.iri(r, `${OONT}linkType`, linkTypeIri(ns, rule.linkType));
      }
      emitAssignments(sink, ontology, action, index, rule);
    });
    satisfies(sink, ns, iri, action.requirements);
    action.validations.forEach((validation, index) => {
      sink.text(iri, `${OONT}validation`, validation.description);
      const v = validationIri(ns, action.apiName, index);
      sink.iri(iri, `${OONT}validationRule`, v);
      sink.iri(v, RDF_TYPE, `${OONT}Validation`);
      sink.text(v, RDFS_LABEL, validation.description);
      sink.text(v, `${OONT}validationId`, validation.id);
      sink.text(v, `${OONT}expr`, validation.expr?.trim());
      satisfies(sink, ns, v, validation.requirements);
    });
    emitExamples(sink, ontology, action);
    for (const effect of action.sideEffects) {
      sink.text(iri, `${OONT}sideEffect`, effect);
    }
    if (action.trigger) {
      const t = triggerIri(ns, action.apiName);
      sink.iri(iri, `${OONT}trigger`, t);
      sink.iri(t, RDF_TYPE, `${OONT}Trigger`);
      sink.text(t, `${OONT}kind`, action.trigger.kind);
      sink.text(t, RDFS_COMMENT, action.trigger.description);
    }
    for (const caller of action.callers ?? []) {
      sink.text(iri, `${OONT}callers`, caller);
    }
    if (action.reversible !== undefined) {
      sink.typed(iri, `${OONT}reversible`, String(action.reversible), `${XSD}boolean`);
    }
    for (const name of action.reversedBy ?? []) {
      sink.iri(iri, `${OONT}reversedBy`, actionTypeIri(ns, name));
    }
    sink.text(iri, `${OONT}approvalBy`, action.approval?.by);
    sink.text(iri, `${OONT}approvalDescription`, action.approval?.description);
    emitAllowedFrom(sink, ontology, action);
  }
}

// Ontology: actionTypes.exportOntology (REQ-080)
function emitAllowedFrom(sink: QuadSink, ontology: ObjectOntology, action: OoActionType): void {
  const ns = ontology.namespace;
  for (const allowed of action.allowedFrom ?? []) {
    const { parameter, property, values } = allowed;
    const a = allowedFromIri(ns, action, allowed);
    sink.iri(actionTypeIri(ns, action.apiName), `${OONT}allowedFrom`, a);
    sink.iri(a, RDF_TYPE, `${OONT}AllowedFrom`);
    sink.iri(a, `${OONT}parameter`, parameterIri(ns, action.apiName, parameter));
    const type = action.parameters.find((p) => p.id === parameter)?.objectType;
    if (type) {
      sink.iri(a, `${OONT}property`, memberIri(ns, findProperty(ontology, type, property)?.owner ?? type, property));
    }
    for (const value of values) {
      sink.text(a, `${OONT}value`, value);
    }
  }
}

function literalFor(value: unknown, property: OoProperty | undefined): { value: string; datatype: string } | undefined {
  if (value === null || value === undefined || typeof value === "object") {
    return undefined;
  }
  const datatype = property ? XSD_DATATYPE[property.type] : `${XSD}string`;
  if (value instanceof Date) {
    return { value: value.toISOString(), datatype };
  }
  return { value: String(value), datatype };
}

/** Example objects become individuals; link fields and foreign keys become links in both directions. */
function emitObjects(sink: QuadSink, ontology: ObjectOntology): void {
  const ns = ontology.namespace;
  const types = new Map(ontology.objectTypes.map((t) => [t.apiName, t]));
  const sides = new Map<string, { link: OoLinkType; side: OoLinkSide; other: OoLinkSide }>();
  for (const link of ontology.linkTypes) {
    sides.set(`${link.from.objectType}.${link.from.name}`, { link, side: link.from, other: link.to });
    sides.set(`${link.to.objectType}.${link.to.name}`, { link, side: link.to, other: link.from });
  }
  const linked = new Set<string>();
  const addLink = (fromIri: string, side: OoLinkSide, toIri: string, other: OoLinkSide): void => {
    const key = `${fromIri} ${side.objectType}.${side.name} ${toIri}`;
    if (linked.has(key)) {
      return;
    }
    linked.add(key);
    sink.iri(fromIri, memberIri(ns, side.objectType, side.name), toIri);
    sink.iri(toIri, memberIri(ns, other.objectType, other.name), fromIri);
    linked.add(`${toIri} ${other.objectType}.${other.name} ${fromIri}`);
  };

  const keyOf = (typeName: string, record: { values: ReadonlyMap<string, unknown> }): string | undefined => {
    const type = types.get(typeName);
    const key = type ? record.values.get(type.primaryKey) : undefined;
    return key === undefined || key === null || key === "" ? undefined : String(key);
  };

  for (const record of ontology.objects) {
    const type = types.get(record.objectType);
    const key = keyOf(record.objectType, record);
    if (!type || key === undefined) {
      continue;
    }
    const iri = objectIri(ns, type.apiName, key);
    sink.iri(iri, RDF_TYPE, typeIri(ns, type.apiName));
    const title = type.titleProperty ? record.values.get(type.titleProperty) : undefined;
    sink.text(iri, RDFS_LABEL, title === undefined || title === null ? key : String(title));
    for (const [field, value] of record.values) {
      const property = type.properties.find((p) => p.apiName === field);
      const side = sides.get(`${type.apiName}.${field}`);
      if (side) {
        const targets = Array.isArray(value) ? value : [value];
        for (const target of targets) {
          if (target !== null && target !== undefined && typeof target !== "object") {
            addLink(iri, side.side, objectIri(ns, side.other.objectType, String(target)), side.other);
          }
        }
        continue;
      }
      if (!property) {
        continue;
      }
      for (const item of Array.isArray(value) ? value : [value]) {
        const lit = literalFor(item, property);
        if (lit) {
          sink.typed(iri, memberIri(ns, type.apiName, field), lit.value, lit.datatype);
        }
      }
    }
  }

  for (const link of ontology.linkTypes) {
    const holder = foreignKeyEnd(link);
    if (!link.foreignKey || !holder) {
      continue;
    }
    const holderSide = link[holder];
    const otherSide = link[holder === "from" ? "to" : "from"];
    for (const record of ontology.objects) {
      if (record.objectType !== holderSide.objectType) {
        continue;
      }
      const key = keyOf(record.objectType, record);
      const target = record.values.get(link.foreignKey.property);
      if (key === undefined || target === undefined || target === null || typeof target === "object") {
        continue;
      }
      addLink(
        objectIri(ns, holderSide.objectType, key),
        holderSide,
        objectIri(ns, otherSide.objectType, String(target)),
        otherSide,
      );
    }
  }
}

/**
 * The RDF projection of an Object Ontology, in two layers at once: plain
 * OWL/RDFS terms (so generic SPARQL and the Turtle export read naturally to
 * anyone who knows OWL) plus the `oont:` vocabulary for the concepts OWL has
 * no word for — link types, action types, parameters, rules.
 */
export function objectOntologyToQuads(ontology: ObjectOntology): Quad[] {
  const sink = new QuadSink();
  const ns = ontology.namespace;
  sink.iri(ns, RDF_TYPE, OWL_ONTOLOGY);
  sink.text(ns, RDFS_LABEL, ontology.name);
  sink.text(ns, RDFS_COMMENT, ontology.description);
  sink.text(ns, `${OONT}exprLanguage`, ontology.exprLanguage);
  for (const iface of ontology.interfaces) {
    const iri = typeIri(ns, iface.apiName);
    sink.iri(iri, RDF_TYPE, OWL_CLASS);
    sink.iri(iri, RDF_TYPE, `${OONT}Interface`);
    sink.text(iri, RDFS_LABEL, iface.displayName ?? iface.apiName);
    sink.text(iri, RDFS_COMMENT, iface.description);
    sink.text(iri, `${OONT}apiName`, iface.apiName);
    sink.text(iri, `${OONT}renamedFrom`, iface.renamedFrom);
    for (const parent of iface.extends) {
      sink.iri(iri, `${OONT}extends`, typeIri(ns, parent));
      sink.iri(iri, RDFS_SUBCLASS_OF, typeIri(ns, parent));
    }
    for (const property of iface.properties) {
      emitProperty(sink, ns, iface.apiName, property);
    }
    satisfies(sink, ns, iri, iface.requirements);
  }
  for (const type of ontology.objectTypes) {
    emitObjectType(sink, ns, type);
    satisfies(sink, ns, typeIri(ns, type.apiName), type.requirements);
  }
  for (const link of ontology.linkTypes) {
    emitLinkType(sink, ns, link);
    satisfies(sink, ns, linkTypeIri(ns, link.apiName), link.requirements);
  }
  emitActions(sink, ontology);
  emitRequirements(sink, ontology);
  emitObjects(sink, ontology);
  return sink.quads;
}
