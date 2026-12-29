# Reviewing a change against the ontology

This is the AI review of ontology-driven development (gate G7). People review the ontology diff; an agent reviews the code against the ontology. The deterministic gates (the tests and `oont check --commits <base>..HEAD`) run first. This review looks for what they cannot see: whether the code does what the named elements say, and nothing else.

## Who reviews

Run the review **separately from the agent that wrote the code**: a new session, a subagent with a fresh context, or a CI job. The author's context carries its own reading of the request, which is exactly what the review must not inherit.

## Input

Give the reviewer only this:

1. **The review context** from the CLI. It lists the commits and their trailers, the named elements as written in the ontology, their requirements, the commits that claim no behavior change, what the ontology change reaches, and the ontology and code diffs:

   ```sh
   oont review-context origin/main..HEAD --ontology ontology/<project>.oont.yaml --code src --code test --code oont.config.yaml -o review-context.md
   ```

2. **The ontology summary**, for the elements that the change touches without naming them: `oont export summary ontology/<project>.oont.yaml`.
3. **The requirements list** (`ontology/requirements.md`), for the bodies and acceptance conditions behind the IDs.

Nothing else defines "correct". Do not judge against the pull request description, the issue, or what the code "probably should" do.

## Questions

Work through the named elements one by one, then the rest of the diff.

1. **Each named action type.** Do the parameters, the rules (objects and links created, modified, deleted), each validation (rejection condition), and each side effect in the code match the element? Is a validation implemented as a rejection, with the outcome the requirement asks for?
2. **Each named object or link type.** Do the properties, the identity (primary key) and the cardinality match?
3. **Undeclared behavior.** Does the diff do anything that no named element describes: a new write, a new rejection, a new side effect (a message, a file, a network call)?
4. **`Ontology: none` claims.** Does any commit that claims no behavior change actually change behavior? Read the diff of each one: `oont commits` points only to files with an `Ontology:` comment.
5. **Cross-cutting requirements.** Does the diff touch a cross-cutting requirement (`NFR-…`: security, privacy, accessibility, locality)? Flag it for a person, even if everything else matches.
6. **Tests that check nothing.** A test that names a validation counts as coverage, whatever is in it. Does each test that names an element compare the result with what the element says? Does an adapter for `oont export cases` call the real code, or does it return the expected result or refuse on its own? Is a test, a path or an export gone from `oont.config.yaml`? Use `kind: test`.
7. **The ontology diff itself**, when there is one. Does it contradict other elements or the requirements list? Does it hide a decision that should be an open question? Do the `description`, the `expr` and the examples of a validation say the same? When an example changed together with its expression, name the requirement that asks for it.
8. **The impact section**, when the ontology changed. Is there an affected action type that no commit names, and does its code still fit the changed element? You may read that code in the repository: search for its `Ontology:` comment. For each `breaks data` or `breaks tools`, do the requirements or the decisions say how existing data and agents move to the new version?

9. **Confirmed answers.** Did `expect` or `reviewed` change in a file of questions? List each changed answer for a person, with the action that caused it, and say if nothing in the requirements asks for it. Is a question gone, or narrower than before? Use `kind: test`.

## Findings

Report each finding as one JSON object. A finding must name an element (or `none` for undeclared behavior that fits no element) and point at lines, so that a person or a script can check it.

```json
{
  "element": "actionTypes.borrowItem",
  "verdict": "mismatch",
  "kind": "undeclared-behavior",
  "evidence": "src/lending/borrowItem.ts:42 sends an email; sideEffects lists only the return date notice",
  "action": "add the side effect to the ontology, or remove it from the code",
  "blocking": true
}
```

| Field | Values |
| --- | --- |
| `element` | `<section>.<apiName>`, or `none` |
| `verdict` | `match`, `mismatch`, `unclear` |
| `kind` | `parameter`, `rule`, `validation`, `side-effect`, `property`, `cardinality`, `undeclared-behavior`, `false-none-claim`, `test`, `cross-cutting`, `ontology-conflict` |
| `evidence` | `file:line` and what is there, compared with what the element says |
| `action` | what would resolve it: change the code, or change the ontology (which goes back to people) |
| `blocking` | `true` when the change must not merge as it is |

Drop any finding that names no element and no line; it cannot be checked. Return an empty list when everything matches.

## Before a finding blocks

Have a second pass try to **disprove** each blocking finding: re-read the element and the cited lines, and look for the code that would make the finding wrong. Keep the finding only if it survives. AI review is probabilistic; never make it the only gate for security, privacy or data loss.

## Routing

| Result | Next |
| --- | --- |
| No blocking findings, and no ontology diff | The change can merge on the deterministic gates. |
| A `mismatch` where the code is wrong | Fix the code, then review again. |
| `undeclared-behavior`, `ontology-conflict`, or a mismatch where the ontology may be wrong | A person decides: add it to the ontology (the ontology commit comes first), or remove it from the code. |
| `cross-cutting` | A person reviews, whatever else passed. |

## Running it in CI

The review needs an agent, so it runs where the project allows one. `oont` itself never calls an LLM. A GitHub Actions sketch with Claude Code in headless mode (it needs an API key secret, sends the review context to the model provider, and costs money per run):

```yaml
- uses: actions/checkout@v7
  with: { fetch-depth: 0 }
- run: oont review-context "$BASE_SHA..$HEAD_SHA" --ontology ontology/app.oont.yaml --code src -o review-context.md
- run: npm install -g @anthropic-ai/claude-code
- run: |
    claude -p "Review the change in review-context.md against the ontology, following
    skills/ontology-driven-development/references/ai-review.md. Output only the JSON findings." > findings.json
  env:
    ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

Start in shadow mode: post the findings as a comment, compare them with human reviews, and only then let blocking findings fail the job.
