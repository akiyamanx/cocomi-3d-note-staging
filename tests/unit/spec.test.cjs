// 単体テスト: 質問の絞り込み・仕様書(spec.md/spec.json)・ZIPの中身・バックアップの読み込み形チェック
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const M = require('../../js/model.js');
const W = require('../../js/wizard.js');
const S = require('../../js/spec.js');
const C = require('../../js/calc.js');
const Z = require('../../js/zipper.js');
const JSZip = require(path.resolve(__dirname, '../../vendor/jszip.min.js'));

function sample() {
  const n = M.newNote('テスト部品', '2026-12-05T11:00:00.000Z');
  const p1 = M.newPhoto({ label: 'front', width: 1600, height: 1200 });
  const p2 = M.newPhoto({ label: 'side', width: 800, height: 600, mime: 'image/png' });
  n.photos.push(p1, p2);
  const d1 = M.newDim(n, { x1: 100, y1: 100, x2: 900, y2: 100 }); d1.value = 45.2; d1.flex = 'fixed'; d1.source = 'measured'; p1.dims.push(d1);
  const d2 = M.newDim(n, { x1: 10, y1: 10, x2: 50, y2: 10 }); d2.value = 3.4; d2.kind = 'hole'; d2.flex = 'fixed'; d2.source = 'measured'; p1.dims.push(d2);
  const d3 = M.newDim(n, { x1: 0, y1: 0, x2: 400, y2: 300 }); d3.value = 3; d3.kind = 'depth'; d3.priority = 'ai'; d3.flex = 'ask'; d3.source = 'measured'; d3.tool = 'ruler'; p2.dims.push(d3);
  const d4 = M.newDim(n, { x1: 0, y1: 0, x2: 10, y2: 10 }); d4.value = null; d4.flex = 'fixed'; d4.source = 'assumed'; p2.dims.push(d4);
  return n;
}

test('寸法番号はノート全体の通し番号', () => {
  const n = sample();
  assert.deepStrictEqual(M.allDims(n).map((x) => x.dim.no), [1, 2, 3, 4]);
  assert.strictEqual(M.circled(4), '④');
});

test('mm の入力: 全角・カンマ・単位OK、変な値はNaN、空はnull', () => {
  assert.strictEqual(M.parseMm('１２．５'), 12.5);
  assert.strictEqual(M.parseMm('3,2mm'), 3.2);
  assert.strictEqual(M.parseMm(''), null);
  assert.ok(Number.isNaN(M.parseMm('-1')));
  assert.ok(Number.isNaN(M.parseMm('0')));
  assert.ok(Number.isNaN(M.parseMm('1e3')));
  assert.ok(Number.isNaN(M.parseMm('99999')));
});

test('質問の絞り込み: 何にも付けないなら留め方は出ない／ネジならネジの質問が出る', () => {
  const ids = (a) => W.visibleQuestions(a).map((q) => q.id);
  assert.ok(!ids({ attach: { choice: ['none'] } }).includes('fix'));
  assert.ok(ids({ attach: { choice: ['none', 'servo'] } }).includes('fix'));
  assert.ok(!ids({}).includes('screw'));
  assert.ok(ids({ fix: { choice: ['screw'] } }).includes('screw'));
  assert.ok(ids({ fix: { choice: ['screw'] } }).includes('screwHole'));
  assert.ok(!ids({ fix: { choice: ['nut'] } }).includes('screwHole'));
  assert.ok(ids({ move: { choice: 'rotate' } }).includes('range'));
  assert.ok(ids({ move: { choice: 'rotate' } }).includes('fit'));
  assert.ok(!ids({ move: { choice: 'fixed' } }).includes('range'));
  assert.ok(!ids({ force: { choice: 'none' } }).includes('forceDetail'));
  assert.ok(!ids({ force: { unknown: true, choice: null } }).includes('forceDetail'));
  assert.ok(ids({ force: { choice: 'pull' } }).includes('forceDetail'));
});

test('答えの表示: わからない・選択・メモ・寸法番号', () => {
  const q = W.byId('screw');
  assert.strictEqual(W.answerText(q, { choice: 'M3', text: 'M3×8', dims: [2, 3] }, M.circled), 'M3 / 「M3×8」 / 寸法 ②③');
  assert.strictEqual(W.answerText(q, { unknown: true, choice: null, text: '', dims: [] }, M.circled), 'わからない・AIに任せる');
  assert.strictEqual(W.answerText(q, null, M.circled), '（未回答）');
});

test('spec.md: 変えちゃダメ/相談すれば変えてOK/注意/お願い の各節', () => {
  const n = sample();
  n.answers = { what: { choice: 'bracket', text: '肩の台' }, fix: { choice: ['screw', 'nut'] }, screw: { choice: 'M3', dims: [2] },
    screwHole: { choice: 'tap' }, material: { choice: 'ABS' }, nozzle: { choice: '0.8' }, move: { choice: 'rotate' }, range: { text: '0〜90°' },
    force: { choice: 'pull' }, fit: { choice: 'loose', dims: [2] }, qty: { choice: 'pair' } };
  const { md, json } = S.build(n, { version: 'v0.1.0-stg', now: '2026-12-05T11:30:00.000Z' });
  assert.match(md, /^# 部品仕様書: テスト部品/);
  assert.match(md, /2026\/12\/05 20:30（日本時間）/);
  assert.match(md, /\| ① \| 45\.2mm \| 外側 \| 実測 \| 変えちゃダメ \| 未入力 \| photos\/p01_front_arrows\.png \| ノギス \| — \|/);
  assert.match(md, /\| ② \| 3\.4mm \| 穴径 \|/);
  assert.match(md, /## 4\. 相談してよい点・まだ決まっていない点\n- 寸法 ③ 深さ・厚み 3mm（相談すれば変えてOK/);
  assert.match(md, /M3 を直接ねじ込む下穴は直径2\.5〜2\.7mm/);
  assert.match(md, /二面幅5\.7〜5\.9mm/);
  assert.match(md, /ABSは冷えると縮み/);
  assert.match(md, /0\.8mmノズルは細かい形が苦手/);
  assert.match(md, /動く範囲: 「0〜90°」/);
  assert.match(md, /ゆるめ・よく回る: 片側0\.25〜0\.4mm/);
  assert.match(md, /数値が未入力の寸法があります: ④/);
  assert.match(md, /ワイヤー・糸が通る穴や角は丸く/);
  assert.match(md, /CadQueryでモデル化して、STEP と STL/);
  assert.match(md, /左右ペア（鏡うつし）の2つを作ってください/);
  assert.match(md, /photos\/p02_side\.png（横）→ 矢印入り: photos\/p02_side_arrows\.png \/ この写真の寸法: ③④/);
  assert.strictEqual(json.schema_version, 4);
  assert.deepStrictEqual(json.must_keep, [1, 2, 4]);
  assert.deepStrictEqual(json.ai_free, [3]);
  assert.strictEqual(json.print.material, 'ABS');
  assert.strictEqual(json.print.nozzle_mm, 0.8);
  assert.deepStrictEqual(json.dimensions[0].line_rel, { x1: 0.0625, y1: 0.0833, x2: 0.5625, y2: 0.0833 });
  assert.deepStrictEqual(json.future, { prints: [], revisions: [] });
  assert.ok(json.cautions.some((c) => c.id === 'tolerance'));
});

test('spec.md: 表の中の | や改行は崩れない', () => {
  const n = sample();
  n.photos[0].dims[0].memo = 'a|b\nc';
  const { md } = S.build(n);
  assert.match(md, /\| a／b c \|/);
});

test('「変えちゃダメ」が無い・定規で測った「変えちゃダメ」には注意が付く', () => {
  const n = M.newNote('x');
  assert.ok(S.cautions(n).some((c) => c.id === 'nomust'));
  const p = M.newPhoto({ width: 100, height: 100 }); n.photos.push(p);
  const d = M.newDim(n, { x1: 0, y1: 0, x2: 50, y2: 0 }); d.value = 10; d.tool = 'ruler'; d.flex = 'fixed'; p.dims.push(d);
  assert.ok(S.cautions(n).some((c) => c.id === 'rough'));
  assert.ok(!S.cautions(n).some((c) => c.id === 'nomust'));
});

test('ZIP: spec.md / spec.json / 元写真 / 矢印入りPNG が入る', async () => {
  const n = sample();
  const files = {};
  files[n.photos[0].id] = { original: new Uint8Array([0xff, 0xd8, 1]), annotated: new Uint8Array([0x89, 0x50, 2]) };
  files[n.photos[1].id] = { original: new Uint8Array([0x89, 0x50, 3]), annotated: new Uint8Array([0x89, 0x50, 4]) };
  const r = Z.buildSpecZip(JSZip, n, files, { version: 't', now: '2026-12-05T11:30:00.000Z' });
  assert.strictEqual(r.name, 'COCOMI3D_テスト部品_20261205-2030.zip');
  const buf = await r.zip.generateAsync({ type: 'nodebuffer' });
  const z = await JSZip.loadAsync(buf);
  const names = Object.keys(z.files).filter((k) => !z.files[k].dir).sort();
  assert.deepStrictEqual(names, ['photos/p01_front.jpg', 'photos/p01_front_arrows.png', 'photos/p02_side.png', 'photos/p02_side_arrows.png', 'spec.json', 'spec.md']);
  const j = JSON.parse(await z.file('spec.json').async('string'));
  assert.strictEqual(j.schema, 'cocomi3d-spec');
  assert.strictEqual(j.dimensions.length, 4);
  assert.deepStrictEqual(Array.from(await z.file('photos/p02_side.png').async('uint8array')), [0x89, 0x50, 3]);
});

test('ZIPの名前: 使えない文字は _ に', () => {
  assert.strictEqual(S.safeName('a/b:c*?"<>|'), 'a_b_c______');
  assert.strictEqual(S.safeName('...'), 'part');
});

test('バックアップ読み込み: 正しい形は直して受け取り、おかしい形は断る', () => {
  const n = sample();
  n.answers = { what: { choice: 'joint', text: 'x', dims: [1, 'a', -2] }, 'bad-key!': { choice: 'x' } };
  const raw = JSON.parse(JSON.stringify(n));
  raw.photos[0].dims[0].kind = 'weird';
  raw.photos[0].label = '<script>';
  const c = M.normalizeNote(raw);
  assert.strictEqual(c.photos[0].dims[0].kind, 'outer');
  assert.strictEqual(c.photos[0].label, 'other');
  assert.deepStrictEqual(c.answers.what.dims, [1]);
  assert.ok(!('bad-key!' in c.answers));
  assert.strictEqual(c.dimSeq, 4);
  assert.throws(() => M.normalizeNote({ id: '../x' }));
  assert.throws(() => M.normalizeNote({ id: 'a', schema: 'other' }));
  assert.throws(() => M.normalizeNote({ id: 'a', schema_version: 99 }));
  assert.throws(() => M.normalizeNote(null));
});

test('写真を消したら答えの寸法番号も外す', () => {
  const a = { screw: { dims: [1, 2, 3] }, fit: { dims: [3] } };
  W.pruneDims(a, [1, 2]);
  assert.deepStrictEqual(a.screw.dims, [1, 2]);
  assert.deepStrictEqual(a.fit.dims, []);
});
