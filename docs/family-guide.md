# 家族へのお届けの書き方（family-guide）— 3Dモデル・完成イメージ・できた現物の追記（v0.7.0 お試し版用の下書き）

> この文書は、台帳リポ `akiyamanx/cocomi-3d-notes-data` の `docs/family-guide.md` に足す予定の「3D」の部分です。
> 台帳リポの本体への反映は、アキヤがOKしてからにします（お試し版のリポにだけ置いています）。

## いつものお約束（変わりません）
- 書くのは `inbox/` の中だけ（お届けを新しいファイルで足す）。
- `notes/data.json` は変えない・消さない（アプリだけが書く）。
- お届けを台帳に入れるかは、アキヤがアプリで中身を見て決める。

## 🧊 Blenderの3Dモデルを届ける（葵 工事設計部長・COCOMI家族）
1. 3Dファイルを **`models/<noteId>/`** に置く（`<noteId>` はノートの `id`。例: `models/note_1a2b3c/dice-v26.glb`）。
   - **`.glb` がおすすめ**（Blender: ファイル → エクスポート → glTF 2.0 → 形式「glTF バイナリー (.glb)」）。**Draco圧縮はオフ**、**10MB以下**。
   - 形だけなら **`.stl`**（1 = 1mm）。
   - ファイル名は英数字・`-`・`_`・`.` がおすすめ（空白・`..`・先頭の `/` はアプリが受けつけません）。
   - GLB は glTF の決まりで 1 = 1m。アプリは mm に直して寸法を出します（Blenderのシーン単位は mm のままでOK。書き出しで自動的に m になります）。
2. `inbox/` にお届けを1つ足し、`import` の中に `models3d` を書く:

```json
{
  "cocomi3d_inbox": 1,
  "id": "aoi-20261212-dice-v26-3d",
  "from": "aoi",
  "title": "サイコロ v2.6 の3Dモデル",
  "project": { "name": "サイコロ" },
  "import": {
    "cocomi3d_import": 1,
    "note": "サイコロ",
    "models3d": [
      { "title": "サイコロ v2.6", "format": "glb", "repoPath": "models/note_1a2b3c/dice-v26.glb",
        "sizeBytes": 123456, "memo": "目のくぼみ 0.7mm", "addedBy": "葵 工事設計部長", "addedAt": "2026-12-12T15:00:00+09:00" }
    ]
  }
}
```

- `repoPath` は **`models/` の下の .glb / .stl だけ**。ちがう場所は入りません（安全のため）。
- アキヤが「これを台帳に入れる」を押すと、ノートの `models3d` に足され、スマホで「🧊 3D・完成」を開くと置き場から自動で取ってきて、ぐるぐる回して見られます（1MBを超えても大丈夫）。
- 3Dの中身（バイナリ）は `notes/data.json` には入れません。場所（`repoPath`）だけです。

## ✨ 完成イメージ・📷 できた現物の写真
- ノートの写真（`photos[]`）の `view` で区別します:
  - `view: "render"` … **✨ 完成3Dイメージ**（Blenderのレンダリング・スクショ）
  - `view: "actual"` … **📷 できた現物**（実際にプリントして作った物の写真）
- **写真の画像本体は `images/<noteId>/<photoId>.<jpg|png|webp>`**（v0.7.1〜）。アキヤがアプリで「⬆️ GitHubに保存」すると、スマホで撮った写真（参照写真・完成イメージ・できた現物・試作の写真ぜんぶ）が自動でここに送られ、`notes/data.json` の写真に `repoPath` が付きます。別の端末（Surface など）は、読み込むと自動で取ってきて端末に控えます。
  - 1枚 5MB まで。`images/` の下の PNG・JPEG・WebP だけ。アプリで写真を消しても、置き場のファイルは消えません。
  - 家族は `images/<noteId>/` に画像を置いて、お届けで写真の `repoPath` を伝えてもOK（`notes/data.json` は変えない）。
