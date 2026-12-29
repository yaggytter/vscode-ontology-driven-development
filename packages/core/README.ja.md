# @yaggytter/object-ontology-core

[English](README.md)

`oont` CLI（[`@yaggytter/object-ontology-cli`](https://www.npmjs.com/package/@yaggytter/object-ontology-cli)）と VS Code 拡張機能 Ontology-Driven Development が共有するライブラリです。[Object Ontology](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/ja/reference/object-ontology-format.md) のファイルを読み込み、検証し、書き出します。VS Code に依存せず、ファイルやネットワークの入出力をせず、LLM も呼びません。

```sh
npm install @yaggytter/object-ontology-core
```

```ts
import { parseObjectOntology, buildContextSummary, agentToolsJson, objectOntologyToTurtle } from "@yaggytter/object-ontology-core";

const { ontology, diagnostics } = parseObjectOntology(text); // 構文・形・意味の診断
if (ontology) {
  const summary = buildContextSummary(ontology); // LLM のコンテキスト用の Markdown
  const tools = agentToolsJson(ontology); // アクション型をエージェント用のツール定義に
  const turtle = await objectOntologyToTurtle(ontology); // RDF に変換したモデル
}
```

`oont trace`・`oont coverage`・`oont commits`・`oont impact`・`oont review-context` の検査の本体（`checkTrace`、`checkCoverage`、`checkCommit`、`analyzeImpact`、`buildReviewContext`）と、JSON Schema（`@yaggytter/object-ontology-core/schemas/object-ontology.schema.json`）もあります。

API は拡張機能と同じ版で、1.0 までは変わることがあります。

MIT ライセンスです。
