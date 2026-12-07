// COCOMI3D設計ノート - 試作記録（第1号, 第2号…）の計算と、サンプル「ふたがはまる小物ケース」。
// ブラウザと Node(テスト) の両方で使う。画面は trialview.js。ここは「前の号を上書きしない」決まりを守る計算だけ。
'use strict';
(function (root, factory) {
  var m = factory(root.C3DModel || (typeof require === 'function' ? require('./model.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DTrial = m;
})(typeof window !== 'undefined' ? window : this, function (M) {
  function round3(x) { return Math.round(x * 1000) / 1000; }

  function sortedPrints(note) { return (note.prints || []).slice().sort(function (a, b) { return a.no - b.no; }); }
  function findPrint(note, no) {
    var l = note.prints || [];
    for (var i = 0; i < l.length; i++) if (l[i].no === Number(no)) return l[i];
    return null;
  }
  function nextNo(note) {
    var mx = 0; (note.prints || []).forEach(function (p) { if (p.no > mx) mx = p.no; });
    return mx + 1;
  }
  function label(p) { return '第' + p.no + '号'; }

  function emptyPoint(opts) {
    opts = opts || {};
    return M.normalizePoint({ label: opts.label || '', dimNo: opts.dimNo || null, designMm: opts.designMm, measuredMm: null, method: opts.method || '' });
  }

  // 最初の号。写真の寸法があれば、測る場所の下書きとして並べる（設計値＝寸法の値）
  function newPrint(note, nowIso) {
    var p = M.normalizePrint({ no: nextNo(note), createdAt: nowIso || new Date().toISOString(), criteriaSig: M.criteriaSig(note.brief) }, 0);
    p.no = nextNo(note);
    return p;
  }
  function pointsFromDims(note) {
    return M.allDims(note).filter(function (x) { return x.dim.value != null; }).slice(0, 40).map(function (x) {
      return emptyPoint({ label: M.circled(x.dim.no) + ' ' + M.dimKindLabel(x.dim.kind), dimNo: x.dim.no, designMm: x.dim.value, method: 'caliper' });
    });
  }

  // 次の号。前の号の条件と測る場所を写して、測った値・見立て・メモは空にする。前の号は固定する（上書きしない）。
  function addNextPrint(note, nowIso) {
    var now = nowIso || new Date().toISOString();
    var list = sortedPrints(note);
    var prev = list.length ? list[list.length - 1] : null;
    var p = newPrint(note, now);
    if (prev) {
      p.material = prev.material; p.orientation = prev.orientation; p.settings = prev.settings;
      p.points = prev.points.map(function (x) { return emptyPoint({ label: x.label, dimNo: x.dimNo, designMm: x.designMm, method: x.method }); });
      if (!prev.lockedAt) prev.lockedAt = now;
    } else {
      p.points = pointsFromDims(note);
    }
    note.prints = (note.prints || []).concat([p]);
    return p;
  }

  // 固定された号を直すときは、いつ何を直したかを残す
  function logEdit(print, what, nowIso) {
    if (!print.lockedAt) return false;
    print.edits = (print.edits || []).concat([{ at: nowIso || new Date().toISOString(), what: String(what || '直した').slice(0, 200) }]).slice(-50);
    return true;
  }

  // 測った値 − 設計値（mm）。どちらか空なら null
  function diffMm(pt) {
    if (!pt || pt.designMm == null || pt.measuredMm == null) return null;
    return round3(pt.measuredMm - pt.designMm);
  }
  function fmtDiff(d) {
    if (d == null) return '—';
    if (d === 0) return '±0mm';
    return (d > 0 ? '+' : '−') + Math.abs(d) + 'mm';
  }

  function norm(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
  function pointKey(pt) { return pt.dimNo ? 'd' + pt.dimNo : 'l' + norm(pt.label); }

  // 前の号から何を変えたか（条件の数）。多いと原因がわからなくなるので、ヒントに使う。
  function changedConditions(prev, cur) {
    var out = [];
    if (!prev || !cur) return out;
    if (norm(prev.material) !== norm(cur.material)) out.push('材料');
    if (norm(prev.orientation) !== norm(cur.orientation)) out.push('刷る向き');
    if (norm(prev.settings) !== norm(cur.settings)) out.push('印刷の設定');
    var pm = {}; prev.points.forEach(function (x) { pm[pointKey(x)] = x; });
    cur.points.forEach(function (x) {
      var o = pm[pointKey(x)];
      if (o && o.designMm != null && x.designMm != null && o.designMm !== x.designMm) out.push('設計値「' + (x.label || '無題') + '」');
    });
    return out;
  }
  function fewChangesHint(prev, cur) {
    var c = changedConditions(prev, cur);
    if (c.length >= 3) return '前の号から ' + c.length + ' か所（' + c.join('・') + '）を変えています。いっぺんに変えると、何が効いたか分からなくなります。1〜2か所ずつにしてみよう。';
    if (c.length) return '前の号から変えた所: ' + c.join('・') + '。この調子で、少しずつ変えていこう。';
    return '';
  }

  // 2つの号を、測る場所ごとに並べる
  function compare(note, noA, noB) {
    var a = findPrint(note, noA), b = findPrint(note, noB);
    var res = { a: a, b: b, rows: [], warnings: [], changed: [], hint: '' };
    if (!a || !b) return res;
    var mapA = {}; a.points.forEach(function (x) { mapA[pointKey(x)] = x; });
    var seen = {};
    function row(pa, pb) {
      var r = { label: (pb || pa).label || '（名前なし）', a: pa || null, b: pb || null, diffA: pa ? diffMm(pa) : null, diffB: pb ? diffMm(pb) : null, methodSame: true };
      if (pa && pb && pa.method && pb.method && pa.method !== pb.method) {
        r.methodSame = false;
        res.warnings.push('「' + r.label + '」は測り方が違います（' + noA + '号: ' + M.toolLabel(pa.method) + ' / ' + noB + '号: ' + M.toolLabel(pb.method) + '）。同じ道具・同じ測り方で比べよう。');
      }
      if (r.diffA != null && r.diffB != null) r.moved = round3(r.diffB - r.diffA);
      res.rows.push(r);
    }
    b.points.forEach(function (x) { var k = pointKey(x); seen[k] = 1; row(mapA[k], x); });
    a.points.forEach(function (x) { if (!seen[pointKey(x)]) row(x, null); });
    if ((a.criteriaSig || '') !== (b.criteriaSig || '')) res.warnings.push('合格条件が、' + noA + '号と' + noB + '号で変わっています。同じ基準で見比べたいときは、合格条件を確かめてね。');
    res.changed = changedConditions(a, b);
    res.hint = fewChangesHint(a, b);
    return res;
  }

  // 第N号までの記録だけにしたノート（仕様書ZIPを号ごとに作るため。元のノートは変えない）
  function noteUpTo(note, no) {
    var copy = {};
    Object.keys(note).forEach(function (k) { copy[k] = note[k]; });
    copy.prints = sortedPrints(note).filter(function (p) { return p.no <= Number(no); });
    return copy;
  }

  function printPhotoName(p, i, mime) {
    var ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg');
    return 'prints/' + (p.no < 10 ? '0' : '') + p.no + 'go_photo' + (i < 9 ? '0' : '') + (i + 1) + '.' + ext;
  }

  // ---------- サンプル「ふたがはまる小物ケース」 ----------
  // はじめての練習用。測れる・直せる・安全な題材（ふたと箱のすき間だけ）。
  var SAMPLE_NAME = 'ふたがはまる小物ケース（練習）';
  var SAMPLE_SKETCH = {
    width: 800, height: 520, mmPerPx: 60 / 260,
    // 箱の内側（左）とふた（右）を上から見た図。矢印の線は寸法①②に使う
    box: { x: 40, y: 100, w: 340, h: 340, cavity: { x: 80, y: 140, w: 260, h: 260 } },
    lid: { x: 462, y: 138, w: 258, h: 264 },
    lines: [
      { x1: 80, y1: 270, x2: 340, y2: 270 },      // ① 箱の内のり
      { x1: 462, y1: 270, x2: 720, y2: 270 }      // ② ふたの外のり
    ]
  };
  function sampleBoxCase(nowIso) {
    var now = nowIso || new Date().toISOString();
    var n = M.newNote(SAMPLE_NAME, now);
    n.brief = M.normalizeBrief({
      purpose: '小さな部品（ネジや消しゴムなど）を入れる、ふた付きの箱を作る。はじめての練習用のサンプルです。',
      usage: '机の上で使う。ふたは手で押すとはまり、持ち上げると外れる。落とさない。熱くなる所には置かない。',
      criteria: [
        { text: 'ふたが、手で軽く押すだけでスッとはまる', how: '手で押して確かめる' },
        { text: 'ふたをはめて逆さにしても、勝手に外れない（ガタも大きくない）', how: '逆さにして軽く振る' },
        { text: 'ふたと箱のすき間（片側）が 0.1〜0.3mm に入っている', how: 'ノギスで箱の内側とふたの外側を測る' }
      ]
    });
    var ph = M.newPhoto({ label: 'sketch', caption: '練習用の図（箱とふたを上から見た図）', mime: 'image/png', width: SAMPLE_SKETCH.width, height: SAMPLE_SKETCH.height, addedAt: now });
    var d1 = M.newDim(n, SAMPLE_SKETCH.lines[0]);
    d1.value = 60; d1.kind = 'inner'; d1.source = 'assumed'; d1.flex = 'fixed'; d1.priority = 'must'; d1.reason = 'mate'; d1.tool = 'other';
    d1.memo = '入れたい物に合わせた内のり（練習用の数字）';
    var d2 = M.newDim(n, SAMPLE_SKETCH.lines[1]);
    d2.value = 59.6; d2.kind = 'outer'; d2.source = 'calc'; d2.flex = 'ask'; d2.priority = 'ai'; d2.tool = 'other';
    d2.memo = '箱の内のり − 0.4mm（片側0.2mmのすき間）で計算。ここを調整して合わせる';
    ph.dims = [d1, d2];
    n.photos = [ph];
    n.checks = M.normalizeChecks({
      assembly: { items: { order: { text: '箱にふたをかぶせて、手で押し込む' }, pass: { st: '', text: '' }, tool: { st: '', text: '' } }, memo: '' }
    });
    var p = newPrint(n, now);
    p.material = 'PLA'; p.orientation = 'ふたも箱も、平らな面を下にして刷る'; p.settings = '標準の設定（0.4mmノズル）';
    p.points = [
      emptyPoint({ label: '箱の内のり', dimNo: 1, designMm: 60, method: 'caliper' }),
      emptyPoint({ label: 'ふたの外のり', dimNo: 2, designMm: 59.6, method: 'caliper' })
    ];
    n.prints = [p];
    // 台帳（schema 4）: 部品・つなぎ目・いきさつ・次にやること。練習用の例です
    n.parts = [{ name: '箱', shape: 'box', make: 'cadquery', memo: '' }, { name: 'ふた', shape: 'box', make: 'cadquery', memo: '' }];
    n.joints = [{ name: '箱 ⇔ ふた', kind: 'fit', aName: '箱の内のり', aMm: 60, aSource: 'assumed', bName: 'ふたの外のり', bMm: 59.6, bSource: 'calc', gapMin: 0.2, gapMax: 0.6, flex: 'fixed', memo: 'すき間は合計で 0.2〜0.6mm（片側 0.1〜0.3mm）をねらう' }];
    n.decisions = [
      { at: now, who: 'aki', kind: 'decide', text: '練習として「ふたがはまる小物ケース」を作る。合格条件を3つ決めた', why: '測れて、直せて、安全な題材だから' },
      { at: now, who: 'aoi', kind: 'decide', text: 'ふたの外のりは 59.6mm（箱の内のり 60 − すき間 0.4）', why: '出どころ＝計算。相談すれば変えてOK' }
    ];
    n.next = [{ who: 'aki', text: '第1号を印刷して、箱の内のりとふたの外のりをノギスで測る' }];
    n.open = [{ text: 'ふたの色（見た目は おまかせ？ ゆずれない？）' }];
    return { note: n, sketch: SAMPLE_SKETCH, photo: ph };
  }

  return {
    sortedPrints: sortedPrints, findPrint: findPrint, nextNo: nextNo, label: label, emptyPoint: emptyPoint,
    newPrint: newPrint, pointsFromDims: pointsFromDims, addNextPrint: addNextPrint, logEdit: logEdit,
    diffMm: diffMm, fmtDiff: fmtDiff, changedConditions: changedConditions, fewChangesHint: fewChangesHint,
    compare: compare, noteUpTo: noteUpTo, printPhotoName: printPhotoName,
    SAMPLE_NAME: SAMPLE_NAME, SAMPLE_SKETCH: SAMPLE_SKETCH, sampleBoxCase: sampleBoxCase
  };
});
