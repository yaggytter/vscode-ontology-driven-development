# oont — Object Ontology の CLI

[English](README.md)

`oont` は、[Object Ontology](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/ja/reference/object-ontology-format.md) のファイル（`*.oont.yaml`）と、オントロジー駆動開発（ODD）がコード・テスト・コミットに残すトレースを検査します。診断とエクスポートは、VS Code 拡張機能 [Ontology-Driven Development](https://marketplace.visualstudio.com/items?itemName=AkihiroYAGASAKI.ontology-driven-development) と同じです。

ローカルで動きます。ネットワークに接続せず、テレメトリを送らず、LLM も呼びません。

## インストール

Node.js 22.12 以上が必要です。

```sh
npm install -g @yaggytter/object-ontology-cli
oont --help
```

インストールせずに使うときは `npx -p @yaggytter/object-ontology-cli oont validate ontology` です。

## コマンド

| コマンド | 確かめること・書き出すもの |
| --- | --- |
| `oont validate <path>... [--strict]` | 形式、参照、要件 ID。 |
| `oont trace <path>... --code <path>... [--strict]` | すべてのアクション型が、そのコードとテストの `// Ontology:` コメントで名指しされ、コメントで名指しした要素が実在する。 |
| `oont coverage <path>... --code <path>... [--strict]` | 各 validation が、そのアクションのテストに書かれている。`id` があればその名前（`reserveRoom/capacity`）で、なければ要件とアクション名で数える。`--results <file>`（JUnit XML）を付けると、合格したテストだけを数える。 |
| `oont commits <range> --ontology <file> --code <path>...` | コードを変えたコミットの `Ontology:`・`Requirements:` トレーラーが、すでにオントロジーにあるものを指している。 |
| `oont impact <base>..<head> --ontology <file>` | オントロジーの変更が響くアクション型、要件、コード、エージェントのツール。 |
| `oont review-context <base>..<head> --ontology <file>` | 変更をオントロジーに照らしてレビューするための Markdown。 |
| `oont questions <questions-file>...` | オントロジーへの問いの答えが、人が確かめた答えと同じか。 |
| `oont slice <file> <name>... [-o <out>]` | 指定した要素に関係する部分だけのオントロジー。 |
| `oont export tools\|summary\|turtle\|states\|cases <file> [-o <out>]` | エージェント用のツール定義、LLM 向けの要約、Turtle、状態遷移図（Mermaid）、テスト用の例の JSON。 |
| `oont check [--commits <range>]` | `oont.config.yaml` に書いたとおりに、検査をまとめて回す。CI ではこの1つで足りる。 |

終了コードは、エラーなしが 0、エラーあり（`--strict` なら警告も）が 1、実行できなかったときが 2 です。

```yaml
# GitHub Actions
- run: npm install -g @yaggytter/object-ontology-cli
- run: oont validate --strict ontology
- run: oont trace --strict ontology --code src --code test
- run: oont coverage --strict ontology --code src --code test
```

## 文書

- [CLI リファレンス](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/ja/reference/cli.md)
- [Object Ontology の形式](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/ja/reference/object-ontology-format.md)
- [オントロジー駆動開発のエージェントスキル](https://github.com/yaggytter/vscode-ontology-driven-development/tree/main/skills/ontology-driven-development)

MIT ライセンスです。
