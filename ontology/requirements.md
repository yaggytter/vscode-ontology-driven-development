# 要件一覧（Ontology-Driven Development 拡張機能と `oont` CLI）

このリポジトリ自身をオントロジー駆動開発で進めるための要件一覧です。オントロジー [`odd-extension.oont.yaml`](odd-extension.oont.yaml) の `requirements:` 台帳と同じ ID を使います。台帳には見出しだけを書き、本文と受け入れ条件はここに書きます。

- 利用者向けの詳しい仕様は `docs/` にあります。各要件の「出典」がその場所です。
- このディレクトリは開発用で、VSIX には同梱しません（`docs/` に置かないのはそのためです）。
- 要件を足したら、同じ PR でオントロジーの要素から参照してください。CI は `oont validate --strict` で検証するので、参照されていない要件があると失敗します。

## 読み込みと診断

### REQ-001 Object Ontology のファイルを認識して読み込む
`*.oont.yaml`、`*.oont.yml`、`*.oont.json` を Object Ontology として読み込む。名前が違っても、無題の文書で最初のキーが `objectOntology` なら認識する。ふつうの `.yaml`・`.json` は対象にしない。
出典：`docs/ja/reference/object-ontology-format.md`（ファイル）

### REQ-002 Object Ontology の誤りを入力中に「問題」パネルへ出す
参照切れ、未知のフィールド、サンプルオブジェクトの主キー重複などを、文書を開いたときと編集したときに診断する。未知のフィールドがあっても読み込みは続ける。
出典：`docs/ja/reference/object-ontology-format.md`

### REQ-003 要件台帳と要件参照を検査する
台帳にない ID の参照はエラー、どこからも参照されない要件は警告にする。要件の診断にはコード（`requirement-undefined` など）を付ける。
出典：`docs/ja/reference/object-ontology-format.md`（要件の診断）

### REQ-004 `x-` 拡張フィールドを壊さない
`x-` で始まるキーは診断せず、図から編集しても消さず、要約・ツール定義・RDF には出力しない。
出典：`docs/ja/reference/object-ontology-format.md`（`x-` 拡張フィールド）

### REQ-005 Semantic Web の形式を読み込む
Turtle、TriG、N-Triples、Notation3、RDF/XML（OWL/XML）、JSON-LD を読み込み、図で表示できるようにする。
JSON-LD の `@context` や `@import` が URL を指していても、取りに行かない（NFR-001）。その文書はパースエラーとして示す（JSON-LD ではトリプルがひとつも表示されないことがある）。文脈は文書の中に書く。
出典：`docs/ja/reference/format-support.md`

### REQ-006 Turtle のテキスト編集を補助する
Turtle でアウトライン、ホバー、補完、シンボルの名前変更（F2）を提供する。
出典：`README.ja.md`（安全に編集する）

### REQ-007 アクション型に、利用者以外が実行するきっかけ（`trigger`）を書ける
アクション型の `trigger` に、システムが実行するときのきっかけを書く。`trigger` のないアクション型は、利用者（またはエージェント）が実行する。
- `trigger` はマッピングで、`kind`（`event`：何かが起きたとき、`schedule`：決まった時刻や間隔）と `description`（いつ実行するかの一行の説明）を持つ。どちらも必須。
- `kind` がない・値が違う、`description` がない・空・文字列でない、のどれかはエラー（1つの誤りに1件）。ほかのキーは未知のフィールドとして警告（`x-` は除く）。値のない `trigger:` は、書かなかったものとみなす。
- 要約（REQ-041）、ツール定義（REQ-040）、アクションパネル（REQ-012）に表示する。RDF には出力しない。
出典：`docs/ja/reference/object-ontology-format.md`（アクション型）。それまで `x-trigger` に書いていたものを正式なフィールドにした

### REQ-008 ルールに、その意味を平文で書ける（`description`）
ルール（`rules` の要素）の `description` に、`op`・`set` だけでは書けない意味を一行で書く。たとえば、条件付きで変える（必須パートがすべて埋まったときだけ）、計算した値を入れる（版を1つ上げる）、あれば上書きする、子を連鎖して消す、要素ごとに作る。
- 省略できる。書くなら空白だけでない文字列。空・空白だけ・文字列でないもの（数値、真偽値、リスト、マッピング）はエラー（1つの誤りに1件）で、ルールは残す。値のない `description:` は、書かなかったものとみなす。
- 要約（REQ-041）、ツール定義（REQ-040）、アクションパネル（REQ-012）に、そのルールの行に続けて表示する。RDF では、そのルールの `rdfs:comment` にする。
- ツールは `description` を解釈しない（validation の `expr` と同じく、人と AI が読むためのもの）。
出典：利用者の報告（ODD v0.8.1 の勧めに合わせて `x-` を減らしたプロジェクトで、`x-when`・`x-set`・`x-upsert`・`x-cascade`・`x-forEach` がドメインの意味なのに残った）。validation と trigger の `description` と同じ形にした

## 図

### REQ-010 オントロジーを図でプレビューする
スキーマビューとトリプルビューを切り替えられ、自動レイアウトに `fcose` と `dagre` を選べる。1つの文書に開くパネルは1つで、すでに開いていれば前面に出す。ソースを編集すると、設定した待機時間のあとに図が更新される。
出典：`README.ja.md`（探索する、設定）

### REQ-011 Inspector に要素の詳細と要件を表示する
選んだ要素のプロパティ、リンク、説明、実現する要件を表示する。広い画面では横に、狭いエディタグループではシートとして表示する。
出典：`README.ja.md`（図の使いやすさ）

### REQ-012 アクションパネルにアクション型の定義を表示する
パラメーター、変更内容、拒否条件（validation）、副作用、実行のきっかけ（`trigger`）、要件を表示し、関係する型を図で強調する。
出典：`README.ja.md`（Object Ontology の概要）

### REQ-013 ノードの配置を保存・復元し、JSON で書き出す
ドラッグした位置を文書とビューごとに保存し、開き直したときに復元する。配置はオントロジーのファイルに書かない。保存済みのレイアウトは JSON で書き出せる。
出典：`README.ja.md`（探索する）

### REQ-014 図を PNG で書き出す
出典：`README.ja.md`（探索する）

## 図からの編集と変換

### REQ-020 図からの編集は検証してから反映する
変更候補をメモリ上で作り、再パースし、意図した変更だけが起きていることを確かめてからソースに反映する。どこかで失敗したら、元の文書は変えない。
出典：`CONTRIBUTING.ja.md`（変更の進め方 3）、`README.ja.md`（安全に編集する）

### REQ-021 Turtle を図から編集できる
クラスと関係の作成、プロパティの追加と型の変更、ラベルと説明の編集、宣言の削除ができる（名前の変更はテキスト側の F2 で行う。REQ-006）。ほかの文から参照されている宣言を削除するときは、利用者に確認する。
出典：`docs/ja/learn/tutorial-2-editing-from-diagram.md`

### REQ-022 Object Ontology（YAML）を図から編集できる
オブジェクト型とリンク型の作成、プロパティの追加と型の変更、表示名と説明の編集、要素の削除ができる。YAML の該当箇所だけを書き換え、コメントを残す。
出典：`README.ja.md`（Object Ontology の概要）

### REQ-023 図から編集できない形式は、新しい文書に変換してから編集する
Turtle 以外の Semantic Web 形式は Turtle に、Object Ontology の JSON は YAML に変換する。変換結果は新しい無題の文書として開き、元のファイルは上書きしない。
出典：`docs/ja/learn/tutorial-3-importing-owl.md`、`docs/ja/reference/format-support.md`

## SPARQL

### REQ-030 開いているオントロジーに SPARQL 1.1 を実行する
SELECT、ASK、CONSTRUCT、DESCRIBE を実行し、結果をテキストで表示する。Object Ontology では RDF に変換したモデルに対して実行する。
出典：`docs/ja/learn/tutorial-4-sparql.md`

### REQ-031 SPARQL の結果を図に反映する
一致したものの強調（ハイライト）、一致しないものの淡色化（絞り込み）、反映しない、の3つから選べる。
出典：`README.ja.md`（SPARQLで検索する）

### REQ-032 SPARQL のサンプルクエリを用意する
Semantic Web 用と Object Ontology 用に、選んで実行するだけで試せるクエリを用意する。
出典：`README.ja.md`（SPARQLで検索する）

## エクスポート

### REQ-040 アクション型を AI エージェント用のツール定義として書き出す
JSON Schema 形式（MCP や function calling で使う形）で書き出す。要件 ID はツール定義に含めない。`trigger` があるアクション型は、そのきっかけを説明に含める。
出典：`docs/ja/ai/tutorial-6-object-ontology-ai-agents.md`

### REQ-041 LLM のコンテキストに入れる要約を書き出す
Markdown の要約。要件台帳があるときは `## Requirements` 節を付ける。`trigger` があるアクション型は、そのきっかけを書く。
出典：`docs/ja/ai/tutorial-6-object-ontology-ai-agents.md`

### REQ-042 Object Ontology を Turtle（OWL）として書き出す
出典：`docs/ja/reference/cli.md`

### REQ-043 拡張機能と CLI のエクスポート結果を一致させる
同じ入力からは、拡張機能のコマンドと `oont export` がまったく同じ内容を出す。両方とも `packages/core` の同じ関数を使う。
出典：`docs/ja/reference/cli.md`

## CLI

### REQ-050 `oont validate` でファイルとディレクトリをまとめて検証する
ディレクトリは再帰的に探して `*.oont.*` を検証する（`node_modules` とドットで始まるディレクトリは除く）。出力は text と json を選べ、`--strict` では警告も失敗にする。診断は拡張機能と同じ。
出典：`docs/ja/reference/cli.md`

### REQ-051 `oont` の終了コードを 0・1・2 に分ける
エラーなしは 0、エラーあり（`--strict` なら警告も）は 1、使い方やファイルの問題は 2。Object Ontology でないファイルを直接指定したときも 2。`oont trace` と `oont coverage` では、見つけたファイルが Object Ontology として読めない（YAML か JSON として解析できない）ときも 2 で、`oont validate` で詳細を見るよう伝える。
出典：`docs/ja/reference/cli.md`

### REQ-052 `oont trace` で実装とテストへのトレースを検査する
指定したファイルとディレクトリの Object Ontology と、`--code` で指定したコードを突き合わせる。オントロジーにはコードのパスを書かず、コードの `Ontology:` コメントを要素からコードへのトレースとみなす。
- `Ontology:` コメントは、行頭（空白は可）のコメント記号（`//`、`#`、`/*`、`*`、`--`、`<!--`、`;`）の直後に `Ontology:` がある行。その行に書いた `<section>.<apiName>`（section は objectTypes・interfaces・linkTypes・actionTypes）を、名指しした要素とする。
- テストのファイル（パス（カレントディレクトリの中ならそこからの相対パス、外なら `--code` で指定したディレクトリからの相対パス）に `test`・`tests`・`__tests__`・`spec` のディレクトリを含むか、名前が `*.test.*`・`*.spec.*`・`*_test.*`・`test_*`・`*Test.*`・`*Tests.*`）のコメントはテストへのトレース、それ以外は実装へのトレース。
- アクション型に、実装へのトレースかテストへのトレースがなければ警告。
- コメントで名指しした要素が、検査したどのオントロジーにもなければエラー（ファイルと行を示す）。
- `--code` のディレクトリは再帰的に探し、`node_modules` とドットで始まるディレクトリは探さない。`*.oont.*` のファイルとテキストでないファイルは、直接指定しても読まない。
- `--format json` では、要素ごとに実装とテストのファイルの一覧も出す（要素からコードを逆引きするのに使う）。
- `--code` がない、指定したパスが存在しない、見つけたオントロジーが読めないときは終了コード 2。出力は text と json を選べ、`--strict` では警告も失敗にする。終了コードは REQ-051 に従う。
- 検査の本体は `packages/core` に置く（拡張機能からも使えるように）。ファイルを読むだけで、ネットワークには接続しない。
出典：`docs/ja/reference/cli.md`（`oont trace`）。Q-003 から生まれた、ODD ガイドのゲート G2。オントロジーにコードのパスを書かないよう、`x-implementedBy` と `x-tests` をやめてコメントからたどる形に改めた

### REQ-053 `oont commits` でオントロジーが先にコミットされたかを検査する
Git のコミット範囲（例：`origin/main..HEAD`）の各コミットについて、`Ontology:` と `Requirements:` のトレーラーを検査する。マージコミットは対象外。
- `--code` で指定したパスを変えるコミットには、`Ontology:` トレーラーが必要。挙動を変えないコミットは `Ontology: none`（後ろに理由を書いてよい）と書く。
- `Ontology:` には要素を `<section>.<apiName>`（section は objectTypes・interfaces・linkTypes・actionTypes）でカンマ区切りに書く。
- コードを変えるコミットでは、書いた要素がそのコミットの1つ前の時点の `--ontology` のファイルにあること。同じコミットで足した要素はエラーにして、オントロジーを先にコミットするよう伝える。
- コードを変えないコミットでも、トレーラーがあれば検査する。このときは、そのコミット自身の時点のオントロジーで確かめる。
- `Ontology:` に要素を書いたコミットには `Requirements:` が必要。書いた ID は、同じ時点のオントロジーの要件台帳にあること。
- `--since <commit>` を付けると、そのコミットより前のコミットは検査しない（トレーラーを付け始める前の履歴のため）。
- 問題はすべてエラー。出力は text と json を選べる。終了コードは REQ-051 に従い、Git が使えない、リポジトリでない、範囲やコミットが解決できないときは 2。
- 検査の本体は `packages/core` に置き、CLI はローカルの `git` を呼ぶだけでネットワークには接続しない。
出典：`docs/ja/reference/cli.md`（`oont commits`）。Q-003 から生まれた、ODD ガイドのゲート G3

### REQ-054 `oont coverage` でバリデーションごとにテストがあるかを検査する
指定したファイルとディレクトリの Object Ontology について、アクション型のバリデーションごとに、名前で結び付いたテストがあるかを確かめる。
- バリデーションの各要件 ID について、そのアクション型を `Ontology:` コメントで名指しするテストのファイル（判定は REQ-052 と同じ）のどこかの行に、要件 ID とアクション型の API 名が単語として一緒に書かれていれば、テストがあるとみなす。スキルのテスト名の決まり（`REQ-002 reserveRoom: …`）に合わせた判定で、テストフレームワークには依存しない。
- 見つからなければ警告。要件を持たないバリデーションも警告（テストと結び付けられないため）。テストへのトレースがないアクション型は対象外（`oont trace` が報告する）。
- `--code` とコードの探し方、出力形式、`--strict`、終了コードは `oont trace` と同じ。
- 確かめるのは名前だけで、テストが正しいかは分からない。
出典：`docs/ja/reference/cli.md`（`oont coverage`）。Q-003 から生まれた、ODD ガイドのゲート G4

### REQ-055 `oont review-context` で AI レビューの材料を書き出す
Git のコミット範囲 `<base>..<head>` について、オントロジーに基づくレビュー（ODD ガイドのゲート G7）に渡す材料を Markdown で書き出す。
- 内容：各コミットの件名と `Ontology:`・`Requirements:` トレーラー、名指しされた要素の定義（`<head>` の時点の YAML の該当箇所）、関係する要件の ID とタイトル、`Ontology: none` を名乗るコミット、`--ontology` のファイルの差分、`--code` のパスの差分（省略時は `--ontology` のファイル以外のすべての差分。オントロジーの差分は別の節に出す）。
- オントロジーにない要素は、ないと明記する。
- LLM を呼ばず、ネットワークにも接続しない。同じ履歴からは同じ内容を出す。レビューの観点と指摘の形式はスキルに書き、エージェントが実行する。
- 標準出力か `-o` のファイルに書く。範囲が `<base>..<head>` の形でない、Git が使えない、範囲を解決できないときは終了コード 2。
出典：`docs/ja/reference/cli.md`（`oont review-context`）、`skills/ontology-driven-development/references/ai-review.md`

## サンプル

### REQ-060 サンプルオントロジーから始められる
コマンドからサンプルを選ぶと、無題の文書として開く。保存しなくても図と診断が使える。
出典：`docs/ja/getting-started.md`

## 横断的な要件

### NFR-001 ローカルで処理し、外部に送らない
拡張機能も CLI も、オントロジーの内容や利用状況を外部に送らない。テレメトリ、広告、アカウント機能、独自のネットワークサービスを持たない。SPARQL もエクスポートも LLM やネットワークを呼ばない。
出典：`PRIVACY.ja.md`

### NFR-002 UI と文書を英語と日本語で提供する
マニフェストの文言は `package.nls.json`・`package.nls.ja.json`、実行時の文言は `l10n/` の2ファイル、文書は `docs/en`・`docs/ja` と `*.ja.md` で対にする。
出典：`CONTRIBUTING.ja.md`（変更の進め方 5）

### NFR-003 テーマ、キーボード、狭い幅で使える
ライト・ダーク・ハイコントラストのテーマ、キーボード操作、幅の狭いエディタグループで使える UI にする。
出典：`CONTRIBUTING.ja.md`（変更の進め方 4）

## 確認事項

答えが出ていない問いです。答えが出たら、オントロジーか要件に反映して、ここから消します。

- **Q-001** SPARQL Update（INSERT/DELETE）を送ったときの挙動を仕様にするか。現状はパース済みのトリプルに対して実行するだけで、ソースは変わらない。拒否して明示的なエラーにすべきか。（関係：REQ-030、`runSparqlQuery`）
- **Q-002** ノード配置の保存先として、`workspaceState` 以外（サイドカー JSON など）を用意するか。`layoutStore.ts` のコメントに予定として残っている。（関係：REQ-013、`DiagramLayout`）
- **Q-003** 実装がオントロジーと合っているかの検証（ODD の「検証」工程）を、どこまで自動化するか。トレースの検査（コードの `Ontology:` コメントから、各アクション型に実装とテストがあり、名指しした要素が実在する）は REQ-052（`oont trace`）に、コミットのトレーラーとオントロジー先行の順序の検査は REQ-053（`oont commits`）に、バリデーションごとのテストの有無の検査は REQ-054（`oont coverage`）に、AI レビューの材料は REQ-055（`oont review-context`）にした。AI レビューそのものを CI で自動で動かすかは未定（このリポジトリでは手元で行う）。（関係：CLAUDE.md の運用、`guides/odd-workflow` の G3・G4）
