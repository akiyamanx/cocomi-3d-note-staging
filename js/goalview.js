// COCOMI3D設計ノート - 「1 合格条件」と「4 確かめる」の画面。
// 入れた文字は textContent だけで表示する（innerHTML は使わない）。保存は app.js の touch() に任せる。
'use strict';
(function (root) {
  var M = root.C3DModel, C = root.C3DCalc;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function $(id) { return document.getElementById(id); }

  // ---------- 1 合格条件 ----------
  function renderGoal(api) {
    var n = api.note(); if (!n) return;
    n.brief = M.normalizeBrief(n.brief);
    var b = n.brief;
    var pu = $('gaPurpose'), us = $('gaUsage');
    pu.value = b.purpose; us.value = b.usage;
    pu.oninput = function () { b.purpose = pu.value.slice(0, 500); api.touch(); status(); };
    us.oninput = function () { b.usage = us.value.slice(0, 500); api.touch(); status(); };
    $('gaAddCrit').onclick = function () {
      if (b.criteria.length >= 20) { api.toast('基準は20個までです'); return; }
      b.criteria.push({ id: M.uid('crit'), text: '', how: '' });
      api.touch(); list(); status(); var lis = $('gaCriteria').querySelectorAll('li.crit'); if (lis.length) lis[lis.length - 1].querySelector('textarea').focus();
    };
    function status() {
      var empty = M.briefIsEmpty(b);
      var cnt = b.criteria.filter(function (c) { return c.text.trim(); }).length;
      $('gaStatus').textContent = empty ? 'まだ何も書かれていません。仕様書には「合格条件: 未回答」と出ます。'
        : (cnt ? '合格の基準 ' + cnt + ' 個。仕様書の最初に入ります。' : '合格の基準がまだ0個です。「こうなったら合格」を1つ足しておくと、試作のとき見比べやすいよ。');
    }
    function list() {
      var ol = $('gaCriteria'); ol.textContent = '';
      b.criteria.forEach(function (c, i) {
        var li = el('li', 'crit');
        var t = el('textarea'); t.rows = 2; t.maxLength = 200; t.value = c.text; t.placeholder = '例: ふたが手で押すだけではまる';
        t.setAttribute('aria-label', '合格の基準 ' + (i + 1));
        t.addEventListener('input', function () { c.text = t.value.slice(0, 200); api.touch(); status(); });
        var h = el('textarea'); h.rows = 1; h.maxLength = 200; h.value = c.how; h.placeholder = 'どうやって確かめる？（例: ノギスで測る）';
        h.setAttribute('aria-label', '合格の基準 ' + (i + 1) + ' の確かめ方');
        h.addEventListener('input', function () { c.how = h.value.slice(0, 200); api.touch(); });
        var d = el('button', 'btn danger', '消す'); d.type = 'button'; d.setAttribute('aria-label', '合格の基準 ' + (i + 1) + ' を消す');
        d.addEventListener('click', function () {
          if ((c.text.trim() || c.how.trim()) && !confirm('この基準を消します。よろしいですか？')) return;
          b.criteria = b.criteria.filter(function (x) { return x !== c; }); api.touch(); list(); status();
        });
        li.appendChild(t); li.appendChild(h); li.appendChild(d);
        ol.appendChild(li);
      });
      if (!b.criteria.length) ol.appendChild(el('li', 'empty', 'まだ基準がありません。「＋ 基準を足す」を押してね。'));
    }
    list(); status();
  }

  // ---------- 4 確かめる ----------
  function renderChecks(api) {
    var n = api.note(); if (!n) return;
    n.checks = M.normalizeChecks(n.checks);
    var host = $('ckList'); host.textContent = '';
    M.CHECK_DEFS.forEach(function (def) {
      var c = n.checks[def.id]; if (!c) return;
      var card = el('section', 'card ck-card'); card.setAttribute('aria-label', def.title);
      var head = el('div', 'row between');
      head.appendChild(el('h3', 'ck-title', def.icon + ' ' + def.title));
      var rm = el('button', 'btn danger', 'このブロックを外す'); rm.type = 'button';
      rm.addEventListener('click', function () {
        var has = Object.keys(c.items).some(function (k) { return c.items[k].text || c.items[k].st; }) || c.memo;
        if (has && !confirm('「' + def.title + '」の書き込みを消します。よろしいですか？')) return;
        delete n.checks[def.id]; api.touch(); renderChecks(api);
      });
      head.appendChild(rm);
      card.appendChild(head);
      card.appendChild(el('p', 'hint', def.intro));
      def.items.forEach(function (it) {
        var x = c.items[it.id];
        var f = el('div', 'field'); var id = 'ck_' + def.id + '_' + it.id;
        var lab = el('label', 'lbl', it.q); lab.htmlFor = id; f.appendChild(lab);
        if (it.type === 'st') {
          var sel = el('select'); sel.id = id;
          M.CHECK_STATES.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
          sel.value = x.st;
          sel.addEventListener('change', function () { x.st = sel.value; api.touch(); mark(); });
          f.appendChild(sel);
          var tx = el('input'); tx.type = 'text'; tx.maxLength = 300; tx.value = x.text; tx.placeholder = 'どこでぶつかる？ 気づいたことなど（あれば）';
          tx.setAttribute('aria-label', it.q + ' のメモ');
          tx.addEventListener('input', function () { x.text = tx.value.slice(0, 300); api.touch(); });
          f.appendChild(tx);
        } else {
          var ta = el('textarea'); ta.id = id; ta.rows = 2; ta.maxLength = 500; ta.value = x.text; ta.placeholder = it.ph || '';
          ta.addEventListener('input', function () { x.text = ta.value.slice(0, 500); api.touch(); });
          f.appendChild(ta);
        }
        card.appendChild(f);
      });
      function mark() { /* 状態の見た目は select の文字で足りる */ }
      if (def.id === 'load') card.appendChild(loadLink(n, api));
      else card.appendChild(el('p', 'notice-line', '⚠ ぶつからなくても、強さが足りるとは限りません。力がかかる所は「力がかかるところのチェック」と「お試し計算」も見てね。'));
      var mf = el('div', 'field'); var ml = el('label', 'lbl', 'メモ'); ml.htmlFor = 'ck_' + def.id + '_memo'; mf.appendChild(ml);
      var mt = el('textarea'); mt.id = 'ck_' + def.id + '_memo'; mt.rows = 2; mt.maxLength = 500; mt.value = c.memo;
      mt.addEventListener('input', function () { c.memo = mt.value.slice(0, 500); api.touch(); });
      mf.appendChild(mt); card.appendChild(mf);
      host.appendChild(card);
    });
    if (!Object.keys(n.checks).length) host.appendChild(el('p', 'empty', 'まだ足したブロックはありません。必要なものを下のボタンで足してね。'));
    var add = $('ckAdd'); add.textContent = '';
    var left = M.CHECK_DEFS.filter(function (d) { return !n.checks[d.id]; });
    left.forEach(function (def) {
      var b = el('button', 'btn', '＋ ' + def.icon + ' ' + def.title); b.type = 'button'; b.setAttribute('data-add-check', def.id);
      b.addEventListener('click', function () { n.checks[def.id] = M.newCheck(def.id); api.touch(); renderChecks(api); var f = $('ck_' + def.id + '_' + def.items[0].id); if (f) f.focus(); });
      add.appendChild(b);
    });
    if (!left.length) add.appendChild(el('span', 'hint', '3つとも足してあります。'));
  }

  // 力がかかるチェック → お試し計算の結果へのつながり
  function loadLink(n, api) {
    var box = el('div', 'ck-link');
    var r = C ? C.runAll(n.calc) : {};
    var parts = [];
    if (r.bend && r.bend.ok) parts.push('曲げ「' + r.bend.judge_text + '」（安全率 ' + r.bend.safety_actual + '倍）');
    if (r.servo && r.servo.ok) parts.push('サーボ「' + r.servo.judge_text + '」（使用率 ' + r.servo.usage_pct + '%）');
    box.appendChild(el('div', 'lbl', 'お試し計算とのつながり'));
    box.appendChild(el('p', 'hint', parts.length ? '今の計算結果: ' + parts.join(' / ') : 'まだ計算していません。強さの目安を見たいときは、お試し計算へ。'));
    var go = el('button', 'btn', '5 お試し計算を開く'); go.type = 'button'; go.addEventListener('click', function () { api.goTab('calc'); });
    box.appendChild(go);
    box.appendChild(el('p', 'notice-line', '⚠ 計算だけでは、安全や長持ちは証明できません。ぶつかり確認も強さの確認ではありません。試作して、測って、確かめます。'));
    return box;
  }

  root.C3DGoalView = { renderGoal: renderGoal, renderChecks: renderChecks };
})(window);
