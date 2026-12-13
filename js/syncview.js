// COCOMI3D設計ノート - GitHub 同期の画面（せっていの「GitHubに保存」と「葵からのお届け」）v0.5.1
// 合鍵（トークン）はこの端末の localStorage にだけ置く。画面では伏せ字、ログ・URL・コミットには出さない。
// 端末の IndexedDB は今までどおり「手元の控え（オフラインでも使える）」。置き場とは id ごとに合わせる。
'use strict';
(function () {
  var P = window.C3DProfile, M = window.C3DModel, L = window.C3DLedger, DB = window.C3DDB, S = window.C3DSync;
  var SUF = P.staging ? '_stg' : '';
  var K = {
    token: 'c3d.gh.token' + SUF, repo: 'c3d.gh.repo' + SUF, auto: 'c3d.gh.auto' + SUF, last: 'c3d.gh.last' + SUF,
    bases: 'c3d.gh.bases' + SUF, tombs: 'c3d.gh.tombs' + SUF, applied: 'c3d.gh.applied' + SUF, dirty: 'c3d.gh.dirty' + SUF,
    migrated: 'c3d.gh.migrated' + SUF, prebackup: 'c3d.gh.prebackup' + SUF, copies: 'c3d.gh.copies' + SUF
  };
  var st = { busy: null, timer: 0, lastPullAt: 0, inbox: [], inboxErr: [], remoteCopies: 0, hooks: {} };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function jGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function jSet(k, v) { return lsSet(k, JSON.stringify(v)); }
  function token() { return lsGet(K.token, ''); }
  function repo() { return lsGet(K.repo, S.DEFAULT_REPO) || S.DEFAULT_REPO; }
  function connected() { return !!token(); }
  function autoOn() { return lsGet(K.auto, '1') === '1'; }
  function jstTime(iso) {
    var t = Date.parse(iso); if (!isFinite(t)) return '';
    var d = new Date(t + 9 * 3600 * 1000).toISOString();
    return Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) + ' ' + d.slice(11, 16);
  }
  function toast(m) { var a = window.C3DApp && window.C3DApp.api; if (a) a.toast(m); }
  function client() { return S.createClient({ repo: repo(), token: token() }); }

  // ---------- 端末の変更を見張る（直した印・消した印） ----------
  var internal = 0;
  var rawPut = DB.putNote, rawDel = DB.deleteNote;
  DB.putNote = function (note) {
    var mine = internal > 0;
    return rawPut.call(DB, note).then(function (r) { if (!mine) markDirty(); return r; });
  };
  DB.deleteNote = function (note) {
    var mine = internal > 0;
    return rawDel.call(DB, note).then(function (r) {
      if (!mine && note && S.validId(note.id)) {
        var t = jGet(K.tombs, []); t.push({ id: note.id, at: new Date().toISOString() }); jSet(K.tombs, t.slice(-500));
        markDirty();
      }
      return r;
    });
  };
  function markDirty() {
    lsSet(K.dirty, '1');
    if (connected() && autoOn()) { clearTimeout(st.timer); st.timer = setTimeout(function () { push(true); }, 12000); }
    renderStatus();
  }

  // ---------- 同期の中身 ----------
  function localData() {
    return DB.listNotes().then(function (notes) {
      var d = S.emptyData();
      d.notes = notes; d.deleted = jGet(K.tombs, []); d.applied_inbox = jGet(K.applied, []); d.conflict_copies = jGet(K.copies, []);
      return d;
    });
  }
  // 合わせた結果を端末へ書く（変わった件だけ）。置き場の「消した印」が新しい件は端末からも消す
  function applyLocal(merged) {
    internal++;
    return DB.listNotes().then(function (local) {
      var byId = {}; local.forEach(function (n) { byId[n.id] = n; });
      var keep = {}, seq = Promise.resolve(), changed = 0;
      merged.notes.forEach(function (n) {
        if (!S.validId(n.id)) return;
        keep[n.id] = true;
        var cur = byId[n.id];
        if (cur && JSON.stringify(cur) === JSON.stringify(n)) return;
        try { M.normalizeNote(JSON.parse(JSON.stringify(n))); } catch (e) { console.warn('[sync] この端末では読めない件をとばしました'); return; }
        changed++;
        seq = seq.then(function () { return DB.putNote(n); });
      });
      var tomb = {}; (merged.deleted || []).forEach(function (t) { tomb[t.id] = t.at; });
      local.forEach(function (n) {
        if (!keep[n.id] && tomb[n.id]) { changed++; seq = seq.then(function () { return DB.deleteNote(n); }); }
      });
      return seq.then(function () {
        var b = {}; merged.notes.forEach(function (n) { if (S.validId(n.id)) b[n.id] = String(n.updatedAt || ''); });
        jSet(K.bases, b);
        jSet(K.tombs, (merged.deleted || []).slice(-500));
        jSet(K.applied, (merged.applied_inbox || []).slice(-1000));
        return changed;
      });
    }).then(function (c) { internal--; return c; }, function (e) { internal--; throw e; });
  }
  function saveLast(ok, msg, extra) {
    var o = jGet(K.last, {}) || {};
    if (ok) { o.at = new Date().toISOString(); o.msg = msg; o.err = ''; } else { o.err = msg; o.errAt = new Date().toISOString(); }
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    jSet(K.last, o);
    renderStatus();
  }
  function lock(fn) {
    if (st.busy) return st.busy.then(function () { return lock(fn); });
    var p = Promise.resolve().then(fn);
    st.busy = p.then(function () { st.busy = null; }, function () { st.busy = null; });
    return p;
  }
  function flushApp() { var a = window.C3DApp; return a && a.flush ? Promise.resolve(a.flush()) : Promise.resolve(); }
  function run(upload, quiet) {
    if (!connected()) { if (!quiet) toast('先に合鍵を入れてね'); return Promise.resolve(null); }
    return lock(function () {
      setStatus(upload ? 'GitHubに保存しています…' : 'GitHubから読み込んでいます…');
      var up = null, upP = null;
      return flushApp().then(function () {
        return upload ? uploadModels().then(function (u) { up = u; }) : null;
      }).then(function () {
        return upload ? uploadPhotos().then(function (u) { upP = u; }) : null;
      }).then(function () {
        return S.syncData(client(), localData, jGet(K.bases, {}), { upload: upload, message: '台帳を保存（' + P.appName + ' ' + P.version + '）' });
      }).then(function (r) {
        st.remoteCopies = (r.data.conflict_copies || []).length;
        if (!r.wrote && r.conflicts.length) {
          // 読み込みだけでぶつかった時は、使わなかった方の控えを端末に残す（次の保存で置き場へ）
          jSet(K.copies, (jGet(K.copies, []) || []).concat(r.data.conflict_copies.slice(-r.conflicts.length)).slice(-30));
        }
        if (r.wrote) jSet(K.copies, []);
        return applyLocal(r.data).then(function (changed) {
          lsSet(K.dirty, (r.needsUpload || (upP && upP.remaining)) ? '1' : null);
          st.lastPullAt = Date.now();
          var parts = [];
          parts.push(upload ? (r.wrote ? 'GitHubに保存しました' : 'GitHubと同じでした（保存することはありませんでした）') : 'GitHubから読み込みました');
          if (changed) parts.push('この端末で ' + changed + '件 入れかわり');
          if (r.conflicts.length) parts.push('⚠ ほかの端末の変更とぶつかった件が ' + r.conflicts.length + '件（新しい方を使い、古い方は「ぶつかった時の控え」に残しました）');
          if (up && up.changed.length) parts.push('3Dモデル ' + up.changed.length + '件をGitHubに送りました');
          if (up && up.errors.length) parts.push('⚠ ' + up.errors[0] + (up.errors.length > 1 ? '（ほか' + (up.errors.length - 1) + '件）' : ''));
          if (upP && upP.changed.length) parts.push('写真 ' + upP.changed.length + '枚をGitHubに送りました');
          if (upP && upP.errors.length) parts.push('⚠ ' + upP.errors[0] + (upP.errors.length > 1 ? '（ほか' + (upP.errors.length - 1) + '件）' : ''));
          if (upP && upP.remaining) parts.push('あと ' + upP.remaining + '枚の写真は、次の「GitHubに保存」で送ります');
          if (r.tries > 1) parts.push('（先に保存されていたので、読み直して合わせました）');
          saveLast(true, parts.join('・'), { notes: r.data.notes.length });
          if (!quiet || changed || r.conflicts.length) toast(parts[0] + (changed ? '（' + changed + '件 入れかわり）' : ''));
          if (changed && st.hooks.onDataChanged) st.hooks.onDataChanged();
          setTimeout(prefetchPhotos, 300);   // 別の端末の写真を、あとから静かに取っておく
          return r;
        });
      });
    }).catch(function (e) {
      saveLast(false, e && e.message || String(e));
      if (!quiet) toast(e && e.message || String(e));
      return null;
    });
  }
  // v0.7.0: まだ置き場にない3Dモデルを先に送る。送れた分だけ repoPath を書く（失敗した分は書かない＝この端末に残る）
  function uploadModels() {
    var M3 = window.C3DModel3D; if (!M3 || !DB.getModelBlob) return Promise.resolve(null);
    return DB.listNotes().then(function (notes) {
      if (!notes.some(function (n) { return M3.models(n).some(function (m) { return !m.repoPath; }); })) return null;
      setStatus('3Dモデルを GitHub に送っています…');
      var getBytes = function (key) { return DB.getModelBlob(key).then(function (b) { return b ? b.arrayBuffer().then(function (x) { return new Uint8Array(x); }) : null; }); };
      return M3.uploadPending(client(), notes, getBytes, { app: P.appName + ' ' + P.version }).then(function (res) {
        if (!res.changed.length) return res;
        var now = new Date().toISOString(), seq = Promise.resolve(), cur = window.C3DApp && window.C3DApp.current();
        function setPath(n, ch) { M3.models(n).forEach(function (m) { if (m.id === ch.modelId) m.repoPath = ch.repoPath; }); }
        internal++;
        notes.forEach(function (n) {
          var chs = res.changed.filter(function (ch) { return ch.noteId === n.id; }); if (!chs.length) return;
          chs.forEach(function (ch) { setPath(n, ch); }); n.updatedAt = now;
          if (cur && cur.id === n.id) { chs.forEach(function (ch) { setPath(cur, ch); }); cur.updatedAt = now; }   // 開いている件にも書く（次の保存で消えないように）
          seq = seq.then(function () { return DB.putNote(n); });
        });
        return seq.then(function () { internal--; return res; }, function (e) { internal--; throw e; });
      });
    });
  }
  // v0.7.1: 写真の画像本体を置き場に送る（3Dと同じ。送れた分だけ repoPath を書く）
  function uploadPhotos() {
    var M3 = window.C3DModel3D; if (!M3) return Promise.resolve(null);
    return DB.listNotes().then(function (notes) {
      if (!notes.some(function (n) { return M3.photosToUpload(n).length; })) return null;
      setStatus('写真を GitHub に送っています…');
      var getBytes = function (id) { return rawGetPhoto.call(DB, id).then(function (b) { return b ? b.arrayBuffer().then(function (x) { return new Uint8Array(x); }) : null; }); };
      return M3.uploadPendingPhotos(client(), notes, getBytes, { app: P.appName + ' ' + P.version }).then(function (res) {
        if (!res.changed.length) return res;
        var now = new Date().toISOString(), seq = Promise.resolve(), cur = window.C3DApp && window.C3DApp.current();
        function setPath(n, ch) { M3.notePhotos(n).forEach(function (p) { if (p.id === ch.photoId && !p.repoPath) p.repoPath = ch.repoPath; }); }
        internal++;
        notes.forEach(function (n) {
          var chs = res.changed.filter(function (ch) { return ch.noteId === n.id; }); if (!chs.length) return;
          chs.forEach(function (ch) { setPath(n, ch); }); n.updatedAt = now;
          if (cur && cur.id === n.id) { chs.forEach(function (ch) { setPath(cur, ch); }); cur.updatedAt = now; }
          seq = seq.then(function () { return DB.putNote(n); });
        });
        return seq.then(function () { internal--; return res; }, function (e) { internal--; throw e; });
      });
    });
  }

  // ---------- 写真の取り出し（別の端末で） ----------
  // 画像が端末になくて、ノートに repoPath があるときだけ、置き場から取ってきて端末に控える。
  // DB.getPhoto の入口で一括して行うので、「3D・完成」「写真」「寸法の編集」「ZIP」どこから見ても同じように出る。
  var rawGetPhoto = DB.getPhoto, rawListNotes = DB.listNotes;
  var ph = { map: null, mapAt: 0, inflight: {}, failed: {}, active: 0, queue: [], told: { busy: 0, offline: 0, fail: 0 } };
  function photoPathOf(id) {
    function find(map) { return map[id] || ''; }
    if (ph.map && Date.now() - ph.mapAt < 2000) { var f = find(ph.map); if (f) return Promise.resolve(f); }
    return rawListNotes.call(DB).then(function (notes) {
      var m = {}, M3 = window.C3DModel3D;
      notes.forEach(function (n) { M3.notePhotos(n).forEach(function (p) { if (p.repoPath && S.validId(p.id)) m[p.id] = p.repoPath; }); });
      ph.map = m; ph.mapAt = Date.now(); return find(m);
    }).catch(function () { return ''; });
  }
  function tellOnce(key, msg, gap) { var t = Date.now(); if (t - ph.told[key] > (gap || 20000)) { ph.told[key] = t; toast(msg); } }
  function pump() {
    while (ph.active < 3 && ph.queue.length) {
      var job = ph.queue.shift(); ph.active++;
      (function (j) {
        window.C3DModel3D.fetchBinary(client(), j.path, 'image').then(function (r) {
          var blob = new Blob([r.bytes], { type: window.C3DModel3D.imageMime(r.bytes) });
          return DB.putPhoto(j.id, blob).then(function () { return blob; });
        }).then(function (blob) { delete ph.failed[j.id]; j.resolve(blob); }, function (e) {
          ph.failed[j.id] = Date.now();
          tellOnce('fail', '写真をGitHubから取れませんでした（' + (e && e.message || e) + '）。ネットを確かめてね', 15000);
          j.resolve(null);
        }).then(function () { ph.active--; pump(); });
      })(job);
    }
  }
  function fetchPhoto(id, path) {
    if (ph.inflight[id]) return ph.inflight[id];
    var p = new Promise(function (resolve) { ph.queue.push({ id: id, path: path, resolve: resolve }); tellOnce('busy', '写真をGitHubから取ってきています…（取れたものから出ます）', 8000); pump(); });
    ph.inflight[id] = p; p.then(function () { delete ph.inflight[id]; });
    return p;
  }
  DB.getPhoto = function (id) {
    return rawGetPhoto.call(DB, id).then(function (b) {
      if (b) return b;
      if (ph.failed[id] && Date.now() - ph.failed[id] < 30000) return null;
      return photoPathOf(id).then(function (path) {
        if (!path) return null;
        if (!connected()) { tellOnce('offline', 'この写真はGitHubの置き場にあります。「せってい」でGitHubにつなぐと見られます', 30000); return null; }
        return fetchPhoto(id, path);
      });
    });
  };
  // 読み込んだあと、まだ端末にない写真を先に取っておく（ネットがなくても見られるように）。1回 60枚まで
  function prefetchPhotos() {
    if (!connected()) return Promise.resolve(0);
    return rawListNotes.call(DB).then(function (notes) {
      var M3 = window.C3DModel3D, todo = [];
      notes.forEach(function (n) { M3.notePhotos(n).forEach(function (p) { if (p.repoPath && S.validId(p.id)) todo.push(p.id); }); });
      var got = 0, seq = Promise.resolve();
      todo.slice(0, 60).forEach(function (id) { seq = seq.then(function () { return rawGetPhoto.call(DB, id); }).then(function (b) { if (b) return; return DB.getPhoto(id).then(function (x) { if (x) got++; }); }); });
      return seq.then(function () { return got; });
    }).catch(function () { return 0; });
  }
  function fetchRepoBinary(path, kind) {
    if (!connected()) return Promise.reject(new Error('先に「せってい」でGitHubにつないでね'));
    return window.C3DModel3D.fetchBinary(client(), path, kind);
  }
  function push(quiet) { return run(true, quiet); }
  function pull(quiet) { return run(false, quiet); }

  // ---------- はじめてつなぐ ----------
  function downloadJson(obj, name) {
    var u = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' }));
    var a = document.createElement('a'); a.href = u; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  function makePreBackup() {
    return DB.listNotes().then(function (notes) {
      var data = { format: 'cocomi3d-note-backup', schema_version: M.SCHEMA_VERSION, app: P.appName, app_version: P.version, kind: 'before-github-sync',
        exported_at: new Date().toISOString(), notes: notes, photos: [] };
      var stored = jSet(K.prebackup, data);
      if (notes.length) downloadJson(data, 'COCOMI3D_before_github' + SUF + '_' + S.jstStamp() + '.json');
      return { count: notes.length, stored: stored };
    });
  }
  function connect() {
    var t = String($('ghToken').value || '').trim();
    var r = String($('ghRepo').value || '').trim();
    if (!S.validRepo(r)) { setStatus('置き場の名前は「持ち主/リポジトリ名」の形で入れてね（例: ' + S.DEFAULT_REPO + '）', true); return; }
    if (!t && !token()) { setStatus('合鍵を貼りつけてね', true); return; }
    if (t && !S.tokenKind(t)) { setStatus('合鍵の形ではないようです。github_pat_ で始まる文字をまるごと貼りつけてね', true); return; }
    var useToken = t || token();
    var c;
    try { c = S.createClient({ repo: r, token: useToken }); } catch (e) { setStatus(e.message, true); return; }
    $('ghToken').value = '';
    setStatus('GitHubの置き場を確かめています…');
    lock(function () {
      return c.getRepo().then(function (info) {
        if (!info || info.private !== true) throw new Error('この置き場は公開（public）になっています。台帳は非公開の置き場にだけ保存します');
        lsSet(K.token, useToken); lsSet(K.repo, r);
        if (S.tokenKind(useToken) === 'classic') toast('古い形の合鍵（classic）です。できれば「Fine-grained」の合鍵に替えてね');
        var first = lsGet(K.migrated, '') !== r;
        if (!first) return null;
        // はじめてつなぐ前に、端末の台帳の控えを自動で残す（端末に1つ＋ファイル）
        return makePreBackup().then(function (b) { lsSet(K.migrated, r); return b; });
      });
    }).then(function (b) {
      renderSettings();
      if (b) setStatus('つなぐ前の控えを残しました（ノート' + b.count + '件' + (b.stored ? '・この端末にも保存' : '') + '）。GitHubと合わせています…');
      return push(false);
    }).catch(function (e) { setStatus(e && e.message || String(e), true); });
  }
  function forget() {
    if (!connected()) { setStatus('合鍵は入っていません'); return; }
    if (!confirm('この端末から合鍵を消します。端末の台帳はそのまま残ります（GitHubの中身も消えません）。よろしいですか？')) return;
    lsSet(K.token, null);
    clearTimeout(st.timer);
    saveLast(false, '合鍵を消しました。もう一度つなぐときは合鍵を入れてね');
    renderSettings();
    toast('合鍵を消しました');
  }

  // ---------- 葵からのお届け ----------
  function appliedIds() { var m = {}; (jGet(K.applied, []) || []).forEach(function (x) { m[x.id] = true; }); return m; }
  function loadInbox() {
    if (!connected()) return Promise.resolve([]);
    return lock(function () {
      var c = client();
      return c.listDir(S.INBOX_DIR).then(function (list) {
        var files = list.filter(function (f) { return f && f.type === 'file' && /\.json$/i.test(f.name); }).slice(0, 30);
        var out = [], errs = [], seq = Promise.resolve();
        files.forEach(function (f) {
          seq = seq.then(function () { return c.getFile(f.path); }).then(function (r) {
            var p = S.parseInboxItem(r.text, f.path);
            if (!p.ok) { errs.push(f.name + ': ' + p.error); return; }
            p.item.path = f.path; p.item.sha = r.sha;
            out.push(p.item);
          }).catch(function (e) { errs.push(f.name + ': ' + (e && e.message || e)); });
        });
        return seq.then(function () { st.inboxErr = errs; return out; });
      });
    });
  }
  function pending(items) { var a = appliedIds(); return items.filter(function (x) { return !a[x.id]; }); }
  // どの件に入れるか・何が変わるかを見る（まだ変えない）
  function previewItem(item, notes) {
    var target = S.findNoteByName(notes, item.project.name);
    var note = target ? M.migrateNote(JSON.parse(JSON.stringify(target))) : M.newNote(item.project.name);
    var res = L.parseImport(JSON.stringify(item.import), note);
    if (res.ok && res.plan.next) {
      // お届けでは「次にやること」を入れかえずに足す（今ある項目を消さない）
      var have = {}; res.plan.next.forEach(function (x) { have[S.nameKey(x.text)] = true; });
      res.plan.next = res.plan.next.concat(note.next.filter(function (x) { return !have[S.nameKey(x.text)]; }));
      res.changes = res.changes.map(function (c) { return /^次にやることを入れかえる/.test(c) ? '次にやることを足す（今ある項目は残す）' : c; });
    }
    return { target: target, note: note, res: res, create: !target };
  }
  // お届けで足されたいきさつに「だれから」の印（via）を付ける。最後の「取り込んだ」記録はお届けの名前にする
  function markFromInbox(note, item, before) {
    var had = {}; (before || []).forEach(function (id) { had[id] = true; });
    var added = (note.decisions || []).filter(function (d) { return !had[d.id]; });
    added.forEach(function (d) { d.via = { inbox_id: item.id, from: item.from }; });
    var last = added[added.length - 1];
    if (last && /取り込み文を取り込んだ/.test(last.text)) {
      var m = /（([^（）]*)）$/.exec(last.text);
      last.text = L.senderLabel(item.from) + 'のお届け「' + item.title + '」を台帳に入れた' + (m ? '（' + m[1] + '）' : '');
    }
  }
  function applyItem(item) {
    return pull(true).then(function () {
      if (appliedIds()[item.id]) return { skipped: true };
      return DB.listNotes().then(function (notes) {
        var pv = previewItem(item, notes);
        if (!pv.res.ok) throw new Error('「' + item.title + '」は入れられませんでした: ' + pv.res.error);
        if (pv.create && !item.project.create_if_missing) throw new Error('「' + item.project.name + '」の件が見つかりません');
        pv.res.plan.sender = item.from;
        var before = (pv.note.decisions || []).map(function (d) { return d.id; });
        L.applyImport(pv.note, pv.res.plan);
        markFromInbox(pv.note, item, before);
        pv.note.updatedAt = new Date().toISOString();
        return DB.putNote(pv.note).then(function () {
          var a = jGet(K.applied, []) || []; a.push({ id: item.id, at: new Date().toISOString(), note_id: pv.note.id }); jSet(K.applied, a);
          return { note: pv.note, created: pv.create };
        });
      });
    }).then(function (r) {
      return push(true).then(function (pr) {
        if (!pr || !pr.wrote && pr.needsUpload) return r;   // 保存できなかった: お届けは端末の印で二重に入らない。次の保存で置き場へ
        // 置き場に「入れた印」が保存できたら、お届けのファイルを片づける（失敗しても印があるので二重には入らない）
        return lock(function () { return client().deleteFile(item.path, item.sha, 'お届けを入れた: ' + item.id).catch(function () { /* 印があるので無視 */ }); }).then(function () { return r; });
      });
    });
  }

  // ---------- 画面 ----------
  function setStatus(msg, err) { var s = $('ghStatus'); if (!s) return; s.textContent = msg; s.classList.toggle('err', !!err); }
  function renderStatus() {
    var s = $('ghStatus'); if (!s) return;
    var o = jGet(K.last, {}) || {};
    var dirty = lsGet(K.dirty, '') === '1';
    var line;
    if (!connected()) line = 'GitHubにはつないでいません（台帳はこの端末の中だけ）';
    else if (o.err && (!o.at || o.errAt > o.at)) line = '⚠ ' + o.err + (o.at ? '（最終同期: ' + jstTime(o.at) + '）' : '');
    else if (o.at) line = '最終同期: ' + jstTime(o.at) + '（日本時間）・' + (o.msg || '');
    else line = 'つないであります。まだ同期していません';
    if (connected() && dirty) line += '／まだGitHubに保存していない変更があります';
    s.textContent = line;
    s.classList.toggle('err', !!(connected() && o.err && (!o.at || o.errAt > o.at)));
    var hs = $('homeSyncLine'); if (hs) { hs.hidden = !connected(); hs.textContent = line; }
  }
  function renderSettings() {
    if (!$('ghRepo')) return;
    $('ghRepo').value = repo();
    var has = connected();
    $('ghTokenState').textContent = has ? '合鍵: 保存済み（••••••••••••・この端末だけ）' : '合鍵: まだ入っていません';
    $('ghToken').placeholder = has ? '入れかえるときだけ貼りつける' : 'github_pat_ で始まる文字を貼りつける';
    $('btnGhConnect').textContent = has ? '🔑 合鍵を入れかえる・つなぎ直す' : '🔑 合鍵を保存してつなぐ';
    $('btnGhForget').disabled = !has;
    ['btnGhPush', 'btnGhPull', 'btnGhInbox'].forEach(function (id) { $(id).disabled = !has; });
    $('ghAuto').checked = autoOn();
    var pre = jGet(K.prebackup, null);
    $('btnGhPreBackup').hidden = !pre;
    var copies = (jGet(K.copies, []) || []).length + st.remoteCopies;
    $('btnGhCopies').hidden = !copies;
    $('btnGhCopies').textContent = '🗂 ぶつかった時の控えを保存（' + copies + '件）';
    renderStatus();
  }
  function renderHomeInbox(n) {
    var w = $('homeInbox'); if (!w) return;
    w.hidden = !connected();
    $('homeInboxBtn').textContent = '📬 家族からのお届けを見る' + (n ? '（' + n + '件）' : '');
  }
  function itemCard(item, notes) {
    var li = el('li', 'card inbox-item');
    li.appendChild(el('h3', 'card-title', '📦 ' + item.title));
    var sb = el('p', 'inbox-sender'); sb.appendChild(el('span', 'sender-badge s-' + item.from, L.senderLabel(item.from)));
    if (item.created_at) sb.appendChild(el('span', 'hint', ' ・' + jstTime(item.created_at) + '（日本時間）'));
    li.appendChild(sb);
    if (item.memo) li.appendChild(el('p', null, item.memo));
    var pv = previewItem(item, notes);
    li.appendChild(el('p', 'inbox-target', pv.create ? '入れる先: 「' + item.project.name + '」（この台帳にないので、新しく作ります）' : '入れる先: 「' + pv.target.name + '」（今ある件に足します）'));
    if (!pv.res.ok) { li.appendChild(el('p', 'warn-line', 'このお届けは読めませんでした: ' + pv.res.error)); return li; }
    var ul = el('ul', 'inbox-changes');
    pv.res.changes.forEach(function (c) { ul.appendChild(el('li', null, c)); });
    li.appendChild(ul);
    pv.res.warnings.forEach(function (w) { li.appendChild(el('p', 'warn-line', '⚠ ' + w)); });
    // 全文（省略なし）
    var det = el('details', 'inbox-full'); det.appendChild(el('summary', null, '📄 中身を全部読む'));
    var pl = pv.res.plan, full = el('ul', 'inbox-changes');
    pl.decisions.forEach(function (d) { full.appendChild(el('li', null, L.whoLabel(d.who, d.whoName) + '【' + L.kindLabel(d.kind) + '】' + d.text + (d.why ? '（理由: ' + d.why + '）' : ''))); });
    (pl.next || []).forEach(function (x) { full.appendChild(el('li', null, '次: ' + L.whoLabel(x.who) + ': ' + x.text)); });
    pl.open.forEach(function (o) { full.appendChild(el('li', null, '未定: ' + o.text)); });
    det.appendChild(full); li.appendChild(det);
    var row = el('div', 'row wrap');
    var b = el('button', 'btn primary', '✅ これを台帳に入れる'); b.type = 'button';
    b.addEventListener('click', function () {
      b.disabled = true; setInboxStatus('「' + item.title + '」を入れています…');
      applyItem(item).then(function (r) {
        setInboxStatus(r.skipped ? '「' + item.title + '」は、もう入っていました（二重には入れません）' : '「' + item.title + '」を「' + r.note.name + '」に入れました' + (r.created ? '（新しく作りました）' : ''));
        if (st.hooks.onDataChanged) st.hooks.onDataChanged();
        renderInbox(true);
      }).catch(function (e) { b.disabled = false; setInboxStatus(e && e.message || String(e), true); });
    });
    row.appendChild(b);
    li.appendChild(row);
    return li;
  }
  function setInboxStatus(m, err) { var s = $('inboxStatus'); if (!s) return; s.textContent = m; s.classList.toggle('err', !!err); }
  function renderInbox(reload) {
    var ul = $('inboxList'); if (!ul) return Promise.resolve();
    if (!connected()) { ul.textContent = ''; setInboxStatus('先に「せってい」で GitHub につないでね', true); $('btnInboxAll').hidden = true; return Promise.resolve(); }
    setInboxStatus('お届けを確かめています…');
    var p = reload === false ? Promise.resolve(st.inbox) : pull(true).then(loadInbox);
    return p.then(function (items) {
      st.inbox = items;
      return DB.listNotes().then(function (notes) {
        var list = pending(items);
        ul.textContent = '';
        list.forEach(function (it) { ul.appendChild(itemCard(it, notes)); });
        $('btnInboxAll').hidden = list.length < 2;
        $('inboxEmpty').hidden = list.length > 0;
        setInboxStatus(list.length ? 'お届けが ' + list.length + '件あります。中身を見て、よければ「これを台帳に入れる」を押してね' : '新しいお届けはありません' + (st.inboxErr.length ? '（読めないファイル ' + st.inboxErr.length + '件: ' + st.inboxErr[0] + '）' : ''));
        renderHomeInbox(list.length);
      });
    }).catch(function (e) { setInboxStatus(e && e.message || String(e), true); });
  }
  function applyAll() {
    var list = pending(st.inbox);
    if (!list.length) return;
    if (!confirm('お届け ' + list.length + '件を、ぜんぶ台帳に入れます。よろしいですか？')) return;
    var seq = Promise.resolve(), done = 0, fail = [];
    list.forEach(function (it) { seq = seq.then(function () { return applyItem(it).then(function (r) { if (!r.skipped) done++; }, function (e) { fail.push(e.message); }); }); });
    setInboxStatus('ぜんぶ入れています…');
    seq.then(function () {
      if (st.hooks.onDataChanged) st.hooks.onDataChanged();
      return renderInbox(true);
    }).then(function () { setInboxStatus(done + '件入れました' + (fail.length ? '・入れられなかったもの ' + fail.length + '件: ' + fail[0] : ''), !!fail.length); });
  }

  function init(hooks) {
    st.hooks = hooks || {};
    if (!$('ghRepo')) return;
    $('btnGhConnect').addEventListener('click', connect);
    $('btnGhForget').addEventListener('click', forget);
    $('btnGhPush').addEventListener('click', function () { push(false).then(renderSettings); });
    $('btnGhPull').addEventListener('click', function () { pull(false).then(renderSettings); });
    $('btnGhInbox').addEventListener('click', function () { location.hash = '#inbox'; });
    $('homeInboxBtn').addEventListener('click', function () { location.hash = '#inbox'; });
    $('btnInboxReload').addEventListener('click', function () { renderInbox(true); });
    $('btnInboxAll').addEventListener('click', applyAll);
    $('ghAuto').addEventListener('change', function () { lsSet(K.auto, $('ghAuto').checked ? '1' : '0'); });
    $('ghTokenShow').addEventListener('change', function () { $('ghToken').type = $('ghTokenShow').checked ? 'text' : 'password'; });
    $('btnGhPreBackup').addEventListener('click', function () { var d = jGet(K.prebackup, null); if (d) downloadJson(d, 'COCOMI3D_before_github' + SUF + '.json'); });
    $('btnGhCopies').addEventListener('click', function () {
      run(false, true).then(function (r) {
        var copies = (jGet(K.copies, []) || []).concat(r && r.data ? r.data.conflict_copies : []);
        downloadJson({ format: 'cocomi3d-conflict-copies', exported_at: new Date().toISOString(), copies: copies }, 'COCOMI3D_conflict_copies' + SUF + '.json');
      });
    });
    renderSettings(); renderHomeInbox(0);
    if (connected() && autoOn()) {
      pull(true).then(function () { return loadInbox(); }).then(function (items) { st.inbox = items; renderHomeInbox(pending(items).length); }).catch(function () {});
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (connected() && autoOn() && lsGet(K.dirty, '') === '1') push(true); return; }
      if (connected() && autoOn() && Date.now() - st.lastPullAt > 60000) pull(true);
    });
  }
  window.C3DSyncView = { init: init, fetchRepoBinary: fetchRepoBinary, renderSettings: renderSettings, renderInbox: renderInbox, push: push, pull: pull, connected: connected, _keys: K };
})();
