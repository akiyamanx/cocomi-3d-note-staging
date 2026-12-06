# COCOMI3D設計ノート（お試し版）

COCOMI WORKS シリーズ。3Dプリンター（Bambu Lab P2S）で作りたい部品を、**写真に書いた寸法**と**質問の答え**から
仕様書ZIP（`spec.md` / `spec.json` / 元写真 / 矢印入り写真）にまとめて、工事設計部長（CadQuery）に渡すためのアプリです。

- お試し版URL: https://akiyamanx.github.io/cocomi-3d-note-staging/
- 本番はまだありません（本番は `/cocomi-3d-note/` を予定。DB名・キャッシュ名は自動で分かれます）

## 使い方（v0.3.0）
はじめてなら、ホームの「✨ ふたがはまる小物ケースで練習する」から。図・合格条件・1号目の記録が入った練習ノートが作られます（ふたと箱のすき間を測るだけの安全な題材）。
1. ホームで部品の名前を入れて「＋ 新しいノートを作る」
2. **1 合格条件**: めあて・使う場面・「こうなったら合格」の基準（確かめ方つき）を先に書く。空でもOK（仕様書には「未回答」と出る）
3. **2 写真と寸法**: 写真を撮る／選ぶ → 「✏ 寸法を書く」で測った所をなぞる → 長さ・種類・**出どころ**（実測／メーカー資料／仮定／計算）・**変えてよさ**（変えちゃダメ／相談すれば変えてOK／まだ測ってない）・道具・メモ。選ばなかった項目は「未回答」（おまかせにはならない）
4. **3 質問**: ひとつずつ。答えなかった質問は仕様書で「未回答（勝手に決めず質問してください）」になる
5. **4 確かめる**: 必要なものだけ足す。組み立て（順番・ぶつかり・工具が届くか）／動く（範囲・端と途中でぶつからないか）／力がかかる（向き・場所・支え。お試し計算へのつながり）。**ぶつかり確認は強さの確認ではない**／**計算だけでは安全は証明できない**の注意つき
6. **5 お試し計算**: 片持ちの曲げ／サーボのトルク余裕／重心と倒れにくさ。**どれも目安の数字**
7. **6 試作の記録**: 刷るたびに「第1号、第2号…」。材料・刷る向き・設定、測る場所ごとに 設計の値→測った値→差（自動）→原因の見立て（刷ったらずれた／設計のすき間が足りなかった）→次に変えること、手ざわり、写真。次の号を作ると前の号は固定（直すときは確認＋直した記録が残る）。比べ表で号どうしを並べる（測り方や合格条件が違うと警告、変えた条件が多いと「少しずつ」のヒント）
8. **7 仕様書**: 「📦 仕様書ZIPを保存する」／スマホなら「📤 ZIPを共有する」。「第N号まで」を選ぶと号ごとのZIPになる

## データ
- 保存はこの端末の IndexedDB だけ（お試し: `Cocomi3DNoteDB_stg`）。サーバーには送りません
- ホームの「バックアップ・アプリの追加」から JSON でバックアップ／読み込み
- データ構造: `js/model.js`（`schema_version: 3`。1・2のノートは開くと自動で足りない欄が足される。保存は直したときだけ）。（旧メモ）次段階の試し刷り記録 `prints` と版履歴 `revisions` の入れ物は用意済み

## 作り
- 静的PWA（GitHub Pages）。外部CDNなし。JSZip 3.10.2 は `vendor/` に同梱（MIT/GPLv3 デュアル、`vendor/JSZIP-LICENSE.md`）
- オープニングは COCOMI CORE（現調図・部品計算・業務Proと同じ）。`?noopening=1` で飛ばせます（テスト用）
- サービスワーカーの範囲は `/cocomi-3d-note-staging/` だけ。キャッシュ名は `c3dnote-stg-…`（他アプリのキャッシュには触らない）
- 計算は `js/calc.js`（画面なし・単体テスト付き）、画面は `js/calcview.js`、出典の一覧は `js/sources.js`（調査 `cocomi-3d-note-knowledge` の S01〜）
- 仕様書（spec.md / spec.json）は schema 3（合格条件 `brief`・寸法の `source`/`flex`・`checks`・`trials`・`comparison`・`designer_checklist`・`unanswered` を追加。2までの項目はそのまま。`dimensions[].priority` は must/ai に加えて pending（まだ測ってない・未回答）が入ることがある）。schema 2 の説明: 1の項目はそのまま、`calculations` / `materials_reference` / `references` / 注意の `basis`（出典あり・推測・経験則）などを足しただけ
- 仕様メモ: `docs/SPEC.md`

## テスト
```
npm test                                   # 単体（仕様書・質問・ZIPの中身・バックアップの形）
# e2e は puppeteer-core と Chrome が要る。リポの1つ上のフォルダを配信して /cocomi-3d-note-staging/ で開く
NODE_PATH=<node_modules> BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/flow-e2e.js [スクショ先] [サンプルZIP]
NODE_PATH=<node_modules> BASE=... node tests/e2e/pwa-e2e.js
NODE_PATH=<node_modules> BASE=... node tests/e2e/touch-e2e.js
NODE_PATH=<node_modules> BASE=... node tests/e2e/upgrade-e2e.js   # 古い形（schema 1）のノート・バックアップが開く／読める
NODE_PATH=<node_modules> BASE=... node tests/e2e/v3-e2e.js [スクショ先]   # v0.3.0: 合格条件〜試作記録〜号ごとのZIP・古い形(schema 2)の移行
NODE_PATH=<node_modules> BASE=... node tests/e2e/shots-e2e.js <出力先>   # スマホ幅390・PC幅1280のスクショと横あふれ確認
```
- アイコン再生成: `NODE_PATH=... node tools/make-icons.js staging|prod`
- テスト用の手書き風画像: `python3 tools/make-sample-images.py tests/fixtures`（架空の部品・寸法は例）
