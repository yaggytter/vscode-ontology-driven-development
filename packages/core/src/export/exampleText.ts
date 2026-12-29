import { completeExample } from "../examples";
import type { OoActionType, OoExample, OoExampleSetup, OoObjectRecord, ObjectOntology } from "../model";
import { valueText } from "./ruleText";

function anyValueText(value: unknown): string {
  return Array.isArray(value) ? `[${value.map(anyValueText).join(", ")}]` : valueText(String(value));
}

function givenText(ontology: ObjectOntology, { objectType, values }: OoObjectRecord): string {
  const key = ontology.objectTypes.find((t) => t.apiName === objectType)?.primaryKey ?? "";
  const rest = [...values].filter(([name]) => name !== key).map(([name, value]) => `${name} = ${anyValueText(value)}`);
  return `given ${objectType} ${anyValueText(values.get(key))}${rest.length > 0 ? ` (${rest.join(", ")})` : ""}`;
}

/** "attendees = 5, actor = U-02, given Booking B-1 (status = cancelled)": only what the example or the defaults say themselves. */
// Ontology: actionTypes.exportOntology, actionTypes.selectElement (REQ-077)
export function describeExampleSetup(ontology: ObjectOntology, action: OoActionType, setup: Pick<OoExampleSetup, "actor" | "now"> & { input: ReadonlyMap<string, unknown>; given?: readonly OoObjectRecord[] }): string {
  const order = action.parameters.map((p) => p.id);
  const inputs = [...setup.input].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  return [
    ...inputs.map(([name, value]) => `${name} = ${anyValueText(value)}`),
    ...(setup.actor !== undefined ? [`actor = ${anyValueText(setup.actor)}`] : []),
    ...(setup.now !== undefined ? [`now = ${anyValueText(setup.now)}`] : []),
    ...(setup.given ?? []).map((record) => givenText(ontology, record)),
  ].join(", ");
}

/** One line of the summary, with the defaults filled in. */
// Ontology: actionTypes.exportOntology (REQ-077)
export function describeExample(ontology: ObjectOntology, action: OoActionType, example: OoExample): string {
  const setup = describeExampleSetup(ontology, action, completeExample(action, example));
  const outcome = example.expect?.outcome === "rejected" ? `rejected by ${example.expect.rejectedBy.join(", ")}` : "accepted";
  return `${example.name}${setup ? `: ${setup}` : ""} → ${outcome}`;
}
