// 単体テスト: 計算（お試し）の数値・入力チェック・保存の形・古いデータの読み込み・仕様書への反映
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../../js/calc.js');
const M = require('../../js/model.js');
const S = require('../../js/spec.js');

const near = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) <= eps, a + ' ≒ ' + b);
const BEND = { materialId: 'pla_basic', orient: 'weak', load: 'static', F: '5', L: '40', b: '8', h: '6', kt: '3' };

test('曲げ(例): F=5N L=40 幅8 厚6 PLA・Z方向 Kt=3 → 手計算と一致', () => {
  // 手計算: σ=6·5·40/(8·36)=4.1667 / ×3=12.5 / 許容=59÷3=19.667 / δ=4·5·64000/(2370·8·216)=0.3126 / 安全率=59÷12.5=4.72
  const r = C.bend(BEND, {});
  assert.ok(r.ok);
  near(r.sigma_nom_MPa, 4.17); near(r.sigma_peak_MPa, 12.5); near(r.allowable_MPa, 19.67);
  near(r.deflection_mm, 0.31); near(r.safety_actual, 4.72);
  assert.strictEqual(r.sf_required, 3);
  assert.strictEqual(r.judge, 'ok');
  assert.match(r.disclaimer, /目安の数字です。試し刷りで確かめてね/);
});

test('曲げ: 向き(XY)なら強さ76・弾性率2750を使う。ぶつかる設定は安全率5', () => {
  const r = C.bend(Object.assign({}, BEND, { orient: 'along' }), {});
  assert.strictEqual(r.material.strength_MPa, 76); assert.strictEqual(r.material.modulus_MPa, 2750);
  near(r.deflection_mm, 4 * 5 * 64000 / (2750 * 8 * 216)); // 0.27
  const imp = C.bend(Object.assign({}, BEND, { load: 'impact' }), {});
  assert.strictEqual(imp.sf_required, 5);
  assert.strictEqual(imp.judge, 'tight'); // 4.72倍 < 5倍 だが 1倍以上
});

test('曲げ: 判定の3段階と、安全率を画面で変えたとき', () => {
  assert.strictEqual(C.bend(BEND, {}).judge, 'ok');
  assert.strictEqual(C.bend(BEND, { sfStatic: 6 }).judge, 'tight');
  assert.strictEqual(C.bend(Object.assign({}, BEND, { F: '30' }), {}).judge, 'ng'); // 75MPa > 59MPa
  assert.strictEqual(C.bend(BEND, { sfStatic: '0.2' }).sf_required, 3); // 範囲外の設定は初期値に戻る
});

test('曲げ: 材料ごとの強さ（PETG HF / ABS）とKt', () => {
  assert.strictEqual(C.bend(Object.assign({}, BEND, { materialId: 'petg_hf' }), {}).material.strength_MPa, 48);
  assert.strictEqual(C.bend(Object.assign({}, BEND, { materialId: 'abs' }), {}).material.strength_MPa, 39);
  near(C.bend(Object.assign({}, BEND, { kt: '1' }), {}).sigma_peak_MPa, 4.17);
});

test('曲げ: 自分の材料・入力の不足と変な値', () => {
  const custom = Object.assign({}, BEND, { materialId: 'custom', custom: { strengthWeak: '30', strengthAlong: '40', modWeak: '1000', modAlong: '1200' } });
  const r = C.bend(custom, {});
  assert.ok(r.ok); assert.strictEqual(r.material.strength_MPa, 30); assert.strictEqual(r.material.custom, true);
  assert.ok(!C.bend(Object.assign({}, custom, { custom: { strengthWeak: '', strengthAlong: '', modWeak: '', modAlong: '' } }), {}).ok);
  assert.ok(!C.bend({}, {}).ok);
  const e1 = C.bend(Object.assign({}, BEND, { F: '' }), {});
  assert.ok(!e1.ok); assert.match(e1.errors.join(), /まだ入っていません: 力/);
  for (const bad of ['abc', '-5', '0', '1e3', '５.5x']) {
    const r2 = C.bend(Object.assign({}, BEND, { L: bad }), {});
    assert.ok(!r2.ok, bad);
  }
  assert.ok(C.bend(Object.assign({}, BEND, { L: '４０', F: '5,0' }), {}).ok); // 全角・カンマ小数OK
  assert.ok(!C.bend(Object.assign({}, BEND, { kt: '0.5' }), {}).ok); // Ktは1以上
});

test('曲げ: 短くて太い・大きくたわむ形には「当たりにくい」と出す', () => {
  const r = C.bend(Object.assign({}, BEND, { L: '10', h: '6' }), {});
  assert.ok(r.warnings.some((w) => /4倍より短い/.test(w)));
  const r2 = C.bend(Object.assign({}, BEND, { F: '20', L: '100', b: '4', h: '4' }), {});
  assert.ok(r2.warnings.some((w) => /たわみが大きい/.test(w)));
});

test('サーボ: STS3215 30kg·cm=2.94N·m / 19.5kg·cm=1.91N·m。140Nを超える腕の長さ', () => {
  const a = C.servo({ modelId: 'sts3215_12', mass_g: '300', arm_mm: '150' }, {});
  near(a.servo.stall_Nm, 2.942, 0.001); near(a.need_Nm, 0.441, 0.001); near(a.usage_pct, 15, 0.05);
  assert.strictEqual(a.judge, 'ok'); assert.strictEqual(a.max_mass_g_at_limit, 1000); // 50%まで: 2.942×0.5÷(9.80665×0.15)
  // 2.942N·m ÷ 140N = 21.0mm（これ以下だと140N超）
  assert.strictEqual(C.servo({ modelId: 'sts3215_12', mass_g: '10', arm_mm: '20' }, {}).pinch_over, true);
  assert.strictEqual(C.servo({ modelId: 'sts3215_12', mass_g: '10', arm_mm: '22' }, {}).pinch_over, false);
  near(C.servo({ modelId: 'sts3215_74', mass_g: '10', arm_mm: '14' }, {}).tip_force_N, 1.912 / 0.014, 0.2); // 約136.6N
  assert.strictEqual(C.servo({ modelId: 'sts3215_74', mass_g: '10', arm_mm: '13' }, {}).pinch_over, true);
});

test('サーボ: 使用率の判定・目安の割合を変える・別のサーボ', () => {
  // 500g × 300mm = 1.4710N·m → 30kg·cm(2.942)の50.0%ちょうど → ok、700gなら70% → tight、1500gなら150% → ng
  assert.strictEqual(C.servo({ modelId: 'sts3215_12', mass_g: '500', arm_mm: '300' }, {}).judge, 'ok');
  assert.strictEqual(C.servo({ modelId: 'sts3215_12', mass_g: '700', arm_mm: '300' }, {}).judge, 'tight');
  assert.strictEqual(C.servo({ modelId: 'sts3215_12', mass_g: '1500', arm_mm: '300' }, {}).judge, 'ng');
  assert.strictEqual(C.servo({ modelId: 'sts3215_12', mass_g: '700', arm_mm: '300' }, { servoLimitPct: 80 }).judge, 'ok');
  assert.strictEqual(C.servo({ modelId: 'sts3215_12', mass_g: '300', arm_mm: '100' }, { pinchN: 10 }).pinch_over, true); // 29.4N > 10N
  const c = C.servo({ modelId: 'custom', customKgcm: '10', mass_g: '100', arm_mm: '50' }, {});
  near(c.servo.stall_Nm, 0.98, 0.005); assert.ok(c.ok);
  assert.ok(!C.servo({ modelId: 'custom', mass_g: '100', arm_mm: '50' }, {}).ok);
  assert.ok(!C.servo({ modelId: 'sts3215_12', mass_g: 'x', arm_mm: '50' }, {}).ok);
});

test('重心: 2つの部品の重さ加重平均と、足の裏・倒れる角度・押される速さ', () => {
  const parts = [{ name: 'あし', mass_g: '500', x: '10', y: '0', z: '300' }, { name: 'どう', mass_g: '1500', x: '-10', y: '0', z: '500' }];
  // 合計2000g / x=(5000-15000)/2000=-5 / z=(150000+750000)/2000=450
  const r = C.cog(parts, { len_mm: '120', wid_mm: '80' }, '0.2');
  assert.strictEqual(r.total_mass_g, 2000);
  assert.deepStrictEqual(r.cog_mm, { x: -5, y: 0, z: 450 });
  assert.strictEqual(r.inside, true);
  assert.deepStrictEqual(r.margin_mm, { front: 65, back: 55, left: 40, right: 40 });
  near(r.omega0, 4.67); // √(9.80665/0.45)
  near(r.tilt_deg.front, 8.2, 0.05); near(r.tilt_deg.back, 7.0, 0.05); near(r.tilt_deg.left, 5.1, 0.05);
  near(r.max_push_m_s.front, 0.30, 0.006); near(r.max_push_m_s.left, 0.19, 0.006);
  near(r.push.capture_offset_mm, 42.8, 0.1); // 0.2m/s ÷ 4.67
  assert.strictEqual(r.push.ok, false); // 42.8mm > 左右の余り40mm
  assert.strictEqual(r.judge, 'tight');
  assert.strictEqual(C.cog(parts, { len_mm: '120', wid_mm: '80' }, '0.1').judge, 'ok');
});

test('重心(例): z=450mm・足の半分の長さ60mm → 傾き7.6°・キャプチャーポイント4.3cm', () => {
  const r = C.cog([{ mass_g: '1000', x: '0', y: '0', z: '450' }], { len_mm: '120', wid_mm: '120' }, '0.2');
  near(r.tilt_deg.front, 7.6, 0.05); near(r.push.capture_offset_mm, 42.8, 0.1); assert.strictEqual(r.judge, 'ok');
});

test('重心: 足の外なら倒れる・入力が途中の行は除く・足の大きさが無ければ重心だけ', () => {
  const out = C.cog([{ mass_g: '1000', x: '70', y: '0', z: '400' }], { len_mm: '120', wid_mm: '80' }, '');
  assert.strictEqual(out.inside, false); assert.strictEqual(out.judge, 'ng'); assert.strictEqual(out.tilt_deg.front, 0);
  const half = C.cog([{ mass_g: '100', x: '1', y: '1', z: '10' }, { mass_g: '', x: '', y: '', z: '' }, { mass_g: '50', x: '2' }], null, '');
  assert.ok(half.ok); assert.strictEqual(half.count, 1); assert.strictEqual(half.skipped, 1); assert.strictEqual(half.foot, null);
  assert.ok(!C.cog([], null).ok);
  assert.ok(!C.cog([{ mass_g: '-3', x: '0', y: '0', z: '1' }], null).ok);
  assert.ok(C.cog([{ mass_g: '10', x: '0', y: '0', z: '-5' }], null).warnings.some((w) => /0以下/.test(w)));
});

test('保存の形: 変な値・長すぎる文字・古いノート（calcなし・schema 1）', () => {
  const dirty = C.sanitizeCalc({ settings: { sfStatic: '4', evil: '<x>' }, bend: { materialId: 'zzz', orient: 'q', F: 'x'.repeat(100) }, cog: { parts: new Array(100).fill({ name: 'a'.repeat(200) }) } });
  assert.strictEqual(dirty.bend.materialId, 'pla_basic'); assert.strictEqual(dirty.bend.orient, 'weak');
  assert.strictEqual(dirty.bend.F.length, 20); assert.ok(!('evil' in dirty.settings)); assert.strictEqual(dirty.cog.parts.length, 60);
  assert.strictEqual(dirty.cog.parts[0].name.length, 60);
  assert.deepStrictEqual(C.sanitizeCalc(null), C.defaultCalc());
  const old = { id: 'note_old', schema: 'cocomi3d-note', schema_version: 1, name: '古い', createdAt: 'x', updatedAt: 'y', dimSeq: 1, wizardPos: 3,
    photos: [{ id: 'photo_a', label: 'front', mime: 'image/jpeg', width: 10, height: 10, dims: [{ id: 'dim_a', no: 1, x1: 0, y1: 0, x2: 1, y2: 1, value: 5, kind: 'outer', priority: 'must', tool: 'caliper', memo: '' }] }],
    answers: { what: { choice: 'joint' } } };
  const m = M.migrateNote(JSON.parse(JSON.stringify(old)));
  assert.strictEqual(m.schema_version, 4); assert.deepStrictEqual(m.calc, C.defaultCalc());
  assert.strictEqual(m.photos[0].dims[0].reason, ''); assert.strictEqual(m.photos[0].dims[0].spread, null);
  assert.strictEqual(m.answers.what.choice, 'joint'); assert.strictEqual(m.photos[0].dims[0].value, 5); assert.strictEqual(m.wizardPos, 3);
  const n = M.normalizeNote(old); // バックアップ(schema 1)も読める
  assert.strictEqual(n.schema_version, 4); assert.strictEqual(n.photos[0].dims[0].reason, '');
  // 新しい項目は往復しても残る
  const fresh = JSON.parse(JSON.stringify(n)); fresh.calc.bend.F = '5'; fresh.photos[0].dims[0].reason = 'mate'; fresh.photos[0].dims[0].spread = 0.05;
  const back = M.normalizeNote(fresh);
  assert.strictEqual(back.calc.bend.F, '5'); assert.strictEqual(back.photos[0].dims[0].reason, 'mate'); assert.strictEqual(back.photos[0].dims[0].spread, 0.05);
  fresh.photos[0].dims[0].reason = 'bad'; fresh.photos[0].dims[0].spread = -1;
  const bad = M.normalizeNote(fresh);
  assert.strictEqual(bad.photos[0].dims[0].reason, ''); assert.strictEqual(bad.photos[0].dims[0].spread, null);
  assert.strictEqual(M.SCHEMA_VERSION, 4);
});

function note() {
  const n = M.newNote('テスト', '2026-12-05T11:00:00.000Z');
  const p = M.newPhoto({ label: 'front', width: 100, height: 100 }); n.photos.push(p);
  const d = M.newDim(n, { x1: 0, y1: 0, x2: 50, y2: 0 }); d.value = 10; d.kind = 'hole'; d.flex = 'fixed'; p.dims.push(d);
  return n;
}
const ids = (n) => S.cautions(n).map((c) => c.id);
const text = (n, id) => (S.cautions(n).find((c) => c.id === id) || {}).text || '';

test('段階1の自動注意: 積層方向・熱源のPLA・ワイヤー径×8・先端・挟み込み・理由', () => {
  const n = note();
  n.answers = { force: { choice: 'weight' }, heat: { choice: ['motor'] }, material: { choice: 'PLA' }, attach: { choice: ['wire'] },
    wire: { choice: 'uhmwpe', text: '0.5mm' }, position: { choice: 'tip', text: '20gまで' }, move: { choice: 'rotate' }, pinch: { choice: ['joint'] } };
  assert.match(text(n, 'orient'), /PLA は 59\/76MPa（約78%）/);
  assert.match(text(n, 'heat'), /PLAです/); assert.match(text(n, 'heat'), /PLA 57℃、PETG 69℃、ABS 87℃/);
  assert.match(text(n, 'wire'), /8倍以上/); assert.match(text(n, 'wire'), /太さ0\.5mm なら、プーリーは直径4mm以上/);
  assert.match(text(n, 'tip'), /先（指先・足先）/); assert.match(text(n, 'tip'), /20gまで/);
  assert.match(text(n, 'pinch'), /140N/); assert.match(text(n, 'pinch'), /関節のすき間/);
  assert.ok(ids(n).includes('creep'));
  assert.strictEqual(S.cautions(n).find((c) => c.id === 'creep').basis, 'guess');
});

test('注意: 材料が決まっていなければ3材料の比、決まっていればその材料だけ', () => {
  const n = note(); n.answers = { force: { choice: 'pull' } };
  const t = text(n, 'orient');
  assert.match(t, /78%/); assert.match(t, /75%/); assert.match(t, /63%/);
  n.answers.material = { choice: 'ABS' };
  assert.ok(!/78%/.test(text(n, 'orient'))); assert.match(text(n, 'orient'), /ABS は 39\/62MPa（約63%）/);
});

test('注意: 熱くなる所でも材料がABSなら熱の警告は出ない。ワイヤー径が書かれていなければ数字は出さない', () => {
  const n = note(); n.answers = { heat: { choice: ['sun'] }, material: { choice: 'ABS' }, attach: { choice: ['wire'] } };
  assert.ok(!ids(n).includes('heat'));
  assert.ok(!/太さ/.test(text(n, 'wire')));
  n.answers.wire = { choice: 'steel', text: '１．２mm' };
  assert.match(text(n, 'wire'), /太さ1\.2mm なら、プーリーは直径9\.6mm以上/);
  assert.match(text(n, 'wire'), /UHMWPEのものだけ/);
});

test('注意: 挟み込みの目安は画面で変えた値を使う', () => {
  const n = note(); n.answers = { move: { choice: 'slide' } };
  assert.match(text(n, 'pinch'), /140N/);
  n.calc.settings.pinchN = '200';
  assert.match(text(n, 'pinch'), /200N（画面で変えた値。規格の値は140N）/);
});

test('注意: 「なんとなく」の理由・理由なし・3回測った差・内径をノギス・まとめたい', () => {
  const n = note(); const d = n.photos[0].dims[0];
  assert.ok(ids(n).includes('reason_blank'));
  d.reason = 'none'; d.spread = 0.2;
  assert.ok(ids(n).includes('reason_none')); assert.ok(!ids(n).includes('reason_blank'));
  assert.match(text(n, 'spread'), /①（差0\.2mm）/);
  assert.ok(ids(n).includes('caliper'));
  d.reason = 'mate'; d.spread = 0.05; d.tool = 'datasheet';
  assert.ok(!ids(n).includes('reason_none')); assert.ok(!ids(n).includes('spread')); assert.ok(!ids(n).includes('caliper'));
  n.answers = { needPart: { choice: 'merge' } };
  assert.ok(ids(n).includes('merge'));
});

test('注意: 壁は周数、底の角はチャンファ、ネジの下穴は壊れやすさ', () => {
  const n = note(); n.answers = { fix: { choice: ['screw'] }, screw: { choice: 'M3' }, screwHole: { choice: 'insert' }, bottom: { choice: 'slanted' } };
  assert.match(text(n, 'wall'), /2〜4周分＝0\.9〜1\.8mm/);
  assert.match(text(n, 'support'), /チャンファ/); assert.match(text(n, 'support'), /斜め・丸い/);
  assert.match(text(n, 'screw'), /4\.2mm前後/);
});

test('計算結果の注意: 余裕が無い・サーボのはさみ・重心が外のとき spec に入る', () => {
  const n = note(); n.calc = C.sanitizeCalc({ bend: Object.assign({}, BEND, { F: '30' }), servo: { modelId: 'sts3215_12', mass_g: '10', arm_mm: '20' },
    cog: { parts: [{ mass_g: '1000', x: '70', y: '0', z: '400' }], foot: { len_mm: '120', wid_mm: '80' }, push: '' } });
  const i = ids(n);
  assert.ok(i.includes('calc_bend')); assert.ok(i.includes('calc_pinch')); assert.ok(i.includes('calc_cog'));
  assert.match(text(n, 'calc_bend'), /目安の数字です。試し刷りで確かめてね/);
});

test('spec: schema 3（2の項目も残る）。計算(お試し)・材料表・出典・理由・お願い文が json と md に入る', () => {
  const n = note(); n.answers = { force: { choice: 'pull' } };
  n.photos[0].dims[0].reason = 'mate'; n.photos[0].dims[0].spread = 0.04;
  n.calc = C.sanitizeCalc({ bend: BEND, servo: { modelId: 'sts3215_12', mass_g: '300', arm_mm: '150' },
    cog: { parts: [{ name: 'どう', mass_g: '1000', x: '0', y: '0', z: '450' }], foot: { len_mm: '120', wid_mm: '120' }, push: '0.2' } });
  const { json, md } = S.build(n, { version: 't', now: '2026-12-05T11:30:00.000Z' });
  assert.strictEqual(json.schema_version, 4);
  assert.strictEqual(json.dimensions[0].reason, 'mate'); assert.strictEqual(json.dimensions[0].reason_label, '相手の部品に合わせる'); assert.strictEqual(json.dimensions[0].spread_mm, 0.04);
  assert.strictEqual(json.calculations.bend.sigma_peak_MPa, 12.5); assert.strictEqual(json.calculations.bend.deflection_mm, 0.31);
  assert.strictEqual(json.calculations.servo.usage_pct, 15); assert.strictEqual(json.calculations.cog.tilt_deg.front, 7.6);
  assert.match(json.calculations.note, /目安の数字です。試し刷りで確かめてね/);
  assert.strictEqual(json.calculations.settings_info.sfStatic.basis, '推測'); assert.strictEqual(json.calculations.settings_info.pinchN.basis, '出典あり');
  assert.strictEqual(json.materials_reference.items.length, 3);
  assert.deepStrictEqual(json.materials_reference.items.map((m) => m.weak_pct_of_xy), [78, 75, 63]);
  assert.ok(json.references.some((r) => r.id === 'S09' && /^https:/.test(r.url)));
  assert.ok(json.cautions.every((c) => 'basis' in c && Array.isArray(c.sources)));
  assert.ok(json.requests.some((r) => /有限要素法（FEM）/.test(r)));
  assert.ok(json.requests.some((r) => /質量（g）と重心の位置/.test(r)));
  assert.match(md, /## 8\. 計算の結果（お試し・目安）/);
  assert.match(md, /> 目安の数字です。試し刷りで確かめてね。/);
  assert.match(md, /曲げ応力 4\.17MPa → Ktをかけて 12\.5MPa \/ 許容 19\.67MPa \/ 実際の安全率 4\.72倍 \/ たわみ 0\.31mm → \*\*余裕あり\*\*/);
  assert.match(md, /使用率 15%（目安 50%以下・推測）/);
  assert.match(md, /倒れる角度の目安 前7\.6°/);
  assert.match(md, /安全率（ゆっくり力がかかる）: 3倍（推測・初期値のまま）/);
  assert.match(md, /\| Bambu PLA Basic \| 59 \/ 76 \| 78% \|/);
  assert.match(md, /\| ① \| 10mm \| 穴径 \| 未回答 \| 変えちゃダメ \| 相手の部品に合わせる \| photos\/p01_front_arrows\.png \| ノギス \| 0\.04mm \|/);
  assert.match(md, /## 13\. 出典/);
});

test('spec: 計算をしていないノート・schema 1 から開いたノートも壊れない', () => {
  const n = note();
  delete n.calc; // 古いノート
  const { json, md } = S.build(n);
  assert.strictEqual(json.calculations.bend, null);
  assert.match(md, /（まだ計算していません）/);
  const bad = note(); bad.calc = C.sanitizeCalc({ bend: { F: '5' } });
  assert.match(S.build(bad).md, /入力が足りません/);
});
