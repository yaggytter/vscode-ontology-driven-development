# CLI Reference (`oont`)

`oont` checks and exports Object Ontology files outside VS Code: in a terminal, in CI, or from an AI coding agent such as Claude Code. It uses the same core library as the extension, so it reports the same diagnostics and writes the same exports. The one exception is [`namespace-shared`](object-ontology-format.md#info), which compares several files and comes only from `oont validate`.

`oont` works on local files only. It makes no network requests and sends no telemetry.

## Install

The CLI is published to npm as **`@yaggytter/object-ontology-cli`**, with the command `oont`. It needs Node.js 22.12 or later.

```sh
npm install -g @yaggytter/object-ontology-cli
oont --help
```

To pin it to a project instead, install it as a development dependency (`npm install -D @yaggytter/object-ontology-cli`) and run `npx oont`. To try it without installing: `npx -p @yaggytter/object-ontology-cli oont --help`.

The library behind it, with the parser, the checks and the exports, is [`@yaggytter/object-ontology-core`](https://www.npmjs.com/package/@yaggytter/object-ontology-core).

## Commands

```text
oont validate <path>... [--format text|json] [--strict]
oont trace    <path>... --code <path>... [--test <path>...] [--format text|json] [--strict]
oont coverage <path>... [--code <path>...] [--test <path>...] [--results <file>...] [--format text|json] [--strict]
oont commits  <range> --ontology <file> --code <path>... [--since <commit>] [--fail-on none] [--format text|json]
oont check    [--config <file>] [--commits <range>] [--format text|json]
oont impact   <old-file> <new-file> [--code <path>...] [--fail-on breaking|tools|untraced|requirements]... [--format text|json]
oont impact   <base>..<head> --ontology <file> [--code <path>...] [--fail-on ...]... [--format text|json]
oont questions <questions-file>... [--format text|json]
oont review-context <base>..<head> --ontology <file> [--code <path>...] [--since <commit>] [-o <out>]
oont export tools   <file> [--actions <name>,...] [-o <out>]
oont export summary <file> [-o <out>]
oont export turtle  <file> [-o <out>]
oont export states  <file> [--type <ObjectType.property>] [-o <out>]
oont export cases   <file> [--actions <name>,...] [-o <out>]
oont slice    <file> <name>... [--requirement <id>]... [--changed <base>..<head>] [--objects] [--format yaml|summary] [-o <out>]
oont [<command>] --help
oont --version
```

| Command | What it does |
| --- | --- |
| `validate` | Checks one or more files or directories and prints the diagnostics. |
| `trace` | Checks that every action type is named by `Ontology:` comments in its code and its tests. |
| `coverage` | Checks that each validation is named in the action's tests: by its `id`, or else by its requirement together with the action. |
| `commits` | Checks that each commit's `Ontology:` trailer names elements that were in the ontology before the commit. |
| `check` | Runs `validate`, `trace`, `coverage`, a comparison of exported files, `questions` and `commits`, as `oont.config.yaml` says. |
| `impact` | Lists the action types, requirements, code and agent tools that a change of the ontology reaches. |
| `questions` | Asks the questions of a file about the ontology, and compares with the answers that a person confirmed. |
| `review-context` | Writes the Markdown material for reviewing a Git range against the ontology. |
| `export tools` | Writes the action types that agents may call as AI-agent tool definitions (JSON Schema), like **ODD: Export Actions as AI Agent Tools (JSON Schema)...**. |
| `export summary` | Writes the Markdown summary for an LLM's context, like **ODD: Export Ontology Summary for LLM Context...**. |
| `export turtle` | Writes the RDF projection as Turtle, like **ODD: Export Object Ontology as Turtle (OWL)...**. |
| `export states` | Draws how actions change the state of an object, as Mermaid text, like **ODD: Export State Diagram (Mermaid)...**. |
| `export cases` | Writes the examples of the action types as JSON that tests of your implementation can run. |
| `slice` | Writes only the part of an ontology that belongs to the elements or requirements you name. |
| `--help`, `-h` | Prints the usage text and exits with code 0. After a command (`oont validate --help`) it does the same and does not run the command. |
| `--version`, `-v` | Prints the CLI version. |

## `oont validate`

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `--format text` | yes | One line per diagnostic, then a summary line. |
| `--format json` | | A JSON report on standard output. |
| `--strict` | off | Treat warnings as failures (exit code 1). Info never fails. |

### Which files are checked

- Each `<path>` is a file or a directory. You can give several.
- **A directory** is searched recursively for `*.oont.yaml`, `*.oont.yml` and `*.oont.json`. `node_modules` and directories whose names start with `.` are skipped. Files with other names are not picked up, even if they start with `objectOntology:`.
- **A file named on the command line** is checked if its name is `*.oont.*`, or if its first key is `objectOntology` (the same rule the extension uses for untitled documents). Any other file is a usage error with exit code 2.
- Wildcards are expanded by your shell, not by `oont`.
- Paths under the current directory are printed relative to it. Other paths are printed as absolute paths.

### Text output

Each diagnostic is one line, `path:line:column: severity: message [code]`. Lines and columns start at 1, so VS Code's terminal turns them into clickable links. [Diagnostics](diagnostics.md) explains each code. The last line counts files, errors and warnings, and info when there is some (`, 1 info`). The examples on this page use the file from the [ODD tutorial](../odd/tutorial-requirements-to-ontology.md) with a typo (`REQ-04`) in one reference.

```text
$ oont validate room-booking.oont.yaml
room-booking.oont.yaml:87:20: error: Requirement "REQ-04" is not defined in requirements. [requirement-undefined]
room-booking.oont.yaml:11:3: warning: Requirement "REQ-005" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:12:3: warning: Requirement "REQ-006" is not referenced by any element. [requirement-unreferenced]
1 file checked: 1 error, 2 warnings
```

A clean run prints only the summary:

```text
$ oont validate packages/vscode/samples/room-booking.oont.yaml
1 file checked: 0 errors, 0 warnings
```

### JSON output

`--format json` prints one report. `range` gives 1-based start and end positions. `summary.info` is present only when there is info.

```text
$ oont validate room-booking.oont.yaml --format json
```

```json
{
  "files": [
    {
      "path": "room-booking.oont.yaml",
      "diagnostics": [
        {
          "severity": "error",
          "code": "requirement-undefined",
          "message": "Requirement \"REQ-04\" is not defined in requirements.",
          "range": {
            "start": {
              "line": 87,
              "column": 20
            },
            "end": {
              "line": 87,
              "column": 26
            }
          }
        },
        {
          "severity": "warning",
          "code": "requirement-unreferenced",
          "message": "Requirement \"REQ-005\" is not referenced by any element.",
          "range": {
            "start": {
              "line": 11,
              "column": 3
            },
            "end": {
              "line": 11,
              "column": 10
            }
          }
        },
        {
          "severity": "warning",
          "code": "requirement-unreferenced",
          "message": "Requirement \"REQ-006\" is not referenced by any element.",
          "range": {
            "start": {
              "line": 12,
              "column": 3
            },
            "end": {
              "line": 12,
              "column": 10
            }
          }
        }
      ]
    }
  ],
  "summary": {
    "files": 1,
    "errors": 1,
    "warnings": 2
  }
}
```

[Diagnostics](diagnostics.md) lists all the codes, with an example and how to fix each.

## `oont trace`

Checks the trace from the ontology to the code. The ontology holds no file paths: the code names the ontology in comments, and `oont trace` reads them.

```ts
// Ontology: actionTypes.borrowItem (REQ-001, REQ-002)
export function borrowItem(item: Item, member: Member): void {
```

```sh
oont trace --strict ontology --code src
oont trace --format json ontology --code src --code test   # with the files of each element
```

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `--code <path>` | required | A file or directory to read comments from. Repeat it for several. Directories are searched recursively, skipping `node_modules` and dot directories. `*.oont.*` files and files that are not text are never read, even when named directly. |
| `--test <path>` | none | A file or directory of tests. Its files count as test files whatever their names are, also when they are under `--code`. Repeat it for several. |
| `--format text` | yes | One line per problem, then a summary line. |
| `--format json` | | A JSON report on standard output. |
| `--strict` | off | Treat warnings as failures (exit code 1). |

Ontology files and directories are found as `oont validate` finds them.

### Which comments count

A line counts when its first text is a comment marker (`//`, `#`, `/*`, `*`, `--`, `<!--` or `;`) followed by `Ontology:`. Every `<section>.<apiName>` on that line is an element it names (`objectTypes`, `interfaces`, `linkTypes` or `actionTypes`); other text, such as requirement IDs, is ignored. `Ontology:` in the middle of a line, as in a string, does not count.

A comment in a test file traces the element to its tests; any other comment traces it to its implementation. A file is a test file when its path (from the current directory, or from the `--code` directory for files outside it) has a `test`, `tests`, `__tests__` or `spec` directory, or its name matches `*.test.*`, `*.spec.*`, `*_test.*`, `test_*`, `*Test.*` or `*Tests.*`.

### What is checked

| Problem | Severity |
| --- | --- |
| An action type is named by no comment outside test files (no implementation). | warning |
| An action type is named by no comment in a test file (no tests). | warning |
| A comment names an element that none of the checked ontologies has. | error |
| A comment after code on the same line names an element. It is ignored; put it on a line of its own. Lines with a quote before the comment are taken as text and skipped. | info |

Object types, interfaces and link types may be named in comments, but they need not be. `oont trace` reads the files as text; it does not tell whether the tests really exercise the action.

```text
$ oont trace ontology --code src
ontology/lending.oont.yaml: warning: actionTypes.returnItem has no tests: no test file has an Ontology: comment that names it.
src/lending/lend.ts:12: error: actionTypes.lendItem is not in the ontology.
1 file checked against 24 code files: 1 error, 1 warning
```

The JSON report has `files[].problems[]` for the ontologies (`severity`, `kind`, `element`, `message`), `code[]` for comments naming unknown elements and for ignored comments (with `kind`, `path` and `line`), `elements` with the `implementedBy` and `tests` files of each element that a comment names, and `summary` with `files`, `codeFiles`, `errors` and `warnings`, and `info` when there is some. Use `elements` to find the code of an element.

## `oont coverage`

Checks that each validation (rejection condition) of an action type has a test. A test counts when one line of a test file that names the action type in an `Ontology:` comment contains both the validation's requirement ID and the action type's API name, as whole words. Ontology-driven development names tests that way, for example `REQ-002 borrowItem: rejects an item that is already lent`.

A validation with an [`id`](object-ontology-format.md#validations) is counted by its own name instead: a line has to contain `borrowItem/onLoan`. A test named `REQ-002 borrowItem/onLoan: …` fits both. Adding an `id` therefore gives a warning until the test has the new name.

```sh
oont coverage --strict ontology --code src
```

The options (`--code`, `--test`, `--format`, `--strict`), the way files are found and the test file names are the same as for `oont trace`.

### What is checked

| Problem | Severity |
| --- | --- |
| No line of the action type's test files names a requirement of the validation together with the action type. One warning per requirement. | warning |
| A validation has an `id`, and no line of the test files has the action type and the `id` as `borrowItem/onLoan`. | warning |
| A validation has neither an `id` nor `requirements`. | warning |

Action types that no test file names are skipped: `oont trace` reports those. The last line of the text output and `summary.uncheckedActionTypes` in the JSON always say how many of them have validations, so that a run that found no tests does not look like a clean one. The count is not a warning and does not change the exit code. With `--results`, every action type is checked, so the text has no such line and the JSON says 0. `oont coverage` only reads the text of the test files; it does not run them, and it does not tell whether a test really checks the rejection.

```text
$ oont coverage ontology --code src
ontology/lending.oont.yaml: warning: validations[0] of actionTypes.borrowItem ("The item is available.") has no test that names REQ-002 with borrowItem.
1 file checked against 24 code files: 0 errors, 1 warning
0 action types with validations not checked (no test file names them)
```

### Count by the results of the tests

A name in a test file does not say that the test passes, or that it runs at all. Give the results of your tests to `--results`, and only tests that passed count:

```sh
mkdir -p reports
node --test --test-reporter=junit --test-reporter-destination=reports/junit.xml
oont coverage --strict ontology --results reports/junit.xml
```

- `oont` does not run the tests. It reads JUnit XML, which most test tools can write. Repeat `--results` for several files.
- The names have to be in that file. Node.js and Vitest write them as they are. In pytest, give the name as the `id` of a parameter (`pytest.param(..., id="reserveRoom: ...")`). In Go, use the names of `t.Run`. With JUnit 5, write them in `@DisplayName`; Maven Surefire writes method names until you turn on its reporter for display names (`usePhrasedTestCaseMethodName`).
- The names are the same as above, in the name of the test or of its groups. `Ontology:` comments are not needed, and every action type is checked. `--code` is not needed either; if you give it, it does not change what counts.
- Each [example](object-ontology-format.md#examples) needs a passing test too, with the `title` of [`oont export cases`](#oont-export-cases) in its name. Missing ones are one warning per action type.
- If the only tests with the name failed or were skipped, the message says so. One test that passed is enough.
- A file that is not JUnit XML, has a `DOCTYPE` or has no tests ends with exit code 2.

```text
$ oont coverage ontology --results reports/junit.xml
ontology/lending.oont.yaml: warning: validations[0] of actionTypes.borrowItem ("The item is available.") has only a failed test that names borrowItem/onLoan.
1 file checked against 24 test results (23 passed, 1 failed, 0 skipped): 0 errors, 1 warning
```

A test without any assertion passes too, and the file does not say which version of the code it was made with. Make it in the same CI job.

### JSON report

The JSON report has `files[].problems[]` with `severity`, `element`, `validation` (the index), `id` or `requirement` (when there is one) and `message`, followed by `summary` as for `oont trace` plus `uncheckedActionTypes`. With `--results`, `summary.tests` has the numbers of `passed`, `failed` and `skipped` tests, and a problem about examples has their names in `examples` instead of a `validation`.

## `oont commits`

Checks that the ontology was committed before the code that implements it, using the `Ontology:` and `Requirements:` trailers that ontology-driven development puts on commits.

```sh
oont commits origin/main..HEAD --ontology ontology/app.oont.yaml --code src
```

| Option | Default | Meaning |
| --- | --- | --- |
| `<range>` | (required) | The commits to check, as `git rev-list` reads them, for example `origin/main..HEAD`. Merge commits are skipped. |
| `--ontology <file>` | (required) | The ontology file in the repository. It is read from Git at each commit, not from the working tree. |
| `--code <path>` | (required) | A file or directory that counts as code. Repeat it for several. |
| `--since <commit>` | | Skip commits before this one, for history from before you added trailers. |
| `--fail-on none` | | Makes the info about [`Ontology: none`](#claims-of-no-change) an error. |
| `--format text` | yes | One line per problem, then a summary line. |
| `--format json` | | A JSON report on standard output. |

Paths are relative to the current directory, which must be inside the Git repository. `oont commits` runs the local `git` and never fetches; in CI, check out the full history (`fetch-depth: 0` in GitHub Actions).

### What is checked

A commit that changes a `--code` path needs an `Ontology:` trailer:

- `Ontology: none` says the commit does not change behavior (refactoring, tests, dependencies). Text after `none` is allowed, for example `Ontology: none (refactoring)`.
- Otherwise, the trailer lists elements as `<section>.<apiName>`, separated by commas, where the section is `objectTypes`, `interfaces`, `linkTypes` or `actionTypes`. Each element must be in the ontology **of the parent commit**, so the ontology change has to be in an earlier commit. An element added in the same commit is reported as such.
- A commit that names elements needs a `Requirements:` trailer, and each ID must be in the ontology's `requirements:` registry at the same point.

A commit that changes no code needs no trailer. If it has one, its elements and IDs are checked against the ontology of that commit itself.

```text
$ oont commits origin/main..HEAD --ontology ontology/app.oont.yaml --code src
3f2a9c1 feat: return items: error: Ontology: actionTypes.returnItem was added in this commit; commit the ontology change before the code.
8b0d4e7 fix: borrow: error: Changes code but has no Ontology: trailer. Use Ontology: none for a change without behavior change.
5 commits checked: 2 errors
```

### Claims of no change

When a commit says `Ontology: none` but changes a file that has an `Ontology:` comment, you get an info line with the file, the elements it names and the reason in the trailer. Comments are read before and after the commit, so removing the comment does not hide the file. Test files are not looked at.

```text
4c1d2aa refactor: borrow: info: Says Ontology: none, but changes code that implements the ontology: src/borrow.ts (actionTypes.borrowItem). Reason given: rename a variable.
```

The claim can be right: look at the commit. Info does not change the exit code. To make it fail, use `--fail-on none`. **No line does not mean that the claim is right:** a change of behavior in a file without a comment is not found.

All other problems are errors. The JSON report has `problems[]` with `sha`, `subject`, `severity` and `message`, and `summary` with `commits`, `errors` and, when there is some, `info`.

## `oont check`

Runs the checks above, a comparison of exported files and [`oont questions`](#oont-questions) together, as a configuration file says. One command in CI is enough, and no check gets forgotten.

```sh
oont check                                  # reads oont.config.yaml in the current directory
oont check --commits origin/main..HEAD      # the commits too
```

### oont.config.yaml

```yaml
oontConfig: 1
ontology: [ontology]
code: [src]
tests: [test]
results: [reports/junit.xml]
strict: true
exports:
  - { kind: tools, ontology: ontology/room.oont.yaml, file: agent/tools.json, actions: [reserveRoom, cancelBooking] }
commits: { ontology: ontology/room.oont.yaml, since: 3a91ff4 }
```

| Field | Required | Meaning |
| --- | --- | --- |
| `oontConfig` | Yes | The version of this file: `1`. |
| `ontology` | Yes | Files and directories, as for `oont validate`. |
| `code`, `tests`, `results` | No | As `--code`, `--test` and `--results` of [`oont trace`](#oont-trace) and [`oont coverage`](#oont-coverage). `tests` needs `code`. |
| `strict` | No | Warnings fail the checks too. Default: `false`. |
| `exports` | No | Files that [`oont export`](#oont-export) wrote and that must be up to date: `kind` (`tools`, `summary`, `turtle`, `states` or `cases`), the `ontology` file, the `file`, `actions` as for `--actions`, and `type` as for `--type` of `export states`. |
| `questions` | No | Files for [`oont questions`](#oont-questions): `[ontology/room.questions.yaml]`. |
| `commits` | No | For `--commits`: the `ontology` file and `since`, as for [`oont commits`](#oont-commits). Its own `code` names the paths whose changes need a trailer, when they are more than the `code` above: `[package.json, src]`. `failOn: [none]` is `--fail-on none`. |

- Paths start at the folder of the configuration file. `--config <file>` names another file. Folders above are not searched.
- An unknown field or a wrong value ends with exit code 2 before anything runs. Otherwise a typing mistake such as `result:` would silently turn a check off.
- The file has no place for commands. `oont check` does not run your tests: run them first, as in `npm test && oont check`.
- The other commands do not read this file.
- A JSON Schema is in [`packages/core/schemas/oont-config.schema.json`](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/packages/core/schemas/oont-config.schema.json).

### What runs

| Check | Runs when |
| --- | --- |
| `validate`, with the [examples](object-ontology-format.md#examples) | always |
| `trace` | the configuration has `code` |
| `coverage` | it has `code` or `results` |
| `exports`: exports again in memory and compares. It writes no files and ignores the kind of line ending. | it has `exports` |
| `questions` | it has `questions` |
| `commits` | you give `--commits <range>` |

All of them run, also when one fails. What did not run is listed with the reason, so that it does not look like a success.

```text
$ oont check
exports:
  error: agent/tools.json is out of date. Run: oont export tools ontology/room.oont.yaml --actions reserveRoom,cancelBooking -o agent/tools.json

validate  1 file checked: 0 errors, 0 warnings
trace     1 file checked against 14 code files: 0 errors, 0 warnings
coverage  1 file checked against 22 test results (22 passed, 0 failed, 0 skipped): 0 errors, 0 warnings
exports   1 exported file compared: 1 problem
questions not run (no questions in the configuration)
commits   not run (no --commits <range>)
3 of 4 checks passed; failed: exports; not run: questions, commits
```

The exit code is 2 when a check could not run, such as when a file in `results` is missing, else 1 when a check found problems (with `strict`, warnings count; an outdated export and a different answer always do), else 0. `--format json` writes the report of each command under `checks`, and a `summary` with the names of the checks in `passed`, `failed`, `couldNotRun` and `notRun`.

## `oont impact`

Lists what a change of the ontology reaches, so that you know where to look: the action types, their requirements, the code and the agent tools. It does not judge the change, and it does not say whether a condition became stricter.

```sh
oont impact old.oont.yaml new.oont.yaml
oont impact origin/main..HEAD --ontology ontology/app.oont.yaml --code src
```

| Option | Default | Meaning |
| --- | --- | --- |
| `<old-file> <new-file>` | | The two versions, as files. |
| `<base>..<head>` | | The two versions, in Git. It compares `<head>` with the commit where it left `<base>`, so that what others did in `<base>` since then does not show up. When the file did not exist there, everything is added. |
| `--ontology <file>` | (required with a range) | The ontology file in the repository. |
| `--code <path>` | | Where to look for `Ontology:` comments, as for [`oont trace`](#which-comments-count). It reads the files as they are now. Repeat it for several. |
| `--fail-on <kind>` | | Exit with code 1 when `breaking` (one of the [marks](#breaking-changes) `breaks data` or `breaks tools`), `tools` (a tool definition changed, even if only its order), `untraced` (no comment names an affected action type; needs `--code`) or `requirements` (an entry of the registry changed or is gone) applies. Repeat it for several. |
| `--format text\|json` | `text` | Output format. |

Impact alone never fails: without `--fail-on`, the exit code is 0. When one of the versions has errors, the exit code is 2; run `oont validate` on it first.

```text
$ oont impact old.oont.yaml new.oont.yaml --code src
Changed (2)
  objectTypes.Room            properties.status.enum: added closed
  actionTypes.cancelBooking   validations.notStarted.description changed [behavior]

Affected action types (3)
  reserveRoom     expression (expression uses Room.status)
  cancelBooking   direct (changed itself)
  suspendRoom     direct (sets Room.status)

Requirements (6)
  REQ-001, REQ-002, REQ-003, REQ-004, REQ-007, REQ-008

Code (3)
  actionTypes.cancelBooking   src/booking/cancel.ts:8; tests: src/booking/cancel.test.ts:3
  actionTypes.reserveRoom     src/booking/reserve.ts:12; tests: src/booking/reserve.test.ts:3
  actionTypes.suspendRoom     (no comment names it)

Agent tools (1)
  cancelBooking   description changed

0 problems.
```

- **Changed** has every difference except `x-` fields, comments and layout. Another order is not a change, except for rules and for the values in a list property, whose order can matter. A validation is named by its `id`, or else by its number.
- **Affected action types** say how certain the link is:

  | Certainty | Meaning |
  | --- | --- |
  | direct | The action changed itself, takes, creates, changes or deletes the object, sets the property, names it in `allowedFrom`, makes or removes the link, or names the requirement. |
  | indirect | The same, through an interface. |
  | expression | An expression of a validation uses the property or the link. Needs [`exprLanguage: cel`](object-ontology-format.md#expressions). |
  | text match | The file has no `exprLanguage`, and an expression has the same word, such as `.status`. It can belong to another object type. |

- **Renamed elements** are one change when the new version says [`renamedFrom`](object-ontology-format.md#renaming). `looks renamed; write renamedFrom: Room` means that one element went and another one with the same content came: check whether it is the same thing.
- **Agent tools** compares each tool that `oont export tools` writes, but not the name of the ontology at the top of that file. `order only` means that a tool says the same in another order: an exported file is still out of date. `removed (callers)` means that the action is there, but agents may no longer call it.

### Breaking changes

```text
$ oont impact old.oont.yaml new.oont.yaml --fail-on breaking
Changed (2)
  objectTypes.MeetingRoom   renamed from Room [breaks data]
  actionTypes.reserveRoom   parameters.purpose.required: false → true [breaks tools]

Affected action types (2)
  reserveRoom   direct (changed itself; takes MeetingRoom)
  suspendRoom   direct (modifies MeetingRoom; takes MeetingRoom)

Requirements (5)
  REQ-001, REQ-002, REQ-003, REQ-007, REQ-008

Agent tools (2)
  reserveRoom   description, inputSchema changed [breaks tools]
  suspendRoom   description, inputSchema changed

2 breaking changes (1 data, 1 tools).

1 problem: 2 breaking changes (1 data, 1 tools) (--fail-on breaking).
```

| Mark | Meaning | Changes |
| --- | --- | --- |
| `breaks data` | Existing objects or links may no longer fit. | An object type, link type or property is gone or renamed; another `type`; an `enum` that is new or lost a value; a property that became required, or a new required one; another `primaryKey`; `cardinality` from `many` to `one`; another object type at the end of a link. |
| `breaks tools` | An agent that calls the tool by its old definition may fail. | The tool is gone or renamed; an input is gone, renamed, has another type or takes another object type; an input that became required, or a new required one; an `enum` of an input that is new or lost a value. |
| `behavior` | Nothing breaks, but the action does something else. | The conditions, rules, side effects, approval, trigger or allowed states of an action. |

The marks compare the definitions only. `oont` does not see your data, so `breaks data` means "check whether a migration is needed". It does not mark a change of `unit`, of an interface or of the name of a link end, although they can matter. `behavior` does not count as breaking, and it does not say whether a condition became stricter. A changed `namespace` gets a line of its own, because every IRI in the Turtle export changes.

### The JSON report

The JSON report has the same content: `old`, `new`, `changed`, `affected` (with `via`, what it was reached by), `requirements`, `code` and `untraced` (only with `--code`), `tools`, `toolListReordered`, `breaking` (the number of elements that break data, and of tools that break) and `problems` (what `--fail-on` found). `old` is `null` when the file is new. Each entry of `changed` has `breaks` (`data`, `tools`) and `behavior`, and `renamedFrom` or `looksRenamedFrom` when they apply.

Each entry of `affected` has a `fingerprint` of the action type in both versions, such as `{ "old": "1:74ff8a38b9aa", "new": "1:1545fde04408" }` (`null` where the action type does not exist). Two equal fingerprints mean that nothing a person would confirm has changed:

- **In the fingerprint**: everything written in the action type, descriptions and examples included; the `type`, `enum`, `required` and `unit` of the properties that its rules set, its expressions read and its `allowedFrom` names; both ends of the links they use (object type, name and cardinality).
- **Not in it**: the name of the action type, `displayName`, `requirements`, `renamedFrom`, `x-` fields, properties that the action does not use, the descriptions of types and properties, the order of parameters, validations and `enum` values, spaces and comments in expressions, and the data under `objects`, also when an example uses it.

The number before the colon changes when `oont` makes fingerprints in another way; do not compare across it. Without `exprLanguage: cel`, the properties that expressions read are not known and not included, and expressions are compared as written, spaces included. Renaming something that the action names, such as an object type or an action in `reversedBy`, changes the fingerprint. A fingerprint tells that something changed, not whether it is right.

In CI, check out with `fetch-depth: 0`:

```sh
oont impact origin/main..HEAD --ontology ontology/app.oont.yaml --code src >> "$GITHUB_STEP_SUMMARY"
```

## `oont questions`

```text
oont questions <questions-file>... [--format text|json]
```

Asks the same questions after every change of the ontology, and compares with the answers that a person confirmed. Questions such as "which actions can change an amount of money?" or "what can an agent do that cannot be undone?" are easy to answer once. Later, a new action can change the answer without anybody noticing.

```yaml
# ontology/room.questions.yaml
ontologyQuestions: 1
ontology: room.oont.yaml
questions:
  agentCannotUndo:
    ask: Which actions can an agent run without approval, although they cannot be undone?
    find: actionTypes
    where: { reversible: false, callers: agent }
    without: [approval]
    expect: [cancelBooking]
  changesInUse:
    ask: Which actions can still change a booking that is in use?
    find: actionTypes
    where: { modifies: Booking, allowedFrom: { Booking.status: [inUse] } }
    expect: []
```

```text
$ oont questions ontology/room.questions.yaml
agentCannotUndo: Which actions can an agent run without approval, although they cannot be undone?
  new       checkIn
  After a person has checked them, write:
    expect: [cancelBooking, checkIn]

2 questions: 1 unchanged, 1 different
```

It does not say whether an answer is right, only whether it is the one that somebody confirmed.

### The file

One file asks about one ontology. A name such as `<project>.questions.yaml` is a good one. A JSON Schema is in [`packages/core/schemas/ontology-questions.schema.json`](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/packages/core/schemas/ontology-questions.schema.json).

| Field | Required | Meaning |
| --- | --- | --- |
| `ontologyQuestions` | Yes | The version of this file: `1`. |
| `ontology` | Yes | The ontology file, from the folder of this file. |
| `questions` | Yes | A name for each question, and under it the fields below. |
| `ask` | Yes | The question for people. The tool does not read it. |
| `find` | Yes | `actionTypes` or `properties`. |
| `where`, `without` | One of them | The conditions, and what the element does not say. |
| `expect` or `reviewed` | No | The confirmed answer. A question without one fails, and shows the answer to check. |

What you can write:

| `find` | In `where` | In `without` |
| --- | --- | --- |
| `actionTypes` | `sets` (`property: Booking.price`, `unit: JPY`, or both for the same property), `creates`, `modifies`, `deletes` (types), `allowedFrom` (`Booking.status: [reserved]`), `callers`, `reversible`, `approval` (who: `requester`, `reviewer`), `trigger` (`event`, `schedule`), `requirements` (of the action or its validations) | `approval`, `allowedFrom`, `reversible`, `trigger` |
| `properties` | `objectType`, `type`, `unit` | `unit`, `enum`, `description` |

- All conditions must fit. In a list, one value is enough. There is no "not" and no expression: write two questions instead.
- An action without `callers` counts as `user` and `agent`. An action without `reversible` is neither `true` nor `false`.
- **An action without `allowedFrom` counts as possible** when it changes or deletes an object of that type, and the output says `(no allowedFrom)`. Otherwise a forgotten `allowedFrom` would look like "not possible".
- For action types, a type also fits its interfaces, the types that implement it, and other interfaces of those types, because one object can be all of them and a rule on any of them changes it. The same holds for the `unit` of a property. When the rule names an `objectRef` input or an object created with `as`, only the type of that object counts. If that type and the type in the rule do not fit each other, both count. For `find: properties`, `objectType` is only the type where the property is written.
- Ask for a `unit` rather than for a `property` where you can. A question about `Claim.amount` does not see the new property `Claim.approvedAmount`.

### The confirmed answer

- `expect: [cancelBooking]` compares names only. Write `[]` when there should be none.
- `reviewed` also compares a [fingerprint](#the-json-report) of the content of each action, so that it notices a changed condition or calculation. Use it for the few questions where a person read the content, such as those about money:

  ```yaml
  reviewed:
    pay: { fingerprint: "1:643546cae0da", on: 2026-12-02 }
  ```

  `on` is the day of the check. It is optional and not compared. Properties have no fingerprint, so they use `expect`.

| Output | Meaning |
| --- | --- |
| `new` | It fits now, and nobody confirmed it. |
| `gone` | It was confirmed and does not fit any more. It may have another name or unit now. |
| `changed` | The same name with another fingerprint. |
| `cannot ask` | The ontology has no such type, property, state, unit or requirement. This never counts as "none found". |
| `no answer yet` | There is no `expect` and no `reviewed`. |

When the ontology has fields that `oont` does not know, such as `unt` instead of `unit`, the output starts with a note that the answers may miss something. The note alone does not fail; run `oont validate --strict` on the same ontology too.

All of the results in the table fail with exit code 1. The output has the lines to write once a person has looked. `oont` never writes them itself, and there is no option to accept everything, because that makes it easy to pass without reading. **An agent should show the difference to you and not change `expect` or `reviewed` on its own.** The tool cannot prevent it, so decide who looks at changes of this file in pull requests.

### What it does not find

- Questions that you did not write, and what the ontology does not say: an amount without a `unit`, or a change that is only in a `description` and not in `set`.
- Actions that only create or delete links. No condition asks for link types.
- An answer that was wrong when it was confirmed.
- Whether the code does what the ontology says. [Examples](object-ontology-format.md#examples) and tests are for that.

### JSON output of the questions

With `--format json`, `files` has one entry per file: `path`, `ontology`, `warnings` (lines about unknown fields) and `questions`, or `errors` when the ontology has errors. `summary` counts the questions. Each question has:

| Field | Meaning |
| --- | --- |
| `name`, `ask`, `find` | From the file. |
| `status` | `same`, `different`, `noAnswer` or `cannotAsk`. |
| `confirmedAs` | `expect`, `reviewed`, or not there. |
| `answer` | All names that fit now, sorted. |
| `new`, `gone`, `changed` | The differences. |
| `problems` | Why it cannot be asked. |

`oont impact` compares two versions and shows everything that a change reaches. `oont questions` looks at one version, needs no Git history, and shows only what differs from the confirmed answers. [`oont check`](#oont-check) runs it when `oont.config.yaml` has `questions`. List the same ontology under `ontology` there: `strict` finds unknown fields only in those files.

## `oont review-context`

Writes the material for reviewing a change against the ontology (the AI review of ontology-driven development). It is deterministic Markdown from the local `git`; `oont` does not call an LLM. An agent, or a person, reviews the change against it.

```sh
oont review-context origin/main..HEAD --ontology ontology/app.oont.yaml --code src -o review-context.md
```

| Option | Default | Meaning |
| --- | --- | --- |
| `<base>..<head>` | (required) | The change to review. Both ends are required; `...` is not accepted. Merge commits are left out of the commit list. |
| `--ontology <file>` | (required) | The ontology file in the repository. |
| `--code <path>` | every file except the ontology | Limit the code diff to these files or directories. Repeat it for several. |
| `--since <commit>` | | Leave commits before this one out of the commit list. |
| `-o`, `--output <file>` | standard output | Write the Markdown to a file. |

Paths are relative to the current directory, which must be inside the Git repository.

The Markdown has these sections:

1. **Commits**: each commit with its subject and its `Ontology:` and `Requirements:` trailers (`(missing)` when there is none).
2. **Ontology elements named in the commits**: each element as written in the ontology at `<head>`, comments and `x-` fields included.
3. **Requirements**: the IDs from the trailers and from the named elements, with their titles.
4. **Commits that claim no behavior change**: the `Ontology: none` commits.
5. **Impact of the ontology change**: what [`oont impact`](#oont-impact) says about the same range, without the places in the code. When a version has errors, the reason is here instead, and the other sections are written as usual.
6. **Ontology diff** and **Code diff**.

The last two sections and the impact compare the commit where the branch left `<base>` with `<head>`, so changes that others made in `<base>` later do not appear. Without such a commit, as in a shallow clone, the exit code is 2.

How to review with it is in the agent skill's [review guide](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/skills/ontology-driven-development/references/ai-review.md).

## `oont export`

```sh
oont export summary room-booking.oont.yaml            # to standard output
oont export tools room-booking.oont.yaml -o tools.json
```

- The kind is `tools`, `summary`, `turtle`, [`states`](#oont-export-states) or [`cases`](#oont-export-cases), and exactly one file follows it.
- With `export tools`, `--actions reserveRoom,cancelBooking` writes only those action types, in the order of the ontology. A name that is not an action type, or an action type whose [`callers`](object-ontology-format.md#callers) do not include `agent`, is a usage error (exit code 2), and nothing is written. Use it to give each agent only the tools it needs.
- Without `-o`, the output goes to standard output. With `-o <out>`, it is written to that file (relative to the current directory), replacing any existing file.
- The output of `tools`, `summary`, `turtle` and `states` is identical to the extension's export of the same name. For example, `oont export tools` on the delivery sample in `examples/claude-code/object-ontology-mcp/delivery/` reproduces the shipped `delivery-ops.tools.json` byte for byte.
- Diagnostics are printed to standard error. **If the file has errors, nothing is written** and the exit code is 1. Warnings alone do not stop the export.

```text
$ oont export summary room-booking.oont.yaml
room-booking.oont.yaml:87:20: error: Requirement "REQ-04" is not defined in requirements. [requirement-undefined]
room-booking.oont.yaml:11:3: warning: Requirement "REQ-005" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:12:3: warning: Requirement "REQ-006" is not referenced by any element. [requirement-unreferenced]
```

A file that is neither named `*.oont.yaml|yml|json` nor starts with the key `objectOntology` is rejected before it is validated, with exit code 2 (the same rule as `validate`):

```text
$ oont export summary notes.yaml
oont: notes.yaml is not an Object Ontology file (expected *.oont.yaml|yml|json or a first key objectOntology).
```

A sample of the summary output is in [the ODD tutorial](../odd/tutorial-requirements-to-ontology.md#7-check-it-with-the-cli).

### `oont export states`

```sh
oont export states room-booking.oont.yaml                         # every property that allowedFrom names
oont export states room-booking.oont.yaml --type Booking.status   # only this one
```

Draws how the actions change the state of an object, from their [`allowedFrom`](object-ontology-format.md#allowed-states) and their rules. The output is [Mermaid](https://mermaid.js.org/) text. In a `mermaid` code block, GitHub shows it as a diagram:

```mermaid
stateDiagram-v2
  %% Booking.status
  [*] --> reserved: reserveRoom
  reserved --> cancelled: cancelBooking
  reserved --> inUse: checkIn
  reserved --> released: releaseNoShow
  %% No action leaves: inUse, cancelled, released
```

- An arrow from `[*]` is a creation, an arrow to `[*]` a deletion. An action that does not change the state is an arrow back to the same state.
- When a rule sets the state to a parameter (`status: $newStatus`), there is an arrow to each value of its `enum`.
- `%% Not drawn (no allowedFrom)` names the actions that change the state without saying from which one. The command does not guess that they run in every state. `%% Not drawn (sets no state)` names actions that create the object without a state. These notes are comments, so read them in the text.
- `%% No action leaves` names the states without an arrow to another one: end states, or something you forgot. When some actions are not drawn for lack of `allowedFrom`, it says `%% No drawn action leaves`: one of those may still leave the state.
- Two or more properties become frames in one diagram.
- When no `allowedFrom` names the property, nothing is written, also not with `-o`. A note goes to standard error, and the exit code is 0.

### `oont export cases`

```sh
oont export cases room-booking.oont.yaml -o test/cases.json
```

Writes the [examples](object-ontology-format.md#examples) of the action types as JSON, so that a test can run each of them against your implementation. The extension has no command for it.

```json
{
  "caseFormat": 1,
  "ontology": "Meeting Room Booking",
  "links": [],
  "cases": [
    {
      "title": "reserveRoom/capacity: One person more than seats",
      "action": "reserveRoom",
      "callers": ["user", "agent"],
      "now": "2026-11-19T15:00:00+09:00",
      "input": { "room": "R-A", "attendees": 5 },
      "given": { "Room": [{ "roomId": "R-A", "capacity": 4 }], "Booking": [] },
      "expect": { "outcome": "rejected", "rejectedBy": ["capacity"] }
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `links` | The links that are lists in the data, such as `Order.tags`. Compare those without their order. |
| `title` | A name for the test. For a rejection it has the validation's `id`, as `oont coverage` looks for it. With two or more, `reserveRoom/(capacity, overlap): ...`. |
| `callers` | Who may run the action, also when the file does not say. |
| `now`, `actor` | Only when the example has them. |
| `input`, `given` | With `exampleDefaults` and `objects` already filled in. `given` has all objects of every type. A link is written on one side only: the side with the `foreignKey`, else the side with `cardinality: one`, else `from`. With a `foreignKey`, that side has both the property and the name of the link (`"roomId": "R-A", "room": "R-A"`), and the adapter returns both. |
| `expect.after` | For `accepted`: all objects after the `rules`. A rejection must leave the data as in `given`. |
| `expect.ignore` | Properties with `generated: true` that the system makes, such as `Booking.bookingId`. Leave them out on both sides before you compare. |
| `expect.afterOmitted` | Why there is no `after`: the rules alone do not say what the data is afterwards. For example, a rule has a `description` with a condition, or a deleted object has links. |

- Side effects are not in the JSON. Test them yourself.
- Without any examples, `cases` is empty, and a note goes to standard error.
- With `--actions`, only the examples of those action types are written. A name that is not an action type is a usage error (exit code 2).
- The file repeats the data in every case, so it is long. Make it right before the tests rather than keeping it in the repository.

What you write yourself is an adapter: it loads `given`, calls your code and says what happened in the words of the ontology. A complete example with Node.js and SQLite is in [`examples/cases-nodejs`](https://github.com/yaggytter/vscode-ontology-driven-development/tree/main/examples/cases-nodejs). Do not give `expect` to the adapter: it could just return it.

These tests find where your code differs from the examples. They say nothing about cases that have no example.

## `oont slice`

```sh
oont slice booking.oont.yaml reserveRoom                    # what belongs to this action
oont slice booking.oont.yaml --requirement REQ-003          # what belongs to this requirement
oont slice booking.oont.yaml Room Booking --objects         # two types, with example objects
oont slice booking.oont.yaml --changed main..HEAD           # what a branch changed
oont slice booking.oont.yaml reserveRoom --format summary   # Markdown for an LLM's context
```

A large ontology is hard to read as a whole, for people and for agents. `oont slice` writes only what belongs to the elements you name, as an ontology of its own. In the ontology of this repository, the summary of one action is about a tenth of the whole summary. In a small file you save little.

```text
# Slice of booking.oont.yaml: objectTypes.Room. Do not edit; edit the source.
# Only in part: Member, Booking.
# Left out: the examples of suspendRoom.
```

**A slice is for reading.** The source stays the only place to edit, and `oont` never writes a slice back.

Name an object type, interface, link type or action type. When two elements have the same name, write `linkTypes.bookingRoom`. With several names you get everything that belongs to any of them.

| You name | You get as written |
| --- | --- |
| An action type | The action, the types of its parameters and rules, the links of its rules, and the links that its conditions read, with the types behind them. |
| An object type | The type, its links, and the actions that create, modify or delete it, with the types and links of their rules. |
| An interface | The interface and the types that implement it. |
| A link type | The link, the types at both ends, and the actions that create or delete it. |
| `--requirement <id>` | What belongs to each element that names the requirement, also in a validation. |
| `--changed <base>..<head>` | What belongs to each element that the Git range changed, read from the file at `<head>`. It compares as [`oont impact`](#oont-impact) does. What is gone, and changes elsewhere (requirement titles, example objects), are only named in the comment at the top. When no element changed, nothing is written and the exit code is 0. |

- **Other types are there in part.** They show who the other side is: the display name, the primary key, and the properties that a link or a condition in the slice needs. The comment at the top names them.
- Requirements and interfaces that the slice names are included. Descriptions, comments and `x-` fields of the elements stay. The description of the file and its own `x-` fields are left out. The comment at the top names link values that are not in the example objects.
- **Without `--objects`**, example objects and the `examples` of actions are left out, because the examples need the objects. With it, the objects of the types that are there as written are included, and the examples whose data is all there.
- Names in `reversedBy` of actions that are not in the slice are left out. The comment says so.
- With `exprLanguage: cel`, `oont` reads the conditions to find the links they use. In other files it looks for the names of link ends, such as `.room`, so **it can miss one**.
- When the source has no errors or warnings, neither has the slice. The output is YAML, also for a JSON file.

The exit code is 2, and nothing is written, when a name is unknown, no element names the requirement, the file has errors, or `-o` names the file itself. To see what a *change* reaches, use [`oont impact`](#oont-impact).

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | No errors. With `--strict`, no warnings either. |
| 1 | `validate`, `trace` and `coverage`: there are errors (with `--strict`, errors or warnings). `commits`: a commit has an error. `check`: a check found problems. `impact`: something named with `--fail-on` applies. `questions`: an answer differs, a question cannot be asked or has no answer yet, or the ontology has errors. `export`: the file has errors, so nothing was written. |
| 2 | The command could not run: a usage mistake (unknown command, option, format or export kind, missing arguments), a file that cannot be read or written, a file named on the command line that is not an Object Ontology, no Object Ontology files found in the given paths, (for `trace`, `coverage` and `questions`) a file that is not valid YAML or JSON, (for `questions`) an unknown or missing field in the file of questions, or (for `commits`, `impact`, `review-context` and `slice --changed`) no Git repository, a range or commit that Git cannot resolve, (for `impact`, `review-context` and `slice --changed`) a range that is not `<base>..<head>` or that has no common commit, (for `impact`) a version with errors, (for `slice`) a file with errors, an unknown name, or `-o` with the file itself, or (for `check`) no usable `oont.config.yaml`, or a check that could not run. |

For exit code 2, `oont` prints the reason and the usage text to standard error. When the output file cannot be written, it prints only the reason. `oont check` prints no usage text for a configuration that it cannot use, and says in its report which check could not run. An example:

```text
$ oont validate notes.yaml
oont: notes.yaml is not an Object Ontology file (expected *.oont.yaml|yml|json or a first key objectOntology).

Usage:
  oont validate <path>... [--format text|json] [--strict]
  ...
```

Other messages you may see with exit code 2:

```text
oont: Cannot read missing.oont.yaml: no such file or directory.
oont: No Object Ontology files (*.oont.yaml, *.oont.yml, *.oont.json) found in empty.
oont: Unknown format "xml". Use text or json.
oont: Unknown export "room-booking.oont.yaml". Use tools, summary, turtle, states or cases.
oont: Unknown command "frobnicate".
```

## Use it in CI

Run `oont validate` on the folders that hold your ontologies. A non-zero exit code fails the job. Add `--strict` when unreferenced requirements and other warnings should block a merge too.

A GitHub Actions job:

```yaml
name: Ontology
on: [push, pull_request]
jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 26
      # In your own CI, pin the version that you use locally: @yaggytter/object-ontology-cli@<version>
      - run: npm install -g @yaggytter/object-ontology-cli
      - name: Validate ontologies
        run: oont validate docs/ontology --strict
```

Replace `docs/ontology` with your own path. To run the other checks too, and to keep exported files up to date, write [`oont.config.yaml`](#oont-check) and use one command, after the tests. On pull requests, check out with `fetch-depth: 0` and give the range of the commits:

```sh
npm test
oont check --commits "$BASE_SHA..$HEAD_SHA"
```

For tools that read the results, use `--format json`. `validate`, `trace` and `coverage` have the numbers in `summary.errors` and `summary.warnings`; `oont check` has the names of the checks in `summary.failed` and `summary.couldNotRun`, and the report of each command under `checks`.

## Use it from an AI agent

The text format is easy for agents to read, and the exit code tells them whether the ontology is valid. A typical instruction in `CLAUDE.md` or a similar file:

```text
After editing any *.oont.yaml file, run `oont validate <file>` and fix every error before continuing.
```

When the ontology is large, let the agent read [a slice](#oont-slice) of the elements it works on first. To give an agent the ontology as context, or to serve its actions as tools, use `oont export summary` and `oont export tools`. See [Tutorial 6](../ai/tutorial-6-object-ontology-ai-agents.md) and [Tutorial 8](../ai/tutorial-8-claude-code-object-ontology.md).

## See also

- [Object Ontology Format Reference](object-ontology-format.md)
- [Tutorial: From Requirements to an Ontology](../odd/tutorial-requirements-to-ontology.md)
- [Troubleshooting](troubleshooting.md#cli-oont)
