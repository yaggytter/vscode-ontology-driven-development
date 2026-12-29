// Ontology: actionTypes.checkCoverage
import { describe, expect, it } from "vitest";
import { JunitError, parseJunit } from "./junit";

const inSuite = (cases: string): string => `<?xml version="1.0"?>\n<testsuites><testsuite name="s">${cases}</testsuite></testsuites>`;
const names = (cases: string): string[] => parseJunit(inSuite(cases)).map((t) => `${t.status} ${t.name}`);

describe("reading JUnit XML", () => {
  it("REQ-054 checkCoverage: reads passed, failed and skipped tests", () => {
    expect(
      names(`
        <testcase name="a &lt;b&gt; &amp;amp; &quot;c&quot; &#x5b9a;&#21729;"/>
        <testcase name='single "quotes"'></testcase>
        <testcase name="f"><failure message="a > b">text ]]> &lt;testcase name="fake"/></failure></testcase>
        <testcase name="e"><error/></testcase>
        <testcase name="s"><skipped/></testcase>
        <testcase name="todo that fails"><skipped/><failure/></testcase>
        <testcase name="g" status="notrun"/>
        <testcase name="out"><system-out><![CDATA[<failure/></testcase><testcase name="fake"/>]]></system-out><properties><property name="failure"/></properties></testcase>
        <!-- <testcase name="comment"/> -->`),
    ).toEqual(['passed a <b> &amp; "c" 定員', 'passed single "quotes"', "failed f", "failed e", "skipped s", "failed todo that fails", "skipped g", "passed out"]);
  });

  it("REQ-054 checkCoverage: adds the names of the groups, but not the path of a file", () => {
    expect(names('<testcase classname="reserveRoom.when full" name="rejects"/>')).toEqual(["passed reserveRoom.when full rejects"]);
    expect(names('<testcase classname="src/reserveRoom.test.ts" name="a"/><testcase classname="room.test.mjs" name="b"/><testcase classname="test" name="c"/>')).toEqual([
      "passed a",
      "passed b",
      "passed test c",
    ]);
    expect(names('<testcase classname="cancelBooking" file="cancelBooking" name="d"/>')).toEqual(["passed d"]);
  });

  it("REQ-054 checkCoverage: reads the names that other tools write", () => {
    expect(names('<testcase classname="reserveRoom/capacity.full" name="rejects"/>')).toEqual(["passed reserveRoom/capacity.full rejects"]);
    expect(names('<testcase classname="com.acme.spec.ReserveTest" name="a"/>')).toEqual(["passed com.acme.spec.ReserveTest a"]);
    expect(names('<testcase classname="tests.test_room" name="test_case[reserveRoom: \\u5b9a\\u54e1 \\U0001f600\\xe9]"/>')).toEqual(["passed tests.test_room test_case[reserveRoom: 定員 😀é]"]);
  });

  it.each([
    ["no tests", inSuite(""), "it has no tests"],
    ["another XML", '<html><testcase name="a"/></html>', "it is not JUnit XML"],
    ["two roots", `${inSuite('<testcase name="a"/>')}<testsuite/>`, "it is not JUnit XML"],
    ["a test on its own", '<testcase name="a"/>', "it is not JUnit XML"],
    ["text", "ok 1 - a", "it is not XML"],
    ["nothing", " \n", "it is not XML"],
    ["JSON", '{"a":"<testcase/>"}', "it is not XML"],
    ["a DOCTYPE", '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><testsuite><testcase name="a"/></testsuite>', "it has a DOCTYPE"],
    ["a file that was cut off", '<testsuite><testcase name="a"/>', "it ends too early"],
    ["a tag that was cut off", '<testsuite><testcase name="a', "it ends too early"],
    ["tags that do not match", '<testsuite><testcase name="a"></testsuite></testcase>', "its tags do not match"],
  ])("REQ-051 checkCoverage: refuses %s", (_, xml, reason) => {
    expect(() => parseJunit(xml)).toThrow(JunitError);
    expect(() => parseJunit(xml)).toThrow(reason);
  });

  it("REQ-054 checkCoverage: reads a long file in linear time", () => {
    const many = '<testcase name="a"><system-out>x &lt; y</system-out></testcase>'.repeat(50_000);
    expect(parseJunit(`\uFEFF${inSuite(many)}`)).toHaveLength(50_000);
    expect(() => parseJunit(`<testsuite ${"b ".repeat(200_000)}`)).toThrow("it ends too early");
    expect(parseJunit(inSuite(`<testcase ${"b".repeat(200_000)} ${" ".repeat(200_000)} name="a" classname="${"/".repeat(200_000)}"/>`))[0].status).toBe("passed");
  });
});
