// COCOMI3D設計ノート - アプリの設定（お試し版か本番かをURLのパスで決める）
// お試し版(/cocomi-3d-note-staging/)と本番(/cocomi-3d-note/)は同じオリジンなので、DB名・キャッシュ名を分ける。
'use strict';
(function (root) {
  var path = (root.location && root.location.pathname) || '';
  var staging = /^\/cocomi-3d-note-staging(\/|$)/.test(path);
  var VERSION = 'v0.6.2';
  root.C3DProfile = Object.freeze({
    staging: staging,
    version: VERSION + (staging ? '-stg' : ''),
    dbName: staging ? 'Cocomi3DNoteDB_stg' : 'Cocomi3DNoteDB',
    appName: staging ? 'COCOMI3D設計ノート（お試し）' : 'COCOMI3D設計ノート',
    shortName: staging ? '3D(お試し)' : 'COCOMI3D'
  });
})(typeof window !== 'undefined' ? window : this);
