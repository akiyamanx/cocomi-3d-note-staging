// COCOMI3D設計ノート - 3Dモデル（.glb / .stl）のデータの形と、GitHub台帳リポとのやりとり（v0.7.0）。画面に依存しない部分だけ（ブラウザと Node の両方）。
// 3Dの中身（バイナリ）は notes/data.json に入れない。端末では IndexedDB の modelBlobs、台帳リポでは models/<noteId>/<ファイル名> に置く。
// note.models3d は「あるときだけ」できる欄（ないノートは [] として扱う。schema 4 のまま後方互換）。
'use strict';
(function (root, factory) {
  var m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DModel3D = m;
})(typeof window !== 'undefined' ? window : this, function () {
  var MAX_BYTES = 20 * 1024 * 1024;          // これより大きい3Dは追加しない
  var SYNC_RECOMMEND = 15 * 1024 * 1024;     // GitHubに送るのはこれ以下がおすすめ
  var MAX_MODELS = 30;
  var FORMATS = [['glb', 'GLB（色・質感つき）'], ['stl', 'STL（形だけ）']];
  var IMAGE_EXT = /\.(png|jpe?g|webp)$/i;

  function plainText(v, max) { return String(v == null || typeof v === 'object' ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\r\n]+/g, ' ').trim().slice(0, max); }
  function validId(v) { return typeof v === 'string' && /^[\w-]{1,80}$/.test(v); }
  function uid() {
    var r = '';
    try { if (typeof crypto !== 'undefined' && crypto.randomUUID) r = crypto.randomUUID().replace(/-/g, '').slice(0, 12); } catch (e) { r = ''; }
    if (!r) r = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    return 'm_' + r;
  }
  function extOf(name) { var m = /\.([A-Za-z0-9]{1,5})$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }
  function formatOf(name) { var e = extOf(name); return e === 'glb' || e === 'stl' ? e : ''; }

  // ---------- 置き場の中の場所（パストラバーサル対策） ----------
  // 「models/」（3D）か「images/」「models/」（画像）の下の相対パスだけ。.. ・先頭の / ・\ ・空の区切り・制御文字はだめ。
  var SEG = /^[^\s\/\\:*?"<>|#%\u0000-\u001f\u007f]{1,120}$/;
  function safeRepoPath(p, kind) {
    if (typeof p !== 'string') return '';
    if (p.length > 300 || p !== p.trim()) return '';
    var segs = p.split('/');
    if (segs.length < 2 || segs.length > 6) return '';
    for (var i = 0; i < segs.length; i++) { var s = segs[i]; if (!SEG.test(s) || s === '.' || s === '..') return ''; }
    if (kind === 'image') { if (!(segs[0] === 'images' || segs[0] === 'models') || !IMAGE_EXT.test(p)) return ''; return p; }
    if (segs[0] !== 'models' || !formatOf(p)) return '';
    return p;
  }
  // 置き場に置くファイル名: 英数字・. _ - だけ。ぶつからないように id を前につける
  function safeFileName(name, id, format) {
    var f = format || formatOf(name) || 'glb';
    var stem = String(name || '').replace(/\.[^.]*$/, '');
    try { stem = stem.normalize('NFKC'); } catch (e) { /* 古い端末 */ }
    stem = stem.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._-]+|[._-]+$/g, '').replace(/_+/g, '_').slice(0, 50);
    var tag = String(id || uid()).replace(/[^A-Za-z0-9]/g, '').slice(-10);
    return tag + '-' + (stem || 'model') + '.' + f;
  }
  function modelRepoPath(noteId, m) { return 'models/' + noteId + '/' + safeFileName(m.fileName, m.id, m.format); }

  // ---------- ファイルの中身を確かめる（拡張子だけを信じない） ----------
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function detectFormat(bytes, fileName) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    var ext = formatOf(fileName);
    if (!ext) return { ok: false, error: '.glb か .stl のファイルを選んでね' };
    if (!b.length) return { ok: false, error: 'ファイルが空です' };
    if (b.length > MAX_BYTES) return { ok: false, error: '大きすぎます（' + formatBytes(b.length) + '）。20MBまでにしてね（Blenderで面を減らすと小さくなります）' };
    if (ext === 'glb') {
      if (b.length < 20 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'glTF') return { ok: false, error: 'GLBの形ではありません（先頭が glTF ではない）。Blenderで「glTF Binary (.glb)」で書き出してね' };
      if (u32(b, 4) !== 2) return { ok: false, error: 'この版のGLBには対応していません（glTF 2.0 だけ）' };
      if (u32(b, 8) > b.length) return { ok: false, error: 'GLBファイルが途中で切れています' };
      return { ok: true, format: 'glb' };
    }
    if (b.length >= 84) {
      var n = u32(b, 80);
      if (84 + n * 50 === b.length && n > 0) return { ok: true, format: 'stl', binary: true, triangles: n };
    }
    var head = '';
    for (var i = 0; i < Math.min(b.length, 1024); i++) head += String.fromCharCode(b[i]);
    if (/^\s*solid\b/i.test(head)) {
      var tail = '';
      for (var j = Math.max(0, b.length - 1024); j < b.length; j++) tail += String.fromCharCode(b[j]);
      if (/facet\s+normal/i.test(head) && /endsolid/i.test(tail)) return { ok: true, format: 'stl', binary: false };
      if (/endsolid/i.test(tail) && b.length < 200) return { ok: false, error: 'STLの中に面がありません' };
    }
    return { ok: false, error: 'STLの形ではありません（中身が読めない・途中で切れている）' };
  }
  function formatBytes(n) {
    n = Number(n) || 0;
    if (n >= 1024 * 1024) return (Math.round(n / 1024 / 1024 * 10) / 10) + 'MB';
    if (n >= 1024) return Math.round(n / 1024) + 'KB';
    return n + 'B';
  }

  // ---------- データの形 ----------
  function newModel(o) {
    o = o || {};
    var id = validId(o.id) ? o.id : uid();
    var m = { id: id, title: plainText(o.title, 80) || plainText(String(o.fileName || '').replace(/\.[^.]*$/, ''), 80) || '3Dモデル',
      format: o.format === 'stl' ? 'stl' : 'glb', fileName: plainText(o.fileName, 120) || ('model.' + (o.format || 'glb')),
      sizeBytes: Math.max(0, Math.floor(Number(o.sizeBytes) || 0)), memo: plainText(o.memo, 300),
      addedBy: plainText(o.addedBy, 40) || 'アキヤ', addedAt: typeof o.addedAt === 'string' && isFinite(Date.parse(o.addedAt)) ? new Date(Date.parse(o.addedAt)).toISOString() : new Date().toISOString() };
    if (o.localBlobKey !== undefined && validId(o.localBlobKey)) m.localBlobKey = o.localBlobKey;
    var rp = safeRepoPath(o.repoPath, 'model');
    if (rp) m.repoPath = rp;
    return m;
  }
  // 外から来た1件を安全な形に。読めないもの（id がない・場所も中身もない）は null
  function normalizeModel(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var fmt = raw.format === 'glb' || raw.format === 'stl' ? raw.format : (formatOf(raw.fileName) || formatOf(raw.repoPath));
    if (!fmt) return null;
    var m = newModel({ id: raw.id, title: raw.title, format: fmt, fileName: raw.fileName || (typeof raw.repoPath === 'string' ? raw.repoPath.split('/').pop() : ''), sizeBytes: raw.sizeBytes, memo: raw.memo,
      addedBy: raw.addedBy, addedAt: raw.addedAt, localBlobKey: raw.localBlobKey, repoPath: raw.repoPath });
    if (!validId(raw.id) && !m.repoPath) return null;
    if (!m.repoPath && !m.localBlobKey) return null;
    return m;
  }
  function normalizeModels(list) {
    var out = [], seen = {};
    (Array.isArray(list) ? list : []).slice(0, MAX_MODELS * 2).forEach(function (raw) {
      if (out.length >= MAX_MODELS) return;
      var m = normalizeModel(raw); if (!m) return;
      while (seen[m.id]) m.id = uid();
      seen[m.id] = 1; out.push(m);
    });
    return out;
  }
  function models(note) { return note && Array.isArray(note.models3d) ? note.models3d : []; }
  // ノートの欄をそろえる（ないときは作らない・空になったら消す）
  function applyToNote(note, raw) {
    var list = normalizeModels(raw);
    if (list.length) note.models3d = list; else delete note.models3d;
    return note;
  }
  // お届けから足す: 同じ場所（repoPath）や同じ id は二重に入れない
  function mergeModels(cur, add) {
    var out = normalizeModels(cur), ids = {}, paths = {};
    out.forEach(function (m) { ids[m.id] = 1; if (m.repoPath) paths[m.repoPath] = 1; });
    normalizeModels(add).forEach(function (m) {
      if (out.length >= MAX_MODELS || ids[m.id] || (m.repoPath && paths[m.repoPath])) return;
      ids[m.id] = 1; if (m.repoPath) paths[m.repoPath] = 1; out.push(m);
    });
    return out;
  }
  function blobKey(m) { return (m && (m.localBlobKey || m.id)) || ''; }
  function syncState(m) {
    if (m.repoPath) return { key: 'saved', text: '☁️ GitHubに保存ずみ' };
    if (m.sizeBytes > MAX_BYTES) return { key: 'big', text: '大きすぎてGitHubには送れません（この端末だけ）' };
    return { key: 'local', text: '📱 この端末だけ（次の「GitHubに保存」で送ります）' };
  }

  // ---------- 大きさ（寸法）の文 ----------
  function r1(v) { return Math.round(v * 10) / 10; }
  function mmText(w, d, h) { return '幅 ' + r1(w) + ' × 奥行 ' + r1(d) + ' × 高さ ' + r1(h) + ' mm'; }
  // size: {x: 幅, y: 高さ, z: 奥行}（表示用の向き）
  function sizeText(size, format) {
    var x = Math.abs(Number(size && size.x) || 0), y = Math.abs(Number(size && size.y) || 0), z = Math.abs(Number(size && size.z) || 0);
    var mx = Math.max(x, y, z), res = { main: '', note: '', mm: null };
    if (format === 'stl') {
      res.mm = { w: r1(x), d: r1(z), h: r1(y) };
      res.main = mmText(x, z, y);
      res.note = 'STLには単位がありません。ふつうは 1 = 1mm（Bambu Studio と同じ）として表示しています。';
      if (mx > 0 && mx < 1) res.note += ' とても小さいので m（メートル）で作られているかも: 1000倍すると ' + mmText(x * 1000, z * 1000, y * 1000) + '。';
    } else {
      res.mm = { w: r1(x * 1000), d: r1(z * 1000), h: r1(y * 1000) };
      res.main = '約 ' + mmText(x * 1000, z * 1000, y * 1000);
      res.note = 'GLB（glTF）は 1 = 1m の決まりなので、mm に直して表示しています（Blender の数字×1000）。';
      if (mx > 10) res.note += ' とても大きいので、1 = 1mm で作られているかも: その場合は ' + mmText(x, z, y) + '。';
    }
    return res;
  }

  // ---------- base64 ⇔ バイト ----------
  var isNode = typeof Buffer !== 'undefined' && typeof window === 'undefined';
  function bytesToB64(bytes) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (isNode) return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('base64');
    var bin = '', CH = 0x8000;
    for (var i = 0; i < b.length; i += CH) bin += String.fromCharCode.apply(null, b.subarray(i, i + CH));
    return btoa(bin);
  }
  function b64ToBytes(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    if (isNode) return new Uint8Array(Buffer.from(clean, 'base64'));
    var bin = atob(clean), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  function imageMime(b) {
    if (!b || b.length < 12) return '';
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
    if (String.fromCharCode(b[0], b[1], b[2], b[3]) === 'RIFF' && String.fromCharCode(b[8], b[9], b[10], b[11]) === 'WEBP') return 'image/webp';
    return '';
  }

  // ---------- GitHub: 3Dファイルを読む・書く（client は ghsync.createClient のもの） ----------
  // 1MB を超えるファイルは Contents API の content が空（encoding: none）で返るので、Git Blob API（sha）で取り直す。
  function fetchBinary(client, path, kind) {
    var p = safeRepoPath(path, kind || 'model');
    if (!p) return Promise.reject(new Error('置き場の場所が正しくありません（models/ の下だけ読めます）'));
    return client.getMeta(p).then(function (j) {
      if (!j || j.type !== 'file') throw new Error(p + ' がファイルではありません');
      if (j.size > MAX_BYTES + 1024) throw new Error('大きすぎます（' + formatBytes(j.size) + '）');
      if (j.encoding === 'base64' && typeof j.content === 'string' && j.content.length) return { bytes: b64ToBytes(j.content), sha: j.sha, via: 'contents' };
      if (!j.sha) throw new Error('ファイルの中身を取れませんでした');
      return client.getBlob(j.sha).then(function (bl) {
        if (!bl || bl.encoding !== 'base64' || typeof bl.content !== 'string') throw new Error('ファイルの中身を取れませんでした');
        return { bytes: b64ToBytes(bl.content), sha: j.sha, via: 'blob' };
      });
    }).then(function (r) {
      if (kind !== 'image') { var d = detectFormat(r.bytes, p); if (!d.ok) throw new Error('置き場の3Dファイルが読めません: ' + d.error); }
      else if (!imageMime(r.bytes)) throw new Error('置き場の画像が読めません（PNG・JPEG・WebP だけ）');
      return r;
    });
  }
  // git の blob sha（同じ中身かどうかを確かめる）
  function gitBlobSha(bytes) {
    var subtle = typeof crypto !== 'undefined' && crypto.subtle ? crypto.subtle : (isNode ? require('crypto').webcrypto.subtle : null);
    if (!subtle) return Promise.resolve('');
    var head = new TextEncoder().encode('blob ' + bytes.length + '\u0000');
    var all = new Uint8Array(head.length + bytes.length); all.set(head, 0); all.set(bytes, head.length);
    return subtle.digest('SHA-1', all).then(function (h) { return Array.prototype.map.call(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
  }
  // まだ置き場にない3Dを送る。成功した分だけ repoPath を返す（失敗したものには書かない）。
  // notes: 端末の台帳 / getBytes(key) → Uint8Array|null。返り値 { changed: [{noteId, modelId, repoPath}], errors: [文], skipped: n }
  function uploadPending(client, notes, getBytes, opts) {
    opts = opts || {};
    var changed = [], errors = [], skipped = 0, seq = Promise.resolve();
    (notes || []).forEach(function (n) {
      if (!n || !validId(n.id)) return;
      models(n).forEach(function (m) {
        if (m.repoPath || !validId(m.id)) return;
        seq = seq.then(function () { return getBytes(blobKey(m)); }).then(function (bytes) {
          if (!bytes) { skipped++; return; }
          if (bytes.length > MAX_BYTES) { skipped++; errors.push('「' + m.title + '」は大きすぎるので送りませんでした'); return; }
          var path = modelRepoPath(n.id, m);
          var msg = '3Dモデルを追加: ' + path + (opts.app ? '（' + opts.app + '）' : '');
          return client.putBinary(path, bytes, null, msg).then(function () { changed.push({ noteId: n.id, modelId: m.id, repoPath: path }); }, function (e) {
            if (e && e.code !== 'conflict') throw e;
            // 前に送ったのに記録だけ残らなかった、などで同じ名前がある: 中身が同じなら、それを使う（上書きはしない）
            return Promise.all([client.getMeta(path), gitBlobSha(bytes)]).then(function (r) {
              if (r[0] && r[1] && r[0].sha === r[1]) { changed.push({ noteId: n.id, modelId: m.id, repoPath: path }); return; }
              throw new Error('同じ名前のちがうファイルが置き場にあります');
            });
          });
        }).catch(function (e) { errors.push('「' + m.title + '」をGitHubに送れませんでした（' + (e && e.message || e) + '）。この端末には残っています'); });
      });
    });
    return seq.then(function () { return { changed: changed, errors: errors, skipped: skipped }; });
  }

  // ---------- v0.7.1: 写真の画像本体を置き場（images/<noteId>/<photoId>.<jpg|png|webp>）に置く ----------
  var PHOTO_MAX_BYTES = 5 * 1024 * 1024;   // 1枚これより大きい写真は送らない（アプリが縮小するので、ふつうは0.3MB前後）
  var PHOTO_BATCH = 40;                    // 1回の保存で送る枚数の上限（のこりは次の保存で）
  var EXT_OF = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  // ノートの写真ぜんぶ（設計の元の写真 + 試作の記録の写真）。中身そのものを返す（repoPath を書くため）
  function notePhotos(note) {
    var out = [];
    if (!note) return out;
    (Array.isArray(note.photos) ? note.photos : []).forEach(function (p) { if (p && typeof p === 'object') out.push(p); });
    (Array.isArray(note.prints) ? note.prints : []).forEach(function (pr) { (pr && Array.isArray(pr.photos) ? pr.photos : []).forEach(function (p) { if (p && typeof p === 'object') out.push(p); }); });
    return out;
  }
  function photoRepoPath(noteId, photoId, mime) {
    var ext = EXT_OF[mime] || (/^(jpg|png|webp)$/.test(mime) ? mime : '');
    if (!validId(noteId) || !validId(photoId) || !ext) return '';
    return safeRepoPath('images/' + noteId + '/' + photoId + '.' + ext, 'image');
  }
  // 送る必要がある写真: 場所（repoPath）がまだなくて、id が正しいもの
  function photosToUpload(note) { return notePhotos(note).filter(function (p) { return validId(p.id) && !p.repoPath; }); }
  // 同じ名前がすでにあるとき: 中身が同じならそれを使う。ちがうなら上書きしない
  function putOrReuse(client, path, bytes, msg) {
    return client.putBinary(path, bytes, null, msg).then(function () { return true; }, function (e) {
      if (e && e.code !== 'conflict') throw e;
      return Promise.all([client.getMeta(path), gitBlobSha(bytes)]).then(function (r) {
        if (r[0] && r[1] && r[0].sha === r[1]) return true;
        throw new Error('同じ名前のちがうファイルが置き場にあります');
      });
    });
  }
  // notes の写真のうち、置き場にまだない分を送る。送れた分だけ { noteId, photoId, repoPath } を返す（ノートは書きかえない）。
  // getBytes(photoId) → Uint8Array | null（この端末に画像がなければ null）
  function uploadPendingPhotos(client, notes, getBytes, opts) {
    opts = opts || {};
    var max = opts.max || PHOTO_BATCH, todo = [];
    (notes || []).forEach(function (n) { if (n && validId(n.id)) photosToUpload(n).forEach(function (p) { todo.push({ n: n, p: p }); }); });
    var res = { changed: [], errors: [], skipped: 0, remaining: Math.max(0, todo.length - max), tooBig: 0 }, seq = Promise.resolve(), stop = false;
    todo.slice(0, max).forEach(function (t, i) {
      seq = seq.then(function () {
        if (stop) { res.remaining++; return; }
        return getBytes(t.p.id).then(function (bytes) {
          if (!bytes || !bytes.length) { res.skipped++; return; }
          if (bytes.length > PHOTO_MAX_BYTES) { res.tooBig++; return; }
          var mime = imageMime(bytes), path = photoRepoPath(t.n.id, t.p.id, mime);
          if (!path) { res.errors.push('写真 ' + (i + 1) + ' 枚目は PNG・JPEG・WebP ではないので送りませんでした'); return; }
          return putOrReuse(client, path, bytes, '写真を追加: ' + path + (opts.app ? '（' + opts.app + '）' : '')).then(function () { res.changed.push({ noteId: t.n.id, photoId: t.p.id, repoPath: path }); });
        }).catch(function (e) {
          var code = e && e.code;
          if (code === 'auth' || code === 'perm' || code === 'offline' || code === 'rate' || code === 'server') { stop = true; res.remaining++; res.errors.push('写真をGitHubに送れませんでした（' + (e && e.message || e) + '）。写真はこの端末に残っています'); return; }
          res.errors.push('写真を1枚GitHubに送れませんでした（' + (e && e.message || e) + '）。この端末には残っています');
        });
      });
    });
    return seq.then(function () {
      if (res.tooBig) res.errors.push('大きすぎる写真が ' + res.tooBig + '枚あります（1枚 ' + formatBytes(PHOTO_MAX_BYTES) + 'まで）。GitHubには送らず、この端末にだけ残します');
      return res;
    });
  }

  // ---------- お試しのサイコロ（ノートには入れない。ビューアーを試すだけ） ----------
  // 角の丸い 20mm の立方体に、1〜6 の目（くぼみ）をつけた binary STL を作る
  function sampleDiceStl(N) {
    N = N || 40;
    var h = 10, r = 2.2, R = 1.7, depth = 0.9;
    var faces = [
      { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], val: 3 }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], val: 4 },
      { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0], val: 1 }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], val: 6 },
      { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], val: 2 }, { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], val: 5 }
    ];
    var P = 4.6, PIPS = { 1: [[0, 0]], 2: [[-P, -P], [P, P]], 3: [[-P, -P], [0, 0], [P, P]], 4: [[-P, -P], [P, -P], [-P, P], [P, P]],
      5: [[-P, -P], [P, -P], [0, 0], [-P, P], [P, P]], 6: [[-P, -P], [P, -P], [-P, 0], [P, 0], [-P, P], [P, P]] };
    function pt(f, a, b) {
      var p = [f.n[0] * h + f.u[0] * a + f.v[0] * b, f.n[1] * h + f.u[1] * a + f.v[1] * b, f.n[2] * h + f.u[2] * a + f.v[2] * b];
      var c = p.map(function (x) { return Math.max(-(h - r), Math.min(h - r, x)); });
      var d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], L = Math.hypot(d[0], d[1], d[2]) || 1;
      var q = [c[0] + d[0] / L * r, c[1] + d[1] / L * r, c[2] + d[2] / L * r];
      var dent = 0;
      PIPS[f.val].forEach(function (pp) { var dd = Math.hypot(a - pp[0], b - pp[1]); if (dd < R) dent = Math.max(dent, depth * Math.sqrt(1 - (dd / R) * (dd / R))); });
      return [q[0] - f.n[0] * dent, q[1] - f.n[1] * dent, q[2] - f.n[2] * dent];
    }
    var tris = [];
    faces.forEach(function (f) {
      var g = [];
      for (var i = 0; i <= N; i++) { g.push([]); for (var j = 0; j <= N; j++) g[i].push(pt(f, -h + 2 * h * i / N, -h + 2 * h * j / N)); }
      for (var i2 = 0; i2 < N; i2++) for (var j2 = 0; j2 < N; j2++) {
        tris.push([g[i2][j2], g[i2 + 1][j2], g[i2 + 1][j2 + 1]]);
        tris.push([g[i2][j2], g[i2 + 1][j2 + 1], g[i2][j2 + 1]]);
      }
    });
    var buf = new ArrayBuffer(84 + tris.length * 50), dv = new DataView(buf), o = 84;
    var hdr = 'COCOMI3D sample dice 20mm';
    for (var k = 0; k < hdr.length; k++) dv.setUint8(k, hdr.charCodeAt(k));
    dv.setUint32(80, tris.length, true);
    tris.forEach(function (t) {
      var a = t[0], b = t[1], c = t[2];
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz) || 1;
      [nx / L, ny / L, nz / L].concat(a, b, c).forEach(function (v) { dv.setFloat32(o, v, true); o += 4; });
      o += 2;
    });
    return new Uint8Array(buf);
  }

  return {
    MAX_BYTES: MAX_BYTES, SYNC_RECOMMEND: SYNC_RECOMMEND, MAX_MODELS: MAX_MODELS, FORMATS: FORMATS,
    uid: uid, extOf: extOf, formatOf: formatOf, safeRepoPath: safeRepoPath, safeFileName: safeFileName, modelRepoPath: modelRepoPath,
    detectFormat: detectFormat, formatBytes: formatBytes, imageMime: imageMime,
    newModel: newModel, normalizeModel: normalizeModel, normalizeModels: normalizeModels, models: models, applyToNote: applyToNote, mergeModels: mergeModels,
    blobKey: blobKey, syncState: syncState, sizeText: sizeText, bytesToB64: bytesToB64, b64ToBytes: b64ToBytes,
    PHOTO_MAX_BYTES: PHOTO_MAX_BYTES, PHOTO_BATCH: PHOTO_BATCH, notePhotos: notePhotos, photoRepoPath: photoRepoPath, photosToUpload: photosToUpload, uploadPendingPhotos: uploadPendingPhotos,
    fetchBinary: fetchBinary, gitBlobSha: gitBlobSha, uploadPending: uploadPending, sampleDiceStl: sampleDiceStl
  };
});
