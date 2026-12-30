# @yaggytter/object-ontology-core

[日本語](README.ja.md)

The library behind the `oont` CLI ([`@yaggytter/object-ontology-cli`](https://www.npmjs.com/package/@yaggytter/object-ontology-cli)) and the VS Code extension Ontology-Driven Development. It reads and validates [Object Ontology](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/en/reference/object-ontology-format.md) files and exports them. It has no VS Code dependency, does no file or network I/O, and calls no LLM.

```sh
npm install @yaggytter/object-ontology-core
```

```ts
import { checkObjectOntology, buildContextSummary, agentToolsJson, objectOntologyToTurtle } from "@yaggytter/object-ontology-core";

const { ontology, diagnostics } = checkObjectOntology(text); // what `oont validate` finds in one file; pass { fileExists } to also check `source` files
if (ontology && !diagnostics.some((d) => d.severity === "error")) {
  const summary = buildContextSummary(ontology); // Markdown for an LLM's context
  const tools = agentToolsJson(ontology); // action types as agent tool definitions
  const turtle = await objectOntologyToTurtle(ontology); // the RDF projection
}
```

`parseObjectOntology` does the same without running the examples and without comparing `allowedFrom` with the expressions.

It also has what is behind the other `oont` commands: `checkTrace`, `checkCoverage`, `checkCoverageResults`, `checkCommit`, `analyzeImpact`, `buildReviewContext`, `parseProjectConfig` (`oont.config.yaml`), `parseQuestions` and `askQuestion`, `sliceOntology`, `buildStateDiagram` and `casesJson`. The JSON Schemas are at `@yaggytter/object-ontology-core/schemas/`: `object-ontology.schema.json`, `oont-config.schema.json` and `ontology-questions.schema.json`.

The API follows the extension's version and may change before 1.0.

MIT License.
