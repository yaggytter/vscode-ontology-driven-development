import type { ObjectOntology } from "../model";
import type { YamlPath } from "../locate";
import type { Report } from "./report";

interface Named {
  name: string;
  renamedFrom?: string;
}

/** An earlier name must be gone, and only one element can have come from it. */
// Ontology: actionTypes.diagnoseDocument (REQ-079)
export function checkRenames(ontology: ObjectOntology, report: Report): void {
  const checkList = (path: YamlPath, elements: readonly Named[]): void => {
    const names = new Set(elements.map((e) => e.name));
    const owners = new Map<string, string>();
    for (const { name, renamedFrom } of elements) {
      if (renamedFrom === undefined) {
        continue;
      }
      const owner = owners.get(renamedFrom);
      const problem =
        renamedFrom === name
          ? `renamedFrom of ${name} is its name now. Write the earlier name.`
          : names.has(renamedFrom)
            ? `renamedFrom of ${name} names ${renamedFrom}, which is still there. Only a name that is gone can be an earlier name.`
            : owner !== undefined
              ? `${owner} also has renamedFrom: ${renamedFrom}. One element can become only one.`
              : undefined;
      if (problem) {
        report([...path, name, "renamedFrom"], problem, "renamed-from-invalid", "error");
      }
      owners.set(renamedFrom, owner ?? name);
    }
  };
  const byApiName = (elements: ReadonlyArray<{ apiName: string; renamedFrom?: string }>): Named[] => elements.map((e) => ({ name: e.apiName, renamedFrom: e.renamedFrom }));

  for (const section of ["objectTypes", "interfaces", "linkTypes", "actionTypes"] as const) {
    checkList([section], byApiName(ontology[section]));
  }
  for (const section of ["objectTypes", "interfaces"] as const) {
    ontology[section].forEach((type) => checkList([section, type.apiName, "properties"], byApiName(type.properties)));
  }
  for (const action of ontology.actionTypes) {
    checkList(["actionTypes", action.apiName, "parameters"], action.parameters.map((p) => ({ name: p.id, renamedFrom: p.renamedFrom })));
  }
}
