# 診断の一覧

Object Ontology のファイル（`*.oont.yaml` など）について「問題」パネルと `oont validate` が出す診断を、番号（コード）ごとに説明します。Turtle などの RDF ファイルのパースエラーには番号がありません。CLI では、番号はメッセージの末尾の角かっこに出ます。「問題」パネルでは、番号を押すとこのページが開きます。

番号の意味は変えません。CI やエディターの設定から、番号で診断を見分けられます。メッセージは拡張機能でも CLI でも英語で、文は変わることがあります。

例は、番号の診断が出る悪い書き方です。`objectOntology: 1` と `name` の行は省いています。

| 番号 | 重さ |
| --- | --- |
| [`yaml-syntax`](#yaml-syntax) | エラーか警告 |
| [`document-too-large`](#document-too-large) | エラー |
| [`document-invalid`](#document-invalid) | エラー |
| [`version-unsupported`](#version-unsupported) | エラー |
| [`namespace-invalid`](#namespace-invalid) | エラー |
| [`shape-invalid`](#shape-invalid) | エラー（`objects:` の値は警告） |
| [`field-unknown`](#field-unknown) | 警告 |
| [`field-missing`](#field-missing) | エラー |
| [`field-value-invalid`](#field-value-invalid) | エラー（`color` は警告） |
| [`value-duplicate`](#value-duplicate) | 警告 |
| [`extension-unreadable`](#extension-unreadable) | 警告 |
| [`name-invalid`](#name-invalid) | エラー |
| [`name-duplicate`](#name-duplicate) | エラー |
| [`type-unknown`](#type-unknown) | エラー |
| [`enum-not-string`](#enum-not-string) | 警告 |
| [`reference-unknown`](#reference-unknown) | エラー |
| [`property-unknown`](#property-unknown) | エラー |
| [`foreign-key-holder`](#foreign-key-holder) | エラー |
| [`interface-property-missing`](#interface-property-missing) | 警告 |
| [`reversed-by-invalid`](#reversed-by-invalid) | エラー |
| [`approval-with-trigger`](#approval-with-trigger) | 警告 |
| [`allowed-from-invalid`](#allowed-from-invalid) | エラー |
| [`allowed-from-mismatch`](#allowed-from-mismatch) | 警告 |
| [`allowed-from-unreachable`](#allowed-from-unreachable) | お知らせ |
| [`parameter-from-invalid`](#parameter-from-invalid) | エラー |
| [`actor-type`](#actor-type) | エラー |
| [`actor-optional`](#actor-optional) | エラー |
| [`actor-duplicate`](#actor-duplicate) | エラー |
| [`actor-without-person`](#actor-without-person) | 警告 |
| [`validation-id-invalid`](#validation-id-invalid) | エラー |
| [`renamed-from-invalid`](#renamed-from-invalid) | エラー |
| [`rule-alias-invalid`](#rule-alias-invalid) | エラー |
| [`generated-property-set`](#generated-property-set) | 警告 |
| [`rule-reference-type`](#rule-reference-type) | お知らせ |
| [`rule-object-missing`](#rule-object-missing) | お知らせ |
| [`rule-end-missing`](#rule-end-missing) | お知らせ |
| [`create-key-unset`](#create-key-unset) | お知らせ |
| [`create-required-unset`](#create-required-unset) | お知らせ |
| [`foreign-key-type`](#foreign-key-type) | お知らせ |
| [`set-value-type`](#set-value-type) | お知らせ |
| [`set-enum-value`](#set-enum-value) | お知らせ |
| [`set-parameter-type`](#set-parameter-type) | お知らせ |
| [`set-parameter-open`](#set-parameter-open) | お知らせ |
| [`example-expect-invalid`](#example-expect-invalid) | エラー |
| [`example-rejected-by-unknown`](#example-rejected-by-unknown) | エラー |
| [`example-value-invalid`](#example-value-invalid) | エラー |
| [`example-input-missing`](#example-input-missing) | エラー |
| [`example-actor-invalid`](#example-actor-invalid) | エラー |
| [`example-now-missing`](#example-now-missing) | エラー |
| [`example-object-missing`](#example-object-missing) | エラー |
| [`example-mismatch`](#example-mismatch) | エラー |
| [`example-expr-error`](#example-expr-error) | エラー |
| [`example-not-evaluated`](#example-not-evaluated) | お知らせ |
| [`validation-example-missing`](#validation-example-missing) | お知らせ |
| [`object-key-missing`](#object-key-missing) | エラー |
| [`object-key-duplicate`](#object-key-duplicate) | エラー |
| [`object-field-unknown`](#object-field-unknown) | 警告 |
| [`object-value-type`](#object-value-type) | お知らせ |
| [`object-enum-value`](#object-enum-value) | お知らせ |
| [`object-required-missing`](#object-required-missing) | お知らせ |
| [`object-link-missing`](#object-link-missing) | お知らせ |
| [`object-link-cardinality`](#object-link-cardinality) | お知らせ |
| [`objects-truncated`](#objects-truncated) | 警告 |
| [`requirement-undefined`](#requirement-undefined) | エラー |
| [`requirement-registry-missing`](#requirement-registry-missing) | 警告 |
| [`requirement-unreferenced`](#requirement-unreferenced) | 警告 |
| [`requirement-duplicate-reference`](#requirement-duplicate-reference) | 警告 |
| [`requirement-id-invalid`](#requirement-id-invalid) | エラー |
| [`requirement-title-missing`](#requirement-title-missing) | エラー |
| [`expr-language-unknown`](#expr-language-unknown) | エラー |
| [`expr-syntax`](#expr-syntax) | エラー |
| [`expr-unknown-name`](#expr-unknown-name) | エラー |
| [`expr-unknown-function`](#expr-unknown-function) | エラー |
| [`expr-type`](#expr-type) | エラー |
| [`expr-not-boolean`](#expr-not-boolean) | エラー |
| [`expr-enum-value`](#expr-enum-value) | エラー |
| [`expr-literal-invalid`](#expr-literal-invalid) | エラー |
| [`expr-constant`](#expr-constant) | 警告 |
| [`expr-reserved-name`](#expr-reserved-name) | 警告 |
| [`enum-value-unreachable`](#enum-value-unreachable) | お知らせ |
| [`action-no-rules`](#action-no-rules) | お知らせ |
| [`validation-no-expr`](#validation-no-expr) | お知らせ |
| [`requirement-source-missing`](#requirement-source-missing) | お知らせ |
| [`namespace-ambiguous`](#namespace-ambiguous) | お知らせ |
| [`namespace-shared`](#namespace-shared) | お知らせ |

## ファイルを読む

### `yaml-syntax`

YAML（JSON）として正しくありません。文は YAML を読む部品が出したものです。

```yaml
name: Room booking
name: Booking
```

直し方：示された場所の書き方を直します。`: ` を含む文や、`[`・`{`・`*`・`@` などの記号で始まる文は、引用符で囲みます。

### `document-too-large`

5,000,000 文字を超えているか、YAML のエイリアスで要素が増えすぎています。中身は読みません。

直し方：オントロジーを分け、`objects:` の例を数件にします。互いを指すエイリアスがないかも確かめます。

### `document-invalid`

全体がマッピングでないか、`objectOntology: 1` がありません。

```yaml
- Room
- Booking
```

直し方：ファイルを `objectOntology: 1` で始めます。

### `version-unsupported`

ツールが読めない形式の版です。

```yaml
objectOntology: 2
name: Room booking
```

直し方：`objectOntology: 1` と書きます。新しい版のために書かれたファイルなら、ツールを更新します。

### `namespace-invalid`

`namespace` が、`#`・`/`・`:` のどれかで終わる絶対 IRI ではありません。

```yaml
namespace: room-booking
```

直し方：`urn:object-ontology:room-booking#` のような IRI を書きます。

## 項目と値

### `shape-invalid`

値の形が違います。たとえば、リストやマッピングを書くところに文字列がある、`true`・`false` 以外の値がある、などです。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules: suspend the room
```

直し方：メッセージが求める形で書きます。

### `field-unknown`

その場所に書ける項目ではありません。無視されます。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    titel: Room
    properties:
      roomId: string
```

直し方：つづりを直します。書ける項目はメッセージに並びます。独自のメモを残すなら、名前を `x-` で始めます。

### `field-missing`

必須の項目がないか、空です。

```yaml
objectTypes:
  Room:
    properties:
      roomId: string
```

直し方：メッセージにある項目を書きます。

### `field-value-invalid`

決まった値か決まった書き方しかできない項目に、別の値があります。`op`、`color`、`foreignKey`（`Type.property` の形）、例の `name`（1行）などです。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: updateObject, objectType: Room, object: room }
```

直し方：メッセージにある値か書き方に合わせます。

### `value-duplicate`

同じ値が2回あります。1つで足ります。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    callers: [user, user]
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：重複した値を消します。

### `extension-unreadable`

`x-` の項目の値を読めませんでした。YAML のエイリアスが多すぎます。

直し方：エイリアスを使わずに書きます。

### `name-invalid`

API 名に、ASCII の英数字と `_` 以外の文字があるか、英字で始まっていません。

```yaml
objectTypes:
  meeting-room:
    primaryKey: roomId
    properties:
      roomId: string
```

直し方：`MeetingRoom` のような名前にします。人が読む名前は `displayName` に書きます。

### `name-duplicate`

同じ名前空間の2つの要素が同じ名前です。オブジェクト型とインターフェース、プロパティとリンクの端、または1つのアクション型の2つの例の名前が重なっています。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
interfaces:
  Room: {}
```

直し方：どちらかの名前を変えます。

### `type-unknown`

プロパティかパラメーターの型が、この形式にない型です。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: number
```

直し方：`integer` など、メッセージに並んでいる型を書きます。

### `enum-not-string`

文字列でないプロパティに `enum` があります。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: { type: integer, enum: [4, 8] }
```

直し方：型を `string` にするか、`enum` を消します。

## 要素どうしの参照

### `reference-unknown`

ファイルにないオブジェクト型・インターフェース・リンク型・アクション型・パラメーターを指しています。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Rooms, object: room }
```

直し方：つづりを直すか、その要素を足します。

### `property-unknown`

`primaryKey`・`titleProperty`・`foreignKey`・`set`、または例の `given` が、その型にないプロパティを指しています。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { state: suspended } }
```

直し方：つづりを直すか、型にプロパティを足します。

### `foreign-key-holder`

`foreignKey` の型が、リンクのどちらの端でもありません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
  Building:
    primaryKey: buildingId
    properties:
      buildingId: string
linkTypes:
  roomBuilding:
    from: { objectType: Room, name: building, cardinality: one }
    to: { objectType: Building, name: rooms, cardinality: many }
    foreignKey: Floor.buildingId
```

直し方：`Room.buildingId` のように、つながる2つの型のどちらかのプロパティを書きます。

### `interface-property-missing`

インターフェースを実装する型に、そのインターフェースのプロパティがありません。

```yaml
objectTypes:
  Room:
    implements: [Located]
    primaryKey: roomId
    properties:
      roomId: string
interfaces:
  Located:
    properties:
      address: string
```

直し方：型にプロパティを足すか、`implements` からインターフェースを外します。

### `reversed-by-invalid`

`reversible: true` のないアクションに `reversedBy` があるか、自分自身を指しています。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
    reversedBy: [resumeRoom]
  resumeRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：`reversible: true` を足し、この操作を元に戻す別のアクションを書きます。

### `approval-with-trigger`

`approval` と `trigger` の両方があります。システムが実行する操作が、人の承認を待つことになります。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    approval: { by: reviewer, description: The office manager approves. }
    trigger: { kind: schedule, description: Every night. }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：どちらかを消すか、申請する操作と、人が承認する操作の2つに分けます。

### `allowed-from-invalid`

`allowedFrom` に、ありえない状態が書いてあります。そのパラメーターやプロパティがない、1つのモノを指すパラメーターでない、プロパティに `enum` がない、値が `enum` にない、のどれかです。空のときと、`{ パラメーター: { プロパティ: [値] } }` の形でないときにも出ます。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
actionTypes:
  suspendRoom:
    allowedFrom:
      room: { status: [open] }
    parameters:
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { status: suspended } }
```

直し方：`type: objectRef` のパラメーターと、その型の `enum` があるプロパティを書き、値は `enum` にあるものをリストで書きます。

### `allowed-from-mismatch`

`allowedFrom` と validation、または `allowedFrom` と通る例が、違うことを言っています。`allowedFrom` にある状態を validation が必ず断る、`allowedFrom` にない状態を必ず断る validation がない、`allowedFrom` にない状態で通る例がある、のどれかです。

```yaml
exprLanguage: cel
objectTypes:
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      status: { type: string, enum: [reserved, cancelled] }
actionTypes:
  cancelBooking:
    allowedFrom:
      booking: { status: [reserved, cancelled] }
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: cancelled } }
    validations:
      - { description: 取り消せるのは予約済みの予約だけ。, expr: "booking.status == 'reserved'" }
objects:
  Booking:
    - { bookingId: B-1, status: reserved }
```

直し方：どちらが正しいかを確かめて、もう一方を直します。式と比べるのは、`exprLanguage: cel` があり、そのアクションのすべての validation に `expr` があるときだけです。[実行できる状態](object-ontology-format.md#実行できる状態)を参照してください。

### `allowed-from-unreachable`

`allowedFrom` に、どのアクションも入れず、例のオブジェクトにもない状態が書いてあります。そのプロパティを入れるアクションがあるときは、代わりに [`enum-value-unreachable`](#enum-value-unreachable) が出ます。

```yaml
objectTypes:
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      status: { type: string, enum: [reserved, archived] }
actionTypes:
  noteBooking:
    allowedFrom:
      booking: { status: [archived] }
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking }
objects:
  Booking:
    - { bookingId: B-1, status: reserved }
```

直し方：その状態にするアクションを足すか、その状態を消します。ほかのシステムが入れる状態なら、そのままにするか、プロパティに `generated: true` を付けます。

### `parameter-from-invalid`

パラメーターの `from` が `actor` でないか、値がありません。

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: objectRef, objectType: Member, from: user }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：操作する人をサーバーが埋めるなら `from: actor` と書きます。呼ぶ側が渡す値なら `from` を消します。

### `actor-type`

`from: actor` のパラメーターの型が `objectRef` でないか、一覧です。

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: string, from: actor }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：人を表すオブジェクト型を指します。`{ type: objectRef, objectType: Member, from: actor }` のように書きます。

### `actor-optional`

`from: actor` と `required: false` の両方があります。操作する人が分からなければサーバーが断るので、いつも必須です。

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: objectRef, objectType: Member, required: false, from: actor }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：`required` を消します。

### `actor-duplicate`

1つのアクションに `from: actor` のパラメーターが2つあります。操作する人は1人です。

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: objectRef, objectType: Member, from: actor }
      approver: { type: objectRef, objectType: Member, from: actor }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：1つだけ残します。別の人が承認するなら、承認を1つのアクションに分けます。

### `actor-without-person`

`from: actor` のあるアクションに `trigger` があるか、`callers` に `system` があります。システムが実行するときは、操作する人がいません。

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: objectRef, objectType: Member, from: actor }
      room: { type: objectRef, objectType: Room, required: true }
    callers: [user, system]
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：人が実行する操作と、システムが実行する操作に分けるか、`from` を消します。

### `validation-id-invalid`

validation の `id` に値がないか、使えない文字があるか、同じアクションの中で重なっています。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: cap-1, description: Only an open room., expr: open }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：`capacity` のように、英字で始まる英数字と `_` にします。同じアクションの中では、別々の `id` にします。

### `renamed-from-invalid`

`renamedFrom` は、`oont impact` が名前の変更をたどるための、変える前の名前です。名前の形が違う、いまの名前と同じ、まだ残っているものの名前、2つの要素に同じ名前を書いた、のどれかです。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: integer
      seats: { type: integer, renamedFrom: capacity }
```

直し方：置き換わった1つの要素だけに書き、前の名前の要素を消します。両方を残すなら、`renamedFrom` を消します。

## ルール

### `rule-alias-invalid`

`as` は、`createObject` のルールが作るモノに名前を付け、後のルールから指すためのものです。別の `op` に書いた、名前の形が違う、パラメーターやほかの `as` と同じ名前、作る前に使った、のどれかです。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createLink, linkType: bookingRoom, from: newBooking, to: room }
      - { op: createObject, objectType: Booking, as: newBooking, set: { bookingId: $bookingId, startsAt: $startsAt } }
```

直し方：`as` を `createObject` のルールに書き、ほかと重ならない名前にして、使うルールをその後ろに置きます。

### `generated-property-set`

`generated: true`（システムが値を決める）のプロパティを、`set` に書いています。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: { type: string, generated: true }
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: $startsAt } }
```

直し方：`set` からプロパティを消すか、`generated: true` を消します。

### `rule-reference-type`

`object`・`from`・`to` が、ルールやリンクに合わない型のモノを指しています。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: $startsAt } }
      - { op: createLink, linkType: bookingRoom, from: room, to: room }
```

直し方：正しい型のパラメーターを書きます。このアクションが作るモノなら、`createObject` のルールに `as: newBooking` を足し、`newBooking` と書きます。

### `rule-object-missing`

`modifyObject` か `deleteObject` のルールに、どのモノを変えるかが書かれていません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, set: { status: suspended } }
```

直し方：`object:` にパラメーターを書きます。まとめて変えるなら、型が `objectRef[]` のパラメーターで受け取ります。

### `rule-end-missing`

リンクのルールに、どのモノをつなぐかが書かれていません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: $startsAt } }
      - { op: createLink, linkType: bookingRoom, from: bookingId }
```

直し方：`from` と `to` の両方を書きます。

### `create-key-unset`

作るモノの主キーが、`set` にありません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { startsAt: $startsAt } }
```

直し方：主キーを `set` に書きます。システムが採番するなら、代わりにプロパティに `generated: true` を足します。

### `create-required-unset`

作るモノの `required: true` のプロパティが、`set` にありません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId } }
```

直し方：`set` に書きます。システムが決める値なら `generated: true` を足し、なくてもよい値なら `required: true` を消します。

### `foreign-key-type`

リンクを入れておくプロパティの型が、相手の主キーの型と違います。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      floor: integer
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      roomNumber: integer
      startsAt: { type: timestamp, required: true }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
    foreignKey: Booking.roomNumber
```

直し方：2つのプロパティの型をそろえます。

### `set-value-type`

`set` に書いた値が、プロパティの型に合いません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: 2026-12-29T10:00:00 } }
```

直し方：型に合う値を書きます。`timestamp` には `2026-12-29T10:00:00+09:00` のように時差が必要です。`date` は `2026-12-29` の形です。

### `set-enum-value`

`set` に書いた値が、プロパティの `enum` にありません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { status: closed } }
objects:
  Room:
    - { roomId: R-1, status: active }
    - { roomId: R-2, status: suspended }
```

直し方：メッセージに並んでいる値のどれかを書くか、`enum` に値を足します。

### `set-parameter-type`

`set` に渡すパラメーターの型がプロパティと違うか、パラメーターの `enum` に、プロパティが取れない値があります。型が `objectRef` のパラメーターは、そのモノの主キーの値とみなします。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: $room } }
```

直し方：別のパラメーターを渡すか、型をそろえます。

### `set-parameter-open`

プロパティに `enum` があるのに、パラメーターにはどの文字列でも渡せます。意図したものなら、このままでかまいません。その場合、ほかの値は実装が断ります。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      status: { type: string }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { status: $status } }
```

直し方：呼び出し側が選べる値を、パラメーターの `enum` に書きます。

## 例

### `example-expect-invalid`

`expect` が、`accepted` でも、`id` を1つ以上並べた `{ rejectedBy: [id, …] }` でもありません。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != ''" }
    examples:
      - { name: Closed room, input: { room: R-1 }, expect: rejected }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

直し方：`accepted` か、満たさない validation の `id` を書きます。

### `example-rejected-by-unknown`

`rejectedBy` の名前の validation が、このアクションにありません。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != ''" }
    examples:
      - { name: Closed room, input: { room: R-1 }, expect: { rejectedBy: [opened] } }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

直し方：このアクションの validation の `id` を書きます。`id` がなければ、validation に足します。

### `example-value-invalid`

値が、パラメーターやプロパティの型か `enum` に合いません。`now` は、時差の付いた日時です。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    examples:
      - { name: Open room, now: 2026-12-29, input: { room: R-1 }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

直し方：`2026-12-29T10:00:00+09:00` のように、型に合う値を書きます。

### `example-input-missing`

必須のパラメーターの値が、例にも `exampleDefaults` にもありません。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    examples:
      - { name: Open room, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

直し方：`input` に値を足します。どの例にも共通なら `exampleDefaults` に書きます。

### `example-actor-invalid`

操作する人が、書かれていないか、`input` に書かれているか、`from: actor` のパラメーターがないアクションに書かれています。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    examples:
      - { name: Open room, actor: U-1, input: { room: R-1 }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

直し方：`from: actor` のパラメーターがあるときだけ、`actor` を書きます。

### `example-now-missing`

式が `now` を使っているのに、例に実行する時刻がありません。今の時刻で補うと、実行する日によって結果が変わるので、補いません。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != '' && now > timestamp('2026-01-01T00:00:00Z')" }
    examples:
      - { name: Open room, input: { room: R-1 }, expect: accepted }
      - { name: Before 2026, now: "2025-12-31T00:00:00Z", input: { room: R-1 }, expect: { rejectedBy: [open] } }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

直し方：例か `exampleDefaults` に `now` を足します。

### `example-object-missing`

例が使うモノが、`objects:` にも `given` にもありません。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    examples:
      - { name: Open room, input: { room: R-2 }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

直し方：主キーを直すか、`given` にモノを足します。

### `example-mismatch`

式の結果が、例の期待と違います。メッセージに、その式と、使った値が出ます。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Room R-1 is open., expr: "room.roomId != 'R-1'" }
    examples:
      - { name: Room R-1, input: { room: R-1 }, expect: accepted }
      - { name: Room R-2, input: { room: R-2 }, expect: { rejectedBy: [open] } }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }, { roomId: R-2 }]
```

直し方：式と例のどちらが間違いかを確かめて、間違っているほうを直します。

### `example-expr-error`

例のデータで評価したら、式が途中で落ちました。多くは、値のない項目を使ったためです。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      name: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: named, description: The room has a name., expr: "room.name != ''" }
    examples:
      - { name: No name, input: { room: R-1 }, expect: { rejectedBy: [named] } }
      - { name: With a name, input: { room: R-1 }, given: { Room: [{ roomId: R-1, name: Blue }] }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

直し方：先に、値があるかを確かめます（`has(room.name) && room.name != ''`）。

### `example-not-evaluated`

例と比べなかった条件があります。`exprLanguage: cel` がない、`expr` がない、`matches` を使っている、式の入れ子が深すぎる、例のモノが5,000件以上ある、1つのファイルの例の評価が多すぎる、のどれかです。どれかはメッセージに出ます。アクションごとに1回出ます。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != ''" }
    examples:
      - { name: Open room, input: { room: R-1 }, expect: accepted }
      - { name: Closed room, input: { room: R-2 }, expect: { rejectedBy: [open] } }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }, { roomId: R-2 }]
```

直し方：メッセージにあるものを足すか、その条件は実装のテストで確かめます。

### `validation-example-missing`

例のあるアクションに、断る例か通る例のない validation があります。アクションごとに1回、例のあるアクションでだけ出ます。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != ''" }
    examples:
      - { name: Open room, input: { room: R-1 }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

直し方：境目のすぐ内側と、すぐ外側の例を足します。

## 例のデータ

### `object-key-missing`

例に主キーの値がありません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
objects:
  Room:
    - {}
```

直し方：例に主キーを書きます。

### `object-key-duplicate`

同じ型の2つの例が、同じ主キーを持っています。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
objects:
  Room:
    - { roomId: R-1 }
    - { roomId: R-1 }
```

直し方：どちらかの主キーを変えるか、例を1つ消します。

### `object-field-unknown`

例に、その型のプロパティでもリンクでもない項目があります。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
objects:
  Room:
    - { roomId: R-1, flour: 3 }
```

直し方：つづりを直すか、型にプロパティを足します。

### `object-value-type`

例の値が、プロパティの型に合いません。`"4"` のように引用符で囲んだものは文字列で、数ではありません。リストを書けるのは、型がリストのプロパティだけです。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: integer
objects:
  Room:
    - { roomId: R-1, capacity: "4" }
```

直し方：型に合う値を書きます。

### `object-enum-value`

例の値が、プロパティの `enum` にありません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
objects:
  Room:
    - { roomId: R-1, status: closed }
```

直し方：メッセージに並んでいる値のどれかを書くか、`enum` に値を足します。

### `object-required-missing`

例に、`required: true` のプロパティの値がありません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: { type: integer, required: true }
objects:
  Room:
    - { roomId: R-1 }
```

直し方：値を書きます。なくてもよいプロパティなら `required: true` を消します。

### `object-link-missing`

例のリンク先が、相手の型の例にありません。相手の型の例が1件もなければ、この診断は出ません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: timestamp
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
objects:
  Room:
    - { roomId: R-1 }
  Booking:
    - { bookingId: B-1, room: R-9 }
```

直し方：キーを直すか、リンク先の例を足します。

### `object-link-cardinality`

`cardinality: one` のリンクの端に、2つ以上のモノがつながっています。相手の側に書いたリンクも数えます。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: timestamp
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
objects:
  Room:
    - { roomId: R-1 }
    - { roomId: R-2 }
  Booking:
    - { bookingId: B-1, room: [R-1, R-2] }
```

直し方：1つにするか、端を `cardinality: many` にします。

### `objects-truncated`

例が 5,000 件を超えています。残りは読みません。

直し方：例を型ごとに数件に減らします。`objects:` は例を書く場所で、データの置き場所ではありません。

## 要件

### `requirement-undefined`

参照した ID が、台帳（`requirements:`）にありません。

```yaml
requirements:
  REQ-001: Members can book a room
objectTypes:
  Room:
    requirements: [REQ-001, REQ-010]
    primaryKey: roomId
    properties:
      roomId: string
```

直し方：ID を直すか、台帳に要件を足します。

### `requirement-registry-missing`

要件の参照があるのに、台帳がありません。1回だけ出ます。

```yaml
objectTypes:
  Room:
    requirements: [REQ-001]
    primaryKey: roomId
    properties:
      roomId: string
```

直し方：トップレベルに `requirements:` を足し、要件ごとに ID と見出しを書きます。

### `requirement-unreferenced`

どの要素も、この要件を参照していません。

```yaml
requirements:
  REQ-001: Members can book a room
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
```

直し方：要件を実現する要素に ID を書きます。まだなければ、オントロジーに足りないものがあります。

### `requirement-duplicate-reference`

1つのリストに、同じ ID が2回あります。

```yaml
requirements:
  REQ-001: Members can book a room
objectTypes:
  Room:
    requirements: [REQ-001, REQ-001]
    primaryKey: roomId
    properties:
      roomId: string
```

直し方：重複した ID を消します。

### `requirement-id-invalid`

ID に使えない文字があるか、64 文字を超えています。

```yaml
requirements:
  REQ 1: Members can book a room
```

直し方：`REQ-001` のように、英字で始め、英数字と `_`・`-`・`.` だけで書きます。

### `requirement-title-missing`

台帳の要件に `title` がありません。

```yaml
requirements:
  REQ-001: { source: requirements.md }
objectTypes:
  Room:
    requirements: [REQ-001]
    primaryKey: roomId
    properties:
      roomId: string
```

直し方：短い `title` を書きます。

## 式

### `expr-language-unknown`

`exprLanguage` の値が `cel` でないか、値がありません。

```yaml
exprLanguage: javascript
```

直し方：`exprLanguage: cel` と書くか、行を消します。この行がなければ、ツールは式を読みません。

### `expr-syntax`

`exprLanguage: cel` と書いてあるのに、式が CEL として読めません。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Room R-1 stays open.
        expr: room.roomId = 'R-1'
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：示された場所を直します。式でなくメモなら、`description` に移して `expr` を消します。`expr` は必須ではありません。

### `expr-unknown-name`

式の中の名前が、アクションのパラメーターにも、点の前にあるモノのプロパティやリンクにもありません。`as` で付けた名前も使えません。条件は、ルールを実行する前に確かめるものだからです。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: room.roomID == 'R-1'
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：名前を直します。近い名前があれば、メッセージに出ます。

### `expr-unknown-function`

その名前の関数がないか、渡している値の数や型が違います。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: count(room.roomId) > 3
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：CEL の関数か、`date`・`dateIn`・`daysBetween`・`abs` を使います。[式](object-ontology-format.md#式)を参照してください。

### `expr-type`

一緒に使えない型の値を、比べるか計算しています。`integer` は `int`、`decimal` は `double` です。`double == int` は、小数と整数を比べているという意味です。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: room == 'R-1'
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：同じ型の値にそろえます。`room.roomId == 'R-1'`、`price == 1.0` のように書きます。

### `expr-not-boolean`

式の結果が、真か偽になりません。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: room.roomId
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：比較などの条件にします。

### `expr-enum-value`

`enum` にない文字と比べています。結果はいつも同じになります。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: The room is open.
        expr: room.status == 'open'
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：メッセージに並んでいる値のどれかを書くか、`enum` に値を足します。

### `expr-literal-invalid`

`timestamp()`・`duration()`・`date()` に渡した文字が読めません。長さの単位に「日」はありません。30日は `720h` です。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: now < timestamp('2026-12-29')
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：`timestamp('2026-12-29T10:00:00+09:00')`、`duration('1h30m')`、`date('2026-12-29')` のように書きます。

### `expr-constant`

パラメーターも `now` も使っていない式です。結果はいつも同じになります。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: 1 == 1
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：条件を書くか、`expr` を消します。

### `expr-reserved-name`

パラメーター、プロパティ、リンクの端の名前が、式の中で使えないものです。パラメーターでは `package`・`in` などの CEL の予約語と `now`、プロパティとリンクの端では `in`・`true`・`false`・`null` だけです。`params` という名前のパラメーターは使えますが、渡された入力を調べる `params` が使えなくなります。`exprLanguage: cel` と書いたファイルでだけ出ます。

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      package: { type: string }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：名前を変えます。式で使わないなら、そのままでもかまいません。

## 使われていないもの

### `enum-value-unreachable`

どのアクションでもその値にならず、例のデータにもありません。アクションが足りないか、使わない値が残っています。調べるのは、どれかのアクションが `set` するプロパティだけです。どの文字列でも渡せるアクションがあれば調べません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { status: suspended } }
```

直し方：その値にするアクションを足します。初めからその値なら、例を足します。使わない値なら消します。

### `action-no-rules`

アクションに `rules` がなく、何を変えるのかが書かれていません。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    description: Suspend a room.
```

直し方：変えるものを `rules` に書きます。オントロジーのモノを何も変えないアクションなら、このままでかまいません。

### `validation-no-expr`

説明だけで `expr` のない validation があります。アクションごとに1回出ます。

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - Only an administrator may do this.
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

直し方：式で書ける条件なら `expr` を足します。必須ではありません。

### `requirement-source-missing`

`source` に書いたファイルがありません。パスはオントロジーのファイルからの相対パスで、`#` より後ろは除いて探します。URL と絶対パスは調べません。まだ保存していないオントロジーでも調べません。

```yaml
requirements:
  REQ-001: { title: Members can book a room, source: requirement.md }
objectTypes:
  Room:
    requirements: [REQ-001]
    primaryKey: roomId
    properties:
      roomId: string
```

直し方：パスを直すか、`source` を消します。

## お知らせ

### `namespace-ambiguous`

`namespace` がなく、`name` に ASCII 以外の文字があります。省略時の namespace は `name` の ASCII の英数字だけから作るので、ほかのオントロジーと同じになることがあります。

```yaml
name: 会議室予約
```

直し方：`namespace` を書きます。

### `namespace-shared`

`oont validate` で調べたファイルのうち、2つ以上の namespace が同じです。同じ名前の要素が同じ IRI になります。CLI だけが出します。

直し方：オントロジーごとに別の `namespace` を書きます。
