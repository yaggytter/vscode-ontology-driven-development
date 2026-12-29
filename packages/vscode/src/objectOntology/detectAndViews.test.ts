import { describe, expect, it } from "vitest";
import { detectObjectOntology } from "@yaggytter/object-ontology-core";

// Ontology: actionTypes.selectElement
import { buildActionViews } from "./actionView";
import {
  defaultNamespace,
  keyRangeAt,
  nodeAt,
  parseElementIri,
  parseObjectOntology,
  pathForElement,
} from "@yaggytter/object-ontology-core";

describe("detectObjectOntology", () => {
  it("claims *.oont.* files by name", () => {
    expect(detectObjectOntology("/w/fleet.oont.yaml", "yaml", "")).toBe("yaml");
    expect(detectObjectOntology("/w/fleet.OONT.yml", "yaml", "")).toBe("yaml");
    expect(detectObjectOntology("/w/fleet.oont.json", "json", "")).toBe("json");
  });

  it("never claims RDF documents or ordinary YAML/JSON", () => {
    expect(detectObjectOntology("/w/a.ttl", "turtle", "objectOntology: 1")).toBeUndefined();
    expect(detectObjectOntology("/w/a.jsonld", "jsonld", '{"objectOntology":1}')).toBeUndefined();
    expect(detectObjectOntology("/w/ci.yaml", "yaml", "name: build\n")).toBeUndefined();
    expect(detectObjectOntology("/w/package.json", "json", '{"name":"x"}')).toBeUndefined();
  });

  it("recognizes untitled documents by their first key", () => {
    expect(detectObjectOntology("Untitled-1", "yaml", "# sample\nobjectOntology: 1\n")).toBe("yaml");
    expect(detectObjectOntology("Untitled-2", "json", '{ "objectOntology": 1 }')).toBe("json");
    expect(detectObjectOntology("Untitled-3", "yaml", "name: x\nobjectOntology: 1\n")).toBeUndefined();
  });
});

const DOC = `objectOntology: 1
name: Fleet
objectTypes:
  Vehicle:
    primaryKey: vehicleId
    properties: { vehicleId: string }
  Shipment:
    displayName: Parcel
    primaryKey: shipmentId
    properties: { shipmentId: string }
interfaces:
  Trackable: {}
linkTypes:
  shipmentVehicle:
    from: { objectType: Shipment, name: vehicle, cardinality: one }
    to: { objectType: Vehicle, name: shipments, cardinality: many }
actionTypes:
  assignVehicle:
    parameters:
      shipment: { type: objectRef, objectType: Shipment, required: true }
      vehicles: { type: "objectRef[]", objectType: Vehicle }
      note: { type: string, description: Free text }
    rules:
      - { op: createLink, linkType: shipmentVehicle, from: shipment, to: vehicles }
      - { op: modifyObject, objectType: Shipment, object: shipment, set: { shipmentId: $note } }
    validations:
      - Vehicle must be available.
      - { description: Fits, expr: "a <= b" }
    sideEffects: [Driver is notified]
`;

describe("buildActionViews", () => {
  it("REQ-074 selectElement: marks expressions as CEL when the file says so", () => {
    const [plain] = buildActionViews(parseObjectOntology(DOC).ontology!);
    const [cel] = buildActionViews(parseObjectOntology(DOC.replace("objectTypes:", "exprLanguage: cel\nobjectTypes:")).ontology!);
    expect(plain.validations[1]).toContain("Fits (a <= b)");
    expect(cel.validations[1]).toContain("Fits (CEL: a <= b)");
  });

  it("resolves parameter types to diagram ids and describes rules", () => {
    const ontology = parseObjectOntology(DOC).ontology!;
    const [view] = buildActionViews(ontology);
    expect(view).toMatchObject({
      id: "urn:object-ontology:fleet#action/assignVehicle",
      name: "assignVehicle",
      rules: ["createLink shipmentVehicle (shipment → vehicles)", "modifyObject Shipment · set: shipmentId = $note"],
      validations: ["Vehicle must be available.", "Fits (a <= b)"],
      sideEffects: ["Driver is notified"],
      affectedTypeIds: ["urn:object-ontology:fleet#Shipment", "urn:object-ontology:fleet#Vehicle"],
    });
    expect(view.parameters).toEqual([
      expect.objectContaining({ id: "shipment", type: "Shipment", objectTypeName: "Parcel", objectTypeId: "urn:object-ontology:fleet#Shipment", required: true }),
      expect.objectContaining({ id: "vehicles", type: "Vehicle[]", required: false }),
      expect.objectContaining({ id: "note", type: "string", description: "Free text" }),
    ]);
    expect(view.trigger).toBeUndefined();
  });

  it("REQ-007 selectElement: describes the trigger as kind and description", () => {
    const ontology = parseObjectOntology(DOC.replace("    sideEffects: [Driver is notified]\n", "    sideEffects: [Driver is notified]\n    trigger: { kind: event, description: When a shipment is booked. }\n")).ontology!;
    expect(buildActionViews(ontology)[0].trigger).toBe("event · When a shipment is booked.");
  });

  it("REQ-009 selectElement: lists the callers only when the action states them", () => {
    const ontology = parseObjectOntology(DOC.replace("    sideEffects: [Driver is notified]\n", "    sideEffects: [Driver is notified]\n    callers: [user, system]\n")).ontology!;
    expect(buildActionViews(ontology)[0].callers).toEqual(["user", "system"]);
    expect(buildActionViews(parseObjectOntology(DOC).ontology!)[0].callers).toBeUndefined();
  });

  it("REQ-044 selectElement: carries reversible, reversedBy and approval only when the action states them", () => {
    const fields = "    reversible: false\n    approval: { by: reviewer, description: The dispatcher agrees. }\n";
    const [view] = buildActionViews(parseObjectOntology(DOC.replace("    sideEffects: [Driver is notified]\n", `    sideEffects: [Driver is notified]\n${fields}`)).ontology!);
    expect(view.reversible).toEqual({ value: false, by: [] });
    expect(view.approval).toEqual({ by: "reviewer", description: "The dispatcher agrees." });
    const [plain] = buildActionViews(parseObjectOntology(DOC).ontology!);
    expect(plain.reversible).toBeUndefined();
    expect(plain.approval).toBeUndefined();
  });

  it("REQ-076 selectElement: shows the id of a validation before the condition", () => {
    const text = "objectOntology: 1\nname: A\nactionTypes:\n  leave:\n    validations:\n      - { id: capacity, description: Enough seats. }\n      - No id.\n";
    expect(buildActionViews(parseObjectOntology(text).ontology!)[0].validations).toEqual(["[capacity] Enough seats.", "No id."]);
  });

  it("REQ-077 selectElement: shows what each example says itself, not the defaults", () => {
    const text =
      "objectOntology: 1\nname: A\nactionTypes:\n  join:\n    parameters: { room: string, seats: integer }\n    validations:\n      - { id: capacity, description: Enough seats. }\n" +
      "    exampleDefaults: { input: { room: R-1, seats: 1 } }\n    examples:\n      - { name: One, expect: accepted }\n      - { name: Too many, input: { seats: 9 }, expect: { rejectedBy: [capacity] } }\n";
    const view = (source: string) => buildActionViews(parseObjectOntology(source).ontology!)[0].examples;
    expect(view(text)).toEqual([{ name: "One", setup: "" }, { name: "Too many", setup: "seats = 9", rejectedBy: ["capacity"] }]);
    expect(view(text.slice(0, text.indexOf("    exampleDefaults")))).toBeUndefined();
  });

  it("REQ-045 selectElement: marks the parameter that the server fills with the person who acts", () => {
    const text = "objectOntology: 1\nname: A\nobjectTypes:\n  M: { primaryKey: id, properties: { id: string } }\nactionTypes:\n  leave:\n    parameters: { me: { type: objectRef, objectType: M, from: actor }, other: { type: objectRef, objectType: M } }\n";
    expect(buildActionViews(parseObjectOntology(text).ontology!)[0].parameters.map((p) => p.isActor)).toEqual([true, undefined]);
  });

  it("REQ-008 selectElement: shows a rule's description after the rule", () => {
    const ontology = parseObjectOntology(DOC.replace("set: { shipmentId: $note }", "set: { shipmentId: $note }, description: Only when the vehicle is free")).ontology!;
    expect(buildActionViews(ontology)[0].rules[1]).toBe("modifyObject Shipment · set: shipmentId = $note — Only when the vehicle is free");
  });
});

describe("locate", () => {
  const parsed = parseObjectOntology(DOC);
  const ns = parsed.ontology!.namespace;

  it("maps element ids back to their YAML paths", () => {
    expect(pathForElement(parsed.document, ns, `${ns}Vehicle`)).toEqual(["objectTypes", "Vehicle"]);
    expect(pathForElement(parsed.document, ns, `${ns}Trackable`)).toEqual(["interfaces", "Trackable"]);
    expect(pathForElement(parsed.document, ns, `${ns}Vehicle.vehicleId`)).toEqual(["objectTypes", "Vehicle", "properties", "vehicleId"]);
    expect(pathForElement(parsed.document, ns, `${ns}link/shipmentVehicle`)).toEqual(["linkTypes", "shipmentVehicle"]);
    expect(pathForElement(parsed.document, ns, `${ns}action/assignVehicle`)).toEqual(["actionTypes", "assignVehicle"]);
    expect(pathForElement(parsed.document, ns, `${ns}Nope`)).toBeUndefined();
    expect(pathForElement(parsed.document, ns, `${ns}Vehicle.nope`)).toBeUndefined();
    expect(pathForElement(parsed.document, ns, "http://elsewhere/x")).toBeUndefined();
  });

  it("points at the key of a declaration and at list items", () => {
    const range = keyRangeAt(parsed.document, ["objectTypes", "Shipment"])!;
    expect(DOC.slice(range.start, range.end)).toBe("Shipment");
    const rule = keyRangeAt(parsed.document, ["actionTypes", "assignVehicle", "rules", 1])!;
    expect(DOC.slice(rule.start, rule.end)).toMatch(/^\{ op: modifyObject/);
    expect(keyRangeAt(parsed.document, [])).toBeUndefined();
    expect(nodeAt(parsed.document, ["objectTypes", 0])).toBeUndefined();
  });
});

describe("iris", () => {
  it("slugifies ontology names into a default namespace", () => {
    expect(defaultNamespace("Harbor City Delivery Ops")).toBe("urn:object-ontology:harbor-city-delivery-ops#");
    expect(defaultNamespace("配送")).toBe("urn:object-ontology:ontology#");
  });

  it("rejects ids that are not minted element IRIs", () => {
    const ns = "urn:x#";
    expect(parseElementIri(ns, `${ns}Vehicle/V-01`)).toBeUndefined();
    expect(parseElementIri(ns, `${ns}link/bad-name`)).toBeUndefined();
  });
});
