// COCOMI3D設計ノート - 写真への矢印書き込み（指・マウス・ペン）。
// 「矢印を引く」: なぞった所に矢印。「動かす・拡大」: 1本指で移動。2本指（ピンチ）とマウスホイールはどちらのモードでも拡大縮小。
// 選んだ矢印の両端の丸をつまむと位置を直せる。指で隠れないよう、なぞっている間は左上に拡大鏡を出す。
'use strict';
(function (root) {
  var M = root.C3DModel, D = root.C3DDraw;
  var S = null; // 開いている間の状態

  function $(id) { return document.getElementById(id); }

  function open(opts) {
    close(true);
    var canvas = $('edCanvas');
    S = {
      note: opts.note, photo: opts.photo, img: opts.img,
      onChange: opts.onChange || function () {}, onEdit: opts.onEdit || function () {},
      canvas: canvas, ctx: canvas.getContext('2d'), wrap: $('edWrap'),
      mode: 'draw', view: { scale: 1, ox: 0, oy: 0 }, fit: 1,
      pointers: new Map(), act: null, selected: null, boxes: {}, loupe: null, raf: 0
    };
    bind();
    setMode(opts.photo.dims && opts.photo.dims.length ? 'draw' : 'draw');
    resize();
    fitView();
    renderList();
    hint();
  }

  function close(silent) {
    if (!S) return;
    unbind();
    S = null;
    void silent;
  }

  var handlers = {};
  function bind() {
    var c = S.canvas;
    handlers.down = onDown; handlers.move = onMove; handlers.up = onUp; handlers.wheel = onWheel; handlers.resize = function () { resize(); draw(); };
    c.addEventListener('pointerdown', handlers.down);
    c.addEventListener('pointermove', handlers.move);
    c.addEventListener('pointerup', handlers.up);
    c.addEventListener('pointercancel', handlers.up);
    c.addEventListener('wheel', handlers.wheel, { passive: false });
    window.addEventListener('resize', handlers.resize);
  }
  function unbind() {
    var c = S.canvas;
    c.removeEventListener('pointerdown', handlers.down);
    c.removeEventListener('pointermove', handlers.move);
    c.removeEventListener('pointerup', handlers.up);
    c.removeEventListener('pointercancel', handlers.up);
    c.removeEventListener('wheel', handlers.wheel);
    window.removeEventListener('resize', handlers.resize);
  }

  function setMode(m) {
    if (!S) return;
    S.mode = m;
    ['edModeDraw', 'edModePan'].forEach(function (id) {
      var b = $(id); b.setAttribute('aria-checked', String(b.getAttribute('data-mode') === m));
    });
    hint();
  }
  function hint() {
    if (!S) return;
    $('edHint').textContent = S.mode === 'draw'
      ? '寸法の始まりから終わりまで、指でなぞって離すと矢印になります（2本指で拡大）'
      : '1本指で写真を動かす・2本指で拡大縮小。矢印は「矢印を引く」に切り替えてね';
  }

  function resize() {
    if (!S) return;
    var r = S.wrap.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    S.dpr = dpr; S.w = Math.max(1, r.width); S.h = Math.max(1, r.height);
    S.canvas.width = Math.round(S.w * dpr); S.canvas.height = Math.round(S.h * dpr);
    var p = S.photo;
    S.fit = Math.min(S.w / p.width, S.h / p.height) * 0.94;
  }
  function fitView() {
    if (!S) return;
    var p = S.photo;
    S.view.scale = S.fit;
    S.view.ox = (S.w - p.width * S.fit) / 2;
    S.view.oy = (S.h - p.height * S.fit) / 2;
    draw();
  }
  function zoomAt(f, sx, sy) {
    var v = S.view;
    var ns = Math.max(S.fit * 0.5, Math.min(S.fit * 12, v.scale * f));
    f = ns / v.scale;
    v.ox = sx - (sx - v.ox) * f; v.oy = sy - (sy - v.oy) * f; v.scale = ns;
    draw();
  }
  function zoomBy(f) { if (S) zoomAt(f, S.w / 2, S.h / 2); }

  function toImg(sx, sy) { return { x: (sx - S.view.ox) / S.view.scale, y: (sy - S.view.oy) / S.view.scale }; }
  function toScr(ix, iy) { return { x: ix * S.view.scale + S.view.ox, y: iy * S.view.scale + S.view.oy }; }
  function local(e) { var r = S.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function clampImg(pt) { return { x: Math.max(0, Math.min(S.photo.width, pt.x)), y: Math.max(0, Math.min(S.photo.height, pt.y)) }; }

  // 水平・垂直に近いときはまっすぐにそろえる（4°以内）
  function snap(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var ang = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI);
    if (ang < 4 || ang > 176) return { x: b.x, y: a.y };
    if (Math.abs(ang - 90) < 4) return { x: a.x, y: b.y };
    return b;
  }

  function findDim(id) {
    var ds = S.photo.dims || [];
    for (var i = 0; i < ds.length; i++) if (ds[i].id === id) return ds[i];
    return null;
  }

  function hitHandle(sp) {
    if (!S.selected) return null;
    var d = findDim(S.selected);
    if (!d) return null;
    var r = 26;
    var a = toScr(d.x1, d.y1), b = toScr(d.x2, d.y2);
    if (Math.hypot(sp.x - a.x, sp.y - a.y) < r) return { dim: d, end: 1 };
    if (Math.hypot(sp.x - b.x, sp.y - b.y) < r) return { dim: d, end: 2 };
    return null;
  }
  function hitLabel(sp) {
    var ip = toImg(sp.x, sp.y);
    var ids = Object.keys(S.boxes);
    for (var i = ids.length - 1; i >= 0; i--) {
      var b = S.boxes[ids[i]];
      if (ip.x >= b.x && ip.x <= b.x + b.w && ip.y >= b.y && ip.y <= b.y + b.h) return findDim(ids[i]);
    }
    // 線の近く
    var best = null, bestD = 18;
    (S.photo.dims || []).forEach(function (d) {
      var a = toScr(d.x1, d.y1), c = toScr(d.x2, d.y2);
      var L = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      var t = Math.max(0, Math.min(1, ((sp.x - a.x) * (c.x - a.x) + (sp.y - a.y) * (c.y - a.y)) / (L * L)));
      var dist = Math.hypot(sp.x - (a.x + t * (c.x - a.x)), sp.y - (a.y + t * (c.y - a.y)));
      if (dist < bestD) { bestD = dist; best = d; }
    });
    return best;
  }

  function onDown(e) {
    if (!S) return;
    e.preventDefault();
    try { S.canvas.setPointerCapture(e.pointerId); } catch (x) { /* 無視 */ }
    var sp = local(e);
    S.pointers.set(e.pointerId, sp);
    if (S.pointers.size === 2) {
      // 2本指: 描きかけは取り消してピンチへ
      var pts = Array.from(S.pointers.values());
      S.act = { type: 'pinch', d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1, s0: S.view.scale,
        c0: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }, o0: { x: S.view.ox, y: S.view.oy } };
      S.loupe = null; draw();
      return;
    }
    if (S.pointers.size > 2) return;
    var h = hitHandle(sp);
    if (h) { S.act = { type: 'handle', h: h, start: sp, moved: false }; S.loupe = sp; draw(); return; }
    var hit = hitLabel(sp);
    if (hit) { S.act = { type: 'tapdim', dim: hit, start: sp, o0: { x: S.view.ox, y: S.view.oy } }; return; }
    if (S.mode === 'draw') {
      var ip = clampImg(toImg(sp.x, sp.y));
      S.act = { type: 'draw', a: ip, b: ip, start: sp };
      S.selected = null; S.loupe = sp; draw();
    } else {
      S.act = { type: 'pan', start: sp, o0: { x: S.view.ox, y: S.view.oy } };
    }
  }

  function onMove(e) {
    if (!S || !S.pointers.has(e.pointerId)) return;
    e.preventDefault();
    var sp = local(e);
    S.pointers.set(e.pointerId, sp);
    var a = S.act;
    if (!a) return;
    if (a.type === 'pinch' && S.pointers.size >= 2) {
      var pts = Array.from(S.pointers.values());
      var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      var c = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      var ns = Math.max(S.fit * 0.5, Math.min(S.fit * 12, a.s0 * d / a.d0));
      var f = ns / a.s0;
      S.view.scale = ns;
      S.view.ox = c.x - (a.c0.x - a.o0.x) * f;
      S.view.oy = c.y - (a.c0.y - a.o0.y) * f;
      draw();
    } else if (a.type === 'pan' || (a.type === 'tapdim' && S.mode === 'pan')) {
      if (a.type === 'tapdim' && Math.hypot(sp.x - a.start.x, sp.y - a.start.y) < 8) return;
      if (a.type === 'tapdim') { a.type = 'pan'; }
      S.view.ox = a.o0.x + sp.x - a.start.x; S.view.oy = a.o0.y + sp.y - a.start.y;
      draw();
    } else if (a.type === 'tapdim' && S.mode === 'draw') {
      // ラベルの上から描き始めたとき（離れたら描く扱い）
      if (Math.hypot(sp.x - a.start.x, sp.y - a.start.y) > 10) {
        var ip0 = clampImg(toImg(a.start.x, a.start.y));
        S.act = { type: 'draw', a: ip0, b: ip0, start: a.start };
        S.selected = null;
        onMove(e);
      }
    } else if (a.type === 'draw') {
      a.b = snap(a.a, clampImg(toImg(sp.x, sp.y)));
      S.loupe = sp; draw();
    } else if (a.type === 'handle') {
      var ip = clampImg(toImg(sp.x, sp.y));
      var dm = a.h.dim;
      if (a.h.end === 1) { var p1 = snap({ x: dm.x2, y: dm.y2 }, ip); dm.x1 = p1.x; dm.y1 = p1.y; }
      else { var p2 = snap({ x: dm.x1, y: dm.y1 }, ip); dm.x2 = p2.x; dm.y2 = p2.y; }
      a.moved = true; S.loupe = sp; draw();
    }
  }

  function onUp(e) {
    if (!S) return;
    S.pointers.delete(e.pointerId);
    var a = S.act;
    if (a && a.type === 'pinch') { if (S.pointers.size === 0) S.act = null; return; }
    S.act = null; S.loupe = null;
    if (!a) { draw(); return; }
    if (a.type === 'draw') {
      var sa = toScr(a.a.x, a.a.y), sb = toScr(a.b.x, a.b.y);
      if (Math.hypot(sb.x - sa.x, sb.y - sa.y) >= 14) {
        var d = M.newDim(S.note, { x1: a.a.x, y1: a.a.y, x2: a.b.x, y2: a.b.y });
        if (root.C3DApp && root.C3DApp.lastDimDefaults) {
          var df = root.C3DApp.lastDimDefaults();
          d.tool = df.tool || d.tool;
        }
        S.photo.dims.push(d);
        S.selected = d.id;
        draw(); renderList();
        S.onChange();
        S.onEdit(d, true);
      } else draw();
    } else if (a.type === 'handle') {
      draw();
      if (a.moved) S.onChange(); else S.onEdit(a.h.dim, false);
    } else if (a.type === 'tapdim') {
      S.selected = a.dim.id; draw();
      S.onEdit(a.dim, false);
    } else draw();
  }

  function onWheel(e) {
    if (!S) return;
    e.preventDefault();
    var sp = local(e);
    zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, sp.x, sp.y);
  }

  function draw() {
    if (!S) return;
    var ctx = S.ctx, v = S.view, dpr = S.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0f1d24';
    ctx.fillRect(0, 0, S.canvas.width, S.canvas.height);
    ctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.ox, dpr * v.oy);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(S.img, 0, 0, S.photo.width, S.photo.height);
    // 画面上の線の太さを約2.4pxに保つ（拡大しても縮小しても文字が読める大きさ）
    var fix = 2.4 / (D.baseSize(S.photo) * v.scale);
    S.boxes = {};
    (S.photo.dims || []).forEach(function (d) {
      S.boxes[d.id] = D.drawDim(ctx, S.photo, d, { scaleFix: fix, selected: d.id === S.selected, handles: d.id === S.selected });
    });
    var a = S.act;
    if (a && a.type === 'draw') {
      D.drawDim(ctx, S.photo, { no: S.note.dimSeq + 1, x1: a.a.x, y1: a.a.y, x2: a.b.x, y2: a.b.y, value: null, kind: 'outer', priority: 'must' }, { scaleFix: fix, selected: true });
    }
    if (S.loupe) drawLoupe(S.loupe, fix);
  }

  function drawLoupe(sp, fix) {
    var ctx = S.ctx, dpr = S.dpr;
    var R = 62, cx = R + 12, cy = R + 12;
    if (sp.x < R * 2 + 40 && sp.y < R * 2 + 40) cx = S.w - R - 12; // 指の真下に重ならないよう
    var z = S.view.scale * 3;
    var ip = toImg(sp.x, sp.y);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.closePath();
    ctx.fillStyle = '#000'; ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (cx - ip.x * z), dpr * (cy - ip.y * z));
    ctx.drawImage(S.img, 0, 0, S.photo.width, S.photo.height);
    var a = S.act;
    (S.photo.dims || []).forEach(function (d) { D.drawDim(ctx, S.photo, d, { scaleFix: fix / 3, selected: d.id === S.selected }); });
    if (a && a.type === 'draw') D.drawDim(ctx, S.photo, { no: S.note.dimSeq + 1, x1: a.a.x, y1: a.a.y, x2: a.b.x, y2: a.b.y, value: null, kind: 'outer', priority: 'must' }, { scaleFix: fix / 3, selected: true });
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx + 12, cy); ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy + 12); ctx.stroke();
    ctx.restore();
  }

  function renderList() {
    if (!S) return;
    var box = $('edDimList');
    box.textContent = '';
    var ds = (S.photo.dims || []).slice().sort(function (a, b) { return a.no - b.no; });
    if (!ds.length) {
      var p = document.createElement('span'); p.className = 'none'; p.textContent = 'この写真の寸法: まだありません';
      box.appendChild(p); return;
    }
    ds.forEach(function (d) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = M.dimPriority(d) === 'ai' ? 'ai' : (M.dimPriority(d) === 'pending' ? 'pend' : '');
      b.textContent = D.labelText(d);
      b.setAttribute('aria-label', '寸法 ' + D.labelText(d) + ' を直す');
      b.addEventListener('click', function () { if (!S) return; S.selected = d.id; draw(); S.onEdit(d, false); });
      box.appendChild(b);
    });
  }

  function deselect() { if (S) { S.selected = null; draw(); } }

  root.C3DEditor = { open: open, close: close, setMode: setMode, zoomBy: zoomBy, fitView: fitView, redraw: function () { draw(); renderList(); },
    deselect: deselect, isOpen: function () { return !!S; }, state: function () { return S; } };
})(window);
