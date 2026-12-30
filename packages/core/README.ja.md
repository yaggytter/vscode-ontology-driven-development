# @yaggytter/object-ontology-core

[English](README.md)

`oont` CLI（[`@yaggytter/object-ontology-cli`](https://www.npmjs.com/package/@yaggytter/object-ontology-cli)）と VS Code 拡張機能 Ontology-Driven Development が共有するライブラリです。[Object Ontology](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/ja/reference/object-ontology-format.md) のファイルを読み込み、検証し、書き出します。VS Code に依存せず、ファイルやネットワークの入出力をせず、LLM も呼びません。

```sh
npm install @yaggytter/object-ontology-core
```

```ts
import { checkObjectOntology, buildContextSummary, agentToolsJson, objectOntologyToTurtle } from "@yaggytter/object-ontology-core";

const { ontology, diagnostics } = checkObjectOntology(text); // oont validate が1つのファイルについて出す診断。source のファイルも調べるには { fileExists } を渡す
if (ontology && !diagnostics.some((d) => d.severity === "error")) {
  const summary = buildContextSummary(ontology); // LLM のコンテキスト用の Markdown
  const tools = agentToolsJson(ontology); // アクション型をエージェント用のツール定義に
  const turtle = await objectOntologyToTurtle(ontology); // RDF に変換したモデル
}
```

`parseObjectOntology` は、例を式に流す検査と、`allowedFrom` と式の比較をしません。

ほかの `oont` コマンドの本体もあります：`checkTrace`、`checkCoverage`、`checkCoverageResults`、`checkCommit`、`analyzeImpact`、`buildReviewContext`、`parseProjectConfig`（`oont.config.yaml`）、`parseQuestions` と `askQuestion`、`sliceOntology`、`buildStateDiagram`、`casesJson`。JSON Schema は `@yaggytter/object-ontology-core/schemas/` に `object-ontology.schema.json`、`oont-config.schema.json`、`ontology-questions.schema.json` の3つがあります。

API は拡張機能と同じ版で、1.0 までは変わることがあります。

MIT ライセンスです。
