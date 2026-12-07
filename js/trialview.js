// COCOMI3D設計ノート - 「6 試作の記録」の画面（第1号, 第2号… と比べ表）。計算は trial.js。
// 前の号は上書きしない: 次の号を作ると前の号は「固定」になり、直すときは確認が出て「直した記録」が残る。
// 入れた文字は textContent / value だけで表示する（innerHTML は使わない）。
'use strict';
(function (root) {
  var M = root.C3DModel, T = root.C3DTrial, DB = root.C3DDB;
  var V = { noteId: '', sel: 0, cmpA: 0, cmpB: 0, open: {}, logged: {}, urls: [] };

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function $(id) { return document.getElementById(id); }
  function revokeUrls() { V.urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* 無視 */ } }); V.urls = []; }
  function thumb(photoId, alt) {
    var img = el('img', 'tr-thumb'); img.alt = alt || '試作の写真';
    DB.getPhoto(photoId).then(function (b) { if (b) { var u = URL.createObjectURL(b); V.urls.push(u); img.src = u; } });
    return img;
  }
  function opts(sel, list, value) {
    list.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
    sel.value = value;
  }
  function mmText(v) { return v == null ? '' : String(v); }

  function render(api) {
    var n = api.note(); if (!n) return;
    if (V.noteId !== n.id) { V.noteId = n.id; V.sel = 0; V.cmpA = 0; V.cmpB = 0; V.open = {}; V.logged = {}; }
    revokeUrls();
    var host = $('trHost'); host.textContent = ''; cmpHost = null;
    var list = T.sortedPrints(n);
    if (!V.sel || !T.findPrint(n, V.sel)) V.sel = list.length ? list[list.length - 1].no : 0;

    host.appendChild(el('p', 'hint', '刷るたびに「第1号、第2号…」と記録します。設計の値と、ノギスで測った値を並べて、なぜずれたかを見立てて、次に変えることを決めます。前の号は消さずに残ります。'));
    var add = el('button', 'btn primary', list.length ? '＋ 次の号をつくる（第' + T.nextNo(n) + '号）' : '＋ 第1号をつくる'); add.type = 'button'; add.id = 'trAdd';
    add.addEventListener('click', function () {
      if (M.briefIsEmpty(n.brief) && !confirm('合格条件がまだ書かれていません。先に「合格条件」を書くと、号ごとに同じ基準で見比べられます。このまま作りますか？')) return;
      var p = T.addNextPrint(n); V.sel = p.no; api.touch(); render(api);
      api.toast(T.label(p) + 'を作りました' + (list.length ? '（前の号は固定しました）' : ''));
    });
    if (!list.length) {
      host.appendChild(add);
      host.appendChild(el('p', 'empty', 'まだ試作の記録がありません。「＋ 第1号をつくる」を押すと、写真の寸法から「測る場所」の下書きができます。'));
      return;
    }
    // 号のカード（新しい号が上）。押すと下の記録が開く
    var cards = el('div', 'pv-list'); cards.setAttribute('role', 'group'); cards.setAttribute('aria-label', '試作の号');
    list.slice().reverse().forEach(function (p) { cards.appendChild(printCard(n, p, api)); });
    host.appendChild(cards);
    host.appendChild(add);
    var p = T.findPrint(n, V.sel);
    host.appendChild(editorCard(api, n, p, list));
  }
  function printCard(n, p, api) {
    var measured = p.points.some(function (x) { return x.measuredMm != null; });
    var b = el('button', 'pv' + (p.no === V.sel ? ' sel' : '') + (!p.lockedAt ? ' cur' : '')); b.type = 'button';
    b.setAttribute('data-print', String(p.no)); b.setAttribute('aria-pressed', String(p.no === V.sel));
    b.setAttribute('aria-label', T.label(p) + (p.lockedAt ? '（固定）' : '') + ' の記録を開く');
    var hd = el('div', 'hd'); hd.appendChild(el('b', null, T.label(p)));
    hd.appendChild(el('span', 'badge ' + (p.verdict === 'pass' ? 'b-done' : (measured ? 'b-fix' : 'b-wait')), p.verdict ? M.verdictLabel(p.verdict) : (measured ? '測定ずみ' : '印刷・測定まだ')));
    if (p.lockedAt) hd.appendChild(el('span', 'lock', '🔒 固定'));
    b.appendChild(hd);
    var sp = el('div', 'sp');
    [['材料', p.material], ['向き', p.orientation], ['設定', p.settings]].forEach(function (x) { var d = el('div'); d.appendChild(el('b', null, x[0])); d.appendChild(document.createTextNode(x[1] || '—')); sp.appendChild(d); });
    b.appendChild(sp);
    var f = p.feel; var feel = [];
    if (f.tight) feel.push(lookupLabel(M.FEEL_TIGHT, f.tight)); if (f.wobble && f.wobble !== 'none') feel.push('ガタ' + lookupLabel(M.FEEL_AMOUNT, f.wobble)); if (f.warp && f.warp !== 'none') feel.push('反り' + lookupLabel(M.FEEL_AMOUNT, f.warp)); if (f.snag) feel.push('引っかかる: ' + f.snag);
    if (feel.length) b.appendChild(el('p', 'feel', 'さわった感じ：' + feel.join('・')));
    var causes = {}; p.points.forEach(function (x) { if (x.cause) causes[M.causeLabel(x.cause)] = 1; });
    if (Object.keys(causes).length) b.appendChild(el('p', 'cause', '原因の見立て：' + Object.keys(causes).join('／')));
    if (p.changes) b.appendChild(el('p', 'cause', '変えたこと：' + p.changes));
    if (p.photos.length) { var mini = el('div', 'mini'); p.photos.slice(0, 3).forEach(function (ph, i) { mini.appendChild(thumb(ph.id, T.label(p) + 'の写真 ' + (i + 1))); }); b.appendChild(mini); }
    b.addEventListener('click', function () { V.sel = p.no; render(api); var e = $('trEditor'); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'start' }); });
    return b;
  }
  function lookupLabel(list, v) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][1]; return ''; }

  // 比べる（別の画面）
  function renderCompare(api) {
    var n = api.note(); if (!n) return;
    if (V.noteId !== n.id) { V.noteId = n.id; V.sel = 0; V.cmpA = 0; V.cmpB = 0; V.open = {}; V.logged = {}; }
    revokeUrls();
    var host = $('cmpHost'); host.textContent = '';
    var list = T.sortedPrints(n);
    if (!list.length) { host.appendChild(el('p', 'empty', 'まだ試作の記録がありません。「試作」で第1号をつくると、ここで比べられます。')); return; }
    host.appendChild(compareCard(api, n, list));
  }

  function editorCard(api, n, p, list) {
    var card = el('section', 'card tr-card'); card.id = 'trEditor'; card.setAttribute('aria-label', T.label(p) + 'の記録');
    var head = el('div', 'row between wrap');
    head.appendChild(el('h3', 'ck-title', T.label(p) + 'の記録'));
    var locked = !!p.lockedAt && !V.open[p.id];
    if (p.lockedAt) {
      var lb = el('button', 'btn', locked ? '✏ 直す（直した記録が残ります）' : '🔒 固定にもどす'); lb.type = 'button'; lb.id = 'trUnlock';
      lb.addEventListener('click', function () {
        if (locked) {
          if (!confirm(T.label(p) + 'は、次の号を作ったときに固定した記録です。直すと「直した記録」が残ります。直しますか？')) return;
          V.open[p.id] = true; V.logged = {}; T.logEdit(p, '直し始めた'); api.touch();
        } else delete V.open[p.id];
        render(api);
      });
      head.appendChild(lb);
    }
    card.appendChild(head);
    if (p.lockedAt) card.appendChild(el('p', 'hint', locked ? '🔒 次の号を作ったので固定しています。読むだけにしてあります。' : '✏ 直せる状態です。直した回数は仕様書に残ります（直した回数: ' + (p.edits || []).length + '）。'));
    var dis = locked;
    function touch(what) {
      if (p.lockedAt && V.open[p.id] && what && !V.logged[p.id + what]) { V.logged[p.id + what] = 1; T.logEdit(p, what); }   // 同じ種類の直しは1回だけ書く
      api.touch();
    }

    // 条件
    var g = el('div', 'tr-grid');
    function textField(label, key, max, ph, multi) {
      var f = el('div', 'field'); var id = 'tr_' + key;
      var lab = el('label', 'lbl', label); lab.htmlFor = id; f.appendChild(lab);
      var inp = multi ? el('textarea') : el('input');
      if (!multi) inp.type = 'text'; else inp.rows = 2;
      inp.id = id; inp.maxLength = max; inp.value = p[key] || ''; inp.placeholder = ph || ''; inp.disabled = dis;
      inp.addEventListener('input', function () { p[key] = inp.value.slice(0, max); touch(label + 'を直した'); refreshHint(); });
      f.appendChild(inp); return f;
    }
    g.appendChild(textField('材料', 'material', 80, '例: PLA'));
    g.appendChild(textField('刷る向き', 'orientation', 120, '例: ふたを下にして平らに'));
    card.appendChild(g);
    card.appendChild(textField('印刷の設定', 'settings', 400, '例: 層の厚さ0.2mm、壁3周、中身15%', true));
    card.appendChild(textField('前の号から変えたこと・なぜ変えたか', 'changes', 600, '例: ふたを0.2mm小さくした（きつかったから）', true));
    var hint = el('p', 'hint tr-hint'); hint.id = 'trHint'; card.appendChild(hint);
    function refreshHint() {
      var prev = list.filter(function (q) { return q.no < p.no; }).pop();
      var h = prev ? T.fewChangesHint(prev, p) : '';
      hint.textContent = h || (prev ? '' : '最初の号です。次の号からは、変えた所が数えられます。変えるのは1〜2か所ずつがおすすめ。');
    }
    refreshHint();

    // 測る場所
    card.appendChild(el('h4', 'sec-title', '測る場所（設計の値 → ノギスで測った値）'));
    card.appendChild(el('p', 'hint', '差は自動で出ます（測った値 − 設計の値）。原因は「刷ったら寸法がずれた（印刷のくせ）」と「設計のすき間が足りなかった」を分けて見立てます。'));
    var pts = el('div', 'tr-points'); pts.id = 'trPoints'; card.appendChild(pts);
    function drawPoints() {
      pts.textContent = '';
      if (!p.points.length) pts.appendChild(el('p', 'empty', 'まだ測る場所がありません。下のボタンで足してね。'));
      p.points.forEach(function (x, i) { pts.appendChild(pointCard(x, i)); });
    }
    function pointCard(x, i) {
      var c = el('div', 'tr-point'); c.setAttribute('data-point', String(i));
      function num(label, key, ph) {
        var f = el('div', 'field'); var id = 'trp_' + i + '_' + key; var lab = el('label', 'lbl', label); lab.htmlFor = id; f.appendChild(lab);
        var row = el('div', 'row'); var inp = el('input'); inp.type = 'text'; inp.inputMode = 'decimal'; inp.id = id; inp.maxLength = 10; inp.value = mmText(x[key]); inp.placeholder = ph; inp.disabled = dis;
        inp.addEventListener('input', function () {
          var v = M.parseMm(inp.value);
          if (Number.isNaN(v)) { inp.setAttribute('aria-invalid', 'true'); return; }
          inp.removeAttribute('aria-invalid'); x[key] = v == null ? null : M.mmOrNull(v); touch('測った値を直した'); diff.textContent = T.fmtDiff(T.diffMm(x)); refreshHint(); drawCompare();
        });
        row.appendChild(inp); row.appendChild(el('span', 'unit', 'mm')); f.appendChild(row); return f;
      }
      var top = el('div', 'tr-p-top');
      var ln = el('input'); ln.type = 'text'; ln.maxLength = 80; ln.value = x.label; ln.placeholder = '測った場所（例: 箱の内のり）'; ln.disabled = dis;
      ln.setAttribute('aria-label', '測った場所の名前 ' + (i + 1));
      ln.addEventListener('input', function () { x.label = ln.value.slice(0, 80); touch('場所の名前を直した'); drawCompare(); });
      top.appendChild(ln);
      var rm = el('button', 'btn danger', '消す'); rm.type = 'button'; rm.disabled = dis; rm.setAttribute('aria-label', '測る場所 ' + (i + 1) + ' を消す');
      rm.addEventListener('click', function () {
        if ((x.measuredMm != null || x.next) && !confirm('この測る場所の記録を消します。よろしいですか？')) return;
        p.points = p.points.filter(function (q) { return q !== x; }); touch('測る場所を消した'); drawPoints(); drawCompare();
      });
      top.appendChild(rm); c.appendChild(top);
      var row = el('div', 'tr-p-nums');
      row.appendChild(num('設計の値', 'designMm', '60'));
      row.appendChild(num('測った値', 'measuredMm', '59.7'));
      var df = el('div', 'field'); df.appendChild(el('div', 'lbl', '差（自動）')); var diff = el('div', 'tr-diff', T.fmtDiff(T.diffMm(x))); diff.setAttribute('aria-live', 'polite'); df.appendChild(diff);
      row.appendChild(df); c.appendChild(row);
      var r2 = el('div', 'tr-p-sel');
      var f1 = el('div', 'field'); var l1 = el('label', 'lbl', '測った道具'); l1.htmlFor = 'trp_' + i + '_m'; f1.appendChild(l1);
      var sm = el('select'); sm.id = 'trp_' + i + '_m'; sm.disabled = dis; opts(sm, [['', '（選ばない）']].concat(M.TOOLS), x.method || '');
      sm.addEventListener('change', function () { x.method = sm.value; touch('測った道具を直した'); drawCompare(); }); f1.appendChild(sm);
      var f2 = el('div', 'field'); var l2 = el('label', 'lbl', '原因の見立て'); l2.htmlFor = 'trp_' + i + '_c'; f2.appendChild(l2);
      var sc = el('select'); sc.id = 'trp_' + i + '_c'; sc.disabled = dis; opts(sc, M.CAUSES, x.cause || '');
      sc.addEventListener('change', function () { x.cause = sc.value; touch('原因の見立てを直した'); drawCompare(); }); f2.appendChild(sc);
      r2.appendChild(f1); r2.appendChild(f2); c.appendChild(r2);
      var f3 = el('div', 'field'); var l3 = el('label', 'lbl', '次に変えること'); l3.htmlFor = 'trp_' + i + '_n'; f3.appendChild(l3);
      var nx = el('input'); nx.type = 'text'; nx.id = 'trp_' + i + '_n'; nx.maxLength = 300; nx.value = x.next || ''; nx.disabled = dis; nx.placeholder = '例: ふたの外のりを0.2mm小さくする';
      nx.addEventListener('input', function () { x.next = nx.value.slice(0, 300); touch('次に変えることを直した'); drawCompare(); }); f3.appendChild(nx);
      c.appendChild(f3);
      return c;
    }
    drawPoints();
    var prow = el('div', 'row wrap');
    var ap = el('button', 'btn', '＋ 測る場所を足す'); ap.type = 'button'; ap.id = 'trAddPoint'; ap.disabled = dis;
    ap.addEventListener('click', function () {
      if (p.points.length >= 40) { api.toast('測る場所は40か所までです'); return; }
      p.points.push(T.emptyPoint({ method: p.points.length ? p.points[p.points.length - 1].method : 'caliper' })); touch('測る場所を足した'); drawPoints();
      var ins = $('trPoints').querySelectorAll('.tr-point'); var last = ins[ins.length - 1]; if (last) last.querySelector('input').focus();
    });
    var ad = el('button', 'btn', '📐 写真の寸法から足す'); ad.type = 'button'; ad.id = 'trFromDims'; ad.disabled = dis;
    ad.addEventListener('click', function () {
      var have = {}; p.points.forEach(function (q) { if (q.dimNo) have[q.dimNo] = 1; });
      var more = T.pointsFromDims(n).filter(function (q) { return !have[q.dimNo]; });
      if (!more.length) { api.toast('足せる寸法がありません（長さを入れた寸法だけ足せます）'); return; }
      p.points = p.points.concat(more).slice(0, 40); touch('寸法から測る場所を足した'); drawPoints(); drawCompare();
    });
    prow.appendChild(ap); prow.appendChild(ad); card.appendChild(prow);

    // 手ざわり
    card.appendChild(el('h4', 'sec-title', '手ざわり（さわってみてどうだった？）'));
    var fg = el('div', 'tr-grid');
    function feelSel(label, key, list2) {
      var f = el('div', 'field'); var id = 'trf_' + key; var lab = el('label', 'lbl', label); lab.htmlFor = id; f.appendChild(lab);
      var s = el('select'); s.id = id; s.disabled = dis; opts(s, list2, p.feel[key] || '');
      s.addEventListener('change', function () { p.feel[key] = s.value; touch('手ざわりを直した'); }); f.appendChild(s); return f;
    }
    fg.appendChild(feelSel('きつさ', 'tight', M.FEEL_TIGHT));
    fg.appendChild(feelSel('ガタ（ゆれ）', 'wobble', M.FEEL_AMOUNT));
    fg.appendChild(feelSel('反り', 'warp', M.FEEL_AMOUNT));
    var sf = el('div', 'field'); var sl = el('label', 'lbl', '引っかかる位置'); sl.htmlFor = 'trf_snag'; sf.appendChild(sl);
    var si = el('input'); si.type = 'text'; si.id = 'trf_snag'; si.maxLength = 200; si.value = p.feel.snag; si.disabled = dis; si.placeholder = '例: 押し込む途中の右のかど';
    si.addEventListener('input', function () { p.feel.snag = si.value.slice(0, 200); touch('引っかかる位置を直した'); }); sf.appendChild(si);
    fg.appendChild(sf);
    card.appendChild(fg);
    var mf = el('div', 'field'); var ml = el('label', 'lbl', '気づいたこと（メモ）'); ml.htmlFor = 'trf_memo'; mf.appendChild(ml);
    var mt = el('textarea'); mt.id = 'trf_memo'; mt.rows = 2; mt.maxLength = 600; mt.value = p.feel.memo; mt.disabled = dis;
    mt.addEventListener('input', function () { p.feel.memo = mt.value.slice(0, 600); touch('メモを直した'); }); mf.appendChild(mt);
    card.appendChild(mf);

    // 合格判定
    card.appendChild(el('h4', 'sec-title', '合格かどうか'));
    var crit = (n.brief && n.brief.criteria || []).filter(function (c) { return c.text.trim(); });
    if (crit.length) { var ul = el('ul', 'crit-read'); crit.forEach(function (c) { ul.appendChild(el('li', null, c.text)); }); card.appendChild(ul); }
    else card.appendChild(el('p', 'hint', '合格の基準がまだありません。「1 合格条件」で書いておくと、ここで見ながら判定できます。'));
    var vf = el('div', 'field'); var vl = el('label', 'lbl', 'この号の判定'); vl.htmlFor = 'trf_verdict'; vf.appendChild(vl);
    var vs = el('select'); vs.id = 'trf_verdict'; vs.disabled = dis; opts(vs, M.VERDICTS, p.verdict || '');
    vs.addEventListener('change', function () { p.verdict = vs.value; touch('判定を直した'); }); vf.appendChild(vs); card.appendChild(vf);

    // 写真
    card.appendChild(el('h4', 'sec-title', '写真（刷ったもの・測っているところ）'));
    var gal = el('div', 'tr-gallery'); gal.id = 'trGallery';
    p.photos.forEach(function (ph, i) {
      var it = el('figure', 'tr-fig'); it.appendChild(thumb(ph.id, T.label(p) + 'の写真 ' + (i + 1)));
      var cap = el('input'); cap.type = 'text'; cap.maxLength = 100; cap.value = ph.caption || ''; cap.placeholder = 'ひとこと'; cap.disabled = dis; cap.setAttribute('aria-label', '写真 ' + (i + 1) + ' のひとこと');
      cap.addEventListener('input', function () { ph.caption = cap.value.slice(0, 100); touch('写真のひとことを直した'); }); it.appendChild(cap);
      var dl = el('button', 'btn danger', '消す'); dl.type = 'button'; dl.disabled = dis; dl.setAttribute('aria-label', '写真 ' + (i + 1) + ' を消す');
      dl.addEventListener('click', function () {
        if (!confirm('この写真を消します。よろしいですか？')) return;
        p.photos = p.photos.filter(function (q) { return q !== ph; }); DB.deletePhoto(ph.id).catch(function () {}); touch('写真を消した'); render(api);
      });
      it.appendChild(dl); gal.appendChild(it);
    });
    if (!p.photos.length) gal.appendChild(el('p', 'empty', 'まだ写真がありません。'));
    card.appendChild(gal);
    var pr = el('div', 'row wrap');
    function picker(id, label, capture) {
      var lab = el('label', 'btn' + (dis ? ' disabled' : ''), label); lab.htmlFor = id;
      var inp = el('input'); inp.type = 'file'; inp.id = id; inp.accept = 'image/*'; inp.className = 'vh'; inp.multiple = !capture; inp.disabled = dis;
      if (capture) inp.setAttribute('capture', 'environment');
      inp.addEventListener('change', function () { addPhotos(api, p, inp.files).then(function () { render(api); }); inp.value = ''; });
      pr.appendChild(lab); pr.appendChild(inp);
    }
    picker('trCamera', '📷 カメラで撮る', true); picker('trPick', '🖼 保存した写真から選ぶ', false);
    card.appendChild(pr);

    // 消す（いちばん新しくて固定していない号だけ）
    var last = list[list.length - 1];
    if (p === last && !p.lockedAt) {
      var dr = el('div', 'danger-zone'); var db2 = el('button', 'btn danger', 'この号を消す（作りまちがいのとき）'); db2.type = 'button'; db2.id = 'trDelete';
      db2.addEventListener('click', function () {
        if (!confirm(T.label(p) + 'の記録を消します。元に戻せません。よろしいですか？')) return;
        p.photos.forEach(function (ph) { DB.deletePhoto(ph.id).catch(function () {}); });
        n.prints = n.prints.filter(function (q) { return q !== p; });
        var prev = T.sortedPrints(n).pop(); if (prev && prev.lockedAt && T.sortedPrints(n).length) { /* 前の号は固定のまま残す */ }
        V.sel = 0; api.touch(); render(api);
      });
      dr.appendChild(db2); card.appendChild(dr);
    }
    return card;
  }

  // ---------- 比べ表 ----------
  var cmpHost = null;
  function drawCompare() { if (cmpHost && cmpHost._draw) cmpHost._draw(); }
  function compareCard(api, n, list) {
    var card = el('section', 'tr-cmp'); card.id = 'trCompare'; card.setAttribute('aria-label', '比べる');
    cmpHost = card;
    card.appendChild(el('h3', 'ck-title', '⚖️ 比べる'));
    card.appendChild(el('p', 'hint', '設計の値 → 測った値 → 差 → 原因の見立て → 次に変えること。同じ道具・同じ測り方・同じ合格の基準で比べましょう。'));
    var sels = el('div', 'tr-grid');
    var fa = el('div', 'field'), fb = el('div', 'field');
    var la = el('label', 'lbl', '前（比べる元）'); la.htmlFor = 'cmpA'; var lb = el('label', 'lbl', '今（新しいほう）'); lb.htmlFor = 'cmpB';
    var sa = el('select'); sa.id = 'cmpA'; var sb = el('select'); sb.id = 'cmpB';
    list.forEach(function (p) { [sa, sb].forEach(function (s) { var o = el('option', null, T.label(p)); o.value = String(p.no); s.appendChild(o); }); });
    if (list.length >= 2) {
      if (!T.findPrint(n, V.cmpB) || !V.cmpB) V.cmpB = list[list.length - 1].no;
      if (!T.findPrint(n, V.cmpA) || !V.cmpA || V.cmpA === V.cmpB) V.cmpA = list[list.length - 2].no;
      sa.value = String(V.cmpA); sb.value = String(V.cmpB);
      sa.addEventListener('change', function () { V.cmpA = Number(sa.value); draw(); });
      sb.addEventListener('change', function () { V.cmpB = Number(sb.value); draw(); });
      fa.appendChild(la); fa.appendChild(sa); fb.appendChild(lb); fb.appendChild(sb); sels.appendChild(fa); sels.appendChild(fb); card.appendChild(sels);
    }
    var body = el('div', 'tr-cmp-body'); card.appendChild(body);
    var tableBox = el('div'), photoBox = el('div'); body.appendChild(tableBox); body.appendChild(photoBox);
    function th(t) { return el('th', null, t); }
    function td(t, cls) { return el('td', cls || null, t); }
    function mm(v) { return v == null ? '—' : M.formatMm(v); }
    function draw() { drawTable(); drawPhotos(); }
    function drawPhotos() {
      photoBox.textContent = '';
      if (list.length < 2) photosSide(photoBox, [list[0]]);
      else { var c2 = T.compare(n, V.cmpA, V.cmpB); photosSide(photoBox, [c2.a, c2.b]); }
    }
    function drawTable() {
      var body = tableBox; body.textContent = '';
      body.appendChild(el('p', 'info-line', '差 ＝ 測った値 − 設計の値。「−」は設計より小さく刷れたということ。'));
      function vs(no, title, rows, cause) {
        var c = el('div', 'vs'); var t = el('div', 't');
        if (no) t.appendChild(el('span', 'num', M.circled(no))); t.appendChild(el('span', 'l', title)); c.appendChild(t);
        var tb = el('table'); var hr = el('tr'); ['', '設計', '測った', '差'].forEach(function (h) { hr.appendChild(el('th', null, h)); });
        var thd = el('thead'); thd.appendChild(hr); tb.appendChild(thd); var tbd = el('tbody');
        rows.forEach(function (r) {
          var tr = el('tr'); tr.appendChild(el('td', null, r[0]));
          tr.appendChild(el('td', null, r[1] ? mm(r[1].designMm) : '—'));
          tr.appendChild(el('td', null, r[1] ? (r[1].measuredMm == null ? '未測定' : mm(r[1].measuredMm)) : '—'));
          var d = r[1] ? T.diffMm(r[1]) : null; tr.appendChild(el('td', 'diff ' + (d == null ? '' : (d < 0 ? 'neg' : (d > 0 ? 'pos' : 'zero'))), T.fmtDiff(d)));
          tbd.appendChild(tr);
        });
        tb.appendChild(tbd); c.appendChild(tb);
        if (cause) { var cs = el('div', 'cause'); cs.appendChild(el('b', null, '原因の見立て・次に変えること')); cs.appendChild(el('div', null, cause)); c.appendChild(cs); }
        return c;
      }
      function causeText(pts) { return pts.filter(Boolean).map(function (x) { return x[0] + '：' + (x[1].cause ? M.causeLabel(x[1].cause) : 'まだ見立てていない') + (x[1].next ? ' → 次に：' + x[1].next : ''); }).join('\n'); }
      if (list.length < 2) {
        var p = list[0];
        p.points.forEach(function (x) { body.appendChild(vs(x.dimNo, x.label || '（名前なし）', [[T.label(p), x]], causeText([[T.label(p), x]]))); });
        if (!p.points.length) body.appendChild(el('p', 'empty', '測る場所を足すと、ここに出ます。'));
        body.appendChild(el('p', 'hint', '第2号をつくると、第1号と並べて比べられます。'));
        return;
      }
      var c = T.compare(n, V.cmpA, V.cmpB);
      c.warnings.forEach(function (w) { body.appendChild(el('p', 'warn-line', '⚠ ' + w)); });
      if (!c.warnings.length) body.appendChild(el('p', 'ok-line', '✔ 測り方と合格条件が同じなので、そのまま比べられます。'));
      if (c.hint) body.appendChild(el('p', 'hint', '💡 ' + c.hint));
      c.rows.forEach(function (r) {
        var pt = r.b || r.a;
        var rows = [[T.label(c.a), r.a], [T.label(c.b), r.b]];
        var card2 = vs(pt.dimNo, r.label, rows, causeText([r.a ? [T.label(c.a), r.a] : null, r.b ? [T.label(c.b), r.b] : null]));
        if (r.moved != null) card2.insertBefore(el('div', 'moved', '差の動き：' + T.fmtDiff(r.moved)), card2.querySelector('.cause'));
        body.appendChild(card2);
      });
      if (!c.rows.length) body.appendChild(el('p', 'empty', 'どちらの号にも測る場所がありません。'));
    }
    card._draw = drawTable;
    draw();
    return card;
  }
  function photosSide(body, prints) {
    if (!prints.some(function (p) { return p.photos.length; })) { body.appendChild(el('p', 'hint', '写真を入れると、ここに号ごとに並びます。')); return; }
    var g = el('div', 'tr-side'); g.setAttribute('aria-label', '写真の見比べ');
    prints.forEach(function (p) {
      var col = el('div', 'tr-side-col'); col.appendChild(el('div', 'lbl', T.label(p)));
      p.photos.forEach(function (ph, i) { var f = el('figure', 'tr-fig'); f.appendChild(thumb(ph.id, T.label(p) + 'の写真 ' + (i + 1))); if (ph.caption) f.appendChild(el('figcaption', null, ph.caption)); col.appendChild(f); });
      if (!p.photos.length) col.appendChild(el('p', 'hint', '写真なし'));
      g.appendChild(col);
    });
    body.appendChild(g);
  }

  // 写真を入れる（縮小してJPEGに。保存は端末のIndexedDBだけ）
  function addPhotos(api, p, files) {
    var list = Array.prototype.slice.call(files || [], 0, 12);
    var seq = Promise.resolve(), added = 0, failed = 0;
    list.forEach(function (f) {
      seq = seq.then(function () {
        if (p.photos.length >= 12) { failed++; return; }
        return api.importImage(f).then(function (r) {
          var id = M.uid('photo');
          return DB.putPhoto(id, r.blob).then(function () {
            p.photos.push({ id: id, mime: 'image/jpeg', width: r.w, height: r.h, caption: '', addedAt: new Date().toISOString() }); added++;
          });
        }).catch(function () { failed++; });
      });
    });
    return seq.then(function () {
      if (p.lockedAt && V.open[p.id]) T.logEdit(p, '写真を足した');
      api.touch(); api.toast(added + '枚追加しました' + (failed ? '（' + failed + '枚は入れられませんでした。1つの号に12枚まで）' : ''));
    });
  }

  root.C3DTrialView = { render: render, renderCompare: renderCompare, select: function (no) { V.sel = Number(no) || 0; }, reset: function () { V.noteId = ''; revokeUrls(); } };
})(window);
