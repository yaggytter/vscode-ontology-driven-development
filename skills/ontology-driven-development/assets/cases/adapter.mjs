// The only file to write for your project: it turns the words of the ontology into the words of the code.
// Do not repeat the conditions of the ontology here, and do not return an outcome that the code did not give.

/** What the code answers when it refuses → the id of the validation. */
const REASONS = {
  // TOO_MANY_PEOPLE: "capacity",
};

/** One entry for each action type. */
const CALLS = {
  // reserveRoom: (service, input, actor) => service.reserve({ roomId: input.room, people: input.attendees, by: actor }),
};

/**
 * @param example { action, callers, now, actor, input, given }: `given` has all objects by type, `now` is a timestamp.
 * @returns { outcome: "accepted" | "rejected", rejectedBy: [id], after }: `after` has all objects by type, as `given` does.
 */
export async function run({ action, input, actor, given, now }) {
  const call = CALLS[action];
  if (!call) throw new Error(`The adapter does not call ${action} yet.`);
  // 1. Put `given` where the code keeps its data. 2. Call the code, with a clock that says `now`.
  // 3. Read the data back, and say what happened in the words of the ontology.
  throw new Error("Write the adapter.");
}
