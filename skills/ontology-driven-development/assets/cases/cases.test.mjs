// Runs the examples of the ontology against the implementation. The titles come from the ontology.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { run } from "./adapter.mjs";
import { notCompared, problem } from "./compare.mjs";

const { caseFormat, links, cases } = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
assert.equal(caseFormat, 1, "This test reads caseFormat 1.");
assert.notEqual(cases.length, 0, "There are no examples to run.");

for (const { title, expect: expected, ...example } of cases) {
  test(title, async (t) => {
    // The adapter does not see what is expected: it could just return it.
    const result = await run(structuredClone(example));
    const note = notCompared(expected, result);
    if (note) t.diagnostic(note);
    assert.equal(problem(expected, example.given, result, links), undefined);
  });
}
