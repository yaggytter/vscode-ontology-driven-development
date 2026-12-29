# Run the examples of an ontology against your code / オントロジーの例を実装に流す

The meeting room ontology has examples of what is accepted and what is rejected. `oont export cases` writes them as JSON, and `cases.test.mjs` runs each one against `service.mjs`, a booking service written by hand with SQLite.
会議室予約のオントロジーに書いた「通る例」と「断る例」を、`oont export cases` で JSON に書き出し、手で書いた予約サービス（`service.mjs`、SQLite）に1件ずつ流します。

| File / ファイル | |
| --- | --- |
| `service.mjs` | The code under test. It does not read the ontology, and its tables have names of their own. / テストの対象。オントロジーは読まず、表や列の名前も変えてあります。 |
| `adapter.mjs` | **The part to write for your project.** It loads the data, calls the code and reads the data back. / **自分のプロジェクトで書く部分。** データを入れ、呼び出し、あとのデータを読みます。 |
| `compare.mjs` | Compares the outcome, the condition that rejected, and the data afterwards. / 通るか断るか、断った条件、あとのデータを比べます。 |
| `cases.test.mjs` | One test for each example. / 例1件につき1つのテスト。 |
| `oont.config.yaml` | What `oont check` runs / `oont check` が回す検査 |

Needs Node.js 22.13 or later, and the CLI built in this repository / Node.js 22.13 以上と、このリポジトリでビルドした CLI が必要です:

```sh
npm ci && npm run build          # in the repository root / リポジトリ直下で
cd examples/cases-nodejs
npm test                         # writes cases.json, then runs it / cases.json を作ってから実行
npm run check                    # the tests, then oont check with their results / テストのあと、その結果も使って oont check
```

In your own project, make the file with the published CLI, and copy the templates in [`skills/ontology-driven-development/assets/cases/`](../../skills/ontology-driven-development/assets/cases/) / 自分のプロジェクトでは、公開版の CLI で JSON を作り、上のひな形をコピーします:

```sh
oont export cases ontology/room-booking.oont.yaml -o test/cases.json
```

- The adapter is not given what an example expects, so it cannot simply return it. / つなぎには期待を渡しません。期待をそのまま返して合格できないようにするためです。
- Return `after` from the adapter too. Without it, a change that writes the wrong thing goes unnoticed, and the test says that it did not compare the data. / つなぎは `after` も返してください。返さないと書き込みの間違いに気づけません。そのときは、データを比べていないことをテストが表示します。
- Side effects such as notifications are not compared. Test them yourself. / 通知などの副作用は比べません。別にテストしてください。
- The examples show only the cases that somebody wrote. A mistake outside them is not found. / わかるのは、書いてある例のことだけです。例にない間違いは見つかりません。
