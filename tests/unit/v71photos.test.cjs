// v0.7.1: 写真の画像本体を置き場（images/<noteId>/<photoId>.<ext>）へ送る・別の端末で取る
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const M3 = require('../../js/model3d.js');
const M = require('../../js/model.js');
const S = require('../../js/ghsync.js');

const JPG = (n) => { const b = Buffer.alloc(n || 64, 7); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return new Uint8Array(b); };
const PNG = () => { const b = Buffer.alloc(64, 1); Buffer.from([0x89, 0x50, 0x4e, 0x47]).copy(b); return new Uint8Array(b); };

function fakeGh(opts) {
  opts = opts || {};
  const files = {}, blobs = {}, log = [];
  const gitSha = (buf) => crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + buf.length + '\0'), buf])).digest('hex');
  const put = (p, buf) => { const sha = gitSha(buf); files[p] = { buf, sha }; blobs[sha] = buf; };
  const f = async (url, init) => {
    const u = new URL(url); const p0 = decodeURIComponent(u.pathname); log.push(init.method + ' ' + p0);
    const json = (status, o) => ({ ok: status < 300, status, json: async () => o, text: async () => JSON.stringify(o) });
    let m = /^\/repos\/o\/r\/git\/blobs\/([0-9a-f]{40})$/.exec(u.pathname);
    if (m) { const b = blobs[m[1]]; return b ? json(200, { sha: m[1], encoding: 'base64', content: b.toString('base64') }) : json(404, { message: 'Not Found' }); }
    m = /^\/repos\/o\/r\/contents\/(.*)$/.exec(u.pathname); const p = decodeURIComponent(m[1]);
    if (init.method === 'GET') {
      const x = files[p]; if (!x) return json(404, { message: 'Not Found' });
      const big = x.buf.length > 1024 * 1024;
      return json(200, { type: 'file', path: p, sha: x.sha, size: x.buf.length, encoding: big ? 'none' : 'base64', content: big ? '' : x.buf.toString('base64') });
    }
    if (opts.failPath && p.includes(opts.failPath)) return json(400, { message: 'boom' });
    if (opts.status) return json(opts.status, { message: 'Bad credentials' });
    const b = JSON.parse(init.body);
    if (files[p]) return json(422, { message: '"sha" wasn\'t supplied.' });
    put(p, Buffer.from(b.content, 'base64')); return json(201, { content: { sha: files[p].sha, path: p } });
  };
  return { files, log, put, fetch: f, gitSha };
}
const client = (gh) => S.createClient({ repo: 'o/r', token: 'github_pat_' + 'x'.repeat(40), fetch: gh.fetch, apiBase: 'https://api.example' });
function noteWith(...ids) { const n = M.newNote('サイコロ'); ids.forEach((id) => n.photos.push(M.newPhoto({ id }))); return n; }

test('写真の置き場の場所: images/<noteId>/<photoId>.<jpg|png|webp>（危ない名前は作らない）', () => {
  assert.strictEqual(M3.photoRepoPath('note_a1', 'photo_b2', 'image/jpeg'), 'images/note_a1/photo_b2.jpg');
  assert.strictEqual(M3.photoRepoPath('note_a1', 'photo_b2', 'image/png'), 'images/note_a1/photo_b2.png');
  assert.strictEqual(M3.photoRepoPath('note_a1', 'photo_b2', 'image/webp'), 'images/note_a1/photo_b2.webp');
  assert.strictEqual(M3.photoRepoPath('note_a1', 'photo_b2', 'image/gif'), '');
  assert.strictEqual(M3.photoRepoPath('../x', 'p', 'image/png'), '');
  assert.strictEqual(M3.photoRepoPath('n', 'a/b', 'image/png'), '');
  assert.strictEqual(M3.safeRepoPath('images/n/p.jpg', 'image'), 'images/n/p.jpg');
  ['images/../notes/data.json', '/images/a.png', 'images/n/p.svg', 'images/n/p.jpg/../../x.jpg', 'notes/p.jpg'].forEach((p) => assert.strictEqual(M3.safeRepoPath(p, 'image'), '', p));
});

test('試作の写真も repoPath を持てる・危ない場所は捨てる（参照写真もノートの写真も同じ）', () => {
  const n = M.newNote('x');
  n.photos.push(Object.assign(M.newPhoto({ id: 'photo_1' }), { repoPath: 'images/' + n.id + '/photo_1.jpg' }));
  n.prints = [{ no: 1, photos: [{ id: 'ph_p1', mime: 'image/jpeg', repoPath: 'images/' + n.id + '/ph_p1.jpg' }, { id: 'ph_p2', repoPath: '../../x.jpg' }] }];
  const back = M.normalizeNote(JSON.parse(JSON.stringify(n)));
  assert.strictEqual(back.photos[0].repoPath, 'images/' + n.id + '/photo_1.jpg');
  assert.strictEqual(back.prints[0].photos[0].repoPath, 'images/' + n.id + '/ph_p1.jpg');
  assert.strictEqual(back.prints[0].photos[1].repoPath, undefined);
  assert.strictEqual(M3.notePhotos(back).length, 3);
});

test('送る写真の判定: repoPath がまだない写真だけ（view に関わらず全部）', () => {
  const n = noteWith('photo_a', 'photo_b', 'photo_c');
  n.photos[0].view = 'actual'; n.photos[1].view = 'render'; n.photos[1].repoPath = 'images/' + n.id + '/photo_b.jpg';
  n.prints = [{ no: 1, photos: [{ id: 'ph_t1' }] }];
  assert.deepStrictEqual(M3.photosToUpload(n).map((p) => p.id), ['photo_a', 'photo_c', 'ph_t1']);
});

test('写真を送る: 送れた分だけ・二重に送らない・JSON に画像は入らない・拡張子は中身で決める', async () => {
  const gh = fakeGh(), c = client(gh);
  const n = noteWith('photo_a', 'photo_png', 'photo_have', 'photo_nodata');
  n.photos[2].repoPath = 'images/' + n.id + '/photo_have.jpg';
  const bytes = { photo_a: JPG(2000), photo_png: PNG(), photo_have: JPG(), };
  const res = await M3.uploadPendingPhotos(c, [n], async (id) => bytes[id] || null, { app: 't' });
  assert.deepStrictEqual(res.changed.map((x) => x.repoPath).sort(), ['images/' + n.id + '/photo_a.jpg', 'images/' + n.id + '/photo_png.png']);
  assert.strictEqual(res.skipped, 1, '画像が端末にない写真はとばす');
  assert.strictEqual(res.errors.length, 0);
  assert.strictEqual(gh.log.filter((l) => l.startsWith('PUT')).length, 2, 'repoPath つきは送らない');
  assert.strictEqual(n.photos[0].repoPath, undefined, 'ノートは書きかえない（呼ぶ側が成功分だけ書く）');
  const d = S.emptyData(); n.photos[0].repoPath = res.changed[0].repoPath; d.notes = [n];
  assert.ok(S.serialize(d).length < 4000, 'notes/data.json に画像は入らない');
});

test('写真を送る: 5MB超は送らず案内・失敗した分は repoPath を書かない・同じ中身があれば使う・ちがう中身は上書きしない', async () => {
  const gh = fakeGh({ failPath: 'photo_bad' }), c = client(gh);
  const n = noteWith('photo_big', 'photo_bad', 'photo_same', 'photo_clash', 'photo_ok', 'photo_svg');
  gh.put('images/' + n.id + '/photo_same.jpg', Buffer.from(JPG(300)));
  gh.put('images/' + n.id + '/photo_clash.jpg', Buffer.from(JPG(301)));
  const bytes = { photo_big: JPG(M3.PHOTO_MAX_BYTES + 1), photo_bad: JPG(), photo_same: JPG(300), photo_clash: JPG(310), photo_ok: JPG(), photo_svg: new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')) };
  const res = await M3.uploadPendingPhotos(c, [n], async (id) => bytes[id], {});
  assert.deepStrictEqual(res.changed.map((x) => x.photoId).sort(), ['photo_ok', 'photo_same']);
  assert.ok(res.errors.some((e) => /大きすぎる写真が 1枚/.test(e)));
  assert.ok(res.errors.some((e) => /ちがうファイル/.test(e)));
  assert.ok(res.errors.some((e) => /PNG・JPEG・WebP/.test(e)));
  assert.ok(res.errors.some((e) => /GitHubに送れませんでした/.test(e)));
  assert.ok(!res.changed.some((x) => ['photo_big', 'photo_bad', 'photo_clash', 'photo_svg'].includes(x.photoId)), '失敗・とばした写真に場所は付かない');
  assert.strictEqual(Buffer.compare(gh.files['images/' + n.id + '/photo_clash.jpg'].buf, Buffer.from(JPG(301))), 0, '上書きしていない');
});

test('写真を送る: 合鍵がだめ・ネットなしのときは、最初の1回で止めて残りは次回（エラーの山にしない）', async () => {
  const gh = fakeGh({ status: 401 }), c = client(gh);
  const n = noteWith('p1', 'p2', 'p3');
  const res = await M3.uploadPendingPhotos(c, [n], async () => JPG(), {});
  assert.strictEqual(res.changed.length, 0);
  assert.strictEqual(res.errors.length, 1); assert.match(res.errors[0], /合鍵/);
  assert.strictEqual(res.remaining, 3);
  assert.strictEqual(gh.log.length, 1, '2枚目以降は通信しない');
});

test('写真を送る: 1回の上限を超えた分は次回に回す', async () => {
  const gh = fakeGh(), c = client(gh);
  const n = noteWith('a1', 'a2', 'a3', 'a4', 'a5');
  const res = await M3.uploadPendingPhotos(c, [n], async () => JPG(), { max: 3 });
  assert.strictEqual(res.changed.length, 3); assert.strictEqual(res.remaining, 2);
});

test('別の端末で取る: 1MB以下は Contents API・1MB超は Git Blob API・画像でないものは受けつけない・危ない場所は通信しない', async () => {
  const gh = fakeGh(), c = client(gh);
  const small = Buffer.from(JPG(500)), big = Buffer.from(JPG(1300 * 1024));
  gh.put('images/n/small.jpg', small); gh.put('images/n/big.jpg', big); gh.put('images/n/evil.png', Buffer.from('<html>hi</html>......'));
  const a = await M3.fetchBinary(c, 'images/n/small.jpg', 'image');
  assert.strictEqual(a.via, 'contents'); assert.strictEqual(Buffer.compare(Buffer.from(a.bytes), small), 0);
  const b = await M3.fetchBinary(c, 'images/n/big.jpg', 'image');
  assert.strictEqual(b.via, 'blob'); assert.strictEqual(Buffer.compare(Buffer.from(b.bytes), big), 0);
  await assert.rejects(M3.fetchBinary(c, 'images/n/evil.png', 'image'), /画像が読めません/);
  gh.log.length = 0;
  await assert.rejects(M3.fetchBinary(c, 'images/../notes/data.json', 'image'), /場所が正しくありません/);
  await assert.rejects(M3.fetchBinary(c, 'models/n/a.glb', 'image'), /場所が正しくありません/);
  assert.strictEqual(gh.log.length, 0);
});

test('コードの約束: 取り出しは DB.getPhoto の入口・アプリで消しても置き場のファイルは消さない', () => {
  const fs = require('fs'), path = require('path');
  const sv = fs.readFileSync(path.join(__dirname, '../../js/syncview.js'), 'utf8');
  assert.match(sv, /DB\.getPhoto = function/);
  assert.ok(!/deleteFile\([^)]*images/.test(sv), '写真の置き場のファイルを消す処理はない');
  assert.match(sv, /写真をGitHubから取ってきています/);
  assert.match(sv, /「せってい」でGitHubにつなぐと見られます/);
});
