# COCOMI3D設計ノート（お試し版）

COCOMI WORKS シリーズ。3Dプリンター（Bambu Lab P2S）で作りたい部品を、**写真に書いた寸法**と**質問の答え**から
仕様書ZIP（`spec.md` / `spec.json` / 元写真 / 矢印入り写真）にまとめて、工事設計部長（CadQuery）に渡すためのアプリです。

- お試し版URL: https://akiyamanx.github.io/cocomi-3d-note-staging/
- 本番はまだありません（本番は `/cocomi-3d-note/` を予定。DB名・キャッシュ名は自動で分かれます）

## 使い方（v0.5.2・家族へのお約束を最初に）
COCOMI家族のAIが、アプリや台帳を見たときに最初に説明書を読めるようにしました。
- 置き場の `notes/data.json` の **いちばん上の欄** に `_家族へのお約束` を書く（約束・ファイル名の決まり・送り主・説明書 `docs/family-guide.md` へのリンク）。アプリは読むときに気にしない（知らない欄として持ち回るだけ）。お約束がない台帳も、これまでどおり読める
- 置き場に台帳があるのにお約束がないときは、中身が同じでも「GitHubに保存」で1回だけ書いて付ける（「GitHubから読み込む」だけなら書かない）
- せっていの「☁️ GitHubに保存」カードと「📬 家族からのお届け」の画面に、「👨‍👩‍👧 COCOMIファミリーへ：最初に読んでね」と説明書へのリンク
- 置き場リポの README のいちばん上にも同じ案内

## 使い方（v0.5.1・家族からのお届け）
COCOMI家族のみんな（🌸ここちゃん・🌙澪ちゃん・🔮クロちゃん・🌟きみちゃん・🦋葵）が「お届け」を送れるようにしました。台帳に入れるかは、これまでどおりアキヤがアプリで中身を見て決めます。
- **送り主 `from`**: お届けのファイルに `koko` / `mio` / `kuro` / `kimi` / `aoi`。書いていなければ **🦋葵から**（前からのお届け）、知らない名前は **❓不明から**
- 「📬 家族からのお届けを見る」のいちらんに、送り主を名前と絵文字で出す（例: 「🔮クロちゃんから」）。入れたお届けで足されたいきさつにも「📬 🔮クロちゃんからのお届け」が付く（入れた記録は「🔮クロちゃんからのお届け「…」を台帳に入れた」）
- お届けの中身は信用しない文字として扱う: 画面は文字としてだけ出す（HTMLは動かない）、制御文字は消す、大きさに上限（ファイル10万文字・題120・ひとこと600）。中身が自分で「お届けから」の印を付けることはできない
- ファイル名の決まり: `inbox/YYYYMMDD-HHMM-<送り主>-<名前>.json`（同時に書いてもぶつかりにくい）。家族向けの書き方: 置き場リポの `docs/family-guide.md`
- **🌸 ここちゃんに渡す用で書き出す**（ノートの「葵とやりとり」タブ）: この件の台帳を、ここちゃん（Google AI Studio）にそのまま貼れる文章でコピーする。最後に、ここちゃんが返事を書く形（「送り主: ここ」＋「助言: 〜」など）が入っている
- 取り込み文: 先頭（どこでも）に **「送り主: ここ」** の1行があると、だれも書いていない行はここちゃんになり、取り込んだ記録は「🌸ここちゃんからの取り込み文を取り込んだ」になる。``` で囲まれた行の形の返事も読める

## 使い方（v0.5.0・GitHubに保存）
台帳を、アキヤだけが見られる非公開の置き場 **akiyamanx/cocomi-3d-notes-data**（GitHub）に置けるようにしました。スマホと Surface で同じ台帳が見られます。
- **せってい → ☁️ GitHubに保存**: 置き場（最初から入っている）と合鍵（GitHub の Fine-grained トークン）を入れて「🔑 合鍵を保存してつなぐ」。作り方は [docs/token-guide.md](docs/token-guide.md)
- ボタン: **⬆️ GitHubに保存**（合わせて保存）／**⬇️ GitHubから読み込む**（持ってくるだけ）／**📬 家族からのお届けを見る**／**🗑 合鍵を消す**。「自動で同期する」で、開いたとき・直して少したったときに自動で合わせる
- 状態の行: 「最終同期: 12/9 21:05（日本時間）」か、ふつうの日本語のエラー（合鍵が使えません／権限が足りません／つながりませんでした など）
- はじめてつなぐときは、送る前に端末の台帳の控えを自動で残す（JSONファイル＋端末の localStorage。「バックアップファイルを読み込む」で戻せる形）。置き場が空なら端末の台帳を上げ、両方にあれば id ごとに合わせる（何も消さない）
- **📬 家族からのお届け**（v0.5.0 では「葵からのお届け」）: 家族が置き場の `inbox/` に入れた「決めたこと」を、中身（全文）・入れる先の件を見てから「✅ これを台帳に入れる」／「✅ ぜんぶ台帳に入れる」。件は名前で探し、なければ新しく作る。入れた印（`applied_inbox`）を台帳に残し、ファイルは片づける（同じお届けは二度入らない）
- 合鍵はこの端末の localStorage にだけ（伏せ字・ログやURLやGitHubには書かない）。写真は送らない（写真は端末だけ）。公開リポジトリには保存しない

## 使い方（v0.4.1・台帳型）
アプリを開くと、COCOMI のオープニング（正20面体が組み上がって中心で光る）の前に、暗い「はじめの画面」が出ます。「タップしてはじめる 🔊」で音つき、「🔇 音なしではじめる」または「スキップ」も選べます。音あり/なしは端末に覚えます（お試し版は本番と別）。せっていからも切り替えられます。iPhone はマナーモードだと音が出ないことがあります。

## 使い方（v0.4.0・台帳型）
考えるのは葵ちゃんとの会話。アプリは「決めたこと」を、あとから見返すための**台帳**です（長い質問の流れはなくしました）。
下のナビ: **いちらん / この件 / 写真 / せってい**。

1. **いちらん**: 件ごとにサムネイル・状態（相談中／印刷待ち／測定待ち／補正中／完成）・次にやること。「ぜんぶ / やり取り中 / 完成」でしぼれる。はじめてなら「✨ ふたがはまる小物ケースで練習する」
2. **まとめ**: 目的・合格条件・状態（ふだんは自動）・次にやること（だれが／できたチェック）・**5つの必須チェック**（何を作る？／合格条件／つなぎ目はある？／まだ決まっていないこと／次にやること）・まだ決まっていないこと（おまかせではない）
3. **いきさつ**: だれ（アキヤ／葵／澪／ここちゃん／その他＋名前）・種類（決めた／助言／補正／結果／質問／メモ）・理由。消さずに「取り消し」で線を引く
4. **合格条件**・**部品とつなぎ目**（部品カード、つなぎ目は A − B のすき間をねらいの幅と比べて「きつい／ちょうどいい／ゆるい」、見た目の欄は使うときだけ）
5. **寸法**: 写真に矢印で寸法を書く。寸法カードに **出どころ**（実測／メーカー資料／仮定／計算）と **変えてよさ**（変えちゃダメ／相談すれば変えてOK／まだ測ってない）のタグ
6. **確かめる**・**試作**（第N号のカード、次の号を作ると前の号は 🔒 固定）・**比べる**（測る場所ごとの縦カード。スマホでも切れない）・**お試し計算**
7. **写真**: 件の写真をまとめて見る。取り込む写真は長い辺 1600px・JPEG で小さくして保存
8. **仕様書**: ZIP（spec.md / spec.json / 写真）。schema 4
9. **葵とやりとり**: 「👀 葵に見せる」まとめ（文字だけ・写真やキーは入らない）をコピー。「📥 葵からの取り込み文」を貼る → 読み取る（まだ変えない）→ 変わる内容と注意を確認 → 取り込む（いきさつに残る）→ 必要なら「さっきの取り込みを取り消す」

取り込み文の形: JSON `{"cocomi3d_import":1, decisions, dims, prints, parts, joints, look, next, open, brief, status, noJoints}`（```json で囲んでもOK）か、1行ずつ `決めた: 〜` `助言: 〜` `補正: 〜` `結果: 〜` `質問: 〜` `メモ: 〜` `次: アキヤ: 〜` `未定: 〜`（頭に `[澪]` で「だれ」、`理由: 〜` も可）。固定した号は変えない／写真に矢印がない寸法番号は足さない／「変えちゃダメ」の寸法を変える内容は注意＋もう一度確認。

## データ
- 保存はこの端末の IndexedDB（お試し: `Cocomi3DNoteDB_stg`）。v0.5.1 から、つなぐと GitHub の非公開の置き場とも合わせる（端末の方はオフラインの控え）
- 置き場の形（`js/ghsync.js`）:
  - `notes/data.json` … `{ format: "cocomi3d-notes-data", schema_version: 1, updated_at, notes: [ノート（schema 4）], deleted: [{id, at}], applied_inbox: [{id, at, note_id}], conflict_copies: [{note_id, at, reason, note}] }`
  - `inbox/YYYYMMDD-HHMM-<slug>.json` … `{ cocomi3d_inbox: 1, id, created_at, from, title, memo, project: { name, create_if_missing }, import: { 取り込み文と同じ形 } }`
- 合わせ方: 件（ノート）は id ごと。片方だけ変わったら変わった方、両方で変わったら新しい方を本体にして **いきさつは両方残し**、使わなかった方は `conflict_copies`（せっていの「ぶつかった時の控えを保存」）へ。消した件は「消した印」より後に直されていたら残す。読めない項目・知らない欄も捨てない
- 書き込みは sha つき（Contents API）。先に別の端末が保存していたら（409）読み直して合わせ直す（最大4回）。黙って上書きしない
- 合鍵などの端末だけの設定（localStorage・お試しは `_stg` つき）: `c3d.gh.token` / `c3d.gh.repo` / `c3d.gh.auto` / `c3d.gh.last` / `c3d.gh.bases`（前に同期した版）/ `c3d.gh.tombs`（消した印）/ `c3d.gh.applied` / `c3d.gh.prebackup`（つなぐ前の控え）
- 「せってい」から JSON でバックアップ／読み込み。v0.4.0 にする前の古いノートは、最初に開いたときに一度だけ端末（localStorage）へ控えを残す（写真は元のまま。せっていの「移行前の控えを保存」で書き出せる）
- データ構造: `js/model.js`（`schema_version: 4`。台帳の欄 `decisions` / `parts` / `joints` / `look` / `next` / `open` / `status` は `js/ledger.js`。1〜3のノートは開くと写しに足りない欄が足される。保存は直したときだけ）。（旧メモ）次段階の試し刷り記録 `prints` と版履歴 `revisions` の入れ物は用意済み

## 作り
- 静的PWA（GitHub Pages）。外部CDNなし。JSZip 3.10.2 は `vendor/` に同梱（MIT/GPLv3 デュアル、`vendor/JSZIP-LICENSE.md`）
- オープニングは COCOMI CORE（現調図・部品計算・業務Proと同じ）。`?noopening=1` で飛ばせます（テスト用）
- サービスワーカーの範囲は `/cocomi-3d-note-staging/` だけ。キャッシュ名は `c3dnote-stg-v0.5.2-stg`（消すのは `c3dnote-stg-` で始まる古い自分のキャッシュだけ。他アプリのキャッシュには触らない。GitHub への通信と Authorization つきの通信は控えない）
- 通信先は同じサイトと `https://api.github.com` だけ（CSP の connect-src）
- 計算は `js/calc.js`（画面なし・単体テスト付き）、画面は `js/calcview.js`、出典の一覧は `js/sources.js`（調査 `cocomi-3d-note-knowledge` の S01〜）
- 仕様書（spec.md / spec.json）は schema 4（台帳: `status` / `essentials` / `parts` / `joints` / `look` / `next` / `open` / `decisions` を追加。答えていない古い質問は出さない）。schema 3 の説明（合格条件 `brief`・寸法の `source`/`flex`・`checks`・`trials`・`comparison`・`designer_checklist`・`unanswered` を追加。2までの項目はそのまま。`dimensions[].priority` は must/ai に加えて pending（まだ測ってない・未回答）が入ることがある）。schema 2 の説明: 1の項目はそのまま、`calculations` / `materials_reference` / `references` / 注意の `basis`（出典あり・推測・経験則）などを足しただけ
- 仕様メモ: `docs/SPEC.md`

## テスト
```
npm test                                   # 単体（仕様書・台帳・取り込み文・ZIPの中身・バックアップの形）
NODE_PATH=<node_modules> BASE=... npm run e2e   # e2e をまとめて
# e2e は puppeteer-core と Chrome が要る。リポの1つ上のフォルダを配信して /cocomi-3d-note-staging/ で開く
NODE_PATH=<node_modules> BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/flow-e2e.js [スクショ先] [サンプルZIP]
NODE_PATH=<node_modules> BASE=... node tests/e2e/pwa-e2e.js
NODE_PATH=<node_modules> BASE=... node tests/e2e/touch-e2e.js
NODE_PATH=<node_modules> BASE=... node tests/e2e/upgrade-e2e.js   # 古い形（schema 1）のノート・バックアップが開く／読める
NODE_PATH=<node_modules> BASE=... node tests/e2e/v3-e2e.js [スクショ先]   # v0.3.0: 合格条件〜試作記録〜号ごとのZIP・古い形(schema 2)の移行
NODE_PATH=<node_modules> BASE=... node tests/e2e/v41-e2e.js [スクショ先]   # v0.4.1: はじめの画面・音・スキップ
NODE_PATH=<node_modules> BASE=... node tests/e2e/v5-e2e.js [スクショ先]    # v0.5.1: GitHub同期（にせのGitHub）: つなぐ・合わせる・お届け・ぶつかり・合鍵を消す
NODE_PATH=<node_modules> BASE=... node tests/e2e/v4-e2e.js [スクショ先]   # v0.4.0: 台帳（いちらん〜取り込み文〜せってい）とスマホ幅のスクショ
NODE_PATH=<node_modules> BASE=... node tests/e2e/shots-e2e.js <出力先>   # スマホ幅390・PC幅1280のスクショと横あふれ確認
```
- アイコン再生成: `NODE_PATH=... node tools/make-icons.js staging|prod`
- テスト用の手書き風画像: `python3 tools/make-sample-images.py tests/fixtures`（架空の部品・寸法は例）
