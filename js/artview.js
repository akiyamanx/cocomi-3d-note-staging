// COCOMI3D設計ノート - アート・キャラもの向けの「ワンタップ」の選びかた（v0.6.0）。
//  ・見た目のつくり方・質感のチップ（ふだんは閉じている。選ぶと見出しの横に名前が出る）
//  ・写真ごとの向き・真似したい所のチップ、ピン・枠の数
//  ・写真の書き込み画面の「選んだピン・枠」を直すパネル
// 入れた文字は textContent だけで表示する（innerHTML は使わない）。保存は api.touch() に任せる。
'use strict';
(function (root) {
  var M = root.C3DModel, D = root.C3DDraw;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function chip(text, pressed, fn, extraCls) {
    var b = el('button', 'chip' + (extraCls ? ' ' + extraCls : ''), text); b.type = 'button';
    b.setAttribute('aria-pressed', String(!!pressed));
    b.addEventListener('click', fn);
    return b;
  }
  function setPressed(b, on) { b.setAttribute('aria-pressed', String(!!on)); }

  // 1つだけ選べて、もう一度押すと外れるチップの並び。get()/set(値 または '')
  function singleChips(list, get, set, label) {
    var wrap = el('div', 'chips'); wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-label', label);
    var btns = {};
    list.forEach(function (o) {
      btns[o[0]] = chip(o[1], get() === o[0], function () {
        var now = get();
        set(now === o[0] ? '' : o[0]);
        var cur = get();
        Object.keys(btns).forEach(function (k) { setPressed(btns[k], cur === k); });
      });
      wrap.appendChild(btns[o[0]]);
    });
    return wrap;
  }
  function multiChips(list, get, set, label) {
    var wrap = el('div', 'chips'); wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-label', label);
    var btns = {};
    list.forEach(function (o) {
      btns[o[0]] = chip(o[1], get().indexOf(o[0]) >= 0, function () {
        var cur = get().slice(), i = cur.indexOf(o[0]);
        if (i >= 0) cur.splice(i, 1); else cur.push(o[0]);
        set(cur);
        var now = get();
        Object.keys(btns).forEach(function (k) { setPressed(btns[k], now.indexOf(k) >= 0); });
      });
      wrap.appendChild(btns[o[0]]);
    });
    return wrap;
  }

  // ---------- 見た目: つくり方・質感 ----------
  function lookBadgeText(look) {
    var a = M.lookArt(look), t = [];
    if (a.buildMode) t.push(M.buildModeLabel(a.buildMode).replace(/（.*$/, ''));
    if (a.surfaceTexture) t.push(M.surfaceLabel(a.surfaceTexture));
    return t.join(' ・ ');
  }
  // ふつうの部品では開かなくてよい。選んでいるときだけ、見出しの横に名前が出る
  function lookArtSection(api, n) {
    if (!n.look || typeof n.look !== 'object') n.look = {};
    var d = el('details', 'art-details'); d.id = 'artLook';
    var sum = el('summary'); sum.appendChild(el('span', null, '🧸 つくり方・質感を選ぶ（アート・キャラもの向け）'));
    var badge = el('span', 'art-badge'); badge.id = 'artLookBadge'; sum.appendChild(badge);
    d.appendChild(sum);
    function refresh() { var t = lookBadgeText(n.look); badge.textContent = t; badge.hidden = !t; d.classList.toggle('has-value', !!t); }
    d.appendChild(el('p', 'hint', 'ふつうの機械の部品なら、ここは開かなくて大丈夫です。選ぶのは1つだけ。もう一度押すと外れます。'));
    d.appendChild(el('div', 'lbl', 'つくり方'));
    d.appendChild(singleChips(M.BUILD_MODES, function () { return n.look.buildMode || ''; }, function (v) {
      if (v) n.look.buildMode = v; else delete n.look.buildMode;
      api.touch(); refresh();
    }, 'つくり方'));
    d.appendChild(el('div', 'lbl', '表面の質感'));
    d.appendChild(singleChips(M.SURFACES, function () { return n.look.surfaceTexture || ''; }, function (v) {
      if (v) n.look.surfaceTexture = v; else delete n.look.surfaceTexture;
      api.touch(); refresh();
    }, '表面の質感'));
    refresh();
    return d;
  }

  // ---------- 写真ごと: 向き・真似したい所・ピン・枠 ----------
  function photoBadgeText(p) {
    var x = M.photoExtras(p), t = [];
    if (x.view) t.push(M.viewLabel(x.view));
    if (x.borrow) t.push('真似: ' + x.borrow.map(function (k) { return M.borrowLabel(k).replace(/・.*$/, ''); }).join('・'));
    if (x.marks) t.push('ピン・枠 ' + x.marks.length);
    return t.join(' ・ ');
  }
  function photoSection(api, p, i, onOpenPin) {
    var d = el('details', 'art-details photo-art'); d.id = 'artPhoto_' + p.id;
    var sum = el('summary'); sum.appendChild(el('span', null, '🏷 向き・真似したい所・ピン'));
    var badge = el('span', 'art-badge'); sum.appendChild(badge); d.appendChild(sum);
    function refresh() { var t = photoBadgeText(p); badge.textContent = t; badge.hidden = !t; d.classList.toggle('has-value', !!t); }
    d.appendChild(el('div', 'lbl', 'この写真は、どっちから？'));
    d.appendChild(singleChips(M.PHOTO_VIEWS, function () { return p.view || ''; }, function (v) {
      if (v) p.view = v; else delete p.view;
      api.touch(); refresh();
    }, (i + 1) + '枚目の写真の向き'));
    d.appendChild(el('div', 'lbl', '真似したい所（いくつでも）'));
    d.appendChild(multiChips(M.BORROWS, function () { return Array.isArray(p.borrow) ? p.borrow : []; }, function (v) {
      var ok = M.normalizeBorrow(v);
      if (ok.length) p.borrow = ok; else delete p.borrow;
      api.touch(); refresh();
    }, (i + 1) + '枚目の写真の真似したい所'));
    var row = el('div', 'row');
    var b = el('button', 'btn', '📍 ピン・枠を置く'); b.type = 'button'; b.setAttribute('aria-label', (i + 1) + '枚目の写真にピン・枠を置く');
    b.addEventListener('click', function () { onOpenPin(p); });
    row.appendChild(b); d.appendChild(row);
    d.appendChild(el('p', 'hint', 'ずらしたくない所に、ピン（点）・まる・しかくを置けます（2〜3か所でOK）。'));
    refresh();
    return d;
  }

  // ---------- 書き込み画面: 選んだピン・枠のパネル ----------
  var P = { api: null, photo: null, markId: '', live: null };
  function panel() { return $('markPanel'); }
  // 選んでいる間は、下のズーム・一覧・ヒントをたたんで、写真を広く見せる
  function layout(open) {
    var sc = $('screenEditor'); if (sc) sc.classList.toggle('mk-open', !!open);
    if (root.C3DEditor && root.C3DEditor.isOpen()) root.C3DEditor.relayout();
  }
  function hidePanel() { var pn = panel(); if (!pn) return; var was = !pn.hidden; pn.hidden = true; pn.textContent = ''; P.markId = ''; P.live = null; if (was) layout(false); }
  function findMark(photo, id) { return (photo.marks || []).filter(function (m) { return m.id === id; })[0] || null; }
  function redrawEditor() { if (root.C3DEditor && root.C3DEditor.isOpen()) root.C3DEditor.redraw(); }
  function maxSide(photo) { return Math.max(photo.width, photo.height, 10); }

  // m が null → 閉じる。live=true はなぞっている途中（スライダーの数字だけ更新）
  function showMark(api, photo, m, live) {
    P.api = api; P.photo = photo;
    var pn = panel(); if (!pn) return;
    if (!m) { hidePanel(); return; }
    if (live && P.markId === m.id && P.live) { P.live(); return; }
    var was = !pn.hidden;
    pn.textContent = ''; pn.hidden = false; P.markId = m.id;
    function touch() { api.touch(); redrawEditor(); }
    var i = (photo.marks || []).indexOf(m);
    pn.appendChild(el('div', 'mk-title', 'いま選んでいる: ' + M.markLetter(i) + '（' + M.markShapeLabel(m.shape) + '）'));
    var coord = el('div', 'mk-coord', M.markCoordText(m, photo)); coord.id = 'mkCoord'; pn.appendChild(coord);   // v0.6.1: 写真ではなく、この欄に座標を出す
    // 名前・決定・消す
    var r1 = el('div', 'mk-row');
    var lab = el('input'); lab.type = 'text'; lab.id = 'mkLabel'; lab.maxLength = 40; lab.value = m.label || '';
    lab.placeholder = '名前（例: 目の位置）'; lab.setAttribute('aria-label', 'ピン・枠の名前');
    lab.addEventListener('input', function () { m.label = lab.value.slice(0, 40); touch(); });
    var ok = el('button', 'btn primary', '決定'); ok.type = 'button'; ok.id = 'mkDone';
    ok.addEventListener('click', function () { if (root.C3DEditor) root.C3DEditor.selectMarkById(null); });
    var del = el('button', 'btn danger', '🗑 消す'); del.type = 'button'; del.id = 'mkDelete'; del.setAttribute('aria-label', 'このピン・枠を消す');
    del.addEventListener('click', function () {
      if (!confirm('このピン・枠を消します。よろしいですか？')) return;
      M.removeMark(photo, m.id); api.touch();
      if (root.C3DEditor) root.C3DEditor.selectMarkById(null);
      redrawEditor();
    });
    r1.appendChild(lab); r1.appendChild(ok); r1.appendChild(del); pn.appendChild(r1);
    // ズレてよいか
    var r2 = el('div', 'chips'); r2.setAttribute('role', 'group'); r2.setAttribute('aria-label', 'ズレてよいか');
    var pb = {};
    M.MARK_PRIORITIES.forEach(function (o) {
      pb[o[0]] = chip((o[0] === 'must' ? '🔒 ' : '🤖 ') + o[1], m.priority === o[0], function () {
        m.priority = o[0]; Object.keys(pb).forEach(function (k) { setPressed(pb[k], m.priority === k); }); touch();
      }, 'pri-' + o[0]);
      pb[o[0]].id = 'mkPri_' + o[0];
      r2.appendChild(pb[o[0]]);
    });
    pn.appendChild(r2);
    // 色
    var r3 = el('div', 'chips mk-colors'); r3.setAttribute('role', 'group'); r3.setAttribute('aria-label', '色');
    var cb = {};
    var auto = chip('自動', !m.color, function () { delete m.color; refreshColors(); touch(); }, 'mk-auto'); auto.id = 'mkColor_auto'; r3.appendChild(auto);
    M.MARK_COLORS.forEach(function (o) {
      var c = chip('', m.color === o[0], function () { m.color = o[0]; refreshColors(); touch(); }, 'mk-dot');
      c.id = 'mkColor_' + o[0]; c.style.background = D.MARK_HEX[o[0]]; c.setAttribute('aria-label', '色: ' + o[1]); c.title = o[1];
      cb[o[0]] = c; r3.appendChild(c);
    });
    function refreshColors() { setPressed(auto, !m.color); Object.keys(cb).forEach(function (k) { setPressed(cb[k], m.color === k); }); }
    pn.appendChild(r3);
    // 大きさ
    var live = function () { coord.textContent = M.markCoordText(m, photo); };   // 動かした・大きさを変えたら、すぐ書きかえる
    function slider(id, label, get, set, max) {
      var w = el('label', 'mk-size'); w.appendChild(el('span', null, label));
      var r = el('input'); r.type = 'range'; r.id = id; r.min = '1'; r.max = String(Math.round(max)); r.step = '1'; r.value = String(Math.round(get()));
      r.addEventListener('input', function () { set(Number(r.value)); touch(); live(); });
      w.appendChild(r);
      var prev = live; live = function () { prev(); r.value = String(Math.round(get())); };
      return w;
    }
    if (m.shape === 'circle') pn.appendChild(slider('mkSizeR', '大きさ', function () { return m.r; }, function (v) { m.r = Math.max(1, v); }, maxSide(photo) / 2));
    if (m.shape === 'rect') {
      pn.appendChild(slider('mkSizeW', 'よこ', function () { return m.w; }, function (v) { m.w = Math.max(1, Math.min(v, photo.width - m.x)); }, photo.width));
      pn.appendChild(slider('mkSizeH', 'たて', function () { return m.h; }, function (v) { m.h = Math.max(1, Math.min(v, photo.height - m.y)); }, photo.height));
    }
    P.live = live;
    // メモ
    var me = el('input'); me.type = 'text'; me.id = 'mkMemo'; me.maxLength = 300; me.value = m.memo || ''; me.placeholder = 'メモ（なくてもOK）'; me.setAttribute('aria-label', 'ピン・枠のメモ');
    me.addEventListener('input', function () { var t = me.value.slice(0, 300); if (t) m.memo = t; else delete m.memo; touch(); });
    pn.appendChild(me);
    if (!was) layout(true);
  }

  root.C3DArtView = { lookArtSection: lookArtSection, photoSection: photoSection, photoBadgeText: photoBadgeText, lookBadgeText: lookBadgeText, showMark: showMark, hidePanel: hidePanel };
})(window);
