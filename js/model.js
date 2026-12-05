// COCOMI3D設計ノート - データの形（ノート・写真・寸法）。ブラウザと Node(テスト) の両方で使う。
// 次段階（試し刷り記録・版履歴）の入れ物 prints / revisions も今のうちに用意しておく（画面はまだ無い）。
'use strict';
(function (root, factory) {
  var m = factory(root.C3DCalc || (typeof require === 'function' ? require('./calc.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DModel = m;
})(typeof window !== 'undefined' ? window : this, function (C) {
  // schema 2: 計算(calc)・寸法の理由(reason)とばらつき(spread)を追加。schema 1 のノートはそのまま読めて、開くと自動で足される。
  var SCHEMA_VERSION = 2;

  var PHOTO_LABELS = [
    ['front', '正面'], ['side', '横'], ['top', '上'], ['mate', '相手部品'],
    ['model', '模型（段ボール・粘土）'], ['sketch', '手書きの図'], ['other', 'その他']
  ];
  // 寸法の種類: [値, 画面の説明, 短い名前]
  var DIM_KINDS = [
    ['outer', '外側（外から外のはば）', '外側'],
    ['inner', '内側（内から内のはば）', '内側'],
    ['hole', '穴の直径', '穴径'],
    ['depth', '深さ・高さ・厚み', '深さ・厚み'],
    ['pitch', '中心から中心（穴と穴の間など）', '中心間']
  ];
  // 「必ず守る」寸法の理由（なぜその数字？）
  var DIM_REASONS = [
    ['mate', '相手の部品に合わせる'], ['range', '動く範囲のため'], ['look', '見た目のため'], ['none', 'なんとなく（理由はない）']
  ];
  var TOOLS = [
    ['caliper', 'ノギス'], ['ruler', '定規'], ['tape', 'メジャー'],
    ['datasheet', '説明書・データシートの値'], ['guess', '目分量'], ['other', 'その他']
  ];

  function lookup(list, v, idx) {
    for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][idx == null ? 1 : idx];
    return '';
  }
  function photoLabel(v) { return lookup(PHOTO_LABELS, v) || 'その他'; }
  function photoLabelShort(v) { var s = photoLabel(v); return s.replace(/（.*$/, ''); }
  function dimKindLabel(v) { return lookup(DIM_KINDS, v, 2) || '未指定'; }
  function toolLabel(v) { return lookup(TOOLS, v) || '未指定'; }
  function reasonLabel(v) { return lookup(DIM_REASONS, v) || '未入力'; }

  function uid(prefix) {
    var r = '';
    try {
      if (typeof crypto !== 'undefined' && crypto.randomUUID) r = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    } catch (e) { r = ''; }
    if (!r) r = (Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
    return (prefix || 'id') + '_' + r;
  }

  function circled(n) {
    n = Number(n);
    if (n >= 1 && n <= 20) return String.fromCharCode(0x2460 + n - 1);
    if (n >= 21 && n <= 35) return String.fromCharCode(0x3251 + n - 21);
    if (n >= 36 && n <= 50) return String.fromCharCode(0x32B1 + n - 36);
    return '(' + n + ')';
  }

  function newNote(name, nowIso) {
    var now = nowIso || new Date().toISOString();
    return {
      id: uid('note'),
      schema: 'cocomi3d-note',
      schema_version: SCHEMA_VERSION,
      name: String(name || '').trim() || '名前のない部品',
      createdAt: now,
      updatedAt: now,
      dimSeq: 0,
      photos: [],
      answers: {},
      wizardPos: 0,
      calc: C ? C.defaultCalc() : {},   // 計算（お試し）の入力。結果は保存せず、開くたびに計算し直す
      prints: [],     // 次段階: 試し刷り記録 [{id,date,material,nozzle,orientation,result,fit,memo,photoIds}]
      revisions: []   // 次段階: 版履歴 [{id,version,date,summary,specJson}]
    };
  }

  function newPhoto(opts) {
    opts = opts || {};
    return {
      id: opts.id || uid('photo'),
      label: opts.label || 'front',
      caption: opts.caption || '',
      mime: opts.mime || 'image/jpeg',
      width: opts.width || 0,
      height: opts.height || 0,
      addedAt: opts.addedAt || new Date().toISOString(),
      dims: []
    };
  }

  function newDim(note, line) {
    note.dimSeq = (Number(note.dimSeq) || 0) + 1;
    return {
      id: uid('dim'),
      no: note.dimSeq,
      x1: line.x1, y1: line.y1, x2: line.x2, y2: line.y2,
      value: null,          // mm（未入力は null）
      kind: 'outer',
      priority: 'must',     // 'must' = 必ず守る / 'ai' = AIに任せる
      tool: 'caliper',
      reason: '',           // 'mate' | 'range' | 'look' | 'none' | ''（未入力）。「必ず守る」のときだけ聞く
      spread: null,         // 3回測った最大−最小(mm)。未入力は null
      memo: ''
    };
  }

  function allDims(note) {
    var out = [];
    (note.photos || []).forEach(function (p, pi) {
      (p.dims || []).forEach(function (d) { out.push({ dim: d, photo: p, photoIndex: pi }); });
    });
    out.sort(function (a, b) { return a.dim.no - b.dim.no; });
    return out;
  }

  function findDimByNo(note, no) {
    var all = allDims(note);
    for (var i = 0; i < all.length; i++) if (all[i].dim.no === Number(no)) return all[i];
    return null;
  }

  function formatMm(v) {
    if (v === null || v === undefined || v === '' || !isFinite(Number(v))) return '未入力';
    var n = Number(v);
    var s = (Math.round(n * 100) / 100).toString();
    return s + 'mm';
  }

  function parseMm(text) {
    if (text === null || text === undefined) return null;
    var s = String(text).trim().replace(/[０-９．]/g, function (c) {
      return c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
    }).replace(/mm$/i, '').replace(/,/g, '.').trim();
    if (!s) return null;
    if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    var n = Number(s);
    if (!(n > 0) || n > 5000) return NaN;
    return n;
  }

  function clampStr(v, max) { return String(v == null ? '' : v).slice(0, max || 2000); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function oneOf(v, list, d) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return v; return d; }

  // 読み込んだデータ（バックアップ）を安全な形に直す。おかしいときは例外。
  function normalizeNote(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('ノートの形が正しくありません');
    if (raw.schema && raw.schema !== 'cocomi3d-note') throw new Error('このアプリのノートではありません');
    if (Number(raw.schema_version) > SCHEMA_VERSION) throw new Error('新しい版のアプリで作られたノートです');
    if (typeof raw.id !== 'string' || !/^[\w-]{1,80}$/.test(raw.id)) throw new Error('ノートIDが正しくありません');
    var n = newNote(clampStr(raw.name, 120), clampStr(raw.createdAt, 40) || undefined);
    n.id = raw.id;
    n.updatedAt = clampStr(raw.updatedAt, 40) || n.createdAt;
    n.wizardPos = Math.max(0, Math.floor(num(raw.wizardPos, 0)));
    var maxNo = 0;
    n.photos = (Array.isArray(raw.photos) ? raw.photos : []).slice(0, 60).map(function (p) {
      if (!p || typeof p.id !== 'string' || !/^[\w-]{1,80}$/.test(p.id)) throw new Error('写真IDが正しくありません');
      var ph = newPhoto({
        id: p.id, label: oneOf(p.label, PHOTO_LABELS, 'other'), caption: clampStr(p.caption, 200),
        mime: /^image\/(jpeg|png|webp)$/.test(p.mime) ? p.mime : 'image/jpeg',
        width: Math.max(0, num(p.width, 0)), height: Math.max(0, num(p.height, 0)), addedAt: clampStr(p.addedAt, 40)
      });
      ph.dims = (Array.isArray(p.dims) ? p.dims : []).slice(0, 300).map(function (d) {
        var no = Math.max(1, Math.floor(num(d.no, 1)));
        if (no > maxNo) maxNo = no;
        var v = d.value === null || d.value === undefined ? null : num(d.value, null);
        return {
          id: typeof d.id === 'string' && /^[\w-]{1,80}$/.test(d.id) ? d.id : uid('dim'),
          no: no,
          x1: num(d.x1, 0), y1: num(d.y1, 0), x2: num(d.x2, 0), y2: num(d.y2, 0),
          value: v !== null && v > 0 ? v : null,
          kind: oneOf(d.kind, DIM_KINDS, 'outer'),
          priority: d.priority === 'ai' ? 'ai' : 'must',
          tool: oneOf(d.tool, TOOLS, 'other'),
          reason: oneOf(d.reason, DIM_REASONS, ''),
          spread: (function (sp) { return sp !== null && sp !== undefined && num(sp, null) !== null && num(sp, null) >= 0 && num(sp, null) < 100 ? num(sp, null) : null; })(d.spread),
          memo: clampStr(d.memo, 500)
        };
      });
      return ph;
    });
    n.dimSeq = Math.max(maxNo, Math.floor(num(raw.dimSeq, 0)));
    n.answers = {};
    if (raw.answers && typeof raw.answers === 'object') {
      Object.keys(raw.answers).slice(0, 80).forEach(function (k) {
        if (!/^[a-zA-Z]{1,30}$/.test(k)) return;
        var a = raw.answers[k] || {};
        var choice = Array.isArray(a.choice) ? a.choice.slice(0, 20).map(function (c) { return clampStr(c, 40); })
          : (a.choice == null ? null : clampStr(a.choice, 40));
        n.answers[k] = {
          choice: choice,
          text: clampStr(a.text, 1000),
          dims: (Array.isArray(a.dims) ? a.dims : []).slice(0, 50).map(function (x) { return Math.floor(num(x, 0)); }).filter(function (x) { return x > 0; }),
          unknown: !!a.unknown
        };
      });
    }
    n.calc = C ? C.sanitizeCalc(raw.calc) : {};
    n.prints = Array.isArray(raw.prints) ? raw.prints.slice(0, 500) : [];
    n.revisions = Array.isArray(raw.revisions) ? raw.revisions.slice(0, 200) : [];
    return n;
  }

  // 開いたノートを今の形にそろえる（古いノートに足りない項目を足すだけ。消さない）
  function migrateNote(n) {
    if (!n || typeof n !== 'object') return n;
    if (C) n.calc = C.sanitizeCalc(n.calc);
    (n.photos || []).forEach(function (p) {
      (p.dims || []).forEach(function (d) {
        if (d.reason === undefined) d.reason = '';
        if (d.spread === undefined) d.spread = null;
      });
    });
    if (!Array.isArray(n.prints)) n.prints = [];
    if (!Array.isArray(n.revisions)) n.revisions = [];
    if (!(Number(n.schema_version) >= SCHEMA_VERSION)) n.schema_version = SCHEMA_VERSION;
    return n;
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    PHOTO_LABELS: PHOTO_LABELS, DIM_KINDS: DIM_KINDS, TOOLS: TOOLS, DIM_REASONS: DIM_REASONS,
    photoLabel: photoLabel, photoLabelShort: photoLabelShort, dimKindLabel: dimKindLabel, toolLabel: toolLabel, reasonLabel: reasonLabel,
    uid: uid, circled: circled, newNote: newNote, newPhoto: newPhoto, newDim: newDim,
    allDims: allDims, findDimByNo: findDimByNo, formatMm: formatMm, parseMm: parseMm,
    normalizeNote: normalizeNote, migrateNote: migrateNote
  };
});
