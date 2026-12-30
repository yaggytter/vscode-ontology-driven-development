import { suggestion } from "../checks/suggestion";
import { findProperty, findSchemaType, type ObjectOntology } from "../model";
import type { ActionConditions, Question } from "./questionFile";

/** Every property of an object type or interface, where it is written. */
export function writtenProperties(ontology: ObjectOntology) {
  return [...ontology.objectTypes, ...ontology.interfaces].flatMap((type) => type.properties.map((property) => ({ type, property })));
}

/** The closest name, or, for the few values of a unit or an enum, what there is. */
function hint(name: string, known: readonly string[]): string {
  return suggestion(name, known) || (known.length > 0 && known.length <= MOST_SHOWN ? ` It has ${known.join(", ")}.` : "");
}

const MOST_SHOWN = 12;

/** Names and values of a question that the ontology does not have. Such a question would find nothing, which can look like a good answer. */
export function unknownNames(ontology: ObjectOntology, question: Question): string[] {
  const missing = (what: string, names: readonly string[] | undefined, known: readonly string[]): string[] =>
    (names ?? []).filter((name) => !known.includes(name)).map((name) => `the ontology has no ${what} "${name}".${suggestion(name, known)}`);
  const missingUnits = (names: readonly string[] | undefined): string[] => (names ?? []).filter((name) => !units.includes(name)).map((name) => `the ontology has no unit "${name}".${hint(name, units)}`);
  const types = [...ontology.objectTypes, ...ontology.interfaces].map((t) => t.apiName);
  const units = [...new Set(writtenProperties(ontology).flatMap(({ property }) => property.unit ?? []))];
  if (question.find === "properties") {
    return [...missing("object type or interface", question.where.objectType, types), ...missingUnits(question.where.unit)];
  }

  const property = (typeName: string, name: string): string[] => {
    const type = findSchemaType(ontology, typeName);
    if (!type) {
      return missing("object type or interface", [typeName], types);
    }
    return findProperty(ontology, typeName, name) ? [] : [`${typeName} has no property "${name}".${suggestion(name, type.properties.map((p) => p.apiName))}`];
  };
  const states = ({ objectType, property: name, values }: NonNullable<ActionConditions["allowedFrom"]>[number]): string[] => {
    const problems = property(objectType, name);
    const known = findProperty(ontology, objectType, name)?.property.enumValues;
    if (problems.length > 0) {
      return problems;
    }
    return known ? values.filter((v) => !known.includes(v)).map((v) => `${objectType}.${name} has no value "${v}" in its enum.${hint(v, known)}`) : [`${objectType}.${name} has no enum, so it has no states.`];
  };
  const { sets, creates, modifies, deletes, allowedFrom, requirements } = question.where;
  return [
    ...(sets?.property ?? []).flatMap((name) => property(...(name.split(".") as [string, string]))),
    ...missingUnits(sets?.unit),
    ...[creates, modifies, deletes].flatMap((names) => missing("object type or interface", names, types)),
    ...(allowedFrom ?? []).flatMap(states),
    ...missing("requirement", requirements, ontology.requirements.map((r) => r.id)),
  ];
}
