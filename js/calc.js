// COCOMI3D設計ノート - 計算（お試し）。画面に依存しない純粋な関数だけ。ブラウザと Node(テスト) の両方で使う。
// (a)片持ち梁の簡易強度 (b)サーボのトルク余裕と先端の力 (c)重心と倒れにくさ。
// どの結果も「目安の数字です。試し刷りで確かめてね」。既定値は画面で変えられる。推測の値には basis:'guess' を付けて画面と仕様書に「推測」と出す。
// 材料の値は Bambu Lab 公式の試験データ（標準の試験片）。出典は knowledge.json の S09 / S10 / S11 / S12。
'use strict';
(function (root, factory) {
  var m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DCalc = m;
})(typeof window !== 'undefined' ? window : this, function () {
  var G = 9.80665; // m/s²
  var DISCLAIMER = '目安の数字です。試し刷りで確かめてね。';

  // 材料（曲げ試験の値）。weak = 層をまたぐ向き(Z)、along = 層に沿う向き(XY)。
  var MATERIALS = [
    { id: 'pla_basic', name: 'Bambu PLA Basic', short: 'PLA', strengthWeak: 59, strengthAlong: 76, modWeak: 2370, modAlong: 2750,
      tensileWeak: 31, tensileAlong: 35, impact: 26.6, hdt: 57, density: 1.24, src: 'S09' },
    { id: 'petg_hf', name: 'Bambu PETG HF', short: 'PETG', strengthWeak: 48, strengthAlong: 64, modWeak: 1810, modAlong: 2050,
      tensileWeak: 23, tensileAlong: 34, impact: 31.5, hdt: 69, density: 1.28, src: 'S10' },
    { id: 'abs', name: 'Bambu ABS', short: 'ABS', strengthWeak: 39, strengthAlong: 62, modWeak: 1590, modAlong: 1880,
      tensileWeak: 28, tensileAlong: 33, impact: 39.3, hdt: 87, density: null, src: 'S11 S12' }
  ];
  var MATERIAL_FOR_CHOICE = { PLA: 'pla_basic', PETG: 'petg_hf', ABS: 'abs' };
  function materialById(id) { for (var i = 0; i < MATERIALS.length; i++) if (MATERIALS[i].id === id) return MATERIALS[i]; return null; }
  function weakPct(m) { return Math.round(100 * m.strengthWeak / m.strengthAlong); }

  // サーボ（停動トルク kg·cm）。Waveshare の販売ページの値。他のサーボは「自分で入れる」。
  var SERVOS = [
    { id: 'sts3215_74', name: 'STS3215（7.4V）', kgcm: 19.5, src: 'S59' },
    { id: 'sts3215_12', name: 'STS3215（12V）', kgcm: 30, src: 'S59' },
    { id: 'custom', name: '別のサーボ（自分で入れる）', kgcm: null }
  ];
  function servoById(id) { for (var i = 0; i < SERVOS.length; i++) if (SERVOS[i].id === id) return SERVOS[i]; return null; }

  // 角・穴のかたち → 応力集中係数 Kt の目安（穴の3は教科書の値。ほかは推測の目安）
  var KT_PRESETS = [
    { v: 1, label: 'なめらか（角や穴なし）', basis: 'guess' },
    { v: 1.5, label: '角に丸み（R）をつけた', basis: 'guess' },
    { v: 2.5, label: '鋭い角', basis: 'guess' },
    { v: 3, label: '穴のそば', basis: 'textbook' }
  ];

  // 既定値（画面で変えられる）。basis: 'guess' = 推測 / 'source' = 出典あり
  var DEFAULT_SETTINGS = { sfStatic: 3, sfImpact: 5, pinchN: 140, servoLimitPct: 50 };
  var SETTING_INFO = {
    sfStatic: { label: '安全率（ゆっくり力がかかる）', unit: '倍', basis: 'guess', note: '推測の初期値。大きいほど安全側。' },
    sfImpact: { label: '安全率（ぶつかる・落とす）', unit: '倍', basis: 'guess', note: '推測の初期値。' },
    pinchN: { label: '指を挟んだときの注意の目安', unit: 'N', basis: 'source', note: 'ISO/TS 15066（産業用の協働ロボット）の手・指の最大力140N。おもちゃの基準ではありません。注意の表示に使うだけです。' },
    servoLimitPct: { label: 'サーボを使ってよい割合の目安', unit: '%', basis: 'guess', note: '推測の初期値。停動トルクぎりぎりで使うと発熱して力が落ちます。' }
  };
  var SETTING_RANGE = { sfStatic: [1, 20], sfImpact: [1, 30], pinchN: [1, 2000], servoLimitPct: [5, 100] };

  // ---------- 数字の読み取り ----------
  // 空 → null / 変な文字 → NaN / 範囲外 → NaN。全角・カンマ小数OK。
  function parseNum(text, opt) {
    opt = opt || {};
    if (text === null || text === undefined) return null;
    if (typeof text === 'number') return isFinite(text) && inRange(text, opt) ? text : NaN;
    var s = String(text).trim().replace(/[０-９．－]/g, function (c) {
      return c === '．' ? '.' : c === '－' ? '-' : String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
    }).replace(/\s*(mm|cm|kg|g|n|m\/s|°|％|%)$/i, '').replace(/,/g, '.').trim();
    if (!s) return null;
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    var n = Number(s);
    if (!isFinite(n) || !inRange(n, opt)) return NaN;
    return n;
  }
  function inRange(n, opt) {
    if (opt.min != null && n < opt.min) return false;
    if (opt.max != null && n > opt.max) return false;
    if (opt.positive && !(n > 0)) return false;
    if (opt.nonneg === false && n < 0) return false;
    return true;
  }
  function pos(text, max) { return parseNum(text, { positive: true, max: max || 1e6 }); }

  function round(v, d) { var k = Math.pow(10, d == null ? 2 : d); return Math.round(v * k) / k; }

  // ---------- 前提（既定値） ----------
  function readSettings(raw) {
    var out = {};
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
      var v = raw && raw[k] != null ? parseNum(raw[k], { min: SETTING_RANGE[k][0], max: SETTING_RANGE[k][1] }) : null;
      out[k] = v == null || Number.isNaN(v) ? DEFAULT_SETTINGS[k] : v;
    });
    return out;
  }

  // ---------- (a) 片持ち梁の簡易強度 ----------
  // F: 先端にかかる力(N) / L: 支点から力までの長さ(mm) / b: 幅(mm) / h: 厚み(mm)（曲がる方向の厚み）
  // σ = 6FL/(b·h²)  δ = 4FL³/(E·b·h³)  σ_peak = Kt·σ  安全率(実際) = 強さ ÷ σ_peak
  function bend(inp, settings) {
    inp = inp || {}; var s = readSettings(settings);
    var F = pos(inp.F, 100000), L = pos(inp.L, 5000), b = pos(inp.b, 1000), h = pos(inp.h, 1000);
    var kt = parseNum(inp.kt == null || inp.kt === '' ? 1 : inp.kt, { min: 1, max: 10 });
    var res = { kind: 'bend', ok: false, errors: [], warnings: [], disclaimer: DISCLAIMER };
    var names = { F: '力', L: '長さ', b: '幅', h: '厚み' };
    var vals = { F: F, L: L, b: b, h: h };
    var missing = [], bad = [];
    Object.keys(vals).forEach(function (k) { if (vals[k] === null) missing.push(names[k]); else if (Number.isNaN(vals[k])) bad.push(names[k]); });
    if (Number.isNaN(kt)) bad.push('形のかたさ（Kt）');
    if (bad.length) res.errors.push('数字で入れてね: ' + bad.join('・') + '（0より大きい数）');
    if (missing.length) res.errors.push('まだ入っていません: ' + missing.join('・'));
    var mat = resolveMaterial(inp, res);
    if (res.errors.length) return res;
    var weak = inp.orient !== 'along';
    var strength = weak ? mat.strengthWeak : mat.strengthAlong;
    var E = weak ? mat.modWeak : mat.modAlong;
    var impact = inp.load === 'impact';
    var sf = impact ? s.sfImpact : s.sfStatic;
    var sigma = 6 * F * L / (b * h * h);
    var peak = sigma * kt;
    var delta = 4 * F * Math.pow(L, 3) / (E * b * Math.pow(h, 3));
    var actualSf = strength / peak;
    var judge = actualSf >= sf ? 'ok' : (actualSf >= 1 ? 'tight' : 'ng');
    if (L / h < 4) res.warnings.push('長さが厚みの4倍より短いと、この式は当たりにくくなります（がっしりした塊の形）。');
    if (delta > 0.1 * L) res.warnings.push('たわみが大きい（長さの10%超）ので、式の答えはさらにずれます。');
    res.ok = true;
    res.input = { F_N: F, L_mm: L, b_mm: b, h_mm: h, Kt: kt };
    res.material = { id: mat.id, name: mat.name, orient: weak ? 'weak' : 'along', strength_MPa: strength, modulus_MPa: E, custom: mat.id === 'custom' };
    res.load = impact ? 'impact' : 'static';
    res.sf_required = sf;
    res.sigma_nom_MPa = round(sigma, 2);
    res.sigma_peak_MPa = round(peak, 2);
    res.allowable_MPa = round(strength / sf, 2);
    res.safety_actual = round(actualSf, 2);
    res.deflection_mm = round(delta, 2);
    res.judge = judge;
    res.judge_text = judge === 'ok' ? '余裕あり' : judge === 'tight' ? 'ぎりぎり（補強を考えてね）' : '折れるかも（形を太く・短く）';
    res.basis_note = 'Ktと安全率の初期値は推測または目安。材料の値は標準の試験片での結果で、実際の部品はもっと弱いことがあります。';
    return res;
  }
  function resolveMaterial(inp, res) {
    if (inp.materialId === 'custom') {
      var c = inp.custom || {};
      var a = pos(c.strengthWeak, 2000), b = pos(c.strengthAlong, 2000), e = pos(c.modWeak, 100000), f = pos(c.modAlong, 100000);
      if (a === null || b === null || e === null || f === null) res.errors.push('自分の材料の値（強さ・かたさ）を4つ入れてね');
      else if ([a, b, e, f].some(Number.isNaN)) res.errors.push('自分の材料の値は、0より大きい数で入れてね');
      return { id: 'custom', name: '自分の材料', strengthWeak: a, strengthAlong: b, modWeak: e, modAlong: f };
    }
    var m = materialById(inp.materialId) || MATERIALS[0];
    return m;
  }

  // ---------- (b) サーボのトルク余裕 ----------
  // 保持に必要なトルク T = m·g·r 。使用率 = T ÷ 停動トルク。先端の力 = 停動トルク ÷ 腕の長さ（挟み込みの目安と比べる）。
  function servo(inp, settings) {
    inp = inp || {}; var s = readSettings(settings);
    var res = { kind: 'servo', ok: false, errors: [], warnings: [], disclaimer: DISCLAIMER };
    var sv = servoById(inp.modelId) || SERVOS[0];
    var kgcm = sv.id === 'custom' ? pos(inp.customKgcm, 1000) : sv.kgcm;
    var m = pos(inp.mass_g, 100000), r = pos(inp.arm_mm, 5000);
    var bad = [], missing = [];
    [['サーボの力（kg·cm）', kgcm], ['重さ', m], ['腕の長さ', r]].forEach(function (p) {
      if (p[1] === null) missing.push(p[0]); else if (Number.isNaN(p[1])) bad.push(p[0]);
    });
    if (bad.length) res.errors.push('数字で入れてね: ' + bad.join('・') + '（0より大きい数）');
    if (missing.length) res.errors.push('まだ入っていません: ' + missing.join('・'));
    if (res.errors.length) return res;
    var stallNm = kgcm * G / 100;
    var need = (m / 1000) * G * (r / 1000);
    var usage = need / stallNm;
    var limit = s.servoLimitPct / 100;
    var judge = usage <= limit ? 'ok' : (usage <= 1 ? 'tight' : 'ng');
    var tipForce = stallNm / (r / 1000);
    res.ok = true;
    res.servo = { id: sv.id, name: sv.name, stall_kgcm: kgcm, stall_Nm: round(stallNm, 3) };
    res.input = { mass_g: m, arm_mm: r };
    res.need_Nm = round(need, 3);
    res.usage_pct = round(usage * 100, 1);
    res.limit_pct = s.servoLimitPct;
    res.max_mass_g_at_limit = round(limit * stallNm / (G * (r / 1000)) * 1000, 0);
    res.tip_force_N = round(tipForce, 1);
    res.pinch_ref_N = s.pinchN;
    res.pinch_over = tipForce > s.pinchN;
    res.judge = judge;
    res.judge_text = judge === 'ok' ? '余裕あり' : judge === 'tight' ? 'ぎりぎり（目安の割合を超えています）' : 'たりない（動かせないかも）';
    res.pinch_text = res.pinch_over
      ? 'サーボが全力を出すと、先端で約' + round(tipForce, 0) + 'N。目安' + s.pinchN + 'Nを超えます。指を挟まない形に。'
      : 'サーボが全力を出したときの先端の力は約' + round(tipForce, 0) + 'N（目安' + s.pinchN + 'N以下）。';
    res.basis_note = '停動トルクは販売店の資料の値（電圧で変わります）。使ってよい割合の初期値は推測。静止して保持するときの計算で、動かす勢い（加速）は入っていません。';
    return res;
  }

  // ---------- (c) 重心と倒れにくさ ----------
  // parts: [{name, mass_g, x, y, z}]  基準点 = 足の裏の中央の真下の地面（x 前＋ / y 左＋ / z 上＋ 単位mm）。
  // foot: {len_mm（前後）, wid_mm（左右）}。 重心が足の裏の範囲に入っていれば立っていられる。
  // 倒れる角度の目安 = atan(足の端までの余り ÷ 重心の高さ)。 キャプチャーポイント: 重心が速さ v で動くと、止まるには足を ξ = v/ω0 先に置く（ω0 = √(g/z)）。
  function cog(parts, foot, push) {
    var res = { kind: 'cog', ok: false, errors: [], warnings: [], disclaimer: DISCLAIMER, skipped: 0 };
    var rows = [];
    (Array.isArray(parts) ? parts : []).forEach(function (p) {
      var m = pos(p && p.mass_g, 1e7), x = parseNum(p && p.x, { min: -5000, max: 5000 }), y = parseNum(p && p.y, { min: -5000, max: 5000 }), z = parseNum(p && p.z, { min: -5000, max: 5000 });
      var blank = (p == null) || ['mass_g', 'x', 'y', 'z'].every(function (k) { return p[k] === '' || p[k] == null; });
      if (blank) return;
      if (m === null || m === undefined || Number.isNaN(m) || [x, y, z].some(function (v) { return v === null || Number.isNaN(v); })) { res.skipped++; return; }
      rows.push({ name: String(p.name || '').slice(0, 60), m: m, x: x, y: y, z: z });
    });
    if (!rows.length) { res.errors.push(res.skipped ? '重さと位置（x・y・z）が全部入った行がまだありません' : '部品を1つ以上入れてね（重さと、基準点からの位置）'); return res; }
    var M = 0, sx = 0, sy = 0, sz = 0;
    rows.forEach(function (r) { M += r.m; sx += r.m * r.x; sy += r.m * r.y; sz += r.m * r.z; });
    res.ok = true;
    res.count = rows.length;
    res.total_mass_g = round(M, 1);
    res.cog_mm = { x: round(sx / M, 1), y: round(sy / M, 1), z: round(sz / M, 1) };
    if (res.skipped) res.warnings.push(res.skipped + '行は入力がそろっていないので、計算に入れていません。');
    var zc = sz / M;
    if (!(zc > 0)) res.warnings.push('重心の高さ（z）が0以下です。zは地面から上向きの高さで入れてね。');
    foot = foot || {};
    var L = pos(foot.len_mm, 2000), W = pos(foot.wid_mm, 2000);
    if (L === null || W === null) { res.foot = null; return res; }
    if (Number.isNaN(L) || Number.isNaN(W)) { res.warnings.push('足の裏の大きさは、0より大きい数で入れてね。'); res.foot = null; return res; }
    var x = sx / M, y = sy / M;
    var margin = { front: L / 2 - x, back: L / 2 + x, left: W / 2 - y, right: W / 2 + y };
    var inside = margin.front > 0 && margin.back > 0 && margin.left > 0 && margin.right > 0;
    res.foot = { len_mm: L, wid_mm: W };
    res.margin_mm = {}; Object.keys(margin).forEach(function (k) { res.margin_mm[k] = round(margin[k], 1); });
    res.inside = inside;
    if (zc > 0) {
      var w0 = Math.sqrt(G / (zc / 1000));
      res.omega0 = round(w0, 2);
      res.tilt_deg = {}; res.max_push_m_s = {};
      Object.keys(margin).forEach(function (k) {
        res.tilt_deg[k] = round(Math.atan(Math.max(0, margin[k]) / zc) * 180 / Math.PI, 1);
        res.max_push_m_s[k] = round(Math.max(0, margin[k]) / 1000 * w0, 2);
      });
      var v = push == null || push === '' ? null : parseNum(push, { positive: true, max: 10 });
      if (v !== null && !Number.isNaN(v)) {
        res.push = { speed_m_s: v, capture_offset_mm: round(v / w0 * 1000, 1) };
        var minMargin = Math.min(margin.front, margin.back, margin.left, margin.right);
        res.push.min_margin_mm = round(minMargin, 1);
        res.push.ok = inside && v / w0 * 1000 <= minMargin;
      } else if (Number.isNaN(v)) res.warnings.push('押す速さは、0より大きい数（m/s）で入れてね。');
    }
    res.judge = inside ? (res.push && !res.push.ok ? 'tight' : 'ok') : 'ng';
    res.judge_text = inside ? '重心は足の裏の範囲に入っています' + (res.push ? (res.push.ok ? '（押されても一歩出さずに立て直せる目安）' : '（押される速さによっては一歩出す必要あり）') : '') : '重心が足の裏の範囲の外です（倒れます）';
    res.basis_note = '倒立振子（重心を1点と見る）の簡単な式。歩行の制御の代わりにはなりません。基準点は足の裏の中央のときだけ、倒れにくさが使えます。';
    return res;
  }

  // ---------- ノートの calc（保存する形） ----------
  function defaultCalc() {
    return {
      settings: {},
      bend: { materialId: 'pla_basic', orient: 'weak', load: 'static', F: '', L: '', b: '', h: '', kt: '1', custom: { strengthWeak: '', strengthAlong: '', modWeak: '', modAlong: '' } },
      servo: { modelId: 'sts3215_12', customKgcm: '', mass_g: '', arm_mm: '' },
      cog: { parts: [], foot: { len_mm: '', wid_mm: '' }, push: '0.2' }
    };
  }
  function str(v, n) { return String(v == null ? '' : v).slice(0, n || 20); }
  function sanitizeCalc(raw) {
    var d = defaultCalc();
    if (!raw || typeof raw !== 'object') return d;
    var st = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) { if (st[k] != null && st[k] !== '') d.settings[k] = str(st[k], 10); });
    var b = raw.bend || {};
    d.bend.materialId = b.materialId === 'custom' || materialById(b.materialId) ? b.materialId : 'pla_basic';
    d.bend.orient = b.orient === 'along' ? 'along' : 'weak';
    d.bend.load = b.load === 'impact' ? 'impact' : 'static';
    ['F', 'L', 'b', 'h'].forEach(function (k) { d.bend[k] = str(b[k]); });
    d.bend.kt = b.kt == null || b.kt === '' ? '1' : str(b.kt);
    var c = b.custom || {};
    ['strengthWeak', 'strengthAlong', 'modWeak', 'modAlong'].forEach(function (k) { d.bend.custom[k] = str(c[k]); });
    var s = raw.servo || {};
    d.servo.modelId = servoById(s.modelId) ? s.modelId : 'sts3215_12';
    d.servo.customKgcm = str(s.customKgcm); d.servo.mass_g = str(s.mass_g); d.servo.arm_mm = str(s.arm_mm);
    var g = raw.cog || {};
    d.cog.parts = (Array.isArray(g.parts) ? g.parts : []).slice(0, 60).map(function (p) {
      p = p || {}; return { name: str(p.name, 60), mass_g: str(p.mass_g), x: str(p.x), y: str(p.y), z: str(p.z) };
    });
    var f = g.foot || {};
    d.cog.foot.len_mm = str(f.len_mm); d.cog.foot.wid_mm = str(f.wid_mm);
    d.cog.push = g.push == null ? '0.2' : str(g.push);
    return d;
  }
  function ensureCalc(note) { note.calc = sanitizeCalc(note.calc); return note.calc; }

  // 3つの計算をまとめて実行（画面・仕様書で共通）。入力がまだ空のものは null。
  function bendHasInput(b) { return !!(b && (b.F || b.L || b.b || b.h)); }
  function servoHasInput(s) { return !!(s && (s.mass_g || s.arm_mm || s.customKgcm)); }
  function cogHasInput(g) {
    return !!(g && Array.isArray(g.parts) && g.parts.some(function (p) { return p && (p.mass_g || p.x || p.y || p.z); }));
  }
  function runAll(calc) {
    var c = sanitizeCalc(calc);
    return {
      settings: readSettings(c.settings),
      bend: bendHasInput(c.bend) ? bend(c.bend, c.settings) : null,
      servo: servoHasInput(c.servo) ? servo(c.servo, c.settings) : null,
      cog: cogHasInput(c.cog) ? cog(c.cog.parts, c.cog.foot, c.cog.push) : null
    };
  }

  return {
    G: G, DISCLAIMER: DISCLAIMER, MATERIALS: MATERIALS, MATERIAL_FOR_CHOICE: MATERIAL_FOR_CHOICE, SERVOS: SERVOS, KT_PRESETS: KT_PRESETS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS, SETTING_INFO: SETTING_INFO, SETTING_RANGE: SETTING_RANGE,
    materialById: materialById, servoById: servoById, weakPct: weakPct,
    parseNum: parseNum, readSettings: readSettings, bend: bend, servo: servo, cog: cog,
    defaultCalc: defaultCalc, sanitizeCalc: sanitizeCalc, ensureCalc: ensureCalc, runAll: runAll
  };
});
