import { isMap, isScalar, isSeq } from "yaml";
import type { OoAllowedFrom } from "./model";
import { isEmpty, type Entry, type Reader } from "./reader";

function readValues(reader: Reader, entry: Entry, what: string): string[] {
  const items = isSeq(entry.value) ? entry.value.items.map((item) => reader.resolve(item as Entry["value"])) : [];
  const values = items.flatMap((item) => (isScalar(item) && item.value !== null ? [String(item.value)] : []));
  if (values.length === 0 || values.length < items.length) {
    reader.report(isEmpty(entry) ? entry.keyNode : entry.value, `${what} must be a list of values, such as [reserved].`, "allowed-from-invalid");
    return [];
  }
  const unique = [...new Set(values)];
  for (const value of unique.filter((v) => values.indexOf(v) !== values.lastIndexOf(v))) {
    reader.report(entry.value, `"${value}" is listed more than once in ${what}.`, "value-duplicate", "warning");
  }
  return unique;
}

/** `allowedFrom: { booking: { status: [reserved] } }`; what cannot be read is left out. */
// Ontology: actionTypes.diagnoseDocument (REQ-080)
export function readAllowedFrom(reader: Reader, entry: Entry | undefined, action: string): OoAllowedFrom[] | undefined {
  if (!entry || isEmpty(entry)) {
    return undefined;
  }
  if (!isMap(entry.value) || entry.value.items.length === 0) {
    reader.report(entry.value, `allowedFrom of ${action} must be a mapping of parameters, such as { booking: { status: [reserved] } }.`, "allowed-from-invalid");
    return undefined;
  }
  return reader.entries(entry.value, `allowedFrom of ${action}`).flatMap((parameter): OoAllowedFrom[] => {
    const what = `allowedFrom.${parameter.key}`;
    if (!isMap(parameter.value) || parameter.value.items.length === 0) {
      const place = isEmpty(parameter) ? parameter.keyNode : parameter.value;
      reader.report(place, `${what} of ${action} must say which property has which values, such as { status: [reserved] }.`, "allowed-from-invalid");
      return [];
    }
    return reader.entries(parameter.value, `${what} of ${action}`).flatMap((property): OoAllowedFrom[] => {
      const values = readValues(reader, property, `${what}.${property.key} of ${action}`);
      return values.length > 0 ? [{ parameter: parameter.key, property: property.key, values }] : [];
    });
  });
}
