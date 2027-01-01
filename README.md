# ポケスリ育成シミュレーター

ポケモンスリープの育成コスト（アメ・ゆめのかけら）をポケモンごとに計算してリスト表示する Web アプリ。

- 公開URL: https://tikurin8888-hub.github.io/pokesleep-training-sim/
- ポケモンごとに 通常アメ / ミニアメブースト / アメブースト を選択、ON/OFF で合計対象を切替
- 万能アメ（S/M/L）・タイプアメ（S/M/L）の在庫を、リスト順に不足分へ自動割当（タイプアメ優先 → 余り最小）
- 睡眠（スコア100固定・30日以上はGSD込み）、せいちょうのおこう、おひるね島（チケットあり/なし）での目安日数
- アメとEXPをまとめて入力（育成計画 → 育成リスト）: 1匹ずつ開かずに、今のLv・次Lvまでの残りEXP・手持ちアメを、Lvの高い順（同じLvは図鑑番号順。ボックスの「Lv順」と同じ）の表で続けて入れる（リストの優先順位は変わらない）
- 「育成した」を押すと、上げたLv・進化と、使ったアメ・かけらをまとめて反映（計算は `src/lib/train.ts`）
- もらったEXPを足す（育成計画の1匹の画面）: おひるね島などで入ったEXPを入れると、Lvと次Lvまでの残りが変わる
- アメブの残り個数（育成計画 → 結果リスト）: 上限から、使った数とONのアメブの分を引く。進化に使うアメは数えない
- 次に育てるならこの子（育成計画 → 次に育てる）: ボックス全員を、アメ100個・かけら1万あたりのエナジーの伸びが大きい順に並べる（計算は `src/lib/next.ts`）
- 結果リストを画像で保存、JSON でバックアップ
- Google ログインでクラウド保存・端末間同期（Firebase）。クラウドの版を確かめてから保存し、ほかの端末の新しいデータは上書きしない（判断は `src/lib/sync.ts`）。1日1つ・7つまで控えを残し、「データ」タブで戻せる

- ボックス: 1匹を開いてLvを変えると、判定・期待値・育成のアメが同時に変わる（お試しのLvは保存しない）。未実装のLv80も「予測」で見られ（厳選の「比べるLv」にもある）、5枠目のサブスキルの伸びが分かる。「キャンチケ」をONにすると、いいキャンプチケット使用時（おてつだいの速さ・最大所持数1.2倍）の結果になる（保存しない）
- 判定: 個体ごとに「料理何食分か」「神個体の何%か」「同じポケモンの中で上位何%か」を出し、育てる価値を判定（計算は `src/lib/select.ts`）。エナジーチャージ持ちのスキル得意は、スキル回数でなく、スキルLvを最大にしたときの1日の総エナジーで見る。好物かどうか・スキルLv・Lvを変えると順位や判定が変わる子は、条件ごとの結果を表で出す（厳選では「きのみ」を好物・好物でないに切り替えられる）
- 判定の速さ: 性格・サブスキル違いの数千匹は `src/lib/quick.ts` でまとめて計算する（1匹ずつの計算と同じ値）。結果は端末に覚え（`src/lib/results.ts`）、個体・設定・計算のプログラムが変わったものだけ計算し直す
- サブスキルのたね・まっしろミント: 使った後の姿を判定し直し、使う価値があるか、いつ使うかを助言（計算は `src/lib/items.ts`）。EXP↓の性格は、減るアメとかけらも出す。ボックスの「たね・ミント」に候補をおすすめ順で並べる
- データを守る工夫: 壊れた行があっても開けるように読み込み時に直し（`src/lib/storage.ts` の `normalize`）、エラーが出た画面は読み込み直しとデータの書き出しを出す（`ErrorBoundary.tsx`）。公開し直した直後に古い画面が部品を読めなければ、自動で読み込み直す（`main.tsx`）
- 来週の備蓄（料理 → 来週の備蓄）: カレー・サラダ・デザートから1つずつ選ぶと、来週がどの種類でも同じ食数を作れるように、バッグの上限内で残す食材の数を出す（計算は `src/lib/prep.ts`）
- 今週のおすすめ編成（ボックス → 編成）: フィールドと好きなきのみから、1日の総合エナジーの合計が一番高い5匹をボックスから探す。必ず入れる子・使わない子を選べ、次に良い子も出す（計算は `src/lib/team.ts`）
- 編成のイベントのバフ: 開催中のイベント（スキル確率・スキルLv・食材・きのみ・料理など）を自動で反映する。自分で選ぶ・なしにもできる。ほかの画面の期待値には入れない（`src/lib/event.ts`）
- 料理: 作りたい料理と食数、手持ちの食材（食材画面のスクショ・貼り付けでも入る）を入れると、足りない食材を一番早く集められる5匹をボックスから探し、食材ごとの日数を出す。5匹で集めきれないときは、手持ちの割合が少ない食材から順に、入れ替える子と日数を出す。バッグの上限も考慮する。メインスキルで集まる食材は数えない。必ず入れる子・使わない子を選べる。「作った」を押すと、1食分の食材と残りの食数を減らす（計算は `src/lib/party.ts`）

## 計算の前提

| 項目 | 値 |
| --- | --- |
| アメ1個のEXP | Lv25未満 40 / Lv25〜29 35 / Lv30以上 25（性格EXP↑: 47/41/30、↓: 33/29/21） |
| ミニアメブースト | EXP 2倍・かけら 4倍 |
| アメブースト | EXP 2倍・かけら 5倍 |
| 万能アメ | S=3, M=20, L=100 個分 |
| タイプアメ | S=4, M=25, L=125 個分 |
| 睡眠EXP | スコア100で1日100（性格↑1.18倍・↓0.82倍、睡眠EXPボーナス1つにつき+14%）。30日以上かかるときは30日ごとにGSD3日間（2倍/3倍/2倍）を含める |
| おこう | 睡眠EXP 2倍 |
| おひるね島 | 1日150EXP（性格↑のみ1.18倍）。チケット1枚で7日間4倍。7日未満で終えると獲得EXP半分 |

レベル別必要EXP・かけらの表、EXPタイプ、ポケモン一覧は [nitoyon/pokesleep-tool](https://github.com/nitoyon/pokesleep-tool) のデータを使用。

## ポケモンの追加

```sh
curl -sO https://raw.githubusercontent.com/nitoyon/pokesleep-tool/main/src/data/pokemon.json
curl -s https://raw.githubusercontent.com/nitoyon/pokesleep-tool/main/src/i18n/ja/pokemons.json -o ja.json
python3 scripts/gen-pokemon.py pokemon.json ja.json > src/data/pokemon.ts
```

## 料理の追加

`src/data/recipes.ts` に1行足す。食材数の出典は [SleepAPI/sleepapi](https://github.com/SleepAPI/sleepapi) の `common/src/types/recipe`（Apache License 2.0）。

## Firebase（Googleログイン・クラウド保存）の設定

1. https://console.firebase.google.com でプロジェクトを作成（Googleアナリティクスはオフでよい）
2. 「構築 → Authentication → 始める → Sign-in method」で **Google** を有効化
3. 「Authentication → 設定 → 承認済みドメイン」に `tikurin8888-hub.github.io` を追加
4. 「構築 → Firestore Database → データベースを作成」（本番環境モード、リージョンは asia-northeast1 など）
5. Firestore の「ルール」タブに `firestore.rules` の中身を貼って公開
6. 「プロジェクトの設定 → マイアプリ → ウェブ（</>）」でアプリを登録し、表示された `firebaseConfig` を `src/firebase-config.ts` に貼る

Firebase 未設定のときは、データはブラウザ（localStorage）にだけ保存される。

### スクショ読み取り（ボックス）

Firebase AI Logic（Gemini Developer API の無料枠）を使う。コンソールの「AI → AI Logic → 始める」で **Gemini Developer API** を選んで有効化する（請求先の登録は不要。無料枠の上限を超えるとエラーになるだけ）。AI Logic は App Check 必須のため、App Check で「Fraud Defense（旧 reCAPTCHA Enterprise）」にサイトキーを登録し、同じキーを `src/firebase-config.ts` の `appCheckSiteKey` に入れる（reCAPTCHA Classic は非推奨で登録できない）。
写真を選ぶほか、コピーした画像を「貼り付け」ボタンか Ctrl+V で読み取れる（端末に写真を残さなくてよい）。
モデルは `src/lib/screenshot.ts` の `MODELS` を上から順に試す。

## 開発

```sh
npm install
npm run dev
npx vitest run
```
