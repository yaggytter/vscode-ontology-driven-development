import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { executeAction } from "../src/actions.ts";
import type { Checks } from "../src/guards.ts";
import { loadOntology } from "../src/ontology.ts";
import { seedStore } from "../src/store.ts";

/** `from: actor`: the server fills the parameter, and nobody can name another person. */

const ROOT = new URL("..", import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), "oont-actor-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const path = join(dir, "rooms.oont.yaml");
writeFileSync(
  path,
  `objectOntology: 1
name: Rooms
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Booking: { primaryKey: bookingId, properties: { bookingId: string, status: string, cancelledBy: string } }
linkTypes:
  bookingOrganizer:
    from: { objectType: Booking, name: organizer, cardinality: one }
    to: { objectType: Member, name: bookings, cardinality: many }
actionTypes:
  cancelBooking:
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
      requestedBy: { type: objectRef, objectType: Member, from: actor }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: cancelled, cancelledBy: $requestedBy } }
    validations:
      - { description: Only the organizer can cancel., expr: booking.organizer == requestedBy }
    sideEffects:
      - Email the person who cancelled.
objects:
  Member: [{ memberId: U-01 }, { memberId: U-02 }]
  Booking: [{ bookingId: B-1, status: reserved, organizer: U-02 }]
`,
);
const rooms = loadOntology(path);
const checks: Checks = { "booking.organizer == requestedBy": (c) => c.linked("booking", "organizer")[0] === c.args.requestedBy };

function cancel(args: Record<string, unknown>, actor?: string) {
  const store = seedStore(rooms);
  const outcome = executeAction(rooms, checks, "guards.ts", store, "cancelBooking", { booking: "B-1", ...args }, new Date("2026-11-19T10:00:00+09:00"), actor);
  return { ...outcome, isUnchanged: JSON.stringify(outcome.store.objects) === JSON.stringify(store.objects), entry: outcome.store.log.at(-1) };
}

describe("from: actor", () => {
  it("lets the organizer cancel, and records who did it", () => {
    const outcome = cancel({}, "U-02");
    assert.equal(outcome.applied, true, outcome.text);
    assert.equal(outcome.store.objects.Booking["B-1"].cancelledBy, "U-02");
    assert.equal(outcome.entry?.actor, "U-02");
    assert.equal(outcome.store.outbox[0].actor, "U-02");
  });

  it("rejects another member", () => {
    const outcome = cancel({}, "U-01");
    assert.deepEqual(outcome.entry?.details, ["Only the organizer can cancel."]);
    assert.equal(outcome.isUnchanged, true);
  });

  it("refuses a caller who names a person, even the right one, and records the attempt", () => {
    for (const claimed of ["U-02", "U-01", "", null]) {
      const outcome = cancel({ requestedBy: claimed }, "U-01");
      assert.equal(outcome.applied, false);
      assert.deepEqual(outcome.entry?.details, ['"requestedBy" is filled by the server from the signed-in user. Do not pass it.']);
      assert.deepEqual(outcome.entry?.arguments, { booking: "B-1", requestedBy: claimed });
      assert.equal(outcome.entry?.actor, "U-01");
      assert.equal(outcome.isUnchanged, true);
    }
  });

  it("refuses when nobody is signed in, or somebody the ontology does not know", () => {
    assert.deepEqual(cancel({}).entry?.details, ["Nobody is signed in."]);
    assert.deepEqual(cancel({}, "").entry?.details, ["Nobody is signed in."]);
    assert.deepEqual(cancel({}, "U-99").entry?.details, ['There is no Member "U-99".']);
  });

  it("never takes a parameter with another from as an input", () => {
    const other = join(dir, "typo.oont.yaml");
    writeFileSync(other, readFileSync(path, "utf8").replace("from: actor", "from: actr"));
    assert.deepEqual(loadOntology(other).actionTypes.get("cancelBooking")?.parameters[1], { id: "requestedBy", type: "objectRef", objectType: "Member", from: "actor", required: true, enumValues: undefined });
  });
});

describe("the server", () => {
  /** The support desk, changed for this test so that a lead escalates tickets to themselves. */
  async function escalateAs(actor: string | undefined): Promise<string> {
    const workspace = mkdtempSync(join(dir, "support-"));
    cpSync(join(ROOT, "support"), workspace, { recursive: true });
    rmSync(join(workspace, "state.json"), { force: true });
    const file = join(workspace, "support-desk.oont.yaml");
    const text = readFileSync(file, "utf8");
    const changed = text.replace("lead: { type: objectRef, objectType: SupportStaff, required: true }", "lead: { type: objectRef, objectType: SupportStaff, from: actor }");
    assert.notEqual(changed, text);
    writeFileSync(file, changed);
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["--experimental-strip-types", "--no-warnings", join(ROOT, "src/server.ts"), workspace],
        env: actor === undefined ? {} : { ACTOR_ID: actor },
      }),
    );
    try {
      const result = await client.callTool({ name: "escalateTicket", arguments: { ticket: "TK-302", note: "Large refund" } });
      return (result.content as Array<{ text?: string }>).map((c) => c.text ?? "").join("");
    } finally {
      await client.close();
    }
  }

  it("takes the person who acts from ACTOR_ID", async () => {
    assert.match(await escalateAs("SS-02"), /^Applied/);
    assert.match(await escalateAs("SS-01"), /only be escalated to a support lead/);
    assert.match(await escalateAs(undefined), /Nobody is signed in/);
  });
});
