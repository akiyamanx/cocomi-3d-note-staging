// COCOMI3D設計ノート - 台帳（schema 4）。いきさつ・部品・つなぎ目・見た目・次にやること・状態、
// 「葵からの取り込み文」の読み取りと「葵に見せる」まとめ。画面に依存しない純粋な関数だけ（ブラウザと Node の両方）。
// 取り込み文は外から来た文字なので、ここで長さ・種類をそろえてから使う（画面では textContent でだけ表示する）。
'use strict';
(function (root, factory) {
  var m = factory(root.C3DModel || (typeof require === 'function' ? require('./model.js') : null),
    root.C3DTrial || (typeof require === 'function' ? require('./trial.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DLedger = m;
})(typeof window !== 'undefined' ? window : this, function (M, T) {
  var WHO = [['aki', 'アキヤ'], ['aoi', '葵'], ['mio', '澪'], ['koko', 'ここちゃん'], ['kuro', 'クロちゃん'], ['kimi', 'きみちゃん'], ['other', 'その他']];
  // COCOMI 家族（お届けの送り主）
  var FAMILY = { koko: { emoji: '🌸', name: 'ここちゃん' }, mio: { emoji: '🌙', name: '澪ちゃん' }, kuro: { emoji: '🔮', name: 'クロちゃん' },
    aoi: { emoji: '🦋', name: '葵' }, kimi: { emoji: '🌟', name: 'きみちゃん' }, unknown: { emoji: '❓', name: '不明' } };
  var FAMILY_ALIAS = { koko: 'koko', 'ここ': 'koko', 'ここちゃん': 'koko', mio: 'mio', '澪': 'mio', 'みお': 'mio', '澪ちゃん': 'mio', 'おねえちゃん': 'mio', 'お姉ちゃん': 'mio',
    kuro: 'kuro', 'クロ': 'kuro', 'くろ': 'kuro', 'クロちゃん': 'kuro', aoi: 'aoi', '葵': 'aoi', 'あおい': 'aoi', '葵ちゃん': 'aoi',
    kimi: 'kimi', 'きみ': 'kimi', 'キミ': 'kimi', 'きみちゃん': 'kimi' };
  // 送り主をそろえる。書いていなければ 葵（前からのお届け）、知らない名前は 不明
  function senderKey(v) {
    if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return 'aoi';
    if (typeof v !== 'string') return 'unknown';
    var t = v.normalize('NFKC').replace(/[\s\u3000]/g, '').replace(/から$/, '').replace(/^[^A-Za-z0-9\u3040-\u30ff\u4e00-\u9fff]+/, '');
    if (!t) return 'unknown';
    return FAMILY_ALIAS[t] || FAMILY_ALIAS[t.toLowerCase()] || 'unknown';
  }
  function senderLabel(key) { var f = FAMILY[key] || FAMILY.unknown; return f.emoji + f.name + 'から'; }
  var KINDS = [['decide', '決めた'], ['advice', '助言'], ['fix', '補正'], ['result', '結果'], ['question', '質問'], ['memo', 'メモ']];
  var STATUSES = [['talk', '相談中'], ['wait', '印刷待ち'], ['meas', '測定待ち'], ['fix', '補正中'], ['done', '完成']];
  var SHAPES = [['', 'まだ決めていない'], ['box', '四角・きっちり'], ['curve', 'まるい・曲線']];
  var MAKES = [['', 'まだ決めていない'], ['cadquery', 'CadQuery（数字で形をつくる）'], ['img3d', '画像から3DにするAI'], ['blender', 'Blender'], ['download', 'ダウンロードした形（ライセンス確認）'], ['other', 'その他']];
  var JOINT_KINDS = [['fit', 'はめ込み'], ['peg', '軸と穴'], ['screw', 'ねじ'], ['snap', 'パチッとはめる'], ['glue', '接着'], ['other', 'その他']];
  var CURVE_NOTE = '曲線の多い形は、CadQuery（数字で形をつくる道具）が苦手です。画像から3DにするAI・Blender・ダウンロードした形のどれで作るか相談します。つなぎ目の寸法は数字で決めて動かしません。';
  var IMPORT_MAX = 100000;

  function lookup(list, v) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][1]; return ''; }
  function oneOf(v, list, d) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return v; return d; }
  function s(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max || 500); }
  function idOr(v, p) { return typeof v === 'string' && /^[\w-]{1,80}$/.test(v) ? v : M.uid(p); }
  function iso(v, d) { var t = Date.parse(v); return isFinite(t) ? new Date(t).toISOString() : (d || new Date().toISOString()); }
  function whoLabel(w, name) { return w === 'other' ? (name || 'その他') : (lookup(WHO, w) || 'その他'); }
  function kindLabel(k) { return lookup(KINDS, k) || 'メモ'; }
  function statusLabel(st) { return lookup(STATUSES, st) || '相談中'; }
  function shapeLabel(v) { return lookup(SHAPES, v) || 'まだ決めていない'; }
  function makeLabel(v) { return lookup(MAKES, v) || 'まだ決めていない'; }
  function jointKindLabel(v) { return lookup(JOINT_KINDS, v) || 'その他'; }
  // 名前から「だれ」を読む（取り込み文や自由入力のため）
  function whoFrom(text) {
    var t = String(text || '').trim();
    if (!t) return { who: 'aoi', name: '' };
    for (var i = 0; i < WHO.length; i++) if (WHO[i][0] === t || WHO[i][1] === t) return { who: WHO[i][0], name: '' };
    if (/^(アキヤ|あきや|akiya)/i.test(t)) return { who: 'aki', name: '' };
    if (/^(葵|あおい|aoi)/i.test(t)) return { who: 'aoi', name: '' };
    if (/^(澪|みお|mio|お姉ちゃん|おねえちゃん)/i.test(t)) return { who: 'mio', name: '' };
    if (/^(クロ|くろ|kuro)/i.test(t)) return { who: 'kuro', name: '' };
    if (/^(きみ|キミ|kimi)/i.test(t)) return { who: 'kimi', name: '' };
    if (/^(ここ|koko)/i.test(t)) return { who: 'koko', name: '' };
    return { who: 'other', name: s(t, 30) };
  }

  // ---------- 1つずつの形 ----------
  function r2via(out, via) {
    var id = String(via.inbox_id).replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 80);
    if (!id) return;
    var f = ['koko', 'mio', 'kuro', 'aoi', 'kimi'].indexOf(via.from) >= 0 ? via.from : 'unknown';
    out.via = { inbox_id: id, from: f };
  }
  var inboxParse = false;   // お届けの中身を読むときは true（中身が自分で「お届けから」の印を付けられないように）
  function normDecision(x) {
    x = x || {};
    var k = oneOf(x.kind, KINDS, ''); if (!k) { var kk = KINDS.filter(function (o) { return o[1] === x.kind; })[0]; k = kk ? kk[0] : 'memo'; }
    var w = oneOf(x.who, WHO, ''); var name = s(x.whoName, 30);
    if (!w) { var r = whoFrom(x.who); w = r.who; name = name || r.name; }
    var out = { id: idOr(x.id, 'dec'), at: iso(x.at), who: w, whoName: w === 'other' ? name : '', kind: k, text: s(x.text, 1000), why: s(x.why, 600),
      voided: !!x.voided, voidWhy: s(x.voidWhy, 300) };
    if (!inboxParse && x.via && typeof x.via === 'object' && typeof x.via.inbox_id === 'string') r2via(out, x.via);
    return out;
  }
  function normPart(x) {
    x = x || {};
    return { id: idOr(x.id, 'part'), name: s(x.name, 60) || '名前のない部品', shape: oneOf(x.shape, SHAPES, ''), make: oneOf(x.make, MAKES, ''), memo: s(x.memo, 400) };
  }
  function normJoint(x) {
    x = x || {};
    return { id: idOr(x.id, 'joint'), name: s(x.name, 80), kind: oneOf(x.kind, JOINT_KINDS, 'fit'),
      aName: s(x.aName, 60), aMm: M.mmOrNull(x.aMm), aSource: oneOf(x.aSource, M.SOURCES, ''),
      bName: s(x.bName, 60), bMm: M.mmOrNull(x.bMm), bSource: oneOf(x.bSource, M.SOURCES, ''),
      gapMin: gapOrNull(x.gapMin), gapMax: gapOrNull(x.gapMax), flex: oneOf(x.flex, M.FLEXES, ''), memo: s(x.memo, 400) };
  }
  function gapOrNull(v) { if (v === null || v === undefined || v === '') return null; var n = Number(v); return isFinite(n) && n >= -50 && n <= 50 ? Math.round(n * 1000) / 1000 : null; }
  function normLook(x) {
    x = x || {};
    var o = { mood: s(x.mood, 300), refs: s(x.refs, 300), place: s(x.place, 300), size: s(x.size, 200), keep: s(x.keep, 300), free: s(x.free, 300) };
    var art = M.lookArt(x);   // v0.6.0: つくり方・質感（選んだときだけキーができる）
    if (art.buildMode) o.buildMode = art.buildMode;
    if (art.surfaceTexture) o.surfaceTexture = art.surfaceTexture;
    return o;
  }
  var LOOK_TEXT_KEYS = ['mood', 'refs', 'place', 'size', 'keep', 'free'];
  function normItem(x, p) { x = x || {}; if (typeof x === 'string') x = { text: x }; var w = oneOf(x.who, WHO, '') || whoFrom(x.who).who; return { id: idOr(x.id, p), text: s(x.text, 300), who: w, done: !!x.done }; }
  // 「見た目の文章の欄」が空か（つくり方・質感のチップは別。チップだけ選んでも文章の欄は勝手に開かない）
  function lookIsEmpty(l) { return !l || !LOOK_TEXT_KEYS.some(function (k) { return String(l[k] || '').trim(); }); }
  function lookHasArt(l) { return !!(l && (l.buildMode || l.surfaceTexture)); }

  // schema 3 → 4: 足りない項目を足すだけ（消さない・保存はしない）
  function migrate(n) {
    if (!n || typeof n !== 'object') return n;
    n.decisions = (Array.isArray(n.decisions) ? n.decisions : []).slice(0, 2000).map(normDecision);
    n.parts = (Array.isArray(n.parts) ? n.parts : []).slice(0, 40).map(normPart);
    n.joints = (Array.isArray(n.joints) ? n.joints : []).slice(0, 60).map(normJoint);
    n.look = normLook(n.look);
    n.lookOn = !!n.lookOn || !lookIsEmpty(n.look);
    n.next = (Array.isArray(n.next) ? n.next : []).slice(0, 30).map(function (x) { return normItem(x, 'next'); });
    n.open = (Array.isArray(n.open) ? n.open : []).slice(0, 60).map(function (x) { return normItem(x, 'open'); });
    n.noJoints = !!n.noJoints;
    n.openNone = !!n.openNone;
    n.status = oneOf(n.status, STATUSES, '') ;   // '' は「自動」
    n.coverId = typeof n.coverId === 'string' ? n.coverId : '';
    return n;
  }

  // ---------- 状態・5つの必須チェック ----------
  function lastPrint(n) { var l = T.sortedPrints(n); return l.length ? l[l.length - 1] : null; }
  function measured(p) { return !!p && p.points.some(function (x) { return x.measuredMm != null; }); }
  function autoStatus(n) {
    var p = lastPrint(n);
    if (!p) return 'talk';
    if (p.verdict === 'pass') return 'done';
    if (measured(p)) return 'fix';
    return 'wait';
  }
  function status(n) { return n.status || autoStatus(n); }
  function statusText(n) {
    var st = status(n), p = lastPrint(n);
    if (st === 'wait') return (p ? '第' + p.no + '号 ' : '') + '印刷待ち';
    if (st === 'meas') return (p ? '第' + p.no + '号 ' : '') + '測定待ち';
    if (st === 'fix') return '補正中' + (p ? '・第' + p.no + '号まで' : '');
    return statusLabel(st);
  }
  function essentials(n) {
    var crit = ((n.brief && n.brief.criteria) || []).filter(function (c) { return String(c.text || '').trim(); });
    return [
      { id: 'what', label: '何を作る？', done: !!String((n.brief && n.brief.purpose) || '').trim(), hint: 'めあて（何のために作るか）を書く', go: 'goal' },
      { id: 'crit', label: '合格条件', done: crit.length > 0, hint: 'こうなったら合格、を1つ以上', go: 'goal' },
      { id: 'joint', label: 'つなぎ目はある？', done: (n.joints || []).length > 0 || !!n.noJoints, hint: 'つなぎ目を書くか「つなぎ目なし」を押す', go: 'parts' },
      { id: 'open', label: 'まだ決まっていないこと', done: (n.open || []).length > 0 || !!n.openNone, hint: '決まっていないことを書く（なければ「なし」）', go: 'top' },
      { id: 'next', label: '次にやること', done: (n.next || []).some(function (x) { return !x.done && x.text.trim(); }) || status(n) === 'done', hint: 'だれが何をするか', go: 'top' }
    ];
  }
  function jointGap(j) { return j && j.aMm != null && j.bMm != null ? Math.round((j.aMm - j.bMm) * 1000) / 1000 : null; }
  function gapJudge(j) {
    var g = jointGap(j);
    if (g == null) return { g: null, judge: '', text: 'まだ数字がそろっていない' };
    if (j.gapMin != null && g < j.gapMin) return { g: g, judge: 'tight', text: 'きつい（ねらいより小さい）' };
    if (j.gapMax != null && g > j.gapMax) return { g: g, judge: 'loose', text: 'ゆるい（ねらいより大きい）' };
    if (j.gapMin == null && j.gapMax == null) return { g: g, judge: '', text: 'ねらいが未回答' };
    return { g: g, judge: 'ok', text: 'ちょうどいい（ねらいの中）' };
  }
  function addDecision(n, x) { var d = normDecision(x); n.decisions = (n.decisions || []).concat([d]); return d; }
  function sortedDecisions(n) { return (n.decisions || []).slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); }); }

  // ---------- 「葵に見せる」まとめ（ここちゃんにも貼れる。写真・鍵は入れない） ----------
  function mm(v) { return v == null ? '—' : M.formatMm(v); }
  function summary(n, opts) {
    opts = opts || {};
    var L = [];
    L.push(opts.forKoko ? '# ここちゃんへ：台帳のまとめ「' + one(n.name) + '」' : '# 台帳のまとめ: ' + one(n.name));
    L.push('（COCOMI3D設計ノート ' + (opts.version || '') + ' から。写真は入っていません。単位はmm）');
    L.push('');
    L.push('## いまの状態');
    L.push('- 状態: ' + statusText(n));
    var b = n.brief || {};
    L.push('- めあて: ' + (one(b.purpose) || '未回答'));
    if (b.usage) L.push('- 使う場面: ' + one(b.usage));
    var crit = (b.criteria || []).filter(function (c) { return String(c.text || '').trim(); });
    L.push('- 合格条件: ' + (crit.length ? '' : '未回答'));
    crit.forEach(function (c, i) { L.push('  ' + (i + 1) + '. ' + one(c.text) + (c.how ? '（確かめ方: ' + one(c.how) + '）' : '')); });
    L.push('');
    L.push('## 5つの必須チェック');
    essentials(n).forEach(function (e) { L.push('- [' + (e.done ? 'x' : ' ') + '] ' + e.label); });
    L.push('');
    L.push('## 次にやること');
    var nx = (n.next || []).filter(function (x) { return !x.done && x.text.trim(); });
    if (!nx.length) L.push('（まだ決めていない）');
    nx.forEach(function (x) { L.push('- ' + whoLabel(x.who) + ': ' + one(x.text)); });
    L.push('');
    L.push('## まだ決まっていないこと（おまかせではありません。勝手に決めず質問してください）');
    var op = (n.open || []).filter(function (x) { return !x.done && x.text.trim(); });
    if (!op.length) L.push('（なし）');
    op.forEach(function (x) { L.push('- ' + one(x.text)); });
    if ((n.parts || []).length) {
      L.push('');
      L.push('## 部品');
      n.parts.forEach(function (p) { L.push('- ' + one(p.name) + '（' + shapeLabel(p.shape) + '・作り方: ' + makeLabel(p.make) + '）' + (p.memo ? ' ' + one(p.memo) : '')); });
      if (n.parts.some(function (p) { return p.shape === 'curve'; })) L.push('- ⚠ ' + CURVE_NOTE);
    }
    L.push('');
    L.push('## つなぎ目');
    if (!(n.joints || []).length) L.push(n.noJoints ? '（つなぎ目なし）' : '（未回答）');
    (n.joints || []).forEach(function (j) {
      var g = gapJudge(j);
      L.push('- ' + one(j.name || '名前なし') + '（' + jointKindLabel(j.kind) + '・' + (j.flex ? M.flexLabel(j.flex) : '変えてよさ未回答') + '）: ' + (one(j.aName) || 'A') + ' ' + mm(j.aMm) + (j.aSource ? '[' + M.sourceLabel(j.aSource) + ']' : '') + ' / ' + (one(j.bName) || 'B') + ' ' + mm(j.bMm) + (j.bSource ? '[' + M.sourceLabel(j.bSource) + ']' : '') +
        ' → すき間 ' + mm(g.g) + '（ねらい ' + (j.gapMin == null ? '?' : j.gapMin) + '〜' + (j.gapMax == null ? '?' : j.gapMax) + 'mm・' + g.text + '）');
    });
    if (n.lookOn || lookHasArt(n.look)) {
      var l = n.look || {};
      L.push('');
      L.push('## 見た目を大事にするところ');
      if (n.lookOn) [['mood', '雰囲気'], ['refs', '参考の絵'], ['place', '置き場所・見る向き'], ['size', '大きさ'], ['keep', 'ゆずれない所'], ['free', 'おまかせにする所']].forEach(function (k) { L.push('- ' + k[1] + ': ' + (one(l[k[0]]) || '未回答')); });
      if (l.buildMode) L.push('- つくり方: ' + M.buildModeLabel(l.buildMode));
      if (l.surfaceTexture) L.push('- 表面の質感: ' + M.surfaceLabel(l.surfaceTexture));
    }
    var pl = photoLines(n);
    if (pl.length) { L.push(''); L.push('## 写真の向き・真似したい所・ピンと枠（写真は入っていません。位置は写真の左上からの割合）'); pl.forEach(function (x) { L.push(x); }); }
    L.push('');
    L.push('## 寸法');
    var dims = M.allDims(n);
    if (!dims.length) L.push('（まだなし）');
    dims.forEach(function (x) {
      var d = x.dim;
      L.push('- ' + M.circled(d.no) + ' ' + M.dimKindLabel(d.kind) + ' ' + mm(d.value) + ' ／ 出どころ: ' + (d.source ? M.sourceLabel(d.source) : '未回答') + ' ／ ' + (M.dimFlex(d) ? M.flexLabel(M.dimFlex(d)) : '変えてよさ: 未回答') + (d.memo ? ' ／ ' + one(d.memo) : ''));
    });
    var prints = T.sortedPrints(n);
    L.push('');
    L.push('## 試作');
    if (!prints.length) L.push('（まだなし）');
    prints.slice(-3).forEach(function (p) {
      L.push('### 第' + p.no + '号' + (p.lockedAt ? '（固定）' : '') + ' ' + M.verdictLabel(p.verdict));
      if (p.material || p.orientation || p.settings) L.push('- 材料: ' + (one(p.material) || '—') + ' / 向き: ' + (one(p.orientation) || '—') + ' / 設定: ' + (one(p.settings) || '—'));
      if (p.changes) L.push('- 変えたこと・理由: ' + one(p.changes));
      p.points.forEach(function (x) { L.push('- ' + (one(x.label) || '名前なし') + ': 設計 ' + mm(x.designMm) + ' → 測った ' + mm(x.measuredMm) + ' → 差 ' + T.fmtDiff(T.diffMm(x)) + (x.cause ? '（' + M.causeLabel(x.cause) + '）' : '') + (x.next ? ' 次: ' + one(x.next) : '')); });
    });
    var ds = sortedDecisions(n).filter(function (d) { return !d.voided; }).slice(0, 10);
    L.push('');
    L.push('## いきさつ（新しい順・10件まで）');
    if (!ds.length) L.push('（まだなし）');
    ds.forEach(function (d) { L.push('- ' + jst(d.at) + ' ' + whoLabel(d.who, d.whoName) + '【' + kindLabel(d.kind) + '】' + one(d.text) + (d.why ? '（理由: ' + one(d.why) + '）' : '')); });
    L.push('');
    L.push('## 約束');
    L.push('- ぶつからない確認は、強さの確認ではありません。計算だけでは、安全や長持ちは証明できません。');
    if (opts.forKoko) {
      L.push('- 返事は、下の形の文章で返してください（アキヤがアプリの「📥 取り込み文」に貼って、中身を確かめてから入れます）:');
      L.push('');
      L.push('```');
      L.push('送り主 → ここ');
      L.push('助言 → （ここちゃんの考え）');
      L.push('質問 → （アキヤに聞きたいこと）');
      L.push('次 → アキヤ → （次にやること）');
      L.push('未定 → （まだ決まっていないこと）');
      L.push('```');
      L.push('- 返事のときは、上の「→」を「:」に変えて、かっこの中を書きかえてください（例: 送り主: ここ ／ 助言: 角はR2のほうがよさそう）。');
      L.push('- 使える言葉: 決めた / 助言 / 補正 / 結果 / 質問 / メモ / 次 / 未定。「理由: 〜」も付けられます。');
      return L.join('\n') + '\n';
    }
    L.push('- 返事は「葵からの取り込み文」（cocomi3d_import の JSON）で返すと、アプリにそのまま取り込めます。');
    return L.join('\n') + '\n';
  }
  function one(t) { return String(t == null ? '' : t).replace(/\r?\n/g, ' ').trim(); }
  // v0.6.0: 向き・真似したい所・ピンと枠の文章（何もなければ空）。位置は「写真の左上からの割合」で書く
  function pct(v, total) { return total > 0 ? Math.round(v / total * 1000) / 10 + '%' : Math.round(v) + 'px'; }
  function markText(m, i, p) {
    var pos = m.shape === 'rect'
      ? '左上から 横' + pct(m.x, p.width) + '・縦' + pct(m.y, p.height) + '、大きさ 横' + pct(m.w, p.width) + '×縦' + pct(m.h, p.height)
      : '中心 横' + pct(m.x, p.width) + '・縦' + pct(m.y, p.height) + (m.shape === 'circle' ? '、半径 ' + pct(m.r, Math.min(p.width, p.height)) + '（短い辺に対して）' : '');
    return '  - ' + M.markLetter(i) + ' ' + M.markShapeLabel(m.shape) + '［' + M.markPriorityLabel(m.priority) + '］' + (m.label ? '「' + one(m.label) + '」' : '') + ' ' + pos + (m.memo ? '（' + one(m.memo) + '）' : '');
  }
  function photoLines(n) {
    var out = [];
    (n.photos || []).forEach(function (p, i) {
      var x = M.photoExtras(p);
      if (!x.view && !x.borrow && !x.marks) return;
      out.push('- ' + (i + 1) + '枚目（' + M.photoLabelShort(p.label) + '）' + (x.view ? ' 向き: ' + M.viewLabel(x.view) : '') + (x.borrow ? ' ／ 真似したい所: ' + x.borrow.map(M.borrowLabel).join('・') : ''));
      (x.marks || []).forEach(function (m, j) { out.push(markText(m, j, p)); });
    });
    return out;
  }
  function jst(isoStr) {
    try { var d = new Date(Date.parse(isoStr) + 9 * 3600 * 1000); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); } catch (e) { return ''; }
  }

  // ---------- 「葵からの取り込み文」 ----------
  // JSON（{"cocomi3d_import":1, ...}。```json の囲みや前後の文があってもよい）か、1行ずつの文:
  //   決めた: 〜 / 助言: 〜 / 補正: 〜 / 結果: 〜 / 質問: 〜 / メモ: 〜 / 次: 〜 / 未定: 〜（行頭に [澪] などで「だれ」）
  function extractJson(text) {
    var t = String(text || '');
    var fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t); if (fence) t = fence[1];
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return undefined; }
  }
  var LINE_KINDS = { '決めた': 'decide', '決定': 'decide', '助言': 'advice', '補正': 'fix', '結果': 'result', '質問': 'question', 'メモ': 'memo' };
  function parseLines(text) {
    var out = { decisions: [], next: [], open: [] }, bad = [];
    var sender = null;
    String(text || '').split(/\r?\n/).slice(0, 400).forEach(function (raw) {
      var ln = raw.trim(); if (!ln) return;
      var ms = /^(?:送り主|おくりぬし|from)\s*[:：]\s*(.{1,30})$/i.exec(ln);
      if (ms) { sender = senderKey(ms[1]); return; }
      var who = sender && sender !== 'unknown' ? sender : 'aoi', name = '';
      var mw = /^[[［【]([^\]］】]{1,30})[\]］】]\s*/.exec(ln);
      if (mw) { var r = whoFrom(mw[1]); who = r.who; name = r.name; ln = ln.slice(mw[0].length); }
      var m = /^(決めた|決定|助言|補正|結果|質問|メモ|次|未定)\s*[:：]\s*(.+)$/.exec(ln);
      if (!m) { bad.push(raw.slice(0, 60)); return; }
      var body = m[2], why = '';
      var mwhy = /^(.*?)\s*(?:理由|なぜ)\s*[:：]\s*(.+)$/.exec(body); if (mwhy) { body = mwhy[1]; why = mwhy[2]; }
      if (m[1] === '次') { var mn = /^(アキヤ|葵|澪|ここちゃん)\s*[:：]\s*(.+)$/.exec(body); out.next.push({ who: mn ? whoFrom(mn[1]).who : who, text: mn ? mn[2] : body }); }
      else if (m[1] === '未定') out.open.push({ text: body });
      else out.decisions.push({ who: who, whoName: name, kind: LINE_KINDS[m[1]], text: body, why: why });
    });
    if (!out.next.length) delete out.next;   // 行の形で「次:」がないときは、今の「次にやること」を消さない
    return { data: out, bad: bad, sender: sender };
  }
  // 読むだけ（ノートは変えない）。plan.changes を画面で見せて、確認してから applyImport する。
  function parseImport(text, note) {
    var was = inboxParse; inboxParse = true;   // 外から来た取り込み文は、自分で「お届けから」の印を付けられない
    try { return parseImportInner(text, note); } finally { inboxParse = was; }
  }
  function parseImportInner(text, note) {
    var res = { ok: false, error: '', changes: [], warnings: [], plan: null };
    var t = String(text || '');
    if (!t.trim()) { res.error = '取り込み文が空です'; return res; }
    if (t.length > IMPORT_MAX) { res.error = '長すぎます（10万文字まで）'; return res; }
    var data = extractJson(t), bad = [];
    if (data === undefined) { res.error = 'JSONの形が読めません（かっこ・カンマを確かめてね）'; return res; }
    if (data === null && (/^\s*\{/.test(t) || /cocomi3d_import/.test(t) || (/^\s*```/.test(t) && !/^\s*\**\s*(?:送り主|おくりぬし|from|決めた|決定|助言|補正|結果|質問|メモ|次|未定)\s*[:：]/im.test(t.replace(/```[a-z]*/gi, ''))))) { res.error = 'JSONの形が読めません（最後の } まで貼れているか確かめてね）'; return res; }
    var sender = null;
    if (data === null) {
      // 「送り主: ここ」の行があって、返事の文に ``` の囲みがあるときは、囲みの外の行も読む
      var pl = parseLines(t);
      if (pl.bad.length && /```/.test(t) && pl.sender) {
        var pl2 = parseLines(t.replace(/```[a-z]*/gi, ''));
        if (pl2.bad.length < pl.bad.length) pl = pl2;
      }
      data = pl.data; bad = pl.bad; sender = pl.sender;
    }
    else if (!data || typeof data !== 'object' || Array.isArray(data)) { res.error = '取り込み文の形ではありません'; return res; }
    else if (data.cocomi3d_import == null) { res.error = '「cocomi3d_import」が入っていません。葵が作った取り込み文を貼ってね'; return res; }
    else if (Number(data.cocomi3d_import) > 1) { res.error = '新しい形の取り込み文です。アプリを更新してね'; return res; }
    if (bad.length) res.warnings.push('読めなかった行が ' + bad.length + ' 行あります（例: 「' + bad[0] + '」）。「決めた: 〜」のように書いてね');
    if (data.note && one(data.note) !== one(note.name)) res.warnings.push('取り込み文の件名「' + s(data.note, 60) + '」が、このノート「' + note.name + '」と違います。合っているか確かめてね');
    if (data.sender !== undefined || data.from !== undefined) sender = senderKey(data.sender !== undefined ? data.sender : data.from);
    var plan = { decisions: [], dims: [], prints: [], parts: [], joints: [], look: null, next: null, open: [], brief: null, status: null, noJoints: null, sender: sender };
    var C = res.changes;
    function arr(v, max) { return Array.isArray(v) ? v.slice(0, max) : []; }
    arr(data.decisions, 200).forEach(function (x) {
      if (sender && sender !== 'unknown' && x && typeof x === 'object' && x.who === undefined) x = Object.assign({}, x, { who: sender });
      if (sender && sender !== 'unknown' && typeof x === 'string') x = { text: x, who: sender };
      var d = normDecision(typeof x === 'string' ? { text: x } : x); if (!x || !x.at) d.at = new Date().toISOString(); if (d.text) { plan.decisions.push(d); C.push('いきさつを足す: ' + whoLabel(d.who, d.whoName) + '【' + kindLabel(d.kind) + '】' + d.text.slice(0, 60)); } });
    arr(data.dims, 100).forEach(function (x) {
      x = x || {};
      var no = Math.floor(Number(x.no)); var f = M.findDimByNo(note, no);
      if (!f) { res.warnings.push('寸法' + (no > 0 ? M.circled(no) : '?') + ' は写真の矢印がないので、寸法としては足せません（いきさつに残すなら decisions で）'); return; }
      var d = f.dim || f;
      var ch = {}, desc = [];
      if (x.value !== undefined) { var v = M.mmOrNull(x.value); if (v == null && x.value !== null) { res.warnings.push('寸法' + M.circled(no) + ' の数字「' + s(x.value, 20) + '」が読めません'); } else { ch.value = v; desc.push(mm(d.value) + ' → ' + mm(v)); } }
      if (x.source !== undefined) { var so = oneOf(x.source, M.SOURCES, null); if (so != null) { ch.source = so; desc.push('出どころ ' + M.sourceLabel(so)); } }
      if (x.flex !== undefined) { var fl = oneOf(x.flex, M.FLEXES, null); if (fl != null) { ch.flex = fl; desc.push(M.flexLabel(fl)); } }
      if (x.memo !== undefined) { ch.memo = s(x.memo, 500); desc.push('メモ'); }
      if (!desc.length) return;
      var fixed = M.dimFlex(d) === 'fixed' && ch.value !== undefined && ch.value !== d.value;
      if (fixed) res.warnings.push('寸法' + M.circled(no) + ' は「変えちゃダメ」です。本当に変えるか、アキヤと確かめてから取り込んでね');
      plan.dims.push({ no: no, ch: ch, fixed: fixed, why: s(x.why, 300) });
      C.push('寸法' + M.circled(no) + ' を直す: ' + desc.join('・') + (fixed ? '（⚠ 変えちゃダメの寸法）' : ''));
    });
    arr(data.prints, 20).forEach(function (x) {
      x = x || {};
      var no = Math.floor(Number(x.no)); var cur = T.findPrint(note, no);
      var nextNo = T.nextNo(note) + plan.prints.filter(function (q) { return q.isNew; }).length;
      if (cur && cur.lockedAt) { res.warnings.push('第' + no + '号は固定されているので、取り込みでは変えません（アプリで「直す」から）'); return; }
      if (!cur && no !== nextNo) { res.warnings.push('第' + no + '号は作れません（次は第' + nextNo + '号）'); return; }
      var p = M.normalizePrint(x, 0);
      plan.prints.push({ no: no, isNew: !cur, data: p, raw: x });
      C.push((cur ? '第' + no + '号の記録を足す・直す' : '第' + no + '号を作る' + (no > 1 ? '（前の号は固定）' : '')) + (p.points.length ? '（測る場所 ' + p.points.length + 'か所）' : ''));
    });
    arr(data.parts, 40).forEach(function (x) { var p = normPart(x); var ex = (note.parts || []).filter(function (q) { return q.name === p.name; })[0]; plan.parts.push({ p: p, ex: ex || null, raw: x || {} }); C.push((ex ? '部品を直す: ' : '部品を足す: ') + p.name); });
    arr(data.joints, 60).forEach(function (x) { var j = normJoint(x); var ex = j.name ? (note.joints || []).filter(function (q) { return q.name === j.name; })[0] : null; plan.joints.push({ j: j, ex: ex || null, raw: x || {} }); C.push((ex ? 'つなぎ目を直す: ' : 'つなぎ目を足す: ') + (j.name || '名前なし')); });
    if (data.noJoints === true) { plan.noJoints = true; C.push('つなぎ目なし、にする'); }
    if (data.look && typeof data.look === 'object') { plan.look = normLook(data.look); C.push('見た目の欄を書く（空でない所だけ' + (plan.look.buildMode ? '・つくり方: ' + M.buildModeLabel(plan.look.buildMode) : '') + (plan.look.surfaceTexture ? '・質感: ' + M.surfaceLabel(plan.look.surfaceTexture) : '') + '）'); }
    if (Array.isArray(data.next)) { plan.next = data.next.slice(0, 30).map(function (x) { return normItem(x, 'next'); }).filter(function (x) { return x.text; }); C.push('次にやることを入れかえる（' + plan.next.length + '件）'); }
    arr(data.open, 60).forEach(function (x) { var o = normItem(x, 'open'); if (o.text) { plan.open.push(o); C.push('まだ決まっていないことを足す: ' + o.text.slice(0, 60)); } });
    if (data.brief && typeof data.brief === 'object') {
      var nb = M.normalizeBrief(data.brief);
      plan.brief = nb; C.push('合格条件を書く' + (M.briefIsEmpty(note.brief) ? '' : '（今の合格条件に足す）'));
    }
    if (data.status !== undefined) { var stv = data.status === 'auto' || data.status === '' ? '' : oneOf(data.status, STATUSES, null); if (stv != null) { plan.status = stv; C.push('状態を「' + (stv ? statusLabel(stv) : '自動') + '」にする'); } }
    var M3 = (typeof window !== 'undefined' && window.C3DModel3D) || (typeof require === 'function' ? require('./model3d.js') : null);
    if (M3 && Array.isArray(data.models3d)) {   // v0.7.0: 家族が台帳リポの models/ に置いた3Dモデル（場所だけ。中身はアプリが取りに行く）
      var m3 = M3.normalizeModels(data.models3d.map(function (x) { return x && typeof x === 'object' ? Object.assign({}, x, { localBlobKey: undefined }) : x; })).filter(function (x) { return x.repoPath; });
      if (m3.length < data.models3d.length) res.warnings.push('3Dモデルのうち ' + (data.models3d.length - m3.length) + '件は、場所（models/ の下の .glb / .stl）が正しくないので入れません');
      if (m3.length) { plan.models3d = m3; C.push('3Dモデルを足す（' + m3.map(function (x) { return x.title; }).join('・') + '）'); }
    }
    if (!C.length) { res.error = '取り込めることが見つかりませんでした' + (res.warnings.length ? '（' + res.warnings[0] + '）' : ''); return res; }
    res.ok = true; res.plan = plan;
    return res;
  }
  // 確認後に当てる。いきさつに「取り込んだ」記録を1つ残す。前の号は上書きしない（固定された号は計画の段階で外している）。
  function applyImport(note, plan, nowIso) {
    var now = nowIso || new Date().toISOString();
    migrate(note);
    plan.decisions.forEach(function (d) { note.decisions.push(normDecision(d)); });
    plan.dims.forEach(function (x) {
      var f = M.findDimByNo(note, x.no); if (!f) return; var d = f.dim || f;
      var before = mm(d.value);
      Object.keys(x.ch).forEach(function (k) { d[k] = x.ch[k]; });
      d.priority = M.dimFlex(d) === 'ask' ? 'ai' : 'must';
      if (x.ch.value !== undefined) note.decisions.push(normDecision({ at: now, who: 'aoi', kind: 'fix', text: '寸法' + M.circled(x.no) + ' ' + before + ' → ' + mm(d.value) + '（取り込み）', why: x.why }));
    });
    plan.prints.forEach(function (x) {
      var p;
      if (x.isNew) { p = T.addNextPrint(note, now); }
      else p = T.findPrint(note, x.no);
      if (!p || p.lockedAt) return;
      var r = x.raw, d = x.data;
      ['material', 'orientation', 'settings', 'changes'].forEach(function (k) { if (r[k] !== undefined) p[k] = d[k]; });
      if (r.verdict !== undefined) p.verdict = d.verdict;
      if (r.feel && typeof r.feel === 'object') Object.keys(d.feel).forEach(function (k) { if (r.feel[k] !== undefined) p.feel[k] = d.feel[k]; });
      if (Array.isArray(r.points)) {
        r.points.slice(0, 40).forEach(function (rp, i) {
          var np = d.points[i]; if (!np || !rp || typeof rp !== 'object') return;
          var ex = p.points.filter(function (q) { return (np.dimNo && q.dimNo === np.dimNo) || (np.label && q.label === np.label); })[0];
          if (ex) ['designMm', 'measuredMm', 'method', 'cause', 'next'].forEach(function (k) { if (rp[k] !== undefined) ex[k] = np[k]; });
          else if (p.points.length < 40) p.points.push(np);
        });
      }
    });
    plan.parts.forEach(function (x) {
      if (x.ex) { var ex = (note.parts || []).filter(function (q) { return q.id === x.ex.id; })[0]; if (ex) ['shape', 'make', 'memo'].forEach(function (k) { if (x.raw[k] !== undefined) ex[k] = x.p[k]; }); }
      else note.parts.push(x.p);
    });
    plan.joints.forEach(function (x) {
      if (x.ex) { var ex = (note.joints || []).filter(function (q) { return q.id === x.ex.id; })[0]; if (ex) Object.keys(x.j).forEach(function (k) { if (k !== 'id' && x.raw[k] !== undefined) ex[k] = x.j[k]; }); }
      else note.joints.push(x.j);
    });
    if (plan.noJoints) note.noJoints = true;
    if (plan.look) { Object.keys(plan.look).forEach(function (k) { if (plan.look[k]) note.look[k] = plan.look[k]; }); if (!lookIsEmpty(plan.look)) note.lookOn = true; }
    if (plan.next) note.next = plan.next;
    plan.open.forEach(function (o) { note.open.push(o); });
    if (plan.brief) {
      var b = note.brief;
      if (plan.brief.purpose && !String(b.purpose || '').trim()) b.purpose = plan.brief.purpose;
      if (plan.brief.usage && !String(b.usage || '').trim()) b.usage = plan.brief.usage;
      plan.brief.criteria.forEach(function (c) { if (c.text && !b.criteria.some(function (q) { return q.text === c.text; })) b.criteria.push(c); });
    }
    if (plan.status !== null && plan.status !== undefined) note.status = plan.status;
    var sd = plan.sender;
    note.decisions.push(normDecision({ at: now, who: sd && sd !== 'unknown' ? sd : 'aoi', kind: 'memo',
      text: (sd ? senderLabel(sd) + 'の' : '葵からの') + '取り込み文を取り込んだ（' + planCount(plan) + '）' }));
    if (plan.models3d && plan.models3d.length) {
      var M3b = (typeof window !== 'undefined' && window.C3DModel3D) || (typeof require === 'function' ? require('./model3d.js') : null);
      if (M3b) { var merged = M3b.mergeModels(note.models3d, plan.models3d); if (merged.length) note.models3d = merged; }
    }
    return note;
  }
  function planCount(plan) {
    var a = [];
    if (plan.decisions.length) a.push('いきさつ' + plan.decisions.length);
    if (plan.dims.length) a.push('寸法' + plan.dims.length);
    if (plan.prints.length) a.push('試作' + plan.prints.length);
    if (plan.parts.length) a.push('部品' + plan.parts.length);
    if (plan.joints.length) a.push('つなぎ目' + plan.joints.length);
    if (plan.open.length) a.push('未定' + plan.open.length);
    if (plan.next) a.push('次にやること');
    if (plan.look) a.push('見た目');
    if (plan.brief) a.push('合格条件');
    if (plan.models3d && plan.models3d.length) a.push('3Dモデル' + plan.models3d.length);
    return a.join('・') || '変更なし';
  }
  var IMPORT_EXAMPLE = JSON.stringify({
    cocomi3d_import: 1, note: '（ノートの名前）',
    decisions: [{ who: '葵', kind: 'decide', text: 'ふたの外のりを 59.6mm にする', why: '箱の内のり − すき間 0.4' }],
    dims: [{ no: 2, value: 59.6, source: 'calc', flex: 'ask' }],
    next: [{ who: 'アキヤ', text: '第1号を印刷して、ノギスで測る' }],
    open: ['ふたの色']
  }, null, 1);

  if (M && M.setLedgerMigrate) M.setLedgerMigrate(migrate);

  return {
    WHO: WHO, KINDS: KINDS, STATUSES: STATUSES, SHAPES: SHAPES, MAKES: MAKES, JOINT_KINDS: JOINT_KINDS, CURVE_NOTE: CURVE_NOTE, IMPORT_EXAMPLE: IMPORT_EXAMPLE,
    whoLabel: whoLabel, whoFrom: whoFrom, senderKey: senderKey, senderLabel: senderLabel, FAMILY: FAMILY, kindLabel: kindLabel, statusLabel: statusLabel, shapeLabel: shapeLabel, makeLabel: makeLabel, jointKindLabel: jointKindLabel,
    normDecision: normDecision, normPart: normPart, normJoint: normJoint, normLook: normLook, normItem: normItem, lookIsEmpty: lookIsEmpty, lookHasArt: lookHasArt, photoLines: photoLines, markText: markText,
    migrate: migrate, autoStatus: autoStatus, status: status, statusText: statusText, essentials: essentials, lastPrint: lastPrint,
    jointGap: jointGap, gapJudge: gapJudge, addDecision: addDecision, sortedDecisions: sortedDecisions,
    summary: summary, parseImport: parseImport, applyImport: applyImport, planCount: planCount, jst: jst
  };
});
