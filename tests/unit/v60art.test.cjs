// 単体テスト v0.6.0: アート・キャラもの向け（写真の向き・真似したい所・つくり方・質感・ピン／まる／しかく）
//  ・schema 4 のまま足すだけ（古いノートは、そのまま読めて、合わせて、書き出せる）
//  ・入れた文字・数は安全な形に直す（不正な形・NaN・長すぎ・HTMLっぽい文字）
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('../../js/model.js');
require('../../js/trial.js');
const L = require('../../js/ledger.js');
const S = require('../../js/spec.js');
const G = require('../../js/ghsync.js');

const NOW = '2026-12-11T10:00:00.000Z', T1 = '2026-12-11T11:00:00.000Z', T2 = '2026-12-11T12:00:00.000Z';
function note(id, at) { const n = M.newNote('たぬき', at || NOW); n.id = id || n.id; n.updatedAt = at || NOW; return n; }
function withPhoto(n) { const p = M.newPhoto({ width: 1000, height: 800 }); n.photos.push(p); return p; }
const str = (o) => JSON.stringify(o);

// ---------- 古い v4 のノートはそのまま ----------
test('v4 互換: 新しい欄のない古いノートを読んでも、キーは1つも増えない', () => {
  const n = note('old'); const p = withPhoto(n);
  const before = str(M.migrateNote(JSON.parse(str(n))));
  const again = M.migrateNote(JSON.parse(before));
  assert.strictEqual(str(again), before);
  const q = again.photos[0];
  for (const k of ['view', 'borrow', 'marks']) assert.ok(!(k in q), k + ' を勝手に作らない');
  for (const k of ['buildMode', 'surfaceTexture']) assert.ok(!(k in again.look), k + ' を勝手に作らない');
  assert.strictEqual(again.schema_version, 4);
  assert.strictEqual(M.SCHEMA_VERSION, 4);
});
test('v4 互換: 新しい欄のないノートは、書き出し（spec.json / spec.md / まとめ）にも新しい項目が出ない', () => {
  const n = note('old2'); const p = withPhoto(n);
  const a = M.newDim(n, { x1: 0, y1: 0, x2: 100, y2: 0 }); a.value = 20; a.kind = 'outer'; a.source = 'measured'; p.dims.push(a);
  const j = S.buildJson(M.migrateNote(n), {});
  assert.ok(!('look_art' in JSON.parse(JSON.stringify(j))), 'look_art は出ない');
  const ph = j.photos[0];
  for (const k of ['view', 'view_text', 'borrow', 'borrow_text', 'marks']) assert.ok(!(k in ph), 'photos[] に ' + k + ' が出ない');
  const md = S.buildMarkdown(M.migrateNote(n), { json: j });
  assert.ok(!/真似したい所|ピン・枠|つくり方/.test(md));
  const sm = L.summary(M.migrateNote(n), {});
  assert.ok(!/写真の向き|つくり方|表面の質感/.test(sm));
});
test('v4 互換: 古いノートも、合わせる・書く・読むが今まで通り', () => {
  const a = note('x1', NOW); const b = note('x1', T1); b.name = 'たぬき2';
  const out = G.mergeData(Object.assign(G.emptyData(), { notes: [a] }), Object.assign(G.emptyData(), { notes: [b] }), {}, T2).data;
  assert.strictEqual(out.notes.length, 1);
  const text = G.serialize(out);
  assert.strictEqual(Object.keys(JSON.parse(text))[0], '_家族へのお約束');
  const back = G.parseData(text);
  assert.strictEqual(back.notes.length, 1);
});

// ---------- 向き・真似したい所 ----------
test('向き: 8つだけ。知らない値は捨てる', () => {
  assert.deepStrictEqual(M.PHOTO_VIEWS.map((v) => v[0]), ['front', 'back', 'left', 'right', 'top', 'bottom', 'iso', 'concept', 'render', 'actual']);   // v0.7.0: 完成3Dイメージ・できた現物を足した
  assert.deepStrictEqual(M.PHOTO_VIEWS.map((v) => v[1]), ['正面', 'うしろ', '左', '右', '上', '下', 'ななめ', 'イメージ画', '✨ 完成3Dイメージ', '📷 できた現物']);
  assert.strictEqual(M.photoExtras({ view: 'front' }).view, 'front');
  for (const bad of ['FRONT', 'side', '', null, 5, {}, ['front']]) assert.ok(!('view' in M.photoExtras({ view: bad })), String(bad));
});
test('真似したい所: 4つだけ・重ならない・いつも同じ並び', () => {
  assert.deepStrictEqual(M.BORROWS.map((v) => v[0]), ['silhouette', 'texture', 'color', 'gimmick']);
  assert.deepStrictEqual(M.normalizeBorrow(['color', 'color', 'silhouette', 'x', 5, null, 'gimmick']), ['silhouette', 'color', 'gimmick']);
  assert.deepStrictEqual(M.normalizeBorrow('color'), []);
  assert.ok(!('borrow' in M.photoExtras({ borrow: ['nope'] })));
  assert.strictEqual(M.borrowLabel('silhouette'), '形・シルエット');
});
test('写真を開くとき（migrate）に、向き・真似・しるしを安全な形に直す。写真の中身は変えない', () => {
  const n = note('m1'); const p = withPhoto(n); p.view = 'iso'; p.borrow = ['texture', 'zzz', 'texture']; p.dims.push({ id: 'd', x1: 1, y1: 2, x2: 3, y2: 4 });
  const q = M.migrateNote(JSON.parse(str(n))).photos[0];
  assert.strictEqual(q.view, 'iso'); assert.deepStrictEqual(q.borrow, ['texture']);
  const bad = note('m2'); const bp = withPhoto(bad); bp.view = 'sideways'; bp.borrow = [1, 2]; bp.marks = 'oops';
  const r = M.migrateNote(JSON.parse(str(bad))).photos[0];
  for (const k of ['view', 'borrow', 'marks']) assert.ok(!(k in r), k + ' は消える');
});

// ---------- つくり方・質感 ----------
test('つくり方・質感: 決まった値だけ。1つだけ選ぶ', () => {
  assert.deepStrictEqual(M.BUILD_MODES.map((v) => v[0]), ['single', 'ams_color', 'no_ams_snap', 'led_translucent', 'layered_art', 'print_flat']);
  assert.deepStrictEqual(M.SURFACES.map((v) => v[0]), ['smooth', 'knit', 'fur_feather', 'wood_stone']);
  assert.deepStrictEqual(M.lookArt({ buildMode: 'no_ams_snap', surfaceTexture: 'knit', mood: 'x' }), { buildMode: 'no_ams_snap', surfaceTexture: 'knit' });
  assert.deepStrictEqual(M.lookArt({ buildMode: 'ams', surfaceTexture: 7 }), {});
  assert.deepStrictEqual(M.lookArt(null), {});
});
test('つくり方・質感: normLook は選んだときだけ残す。文字の欄が空なら「見た目の欄」は勝手に開かない', () => {
  const l = L.normLook({ buildMode: 'ams_color', surfaceTexture: 'wood_stone' });
  assert.strictEqual(l.buildMode, 'ams_color'); assert.strictEqual(l.surfaceTexture, 'wood_stone');
  assert.ok(L.lookIsEmpty(l), '文字の欄だけで空かどうかを見る');
  assert.ok(L.lookHasArt(l));
  const l2 = L.normLook({ buildMode: 'hack', surfaceTexture: '<b>' });
  assert.ok(!('buildMode' in l2) && !('surfaceTexture' in l2));
  const n = L.migrate(Object.assign(note('lk'), { look: { buildMode: 'led_translucent' } }));
  assert.strictEqual(n.look.buildMode, 'led_translucent'); assert.strictEqual(n.lookOn, false);
});

// ---------- しるし（ピン・まる・しかく） ----------
test('しるし: ピン・まる・しかくを足せる。中心・半径・左上と大きさが入る', () => {
  const p = M.newPhoto({ width: 1000, height: 800 });
  const a = M.addMark(p, 'point', 100.123, 200, { label: '目', priority: 'must' });
  const b = M.addMark(p, 'circle', 500, 400, { r: 60, priority: 'ai', color: 'sky' });
  const c = M.addMark(p, 'rect', 300, 300, { w: 120, h: 80, memo: '縫い目' });
  assert.strictEqual(p.marks.length, 3);
  assert.strictEqual(a.x, 100.12); assert.ok(!('r' in a) && !('w' in a));
  assert.strictEqual(b.r, 60); assert.strictEqual(b.priority, 'ai'); assert.strictEqual(b.color, 'sky');
  assert.deepStrictEqual([c.w, c.h, c.memo, c.priority], [120, 80, '縫い目', 'must']);
  assert.ok(new Set(p.marks.map((m) => m.id)).size === 3);
  assert.strictEqual(M.markLetter(0), 'A'); assert.strictEqual(M.markLetter(2), 'C');
});
test('しるし: 不正な形・NaN・文字の数は捨てる／直す', () => {
  const p = M.newPhoto({ width: 1000, height: 800 });
  assert.strictEqual(M.addMark(p, 'star', 1, 1), null);
  assert.strictEqual(M.addMark(p, 'point', NaN, 5), null);
  assert.strictEqual(M.addMark(p, 'point', 'abc', 5), null);
  assert.strictEqual(M.addMark(p, 'point', Infinity, 5), null);
  assert.strictEqual(M.addMark(p, 'point', {}, 5), null);
  assert.ok(!p.marks || p.marks.length === 0);
  const edge = M.addMark(p, 'point', -50, 99999);
  assert.deepStrictEqual([edge.x, edge.y], [0, 800], '写真の外は、へりに寄せる');
  const r = M.addMark(p, 'rect', 950, 750, { w: 400, h: 400 });
  assert.ok(r.x + r.w <= 1000 && r.y + r.h <= 800, '枠が写真からはみ出さない');
  const z = M.addMark(p, 'circle', 10, 10, { r: -5 }); assert.ok(z.r > 0, '半径は正の数');
  const col = M.addMark(p, 'point', 1, 1, { color: 'rainbow', priority: 'weird' });
  assert.ok(!('color' in col)); assert.strictEqual(col.priority, 'must');
  const long = M.addMark(p, 'point', 1, 1, { label: 'あ'.repeat(200), memo: 'い'.repeat(1000) });
  assert.ok(long.label.length <= 40 && long.memo.length <= 300);
  const ctl = M.addMark(p, 'point', 1, 1, { label: 'a\u0000b\u202ec\nd', memo: '<img src=x onerror=alert(1)>' });
  assert.strictEqual(ctl.label, 'abc d');
  assert.strictEqual(ctl.memo, '<img src=x onerror=alert(1)>', 'HTMLっぽい文字は、そのまま文字として持つ（表示は textContent）');
  const odd = M.normalizeMark({ id: '../../x"><', shape: 'point', x: 1, y: 1 }, 100, 100);
  assert.ok(/^[\w-]+$/.test(odd.id), '変なIDは作り直す');
});
test('しるし: 数字の文字列は読めるが、変な文字列は読まない', () => {
  assert.strictEqual(M.normalizeMark({ shape: 'point', x: '12.5', y: '7' }, 100, 100).x, 12.5);
  assert.strictEqual(M.normalizeMark({ shape: 'point', x: '1e9', y: '7' }, 100, 100), null);
  assert.strictEqual(M.normalizeMark({ shape: 'point', x: '12px', y: '7' }, 100, 100), null);
  assert.strictEqual(M.normalizeMark([], 100, 100), null);
  assert.strictEqual(M.normalizeMark(null, 100, 100), null);
});
test('しるし: 26個まで。Aから数える。同じIDは作り直す', () => {
  const p = M.newPhoto({ width: 1000, height: 800 });
  for (let i = 0; i < 26; i++) assert.ok(M.addMark(p, 'point', i, i));
  assert.strictEqual(M.addMark(p, 'point', 5, 5), null, '27個目は置けない');
  assert.strictEqual(p.marks.length, 26); assert.strictEqual(M.markLetter(25), 'Z');
  const dup = [{ id: 'same', shape: 'point', x: 1, y: 1 }, { id: 'same', shape: 'point', x: 2, y: 2 }];
  const out = M.normalizeMarks(dup, 100, 100); assert.strictEqual(out.length, 2); assert.notStrictEqual(out[0].id, out[1].id);
  const many = Array.from({ length: 100 }, (_, i) => ({ shape: 'point', x: i, y: i }));
  assert.strictEqual(M.normalizeMarks(many, 1000, 1000).length, 26);
});
test('しるし: 消せる。0個になったらキーごと消える', () => {
  const p = M.newPhoto({ width: 100, height: 100 });
  const a = M.addMark(p, 'point', 1, 1), b = M.addMark(p, 'circle', 5, 5);
  assert.ok(M.removeMark(p, a.id)); assert.strictEqual(p.marks.length, 1);
  assert.ok(!M.removeMark(p, 'nope'));
  assert.ok(M.removeMark(p, b.id)); assert.ok(!('marks' in p));
  assert.ok(!M.removeMark(p, 'x'));
});
test('寸法（dims）と同じ画素の座標: しるしは写真の大きさの中に収まる', () => {
  const n = note('co'); const p = withPhoto(n);
  p.marks = [{ id: 'm', shape: 'point', x: 250, y: 125 }]; p.dims.push({ id: 'd1', x1: 250, y1: 125, x2: 400, y2: 125 });
  const q = M.migrateNote(JSON.parse(str(n))).photos[0];
  assert.strictEqual(q.marks[0].x, 250); assert.strictEqual(q.dims.length, 1);
});

// ---------- 書き出し ----------
function artNote() {
  const n = note('art', NOW); const p = withPhoto(n);
  p.view = 'front'; p.borrow = ['color', 'silhouette'];
  M.addMark(p, 'point', 250, 200, { label: '目の位置', priority: 'must', color: 'orange', memo: '<b>ここ</b>' });
  M.addMark(p, 'circle', 600, 400, { r: 80, label: 'ほっぺ', priority: 'ai' });
  M.addMark(p, 'rect', 100, 500, { w: 200, h: 100, label: '帽子' });
  n.look = Object.assign({}, n.look, { buildMode: 'no_ams_snap', surfaceTexture: 'knit' });
  return n;
}
test('ここちゃん用のまとめ: つくり方・質感・向き・真似・ピン・枠が入る', () => {
  const t = L.summary(M.migrateNote(JSON.parse(str(artNote()))), { forKoko: true });
  assert.match(t, /つくり方: .*AMS/); assert.match(t, /表面の質感: ニット/);
  assert.match(t, /正面/); assert.match(t, /真似したい所: .*形.*色|真似したい所: .*色.*形/);
  assert.match(t, /A ピン（点）［絶対ズレNG］「目の位置」/); assert.match(t, /B まる［AIおまかせ］「ほっぺ」/); assert.match(t, /C しかく［絶対ズレNG］「帽子」/);
  assert.ok(t.includes('<b>ここ</b>'), 'HTMLっぽい文字は文字のまま');
  assert.ok(t.indexOf('つくり方') > -1);
});
test('ここちゃん用のまとめ: 文字の見た目欄を使っていなくても、つくり方・質感だけで見た目の項が出る（未回答の行は出ない）', () => {
  const n = note('only'); n.look = Object.assign({}, n.look, { buildMode: 'layered_art' });
  const t = L.summary(M.migrateNote(JSON.parse(str(n))), {});
  assert.match(t, /つくり方/); assert.ok(!/雰囲気: 未回答/.test(t));
});
test('spec.json: 向き・真似・しるし（位置は写真の画素と 0〜1 の割合）。つくり方・質感は look_art', () => {
  const n = M.migrateNote(JSON.parse(str(artNote())));
  const j = S.buildJson(n, {});
  assert.deepStrictEqual({ b: j.look_art.build_mode, s: j.look_art.surface_texture }, { b: 'no_ams_snap', s: 'knit' });
  assert.strictEqual(j.look.buildMode, 'no_ams_snap');
  const ph = j.photos[0];
  assert.strictEqual(ph.view, 'front'); assert.strictEqual(ph.view_text, '正面');
  assert.deepStrictEqual(ph.borrow, ['silhouette', 'color']);
  assert.strictEqual(ph.marks.length, 3);
  const [a, b, c] = ph.marks;
  assert.strictEqual(a.letter, 'A'); assert.strictEqual(a.shape, 'point'); assert.strictEqual(a.x, 250); assert.strictEqual(a.x_rel, 0.25); assert.strictEqual(a.y_rel, 0.25);
  assert.strictEqual(a.priority, 'must'); assert.strictEqual(a.color, 'orange');
  assert.strictEqual(b.shape, 'circle'); assert.strictEqual(b.r, 80); assert.strictEqual(b.priority, 'ai');
  assert.strictEqual(c.shape, 'rect'); assert.deepStrictEqual([c.w, c.h], [200, 100]);
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(j)));
});
test('spec.md: 向き・真似・しるしの行が出る', () => {
  const n = M.migrateNote(JSON.parse(str(artNote())));
  const md = S.buildMarkdown(n, { json: S.buildJson(n, {}) });
  assert.match(md, /向き: 正面/); assert.match(md, /真似したい所/); assert.match(md, /目の位置/); assert.match(md, /ほっぺ/);
});
test('書き出しの前に、壊れた値は直る（写真は端末の中だけ・文字だけ出る）', () => {
  const n = artNote(); n.photos[0].marks.push({ id: 'z', shape: 'blob', x: 1, y: 1 }); n.photos[0].marks.push({ shape: 'point', x: NaN, y: 1 }); n.photos[0].view = 'diagonal';
  const raw = JSON.parse(str(n));   // 取り込んだ生の状態（migrate 前）
  const t = L.summary(raw, { forKoko: true });
  assert.ok(!/blob|NaN|diagonal/.test(t));
  const j = S.buildJson(M.migrateNote(raw), {});
  assert.strictEqual(j.photos[0].marks.length, 3); assert.ok(!('view' in j.photos[0]));
});

// ---------- 取り込み（葵・家族からの文） ----------
test('取り込み: look の つくり方・質感 を受け取る。変な値は捨てる', () => {
  const n = L.migrate(note('imp'));
  const r = L.parseImport(str({ cocomi3d_import: 1, sender: 'koko', look: { buildMode: 'no_ams_snap', surfaceTexture: 'fur_feather' } }), n);
  assert.ok(r.ok, r.error);
  assert.ok(r.changes.some((c) => /つくり方/.test(c) && /質感/.test(c)));
  L.applyImport(n, r.plan, T1);
  assert.strictEqual(n.look.buildMode, 'no_ams_snap'); assert.strictEqual(n.look.surfaceTexture, 'fur_feather');
  assert.ok(!n.lookOn, '文字がないなら「見た目の欄」は開かない');
  const n2 = L.migrate(note('imp2'));
  const r2 = L.parseImport(str({ cocomi3d_import: 1, sender: 'koko', look: { buildMode: '<script>', surfaceTexture: 'x', mood: 'ふわふわ' } }), n2);
  assert.ok(r2.ok, r2.error); L.applyImport(n2, r2.plan, T1);
  assert.ok(!('buildMode' in n2.look) && !('surfaceTexture' in n2.look)); assert.strictEqual(n2.look.mood, 'ふわふわ'); assert.ok(n2.lookOn);
});
test('取り込み: 写真の向き・ピン・枠は取り込めない（写真は端末の中だけ）。ついてきても無視する', () => {
  const n = L.migrate(note('imp3')); withPhoto(n);
  const r = L.parseImport(str({ cocomi3d_import: 1, sender: 'koko', photos: [{ view: 'front', marks: [{ shape: 'point', x: 1, y: 1 }] }], decisions: [{ text: '目は大きく' }] }), n);
  assert.ok(r.ok, r.error); L.applyImport(n, r.plan, T1);
  assert.ok(!('view' in n.photos[0]) && !('marks' in n.photos[0]));
});

// ---------- 同期・合わせ方 ----------
function dat(notes, extra) { return Object.assign(G.emptyData(), { notes }, extra || {}); }
test('同期: しるし・向き・つくり方が、書いて読み戻しても同じ', () => {
  const n = M.migrateNote(JSON.parse(str(artNote())));
  const text = G.serialize(dat([n]));
  const back = G.parseData(text);
  assert.strictEqual(back.notes.length, 1);
  const q = M.migrateNote(back.notes[0]);
  assert.strictEqual(str(q.photos[0].marks), str(n.photos[0].marks));
  assert.strictEqual(q.photos[0].view, 'front'); assert.deepStrictEqual(q.photos[0].borrow, ['silhouette', 'color']);
  assert.strictEqual(q.look.buildMode, 'no_ams_snap'); assert.strictEqual(q.look.surfaceTexture, 'knit');
  assert.strictEqual(Object.keys(JSON.parse(text))[0], '_家族へのお約束', '約束はいちばん上のまま');
});
test('同期: 片方にしかないノートも、新しいほうが勝ったノートも、しるしが消えない', () => {
  const art = M.migrateNote(JSON.parse(str(artNote()))); art.updatedAt = T2;
  const oldSide = note('art', T1); withPhoto(oldSide);
  // ローカルが新しい: ローカルのしるしが残り、古いほうは conflict_copies へ
  const out = G.mergeData(dat([art]), dat([oldSide]), {}, T2).data;
  const w = out.notes.find((x) => x.id === 'art');
  assert.strictEqual(w.photos[0].marks.length, 3);
  // リモートだけにある: そのまま入る
  const out2 = G.mergeData(dat([]), dat([art]), {}, T2).data;
  assert.strictEqual(out2.notes[0].photos[0].marks.length, 3);
  assert.strictEqual(out2.notes[0].look.buildMode, 'no_ams_snap');
});
test('同期: ぶつかったとき、負けたほうのしるしは conflict_copies に残る', () => {
  const mine = M.migrateNote(JSON.parse(str(artNote()))); mine.updatedAt = T1; mine.name = '手元';
  const theirs = M.migrateNote(JSON.parse(str(artNote()))); theirs.updatedAt = T2; theirs.name = '相手';
  theirs.photos[0].marks = theirs.photos[0].marks.slice(0, 1);
  const out = G.mergeData(dat([mine]), dat([theirs]), { art: { ...JSON.parse(str(artNote())), updatedAt: NOW } }, T2).data;
  const w = out.notes.find((x) => x.id === 'art');
  assert.ok(w, '1つのノートが残る');
  const all = [w].concat((out.conflict_copies || []).map((c) => c.note || c));
  const counts = all.map((x) => x && x.photos && x.photos[0] && x.photos[0].marks ? x.photos[0].marks.length : 0);
  assert.ok(counts.includes(3) && counts.includes(1), 'しるし3個の版と1個の版が、どちらも残る: ' + counts);
});
test('同期: 取り込んだ生のノートに変なしるしがあっても、開くとき（migrate）に直る', () => {
  const n = artNote(); n.photos[0].marks.push({ shape: 'point', x: 'a', y: 'b' }); n.photos[0].marks[0].label = 'x'.repeat(500);
  const text = G.serialize(dat([n])); const back = G.parseData(text);
  const q = M.migrateNote(back.notes[0]);
  assert.strictEqual(q.photos[0].marks.length, 3); assert.ok(q.photos[0].marks[0].label.length <= 40);
});
test('取り消しのきかない所: 鍵・トークンが書き出しに入らない', () => {
  const t = G.serialize(dat([M.migrateNote(JSON.parse(str(artNote())))]));
  assert.ok(!/github_pat_|ghp_|Bearer /.test(t));
});
