// 単体テスト v0.5.2: 置き場の notes/data.json のいちばん上に「_家族へのお約束」
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const S = require('../../js/ghsync.js');

const KEY = '_家族へのお約束';
function note(id, name, at) { return { id, schema: 'cocomi3d-note', schema_version: 4, name, createdAt: at, updatedAt: at, photos: [], prints: [], decisions: [] }; }
function data(notes, extra) { return Object.assign(S.emptyData(), { notes: notes || [] }, extra || {}); }

// にせの置き場
function fakeRepo(initial) {
  const st = { text: initial == null ? null : initial, sha: 's0', puts: 0, n: 0 };
  const client = {
    getFile: async () => (st.text == null ? { exists: false } : { exists: true, text: st.text, sha: st.sha }),
    putFile: async (p, text, sha) => { if (st.text != null && sha !== st.sha) { const e = new Error('conflict'); e.code = 'conflict'; throw e; } st.text = text; st.sha = 's' + (++st.n); st.puts++; return { sha: st.sha }; }
  };
  return { st, client };
}

test('書くとき: いちばん上の欄が「_家族へのお約束」（約束・ファイル名・送り主・説明書のリンク）', () => {
  const t = S.serialize(data([note('n1', 'サイコロ', '2026-12-09T00:00:00.000Z')]));
  assert.strictEqual(Object.keys(JSON.parse(t))[0], KEY);
  const p = JSON.parse(t)[KEY];
  assert.match(p['読んでね'], /COCOMIファミリーへ：最初に読んでね/);
  assert.ok(p['お約束'].some((x) => /inbox\/ の中だけ/.test(x)));
  assert.ok(p['お約束'].some((x) => /notes\/data\.json は変えない/.test(x)));
  assert.strictEqual(p['ファイル名'], 'inbox/YYYYMMDD-HHMM-<送り主>-<slug>.json');
  assert.match(p['送り主'], /koko.*mio.*kuro.*kimi.*aoi/);
  assert.strictEqual(p['説明書'], 'https://github.com/akiyamanx/cocomi-3d-notes-data/blob/main/docs/family-guide.md');
});

test('読むとき: お約束があってもなくても読める。中身（件）は変わらない', () => {
  const d = data([note('n1', 'サイコロ', '2026-12-09T00:00:00.000Z')]);
  const without = S.parseData(JSON.stringify(d));
  const withP = S.parseData(S.serialize(d));
  assert.deepStrictEqual(without.notes, withP.notes);
  assert.strictEqual(without[KEY], undefined);
  assert.deepStrictEqual(withP[KEY], S.familyPromise());
});

test('合わせ方: お約束は合わせた結果に混ざらない（書くときに付け直す）。知らない欄は端末側のも残る', () => {
  const l = data([note('n1', 'A', '2026-12-09T00:00:00.000Z')], { local_extra: 1 });
  const r = S.parseData(S.serialize(data([note('n2', 'B', '2026-12-09T00:00:00.000Z')], { remote_extra: 2 })));
  const m = S.mergeData(l, r, {});
  assert.strictEqual(m.data[KEY], undefined);
  assert.strictEqual(m.data.remote_extra, 2);
  assert.strictEqual(m.data.local_extra, 1);
  assert.deepStrictEqual(m.data.notes.map((n) => n.name).sort(), ['A', 'B']);
  assert.strictEqual(Object.keys(JSON.parse(S.serialize(m.data)))[0], KEY);
});

test('同期: 置き場に台帳はあるがお約束がない → 中身が同じでも1回だけ書いて、お約束を付ける', async () => {
  const d = data([note('n1', 'サイコロ', '2026-12-09T00:00:00.000Z')]);
  const f = fakeRepo(JSON.stringify(d, null, 1));
  const r1 = await S.syncData(f.client, () => d, {}, {});
  assert.strictEqual(r1.wrote, true);
  assert.strictEqual(Object.keys(JSON.parse(f.st.text))[0], KEY);
  assert.strictEqual(JSON.parse(f.st.text).notes.length, 1);
  const r2 = await S.syncData(f.client, () => d, {}, {});
  assert.strictEqual(r2.wrote, false, '2回目は書かない');
  assert.strictEqual(f.st.puts, 1);
});

test('同期: 「GitHubから読み込む」だけ（upload: false）のときは書かない', async () => {
  const d = data([note('n1', 'サイコロ', '2026-12-09T00:00:00.000Z')]);
  const f = fakeRepo(JSON.stringify(d));
  const r = await S.syncData(f.client, () => d, {}, { upload: false });
  assert.strictEqual(r.wrote, false);
  assert.strictEqual(f.st.puts, 0);
});

test('同期: 空の置き場に上げるときも、お約束が先頭', async () => {
  const d = data([note('n1', 'サイコロ', '2026-12-09T00:00:00.000Z')]);
  const f = fakeRepo(null);
  const r = await S.syncData(f.client, () => d, {}, {});
  assert.strictEqual(r.wrote, true);
  assert.strictEqual(Object.keys(JSON.parse(f.st.text))[0], KEY);
});

test('画面: せっていとお届けの画面に「COCOMIファミリーへ：最初に読んでね」と説明書へのリンク', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  assert.ok(html.includes('id="familyNotice"') && html.includes('id="familyNoticeInbox"'));
  assert.ok((html.match(/cocomi-3d-notes-data\/blob\/main\/docs\/family-guide\.md/g) || []).length >= 2);
});
