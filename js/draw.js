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
      [[d.x1, d.y1], [d.x2, d.y2]].forEach(function (pt) {
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], s * 3.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245,158,11,.35)';
        ctx.fill();
        ctx.lineWidth = Math.max(1, s * 0.6);
        ctx.strokeStyle = COLORS.sel;
        ctx.stroke();
      });
    }
    ctx.restore();
    return box;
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
    return new Promise(function (resolve, reject) {
      c.toBlob(function (b) { if (b) resolve(b); else reject(new Error('画像を作れませんでした')); }, 'image/png');
    });
  }

  root.C3DDraw = { drawDim: drawDim, renderAnnotated: renderAnnotated, labelText: labelText, baseSize: baseSize, COLORS: COLORS };
})(window);
