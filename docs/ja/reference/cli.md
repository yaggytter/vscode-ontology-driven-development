# CLI リファレンス（`oont`）

`oont` は、Object Ontology のファイルを VS Code の外で検証・エクスポートするコマンドです。ターミナル、CI、Claude Code などの AI コーディングエージェントから使えます。拡張機能と同じコアライブラリを使うので、診断もエクスポートの内容も拡張機能と同じです。例外は、複数のファイルを比べる [`namespace-shared`](object-ontology-format.md#お知らせ) だけで、これは `oont validate` だけが出します。

`oont` はローカルのファイルだけを扱います。ネットワークには接続せず、テレメトリも送りません。

## インストール

CLI は npm に **`@yaggytter/object-ontology-cli`**（コマンド名 `oont`）として公開しています。Node.js 22.12 以上が必要です。

```sh
npm install -g @yaggytter/object-ontology-cli
oont --help
```

プロジェクトごとに版を固定するときは、開発用の依存として入れて（`npm install -D @yaggytter/object-ontology-cli`）、`npx oont` で実行します。インストールせずに試すときは `npx -p @yaggytter/object-ontology-cli oont --help` です。

パーサー、検査、エクスポートの本体は、ライブラリ [`@yaggytter/object-ontology-core`](https://www.npmjs.com/package/@yaggytter/object-ontology-core) にあります。

## コマンド

```text
oont validate <path>... [--format text|json] [--strict]
oont trace    <path>... --code <path>... [--test <path>...] [--format text|json] [--strict]
oont coverage <path>... [--code <path>...] [--test <path>...] [--results <file>...] [--format text|json] [--strict]
oont commits  <range> --ontology <file> --code <path>... [--since <commit>] [--fail-on none] [--format text|json]
oont check    [--config <file>] [--commits <range>] [--format text|json]
oont impact   <old-file> <new-file> [--code <path>...] [--fail-on breaking|tools|untraced|requirements]... [--format text|json]
oont impact   <base>..<head> --ontology <file> [--code <path>...] [--fail-on ...]... [--format text|json]
oont questions <questions-file>... [--format text|json]
oont review-context <base>..<head> --ontology <file> [--code <path>...] [--since <commit>] [-o <out>]
oont export tools   <file> [--actions <name>,...] [-o <out>]
oont export summary <file> [-o <out>]
oont export turtle  <file> [-o <out>]
oont export states  <file> [--type <ObjectType.property>] [-o <out>]
oont export cases   <file> [--actions <name>,...] [-o <out>]
oont slice    <file> <name>... [--requirement <id>]... [--changed <base>..<head>] [--objects] [--format yaml|summary] [-o <out>]
oont [<command>] --help
oont --version
```

| コマンド | すること |
| --- | --- |
| `validate` | ファイルやディレクトリを検証し、診断を表示します。 |
| `trace` | すべてのアクション型が、そのコードとテストの `Ontology:` コメントで名指しされているかを確かめます。 |
| `coverage` | 各 validation が、アクションのテストに書かれているかを確かめます。`id` があればその名前で、なければ要件とアクション名で数えます。 |
| `commits` | 各コミットの `Ontology:` トレーラーの要素が、そのコミットより前からオントロジーにあるかを確かめます。 |
| `check` | `oont.config.yaml` に書いたとおりに、`validate`、`trace`、`coverage`、書き出したファイルの比較、`questions`、`commits` をまとめて回します。 |
| `impact` | オントロジーの変更が響くアクション型、要件、コード、エージェントのツールを一覧にします。 |
| `questions` | ファイルに書いた問いをオントロジーに聞き、人が確かめた答えと比べます。 |
| `review-context` | Git の範囲をオントロジーに照らしてレビューするための材料を Markdown で書き出します。 |
| `export tools` | エージェントが呼べるアクション型を、AI エージェント用のツール定義（JSON Schema）として書き出します。**ODD: アクションを AI エージェント用ツール定義 (JSON Schema) としてエクスポート...** と同じ内容です。 |
| `export summary` | LLM のコンテキストに入れる Markdown の要約を書き出します。**ODD: LLM コンテキスト用のオントロジー要約をエクスポート...** と同じ内容です。 |
| `export turtle` | RDF に変換したモデルを Turtle で書き出します。**ODD: Object Ontology を Turtle (OWL) としてエクスポート...** と同じ内容です。 |
| `export states` | モノの状態がアクションでどう移り変わるかを、Mermaid の文字で書き出します。**ODD: 状態遷移図 (Mermaid) をエクスポート...** と同じ内容です。 |
| `export cases` | アクション型の例を、実装のテストに流せる JSON で書き出します。 |
| `slice` | 指定した要素や要件に関係する部分だけを書き出します。 |
| `--help`、`-h` | 使い方を表示し、終了コード 0 で終わります。コマンドの後ろ（`oont validate --help`）でも同じで、コマンドは実行しません。 |
| `--version`、`-v` | CLI の版を表示します。 |

## `oont validate`

### オプション

| オプション | 既定 | 意味 |
| --- | --- | --- |
| `--format text` | 既定 | 診断を1行ずつ表示し、最後に集計を1行表示します。 |
| `--format json` | | JSON のレポートを標準出力に書きます。 |
| `--strict` | オフ | 警告も失敗として扱います（終了コード 1）。お知らせでは失敗にしません。 |

### 検証するファイル

- `<path>` にはファイルかディレクトリを指定します。複数指定できます。
- **ディレクトリ**を指定すると、その下を再帰的に探して `*.oont.yaml`、`*.oont.yml`、`*.oont.json` を検証します。`node_modules` と、名前が `.` で始まるディレクトリは探しません。名前が違うファイルは、先頭が `objectOntology:` でも対象になりません。
- **コマンドラインで直接指定したファイル**は、名前が `*.oont.*` か、最初のキーが `objectOntology` なら検証します（拡張機能が無題のドキュメントを判定するときと同じ規則です）。それ以外のファイルは使い方の誤りとして、終了コード 2 になります。
- ワイルドカードはシェルが展開します。`oont` 自身は展開しません。
- カレントディレクトリの下にあるファイルは相対パスで、それ以外は絶対パスで表示します。

### text 形式の出力

診断は1件1行で、`パス:行:列: 重大度: メッセージ [コード]` の形です。行と列は 1 から数えるので、VS Code のターミナルではクリックして該当箇所に移動できます。コードの意味は[診断の一覧](diagnostics.md)にあります。最後の行は、検証したファイル数とエラー・警告の件数です。お知らせがあれば、その件数も付きます（`, 1 info`）。このページの例では、[ODD チュートリアル](../odd/tutorial-requirements-to-ontology.md)のファイルの参照を1か所打ち間違えた（`REQ-04`）ものを使っています。

```text
$ oont validate room-booking.oont.yaml
room-booking.oont.yaml:88:20: error: Requirement "REQ-04" is not defined in requirements. [requirement-undefined]
room-booking.oont.yaml:12:3: warning: Requirement "REQ-005" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:13:3: warning: Requirement "REQ-006" is not referenced by any element. [requirement-unreferenced]
1 file checked: 1 error, 2 warnings
```

問題がなければ集計の行だけが出ます。

```text
$ oont validate packages/vscode/samples/room-booking.oont.yaml
1 file checked: 0 errors, 0 warnings
```

診断のメッセージは英語です。

### json 形式の出力

`--format json` を付けると、レポートを1つ出力します。`range` は開始と終了の位置で、行と列は 1 から数えます。`summary.info` は、お知らせがあるときだけ入ります。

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
              "line": 88,
              "column": 20
            },
            "end": {
              "line": 88,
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
              "line": 12,
              "column": 3
            },
            "end": {
              "line": 12,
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
              "line": 13,
              "column": 3
            },
            "end": {
              "line": 13,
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

コードの一覧と、それぞれの例と直し方は、[診断の一覧](diagnostics.md)にあります。

## `oont trace`

オントロジーからコードへのトレースを確かめます。オントロジーにはファイルのパスを書きません。コードの側がコメントでオントロジーを指し、`oont trace` がそれを読みます。

```ts
// Ontology: actionTypes.borrowItem (REQ-001, REQ-002)
export function borrowItem(item: Item, member: Member): void {
```

```sh
oont trace --strict ontology --code src
oont trace --format json ontology --code src --code test   # 要素ごとのファイルの一覧も出す
```

### オプション

| オプション | 既定 | 意味 |
| --- | --- | --- |
| `--code <path>` | 必須 | コメントを読むファイルかディレクトリ。複数あれば繰り返す。ディレクトリは再帰的に探し、`node_modules` とドットで始まるディレクトリは探さない。`*.oont.*` のファイルとテキストでないファイルは、直接指定しても読まない。 |
| `--test <path>` | なし | テストのファイルかディレクトリ。中のファイルは、名前にかかわらず、`--code` と重なっていても、テストのファイルとみなす。複数あれば繰り返す。 |
| `--format text` | ○ | 問題を1件1行で出し、最後に集計の行を出す。 |
| `--format json` | | JSON のレポートを標準出力に出す。 |
| `--strict` | オフ | 警告も失敗にする（終了コード 1）。 |

オントロジーのファイルとディレクトリの探し方は `oont validate` と同じです。

### 数えるコメント

行の最初の文字列がコメント記号（`//`、`#`、`/*`、`*`、`--`、`<!--`、`;`）で、その直後に `Ontology:` がある行を数えます。その行の `<section>.<apiName>`（section は `objectTypes`・`interfaces`・`linkTypes`・`actionTypes`）が、名指しした要素です。要件 ID などほかの文字列は無視します。文字列の中のように、行の途中にある `Ontology:` は数えません。

テストのファイルのコメントはテストへのトレース、それ以外のコメントは実装へのトレースです。パス（カレントディレクトリの中ならそこから、外なら `--code` のディレクトリからの相対パス）に `test`・`tests`・`__tests__`・`spec` のディレクトリを含むか、名前が `*.test.*`・`*.spec.*`・`*_test.*`・`test_*`・`*Test.*`・`*Tests.*` に一致するファイルを、テストのファイルとみなします。

### 検査すること

| 問題 | 重大度 |
| --- | --- |
| アクション型が、テスト以外のどのファイルのコメントにも名指しされていない（実装がない）。 | 警告 |
| アクション型が、どのテストのファイルのコメントにも名指しされていない（テストがない）。 | 警告 |
| コメントで名指しした要素が、検査したどのオントロジーにもない。 | エラー |
| コードの後ろに書いたコメントが、要素を名指ししている。数えないので、独立した行に書く。コメントより前に引用符がある行は、文字列とみなして調べない | お知らせ |

オブジェクト型・インターフェース・リンク型もコメントで名指しできますが、必須ではありません。`oont trace` はファイルを文字列として読むだけで、テストが本当にそのアクションを確かめているかは分かりません。

```text
$ oont trace ontology --code src
ontology/lending.oont.yaml: warning: actionTypes.returnItem has no tests: no test file has an Ontology: comment that names it.
src/lending/lend.ts:12: error: actionTypes.lendItem is not in the ontology.
1 file checked against 24 code files: 1 error, 1 warning
```

JSON のレポートには、オントロジーごとの `files[].problems[]`（`severity`、`kind`、`element`、`message`）、未知の要素を名指ししたコメントと、数えなかったコメントの `code[]`（`kind`・`path`・`line` 付き）、コメントで名指しされた要素ごとの実装とテストのファイルの `elements`（`implementedBy` と `tests`）、`files`・`codeFiles`・`errors`・`warnings`（お知らせがあれば `info` も）を持つ `summary` が入ります。要素のコードを探すには `elements` を使います。

## `oont coverage`

アクション型の validation（拒否条件）ごとにテストがあるかを確かめます。そのアクション型を `Ontology:` コメントで名指しするテストのファイルのどこかの行に、validation の要件 ID とアクション型の API 名が単語として一緒に書かれていれば、テストがあるとみなします。オントロジー駆動開発では、`REQ-002 borrowItem: rejects an item that is already lent` のようにテストに名前を付けます。

[`id`](object-ontology-format.md#validation) のある validation は、代わりに `borrowItem/onLoan` という名前が書かれているかで数えます。テストの名前を `REQ-002 borrowItem/onLoan: …` にすれば、どちらの数え方にも合います。そのため、`id` を足すと、テストの名前を直すまで警告が出ます。

```sh
oont coverage --strict ontology --code src
```

オプション（`--code`、`--test`、`--format`、`--strict`）、ファイルの探し方、テストのファイルの判定は `oont trace` と同じです。

### 検査すること

| 問題 | 重大度 |
| --- | --- |
| アクション型のテストのファイルのどの行にも、validation の要件とアクション型が一緒に書かれていない。要件ごとに1件。 | 警告 |
| `id` のある validation について、テストのファイルのどの行にも、アクション型と `id` をつないだ `borrowItem/onLoan` が書かれていない。 | 警告 |
| validation に `id` も `requirements` もない。 | 警告 |

どのテストのファイルにも名指しされていないアクション型は対象外です（`oont trace` が報告します）。そのうち validation があるものの数を、text の最後の行と JSON の `summary.uncheckedActionTypes` に必ず出します。テストが見つからなかった実行を、問題なしと見間違えないためです。警告ではなく、終了コードも変わりません。`--results` を付けるとすべてのアクション型を調べるので、text にこの行は出ず、JSON は 0 です。`oont coverage` はテストのファイルを文字列として読むだけで、実行はしません。テストが本当に拒否を確かめているかは分かりません。

```text
$ oont coverage ontology --code src
ontology/lending.oont.yaml: warning: validations[0] of actionTypes.borrowItem ("The item is available.") has no test that names REQ-002 with borrowItem.
1 file checked against 24 code files: 0 errors, 1 warning
0 action types with validations not checked (no test file names them)
```

### テストの結果で数える

テストのファイルに名前があっても、そのテストが合格するか、そもそも動くかは分かりません。テストの結果を `--results` で渡すと、合格したテストだけを数えます。

```sh
mkdir -p reports
node --test --test-reporter=junit --test-reporter-destination=reports/junit.xml
oont coverage --strict ontology --results reports/junit.xml
```

- `oont` はテストを動かしません。読むのは JUnit XML で、多くのテストツールが書き出せます。ファイルが複数あれば `--results` を繰り返します。
- テストの名前が、そのファイルに書かれている必要があります。Node.js と Vitest は、付けた名前をそのまま書きます。pytest では、パラメーターの `id` に書きます（`pytest.param(..., id="reserveRoom: ...")`）。Go では `t.Run` の名前に書きます。JUnit 5 では `@DisplayName` に書きます。Maven Surefire は、表示名を書く設定（`usePhrasedTestCaseMethodName`）を入れるまで、メソッド名を書きます。
- 名前の付け方は上と同じで、テストの名前か、そのグループの名前にあれば数えます。`Ontology:` コメントは要らず、すべてのアクション型を調べます。`--code` も要りません。付けても、数え方は変わりません。
- [例](object-ontology-format.md#例)にも1件ずつ、[`oont export cases`](#oont-export-cases) の `title` を名前に含む合格したテストが必要です。足りなければ、アクション型ごとに1件の警告にまとめます。
- 名前の合うテストが失敗か省略だけなら、そう書きます。1つでも合格していれば十分です。
- JUnit XML でないファイル、`DOCTYPE` のあるファイル、テストが1件もないファイルは、終了コード 2 です。

```text
$ oont coverage ontology --results reports/junit.xml
ontology/lending.oont.yaml: warning: validations[0] of actionTypes.borrowItem ("The item is available.") has only a failed test that names borrowItem/onLoan.
1 file checked against 24 test results (23 passed, 1 failed, 0 skipped): 0 errors, 1 warning
```

何も確かめていないテストも、合格として数えます。結果のファイルからは、どの版のコードで動かしたかも分かりません。CI では、同じジョブの中で作ってください。

### JSON のレポート

JSON のレポートには、`severity`、`element`、`validation`（番号）、`id` か `requirement`（あれば）、`message` を持つ `files[].problems[]` と、`oont trace` と同じ項目に `uncheckedActionTypes` を足した `summary` が入ります。`--results` を付けると、`summary.tests` に `passed`・`failed`・`skipped` の件数が入ります。例についての問題は、`validation` の代わりに、例の名前の一覧 `examples` を持ちます。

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
| `--fail-on none` | | [`Ontology: none` の確認](#ontology-none-の確認)のお知らせを、エラーにします。 |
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

### `Ontology: none` の確認

`Ontology: none` のコミットが、`Ontology:` コメントのあるファイルを変えていると、お知らせを出します。ファイル、コメントが名指しする要素、トレーラーに書かれた理由が並びます。コメントはコミットの前と後の両方で読むので、コメントごと消しても見つかります。テストのファイルは見ません。

```text
4c1d2aa refactor: borrow: info: Says Ontology: none, but changes code that implements the ontology: src/borrow.ts (actionTypes.borrowItem). Reason given: rename a variable.
```

申告が正しいこともあるので、コミットの中身を見て判断してください。お知らせは終了コードを変えません。失敗にしたいときは `--fail-on none` を付けます。**何も出なくても、申告が正しいとは限りません。** コメントのないファイルで挙動を変えても、見つかりません。

ほかの問題はすべてエラーです。JSON のレポートには、`problems[]` として `sha`、`subject`、`severity`、`message` が並び、`summary` に `commits`、`errors`、あれば `info` が入ります。

## `oont check`

設定ファイルに書いたとおりに、上の検査、書き出したファイルの比較、[`oont questions`](#oont-questions) をまとめて回します。CI に書くコマンドが1つで済み、検査の入れ忘れも防げます。

```sh
oont check                                  # カレントディレクトリの oont.config.yaml を読む
oont check --commits origin/main..HEAD      # コミットも検査する
```

### oont.config.yaml

```yaml
oontConfig: 1
ontology: [ontology]
code: [src]
tests: [test]
results: [reports/junit.xml]
strict: true
exports:
  - { kind: tools, ontology: ontology/room.oont.yaml, file: agent/tools.json, actions: [reserveRoom, cancelBooking] }
commits: { ontology: ontology/room.oont.yaml, since: 3a91ff4 }
```

| 項目 | 必須 | 意味 |
| --- | --- | --- |
| `oontConfig` | はい | このファイルの版。`1`。 |
| `ontology` | はい | ファイルとディレクトリ。`oont validate` と同じ。 |
| `code`、`tests`、`results` | いいえ | [`oont trace`](#oont-trace) と [`oont coverage`](#oont-coverage) の `--code`、`--test`、`--results` と同じ。`tests` には `code` が必要。 |
| `strict` | いいえ | 警告も失敗にする。省略すると `false`。 |
| `exports` | いいえ | [`oont export`](#oont-export) で書き出し、最新に保つファイル。`kind`（`tools`、`summary`、`turtle`、`states`、`cases`）、`ontology`（元のファイル）、`file`（書き出したファイル）、`actions`（`--actions` と同じ）、`type`（`export states` の `--type` と同じ）を書く。 |
| `questions` | いいえ | [`oont questions`](#oont-questions) のファイル：`[ontology/room.questions.yaml]`。 |
| `commits` | いいえ | `--commits` で使う。`ontology`（ファイル）と `since` は [`oont commits`](#oont-commits) と同じ。トレーラーを求めるパスが上の `code` より広いときは、`commits` の中にも `code` を書く（`[package.json, src]` など）。`failOn: [none]` は `--fail-on none` と同じ。 |

- パスは、設定ファイルのあるディレクトリから数えます。別のファイルを使うには `--config <file>` を付けます。上のディレクトリは探しません。
- 知らない項目や違う値があると、何も回さずに終了コード 2 で終わります。`result:` のような打ち間違いで、検査が黙って消えるのを防ぐためです。
- コマンドを書く場所はありません。`oont check` はテストを動かさないので、`npm test && oont check` のように、先にテストを動かします。
- ほかのコマンドは、このファイルを読みません。
- JSON Schema は [`packages/core/schemas/oont-config.schema.json`](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/packages/core/schemas/oont-config.schema.json) にあります。

### 回す検査

| 検査 | 回すとき |
| --- | --- |
| `validate`（[例](object-ontology-format.md#例)を式に流すことも含む） | いつも |
| `trace` | 設定に `code` がある |
| `coverage` | 設定に `code` か `results` がある |
| `exports`：メモリの中で書き出し直して比べる。ファイルは書き換えず、改行の違いは見ない。 | 設定に `exports` がある |
| `questions` | `questions` がある |
| `commits` | `--commits <range>` を付けた |

1つが落ちても、残りも回します。回さなかった検査は、合格と見間違えないように、理由と一緒に出します。

```text
$ oont check
exports:
  error: agent/tools.json is out of date. Run: oont export tools ontology/room.oont.yaml --actions reserveRoom,cancelBooking -o agent/tools.json

validate  1 file checked: 0 errors, 0 warnings
trace     1 file checked against 14 code files: 0 errors, 0 warnings
coverage  1 file checked against 22 test results (22 passed, 0 failed, 0 skipped): 0 errors, 0 warnings
exports   1 exported file compared: 1 problem
questions not run (no questions in the configuration)
commits   not run (no --commits <range>)
3 of 4 checks passed; failed: exports; not run: questions, commits
```

終了コードは、回せない検査があれば 2（`results` のファイルがないときなど）、なければ問題のある検査があれば 1、どちらもなければ 0 です。`strict` なら警告も問題に数えます。古い書き出しと、問いの答えの違いは、`strict` でなくても問題です。`--format json` では、各コマンドのレポートが `checks` に、検査の名前が `summary` の `passed`・`failed`・`couldNotRun`・`notRun` に入ります。

## `oont impact`

オントロジーの変更が何に響くかを一覧にします。アクション型、その要件、コード、エージェントのツールのうち、どこを見ればよいかが分かります。変更のよしあしや、条件が厳しくなったかどうかは判定しません。

```sh
oont impact old.oont.yaml new.oont.yaml
oont impact origin/main..HEAD --ontology ontology/app.oont.yaml --code src
```

| オプション | 既定 | 意味 |
| --- | --- | --- |
| `<old-file> <new-file>` | | 比べる2つの版のファイル。 |
| `<base>..<head>` | | Git の2つの版。`<head>` を、`<base>` から枝分かれした時点のコミットと比べます。そのあと `<base>` でほかの人がした変更は混ざりません。その時点にファイルがなければ、すべて追加として出します。 |
| `--ontology <file>` | （範囲のときは必須） | リポジトリ内のオントロジーのファイル。 |
| `--code <path>` | | `Ontology:` コメントを探す場所。数え方は [`oont trace`](#数えるコメント) と同じです。いまのファイルを読みます。複数あれば繰り返します。 |
| `--fail-on <種類>` | | 当てはまれば終了コード 1 にします。`breaking`（[印](#壊れる変更)の `breaks data` か `breaks tools` がある）、`tools`（ツール定義が変わった。順だけでも）、`untraced`（影響を受けるアクション型を名指しするコメントがない。`--code` が必要）、`requirements`（台帳の項目が変わったか消えた）。複数あれば繰り返します。 |
| `--format text\|json` | `text` | 出力の形式。 |

影響があるだけでは失敗になりません。`--fail-on` がなければ終了コードは 0 です。どちらかの版にエラーがあれば終了コード 2 なので、先にその版を `oont validate` で確かめてください。

```text
$ oont impact old.oont.yaml new.oont.yaml --code src
Changed (2)
  objectTypes.Room            properties.status.enum: added closed
  actionTypes.cancelBooking   validations.notStarted.description changed [behavior]

Affected action types (3)
  reserveRoom     expression (expression uses Room.status)
  cancelBooking   direct (changed itself)
  suspendRoom     direct (sets Room.status)

Requirements (6)
  REQ-001, REQ-002, REQ-003, REQ-004, REQ-007, REQ-008

Code (3)
  actionTypes.cancelBooking   src/booking/cancel.ts:8; tests: src/booking/cancel.test.ts:3
  actionTypes.reserveRoom     src/booking/reserve.ts:12; tests: src/booking/reserve.test.ts:3
  actionTypes.suspendRoom     (no comment names it)

Agent tools (1)
  cancelBooking   description changed

0 problems.
```

- **Changed** には、`x-` フィールド、コメント、レイアウトを除くすべての違いが出ます。並べ替えは変更とみなしません。ただし、ルールの順と、リストのプロパティの値の順は、意味を持ちうるので出します。validation は `id` で、なければ番号で指します。
- **Affected action types** には、つながりの確かさが付きます。

  | 確かさ | 意味 |
  | --- | --- |
  | direct | アクション自身が変わった。または、そのオブジェクトを受け取る・作る・変える・消す、プロパティに値を入れる、`allowedFrom` にそのプロパティを書いている、リンクを作る・消す、要件を名指しする。 |
  | indirect | 上と同じことを、インターフェースを通してする。 |
  | expression | validation の式が、そのプロパティかリンクを使う。[`exprLanguage: cel`](object-ontology-format.md#式) が必要です。 |
  | text match | ファイルに `exprLanguage` がなく、式に `.status` のような同じ言葉がある。別のオブジェクト型のものかもしれません。 |

- **名前の変わった要素**は、新しい版に [`renamedFrom`](object-ontology-format.md#名前を変える) があれば、1つの変更として出します。`looks renamed; write renamedFrom: Room` は、1つが消えて、中身の同じ別の1つが増えたという意味です。同じものかどうかを確かめてください。
- **Agent tools** は、`oont export tools` が書くツールを1つずつ比べたものです。ファイルの先頭に入るオントロジーの名前は比べません。`order only` は、中身は同じで順だけが違うという意味ですが、書き出したファイルは古くなっています。`removed (callers)` は、アクションは残っていて、エージェントが呼べなくなったという意味です。

### 壊れる変更

```text
$ oont impact old.oont.yaml new.oont.yaml --fail-on breaking
Changed (2)
  objectTypes.MeetingRoom   renamed from Room [breaks data]
  actionTypes.reserveRoom   parameters.purpose.required: false → true [breaks tools]

Affected action types (2)
  reserveRoom   direct (changed itself; takes MeetingRoom)
  suspendRoom   direct (modifies MeetingRoom; takes MeetingRoom)

Requirements (5)
  REQ-001, REQ-002, REQ-003, REQ-007, REQ-008

Agent tools (2)
  reserveRoom   description, inputSchema changed [breaks tools]
  suspendRoom   description, inputSchema changed

2 breaking changes (1 data, 1 tools).

1 problem: 2 breaking changes (1 data, 1 tools) (--fail-on breaking).
```

| 印 | 意味 | 付く変更 |
| --- | --- | --- |
| `breaks data` | すでにあるオブジェクトやリンクが、合わなくなるかもしれない。 | オブジェクト型・リンク型・プロパティが消えたか名前が変わった。`type` が変わった。`enum` が新しく付いたか、値が減った。プロパティが必須になったか、必須のプロパティが増えた。`primaryKey` が変わった。`cardinality` が `many` から `one` になった。リンクの端のオブジェクト型が変わった。 |
| `breaks tools` | 前のツール定義のとおりに呼ぶエージェントが、失敗するかもしれない。 | ツールが消えたか名前が変わった。入力が消えた、名前が変わった、型か受け取るオブジェクト型が変わった。入力が必須になったか、必須の入力が増えた。入力の `enum` が新しく付いたか、値が減った。 |
| `behavior` | 壊れはしないが、アクションの動きが変わる。 | アクションの条件、ルール、副作用、承認、きっかけ、実行できる状態。 |

印は、定義だけを比べて付けます。`oont` はデータを見ないので、`breaks data` は「移行が要るか確かめてください」という意味です。`unit`、インターフェース、リンクの端の名前の変更には、影響がありうるものでも印を付けません。`behavior` は壊れる変更には数えません。条件が厳しくなったかどうかも判定しません。`namespace` が変わると Turtle の IRI がすべて変わるので、そのことを1行で出します。

### JSON のレポート

JSON のレポートの中身も同じです。`old`、`new`、`changed`、`affected`（`via` は、何を通して影響するか）、`requirements`、`code` と `untraced`（`--code` があるときだけ）、`tools`、`toolListReordered`、`breaking`（データが合わなくなる要素の数と、壊れるツールの数）、`problems`（`--fail-on` に当てはまったもの）があります。ファイルが新しいとき、`old` は `null` です。`changed` の1件ごとに `breaks`（`data`、`tools`）と `behavior` があり、当てはまれば `renamedFrom` か `looksRenamedFrom` も付きます。

`affected` の1件ごとに、前と後の版でのアクション型の指紋 `fingerprint` が付きます。`{ "old": "1:74ff8a38b9aa", "new": "1:1545fde04408" }` のような形で、その版にアクション型がなければ `null` です。2つが同じなら、人が確かめる中身は変わっていません。

- **指紋に入るもの**：アクション型に書いた全部（説明文と例も）。ルールが入れるプロパティ、式が読むプロパティ、`allowedFrom` に書いたプロパティの `type`・`enum`・`required`・`unit`。ルールと式が使うリンクの、両端の型・名前・多重度。
- **入らないもの**：アクション型の名前、`displayName`、`requirements`、`renamedFrom`、`x-` の項目、使っていないプロパティ、型とプロパティの説明文、パラメーター・validation・`enum` の値の順、式の中の空白とコメント、`objects` のデータ（例が使うものも含む）。

コロンの前の数字は、`oont` が指紋の作り方を変えると変わります。違う数字の指紋は比べないでください。`exprLanguage: cel` がないファイルでは、式が読むプロパティが分からないので入らず、式は空白も含めて書いたとおりに比べます。オブジェクト型や `reversedBy` のアクション型など、アクション型の中で使っている名前を変えると、指紋も変わります。指紋で分かるのは変わったことだけで、正しいかどうかは分かりません。

CI では、`fetch-depth: 0` でチェックアウトします。

```sh
oont impact origin/main..HEAD --ontology ontology/app.oont.yaml --code src >> "$GITHUB_STEP_SUMMARY"
```

## `oont questions`

```text
oont questions <questions-file>... [--format text|json]
```

オントロジーが変わるたびに同じ問いを聞き、人が確かめた答えと比べます。「お金の額を変えられる操作はどれか」「取り消せないのに、エージェントが実行できる操作はどれか」といった問いは、1度なら簡単に答えられます。しかし、あとから足した操作で答えが変わっても、だれも気づかないことがあります。

```yaml
# ontology/room.questions.yaml
ontologyQuestions: 1
ontology: room.oont.yaml
questions:
  agentCannotUndo:
    ask: 取り消せないのに、エージェントが承認なしで実行できる操作はどれか
    find: actionTypes
    where: { reversible: false, callers: agent }
    without: [approval]
    expect: [cancelBooking]
  changesInUse:
    ask: 使用中の予約を、まだ変えられる操作はどれか
    find: actionTypes
    where: { modifies: Booking, allowedFrom: { Booking.status: [inUse] } }
    expect: []
```

```text
$ oont questions ontology/room.questions.yaml
agentCannotUndo: 取り消せないのに、エージェントが承認なしで実行できる操作はどれか
  new       checkIn
  After a person has checked them, write:
    expect: [cancelBooking, checkIn]

2 questions: 1 unchanged, 1 different
```

答えが正しいかどうかは判定しません。前に人が確かめた答えと同じかどうかだけを見ます。

### 問いのファイル

1つのファイルで、1つのオントロジーについて聞きます。名前は `<プロジェクト>.questions.yaml` を勧めます。JSON Schema は [`packages/core/schemas/ontology-questions.schema.json`](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/packages/core/schemas/ontology-questions.schema.json) にあります。

| 項目 | 必須 | 意味 |
| --- | --- | --- |
| `ontologyQuestions` | はい | このファイルの版。`1` だけです。 |
| `ontology` | はい | オントロジーのファイル。このファイルの場所から数えます。 |
| `questions` | はい | 問いの名前と、その下に次の項目。 |
| `ask` | はい | 人が読む問いの文章。ツールは読みません。 |
| `find` | はい | `actionTypes` か `properties`。 |
| `where`、`without` | どちらか | 選ぶ条件と、「書いていないこと」を求める項目。 |
| `expect` か `reviewed` | いいえ | 確かめた答え。どちらもない問いは不合格になり、確かめるための答えを表示します。 |

書ける条件は次のとおりです。

| `find` | `where` | `without` |
| --- | --- | --- |
| `actionTypes` | `sets`（`property: Booking.price` か `unit: JPY`。両方書くと、同じ項目が両方に当てはまるもの）、`creates`・`modifies`・`deletes`（型）、`allowedFrom`（`Booking.status: [reserved]`）、`callers`、`reversible`、`approval`（だれが：`requester`・`reviewer`）、`trigger`（`event`・`schedule`）、`requirements`（アクションか、その validation の要件） | `approval`、`allowedFrom`、`reversible`、`trigger` |
| `properties` | `objectType`、`type`、`unit` | `unit`、`enum`、`description` |

- 条件は、書いたものすべてに当てはまる必要があります。リストの中は、どれか1つで足ります。「〜でない」や式は書けないので、問いを2つに分けてください。
- `callers` を書いていないアクションは、`user` と `agent` とみなします。`reversible` を書いていないアクションは、`true` にも `false` にも当てはまりません。
- **`allowedFrom` を書いていないアクションは、できるものとして数えます**（その型のモノを変えるか消すとき）。出力には `(no allowedFrom)` と付きます。書き忘れが「できない」に見えるのを防ぐためです。
- アクションを探すとき、型の条件は、その型のインターフェース、それを実装する型、その型が実装する別のインターフェースにも当てはまります。1つのモノがそのどれでもありえて、どれへのルールでも変わるからです。項目の `unit` も同じです。ルールが `objectRef` の入力か、`as` を付けて作ったモノを指すときは、そのモノの型だけを見ます。その型がルールの型と合わないときは、両方の型を見ます。`find: properties` の `objectType` は、その項目を書いた型だけを指します。
- なるべく `property` より `unit` で聞いてください。`Claim.amount` について聞く問いは、新しい項目 `Claim.approvedAmount` を見つけません。

### 確かめた答え

- `expect: [cancelBooking]` は、名前だけを比べます。1つもないはずなら `[]` と書きます。
- `reviewed` は、アクションの中身の[指紋](#json-のレポート-1)も比べるので、条件や計算が変わったことに気づけます。お金の問いのように、中身まで人が読んだものに使います。

  ```yaml
  reviewed:
    pay: { fingerprint: "1:643546cae0da", on: 2026-12-02 }
  ```

  `on` は確かめた日です。省略でき、比べません。プロパティには指紋がないので、`expect` を使います。

| 出力 | 意味 |
| --- | --- |
| `new` | いまは当てはまるが、だれも確かめていない。 |
| `gone` | 確かめた答えにあるが、もう当てはまらない。名前か単位が変わったのかもしれません。 |
| `changed` | 名前は同じで、指紋が違う。 |
| `cannot ask` | 問いに書いた型、項目、状態、単位、要件がオントロジーにない。「0件」とは数えません。 |
| `no answer yet` | `expect` も `reviewed` もない。 |

`unit` を `unt` と書いたときのように、`oont` の知らない項目がオントロジーにあれば、答えが足りないかもしれないという注意を最初に出します。注意だけでは不合格にしないので、同じオントロジーに `oont validate --strict` も実行してください。

表の結果はどれも不合格で、終了コードは 1 です。人が見たあとに書く行を表示します。`oont` が自分で書くことはなく、まとめて認めるオプションもありません。読まずに通しやすくなるためです。**エージェントには、違いを見せてもらい、`expect` と `reviewed` を勝手に書き換えさせないでください。** ツールでは防げないので、プルリクエストでこのファイルの変更を見る人を決めておきます。

### 見つからないもの

- 書いていない問いと、オントロジーに書いていないこと。`unit` のない金額や、`set` になく `description` にだけ書いた変更など。
- リンクを作るか消すだけの操作。リンク型を聞く条件はありません。
- 確かめたときから間違っていた答え。
- コードがオントロジーのとおりに動くか。これは[例](object-ontology-format.md#例)とテストで確かめます。

### 問いの JSON 出力

`--format json` では、`files` にファイルごとの `path`、`ontology`、`warnings`（知らない項目の警告の行）、`questions` が入ります。オントロジーにエラーがあれば、`questions` の代わりに `errors` が入ります。`summary` は問いの件数です。問いごとの項目は次のとおりです。

| 項目 | 意味 |
| --- | --- |
| `name`、`ask`、`find` | ファイルに書いたもの。 |
| `status` | `same`、`different`、`noAnswer`、`cannotAsk` のどれか。 |
| `confirmedAs` | `expect` か `reviewed`。どちらもなければ項目ごとなし。 |
| `answer` | いま当てはまる名前のすべて。名前の順。 |
| `new`、`gone`、`changed` | 違い。 |
| `problems` | 聞けない理由。 |

`oont impact` は、2つの版を比べて、変更が響くものをすべて出します。`oont questions` は1つの版だけを見るので Git の履歴が要らず、確かめた答えとの違いだけを出します。`oont.config.yaml` に `questions` を書けば、[`oont check`](#oont-check) でも回ります。問いの対象のオントロジーは、`ontology` にも書いてください。`strict` が知らない項目を見つけるのは、そこに書いたファイルだけです。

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
5. **Impact of the ontology change**：同じ範囲についての [`oont impact`](#oont-impact) の一覧（コードの場所は除く）。どちらかの版にエラーがあれば、代わりにその理由を書き、ほかの節はいつもどおり書き出します。
6. **Ontology diff** と **Code diff**：オントロジーとコードの差分。

影響と差分は、`<base>` から枝分かれした点と `<head>` を比べます。枝を作ったあとに `<base>` に入ったほかの人の変更は出ません。浅い clone のように枝分かれの点が見つからなければ、終了コード 2 で終わります。

これを使ったレビューの手順は、エージェントスキルの[レビューガイド](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/skills/ontology-driven-development/references/ai-review.md)にあります。

## `oont export`

```sh
oont export summary room-booking.oont.yaml            # 標準出力へ
oont export tools room-booking.oont.yaml -o tools.json
```

- 種類（`tools`、`summary`、`turtle`、[`states`](#oont-export-states)、[`cases`](#oont-export-cases)）のあとに、ファイルを1つだけ指定します。
- `export tools` では、`--actions reserveRoom,cancelBooking` で、指定したアクション型だけをオントロジーに書いた順に出せます。アクション型にない名前と、[`callers`](object-ontology-format.md#callers) に `agent` を含まないアクション型は、使い方のエラー（終了コード 2）で、何も書き出しません。エージェントごとに、必要なツールだけを渡すときに使います。
- `-o` がなければ標準出力に書きます。`-o <out>` を付けるとそのファイル（カレントディレクトリからの相対パス）に書き、既存のファイルは上書きします。
- `tools`、`summary`、`turtle`、`states` の出力は、拡張機能の同名のエクスポートとまったく同じです。たとえば `examples/claude-code/object-ontology-mcp/delivery/` の配送サンプルに `oont export tools` を実行すると、同梱の `delivery-ops.tools.json` と1バイトも違わない出力になります。
- 診断は標準エラーに書きます。**ファイルにエラーがあると何も出力せず**、終了コード 1 で終わります。警告だけならエクスポートします。

```text
$ oont export summary room-booking.oont.yaml
room-booking.oont.yaml:88:20: error: Requirement "REQ-04" is not defined in requirements. [requirement-undefined]
room-booking.oont.yaml:12:3: warning: Requirement "REQ-005" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:13:3: warning: Requirement "REQ-006" is not referenced by any element. [requirement-unreferenced]
```

名前が `*.oont.yaml|yml|json` でなく、先頭のキーも `objectOntology` でないファイルは、検証する前に終了コード 2 で止まります（`validate` と同じ判定です）。

```text
$ oont export summary notes.yaml
oont: notes.yaml is not an Object Ontology file (expected *.oont.yaml|yml|json or a first key objectOntology).
```

要約の出力例は [ODD チュートリアル](../odd/tutorial-requirements-to-ontology.md#7-cli-で確かめる)にあります。

### `oont export states`

```sh
oont export states room-booking.oont.yaml                         # allowedFrom に出てくるプロパティのすべて
oont export states room-booking.oont.yaml --type Booking.status   # 1つだけ
```

アクションの [`allowedFrom`](object-ontology-format.md#実行できる状態)とルールから、モノの状態がどう移り変わるかを図にします。出力は [Mermaid](https://mermaid.js.org/) の文字です。`mermaid` のコードブロックに貼ると、GitHub では図になります。

```mermaid
stateDiagram-v2
  %% Booking.status
  [*] --> reserved: reserveRoom
  reserved --> cancelled: cancelBooking
  reserved --> inUse: checkIn
  reserved --> released: releaseNoShow
  %% No action leaves: inUse, cancelled, released
```

- `[*]` から出る線は作成、`[*]` へ入る線は削除です。状態を変えないアクションは、同じ状態に戻る線になります。
- ルールが状態にパラメーターを入れるとき（`status: $newStatus`）は、その `enum` の値すべてに線を引きます。
- `%% Not drawn (no allowedFrom)` は、状態を変えるのに、どの状態からかを書いていないアクションです。どの状態からでもできる、とは決めつけません。`%% Not drawn (sets no state)` は、状態を入れずにモノを作るアクションです。どちらも図には出ないコメントなので、文字のほうで読んでください。
- `%% No action leaves` は、ほかの状態へ出ていく線のない状態です。終わりの状態か、書き忘れです。`allowedFrom` がなくて描いていないアクションがあるときは `%% No drawn action leaves` と出ます。描いていないアクションが、その状態から出ていくかもしれません。
- プロパティが2つ以上あるときは、1つの図の中で枠に分けます。
- そのプロパティが `allowedFrom` に1つも出てこなければ、`-o` を付けても何も書きません。標準エラーに知らせて、終了コード 0 で終わります。

### `oont export cases`

```sh
oont export cases room-booking.oont.yaml -o test/cases.json
```

アクション型の[例](object-ontology-format.md#例)を JSON で書き出します。1件ずつ、実装のテストに流せます。拡張機能には、このコマンドはありません。

```json
{
  "caseFormat": 1,
  "ontology": "Meeting Room Booking",
  "links": [],
  "cases": [
    {
      "title": "reserveRoom/capacity: 定員より1人多い",
      "action": "reserveRoom",
      "callers": ["user", "agent"],
      "now": "2026-11-19T15:00:00+09:00",
      "input": { "room": "R-A", "attendees": 5 },
      "given": { "Room": [{ "roomId": "R-A", "capacity": 4 }], "Booking": [] },
      "expect": { "outcome": "rejected", "rejectedBy": ["capacity"] }
    }
  ]
}
```

| 項目 | 意味 |
| --- | --- |
| `links` | データの中で一覧になるリンク（`Order.tags` など）。順番を見ずに比べます。 |
| `title` | テストの名前。断る例には validation の `id` が入り、`oont coverage` が探す形になります。2つ以上なら `reserveRoom/(capacity, overlap): ...` です。 |
| `callers` | このアクションを実行できる相手。ファイルに書いていないときも入ります。 |
| `now`、`actor` | 例にあるときだけ入ります。 |
| `input`、`given` | `exampleDefaults` と `objects` を重ねた値。`given` には、すべての型のモノが全部入ります。リンクは片側にだけ書きます。`foreignKey` を持つ側、なければ `cardinality: one` の側、両端が同じなら `from` の側です。`foreignKey` があると、その側にプロパティとリンクの名前の両方が入り（`"roomId": "R-A", "room": "R-A"`）、つなぎも両方を返します。 |
| `expect.after` | 通る例で、`rules` を当てたあとのモノの全部。断る例では、データが `given` のまま変わらないのが正解です。 |
| `expect.ignore` | システムが決める `generated: true` のプロパティ（`Booking.bookingId` など）。比べる前に、両方から外します。 |
| `expect.afterOmitted` | `after` がない理由。ルールだけでは、あとのデータが決まらないときに入ります。ルールの `description` に条件が書いてある、消すモノにリンクがある、などです。 |

- 副作用は入りません。別にテストしてください。
- 例が1件もなければ `cases` は空になり、そのことを標準エラーに書きます。
- `--actions` を付けると、そのアクション型の例だけを書き出します。アクション型にない名前は、使い方のエラー（終了コード 2）です。
- どの例にもデータの全部が入るので、長いファイルになります。リポジトリに入れるより、テストの直前に作ることを勧めます。

自分で書くのは「つなぎ」です。`given` を入れ、自分のコードを呼び、結果をオントロジーの言葉で返します。Node.js と SQLite の見本が [`examples/cases-nodejs`](https://github.com/yaggytter/vscode-ontology-driven-development/tree/main/examples/cases-nodejs) にあります。つなぎに `expect` を渡さないでください。そのまま返すだけで合格できてしまいます。

このテストでわかるのは、実装が例と違うところです。例のない場合については、何もわかりません。

## `oont slice`

```sh
oont slice booking.oont.yaml reserveRoom                    # この操作に関係するもの
oont slice booking.oont.yaml --requirement REQ-003          # この要件に関係するもの
oont slice booking.oont.yaml Room Booking --objects         # 型を2つ。例のデータも
oont slice booking.oont.yaml --changed main..HEAD           # ブランチで変えたもの
oont slice booking.oont.yaml reserveRoom --format summary   # LLM のコンテキスト用の Markdown
```

大きなオントロジーは、人にもエージェントにも、全体を読むのが大変です。`oont slice` は、指定した要素に関係するものだけを、1つのオントロジーとして書き出します。このリポジトリのオントロジーでは、アクション1つの要約が全体の要約の1割ほどです。小さなファイルでは、あまり減りません。

```text
# Slice of booking.oont.yaml: objectTypes.Room. Do not edit; edit the source.
# Only in part: Member, Booking.
# Left out: the examples of suspendRoom.
```

**切り抜きは読むためのものです。** 直すのは元のファイルだけで、`oont` が切り抜きを元に書き戻すことはありません。

指定できるのは、オブジェクト型、インターフェース、リンク型、アクション型です。同じ名前の要素が2つあるときは、`linkTypes.bookingRoom` のように書きます。複数を指定すると、どれかに関係するものがすべて入ります。

| 指定するもの | 書いてあるまま入るもの |
| --- | --- |
| アクション型 | そのアクション、パラメーターとルールの型、ルールのリンク、条件が読むリンクとその先の型。 |
| オブジェクト型 | その型、つながるリンク、その型を作る・変える・消すアクションと、そのルールの型とリンク。 |
| インターフェース | そのインターフェースと、実装する型。 |
| リンク型 | そのリンク、両端の型、それを作る・消すアクション。 |
| `--requirement <id>` | その要件を参照する要素（validation での参照も含む）のそれぞれに関係するもの。 |
| `--changed <base>..<head>` | Git の範囲で変わった要素のそれぞれに関係するもの。`<head>` の時点のファイルから切り抜き、比べ方は [`oont impact`](#oont-impact) と同じです。消えた要素と、ほかの場所の変更（要件の見出し、例のデータ）は、先頭のコメントに名前だけ出ます。変わった要素がなければ、何も書かずに終了コード 0 で終わります。 |

- **ほかの型は、一部だけが入ります。** 相手がだれかを示すためのもので、表示名、主キー、切り抜きの中のリンクや条件に要るプロパティだけを持ちます。どの型が一部だけかは、先頭のコメントに出ます。
- 切り抜きの中で使っている要件とインターフェースも入ります。要素の説明、コメント、`x-` の項目は残ります。ファイル全体の説明と、いちばん外側の `x-` の項目は入りません。例のデータから落としたリンクの値は、先頭のコメントに端の名前が出ます。
- **`--objects` を付けなければ**、例のデータと、アクションの `examples` は入りません（例はデータを使うため）。付けると、書いてあるまま入った型のデータと、使うデータがすべてそろっている例が入ります。
- `reversedBy` のうち、切り抜きにないアクションの名前は落とし、コメントに書きます。
- `exprLanguage: cel` なら、条件の構文を読んで、使っているリンクを探します。ほかのファイルでは `.room` のようなリンクの端の名前を探すので、**見落とすことがあります**。
- 元のファイルにエラーも警告もなければ、切り抜きにもありません。元が JSON でも、YAML で書き出します。

知らない名前、どこからも参照されない要件、エラーのあるファイル、`-o` に元のファイルを指定したときは、何も書かずに終了コード 2 で終わります。オントロジーの*変更*が何に響くかは、[`oont impact`](#oont-impact) で調べます。

## 終了コード

| コード | 意味 |
| --- | --- |
| 0 | エラーなし。`--strict` のときは警告もなし。 |
| 1 | `validate`・`trace`・`coverage`：エラーがある（`--strict` のときはエラーか警告がある）。`commits`：エラーのあるコミットがある。`check`：問題のある検査がある。`impact`：`--fail-on` に書いたものが当てはまる。`questions`：答えが違う、聞けない問いか答えのない問いがある、またはオントロジーにエラーがある。`export`：ファイルにエラーがあり、何も出力していない。 |
| 2 | コマンドを実行できなかった。使い方の誤り（未知のコマンド・オプション・形式・エクスポートの種類、引数の不足）、ファイルの読み書きができない、直接指定したファイルが Object Ontology ではない、指定したパスに Object Ontology のファイルが1つもない。`trace`・`coverage`・`questions` では、YAML か JSON として解析できないファイルがある（`oont validate` で詳細を確かめてください）。`questions` では、問いのファイルに知らない項目があるか、項目が足りない。`commits`・`impact`・`review-context`・`slice --changed` では、Git のリポジトリの外にいる、範囲やコミットを Git が解決できない。`impact`・`review-context`・`slice --changed` では、範囲が `<base>..<head>` の形でないか、共通のコミットが見つからない。`impact` では、どちらかの版にエラーがある。`slice` では、ファイルにエラーがある、知らない名前を書いた、`-o` が元のファイルを指している。`check` では、使える `oont.config.yaml` がないか、回せない検査がある。 |

終了コード 2 のときは、理由と使い方を標準エラーに表示します。書き出し先に書けないときは、理由だけを表示します。ただし `oont check` は、設定ファイルが使えないときに使い方を表示せず、回せない検査があればレポートの中に書きます。例を示します。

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
oont: Unknown export "room-booking.oont.yaml". Use tools, summary, turtle, states or cases.
oont: Unknown command "frobnicate".
```

## CI で使う

オントロジーを置いたフォルダーに `oont validate` を実行します。終了コードが 0 以外ならジョブが失敗します。参照されていない要件などの警告でもマージを止めたいときは、`--strict` を付けます。

GitHub Actions のジョブの例です。

```yaml
name: Ontology
on: [push, pull_request]
jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 26
      # 自分の CI では、手元と同じ版に固定してください: @yaggytter/object-ontology-cli@<版>
      - run: npm install -g @yaggytter/object-ontology-cli
      - name: Validate ontologies
        run: oont validate docs/ontology --strict
```

`docs/ontology` は自分のパスに置き換えてください。エクスポートしたファイルを最新に保つには、下の設定ファイルの `exports` に書きます。

ほかの検査も回すには、[`oont.config.yaml`](#oont-check) を書き、テストのあとで1つのコマンドを実行します。プルリクエストでは、`fetch-depth: 0` でチェックアウトし、コミットの範囲を渡します。

```sh
npm test
oont check --commits "$BASE_SHA..$HEAD_SHA"
```

結果を別のツールで読むときは `--format json` を使います。`validate`・`trace`・`coverage` では、件数が `summary.errors` と `summary.warnings` に入ります。`oont check` では、検査の名前が `summary.failed` と `summary.couldNotRun` に、各コマンドのレポートが `checks` に入ります。

## AI エージェントから使う

text 形式はエージェントにも読みやすく、終了コードでオントロジーが正しいかどうかが分かります。`CLAUDE.md` などに、たとえば次のように書いておきます。

```text
*.oont.yaml を編集したら `oont validate <ファイル>` を実行し、エラーをすべて直してから次に進むこと。
```

オントロジーが大きいときは、作業する要素の[切り抜き](#oont-slice)を先に読ませます。オントロジーをエージェントのコンテキストに渡したり、アクションをツールとして提供したりするときは、`oont export summary` と `oont export tools` を使います。[チュートリアル6](../ai/tutorial-6-object-ontology-ai-agents.md)と[チュートリアル8](../ai/tutorial-8-claude-code-object-ontology.md)をご覧ください。

## 関連ページ

- [Object Ontology 形式リファレンス](object-ontology-format.md)
- [チュートリアル：要件からオントロジーを作る](../odd/tutorial-requirements-to-ontology.md)
- [トラブルシューティング](troubleshooting.md#cli-oont)
