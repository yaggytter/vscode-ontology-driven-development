/**
 * Hard cap on the number of example object records read from `objects:`.
 * The diagram and the in-memory SPARQL store are sized for hand-written
 * sample data, not data dumps; a runaway file degrades gracefully instead of
 * stalling the extension host.
 */
export const MAX_OBJECT_RECORDS = 5000;
