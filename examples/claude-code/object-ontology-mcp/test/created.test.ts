import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { executeAction } from "../src/actions.ts";
import { loadOntology } from "../src/ontology.ts";
import { seedStore } from "../src/store.ts";

/** The system makes the key of a new object, and later rules point to the object by its `as` name. */

const dir = mkdtempSync(join(tmpdir(), "oont-created-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const path = join(dir, "rooms.oont.yaml");
writeFileSync(
  path,
  `objectOntology: 1
name: Rooms
objectTypes:
  Room: { primaryKey: roomId, properties: { roomId: string, lastBooking: string } }
  Booking: { primaryKey: bookingId, properties: { bookingId: { type: string, generated: true }, status: string } }
  Ticket: { primaryKey: ticketNo, properties: { ticketNo: { type: integer, generated: true } } }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
actionTypes:
  reserveRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: createObject, objectType: Booking, as: newBooking, set: { status: draft } }
      - { op: createLink, linkType: bookingRoom, from: newBooking, to: room }
      - { op: modifyObject, objectType: Booking, object: newBooking, set: { status: reserved } }
      - { op: modifyObject, objectType: Room, object: room, set: { lastBooking: $newBooking } }
  importBooking:
    parameters:
      bookingId: { type: string }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, status: reserved } }
  openTicket:
    rules:
      - { op: createObject, objectType: Ticket, set: {} }
objects:
  Ticket: [{ ticketNo: 1 }]
  Room: [{ roomId: R-A }]
  Booking: [{ bookingId: Booking-1, status: reserved, room: R-A }]
`,
);
const rooms = loadOntology(path);

function run(name: string, args: Record<string, unknown> = {}) {
  return executeAction(rooms, {}, "guards.ts", seedStore(rooms), name, args, new Date("2026-11-19T10:00:00+09:00"));
}

describe("objects that a rule creates", () => {
  it("makes a key that is not in use, and lets later rules point to the object", () => {
    const outcome = run("reserveRoom", { room: "R-A" });
    assert.equal(outcome.applied, true, outcome.text);
    assert.deepEqual(outcome.store.objects.Booking["Booking-2"], { bookingId: "Booking-2", status: "reserved", room: "R-A" });
    assert.equal(outcome.store.objects.Room["R-A"].lastBooking, "Booking-2");
    assert.equal(Object.keys(outcome.store.objects.Booking).length, 2);
  });

  it("makes the key when the input for it is not passed", () => {
    const outcome = run("importBooking");
    assert.deepEqual(outcome.store.objects.Booking["Booking-2"], { bookingId: "Booking-2", status: "reserved" });
  });

  it("makes a number for a key that is an integer", () => {
    const outcome = run("openTicket");
    assert.deepEqual(outcome.store.objects.Ticket["2"], { ticketNo: 2 });
  });
});
