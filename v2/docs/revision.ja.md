# 指定カットの修正と追加費用

## 計画がある案件

まず `tsugite check --status --json` で採用中の計画を確認し、`plan.timeline.clips` の id を使います。持ち込み素材は input-0 から、生成カットは make で指定した名前です。案件フォルダに編集したいカットだけの edits.json を用意します。

```json
[
  {"id":"shot-b","prompt":"同じ赤い傘を左手に持つ。画角と衣装を保つ。"},
  {"id":"input-0","path":"assets/opening-v2.mp4"}
]
```

1. `tsugite revise --changes edits.json` で変更案を確認します。内容の変更はありません。変更対象は changed、指定外と同じ内容のものは kept、持ち込みの差し替えは replace、生成が必要なものは regenerate、過去の完成版を再利用できる変更は reused です。元のカットと入れ替える素材は同じ尺に収めます。
2. costs はサービス別に追加引当額 additional、使用済み spent、予約中 reserved、上限 limit、今回分を引いた残り remaining を示します。単位は各サービスのクレジットです。再利用は追加ゼロ。見積額は確定した請求額とは限りません。unknown や blocked があれば、未精算、素材の欠落、残高などを解決します。プラグインの見積もりが得られない場合は処理が止まります。
3. 編集依頼の範囲で反映するときは `tsugite revise --changes edits.json --apply <previewId>` を使います。見積もり後の入力、計画や利用状況が変わったら再確認します。元の YAML は `.tsugite/revisions/` に残ります。以前の素材と承認履歴を保持し、新しい計画は承認待ちになります。エラーが出たら現在の YAML と backup を確認してから再開してください。
4. `tsugite plan` の確認画面で人が新しい計画を確認します。素材の生成、課金、外部送信、完成確認は個別の許可範囲で進めます。以前の承認を流用しません。指定外の生成素材が未完成なら、そのまま一括生成に進みません。

生成プロンプトまたは同じ尺の素材パスを変更する機能です。音声、字幕、順序、尺、生成モデルを一緒に変更する場合は通常の計画変更を使います。生成指示を同じまま撮り直す場合は、確認画面の見積もりを確認し、そのカットの作り直しを選びます。

## カット表だけがある場合

`tsugite revise --proposal proposal.json` は修正後のカット表と見積もりを返します。カット表の追加項目も保持します。Mac の案件や承認への書き込みはありません。以下は架空の数値です。

```json
{
  "cuts":[{"id":"a","prompt":"夜道の引き"},{"id":"b","prompt":"歩く人の寄り"}],
  "changes":[{"id":"b","prompt":"手元の赤い傘に寄る"}],
  "quotes":[{"id":"b","service":"demo","credits":6}],
  "accounts":{"demo":{"spent":5,"reserved":2,"limit":20}}
}
```

修正後の生成に必要な見積もりだけを quotes に入れます。料金情報がなければ省き、価格不明のまま残します。state の既定は new です。reuse、reserved、uncertain はそれぞれ再利用確認済み、引当済み、結果不明の記録がある場合に使います。カット表の照合だけで実ファイルの一致を判断しません。

開発時は v2 ディレクトリから `node scripts/build-portable.mjs 新規ディレクトリ` で依存のない相談用ファイルを作れます。`tsugite-story.mjs` の引数は相談文、任意の秒数、任意の `--full` です。`tsugite-revise.mjs` は上と同じ JSON を標準入力から受け取ります。どちらも Node で実行し、標準出力に結果を返します。
