// COCOMI3D設計ノート - 画面の進行（ホーム・ノート・写真・質問・仕様書・バックアップ）。
// ユーザーが入れた文字は必ず textContent で表示する（innerHTML には入れない）。保存は端末の IndexedDB だけ。
'use strict';
(function () {
  var P = window.C3DProfile, M = window.C3DModel, W = window.C3DWizard, S = window.C3DSpec;
  var Z = window.C3DZipper, DB = window.C3DDB, DR = window.C3DDraw, ED = window.C3DEditor;
  var C = window.C3DCalc, CV = window.C3DCalcView, T = window.C3DTrial, GV = window.C3DGoalView, TV = window.C3DTrialView;
  var TABS = ['goal', 'photos', 'wizard', 'checks', 'calc', 'trial', 'spec'];
  var PANELS = { goal: 'panelGoal', photos: 'panelPhotos', wizard: 'panelWizard', checks: 'panelChecks', calc: 'panelCalc', trial: 'panelTrial', spec: 'panelSpec' };
  var MAX_SIDE = 3000;
  var st = { note: null, printNo: 0, tab: 'goal', urls: [], imgs: {}, saveT: 0, sheetDim: null, sheetNew: false, lastTool: 'caliper', busy: false };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }

  var toastT = 0;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
  }

  // 画面ごとのファイル（goalview.js / trialview.js）に渡す道具
  var api = {
    note: function () { return st.note; }, touch: function () { touch(); }, flush: function () { return flush(); }, toast: function (m) { toast(m); },
    goTab: function (t) { goTab(t); }, importImage: function (f) { return importFile(f); }
  };

  // ---------- 保存 ----------
  function touch() {
    if (!st.note) return;
    st.note.updatedAt = new Date().toISOString();
    clearTimeout(st.saveT);
    st.saveT = setTimeout(flush, 250);
  }
  function flush() {
    clearTimeout(st.saveT); st.saveT = 0;
    if (!st.note) return Promise.resolve();
    return DB.putNote(st.note).catch(function (e) { toast('保存できませんでした: ' + (e && e.message || e)); });
  }
  window.addEventListener('pagehide', function () { if (st.saveT) flush(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && st.saveT) flush(); });

  // ---------- 写真の読み込み（縮小してJPEGで保存） ----------
  function loadImage(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('この画像は開けませんでした')); };
      img.src = url;
    });
  }
  function photoImg(photo) {
    if (st.imgs[photo.id]) return Promise.resolve(st.imgs[photo.id]);
    return DB.getPhoto(photo.id).then(function (b) {
      if (!b) throw new Error('写真のデータが見つかりません');
      return loadImage(b).then(function (r) { r.blob = b; st.imgs[photo.id] = r; return r; });
    });
  }
  function dropImgCache() {
    Object.keys(st.imgs).forEach(function (k) { try { URL.revokeObjectURL(st.imgs[k].url); } catch (e) { /* 無視 */ } });
    st.imgs = {};
  }
  function importFile(file) {
    if (!file || !/^image\//.test(file.type || 'image/')) return Promise.reject(new Error('画像ファイルではありません'));
    if (file.size > 60 * 1024 * 1024) return Promise.reject(new Error('画像が大きすぎます（60MBまで）'));
    return loadImage(file).then(function (r) {
      var w = r.img.naturalWidth, h = r.img.naturalHeight;
      if (!w || !h) throw new Error('画像の大きさが読めません');
      var k = Math.min(1, MAX_SIDE / Math.max(w, h));
      var cw = Math.round(w * k), ch = Math.round(h * k);
      var c = document.createElement('canvas'); c.width = cw; c.height = ch;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(r.img, 0, 0, cw, ch);
      URL.revokeObjectURL(r.url);
      return new Promise(function (res, rej) {
        c.toBlob(function (b) { if (b) res({ blob: b, w: cw, h: ch }); else rej(new Error('画像を保存できませんでした')); }, 'image/jpeg', 0.9);
      });
    });
  }
  function addPhotos(files) {
    if (!st.note || !files || !files.length) return;
    var list = Array.prototype.slice.call(files, 0, 20);
    var n = st.note, added = 0, failed = 0;
    var seq = Promise.resolve();
    list.forEach(function (f) {
      seq = seq.then(function () {
        return importFile(f).then(function (r) {
          var labels = ['front', 'side', 'top'];
          var ph = M.newPhoto({ label: labels[n.photos.length] || 'other', mime: 'image/jpeg', width: r.w, height: r.h });
          return DB.putPhoto(ph.id, r.blob).then(function () { n.photos.push(ph); added++; });
        }).catch(function (e) { failed++; console.warn('[photo]', e); });
      });
    });
    toast('写真を読み込んでいます…');
    seq.then(function () { touch(); return flush(); }).then(function () {
      renderPhotos();
      toast(added + '枚追加しました' + (failed ? '（' + failed + '枚は読めませんでした）' : '') + '。写真を押すと寸法を書き込めます');
    });
  }

  // ---------- ホーム ----------
  function showScreen(id) {
    ['screenHome', 'screenNote', 'screenEditor'].forEach(function (s) { $(s).hidden = s !== id; });
  }
  function clearUrls() { st.urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* 無視 */ } }); st.urls = []; }
  function renderHome() {
    clearUrls();
    return DB.listNotes().then(function (notes) {
      var ul = $('noteList'); ul.textContent = '';
      $('noteEmpty').hidden = notes.length > 0;
      notes.forEach(function (n) {
        var li = el('li', 'note-item');
        var img = el('img', 'thumb'); img.alt = ''; li.appendChild(img);
        if (n.photos && n.photos[0]) DB.getPhoto(n.photos[0].id).then(function (b) { if (b) { var u = URL.createObjectURL(b); st.urls.push(u); img.src = u; } });
        var info = el('div', 'info');
        info.appendChild(el('div', 'name', n.name));
        var dims = M.allDims(n).length;
        info.appendChild(el('div', 'meta', '写真' + (n.photos || []).length + '枚・寸法' + dims + 'か所・更新 ' + fmtDate(n.updatedAt)));
        li.appendChild(info);
        var b = el('button', 'btn primary', '開く'); b.type = 'button';
        b.setAttribute('aria-label', n.name + ' を開く');
        b.addEventListener('click', function () { location.hash = '#note/' + encodeURIComponent(n.id) + '/' + (M.briefIsEmpty(n.brief) && !(n.photos || []).length ? 'goal' : 'photos'); });
        li.appendChild(b);
        ul.appendChild(li);
      });
    }).catch(function (e) { toast(e.message || String(e)); });
  }

  // ---------- 画面の切り替え（#note/<id>/<tab>） ----------
  function route() {
    var m = /^#note\/([^/]+)(?:\/(goal|photos|wizard|checks|calc|trial|spec))?$/.exec(location.hash || '');
    if (!m) {
      flush(); st.note = null; ED.close(); dropImgCache(); closeSheet();
      showScreen('screenHome'); renderHome();
      return;
    }
    var id = decodeURIComponent(m[1]);
    var tab = m[2] || 'goal';
    var p = st.note && st.note.id === id ? Promise.resolve(st.note) : flush().then(function () { dropImgCache(); return DB.getNote(id); });
    p.then(function (n) {
      if (!n) { toast('ノートが見つかりません'); location.hash = ''; return; }
      if (!st.note || n.id !== st.note.id) st.printNo = 0;   // 別のノートに移ったら「第N号まで」の選択はやめる
      if (n !== st.note) n = M.migrateNote(n); // schema 1 のノートに、計算・理由の欄を足す（保存は直したときだけ）
      st.note = n;
      ED.close(); closeSheet();
      showScreen('screenNote');
      $('noteName').value = n.name;
      setTab(tab);
    });
  }
  function setTab(tab) {
    st.tab = tab;
    TABS.forEach(function (t) {
      var b = $('tab-' + t); b.setAttribute('aria-selected', String(t === tab)); b.tabIndex = t === tab ? 0 : -1;
      $(PANELS[t]).hidden = t !== tab;
    });
    var sel = $('tab-' + tab); if (sel && sel.scrollIntoView) { try { sel.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* 無視 */ } }
    if (tab === 'goal') GV.renderGoal(api);
    if (tab === 'photos') renderPhotos();
    if (tab === 'wizard') renderWizard();
    if (tab === 'checks') GV.renderChecks(api);
    if (tab === 'calc') renderCalc();
    if (tab === 'trial') TV.render(api);
    if (tab === 'spec') renderSpec();
  }
  function goTab(tab) { if (st.note) location.hash = '#note/' + encodeURIComponent(st.note.id) + '/' + tab; window.scrollTo(0, 0); }

  // ---------- ① 写真と寸法 ----------
  function renderPhotos() {
    var n = st.note; if (!n) return;
    clearUrls();
    $('goalNudge').hidden = !M.briefIsEmpty(n.brief);
    var ul = $('photoList'); ul.textContent = '';
    $('photoEmpty').hidden = n.photos.length > 0;
    n.photos.forEach(function (p, i) {
      var li = el('li', 'photo-card');
      var img = el('img'); img.alt = (i + 1) + '枚目の写真（' + M.photoLabelShort(p.label) + '）。押すと寸法を書き込めます';
      img.tabIndex = 0;
      DB.getPhoto(p.id).then(function (b) { if (b) { var u = URL.createObjectURL(b); st.urls.push(u); img.src = u; } });
      img.addEventListener('click', function () { openEditor(p); });
      img.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEditor(p); } });
      li.appendChild(img);
      var body = el('div', 'pc-body');
      var selId = 'lbl_' + p.id;
      var lab = el('label', 'vh', (i + 1) + '枚目の写真の種類'); lab.htmlFor = selId; body.appendChild(lab);
      var sel = el('select'); sel.id = selId;
      M.PHOTO_LABELS.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
      sel.value = p.label;
      sel.addEventListener('change', function () { p.label = sel.value; touch(); renderDimSummary(); });
      body.appendChild(sel);
      var nos = (p.dims || []).map(function (d) { return d.no; }).sort(function (a, b) { return a - b; });
      body.appendChild(el('div', 'pc-dims', nos.length ? '寸法: ' + nos.map(M.circled).join('') : '寸法: まだなし'));
      var row = el('div', 'row');
      var be = el('button', 'btn primary', '✏ 寸法を書く'); be.type = 'button';
      be.setAttribute('aria-label', (i + 1) + '枚目の写真に寸法を書く');
      be.addEventListener('click', function () { openEditor(p); });
      var bd = el('button', 'btn danger', '削除'); bd.type = 'button';
      bd.setAttribute('aria-label', (i + 1) + '枚目の写真を削除');
      bd.addEventListener('click', function () { deletePhoto(p); });
      row.appendChild(be); row.appendChild(bd);
      body.appendChild(row);
      li.appendChild(body);
      ul.appendChild(li);
    });
    renderDimSummary();
  }
  function renderDimSummary() {
    var box = $('dimSummary'); box.textContent = '';
    var all = M.allDims(st.note);
    if (!all.length) { box.appendChild(el('p', 'empty', 'まだ寸法がありません。写真の「✏ 寸法を書く」で、測りたい所を指でなぞってね。')); return; }
    all.forEach(function (x) {
      var d = x.dim;
      var pr = M.dimPriority(d);
      var row = el('div', 'dim-row' + (pr === 'ai' ? ' ai' : (pr === 'pending' ? ' pend' : '')));
      row.appendChild(el('span', 'no', M.circled(d.no)));
      var mid = el('div');
      var top = el('div', null, M.formatMm(d.value) + ' ' + M.dimKindLabel(d.kind) + '（' + (x.photoIndex + 1) + '枚目・' + M.photoLabelShort(x.photo.label) + '）');
      top.appendChild(el('span', 'tag' + (pr === 'ai' ? ' ai' : (pr === 'pending' ? ' pend' : '')), M.dimFlex(d) ? M.flexLabel(M.dimFlex(d)) : '変えてよさ: 未回答'));
      top.appendChild(el('span', 'tag basis' + (d.source ? ' src' : ' pend'), d.source ? M.sourceLabel(d.source) : '出どころ: 未回答'));
      mid.appendChild(top);
      if (pr === 'must' && d.reason) mid.appendChild(el('div', 'd-memo', '守る理由: ' + M.reasonLabel(d.reason)));
      if (d.memo || d.source === 'measured') mid.appendChild(el('div', 'd-memo', (d.source === 'measured' ? M.toolLabel(d.tool) + (d.spread != null ? '・3回の差 ' + d.spread + 'mm' : '') : '') + (d.memo ? (d.source === 'measured' ? '・' : '') + d.memo : '')));
      row.appendChild(mid);
      var b = el('button', 'btn', '直す'); b.type = 'button';
      b.setAttribute('aria-label', '寸法' + M.circled(d.no) + 'を直す');
      b.addEventListener('click', function () { openEditor(x.photo, d); });
      row.appendChild(b);
      box.appendChild(row);
    });
  }
  function deletePhoto(p) {
    if (!confirm('この写真と、写真に書いた寸法（' + (p.dims || []).length + 'か所）を削除します。よろしいですか？')) return;
    var n = st.note;
    n.photos = n.photos.filter(function (x) { return x.id !== p.id; });
    W.pruneDims(n.answers, M.allDims(n).map(function (x) { return x.dim.no; }));
    DB.deletePhoto(p.id).catch(function () {});
    if (st.imgs[p.id]) { URL.revokeObjectURL(st.imgs[p.id].url); delete st.imgs[p.id]; }
    touch(); renderPhotos(); toast('写真を削除しました');
  }

  // ---------- 書き込み画面 ----------
  function openEditor(photo, dimToEdit) {
    photoImg(photo).then(function (r) {
      showScreen('screenEditor');
      var sel = $('edLabel'); sel.textContent = '';
      M.PHOTO_LABELS.forEach(function (o) { var op = el('option', null, '写真の種類: ' + o[1]); op.value = o[0]; sel.appendChild(op); });
      sel.value = photo.label;
      sel.onchange = function () { photo.label = sel.value; touch(); };
      ED.open({ note: st.note, photo: photo, img: r.img, onChange: touch, onEdit: function (d, isNew) { openSheet(d, isNew, photo); } });
      if (dimToEdit) { var s = ED.state(); s.selected = dimToEdit.id; ED.redraw(); openSheet(dimToEdit, false, photo); }
    }).catch(function (e) { toast(e.message || String(e)); });
  }
  function closeEditor() { closeSheet(); ED.close(); flush(); showScreen('screenNote'); setTab('photos'); }

  // ---------- 寸法シート ----------
  function fillSheetOptions() {
    var k = $('dsKinds'); k.textContent = '';
    M.DIM_KINDS.forEach(function (o) {
      var lab = el('label', 'opt'); var inp = el('input'); inp.type = 'radio'; inp.name = 'kind'; inp.value = o[0];
      lab.appendChild(inp); lab.appendChild(document.createTextNode(' ' + o[1])); k.appendChild(lab);
    });
    var rs = $('dsReason'); rs.textContent = '';
    var r0 = el('option', null, '（選ばない）'); r0.value = ''; rs.appendChild(r0);
    M.DIM_REASONS.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; rs.appendChild(op); });
    var t = $('dsTool'); t.textContent = '';
    M.TOOLS.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; t.appendChild(op); });
  }
  function clearRadio(name) { Array.prototype.forEach.call(document.querySelectorAll('input[name=' + name + ']'), function (r) { r.checked = false; }); }
  function radio(name, v) { var r = document.querySelector('input[name=' + name + '][value="' + v + '"]'); if (r) r.checked = true; }
  function radioVal(name) { var r = document.querySelector('input[name=' + name + ']:checked'); return r ? r.value : null; }
  function openSheet(d, isNew, photo) {
    st.sheetDim = d; st.sheetNew = isNew; st.sheetPhoto = photo;
    $('dsTitle').textContent = '寸法 ' + M.circled(d.no) + (isNew ? '（新しい矢印）' : '');
    $('dsValue').value = d.value == null ? '' : String(d.value);
    $('dsErr').textContent = '';
    radio('kind', d.kind); clearRadio('source'); clearRadio('flex'); if (d.source) radio('source', d.source); if (M.dimFlex(d)) radio('flex', M.dimFlex(d));
    $('dsTool').value = d.tool; $('dsMemo').value = d.memo || '';
    $('dsReason').value = d.reason || ''; $('dsSpread').value = d.spread == null ? '' : String(d.spread); $('dsSpreadErr').textContent = '';
    syncReasonWrap();
    $('dsDelete').textContent = isNew ? 'この矢印を取り消す' : 'この矢印を消す';
    $('dimSheet').hidden = false;
    setTimeout(function () { var v = $('dsValue'); v.focus(); try { v.select(); } catch (e) { /* 無視 */ } }, 30);
  }
  function syncReasonWrap() {
    $('dsReasonWrap').hidden = radioVal('flex') !== 'fixed';
    $('dsToolWrap').hidden = !!radioVal('source') && radioVal('source') !== 'measured';
  }
  function closeSheet() { $('dimSheet').hidden = true; st.sheetDim = null; }
  function saveSheet(ev) {
    if (ev) ev.preventDefault();
    var d = st.sheetDim; if (!d) return;
    var raw = $('dsValue').value;
    var v = M.parseMm(raw);
    if (Number.isNaN(v)) { $('dsErr').textContent = '数字で入れてね（例: 12.5）。0より大きく5000mm以下。'; $('dsValue').focus(); return; }
    var sp = C.parseNum($('dsSpread').value, { min: 0, max: 99.99 });
    if (Number.isNaN(sp)) { $('dsSpreadErr').textContent = '差は0以上の数字で入れてね（例: 0.05）。わからなければ空でOK。'; $('dsSpread').focus(); return; }
    d.value = v;
    d.kind = radioVal('kind') || 'outer';
    d.source = radioVal('source') || ''; d.flex = radioVal('flex') || '';
    d.priority = d.flex === 'ask' ? 'ai' : 'must';   // 古い版との互換用。判定には flex を使う
    d.tool = $('dsTool').value; st.lastTool = d.tool;
    d.reason = d.flex === 'fixed' ? $('dsReason').value : (d.reason || '');
    d.spread = sp;
    d.memo = $('dsMemo').value.slice(0, 500);
    closeSheet(); touch(); flush();
    ED.deselect(); ED.redraw();
    toast('寸法 ' + M.circled(d.no) + ' を保存しました' + (v == null ? '（長さは未入力）' : '') + (!d.flex || !d.source ? '（' + (!d.source ? '出どころ' : '') + (!d.source && !d.flex ? '・' : '') + (!d.flex ? '変えてよさ' : '') + 'は未回答）' : ''));
  }
  function deleteSheetDim() {
    var d = st.sheetDim, p = st.sheetPhoto; if (!d || !p) return;
    if (!st.sheetNew && !confirm('寸法 ' + M.circled(d.no) + ' を消します。よろしいですか？')) return;
    p.dims = p.dims.filter(function (x) { return x.id !== d.id; });
    if (st.sheetNew && st.note.dimSeq === d.no) st.note.dimSeq--; // 取り消しは番号を戻す
    W.pruneDims(st.note.answers, M.allDims(st.note).map(function (x) { return x.dim.no; }));
    closeSheet(); touch(); ED.deselect(); ED.redraw();
  }

  // ---------- ② 質問 ----------
  function wzList() { return W.visibleQuestions(st.note.answers); }
  function wzAns(q) {
    var a = st.note.answers[q.id];
    if (!a) { a = { choice: q.type === 'multi' ? [] : null, text: '', dims: [], unknown: false }; st.note.answers[q.id] = a; }
    return a;
  }
  function renderWizard(focus) {
    var n = st.note; var list = wzList();
    if (n.wizardPos >= list.length) n.wizardPos = list.length - 1;
    if (n.wizardPos < 0) n.wizardPos = 0;
    var q = list[n.wizardPos]; var a = wzAns(q);
    $('wzCount').textContent = '質問 ' + (n.wizardPos + 1) + ' / ' + list.length;
    $('wzBar').style.width = Math.round((n.wizardPos + 1) / list.length * 100) + '%';
    $('wzTitle').textContent = q.title;
    $('wzHelp').textContent = q.help || '';
    $('wzHelp').hidden = !q.help;
    var box = $('wzChoices'); box.textContent = '';
    box.setAttribute('aria-label', q.title);
    (q.choices || []).forEach(function (c) {
      var b = el('button', 'choice', c[1]); b.type = 'button';
      var sel = Array.isArray(a.choice) ? a.choice.indexOf(c[0]) >= 0 : a.choice === c[0];
      b.setAttribute('aria-pressed', String(!!sel));
      b.addEventListener('click', function () {
        a.unknown = false;
        if (q.type === 'multi') {
          if (!Array.isArray(a.choice)) a.choice = [];
          var i = a.choice.indexOf(c[0]);
          if (i >= 0) a.choice.splice(i, 1); else a.choice.push(c[0]);
        } else a.choice = a.choice === c[0] ? null : c[0];
        touch(); renderWizard();
      });
      box.appendChild(b);
    });
    box.hidden = !(q.choices && q.choices.length);
    var ex = $('wzExtra'); ex.textContent = '';
    ex.hidden = q.id !== 'material';
    if (q.id === 'material') ex.appendChild(CV.materialTable());
    $('wzUnknown').setAttribute('aria-pressed', String(!!a.unknown));
    $('wzTextWrap').hidden = q.allowText === false;
    $('wzTextLabel').textContent = q.textLabel || 'メモ（自由に）';
    if (document.activeElement !== $('wzText')) $('wzText').value = a.text || '';
    var dw = $('wzDimsWrap'); dw.hidden = !q.allowDims;
    if (q.allowDims) {
      $('wzDimsLabel').textContent = (q.dimsLabel || '関係する寸法番号') + '（写真の①②…を押して付ける）';
      var chips = $('wzDims'); chips.textContent = '';
      var all = M.allDims(n);
      if (!all.length) chips.appendChild(el('span', 'none', '写真に寸法を書くと、ここで番号を選べます'));
      all.forEach(function (x) {
        var d = x.dim;
        var c = el('button', 'chip', M.circled(d.no) + ' ' + M.formatMm(d.value) + ' ' + M.dimKindLabel(d.kind)); c.type = 'button';
        c.setAttribute('aria-pressed', String(a.dims.indexOf(d.no) >= 0));
        c.addEventListener('click', function () {
          var i = a.dims.indexOf(d.no);
          if (i >= 0) a.dims.splice(i, 1); else a.dims.push(d.no);
          a.dims.sort(function (x1, x2) { return x1 - x2; });
          touch(); renderWizard();
        });
        chips.appendChild(c);
      });
    }
    $('wzPrev').disabled = n.wizardPos === 0;
    $('wzNext').textContent = n.wizardPos === list.length - 1 ? '仕様書を見る →' : '次の質問 →';
    // 一覧
    var ol = $('wzSummary'); ol.textContent = '';
    list.forEach(function (qq, i) {
      var li = el('li', i === n.wizardPos ? 'cur' : '');
      var b = el('button'); b.type = 'button';
      b.appendChild(el('span', 'q', (i + 1) + '. ' + qq.title));
      var aa = n.answers[qq.id];
      b.appendChild(el('span', 'a' + (W.isAnswered(aa) ? '' : ' todo'), W.answerText(qq, aa, M.circled)));
      b.addEventListener('click', function () { n.wizardPos = i; touch(); renderWizard(true); });
      li.appendChild(b); ol.appendChild(li);
    });
    if (focus) { try { $('wzTitle').focus({ preventScroll: false }); } catch (e) { /* 無視 */ } }
  }
  function wzMove(delta) {
    var n = st.note; var list = wzList();
    if (delta > 0 && n.wizardPos >= list.length - 1) { flush(); goTab('spec'); return; }
    n.wizardPos = Math.max(0, Math.min(list.length - 1, n.wizardPos + delta));
    touch(); renderWizard(true);
    var t = $('panelWizard'); if (t.scrollIntoView) t.scrollIntoView({ block: 'start' });
  }

  // ---------- ③ 計算（お試し） ----------
  function renderCalc() {
    CV.render($('calcHost'), st.note, touch);
    on('cvNext', 'click', function () { flush(); goTab('trial'); });
  }

  // ---------- ④ 仕様書 ----------
  function specNote() {
    var n = st.note;
    return st.printNo && T.findPrint(n, st.printNo) ? T.noteUpTo(n, st.printNo) : n;
  }
  function renderSpec() {
    var n = st.note;
    var wrap = $('specPrintWrap'), sel = $('specPrint');
    var prints = T.sortedPrints(n);
    if (st.printNo && !T.findPrint(n, st.printNo)) st.printNo = 0;
    wrap.hidden = !prints.length;
    sel.textContent = '';
    var o0 = el('option', null, 'すべて入れる' + (prints.length ? '（第' + prints[prints.length - 1].no + '号まで）' : '')); o0.value = ''; sel.appendChild(o0);
    prints.forEach(function (p) { var o = el('option', null, T.label(p) + 'まで'); o.value = String(p.no); sel.appendChild(o); });
    sel.value = st.printNo ? String(st.printNo) : '';
    var out = S.build(specNote(), { version: P.version });
    $('specPreview').textContent = out.md;
    $('specStatus').textContent = ''; $('specStatus').classList.remove('err');
    $('btnShare').hidden = !canShareFiles();
  }
  function canShareFiles() {
    try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [new File(['x'], 'x.zip', { type: 'application/zip' })] })); } catch (e) { return false; }
  }
  function buildZipBlob() {
    var n = st.note;
    var files = {};
    var seq = Promise.resolve();
    var pn = st.printNo && T.findPrint(n, st.printNo) ? st.printNo : 0;
    T.sortedPrints(n).filter(function (pr) { return !pn || pr.no <= pn; }).forEach(function (pr) {
      pr.photos.forEach(function (ph) {
        seq = seq.then(function () { return DB.getPhoto(ph.id); }).then(function (b) { if (b) files[ph.id] = { original: b }; });
      });
    });
    n.photos.forEach(function (p) {
      seq = seq.then(function () {
        return photoImg(p).then(function (r) {
          return DR.renderAnnotated(r.img, p).then(function (ann) { files[p.id] = { original: r.blob, annotated: ann }; });
        });
      });
    });
    return seq.then(function () {
      var now = new Date().toISOString();
      var res = Z.buildSpecZip(window.JSZip, n, files, { version: P.version, now: now, printNo: pn || null });
      return res.zip.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'DEFLATE', compressionOptions: { level: 6 } })
        .then(function (blob) { return { blob: blob, name: res.name }; });
    });
  }
  function status(msg, err) { var s = $('specStatus'); s.textContent = msg; s.classList.toggle('err', !!err); }
  function saveZip() {
    if (st.busy) return; st.busy = true;
    status('ZIPを作っています…');
    flush().then(buildZipBlob).then(function (r) {
      downloadBlob(r.blob, r.name);
      status('保存しました: ' + r.name + '（' + Math.round(r.blob.size / 1024) + 'KB）。このZIPを設計部長に渡してね');
    }).catch(function (e) { status('ZIPを作れませんでした: ' + (e && e.message || e), true); })
      .then(function () { st.busy = false; });
  }
  function shareZip() {
    if (st.busy) return; st.busy = true;
    status('共有の準備をしています…');
    flush().then(buildZipBlob).then(function (r) {
      var file = new File([r.blob], r.name, { type: 'application/zip' });
      return navigator.share({ files: [file], title: '部品仕様書: ' + st.note.name, text: 'COCOMI3D設計ノートの部品仕様書です（spec.md / spec.json / 写真）' })
        .then(function () { status('共有しました'); });
    }).catch(function (e) {
      if (e && e.name === 'AbortError') status('共有をやめました'); else status('共有できませんでした。「仕様書ZIPを保存する」を使ってね', true);
    }).then(function () { st.busy = false; });
  }
  function downloadBlob(blob, name) {
    var u = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = u; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  function copyMd() {
    var md = S.build(specNote(), { version: P.version }).md;
    var done = function () { status('仕様書の文をコピーしました（写真は入りません。写真ごと渡すならZIPで）'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(md).then(done, function () { status('コピーできませんでした', true); });
    else status('この端末ではコピーできません', true);
  }

  // ---------- バックアップ ----------
  function blobToDataUrl(b) {
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = function () { rej(fr.error); }; fr.readAsDataURL(b); });
  }
  function dataUrlToBlob(s) {
    var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(s || '');
    if (!m) throw new Error('写真データの形が正しくありません');
    var bin = atob(m[2]); var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: m[1] });
  }
  function backup() {
    flush().then(function () { return DB.listNotes(); }).then(function (notes) {
      if (!notes.length) { toast('まだノートがありません'); return; }
      toast('バックアップを作っています…');
      var photos = [];
      var seq = Promise.resolve();
      notes.forEach(function (n) {
        var all = (n.photos || []).slice();
        (n.prints || []).forEach(function (pr) { (pr.photos || []).forEach(function (ph) { all.push(ph); }); });   // 試作記録の写真も入れる
        all.forEach(function (p) {
          seq = seq.then(function () { return DB.getPhoto(p.id); }).then(function (b) {
            if (!b) return;
            return blobToDataUrl(b).then(function (u) { photos.push({ id: p.id, data: u }); });
          });
        });
      });
      return seq.then(function () {
        var data = { format: 'cocomi3d-note-backup', schema_version: M.SCHEMA_VERSION, app: P.appName, app_version: P.version,
          exported_at: new Date().toISOString(), notes: notes, photos: photos };
        var j = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
        downloadBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'COCOMI3D_backup' + (P.staging ? '_stg' : '') + '_' + j + '.json');
        toast('バックアップを保存しました（ノート' + notes.length + '件）');
      });
    }).catch(function (e) { toast('バックアップできませんでした: ' + (e && e.message || e)); });
  }
  function restore(file) {
    if (!file) return;
    if (file.size > 400 * 1024 * 1024) { toast('ファイルが大きすぎます'); return; }
    file.text().then(function (txt) {
      var data;
      try { data = JSON.parse(txt); } catch (e) { throw new Error('バックアップファイルではありません（JSONが読めません）'); }
      if (!data || data.format !== 'cocomi3d-note-backup' || !Array.isArray(data.notes)) throw new Error('COCOMI3D設計ノートのバックアップではありません');
      if (Number(data.schema_version) > M.SCHEMA_VERSION) throw new Error('新しい版のアプリのバックアップです。アプリを更新してから読み込んでね');
      var photoMap = {};
      (Array.isArray(data.photos) ? data.photos : []).forEach(function (p) { if (p && typeof p.id === 'string') photoMap[p.id] = p.data; });
      return DB.listNotes().then(function (existing) {
        var ex = {}; existing.forEach(function (n) { ex[n.id] = n; });
        var added = 0, updated = 0, skipped = 0, bad = 0;
        var seq = Promise.resolve();
        data.notes.slice(0, 1000).forEach(function (raw) {
          seq = seq.then(function () {
            var n;
            try { n = M.normalizeNote(raw); } catch (e) { bad++; return; }
            var old = ex[n.id];
            if (old && String(old.updatedAt) >= String(n.updatedAt)) { skipped++; return; }
            var ps = Promise.resolve();
            var allPh = n.photos.slice();
            n.prints.forEach(function (pr) { pr.photos.forEach(function (ph) { allPh.push(ph); }); });
            allPh.forEach(function (p) {
              ps = ps.then(function () { if (photoMap[p.id]) return DB.putPhoto(p.id, dataUrlToBlob(photoMap[p.id])); });
            });
            return ps.then(function () { return DB.putNote(n); }).then(function () { if (old) updated++; else added++; });
          }).catch(function () { bad++; });
        });
        return seq.then(function () {
          toast('読み込み: 新しく' + added + '件・更新' + updated + '件' + (skipped ? '・同じか新しいのがあったので' + skipped + '件飛ばし' : '') + (bad ? '・読めない' + bad + '件' : ''));
          renderHome();
        });
      });
    }).catch(function (e) { toast(e.message || String(e)); });
  }

  // ---------- サンプル「ふたがはまる小物ケース」 ----------
  function drawSketch(k) {
    var c = document.createElement('canvas'); c.width = k.width; c.height = k.height;
    var x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.lineWidth = 6; x.strokeStyle = '#23414a'; x.fillStyle = '#eef3f5';
    x.fillRect(k.box.x, k.box.y, k.box.w, k.box.h); x.strokeRect(k.box.x, k.box.y, k.box.w, k.box.h);
    x.fillStyle = '#fff'; x.fillRect(k.box.cavity.x, k.box.cavity.y, k.box.cavity.w, k.box.cavity.h); x.strokeRect(k.box.cavity.x, k.box.cavity.y, k.box.cavity.w, k.box.cavity.h);
    x.fillStyle = '#dff1f1'; x.fillRect(k.lid.x, k.lid.y, k.lid.w, k.lid.h); x.strokeRect(k.lid.x, k.lid.y, k.lid.w, k.lid.h);
    x.fillStyle = '#23414a'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center';
    x.fillText('箱（上から見た図）', k.box.x + k.box.w / 2, k.box.y - 24);
    x.fillText('ふた（上から見た図）', k.lid.x + k.lid.w / 2, k.lid.y - 24);
    x.font = '22px sans-serif'; x.fillStyle = '#5d7480';
    x.fillText('練習用の図です。寸法はこの図に重ねて書いてあります', k.width / 2, k.height - 24);
    return new Promise(function (res, rej) { c.toBlob(function (b) { if (b) res(b); else rej(new Error('図を作れませんでした')); }, 'image/png'); });
  }
  function createSample() {
    var r = T.sampleBoxCase();
    drawSketch(r.sketch).then(function (blob) { return DB.putPhoto(r.photo.id, blob); })
      .then(function () { return DB.putNote(r.note); })
      .then(function () { st.note = r.note; location.hash = '#note/' + encodeURIComponent(r.note.id) + '/goal'; toast('練習ノートを作りました。上から順番に見ていこう'); })
      .catch(function (err) { toast('作れませんでした: ' + (err && err.message || err)); });
  }

  // ---------- ホーム画面に追加 ----------
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; });
  window.addEventListener('appinstalled', function () { $('homeInstall').hidden = true; toast('ホーム画面に追加しました'); });
  function setupInstall() {
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
    if (standalone) { $('homeInstall').hidden = true; return; }
    on('homeInstallBtn', 'click', function () {
      if (deferredPrompt) { var p = deferredPrompt; deferredPrompt = null; p.prompt(); return; }
      $('homeInstallGuide').hidden = !$('homeInstallGuide').hidden;
    });
  }

  // ---------- 起動 ----------
  function init() {
    $('verText').textContent = P.appName + ' ' + P.version + '・保存先: この端末（' + P.dbName + '）';
    fillSheetOptions();
    on('newNoteForm', 'submit', function (e) {
      e.preventDefault();
      var name = $('newNoteName').value.trim();
      var n = M.newNote(name);
      DB.putNote(n).then(function () { $('newNoteName').value = ''; st.note = n; location.hash = '#note/' + encodeURIComponent(n.id) + '/goal'; toast('ノート「' + n.name + '」を作りました。まず合格条件を書こう'); })
        .catch(function (err) { toast('作れませんでした: ' + err.message); });
    });
    on('btnSample', 'click', createSample);
    document.querySelectorAll('[data-goto-link]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); goTab(a.getAttribute('data-goto-link')); }); });
    on('btnBackHome', 'click', function () { location.hash = ''; });
    on('noteName', 'input', function () { if (st.note) { st.note.name = $('noteName').value.slice(0, 120) || '名前のない部品'; touch(); } });
    document.querySelectorAll('.steps [data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { goTab(b.getAttribute('data-tab')); });
      b.addEventListener('keydown', function (e) {
        var i = TABS.indexOf(st.tab);
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); var t = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]; goTab(t); setTimeout(function () { $('tab-' + t).focus(); }, 50); }
      });
    });
    document.querySelectorAll('[data-goto]').forEach(function (b) { b.addEventListener('click', function () { goTab(b.getAttribute('data-goto')); }); });
    on('inCamera', 'change', function (e) { addPhotos(e.target.files); e.target.value = ''; });
    on('inPick', 'change', function (e) { addPhotos(e.target.files); e.target.value = ''; });
    on('edBack', 'click', closeEditor);
    on('edModeDraw', 'click', function () { ED.setMode('draw'); });
    on('edModePan', 'click', function () { ED.setMode('pan'); });
    on('edZoomIn', 'click', function () { ED.zoomBy(1.4); });
    on('edZoomOut', 'click', function () { ED.zoomBy(1 / 1.4); });
    on('edFit', 'click', function () { ED.fitView(); });
    on('dimForm', 'submit', saveSheet);
    on('dsFlex', 'change', syncReasonWrap);
    on('dsSource', 'change', syncReasonWrap);
    on('dsDelete', 'click', deleteSheetDim);
    on('dimSheet', 'click', function (e) { if (e.target === $('dimSheet')) saveSheet(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('dimSheet').hidden) { e.preventDefault(); saveSheet(); }
    });
    on('wzPrev', 'click', function () { wzMove(-1); });
    on('wzNext', 'click', function () { wzMove(1); });
    on('wzUnknown', 'click', function () {
      var q = wzList()[st.note.wizardPos]; var a = wzAns(q);
      a.unknown = !a.unknown;
      if (a.unknown) a.choice = q.type === 'multi' ? [] : null;
      touch(); renderWizard();
    });
    on('wzText', 'input', function () { var q = wzList()[st.note.wizardPos]; wzAns(q).text = $('wzText').value.slice(0, 1000); touch(); });
    on('wzText', 'change', function () { renderWizard(); });
    on('specPrint', 'change', function () { st.printNo = Number($('specPrint').value) || 0; renderSpec(); });
    on('btnZip', 'click', saveZip);
    on('btnShare', 'click', shareZip);
    on('btnCopyMd', 'click', copyMd);
    on('btnBackup', 'click', backup);
    on('inRestore', 'change', function (e) { restore(e.target.files && e.target.files[0]); e.target.value = ''; });
    on('btnDeleteNote', 'click', function () {
      var n = st.note; if (!n) return;
      if (!confirm('ノート「' + n.name + '」を写真ごと削除します。元に戻せません。よろしいですか？')) return;
      clearTimeout(st.saveT); st.saveT = 0;
      DB.deleteNote(n).then(function () { st.note = null; location.hash = ''; toast('削除しました'); });
    });
    setupInstall();
    window.addEventListener('hashchange', route);
    route();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function (e) { console.warn('[sw]', e && e.message); });
    }
  }
  window.C3DApp = { lastDimDefaults: function () { return { tool: st.lastTool }; }, flush: flush, current: function () { return st.note; }, api: api };
  init();
})();
