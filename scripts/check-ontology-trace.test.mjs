import { strict as assert } from "node:assert";
import { test } from "node:test";
import { checkTrace } from "./check-ontology-trace.mjs";

const files = new Set(["src/borrow.ts", "src/borrow.test.ts", "src/item.ts"]);
const exists = (path) => files.has(path);

function action(extensions) {
  return { apiName: "borrowItem", extensions };
}

test("accepts action types whose code and tests exist", () => {
  const ontology = { actionTypes: [action({ "x-implementedBy": ["src/borrow.ts"], "x-tests": "src/borrow.test.ts" })] };
  assert.deepEqual(checkTrace(ontology, exists), []);
});

test("reports an action type without x-implementedBy or x-tests", () => {
  const ontology = { actionTypes: [action(undefined)] };
  assert.deepEqual(checkTrace(ontology, exists), [
    "actionTypes.borrowItem: x-implementedBy is missing",
    "actionTypes.borrowItem: x-tests is missing",
  ]);
});

test("reports a listed path that does not exist", () => {
  const ontology = { actionTypes: [action({ "x-implementedBy": ["src/gone.ts"], "x-tests": ["src/borrow.test.ts"] })] };
  assert.deepEqual(checkTrace(ontology, exists), ['actionTypes.borrowItem: x-implementedBy "src/gone.ts" does not exist']);
});

test("checks paths on object types but does not require them", () => {
  const ontology = {
    objectTypes: [
      { apiName: "Item", extensions: { "x-implementedBy": ["src/item.ts"] } },
      { apiName: "Member" },
      { apiName: "Loan", extensions: { "x-implementedBy": ["src/loan.ts"] } },
    ],
  };
  assert.deepEqual(checkTrace(ontology, exists), ['objectTypes.Loan: x-implementedBy "src/loan.ts" does not exist']);
});

test("rejects absolute paths, paths outside the repository and non-string values", () => {
  const ontology = {
    actionTypes: [action({ "x-implementedBy": ["/etc/passwd", "../other/src.ts"], "x-tests": [42] })],
  };
  assert.deepEqual(checkTrace(ontology, exists), [
    'actionTypes.borrowItem: x-implementedBy "/etc/passwd" must be relative to the repository root',
    'actionTypes.borrowItem: x-implementedBy "../other/src.ts" points outside the repository',
    "actionTypes.borrowItem: x-tests must be a path or a list of paths",
  ]);
});
