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
- 診断の重さは、エラー、警告、お知らせ（`info`）の3つ。お知らせは、直さなくても使えるが知っておいたほうがよいこと。「問題」パネルでは「情報」として出す。
- Object Ontology のすべての診断にコード（`field-unknown` など）を付ける。1つのコードに1つの直し方が対応する。コードは公開の約束で、意味を変えない。コードごとの意味、悪い例、直し方を、診断の一覧（英語・日本語）に書く。「問題」パネルでは、コードを押すと一覧の該当箇所をブラウザーで開く（表示言語が日本語なら日本語版）。
- `namespace-ambiguous`（お知らせ）：`namespace` を省いていて、`name` に ASCII 以外の文字があるとき。省略時の namespace は `name` の英数字だけから作るので、「会議室予約」と「人事」のような別のオントロジーが同じ IRI になる。`namespace` を書くよう伝える。namespace の作り方は変えない（今の Turtle と SPARQL の IRI が変わるため）。
- 同じ文書からは、拡張機能と CLI が同じ診断を出す。例外は、複数のファイルを比べる `namespace-shared`（REQ-050）で、文書を1つずつ診断する拡張機能は出さない。
出典：`docs/ja/reference/object-ontology-format.md`、`docs/ja/reference/diagnostics.md`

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
- 要約（REQ-041）、ツール定義（REQ-040）、アクションパネル（REQ-012）に表示する。RDF では、アクション型から `oont:trigger` でつながる `oont:Trigger`（`oont:kind` と `rdfs:comment`）にする。
出典：`docs/ja/reference/object-ontology-format.md`（アクション型）。それまで `x-trigger` に書いていたものを正式なフィールドにした

### REQ-008 ルールに、その意味を平文で書ける（`description`）
ルール（`rules` の要素）の `description` に、`op`・`set` だけでは書けない意味を一行で書く。たとえば、条件付きで変える（必須パートがすべて埋まったときだけ）、計算した値を入れる（版を1つ上げる）、あれば上書きする、子を連鎖して消す、要素ごとに作る。
- 省略できる。書くなら空白だけでない文字列。空・空白だけ・文字列でないもの（数値、真偽値、リスト、マッピング）はエラー（1つの誤りに1件）で、ルールは残す。値のない `description:` は、書かなかったものとみなす。
- 要約（REQ-041）、ツール定義（REQ-040）、アクションパネル（REQ-012）に、そのルールの行に続けて表示する。RDF では、そのルールの `rdfs:comment` にする。
- ツールは `description` を解釈しない（validation の `expr` と同じく、人と AI が読むためのもの）。
出典：利用者の報告（ODD v0.8.1 の勧めに合わせて `x-` を減らしたプロジェクトで、`x-when`・`x-set`・`x-upsert`・`x-cascade`・`x-forEach` がドメインの意味なのに残った）。validation と trigger の `description` と同じ形にした

### REQ-009 アクション型に、呼べる相手（`callers`）を書ける
アクション型の `callers` に、そのアクションを呼べる相手を書く。`trigger`（いつ実行するか）とは別の問いで、`trigger` があるだけではエージェント用のツール定義から外さない。
- 値は `user`（人が画面などから）、`agent`（AI エージェントがツールとして）、`system`（システムが自分で）のリスト。省略したら `[user, agent]` とみなす。値のない `callers:` は、書かなかったものとみなす。
- 空のリスト、知らない値、リストでないものはエラー。同じ値の繰り返しは警告。エラーのある `callers` では、読めた値だけを使う（書き間違いでエージェントに渡らないようにするため）。`agent` を含むアクション型が1つもなくても、診断は出さない。
- ツール定義（REQ-040）には、`agent` を含むアクション型だけを出す。
- 要約（REQ-041）、アクションパネル（REQ-012）、Turtle（`oont:callers`、値ごとに1つ）には、書いたアクション型にだけ出す。アクションパネルでは、`agent` を含まないアクション型がツール定義に出ないことも示す。
- 「総務だけ」のような業務上の権限は書かない（validation に書く）。`oont` は呼び出しを止めない。止めるのは実装。
出典：`docs/ja/reference/object-ontology-format.md`（アクション型）。会議室予約のサンプルで、システムが定期的に実行する `releaseNoShow` が、エージェント用のツールとしても出ていた

## 図

### REQ-010 オントロジーを図でプレビューする
スキーマビューとトリプルビューを切り替えられ、自動レイアウトに `fcose` と `dagre` を選べる。1つの文書に開くパネルは1つで、すでに開いていれば前面に出す。ソースを編集すると、設定した待機時間のあとに図が更新される。
出典：`README.ja.md`（探索する、設定）

### REQ-011 Inspector に要素の詳細と要件を表示する
選んだ要素のプロパティ、リンク、説明、実現する要件を表示する。広い画面では横に、狭いエディタグループではシートとして表示する。
出典：`README.ja.md`（図の使いやすさ）

### REQ-012 アクションパネルにアクション型の定義を表示する
パラメーター、変更内容、拒否条件（validation）、副作用、実行のきっかけ（`trigger`）、要件を表示し、関係する型を図で強調する。変更内容には、`set` の値も `status = cancelled` の形（REQ-040）で表示する。
出典：`README.ja.md`（Object Ontology の概要）

### REQ-013 ノードの配置を保存・復元し、JSON で書き出す
ドラッグした位置を文書とビューごとに保存し、開き直したときに復元する。配置はオントロジーのファイルに書かない。保存済みのレイアウトは JSON で書き出せる。探索では、保存した位置に置くとほかのカードと重なるとき（別の起点の図で保存した位置とぶつかる、以前の版で全部のノードが1点に重なって保存された、など）は使わず、そのノードを重ならない場所に配置し直す。
出典：`README.ja.md`（探索する）

### REQ-014 図を PNG で書き出す
出典：`README.ja.md`（探索する）

### REQ-015 トリプルビューで、起点からたどってグラフを探索する
トリプルビューは「探索」と「すべて」の2つの表示を持ち、初期は「探索」にする（それまでの「コンパクト表示」の切り替えを置き換える）。「すべて」は、パースしたトリプルをそのまま全部描く。
- **起点**：探索は1つの起点から始める。起点にできるのは、図で選んだ要素、検索で見つけた要素、SPARQL の結果の要素。ただし探索で描ける要素に限る（リテラルと、文書の中でほかを指さない標準語彙の IRI（`xsd:string` など）は描かない。Object Ontology では例のオブジェクトとそのクラスだけ）。起点を決めると、起点と、それに辺1本でつながる要素だけを描く。いまの図と共通のノードがない起点に変えたときは、初めから並べ直し、カードを重ねない。起点がないときは、図の代わりに起点の候補を、つながりの多い順に一覧で出す。
- **広げる・戻る**：ノードをクリックするか、選んで Enter を押すと、そのノードに辺1本でつながる要素を足す。描いてあるノードは動かさず、足したノードだけを配置する。起点と、まだ描いていない隣がないノードは、広げても何も変わらず、「戻る」の履歴にも積まない。直前の操作（起点の変更か、広げたこと）は「戻る」で取り消せる。
- **値**：リテラルはノードにせず、主語のノードのカードに「述語: 値」の行として書く。
- **型**：`rdf:type` はカードに型名の札として書き、札を押すとそのクラスを起点にする。文書の中で探索に描けないクラス（`skos:Concept` など）の札は、名前を見せるだけで押せない。
- **スキーマの文**：`rdfs:domain`、`rdfs:range`、`rdfs:subClassOf`、`rdfs:subPropertyOf` の辺は初期は描かず、切り替えで描ける（スキーマはスキーマビューで見る）。
- **まとめる**：1つのノードから同じ述語・同じ向きの辺が多いときは「+N 件」の1つにまとめ、押すと広げる。
- **隣接の一覧**：選んだノードの出ていく辺と入ってくる辺を、述語ごとに一覧で出す。行を押すと、その先の要素を起点にする。描いてある要素の行と「+N 件」のまとまりは、一覧からも広げられる。
- **Object Ontology**：「探索」は例のオブジェクト（`objects:`）とそのリンクを対象にし、形式の定義（プロパティ、リンクの端、パラメーターなど）は描かない。それらは「すべて」で見る。
- **ほかの機能との関係**：SPARQL の結果（REQ-031）は、カードの行に入った値に一致したときも、そのカードを強調する。配置の保存（REQ-013）は探索でも働き、起点の変更・広げる・戻るのどれで描いたノードの位置も保存する。キーボードだけで起点の選択・広げる・戻るができ、一覧から起点を選んだあともそのまま続けられる。閉じている Inspector にはフォーカスを移さず、画面をずらさない。狭い幅では隣接の一覧をシートで出す（NFR-003）。文言は英語と日本語（NFR-002）。
出典：利用者からの要望（トリプルビューがナレッジグラフとして追いにくい）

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
Semantic Web 用と Object Ontology 用に、選んで実行するだけで試せるクエリを用意する。新しいクエリは一覧の最後に足し、今ある番号を変えない。
出典：`README.ja.md`（SPARQLで検索する）

## エクスポート

### REQ-040 アクション型を AI エージェント用のツール定義として書き出す
JSON Schema 形式（MCP や function calling で使う形）で書き出す。要件 ID はツール定義に含めない。`trigger` があるアクション型は、そのきっかけを説明に含める。
- ルールの `set` は、値も説明に含める。書き方は `項目 = 値` で、要約とアクションパネルも同じ関数を使う。パラメーターの値は `$名前`。文字（日本語を含む）・数字・`_ . : + -` だけの値はそのまま、ほかの値と空の文字列は JSON の文字列として引用符で囲む。YAML の `0` と `"0"` は区別しない。
- リンクを作る・消すルールは、両端の型と、つなぐパラメーターを `(Booking $bookingId → Member $organizer)` の形で書く。要約も同じ。
- validation の式（`expr`）は含めない。長くなるため、説明文だけにする。
- `callers`（REQ-009）に `agent` を含まないアクション型は出さない。
- `oont export tools` では、`--actions a,b` で指定したアクション型だけを、オントロジーに書いた順で出せる。オントロジーにない名前、`callers` に `agent` を含まないアクション型、空の名前、`tools` 以外のエクスポートでの指定は、使い方のエラー（終了コード 2）で、何も書き出さない。
出典：`docs/ja/ai/tutorial-6-object-ontology-ai-agents.md`

### REQ-041 LLM のコンテキストに入れる要約を書き出す
Markdown の要約。要件台帳があるときは `## Requirements` 節を付ける。`trigger` があるアクション型は、そのきっかけを書く。
- ルールの `set` の値と、リンクの両端を、REQ-040 と同じ書き方で書く。
- validation の式（`expr`）を、説明文の次の行に `expr:` を付けて書く。式のない validation には行を足さない。複数行の式は改行を残し（1行につなぐと、行末のコメントが後ろの式を消すため）、2行目からの字下げをそろえる。
出典：`docs/ja/ai/tutorial-6-object-ontology-ai-agents.md`

### REQ-042 Object Ontology を Turtle（OWL）として書き出す
VS Code の SPARQL（REQ-030）も、同じ変換の結果に対して実行する。
- ルールの `set` の1項目ごとに `oont:Assignment` を作り、ルールから `oont:assignment` でつなぐ。`oont:property` に項目、決まった値なら `oont:value`（項目の型のリテラル）、パラメーターなら `oont:valueParameter` を持つ。項目だけを示す `oont:sets` も残す。
- validation ごとに `oont:Validation` を作る（要件を書いていないものにも）。式があれば、前後の空白を除いて `oont:expr` に入れる。
- これで「予約を取消にする操作はどれか」に SPARQL で答えられる。
出典：`docs/ja/reference/cli.md`

### REQ-043 拡張機能と CLI のエクスポート結果を一致させる
同じ入力からは、拡張機能のコマンドと `oont export` がまったく同じ内容を出す。両方とも `packages/core` の同じ関数を使う。
- 書き出し元にエラーの診断があれば、どちらも何も書き出さない。読めなかった部分（書き間違えた承認の条件など）が、気付かれないまま抜けるのを防ぐため。拡張機能はエラーの件数を示して「問題」パネルを案内し、CLI は診断を標準エラーに書いて終了コード 1 で終わる。警告だけなら書き出す。
出典：`docs/ja/reference/cli.md`

### REQ-044 元に戻せない操作と、承認が要る操作を宣言できる（`reversible`・`reversedBy`・`approval`）
アクション型に、実行したら元に戻せるかと、実行の前にだれの承認が要るかを書く。どれも省略でき、省略は「宣言なし」で、「元に戻せる」「承認は要らない」とは読まない。宣言のないアクション型の出力は変えない。
- `reversible` は真偽値。`false` は、オントロジーのどのアクションでも元に戻せないこと。
- `reversedBy` は、元に戻すアクション型の API 名の空でないリスト。`reversible: true` のときだけ書ける。ない名前、自分の名前、`reversible: true` のない `reversedBy` はエラー。戻すアクションが本当に元の状態に戻すかは確かめない。
- `approval` は `by` と `description`（何を確かめるか。空白だけは不可）を持つマッピングで、どちらも必須。`by` は `requester`（頼んだ本人が確かめる）か `reviewer`（本人ではない人が承認する）。ほかの値はエラー。
- `approval` と `trigger` の両方があれば警告（システムが実行するのに、人の承認を待つことになるため）。
- 値のない `reversible:`・`reversedBy:`・`approval:` は、書かなかったものとみなす。
- ツール定義（REQ-040）の説明に、`reversible: false`、`reversedBy`、`approval` を `Trigger` の行の前に出す。`reviewer` のときは、利用者本人の確認では足りないと書く。
- `reversible` か `approval` を書いたアクション型には、MCP のツール注釈 `destructiveHint` も出す。「元に戻せるか」ではなく「追加だけか」を表す注釈なので、ルールから決める。`modifyObject`・`deleteObject`・`deleteLink` が1つでもあれば `true`、`createObject`・`createLink` だけなら `false`、ルールがなければ出さない。
- 要約（REQ-041）、アクションパネル（REQ-012）、Turtle（`oont:reversible`、`oont:reversedBy`、`oont:approvalBy`、`oont:approvalDescription`）にも出す。
- 宣言は、エージェントと実装者に伝えるもので、`oont` は実行を止めない。止めるのは実装。
出典：`docs/ja/reference/object-ontology-format.md`（アクション型）。MCP 仕様書 2026-07-28 版の `ToolAnnotations`。オントロジーに「人に確かめてから」と書く場所がなく、エージェントが自分の判断で止まったり進んだりしていた

## CLI

### REQ-050 `oont validate` でファイルとディレクトリをまとめて検証する
ディレクトリは再帰的に探して `*.oont.*` を検証する（`node_modules` とドットで始まるディレクトリは除く）。出力は text と json を選べ、`--strict` では警告も失敗にする。診断は拡張機能と同じ（`namespace-shared` を除く）。
- お知らせ（`info`）は、text では `info:`、json では `"severity": "info"` で出す。`--strict` でも終了コードには影響しない。集計には、お知らせがあるときだけ件数を足し（text は `1 info`、json は `summary.info`）、ないときの出力は変えない。
- `namespace-shared`（お知らせ）：検証したファイルのうち2つ以上の `namespace` が同じとき（省略時に作った値も含む）。該当するファイルごとに1件、相手のファイル名と一緒に出す。相手が4つ以上なら、3つと残りの数を出す。YAML か JSON として解析できないファイルは比べない（`namespace` の行が読めていないことがあるため）。
出典：`docs/ja/reference/cli.md`

### REQ-051 `oont` の終了コードを 0・1・2 に分ける
エラーなしは 0、エラーあり（`--strict` なら警告も）は 1、使い方やファイルの問題は 2。Object Ontology でないファイルを直接指定したときも 2。`oont trace` と `oont coverage` では、見つけたファイルが Object Ontology として読めない（YAML か JSON として解析できない）ときも 2 で、`oont validate` で詳細を見るよう伝える。
どのサブコマンドでも、`--` より前に `--help` か `-h` があれば、ほかの引数に誤りがあっても実行せず、使い方を標準出力に出して 0 で終わる。
出典：`docs/ja/reference/cli.md`

### REQ-052 `oont trace` で実装とテストへのトレースを検査する
指定したファイルとディレクトリの Object Ontology と、`--code` で指定したコードを突き合わせる。オントロジーにはコードのパスを書かず、コードの `Ontology:` コメントを要素からコードへのトレースとみなす。
- `Ontology:` コメントは、行頭（空白は可）のコメント記号（`//`、`#`、`/*`、`*`、`--`、`<!--`、`;`）の直後に `Ontology:` がある行。その行に書いた `<section>.<apiName>`（section は objectTypes・interfaces・linkTypes・actionTypes）を、名指しした要素とする。
- テストのファイル（パス（カレントディレクトリの中ならそこからの相対パス、外なら `--code` で指定したディレクトリからの相対パス）に `test`・`tests`・`__tests__`・`spec` のディレクトリを含むか、名前が `*.test.*`・`*.spec.*`・`*_test.*`・`test_*`・`*Test.*`・`*Tests.*`）のコメントはテストへのトレース、それ以外は実装へのトレース。
- アクション型に、実装へのトレースかテストへのトレースがなければ警告。
- コメントで名指しした要素が、検査したどのオントロジーにもなければエラー（ファイルと行を示す）。
- `--code` のディレクトリは再帰的に探し、`node_modules` とドットで始まるディレクトリは探さない。`*.oont.*` のファイルとテキストでないファイルは、直接指定しても読まない。
- 行の途中の `Ontology:` コメントはトレースに数えず、お知らせ（`ignoredComment`）でファイルと行を示す。コメント記号と `Ontology:` の後ろに要素の名前があり、その前に引用符（`"`・`'`・`` ` ``）がない行だけ。`oont coverage` では出さない（同じコメントを2度知らせないため）。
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
- 対象外のうち、バリデーションがあるアクション型の数を、text と json の両方に必ず出す（0 のときも）。テストが見つからずに何も調べなかったことに気づけるようにするため。警告にはせず、`--strict` でも終了コードは変えない。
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
コマンドからサンプルを選ぶと、無題の文書として開く。保存しなくても図と診断が使える。Object Ontology のサンプルのうち、カフェ、設備保全、会議室予約は、式を CEL で書いてあり（`exprLanguage: cel`）、式の診断は出ない。配送と問い合わせ対応は `examples/claude-code` に同じ内容の写しがあり、そのサーバーが式の文字列で確認処理を探すので、まだ CEL にしていない。
出典：`docs/ja/getting-started.md`

## 書いた値の検査

どれもオントロジーの中の食い違いを知らせるもので、値が業務として正しいかは調べない。今あるファイルに新しく出る診断は、最初の版ではお知らせ（`info`）にし、次の版でエラーか警告に上げる。

### REQ-070 作ったばかりのモノを `as` で指し、システムが決める値に `generated` を付ける
- `createObject` のルールに `as: newBooking` と書くと、後のルールの `object`・`from`・`to` と、`set` の値（`$newBooking`。主キーの値になる）から、作ったモノを指せる。名前は API 名と同じ規則。
- `as` が `createObject` 以外にある、名前の形が違う、同じアクションのパラメーターやほかの `as` と名前が重なる、作る前（自分のルールを含む）に使う、のどれかならエラー（`rule-alias-invalid`）。
- 今までの書き方も認める。前の `createObject` が主キーに `$bookingId` を入れていれば、`from: bookingId` は作ったばかりの Booking を指す。
- プロパティの `generated: true` は、作るときにシステムが値を決めること。`set` になくてよく、`set` に書いたら警告（`generated-property-set`）。どう決めるかは書かない。省略は「宣言なし」。
- 要約とツール定義では `createObject Booking as newBooking`、アクションパネルでも同じ形にする。Turtle ではルールに `oont:as`。`set` の値が `$newBooking` なら、`oont:Assignment` から `oont:valueRule` で作ったルールを指す。
- `generated` は、要約に `generated by the system`、Turtle に `oont:generated true`、Inspector にプロパティの行の印として出す。ツール定義には出さない（入力ではないため）。
- `as`・`generated` を使わないファイルの出力は変えない。
出典：`docs/ja/reference/object-ontology-format.md`（プロパティ、ルール）。採番をシステムがするとき、主キーの書き忘れと見分ける方法がなかった

### REQ-071 変更の対象とリンクの両端を検査する
どれもお知らせ。
- `rule-reference-type`：`object`・`from`・`to` の指すものの型が、`objectType` やリンクの端の型と違う。インターフェースは、実装する型と合うとみなす。
- `rule-object-missing`：`modifyObject`・`deleteObject` に `object` がない。`rule-end-missing`：リンクのルールに `from` か `to` がない。
- `create-key-unset`、`create-required-unset`：`createObject` で、主キーか `required: true` のプロパティが埋まらない。`generated` のプロパティと、同じアクションの `createLink` が埋める外部キーは除く。
- `foreign-key-type`：外部キーの型が、相手の主キーの型と違う。
- 名前が実在しないときは今のエラーだけを出し、型の検査はしない。
出典：`docs/ja/reference/diagnostics.md`

### REQ-072 `set` の値と、例のデータを、書いてある型と突き合わせる
どれもお知らせ。値が業務として正しいかは分からない（`cancelled` と書くべきところの `released` は通る）。
- `set` の決まった値：項目の型に合わない（`set-value-type`）、`enum` にない（`set-enum-value`）。日付は `2026-12-29`、日時は時差の付いた ISO 8601。`string` には何でも書ける。`geopoint` は調べない。
- `set` に渡すパラメーター：型が合わないか、パラメーターの `enum` が項目の `enum` からはみ出す（`set-parameter-type`）。整数は小数に渡せる。`objectRef` と、`as` の名前は、その型の主キーの値とみなす。配列は両方が配列か、両方が配列でないこと。
- `enum` の項目に `enum` のないパラメーターを渡すのは、間違いとは限らないので別の番号（`set-parameter-open`）にし、次の版でもお知らせのままにする。
- 例のデータ：値が型に合わない（`object-value-type`。`"4"` と書いた文字列は整数に合わない）、`enum` にない（`object-enum-value`）、必須の項目がない（`object-required-missing`。外部キーは、リンクが書いてあればよい）、リンク先か外部キーの値が相手の例にない（`object-link-missing`。相手の型の例が1件もなければ出さない）、`cardinality: one` の端に2つ以上の相手がある（`object-link-cardinality`）。
- 同じ型どうしのリンクでは、片方の端だけが `cardinality: one` なら、その端のモノが外部キーを持つとみなす（両方同じなら `from`）。Turtle への変換も同じ決まりにする。
- 例を途中までしか読まなかったとき（`objects-truncated`）は、リンク先を探さない。
- 場所は、値そのものを指す。例のデータの今ある診断も、レコード全体ではなくキーか値を指す。値がないときだけ、レコードを指す。
- 1つの間違いで2件出さない。
出典：`docs/ja/reference/diagnostics.md`

### REQ-073 使われていないものを知らせる
間違いとは限らないので、次の版でもお知らせのままにする。
- `enum-value-unreachable`：どのアクションでもその値にならず、例のデータにも出てこない `enum` の値。プロパティごとに1件にまとめる。そのプロパティを `set` するアクションがあるときだけ調べ、`enum` のないパラメーターを渡していれば（どの値にもなりうるので）調べない。
- `action-no-rules`：`rules` のないアクション型。
- `validation-no-expr`：式（`expr`）のない validation。アクション型ごとに1件で、数を書く。式は必須ではない。
- `requirement-source-missing`：要件の `source` が指すファイルがない。オントロジーのファイルからの相対パスだけを、`#` より後ろを除いて探す。URL と絶対パスは調べない（ネットワークにつながない。NFR-001）。core はファイルを読まず、CLI と拡張機能が有無を調べる関数を渡す。無題の文書では調べない。
- 「どのアクションも変えないプロパティ」は知らせない（名前や定員のように、ほかで決まるものが多いため）。
出典：`docs/ja/reference/diagnostics.md`

### REQ-074 式を CEL で書くと宣言し、構文を検査する
validation の式（`expr`）は、今まで人が読むだけのものだった。トップレベルに `exprLanguage: cel` と書いたファイルだけ、式を [CEL](https://cel.dev/) として検査する。
- 書けるのは `cel` だけ。ほかの値と、値なしはエラー（`expr-language-unknown`）。範囲はファイル全体で、式ごとには選べない。
- 書いていないファイルの式は検査せず、お知らせも出さない。`expr` は必須にしない。
- 読めない式はエラー（`expr-syntax`）。場所は式の中の誤った部分。YAML で折り返しやエスケープのある式は、位置がずれるので式全体を指す。
- 要約に `Expressions are written in CEL.` の1行、Turtle に `oont:exprLanguage "cel"`、アクションパネルの式に `CEL` の印を出す。ツール定義には出さない（式も出さない）。
- 式は実行しない。`<=` と `>=` の書き間違いのような、意味の間違いは見つからない。
- 式を読むライブラリ（`@marcbachmann/cel-js`、版は固定）は、core の1つのファイルからだけ使い、core の公開する型には出さない。通信もファイルの読み書きもしない（NFR-001）。
- ライブラリが ES モジュールだけなので、CLI には Node.js 22.12 以上が要る。
出典：`docs/ja/reference/object-ontology-format.md`、`docs/ja/reference/diagnostics.md`

### REQ-075 CEL の式の名前、型、結果を検査する
`exprLanguage: cel` のファイルで、構文の読めた式を、オントロジーの型と突き合わせる。式は実行しない。
- 使える変数は、アクションのパラメーターと `now`（実行するときの日時）。`$` は付けない。`createObject` の `as` の名前は使えない（式は、ルールを実行する前の条件だから）。
- 型の対応：`integer` は `int`、`decimal` と `double` は `double`、`date` は `timestamp` と比べられない専用の型、`geopoint` は何でもよい型。モノは、プロパティと、リンクの端の名前でたどれる。`cardinality: many` の端は一覧になる。インターフェースの型では、インターフェースのプロパティだけを使える。
- モノどうしの `==`・`!=`・`in` は、主キーが同じなら同じとみなす。型が違えばエラー。インターフェースと、それを実装する型は比べられる。
- 足す関数は4つ：`date(string)`、`dateIn(timestamp, string)`（その時間帯での日付）、`daysBetween(date, date)`、`abs`。日付の数え方には時間帯を必ず書かせる（どの国の0時かで1日ずれるため）。
- エラー：`expr-unknown-name`（知らない変数、プロパティ、リンク。`has()` の中も見る。近い名前があれば添える）、`expr-unknown-function`、`expr-type`、`expr-not-boolean`（結果が真偽値でない）、`expr-enum-value`（`enum` にない文字と比べている）、`expr-literal-invalid`（`timestamp`・`duration`・`date` に渡した決まった文字が読めない）。
- 警告：`expr-constant`（変数を1つも使っていない）、`expr-reserved-name`（`package`・`in`・`now` のような、式の中で使えない名前のパラメーター、プロパティ、リンクの端）。
- 型の書き方に誤りがあって読めなかったところから先は「何でもよい」とみなし、式で2件目を出さない。
- よくある書き間違い（`=>`、`=`、`and`、`now()`、`== null`、小数と整数の比較、文章のままの式など）には、CEL での書き方をメッセージに書く。当てはまらなければ、ライブラリの文をそのまま出す。式を書き換える機能は作らない。
- ないかもしれない値を `has()` なしで使っていることや、意味の間違いは見つからない。
出典：`docs/ja/reference/object-ontology-format.md`、`docs/ja/reference/diagnostics.md`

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
