// COCOMI3D設計ノート - 端末内の保存（IndexedDB）。サーバーには送らない。
// notes: ノート本体（JSON） / photos: 写真の元データ（Blob）。DB名はお試し版と本番で別（C3DProfile.dbName）。
'use strict';
(function (root) {
  var DB_VERSION = 2;   // 2（v0.7.0）: 3Dモデルの中身 modelBlobs を足す（今ある notes / photos はそのまま）
  var dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!root.indexedDB) { reject(new Error('この端末では保存（IndexedDB）が使えません')); return; }
      var req = root.indexedDB.open(root.C3DProfile.dbName, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('modelBlobs')) db.createObjectStore('modelBlobs', { keyPath: 'id' });
      };
      req.onsuccess = function () { var db = req.result; db.onversionchange = function () { db.close(); dbp = null; }; resolve(db); };
      req.onerror = function () { reject(req.error || new Error('保存場所を開けませんでした')); };
      req.onblocked = function () { reject(new Error('別の画面がデータを使っています。ほかのタブを閉じてください')); };
    });
    dbp.catch(function () { dbp = null; });
    return dbp;
  }
  function tx(stores, mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(stores, mode);
        var result;
        t.oncomplete = function () { resolve(result); };
        t.onerror = function () { reject(t.error || new Error('保存に失敗しました')); };
        t.onabort = function () { reject(t.error || new Error('保存が中断されました（容量不足かもしれません）')); };
        result = fn(t);
      });
    });
  }
  function reqP(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }

  var DB = {
    listNotes: function () {
      return open().then(function (db) {
        return reqP(db.transaction('notes').objectStore('notes').getAll());
      }).then(function (list) {
        return (list || []).sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
      });
    },
    getNote: function (id) { return open().then(function (db) { return reqP(db.transaction('notes').objectStore('notes').get(id)); }); },
    putNote: function (note) { return tx(['notes'], 'readwrite', function (t) { t.objectStore('notes').put(note); }); },
    deleteNote: function (note) {
      return tx(['notes', 'photos', 'modelBlobs'], 'readwrite', function (t) {
        (note.models3d || []).forEach(function (m) { if (m && (m.localBlobKey || m.id)) t.objectStore('modelBlobs').delete(m.localBlobKey || m.id); });   // v0.7.0
        t.objectStore('notes').delete(note.id);
        (note.photos || []).forEach(function (p) { t.objectStore('photos').delete(p.id); });
        (note.prints || []).forEach(function (pr) { (pr.photos || []).forEach(function (p) { t.objectStore('photos').delete(p.id); }); });   // 試作記録の写真
      });
    },
    putPhoto: function (id, blob) { return tx(['photos'], 'readwrite', function (t) { t.objectStore('photos').put({ id: id, blob: blob }); }); },
    getPhoto: function (id) {
      return open().then(function (db) { return reqP(db.transaction('photos').objectStore('photos').get(id)); })
        .then(function (r) { return r ? r.blob : null; });
    },
    // v0.7.0: 3Dモデルの中身（Blob で保存）
    putModelBlob: function (id, blob, meta) { return tx(['modelBlobs'], 'readwrite', function (t) { t.objectStore('modelBlobs').put({ id: id, blob: blob, format: meta && meta.format || '', size: blob.size, savedAt: new Date().toISOString() }); }); },
    getModelBlob: function (id) {
      return open().then(function (db) { return reqP(db.transaction('modelBlobs').objectStore('modelBlobs').get(id)); })
        .then(function (r) { return r ? r.blob : null; });
    },
    deleteModelBlob: function (id) { return tx(['modelBlobs'], 'readwrite', function (t) { t.objectStore('modelBlobs').delete(id); }); },
    deletePhoto: function (id) { return tx(['photos'], 'readwrite', function (t) { t.objectStore('photos').delete(id); }); }
  };
  root.C3DDB = DB;
})(window);
