# nitoyon/pokesleep-tool から取り込んだ計算コード

個体の期待値タブ（src/lib/expect.ts）で使う計算本体です。

- 出典: https://github.com/nitoyon/pokesleep-tool （MIT License, LICENSE.md 参照）
- 取り込み元コミット: 59b08da54e29bcda9f877be31dc832a4618bdc1a（2026-12-10）
- data/pokemon.json のみ b5ef00fdb1a04dfc30dc9a810b9673d915e0008b（2026-12-21、ユキハミ・モスノウ・リオル(ホリデー)のデータ追加）
- data/event.json のみ main ブランチの 2026-12-28 時点。アプリは「編成」を開いたとき、元リポジトリの最新のイベントも読みに行く（src/lib/event.ts）
- 変更点: util/NumberUtil.ts の i18next 依存を外しただけ。他は元のまま。
- 更新するときは、同じファイルを元リポジトリの src/util・src/data から上書きコピーし、`npx tsc -b` と `npx vitest run` で確認する。
