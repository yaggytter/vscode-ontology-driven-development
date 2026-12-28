# CLAUDE.md

このリポジトリは、オントロジー駆動開発（ODD）を支える VS Code 拡張機能と `oont` CLI です。このリポジトリ自身も ODD で開発します。

## オントロジー駆動開発

挙動を変えるときは、`ontology-driven-development` スキルの手順に従います。**コードより先に要件とオントロジーを直します。** コードとオントロジーが食い違ったら、正しいのはオントロジーです。

手順と書き方の決まりは、次のスキル本体にあります（どのプロジェクトでも使える汎用の内容です）。

@skills/ontology-driven-development/SKILL.md

### このプロジェクトの設定

| 設定 | 値 |
| --- | --- |
| オントロジー | [`ontology/odd-extension.oont.yaml`](ontology/odd-extension.oont.yaml) |
| 要件一覧（本文と確認事項） | [`ontology/requirements.md`](ontology/requirements.md) |
| 検査コマンド | `npm run ontology:check`（core と CLI をビルドしてから `oont validate --strict ontology skills`） |
| トレースコマンド | `npm run ontology:trace`（ビルドしてから `oont trace --strict ontology --code packages/core/src --code packages/cli/src --code packages/vscode/src --code packages/vscode/webview`。すべてのアクション型が、そのコードとテストの `// Ontology:` コメントで名指しされ、コメントで名指しした要素が実在するかを確かめる。コードとテストができてから通るので、手順 4 と CI で実行する） |
| テストの網羅の検査コマンド | `npm run ontology:coverage`（ビルドしてから `oont coverage --strict ontology` に trace と同じ `--code`。validation の要件 ID とアクション名が、そのアクションを名指しするテストのファイルの同じ行にあるかを確かめる。手順 4 と CI で実行する） |
| コミットの検査コマンド | `npm run ontology:commits`（ビルドしてから `oont commits origin/main..HEAD --ontology ontology/odd-extension.oont.yaml --code packages --since 3a91ff4`。`packages/` を変えるコミットのトレーラーを確かめる。`3a91ff4` はトレーラーを付け始めたコミット） |
| AI レビュー | CI には入れず、ローカルで行う。`npm run ontology:review-context -- -o review-context.md` で材料を作り、作業したのとは別のサブエージェントに `skills/ontology-driven-development/references/ai-review.md` に沿ってレビューさせる |
| テストコマンド | `npm run verify`。拡張機能ホストの挙動を変えたら `npm run test:integration` も |
| 式の言語 | 書かない（`exprLanguage` なし）。`parse(document)` のように、ツールの中の処理を名前で呼ぶ式が多く、CEL の型では表せない |
| 追加の `x-` フィールド | なし |
| 言語 | オントロジーの表示名・説明と要件一覧は日本語 |

要件 ID は、領域ごとに番号の範囲を分けています。

| 範囲 | 領域 |
| --- | --- |
| `REQ-001`〜 | 読み込みと診断 |
| `REQ-010`〜 | 図 |
| `REQ-020`〜 | 図からの編集と変換 |
| `REQ-030`〜 | SPARQL |
| `REQ-040`〜 | エクスポート |
| `REQ-050`〜 | CLI |
| `REQ-060`〜 | サンプル |
| `REQ-070`〜 | 書いた値の検査 |
| `NFR-001`〜 | 横断的な要件 |

このプロジェクトのオントロジーは次のとおりです。

@ontology/odd-extension.oont.yaml

## スキル自体を直すとき

`skills/ontology-driven-development/` は、ほかのプロジェクトに配る汎用のスキルです。

- このプロジェクト固有の情報（このリポジトリのパス、要件 ID、日本語の決まり）を書かない。それはこのファイルに書く。
- 英語で書く。
- `references/object-ontology-cheatsheet.md` は形式リファレンス（`docs/en/reference/object-ontology-format.md`）の要約。形式を変えたら両方を直す。
- `assets/starter.oont.yaml` と早見表の YAML の例は、`oont validate --strict` で 0 エラー・0 警告に保つ。`assets/` は CI の検証対象。

## このリポジトリの決まり

- **構成**：`packages/core`（形式の解析・検証・エクスポート。拡張機能と CLI が共有）、`packages/cli`（`oont`）、`packages/vscode`（拡張機能。`src` が拡張機能ホスト、`webview` が図の UI）。診断とエクスポートは `packages/core` に置き、拡張機能と CLI で結果を一致させる（REQ-043）。
- **図からの書き込み**は、変更候補の生成、再パース、意図した変更の検証、ソースへの反映の順を守る（REQ-020、`editFromDiagram`）。
- **外部に送らない**。ネットワーク接続、テレメトリ、LLM の呼び出しを足さない（NFR-001）。
- **英語と日本語**を対で直す。マニフェストは `packages/vscode/package.nls.json`・`package.nls.ja.json`、実行時の文言は `packages/vscode/l10n/` の2ファイル、文書は `docs/en`・`docs/ja` と `*.md`・`*.ja.md`（NFR-002）。
- **UI** はライト・ダーク・ハイコントラスト、キーボード操作、狭い幅で確かめる（NFR-003）。
- **リリース**：タグ `v<版>` を push すると、`release.yml` が VSIX の下書きリリースを作り、続けて `packages/core`、`packages/cli` の順に npm に公開する（npm の Trusted Publishing でトークンを使わず、provenance 付き。npmjs.com の両パッケージに `release.yml` と環境 `npm-publish` を Trusted Publisher として登録してある。npm のジョブはこの環境で動き、承認を待ってから公開する）。Marketplace へは、同じワークフローの `marketplace` ジョブが、下書きリリースに付けたものと同じ VSIX を公開する（`vsce publish --oidc`。トークンは使わず、Marketplace の発行者ページに `release.yml` と環境 `marketplace-publish` のポリシーを登録してある）。下書きの VSIX を英語と日本語の新しいプロファイルで試してから、この環境を承認する。Marketplace では同じ版を出し直せない。3つの `package.json` の版と、CLI が依存する core の版をタグと揃える。npm に出したものは取り消しにくいので、手元で `npm publish` を実行しない。
- **置き場所**：`ontology/` と `skills/` は VSIX に入らない。`docs/` は丸ごと VSIX に入るので、開発用の文書を置かない。`packages/vscode/samples` と `examples/` はスナップショットテストの対象なので、ここにも置かない。

## コマンド

```sh
npm ci                     # 依存を入れる
npm run ontology:check     # core と CLI をビルドし、ontology/ と skills/ を --strict で検証する
npm run ontology:trace     # core と CLI をビルドし、コードとテストの // Ontology: コメントを確かめる
npm run ontology:coverage  # core と CLI をビルドし、validation ごとにテストがあるかを確かめる
npm run ontology:commits   # core と CLI をビルドし、origin/main からのコミットのトレーラーを確かめる
npm run ontology:review-context   # origin/main からの変更の AI レビューの材料を書き出す
npm run verify             # lint、型検査、単体テスト、リリース前の検査
npm run test:integration   # VS Code の拡張機能ホストでの結合テスト
npm run package            # .vsix を作る
node packages/cli/bin/oont.js export summary ontology/odd-extension.oont.yaml   # オントロジーの要約
```

## コミットと PR

- コミットは Conventional Commits。スコープは `core`、`cli`、`preview`、`ontology`、`skill` など（例：`feat(preview): ...`、`docs(ontology): add REQ-024 for ...`）。
- オントロジーから実装した証拠（コミットの順序、`Ontology:`・`Requirements:` トレーラー、`// Ontology:` コメント、トレース表）はスキルの「Evidence」に従って残す。トレーラーは Conventional Commits の本文の後ろに書く。
