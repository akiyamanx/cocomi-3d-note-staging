# COCOMI3D設計ノート（お試し版）

COCOMI WORKS シリーズ。3Dプリンター（Bambu Lab P2S）で作りたい部品を、**写真に書いた寸法**と**質問の答え**から
仕様書ZIP（`spec.md` / `spec.json` / 元写真 / 矢印入り写真）にまとめて、工事設計部長（CadQuery）に渡すためのアプリです。

- お試し版URL: https://akiyamanx.github.io/cocomi-3d-note-staging/
- 本番はまだありません（本番は `/cocomi-3d-note/` を予定。DB名・キャッシュ名は自動で分かれます）

## 使い方
1. ホームで部品の名前を入れて「＋ 新しいノートを作る」
2. ① 写真と寸法: 写真を撮る／選ぶ → 「✏ 寸法を書く」で、測った所を指でなぞる → 長さ・種類・必ず守る/AIに任せる・道具・メモ
3. ② 質問に答える: ひとつずつ。わからなければ「わからない・AIに任せる」。写真の寸法番号（①②…）を答えに付けられる
4. ③ 仕様書を渡す: 「📦 仕様書ZIPを保存する」／スマホなら「📤 ZIPを共有する」

## データ
- 保存はこの端末の IndexedDB だけ（お試し: `Cocomi3DNoteDB_stg`）。サーバーには送りません
- ホームの「バックアップ・アプリの追加」から JSON でバックアップ／読み込み
- データ構造: `js/model.js`（`schema_version: 1`）。次段階の試し刷り記録 `prints` と版履歴 `revisions` の入れ物は用意済み

## 作り
- 静的PWA（GitHub Pages）。外部CDNなし。JSZip 3.10.2 は `vendor/` に同梱（MIT/GPLv3 デュアル、`vendor/JSZIP-LICENSE.md`）
- オープニングは COCOMI CORE（現調図・部品計算・業務Proと同じ）。`?noopening=1` で飛ばせます（テスト用）
- サービスワーカーの範囲は `/cocomi-3d-note-staging/` だけ。キャッシュ名は `c3dnote-stg-…`（他アプリのキャッシュには触らない）
- 仕様メモ: `docs/SPEC.md`

## テスト
```
npm test                                   # 単体（仕様書・質問・ZIPの中身・バックアップの形）
# e2e は puppeteer-core と Chrome が要る。リポの1つ上のフォルダを配信して /cocomi-3d-note-staging/ で開く
NODE_PATH=<node_modules> BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/flow-e2e.js [スクショ先] [サンプルZIP]
NODE_PATH=<node_modules> BASE=... node tests/e2e/pwa-e2e.js
NODE_PATH=<node_modules> BASE=... node tests/e2e/touch-e2e.js
```
- アイコン再生成: `NODE_PATH=... node tools/make-icons.js staging|prod`
- テスト用の手書き風画像: `python3 tools/make-sample-images.py tests/fixtures`（架空の部品・寸法は例）
