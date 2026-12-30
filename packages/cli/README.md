# oont — Object Ontology CLI

[日本語](README.ja.md)

`oont` checks [Object Ontology](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/en/reference/object-ontology-format.md) files (`*.oont.yaml`) and the traces that ontology-driven development (ODD) leaves in code, tests and commits. It gives the same diagnostics and exports as the VS Code extension [Ontology-Driven Development](https://marketplace.visualstudio.com/items?itemName=AkihiroYAGASAKI.ontology-driven-development).

It runs locally: no network access, no telemetry and no LLM calls.

## Install

Node.js 22.12 or later.

```sh
npm install -g @yaggytter/object-ontology-cli
oont --help
```

Or without installing: `npx -p @yaggytter/object-ontology-cli oont validate ontology`.

## Commands

| Command | What it checks or writes |
| --- | --- |
| `oont validate <path>... [--strict]` | The format, references and requirement IDs. |
| `oont trace <path>... --code <path>... [--strict]` | Every action type is named by `// Ontology:` comments in its code and its tests, and every element a comment names exists. |
| `oont coverage <path>... --code <path>... [--strict]` | Each validation is named in the action's tests: by its `id` (`reserveRoom/capacity`), or else by its requirement with the action. With `--results <file>` (JUnit XML), only tests that passed count. |
| `oont commits <range> --ontology <file> --code <path>...` | Each code commit's `Ontology:` and `Requirements:` trailers name what was already in the ontology. |
| `oont impact <base>..<head> --ontology <file>` | What a change of the ontology reaches: action types, requirements, code and agent tools. |
| `oont review-context <base>..<head> --ontology <file>` | Markdown material for reviewing a change against the ontology. |
| `oont questions <questions-file>...` | Whether questions about the ontology still have the answers that a person confirmed. |
| `oont slice <file> <name>... [-o <out>]` | Only the part of an ontology that belongs to the named elements. |
| `oont export tools\|summary\|turtle\|states\|cases <file> [-o <out>]` | Agent tool definitions, an LLM context summary, Turtle, a state diagram (Mermaid), or the examples as JSON for tests. |
| `oont check [--commits <range>]` | Runs the checks together, as `oont.config.yaml` says. In CI, this one command is enough. |

Exit codes: 0 for no errors, 1 for errors (with `--strict`, warnings too), 2 when the command cannot run.

```yaml
# GitHub Actions
- run: npm install -g @yaggytter/object-ontology-cli
- run: oont validate --strict ontology
- run: oont trace --strict ontology --code src --code test
- run: oont coverage --strict ontology --code src --code test
```

## Documentation

- [CLI reference](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/en/reference/cli.md)
- [Object Ontology format](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/en/reference/object-ontology-format.md)
- [Agent skill for ontology-driven development](https://github.com/yaggytter/vscode-ontology-driven-development/tree/main/skills/ontology-driven-development)

MIT License.
