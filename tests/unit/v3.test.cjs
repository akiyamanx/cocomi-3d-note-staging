// 単体テスト v0.3.0: 合格条件・出どころ/変えてよさ・確かめるブロック・試作記録（第N号）・比べ表・仕様書(schema 3)・古いデータの移行
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const M = require('../../js/model.js');
const T = require('../../js/trial.js');
const S = require('../../js/spec.js');
const Z = require('../../js/zipper.js');
const JSZip = require(path.resolve(__dirname, '../../vendor/jszip.min.js'));

const NOW = '2026-12-06T10:00:00.000Z';
function withDims() {
  const n = M.newNote('テスト', NOW);
  const p = M.newPhoto({ width: 800, height: 600 }); n.photos.push(p);
  const a = M.newDim(n, { x1: 0, y1: 0, x2: 100, y2: 0 }); a.value = 60; a.kind = 'inner'; p.dims.push(a);
  const b = M.newDim(n, { x1: 0, y1: 10, x2: 100, y2: 10 }); b.value = 59.6; b.kind = 'outer'; p.dims.push(b);
  return n;
}

test('新しい寸法は、出どころも変えてよさも未回答から始まる（おまかせにならない）', () => {
  const n = withDims();
  const d = n.photos[0].dims[0];
  assert.strictEqual(d.source, ''); assert.strictEqual(d.flex, '');
  assert.strictEqual(M.dimPriority(d), 'pending');
  const j = S.buildJson(n, { now: NOW });
  assert.deepStrictEqual(j.pending, [1, 2]); assert.deepStrictEqual(j.must_keep, []); assert.deepStrictEqual(j.ai_free, []);
  assert.strictEqual(j.dimensions[0].priority, 'pending'); assert.strictEqual(j.dimensions[0].flex_label, '未回答'); assert.strictEqual(j.dimensions[0].source_label, '未回答');
  assert.ok(j.unanswered.some((u) => u.kind === 'dim_flex' && u.no === 1) && j.unanswered.some((u) => u.kind === 'dim_source' && u.no === 2));
});

test('仕様書とAIへのお願い: 未回答は「おまかせ」ではなく「未回答」。勝手に決めない指示が入る', () => {
  const n = withDims();
  const { md, json } = S.build(n, { now: NOW });
  assert.ok(!md.includes('おまかせ）'), '「おまかせ」と書かない');
  assert.match(md, /### 3-3\. まだ測ってない・変えてよいか未回答/);
  assert.match(md, /\| ① \| 60mm \| 内側 \| 未回答 \| 未回答 \|/);
  assert.match(md, /（変えてよいか 未回答。変えず、質問で返してください）/);
  assert.match(md, /合格条件 → 未回答（まだ書かれていません/);
  // v0.4.0: 長い質問の流れはやめた。答えていない質問（ロボットのどこ？など）は出さない
  assert.ok(!/ロボットのどのあたり/.test(md), '答えていない質問は仕様書に出さない');
  assert.ok(json.requests.some((r) => /「未回答」「まだ測ってない」.*勝手に決めたり補ったりしないでください/.test(r)));
  assert.ok(!/AIに任せる点/.test(md));
});

test('出どころ4種・変えてよさ3種のラベル。「まだ測ってない」は pending で、変えちゃダメ/任せるには入らない', () => {
  assert.deepStrictEqual(M.SOURCES.map((x) => x[1]), ['実測', 'メーカー資料', '仮定', '計算']);
  assert.deepStrictEqual(M.FLEXES.map((x) => x[1]), ['変えちゃダメ', '相談すれば変えてOK', 'まだ測ってない']);
  const n = withDims();
  const [a, b] = n.photos[0].dims;
  a.flex = 'fixed'; a.source = 'measured'; b.flex = 'unmeasured'; b.source = 'assumed';
  const j = S.buildJson(n, { now: NOW });
  assert.deepStrictEqual(j.must_keep, [1]); assert.deepStrictEqual(j.pending, [2]); assert.deepStrictEqual(j.ai_free, []);
  assert.ok(j.cautions.some((c) => c.id === 'unmeasured'));
  b.flex = 'fixed';
  assert.ok(S.cautions(n).some((c) => c.id === 'src_shaky'), '仮定の数字を「変えちゃダメ」にしたら注意');
});

test('古い寸法（schema 1/2）: 測った道具→出どころ、必ず守る/任せる→変えてよさ に対応づける。元の値は消さない', () => {
  const old = { id: 'n_old', schema: 'cocomi3d-note', schema_version: 2, name: '旧', photos: [{ id: 'p1', label: 'front', mime: 'image/jpeg', width: 10, height: 10, dims: [
    { id: 'd1', no: 1, x1: 0, y1: 0, x2: 5, y2: 0, value: 20, kind: 'outer', priority: 'must', tool: 'datasheet', memo: 'm', reason: 'mate', spread: null },
    { id: 'd2', no: 2, x1: 0, y1: 0, x2: 5, y2: 0, value: 8, kind: 'hole', priority: 'ai', tool: 'guess', memo: '', reason: '', spread: 0.1 },
    { id: 'd3', no: 3, x1: 0, y1: 0, x2: 5, y2: 0, value: 8, kind: 'hole', priority: 'must', tool: 'other', memo: '', reason: '', spread: null }] }],
  answers: {}, prints: [], revisions: [] };
  const m = M.migrateNote(JSON.parse(JSON.stringify(old)));
  const d = m.photos[0].dims;
  assert.deepStrictEqual([d[0].source, d[0].flex, d[1].source, d[1].flex, d[2].source, d[2].flex], ['maker', 'fixed', 'assumed', 'ask', '', 'fixed']);
  assert.strictEqual(d[0].value, 20); assert.strictEqual(d[0].memo, 'm'); assert.strictEqual(d[0].reason, 'mate'); assert.strictEqual(d[0].priority, 'must');
  assert.strictEqual(m.schema_version, 4);
  assert.deepStrictEqual(m.brief, { purpose: '', usage: '', criteria: [] }); assert.deepStrictEqual(m.checks, {});
  const n = M.normalizeNote(old); // バックアップ読み込みも同じ
  assert.deepStrictEqual(n.photos[0].dims.map((x) => [x.source, x.flex]), [['maker', 'fixed'], ['assumed', 'ask'], ['', 'fixed']]);
  // spec は古い形（flex なし）をそのまま渡しても、必ず守る/任せるで動く
  const j = S.buildJson(JSON.parse(JSON.stringify(old)), { now: NOW });
  assert.deepStrictEqual(j.must_keep, [1, 3]); assert.deepStrictEqual(j.ai_free, [2]);
});

test('移行は二度かけても同じ（冪等）。新しい版のノート・変なIDは断る', () => {
  const n = withDims(); n.photos[0].dims[0].flex = 'ask'; n.photos[0].dims[0].source = 'calc';
  const once = JSON.parse(JSON.stringify(M.migrateNote(JSON.parse(JSON.stringify(n)))));
  const twice = JSON.parse(JSON.stringify(M.migrateNote(JSON.parse(JSON.stringify(once)))));
  assert.deepStrictEqual(twice, once);
  assert.strictEqual(once.photos[0].dims[0].flex, 'ask');
  assert.throws(() => M.normalizeNote({ id: 'a', schema_version: 5 }));
  assert.throws(() => M.normalizeNote({ id: '../x', schema_version: 3 }));
});

test('合格条件: 文字数を制限して受け取る。空かどうかを判定できる', () => {
  const n = M.newNote('x');
  assert.ok(M.briefIsEmpty(n.brief));
  const raw = JSON.parse(JSON.stringify(n));
  raw.brief = { purpose: 'a'.repeat(900), usage: 'u', criteria: new Array(30).fill({ id: '<bad id>', text: 't'.repeat(500), how: 'h' }) };
  const c = M.normalizeNote(raw);
  assert.strictEqual(c.brief.purpose.length, 500); assert.strictEqual(c.brief.criteria.length, 20); assert.strictEqual(c.brief.criteria[0].text.length, 200);
  assert.ok(/^[\w-]+$/.test(c.brief.criteria[0].id));
  assert.ok(!M.briefIsEmpty(c.brief));
  assert.strictEqual(M.criteriaSig({ criteria: [{ text: '押すとはまる', how: '手で' }, { text: '', how: '' }] }), '押すとはまる〔手で〕');
});

test('確かめるブロック: 決まった3種だけ。状態は ok/ng/未確認。ぶつかり確認≠強さの注意が仕様書に入る', () => {
  const n = M.newNote('x');
  assert.deepStrictEqual(M.CHECK_DEFS.map((d) => d.id), ['assembly', 'motion', 'load']);
  n.checks.motion = M.newCheck('motion');
  n.checks.motion.items.range.text = '0〜90°'; n.checks.motion.items.mid.st = 'ng'; n.checks.motion.items.full.st = 'ok';
  n.checks.load = M.newCheck('load'); n.checks.load.items.dir.text = '上に引っぱる';
  const c = M.normalizeNote(Object.assign(JSON.parse(JSON.stringify(n)), { checks: Object.assign({}, n.checks, { evil: { items: {} } }) }));
  assert.deepStrictEqual(Object.keys(c.checks).sort(), ['load', 'motion']);
  c.checks.motion.items.mid.st = 'zzz';
  assert.strictEqual(M.normalizeChecks(c.checks).motion.items.mid.st, '');
  const { json, md } = S.build(n, { now: NOW });
  assert.strictEqual(json.checks.length, 2);
  const mo = json.checks.find((x) => x.id === 'motion');
  assert.strictEqual(mo.items.find((i) => i.id === 'mid').state, 'ng'); assert.strictEqual(mo.items.find((i) => i.id === 'full').state_label, '大丈夫だった');
  assert.strictEqual(mo.items.find((i) => i.id === 'range').text, '0〜90°');
  assert.match(mo.notice, /強さの確認ではありません/);
  const ld = json.checks.find((x) => x.id === 'load');
  assert.match(ld.notice, /計算だけでは、安全や長持ちは証明できません/); assert.ok('calc_link' in ld);
  assert.match(md, /### 動くところのチェック/); assert.match(md, /途中の角度（真ん中あたり）でも、ぶつからない？ → だめだった/);
  assert.match(md, /お試し計算とのつながり/);
  assert.match(md, /## 8\. 計算の結果[^\n]*\n> 計算だけでは、安全や長持ちは証明できません/);
});

test('出力前チェックリスト（正面・横・背面・断面）は必ず入り、ブロックに応じて増える', () => {
  const n = M.newNote('x');
  const base = S.buildJson(n, { now: NOW }).designer_checklist;
  assert.ok(base.some((s) => /正面図・横から見た図・背面図・断面図/.test(s) && /書き出す前/.test(s)));
  assert.ok(!base.some((s) => /ぶつからないこと/.test(s)));
  n.checks.assembly = M.newCheck('assembly'); n.checks.load = M.newCheck('load');
  const more = S.buildJson(n, { now: NOW }).designer_checklist;
  assert.ok(more.some((s) => /ぶつからないこと.*強さの確認ではありません/.test(s)));
  assert.ok(more.some((s) => /強さを確かめた.*計算だけで「安全」とは言わない/.test(s)));
  assert.match(S.build(n, { now: NOW }).md, /### 印刷データを書き出す前のチェックリスト（葵 工事設計部長）\n- \[ \] /);
});

test('試作記録: 第1号・第2号。次の号を作ると前の号は固定され、測った値は消えない', () => {
  const n = withDims(); n.photos[0].dims.forEach((d) => { d.flex = 'fixed'; d.source = 'measured'; });
  n.brief.criteria = [{ id: 'c1', text: 'ふたがはまる', how: '手で' }];
  const p1 = T.addNextPrint(n, NOW);
  assert.strictEqual(p1.no, 1); assert.strictEqual(p1.points.length, 2);
  assert.deepStrictEqual(p1.points.map((x) => [x.dimNo, x.designMm]), [[1, 60], [2, 59.6]]);
  assert.strictEqual(p1.lockedAt, '');
  p1.material = 'PLA'; p1.points[0].measuredMm = 59.7; p1.points[0].cause = 'print'; p1.criteriaSig = M.criteriaSig(n.brief);
  const p2 = T.addNextPrint(n, '2026-12-06T11:00:00.000Z');
  assert.strictEqual(p2.no, 2); assert.strictEqual(n.prints.length, 2);
  assert.strictEqual(p1.lockedAt, '2026-12-06T11:00:00.000Z'); assert.strictEqual(p2.lockedAt, '');
  assert.strictEqual(p1.points[0].measuredMm, 59.7); assert.strictEqual(p1.material, 'PLA');
  assert.strictEqual(p2.material, 'PLA'); assert.strictEqual(p2.points[0].measuredMm, null); assert.strictEqual(p2.points[0].cause, '');
  assert.strictEqual(p2.points[0].designMm, 60);
  assert.notStrictEqual(p2.points[0].id, p1.points[0].id);
  // 固定した号を直すと記録が残る。固定前の号は記録しない
  assert.strictEqual(T.logEdit(p2, '直した'), false); assert.strictEqual(p2.edits.length, 0);
  assert.strictEqual(T.logEdit(p1, '材料を直した', '2026-12-06T12:00:00.000Z'), true); assert.strictEqual(p1.edits[0].what, '材料を直した');
  assert.strictEqual(T.nextNo(n), 3);
});

test('差は 測った値 − 設計の値（自動）。片方が空なら出さない', () => {
  assert.strictEqual(T.diffMm({ designMm: 60, measuredMm: 59.7 }), -0.3);
  assert.strictEqual(T.diffMm({ designMm: 59.6, measuredMm: 60.1 }), 0.5);
  assert.strictEqual(T.diffMm({ designMm: 0.1, measuredMm: 0.3 }), 0.2);   // 浮動小数の誤差を出さない
  assert.strictEqual(T.diffMm({ designMm: 60, measuredMm: null }), null);
  assert.strictEqual(T.fmtDiff(-0.3), '−0.3mm'); assert.strictEqual(T.fmtDiff(0.12), '+0.12mm'); assert.strictEqual(T.fmtDiff(0), '±0mm'); assert.strictEqual(T.fmtDiff(null), '—');
});

test('原因は「刷ったらずれた」と「設計のすき間が足りなかった」を分けられる', () => {
  const labels = M.CAUSES.map((c) => c[1]).join('|');
  assert.match(labels, /刷ったら寸法がずれた（印刷のくせ）/); assert.match(labels, /設計のすき間が足りなかった/);
  assert.deepStrictEqual(M.CAUSES.map((c) => c[0]), ['', 'print', 'design', 'both', 'unknown']);
  assert.strictEqual(M.normalizePoint({ cause: 'weird' }).cause, '');
});

test('変えた条件を数える。3か所以上なら「少しずつ」のヒント', () => {
  const n = withDims();
  const p1 = T.addNextPrint(n, NOW); p1.material = 'PLA'; p1.orientation = '平ら'; p1.settings = '標準';
  const p2 = T.addNextPrint(n, NOW);
  assert.deepStrictEqual(T.changedConditions(p1, p2), []); assert.strictEqual(T.fewChangesHint(p1, p2), '');
  p2.material = 'PETG';
  assert.deepStrictEqual(T.changedConditions(p1, p2), ['材料']); assert.match(T.fewChangesHint(p1, p2), /変えた所: 材料/);
  p2.orientation = '立てる'; p2.points[0].designMm = 60.2;
  assert.strictEqual(T.changedConditions(p1, p2).length, 3);
  assert.match(T.fewChangesHint(p1, p2), /3 か所.*1〜2か所ずつ/);
});

test('比べ表: 同じ場所を並べ、差の動きを出す。測り方・合格条件が違えば警告', () => {
  const n = withDims();
  n.brief.criteria = [{ id: 'c1', text: 'はまる', how: '' }];
  const p1 = T.addNextPrint(n, NOW); p1.criteriaSig = M.criteriaSig(n.brief);
  p1.points[0].measuredMm = 59.7; p1.points[1].measuredMm = 59.5;
  const p2 = T.addNextPrint(n, NOW); p2.criteriaSig = M.criteriaSig(n.brief);
  p2.points[0].measuredMm = 60.1; p2.points[1].measuredMm = 59.5; p2.points[1].method = 'ruler';
  let c = T.compare(n, 1, 2);
  assert.strictEqual(c.rows.length, 2);
  assert.deepStrictEqual([c.rows[0].diffA, c.rows[0].diffB, c.rows[0].moved], [-0.3, 0.1, 0.4]);
  assert.strictEqual(c.rows[1].methodSame, false);
  assert.ok(c.warnings.some((w) => /測り方が違います/.test(w)));
  assert.ok(!c.warnings.some((w) => /合格条件/.test(w)));
  p2.criteriaSig = '別の基準';
  c = T.compare(n, 1, 2);
  assert.ok(c.warnings.some((w) => /合格条件が、1号と2号で変わっています/.test(w)));
  assert.deepStrictEqual(T.compare(n, 1, 9).rows, []);
  // 号にしかない場所も落とさない
  p2.points.push(T.emptyPoint({ label: '新しい場所', designMm: 5 }));
  assert.strictEqual(T.compare(n, 1, 2).rows.length, 3);
});

test('試作記録の保存形: 文字数・個数の制限、変な値は直す。昔の形（日付・メモだけ）も第N号になる', () => {
  const n = M.newNote('x');
  const raw = JSON.parse(JSON.stringify(n));
  raw.prints = [
    { id: 'old1', date: '2026-11-21', material: 'PLA', memo: '昔のメモ', evil: '<script>' },
    { id: '../bad', no: 5, material: 'm'.repeat(300), verdict: 'zzz', points: new Array(60).fill({ label: 'l'.repeat(200), designMm: -3, measuredMm: '59.7', method: 'laser', cause: 'x' }),
      feel: { tight: 'zzz', wobble: 'big', snag: 's'.repeat(500) }, photos: [{ id: 'ph_1', mime: 'text/html', caption: 'c' }, { id: '<bad>' }], edits: new Array(80).fill({ at: 'x', what: 'w' }) }
  ];
  const c = M.normalizeNote(raw);
  assert.strictEqual(c.prints.length, 2);
  assert.deepStrictEqual(c.prints.map((p) => p.no), [1, 5]);
  assert.strictEqual(c.prints[0].material, 'PLA'); assert.strictEqual(c.prints[0].feel.memo, '昔のメモ'); assert.ok(!('evil' in c.prints[0]));
  const p = c.prints[1];
  assert.ok(/^[\w-]+$/.test(p.id)); assert.strictEqual(p.material.length, 80); assert.strictEqual(p.verdict, '');
  assert.strictEqual(p.points.length, 40); assert.strictEqual(p.points[0].label.length, 80); assert.strictEqual(p.points[0].designMm, null); assert.strictEqual(p.points[0].measuredMm, 59.7);
  assert.strictEqual(p.points[0].method, ''); assert.strictEqual(p.points[0].cause, '');
  assert.strictEqual(p.feel.tight, ''); assert.strictEqual(p.feel.wobble, 'big'); assert.strictEqual(p.feel.snag.length, 200);
  assert.strictEqual(p.photos.length, 1); assert.strictEqual(p.photos[0].mime, 'image/jpeg');
  assert.strictEqual(p.edits.length, 50);
  // 号の重なりは消さずにずらす
  raw.prints = [{ no: 2, material: 'a' }, { no: 2, material: 'b' }];
  const d = M.normalizeNote(raw);
  assert.deepStrictEqual(d.prints.map((x) => [x.no, x.material]), [[2, 'a'], [3, 'b']]);
});

test('仕様書 schema 3: trials / comparison / brief / 前の項目も残る', () => {
  const n = withDims(); n.photos[0].dims.forEach((d) => { d.flex = 'fixed'; d.source = 'measured'; d.tool = 'caliper'; });
  n.brief = M.normalizeBrief({ purpose: 'ふた付きの箱', usage: '机の上', criteria: [{ text: 'はまる', how: '手で' }] });
  const p1 = T.addNextPrint(n, NOW);
  p1.material = 'PLA'; p1.changes = '最初の号'; p1.feel = { tight: 'tight', wobble: 'none', snag: '右のかど', warp: 'some', memo: 'きつい' };
  p1.points[0].measuredMm = 59.7; p1.points[0].cause = 'print'; p1.points[0].next = '外のりを小さく'; p1.points[0].method = 'caliper';
  p1.photos = [{ id: 'ph_a', mime: 'image/jpeg', width: 10, height: 10, caption: '刷ったところ', addedAt: NOW }];
  const p2 = T.addNextPrint(n, NOW); p2.points[0].measuredMm = 60.1; p2.points[0].method = 'caliper';
  const { json, md, trialFiles } = S.build(n, { now: NOW, version: 't' });
  assert.strictEqual(json.schema_version, 4);
  ['answers', 'dimensions', 'must_keep', 'ai_free', 'print', 'cautions', 'calculations', 'materials_reference', 'references', 'requests', 'ai_items', 'photos', 'future'].forEach((k) => assert.ok(k in json, k));
  ['source', 'flex', 'priority', 'priority_label', 'tool', 'reason', 'spread_mm', 'photo', 'line_px', 'line_rel'].forEach((k) => assert.ok(k in json.dimensions[0], k));
  assert.ok(json.brief.answered); assert.strictEqual(json.brief.criteria[0].how_to_check, '手で');
  assert.strictEqual(json.trials.length, 2); assert.strictEqual(json.trials[0].label, '第1号'); assert.ok(json.trials[0].locked_at);
  assert.strictEqual(json.trials[0].points[0].diff_mm, -0.3); assert.strictEqual(json.trials[0].points[0].cause_label, '刷ったら寸法がずれた（印刷のくせ）');
  assert.strictEqual(json.trials[0].feel.tightness_label, 'きつい'); assert.strictEqual(json.trials[0].photos[0].file, 'prints/01go_photo01.jpg');
  assert.deepStrictEqual(json.trials[1].changed_from_previous, []);
  assert.strictEqual(json.comparison.from, 1); assert.strictEqual(json.comparison.to, 2); assert.strictEqual(json.comparison.rows[0].diff_moved_mm, 0.4);
  assert.strictEqual(trialFiles.length, 1); assert.strictEqual(trialFiles[0].file, 'prints/01go_photo01.jpg');
  assert.match(md, /## 9\. 試作の記録と比べ表/); assert.match(md, /### 第1号（固定済み）/); assert.match(md, /\| 箱の内のり|\| ① 内側/);
  assert.match(md, /差（実測−設計）/); assert.match(md, /### 比べ表（第1号 → 第2号）/);
  assert.match(md, /手ざわり: きつさ きつい \/ ガタ なし \/ 引っかかる所 右のかど \/ 反り 少しある/);
  assert.match(md, /prints\/01go_photo01\.jpg（刷ったところ）/);
  // 試作がまだ無いとき
  assert.match(S.build(withDims(), { now: NOW }).md, /（まだ試作していません）/);
  assert.strictEqual(S.buildJson(withDims(), { now: NOW }).comparison, null);
});

test('ZIP: 試作の写真は prints/ に号ごと。「第N号まで」だけのZIPもできる。元のノートは変わらない', async () => {
  const n = withDims();
  const p1 = T.addNextPrint(n, NOW); p1.photos = [{ id: 'ph_1', mime: 'image/jpeg', width: 1, height: 1, caption: '', addedAt: NOW }, { id: 'ph_2', mime: 'image/png', width: 1, height: 1, caption: '', addedAt: NOW }];
  const p2 = T.addNextPrint(n, NOW); p2.photos = [{ id: 'ph_3', mime: 'image/jpeg', width: 1, height: 1, caption: '', addedAt: NOW }];
  const files = { ph_1: { original: new Uint8Array([1]) }, ph_2: { original: new Uint8Array([2]) }, ph_3: { original: new Uint8Array([3]) } };
  files[n.photos[0].id] = { original: new Uint8Array([9]), annotated: new Uint8Array([8]) };
  const all = Z.buildSpecZip(JSZip, n, files, { version: 't', now: NOW });
  assert.strictEqual(all.name, 'COCOMI3D_テスト_20261206-1900.zip');
  let names = Object.keys((await JSZip.loadAsync(await all.zip.generateAsync({ type: 'nodebuffer' }))).files).filter((k) => !k.endsWith('/')).sort();
  assert.deepStrictEqual(names.filter((k) => k.startsWith('prints/')), ['prints/01go_photo01.jpg', 'prints/01go_photo02.png', 'prints/02go_photo01.jpg']);
  const one = Z.buildSpecZip(JSZip, n, files, { version: 't', now: NOW, printNo: 1 });
  assert.strictEqual(one.name, 'COCOMI3D_テスト_第1号_20261206-1900.zip');
  const z1 = await JSZip.loadAsync(await one.zip.generateAsync({ type: 'nodebuffer' }));
  names = Object.keys(z1.files).filter((k) => !k.endsWith('/')).sort();
  assert.deepStrictEqual(names.filter((k) => k.startsWith('prints/')), ['prints/01go_photo01.jpg', 'prints/01go_photo02.png']);
  const j = JSON.parse(await z1.file('spec.json').async('string'));
  assert.strictEqual(j.trials.length, 1); assert.strictEqual(j.comparison, null);
  assert.strictEqual(n.prints.length, 2, '元のノートの記録は減らない');
});

test('サンプル「ふたがはまる小物ケース」: 合格条件・寸法2つ（出どころと変えてよさ付き）・第1号の下書き。安全な練習', () => {
  const r = T.sampleBoxCase(NOW);
  const n = r.note;
  assert.strictEqual(n.name, 'ふたがはまる小物ケース（練習）');
  assert.strictEqual(n.brief.criteria.length, 3); assert.ok(n.brief.criteria.every((c) => c.text && c.how));
  const dims = M.allDims(n).map((x) => x.dim);
  assert.deepStrictEqual(dims.map((d) => [d.no, d.value, d.source, d.flex]), [[1, 60, 'assumed', 'fixed'], [2, 59.6, 'calc', 'ask']]);
  assert.strictEqual(n.prints.length, 1); assert.strictEqual(n.prints[0].points.length, 2);
  assert.ok(n.prints[0].points.every((p) => p.measuredMm === null && p.designMm !== null));
  assert.deepStrictEqual(M.normalizeNote(JSON.parse(JSON.stringify(n))).prints[0].points.map((p) => p.designMm), [60, 59.6]);
  assert.ok(n.checks.assembly); assert.ok(!n.checks.load, '力のブロックは入れない（安全な題材）');
  // 片側のすき間が、合格条件の 0.1〜0.3mm に入る設計値
  assert.ok((60 - 59.6) / 2 >= 0.1 && (60 - 59.6) / 2 <= 0.3);
  assert.strictEqual(r.photo.dims.length, 2); assert.strictEqual(r.sketch.lines.length, 2);
  const j = S.buildJson(n, { now: NOW });
  assert.deepStrictEqual(j.must_keep, [1]); assert.deepStrictEqual(j.ai_free, [2]); assert.deepStrictEqual(j.pending, []);
});

test('画面の文字: 似た響きの専門用語を避ける（干渉・検証・確認の言い換え）', () => {
  const ui = JSON.stringify(M.CHECK_DEFS);
  assert.ok(!/干渉|検証/.test(ui), '画面の文に「干渉」「検証」を使わない（ぶつかる・確かめる）');
  assert.ok(M.CHECK_DEFS.every((d) => /チェック$/.test(d.title)));
});
