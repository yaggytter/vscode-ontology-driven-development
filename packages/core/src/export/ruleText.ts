import type { ObjectOntology, OoActionType, OoRule } from "../model";

/** Values that read clearly without quotes: letters of any script, digits and `_ . : + -`, or a `$parameter`. */
const PLAIN_VALUE = /^\$?[\p{L}\p{M}\p{N}_.:+-]+$/u;

/** The value as it is when it reads clearly, else in quotes. */
export function valueText(value: string): string {
  return PLAIN_VALUE.test(value) ? value : JSON.stringify(value);
}

/** "status = cancelled, startsAt = $startsAt"; empty when the rule sets nothing. */
// Ontology: actionTypes.exportOntology, actionTypes.selectElement (REQ-040, REQ-041, REQ-012)
export function describeSetValues(rule: OoRule): string {
  return Object.entries(rule.set)
    .map(([property, value]) => `${property} = ${valueText(value)}`)
    .join(", ");
}

/** "booking.status = reserved or inUse; room.status = active": each part must hold. */
// Ontology: actionTypes.exportOntology, actionTypes.selectElement (REQ-080)
export function describeAllowedFrom({ allowedFrom = [] }: OoActionType): string[] {
  return allowedFrom.map(({ parameter, property, values }) => `${parameter}.${property} = ${values.map(valueText).join(" or ")}`);
}

/** " as newBooking" when the rule names the object it creates. */
// Ontology: actionTypes.exportOntology, actionTypes.selectElement (REQ-070)
export function describeAlias(rule: OoRule): string {
  return rule.as === undefined ? "" : ` as ${rule.as}`;
}

/** A rule may name a parameter with or without the leading `$`. */
function parameterText(reference: string | undefined): string {
  return reference === undefined ? "" : ` $${reference.replace(/^\$/, "")}`;
}

/** " (Booking $bookingId → Member $organizer)" for a link rule; empty for other rules and unknown link types. */
// Ontology: actionTypes.exportOntology (REQ-040, REQ-041)
export function describeLinkEnds(ontology: ObjectOntology, rule: OoRule): string {
  const link = rule.linkType === undefined ? undefined : ontology.linkTypes.find((l) => l.apiName === rule.linkType);
  if (!link || (rule.op !== "createLink" && rule.op !== "deleteLink")) {
    return "";
  }
  return ` (${link.from.objectType}${parameterText(rule.from)} → ${link.to.objectType}${parameterText(rule.to)})`;
}
