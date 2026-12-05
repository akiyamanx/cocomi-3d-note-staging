// COCOMI3D設計ノート - 「③ 計算（お試し）」の画面。計算そのものは calc.js（画面に依存しない）。
// ユーザーが入れた文字は textContent / value だけで扱う（innerHTML は使わない）。入力はそのまま note.calc に保存される。
'use strict';
(function (root) {
  var C = root.C3DCalc;
  var NS = 'http://www.w3.org/2000/svg';

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function svg(tag, attrs) { var n = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); }); return n; }

  // 数字を入れる欄（ラベル・単位・ヒント）。onInput(value) で保存と再計算。
  function numField(o) {
    var wrap = el('div', 'field cv-field');
    var lab = el('label', 'lbl', o.label); lab.htmlFor = o.id; wrap.appendChild(lab);
    var row = el('div', 'row');
    var inp = el('input'); inp.type = 'text'; inp.id = o.id; inp.setAttribute('inputmode', 'decimal'); inp.maxLength = 12;
    inp.autocomplete = 'off';
    if (o.placeholder) inp.placeholder = o.placeholder;
    inp.value = o.value == null ? '' : String(o.value);
    inp.addEventListener('input', function () { o.onInput(inp.value); });
    row.appendChild(inp);
    if (o.unit) row.appendChild(el('span', 'unit', o.unit));
    wrap.appendChild(row);
    if (o.hint) wrap.appendChild(el('p', 'hint', o.hint));
    return wrap;
  }
  function seg(label, name, options, value, onPick) {
    var fs = el('fieldset', 'field cv-field');
    fs.appendChild(el('legend', 'lbl', label));
    var box = el('div', 'choices small');
    options.forEach(function (o) {
      var b = el('button', 'choice', o[1]); b.type = 'button'; b.setAttribute('data-v', o[0]);
      b.setAttribute('aria-pressed', String(o[0] === value));
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(box.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        onPick(o[0]);
      });
      box.appendChild(b);
    });
    fs.appendChild(box);
    return fs;
  }
  function basisTag(basis) {
    var t = el('span', 'tag basis ' + (basis === 'guess' ? 'guess' : 'src'), basis === 'guess' ? '推測' : (basis === 'textbook' ? '教科書の値' : '出典あり'));
    return t;
  }

  // ---- 結果の表示 ----
  function showResult(box, res, lines) {
    box.textContent = '';
    if (!res) { box.appendChild(el('p', 'cv-wait', '数字を入れると、ここに結果が出ます。')); return; }
    if (!res.ok) { box.appendChild(el('p', 'cv-wait', '入力待ち: ' + res.errors.join(' / '))); return; }
    var tone = res.judge || 'ok';
    var head = el('div', 'cv-judge ' + tone);
    head.appendChild(el('span', 'mark', tone === 'ok' ? '✔' : tone === 'tight' ? '△' : '✖'));
    head.appendChild(el('strong', null, res.judge_text));
    box.appendChild(head);
    var ul = el('ul', 'cv-lines');
    lines(res).forEach(function (t) { ul.appendChild(el('li', null, t)); });
    box.appendChild(ul);
    (res.warnings || []).forEach(function (w) { box.appendChild(el('p', 'cv-warn', '⚠ ' + w)); });
    box.appendChild(el('p', 'cv-disc', C.DISCLAIMER));
    box.appendChild(el('p', 'hint', res.basis_note));
  }
  function f1(v) { return String(Math.round(v * 100) / 100); }

  function cantileverSvg() {
    var s = svg('svg', { viewBox: '0 -6 260 104', width: '100%', role: 'img', 'aria-label': 'かべに固定した板に、先から下向きの力Fがかかる図。長さLは固定の所から力の所まで、厚みhは板の厚さ' });
    s.setAttribute('class', 'cv-fig');
    s.appendChild(svg('rect', { x: 8, y: 14, width: 14, height: 70, fill: '#9fb5bd' }));
    s.appendChild(svg('rect', { x: 22, y: 38, width: 190, height: 14, fill: '#0a9396' }));
    var a = svg('line', { x1: 212, y1: 8, x2: 212, y2: 36, stroke: '#d62828', 'stroke-width': 3 });
    s.appendChild(a); s.appendChild(svg('polygon', { points: '206,30 218,30 212,40', fill: '#d62828' }));
    function tx(x, y, t, anchor) { var e = svg('text', { x: x, y: y, 'font-size': 13, fill: '#16252b', 'text-anchor': anchor || 'middle' }); e.textContent = t; s.appendChild(e); }
    tx(222, 22, 'F（力）', 'start');
    s.appendChild(svg('line', { x1: 22, y1: 68, x2: 212, y2: 68, stroke: '#16252b', 'stroke-width': 1.5 }));
    tx(117, 84, 'L（固定の所から力の所まで）');
    s.appendChild(svg('line', { x1: 150, y1: 38, x2: 150, y2: 52, stroke: '#16252b', 'stroke-width': 1.5 }));
    tx(158, 63, 'h', 'start');
    tx(15, 10, '固定');
    return s;
  }

  // ---- 画面を作る ----
  function render(host, note, onChange) {
    var calc = C.ensureCalc(note);
    host.textContent = '';
    function changed() { onChange(); }

    host.appendChild(el('p', 'hint', 'お試しの計算です。出てくる数字は目安で、実物がそのとおりになる約束ではありません。数字は端末の中だけに保存され、④の仕様書にも入ります。'));

    // 前提
    var det = el('details', 'card cv-card'); det.id = 'cvSettings';
    det.appendChild(el('summary', null, '前提の数字（変えられます）'));
    det.appendChild(el('p', 'hint', '「推測」と付いた数字は私の初期値で、出典はありません。自分の考えに合わせて変えてね。'));
    var setRes = el('div'); 
    Object.keys(C.DEFAULT_SETTINGS).forEach(function (k) {
      var info = C.SETTING_INFO[k];
      var f = numField({ id: 'cs_' + k, label: info.label, unit: info.unit, value: calc.settings[k] || '', placeholder: '初期値 ' + C.DEFAULT_SETTINGS[k],
        hint: info.note, onInput: function (v) { if (v.trim() === '') delete calc.settings[k]; else calc.settings[k] = v.slice(0, 10); validateSettings(); changed(); refreshAll(); } });
      f.querySelector('label').appendChild(document.createTextNode(' ')); f.querySelector('label').appendChild(basisTag(info.basis));
      setRes.appendChild(f);
    });
    var setErr = el('p', 'err'); setErr.setAttribute('role', 'alert');
    var reset = el('button', 'btn', '初期値に戻す'); reset.type = 'button'; reset.id = 'cvResetSettings';
    reset.addEventListener('click', function () {
      calc.settings = {};
      Object.keys(C.DEFAULT_SETTINGS).forEach(function (k) { document.getElementById('cs_' + k).value = ''; });
      validateSettings(); changed(); refreshAll();
    });
    det.appendChild(setRes); det.appendChild(setErr); det.appendChild(reset);
    host.appendChild(det);
    function validateSettings() {
      var bad = [];
      Object.keys(C.DEFAULT_SETTINGS).forEach(function (k) {
        var v = calc.settings[k];
        if (v == null || v === '') return;
        var n = C.parseNum(v, { min: C.SETTING_RANGE[k][0], max: C.SETTING_RANGE[k][1] });
        if (n === null || Number.isNaN(n)) bad.push(C.SETTING_INFO[k].label + '（初期値 ' + C.DEFAULT_SETTINGS[k] + C.SETTING_INFO[k].unit + ' を使います）');
      });
      setErr.textContent = bad.length ? '数字の範囲を超えています: ' + bad.join('、') : '';
    }
    validateSettings();

    // (a) 曲げ
    var cardA = el('section', 'card cv-card'); cardA.id = 'cvBend';
    cardA.appendChild(el('h3', 'cv-h', 'A. 細い所は折れない？（片持ちの曲げ）'));
    cardA.appendChild(el('p', 'hint', '片側を固定した板や棒に、先から力がかかったときの、曲げの強さの目安です。指の関節の根元・サーボ台の腕などに。'));
    cardA.appendChild(cantileverSvg());
    var b = calc.bend;
    var matOpts = C.MATERIALS.map(function (m) { return [m.id, m.name]; }).concat([['custom', '自分の材料の値を入れる']]);
    var selWrap = el('div', 'field cv-field'); var sl = el('label', 'lbl', '材料'); sl.htmlFor = 'cb_mat'; selWrap.appendChild(sl);
    var sel = el('select'); sel.id = 'cb_mat';
    matOpts.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
    sel.value = b.materialId;
    selWrap.appendChild(sel); cardA.appendChild(selWrap);
    var customBox = el('div', 'cv-custom'); customBox.id = 'cb_customBox';
    [['strengthWeak', '曲げ強さ・弱い向き', 'MPa'], ['strengthAlong', '曲げ強さ・沿う向き', 'MPa'], ['modWeak', '曲げ弾性率・弱い向き', 'MPa'], ['modAlong', '曲げ弾性率・沿う向き', 'MPa']].forEach(function (c) {
      customBox.appendChild(numField({ id: 'cb_c_' + c[0], label: c[1], unit: c[2], value: b.custom[c[0]], onInput: function (v) { b.custom[c[0]] = v.slice(0, 20); changed(); refreshAll(); } }));
    });
    cardA.appendChild(customBox);
    sel.addEventListener('change', function () { b.materialId = sel.value; customBox.hidden = sel.value !== 'custom'; changed(); refreshAll(); });
    customBox.hidden = b.materialId !== 'custom';
    cardA.appendChild(seg('刷る向きと力の向き', 'orient', [['weak', '層をはがす向き（いちばん弱い）'], ['along', '層に沿う向き']], b.orient, function (v) { b.orient = v; changed(); refreshAll(); }));
    cardA.appendChild(seg('力のかかり方', 'load', [['static', 'ゆっくり力がかかる'], ['impact', 'ぶつかる・落とす']], b.load, function (v) { b.load = v; changed(); refreshAll(); }));
    var grid = el('div', 'cv-grid');
    grid.appendChild(numField({ id: 'cb_F', label: '力 F', unit: 'N', value: b.F, hint: '100gの重さ ≒ 1N', onInput: function (v) { b.F = v.slice(0, 20); changed(); refreshAll(); } }));
    grid.appendChild(numField({ id: 'cb_L', label: '長さ L', unit: 'mm', value: b.L, hint: '固定の所から力がかかる所まで', onInput: function (v) { b.L = v.slice(0, 20); changed(); refreshAll(); } }));
    grid.appendChild(numField({ id: 'cb_b', label: '幅 b', unit: 'mm', value: b.b, hint: '曲がる向きと直角の幅', onInput: function (v) { b.b = v.slice(0, 20); changed(); refreshAll(); } }));
    grid.appendChild(numField({ id: 'cb_h', label: '厚み h', unit: 'mm', value: b.h, hint: '曲がる向きの厚み', onInput: function (v) { b.h = v.slice(0, 20); changed(); refreshAll(); } }));
    cardA.appendChild(grid);
    var kf = numField({ id: 'cb_kt', label: '形のかたさ Kt（応力集中の目安）', value: b.kt, hint: '1＝なめらか。角や穴があると大きくなります（数字は目安）。', onInput: function (v) { b.kt = v.slice(0, 20); changed(); refreshAll(); } });
    var chips = el('div', 'chips');
    C.KT_PRESETS.forEach(function (p) {
      var c = el('button', 'chip', p.label + ' ' + p.v + (p.basis === 'guess' ? '（推測）' : '')); c.type = 'button';
      c.addEventListener('click', function () { b.kt = String(p.v); document.getElementById('cb_kt').value = b.kt; changed(); refreshAll(); });
      chips.appendChild(c);
    });
    kf.appendChild(chips); cardA.appendChild(kf);
    var exA = el('button', 'btn', '例の数字を入れてみる'); exA.type = 'button'; exA.id = 'cb_example';
    exA.addEventListener('click', function () {
      b.F = '5'; b.L = '40'; b.b = '8'; b.h = '6'; b.kt = '3';
      ['F', 'L', 'b', 'h', 'kt'].forEach(function (k) { document.getElementById('cb_' + k).value = b[k]; });
      changed(); refreshAll();
    });
    cardA.appendChild(exA);
    var resA = el('div', 'cv-result'); resA.id = 'cb_result'; resA.setAttribute('aria-live', 'polite'); cardA.appendChild(resA);
    host.appendChild(cardA);

    // (b) サーボ
    var cardB = el('section', 'card cv-card'); cardB.id = 'cvServo';
    cardB.appendChild(el('h3', 'cv-h', 'B. サーボの力はたりる？（トルクの余裕）'));
    cardB.appendChild(el('p', 'hint', 'サーボが先の重さを支えられるか、そして全力を出したとき先端で何Nになるか（指をはさむ目安）を見ます。'));
    var sv = calc.servo;
    var svWrap = el('div', 'field cv-field'); var sl2 = el('label', 'lbl', 'サーボ'); sl2.htmlFor = 'cs_model'; svWrap.appendChild(sl2);
    var ssel = el('select'); ssel.id = 'cs_model';
    C.SERVOS.forEach(function (o) { var op = el('option', null, o.name + (o.kgcm ? '・停動トルク ' + o.kgcm + 'kg·cm' : '')); op.value = o.id; ssel.appendChild(op); });
    ssel.value = sv.modelId; svWrap.appendChild(ssel); cardB.appendChild(svWrap);
    var kgBox = numField({ id: 'cs_kgcm', label: 'サーボの力（停動トルク）', unit: 'kg·cm', value: sv.customKgcm, hint: 'サーボの説明書の「stall torque」の数字', onInput: function (v) { sv.customKgcm = v.slice(0, 20); changed(); refreshAll(); } });
    kgBox.id = 'cs_kgcmBox'; kgBox.hidden = sv.modelId !== 'custom'; cardB.appendChild(kgBox);
    ssel.addEventListener('change', function () { sv.modelId = ssel.value; kgBox.hidden = ssel.value !== 'custom'; changed(); refreshAll(); });
    var gridB = el('div', 'cv-grid');
    gridB.appendChild(numField({ id: 'cs_mass', label: '先の重さ', unit: 'g', value: sv.mass_g, hint: '指や部品の重さも足してね', onInput: function (v) { sv.mass_g = v.slice(0, 20); changed(); refreshAll(); } }));
    gridB.appendChild(numField({ id: 'cs_arm', label: '腕の長さ', unit: 'mm', value: sv.arm_mm, hint: 'サーボの軸から、重さがかかる所まで', onInput: function (v) { sv.arm_mm = v.slice(0, 20); changed(); refreshAll(); } }));
    cardB.appendChild(gridB);
    var exB = el('button', 'btn', '例の数字を入れてみる'); exB.type = 'button'; exB.id = 'cs_example';
    exB.addEventListener('click', function () { sv.mass_g = '300'; sv.arm_mm = '150'; document.getElementById('cs_mass').value = '300'; document.getElementById('cs_arm').value = '150'; changed(); refreshAll(); });
    cardB.appendChild(exB);
    var resB = el('div', 'cv-result'); resB.id = 'cs_result'; resB.setAttribute('aria-live', 'polite'); cardB.appendChild(resB);
    host.appendChild(cardB);

    // (c) 重心
    var cardC = el('section', 'card cv-card'); cardC.id = 'cvCog';
    cardC.appendChild(el('h3', 'cv-h', 'C. 重心はどこ？倒れない？'));
    cardC.appendChild(el('p', 'hint', '部品の重さと位置から、全体の重心を出します。足の裏の大きさも入れると、倒れにくさの目安も出ます。'));
    cardC.appendChild(el('p', 'hint', '位置は、足の裏の中央の真下の地面を基準点（0, 0, 0）にして、x＝前がプラス・後ろがマイナス、y＝左がプラス・右がマイナス、z＝地面から上がプラス（mm）。部品だけの重心を見たいときは、好きな基準点でOK（倒れにくさは足の裏が基準のときだけ使えます）。'));
    var g = calc.cog;
    var list = el('div', 'cv-parts'); list.id = 'cg_parts';
    var rowsRes = el('div', 'cv-result'); rowsRes.id = 'cg_result'; rowsRes.setAttribute('aria-live', 'polite');
    function renderParts() {
      list.textContent = '';
      g.parts.forEach(function (p, i) {
        var r = el('div', 'cv-part');
        r.appendChild(el('div', 'cv-part-no', String(i + 1)));
        var fields = el('div', 'cv-part-fields');
        fields.appendChild(numFieldText('cg_name_' + i, '名前', p.name, function (v) { p.name = v.slice(0, 60); changed(); refreshAll(); }));
        [['mass_g', '重さ(g)'], ['x', 'x 前後(mm)'], ['y', 'y 左右(mm)'], ['z', 'z 高さ(mm)']].forEach(function (k) {
          fields.appendChild(numField({ id: 'cg_' + k[0] + '_' + i, label: k[1], value: p[k[0]], onInput: function (v) { p[k[0]] = v.slice(0, 20); changed(); refreshAll(); } }));
        });
        r.appendChild(fields);
        var del = el('button', 'btn danger', '消す'); del.type = 'button'; del.setAttribute('aria-label', (i + 1) + '番の部品を消す');
        del.addEventListener('click', function () { g.parts.splice(i, 1); changed(); renderParts(); refreshAll(); });
        r.appendChild(del);
        list.appendChild(r);
      });
      if (!g.parts.length) list.appendChild(el('p', 'empty', 'まだ部品がありません。「＋ 部品を足す」を押してね。'));
    }
    function numFieldText(id, label, value, onInput) {
      var w = el('div', 'field cv-field'); var l = el('label', 'lbl', label); l.htmlFor = id; w.appendChild(l);
      var inp = el('input'); inp.type = 'text'; inp.id = id; inp.maxLength = 60; inp.value = value || ''; inp.autocomplete = 'off';
      inp.addEventListener('input', function () { onInput(inp.value); }); w.appendChild(inp); return w;
    }
    cardC.appendChild(list);
    var addBtn = el('button', 'btn', '＋ 部品を足す'); addBtn.type = 'button'; addBtn.id = 'cg_add';
    addBtn.addEventListener('click', function () {
      if (g.parts.length >= 60) return;
      g.parts.push({ name: '', mass_g: '', x: '', y: '', z: '' }); changed(); renderParts(); refreshAll();
      var last = document.getElementById('cg_name_' + (g.parts.length - 1)); if (last) last.focus();
    });
    var exC = el('button', 'btn', '例の数字を入れてみる'); exC.type = 'button'; exC.id = 'cg_example';
    exC.addEventListener('click', function () {
      g.parts = [{ name: 'ここちゃん全体（例）', mass_g: '6600', x: '0', y: '0', z: '450' }];
      g.foot.len_mm = '120'; g.foot.wid_mm = '100'; g.push = '0.2';
      document.getElementById('cg_len').value = '120'; document.getElementById('cg_wid').value = '100'; document.getElementById('cg_push').value = '0.2';
      changed(); renderParts(); refreshAll();
    });
    var rowBtns = el('div', 'row wrap'); rowBtns.appendChild(addBtn); rowBtns.appendChild(exC); cardC.appendChild(rowBtns);
    var gridC = el('div', 'cv-grid');
    gridC.appendChild(numField({ id: 'cg_len', label: '足の裏の長さ（前後）', unit: 'mm', value: g.foot.len_mm, hint: '2本足なら、片足の長さでOK', onInput: function (v) { g.foot.len_mm = v.slice(0, 20); changed(); refreshAll(); } }));
    gridC.appendChild(numField({ id: 'cg_wid', label: '足の裏のはば（左右）', unit: 'mm', value: g.foot.wid_mm, hint: '2本足なら、左右の足を合わせた外側のはば', onInput: function (v) { g.foot.wid_mm = v.slice(0, 20); changed(); refreshAll(); } }));
    gridC.appendChild(numField({ id: 'cg_push', label: '押される速さ（例の値）', unit: 'm/s', value: g.push, hint: '0.2m/sは例の値。ゆっくり押されたくらい', onInput: function (v) { g.push = v.slice(0, 20); changed(); refreshAll(); } }));
    cardC.appendChild(gridC);
    cardC.appendChild(rowsRes);
    host.appendChild(cardC);
    renderParts();

    // 材料表
    var cardM = el('details', 'card cv-card'); cardM.id = 'cvMaterials';
    cardM.appendChild(el('summary', null, '材料をくらべる表（Bambuの試験データ）'));
    cardM.appendChild(materialTable());
    host.appendChild(cardM);

    var nextRow = el('div', 'row end');
    var nb = el('button', 'btn primary', '次へ：④ 仕様書を渡す →'); nb.type = 'button'; nb.setAttribute('data-goto', 'spec'); nb.id = 'cvNext';
    nextRow.appendChild(nb); host.appendChild(nextRow);

    function refreshAll() {
      var r = C.runAll(calc);
      showResult(resA, r.bend, function (x) {
        return [
          '曲げ応力 ' + f1(x.sigma_nom_MPa) + 'MPa → 形のかたさ（Kt ' + x.input.Kt + '）をかけて ' + f1(x.sigma_peak_MPa) + 'MPa',
          '材料の強さ ' + x.material.strength_MPa + 'MPa（' + x.material.name + '・' + (x.material.orient === 'weak' ? '層をはがす向き' : '層に沿う向き') + '）÷ 安全率 ' + x.sf_required + ' ＝ 許していい応力 ' + f1(x.allowable_MPa) + 'MPa',
          '実際の安全率 ' + f1(x.safety_actual) + '倍（必要 ' + x.sf_required + '倍）',
          '先のたわみ ' + f1(x.deflection_mm) + 'mm'
        ];
      });
      showResult(resB, r.servo, function (x) {
        return [
          x.servo.name + '・停動トルク ' + x.servo.stall_kgcm + 'kg·cm（' + f1(x.servo.stall_Nm) + 'N·m）',
          '支えるのに必要なトルク ' + f1(x.need_Nm) + 'N·m ＝ サーボの ' + f1(x.usage_pct) + '%（使ってよい目安は ' + x.limit_pct + '%まで）',
          'この目安で支えられる重さ 約' + x.max_mass_g_at_limit + 'g',
          x.pinch_text
        ];
      });
      showResult(rowsRes, r.cog, function (x) {
        var out = ['部品 ' + x.count + '個・合計 ' + f1(x.total_mass_g) + 'g', '重心 x=' + x.cog_mm.x + ' y=' + x.cog_mm.y + ' z=' + x.cog_mm.z + '（mm）'];
        if (x.foot) {
          out.push('足の裏の端までの余り: 前 ' + x.margin_mm.front + '・後ろ ' + x.margin_mm.back + '・左 ' + x.margin_mm.left + '・右 ' + x.margin_mm.right + '（mm）');
          if (x.tilt_deg) {
            out.push('倒れる角度の目安: 前 ' + x.tilt_deg.front + '°・後ろ ' + x.tilt_deg.back + '°・左 ' + x.tilt_deg.left + '°・右 ' + x.tilt_deg.right + '°');
            out.push('一歩出さずに立て直せる押され速さの目安: 前 ' + x.max_push_m_s.front + '・後ろ ' + x.max_push_m_s.back + '・左 ' + x.max_push_m_s.left + '・右 ' + x.max_push_m_s.right + '（m/s）');
          }
          if (x.push) out.push('押される速さ ' + x.push.speed_m_s + 'm/s のとき、重心の ' + f1(x.push.capture_offset_mm) + 'mm 先に足を置く必要（余りの最小 ' + x.push.min_margin_mm + 'mm）');
        } else out.push('足の裏の大きさを入れると、倒れにくさも出ます。');
        return out;
      });
    }
    refreshAll();
  }

  function materialTable() {
    var wrap = el('div', 'tbl-wrap');
    var t = el('table', 'mat-table');
    var cap = el('caption', null, 'Bambu Lab 公式の試験データ（標準の試験片）。弱い向き＝層をはがす向き(Z)、沿う向き＝XY。横にスクロールできます');
    t.appendChild(cap);
    var head = el('tr');
    ['材料', '曲げ強さ MPa（弱い／沿う）', '弱い向き÷沿う向き', '曲げ弾性率 MPa（弱い／沿う）', '衝撃 kJ/m²', '熱で変形し始める温度 ℃'].forEach(function (h) { head.appendChild(el('th', null, h)); });
    t.appendChild(head);
    C.MATERIALS.forEach(function (m) {
      var r = el('tr');
      [m.name, m.strengthWeak + ' ／ ' + m.strengthAlong, C.weakPct(m) + '%', m.modWeak + ' ／ ' + m.modAlong, String(m.impact), String(m.hdt)].forEach(function (c, i) { r.appendChild(el(i === 0 ? 'th' : 'td', null, c)); });
      t.appendChild(r);
    });
    wrap.appendChild(t);
    wrap.appendChild(el('p', 'hint', '実際の部品は、形や壁の厚さで、この表よりもっと弱くなることがあります。出典: Bambu Lab の試験データ（PLA Basic・PETG HF・ABS）。'));
    return wrap;
  }

  root.C3DCalcView = { render: render, materialTable: materialTable };
})(window);
