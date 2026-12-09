// 単体テスト v0.4.0: 台帳（schema 4）・5つの必須チェック・状態・つなぎ目のすき間・葵からの取り込み文・葵に見せるまとめ
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('../../js/model.js');
const T = require('../../js/trial.js');
const L = require('../../js/ledger.js');
const S = require('../../js/spec.js');

const NOW = '2026-12-07T03:00:00.000Z';
function withDims() {
  const n = M.newNote('テスト', NOW);
  const p = M.newPhoto({ width: 800, height: 600 }); n.photos.push(p);
  const a = M.newDim(n, { x1: 0, y1: 0, x2: 100, y2: 0 }); a.value = 60; a.kind = 'inner'; a.source = 'measured'; a.flex = 'fixed'; a.priority = 'must'; p.dims.push(a);
  const b = M.newDim(n, { x1: 0, y1: 10, x2: 100, y2: 10 }); b.value = 59.6; b.kind = 'outer'; b.source = 'calc'; b.flex = 'ask'; b.priority = 'ai'; p.dims.push(b);
  return n;
}

test('schema 4: 新しいノートに台帳の欄がある', () => {
  assert.strictEqual(M.SCHEMA_VERSION, 4);
  const n = M.newNote('x', NOW);
  for (const k of ['decisions', 'parts', 'joints', 'next', 'open']) assert.ok(Array.isArray(n[k]), k);
  assert.strictEqual(n.status, ''); assert.strictEqual(n.noJoints, false); assert.strictEqual(typeof n.look, 'object');
});

test('移行: schema 3 のノートに台帳の欄を足す。何度やっても同じ（元の値は変えない）', () => {
  const old = { id: 'n_old', schema: 'cocomi3d-note', schema_version: 3, name: '古い', photos: [], prints: [], brief: { purpose: 'めあて', usage: '', criteria: [] } };
  const n = M.normalizeNote(old);
  assert.strictEqual(n.schema_version, 4);
  assert.deepStrictEqual(n.decisions, []); assert.strictEqual(n.brief.purpose, 'めあて');
  const once = JSON.stringify(L.migrate(JSON.parse(JSON.stringify(n))));
  const twice = JSON.stringify(L.migrate(L.migrate(JSON.parse(JSON.stringify(n)))));
  assert.strictEqual(once, twice);
  // migrateNote は元のオブジェクトに足すだけ
  const raw = { id: 'n2', schema_version: 2, name: 'v2', photos: [], prints: [] };
  const m2 = M.migrateNote(JSON.parse(JSON.stringify(raw)));
  assert.ok(Array.isArray(m2.joints) && m2.status === '');
});

test('新しすぎる版（schema 5）は断る', () => {
  assert.throws(() => M.normalizeNote({ id: 'n5', schema_version: 5, name: 'x' }), /新しい版/);
});

test('いきさつ: だれ・種類は決まった中から。知らない名前は「その他」＋自由な名前', () => {
  const d = L.normDecision({ who: '澪', kind: 'advice', text: 'すき間は0.4' });
  assert.strictEqual(d.who, 'mio'); assert.strictEqual(d.kind, 'advice');
  const o = L.normDecision({ who: 'ここちゃん', text: 'a' }); assert.strictEqual(o.who, 'koko');
  const f = L.normDecision({ who: '田中さん', kind: 'xxx', text: 'b' });
  assert.strictEqual(f.who, 'other'); assert.strictEqual(f.whoName, '田中さん'); assert.strictEqual(f.kind, 'memo');
  assert.strictEqual(L.whoLabel(f.who, f.whoName), '田中さん');
  assert.deepStrictEqual(L.WHO.map((x) => x[1]), ['アキヤ', '葵', '澪', 'ここちゃん', 'クロちゃん', 'きみちゃん', 'その他']);
});

test('5つの必須チェックと自動の状態', () => {
  const n = withDims();
  let e = L.essentials(n);
  assert.deepStrictEqual(e.map((x) => x.id), ['what', 'crit', 'joint', 'open', 'next']);
  assert.ok(e.every((x) => !x.done));
  n.brief.purpose = '箱'; n.brief.criteria.push({ text: 'はまる', how: '' }); n.noJoints = true; n.openNone = true;
  n.next.push(L.normItem({ who: 'aki', text: '印刷' }, 'next'));
  e = L.essentials(n); assert.ok(e.every((x) => x.done));
  assert.strictEqual(L.autoStatus(n), 'talk');
  const p = T.addNextPrint(n, NOW); p.points.push({ id: 'pt1', label: '内のり', dimNo: 1, designMm: 60, measuredMm: null, method: '', cause: '', next: '' });
  assert.strictEqual(L.autoStatus(n), 'wait');
  p.points[0].measuredMm = 59.7; assert.strictEqual(L.autoStatus(n), 'fix');
  p.verdict = 'pass'; assert.strictEqual(L.autoStatus(n), 'done');
  n.status = 'meas'; assert.strictEqual(L.status(n), 'meas');
});

test('つなぎ目のすき間: A − B を、ねらいの幅と比べる', () => {
  const j = L.normJoint({ name: '箱⇔ふた', aMm: 60, bMm: 59.6, gapMin: 0.2, gapMax: 0.6 });
  assert.strictEqual(L.jointGap(j), 0.4); assert.strictEqual(L.gapJudge(j).judge, 'ok');
  assert.strictEqual(L.gapJudge(Object.assign({}, j, { bMm: 59.9 })).judge, 'tight');
  assert.strictEqual(L.gapJudge(Object.assign({}, j, { bMm: 59 })).judge, 'loose');
  assert.strictEqual(L.gapJudge(Object.assign({}, j, { bMm: null })).g, null);
  assert.strictEqual(L.gapJudge(Object.assign({}, j, { gapMin: null, gapMax: null })).text, 'ねらいが未回答');
});

test('取り込み文（JSON・```json の囲み）: 読むだけではノートを変えない', () => {
  const n = withDims();
  const before = JSON.stringify(n);
  const txt = '葵です。\n```json\n' + JSON.stringify({ cocomi3d_import: 1, decisions: [{ who: '葵', kind: 'decide', text: 'ふたは59.5', why: 'きつかった' }], dims: [{ no: 2, value: 59.5 }], next: [{ who: 'アキヤ', text: '第2号を刷る' }], open: ['色'] }) + '\n```';
  const r = L.parseImport(txt, n);
  assert.ok(r.ok, r.error); assert.strictEqual(JSON.stringify(n), before);
  assert.ok(r.changes.some((c) => c.includes('いきさつを足す')) && r.changes.some((c) => c.includes('寸法② を直す')));
  assert.strictEqual(r.warnings.length, 0);
  L.applyImport(n, r.plan, NOW);
  assert.strictEqual(M.findDimByNo(n, 2).value ?? M.findDimByNo(n, 2).dim.value, 59.5);
  assert.ok(n.decisions.some((d) => d.kind === 'fix' && d.text.includes('59.6mm → 59.5mm')));
  assert.ok(n.decisions.some((d) => d.text.includes('取り込み文を取り込んだ')));
  assert.strictEqual(n.next.length, 1); assert.strictEqual(n.next[0].who, 'aki'); assert.strictEqual(n.open[0].text, '色');
});

test('取り込み文（行の形）: [だれ] 種類: 中身 理由: …', () => {
  const n = withDims();
  const r = L.parseImport('[澪] 助言: すき間は0.4mm 理由: PLAの目安\n決めた: ふたは59.6\n次: アキヤ: 第1号を刷る\n未定: 色\nこれは読めない行', n);
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.plan.decisions.length, 2);
  assert.strictEqual(r.plan.decisions[0].who, 'mio'); assert.strictEqual(r.plan.decisions[0].why, 'PLAの目安');
  assert.strictEqual(r.plan.next[0].who, 'aki'); assert.strictEqual(r.plan.open[0].text, '色');
  assert.ok(r.warnings.some((w) => w.includes('読めなかった行が 1 行')));
});

test('取り込み文: 変えちゃダメの寸法・ない寸法・固定した号・壊れたJSON・長すぎ', () => {
  const n = withDims();
  let r = L.parseImport(JSON.stringify({ cocomi3d_import: 1, dims: [{ no: 1, value: 61 }, { no: 9, value: 1 }] }), n);
  assert.ok(r.ok);
  assert.ok(r.warnings.some((w) => w.includes('寸法① は「変えちゃダメ」')));
  assert.ok(r.warnings.some((w) => w.includes('寸法⑨')));
  assert.ok(r.plan.dims[0].fixed);
  T.addNextPrint(n, NOW); T.addNextPrint(n, NOW); // 第1号は固定される
  assert.ok(T.findPrint(n, 1).lockedAt);
  r = L.parseImport(JSON.stringify({ cocomi3d_import: 1, prints: [{ no: 1, material: 'PETG' }, { no: 5 }], decisions: ['メモだけ'] }), n);
  assert.ok(r.ok);
  assert.ok(r.warnings.some((w) => w.includes('第1号は固定')) && r.warnings.some((w) => w.includes('第5号は作れません')));
  assert.strictEqual(r.plan.prints.length, 0);
  L.applyImport(n, r.plan, NOW);
  assert.notStrictEqual(T.findPrint(n, 1).material, 'PETG');
  assert.ok(!L.parseImport('{"cocomi3d_import":1,', n).ok);
  assert.match(L.parseImport('{"cocomi3d_import":1, "x": }', n).error, /JSON/);
  assert.match(L.parseImport('x'.repeat(100001), n).error, /長すぎ/);
  assert.match(L.parseImport('{"a":1}', n).error, /cocomi3d_import/);
  assert.match(L.parseImport('{"cocomi3d_import":2}', n).error, /新しい形/);
  assert.ok(!L.parseImport('', n).ok);
});

test('取り込み文: 試作の次の号を作れて、HTMLっぽい文字はそのまま文字として残る', () => {
  const n = withDims();
  const r = L.parseImport(JSON.stringify({ cocomi3d_import: 1, prints: [{ no: 1, material: 'PLA', points: [{ label: '内のり', dimNo: 1, designMm: 60, measuredMm: 59.8 }] }], parts: [{ name: '<img src=x>' }] }), n);
  assert.ok(r.ok, r.error);
  L.applyImport(n, r.plan, NOW);
  const p = T.findPrint(n, 1);
  assert.strictEqual(p.material, 'PLA'); assert.strictEqual(p.points[0].measuredMm, 59.8);
  assert.strictEqual(n.parts[0].name, '<img src=x>');
});

test('葵に見せるまとめ: 写真の中身・キーは入らず、台帳の要点が入る', () => {
  const n = M.migrateNote(T.sampleBoxCase(NOW).note);
  const md = L.summary(n, { version: 'v0.4.0-stg' });
  assert.ok(md.includes('# 台帳のまとめ: ' + n.name));
  assert.ok(md.includes('5つの必須チェック') && md.includes('箱 ⇔ ふた') && md.includes('ふたの色'));
  assert.ok(!/data:image|base64|token|ghp_/i.test(md));
  assert.ok(md.includes('次にやること') && md.includes('第1号'));
});

test('練習サンプル: 部品・つなぎ目・いきさつ・次にやることが入り、質問の答えは入らない', () => {
  const n = M.migrateNote(T.sampleBoxCase(NOW).note);
  assert.strictEqual(n.parts.length, 2); assert.strictEqual(n.joints.length, 1);
  assert.strictEqual(L.gapJudge(n.joints[0]).judge, 'ok');
  assert.ok(n.decisions.length >= 2 && n.next.length >= 1 && n.open.length >= 1);
  assert.ok(!n.answers || Object.keys(n.answers).length === 0);
  assert.ok(L.essentials(n).every((x) => x.done));
});

test('仕様書 schema 4: 台帳の項目が入り、答えていない古い質問は出ない', () => {
  const n = M.migrateNote(T.sampleBoxCase(NOW).note);
  const { md, json } = S.build(n, { now: NOW });
  assert.strictEqual(json.schema_version, 4);
  for (const k of ['status', 'essentials', 'parts', 'joints', 'decisions', 'next', 'open']) assert.ok(k in json, k);
  assert.ok(md.includes('## 2. どんな物か（台帳から）'));
  assert.ok(!md.includes('ロボットのどのあたり'));
  assert.ok(json.unanswered.some((u) => u.kind === 'open'));
});

test('行の形に「次:」がないときは、今の「次にやること」を消さない', () => {
  const n = withDims(); n.next.push(L.normItem({ who: 'aki', text: '刷る' }, 'next'));
  const r = L.parseImport('決めた: 色は白', n);
  assert.ok(r.ok); assert.strictEqual(r.plan.next, null);
  L.applyImport(n, r.plan, NOW);
  assert.strictEqual(n.next.length, 1);
});
