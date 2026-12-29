// Ontology: actionTypes.checkCoverage
import { describe, expect, it } from "vitest";
import { checkCoverageResults } from "./coverageResults";
import type { TestResult } from "./junit";
import { parseObjectOntology } from "./parse";

const ONTOLOGY = `objectOntology: 1
name: Rooms
actionTypes:
  reserve:
    parameters: { people: { type: integer } }
    validations:
      - { id: capacity, description: Fits., requirements: [REQ-003] }
      - { description: Free., requirements: [REQ-002] }
    examples:
      - { name: Full, input: { people: 4 }, expect: accepted }
      - { name: Full (late), input: { people: 4 }, expect: accepted }
      - { name: Too many, input: { people: 5 }, expect: { rejectedBy: [capacity] } }
  cancel:
    validations: [{ description: Mine., requirements: [REQ-002] }, { description: Nothing. }]
`;
const passed = ["reserve: Full", "reserve: Full (late)", "reserve/capacity: Too many", "REQ-002 reserve: rejects", "REQ-002 cancel: rejects"];
const messages = (tests: ReadonlyArray<string | TestResult>): string[] =>
  checkCoverageResults(parseObjectOntology(ONTOLOGY).ontology!, tests.map((t) => (typeof t === "string" ? { name: t, status: "passed" } : t))).map((p) => p.message);
const NOTHING = 'validations[1] of actionTypes.cancel ("Nothing.") has no requirements, so no test can be matched to it.';

describe("coverage by the results of the tests", () => {
  it("REQ-054 checkCoverage: counts the names of tests that passed", () => {
    expect(messages(passed)).toEqual([NOTHING]);
    expect(messages(passed.map((name) => `Rooms > ${name}`))).toEqual([NOTHING]);
  });

  it("REQ-054 checkCoverage: says what has no passing test, for every action type", () => {
    expect(messages(["another test"])).toEqual([
      'validations[0] of actionTypes.reserve ("Fits.") has no passing test that names reserve/capacity.',
      'validations[1] of actionTypes.reserve ("Free.") has no passing test that names REQ-002 with reserve.',
      '3 of 3 examples of actionTypes.reserve have no passing test: "Full" (no passing test), "Full (late)" (no passing test), "Too many" (no passing test).',
      'validations[0] of actionTypes.cancel ("Mine.") has no passing test that names REQ-002 with cancel.',
      NOTHING,
    ]);
  });

  it("REQ-054 checkCoverage: says when a test only failed or was skipped, and one that passed is enough", () => {
    const rest = passed.filter((name) => !name.includes("Too many"));
    const name = "reserve/capacity: Too many";
    expect(messages([...rest, { name, status: "skipped" }, { name, status: "failed" }])).toEqual([
      'validations[0] of actionTypes.reserve ("Fits.") has only a failed test that names reserve/capacity.',
      '1 of 3 examples of actionTypes.reserve has no passing test: "Too many" (only a failed test).',
      NOTHING,
    ]);
    expect(messages([...rest, { name, status: "skipped" }])[0]).toContain("has only a skipped test that names");
    expect(messages([...rest, { name, status: "failed" }, name])).toEqual([NOTHING]);
  });

  it("REQ-054 checkCoverage: does not take a longer title for a shorter one", () => {
    const without = passed.filter((name) => name !== "reserve: Full");
    expect(messages(without)[0]).toContain('1 of 3 examples of actionTypes.reserve has no passing test: "Full"');
    expect(messages([...without, "reserve: Fuller"])[0]).toContain('"Full"');
    expect(messages([...without, "unreserve: Full"])[0]).toContain('"Full"');
    expect(messages([...without, "reserve:  Full [1]"])).toEqual([NOTHING]);
  });

  it("REQ-054 checkCoverage: finds the names in groups, and with the spaces that Go writes", () => {
    const go = ["TestRooms/reserve:_Full", "TestRooms/reserve:_Full_(late)#01", "TestRooms/reserve/capacity:_Too_many", "TestRooms/REQ-002_reserve:_rejects", "TestRooms/REQ-002_cancel:_rejects"];
    expect(messages(go)).toEqual([NOTHING]);
    const nested = [...passed.filter((name) => !name.includes("Too many")), "reserve/capacity.over limit rejects"];
    expect(messages(nested)).toEqual([expect.stringContaining('"Too many"'), NOTHING]);
    expect(messages(["reserve/capacityLater"])[0]).toContain("names reserve/capacity.");
  });
});
