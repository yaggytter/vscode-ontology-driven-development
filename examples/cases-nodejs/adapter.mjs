// The only file to write for your own project: it turns the words of the ontology into the words of the code.
// It never sees what an example expects.
import { DatabaseSync } from "node:sqlite";
import { createSchema, createService } from "./service.mjs";

const toMs = (timestamp) => Date.parse(timestamp);
const toTimestamp = (ms) => (ms === null ? null : new Date(ms).toISOString());

/** What the code answers when it refuses → the id of the validation. */
const REASONS = {
  BAD_RANGE: "endAfterStart",
  SUSPENDED: "roomActive",
  TOO_MANY: "capacity",
  OVERLAP: "noOverlap",
  NOT_OWNER: "organizerOnly",
  STARTED: "notStarted",
  NOT_RESERVED: "reservedOnly",
  OUT_OF_WINDOW: "within15min",
  NOT_NO_SHOW: "noShow",
  NOT_ADMIN: "adminOnly",
};

// Ontology: actionTypes.reserveRoom, actionTypes.cancelBooking, actionTypes.checkIn, actionTypes.releaseNoShow, actionTypes.suspendRoom
const CALLS = {
  reserveRoom: (service, input) =>
    service.reserve({ id: input.bookingId, roomId: input.room, ownerId: input.organizer, start: toMs(input.startsAt), end: toMs(input.endsAt), people: input.attendees }),
  cancelBooking: (service, input, actor) => service.cancel({ id: input.booking, userId: actor }),
  checkIn: (service, input) => service.checkIn({ id: input.booking, at: toMs(input.checkedInAt) }),
  releaseNoShow: (service, input) => service.releaseNoShow({ id: input.booking }),
  suspendRoom: (service, input, actor) => service.suspend({ roomId: input.room, userId: actor }),
};

function load(db, { Member, Room, Booking }) {
  const member = db.prepare("INSERT INTO staff VALUES (?, ?, ?)");
  Member.forEach((m) => member.run(m.memberId, m.name, m.role === "admin" ? 1 : 0));
  const room = db.prepare("INSERT INTO rooms VALUES (?, ?, ?, ?)");
  Room.forEach((r) => room.run(r.roomId, r.name, r.capacity, r.status === "suspended" ? 1 : 0));
  const booking = db.prepare("INSERT INTO bookings VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  Booking.forEach((b) => booking.run(b.bookingId, b.room, b.organizer, toMs(b.startsAt), toMs(b.endsAt), b.attendees, b.status, b.checkedInAt ? toMs(b.checkedInAt) : null));
}

function read(db) {
  const all = (table) => db.prepare(`SELECT * FROM ${table}`).all();
  return {
    Member: all("staff").map((m) => ({ memberId: m.id, name: m.name, role: m.is_admin ? "admin" : "staff" })),
    Room: all("rooms").map((r) => ({ roomId: r.id, name: r.name, capacity: r.seats, status: r.suspended ? "suspended" : "active" })),
    Booking: all("bookings").map((b) => ({
      bookingId: b.id,
      startsAt: toTimestamp(b.start_ms),
      endsAt: toTimestamp(b.end_ms),
      attendees: b.people,
      status: b.state,
      checkedInAt: toTimestamp(b.checkin_ms),
      room: b.room_id,
      organizer: b.owner_id,
    })),
  };
}

export function run({ action, given, input, actor, now }) {
  const call = CALLS[action];
  if (!call) throw new Error(`The adapter does not call ${action} yet.`);
  const db = new DatabaseSync(":memory:");
  try {
    createSchema(db);
    load(db, given);
    const clock = () => {
      if (now === undefined) throw new Error("The code reads the clock, but the example has no now.");
      return toMs(now);
    };
    const result = call(createService(db, clock), input, actor);
    return result.ok ? { outcome: "accepted", after: read(db) } : { outcome: "rejected", rejectedBy: [REASONS[result.code] ?? result.code], after: read(db) };
  } finally {
    db.close();
  }
}
