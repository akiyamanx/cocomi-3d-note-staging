// COCOMI3D設計ノート - 「🧊 3D・完成イメージ・できた現物」の欄（v0.7.0）。
// ① ぐるぐる回せる3Dモデル（.glb / .stl）② ✨ 完成3Dイメージ（photos[].view = 'render'）③ 📷 できた現物の写真（photos[].view = 'actual'）
// 3D表示の部品（viewer3d.js と three.js）は、この欄を開いたときだけ読み込む。ユーザーや家族の文字は textContent だけで出す。
'use strict';
(function (root) {
  var M = root.C3DModel, M3 = root.C3DModel3D, DB = root.C3DDB, P = root.C3DProfile;
  var V = { sel: '', sample: false, viewer: null, loading: null, token: 0, msg: '', lb: null, lastShown: '' };
  var VIEWER_URL = 'js/viewer3d.js?v=' + encodeURIComponent((P && P.version) || '');

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(text, cls, id, fn) { var b = el('button', 'btn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; if (id) b.id = id; if (fn) b.addEventListener('click', fn); return b; }
  function card(title, id) { var c = el('section', 'card m3d-card'); if (id) c.id = id; c.appendChild(el('h3', 'card-title', title)); return c; }
  function jst(iso) { var t = Date.parse(iso); if (!isFinite(t)) return ''; var d = new Date(t + 9 * 3600 * 1000).toISOString(); return Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) + ' ' + d.slice(11, 16); }
  function sync() { return root.C3DSyncView; }

  // three.js は必要になったときに1回だけ読む
  function loadViewer() {
    if (V.viewer) return Promise.resolve(V.viewer);
    if (!V.loading) {
      var url = new URL(VIEWER_URL, document.baseURI).href;
      V.loading = import(url).then(function (mod) { V.viewer = mod; mod.onContextLost(function () { setStage('3D表示が一時的に止まりました。もう一度この欄を開いてね', 'err'); }); return mod; })
        .catch(function (e) { V.loading = null; throw new Error('3D表示の部品を読み込めませんでした（' + (e && e.message || e) + '）'); });
    }
    return V.loading;
  }

  function listModels(n) { return M3.models(n); }
  function photosOf(n, view) { return (n.photos || []).filter(function (p) { return p.view === view; }); }

  // ---------- 画面 ----------
  function render(api) {
    var n = api.note(); if (!n) return;
    var host = $('m3dHost'); host.textContent = '';
    V.token++;
    host.appendChild(el('p', 'hint', 'Blenderで作った3Dモデルを指で回して見たり、完成イメージと、できた現物の写真を並べて見比べたりできます。'));
    host.appendChild(modelCard(api, n));
    var cmp = el('div', 'm3d-compare'); cmp.id = 'm3dCompare';
    cmp.appendChild(photoCard(api, n, 'render'));
    cmp.appendChild(photoCard(api, n, 'actual'));
    host.appendChild(cmp);
    var ms = listModels(n);
    if (V.sample) showSample(api);
    else if (ms.length) { if (!ms.some(function (m) { return m.id === V.sel; })) V.sel = ms[0].id; showModel(api, V.sel); }
    else showEmpty();
  }

  function modelCard(api, n) {
    var c = card('🧊 ぐるぐる回せる3Dモデル', 'm3dModels');
    var ms = listModels(n);
    var chips = el('div', 'chips m3d-chips'); chips.id = 'm3dChips'; chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', '見る3Dモデルをえらぶ');
    ms.forEach(function (m) {
      var b = el('button', 'chip', (m.format === 'stl' ? '🧱 ' : '🎨 ') + m.title); b.type = 'button'; b.setAttribute('data-model', m.id);
      b.setAttribute('aria-pressed', String(!V.sample && V.sel === m.id));
      b.addEventListener('click', function () { V.sample = false; V.sel = m.id; render(api); });
      chips.appendChild(b);
    });
    if (V.sample) { var sb = el('button', 'chip', '🧪 お試しのサイコロ'); sb.type = 'button'; sb.setAttribute('aria-pressed', 'true'); chips.appendChild(sb); }
    c.appendChild(chips);
    var stage = el('div', 'm3d-stage'); stage.id = 'm3dStage';
    var msg = el('div', 'm3d-msg'); msg.id = 'm3dMsg'; msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    stage.appendChild(msg);
    c.appendChild(stage);
    var views = el('div', 'm3d-views'); views.id = 'm3dViews'; views.setAttribute('role', 'group'); views.setAttribute('aria-label', '見る向き');
    [['front', '正面'], ['top', '上から'], ['iso', 'ななめ'], ['reset', '↺ リセット']].forEach(function (v) {
      var b = btn(v[1], 'mini', 'm3dView_' + v[0], function () { if (V.viewer) { V.viewer.setView(v[0]); markViews(); } });
      views.appendChild(b);
    });
    var wb = btn('線だけ表示', 'mini', 'm3dWire', function () { if (V.viewer) { var on = V.viewer.setWireframe(!V.viewer.info().wireframe); wb.setAttribute('aria-pressed', String(on)); } });
    wb.setAttribute('aria-pressed', 'false'); views.appendChild(wb);
    var gb = btn('床の目盛り', 'mini', 'm3dGrid', function () { if (V.viewer) { var on = V.viewer.setGrid(!V.viewer.info().grid); gb.setAttribute('aria-pressed', String(on)); } });
    gb.setAttribute('aria-pressed', 'true'); views.appendChild(gb);
    c.appendChild(views);
    c.appendChild(el('p', 'hint m3d-howto', '👆 指1本で回す・2本指でつまんで拡大縮小、そのまま動かすと移動。'));
    var size = el('div', 'm3d-size'); size.id = 'm3dSize'; size.hidden = true; c.appendChild(size);
    var info = el('div', 'm3d-info'); info.id = 'm3dInfo'; c.appendChild(info);
    var add = el('div', 'row wrap m3d-add');
    var lab = el('label', 'btn primary', '🧊 3Dモデルを追加（.glb / .stl）'); lab.htmlFor = 'm3dFile';
    var inp = el('input'); inp.type = 'file'; inp.id = 'm3dFile'; inp.accept = '.glb,.stl,model/gltf-binary,model/stl,application/sla'; inp.className = 'vh';
    inp.addEventListener('change', function () { var f = inp.files && inp.files[0]; inp.value = ''; if (f) addModelFile(api, f); });
    add.appendChild(lab); add.appendChild(inp);
    add.appendChild(btn('🧪 お試し3Dを見てみる', '', 'm3dSample', function () { V.sample = true; render(api); }));
    c.appendChild(add);
    c.appendChild(el('p', 'hint', '1つ20MBまで。GitHubに保存するのは15MB以下がおすすめ（BlenderでGLBを書き出すときは「圧縮」なし）。お試し3Dはノートには入りません。'));
    return c;
  }
  function markViews() {
    var cur = V.viewer ? V.viewer.info().view : '';
    ['front', 'top', 'iso'].forEach(function (k) { var b = $('m3dView_' + k); if (b) b.setAttribute('aria-pressed', String(cur === k)); });
  }
  function setStage(text, kind) {
    var m = $('m3dMsg'); if (!m) return;
    m.textContent = text || ''; m.hidden = !text; m.className = 'm3d-msg' + (kind ? ' ' + kind : '');
  }
  function showEmpty() {
    if (V.viewer) V.viewer.park();
    setStage('まだ3Dモデルがありません。「🧊 3Dモデルを追加」か「🧪 お試し3Dを見てみる」で始めてね', 'empty');
    $('m3dViews').hidden = true;
  }
  function showSize(res, format) {
    var box = $('m3dSize'); if (!box) return;
    var t = M3.sizeText(res.size, format);
    box.textContent = ''; box.hidden = false;
    box.appendChild(el('div', 'm3d-size-main', '📏 ' + t.main));
    box.appendChild(el('div', 'hint', t.note + '（三角形 ' + res.triangles.toLocaleString() + ' 枚）'));
  }
  function display(bytes, format, label) {
    var tok = V.token;
    setStage('3Dを表示しています…', 'busy');
    $('m3dViews').hidden = false;
    return loadViewer().then(function (vw) {
      if (tok !== V.token) return null;
      return vw.show($('m3dStage'), bytes, format).then(function (res) {
        if (tok !== V.token) return null;
        setStage('');
        $('m3dWire').setAttribute('aria-pressed', String(vw.info().wireframe));
        $('m3dGrid').setAttribute('aria-pressed', String(vw.info().grid));
        markViews(); showSize(res, format); V.lastShown = label;
        return res;
      });
    }).catch(function (e) {
      if (tok !== V.token) return;
      $('m3dViews').hidden = true;
      setStage((e && e.code === 'nowebgl' ? '⚠ ' : '⚠ 表示できませんでした: ') + (e && e.message || e), 'err');
    });
  }
  function showSample(api) {
    var info = $('m3dInfo'); info.textContent = '';
    info.appendChild(el('p', 'hint', '🧪 お試しのサイコロ（20mm・角丸・目のくぼみつき）です。アプリの中で作った形で、ノートには入りません。'));
    info.appendChild(btn('お試しをやめる', 'ghost', 'm3dSampleEnd', function () { V.sample = false; render(api); }));
    display(M3.sampleDiceStl(), 'stl', 'sample');
  }
  function modelInfo(api, n, m, needFetch) {
    var info = $('m3dInfo'); info.textContent = '';
    var f1 = el('div', 'field'); var l1 = el('label', 'lbl', '名前'); l1.htmlFor = 'm3dTitle'; var t1 = el('input'); t1.id = 'm3dTitle'; t1.type = 'text'; t1.maxLength = 80; t1.value = m.title;
    t1.addEventListener('change', function () { m.title = M3.normalizeModel(Object.assign({}, m, { title: t1.value })).title; api.touch(); var ch = document.querySelector('#m3dChips [data-model="' + m.id + '"]'); if (ch) ch.textContent = (m.format === 'stl' ? '🧱 ' : '🎨 ') + m.title; });
    f1.appendChild(l1); f1.appendChild(t1); info.appendChild(f1);
    var f2 = el('div', 'field'); var l2 = el('label', 'lbl', 'ひとことメモ'); l2.htmlFor = 'm3dMemo'; var t2 = el('input'); t2.id = 'm3dMemo'; t2.type = 'text'; t2.maxLength = 300; t2.value = m.memo || ''; t2.placeholder = '例: 目のくぼみを0.2mm深くした版';
    t2.addEventListener('change', function () { m.memo = String(t2.value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300); api.touch(); });
    f2.appendChild(l2); f2.appendChild(t2); info.appendChild(f2);
    var st = M3.syncState(m);
    info.appendChild(el('p', 'm3d-meta', (m.format === 'stl' ? 'STL（形だけ）' : 'GLB（色・質感つき）') + '・' + (m.sizeBytes ? M3.formatBytes(m.sizeBytes) + '・' : '') + m.fileName));
    info.appendChild(el('p', 'm3d-meta', '入れた人: ' + m.addedBy + (m.addedAt ? '・' + jst(m.addedAt) + '（日本時間）' : '') + '・' + st.text));
    var row = el('div', 'row wrap');
    if (needFetch) row.appendChild(btn('☁️ この3DをGitHubから持ってくる', 'primary', 'm3dFetch', function () { fetchModel(api, m); }));
    row.appendChild(btn('🗑 この3Dモデルを消す', 'danger', 'm3dDelete', function () { deleteModel(api, m); }));
    info.appendChild(row);
    if (m.repoPath) info.appendChild(el('p', 'hint', 'GitHubに保存した3Dファイルは、ここで消しても置き場（' + m.repoPath + '）には残ります。'));
  }
  function showModel(api, id) {
    var n = api.note(); var m = listModels(n).filter(function (x) { return x.id === id; })[0]; if (!m) return showEmpty();
    var tok = V.token;
    modelInfo(api, n, m, false);
    setStage('3Dを準備しています…', 'busy');
    return DB.getModelBlob(M3.blobKey(m)).then(function (blob) {
      if (tok !== V.token) return null;
      if (blob) return blob.arrayBuffer().then(function (buf) { return display(buf, m.format, m.id); });
      if (V.viewer) V.viewer.park();
      $('m3dViews').hidden = true; $('m3dSize').hidden = true;
      if (m.repoPath) {
        modelInfo(api, n, m, true);
        var sv = sync();
        if (sv && sv.connected()) { setStage('この3DはGitHubの置き場にあります。取りに行っています…', 'busy'); return fetchModel(api, m); }
        setStage('この3DはGitHubの置き場にあります。「せってい」でGitHubにつないでから「☁️ この3DをGitHubから持ってくる」を押してね', 'empty');
        return null;
      }
      setStage('この3Dの中身は、追加した端末にだけあります（まだGitHubに保存されていません）。その端末で「GitHubに保存」をしてね', 'empty');
      return null;
    }).catch(function (e) { setStage('⚠ ' + (e && e.message || e), 'err'); });
  }
  function fetchModel(api, m) {
    var sv = sync();
    if (!sv || !sv.connected()) { setStage('先に「せってい」でGitHubにつないでね', 'err'); return Promise.resolve(); }
    var tok = V.token, b = $('m3dFetch'); if (b) b.disabled = true;
    setStage('GitHubから3Dを取ってきています…（大きいと少しかかります）', 'busy');
    return sv.fetchRepoBinary(m.repoPath, 'model').then(function (r) {
      var blob = new Blob([r.bytes], { type: m.format === 'glb' ? 'model/gltf-binary' : 'model/stl' });
      return DB.putModelBlob(M3.blobKey(m), blob, { format: m.format }).then(function () {
        if (tok !== V.token) return;
        api.toast('GitHubから3Dを取ってきました（この端末にも控えを残しました）');
        render(api);
      });
    }).catch(function (e) { if (b) b.disabled = false; setStage('⚠ GitHubから取ってこられませんでした: ' + (e && e.message || e), 'err'); });
  }
  function addModelFile(api, file) {
    var n = api.note(); if (!n) return Promise.resolve();
    if (listModels(n).length >= M3.MAX_MODELS) { api.toast('3Dモデルは1つの件に' + M3.MAX_MODELS + '個までです'); return Promise.resolve(); }
    if (!M3.formatOf(file.name)) { api.toast('.glb か .stl のファイルを選んでね'); return Promise.resolve(); }
    if (file.size > M3.MAX_BYTES) { api.toast('大きすぎます（' + M3.formatBytes(file.size) + '）。20MBまでにしてね'); return Promise.resolve(); }
    return file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf), chk = M3.detectFormat(bytes, file.name);
      if (!chk.ok) throw new Error(chk.error);
      var m = M3.newModel({ format: chk.format, fileName: file.name, sizeBytes: file.size, addedBy: 'アキヤ' });
      m.localBlobKey = m.id;
      var blob = new Blob([bytes], { type: chk.format === 'glb' ? 'model/gltf-binary' : 'model/stl' });
      return DB.putModelBlob(m.id, blob, { format: chk.format }).then(function () {
        if (!Array.isArray(n.models3d)) n.models3d = [];
        n.models3d.push(m);
        api.touch(); return api.flush();
      }).then(function () {
        V.sample = false; V.sel = m.id; render(api);
        api.toast('「' + m.title + '」を追加しました' + (file.size > M3.SYNC_RECOMMEND ? '（15MBより大きいので、GitHubに送るのに時間がかかるかも）' : ''));
      });
    }).catch(function (e) { api.toast('追加できませんでした: ' + (e && e.message || e)); });
  }
  function deleteModel(api, m) {
    if (!confirm('3Dモデル「' + m.title + '」をこの件から消します。よろしいですか？')) return;
    var n = api.note();
    n.models3d = listModels(n).filter(function (x) { return x.id !== m.id; });
    if (!n.models3d.length) delete n.models3d;
    DB.deleteModelBlob(M3.blobKey(m)).catch(function () {});
    if (V.sel === m.id) V.sel = '';
    api.touch(); render(api); api.toast('3Dモデルを消しました');
  }

  // ---------- 完成イメージ・できた現物の写真 ----------
  var KIND = {
    render: { title: '✨ 完成3Dイメージ', add: '✨ 完成イメージを追加', id: 'm3dRender', empty: 'まだありません。Blenderの完成イメージ（スクショ・レンダリング画像）を入れてね', label: '完成イメージ' },
    actual: { title: '📷 できた現物の写真', add: '📷 現物の写真を追加', id: 'm3dActual', empty: 'まだありません。プリントしてできた物を撮って入れてね', label: '現物の写真' }
  };
  function photoCard(api, n, view) {
    var k = KIND[view], c = card(k.title, k.id);
    var list = photosOf(n, view);
    var grid = el('ul', 'm3d-gal'); grid.id = k.id + 'Grid'; grid.setAttribute('aria-label', k.title);
    list.forEach(function (p, i) { grid.appendChild(photoTile(api, p, i, view)); });
    c.appendChild(grid);
    if (!list.length) c.appendChild(el('p', 'empty', k.empty));
    var row = el('div', 'row wrap');
    var lab = el('label', 'btn' + (view === 'actual' ? ' primary' : ''), k.add); lab.htmlFor = k.id + 'File';
    var inp = el('input'); inp.type = 'file'; inp.id = k.id + 'File'; inp.accept = 'image/*'; inp.multiple = true; inp.className = 'vh';
    inp.addEventListener('change', function () { var fs = inp.files; addViewPhotos(api, fs, view).then(function () { inp.value = ''; }); });
    row.appendChild(lab); row.appendChild(inp);
    c.appendChild(row);
    return c;
  }
  function photoTile(api, p, i, view) {
    var k = KIND[view], li = el('li', 'm3d-ph');
    var b = el('button', 'm3d-thumb'); b.type = 'button'; b.setAttribute('aria-label', k.label + ' ' + (i + 1) + '枚目を大きく見る');
    var img = el('img'); img.alt = k.label + ' ' + (i + 1) + '枚目' + (p.caption ? '：' + p.caption : ''); b.appendChild(img);
    var tok = V.token;
    photoBlob(p).then(function (blob) {
      if (tok !== V.token) return;
      if (blob) { var u = URL.createObjectURL(blob); V.urls = (V.urls || []).concat(u); img.src = u; }
      else { b.appendChild(el('span', 'm3d-noimg', p.repoPath ? '☁️ GitHubにあります（つなぐと出ます）' : 'この端末には画像がありません')); }
    });
    b.addEventListener('click', function () { openLightbox(p, k.label + ' ' + (i + 1) + '枚目'); });
    li.appendChild(b);
    var cap = el('input', 'm3d-cap'); cap.type = 'text'; cap.maxLength = 200; cap.value = p.caption || ''; cap.placeholder = 'ひとことメモ';
    cap.setAttribute('aria-label', k.label + ' ' + (i + 1) + '枚目のひとことメモ');
    cap.addEventListener('change', function () { p.caption = String(cap.value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200); api.touch(); });
    li.appendChild(cap);
    var del = btn('🗑 消す', 'danger mini', null, function () {
      if (!confirm('この' + k.label + 'を消します（写真に書いた寸法があれば、それも消えます）。よろしいですか？')) return;
      api.removePhoto(p); render(api); api.toast(k.label + 'を消しました');
    });
    del.setAttribute('aria-label', k.label + ' ' + (i + 1) + '枚目を消す');
    li.appendChild(del);
    return li;
  }
  // 端末にあればそれ、なければ（家族が置き場に入れた画像で、つないであれば）GitHubから取ってきて控えを残す
  function photoBlob(p) {
    return DB.getPhoto(p.id).then(function (b) {
      if (b || !p.repoPath) return b;
      var sv = sync(); if (!sv || !sv.connected()) return null;
      return sv.fetchRepoBinary(p.repoPath, 'image').then(function (r) {
        var blob = new Blob([r.bytes], { type: M3.imageMime(r.bytes) });
        return DB.putPhoto(p.id, blob).then(function () { return blob; });
      }).catch(function () { return null; });
    });
  }
  function addViewPhotos(api, files, view) {
    var n = api.note(); if (!n || !files || !files.length) return Promise.resolve();
    var list = Array.prototype.slice.call(files, 0, 20), added = 0, failed = 0, seq = Promise.resolve();
    api.toast('写真を入れています…');
    list.forEach(function (f) {
      seq = seq.then(function () {
        return api.importImage(f).then(function (r) {
          var ph = M.newPhoto({ label: 'other', mime: 'image/jpeg', width: r.w, height: r.h });
          ph.view = view;
          return DB.putPhoto(ph.id, r.blob).then(function () { n.photos.push(ph); added++; });
        }).catch(function () { failed++; });
      });
    });
    return seq.then(function () { api.touch(); return api.flush(); }).then(function () {
      render(api);
      api.toast(KIND[view].label + 'を' + added + '枚入れました' + (failed ? '（' + failed + '枚は読めませんでした）' : ''));
    });
  }
  function openLightbox(p, title) {
    closeLightbox();
    var box = el('div', 'm3d-lb'); box.id = 'm3dLightbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title + '（大きく表示）');
    var img = el('img'); img.alt = title + (p.caption ? '：' + p.caption : '');
    var bar = el('div', 'm3d-lb-bar');
    bar.appendChild(el('span', 'm3d-lb-title', title + (p.caption ? '：' + p.caption : '')));
    var x = btn('✕ とじる', '', 'm3dLbClose', closeLightbox); bar.appendChild(x);
    box.appendChild(bar); box.appendChild(img);
    box.addEventListener('click', function (e) { if (e.target === box) closeLightbox(); });
    document.body.appendChild(box);
    V.lb = { box: box, url: '', back: document.activeElement };
    photoBlob(p).then(function (b) { if (!b || !V.lb || V.lb.box !== box) return; V.lb.url = URL.createObjectURL(b); img.src = V.lb.url; });
    x.focus();
  }
  function closeLightbox() {
    if (!V.lb) return;
    var lb = V.lb; V.lb = null;
    if (lb.url) URL.revokeObjectURL(lb.url);
    lb.box.remove();
    if (lb.back && lb.back.focus) try { lb.back.focus(); } catch (e) { /* 無視 */ }
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && V.lb) { e.preventDefault(); closeLightbox(); } });

  // この欄を離れるとき（ほかのタブ・ほかの画面）: 3Dの形を捨てて、写真のURLを片づける
  function leave() {
    V.token++;
    closeLightbox();
    (V.urls || []).forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* 無視 */ } }); V.urls = [];
    if (V.viewer) V.viewer.park();
    V.sample = false;
  }
  root.C3DModel3DView = { render: render, leave: leave, addModelFile: addModelFile, _state: function () { return V; }, viewerInfo: function () { return V.viewer ? V.viewer.info() : null; } };
})(window);
