import { describe, expect, it } from "vitest";
import { checkObjectOntology } from "../check";
import type { ObjectOntology } from "../model";
import { areasOf, type Area } from "./areas";

// Ontology: actionTypes.showAreaMap, actionTypes.openArea

interface Shape {
  types: string;
  /** Action name to the types that it changes. */
  actions?: Record<string, string>;
  links?: string[];
  more?: string;
}

function areas({ types, actions = {}, links = [], more = "" }: Shape): Area[] {
  const list = (lines: string[]): string => lines.map((line) => `  ${line}\n`).join("");
  const text = `objectOntology: 1
name: Test
objectTypes:
${list(types.split(" ").map((t) => `${t}: { primaryKey: id, properties: { id: { type: string }, n: { type: integer } } }`))}
linkTypes:
${list(links.map((link, i) => { const [from, to] = link.split("-"); return `link${i}: { from: { objectType: ${from}, name: out${i}, cardinality: one }, to: { objectType: ${to}, name: in${i}, cardinality: many } }`; }))}
actionTypes:
${list(Object.entries(actions).map(([name, touched]) => `${name}: { parameters: { ${touched.split(" ").map((t) => `p${t}: { type: objectRef, objectType: ${t}, required: true }`).join(", ")} }, rules: [${touched.split(" ").map((t) => `{ op: modifyObject, objectType: ${t}, object: p${t}, set: { n: 1 } }`).join(", ")}] }`))}
${more}`;
  const { ontology, diagnostics } = checkObjectOntology(text);
  expect(diagnostics.filter((d) => d.severity === "error").map((d) => d.message)).toEqual([]);
  return areasOf(ontology as ObjectOntology);
}

const shape = (result: Area[]): string[] => result.map((a) => `${a.name}: ${a.types.join(" ")}`);

describe("areasOf", () => {
  it("REQ-017 showAreaMap: puts the types that the same actions touch together", () => {
    const result = areas({ types: "Order Line Room Booking", actions: { order: "Order Line", ship: "Order", book: "Room Booking", cancel: "Booking" } });
    expect(shape(result)).toEqual(["Order: Order Line", "Booking: Room Booking"]);
    expect(result.map((a) => a.actions)).toEqual([["order", "ship"], ["book", "cancel"]]);
  });

  it("REQ-017 showAreaMap: one action between two areas does not join them", () => {
    const actions = { a1: "A B", a2: "B C", a3: "A C", b1: "X Y", b2: "Y Z", b3: "X Z", both: "C X" };
    expect(shape(areas({ types: "A B C X Y Z", actions })).map((s) => s.split(": ")[1])).toEqual(["A B C", "X Y Z"]);
  });

  it("REQ-017 showAreaMap: a type without such an action goes where most of its links go, also over another one", () => {
    const result = areas({ types: "A B X Y Note Tag", actions: { a: "A B", x: "X Y" }, links: ["Note-A", "Note-X", "Note-Y", "Tag-Note"] });
    expect(shape(result)).toEqual(["A: A B", "X: X Y Note Tag"]);
  });

  it("REQ-017 showAreaMap: types that only links hold together are an area, and lonely ones are the rest", () => {
    const result = areas({ types: "A B P Q Lonely Alone", actions: { a: "A B" }, links: ["P-Q"] });
    expect(shape(result)).toEqual(["A: A B", "P: P Q", "Lonely: Lonely Alone"]);
    expect(result.map((a) => a.isRest)).toEqual([false, false, true]);
  });

  it("REQ-017 showAreaMap: the person who acts is not touched", () => {
    const actor = "me: { type: objectRef, objectType: Member, required: true, from: actor }";
    const text = (name: string, a: string, b: string): string => `  ${name}: { parameters: { ${actor}, a: { type: objectRef, objectType: ${a}, required: true }, b: { type: objectRef, objectType: ${b}, required: true } }, rules: [{ op: modifyObject, objectType: ${a}, object: a, set: { n: 1 } }] }\n`;
    const result = areas({ types: "Member Order Line Room Booking", more: text("order", "Order", "Line") + text("book", "Room", "Booking") });
    expect(result.map((a) => a.types)).toEqual([["Order", "Line"], ["Room", "Booking"], ["Member"]]);
  });

  it("REQ-017 showAreaMap: every type is in one area, and the same file gives the same areas", () => {
    const types = Array.from({ length: 60 }, (_, i) => `T${i}`);
    const request = { types: types.join(" "), actions: Object.fromEntries(types.map((t, i) => [`act${i}`, `${t} T${(i * 7 + 3) % 60}`])) };
    const result = areas(request);
    expect(result.flatMap((a) => a.types).sort()).toEqual([...types].sort());
    expect(areas(request)).toEqual(result);
    expect(areas({ types: "A" })).toHaveLength(1);
  });

  it("REQ-017 showAreaMap: ends with a link to a type that does not exist, as while it is typed", () => {
    const { ontology } = checkObjectOntology(`objectOntology: 1
name: Test
objectTypes:
  A: { primaryKey: id, properties: { id: { type: string } } }
  B: { primaryKey: id, properties: { id: { type: string } } }
linkTypes:
  ab: { from: { objectType: A, name: b, cardinality: one }, to: { objectType: B, name: a, cardinality: many } }
  typo: { from: { objectType: A, name: c, cardinality: one }, to: { objectType: Ro, name: d, cardinality: many } }
`);
    expect(areasOf(ontology as ObjectOntology).map((a) => a.types)).toEqual([["A", "B"]]);
  });
});
