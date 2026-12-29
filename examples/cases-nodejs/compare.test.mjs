import assert from "node:assert/strict";
import { test } from "node:test";
import { notCompared, problem } from "./compare.mjs";

const given = { Room: [{ id: "R", status: "active" }], Booking: [] };
const after = { Room: [{ id: "R", status: "active" }, { id: "S", openedAt: "2026-11-19T10:00:00+09:00" }], Booking: [] };
const accepted = { outcome: "accepted", after };
const rejected = { outcome: "rejected", rejectedBy: ["capacity", "overlap"] };

test("the same data in another order, with null and another time zone, is right", () => {
  const got = { Room: [{ openedAt: "2026-11-19T01:00:00.000Z", id: "S", status: null, bookings: [] }, { status: "active", id: "R" }] };
  assert.equal(problem(accepted, given, { outcome: "accepted", after: got }), undefined);
});

test("another outcome, another condition and other data are wrong", () => {
  assert.equal(problem(accepted, given, { outcome: "rejected", rejectedBy: ["capacity"] }), "expected accepted, got rejected by capacity");
  assert.equal(problem(rejected, given, { outcome: "accepted", after: given }), "expected rejected, got accepted");
  assert.equal(problem(rejected, given, { outcome: "rejected", rejectedBy: ["owner"] }), "rejected by owner, expected capacity, overlap");
  assert.match(problem(rejected, given, { outcome: "rejected" }), /nothing the adapter names/);
  assert.match(problem(accepted, given, { outcome: "accepted", after: given }), /^the Room data after the action differs[^]*\n {2}- .*"S"/);
  assert.match(problem(accepted, given, undefined), /^expected accepted, got undefined/);
});

test("a rejection must leave the data as it was", () => {
  assert.equal(problem(rejected, given, { outcome: "rejected", rejectedBy: ["overlap"], after: given }), undefined);
  assert.match(problem(rejected, given, { outcome: "rejected", rejectedBy: ["overlap"], after }), /data after the action differs/);
});

test("what the system makes is left out on both sides", () => {
  const got = { ...after, Room: [after.Room[0], { ...after.Room[1], id: "made-up" }] };
  assert.match(problem(accepted, given, { outcome: "accepted", after: got }), /differs/);
  assert.equal(problem({ ...accepted, ignore: ["Room.id"] }, given, { outcome: "accepted", after: got }), undefined);
});

test("says when the data was not compared", () => {
  assert.match(notCompared({ outcome: "accepted", afterOmitted: "Because." }, { after }), /Because\./);
  assert.match(notCompared(accepted, { outcome: "accepted" }), /does not return it/);
  assert.equal(notCompared(accepted, { after }), undefined);
});

test("the order of linked objects does not count, that of another list does", () => {
  const [want, got] = [["b", "a"], ["a", "b"]].map((list) => ({ outcome: "accepted", after: { Room: [{ id: "R", members: list, steps: ["x"] }] } }));
  assert.equal(problem(want, given, got, ["Room.members"]), undefined);
  assert.match(problem(want, given, got, []), /differs/);
});

test("text that only looks like a time is compared as text", () => {
  const [want, got] = ["2026-01-01T10:00 keep", "2026-99-99T99:99 wrong"].map((note) => ({ outcome: "accepted", after: { Room: [{ id: "R", note }] } }));
  assert.match(problem(want, given, got), /differs/);
  const [bad, other] = ["2026-99-99T99:99Z", "2026-98-98T98:98Z"].map((at) => ({ outcome: "accepted", after: { Room: [{ id: "R", at }] } }));
  assert.match(problem(bad, given, other), /differs/);
});
