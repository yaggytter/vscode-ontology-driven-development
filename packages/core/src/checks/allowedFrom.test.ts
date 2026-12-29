import { describe, expect, it } from "vitest";
import { analyzeImpact, buildAgentTools, buildContextSummary, objectOntologyToQuads, parseObjectOntology, type ObjectOntology } from "../index";

// Ontology: actionTypes.diagnoseDocument, actionTypes.exportOntology, actionTypes.analyzeImpact

const FILE = `objectOntology: 1
name: Deliveries
objectTypes:
  Vehicle:
    primaryKey: vehicleId
    properties:
      vehicleId: { type: string }
      status: { type: string, enum: [free, busy] }
      tags: { type: "string[]", enum: [cold, large] }
  Parcel:
    primaryKey: parcelId
    properties:
      parcelId: { type: string }
      status: { type: string, enum: [waiting, loaded, delivered] }
actionTypes:
  assign:
    allowedFrom:
      vehicle: { status: [free] }
      parcel: { status: [waiting, loaded] }
    parameters:
      vehicle: { type: objectRef, objectType: Vehicle, required: true }
      parcel: { type: objectRef, objectType: Parcel, required: true }
      others: { type: "objectRef[]", objectType: Parcel }
      note: { type: string }
    rules:
      - { op: modifyObject, objectType: Vehicle, object: vehicle, set: { status: busy } }
      - { op: modifyObject, objectType: Parcel, object: parcel, set: { status: loaded } }
  deliver:
    parameters:
      parcel: { type: objectRef, objectType: Parcel, required: true }
    rules:
      - { op: modifyObject, objectType: Parcel, object: parcel, set: { status: delivered } }
`;
const VEHICLE = "vehicle: { status: [free] }";

function problems(replacement: string, original = VEHICLE): string[] {
  const text = FILE.replace(original, () => replacement);
  expect(text === FILE).toBe(replacement === original);
  return parseObjectOntology(text)
    .diagnostics.filter((d) => d.severity !== "info")
    .map((d) => `${text.slice(0, d.range.start).split("\n").length} ${d.severity} ${d.code}: ${d.message}`);
}

const model = (text = FILE): ObjectOntology => parseObjectOntology(text).ontology as ObjectOntology;

describe("diagnoseDocument: allowedFrom", () => {
  it("REQ-080 diagnoseDocument: reads the states, and reports nothing when they fit", () => {
    expect(problems(VEHICLE)).toEqual([]);
    expect(model().actionTypes.map((a) => a.allowedFrom)).toEqual([
      [
        { parameter: "vehicle", property: "status", values: ["free"] },
        { parameter: "parcel", property: "status", values: ["waiting", "loaded"] },
      ],
      undefined,
    ]);
  });

  it.each([
    ["an unknown parameter", "van: { status: [free] }", 'allowedFrom of assign names van, which is not a parameter of it.'],
    ["a list of objects", "others: { status: [waiting] }", "allowedFrom of assign names others, which is not one object. It needs a parameter with type: objectRef."],
    ["a value", "note: { status: [free] }", "allowedFrom of assign names note, which is not one object. It needs a parameter with type: objectRef."],
    ["an unknown property", "vehicle: { state: [free] }", "allowedFrom of assign names vehicle.state, but Vehicle has no property state."],
    ["a property without an enum", "vehicle: { vehicleId: [free] }", "allowedFrom of assign names vehicle.vehicleId, which has no enum. It needs a property with one value of an enum."],
    ["a list with an enum", "vehicle: { tags: [cold] }", "allowedFrom of assign names vehicle.tags, which is a list. It needs a property with one value of an enum."],
    ["a value outside the enum", "vehicle: { status: [free, fre] }", '"fre" is not in the enum of Vehicle.status: free, busy.'],
    ["one value instead of a list", "vehicle: { status: free }", "allowedFrom.vehicle.status of assign must be a list of values, such as [reserved]."],
    ["an empty list", "vehicle: { status: [] }", "allowedFrom.vehicle.status of assign must be a list of values, such as [reserved]."],
    ["a list with a list", "vehicle: { status: [[free]] }", "allowedFrom.vehicle.status of assign must be a list of values, such as [reserved]."],
    ["no property", "vehicle: {}", "allowedFrom.vehicle of assign must say which property has which values, such as { status: [reserved] }."],
    ["no value", "vehicle:", "allowedFrom.vehicle of assign must say which property has which values, such as { status: [reserved] }."],
  ])("REQ-080 diagnoseDocument: rejects %s", (_, text, message) => {
    const found = problems(text);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^18 error allowed-from-invalid: /);
    expect(found[0]).toContain(message);
  });

  it("REQ-080 diagnoseDocument: rejects a list or text as allowedFrom, and an empty one", () => {
    const both = `${VEHICLE}\n      parcel: { status: [waiting, loaded] }`;
    for (const text of ["- vehicle", "vehicle", "{}"]) {
      expect(problems(text, both)).toEqual([expect.stringContaining("error allowed-from-invalid: allowedFrom of assign must be a mapping of parameters, such as { booking: { status: [reserved] } }.")]);
    }
  });

  it("REQ-080 diagnoseDocument: takes allowedFrom without a value as not written", () => {
    const text = FILE.replace(/allowedFrom:\n.*\n.*\n/, "allowedFrom:\n");
    expect(parseObjectOntology(text).diagnostics.filter((d) => d.severity !== "info")).toEqual([]);
    expect(model(text).actionTypes[0]).not.toHaveProperty("allowedFrom");
  });

  it("REQ-080 diagnoseDocument: warns about a value that is there twice, and keeps one", () => {
    expect(problems("vehicle: { status: [free, free] }")).toEqual([expect.stringContaining('warning value-duplicate: "free" is listed more than once in allowedFrom.vehicle.status of assign.')]);
    expect(model(FILE.replace("[free]", "[free, free]")).actionTypes[0].allowedFrom?.[0].values).toEqual(["free"]);
  });

  it("REQ-080 diagnoseDocument: says nothing more about a parameter whose type is unknown", () => {
    expect(problems("vehicle: { type: objectRef, objectType: Van, required: true }", "vehicle: { type: objectRef, objectType: Vehicle, required: true }")).toEqual([expect.stringContaining("reference-unknown")]);
  });
});

describe("diagnoseDocument: allowedFrom of an object that an interface describes", () => {
  const file = (allowed: string): string => `objectOntology: 1
name: Things
interfaces:
  Named: { extends: [Stateful], properties: { label: string } }
  Stateful: { properties: { status: { type: string, enum: [open, done] } } }
actionTypes:
  close:
    allowedFrom: { thing: ${allowed} }
    parameters: { thing: { type: objectRef, objectType: Named } }
`;
  const errors = (allowed: string): string[] => parseObjectOntology(file(allowed)).diagnostics.filter((d) => d.severity === "error").map((d) => `${d.code}: ${d.message}`);

  it("REQ-080 diagnoseDocument: checks the property and the values, also of an interface it extends", () => {
    expect(errors("{ status: [open] }")).toEqual([]);
    expect(errors("{ state: [open] }")).toEqual(["allowed-from-invalid: allowedFrom of close names thing.state, but Named has no property state."]);
    expect(errors("{ label: [open] }")).toEqual(["allowed-from-invalid: allowedFrom of close names thing.label, which has no enum. It needs a property with one value of an enum."]);
    expect(errors("{ status: [closed] }")).toEqual(['allowed-from-invalid: "closed" is not in the enum of Named.status: open, done.']);
  });

  it("REQ-080 exportOntology: names the property where it is declared in Turtle", () => {
    const quads = objectOntologyToQuads(model(file("{ status: [open] }")));
    expect(quads.filter((q) => q.predicate.value.endsWith("#property")).map((q) => q.object.value)).toEqual(["urn:object-ontology:things#Stateful.status"]);
  });
});

describe("exportOntology: allowedFrom", () => {
  const LINE = "Allowed from: vehicle.status = free; parcel.status = waiting or loaded";

  it("REQ-080 exportOntology: writes the states to the summary and the description of the tool", () => {
    expect(buildContextSummary(model()).split("\n").filter((l) => l.includes("Allowed from"))).toEqual([LINE]);
    const [assign, deliver] = buildAgentTools(model()).tools;
    expect(assign.description.split("\n")).toContain(LINE);
    expect(deliver.description).not.toContain("Allowed from");
  });

  it("REQ-080 exportOntology: writes parameter, property and values to Turtle", () => {
    const quads = objectOntologyToQuads(model());
    const of = (subject: string): string[] => quads.filter((q) => q.subject.value === subject).map((q) => `${q.predicate.value.replace(/.*[#/]/, "")} ${q.object.value.replace(/.*#/, "")}`);
    const nodes = quads.filter((q) => q.predicate.value.endsWith("#allowedFrom")).map((q) => q.object.value);
    expect(nodes.map(of)).toEqual([
      ["type AllowedFrom", "parameter action/assign/parameter/vehicle", "property Vehicle.status", "value free"],
      ["type AllowedFrom", "parameter action/assign/parameter/parcel", "property Parcel.status", "value waiting", "value loaded"],
    ]);
  });
});

describe("analyzeImpact: allowedFrom", () => {
  it("REQ-080 analyzeImpact: a state more is a change of behavior, in any order it is none", () => {
    const { changed, tools } = analyzeImpact(model(), model(FILE.replace("[waiting, loaded] }\n    param", "[loaded] }\n    param")));
    expect(changed).toMatchObject([{ element: "actionTypes.assign", breaks: [], isBehavior: true, parts: [{ text: "allowedFrom.parcel.status", items: { added: [], removed: ["waiting"] } }] }]);
    expect(tools).toMatchObject([{ name: "assign", change: "modified", parts: ["description"], breaks: false }]);
    const reordered = analyzeImpact(model(), model(FILE.replace("[waiting, loaded] }\n    param", "[loaded, waiting] }\n    param")));
    expect(reordered.changed).toEqual([]);
    expect(reordered.tools).toMatchObject([{ change: "reordered" }]);
  });

  it("REQ-080 analyzeImpact: a change of the property reaches the action that names it", () => {
    const { affected } = analyzeImpact(model(), model(FILE.replace("enum: [free, busy]", "enum: [free, busy, broken]")));
    expect(affected).toEqual([{ element: "actionTypes.assign", certainty: "direct", via: ["objectTypes.Vehicle.status"], reasons: ["sets Vehicle.status", "allowed from Vehicle.status"] }]);
  });

  it("REQ-080 analyzeImpact: follows renamed parameters and properties", () => {
    const renamed = FILE.replace("status: { type: string, enum: [free", "state: { type: string, renamedFrom: status, enum: [free")
      .replace("vehicle: { status: [free] }", "van: { state: [free] }")
      .replace("vehicle: { type: objectRef", "van: { renamedFrom: vehicle, type: objectRef")
      .replace("object: vehicle, set: { status: busy }", "object: van, set: { state: busy }");
    const { changed } = analyzeImpact(model(), model(renamed));
    expect(changed.map((c) => `${c.element}: ${c.parts.map((p) => p.text).join(", ")}`)).toEqual(["objectTypes.Vehicle: properties.state", "actionTypes.assign: parameters.van"]);
  });
});
