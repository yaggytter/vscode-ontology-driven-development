# Object Ontology 形式リファレンス

Object Ontology のファイル（`*.oont.yaml`）に書けることを、このページにまとめます。各セクションとそこに書けるフィールド、要件 ID、`x-` 拡張フィールド、ツールが出す診断を扱います。順を追って学ぶなら[はじめての Object Ontology](../learn/tutorial-5-object-ontology.md)から、オントロジー駆動開発の進め方は[オントロジー駆動開発とは](../odd/what-is-odd.md)をご覧ください。

VS Code 拡張機能と [`oont` CLI](cli.md) は同じコアライブラリを使っているので、ここに書いた規則はどちらにも当てはまります。

## ファイル

| 項目 | 規則 |
| --- | --- |
| ファイル名 | `*.oont.yaml`、`*.oont.yml`（YAML）、`*.oont.json`（JSON）。ふつうの `.yaml` や `.json` は Object Ontology として扱いません。 |
| 無題のドキュメント | 最初のキーが `objectOntology` の YAML・JSON も認識します。**ODD: サンプルオントロジーを作成...** で開いたサンプルが、保存前でも扱えるのはこのためです。 |
| 版 | `objectOntology: 1`。要件 ID と `x-` フィールドは版 1 への任意の追加なので、それ以前に書いたファイルもそのまま読めます。 |
| 名前 | API 名（オブジェクト型、プロパティ、リンク型、リンクの端、インターフェース、アクション型、パラメーターの YAML キー）は `^[A-Za-z][A-Za-z0-9_]*$` に一致させます。`-` を含められないので、`x-` フィールドと衝突しません。 |
| 編集 | 編集には YAML を使います。図からの編集は YAML に書き戻され、コメントも残ります。JSON ファイルは図では表示だけです。 |

## トップレベルのフィールド

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `objectOntology` | `1` | はい | 形式の版。1 以外はエラーです。 |
| `name` | 文字列 | いいえ | オントロジーの名前。エクスポートに使います。 |
| `description` | 文字列 | いいえ | 何を扱うオントロジーか。 |
| `namespace` | 文字列 | いいえ | RDF に変換するときの IRI。末尾は `#`、`/`、`:` のいずれか。省略すると、`name` の ASCII の英数字から作った文字列で `urn:object-ontology:<slug>#` を使います。`name` が日本語などのときは書いてください。省略すると、「会議室予約」も「人事」も `urn:object-ontology:ontology#` になります。 |
| `exprLanguage` | `cel` | いいえ | validation の `expr` を書く言語。[式](#式)を参照してください。 |
| `requirements` | マッピング | いいえ | 要件台帳（要件 ID → 見出し）。[要件](#要件)を参照。 |
| `objectTypes` | マッピング | いいえ | オブジェクト型。キーは API 名。 |
| `interfaces` | マッピング | いいえ | インターフェース。キーは API 名。 |
| `linkTypes` | マッピング | いいえ | リンク型。キーは API 名。 |
| `actionTypes` | マッピング | いいえ | アクション型。キーは API 名。 |
| `objects` | マッピング | いいえ | サンプルオブジェクト。キーはオブジェクト型。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。[`x-` 拡張フィールド](#x--拡張フィールド)を参照。 |

未知のフィールド（`x-*` 以外）は警告になり、その場所に書けるフィールドの一覧が表示されます。ファイルの読み込みは続きます。

## オブジェクト型

```yaml
objectTypes:
  Room:
    displayName: 会議室
    description: 予約できる会議室。
    requirements: [REQ-003, REQ-007]
    primaryKey: roomId
    titleProperty: name
    properties:
      roomId: string
      name: string
      capacity: { type: integer, description: 入れる人数の上限 }
      status: { type: string, enum: [active, suspended] }
```

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `primaryKey` | API 名 | はい | オブジェクトを識別するプロパティ。`properties` のどれかを指定します。 |
| `titleProperty` | API 名 | いいえ | オブジェクトの見出しにするプロパティ。`properties` のどれかを指定します。 |
| `displayName` | 文字列 | いいえ | 表示名。図で名前を変えるとこのフィールドが書き換わり、API 名は変わりません。 |
| `pluralDisplayName` | 文字列 | いいえ | 表示名の複数形。 |
| `description` | 文字列 | いいえ | 業務上の意味。 |
| `icon` | 文字列 | いいえ | 図に表示する短いアイコン（絵文字など8文字まで）。 |
| `color` | 文字列 | いいえ | 図の色。`#3a7bd5` のような16進数。それ以外は警告です。 |
| `implements` | API 名のリスト | いいえ | 実装するインターフェース。インターフェースのプロパティをすべて持つ必要があります。 |
| `properties` | マッピング | いいえ | プロパティ。キーは API 名。[プロパティ](#プロパティ)を参照。 |
| `requirements` | ID のリスト | いいえ | この型が実現する要件。 |
| `renamedFrom` | API 名 | いいえ | 変える前の名前。[名前を変える](#名前を変える)を参照。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。 |

## プロパティ

プロパティは、型名だけを書く省略形か、マッピングで書きます。

```yaml
properties:
  roomId: string                                # 省略形
  tags: string[]                                # 省略形（リスト）
  capacity: { type: integer, unit: people }     # マッピング
```

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `type` | 文字列 | はい | `string`、`integer`、`decimal`、`double`、`boolean`、`date`、`timestamp`、`geopoint` のいずれか。リストにするときは `string[]` のように `[]` を付けます。 |
| `displayName` | 文字列 | いいえ | 表示名。 |
| `description` | 文字列 | いいえ | プロパティの意味。 |
| `unit` | 文字列 | いいえ | 単位（`JPY`、`minutes` など）。 |
| `enum` | リスト | いいえ | 取りうる値。意味があるのは `string` だけで、それ以外の型では警告になります。 |
| `required` | 真偽値 | いいえ | すべてのオブジェクトが値を持つべきか。 |
| `generated` | 真偽値 | いいえ | 作るときに、システムが値を決めるなら `true`。採番する番号や作成日時などです。ルールの `set` には書きません（書くと警告）。省略は「宣言なし」です。 |
| `renamedFrom` | API 名 | いいえ | 変える前の名前。[名前を変える](#名前を変える)を参照。 |
| `x-*` | 任意 | いいえ | 拡張フィールド（マッピングで書いたときだけ）。 |

## インターフェース

インターフェースは、複数のオブジェクト型が共通して持つプロパティの組です。

```yaml
interfaces:
  Trackable:
    displayName: 位置を追跡できるもの
    properties:
      lastSeenAt: timestamp
objectTypes:
  Vehicle:
    implements: [Trackable]
    # ... Vehicle 側にも lastSeenAt が必要
```

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `displayName` | 文字列 | いいえ | 表示名。 |
| `description` | 文字列 | いいえ | インターフェースの意味。 |
| `extends` | API 名のリスト | いいえ | 継承するインターフェース。 |
| `properties` | マッピング | いいえ | プロパティ。書き方はオブジェクト型と同じです。 |
| `requirements` | ID のリスト | いいえ | このインターフェースが実現する要件。 |
| `renamedFrom` | API 名 | いいえ | 変える前の名前。[名前を変える](#名前を変える)を参照。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。 |

インターフェースとオブジェクト型に同じ名前は付けられません。

## リンク型

リンク型は、2つの端を持つ名前付きの関係です。

```yaml
linkTypes:
  bookingRoom:
    displayName: 予約した会議室
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
```

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `from` | 端 | はい | リンクの起点側。 |
| `to` | 端 | はい | もう一方の端。 |
| `displayName` | 文字列 | いいえ | 表示名。 |
| `description` | 文字列 | いいえ | リンクの意味。 |
| `foreignKey` | `型.プロパティ` | いいえ | リンクを保持するプロパティ。2つのオブジェクト型のどちらかのプロパティを `Shipment.vehicleId` のように書きます。 |
| `requirements` | ID のリスト | いいえ | このリンクが実現する要件。 |
| `renamedFrom` | API 名 | いいえ | 変える前の名前。[名前を変える](#名前を変える)を参照。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。 |

端（`from` と `to`）には次のフィールドを書きます。

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `objectType` | API 名 | はい | この端のオブジェクト型。 |
| `name` | API 名 | はい | この端のオブジェクト型から見たリンクの名前。その型のプロパティ名や他のリンク名と重なってはいけません。 |
| `cardinality` | `one` または `many` | いいえ | この端のオブジェクト1つが、もう一方の端のオブジェクトをいくつ持つか。既定は `many`。 |
| `displayName` | 文字列 | いいえ | この端の表示名。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。 |

上の例では、Booking の端の `cardinality: one` は「予約1つに会議室（`room`）が1つ」、Room の端の `cardinality: many` は「会議室1つに予約（`bookings`）が複数」という意味です。`cardinality` は、その端のオブジェクト自身の数ではなく、隣に書いた `name` の先の数として読みます。図では **N:1** のバッジで表示されます。

## アクション型

アクション型は、パラメーターを取る名前付きの変更操作です。データを変える手段として定義されるのはアクションだけで、AI エージェント向けのツール定義の元にもなります。

```yaml
actionTypes:
  cancelBooking:
    displayName: 予約を取り消す
    description: 予約した本人が、開始前に予約を取り消す。
    requirements: [REQ-004]
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
      requestedBy: { type: objectRef, objectType: Member, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: cancelled } }
    validations:
      - description: 取り消せるのは予約した本人だけ
        requirements: [REQ-004]
        expr: "booking.organizer == requestedBy"
    sideEffects:
      - 参加者に通知する
```

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `displayName` | 文字列 | いいえ | 表示名。 |
| `description` | 文字列 | いいえ | 何をするアクションか、どんなときに使ってはいけないか。AI エージェントが読みます。 |
| `parameters` | マッピング | いいえ | パラメーター。キーは API 名。`from` を書いたもの以外は、呼ぶ側の入力です。 |
| `rules` | リスト | いいえ | アクションが行う変更。 |
| `validations` | リスト | いいえ | 満たさなければアクションを拒否する条件。 |
| `sideEffects` | 文字列のリスト | いいえ | 通知など、オントロジーの外で起きること。 |
| `trigger` | マッピング | いいえ | 利用者以外が実行するときのきっかけ。[trigger](#trigger) を参照。 |
| `callers` | リスト | いいえ | アクションを呼べる相手。[callers](#callers) を参照。 |
| `reversible` | 真偽値 | いいえ | 元に戻すアクション型があるか。[元に戻せるかと承認](#元に戻せるかと承認)を参照。 |
| `reversedBy` | API 名のリスト | いいえ | 元に戻すアクション型。`reversible: true` のときだけ書けます。 |
| `approval` | マッピング | いいえ | 実行の前に、だれの承認が要るか。 |
| `allowedFrom` | マッピング | いいえ | 実行できる状態。[実行できる状態](#実行できる状態)を参照。 |
| `exampleDefaults` | マッピング | いいえ | どの例にも共通の値。[例](#例)を参照。 |
| `examples` | リスト | いいえ | 通る例と断る例。[例](#例)を参照。 |
| `requirements` | ID のリスト | いいえ | このアクションが実現する要件。 |
| `renamedFrom` | API 名 | いいえ | 変える前の名前。[名前を変える](#名前を変える)を参照。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。 |

### パラメーター

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `type` | 文字列 | はい | プロパティの型（`string`、`integer` など）か `objectRef`。リストにするときは `[]` を付けます。 |
| `objectType` | API 名 | `objectRef` のとき | `objectRef` が指すオブジェクト型。エクスポートしたツールでは、エージェントはその型の主キーを渡します。 |
| `from` | `actor` | いいえ | 入力ではなく、操作する人をサーバーが埋める。[操作する人](#操作する人)を参照してください。 |
| `required` | 真偽値 | いいえ | 必須の入力か。 |
| `displayName` | 文字列 | いいえ | 表示名。 |
| `description` | 文字列 | いいえ | パラメーターの意味。 |
| `enum` | リスト | いいえ | 取りうる値。 |
| `renamedFrom` | API 名 | いいえ | 変える前の名前。[名前を変える](#名前を変える)を参照。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。 |

### 操作する人

入力には、呼ぶ側が何でも書けます。そのため、ほかの人の名前を入れれば、その人の予約を取り消せてしまいます。操作する人を表すパラメーターには、`from: actor` と書きます。

```yaml
cancelBooking:
  parameters:
    booking: { type: objectRef, objectType: Booking, required: true }
    requestedBy: { type: objectRef, objectType: Member, from: actor }
  validations:
    - description: Only the organizer can cancel.
      expr: "booking.organizer == requestedBy"
```

- 値は、ログイン中の人など、サーバーが自分の知っている情報から埋めます。引数からは取りません。エージェントが呼ぶときは、エージェントではなく、エージェントに頼んでいる人です。
- 型は `objectRef` の1つの値で、一覧にはできません。1つのアクション型に1つまでです。いつも必須なので、`required` は書きません。値のない `from` はエラーです。
- 式、`set`、ルールでは、ほかのパラメーターと同じように使えます。
- システムも実行できるアクション（`trigger` があるか、`callers` に `system` がある）では、操作する人がいないので、`actor-without-person` の警告が出ます。
- **エージェント用のツール定義**では入力から外れ、説明に `Filled by the server: requestedBy (Member) is the signed-in user, not an input.` と出ます。要約、Turtle（`oont:from "actor"`）、アクションパネルにも出ます。

`from: actor` が表すのは「だれが操作するか」だけです。その人がやってよいかは、`requestedBy.role == 'admin'` のように validation に書きます。操作する人と、記録に残す人は、同じとは限りません。どれに当たるかを業務の人に聞いてください。

| 決めごと | 書き方 |
| --- | --- |
| 自分の名前でしか予約できない | `organizer` に `from: actor` |
| だれの名前でも予約できる | `organizer` は入力のまま |
| 総務だけは、ほかの人の名前で予約できる | `organizer` は入力。`requestedBy` を `from: actor` で足し、`organizer == requestedBy \|\| requestedBy.role == 'admin'` を validation に書く |

**ツールは、実行時に何も止めません。** ログイン中の人を確かめること、このパラメーターが引数で渡されたら断ること、だれか分からなければ断ることは、サーバーに実装してください。

### ルール

| フィールド | 使う操作 | 意味 |
| --- | --- | --- |
| `op` | すべて | `createObject`、`modifyObject`、`deleteObject`、`createLink`、`deleteLink` のいずれか。 |
| `objectType` | オブジェクトの操作 | 作成・変更・削除するオブジェクト型。 |
| `as` | `createObject` | 作るモノに付ける名前。`newBooking` など。後のルールの `object`・`from`・`to` と、`set` の値（`$newBooking`。主キーの値になります）から指せます。式では使えません。式は、ルールを実行する前の条件だからです。 |
| `object` | `modifyObject`、`deleteObject` | 対象のオブジェクトを指すパラメーターか、`as` で付けた名前。 |
| `linkType` | リンクの操作 | 作成・削除するリンク型。 |
| `from`、`to` | リンクの操作 | 両端を指すパラメーターか、`as` で付けた名前。 |
| `set` | `createObject`、`modifyObject` | `プロパティ: 値`。`$startsAt` のように `$` で始まる値はパラメーター、それ以外はそのままの値です。値はエクスポートにも `status = cancelled` のように出ます。Turtle では、項目ごとに `oont:Assignment` が1つできます。 |
| `description` | すべて | `op` と `set` では書けない意味を一行で書きます。条件（「必須パートがすべて埋まったときだけ」）、計算した値（「今の版より1つ大きい値」）、あれば上書き、連鎖して消す、要素ごとに作る、などです。ここに書く条件は、このルールの変更だけを条件付きにするもので、アクションそのものは成功します。アクション全体を拒否する条件は [validation](#validation) に書きます。省略できます。書くなら空白だけでない文字列にします（数値・真偽値・リスト・空のものはエラー。値のない `description:` は書かなかったものとみなします）。ツールは解釈しません。要約、ツール定義、アクションパネルではそのルールの後ろに、Turtle ではそのルールの `rdfs:comment` として出力します。 |
| `x-*` | すべて | 拡張フィールド。 |

作ったばかりのモノをつなぐときの指し方は、2つあります。

```yaml
rules:
  # 主キーを呼び出し側が渡す：後のルールでは、そのパラメーターが新しいモノを指す
  - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, status: reserved } }
  - { op: createLink, linkType: bookingRoom, from: bookingId, to: room }
```

```yaml
rules:
  # 主キーをシステムが採番する（bookingId に generated: true）：as で名前を付ける
  - { op: createObject, objectType: Booking, as: newBooking, set: { status: reserved } }
  - { op: createLink, linkType: bookingRoom, from: newBooking, to: room }
```

ルールが参照するパラメーター、オブジェクト型、リンク型、プロパティが存在するか、変更・リンクするモノの型が合うか、作るモノの主キーと必須のプロパティが埋まるか、`set` の値がプロパティの型と `enum` に合うかは、ツールが確かめます。`date` は `2026-12-29`、`timestamp` は時差を付けて `2026-12-29T10:00:00+09:00` と書きます。[診断の一覧](diagnostics.md#ルール)を参照してください。

### validation

validation は文字列かマッピングで書きます。

```yaml
validations:
  - 利用中の会議室だけを予約できる                  # 文字列形式
  - id: capacity                                    # マッピング形式
    description: 参加人数が定員以下であること
    requirements: [REQ-003]
    expr: "attendees <= room.capacity"
```

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `id` | 名前 | いいえ | 短い名前。英字で始まる英数字と `_` で、同じアクション型の中で重ならないようにします。テストやツールからは `reserveRoom/capacity` と書いて指します。書くと、[`oont coverage`](cli.md#oont-coverage) は要件 ID の代わりにこの名前をテストから探すので、同じ要件の validation が2つあれば、テストも2つ要ります。要約（`[capacity]`）、Turtle（`oont:validationId`）、アクションパネルに出ます。エージェント用のツール定義には出ません。変えるときは、テストの名前も直してください。 |
| `description` | 文字列 | はい | ふつうの言葉で書いた条件。エージェントとレビューする人はここを読みます。 |
| `expr` | 文字列 | いいえ | 同じ条件を式で書いたもの。ツールが、この式で操作を止めることは**ありません**。[`exprLanguage: cel`](#式) と書いてあれば、書き方が正しいかと、[例](#例)のとおりの結果になるかを検査します。アクションパネル、LLM 向けの要約（`expr:` の行）、Turtle（`oont:expr`）に出ます。エージェント用のツール定義に出るのは `description` だけです。 |
| `requirements` | ID のリスト | いいえ | この validation が実現する要件。アクションの要件とは別に数え、アクションから引き継ぎません。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。 |

文字列形式には `id` も `requirements` も `x-` フィールドも書けません。必要なときはマッピング形式にしてください。

### 式

トップレベルに `exprLanguage: cel` と書くと、ツールがすべての `expr` を [CEL](https://cel.dev/)（Common Expression Language）として検査します。CEL は条件を書くための小さな言語で、Kubernetes などで使われています。

```yaml
objectOntology: 1
exprLanguage: cel
name: Meeting Room Booking
```

- ファイル全体に効きます。書ける値は `cel` だけです。
- 書かなければ、ツールは式を読みません。そのことを知らせるのは、[例](#例)のあるアクション型だけです（お知らせの `example-not-evaluated`）。`expr` は必須ではないので、CEL で書けない条件は `description` だけを書きます。
- 読めない式、知らない名前を使った式、型の合わない式はエラーになります。エラーがあると、書き出しが止まります。図からの編集はできます。
- ツールが式を評価するのは、[例](#例)を確かめるときだけです。例がなければ、`<=` のつもりで `attendees > room.capacity` と書いても、気付きません。
- 要約に `Expressions are written in CEL.`、Turtle に `oont:exprLanguage "cel"` が出ます。アクションパネルの式には `CEL` と付きます。

#### 式の中で使えるもの

| 書き方 | 意味 |
| --- | --- |
| `attendees` | アクションのパラメーター。`$` は付けません。 |
| `now` | アクションを実行するときの日時。 |
| `has(params.reason)` | 省略できる入力 `reason` が渡されたか。空の文字でも、渡されていれば真です。`params` には、渡された入力がすべて入ります。 |
| `room.capacity` | プロパティ。 |
| `booking.organizer.role` | `cardinality: one` のリンクの端。つながっているモノになります。 |
| `room.bookings.exists(b, b.status == 'reserved')` | `cardinality: many` のリンクの端。一覧になります。CEL の `all`・`exists`・`exists_one`・`filter`・`map`・`size` を使えます。 |
| `booking.organizer == requestedBy` | 同じモノか。主キーが同じなら同じです。 |
| `has(booking.checkedInAt)` | 値があるか。ないかもしれない値は、これで確かめてから使います。忘れても、ツールは気付きません。 |
| `now - booking.startsAt >= duration('15m')` | 時間の長さ。単位は `h`・`m`・`s` で、「日」はありません。 |
| `startsAt.getHours('Asia/Tokyo') >= 9` | 時間帯を書きます。書かないと UTC の時刻になります。 |

CEL では `integer` は `int`、`decimal` と `double` は `double` です。`price == 1` ではなく `price == 1.0` と書きます。型がインターフェースのパラメーターでは、インターフェースのプロパティだけを使えます。`geopoint` の中は検査しません。一覧の中の値どうしと、`? :` の2つの結果は、同じ型にそろえます。

CEL の関数のほかに、次の4つを使えます。

| 関数 | 意味 |
| --- | --- |
| `date('2026-12-01')` | 決まった日付。 |
| `dateIn(now, 'Asia/Tokyo')` | その時間帯での日付。 |
| `daysBetween(order.placedOn, dateIn(now, 'Asia/Tokyo')) <= 30` | 1つ目の日付から2つ目の日付までの日数。 |
| `abs(planned - actual) <= 5` | 絶対値。 |

`date` と `timestamp` は比べられません。日付の変わる瞬間が、時間帯ごとに違うためです。

### trigger

`trigger` のないアクション型は、利用者か AI エージェントが実行します。システムが実行するときは、そのきっかけを書きます。

```yaml
releaseNoShow:
  trigger:
    kind: schedule
    description: 毎分、開始から15分たってもチェックインのない予約を対象にする。
```

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `kind` | 文字列 | はい | `schedule`（決まった時刻や間隔）か `event`（何かが起きたとき）。 |
| `description` | 文字列 | はい | いつ実行するかを一行で。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。 |

`kind` がない・値が違う、`description` がない・空、のどれかはエラーです。値のない `trigger:` は、書かなかったものとみなします。trigger はアクションパネル、LLM 向けの要約、エージェント用のツール定義の説明に出ます。Turtle では `oont:Trigger` になり、アクションから `oont:trigger` で参照されます。

### callers

`trigger` はいつ実行するか、`callers` はだれが呼べるかを表します。

```yaml
releaseNoShow:
  callers: [system]
  trigger: { kind: schedule, description: 1分ごと。 }
```

| 値 | 意味 |
| --- | --- |
| `user` | 人が、画面などから呼ぶ。 |
| `agent` | AI エージェントが、ツールとして呼ぶ。 |
| `system` | システムが、決まった時刻やイベントで自分で実行する。 |

`callers` を省略すると、`trigger` があっても、利用者とエージェントが呼べるとみなします。空のリスト、知らない値、リストでない値はエラー、同じ値の繰り返しは警告です。値のない `callers:` は、書かなかったものとみなします。

- **エージェント用のツール定義**には、`agent` を含むアクション型だけを出します。
- **要約、アクションパネル、Turtle**（`oont:callers`）には、`callers` を書いたアクション型についてだけ出します。アクションパネルでは、`agent` を含まないアクション型に、エージェント用のツールとして出力されないことも表示します。

`callers` は意図の宣言で、ツールは呼び出しを止めません。提供しないアクションは、サーバーの側で断ってください。「管理者だけ」のような業務上の権限は `callers` ではなく、validation に書きます。

### 元に戻せるかと承認

元に戻せないアクションと、先に人の承認が要るアクションを書けます。

```yaml
reserveRoom:
  reversible: true
  reversedBy: [cancelBooking]

suspendRoom:
  reversible: false
  approval:
    by: reviewer
    description: 先の予約が使えなくなるので、別の管理者が確かめる。
```

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `reversible` | 真偽値 | いいえ | `false`：このオントロジーのどのアクション型でも元に戻せない。`true`：元に戻せる。 |
| `reversedBy` | API 名のリスト | いいえ | 元に戻すアクション型。`reversible: true` が要ります。 |
| `approval.by` | 文字列 | `approval` では必須 | `requester`：頼んだ本人が、実行の前に確かめる。`reviewer`：本人ではない人が、実行の前に承認する。 |
| `approval.description` | 文字列 | `approval` では必須 | 承認する人が何を確かめるかを一行で。 |

書かなければ「何も宣言していない」という意味で、「元に戻せる」「承認は要らない」という意味にはなりません。値のないフィールドは、書かなかったものとみなします。

次のものはエラーです。`reversible: true` のない `reversedBy`、空の `reversedBy`、アクション型にない名前や自分の名前を書いた `reversedBy`、知らない `by`、`description` がない・空。`approval` と `trigger` の両方があると、システムが人を待つことになるので警告します。`reversedBy` のアクションが本当に元の状態に戻すかは、ツールは確かめません。

- **エージェント用のツール定義**の説明に、`Irreversible: …`、`Reversible by: …`、`Requires confirmation …`（`requester`）、`Requires approval by another person …`（`reviewer`）と出ます。
- **`reversible` か `approval` を書いたアクション型のツール定義**には、MCP の `annotations.destructiveHint` も付きます。MCP はこれを「今あるものを変える・消す」か「足すだけ」かと定めていて、「元に戻せるか」とは別の問いなので、ルールから決めます。`modifyObject`・`deleteObject`・`deleteLink` が1つでもあれば `true`、`createObject` と `createLink` だけなら `false`、ルールがなければ注釈は付きません。`description` に「あれば上書きする」と書いた `createObject` も足すだけとして数えるので、その部分は `modifyObject` で書いてください。
- **要約、アクションパネル、Turtle**（`oont:reversible`、`oont:reversedBy`、`oont:approvalBy`、`oont:approvalDescription`）にも出ます。

これは、エージェントと実装者に守ってほしいことを伝えるもので、呼び出しは止めません。承認を求めるのは、サーバーの側の仕事です。

### 実行できる状態

アクションを、モノがどの状態のときに実行できるかを書けます。

```yaml
cancelBooking:
  allowedFrom:
    booking: { status: [reserved] }
  parameters:
    booking: { type: objectRef, objectType: Booking, required: true }
  validations:
    - id: onlyReserved
      description: 予約済みの予約だけを取り消せる。
      expr: "booking.status == 'reserved'"
```

「`booking` の `status` が `reserved` のときだけ実行できる」と読みます。1段目には1つのモノを指すパラメーター（`objectRef`）、2段目にはその型の `enum` があるプロパティ、リストには値を書きます。リストの値は、どれか1つに当てはまれば実行できます。パラメーターやプロパティを2つ以上書いたら、すべてに当てはまるときだけです。

**`allowedFrom` は、何も断りません。** 断るのは [validation](#validation) で、`allowedFrom` はその内容の宣言です。両方を書いてください。書いておくと、「承認のあとでも金額を変えられる操作はどれか」に、式を読まなくても答えられます。

ないパラメーターやプロパティ、1つのモノを指さないパラメーター、`enum` のないプロパティ、`enum` にない値、空のリストはエラーです（`allowed-from-invalid`）。書かなければ「何も宣言していない」という意味で、「どの状態でもよい」という意味にはなりません。モノを作るだけのアクションには要りません。

**2つが食い違うと、警告が出ます**（`allowed-from-mismatch`）。

- `exprLanguage: cel` があり、そのアクションのすべての validation に `expr` があるときは、状態を1つずつ式に入れ、ほかの値は分からないものとして比べます。書いてあるのに必ず断られる状態と、書いていないのに必ず断る validation がない状態を知らせます。読み取るのは、`==`、`!=`、`in`、`!`、`&&`、`||`、`? :`、`has()` と、式に書いてある値です。状態をほかのプロパティと比べるなど、別の使い方をしている validation があるときは、書いていない状態が断られるかどうかを推測しません。
- 書いていない状態で `accepted` になっている例も知らせます。こちらは `exprLanguage` がなくても比べます。

どのアクションも入れず、例のオブジェクトにもない状態は、お知らせ（`allowed-from-unreachable`）です。出ていくアクションのない状態は知らせません。終わりの状態かもしれないためです。

- **要約とエージェント用のツール定義の説明**に、`Allowed from: booking.status = reserved` と出ます。
- **アクションパネルと Turtle** にも出ます。Turtle では、`oont:allowedFrom` の先に `oont:parameter`、`oont:property`、値ごとの `oont:value` があります。
- **[`oont export states`](cli.md#oont-export-states)** で、状態とその間のアクションを図にできます。

### 例

「定員4の部屋に4人は通り、5人は断る」のような具体例を、アクション型に書けます。条件の説明文よりも読み違いが起きにくく、業務の人と境目を確かめるのに向いています。

```yaml
reserveRoom:
  exampleDefaults:
    input: { bookingId: B-NEW, room: R-A, organizer: U-01, attendees: 2, startsAt: "2026-11-20T10:00:00+09:00", endsAt: "2026-11-20T11:00:00+09:00" }
  examples:
    - { name: 定員ちょうどは通る, input: { attendees: 4 }, expect: accepted }
    - { name: 定員を1人超えると断る, input: { attendees: 5 }, expect: { rejectedBy: [capacity] } }

cancelBooking:
  exampleDefaults: { now: "2026-11-19T14:59:59+09:00", actor: U-02, input: { booking: B-1003 } }
  examples:
    - { name: 開始の1秒前は取り消せる, expect: accepted }
    - { name: ほかの人は取り消せない, actor: U-01, expect: { rejectedBy: [organizerOnly] } }
    - name: 取消済みは断る
      given: { Booking: [{ bookingId: B-1003, status: cancelled }] }
      expect: { rejectedBy: [notStarted] }
```

| フィールド | 書く場所 | 意味 |
| --- | --- | --- |
| `name` | 例（必須） | 何の例かを1行で。同じアクション型の中で重ならないこと。 |
| `expect` | 例（必須） | `accepted`（通る）か、`{ rejectedBy: [capacity] }`（断る）。`rejectedBy` には、満たさない validation の [`id`](#validation) を全部書きます。 |
| `input` | 例、`exampleDefaults` | パラメーターの値。`objectRef` には、モノの主キーを書きます。`null` は「渡さない」です。 |
| `actor` | 例、`exampleDefaults` | [操作する人](#操作する人)の主キー。`from: actor` のパラメーターがあるときに必須で、`input` には書けません。 |
| `now` | 例、`exampleDefaults` | アクションを実行する時刻。時差を付けて書きます。式が `now` を使うときに必須です（`exprLanguage: cel` と書いたファイルで調べます）。 |
| `given` | 例、`exampleDefaults` | 前提のデータ。[`objects:`](#サンプルオブジェクト) に主キーで重ねます。同じモノがあれば書いた項目だけを上書きし、なければ足します。`null` は、その項目を消します。リンクを書くと、置き換わる元のリンクは、どちらの側に書いてあっても消えます。 |

`exampleDefaults` には、どの例にも共通の値を書きます。例に書いたものが優先です。`input` は項目ごとに重ね、`given` は丸ごと入れ替えます。

書き間違い、型や `enum` に合わない値、足りない入力、いないモノ、知らない `id` は[エラー](diagnostics.md#例)です。例のあるアクション型では、通る例か断る例のない validation を、お知らせで出します。

`exprLanguage: cel` と書いたファイルでは、例を1件ずつ式に流して、期待どおりになるかも確かめます。`oont validate`、「問題」パネル、エクスポートの前のどれでも同じです。

```text
room.oont.yaml:80:47: error: Example "定員ちょうどは通る" expects accepted, but capacity is false: attendees < room.capacity (attendees = 4, room.capacity = 4). [example-mismatch]
```

- `rejectedBy` では、偽になる条件が、書いたものとちょうど同じでなければなりません。例と式のどちらが間違いかは、ツールには分かりません。
- `now` には例に書いた時刻を使い、今の時刻は使いません。
- 比べない条件もあり、どれかをお知らせで出します。`expr` のない条件、`matches` を使う条件（書き方しだいで長く止まるため）、入れ子が深すぎる条件、例のモノが5,000件以上あるファイルの条件すべて、1つのファイルの例が合わせて1,000,000回を超えたときの残りです。回数は、`exists` などの繰り返しの1回と、モノ1つを1と数えます。`dateIn` のような遅い関数を呼ぶ式や、1,000文字以上の文字列があるファイルでは、繰り返しの1回をそれより多く数えます。
- 日時は、ミリ秒まで比べます。
- `decimal` は2進数の小数なので、`0.1 + 0.2 <= 0.3` は偽になります。金額は、いちばん小さい単位の `integer` で持ってください。
- 食い違いがあっても、図からの編集はできます。エクスポートは、ほかのエラーと同じく止まります。
- `accepted` は「条件を満たす」という意味です。`callers`、`approval`、実装が正しいかは、例からは分かりません。実装に流すには、[`oont export cases`](cli.md#oont-export-cases) を使います。

- **要約**には、`exampleDefaults` を重ねた例を1件1行で全部出します。
- **アクションパネル**には、名前、その例に書いた値、期待を出します。
- **Turtle** には、名前と期待だけを出します（`oont:example`、`oont:expects`、`oont:rejectedBy`）。
- **エージェント用のツール定義**には出しません。長くなり、例の ID が本物として使われるおそれもあるためです。

## サンプルオブジェクト

`objects:` には、オブジェクト型ごとにいくつかの例を書きます。図、SPARQL、LLM 向けの要約に使われます。実データではありません。

```yaml
objects:
  Room:
    - { roomId: R-A, name: Room A, capacity: 4, status: active }
  Booking:
    - { bookingId: B-1003, attendees: 5, status: reserved, room: R-A, organizer: U-02 }
```

- キーはプロパティの API 名とリンクの端の名前です。リンクのフィールドには、相手のオブジェクトの主キー（またはそのリスト）を書きます。
- 各オブジェクトに主キーが必要で、同じ型の中で重複してはいけません。
- 値は、プロパティの型と `enum` に合わせます。リンク先は、相手の型の例があれば、その中のどれかにします。[診断の一覧](diagnostics.md#例のデータ)を参照してください。
- サンプルオブジェクトには `x-` フィールドを書けません。

## 名前を変える

オブジェクト型、インターフェース、リンク型、アクション型、プロパティ、パラメーターの名前を変えるときは、ファイルの中の名前をすべて直し、変える前の名前を `renamedFrom` に書きます。

```yaml
objectTypes:
  MeetingRoom:
    renamedFrom: Room
    primaryKey: roomId
    properties:
      roomId: string
      seats: { type: integer, renamedFrom: capacity }
```

[`oont impact`](cli.md#oont-impact) は、消えた要素と新しい要素の2つではなく、名前の変わった1つの要素として出し、ほかに変わったところも比べます。`renamedFrom` がなければ、中身が同じ2つの要素があることを知らせるだけです。

`renamedFrom` を書いても、システムは何も変わりません。すでにあるデータやエージェントは、移行するまで前の名前を使います。名前を変えるのと同じ変更の中で書いてください。書いたまま残しても、あとで消してもかまいません。同じ並びにまだある名前は書けず、同じ名前を書けるのは1つの要素だけです。Inspector、アクションパネル、Turtle（`oont:renamedFrom`）に出ます。LLM 向けの要約とエージェント用のツール定義には出ません。

リンクの端の名前、`enum` の値、要件 ID には `renamedFrom` を書けません。

## 要件

要件 ID を使うと、オントロジーの各要素がどの要件から来たかをたどれます。トップレベルの**台帳**と、各要素からの**参照**の2つで書きます。

### 台帳

```yaml
requirements:
  REQ-001: { title: 社員は会議室を時間指定で予約できる, source: docs/requirements.md }
  REQ-002: 同じ会議室で時間帯が重なる予約はできない   # 省略形：文字列が見出しになる
```

| フィールド | 型 | 必須 | 意味 |
| --- | --- | --- | --- |
| `title` | 文字列 | はい | 短い見出し。要件の本文は要件ドキュメントに書き、台帳には書きません。 |
| `description` | 文字列 | いいえ | 補足。 |
| `source` | 文字列 | いいえ | 要件の本文がある場所。URL か、オントロジーのファイルからの相対パス。ファイルがなければツールが知らせます。URL は開きません。 |
| `x-*` | 任意 | いいえ | 拡張フィールド。 |

- 値が文字列のときは `{ title: <文字列> }` と同じ意味です。
- ID は `^[A-Za-z][A-Za-z0-9_.-]*$` に一致し、64文字以内とします。API 名と違って `-` と `.` を使えるので、`REQ-001` も `US-12.3` も書けます。
- 台帳の順序に意味はありませんが、LLM 向けの要約などの出力では書いた順を保ちます。
- 空の台帳（`requirements: {}`）も台帳として扱います。この場合、参照はすべて未定義になります。

### 参照

次の場所に `requirements: [ID, ...]` を書けます。

| 書ける場所 | 例 |
| --- | --- |
| `objectTypes.<型>` | `Room: { requirements: [REQ-003, REQ-007], ... }` |
| `interfaces.<名前>` | |
| `linkTypes.<名前>` | |
| `actionTypes.<名前>` | `reserveRoom: { requirements: [REQ-001, REQ-002], ... }` |
| `actionTypes.<名前>.validations[]`（マッピング形式） | `- { description: ..., requirements: [REQ-002] }` |

参照は「この要素が、この要件（の一部）を実現する」という意味です。プロパティ、パラメーター、ルール、リンクの端には書けません。

### 要件が表示される場所

| 場所 | 表示されるもの |
| --- | --- |
| 「問題」パネル・`oont validate` | 次の節の診断。 |
| Inspector | 選んだオブジェクト型やリンクに**要件**の欄が出て、`ID 見出し` が並びます。 |
| アクションパネル | アクションごとに**要件**の欄が出ます。validation には自分の ID が角かっこで付きます。 |
| SPARQL | サンプルクエリ **9. 要件と、それを実現する要素**。RDF では要件が `oont:Requirement` になり、要素から `oont:satisfies` で参照されます。 |
| LLM 向けの要約 | 各要素の下に `Requirements:` の行、末尾に要件ごとの実現要素を並べた `## Requirements` 節。 |
| エージェント用のツール定義 | 変わりません。要件 ID はツールに書き込みません。 |

## 要件の診断

すべての診断にコードが付きます。CLI ではメッセージの末尾に角かっこで、JSON 出力では `code` に入ります。[診断の一覧](diagnostics.md)に、コードごとの例と直し方があります。要件の診断は次の7つです。

| コード | 重大度 | 出る条件 | メッセージの例 |
| --- | --- | --- | --- |
| `requirement-undefined` | エラー | 台帳があり、参照した ID が台帳にない | `Requirement "REQ-010" is not defined in requirements.` |
| `requirement-registry-missing` | 警告 | 参照があるのに台帳がない。最初の参照に1回だけ出ます | `Requirement IDs are not checked because there is no top-level requirements registry.` |
| `requirement-unreferenced` | 警告 | 台帳の要件を、どの要素も参照していない | `Requirement "REQ-008" is not referenced by any element.` |
| `requirement-duplicate-reference` | 警告 | 1つの参照リストに同じ ID が2回以上ある。モデルには1つだけ残ります | `Requirement "REQ-001" is listed more than once.` |
| `requirement-id-invalid` | エラー | ID が規則に合わない。同じ ID に `requirement-undefined` は重ねて出しません | `Invalid requirement ID "REQ 2". Use letters, digits, "_", "-" or ".", starting with a letter.` |
| `requirement-title-missing` | エラー | マッピング形式の台帳項目に `title` がない | `Requirement "REQ-001" needs a title.` |
| `requirement-source-missing` | お知らせ | `source` のファイルがない。URL と絶対パスは調べません | `The file "requirement.md" does not exist next to this ontology.` |

## お知らせ

お知らせ（info）は、直さなくても使えるものの、知っておいたほうがよいことです。`oont validate` の終了コードは、`--strict` を付けても変わりません。「問題」パネルでは「情報」として出ます。次の2つは `namespace` についてのものです。ほかのお知らせは[診断の一覧](diagnostics.md)にあります。

| コード | 出るとき | メッセージの例 |
| --- | --- | --- |
| `namespace-ambiguous` | `namespace` を省いていて、`name` に ASCII 以外の文字がある。ほかのオントロジーと同じ namespace になることがあり、そのときは名前が同じ要素が、Turtle と SPARQL で同じ IRI になる。 | `Only the ASCII letters and digits of name make the namespace "urn:object-ontology:ontology#", so another ontology may get the same one. Write namespace to keep them apart.` |
| `namespace-shared` | 一緒に検証したファイルのうち、2つ以上の namespace が同じ。`oont validate` だけが、ファイルごとに1件出す（拡張機能は文書を1つずつ診断するため）。オントロジーの写しがあるときにも出る。 | `The namespace "urn:object-ontology:ontology#" is also used by hr.oont.yaml. Elements with the same name get the same IRI.` |

## `x-` 拡張フィールド

`x-` で始まるキーは拡張フィールドです。知らないツールは無視するので、後の工程や自作ツールのためのメモを、何も壊さずに書いておけます。

```yaml
Booking:
  x-retention: 取消・解放した予約は1年間残す
Room:
  x-source: 施設管理のデータベース
```

- キーは `^x-[A-Za-z0-9][A-Za-z0-9_.-]*$` に一致させます。値はスカラー、リスト、マッピングのどれでも構いません。
- 決まったフィールドを持つマッピングならどこにでも書けます。トップレベル、オブジェクト型、インターフェース、リンク型、リンクの端（`from`・`to`）、プロパティ（マッピング形式）、アクション型、パラメーター、ルール、validation（マッピング形式）、`trigger`、`approval`、`examples` の各項目、`exampleDefaults`、台帳の項目（マッピング形式）です。
- `objectTypes:` や `properties:` のように名前を並べるマッピングのキーには使えません。`objects:` にも書けません。
- 診断は出ず（YAML のエイリアスが多すぎて読めない値の [`extension-unreadable`](diagnostics.md#extension-unreadable) を除く）、図から編集しても消えません。要約、ツール定義、RDF には出力しません。
- 使いすぎないでください。使ってみて役に立った `x-` フィールドは、正式なフィールドとして提案します（`trigger` は `x-trigger` から正式になりました）。読まれなくなったものは消します。
- ファイルのパスなどの実装の詳細は、オントロジーに書きません。コードの側が `// Ontology:` コメントでオントロジーを指し、`oont trace` がそれを読みます。[CLI リファレンス](cli.md#oont-trace)を参照してください。
- 保存先や UI についてのメモを消す前に、そこに書いてある挙動を `description` に移します。保存先のメモには、変更より前に書いたレコードの読み方のような決まりが紛れていることがあります。

## JSON Schema

形式の全体は JSON Schema [`packages/core/schemas/object-ontology.schema.json`](../../../packages/core/schemas/object-ontology.schema.json) で定義しています。拡張機能は `*.oont.json` に自動で適用し、Red Hat の YAML 拡張機能を入れていれば `*.oont.yaml` にも適用するので、入力中に補完が効きます。このスキーマは `requirements` と `x-` フィールドを受け付けますが、古いスキーマを使っているエディタではエラーになります。
