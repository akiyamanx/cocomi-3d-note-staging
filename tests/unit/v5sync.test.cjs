// 単体テスト v0.5.1: GitHub 同期（台帳の合わせ方・ぶつかったときの読み直し・お届けの形・合鍵を外に出さない）
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../../js/ghsync.js');
const M = require('../../js/model.js');
require('../../js/trial.js');
const L = require('../../js/ledger.js');

const T0 = '2026-12-09T10:00:00.000Z', T1 = '2026-12-09T11:00:00.000Z', T2 = '2026-12-09T12:00:00.000Z';
function note(id, name, at, decs) { const n = M.newNote(name, at); n.id = id; n.updatedAt = at; n.decisions = (decs || []).map((d) => L.normDecision(d)); return n; }
function data(notes, extra) { return Object.assign(S.emptyData(), { notes: notes }, extra || {}); }

// GitHub の代わり（メモリの中）。sha は中身ごとに変わる。fetch の形で受ける
function fakeGitHub(opts) {
  opts = opts || {};
  const files = {}; let n = 0; const log = [];
  const crypto = require('crypto');
  function sha(t) { return crypto.createHash('sha1').update(t + (n++)).digest('hex'); }
  const api = async (url, init) => {
    log.push({ url, method: init.method, auth: init.headers.Authorization });
    const m = /\/repos\/([^/]+)\/([^/]+)(?:\/contents\/(.*))?$/.exec(url.replace('https://api.github.com', ''));
    const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
    if (init.headers.Authorization !== 'Bearer github_pat_TESTONLY_' + 'x'.repeat(40)) return res(401, { message: 'Bad credentials' });
    if (!m[3]) return res(200, { private: true, full_name: m[1] + '/' + m[2] });
    const path = decodeURIComponent(m[3]);
    if (init.method === 'GET') {
      if (path === 'inbox') return res(200, Object.keys(files).filter((p) => p.startsWith('inbox/')).map((p) => ({ type: 'file', name: p.slice(6), path: p, sha: files[p].sha })));
      const f = files[path]; if (!f) return res(404, { message: 'Not Found' });
      if (opts.beforeGet) await opts.beforeGet(path, files);
      const g = files[path];
      return res(200, { type: 'file', encoding: 'base64', content: Buffer.from(g.text).toString('base64'), sha: g.sha });
    }
    const body = JSON.parse(init.body);
    if (init.method === 'PUT') {
      const f = files[path];
      if (f && body.sha !== f.sha) return res(409, { message: 'does not match' });
      if (!f && body.sha) return res(409, { message: 'conflict' });
      files[path] = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha: sha(path) };
      return res(f ? 200 : 201, { content: { sha: files[path].sha } });
    }
    if (init.method === 'DELETE') {
      const f = files[path]; if (!f) return res(404, { message: 'Not Found' });
      if (body.sha !== f.sha) return res(409, { message: 'does not match' });
      delete files[path]; return res(200, {});
    }
  };
  return { api, files, log, put: (p, t) => { files[p] = { text: t, sha: sha(p) }; } };
}
const TOKEN = 'github_pat_TESTONLY_' + 'x'.repeat(40);

test('base64 は日本語もこわさない', () => {
  const t = '台帳 サイコロ「す」「て」 ✓ ' + 'あ'.repeat(5000);
  assert.strictEqual(S.b64ToUtf8(S.utf8ToB64(t)), t);
});

test('合鍵の形・置き場の名前を確かめる（中身は返さない）', () => {
  assert.strictEqual(S.tokenKind('github_pat_' + 'a'.repeat(60)), 'fine');
  assert.strictEqual(S.tokenKind('ghp_' + 'a'.repeat(36)), 'classic');
  assert.strictEqual(S.tokenKind('hello'), '');
  assert.ok(S.validRepo('akiyamanx/cocomi-3d-notes-data'));
  assert.ok(!S.validRepo('https://github.com/akiyamanx/x'));
  assert.ok(!S.validRepo('a/b/c'));
});

test('合わせ方: 片方にしかない件は両方残る。何も消えない', () => {
  const a = note('note_a', 'A', T0), b = note('note_b', 'B', T1);
  const m = S.mergeData(data([a]), data([b]), {}, T2);
  assert.deepStrictEqual(m.data.notes.map((n) => n.id).sort(), ['note_a', 'note_b']);
  assert.strictEqual(m.conflicts.length, 0);
});

test('合わせ方: 前に同期した版から片方だけ変わったら、変わった方を使う（ぶつからない）', () => {
  const base = note('note_a', 'A', T0);
  const remote = JSON.parse(JSON.stringify(base)); remote.updatedAt = T1; remote.name = 'A2';
  const m = S.mergeData(data([base]), data([remote]), { note_a: T0 }, T2);
  assert.strictEqual(m.data.notes[0].name, 'A2'); assert.strictEqual(m.conflicts.length, 0);
});

test('合わせ方: 両方で変わったら新しい方を本体に、いきさつは両方残し、古い方は控えに入れる', () => {
  const local = note('note_a', 'スマホ版', T1, [{ id: 'dec_1', at: T0, text: '1つめ' }, { id: 'dec_phone', at: T1, text: 'スマホで足した' }]);
  const remote = note('note_a', 'Surface版', T2, [{ id: 'dec_1', at: T0, text: '1つめ' }, { id: 'dec_pc', at: T2, text: 'Surfaceで足した' }]);
  const m = S.mergeData(data([local]), data([remote]), { note_a: T0 }, T2);
  const n = m.data.notes[0];
  assert.strictEqual(n.name, 'Surface版');
  assert.deepStrictEqual(n.decisions.map((d) => d.id), ['dec_1', 'dec_phone', 'dec_pc']);
  assert.strictEqual(m.conflicts.length, 1);
  assert.strictEqual(m.data.conflict_copies.length, 1);
  assert.strictEqual(m.data.conflict_copies[0].note.name, 'スマホ版');
});

test('合わせ方: 消した印は、その後に直された件を消さない', () => {
  const a = note('note_a', 'A', T2);
  const m1 = S.mergeData(data([a]), data([], { deleted: [{ id: 'note_a', at: T1 }] }), {}, T2);
  assert.strictEqual(m1.data.notes.length, 1);
  const m2 = S.mergeData(data([note('note_a', 'A', T0)]), data([], { deleted: [{ id: 'note_a', at: T1 }] }), {}, T2);
  assert.strictEqual(m2.data.notes.length, 0); assert.strictEqual(m2.stats.removed, 1);
});

test('合わせ方: 読めない項目・知らない欄も捨てない。入れたお届けの印は両方の和', () => {
  const remote = data([{ id: 'bad id!', name: '?' }], { applied_inbox: [{ id: 'inbox_1', at: T0 }], future_field: { x: 1 } });
  const m = S.mergeData(data([], { applied_inbox: [{ id: 'inbox_2', at: T1 }] }), S.normalizeData(remote), {}, T2);
  assert.strictEqual(m.data.notes.length, 1);
  assert.deepStrictEqual(m.data.applied_inbox.map((x) => x.id).sort(), ['inbox_1', 'inbox_2']);
  assert.deepStrictEqual(m.data.future_field, { x: 1 });
});

test('置き場の形がちがう・新しすぎるときは読まない（上書きもしない）', () => {
  assert.throws(() => S.parseData('{"format":"other"}'), /形ではありません/);
  assert.throws(() => S.parseData(JSON.stringify({ format: S.FORMAT, schema_version: 99 })), /新しい版/);
  assert.throws(() => S.parseData('{oops'), /読めません/);
});

test('同期: 置き場が空なら端末の台帳をそのまま上げる', async () => {
  const gh = fakeGitHub();
  const c = S.createClient({ repo: 'akiyamanx/cocomi-3d-notes-data', token: TOKEN, fetch: gh.api });
  const r = await S.syncData(c, () => data([note('note_a', 'A', T0)]), {}, { now: T1 });
  assert.ok(r.wrote); assert.strictEqual(r.remoteExisted, false);
  const saved = S.parseData(gh.files['notes/data.json'].text);
  assert.strictEqual(saved.notes[0].id, 'note_a');
  // もう一度: 中身が同じなら書かない
  const r2 = await S.syncData(c, () => data([note('note_a', 'A', T0)]), { note_a: T0 }, { now: T2 });
  assert.strictEqual(r2.wrote, false);
});

test('同期: 読んだあとに別の端末が先に保存したら（sha が変わったら）、読み直して合わせ直す。黙って上書きしない', async () => {
  let raced = false;
  const gh = fakeGitHub({
    beforeGet: async (path, files) => {
      if (path === 'notes/data.json' && !raced) {
        raced = true;
        // 読んだ直後、PUT の前に Surface が保存した、を再現するため、このGETの後で書き換える
        setImmediate(() => { gh.put('notes/data.json', S.serialize(data([note('note_a', 'A', T0), note('note_pc', 'Surfaceの件', T1)]))); });
      }
    }
  });
  gh.put('notes/data.json', S.serialize(data([note('note_a', 'A', T0)])));
  const c = S.createClient({ repo: 'akiyamanx/cocomi-3d-notes-data', token: TOKEN, fetch: gh.api });
  const r = await S.syncData(c, async () => { await new Promise((ok) => setImmediate(ok)); await new Promise((ok) => setImmediate(ok)); return data([note('note_a', 'A', T0), note('note_phone', 'スマホの件', T1)]); }, { note_a: T0 }, { now: T2 });
  assert.ok(r.tries >= 2, '読み直した回数 ' + r.tries);
  const saved = S.parseData(gh.files['notes/data.json'].text);
  assert.deepStrictEqual(saved.notes.map((n) => n.id).sort(), ['note_a', 'note_pc', 'note_phone']);
});

test('GitHub の失敗はふつうの日本語にする。合鍵の文字はエラーに入らない', async () => {
  const gh = fakeGitHub();
  const bad = S.createClient({ repo: 'akiyamanx/cocomi-3d-notes-data', token: 'github_pat_WRONG_' + 'y'.repeat(40), fetch: gh.api });
  await assert.rejects(bad.getRepo(), (e) => /合鍵が使えません/.test(e.message) && !/github_pat/.test(e.message) && e.code === 'auth');
  const off = S.createClient({ repo: 'akiyamanx/cocomi-3d-notes-data', token: TOKEN, fetch: async () => { throw new TypeError('Failed to fetch'); } });
  await assert.rejects(off.getRepo(), (e) => /つながりませんでした/.test(e.message));
  // 合鍵は Authorization ヘッダーにだけ入り、URL には入らない
  const ok = S.createClient({ repo: 'akiyamanx/cocomi-3d-notes-data', token: TOKEN, fetch: gh.api });
  await ok.getRepo();
  assert.ok(gh.log.every((x) => !x.url.includes('github_pat')));
});

test('お届け: 形を確かめる。件の名前で探す（全角・空白のちがいは同じ扱い）', () => {
  const ok = S.parseInboxItem(JSON.stringify({ cocomi3d_inbox: 1, id: 'inbox_20261209-2030_dice', title: 'サイコロ', project: { name: 'サイコロ', create_if_missing: true }, import: { decisions: [{ text: 'a' }] } }));
  assert.ok(ok.ok); assert.strictEqual(ok.item.import.cocomi3d_import, 1); assert.strictEqual(ok.item.import.note, 'サイコロ');
  assert.ok(!S.parseInboxItem('{}').ok);
  assert.ok(!S.parseInboxItem(JSON.stringify({ cocomi3d_inbox: 1, id: 'x y', project: { name: 'a' }, import: {} })).ok);
  assert.ok(!S.parseInboxItem(JSON.stringify({ cocomi3d_inbox: 2, id: 'x', project: { name: 'a' }, import: {} })).ok);
  const notes = [note('n1', 'サイコロ ', T0), note('n2', 'ケース', T1), note('n3', 'ｻｲｺﾛ', T1)];
  assert.strictEqual(S.findNoteByName(notes, 'サイコロ').id, 'n3');   // 同じ名前が2つなら新しい方
  assert.strictEqual(S.findNoteByName(notes, 'ふた'), null);
  assert.strictEqual(S.inboxFileName('2026-12-09T11:30:00Z', 'dice-rules'), 'inbox/20261209-2030-dice-rules.json');
});

test('置き場に入れたサイコロのお届けは、取り込み文として読める', () => {
  const fs = require('fs'), path = require('path');
  const p = path.join(__dirname, '../fixtures/inbox-dice.json');
  const r = S.parseInboxItem(fs.readFileSync(p, 'utf8'), 'inbox/x.json');
  assert.ok(r.ok, r.error);
  const n = M.newNote(r.item.project.name);
  const plan = L.parseImport(JSON.stringify(r.item.import), n);
  assert.ok(plan.ok, plan.error);
  assert.ok(plan.plan.decisions.length >= 8);
  assert.ok(plan.plan.open.some((o) => /上限/.test(o.text)));
  L.applyImport(n, plan.plan);
  assert.ok(n.decisions.some((d) => /2\.6mm/.test(d.text)));
});

test('コードの約束: 合鍵をログ・URLに出さない。SW は自分のキャッシュだけ。通信先は GitHub API だけ足した', () => {
  const fs = require('fs'), path = require('path');
  const read = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
  const sv = read('js/syncview.js'), gs = read('js/ghsync.js'), sw = read('sw.js'), html = read('index.html');
  for (const src of [sv, gs]) {
    src.split('\n').filter((l) => /console\./.test(l)).forEach((l) => assert.ok(!/token/i.test(l), 'console に token: ' + l.trim()));
  }
  assert.ok(!/[?&](access_)?token=/.test(sv + gs), 'URL に token を付けていない');
  assert.ok(/'Authorization': 'Bearer ' \+ token/.test(gs), '合鍵は Authorization ヘッダーだけ');
  assert.ok(sw.includes("'./js/ghsync.js'") && sw.includes("'./js/syncview.js'"));
  assert.ok(/if \(IS_STAGING\) return name\.indexOf\('c3dnote-stg-'\) === 0;/.test(sw), 'SW は c3dnote-stg- だけ消す');
  assert.ok(/request\.headers\.get\('Authorization'\)\) return false/.test(sw), 'Authorization つきは控えない');
  assert.match(html, /connect-src 'self' blob: https:\/\/api\.github\.com;/);   // v0.7.0: blob: は GLB の埋め込みテクスチャ（端末の中だけ）用。外への通信先は GitHub API だけのまま
  assert.match(html, /id="ghToken" type="password"/);
});
