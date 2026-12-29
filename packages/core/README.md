# @yaggytter/object-ontology-core

[日本語](README.ja.md)

The library behind the `oont` CLI ([`@yaggytter/object-ontology-cli`](https://www.npmjs.com/package/@yaggytter/object-ontology-cli)) and the VS Code extension Ontology-Driven Development. It reads and validates [Object Ontology](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/en/reference/object-ontology-format.md) files and exports them. It has no VS Code dependency, does no file or network I/O, and calls no LLM.

```sh
npm install @yaggytter/object-ontology-core
```

```ts
import { parseObjectOntology, buildContextSummary, agentToolsJson, objectOntologyToTurtle } from "@yaggytter/object-ontology-core";

const { ontology, diagnostics } = parseObjectOntology(text); // syntax, shape and semantic diagnostics
if (ontology) {
  const summary = buildContextSummary(ontology); // Markdown for an LLM's context
  const tools = agentToolsJson(ontology); // action types as agent tool definitions
  const turtle = await objectOntologyToTurtle(ontology); // the RDF projection
}
```

It also has the checks behind `oont trace`, `oont coverage`, `oont commits`, `oont impact` and `oont review-context` (`checkTrace`, `checkCoverage`, `checkCommit`, `analyzeImpact`, `buildReviewContext`), and the JSON Schema at `@yaggytter/object-ontology-core/schemas/object-ontology.schema.json`.

The API follows the extension's version and may change before 1.0.

MIT License.
