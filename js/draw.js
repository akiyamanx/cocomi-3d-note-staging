// COCOMI3D設計ノート - 写真に矢印と寸法を描く（編集画面と、ZIPに入れる矢印入りPNGで共通）。
// 座標はすべて「写真の画素」。変えちゃダメは赤、相談すれば変えてOKは青、まだ測ってない・未回答は紫。
'use strict';
(function (root) {
  var M = root.C3DModel;
  var COLORS = { must: '#d62828', ai: '#1d4ed8', pending: '#7c3aed', sel: '#f59e0b' };
  var SUFFIX = { fixed: '', ask: '（相談OK）', unmeasured: '（未測定）', '': '（未回答）' };

  function baseSize(photo) { return Math.max(2.5, Math.max(photo.width, photo.height) / 320); }

  function labelText(d) {
    var v = d.value == null ? '?' : (Math.round(d.value * 100) / 100) + 'mm';
    return M.circled(d.no) + ' ' + v + ' ' + M.dimKindLabel(d.kind) + SUFFIX[M.dimFlex(d)];
  }

  function arrowHead(ctx, x, y, ang, len) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * Math.cos(ang - 0.42), y - len * Math.sin(ang - 0.42));
    ctx.lineTo(x - len * Math.cos(ang + 0.42), y - len * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
  }

  // 描いたラベルの範囲を返す（タップ判定用）
  function drawDim(ctx, photo, d, opts) {
    opts = opts || {};
    var s = baseSize(photo) * (opts.scaleFix || 1);
    var color = opts.selected ? COLORS.sel : COLORS[M.dimPriority(d) === 'pending' ? 'pending' : M.dimPriority(d)];
    var ang = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
    var lenPx = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
    var head = Math.min(s * 5, lenPx / 3);
    ctx.save();
    ctx.lineCap = 'round';
    // 白いふち → 色の線（どんな写真でも見えるように）
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.lineWidth = s * 2.4;
    ctx.beginPath(); ctx.moveTo(d.x1, d.y1); ctx.lineTo(d.x2, d.y2); ctx.stroke();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = s;
    ctx.beginPath(); ctx.moveTo(d.x1, d.y1); ctx.lineTo(d.x2, d.y2); ctx.stroke();
    if (lenPx > 4) { arrowHead(ctx, d.x2, d.y2, ang, head); arrowHead(ctx, d.x1, d.y1, ang + Math.PI, head); }
    // ラベル（線の真ん中の少し上）
    var text = labelText(d);
    var fs = Math.round(s * 6.5);
    ctx.font = '700 ' + fs + 'px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif';
    var tw = ctx.measureText(text).width;
    var mx = (d.x1 + d.x2) / 2, my = (d.y1 + d.y2) / 2;
    var nx = -Math.sin(ang), ny = Math.cos(ang);
    if (ny > 0) { nx = -nx; ny = -ny; } // いつも上側に
    var off = fs * 1.1;
    var cx = mx + nx * off, cy = my + ny * off;
    var pad = fs * 0.35;
    var box = { x: cx - tw / 2 - pad, y: cy - fs / 2 - pad, w: tw + pad * 2, h: fs + pad * 2 };
    ctx.fillStyle = 'rgba(255,255,255,.93)';
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, s * 0.5);
    roundRect(ctx, box.x, box.y, box.w, box.h, fs * 0.3);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + fs * 0.04);
    if (opts.handles) {
      // 端の「つかみ」（v0.6.2）: 見た目は細い輪（矢印の先と下の写真が見える）。つかめる範囲は見えない当たり判定で広い（editor.js）
      [[d.x1, d.y1, 1], [d.x2, d.y2, 2]].forEach(function (pt) {
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(pt[0], pt[1], s * 2.7, 0, Math.PI * 2);
        ctx.lineWidth = s * 1.9; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.stroke();
        ctx.lineWidth = s * 0.9; ctx.strokeStyle = COLORS.sel; ctx.stroke();
        ctx.beginPath(); ctx.arc(pt[0], pt[1], s * 0.55, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.sel; ctx.fill();
      });
    }
    ctx.restore();
    return box;
  }

  // ---------- v0.6.0: ピンと枠（しるし）。必ずズレNGは「ぬりつぶし＋実線」、AIおまかせは「点線のふちだけ」 ----------
  var MARK_HEX = { pink: '#ec4899', orange: '#f97316', yellow: '#eab308', green: '#16a34a', sky: '#0ea5e9', purple: '#9333ea', white: '#ffffff', black: '#111111' };
  function markColor(m) { return MARK_HEX[m.color] || (m.priority === 'ai' ? MARK_HEX.sky : MARK_HEX.pink); }
  function markCaption(m, i) { return M.markLetter(i) + (m.label ? ' ' + m.label : '') + (m.priority === 'ai' ? '（おまかせ）' : '（ズレNG）'); }
  // しるしの当たり判定に使う「中心」と「ハンドルの位置」（写真の画素）
  function markHandle(m) {
    if (m.shape === 'circle') return { x: m.x + m.r, y: m.y };
    if (m.shape === 'rect') return { x: m.x + m.w, y: m.y + m.h };
    return null;
  }
  // ピン（点）の見た目の大きさ（v0.6.1）: 画面の上では、拡大しても縮小しても同じ大きさ。
  // 書き出した写真（_arrows.png）では、写真の大きさに合わせて、今までの印の半分くらいの小ささにする。
  function pointUnit(photo, opts) {
    if (opts.scaleFix) return baseSize(photo) * opts.scaleFix;   // 画面: 1 ≒ 2.4 画面画素
    return Math.max(1, Math.max(photo.width, photo.height) / 1100);
  }
  function drawPointMark(ctx, photo, m, must, color, opts) {
    var u = pointUnit(photo, opts);
    var lw = (must ? 1.1 : 0.9) * u;
    function cross(gap, len) {
      ctx.beginPath();
      ctx.moveTo(m.x - gap - len, m.y); ctx.lineTo(m.x - gap, m.y);
      ctx.moveTo(m.x + gap, m.y); ctx.lineTo(m.x + gap + len, m.y);
      ctx.moveTo(m.x, m.y - gap - len); ctx.lineTo(m.x, m.y - gap);
      ctx.moveTo(m.x, m.y + gap); ctx.lineTo(m.x, m.y + gap + len);
    }
    var gap = 1.7 * u, len = 4.2 * u;
    ctx.setLineDash([]);
    // 白いふち（どんな色の写真の上でも見えるように）→ 色の細い十字
    cross(gap, len); ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = lw + 1.5 * u; ctx.stroke();
    cross(gap, len); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.setLineDash(must ? [] : [1.6 * u, 1.1 * u]); ctx.stroke();
    ctx.setLineDash([]);
    // まん中の小さな点（中心の写真は見えるように、ほんの少しだけ）
    ctx.beginPath(); ctx.arc(m.x, m.y, 0.85 * u, 0, Math.PI * 2);
    if (must) { ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 0.5 * u; ctx.stroke(); }
    else { ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 0.7 * u; ctx.stroke(); }
    return u;
  }
  function drawMark(ctx, photo, m, index, opts) {
    opts = opts || {};
    var s = baseSize(photo) * (opts.scaleFix || 1);
    var color = markColor(m), must = m.priority !== 'ai';
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var lw = must ? s * 1.5 : s;
    function path() {
      ctx.beginPath();
      if (m.shape === 'circle') ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      else ctx.rect(m.x, m.y, m.w, m.h);
    }
    var pu = null;
    if (m.shape === 'point') {
      pu = drawPointMark(ctx, photo, m, must, color, opts);
    } else {
      if (must) { path(); ctx.fillStyle = hexA(color, 0.2); ctx.fill(); }
      // 白いふち → 色の線
      path(); ctx.setLineDash([]); ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = lw + s * 1.6; ctx.stroke();
      path(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.setLineDash(must ? [] : [s * 3, s * 2]); ctx.stroke();
      ctx.setLineDash([]);
      // 中心
      if (m.shape === 'circle') {
        ctx.beginPath(); ctx.arc(m.x, m.y, s * 0.9, 0, Math.PI * 2);
        if (must) { ctx.fillStyle = color; ctx.fill(); } else { ctx.strokeStyle = color; ctx.lineWidth = s * 0.7; ctx.stroke(); }
      }
    }
    // ふだ（A 目（ズレNG））
    var text = markCaption(m, index);
    var fs = Math.round(pu ? pu * 4.6 : s * 5.6);          // ピンのふだは少し小さめ
    ctx.font = '700 ' + fs + 'px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif';
    var tw = ctx.measureText(text).width, pad = fs * 0.35;
    var box;
    if (pu) {
      // ピン: ふだは右上にずらして置く（印の場所と、その下の写真をかくさない）。はしでは左や下へよける
      var bw = tw + pad * 2, bh = fs + pad * 2, gap2 = pu * 7.5;
      var bx = m.x + gap2, by = m.y - gap2 - bh;
      if (bx + bw > photo.width) bx = m.x - gap2 - bw;
      if (by < 0) by = m.y + gap2;
      bx = Math.max(0, Math.min(photo.width - bw, bx)); by = Math.max(0, Math.min(photo.height - bh, by));
      box = { x: bx, y: by, w: bw, h: bh };
      // ふだと印をつなぐ細い線
      var lx = bx >= m.x ? bx : bx + bw, ly = by + bh / 2 < m.y ? by + bh : by;
      ctx.beginPath(); ctx.moveTo(m.x + (bx >= m.x ? pu * 2.2 : -pu * 2.2), m.y + (ly > m.y ? pu * 2.2 : -pu * 2.2)); ctx.lineTo(lx, ly);
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = pu * 1.6; ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = pu * 0.7; ctx.stroke();
    } else {
      var ax = m.x, ay = m.shape === 'circle' ? m.y - m.r : m.y;
      var bx2 = Math.max(0, Math.min(photo.width - tw - pad * 2, ax - (m.shape === 'rect' ? 0 : (tw + pad * 2) / 2)));
      var by2 = Math.max(0, ay - fs - pad * 2 - s);
      box = { x: bx2, y: by2, w: tw + pad * 2, h: fs + pad * 2 };
    }
    ctx.fillStyle = must ? color : 'rgba(255,255,255,.93)';
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, pu ? pu * 0.5 : s * 0.5);
    roundRect(ctx, box.x, box.y, box.w, box.h, fs * 0.3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = must ? (m.color === 'white' || m.color === 'yellow' ? '#111' : '#fff') : color;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, box.x + pad, box.y + box.h / 2 + fs * 0.04);
    if (opts.handles) {
      // 選んでいる印: まん中をかくさない、細い輪（つかむ所は見えない当たり判定で広い）
      var hr = pu ? pu * 6.5 : s * 3.2;
      ctx.beginPath(); ctx.arc(m.x, m.y, hr, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(1, (pu || s) * 0.8); ctx.strokeStyle = COLORS.sel; ctx.setLineDash([]); ctx.stroke();
      var hp = markHandle(m);
      if (hp) { ctx.beginPath(); ctx.arc(hp.x, hp.y, s * 3.4, 0, Math.PI * 2); ctx.fillStyle = 'rgba(245,158,11,.55)'; ctx.fill(); ctx.stroke(); }
    }
    ctx.restore();
    return box;
  }
  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 矢印入りのPNG（写真と同じ大きさ）を作る
  function renderAnnotated(img, photo) {
    var c = document.createElement('canvas');
    c.width = photo.width; c.height = photo.height;
    var ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, photo.width, photo.height);
    (photo.dims || []).forEach(function (d) { drawDim(ctx, photo, d); });
    var mk = M.photoExtras(photo).marks;
    if (mk) mk.forEach(function (m, i) { drawMark(ctx, photo, m, i); });
    return new Promise(function (resolve, reject) {
      c.toBlob(function (b) { if (b) resolve(b); else reject(new Error('画像を作れませんでした')); }, 'image/png');
    });
  }

  root.C3DDraw = { drawMark: drawMark, markColor: markColor, markHandle: markHandle, markCaption: markCaption, MARK_HEX: MARK_HEX, drawDim: drawDim, renderAnnotated: renderAnnotated, labelText: labelText, baseSize: baseSize, COLORS: COLORS };
})(window);
