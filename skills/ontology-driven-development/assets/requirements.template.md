# Requirements

The requirement IDs here match the `requirements:` registry in the ontology. The registry holds short titles only; bodies and acceptance conditions live here.

When you add a requirement, reference it from an ontology element in the same pull request. `oont validate --strict` fails on requirements that no element references.

## Area name

### REQ-001 Short title, same as in the registry
What the system must do, in one or two sentences.

- Acceptance: a concrete, checkable condition.

Source: where this came from (a document, an issue URL, a conversation).

## Cross-cutting requirements

### NFR-001 Short title
A quality the whole system must keep, such as privacy, accessibility or localization.

Source: …

## Open questions

Questions without answers yet. When one is answered, update the ontology or the requirements, and move the question to "Decisions".

- **Q-002** The question. (Related: REQ-…, element names)

## Decisions

Answered questions, with the reason. An answer that shaped an object type, link type or action type is also in the ontology's `requirements:` registry under the same ID, referenced by that element. An answer that became a rejection condition or new behavior is a `REQ-…` too. An answer with no element, such as "we will not build this", is only here.

- **Q-001** The question? **The answer.** Reason: why. (Decided YYYY-MM-DD by whom. Recorded in: element names, REQ-…, or here only)
