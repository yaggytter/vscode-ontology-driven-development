// Ontology: actionTypes.exportCases
import { describe, expect, it } from "vitest";
import { checkObjectOntology } from "../check";
import { buildCases } from "./cases";

const HEAD = `objectOntology: 1
exprLanguage: cel
name: Shop
interfaces:
  Thing: { properties: { label: string } }
objectTypes:
  Order:
    primaryKey: id
    implements: [Thing]
    properties: { id: { type: string, generated: true }, label: string, status: string, code: string, qty: integer, buyerId: string, createdAt: { type: timestamp, generated: true } }
  Person: { primaryKey: id, properties: { id: integer, label: string } }
  Tag: { primaryKey: id, properties: { id: string } }
linkTypes:
  buyer:
    from: { objectType: Person, name: orders, cardinality: many }
    to: { objectType: Order, name: buyer, cardinality: one }
    foreignKey: Order.buyerId
  tags:
    from: { objectType: Order, name: tags, cardinality: many }
    to: { objectType: Tag, name: orders, cardinality: many }
  next:
    from: { objectType: Order, name: next, cardinality: one }
    to: { objectType: Order, name: previous, cardinality: one }
`;
const OBJECTS = `objects:
  Order: [{ id: O-1, status: open, qty: 1, tags: [T-1] }, { id: O-2, status: open, buyer: 7, previous: O-1 }]
  Person: [{ id: 7 }, { id: 8 }]
  Tag: [{ id: T-1 }, { id: T-2 }]
`;
const PARAMETERS =
  "{ order: { type: objectRef, objectType: Order }, other: { type: objectRef, objectType: Order }, person: { type: objectRef, objectType: Person }, tag: { type: objectRef, objectType: Tag }, tags: { type: 'objectRef[]', objectType: Tag }, thing: { type: objectRef, objectType: Thing }, qty: { type: integer }, status: { type: string }, newId: { type: string } }";

/** The case of one action with these rules and this example. */
function caseOf(rules: string, example = "input: { order: O-1 }, expect: accepted", more = "") {
  const text = `${HEAD}actionTypes:\n  act:\n    parameters: ${PARAMETERS}\n    rules:\n${rules}${more}    examples: [{ name: a, ${example} }]\n${OBJECTS}`;
  const { ontology, diagnostics } = checkObjectOntology(text);
  expect(diagnostics.filter((d) => d.severity === "error").map((d) => d.message)).toEqual([]);
  return buildCases(ontology!).cases[0];
}
const after = (rules: string, input: string) => {
  const { expect: expected } = caseOf(rules, `input: { ${input} }, expect: accepted`);
  return expected.outcome === "accepted" ? expected : undefined;
};
const order = (rules: string, input: string, id = "O-1") => after(rules, input)?.after?.Order.find((o) => o.id === id);

describe("exporting examples as cases", () => {
  it("REQ-046 exportCases: has the data with links on one side only", () => {
    const text = `${HEAD}actionTypes:
  act:
    parameters: { order: { type: objectRef, objectType: Order }, me: { type: objectRef, objectType: Person, from: actor } }
    rules: [{ op: modifyObject, objectType: Order, object: order, set: { status: closed } }]
    validations: [{ id: open, description: Open., expr: order.status == 'open' }, { id: mine, description: Mine., expr: has(order.buyer) && order.buyer == me && now > timestamp('2026-01-01T00:00:00Z') }]
    exampleDefaults: { actor: 7, now: "2026-11-19T10:00:00+09:00", input: { order: O-2 } }
    examples:
      - { name: Mine, expect: accepted }
      - { name: Not mine, actor: 8, expect: { rejectedBy: [mine] } }
      - { name: Neither, input: { order: O-1 }, given: { Order: [{ id: O-1, status: closed }] }, expect: { rejectedBy: [open, mine] } }
  idle: { rules: [{ op: deleteObject, objectType: Tag, object: tag }], parameters: { tag: { type: objectRef, objectType: Tag } } }
${OBJECTS}`;
    const { ontology } = checkObjectOntology(text);
    const document = buildCases(ontology!);
    expect(document).toMatchObject({ caseFormat: 1, ontology: "Shop", links: ["Order.tags"] });
    expect(document.cases.map((c) => c.title)).toEqual(["act: Mine", "act/mine: Not mine", "act/(open, mine): Neither"]);
    const given = {
      Order: [
        { id: "O-1", status: "open", qty: 1, tags: ["T-1"], next: "O-2" },
        { id: "O-2", status: "open", buyerId: "7", buyer: 7 },
      ],
      Person: [{ id: 7 }, { id: 8 }],
      Tag: [{ id: "T-1" }, { id: "T-2" }],
    };
    expect(document.cases[0]).toEqual({
      title: "act: Mine",
      action: "act",
      callers: ["user", "agent"],
      now: "2026-11-19T10:00:00+09:00",
      actor: 7,
      input: { order: "O-2" },
      given,
      expect: { outcome: "accepted", after: { ...given, Order: [given.Order[0], { ...given.Order[1], status: "closed" }] } },
    });
    expect(document.cases[1].expect).toEqual({ outcome: "rejected", rejectedBy: ["mine"] });
    expect(document.cases[2].given.Order[0]).toMatchObject({ status: "closed" });
    expect(buildCases(ontology!, { actions: ["idle"] }).cases).toEqual([]);
  });

  it("REQ-046 exportCases: creates an object and its links", () => {
    const create = "      - { op: createObject, objectType: Order, as: made, set: { id: $newId, status: open, code: 2026, qty: $qty } }\n";
    expect(order(create, "newId: O-3, qty: 2", "O-3")).toEqual({ id: "O-3", status: "open", code: "2026", qty: 2 });
    expect(order(create, "newId: O-3", "O-3")).toEqual({ id: "O-3", status: "open", code: "2026" });
    const linked = `${create}      - { op: createLink, linkType: buyer, from: person, to: made }\n      - { op: createLink, linkType: tags, from: newId, to: tags }\n`;
    expect(order(linked, "newId: O-3, person: 8, tags: [T-1, T-2]", "O-3")).toMatchObject({ buyer: 8, buyerId: "8", tags: ["T-1", "T-2"] });
    expect(after(create, "newId: O-3")?.ignore).toEqual(["Order.createdAt"]);
  });

  it("REQ-046 exportCases: leaves out what the system makes", () => {
    const expected = after("      - { op: createObject, objectType: Order, as: made, set: { status: open } }\n      - { op: createLink, linkType: buyer, from: person, to: made }\n", "person: 7");
    expect(expected?.ignore).toEqual(["Order.id", "Order.createdAt"]);
    expect(expected?.after?.Order).toHaveLength(3);
    expect(expected?.after?.Order[2]).toEqual({ status: "open", buyer: 7, buyerId: "7" });
    expect(after("      - { op: createObject, objectType: Order, as: made, set: { status: open } }\n      - { op: createLink, linkType: next, from: order, to: made }\n", "order: O-2")).toMatchObject({
      afterOmitted: "Order O-2 links to an object whose key the system makes.",
    });
  });

  it("REQ-046 exportCases: changes objects and links", () => {
    expect(order("      - { op: modifyObject, objectType: Order, object: order, set: { qty: 5, status: $status } }\n", "order: O-1, status: closed")).toMatchObject({ qty: 5, status: "closed" });
    expect(order("      - { op: modifyObject, objectType: Thing, object: thing, set: { label: x } }\n", "thing: O-1")).toMatchObject({ label: "x" });
    expect(order("      - { op: modifyObject, objectType: Order, object: order, set: { buyerId: '8' } }\n", "order: O-2", "O-2")).toMatchObject({ buyer: 8, buyerId: "8" });
    const replaced = after("      - { op: createLink, linkType: next, from: other, to: order }\n", "order: O-1, other: O-2")?.after?.Order;
    expect(replaced?.map((o) => o.next)).toEqual(["O-2", "O-1"]);
    expect(order("      - { op: createLink, linkType: buyer, from: person, to: order }\n", "order: O-2, person: 8", "O-2")).toMatchObject({ buyer: 8 });
    expect(order("      - { op: deleteLink, linkType: tags, from: order, to: tag }\n", "order: O-1, tag: T-1")).not.toHaveProperty("tags");
    expect(order("      - { op: deleteLink, linkType: buyer, from: person, to: order }\n", "order: O-2, person: 7", "O-2")).toEqual({ id: "O-2", status: "open" });
    expect(after("      - { op: deleteObject, objectType: Tag, object: tag }\n", "tag: T-2")?.after?.Tag).toEqual([{ id: "T-1" }]);
  });

  it("REQ-046 exportCases: keeps the type of a key that a rule makes, and one link for one foreign key", () => {
    const text = `objectOntology: 1
name: Log
objectTypes:
  Order: { primaryKey: id, properties: { id: integer } }
  Log: { primaryKey: id, properties: { id: string, orderNo: integer, roomId: string } }
  Room: { primaryKey: id, properties: { id: string } }
linkTypes:
  room: { from: { objectType: Log, name: room }, to: { objectType: Room, name: logs }, foreignKey: Log.roomId }
actionTypes:
  act:
    parameters: { no: { type: integer }, log: { type: objectRef, objectType: Log }, room: { type: objectRef, objectType: Room } }
    rules:
      - { op: createObject, objectType: Order, as: made, set: { id: $no } }
      - { op: modifyObject, objectType: Log, object: log, set: { orderNo: $made } }
      - { op: createLink, linkType: room, from: log, to: room }
    examples: [{ name: a, input: { no: 7, log: L, room: R-2 }, expect: accepted }]
objects: { Log: [{ id: L, roomId: R-1 }], Room: [{ id: R-1 }, { id: R-2 }] }
`;
    const { ontology, diagnostics } = checkObjectOntology(text);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(buildCases(ontology!).cases[0].expect).toMatchObject({ after: { Order: [{ id: 7 }], Log: [{ id: "L", orderNo: 7, roomId: "R-2", room: ["R-2"] }] } });
  });

  it("REQ-046 exportCases: says when a key can be two objects", () => {
    const text = `objectOntology: 1
name: Assets
interfaces: { Asset: { properties: { state: string } } }
objectTypes:
  Car: { primaryKey: id, implements: [Asset], properties: { id: string, state: string } }
  Van: { primaryKey: id, implements: [Asset], properties: { id: string, state: string } }
actionTypes:
  retire:
    parameters: { asset: { type: objectRef, objectType: Asset } }
    rules: [{ op: modifyObject, objectType: Asset, object: asset, set: { state: retired } }]
    examples: [{ name: a, input: { asset: X }, expect: accepted }]
objects: { Car: [{ id: X }], Van: [{ id: X }] }
`;
    expect(buildCases(checkObjectOntology(text).ontology!).cases[0].expect).toEqual({ outcome: "accepted", afterOmitted: "X can be Car or Van: both implement Asset." });
  });

  it.each([
    ["a rule in words", "      - { op: modifyObject, objectType: Order, object: order, set: { qty: 2 }, description: One more. }\n", "order: O-1", "modifyObject Order says more in words: One more."],
    ["an object that is not named", "      - { op: modifyObject, objectType: Order, set: { qty: 2 } }\n", "order: O-1", "modifyObject Order does not say which object."],
    ["an object that is not passed", "      - { op: modifyObject, objectType: Order, object: other, set: { qty: 2 } }\n", "order: O-1", "modifyObject Order uses other, which the example does not pass."],
    ["a value that is not passed", "      - { op: modifyObject, objectType: Order, object: order, set: { qty: $qty } }\n", "order: O-1", "modifyObject Order sets qty to qty, which the example does not pass: the old value may stay or go."],
    ["linked objects", "      - { op: deleteObject, objectType: Tag, object: tag }\n", "tag: T-1", "deleteObject Tag: T-1 has links, and the rules do not say what happens to them."],
    ["a key that is taken", "      - { op: createObject, objectType: Order, set: { id: O-1 } }\n", "order: O-1", "createObject Order: O-1 is already there."],
    ["a new key", "      - { op: modifyObject, objectType: Order, object: order, set: { id: O-9 } }\n", "order: O-1", "modifyObject Order changes the primary key."],
    ["an end that is not named", "      - { op: createLink, linkType: buyer, from: person }\n", "person: 7", "createLink buyer does not say which objects."],
    ["a link to nothing", "      - { op: createLink, linkType: tags, from: status, to: tag }\n", "status: O-9, tag: T-1", "createLink tags: there is no O-9."],
    ["no rules", "", "order: O-1", "The action type has no rules."],
  ])("REQ-046 exportCases: says why there is no data after %s", (_, rules, input, reason) => {
    const expected = after(rules || "      []\n", input);
    expect(expected).toEqual({ outcome: "accepted", afterOmitted: reason });
  });
});
