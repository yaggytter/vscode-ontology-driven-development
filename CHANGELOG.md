# Changelog

All notable changes to Ontology-Driven Development (formerly the Ontology Viewer extension) are documented in this file.

[日本語](CHANGELOG.ja.md)

## [0.11.0] — Conditions you can check, changes you can follow

This is a large update. Until now an ontology said in words when an action is refused, and people had to notice when a change of it reached something else. Now the tools check the conditions, show what a change reaches, and keep a large ontology readable. An existing ontology keeps working: all new fields are optional.

### What got better

| Before | Now |
| --- | --- |
| Conditions were text that no tool read. A `<` in place of `<=` went unnoticed. | Write them in [CEL](docs/en/reference/object-ontology-format.md#expressions), and add [examples](docs/en/reference/object-ontology-format.md#examples) that are accepted or rejected. The tools run the examples through the conditions, and [`oont export cases`](docs/en/reference/cli.md#oont-export-cases) gives them to the tests of your code. |
| You searched by hand for what a change of the ontology affects. | [`oont impact`](docs/en/reference/cli.md#oont-impact) lists the actions, requirements, code and agent tools it reaches, and marks what breaks data or tools. |
| Nobody noticed when a new action could suddenly do something that a person had ruled out. | [`oont questions`](docs/en/reference/cli.md#oont-questions) asks the same questions after every change and fails when the answer is not the one a person confirmed. |
| Every action was offered to AI agents as a tool, and an agent could fill in anybody's name. | Say [who may call an action](docs/en/reference/object-ontology-format.md#action-types), what cannot be undone, what needs approval, and which parameter is the person who acts. The tool definitions carry it; your server enforces it. |
| Which operations are possible in which state was hidden in the conditions. | Write [`allowedFrom`](docs/en/reference/object-ontology-format.md#allowed-states), and get a state diagram with [`oont export states`](docs/en/reference/cli.md#oont-export-states). |
| A large ontology was one crowded diagram. | It opens as a map of its areas, and you can draw only what belongs to one action or type. [`oont slice`](docs/en/reference/cli.md#oont-slice) does the same for text. |
| CI needed one step for each check. | [`oont check`](docs/en/reference/cli.md#oont-check) runs all of them with one command. |
| An error message was all you had. | Every Object Ontology diagnostic has a code and [an explanation with an example](docs/en/reference/diagnostics.md). |

New here? The tutorial [From Requirements to an Ontology](docs/en/odd/tutorial-requirements-to-ontology.md) walks through these with one example.

### Before you upgrade

- **Update every place that runs `oont` before you use a new field.** Version 0.10.2 and older warn about fields they do not know, which fails with `--strict`, and ignore what the fields say.
- **Re-export needed: the output of all three `oont export` commands has changed.** If you keep exported files in your repository and compare them in CI with `git diff --exit-code`, CI fails after you upgrade. Run `oont export` again and commit the result. Your ontology does not need to change.
  - **Tool definitions and summary** now say what a property is set to (`setting status` → `setting status = cancelled`), and which parameters a link rule connects (`(Booking $bookingId → Member $organizer)`). `$name` is the value of that parameter. The Actions panel shows the values too.
  - **Summary** shows each validation's expression on an `expr:` line. Tool definitions keep the plain-language description only.
  - **Turtle** adds expressions (`oont:expr`), `set` values (`oont:assignment`) and triggers (`oont:trigger`), and a node for every validation, not only for those with requirements. Existing triples are unchanged.
- **The CLI and the core library now need Node.js 22.12 or later** (`engines.node` was `>=22` for the CLI). The CEL library is an ES module, which older versions cannot load with `require()`. The extension is not affected.

### What you can write in an ontology

- **Expressions can be checked.** Write `exprLanguage: cel` at the top level, and `oont validate` and the Problems panel check every `expr` of the validations as [CEL](docs/en/reference/object-ontology-format.md#expressions): the syntax, the names of parameters, properties and links, the types, and the values of an `enum`. Four functions for dates and distances are added (`date`, `dateIn`, `daysBetween`, `abs`). Common mistakes, such as `=`, `and`, `=>` or `== null`, get a message that says what to write. Files without it work as before.
- **Expressions can ask whether an optional input was passed**: `!has(params.reason) || reason.size() > 0`. `params` has the inputs of the call. In an action with a parameter named `params`, the name keeps its meaning, and a warning (`expr-reserved-name`) says so.
- **Action types can have examples that are accepted or rejected.** Write `examples` with a `name`, the `input` and what to `expect`: `accepted`, or `{ rejectedBy: [capacity] }` with the `id` of the validation. `exampleDefaults` has what they share, and `given` changes the example objects for one case. The tools check names, types, missing inputs and objects that are not there, and in files with `exprLanguage: cel` they run each example through the expressions: a `<` where `<=` was meant is now an error, `example-mismatch`. The summary, Turtle and the Actions panel show the examples; the agent tools do not. See [Examples](docs/en/reference/object-ontology-format.md#examples).
- **A validation can have a short name.** Write `id: capacity`, and tests and tools can point to it as `reserveRoom/capacity`. `oont coverage` then looks for that name instead of the requirement IDs, so it notices when only one of two validations of the same requirement has a test. Adding an `id` gives a warning until the test has the new name. The summary, Turtle and the Actions panel show it. **Update the CLI first:** 0.10.2 and earlier warn about the unknown field, which fails with `--strict`.
- **Action types can say in which states they can run.** Write `allowedFrom: { booking: { status: [reserved] } }`, and everyone can see which actions are still possible after an approval, without reading expressions. It declares what the validations enforce and rejects nothing itself. The summary, the agent tools, the Actions panel and Turtle show it, and `oont impact` marks a change of it as `behavior`. A warning tells when it disagrees with the CEL expressions or with an accepted example (`allowed-from-mismatch`), and an info when nothing leads to a state (`allowed-from-unreachable`). Version 0.10.2 and older warn that they do not know the field. See [Allowed states](docs/en/reference/object-ontology-format.md#allowed-states).
- **A parameter can be the person who acts.** Write `from: actor` on it, and `oont export tools` no longer offers it to the agent as an input. The description of the tool, the summary, Turtle and the Actions panel say that the server fills it. [Your server](docs/en/reference/object-ontology-format.md#the-person-who-acts) must fill it and refuse a call that passes it: only that stops an agent from acting in somebody else's name. In the meeting room sample, `cancelBooking` and `suspendRoom` use it. **Update every tool that exports first:** 0.10.2 and earlier only warn about the unknown field and keep the parameter as an input.
- **Say who may call an action with `callers`.** An action type takes an optional list of `user`, `agent` and `system`. Only action types that list `agent` are exported as agent tools; without `callers`, users and agents may call the action, as before. The summary, the Actions panel and Turtle (`oont:callers`) show it. Files without `callers` export exactly what they did.
- **Mark the actions that cannot be undone, and those that need approval.** Action types take `reversible`, `reversedBy` (the actions that undo it) and `approval` (`by: requester` when the person who asked confirms, `by: reviewer` when someone else approves, and a `description`). The agent tools, the summary, the Actions panel and Turtle show them. Tools of actions that state `reversible` or `approval` also get MCP's `annotations.destructiveHint`, set from the rules. Files without these fields export exactly what they did.
- **Rules can name the object they create, and a property can say that the system makes its value.** Write `as: newBooking` on a `createObject` rule and use `newBooking` in later rules. Write `generated: true` on a property such as an ID the system assigns. Both appear in the summary, in Turtle and in the panels, and `as` also in the tool definitions. `from: bookingId`, with the parameter that was set as the key, still works. Version 0.10.2 and older warn that they do not know the two fields.

### Checks and diagnostics

- **New checks: rules and example objects.** `oont validate` and the Problems panel now tell when a rule links or changes an object of the wrong type, does not say which object it changes, creates an object without its key or a required value, or when a foreign key has another type than the key it holds. They also compare the values in `set` and in the example objects with the type and the `enum` of their property, and look for examples without a required value, linked to an example that does not exist, or with two objects where the link allows one. All of them are info for now, so no check starts to fail. **The next version will make them errors or warnings,** except `set-parameter-open`, which stays info. An error also blocks exports.
- **New info about what is not used.** The tools now tell about `enum` values that no action and no example has, action types without `rules`, validations without an `expr`, and requirement `source` files that do not exist. `oont trace` tells about `Ontology:` comments after code on the same line, which it has always ignored. These stay info.
- **Info, a severity below warnings.** It is for things worth knowing that need no fix. It never fails `oont validate`, not even with `--strict`; the Problems panel shows it as information. The summary counts it only when there is some, so the output of files without info does not change.
- **Every Object Ontology diagnostic has a code, and a page explains each one.** `oont validate` now ends every line with `[code]`, such as `[field-unknown]`, and `--format json` always has `code`. Messages, severities and exit codes do not change. If your CI compares the text output word for word, update what it compares with. In the Problems panel, select a code to open [Diagnostics](docs/en/reference/diagnostics.md) at its explanation, with an example and how to fix it.
- **Diagnostics for example objects point to the key or the value,** not to the whole object. Only a missing value still points to the object.
- **`namespace-ambiguous` (info)**: `namespace` is left out and `name` has characters outside ASCII. The default namespace keeps only ASCII letters and digits, so ontologies named 会議室予約 and 人事 both got `urn:object-ontology:ontology#`. Write `namespace` to keep them apart. How the default is made does not change.
- **`namespace-shared` (info)**: `oont validate` tells you when two or more of the files it checks have the same namespace, with the names of the others.

### The `oont` command

- **`oont check` runs all checks with one command.** Write what to check in [`oont.config.yaml`](docs/en/reference/cli.md#oont-check): `validate`, `trace`, `coverage`, exported files that must be up to date, and with `--commits` the commits. All of them run even when one fails, and it says what did not run. The file has no place for commands, and an unknown field is an error.
- **`oont questions` asks the same questions after every change.** Write a question such as "which actions can change an amount of money?" and the answer that a person confirmed into a file. When an action is new, gone or, with a fingerprint, has other content, the command fails until somebody has looked. A misspelled name fails too, and never looks like "none found". `oont check` runs it with `questions: [<file>]` in `oont.config.yaml`. The skill has a template and tells agents not to change a confirmed answer on their own; the tutorial has a new step. See [`oont questions`](docs/en/reference/cli.md#oont-questions).
- **`oont impact` lists what a change of the ontology reaches**: the action types and why, their requirements, the places in the code that name them, and the changed agent tools. It compares two files, or a Git range: `oont impact origin/main..HEAD --ontology <file> --code src`. In files with `exprLanguage: cel` it follows the expressions by type, not by word. Impact does not change the exit code; `--fail-on tools`, `untraced` or `requirements` does. See [`oont impact`](docs/en/reference/cli.md#oont-impact).
- **`oont impact` marks breaking changes and follows renamed elements.** `breaks data` means that existing objects may no longer fit, `breaks tools` that an agent with the old tool definition may fail, and `behavior` that an action does something else. `--fail-on breaking` exits with code 1 for the first two. When you rename something, write the earlier name as [`renamedFrom`](docs/en/reference/object-ontology-format.md#renaming), and it shows as one change. The Inspector, the Actions panel and Turtle show it. Version 0.10.2 and older warn that they do not know the field. See [Breaking changes](docs/en/reference/cli.md#breaking-changes).
- **The JSON of `oont impact` has a fingerprint of each affected action type**, before and after. It stays the same while nothing changes that a person would confirm: the action itself, and the properties and links that its rules and expressions use. See [the JSON report](docs/en/reference/cli.md#the-json-report).
- **Run the examples against your implementation.** `oont export cases` writes every example as JSON: the data before, the input, the person who acts, the time, and what to expect, with all data after the rules. You write an adapter that calls your code; [`examples/cases-nodejs`](examples/cases-nodejs/) has a complete one, and the agent skill a template. What the rules alone do not decide is not compared, and the JSON says why.
- **`oont coverage` can read the results of your tests.** With `--results reports/junit.xml` (JUnit XML), a validation needs a test that passed, not only a name in a test file, and so does every example. `oont` does not run the tests. `oont trace` and `oont coverage` also take `--test <path>` for tests whose file names do not look like tests.
- **`oont coverage` says what it did not check.** It always reports how many action types have validations but no test file that names them (the last line of the text output, `summary.uncheckedActionTypes` in the JSON). This is not a warning and does not change the exit code.
- **`oont export states` draws a state diagram.** From `allowedFrom` and the rules it writes Mermaid text, which GitHub shows as a diagram: who creates an object, which action leads from which state to which, and which states no action leaves. Actions that change the state without `allowedFrom` are named, not guessed. The extension has the same export, and `oont check` can keep the file up to date (`kind: states`). See [`oont export states`](docs/en/reference/cli.md#oont-export-states).
- **`oont slice` writes only the part of an ontology that belongs to some elements**, or to a requirement: `oont slice app.oont.yaml reserveRoom --format summary`. With `--changed main..HEAD` it starts from what a branch changed. It is for reading a large ontology, also for agents. See [`oont slice`](docs/en/reference/cli.md#oont-slice).
- **`oont export tools --actions a,b`** writes only the named action types, so that each agent gets just the tools it needs. A name that does not exist, or that agents may not call, is an error with exit code 2.
- **`oont review-context` has a section on impact.** It lists what `oont impact` says about the same range: the changed elements with their breaking marks, the affected action types, requirements and agent tools. A reviewer sees affected actions that no commit names, and the review guide of the skill asks about them.
- **`oont review-context` compares from where the branch started.** Changes that others made in `<base>` after that used to show up as reversed diffs. When the two ends have no common commit, as in a shallow clone, it now stops with exit code 2.
- **`oont commits` looks at commits that claim `Ontology: none`.** When such a commit changes a file with an `Ontology:` comment, an info line names the file, the elements and the reason given. It does not change the exit code; `--fail-on none`, or `failOn: [none]` under `commits` in `oont.config.yaml`, makes it an error. The JSON report now has `severity` for each problem.
- **`oont <command> --help` works.** Every subcommand now prints the usage on standard output and exits with code 0, without running. Before, only `oont --help` did, and `oont validate --help` was a usage error.
- **`oont` is fast on large files with many diagnostics.** A file with 3,000 action types and as many info lines took 93 seconds, and now takes about 2.

### The VS Code extension

- **A large Object Ontology opens as a map of its areas.** With more than 30 object types (`preview.areaMapThreshold`), the Schema view starts with a box for each group of types that the same actions touch. Open a box, then an action or a type, and **Back** returns. The groups are found automatically; nothing is written to the file.
- **The Schema view can draw only what belongs to an element.** Press **Show only what belongs to it** for an action, a type or a link of an Object Ontology. The range is that of `oont slice`. A type that is there only to say who the other side is has a dotted border, few properties, and cannot be edited. An action also gets a page in plain words in the Inspector. **Back**, Backspace or Alt+Left undoes a step, **Show all** draws everything.
- **SPARQL example 10: which actions set a property to a value.** For example, it answers which action cancels a booking.
- **The extension no longer exports an ontology that has errors**, as `oont export` never did. It used to warn and export anyway, without the parts it could not read, so a mistyped rule could go missing from the agent tools unnoticed. Now it opens nothing and points to the Problems panel. Warnings alone do not stop an export.

### Samples, skill and documentation

- **Three samples, the skill and the ODD tutorial write their expressions in CEL.** The cafe, plant maintenance and meeting room samples, the starter and the cheatsheet of the skill, and the ODD tutorial now say `exprLanguage: cel`. Their old expressions, such as `none(room.bookings, b => ...)` and `minutesBetween(...)`, belonged to no language that a tool could check. The conditions mean the same as before. A file you made from a sample does not change.
- **All Object Ontology samples write their expressions in CEL**, now also Delivery Operations and Support Desk. The MCP server of [tutorial 8](docs/en/ai/tutorial-8-claude-code-object-ontology.md) evaluates them, so a changed condition takes effect without new code. A condition without an expression needs a function, and one with neither is refused. The 30 days for a refund are now calendar days in Japan, no longer 24-hour periods.
- **The Meeting Room Booking sample has examples** of what each action accepts and refuses, and names for its conditions. The tutorial [From Requirements to an Ontology](docs/en/odd/tutorial-requirements-to-ontology.md) shows how to write them, and the ODD skill asks for them.
- The Meeting Room Booking sample and the starter of the skill say in which states each action can run (`allowedFrom`), and the [tutorial](docs/en/odd/tutorial-requirements-to-ontology.md) has a chapter about it.
- **The meeting room sample** now has `callers: [system]` on `releaseNoShow`, which the system runs, so it is no longer offered to agents as a tool. Its actions state whether they can be undone, and `suspendRoom` needs another admin's approval (REQ-008 in the sample).
- **The Claude Code example fills in the person who acts.** Its MCP server fills parameters with `from: actor`, rejects a call that passes one, and logs who acted. It takes the person from the environment variable `ACTOR_ID`, which is not authentication.
- **Skill: keep the answers to open questions.** The agent skill used to say only to delete an answered question. It now records the decision and its reason: in the ontology's `requirements:` registry as `Q-…` when it shaped an element, as a `REQ-…` when it became a rejection condition, and in the requirements list's new "Decisions" section. The format and the tools are unchanged.
- **The documentation matches this version.** The README, the guides, all tutorials, the references, the skill and the public guide were checked against the tools: steps that no longer worked are fixed, `oont check`, state diagrams and the area map are explained where you look for them, and the screenshots are new.

### Fixes

- **Fix: "Convert to Turtle for Editing..." refuses what Turtle cannot express**, such as a named graph in TriG or JSON-LD or a rule in Notation3, and says why. Before, it opened a document that did not parse.
- **Fix: names typed in the diagram keep their capitals.** `wateringFrequency` becomes `wateringFrequency`, not `wateringfrequency`. A property that starts with an abbreviation stays readable: `URLValue` becomes `urlValue`.
- **Fix: the reasons for a refused edit are in Japanese when VS Code is.** They were always in English, for Turtle and for Object Ontology.
- **Fix: the banner about a syntax error says what the diagram shows:** only what could be read, not the last valid diagram.
- **Fix: a dashed border no longer marks editable nodes in the Triples view.** It means "inferred" in the Schema view.
- **Fix: the Actions panel no longer says that AI agents may call every action.** Those whose `callers` leave agents out are not tools.
- **Fix: links between objects of one type.** With a `foreignKey` and `cardinality: one` only at the `to` end, such as an employee's manager, the example objects were linked the wrong way round in Turtle, SPARQL and the diagram.
- **Fix: the example MCP server handles objects that the system names.** It makes the key when a `createObject` rule does not set one, and later rules can use the name in `as`. Before, the object got the key `undefined`.
- **Fix: the JSON Schema refuses a `trigger` with an empty `description`,** as `oont validate` does.
- **Fix: absolute paths and empty fields.** `oont commits`, `oont review-context` and `oont impact` take an absolute path for `--ontology` and `--code`. The JSON Schema accepts `trigger:`, `callers:`, `reversible:`, `reversedBy:` and `approval:` without a value, as `oont validate` does.
- **Docs**: the format reference explained `cardinality` the wrong way round. It is how many objects of the *other* side one object of this side links to, as the tools have always read it. Nothing in the tools changes.

## [0.10.2] — Cards that keep their distance

Core and the CLI are unchanged apart from the version.

- **Fixed: cards piled up when exploring from an unrelated element.** Choosing a starting element that shared nothing with the drawing put every card on one point. It is now laid out from scratch, and a saved position is not reused where it would cover another card. Cards added by expanding a node no longer land on the ones already drawn either. Drawings already saved in that state spread out when you open them again.
- **Fixed: the panel shifted sideways or up in narrow editors.** Choosing a starting element from the list while the Inspector was closed scrolled the whole panel, toolbar included. Focus now moves to the diagram, where Enter and Backspace keep working. The Tab key also skips a closed Inspector.
- **Dependencies**: `domutils`, which the SPARQL engine's HTML parsers use, is updated to 4.1.2 for [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf), [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr) and related advisories.
- **Tutorial 9** now needs Node.js 22.12 or later (was 22.6), because its example uses the same update.

## [0.10.1] — Learn by playing

Core, the CLI and the VS Code extension are unchanged apart from the version and a dependency update.

- **Two browser games for learning.** The README (which is also the extension page), What Is ODD?, Getting Started, the ODD tutorial and Tutorial 1 now link to two free games on GitHub Pages, in English and Japanese: [Poko's Sorting Village](https://yaggytter.github.io/vscode-ontology-driven-development/games/ontology-basics/poko-sorting-village.html) teaches ontology basics without the jargon, and [Dragon Roost Grimoire](https://yaggytter.github.io/vscode-ontology-driven-development/games/odd/ryusha-grimoire.html) lets you experience ontology-driven development.
- **An animation of graph exploration in the README.** It shows the Triples view exploring the delivery sample from a root, one edge at a time. The extension page loads it from GitHub, so the package does not grow.
- **Dependencies**: `semver` is updated to 7.8.6 for [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6).

## [0.10.0] — A plain-language description on rules

- **Rules take an optional `description`.** It says in one line what `op` and `set` cannot: a condition, a computed value, an upsert, a cascade or one object per item. A condition that rejects the whole action is still a validation. An empty description, or one that is not text, is an error. The summary, the tool definitions and the Actions panel show it after its rule, and Turtle writes it as the rule's `rdfs:comment`. Notes such as `x-when` or `x-upsert` can move here.
- **Docs and skill**: before deleting a storage or UI note from the ontology, move any behavior it states (such as how older records are read) into a `description`.

## [0.9.0] — Explore the triples view from a root

The `oont` CLI and core are unchanged apart from the version.

- **The Triples view explores by default.** It no longer draws every triple at once. Pick a starting element from a list of the best-connected ones, by name, from the toolbar search, or from a SPARQL result. The view draws that element and what is one edge away. Click a node (or select it and press Enter) to expand it. **Back**, Backspace or Alt+Left undoes a step. **All** still draws every triple.
- **Cards instead of value nodes.** Literals and standard-vocabulary values are rows on their subject's card, and `rdf:type` is a type chip. Pressing a chip for a class the document declares makes that class the starting element. More than 8 edges with the same predicate and direction collapse into "+N more".
- **Schema statements are hidden** (`rdfs:domain`, `rdfs:range`, `rdfs:subClassOf`, `rdfs:subPropertyOf`) unless **Schema statements** is on. The Schema view remains the place to read the schema.
- **Connections list.** The side panel lists the selected node's connections by predicate. Each row can become the starting element, a drawn neighbor can be expanded, and a "+N" group can be opened, so the view can be explored with the keyboard alone.
- **Object Ontology** documents explore their example objects (`objects:`) and their classes, with rows named by property.
- **Layout.** The first drawing places neighbors on rings around the starting element. Later steps keep drawn nodes where they are and place only the new ones. Positions are saved separately from the All view.
- **SPARQL** highlighting also lights up a card when a value in its rows matches.
- **Removed:** the **Compact** toggle of the Triples view. Explore replaces it.

## [0.8.1] — The CLI needs Node.js 22

Core and the VS Code extension are unchanged apart from the version.

- **The `oont` CLI needs Node.js 22 or later** (`engines.node` was `>=20`). Node.js 20 reached end of life in April 2026. The VS Code extension is unaffected.
- **CI and the release workflow run on Node.js 26** with the current major versions of the GitHub Actions they use.

## [0.8.0] — Trace from the code, and a formal trigger field

**Breaking for `oont trace` and `oont coverage`:** they no longer read `x-implementedBy` and `x-tests`, and they need `--code`.

- **`oont trace` reads the code, not paths in the ontology** — the ontology no longer lists the files that implement and test it. Instead, the code names the ontology in comments such as `// Ontology: actionTypes.borrowItem (REQ-001)`. `oont trace <path>... --code <path>...` warns about an action type that no comment in its code, or no comment in a test file, names, and reports a comment that names an element missing from the ontology as an error, with its file and line. `--format json` lists the implementation and test files of each element. `--root` is gone. To migrate, move each `x-implementedBy` and `x-tests` entry into an `// Ontology:` comment in that file, delete the fields, and add `--code` to your commands.
- **`oont coverage`** reads the test files whose `Ontology:` comments name the action, under `--code`, instead of `x-tests`.
- **`trigger` on action types** — an action type that the system runs, not a user, can say when: `trigger: { kind: schedule | event, description }`. It replaces the `x-trigger` notes used so far. The Actions panel, the LLM context summary and the agent tool descriptions show it; the Turtle projection does not. The JSON Schema accepts it, and the Meeting Room Booking sample uses it.
- **Docs and the skill** — the ontology-driven development skill, the format reference and the CLI reference describe the comments and `trigger`, and advise keeping file paths and other implementation details out of the ontology.

## [0.7.3] — No network access while reading JSON-LD

The extension's behavior changes only for JSON-LD documents with a remote context. Core and the CLI are unchanged apart from the version.

- **JSON-LD remote contexts are no longer fetched** — a JSON-LD document whose `@context` or `@import` points to a URL made the extension fetch that URL. The extension now makes no network request while reading a document: it shows a parse error instead, and the context has to be written inline. This keeps the promise in [PRIVACY.md](PRIVACY.md).
- **Third-party notices** list `@yaggytter/object-ontology-core` and the recounted bundled packages.

## [0.7.2] — CLI published to npm again

The extension and the CLI are unchanged from 0.7.1; this release publishes the CLI to npm, which failed for 0.7.1.

- **`oont` CLI on npm** — `@yaggytter/object-ontology-cli` 0.7.1 was never published, because the release job failed after publishing `@yaggytter/object-ontology-core` 0.7.1. The job now builds both packages before publishing, and waits for a version that npm holds as staged instead of failing. Install `@yaggytter/object-ontology-cli` 0.7.2, which depends on `@yaggytter/object-ontology-core` 0.7.2.

## [0.7.1] — npm packaging fixes

The extension itself is unchanged from 0.7.0; this release fixes how the CLI is published to npm.

- **`oont` CLI on npm** — the package's `bin` entry is now written the way npm expects, so publishing no longer rewrites `package.json`. `@yaggytter/object-ontology-cli` and `@yaggytter/object-ontology-core` are now published from GitHub Actions with npm trusted publishing (OIDC), with no stored token, and still carry provenance.

## [0.7.0] — Renewal as Ontology-Driven Development

Ontology Viewer continues as **Ontology-Driven Development (ODD)**: a VS Code extension and a CLI for building an ontology from requirements and letting it drive development. The diagram viewer and editor and the Semantic Web (OWL, RDF, RDFS, SKOS) support remain; in ODD they connect the Object Ontology to glossaries and external knowledge.

- **New name and identity** — the extension is published as a new extension, `AkihiroYAGASAKI.ontology-driven-development`, with the display name "Ontology-Driven Development" and a new icon, so it is easy to tell apart from Ontology Viewer. Commands are in the **ODD:** category, and settings moved to `ontologyDrivenDevelopment.*`. Settings from Ontology Viewer are not carried over. The repository moved to [vscode-ontology-driven-development](https://github.com/yaggytter/vscode-ontology-driven-development); [vscode-ontology-viewer](https://github.com/yaggytter/vscode-ontology-viewer) is no longer developed.
- **Three packages** — the repository is an npm workspace with `packages/core` (reading, validation, exports and the JSON Schema, with no VS Code dependency), `packages/cli` (the `oont` command) and `packages/vscode` (the extension).
- **Requirement IDs** — a top-level `requirements:` registry and `requirements: [REQ-001]` references on object types, interfaces, link types, action types and validations. Six new diagnostics with codes report undefined, unreferenced, duplicated and invalid IDs, a missing registry and missing titles. Requirements appear in the LLM context summary and, as `oont:Requirement` with `oont:satisfies`, in the RDF projection. Existing files read unchanged and give the same diagnostics as before.
- **`x-` extension fields** — keys starting with `x-` are allowed in every mapping with fixed fields. They raise no warnings, are kept by diagram edits, and are left out of the exports.
- **`oont` CLI** — `oont validate` checks files and directories, with text or JSON output, `--strict`, and exit codes 0/1/2 for CI. `oont trace` checks that the `x-implementedBy` and `x-tests` paths in an ontology point to existing code and tests. `oont commits` checks a Git range: each commit that changes code names, in its `Ontology:` and `Requirements:` trailers, elements and requirements that were in the ontology before it. `oont coverage` checks that each validation's requirement is named, with its action, in the action's tests. `oont review-context` writes the Markdown material for reviewing a change against the ontology, for an agent following the skill's review guide; it calls no LLM. `oont export tools|summary|turtle` writes exactly what the extension's exports write. It runs locally, with no network access and no telemetry. It is published to npm as `@yaggytter/object-ontology-cli`, with its library `@yaggytter/object-ontology-core`.
- **Requirements in the diagram** — the Inspector has a **Requirements** section for object types and links, and the Actions panel shows each action's requirements, with validations carrying their own IDs. A new SPARQL example, **9. Requirements and the elements that realize them**, traces them all.
- **New sample** — **Meeting Room Booking (Object Ontology)** in **ODD: Create Sample Ontology...** traces every element to a requirement and uses `x-` fields.
- **Agent skill for ODD** — [`skills/ontology-driven-development`](https://github.com/yaggytter/vscode-ontology-driven-development/tree/main/skills/ontology-driven-development) is a project-independent agent skill (Claude Code and other agents that read `SKILL.md`). It sets the workflow — change the requirements and the ontology before the code, and implement from the ontology rather than from prompts — and the evidence to leave in commits, code, tests and pull requests. It comes with a format cheat sheet, a getting-started guide and templates. This repository now develops itself this way, with its own ontology in `ontology/`.
- **Illustrated workflow guide** — [ODD in Practice](https://yaggytter.github.io/vscode-ontology-driven-development/odd/index.en.html) (`guides/odd-workflow`, English and Japanese) shows getting started, the everyday development loop and the evidence chain in diagrams, with ontology gates for CI/CD and proposed practices for a software factory where people review the ontology and machines review the code against it. It is published on GitHub Pages next to the Claude Code primer.
- **Documentation** — new guides: [What Is Ontology-Driven Development?](docs/en/odd/what-is-odd.md), [Tutorial: From Requirements to an Ontology](docs/en/odd/tutorial-requirements-to-ontology.md), the [Object Ontology Format Reference](docs/en/reference/object-ontology-format.md) and the [CLI Reference](docs/en/reference/cli.md). The README and Getting Started guide now start from ontology-driven development.

## [0.5.1] — Hands-on tutorials with Claude Code

The extension itself is unchanged from 0.5.0; this release adds documentation and examples.

- **Hands-on tutorials with Claude Code** — [Tutorial 8](docs/en/ai/tutorial-8-claude-code-object-ontology.md) runs tutorial 6's delivery scenario with Claude Code as the agent and a ready-made MCP server (`examples/claude-code/object-ontology-mcp`). The server serves the exported action tools, checks every precondition, and refuses an action whose check is not implemented yet. [Tutorial 9](docs/en/ai/tutorial-9-claude-code-semantic-web.md) has Claude Code answer tutorial 7's questions by writing and running SPARQL with a local command (`examples/claude-code/semantic-web-sparql`) that uses the same engine as the SPARQL panel. Every transcript comes from a real run. The examples have their own tests and CI job, a root test keeps their copies of the samples and exports in sync, and they are not included in the published extension.
- **Illustrated primer for the hands-on tutorials** — `examples/claude-code/guide` explains the scenario, the problem and the steps of tutorials 8 and 9 with illustrations and diagrams, in English and Japanese, including an interactive view of the transitive-query trap and captioned videos of the tutorials' terminal parts with a guide to what to watch for. It is published on [GitHub Pages](https://yaggytter.github.io/vscode-ontology-viewer/), and tutorials 8 and 9 link to it.

## [0.5.0] — Object Ontology and AI-agent workflows

- **Object Ontology documents** (`*.oont.yaml`, `*.oont.yml`, `*.oont.json`) — a new, object-centric ontology format inspired by operational platforms such as Palantir Foundry: object types with typed properties and primary keys, link types with cardinality (optionally foreign-key backed), interfaces, **action types** (parameters, logic rules, validations, side effects), and optional example objects. The format is this extension's own; it is not Palantir's file format. Files keep their YAML/JSON language mode and are recognized by file name (or, for an untitled document, by an `objectOntology:` first key), so ordinary YAML and JSON files are never claimed.
- **Diagram support** — object types, interfaces (hexagons), link types with cardinality badges, and implements/extends edges in the Schema view; the RDF view shows the document's RDF projection. With **Compact** on, the projection's `oont:` bookkeeping values (`apiName`, `dataType`, `required`, ...) are folded into the nodes they describe, which halves the node count of the bundled samples; example-object values stay as nodes. A new **Actions** panel lists action types with their parameters, effects, preconditions and side effects, and outlines the object types each one touches.
- **Safe YAML editing from the diagram** — add object types, properties and link types, rename, describe, retype and delete. Every edit is a surgical text change (comments and layout are kept) that is re-parsed and verified before it is applied; primary keys, title properties and link types used by an action are protected. JSON files are view-only, with a one-click conversion to YAML.
- **Problems panel and outline** — YAML syntax errors, unknown fields, broken references and duplicate example keys are reported at their exact range. A bundled JSON Schema adds validation and completion for `*.oont.json` (and for `*.oont.yaml` with the Red Hat YAML extension).
- **SPARQL for Object Ontologies** — queries run over an RDF projection that uses OWL terms plus an `oont:` vocabulary for link types, actions, parameters and rules. Eight new example queries cover object types, links, "what can be done to each type", aggregation and searching around links between example objects.
- **AI-agent exports** — *Export Actions as AI Agent Tools* writes action types as tool definitions (name, description, JSON Schema input) in the shape used by MCP and function-calling APIs; *Export Ontology Summary for LLM Context* writes a compact Markdown description for system prompts; *Export Object Ontology as Turtle* bridges to Semantic Web tooling. Exports open as untitled documents; the extension makes no network calls and calls no LLM.
- **New samples** — `cafe-orders`, `delivery-ops`, `plant-maintenance` and `support-desk` Object Ontologies with built-in agent scenarios, and Semantic Web samples for GraphRAG (`product-compatibility`), a bilingual SKOS glossary (`glossary-skos`), DCAT/PROV provenance (`dataset-catalog`), schema.org entity linking (`research-kg`) and an OWL version of the delivery domain (`delivery-ops.ttl`) for side-by-side comparison.
- **New documentation** — tutorials for Object Ontologies, Object Ontologies with AI agents, and Semantic Web ontologies with LLMs, plus a use-case catalog and a guide to choosing between the two styles.
- **Labels follow the VS Code display language** — when a class or property has labels or comments in several languages (`rdfs:label "Component"@en, "部品"@ja`), the diagram, Inspector, outline and hover show the one matching the display language, then an untagged one, then English. Previously the last one in the file was shown whatever the language. Renaming or describing such a node from the diagram now rewrites the value that is shown and keeps its language tag; before, it rewrote the first value, which could be a different language from the one on screen. Documents without language tags render exactly as before.
- Every existing RDF sample's graph and schema model is now pinned by golden snapshot tests, so the new document kind cannot change how RDF files render.
- Updated development dependencies (Vitest 5, happy-dom 21.0.4, and patched transitive packages) to clear published advisories. All affected packages were development-only and absent from the packaged extension.

## [0.4.0] — Readable triples view

- **Compact triples view** (on by default) — the raw Triples view now folds standard-vocabulary sink nodes (`xsd:string`, `rdfs:Resource`, `rdf:nil`, ...) into the nodes that point at them, so a datatype property reads `createdAt / range: dateTime` instead of drawing an edge to a shared hub. Nothing is discarded: every folded statement appears on its subject, and a **Compact** checkbox in the toolbar shows them as nodes again. It is a checkbox rather than a pressed button because compaction is an independent on/off, unlike the mutually exclusive Schema/Triples selection, and because a checkbox states its value without depending on a fill colour. A node is folded only when its IRI is in a standard vocabulary *and* the document states nothing about it, so a term you have described keeps its node.
- **Schema view suggestion** — a document that draws more than 120 nodes as raw triples now offers a one-click switch to the Schema view, which presents the same ontology as classes and relations.
- Release validation now fails if an untracked file is sitting in `samples/`. `vsce package` bundles the working directory rather than the git index, so a scratch ontology left there would be published without appearing in any diff — which is exactly what this release was about to do.
- Updated two development dependencies to clear a high-severity `fast-uri` advisory and a moderate `qs` advisory. Both were development-only and absent from the packaged extension, so published builds were never affected.

## [0.3.0] — SPARQL Query

- **SPARQL query panel** — run SPARQL 1.1 queries (SELECT, ASK, CONSTRUCT/DESCRIBE) against the open ontology directly from the diagram. Open it with the **SPARQL** toolbar button, type a query, and press **Run** (or `Ctrl`/`Cmd`+`Enter`). Results appear as a text table (variable bindings, a boolean for ASK, or subject/predicate/object rows for CONSTRUCT). Queries run entirely in the extension host via [Comunica](https://comunica.dev/); nothing leaves your machine.
- **Graph-linked results** — matched entities are reflected on the diagram. Choose **Highlight** to accent the matching nodes and their connecting edges, **Filter** to dim everything that did not match (composable with the existing search and focus filters), or **No graph effect** for a text-only result.
- **Results are matched per view.** A query that returns only literals still highlights the resources it was about: returned literals are traced back to the resources carrying them, so you don't have to project a variable just to see it on the diagram. Instance-level matches light up their class in the class-centric **Schema** view, and the individuals themselves in the **Triples** view.
- **Nine built-in example queries**, offered from a picker in the panel, forming a beginner-first ladder from "show me anything" through OPTIONAL, FILTER, aggregation, ASK, and CONSTRUCT. Each is self-contained and runs against any ontology; selecting one explains what it demonstrates.
- New tutorial: [Ask Questions with SPARQL](docs/en/learn/tutorial-4-sparql.md), plus SPARQL entries in [Troubleshooting](docs/en/reference/troubleshooting.md) for the two results that most often look like bugs (a query that highlights a class instead of the instance it matched, and one that returns rows but changes nothing).
- The [Privacy Notice](PRIVACY.md) now covers query execution explicitly: query text, the ontology it runs against, and the results all stay on your machine, and the extension queries no remote SPARQL endpoint and resolves no external IRI over the network.
- Packaging fix: the VSIX no longer ships development-only tooling directories. The published package drops from 203 files to 54 (1.75 MB to 1.41 MB).

## [0.2.1] — Fix rendering bug

- fix: package build now includes webview/style.css (graph was invisible)

## [0.2.0] — Schema diagram

- **Schema diagram** (new default view) — a class-centric ER-style diagram: one node per `owl:Class`, one edge per relation, with datatype properties folded into each class instead of drawn as separate nodes. A resolution ladder rescues object properties that only have `owl:inverseOf`, a union/intersection domain, an `owl:Restriction`, or purely instance-level usage, rather than silently dropping them; anything still unresolved is listed as an unattached property instead of vanishing. SKOS-only documents (no `owl:Class` at all) fall back to treating `skos:Concept` as the entity type.
- **Triples view** — the previous raw subject/predicate/object graph, kept behind a toolbar toggle for lower-level debugging.
- **Inspector panel** — click a node or edge to see its name, description, properties, and relations, with instance counts and per-relation cardinality where known. Includes live search, a double-click focus mode, a legend, and entity/relation/property counts.
- **Playground-inspired exploration UX** — the canvas now uses readable color-accented entity cards, a dotted workspace, floating zoom/fit/layout controls, and a keyboard-friendly navigator that searches entities, relations, and properties. The Inspector stays beside wide diagrams, floats above medium-width diagrams, and becomes a dismissible bottom sheet in narrow VS Code editor groups so it never crushes the graph.
- **Write-back from the diagram**: create classes and relations (two-click "Connect" mode), add/rename/retype/**delete** properties, rename any entity or property, and edit descriptions — all via the Inspector, all verified by re-parsing before every write. Deleting a property or an object-property relation removes its entire declaration as one unit; if anything else in the document still references it, a confirmation dialog shows how many places would be left pointing at nothing. Deleting a class, or a `subClassOf`/`skosBroader` edge, isn't offered — those don't fit the same "one self-contained declaration" shape and need a much larger reference check to remove safely.
- **Deterministic icon**, and **relational color**: entities connected in the diagram (by a relation, `subClassOf`, or `skosBroader`) are colored as one hue family, and unrelated parts of the graph get visibly different colors — a rough visual cue for how related two entities are, not just a per-name hash. An `icon`/`color` override is recognized when a document already uses the Ontology-Playground extension predicates, and neither is ever written to the file.
- **Export the diagram as PNG.**
- Japanese localization for the "Create Sample Ontology..." picker's sample names and descriptions (previously always shown in English regardless of VS Code's display language).
- `ontologyViewer.preview.defaultView` setting (`schema` or `triples`) to control which view opens by default.
- Added an original bundled sample, `harbor-market.ttl`, demonstrating `icon`/`color`/`isIdentifier`/`fromEntityId`/`toEntityId`/`cardinality`/`relationshipAttributeOf` extensions.
- Several webview bug fixes carried over from the previous view: the empty-state banner, canvas sizing, and saved-layout restoration are all more robust now, and diagram edge lines use a theme token (`--vscode-charts-lines`) that stays visible in dark themes instead of one tuned for subtle borders.

## [0.1.0] — Initial release
