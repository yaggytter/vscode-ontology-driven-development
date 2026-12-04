# CLI リファレンス（`oont`）

`oont` は、Object Ontology のファイルを VS Code の外で検証・エクスポートするコマンドです。ターミナル、CI、Claude Code などの AI コーディングエージェントから使えます。拡張機能と同じコアライブラリを使うので、診断もエクスポートの内容も拡張機能と同じです。

`oont` はローカルのファイルだけを扱います。ネットワークには接続せず、テレメトリも送りません。

## インストール

CLI は npm に **`@yaggytter/object-ontology-cli`**（コマンド名 `oont`）として公開する予定で、まだ公開していません。それまでは、このリポジトリをクローンして実行してください（Node.js 20 以上）。

```sh
git clone https://github.com/yaggytter/vscode-ontology-driven-development.git
cd vscode-ontology-driven-development
npm ci
npm run build
node packages/cli/bin/oont.js --help
```

以下の例の `oont` は `node <クローンした場所>/packages/cli/bin/oont.js` のことです。シェルのエイリアスを作っておくと、例をそのまま実行できます。

```sh
alias oont="node $PWD/packages/cli/bin/oont.js"
```

## コマンド

```text
oont validate <path>... [--format text|json] [--strict]
oont trace    <path>... [--root <dir>] [--format text|json] [--strict]
oont coverage <path>... [--root <dir>] [--format text|json] [--strict]
oont commits  <range> --ontology <file> --code <path>... [--since <commit>] [--format text|json]
oont review-context <base>..<head> --ontology <file> [--code <path>...] [--since <commit>] [-o <out>]
oont export tools   <file> [-o <out>]
oont export summary <file> [-o <out>]
oont export turtle  <file> [-o <out>]
oont --help
oont --version
```

| コマンド | すること |
| --- | --- |
| `validate` | ファイルやディレクトリを検証し、診断を表示します。 |
| `trace` | `x-implementedBy` と `x-tests` のパスが存在するかを確かめます。 |
| `coverage` | 各 validation の要件が、そのアクション名と一緒にアクションのテストに書かれているかを確かめます。 |
| `commits` | 各コミットの `Ontology:` トレーラーの要素が、そのコミットより前からオントロジーにあるかを確かめます。 |
| `review-context` | Git の範囲をオントロジーに照らしてレビューするための材料を Markdown で書き出します。 |
| `export tools` | アクション型を AI エージェント用のツール定義（JSON Schema）として書き出します。**ODD: アクションを AI エージェント用ツール定義 (JSON Schema) としてエクスポート...** と同じ内容です。 |
| `export summary` | LLM のコンテキストに入れる Markdown の要約を書き出します。**ODD: LLM コンテキスト用のオントロジー要約をエクスポート...** と同じ内容です。 |
| `export turtle` | RDF に変換したモデルを Turtle で書き出します。**ODD: Object Ontology を Turtle (OWL) としてエクスポート...** と同じ内容です。 |
| `--help`、`-h` | 使い方を表示します。 |
| `--version`、`-v` | CLI の版を表示します。 |

## `oont validate`

### オプション

| オプション | 既定 | 意味 |
| --- | --- | --- |
| `--format text` | 既定 | 診断を1行ずつ表示し、最後に集計を1行表示します。 |
| `--format json` | | JSON のレポートを標準出力に書きます。 |
| `--strict` | オフ | 警告も失敗として扱います（終了コード 1）。 |

### 検証するファイル

- `<path>` にはファイルかディレクトリを指定します。複数指定できます。
- **ディレクトリ**を指定すると、その下を再帰的に探して `*.oont.yaml`、`*.oont.yml`、`*.oont.json` を検証します。`node_modules` と、名前が `.` で始まるディレクトリは探しません。名前が違うファイルは、先頭が `objectOntology:` でも対象になりません。
- **コマンドラインで直接指定したファイル**は、名前が `*.oont.*` か、最初のキーが `objectOntology` なら検証します（拡張機能が無題のドキュメントを判定するときと同じ規則です）。それ以外のファイルは使い方の誤りとして、終了コード 2 になります。
- ワイルドカードはシェルが展開します。`oont` 自身は展開しません。
- カレントディレクトリの下にあるファイルは相対パスで、それ以外は絶対パスで表示します。

### text 形式の出力

診断は1件1行で、`パス:行:列: 重大度: メッセージ [コード]` の形です。行と列は 1 から数えるので、VS Code のターミナルではクリックして該当箇所に移動できます。コードのない診断には `[...]` が付きません。最後の行は、検証したファイル数とエラー・警告の件数です。このページの例では、[ODD チュートリアル](../odd/tutorial-requirements-to-ontology.md)のファイルの参照を1か所打ち間違えた（`REQ-04`）ものを使っています。

```text
$ oont validate room-booking.oont.yaml
room-booking.oont.yaml:85:20: error: Requirement "REQ-04" is not defined in requirements. [requirement-undefined]
room-booking.oont.yaml:10:3: warning: Requirement "REQ-005" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:11:3: warning: Requirement "REQ-006" is not referenced by any element. [requirement-unreferenced]
1 file checked: 1 error, 2 warnings
```

問題がなければ集計の行だけが出ます。

```text
$ oont validate packages/vscode/samples examples
7 files checked: 0 errors, 0 warnings
```

診断のメッセージは英語です。

### json 形式の出力

`--format json` を付けると、レポートを1つ出力します。`code` は診断にコードがあるときだけ入ります。`range` は開始と終了の位置で、行と列は 1 から数えます。

```text
$ oont validate room-booking.oont.yaml --format json
```

```json
{
  "files": [
    {
      "path": "room-booking.oont.yaml",
      "diagnostics": [
        {
          "severity": "error",
          "code": "requirement-undefined",
          "message": "Requirement \"REQ-04\" is not defined in requirements.",
          "range": {
            "start": {
              "line": 85,
              "column": 20
            },
            "end": {
              "line": 85,
              "column": 26
            }
          }
        },
        {
          "severity": "warning",
          "code": "requirement-unreferenced",
          "message": "Requirement \"REQ-005\" is not referenced by any element.",
          "range": {
            "start": {
              "line": 10,
              "column": 3
            },
            "end": {
              "line": 10,
              "column": 10
            }
          }
        },
        {
          "severity": "warning",
          "code": "requirement-unreferenced",
          "message": "Requirement \"REQ-006\" is not referenced by any element.",
          "range": {
            "start": {
              "line": 11,
              "column": 3
            },
            "end": {
              "line": 11,
              "column": 10
            }
          }
        }
      ]
    }
  ],
  "summary": {
    "files": 1,
    "errors": 1,
    "warnings": 2
  }
}
```

診断のコードの一覧は[形式リファレンス](object-ontology-format.md#要件の診断)にあります。

## `oont trace`

オントロジーが実在するコードとテストを指しているかを確かめます。対象は、オントロジー駆動開発でトレースに使う `x-implementedBy` と `x-tests` です。

```sh
oont trace --strict ontology                 # パスはカレントディレクトリからの相対パス
oont trace --root .. --format json ontology  # パスは親ディレクトリからの相対パス
```

### オプション

| オプション | 既定 | 意味 |
| --- | --- | --- |
| `--root <dir>` | カレントディレクトリ | `x-implementedBy` と `x-tests` のパスの基準になるディレクトリ。ふつうはリポジトリのルート。 |
| `--format text` | ○ | 問題を1件1行で出し、最後に集計を1行出します。 |
| `--format json` | | JSON のレポートを標準出力に書きます。 |
| `--strict` | オフ | 警告も失敗（終了コード 1）として扱います。 |

ファイルとディレクトリの探し方は `oont validate` と同じです。

### 検査すること

| 問題 | 重大度 |
| --- | --- |
| アクション型に `x-implementedBy` か `x-tests` がない。 | 警告 |
| `x-implementedBy` か `x-tests` に書いたパスが、`--root` の下に存在しない。 | エラー |
| パスが絶対パスか、`--root` の外（`../…`）を指している。 | エラー |
| 値がパスでもパスのリストでもない。 | エラー |

パスはオブジェクト型・インターフェイス・リンク型・アクション型のすべてで確かめますが、フィールドが必須なのはアクション型だけです。パスはファイルでもディレクトリでもかまいません。確かめるのは存在だけです。`oont trace` はファイルの中身を読まないので、テストが本当にそのアクションを検査しているかは分かりません。

```text
$ oont trace ontology
ontology/lending.oont.yaml: warning: actionTypes.returnItem has no x-tests.
ontology/lending.oont.yaml: error: x-implementedBy of actionTypes.borrowItem: "src/lending/borrow.ts" does not exist.
1 file checked: 1 error, 1 warning
```

JSON のレポートには、`files[].problems[]` として `severity`、`element`、`field`、`path`（1つのパスについての問題のとき）、`message` が並び、最後の `summary` に `files`、`errors`、`warnings` が入ります。

## `oont coverage`

アクション型の validation（拒否条件）ごとにテストがあるかを確かめます。アクション型の `x-tests` のファイルのどこかの行に、validation の要件 ID とアクション型の API 名が単語として一緒に書かれていれば、テストがあるとみなします。オントロジー駆動開発では、`REQ-002 borrowItem: rejects an item that is already lent` のようにテストに名前を付けます。

```sh
oont coverage --strict ontology
```

オプション（`--root`、`--format`、`--strict`）とファイルの探し方は `oont trace` と同じです。`x-tests` にディレクトリを書いたときは、その中を再帰的に探します。

### 検査すること

| 問題 | 重大度 |
| --- | --- |
| アクション型の `x-tests` のどの行にも、validation の要件とアクション型が一緒に書かれていない。要件ごとに1件。 | 警告 |
| validation に `requirements` がない。 | 警告 |

`x-tests` がないアクション型と、`x-tests` のパスが1つでも存在しないアクション型は対象外です（`oont trace` が報告します）。`oont coverage` はテストのファイルを文字列として読むだけで、実行はしません。テストが本当に拒否を確かめているかは分かりません。

```text
$ oont coverage ontology
ontology/lending.oont.yaml: warning: validations[0] of actionTypes.borrowItem ("The item is available.") has no test that names REQ-002 with borrowItem.
1 file checked: 0 errors, 1 warning
```

JSON のレポートの形は `oont trace` と同じです。各問題には `severity`、`element`、`validation`（何番目か）、`requirement`（あるとき）、`message` が入ります。

## `oont commits`

オントロジーが、それを実装するコードより先にコミットされたかを確かめます。使うのは、オントロジー駆動開発でコミットに付ける `Ontology:` と `Requirements:` のトレーラーです。

```sh
oont commits origin/main..HEAD --ontology ontology/app.oont.yaml --code src
```

| オプション | 既定 | 意味 |
| --- | --- | --- |
| `<range>` | （必須） | 検査するコミット。`git rev-list` と同じ書き方で、たとえば `origin/main..HEAD`。マージコミットは対象外です。 |
| `--ontology <file>` | （必須） | リポジトリ内のオントロジーのファイル。作業ツリーではなく、各コミットの時点の内容を Git から読みます。 |
| `--code <path>` | （必須） | コードとみなすファイルかディレクトリ。複数あるときは繰り返します。 |
| `--since <commit>` | | このコミットより前は検査しません。トレーラーを付け始める前の履歴のために使います。 |
| `--format text` | ○ | 問題を1件1行で出し、最後に集計を1行出します。 |
| `--format json` | | JSON のレポートを標準出力に書きます。 |

パスはカレントディレクトリからの相対パスで、カレントディレクトリは Git リポジトリの中にある必要があります。`oont commits` はローカルの `git` を呼ぶだけで、fetch はしません。CI では履歴全体をチェックアウトしてください（GitHub Actions では `fetch-depth: 0`）。

### 検査すること

`--code` のパスを変えるコミットには、`Ontology:` トレーラーが必要です。

- `Ontology: none` は、挙動を変えないコミット（リファクタリング、テスト、依存の更新）であることを示します。`none` の後ろに理由を書いてかまいません。例：`Ontology: none (refactoring)`。
- それ以外は、要素を `<section>.<apiName>` の形でカンマ区切りに書きます。section は `objectTypes`、`interfaces`、`linkTypes`、`actionTypes` のどれかです。どの要素も、**1つ前のコミットの時点の**オントロジーにある必要があります。つまり、オントロジーの変更は前のコミットに入れておきます。同じコミットで足した要素は、そう分かるメッセージで報告します。
- 要素を書いたコミットには `Requirements:` トレーラーが必要で、どの ID も同じ時点のオントロジーの `requirements:` 台帳にある必要があります。

コードを変えないコミットにはトレーラーは要りません。トレーラーがあれば、そのコミット自身の時点のオントロジーで要素と ID を確かめます。

```text
$ oont commits origin/main..HEAD --ontology ontology/app.oont.yaml --code src
3f2a9c1 feat: return items: error: Ontology: actionTypes.returnItem was added in this commit; commit the ontology change before the code.
8b0d4e7 fix: borrow: error: Changes code but has no Ontology: trailer. Use Ontology: none for a change without behavior change.
5 commits checked: 2 errors
```

問題はすべてエラーです。JSON のレポートには、`problems[]` として `sha`、`subject`、`message` が並び、`summary` に `commits` と `errors` が入ります。

## `oont review-context`

変更をオントロジーに照らしてレビューするための材料（オントロジー駆動開発の AI レビュー）を書き出します。ローカルの `git` から作る決定論的な Markdown で、`oont` は LLM を呼びません。これをもとにエージェントか人がレビューします。

```sh
oont review-context origin/main..HEAD --ontology ontology/app.oont.yaml --code src -o review-context.md
```

| オプション | 既定 | 意味 |
| --- | --- | --- |
| `<base>..<head>` | （必須） | レビューする変更。両端が必要で、`...` は使えません。コミットの一覧からマージコミットは除きます。 |
| `--ontology <file>` | （必須） | リポジトリ内のオントロジーのファイル。 |
| `--code <path>` | オントロジー以外のすべてのファイル | コードの差分をこのファイルやディレクトリに絞ります。複数あれば繰り返します。 |
| `--since <commit>` | | これより前のコミットを一覧に入れません。 |
| `-o`、`--output <file>` | 標準出力 | Markdown をファイルに書きます。 |

パスはカレントディレクトリからの相対パスで、カレントディレクトリは Git リポジトリの中にある必要があります。

Markdown には次の節があります。

1. **Commits**：各コミットの件名と、`Ontology:`・`Requirements:` トレーラー（ないときは `(missing)`）。
2. **Ontology elements named in the commits**：名指しされた要素を、`<head>` の時点のオントロジーに書かれたとおりに（コメントと `x-` フィールドも含めて）引用したもの。
3. **Requirements**：トレーラーと名指しされた要素の要件 ID と、そのタイトル。
4. **Commits that claim no behavior change**：`Ontology: none` のコミット。
5. **Ontology diff** と **Code diff**：`<base>` と `<head>` の差分。

これを使ったレビューの手順は、エージェントスキルの[レビューガイド](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/skills/ontology-driven-development/references/ai-review.md)にあります。

## `oont export`

```sh
oont export summary room-booking.oont.yaml            # 標準出力へ
oont export tools room-booking.oont.yaml -o tools.json
```

- 種類（`tools`、`summary`、`turtle`）のあとに、ファイルを1つだけ指定します。
- `-o` がなければ標準出力に書きます。`-o <out>` を付けるとそのファイル（カレントディレクトリからの相対パス）に書き、既存のファイルは上書きします。
- 出力は、拡張機能の同名のエクスポートとまったく同じです。たとえば `examples/claude-code/object-ontology-mcp/delivery/` の配送サンプルに `oont export tools` を実行すると、同梱の `delivery-ops.tools.json` と1バイトも違わない出力になります。
- 診断は標準エラーに書きます。**ファイルにエラーがあると何も出力せず**、終了コード 1 で終わります。警告だけならエクスポートします。

```text
$ oont export summary room-booking.oont.yaml
room-booking.oont.yaml:85:20: error: Requirement "REQ-04" is not defined in requirements. [requirement-undefined]
room-booking.oont.yaml:10:3: warning: Requirement "REQ-005" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:11:3: warning: Requirement "REQ-006" is not referenced by any element. [requirement-unreferenced]
```

名前が `*.oont.yaml|yml|json` でなく、先頭のキーも `objectOntology` でないファイルは、中身を読む前に終了コード 2 で止まります（`validate` と同じ判定です）。

```text
$ oont export summary notes.yaml
oont: notes.yaml is not an Object Ontology file (expected *.oont.yaml|yml|json or a first key objectOntology).
```

要約の出力例は [ODD チュートリアル](../odd/tutorial-requirements-to-ontology.md#7-cli-で確かめる)にあります。

## 終了コード

| コード | 意味 |
| --- | --- |
| 0 | エラーなし。`--strict` のときは警告もなし。 |
| 1 | `validate`・`trace`・`coverage`：エラーがある（`--strict` のときはエラーか警告がある）。`commits`：問題のあるコミットがある。`export`：ファイルにエラーがあり、何も出力していない。 |
| 2 | コマンドを実行できなかった。使い方の誤り（未知のコマンド・オプション・形式・エクスポートの種類、引数の不足）、ファイルの読み書きができない、直接指定したファイルが Object Ontology ではない、指定したパスに Object Ontology のファイルが1つもない。`trace` と `coverage` では、YAML か JSON として解析できないファイルがある（`oont validate` で詳細を確かめてください）。`commits` と `review-context` では、Git のリポジトリの外にいる、範囲やコミットを Git が解決できない。`review-context` では、範囲が `<base>..<head>` の形でない。 |

終了コード 2 のときは、理由と使い方を標準エラーに表示します。

```text
$ oont validate notes.yaml
oont: notes.yaml is not an Object Ontology file (expected *.oont.yaml|yml|json or a first key objectOntology).

Usage:
  oont validate <path>... [--format text|json] [--strict]
  ...
```

終了コード 2 で出るほかのメッセージの例です。

```text
oont: Cannot read missing.oont.yaml: no such file or directory.
oont: No Object Ontology files (*.oont.yaml, *.oont.yml, *.oont.json) found in empty.
oont: Unknown format "xml". Use text or json.
oont: Unknown export "room-booking.oont.yaml". Use tools, summary or turtle.
oont: Unknown command "frobnicate".
```

## CI で使う

オントロジーを置いたフォルダーに `oont validate` を実行します。終了コードが 0 以外ならジョブが失敗します。参照されていない要件などの警告でもマージを止めたいときは、`--strict` を付けます。

npm に公開されるまでは、GitHub Actions のジョブでこのリポジトリから CLI をビルドできます。

```yaml
name: Ontology
on: [push, pull_request]
jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Build oont
        run: |
          git clone --depth 1 https://github.com/yaggytter/vscode-ontology-driven-development.git "$RUNNER_TEMP/odd"
          cd "$RUNNER_TEMP/odd" && npm ci && npm run build
      - name: Validate ontologies
        run: node "$RUNNER_TEMP/odd/packages/cli/bin/oont.js" validate docs/ontology --strict
```

`docs/ontology` は自分のパスに置き換えてください。エクスポートした結果をオントロジーと揃えておきたいときは、CI で作り直して差分があれば失敗させます。

```sh
oont export tools docs/ontology/room-booking.oont.yaml -o agent/tools.json
git diff --exit-code agent/tools.json
```

すべてのアクション型が実在するコードとテストを指しているかも確かめるには、リポジトリのルートをカレントディレクトリにして（または `--root` を付けて）`oont trace --strict` を足します。

```sh
oont trace --strict docs/ontology
```

すべての validation に、要件とアクションの名前を付けたテストがあるかを確かめるには、次を足します。

```sh
oont coverage --strict docs/ontology
```

プルリクエストでは、`oont commits` でオントロジーが先にコミットされたかを確かめます。`fetch-depth: 0` でチェックアウトしてから、次を実行します。

```sh
oont commits "$BASE_SHA..$HEAD_SHA" --ontology docs/ontology/room-booking.oont.yaml --code src
```

結果を別のツールで読むときは `--format json` を使い、`summary.errors` と `summary.warnings` を見てください。

## AI エージェントから使う

text 形式はエージェントにも読みやすく、終了コードでオントロジーが正しいかどうかが分かります。`CLAUDE.md` などに、たとえば次のように書いておきます。

```text
*.oont.yaml を編集したら `oont validate <ファイル>` を実行し、エラーをすべて直してから次に進むこと。
```

オントロジーをエージェントのコンテキストに渡したり、アクションをツールとして提供したりするときは、`oont export summary` と `oont export tools` を使います。[チュートリアル6](../ai/tutorial-6-object-ontology-ai-agents.md)と[チュートリアル8](../ai/tutorial-8-claude-code-object-ontology.md)をご覧ください。

## 関連ページ

- [Object Ontology 形式リファレンス](object-ontology-format.md)
- [チュートリアル：要件からオントロジーを作る](../odd/tutorial-requirements-to-ontology.md)
- [トラブルシューティング](troubleshooting.md#cli-oont)
