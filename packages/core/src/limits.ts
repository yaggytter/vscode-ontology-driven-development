/**
 * Hard cap on the number of example object records read from `objects:`.
 * The diagram and the in-memory SPARQL store are sized for hand-written
 * sample data, not data dumps; a runaway file degrades gracefully instead of
 * stalling the extension host.
 */
export const MAX_OBJECT_RECORDS = 5000;

/**
 * How many turns of loops and objects all examples of a file may take when
 * they are run through the expressions: about half a second. It counts steps
 * and not time, so that a file has the same result on every machine.
 */
export const MAX_EXAMPLE_STEPS = 1_000_000;
