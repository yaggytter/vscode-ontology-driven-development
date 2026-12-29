// A meeting room service written by hand. It does not read the ontology, and its tables have names of their own.
export function createSchema(db) {
  db.exec(`CREATE TABLE staff(id TEXT PRIMARY KEY, name TEXT, is_admin INTEGER);
    CREATE TABLE rooms(id TEXT PRIMARY KEY, name TEXT, seats INTEGER, suspended INTEGER);
    CREATE TABLE bookings(id TEXT PRIMARY KEY, room_id TEXT, owner_id TEXT, start_ms INTEGER, end_ms INTEGER, people INTEGER, state TEXT, checkin_ms INTEGER);`);
}

const MIN = 60_000;

export function createService(db, clock) {
  const booking = (id) => db.prepare("SELECT * FROM bookings WHERE id = ?").get(id);
  const refuse = (code) => ({ ok: false, code });
  return {
    // Ontology: actionTypes.reserveRoom (REQ-001, REQ-002, REQ-003, REQ-007)
    reserve({ id, roomId, ownerId, start, end, people }) {
      const room = db.prepare("SELECT * FROM rooms WHERE id = ?").get(roomId);
      if (end <= start) return refuse("BAD_RANGE");
      if (room.suspended) return refuse("SUSPENDED");
      if (people > room.seats) return refuse("TOO_MANY");
      const hit = db.prepare("SELECT 1 FROM bookings WHERE room_id = ? AND state IN ('reserved','inUse') AND start_ms < ? AND ? < end_ms").get(roomId, end, start);
      if (hit) return refuse("OVERLAP");
      db.prepare("INSERT INTO bookings VALUES (?,?,?,?,?,?,'reserved',NULL)").run(id, roomId, ownerId, start, end, people);
      return { ok: true };
    },
    // Ontology: actionTypes.cancelBooking (REQ-004)
    cancel({ id, userId }) {
      const b = booking(id);
      if (b.owner_id !== userId) return refuse("NOT_OWNER");
      if (b.state !== "reserved" || clock() >= b.start_ms) return refuse("STARTED");
      db.prepare("UPDATE bookings SET state = 'cancelled' WHERE id = ?").run(id);
      return { ok: true };
    },
    // Ontology: actionTypes.checkIn (REQ-005)
    checkIn({ id, at }) {
      const b = booking(id);
      if (b.state !== "reserved") return refuse("NOT_RESERVED");
      if (Math.abs(at - b.start_ms) > 15 * MIN) return refuse("OUT_OF_WINDOW");
      db.prepare("UPDATE bookings SET state = 'inUse', checkin_ms = ? WHERE id = ?").run(at, id);
      return { ok: true };
    },
    // Ontology: actionTypes.releaseNoShow (REQ-006)
    releaseNoShow({ id }) {
      const b = booking(id);
      if (b.state !== "reserved" || clock() - b.start_ms < 15 * MIN) return refuse("NOT_NO_SHOW");
      db.prepare("UPDATE bookings SET state = 'released' WHERE id = ?").run(id);
      return { ok: true };
    },
    // Ontology: actionTypes.suspendRoom (REQ-007)
    suspend({ roomId, userId }) {
      const u = db.prepare("SELECT is_admin FROM staff WHERE id = ?").get(userId);
      if (!u.is_admin) return refuse("NOT_ADMIN");
      db.prepare("UPDATE rooms SET suspended = 1 WHERE id = ?").run(roomId);
      return { ok: true };
    },
  };
}
