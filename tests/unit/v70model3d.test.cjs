// v0.7.0: 3Dモデル（models3d）・完成イメージ（render）・できた現物（actual）・GitHubの3Dファイル（1MB超は Blob API）
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const M3 = require('../../js/model3d.js');
const M = require('../../js/model.js');
const L = require('../../js/ledger.js');
const S = require('../../js/ghsync.js');

function binStl(n) { const b = Buffer.alloc(84 + 50 * n); b.writeUInt32LE(n, 80); return new Uint8Array(b); }
function glb(len) { const b = Buffer.alloc(len || 40); b.write('glTF', 0, 'latin1'); b.writeUInt32LE(2, 4); b.writeUInt32LE(len || 40, 8); return new Uint8Array(b); }

test('repoPath: models/ の下の安全な相対パスだけ（パストラバーサルを止める）', () => {
  assert.strictEqual(M3.safeRepoPath('models/note_1/dice.glb'), 'models/note_1/dice.glb');
  assert.strictEqual(M3.safeRepoPath('models/note_1/サイコロ v2.stl'), '');   // 空白は不可
  assert.strictEqual(M3.safeRepoPath('models/note_1/サイコロ_v2.stl'), 'models/note_1/サイコロ_v2.stl');
  ['../models/a.glb', 'models/../notes/data.json', '/models/a.glb', 'models//a.glb', 'models\\a.glb', 'models/a/./b.glb', 'notes/data.json', 'models/a.exe', 'inbox/x.glb', 'models/a.glb ', 'models/%2e%2e/a.glb', 'models/a\u0000.glb', 'models', 123, null]
    .forEach((p) => assert.strictEqual(M3.safeRepoPath(p), '', String(p)));
  assert.strictEqual(M3.safeRepoPath('images/note_1/render.png', 'image'), 'images/note_1/render.png');
  assert.strictEqual(M3.safeRepoPath('images/../x.png', 'image'), '');
  assert.strictEqual(M3.safeRepoPath('images/a.glb', 'image'), '');
});

test('置き場のファイル名: 英数字だけ・id つき・拡張子は形式どおり', () => {
  const n = M3.safeFileName('サイコロ v2.6.STL', 'm_abc123def456', 'stl');
  assert.match(n, /^[A-Za-z0-9._-]+\.stl$/);
  assert.ok(n.startsWith('abc123def4') || n.includes('c123def456'));
  assert.strictEqual(M3.safeRepoPath(M3.modelRepoPath('note_x', { id: 'm_1', fileName: '../../evil.glb', format: 'glb' })) !== '', true);
  assert.ok(!M3.modelRepoPath('note_x', { id: 'm_1', fileName: '../../evil.glb', format: 'glb' }).includes('..'));
});

test('ファイルの中身を確かめる（GLB の glTF・binary/ASCII STL）', () => {
  assert.deepStrictEqual(M3.detectFormat(glb(), 'a.glb').format, 'glb');
  assert.strictEqual(M3.detectFormat(new Uint8Array(Buffer.from('notglTF......................')), 'a.glb').ok, false);
  const bad = glb(); bad[4] = 1; assert.strictEqual(M3.detectFormat(bad, 'a.glb').ok, false);
  const trunc = glb(40); Buffer.from(trunc.buffer).writeUInt32LE(999, 8); assert.strictEqual(M3.detectFormat(trunc, 'a.glb').ok, false);
  const s = M3.detectFormat(binStl(3), 'a.stl'); assert.ok(s.ok && s.binary && s.triangles === 3);
  assert.strictEqual(M3.detectFormat(binStl(3).slice(0, 150), 'a.stl').ok, false);
  const ascii = new Uint8Array(Buffer.from('solid x\n facet normal 0 0 1\n outer loop\n vertex 0 0 0\n vertex 1 0 0\n vertex 0 1 0\n endloop\n endfacet\nendsolid x\n'));
  assert.strictEqual(M3.detectFormat(ascii, 'a.STL').format, 'stl');
  assert.strictEqual(M3.detectFormat(binStl(1), 'a.obj').ok, false);
  assert.strictEqual(M3.detectFormat(new Uint8Array(0), 'a.stl').ok, false);
  assert.match(M3.detectFormat({ length: M3.MAX_BYTES + 1 }, 'a.stl').error || M3.detectFormat(new Uint8Array(M3.MAX_BYTES + 1), 'a.stl').error, /20MB/);
});

test('お試しのサイコロは正しい binary STL（ノートには入れない）', () => {
  const b = M3.sampleDiceStl(12);
  const d = M3.detectFormat(b, 'sample.stl');
  assert.ok(d.ok && d.binary && d.triangles === 6 * 12 * 12 * 2);
});

test('スキーマ: models3d はあるときだけ・古いノートはそのまま（schema 4 の後方互換）', () => {
  const n = M.newNote('サイコロ');
  assert.strictEqual(n.models3d, undefined);
  assert.strictEqual(M.SCHEMA_VERSION, 4);
  const old = JSON.parse(JSON.stringify(n));
  const back = M.normalizeNote(old);
  assert.strictEqual(back.models3d, undefined, '古いノートには欄を作らない');
  const raw = Object.assign(JSON.parse(JSON.stringify(n)), { models3d: [
    { id: 'm_ok1', title: 'サイコロ v2.6', format: 'stl', fileName: 'dice.stl', sizeBytes: 1234, repoPath: 'models/' + n.id + '/dice.stl', memo: '目を深く', addedBy: '葵 工事設計部長', addedAt: '2026-12-12T01:00:00Z' },
    { id: 'm_bad', title: '悪い場所', format: 'glb', repoPath: '../notes/data.json' },
    { id: 'm_loc', format: 'glb', fileName: 'a.glb', localBlobKey: 'm_loc' },
    { id: 'm_x', format: 'obj', localBlobKey: 'm_x' }, 'ごみ', null
  ] });
  const nn = M.normalizeNote(raw);
  assert.deepStrictEqual(nn.models3d.map((m) => m.id), ['m_ok1', 'm_loc']);
  assert.strictEqual(nn.models3d[0].addedBy, '葵 工事設計部長');
  assert.strictEqual(nn.models3d[0].addedAt, '2026-12-12T01:00:00.000Z');
  const mig = M.migrateNote(JSON.parse(JSON.stringify(raw)));
  assert.strictEqual(mig.models3d.length, 2);
  assert.ok(!JSON.stringify(nn).includes('data.json'));
});

test('写真の view に render（完成3Dイメージ）と actual（できた現物）', () => {
  assert.strictEqual(M.viewLabel('render'), '✨ 完成3Dイメージ');
  assert.strictEqual(M.viewLabel('actual'), '📷 できた現物');
  const n = M.newNote('x');
  n.photos.push(Object.assign(M.newPhoto({ id: 'photo_r' }), { view: 'render', caption: 'Blender' }));
  n.photos.push(Object.assign(M.newPhoto({ id: 'photo_a' }), { view: 'actual', caption: '第1号できた' }));
  n.photos.push(Object.assign(M.newPhoto({ id: 'photo_f' }), { view: 'render', repoPath: 'images/' + n.id + '/r.png' }));
  n.photos.push(Object.assign(M.newPhoto({ id: 'photo_e' }), { view: 'actual', repoPath: '../../x.png' }));
  const back = M.normalizeNote(JSON.parse(JSON.stringify(n)));
  assert.deepStrictEqual(back.photos.map((p) => p.view), ['render', 'actual', 'render', 'actual']);
  assert.strictEqual(back.photos[1].caption, '第1号できた');
  assert.strictEqual(back.photos[2].repoPath, 'images/' + n.id + '/r.png');
  assert.strictEqual(back.photos[3].repoPath, undefined, '危ない場所は捨てる');
});

test('GitHub 同期データに models3d と現物の写真（メタデータ）がそのまま入る・中身（バイナリ）は入らない', () => {
  const n = M.newNote('サイコロ');
  n.models3d = [M3.newModel({ id: 'm_1', format: 'stl', fileName: 'dice.stl', sizeBytes: 9, repoPath: 'models/' + n.id + '/1-dice.stl' })];
  n.photos.push(Object.assign(M.newPhoto({ id: 'photo_a' }), { view: 'actual' }));
  const local = S.emptyData(); local.notes = [n];
  const m = S.mergeData(local, S.emptyData(), {}, '2026-12-12T00:00:00.000Z');
  const text = S.serialize(m.data);
  const back = S.parseData(text);
  assert.strictEqual(back.notes[0].models3d[0].repoPath, 'models/' + n.id + '/1-dice.stl');
  assert.strictEqual(back.notes[0].photos[0].view, 'actual');
  assert.ok(text.length < 4000, 'バイナリは入っていない');
});

test('お届け（inbox）で3Dモデルを足せる・危ない場所は入れない・二重に入らない', () => {
  const n = M.newNote('サイコロ');
  const imp = { cocomi3d_import: 1, note: 'サイコロ', models3d: [
    { title: 'サイコロ v2.6', format: 'glb', repoPath: 'models/' + n.id + '/dice-v26.glb', addedBy: '葵 工事設計部長' },
    { title: 'わるい', repoPath: '../../notes/data.json' }] };
  const res = L.parseImport(JSON.stringify(imp), n);
  assert.ok(res.ok, res.error);
  assert.strictEqual(res.plan.models3d.length, 1);
  assert.ok(res.warnings.some((w) => /正しくない/.test(w)));
  L.applyImport(n, res.plan);
  L.applyImport(n, L.parseImport(JSON.stringify(imp), n).plan);
  assert.strictEqual(n.models3d.length, 1);
  assert.strictEqual(n.models3d[0].addedBy, '葵 工事設計部長');
});

test('大きさの文: STL は mm のまま・GLB は m→mm（向き: x 幅・z 奥行・y 高さ）', () => {
  const s = M3.sizeText({ x: 20, y: 18, z: 20 }, 'stl');
  assert.deepStrictEqual(s.mm, { w: 20, d: 20, h: 18 });
  assert.match(s.main, /幅 20 × 奥行 20 × 高さ 18 mm/);
  const g = M3.sizeText({ x: 0.02, y: 0.018, z: 0.02 }, 'glb');
  assert.deepStrictEqual(g.mm, { w: 20, d: 20, h: 18 });
  assert.match(M3.sizeText({ x: 20, y: 18, z: 20 }, 'glb').note, /1 = 1mm/);
  assert.match(M3.sizeText({ x: 0.02, y: 0.02, z: 0.02 }, 'stl').note, /1000倍/);
});

// ---- にせの GitHub（fetch） ----
function fakeGh() {
  const files = {}, blobs = {}, log = [];
  function gitSha(buf) { return crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + buf.length + '\0'), buf])).digest('hex'); }
  function put(p, buf) { const sha = gitSha(buf); files[p] = { buf, sha }; blobs[sha] = buf; }
  const f = async (url, init) => {
    const u = new URL(url); log.push(init.method + ' ' + decodeURIComponent(u.pathname));
    const json = (status, o) => ({ ok: status < 300, status, json: async () => o, text: async () => JSON.stringify(o) });
    let m = /^\/repos\/o\/r\/git\/blobs\/([0-9a-f]{40})$/.exec(u.pathname);
    if (m) { const b = blobs[m[1]]; return b ? json(200, { sha: m[1], size: b.length, encoding: 'base64', content: b.toString('base64').replace(/(.{60})/g, '$1\n') }) : json(404, { message: 'Not Found' }); }
    m = /^\/repos\/o\/r\/contents\/(.*)$/.exec(u.pathname);
    const p = decodeURIComponent(m[1]);
    if (init.method === 'GET') {
      const x = files[p]; if (!x) return json(404, { message: 'Not Found' });
      const big = x.buf.length > 1024 * 1024;
      return json(200, { type: 'file', path: p, sha: x.sha, size: x.buf.length, encoding: big ? 'none' : 'base64', content: big ? '' : x.buf.toString('base64') });
    }
    if (init.method === 'PUT') {
      const b = JSON.parse(init.body);
      if (files[p] && b.sha !== files[p].sha) return json(422, { message: '"sha" wasn\'t supplied.' });
      put(p, Buffer.from(b.content, 'base64')); return json(201, { content: { sha: files[p].sha, path: p } });
    }
    return json(405, {});
  };
  return { files, log, put, fetch: f, gitSha };
}

test('GitHubから3Dを取る: 1MB以下は Contents API、1MB超は content が空なので Git Blob API に切りかえる', async () => {
  const gh = fakeGh();
  const small = Buffer.from(binStl(10)), big = Buffer.from(binStl(30000));   // 約1.5MB
  gh.put('models/n1/small.stl', small); gh.put('models/n1/big.stl', big);
  const c = S.createClient({ repo: 'o/r', token: 'github_pat_' + 'x'.repeat(40), fetch: gh.fetch, apiBase: 'https://api.example' });
  const a = await M3.fetchBinary(c, 'models/n1/small.stl');
  assert.strictEqual(a.via, 'contents'); assert.strictEqual(Buffer.compare(Buffer.from(a.bytes), small), 0);
  const b = await M3.fetchBinary(c, 'models/n1/big.stl');
  assert.strictEqual(b.via, 'blob'); assert.strictEqual(b.bytes.length, big.length); assert.strictEqual(Buffer.compare(Buffer.from(b.bytes), big), 0);
  assert.ok(gh.log.some((l) => /git\/blobs\//.test(l)));
  await assert.rejects(M3.fetchBinary(c, '../notes/data.json'), /場所が正しくありません/);
  assert.ok(!gh.log.some((l) => l.includes('data.json')), 'あぶない場所には通信しない');
});

test('GitHubへ3Dを送る: 送れた分だけ repoPath・失敗した分は書かない・同じ中身が先にあれば使う', async () => {
  const gh = fakeGh();
  const c = S.createClient({ repo: 'o/r', token: 'github_pat_' + 'x'.repeat(40), fetch: gh.fetch, apiBase: 'https://api.example' });
  const n = M.newNote('サイコロ');
  const ok1 = M3.newModel({ id: 'm_ok', format: 'stl', fileName: 'サイコロ.stl', localBlobKey: 'm_ok' });
  const miss = M3.newModel({ id: 'm_miss', format: 'stl', fileName: 'x.stl', localBlobKey: 'm_miss' });
  const done = M3.newModel({ id: 'm_done', format: 'stl', fileName: 'y.stl', repoPath: 'models/' + n.id + '/y.stl' });
  const again = M3.newModel({ id: 'm_again', format: 'stl', fileName: 'z.stl', localBlobKey: 'm_again' });
  const clash = M3.newModel({ id: 'm_clash', format: 'stl', fileName: 'w.stl', localBlobKey: 'm_clash' });
  n.models3d = [ok1, miss, done, again, clash];
  const bytes = { m_ok: binStl(5), m_again: binStl(6), m_clash: binStl(7) };
  gh.put(M3.modelRepoPath(n.id, again), Buffer.from(bytes.m_again));            // 前に送ったけど記録が残らなかった
  gh.put(M3.modelRepoPath(n.id, clash), Buffer.from(binStl(8)));                 // 同じ名前でちがう中身
  const res = await M3.uploadPending(c, [n], async (k) => bytes[k] || null, { app: 'test' });
  assert.deepStrictEqual(res.changed.map((x) => x.modelId).sort(), ['m_again', 'm_ok']);
  assert.strictEqual(res.skipped, 1);
  assert.strictEqual(res.errors.length, 1); assert.match(res.errors[0], /w|ちがうファイル/);
  assert.ok(gh.files[res.changed.find((x) => x.modelId === 'm_ok').repoPath]);
  assert.strictEqual(n.models3d[0].repoPath, undefined, 'uploadPending はノートを書きかえない（呼ぶ側が成功分だけ書く）');
  assert.strictEqual(await M3.gitBlobSha(bytes.m_again), gh.gitSha(Buffer.from(bytes.m_again)));
  // 合鍵がだめ（401）: 何も書かない
  const bad = S.createClient({ repo: 'o/r', token: 'github_pat_' + 'x'.repeat(40), fetch: async () => ({ ok: false, status: 401, json: async () => ({ message: 'Bad credentials' }) }), apiBase: 'https://api.example' });
  const r2 = await M3.uploadPending(bad, [n], async (k) => bytes[k] || null);
  assert.strictEqual(r2.changed.length, 0); assert.ok(r2.errors.length >= 1 && /合鍵/.test(r2.errors[0]));
});

test('IndexedDB: DB のバージョン2で modelBlobs を足す（今ある notes / photos はそのまま）', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../../js/db.js'), 'utf8');
  assert.match(src, /DB_VERSION = 2/);
  assert.match(src, /if \(!db\.objectStoreNames\.contains\('notes'\)\)/);
  assert.match(src, /if \(!db\.objectStoreNames\.contains\('modelBlobs'\)\) db\.createObjectStore\('modelBlobs'/);
  assert.ok(!/deleteObjectStore/.test(src), 'ストアを消さない');
});

test('base64 ⇔ バイトの往復', () => {
  const b = binStl(100);
  assert.strictEqual(Buffer.compare(Buffer.from(M3.b64ToBytes(M3.bytesToB64(b))), Buffer.from(b)), 0);
  assert.strictEqual(M3.imageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/png');
  assert.strictEqual(M3.imageMime(new Uint8Array(Buffer.from('<svg xmlns=...>'))), '');
});
