/** Reads the test results that test runners write as JUnit XML. Only what `oont coverage` needs. */

export type TestStatus = "passed" | "failed" | "skipped";

export interface TestResult {
  /** The names of its groups, when the file has them, and its own. */
  name: string;
  status: TestStatus;
}

/** Why a file cannot be used, to follow "Cannot use <file>: ". */
export class JunitError extends Error {}

const ENTITIES: Readonly<Record<string, string>> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const MAX_CODE_POINT = 0x10ffff;
/** The space before the name keeps a long text without `=` from being read again and again. */
const ATTRIBUTE = /\s([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte|py|rb|php|go)$/;
const SKIPPED = new Set(["skipped", "notrun", "disabled"]);

function decode(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w{2,4}));/gi, (whole, hex?: string, decimal?: string, name?: string) => {
    if (name !== undefined) {
      return ENTITIES[name] ?? whole;
    }
    const code = hex === undefined ? Number(decimal) : parseInt(hex, 16);
    return code <= MAX_CODE_POINT ? String.fromCodePoint(code) : whole;
  });
}

/** pytest writes the letters outside ASCII of a parameter as escapes. */
function withoutEscapes(name: string): string {
  return name.replace(/\\(?:u([0-9a-f]{4})|U([0-9a-f]{8})|x([0-9a-f]{2}))/g, (whole, ...hex: Array<string | undefined>) => {
    const code = parseInt(hex.slice(0, 3).find((h) => h !== undefined) ?? "", 16);
    return code <= MAX_CODE_POINT ? String.fromCodePoint(code) : whole;
  });
}

/** The index after the tag that starts at `start`: a `>` in an attribute does not end it. */
function endOfTag(xml: string, start: number): number {
  let quote = "";
  for (let i = start + 1; i < xml.length; i++) {
    const c = xml[i];
    if (quote) {
      quote = c === quote ? "" : quote;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === ">") {
      return i + 1;
    }
  }
  throw new JunitError("it ends too early.");
}

function after(xml: string, end: string, start: number): number {
  const at = xml.indexOf(end, start);
  if (at < 0) {
    throw new JunitError("it ends too early.");
  }
  return at + end.length;
}

/** Some runners write the test file as the class: its name says nothing about the test. */
function isFileName(className: string, file: string | undefined): boolean {
  return className === file || (SOURCE_FILE.test(className) && !/\s/.test(className));
}

function startOf(attributes: ReadonlyMap<string, string>): TestResult {
  const className = attributes.get("classname") ?? "";
  const name = [isFileName(className, attributes.get("file")) ? "" : className, attributes.get("name") ?? ""].filter((part) => part !== "").join(" ");
  return { name: withoutEscapes(name), status: SKIPPED.has(attributes.get("status") ?? "") ? "skipped" : "passed" };
}

/** What a child of a `testcase` says about it. A failure counts more than the rest. */
function statusAfter(status: TestStatus, child: string): TestStatus {
  if (child === "failure" || child === "error") {
    return "failed";
  }
  return child === "skipped" && status !== "failed" ? "skipped" : status;
}

/** All tests of a file. Throws a JunitError when it is not JUnit XML with at least one test. */
// Ontology: actionTypes.checkCoverage (REQ-054)
export function parseJunit(text: string): TestResult[] {
  const xml = text.replace(/^\uFEFF/, "");
  if (!/^\s*</.test(xml)) {
    throw new JunitError("it is not XML.");
  }
  const results: TestResult[] = [];
  const open: string[] = [];
  let isRootRead = false;
  let at = xml.indexOf("<");
  while (at >= 0) {
    let next: number;
    if (xml.startsWith("<!--", at)) {
      next = after(xml, "-->", at + 4);
    } else if (xml.startsWith("<![CDATA[", at)) {
      next = after(xml, "]]>", at);
    } else if (xml.startsWith("<?", at)) {
      next = after(xml, "?>", at);
    } else if (xml.startsWith("<!", at)) {
      throw new JunitError("it has a DOCTYPE, which test results do not need.");
    } else {
      next = endOfTag(xml, at);
      readTag(xml.slice(at + 1, next - 1));
    }
    at = xml.indexOf("<", next);
  }
  if (open.length > 0) {
    throw new JunitError("it ends too early.");
  }
  if (results.length === 0) {
    throw new JunitError("it has no tests (testcase).");
  }
  return results;

  function readTag(tag: string): void {
    if (tag.startsWith("/")) {
      if (open.pop() !== tag.slice(1).trim()) {
        throw new JunitError("its tags do not match.");
      }
      return;
    }
    const name = /^[^\s/]*/.exec(tag)?.[0] ?? "";
    if (open.length === 0) {
      if (isRootRead || (name !== "testsuites" && name !== "testsuite")) {
        throw new JunitError("it is not JUnit XML, which has one testsuites or testsuite around all tests.");
      }
      isRootRead = true;
    }
    if (name === "testcase") {
      results.push(startOf(new Map([...tag.slice(name.length).matchAll(ATTRIBUTE)].map((m) => [m[1], decode(m[2] ?? m[3])]))));
    } else if (open[open.length - 1] === "testcase") {
      const last = results[results.length - 1];
      results[results.length - 1] = { ...last, status: statusAfter(last.status, name) };
    }
    if (!tag.endsWith("/")) {
      open.push(name);
    }
  }
}
