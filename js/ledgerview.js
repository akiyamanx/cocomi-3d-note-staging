// COCOMI3D設計ノート - 台帳の画面（まとめ・いきさつ・部品とつなぎ目・写真・葵とやりとり）。
// 入れた文字・取り込み文は textContent だけで表示する（innerHTML は使わない）。保存は app.js の touch() に任せる。
'use strict';
(function (root) {
  var M = root.C3DModel, T = root.C3DTrial, L = root.C3DLedger, P = root.C3DProfile;
  var V = { noteId: '', logFilter: 'all', galFilter: 'all', editPart: '', editJoint: '', parsed: null, undo: null, importText: '' };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(text, cls, id, fn) { var b = el('button', 'btn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; if (id) b.id = id; if (fn) b.addEventListener('click', fn); return b; }
  function opts(sel, list, value) { list.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; sel.appendChild(op); }); sel.value = value == null ? '' : value; return sel; }
  function field(label, input, id) { var f = el('div', 'field'); var l = el('label', 'lbl', label); if (id) { input.id = id; l.htmlFor = id; } f.appendChild(l); f.appendChild(input); return f; }
  function textIn(value, max, ph) { var i = el('input'); i.type = 'text'; i.maxLength = max || 200; i.value = value || ''; if (ph) i.placeholder = ph; return i; }
  function area(value, max, ph, rows) { var t = el('textarea'); t.rows = rows || 2; t.maxLength = max || 500; t.value = value || ''; if (ph) t.placeholder = ph; return t; }
  function mm(v) { return v == null ? '—' : M.formatMm(v); }
  function card(title, cls) { var c = el('section', 'card' + (cls ? ' ' + cls : '')); if (title) c.appendChild(el('h2', 'card-title', title)); return c; }
  function reset(n) { if (V.noteId !== n.id) { V.noteId = n.id; V.logFilter = 'all'; V.galFilter = 'all'; V.editPart = ''; V.editJoint = ''; V.parsed = null; V.undo = null; V.importText = ''; } }
  var STATUS_CLS = { talk: 'b-talk', wait: 'b-wait', meas: 'b-meas', fix: 'b-fix', done: 'b-done' };
  function statusBadge(n) { var b = el('span', 'badge ' + (STATUS_CLS[L.status(n)] || 'b-talk'), L.statusText(n)); return b; }
  var AV = { aki: ['ア', 'a-aki'], aoi: ['葵', 'a-aoi'], mio: ['澪', 'a-mio'], koko: ['こ', 'a-ko'], kuro: ['ク', 'a-kuro'], kimi: ['き', 'a-kimi'], other: ['他', 'a-other'] };

  // 写真のサムネイル（URLは app 側でまとめて片づける）
  function thumbBox(api, photoId, alt, cls) {
    var box = el('div', cls || 'lthumb');
    if (!photoId) { box.appendChild(el('span', 'noimg', '📦')); return box; }
    var img = el('img'); img.alt = alt || ''; box.appendChild(img);
    api.photoUrl(photoId).then(function (u) { if (u) img.src = u; });
    return box;
  }
  function coverId(n) {
    if (n.coverId && (n.photos || []).some(function (p) { return p.id === n.coverId; })) return n.coverId;
    if (n.photos && n.photos[0]) return n.photos[0].id;
    var pr = T.sortedPrints(n).reverse().filter(function (p) { return p.photos.length; })[0];
    return pr ? pr.photos[0].id : '';
  }

  // ---------- いちらんの1件 ----------
  function homeItem(api, raw, open) {
    var n = L.migrate(JSON.parse(JSON.stringify(raw)));
    var li = el('li');
    var a = el('button', 'pitem'); a.type = 'button'; a.setAttribute('aria-label', n.name + ' を開く（' + L.statusText(n) + '）');
    a.appendChild(thumbBox(api, coverId(n), ''));
    var body = el('div', 'pbody');
    body.appendChild(statusBadge(n));
    body.appendChild(el('b', 'pname', n.name));
    var nx = n.next.filter(function (x) { return !x.done && x.text.trim(); })[0];
    var line = el('div', 'pnext'); line.appendChild(el('i', null, '次：'));
    line.appendChild(document.createTextNode(nx ? L.whoLabel(nx.who) + '：' + nx.text : (L.status(n) === 'done' ? 'なし（完成）' : 'まだ決めていない')));
    body.appendChild(line);
    a.appendChild(body);
    a.addEventListener('click', function () { open(n); });
    li.appendChild(a);
    return li;
  }

  // ---------- まとめ ----------
  function renderTop(api) {
    var n = api.note(); if (!n) return; reset(n);
    var host = $('topHost'); host.textContent = '';
    var sum = card(null, 'sum');
    var hero = el('div', 'hero');
    hero.appendChild(thumbBox(api, coverId(n), n.name + ' の写真'));
    var hx = el('div'); hx.appendChild(el('b', 'hero-name', n.name));
    var lp = L.lastPrint(n);
    hx.appendChild(el('div', 'hint', 'いま：' + (lp ? '第' + lp.no + '号（' + M.verdictLabel(lp.verdict) + '）' : 'まだ試作していない')));
    hero.appendChild(hx); sum.appendChild(hero);
    var dl = el('dl', 'kv');
    dl.appendChild(el('dt', null, '目的'));
    dl.appendChild(el('dd', n.brief.purpose ? null : 'un', n.brief.purpose || '未回答（「合格条件」で書く）'));
    dl.appendChild(el('dt', null, '合格条件'));
    var dd = el('dd'); var crit = n.brief.criteria.filter(function (c) { return c.text.trim(); });
    if (!crit.length) { dd.className = 'un'; dd.textContent = '未回答'; }
    else { var ul = el('ul', 'crit-mini'); crit.forEach(function (c) { ul.appendChild(el('li', null, c.text)); }); dd.appendChild(ul); }
    dl.appendChild(dd);
    dl.appendChild(el('dt', null, '状態'));
    var sd = el('dd'); var ss = el('select'); ss.id = 'topStatus'; ss.setAttribute('aria-label', '状態');
    opts(ss, [['', '自動（今は「' + L.statusLabel(L.autoStatus(n)) + '」）']].concat(L.STATUSES), n.status || '');
    ss.addEventListener('change', function () { n.status = ss.value; api.touch(); api.refreshHead(); renderTop(api); });
    sd.appendChild(ss); dl.appendChild(sd);
    sum.appendChild(dl);
    // 次にやること
    var nb = el('div', 'nextbox'); nb.id = 'topNext';
    nb.appendChild(el('b', null, '👉 次にやること'));
    var ol = el('ol');
    n.next.forEach(function (x, i) {
      if (!x.text.trim()) return;
      var li = el('li', x.done ? 'done' : '');
      var cb = el('input'); cb.type = 'checkbox'; cb.checked = x.done; cb.id = 'nx_' + i; cb.setAttribute('aria-label', 'できた: ' + x.text);
      cb.addEventListener('change', function () { x.done = cb.checked; api.touch(); renderTop(api); api.refreshHead(); });
      var lab = el('label'); lab.htmlFor = cb.id; lab.appendChild(el('u', null, L.whoLabel(x.who))); lab.appendChild(document.createTextNode('：' + x.text));
      li.appendChild(cb); li.appendChild(lab); ol.appendChild(li);
    });
    if (!ol.childNodes.length) ol.appendChild(el('li', 'un', 'まだ決めていない'));
    nb.appendChild(ol);
    var addRow = el('div', 'add-row');
    var ws = opts(el('select'), L.WHO.filter(function (w) { return w[0] !== 'other'; }), 'aki'); ws.id = 'nxWho'; ws.setAttribute('aria-label', 'だれが');
    var wt = textIn('', 200, '例: 第1号を印刷する'); wt.id = 'nxText'; wt.setAttribute('aria-label', '次にやること');
    addRow.appendChild(ws); addRow.appendChild(wt);
    addRow.appendChild(btn('足す', '', 'nxAdd', function () {
      var t = wt.value.trim(); if (!t) { wt.focus(); return; }
      if (n.next.length >= 30) { api.toast('30件までです'); return; }
      n.next.push(L.normItem({ text: t, who: ws.value }, 'next')); api.touch(); renderTop(api); api.refreshHead();
    }));
    nb.appendChild(addRow);
    if (n.next.some(function (x) { return x.done; })) nb.appendChild(btn('できたものを片づける', 'ghost', 'nxClean', function () { n.next = n.next.filter(function (x) { return !x.done; }); api.touch(); renderTop(api); }));
    sum.appendChild(nb);
    host.appendChild(sum);

    // 5つの必須チェック
    var ec = card('✅ 5つの必須チェック'); ec.id = 'topEssentials';
    var eul = el('ul', 'chk');
    L.essentials(n).forEach(function (e) {
      var li = el('li', e.done ? 'done' : 'todo');
      li.appendChild(el('span', null, e.label + (e.done ? '' : ' — ' + e.hint)));
      if (!e.done && e.go !== 'top') li.appendChild(btn('書く', 'mini', null, function () { api.goTab(e.go); }));
      eul.appendChild(li);
    });
    ec.appendChild(eul);
    host.appendChild(ec);

    // まだ決まっていないこと
    var oc = card('🧭 まだ決まっていないこと'); oc.id = 'topOpen';
    var open = n.open.filter(function (x) { return !x.done && x.text.trim(); });
    var oul = el('ul', 'chk');
    open.forEach(function (x) {
      var li = el('li', 'todo'); li.appendChild(el('span', null, x.text));
      li.appendChild(btn('決まった', 'mini', null, function () {
        var what = prompt('「' + x.text + '」は、どう決まった？（いきさつに残ります）', '');
        if (what === null) return;
        x.done = true;
        L.addDecision(n, { who: 'aki', kind: 'decide', text: x.text + ' → ' + (what.trim() || '決まった') });
        api.touch(); renderTop(api);
      }));
      oul.appendChild(li);
    });
    if (!open.length) oul.appendChild(el('li', 'none', n.openNone ? 'なし（ぜんぶ決まっている）' : 'まだ書いていません'));
    oc.appendChild(oul);
    oc.appendChild(el('p', 'hint', '「まだ決まっていない」は、おまかせではありません。決まるまで葵ちゃんは勝手に決めません。'));
    var orow = el('div', 'add-row');
    var ot = textIn('', 300, '例: ふたの色'); ot.id = 'opText'; ot.setAttribute('aria-label', 'まだ決まっていないこと');
    orow.appendChild(ot);
    orow.appendChild(btn('足す', '', 'opAdd', function () {
      var t = ot.value.trim(); if (!t) { ot.focus(); return; }
      if (n.open.length >= 60) { api.toast('60件までです'); return; }
      n.open.push(L.normItem({ text: t }, 'open')); n.openNone = false; api.touch(); renderTop(api);
    }));
    oc.appendChild(orow);
    if (!open.length && !n.openNone) oc.appendChild(btn('決まっていないことは「なし」', 'ghost', 'opNone', function () { n.openNone = true; api.touch(); renderTop(api); }));
    host.appendChild(oc);

    var rc = card('📌 いちばん大事な約束');
    var rul = el('ul', 'chk');
    ['合格条件を、設計より先に決める', '寸法には「どこから来た数字か」を付ける', '「変えちゃダメ／相談OK／まだ測ってない」を分ける', 'ぶつからない確認は、強さの確認ではない'].forEach(function (t) { rul.appendChild(el('li', null, t)); });
    rc.appendChild(rul); host.appendChild(rc);
    var go = el('div', 'row wrap');
    go.appendChild(btn('🤝 葵とやりとり（見せる・取り込む）', 'primary', 'topAoi', function () { api.goTab('aoi'); }));
    go.appendChild(btn('📦 仕様書・ZIP', '', 'topSpec', function () { api.goTab('spec'); }));
    host.appendChild(go);
  }

  // ---------- いきさつ ----------
  function renderLog(api) {
    var n = api.note(); if (!n) return; reset(n);
    var host = $('logHost'); host.textContent = '';
    host.appendChild(el('p', 'hint', 'だれが・いつ・何を決めたか。消さずに足していきます（まちがえたら「取り消し」で線を引く）。'));
    var add = el('details', 'card log-add'); add.id = 'logAdd'; add.open = !!V.logAddOpen;
    add.addEventListener('toggle', function () { V.logAddOpen = add.open; });
    add.appendChild(el('summary', null, '＋ いきさつを足す'));
    var g = el('div', 'tr-grid');
    var ws = opts(el('select'), L.WHO, 'aki');
    var ks = opts(el('select'), L.KINDS, 'decide');
    g.appendChild(field('だれ', ws, 'lgWho')); g.appendChild(field('種類', ks, 'lgKind'));
    add.appendChild(g);
    var wn = textIn('', 30, '例: ほかのAIの名前'); var wnf = field('名前（その他のとき）', wn, 'lgWhoName'); wnf.hidden = true; add.appendChild(wnf);
    ws.addEventListener('change', function () { wnf.hidden = ws.value !== 'other'; });
    var tx = area('', 1000, '例: ふたの外のりを 59.6mm にする'); add.appendChild(field('何を', tx, 'lgText'));
    var wy = area('', 600, '例: 箱の内のり − すき間 0.4', 1); add.appendChild(field('理由（あれば）', wy, 'lgWhy'));
    add.appendChild(btn('足す', 'primary', 'lgAdd', function () {
      var t = tx.value.trim(); if (!t) { tx.focus(); return; }
      if (n.decisions.length >= 2000) { api.toast('2000件までです'); return; }
      L.addDecision(n, { who: ws.value, whoName: wn.value, kind: ks.value, text: t, why: wy.value, at: new Date().toISOString() });
      api.touch(); api.toast('いきさつを足しました'); renderLog(api);
    }));
    host.appendChild(add);
    var fl = el('div', 'filter'); fl.setAttribute('role', 'group'); fl.setAttribute('aria-label', '種類でしぼる');
    [['all', 'ぜんぶ']].concat(L.KINDS).forEach(function (k) {
      var b = el('button', 'fchip', k[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(V.logFilter === k[0])); b.setAttribute('data-kind', k[0]);
      b.addEventListener('click', function () { V.logFilter = k[0]; renderLog(api); }); fl.appendChild(b);
    });
    host.appendChild(fl);
    var list = L.sortedDecisions(n).filter(function (d) { return V.logFilter === 'all' || d.kind === V.logFilter; });
    var ul = el('ul', 'tl'); ul.id = 'logList';
    list.forEach(function (d) {
      var li = el('li', d.voided ? 'voided' : '');
      var av = AV[d.who] || AV.other; li.appendChild(el('div', 'av ' + av[1], d.who === 'other' && d.whoName ? d.whoName.slice(0, 1) : av[0]));
      var box = el('div', 'box');
      var who = el('div', 'who'); who.appendChild(el('b', null, L.whoLabel(d.who, d.whoName))); who.appendChild(document.createTextNode(' ・ ' + L.jst(d.at)));
      box.appendChild(who);
      if (d.via && d.via.from) { var vb0 = el('div', 'via-badge'); vb0.appendChild(el('span', 'sender-badge s-' + d.via.from, '📬 ' + L.senderLabel(d.via.from) + 'のお届け')); box.appendChild(vb0); }
      var p = el('p'); p.appendChild(el('span', 'kind k-' + d.kind, L.kindLabel(d.kind))); p.appendChild(document.createTextNode(d.text)); box.appendChild(p);
      if (d.why) box.appendChild(el('div', 'why', d.why));
      if (d.voided) box.appendChild(el('div', 'why', '取り消し' + (d.voidWhy ? '：' + d.voidWhy : '')));
      else {
        var vb = btn('取り消し', 'ghost mini', null, function () {
          var why = prompt('取り消す理由（消さずに線を引きます）', ''); if (why === null) return;
          d.voided = true; d.voidWhy = why.slice(0, 300); api.touch(); renderLog(api);
        });
        vb.setAttribute('aria-label', 'このいきさつを取り消す'); box.appendChild(vb);
      }
      li.appendChild(box); ul.appendChild(li);
    });
    if (!list.length) host.appendChild(el('p', 'empty', 'まだありません。葵ちゃんからの取り込み文で、まとめて入れることもできます。'));
    host.appendChild(ul);
  }

  // ---------- 部品・つなぎ目・見た目 ----------
  function renderParts(api) {
    var n = api.note(); if (!n) return; reset(n);
    var host = $('partsHost'); host.textContent = '';
    host.appendChild(el('h2', 'sec-title', '🧩 部品'));
    var grid = el('div', 'parts-grid'); grid.id = 'partList';
    n.parts.forEach(function (p) {
      var c = el('div', 'part' + (V.editPart === p.id ? ' editing' : ''));
      if (V.editPart === p.id) {
        var nm = textIn(p.name, 60); c.appendChild(field('名前', nm, 'pt_name'));
        var sh = opts(el('select'), L.SHAPES, p.shape); c.appendChild(field('形', sh, 'pt_shape'));
        var mk = opts(el('select'), L.MAKES, p.make); c.appendChild(field('作り方', mk, 'pt_make'));
        var me = area(p.memo, 400, '', 2); c.appendChild(field('メモ', me, 'pt_memo'));
        var r = el('div', 'row wrap');
        r.appendChild(btn('決定', 'primary', 'pt_save', function () { p.name = nm.value.trim().slice(0, 60) || '名前のない部品'; p.shape = sh.value; p.make = mk.value; p.memo = me.value.slice(0, 400); V.editPart = ''; api.touch(); renderParts(api); }));
        r.appendChild(btn('消す', 'danger', null, function () { if (!confirm('部品「' + p.name + '」を消します。よろしいですか？')) return; n.parts = n.parts.filter(function (q) { return q !== p; }); V.editPart = ''; api.touch(); renderParts(api); }));
        c.appendChild(r);
      } else {
        c.appendChild(el('b', null, p.name));
        c.appendChild(el('small', null, L.shapeLabel(p.shape)));
        c.appendChild(el('small', null, '作り方: ' + L.makeLabel(p.make).replace(/（.*$/, '')));
        if (p.memo) c.appendChild(el('small', 'memo', p.memo));
        var eb = btn('✏ 直す', 'mini', null, function () { V.editPart = p.id; renderParts(api); }); eb.setAttribute('aria-label', '部品「' + p.name + '」を直す'); c.appendChild(eb);
      }
      grid.appendChild(c);
    });
    host.appendChild(grid);
    if (!n.parts.length) host.appendChild(el('p', 'empty', 'まだ部品がありません。1つの物でも「本体」として足しておくと、つなぎ目が書きやすいよ。'));
    host.appendChild(btn('＋ 部品を足す', '', 'ptAdd', function () {
      if (n.parts.length >= 40) { api.toast('40個までです'); return; }
      var p = L.normPart({ name: '部品' + (n.parts.length + 1) }); n.parts.push(p); V.editPart = p.id; api.touch(); renderParts(api);
    }));
    if (n.parts.some(function (p) { return p.shape === 'curve'; })) host.appendChild(el('p', 'warn-box', '⚠ ' + L.CURVE_NOTE));

    host.appendChild(el('h2', 'sec-title', '🔗 つなぎ目（部品どうしがくっつく所）'));
    var jl = el('div'); jl.id = 'jointList';
    n.joints.forEach(function (j) { jl.appendChild(jointCard(api, n, j)); });
    host.appendChild(jl);
    if (!n.joints.length) host.appendChild(el('p', 'empty', n.noJoints ? 'つなぎ目なし（1つの部品だけ）にしています。' : 'まだ書いていません。つなぎ目があれば足してね。なければ「つなぎ目なし」を押す。'));
    var jr = el('div', 'row wrap');
    jr.appendChild(btn('＋ つなぎ目を足す', '', 'jtAdd', function () {
      if (n.joints.length >= 60) { api.toast('60個までです'); return; }
      var j = L.normJoint({ name: '', kind: 'fit' }); n.joints.push(j); n.noJoints = false; V.editJoint = j.id; api.touch(); renderParts(api);
    }));
    if (!n.joints.length) jr.appendChild(btn(n.noJoints ? '「つなぎ目なし」をやめる' : 'つなぎ目なし', 'ghost', 'jtNone', function () { n.noJoints = !n.noJoints; api.touch(); renderParts(api); }));
    host.appendChild(jr);

    host.appendChild(el('h2', 'sec-title', '🎨 見た目を大事にするところ'));
    if (!n.lookOn) {
      host.appendChild(el('p', 'hint', '飾る物・見せる物なら、雰囲気や見る向きを残しておこう（なくてもOK）。'));
      host.appendChild(btn('見た目の欄を使う', '', 'lkOn', function () { n.lookOn = true; api.touch(); renderParts(api); }));
    } else {
      var lc = card(null, 'look'); lc.id = 'lookCard';
      [['mood', '雰囲気', '例: まるくて、ちょっとねむそう'], ['refs', '参考の絵・写真', '例: アキヤのスケッチ（写真タブ）'], ['place', '置き場所・見る向き', '例: 机の上。横から見る'], ['size', '大きさ', '例: 高さ 40mm くらい'], ['keep', 'ゆずれない所', '例: ねむそうな目'], ['free', 'おまかせにする所（はっきり任せる所だけ）', '例: 耳の形（つなぎ目は除く）']].forEach(function (k) {
        var t = area(n.look[k[0]], k[0] === 'size' ? 200 : 300, k[2], 1);
        t.addEventListener('input', function () { n.look[k[0]] = t.value.slice(0, 300); api.touch(); });
        lc.appendChild(field(k[1], t, 'lk_' + k[0]));
      });
      lc.appendChild(el('p', 'hint', '空のところは「未回答」です。おまかせにしたい所だけ「おまかせにする所」に書いてね。'));
      host.appendChild(lc);
    }
    // v0.6.0: つくり方・質感のチップ（アート・キャラもの向け。ふだんは閉じている）
    if (root.C3DArtView) host.appendChild(root.C3DArtView.lookArtSection(api, n));
  }
  function jointCard(api, n, j) {
    var c = el('div', 'card joint' + (j.flex === 'ask' ? ' ask' : (j.flex === 'fixed' ? '' : ' pend')));
    var g = L.gapJudge(j);
    if (V.editJoint === j.id) {
      c.appendChild(field('つなぎ目の名前', (function () { var i = textIn(j.name, 80, '例: ふた ⇔ パンダ（軸と穴）'); i.addEventListener('input', function () { j.name = i.value.slice(0, 80); api.touch(); }); return i; })(), 'jt_name'));
      var ks = opts(el('select'), L.JOINT_KINDS, j.kind); ks.addEventListener('change', function () { j.kind = ks.value; api.touch(); }); c.appendChild(field('種類', ks, 'jt_kind'));
      var grid = el('div', 'tr-grid');
      function side(k, title) {
        var box = el('div', 'jside'); box.appendChild(el('div', 'lbl', title));
        var nm = textIn(j[k + 'Name'], 60, k === 'a' ? '例: 穴・内のり' : '例: 軸・外のり'); nm.id = 'jt_' + k + 'Name'; nm.setAttribute('aria-label', title + 'の名前');
        nm.addEventListener('input', function () { j[k + 'Name'] = nm.value.slice(0, 60); api.touch(); }); box.appendChild(nm);
        var v = textIn(j[k + 'Mm'] == null ? '' : String(j[k + 'Mm']), 10, 'mm'); v.id = 'jt_' + k + 'Mm'; v.inputMode = 'decimal'; v.setAttribute('aria-label', title + 'の寸法（mm）');
        v.addEventListener('input', function () { var x = M.parseMm(v.value); if (!Number.isNaN(x)) { j[k + 'Mm'] = x; api.touch(); } }); box.appendChild(v);
        var so = opts(el('select'), [['', '出どころ: 未回答']].concat(M.SOURCES), j[k + 'Source']); so.id = 'jt_' + k + 'Source'; so.setAttribute('aria-label', title + 'の出どころ');
        so.addEventListener('change', function () { j[k + 'Source'] = so.value; api.touch(); }); box.appendChild(so);
        return box;
      }
      grid.appendChild(side('a', 'A（受ける側）')); grid.appendChild(side('b', 'B（入る側）')); c.appendChild(grid);
      var gg = el('div', 'tr-grid');
      function gapIn(k, label) { var i = textIn(j[k] == null ? '' : String(j[k]), 8, 'mm'); i.inputMode = 'decimal'; i.addEventListener('input', function () { var t = i.value.trim(); var x = t === '' ? null : Number(t.replace(/[．。]/g, '.').replace(/[０-９]/g, function (c2) { return String.fromCharCode(c2.charCodeAt(0) - 0xFEE0); })); if (x === null || isFinite(x)) { j[k] = x === null ? null : Math.round(x * 1000) / 1000; api.touch(); } }); return field(label, i, 'jt_' + k); }
      gg.appendChild(gapIn('gapMin', 'すき間のねらい（小）mm')); gg.appendChild(gapIn('gapMax', 'すき間のねらい（大）mm')); c.appendChild(gg);
      var fx = opts(el('select'), [['', '変えてよさ: 未回答']].concat(M.FLEXES), j.flex); fx.addEventListener('change', function () { j.flex = fx.value; api.touch(); }); c.appendChild(field('変えてよさ', fx, 'jt_flex'));
      var me = area(j.memo, 400, '例: パンダの形が変わっても、軸の太さ 5.8mm は動かさない', 2); me.addEventListener('input', function () { j.memo = me.value.slice(0, 400); api.touch(); }); c.appendChild(field('メモ', me, 'jt_memo'));
      var r = el('div', 'row wrap');
      r.appendChild(btn('決定', 'primary', 'jt_save', function () { V.editJoint = ''; renderParts(api); }));
      r.appendChild(btn('消す', 'danger', null, function () { if (!confirm('このつなぎ目を消します。よろしいですか？')) return; n.joints = n.joints.filter(function (q) { return q !== j; }); V.editJoint = ''; api.touch(); renderParts(api); }));
      c.appendChild(r);
      return c;
    }
    var head = el('div', 'jhead'); head.appendChild(el('b', null, j.name || '（名前なし）'));
    head.appendChild(el('span', 'tag' + (j.flex === 'ask' ? ' ai' : (j.flex === 'fixed' ? '' : ' pend')), j.flex ? M.flexLabel(j.flex) : '変えてよさ: 未回答'));
    c.appendChild(head);
    c.appendChild(el('div', 'hint', L.jointKindLabel(j.kind)));
    var gap = el('div', 'gap');
    function cell(t, v, src) { var d = el('div'); d.appendChild(el('em', null, t)); d.appendChild(el('strong', null, mm(v))); d.appendChild(el('span', null, src ? M.sourceLabel(src) : '出どころ未回答')); return d; }
    gap.appendChild(cell(j.aName || 'A', j.aMm, j.aSource)); gap.appendChild(cell(j.bName || 'B', j.bMm, j.bSource));
    var gc = el('div', 'g-' + (g.judge || 'none')); gc.appendChild(el('em', null, 'すき間（A−B）')); gc.appendChild(el('strong', null, mm(g.g))); gc.appendChild(el('span', 'gj', g.text)); gap.appendChild(gc);
    c.appendChild(gap);
    if (g.g != null && j.gapMin != null && j.gapMax != null && j.gapMax > j.gapMin) {
      var span = j.gapMax - j.gapMin, lo = j.gapMin - span, hi = j.gapMax + span;
      var pos = Math.max(0, Math.min(100, (g.g - lo) / (hi - lo) * 100));
      var bar = el('div', 'gapbar'); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', 'すき間 ' + mm(g.g) + '。' + g.text);
      var mk = el('i'); mk.style.left = 'calc(' + pos.toFixed(1) + '% - 3px)'; bar.appendChild(mk); c.appendChild(bar);
      var lb = el('div', 'gaplabels'); ['きつい', 'ちょうどいい', 'ゆるい'].forEach(function (t) { lb.appendChild(el('span', null, t)); }); c.appendChild(lb);
    }
    c.appendChild(el('p', 'hint', 'ねらい：すき間 ' + (j.gapMin == null ? '?' : j.gapMin) + '〜' + (j.gapMax == null ? '?' : j.gapMax) + 'mm' + (j.memo ? '。' + j.memo : '')));
    var eb = btn('✏ 直す', 'mini', null, function () { V.editJoint = j.id; renderParts(api); }); eb.setAttribute('aria-label', 'つなぎ目「' + (j.name || '名前なし') + '」を直す'); c.appendChild(eb);
    return c;
  }

  // ---------- 写真（ぜんぶ） ----------
  function allPhotos(n) {
    var out = [];
    (n.photos || []).forEach(function (p, i) { out.push({ id: p.id, group: 'design', label: p.view === 'render' ? '✨ 完成イメージ' : (p.view === 'actual' ? '📷 できた現物' : '設計の元'), caption: p.caption || M.photoLabelShort(p.label) + '（' + (i + 1) + '枚目）', at: p.addedAt, photo: p }); });
    T.sortedPrints(n).forEach(function (pr) { pr.photos.forEach(function (ph, i) { out.push({ id: ph.id, group: 'p' + pr.no, label: '第' + pr.no + '号', caption: ph.caption || '写真 ' + (i + 1), at: ph.addedAt, print: pr }); }); });
    return out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  }
  function renderGallery(api) {
    var n = api.note(); if (!n) return; reset(n);
    var host = $('galHost'); host.textContent = '';
    var all = allPhotos(n);
    var fl = el('div', 'filter'); fl.setAttribute('role', 'group'); fl.setAttribute('aria-label', 'しぼりこみ');
    var groups = [['all', 'ぜんぶ'], ['design', '設計の元']].concat(T.sortedPrints(n).map(function (p) { return ['p' + p.no, '第' + p.no + '号']; }));
    if (!groups.some(function (g) { return g[0] === V.galFilter; })) V.galFilter = 'all';
    groups.forEach(function (g) { var b = el('button', 'fchip', g[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(V.galFilter === g[0])); b.addEventListener('click', function () { V.galFilter = g[0]; renderGallery(api); }); fl.appendChild(b); });
    host.appendChild(fl);
    var grid = el('div', 'gal'); grid.id = 'galGrid';
    all.filter(function (x) { return V.galFilter === 'all' || x.group === V.galFilter; }).forEach(function (x) {
      var b = el('button', 'ph'); b.type = 'button'; b.setAttribute('aria-label', x.label + '：' + x.caption + (x.photo ? '（押すと寸法を書く）' : '（押すと試作の記録へ）'));
      b.appendChild(thumbBox(api, x.id, '', 'gthumb'));
      var p = el('p'); p.appendChild(el('b', null, x.label + (x.at ? ' ・ ' + L.jst(x.at) : ''))); p.appendChild(document.createTextNode(x.caption)); b.appendChild(p);
      b.addEventListener('click', function () { if (x.photo) api.openEditor(x.photo); else api.openPrint(x.print.no); });
      grid.appendChild(b);
    });
    host.appendChild(grid);
    if (!all.length) host.appendChild(el('p', 'empty', 'まだ写真がありません。'));
    var r = el('div', 'row wrap photo-add');
    var lc = el('label', 'btn primary', '📷 撮る'); lc.htmlFor = 'galCamera'; var ic = el('input'); ic.type = 'file'; ic.id = 'galCamera'; ic.accept = 'image/*'; ic.setAttribute('capture', 'environment'); ic.className = 'vh';
    var lp = el('label', 'btn', '🖼 選ぶ'); lp.htmlFor = 'galPick'; var ip = el('input'); ip.type = 'file'; ip.id = 'galPick'; ip.accept = 'image/*'; ip.multiple = true; ip.className = 'vh';
    [ic, ip].forEach(function (inp) { inp.addEventListener('change', function () { api.addNotePhotos(inp.files); inp.value = ''; }); });
    r.appendChild(lc); r.appendChild(ic); r.appendChild(lp); r.appendChild(ip); host.appendChild(r);
    host.appendChild(el('p', 'hint', '写真は小さくして（長いほう1600px・約0.3MB）この端末に保存します。ここで足した写真は「設計の元」に入ります（試作の写真は「試作」から）。'));
  }

  // ---------- 葵とやりとり ----------
  function renderAoi(api) {
    var n = api.note(); if (!n) return; reset(n);
    var host = $('aoiHost'); host.textContent = '';
    var sc = card('👀 葵に見せる（まとめ）'); sc.id = 'aoiShow';
    sc.appendChild(el('p', 'hint', '今の台帳を文章にまとめます。葵ちゃんとのお話に貼ってね。写真や鍵は入りません（ここちゃんにも、そのまま貼れます）。'));
    var text = L.summary(n, { version: P.version });
    var pre = el('pre', 'spec-preview', text); pre.id = 'aoiSummary'; pre.tabIndex = 0; pre.setAttribute('aria-label', '葵に見せるまとめ');
    var st = el('p', 'status'); st.setAttribute('role', 'status');
    sc.appendChild(btn('📋 まとめをコピー', 'primary', 'aoiCopy', function () {
      var t = L.summary(api.note(), { version: P.version });
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { st.textContent = 'コピーしました（' + t.length + '文字）'; }, function () { st.textContent = 'コピーできませんでした。下の文を長押しで選んでね'; });
      else st.textContent = 'この端末ではコピーできません。下の文を長押しで選んでね';
    }));
    sc.appendChild(st); sc.appendChild(pre);
    var kb = btn('🌸 ここちゃんに渡す用で書き出す', '', 'kokoExport', function () {
      var t = L.summary(api.note(), { version: P.version, forKoko: true });
      pre.textContent = t; pre.setAttribute('aria-label', 'ここちゃんに渡す用のまとめ');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { st.textContent = '🌸 ここちゃんに渡す用の文をコピーしました（' + t.length + '文字）。AI Studio に貼ってね'; }, function () { st.textContent = 'コピーできませんでした。下の文を長押しで選んでね'; });
      else st.textContent = 'この端末ではコピーできません。下の文を長押しで選んでね';
    });
    sc.appendChild(kb);
    sc.appendChild(el('p', 'hint', '🌸 ここちゃんは GitHub を読めないので、この文をコピーして Google AI Studio に貼ってね。ここちゃんの返事は、下の「取り込み文」に貼れば入れられます（先頭に「送り主: ここ」とあると、ここちゃんからとして残ります）。'));
    host.appendChild(sc);

    var ic = card('📥 葵からの取り込み文'); ic.id = 'aoiImport';
    ic.appendChild(el('p', 'hint', '家族（🌸ここちゃん・🌙澪ちゃん・🔮クロちゃん・🌟きみちゃん・🦋葵）が作った「取り込み文」を貼って「読み取る」を押すと、何が変わるかを先に見せます。よければ「取り込む」。前の号は上書きしません。'));
    var ta = area(V.importText, 100000, '{"cocomi3d_import":1, ...} か、「決めた: 〜」の行', 6); ta.id = 'aoiIn'; ta.setAttribute('aria-label', '取り込み文');
    ta.addEventListener('input', function () { V.importText = ta.value; if (V.parsed) { V.parsed = null; drawPreview(); } });
    ic.appendChild(ta);
    var row = el('div', 'row wrap');
    row.appendChild(btn('🔍 読み取る（まだ変えない）', 'primary', 'aoiParse', function () { V.parsed = L.parseImport(ta.value, api.note()); drawPreview(); }));
    ic.appendChild(row);
    var pv = el('div', 'import-preview'); pv.id = 'aoiPreview'; pv.setAttribute('aria-live', 'polite'); ic.appendChild(pv);
    function drawPreview() {
      pv.textContent = '';
      var r = V.parsed; if (!r) return;
      if (!r.ok) { pv.appendChild(el('p', 'err', '読み取れませんでした: ' + r.error)); return; }
      pv.appendChild(el('div', 'lbl', 'こう変わります（' + r.changes.length + '件）'));
      var ul = el('ul', 'chk'); r.changes.forEach(function (c) { ul.appendChild(el('li', null, c)); }); pv.appendChild(ul);
      r.warnings.forEach(function (w) { pv.appendChild(el('p', 'warn-line', '⚠ ' + w)); });
      var rr = el('div', 'row wrap');
      rr.appendChild(btn('✅ 取り込む', 'primary', 'aoiApply', function () {
        var fixed = r.plan.dims.filter(function (d) { return d.fixed; });
        if (fixed.length && !confirm('「変えちゃダメ」の寸法（' + fixed.map(function (d) { return M.circled(d.no); }).join('') + '）を変える内容が入っています。アキヤと確かめましたか？ 取り込むと、いきさつに残ります。')) return;
        var nn = api.note();
        V.undo = JSON.stringify(nn);
        L.applyImport(nn, r.plan);
        V.parsed = null; V.importText = ''; ta.value = '';
        api.touch(); api.flush(); api.refreshHead();
        api.toast('取り込みました（' + L.planCount(r.plan) + '）');
        renderAoi(api);
      }));
      rr.appendChild(btn('やめる', '', 'aoiCancel', function () { V.parsed = null; drawPreview(); }));
      pv.appendChild(rr);
    }
    drawPreview();
    if (V.undo) {
      ic.appendChild(btn('↩ さっきの取り込みを取り消す', 'danger', 'aoiUndo', function () {
        if (!confirm('さっきの取り込みの前にもどします。よろしいですか？')) return;
        var old = JSON.parse(V.undo); V.undo = null;
        api.replaceNote(old).then(function () { api.toast('取り込みの前にもどしました'); renderAoi(api); });
      }));
    }
    var det = el('details', 'help'); det.appendChild(el('summary', null, '取り込み文の書き方（家族向け）'));
    det.appendChild(el('p', 'hint', 'JSON の形（```json で囲んでもOK）:'));
    det.appendChild(el('pre', 'spec-preview', L.IMPORT_EXAMPLE));
    det.appendChild(el('p', 'hint', '使える項目: decisions（いきさつ）/ dims（写真に矢印がある寸法の番号）/ prints（第N号の記録・次の号）/ parts / joints / look / next（入れかえ）/ open / brief / status / noJoints。固定された号は変えません。'));
    det.appendChild(el('p', 'hint', '1行ずつの形: 「決めた: 〜」「助言: 〜」「補正: 〜」「結果: 〜」「質問: 〜」「メモ: 〜」「次: アキヤ: 〜」「未定: 〜」。行の頭に [澪] のように書くと「だれ」になります。「理由: 〜」も付けられます。先頭に「送り主: ここ」のように1行書くと、取り込んだ記録に「🌸ここちゃんから」と残ります（送り主: koko / mio / kuro / aoi / kimi）。'));
    ic.appendChild(det);
    host.appendChild(ic);
  }

  root.C3DLedgerView = { homeItem: homeItem, renderTop: renderTop, renderLog: renderLog, renderParts: renderParts, renderGallery: renderGallery, renderAoi: renderAoi,
    statusBadge: statusBadge, coverId: coverId, reset: function () { V.noteId = ''; } };
})(window);
