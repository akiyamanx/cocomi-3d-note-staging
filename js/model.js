// COCOMI3D設計ノート - データの形（ノート・写真・寸法）。ブラウザと Node(テスト) の両方で使う。
// schema 3（v0.3.0）: 合格条件(brief)・寸法の出どころ/変えてよさ(source/flex)・確かめるブロック(checks)・試作記録(prints)を追加。
'use strict';
(function (root, factory) {
  var m = factory(root.C3DCalc || (typeof require === 'function' ? require('./calc.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DModel = m;
})(typeof window !== 'undefined' ? window : this, function (C) {
  // schema 2: 計算(calc)・寸法の理由(reason)とばらつき(spread)を追加。schema 1 のノートはそのまま読めて、開くと自動で足される。
  // schema 3: 合格条件(brief)・寸法の出どころ(source)と変えてよさ(flex)・確かめるブロック(checks)・試作記録(prints)を追加。schema 1/2 のノートもそのまま読めて、開くと足りない欄が足される（消さない）。
  var M3 = (typeof window !== 'undefined' && window.C3DModel3D) || (typeof require === 'function' ? require('./model3d.js') : null);   // v0.7.0: 3Dモデル（models3d）
  var SCHEMA_VERSION = 4;   // 4: 台帳（いきさつ・部品・つなぎ目・見た目・次にやること・状態）。中身は ledger.js がそろえる
  var ledgerMigrate = null;   // ledger.js が読み込まれると登録される（model は ledger に依存しない）
  function setLedgerMigrate(fn) { ledgerMigrate = typeof fn === 'function' ? fn : null; }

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
  // 寸法・値の「出どころ」と「変えてよさ」。未選択('')は「未回答」として仕様書に出す（勝手に「おまかせ」にしない）。
  var SOURCES = [
    ['measured', '実測', '自分で測った値'], ['maker', 'メーカー資料', '説明書・カタログに書いてある値'],
    ['assumed', '仮定', 'とりあえず置いた数字（まだ確かめていない）'], ['calc', '計算', '別の寸法から計算で出した値']
  ];
  var FLEXES = [
    ['fixed', '変えちゃダメ', 'この数字は動かせない'], ['ask', '相談すれば変えてOK', '理由を書いて提案してくれたら変えてもいい'],
    ['unmeasured', 'まだ測ってない', '今の数字は仮。測れたら教える']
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
  function sourceLabel(v) { return lookup(SOURCES, v) || '未回答'; }
  function flexLabel(v) { return lookup(FLEXES, v) || '未回答'; }
  // 寸法の「変えてよさ」。fixed→'must' / ask→'ai' / それ以外（まだ測ってない・未回答）→'pending'（おまかせ扱いにしない）
  function dimFlex(d) {
    if (!d) return '';
    if (d.flex === undefined) return d.priority === 'ai' ? 'ask' : 'fixed';   // 古い形（flex 無し）は必ず守る/任せるから対応づける
    return d.flex || '';
  }
  function dimPriority(d) { var f = dimFlex(d); return f === 'fixed' ? 'must' : (f === 'ask' ? 'ai' : 'pending'); }
  function deriveTags(d) {
    // schema 1/2 の寸法には source/flex が無い。測った道具と必ず守る/任せるから、そのまま対応づける
    if (d.source === undefined) d.source = { caliper: 'measured', ruler: 'measured', tape: 'measured', datasheet: 'maker', guess: 'assumed' }[d.tool] || '';
    if (d.flex === undefined) d.flex = d.priority === 'ai' ? 'ask' : 'fixed';
  }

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
    var n = {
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
      brief: { purpose: '', usage: '', criteria: [] },   // 合格条件: めあて・使う場面・合格の基準 [{id,text,how}]
      checks: {},     // 確かめるブロック（必要なものだけ追加）: { assembly|motion|load: {items:{<id>:{st,text}}, memo} }
      prints: [],     // 試作記録（第1号, 第2号…）。normalizePrint の形。前の号は上書きしない
      revisions: [],  // 予約: 版履歴 [{id,version,date,summary,specJson}]
      decisions: [], parts: [], joints: [], look: {}, lookOn: false, next: [], open: [], noJoints: false, openNone: false, status: '', coverId: ''   // schema 4（台帳）
    };
    if (ledgerMigrate) ledgerMigrate(n);
    return n;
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
      priority: 'must',     // 古い版との互換用（flexに合わせて保存時にそろえる）。判定には flex を使う
      source: '',           // 'measured' | 'maker' | 'assumed' | 'calc' | ''（未回答）
      flex: '',             // 'fixed' | 'ask' | 'unmeasured' | ''（未回答）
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

  // ---------- 確かめるブロック（必要なものだけ足す） ----------
  // type 'text' = 文字だけ / 'st' = 「大丈夫だった / だめだった / まだ確かめていない」＋メモ
  var CHECK_STATES = [['', 'まだ確かめていない'], ['ok', '大丈夫だった'], ['ng', 'だめだった（ぶつかる・届かない）']];
  var CHECK_DEFS = [
    { id: 'assembly', icon: '🔧', title: '組み立てのチェック',
      intro: '部品を組み立てるときに困らないか、入れる順に確かめます。',
      items: [
        { id: 'order', type: 'text', q: '組み立てる順番は？', ph: '例: 箱にバネを入れる → ふたをはめる → ネジで留める' },
        { id: 'pass', type: 'st', q: '入れていく途中で、ほかの部品にぶつからない？' },
        { id: 'tool', type: 'st', q: 'ネジを回す道具（ドライバーなど）や指が届く？' }
      ] },
    { id: 'motion', icon: '🔁', title: '動くところのチェック',
      intro: '動く部品が、動かす範囲の全部で引っかからないか確かめます。',
      items: [
        { id: 'range', type: 'text', q: '必要な動く範囲は？', ph: '例: 0°〜90°（まっすぐ〜直角）' },
        { id: 'full', type: 'st', q: '端から端まで動かして、ぶつからない？' },
        { id: 'mid', type: 'st', q: '途中の角度（真ん中あたり）でも、ぶつからない？' }
      ] },
    { id: 'load', icon: '💪', title: '力がかかるところのチェック',
      intro: 'どこに、どの向きの力がかかるかを整理します。強さの目安は「お試し計算」で出せます。',
      items: [
        { id: 'dir', type: 'text', q: '力のかかる向きは？', ph: '例: 横から引っぱる／上から押す' },
        { id: 'place', type: 'text', q: '力がかかる場所は？', ph: '例: ふたのつめの根もと' },
        { id: 'support', type: 'text', q: 'どこで支える？（固定している所）', ph: '例: 箱の底の4か所のネジ' }
      ] }
  ];
  function checkDef(id) { for (var i = 0; i < CHECK_DEFS.length; i++) if (CHECK_DEFS[i].id === id) return CHECK_DEFS[i]; return null; }
  function stLabel(v) { return lookup(CHECK_STATES, v) || 'まだ確かめていない'; }
  function normalizeChecks(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    CHECK_DEFS.forEach(function (def) {
      var r = raw[def.id];
      if (!r || typeof r !== 'object') return;
      var items = {};
      def.items.forEach(function (it) {
        var x = (r.items && r.items[it.id]) || {};
        items[it.id] = { st: it.type === 'st' ? oneOf(x.st, CHECK_STATES, '') : '', text: clampStr(x.text, it.type === 'text' ? 500 : 300) };
      });
      out[def.id] = { items: items, memo: clampStr(r.memo, 500) };
    });
    return out;
  }
  function newCheck(id) {
    var def = checkDef(id), items = {};
    def.items.forEach(function (it) { items[it.id] = { st: '', text: '' }; });
    return { items: items, memo: '' };
  }

  // ---------- 合格条件 ----------
  function normalizeBrief(raw) {
    var b = { purpose: '', usage: '', criteria: [] };
    if (!raw || typeof raw !== 'object') return b;
    b.purpose = clampStr(raw.purpose, 500);
    b.usage = clampStr(raw.usage, 500);
    b.criteria = (Array.isArray(raw.criteria) ? raw.criteria : []).slice(0, 20).map(function (c) {
      c = c || {};
      return { id: idOr(c.id, 'crit'), text: clampStr(c.text, 200), how: clampStr(c.how, 200) };
    });
    return b;
  }
  function briefIsEmpty(b) { return !b || (!String(b.purpose || '').trim() && !String(b.usage || '').trim() && !(b.criteria || []).some(function (c) { return String(c.text || '').trim(); })); }
  // 合格条件の文を1本につないだもの（試作記録に「どの基準で見たか」を残すのに使う）
  function criteriaSig(b) {
    return ((b && b.criteria) || []).map(function (c) { return String(c.text || '').trim() + (c.how ? '〔' + String(c.how).trim() + '〕' : ''); }).filter(Boolean).join(' / ').slice(0, 2000);
  }

  // ---------- 試作記録（第1号, 第2号…） ----------
  var CAUSES = [
    ['', 'まだ見立てていない'],
    ['print', '刷ったら寸法がずれた（印刷のくせ）'],
    ['design', '設計のすき間が足りなかった'],
    ['both', '両方ありそう'],
    ['unknown', 'わからない']
  ];
  var FEEL_TIGHT = [['', '未記入'], ['tight', 'きつい'], ['ok', 'ちょうどいい'], ['loose', 'ゆるい']];
  var FEEL_AMOUNT = [['', '未記入'], ['none', 'なし'], ['some', '少しある'], ['big', 'かなりある']];
  var VERDICTS = [['', 'まだ判定していない'], ['pass', '合格'], ['near', 'もう少し'], ['fail', '不合格']];
  function causeLabel(v) { return lookup(CAUSES, v) || 'まだ見立てていない'; }
  function verdictLabel(v) { return lookup(VERDICTS, v) || 'まだ判定していない'; }
  function idOr(v, prefix) { return typeof v === 'string' && /^[\w-]{1,80}$/.test(v) ? v : uid(prefix); }
  function mmOrNull(v) { if (v === null || v === undefined || v === '') return null; var n = Number(v); return isFinite(n) && n > 0 && n <= 5000 ? Math.round(n * 1000) / 1000 : null; }
  function normalizePoint(x) {
    x = x || {};
    var dn = Math.floor(num(x.dimNo, 0));
    return {
      id: idOr(x.id, 'pt'), label: clampStr(x.label, 80), dimNo: dn > 0 && dn < 1000 ? dn : null,
      designMm: mmOrNull(x.designMm), measuredMm: mmOrNull(x.measuredMm), method: oneOf(x.method, TOOLS, ''),
      cause: oneOf(x.cause, CAUSES, ''), next: clampStr(x.next, 300)
    };
  }
  function normalizePrint(x, idx) {
    x = x || {};
    var f = x.feel || {};
    var no = Math.floor(num(x.no, 0));
    return {
      id: idOr(x.id, 'print'),
      no: no > 0 && no < 1000 ? no : (idx || 0) + 1,
      createdAt: clampStr(x.createdAt || x.date, 40),
      lockedAt: x.lockedAt ? clampStr(x.lockedAt, 40) : '',
      material: clampStr(x.material, 80), orientation: clampStr(x.orientation, 120), settings: clampStr(x.settings, 400),
      changes: clampStr(x.changes, 600),
      criteriaSig: clampStr(x.criteriaSig, 2000),
      verdict: oneOf(x.verdict, VERDICTS, ''),
      points: (Array.isArray(x.points) ? x.points : []).slice(0, 40).map(normalizePoint),
      feel: {
        tight: oneOf(f.tight, FEEL_TIGHT, ''), wobble: oneOf(f.wobble, FEEL_AMOUNT, ''), warp: oneOf(f.warp, FEEL_AMOUNT, ''),
        snag: clampStr(f.snag, 200), memo: clampStr(f.memo != null ? f.memo : x.memo, 600)
      },
      photos: (Array.isArray(x.photos) ? x.photos : []).slice(0, 12).filter(function (p) { return p && typeof p.id === 'string' && /^[\w-]{1,80}$/.test(p.id); }).map(function (p) {
        var o = { id: p.id, mime: /^image\/(jpeg|png|webp)$/.test(p.mime) ? p.mime : 'image/jpeg', width: Math.max(0, num(p.width, 0)), height: Math.max(0, num(p.height, 0)), caption: clampStr(p.caption, 100), addedAt: clampStr(p.addedAt, 40) };
        var rp = M3 ? M3.safeRepoPath(p.repoPath, 'image') : '';   // v0.7.1: 試作の写真も置き場の場所を持てる
        if (rp) o.repoPath = rp;
        return o;
      }),
      edits: (Array.isArray(x.edits) ? x.edits : []).slice(-50).map(function (e) { e = e || {}; return { at: clampStr(e.at, 40), what: clampStr(e.what, 200) }; })
    };
  }
  function normalizePrints(raw) {
    var list = (Array.isArray(raw) ? raw : []).slice(0, 200).filter(function (x) { return x && typeof x === 'object'; }).map(normalizePrint);
    var seen = {};
    list.forEach(function (p) { while (seen[p.no]) p.no++; seen[p.no] = 1; });   // 号の重なりは次の空き番号へ（消さない）
    list.sort(function (a, b) { return a.no - b.no; });
    return list;
  }

  // ---------- v0.6.0: 写真の向き・真似したい所・ピンと枠（すべて任意。なければ何も足さない） ----------
  // 古い schema 4 のノート（これらの欄がないもの）はそのまま読める・保存できる。欄は「選んだときだけ」できる。
  var PHOTO_VIEWS = [['front', '正面'], ['back', 'うしろ'], ['left', '左'], ['right', '右'], ['top', '上'], ['bottom', '下'], ['iso', 'ななめ'], ['concept', 'イメージ画'], ['render', '✨ 完成3Dイメージ'], ['actual', '📷 できた現物']];
  var BORROWS = [['silhouette', '形・シルエット'], ['texture', '質感・表面'], ['color', '色・配色'], ['gimmick', 'しかけ・構造']];
  var BUILD_MODES = [['single', '1色で作る'], ['ams_color', 'AMSで色分け'], ['no_ams_snap', 'AMSなし（色ごとに分けてはめ合わせる）'],
    ['led_translucent', 'LEDで光らせる（半透明）'], ['layered_art', '重ねて絵のように（レイヤー）'], ['print_flat', '平らに印刷（板・レリーフ）']];
  var SURFACES = [['smooth', 'なめらか'], ['knit', 'ニット・あみあみ'], ['fur_feather', '毛・羽根'], ['wood_stone', '木・石']];
  var MARK_SHAPES = [['point', 'ピン（点）'], ['circle', 'まる'], ['rect', 'しかく']];
  var MARK_PRIORITIES = [['must', '絶対ズレNG'], ['ai', 'AIおまかせ']];
  // 色は名前だけ保存（画面の色コードは draw.js が持つ。外から来た色の文字を画面に入れない）
  var MARK_COLORS = [['pink', 'ピンク'], ['orange', 'オレンジ'], ['yellow', '黄'], ['green', '緑'], ['sky', '水色'], ['purple', '紫'], ['white', '白'], ['black', '黒']];
  var MAX_MARKS = 26;      // 1枚の写真のしるし（ピン・枠）の数。A〜Z の文字で呼ぶ
  var MAX_MARK_LABEL = 40, MAX_MARK_MEMO = 300;
  function viewLabel(v) { return lookup(PHOTO_VIEWS, v); }
  function borrowLabel(v) { return lookup(BORROWS, v); }
  function buildModeLabel(v) { return lookup(BUILD_MODES, v); }
  function surfaceLabel(v) { return lookup(SURFACES, v); }
  function markShapeLabel(v) { return lookup(MARK_SHAPES, v) || ''; }
  function markPriorityLabel(v) { return lookup(MARK_PRIORITIES, v) || ''; }
  function markLetter(i) { return String.fromCharCode(65 + (Math.max(0, Math.floor(i)) % 26)); }
  function strictNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v)) return Number(v);
    return null;
  }
  function plainText(v, max) { return String(v == null || typeof v === 'object' ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\r\n]+/g, ' ').slice(0, max); }
  function round2(x) { return Math.round(x * 100) / 100; }
  // しるし1つを安全な形にする。形が読めなければ null（捨てる）。w,h は写真の画素（0 のときは上限だけで見る）
  function normalizeMark(raw, w, h) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var shape = oneOf(raw.shape, MARK_SHAPES, '');
    if (!shape) return null;
    var W = w > 0 ? w : 100000, H = h > 0 ? h : 100000;
    var x = strictNum(raw.x), y = strictNum(raw.y);
    if (x === null || y === null) return null;
    var m = { id: typeof raw.id === 'string' && /^[\w-]{1,80}$/.test(raw.id) ? raw.id : uid('mark'), shape: shape, x: 0, y: 0 };
    var base = Math.min(W, H);
    if (shape === 'circle') {
      var r = strictNum(raw.r);
      if (r === null || r <= 0) r = Math.max(8, base * 0.06);
      r = Math.min(r, Math.max(W, H));
      m.r = round2(r);
    } else if (shape === 'rect') {
      var rw = strictNum(raw.w), rh = strictNum(raw.h);
      if (rw === null || rw <= 0) rw = Math.max(16, base * 0.14);
      if (rh === null || rh <= 0) rh = Math.max(16, base * 0.14);
      m.w = round2(Math.min(rw, W)); m.h = round2(Math.min(rh, H));
    }
    m.x = round2(Math.max(0, Math.min(W - (shape === 'rect' ? m.w : 0), x)));
    m.y = round2(Math.max(0, Math.min(H - (shape === 'rect' ? m.h : 0), y)));
    m.label = plainText(raw.label, MAX_MARK_LABEL);
    var color = oneOf(raw.color, MARK_COLORS, '');
    if (color) m.color = color;
    m.priority = raw.priority === 'ai' ? 'ai' : 'must';
    var memo = plainText(raw.memo, MAX_MARK_MEMO);
    if (memo) m.memo = memo;
    return m;
  }
  function normalizeMarks(list, w, h) {
    var out = [], seen = {};
    (Array.isArray(list) ? list : []).slice(0, MAX_MARKS * 2).forEach(function (raw) {
      if (out.length >= MAX_MARKS) return;
      var m = normalizeMark(raw, w, h);
      if (!m) return;
      while (seen[m.id]) m.id = uid('mark');
      seen[m.id] = 1; out.push(m);
    });
    return out;
  }
  function normalizeBorrow(list) {
    var out = [];
    (Array.isArray(list) ? list : []).slice(0, 20).forEach(function (v) { if (oneOf(v, BORROWS, '') && out.indexOf(v) < 0) out.push(v); });
    return BORROWS.map(function (b) { return b[0]; }).filter(function (k) { return out.indexOf(k) >= 0; });   // いつも同じ並び
  }
  // 写真の「向き・真似したい所・しるし」だけを安全な形で返す（写真は変えない）。ないものはキーごと出さない。
  function photoExtras(p) {
    var o = {};
    if (!p || typeof p !== 'object') return o;
    var v = oneOf(p.view, PHOTO_VIEWS, '');
    if (v) o.view = v;
    var b = normalizeBorrow(p.borrow);
    if (b.length) o.borrow = b;
    var mk = normalizeMarks(p.marks, num(p.width, 0), num(p.height, 0));
    if (mk.length) o.marks = mk;
    var rp = M3 ? M3.safeRepoPath(p.repoPath, 'image') : '';   // v0.7.0: 家族が台帳リポに置いた画像の場所（images/ か models/ の下だけ）
    if (rp) o.repoPath = rp;
    return o;
  }
  // 写真に直接そろえて書く（足す・直すだけ。ない欄は作らない・空になった欄は消す）
  function applyPhotoExtras(p) {
    var o = photoExtras(p);
    ['view', 'borrow', 'marks', 'repoPath'].forEach(function (k) { if (o[k] === undefined) delete p[k]; else p[k] = o[k]; });
    return p;
  }
  function addMark(photo, shape, x, y, extra) {
    if (!Array.isArray(photo.marks)) photo.marks = [];
    if (photo.marks.length >= MAX_MARKS) return null;
    var raw = Object.assign({ shape: shape, x: x, y: y }, extra || {});
    var m = normalizeMark(raw, photo.width, photo.height);
    if (!m) return null;
    photo.marks.push(m);
    return m;
  }
  function removeMark(photo, id) {
    if (!Array.isArray(photo.marks)) return false;
    var n = photo.marks.length;
    photo.marks = photo.marks.filter(function (m) { return m.id !== id; });
    if (!photo.marks.length) delete photo.marks;
    return !photo.marks || photo.marks.length !== n;
  }
  // 見た目の「つくり方」「質感」。欄がなければキーを作らない
  // 選んでいる印の座標の文（v0.6.1）。写真の画素。点とまるは中心、しかくは左上。割合は左上からの %
  function markCoordText(m, photo) {
    if (!m) return '';
    var W = (photo && photo.width) || 0, H = (photo && photo.height) || 0;
    function n(v) { var r = Math.round((Number(v) || 0) * 10) / 10; return String(r); }
    function pc(v, t) { return t > 0 ? String(Math.round(v / t * 100)) : '—'; }
    var pct = '（横 ' + pc(m.x, W) + '%・縦 ' + pc(m.y, H) + '%）';
    if (m.shape === 'circle') return '座標: 中心 x ' + n(m.x) + ', y ' + n(m.y) + pct + '・半径 r ' + n(m.r);
    if (m.shape === 'rect') return '座標: 左上 x ' + n(m.x) + ', y ' + n(m.y) + pct + '・幅 w ' + n(m.w) + ' × 高さ h ' + n(m.h);
    return '座標: x ' + n(m.x) + ', y ' + n(m.y) + pct;
  }
  function lookArt(look) {
    var o = {};
    if (!look || typeof look !== 'object') return o;
    var b = oneOf(look.buildMode, BUILD_MODES, ''), t = oneOf(look.surfaceTexture, SURFACES, '');
    if (b) o.buildMode = b;
    if (t) o.surfaceTexture = t;
    return o;
  }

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
        var tags = { tool: oneOf(d.tool, TOOLS, 'other'), priority: d.priority === 'ai' ? 'ai' : 'must', source: d.source, flex: d.flex };
        deriveTags(tags);
        var source = oneOf(tags.source, SOURCES, ''), flex = oneOf(tags.flex, FLEXES, '');
        return {
          id: typeof d.id === 'string' && /^[\w-]{1,80}$/.test(d.id) ? d.id : uid('dim'),
          no: no,
          x1: num(d.x1, 0), y1: num(d.y1, 0), x2: num(d.x2, 0), y2: num(d.y2, 0),
          value: v !== null && v > 0 ? v : null,
          kind: oneOf(d.kind, DIM_KINDS, 'outer'),
          priority: flex === 'ask' ? 'ai' : 'must',
          source: source, flex: flex,
          tool: oneOf(d.tool, TOOLS, 'other'),
          reason: oneOf(d.reason, DIM_REASONS, ''),
          spread: (function (sp) { return sp !== null && sp !== undefined && num(sp, null) !== null && num(sp, null) >= 0 && num(sp, null) < 100 ? num(sp, null) : null; })(d.spread),
          memo: clampStr(d.memo, 500)
        };
      });
      applyPhotoExtras(Object.assign(ph, { view: p.view, borrow: p.borrow, marks: p.marks, repoPath: p.repoPath }));   // v0.6.0: 向き・真似したい所・しるし（おかしいものは捨てる）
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
    n.brief = normalizeBrief(raw.brief);
    n.checks = normalizeChecks(raw.checks);
    n.prints = normalizePrints(raw.prints);
    n.revisions = Array.isArray(raw.revisions) ? raw.revisions.slice(0, 200) : [];
    ['decisions', 'parts', 'joints', 'look', 'lookOn', 'next', 'open', 'noJoints', 'openNone', 'status', 'coverId'].forEach(function (k) { if (raw[k] !== undefined) n[k] = raw[k]; });
    if (ledgerMigrate) ledgerMigrate(n);   // 台帳の項目は ledger.js で長さ・種類をそろえる（知らない項目は捨てる）
    if (M3 && raw.models3d !== undefined) M3.applyToNote(n, raw.models3d);   // v0.7.0: 3Dモデル（あるときだけ）
    return n;
  }

  // 開いたノートを今の形にそろえる（古いノートに足りない項目を足すだけ。消さない）
  function migrateNote(n) {
    if (!n || typeof n !== 'object') return n;
    if (C) n.calc = C.sanitizeCalc(n.calc);
    (n.photos || []).forEach(function (p) {
      if (p && typeof p === 'object' && (p.view !== undefined || p.borrow !== undefined || p.marks !== undefined || p.repoPath !== undefined)) applyPhotoExtras(p);   // v0.6.0: ない欄は作らない
      (p.dims || []).forEach(function (d) {
        if (d.reason === undefined) d.reason = '';
        if (d.spread === undefined) d.spread = null;
        deriveTags(d);   // schema 1/2 → 3: 測った道具・必ず守る/任せるから、出どころ・変えてよさを対応づける
      });
    });
    n.brief = normalizeBrief(n.brief);
    n.checks = normalizeChecks(n.checks);
    n.prints = normalizePrints(n.prints);
    if (!Array.isArray(n.revisions)) n.revisions = [];
    if (ledgerMigrate) ledgerMigrate(n);   // schema 3 → 4: 台帳の項目を足す（消さない）
    if (M3 && n.models3d !== undefined) M3.applyToNote(n, n.models3d);   // v0.7.0: 3Dモデル（ない欄は作らない）
    if (!(Number(n.schema_version) >= SCHEMA_VERSION)) n.schema_version = SCHEMA_VERSION;
    return n;
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    PHOTO_LABELS: PHOTO_LABELS, DIM_KINDS: DIM_KINDS, TOOLS: TOOLS, DIM_REASONS: DIM_REASONS,
    SOURCES: SOURCES, FLEXES: FLEXES, sourceLabel: sourceLabel, flexLabel: flexLabel, dimFlex: dimFlex, dimPriority: dimPriority,
    CHECK_DEFS: CHECK_DEFS, CHECK_STATES: CHECK_STATES, checkDef: checkDef, stLabel: stLabel, newCheck: newCheck, normalizeChecks: normalizeChecks,
    normalizeBrief: normalizeBrief, briefIsEmpty: briefIsEmpty, criteriaSig: criteriaSig,
    CAUSES: CAUSES, FEEL_TIGHT: FEEL_TIGHT, FEEL_AMOUNT: FEEL_AMOUNT, VERDICTS: VERDICTS, causeLabel: causeLabel, verdictLabel: verdictLabel,
    normalizePoint: normalizePoint, normalizePrint: normalizePrint, normalizePrints: normalizePrints, mmOrNull: mmOrNull,
    photoLabel: photoLabel, photoLabelShort: photoLabelShort, dimKindLabel: dimKindLabel, toolLabel: toolLabel, reasonLabel: reasonLabel,
    uid: uid, circled: circled, newNote: newNote, newPhoto: newPhoto, newDim: newDim,
    allDims: allDims, findDimByNo: findDimByNo, formatMm: formatMm, parseMm: parseMm,
    PHOTO_VIEWS: PHOTO_VIEWS, BORROWS: BORROWS, BUILD_MODES: BUILD_MODES, SURFACES: SURFACES, MARK_SHAPES: MARK_SHAPES, MARK_PRIORITIES: MARK_PRIORITIES, MARK_COLORS: MARK_COLORS,
    MAX_MARKS: MAX_MARKS, viewLabel: viewLabel, borrowLabel: borrowLabel, buildModeLabel: buildModeLabel, surfaceLabel: surfaceLabel, markShapeLabel: markShapeLabel, markPriorityLabel: markPriorityLabel, markLetter: markLetter,
    normalizeMark: normalizeMark, normalizeMarks: normalizeMarks, normalizeBorrow: normalizeBorrow, photoExtras: photoExtras, applyPhotoExtras: applyPhotoExtras, addMark: addMark, removeMark: removeMark, markCoordText: markCoordText, lookArt: lookArt,
    normalizeNote: normalizeNote, migrateNote: migrateNote, setLedgerMigrate: setLedgerMigrate
  };
});
