import { describe, expect, it } from "vitest";
import type { ObjectOntology } from "../model";
import { parseObjectOntology } from "../parse";
import { buildStateDiagram, stateTypeProblem } from "./stateDiagram";

// Ontology: actionTypes.exportOntology

const model = (text: string): ObjectOntology => {
  const { ontology, diagnostics } = parseObjectOntology(text);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return ontology as ObjectOntology;
};

const file = (actions: string, states = "reserved, inUse, cancelled", extra = ""): string => `objectOntology: 1
name: Bookings
objectTypes:
  Booking:
    primaryKey: bookingId
    properties: { bookingId: string, note: string, status: { type: string, enum: [${states}] } }
${extra}actionTypes:
${actions}`;

const on = (name: string, rest: string): string => `  ${name}: { parameters: { booking: { type: objectRef, objectType: Booking, required: true }, to: { type: string, enum: [inUse, cancelled] }, any: { type: string } }, ${rest} }\n`;
const modify = (set = ""): string => `{ op: modifyObject, objectType: Booking, object: booking${set ? `, set: { ${set} }` : ""} }`;
const CREATE = "  reserve: { parameters: { id: { type: string } }, rules: [{ op: createObject, objectType: Booking, set: { bookingId: $id, status: reserved } }] }\n";
const from = (...states: string[]): string => `allowedFrom: { booking: { status: [${states.join(", ")}] } }`;
const diagram = (...lines: string[]): string => `${["stateDiagram-v2", ...lines.map((l) => `  ${l}`)].join("\n")}\n`;

describe("REQ-082 exportOntology: the state diagram", () => {
  it("REQ-082 exportOntology: draws creation, changes and end states", () => {
    const text = file(CREATE + on("cancel", `${from("reserved")}, rules: [${modify("status: cancelled")}]`) + on("checkIn", `${from("reserved")}, rules: [${modify("status: inUse")}]`));
    expect(buildStateDiagram(model(text))).toBe(
      diagram("%% Booking.status", "[*] --> reserved: reserve", "reserved --> cancelled: cancel", "reserved --> inUse: checkIn", "%% No action leaves: inUse, cancelled"),
    );
  });

  it("REQ-082 exportOntology: draws every value of a parameter, an action that keeps the state, and a deletion", () => {
    const text = file(
      on("move", `${from("reserved")}, rules: [${modify("status: $to")}]`) +
        on("setAny", `${from("inUse")}, rules: [${modify("status: $any")}]`) +
        on("rename", `${from("reserved", "inUse")}, rules: [${modify("note: x")}]`) +
        on("remove", `${from("cancelled")}, rules: [{ op: deleteObject, objectType: Booking, object: booking }]`),
    );
    expect(buildStateDiagram(model(text))).toBe(
      diagram(
        "%% Booking.status",
        "reserved --> inUse: move",
        "reserved --> cancelled: move",
        "inUse --> reserved: setAny",
        "inUse --> inUse: setAny",
        "inUse --> cancelled: setAny",
        "reserved --> reserved: rename",
        "inUse --> inUse: rename",
        "cancelled --> [*]: remove",
      ),
    );
  });

  it("REQ-082 exportOntology: names what it does not draw instead of guessing", () => {
    const text = file(
      "  draft: { parameters: { id: { type: string } }, rules: [{ op: createObject, objectType: Booking, set: { bookingId: $id } }] }\n" +
        on("cancel", `${from("reserved")}, rules: [${modify("status: cancelled")}]`) +
        on("force", `rules: [${modify("status: inUse")}]`) +
        on("remove", "rules: [{ op: deleteObject, objectType: Booking, object: booking }]") +
        on("annotate", `rules: [${modify("note: x")}]`),
    );
    expect(buildStateDiagram(model(text))).toBe(
      diagram("%% Booking.status", "reserved --> cancelled: cancel", "inUse", "%% Not drawn (no allowedFrom): force, remove", "%% Not drawn (sets no state): draft", "%% No drawn action leaves: inUse, cancelled"),
    );
  });

  it("REQ-082 exportOntology: takes the last value when later rules change the same object", () => {
    const text = file(
      "  reserveNow: { parameters: { id: { type: string } }, rules: [{ op: createObject, objectType: Booking, as: made, set: { bookingId: $id, status: reserved } }, { op: modifyObject, objectType: Booking, object: made, set: { status: inUse } }] }\n" +
        on("cancel", `${from("inUse")}, rules: [${modify("status: reserved")}, ${modify("status: cancelled")}]`),
    );
    expect(buildStateDiagram(model(text))).toBe(diagram("%% Booking.status", "[*] --> inUse: reserveNow", "inUse --> cancelled: cancel", "reserved", "%% No action leaves: reserved, cancelled"));
  });

  it("REQ-082 exportOntology: gives another name to a value that Mermaid cannot use", () => {
    const text = file(on("move", `${from('"in use"', "end")}, rules: [${modify("status: 済み")}]`), 'state1, "in use", end, 済み, "say \\"hi\\""');
    expect(buildStateDiagram(model(text))).toBe(
      diagram(
        "%% Booking.status",
        'state "in use" as state2',
        'state "end" as state3',
        'state "済み" as state4',
        'state "say #quot;hi#quot;" as state5',
        "state2 --> state4: move",
        "state3 --> state4: move",
        "state1",
        '%% No action leaves: state1, 済み, say "hi"',
      ),
    );
  });

  const ROOM = `  Room: { primaryKey: roomId, properties: { roomId: string, status: { type: string, enum: [reserved, closed] } } }\n`;
  const CLOSE = "  close: { allowedFrom: { room: { status: [reserved] } }, parameters: { room: { type: objectRef, objectType: Room } }, rules: [{ op: modifyObject, objectType: Room, object: room, set: { status: closed } }] }\n";

  it("REQ-082 exportOntology: puts two properties into frames of one diagram, or draws the one that is asked for", () => {
    const ontology = model(file(on("cancel", `${from("reserved")}, rules: [${modify("status: cancelled")}]`) + CLOSE, "reserved, cancelled", ROOM));
    expect(buildStateDiagram(ontology)).toBe(
      diagram(
        'state "Booking.status" as Booking_status {',
        '  state "reserved" as Booking_status_reserved',
        '  state "cancelled" as Booking_status_cancelled',
        "  Booking_status_reserved --> Booking_status_cancelled: cancel",
        "  %% No action leaves: cancelled",
        "}",
        'state "Room.status" as Room_status {',
        '  state "reserved" as Room_status_reserved',
        '  state "closed" as Room_status_closed',
        "  Room_status_reserved --> Room_status_closed: close",
        "  %% No action leaves: closed",
        "}",
      ),
    );
    expect(buildStateDiagram(ontology, "Room.status")).toBe(diagram("%% Room.status", "reserved --> closed: close", "%% No action leaves: closed"));
  });

  it("REQ-082 exportOntology: draws the actions on an interface together with those on its types", () => {
    const text = `objectOntology: 1
name: Things
interfaces:
  Stateful: { properties: { status: { type: string, enum: [open, done] } } }
objectTypes:
  Task: { primaryKey: id, implements: [Stateful], properties: { id: string, status: { type: string, enum: [open, done] } } }
actionTypes:
  add: { parameters: { id: { type: string } }, rules: [{ op: createObject, objectType: Task, set: { id: $id, status: open } }] }
  close: { allowedFrom: { thing: { status: [open] } }, parameters: { thing: { type: objectRef, objectType: Stateful } }, rules: [{ op: modifyObject, objectType: Stateful, object: thing, set: { status: done } }] }
`;
    expect(buildStateDiagram(model(text))).toBe(diagram("%% Stateful.status", "[*] --> open: add", "open --> done: close", "%% No action leaves: done"));
    expect(buildStateDiagram(model(text), "Task.status")).toBe(diagram("%% Task.status", "[*] --> open: add", "open --> done: close", "%% No action leaves: done"));
  });

  it("REQ-082 exportOntology: leaves out an action on another type of the same interface", () => {
    const status = "status: { type: string, enum: [free, busy] }";
    const text = `objectOntology: 1
name: Places
interfaces:
  Bookable: { properties: { ${status} } }
objectTypes:
  Room: { primaryKey: id, implements: [Bookable], properties: { id: string, ${status} } }
  Hall: { primaryKey: id, implements: [Bookable], properties: { id: string, ${status} } }
actionTypes:
  useRoom: { allowedFrom: { room: { status: [free] } }, parameters: { room: { type: objectRef, objectType: Room } }, rules: [{ op: modifyObject, objectType: Bookable, object: room, set: { status: busy } }] }
  scrapHall: { parameters: { hall: { type: objectRef, objectType: Hall } }, rules: [{ op: deleteObject, objectType: Bookable, object: hall }] }
`;
    expect(buildStateDiagram(model(text), "Room.status")).toBe(diagram("%% Room.status", "free --> busy: useRoom", "%% No action leaves: busy"));
  });

  it("REQ-082 exportOntology: escapes what Mermaid reads as its own marks", () => {
    const text = file(on("move", `${from('"<<fork>>"')}, rules: [${modify('status: "[[join]]"')}]`), '"<<fork>>", "[[join]]", "%%{init}%%"');
    expect(buildStateDiagram(model(text))).toContain(
      'state "#60;#60;fork#62;#62;" as state1\n  state "#91;#91;join#93;#93;" as state2\n  state "#37;#37;{init}#37;#37;" as state3\n',
    );
  });

  it("REQ-082 exportOntology: is empty without allowedFrom, and tells which type is wrong", () => {
    const ontology = model(file(CREATE + on("force", `rules: [${modify("status: inUse")}]`)));
    expect(buildStateDiagram(ontology)).toBe("");
    expect(buildStateDiagram(ontology, "Booking.status")).toBe("");
    expect(stateTypeProblem(ontology, "Booking.status")).toBeUndefined();
    expect(stateTypeProblem(ontology, "Booking.statu")).toBe('Booking has no property "statu". Did you mean "status"?');
    expect(stateTypeProblem(ontology, "Bookin.status")).toBe('The ontology has no object type or interface "Bookin". Did you mean "Booking"?');
    expect(stateTypeProblem(ontology, "Booking")).toBe('Write the object type and its property, such as Booking.status, instead of "Booking".');
  });
});
