// COCOMI3D設計ノート - GitHub の非公開リポジトリに台帳を置く（v0.5.1）。画面に依存しない部分だけ（ブラウザと Node の両方）。
// 置き場の形: notes/data.json（台帳ぜんぶ）・inbox/*.json（葵からのお届け）。読み書きは GitHub Contents API。
// 合鍵（トークン）はここでは保存しない・表示しない・ログに出さない。fetch の Authorization ヘッダーにだけ使う。
'use strict';
(function (root, factory) {
  var m = factory(root.C3DLedger || (typeof require === 'function' ? require('./ledger.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DSync = m;
})(typeof window !== 'undefined' ? window : this, function (L) {
  var FORMAT = 'cocomi3d-notes-data';
  var DATA_SCHEMA = 1;
  var DATA_PATH = 'notes/data.json';
  var INBOX_DIR = 'inbox';
  var DEFAULT_REPO = 'akiyamanx/cocomi-3d-notes-data';
  var API = 'https://api.github.com';
  var MAX_CONFLICT_COPIES = 30;
  var INBOX_MAX = 100000;
  function senderOf(v) {
    if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return 'aoi';
    if (typeof v !== 'string') return 'unknown';
    return L && L.senderKey ? L.senderKey(v.slice(0, 30)) : 'unknown';
  }
  // 画面に出す前に、制御文字（改行以外）を消す
  function cleanText(t, max) {
    return String(t == null ? '' : t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, max);
  }

  // ---------- 文字 ⇔ base64（UTF-8） ----------
  function utf8ToB64(str) {
    if (typeof Buffer !== 'undefined' && typeof window === 'undefined') return Buffer.from(String(str), 'utf8').toString('base64');
    var bytes = new TextEncoder().encode(String(str)), bin = '', CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  }
  function b64ToUtf8(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    if (typeof Buffer !== 'undefined' && typeof window === 'undefined') return Buffer.from(clean, 'base64').toString('utf8');
    var bin = atob(clean), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(arr);
  }

  function bytesToB64(bytes) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (typeof Buffer !== 'undefined' && typeof window === 'undefined') return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('base64');
    var bin = '', CH = 0x8000;
    for (var i = 0; i < b.length; i += CH) bin += String.fromCharCode.apply(null, b.subarray(i, i + CH));
    return btoa(bin);
  }

  // ---------- 入力の確認 ----------
  function validRepo(r) { return typeof r === 'string' && /^[A-Za-z0-9_.-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/.test(r.trim()); }
  // 合鍵の形だけ見る（中身は出さない）。fine-grained は github_pat_、classic は ghp_
  function tokenKind(t) {
    t = String(t || '').trim();
    if (/^github_pat_[A-Za-z0-9_]{30,}$/.test(t)) return 'fine';
    if (/^gh[pousr]_[A-Za-z0-9]{30,}$/.test(t)) return 'classic';
    return '';
  }
  function validId(v) { return typeof v === 'string' && /^[\w-]{1,80}$/.test(v); }
  function s(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max || 500); }
  function isoOr(v, d) { var t = Date.parse(v); return isFinite(t) ? new Date(t).toISOString() : d; }
  function nameKey(t) { var x = String(t == null ? '' : t); try { x = x.normalize('NFKC'); } catch (e) { /* 古い端末 */ } return x.replace(/\s+/g, '').toLowerCase(); }

  // ---------- 台帳データの形 ----------
  function emptyData() { return { format: FORMAT, schema_version: DATA_SCHEMA, updated_at: '', notes: [], deleted: [], applied_inbox: [], conflict_copies: [] }; }
  function normalizeData(obj) {
    if (obj == null) return emptyData();
    if (typeof obj !== 'object' || Array.isArray(obj) || obj.format !== FORMAT) throw new Error('置き場の notes/data.json が、このアプリの形ではありません（中身は変えていません）');
    if (Number(obj.schema_version) > DATA_SCHEMA) throw new Error('置き場のデータが新しい版のアプリで保存されています。アプリを更新してね（中身は変えていません）');
    var d = emptyData();
    d.updated_at = typeof obj.updated_at === 'string' ? obj.updated_at : '';
    d.notes = Array.isArray(obj.notes) ? obj.notes.filter(function (n) { return n && typeof n === 'object'; }) : [];
    d.deleted = Array.isArray(obj.deleted) ? obj.deleted.filter(function (x) { return x && validId(x.id); }).map(function (x) { return { id: x.id, at: isoOr(x.at, '1970-01-01T00:00:00.000Z') }; }) : [];
    d.applied_inbox = Array.isArray(obj.applied_inbox) ? obj.applied_inbox.filter(function (x) { return x && validId(x.id); }).map(function (x) { return { id: x.id, at: isoOr(x.at, ''), note_id: validId(x.note_id) ? x.note_id : '' }; }) : [];
    d.conflict_copies = Array.isArray(obj.conflict_copies) ? obj.conflict_copies.filter(function (x) { return x && x.note && typeof x.note === 'object'; }).slice(-MAX_CONFLICT_COPIES) : [];
    // 知らない欄も消さずに持ち回る
    Object.keys(obj).forEach(function (k) { if (!(k in d)) d[k] = obj[k]; });
    return d;
  }
  function parseData(text) {
    var o;
    try { o = JSON.parse(text); } catch (e) { throw new Error('置き場の notes/data.json が読めません（JSONがこわれている）。中身は変えていません'); }
    return normalizeData(o);
  }
  // v0.5.2: 置き場の notes/data.json のいちばん上に、家族へのお約束を書く（家族のAIが台帳を見たときに最初に読むため）。
  // アプリは読むときに気にしない（知らない欄として持ち回るだけ）。書くときはいつもこの文にする。
  var FAMILY_KEY = '_家族へのお約束';
  var FAMILY_GUIDE_URL = 'https://github.com/akiyamanx/cocomi-3d-notes-data/blob/main/docs/family-guide.md';
  function familyPromise() {
    return {
      '読んでね': 'COCOMIファミリーへ：最初に読んでね。ここはアキヤの台帳です。',
      'お約束': [
        '書くのは inbox/ の中だけ（お届けを新しいファイルで足す）',
        'notes/data.json は変えない・消さない（アプリだけが書く）',
        'ほかの人のお届けのファイルも変えない・消さない'
      ],
      'ファイル名': 'inbox/YYYYMMDD-HHMM-<送り主>-<slug>.json',
      '送り主': 'koko（ここちゃん）/ mio（澪ちゃん）/ kuro（クロちゃん）/ kimi（きみちゃん）/ aoi（葵）',
      '入れるかどうか': 'お届けを台帳に入れるかは、アキヤがアプリで中身を見て決める',
      '説明書': FAMILY_GUIDE_URL
    };
  }
  // お約束をいちばん上の欄にして並べ直す
  function withFamilyPromise(d) {
    var out = {};
    out[FAMILY_KEY] = familyPromise();
    Object.keys(d || {}).forEach(function (k) { if (k !== FAMILY_KEY) out[k] = d[k]; });
    return out;
  }
  function serialize(d) { return JSON.stringify(withFamilyPromise(d), null, 1) + '\n'; }

  function stamp(n) { return String((n && n.updatedAt) || ''); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  // いきさつ（decisions）は「消さずに足す」記録なので、両方の id をあわせる。同じ id は新しい方の中身。
  function unionDecisions(winner, loser) {
    var seen = {}, out = [];
    (winner.decisions || []).forEach(function (d) { if (d && d.id) seen[d.id] = true; out.push(d); });
    (loser.decisions || []).forEach(function (d) { if (d && d.id && !seen[d.id]) { seen[d.id] = true; out.push(d); } });
    out.sort(function (a, b) { return String(a && a.at || '').localeCompare(String(b && b.at || '')); });
    return out;
  }
  // 2つの版を合わせる。base は「前に同期したときの updatedAt」（わからなければ ''）
  function mergeNote(local, remote, base, nowIso) {
    if (same(local, remote)) return { note: local, conflict: false, changed: false };
    var ls = stamp(local), rs = stamp(remote);
    if (base && ls === base && rs !== base) return { note: remote, conflict: false, from: 'remote' };   // こちらは前のまま → 向こうを使う
    if (base && rs === base && ls !== base) return { note: local, conflict: false, from: 'local' };    // 向こうは前のまま → こちらを使う
    // 両方で変わった（または前の記録がない）: 新しい方を本体にして、いきさつは両方残す。古い方は控えに入れる
    var winner = ls >= rs ? local : remote, loser = winner === local ? remote : local;
    var merged = JSON.parse(JSON.stringify(winner));
    merged.decisions = unionDecisions(winner, loser);
    return { note: merged, conflict: true, loser: loser, from: winner === local ? 'local' : 'remote', at: nowIso };
  }
  function tombIndex(list) { var m = {}; (list || []).forEach(function (t) { if (!m[t.id] || m[t.id] < t.at) m[t.id] = t.at; }); return m; }
  function unionBy(a, b, key) {
    var seen = {}, out = [];
    (a || []).concat(b || []).forEach(function (x) { if (!x || seen[x[key]]) return; seen[x[key]] = true; out.push(x); });
    return out;
  }
  // 端末の台帳（local）と置き場の台帳（remote）を、id ごとに合わせる。何も消さない（消すのは「消した印」が新しいときだけ）。
  // bases: { <note id>: 前に同期したときの updatedAt }
  function mergeData(local, remote, bases, nowIso) {
    var now = nowIso || new Date().toISOString();
    bases = bases || {};
    local = local || emptyData(); remote = remote || emptyData();
    var out = emptyData();
    Object.keys(remote).forEach(function (k) { if (!(k in out) && k !== FAMILY_KEY) out[k] = remote[k]; });
    Object.keys(local).forEach(function (k) { if (!(k in out) && k !== FAMILY_KEY) out[k] = local[k]; });
    out.deleted = unionBy(local.deleted, remote.deleted, 'id');
    var tomb = tombIndex((local.deleted || []).concat(remote.deleted || []));
    out.deleted = Object.keys(tomb).map(function (id) { return { id: id, at: tomb[id] }; });
    out.applied_inbox = unionBy(local.applied_inbox, remote.applied_inbox, 'id');
    out.conflict_copies = (remote.conflict_copies || []).concat((local.conflict_copies || []).filter(function (c) {
      return !(remote.conflict_copies || []).some(function (r) { return same(r, c); });
    }));
    var L = {}, R = {}, order = [];
    (local.notes || []).forEach(function (n) { if (validId(n.id)) { L[n.id] = n; order.push(n.id); } });
    (remote.notes || []).forEach(function (n) {
      if (!validId(n.id)) { out.notes.push(n); return; }   // 読めない項目も捨てない
      R[n.id] = n; if (!(n.id in L)) order.push(n.id);
    });
    var stats = { added_local: 0, added_remote: 0, updated: 0, conflicts: 0, removed: 0 };
    var conflicts = [];
    order.forEach(function (id) {
      var l = L[id], r = R[id], res;
      if (l && r) {
        res = mergeNote(l, r, bases[id] || '', now);
        if (res.conflict) {
          stats.conflicts++;
          conflicts.push({ note_id: id, name: s(res.note.name, 120), at: now, kept: res.from });
          out.conflict_copies.push({ note_id: id, at: now, reason: 'ほかの端末の変更とぶつかったので、使わなかった方の控え', note: res.loser });
        } else if (res.from) stats.updated++;
      } else res = { note: l || r };
      if (!l) stats.added_remote++;
      if (!r) stats.added_local++;
      var n = res.note;
      if (tomb[id] && tomb[id] >= stamp(n)) { stats.removed++; return; }   // 消した印の方が新しい → 消す
      out.notes.push(n);
    });
    if (out.conflict_copies.length > MAX_CONFLICT_COPIES) out.conflict_copies = out.conflict_copies.slice(-MAX_CONFLICT_COPIES);
    out.updated_at = now;
    return { data: out, stats: stats, conflicts: conflicts };
  }
  // 中身が同じなら置き場に書かない（updated_at は比べない）
  function sameContent(a, b) {
    var x = JSON.parse(JSON.stringify(a || emptyData())), y = JSON.parse(JSON.stringify(b || emptyData()));
    delete x.updated_at; delete y.updated_at;
    delete x[FAMILY_KEY]; delete y[FAMILY_KEY];   // お約束は別に確かめる（promiseOk）
    return same(x, y);
  }

  // ---------- 葵からのお届け（inbox） ----------
  function parseInboxItem(text, path) {
    var r = { ok: false, error: '', item: null, path: path || '' };
    if (typeof text !== 'string' || !text.trim()) { r.error = '中身が空です'; return r; }
    if (text.length > INBOX_MAX) { r.error = '大きすぎます（10万文字まで）'; return r; }
    var o; try { o = JSON.parse(text); } catch (e) { r.error = 'JSONが読めません'; return r; }
    if (!o || typeof o !== 'object' || Array.isArray(o) || o.cocomi3d_inbox == null) { r.error = 'お届けの形ではありません（cocomi3d_inbox がない）'; return r; }
    if (Number(o.cocomi3d_inbox) > 1) { r.error = '新しい形のお届けです。アプリを更新してね'; return r; }
    if (!validId(o.id)) { r.error = 'お届けの id がありません'; return r; }
    var p = o.project && typeof o.project === 'object' ? o.project : {};
    var name = s(p.name || (o.import && o.import.note) || '', 120).trim();
    if (!name) { r.error = '入れる先の件の名前（project.name）がありません'; return r; }
    if (!o.import || typeof o.import !== 'object' || Array.isArray(o.import)) { r.error = '中身（import）がありません'; return r; }
    var imp = JSON.parse(JSON.stringify(o.import));
    if (imp.cocomi3d_import == null) imp.cocomi3d_import = 1;
    if (!imp.note) imp.note = name;
    r.item = { id: o.id, title: cleanText(s(o.title, 120), 120) || cleanText(name, 120), from: senderOf(o.from), created_at: isoOr(o.created_at, ''), memo: cleanText(s(o.memo, 600), 600),
      project: { name: name, create_if_missing: p.create_if_missing !== false }, import: imp };
    r.ok = true;
    return r;
  }
  function findNoteByName(notes, name) {
    var k = nameKey(name);
    var hits = (notes || []).filter(function (n) { return n && nameKey(n.name) === k; });
    hits.sort(function (a, b) { return stamp(b).localeCompare(stamp(a)); });
    return hits[0] || null;
  }
  function jstStamp(d) {
    var j = new Date((d ? new Date(d) : new Date()).getTime() + 9 * 3600 * 1000).toISOString();
    return j.slice(0, 10).replace(/-/g, '') + '-' + j.slice(11, 16).replace(':', '');
  }
  // v0.5.1: inbox/YYYYMMDD-HHMM-<送り主>-<slug>.json（送り主を入れると同じ時刻でもぶつかりにくい）
  function inboxFileName(d, slug, sender) {
    var who = sender ? senderOf(sender) + '-' : '';
    return INBOX_DIR + '/' + jstStamp(d) + '-' + who + String(slug || 'item').replace(/[^a-z0-9-]/gi, '').slice(0, 40).toLowerCase() + '.json';
  }

  // ---------- GitHub Contents API ----------
  function SyncError(msg, code) { var e = new Error(msg); e.code = code || 'error'; return e; }
  function explain(status, body, what) {
    var m = (body && body.message) || '';
    if (status === 401) return SyncError('合鍵が使えません（期限切れ・消された・まちがい のどれか）。新しい合鍵を入れてね', 'auth');
    if (status === 403 && /rate limit/i.test(m)) return SyncError('GitHub の回数制限にかかりました。少し待ってからもう一度', 'rate');
    if (status === 403) return SyncError('合鍵の権限が足りません（Contents を「Read and write」にしてね）', 'perm');
    if (status === 404) return SyncError(what === 'repo' ? '置き場が見つかりません（名前・合鍵の対象リポジトリを確かめてね）' : '見つかりません', 'notfound');
    if (status === 409 || (status === 422 && /sha/i.test(m))) return SyncError('ほかの端末が先に保存しました', 'conflict');
    if (status >= 500) return SyncError('GitHub が混んでいるようです（' + status + '）。少し待ってからもう一度', 'server');
    return SyncError('GitHub とのやりとりに失敗しました（' + status + '）', 'http');
  }
  function encPath(p) { return String(p).split('/').map(encodeURIComponent).join('/'); }
  function createClient(opts) {
    var repo = String(opts.repo || '').trim(), token = String(opts.token || '').trim();
    var f = opts.fetch || (typeof fetch === 'function' ? fetch.bind(typeof window !== 'undefined' ? window : null) : null);
    var base = opts.apiBase || API;
    if (!validRepo(repo)) throw SyncError('置き場の名前は「持ち主/リポジトリ名」の形で入れてね', 'input');
    if (!token) throw SyncError('合鍵が入っていません', 'input');
    function req(method, path, body, what, accept) {
      var init = { method: method, cache: 'no-store', headers: { 'Accept': accept || 'application/vnd.github+json', 'Authorization': 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' } };
      if (body) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
      return Promise.resolve().then(function () { return f(base + path, init); }).catch(function () {
        throw SyncError('GitHub につながりませんでした（ネットを確かめてね）', 'offline');
      }).then(function (res) {
        if (res.status === 204) return null;
        var isRaw = accept === 'application/vnd.github.raw+json';
        return (isRaw && res.ok ? res.text() : res.json().catch(function () { return null; })).then(function (j) {
          if (!res.ok) throw explain(res.status, j, what);
          return j;
        });
      });
    }
    var rp = '/repos/' + repo.split('/').map(encodeURIComponent).join('/');
    return {
      repo: repo,
      getRepo: function () { return req('GET', rp, null, 'repo'); },
      // { exists, sha, text }
      getFile: function (path) {
        return req('GET', rp + '/contents/' + encPath(path), null, 'file').then(function (j) {
          if (!j || j.type !== 'file') throw SyncError(path + ' がファイルではありません', 'shape');
          if (j.encoding === 'base64' && typeof j.content === 'string') return { exists: true, sha: j.sha, text: b64ToUtf8(j.content) };
          return req('GET', rp + '/contents/' + encPath(path), null, 'file', 'application/vnd.github.raw+json').then(function (t) { return { exists: true, sha: j.sha, text: t }; });
        }).catch(function (e) { if (e.code === 'notfound') return { exists: false, sha: null, text: '' }; throw e; });
      },
      putFile: function (path, text, sha, message) {
        var body = { message: message, content: utf8ToB64(text) };
        if (sha) body.sha = sha;
        return req('PUT', rp + '/contents/' + encPath(path), body, 'file').then(function (j) { return { sha: j && j.content && j.content.sha }; });
      },
      // v0.7.0: 3Dファイル用。1MB超では content が空なので、model3d.fetchBinary が Blob API（getBlob）に切りかえる
      getMeta: function (path) { return req('GET', rp + '/contents/' + encPath(path), null, 'file'); },
      getBlob: function (sha) {
        if (!/^[0-9a-f]{40}$/i.test(String(sha))) return Promise.reject(SyncError('ファイルの印（sha）が正しくありません', 'input'));
        return req('GET', rp + '/git/blobs/' + sha, null, 'file');
      },
      putBinary: function (path, bytes, sha, message) {
        var body = { message: message, content: bytesToB64(bytes) };
        if (sha) body.sha = sha;
        return req('PUT', rp + '/contents/' + encPath(path), body, 'file').then(function (j) { return { sha: j && j.content && j.content.sha }; });
      },
      deleteFile: function (path, sha, message) { return req('DELETE', rp + '/contents/' + encPath(path), { message: message, sha: sha }, 'file'); },
      listDir: function (path) {
        return req('GET', rp + '/contents/' + encPath(path), null, 'dir').then(function (j) { return Array.isArray(j) ? j : []; })
          .catch(function (e) { if (e.code === 'notfound') return []; throw e; });
      }
    };
  }

  // 置き場の台帳と合わせて書く。ぶつかったら（sha が変わっていたら）読み直して合わせ直す。黙って上書きはしない。
  // getLocal(): 端末の台帳（emptyData の形）。返り値: { data, sha, wrote, stats, conflicts, tries }
  function syncData(client, getLocal, bases, opts) {
    opts = opts || {};
    var max = opts.maxTries || 4, tries = 0;
    function attempt() {
      tries++;
      return client.getFile(DATA_PATH).then(function (rf) {
        var remote = rf.exists ? parseData(rf.text) : emptyData();
        return Promise.resolve(getLocal()).then(function (local) {
          var m = mergeData(local, remote, bases, opts.now);
          var promiseOk = !rf.exists || same(remote[FAMILY_KEY], familyPromise());
          if (opts.upload === false || (rf.exists && promiseOk && sameContent(m.data, remote))) {
            var unchanged = rf.exists && promiseOk && sameContent(m.data, remote);
            return { data: unchanged ? remote : m.data, sha: rf.sha, wrote: false, needsUpload: !unchanged, stats: m.stats, conflicts: m.conflicts, tries: tries, remoteExisted: rf.exists, remote: remote };
          }
          return client.putFile(DATA_PATH, serialize(m.data), rf.sha, opts.message || '台帳を保存').then(function (w) {
            return { data: m.data, sha: w.sha, wrote: true, needsUpload: false, stats: m.stats, conflicts: m.conflicts, tries: tries, remoteExisted: rf.exists, remote: remote };
          }, function (e) {
            if (e.code === 'conflict' && tries < max) return attempt();
            throw e;
          });
        });
      });
    }
    return attempt();
  }

  return {
    FORMAT: FORMAT, DATA_SCHEMA: DATA_SCHEMA, DATA_PATH: DATA_PATH, INBOX_DIR: INBOX_DIR, DEFAULT_REPO: DEFAULT_REPO,
    utf8ToB64: utf8ToB64, b64ToUtf8: b64ToUtf8, validRepo: validRepo, tokenKind: tokenKind, validId: validId, nameKey: nameKey,
    emptyData: emptyData, normalizeData: normalizeData, parseData: parseData, serialize: serialize,
    mergeNote: mergeNote, mergeData: mergeData, sameContent: sameContent, FAMILY_KEY: FAMILY_KEY, FAMILY_GUIDE_URL: FAMILY_GUIDE_URL, familyPromise: familyPromise, withFamilyPromise: withFamilyPromise,
    parseInboxItem: parseInboxItem, findNoteByName: findNoteByName, jstStamp: jstStamp, inboxFileName: inboxFileName,
    createClient: createClient, syncData: syncData
  };
});
