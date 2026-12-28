import type { ObjectOntology, OoRule } from "../model";

/** Values that read clearly without quotes: letters of any script, digits and `_ . : + -`, or a `$parameter`. */
const PLAIN_VALUE = /^\$?[\p{L}\p{M}\p{N}_.:+-]+$/u;

/** "status = cancelled, startsAt = $startsAt"; empty when the rule sets nothing. */
// Ontology: actionTypes.exportOntology, actionTypes.selectElement (REQ-040, REQ-041, REQ-012)
export function describeSetValues(rule: OoRule): string {
  return Object.entries(rule.set)
    .map(([property, value]) => `${property} = ${PLAIN_VALUE.test(value) ? value : JSON.stringify(value)}`)
    .join(", ");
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
