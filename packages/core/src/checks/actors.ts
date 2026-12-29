import type { YamlPath } from "../locate";
import type { ObjectOntology } from "../model";
import type { Report } from "./report";

/** Parameters with `from: actor`: at most one per action type, it is one object, and there is somebody who acts. */
// Ontology: actionTypes.diagnoseDocument (REQ-045)
export function checkActors(ontology: ObjectOntology, atValue: Report): void {
  for (const action of ontology.actionTypes) {
    const [first, ...others] = action.parameters.filter((p) => p.from === "actor");
    if (!first) {
      continue;
    }
    const path = (id: string, field: string): YamlPath => ["actionTypes", action.apiName, "parameters", id, field];
    for (const { id, type, isArray } of [first, ...others]) {
      if (type !== "objectRef" || isArray) {
        atValue(path(id, "type"), `${id} has from: actor, so it must be one object: type: objectRef.`, "actor-type", "error");
      }
    }
    for (const { id } of others) {
      atValue(path(id, "from"), `${action.apiName} already has a parameter with from: actor (${first.id}). Only one person acts.`, "actor-duplicate", "error");
    }
    if (action.trigger || action.callers?.includes("system")) {
      atValue(path(first.id, "from"), `The system can run ${action.apiName}, and then nobody acts: ${first.id} has no value.`, "actor-without-person", "warning");
    }
  }
}
