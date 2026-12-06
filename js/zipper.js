// COCOMI3D設計ノート - 仕様書ZIPの組み立て。JSZip は vendor/ に同梱（外部CDNは使わない）。
// files: { [photoId]: { original: Blob|Uint8Array, annotated: Blob|Uint8Array } }
'use strict';
(function (root, factory) {
  var m = factory(root.C3DSpec || (typeof require === 'function' ? require('./spec.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DZipper = m;
})(typeof window !== 'undefined' ? window : this, function (S) {
  function buildSpecZip(JSZip, note, files, opts) {
    opts = opts || {};
    // printNo を渡すと「第N号までの記録」だけを入れたZIPにする（元のノートは変えない）。号ごとに保管しやすくするため。
    var srcNote = opts.printNo ? S.noteUpTo(note, opts.printNo) : note;
    var out = S.build(srcNote, opts);
    var zip = new JSZip();
    // ZIPの時刻は「その土地の時刻」で入れる決まりなので、端末の時差を足しておく
    var now = opts.now ? new Date(opts.now) : new Date();
    var date = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    zip.file('spec.md', out.md, { date: date });
    zip.file('spec.json', JSON.stringify(out.json, null, 2) + '\n', { date: date });
    out.files.forEach(function (f) {
      var src = files && files[f.photo.id];
      if (!src) return;
      if (src.original) zip.file(f.file, src.original, { binary: true, date: date });
      if (src.annotated) zip.file(f.annotated, src.annotated, { binary: true, date: date });
    });
    // 試作記録の写真（prints/01go_photo01.jpg の形）
    (out.trialFiles || []).forEach(function (f) {
      var src = files && files[f.photo.id];
      if (src && src.original) zip.file(f.file, src.original, { binary: true, date: date });
    });
    return { zip: zip, spec: out, name: S.zipName(srcNote, opts.now, opts.printNo || null) };
  }
  return { buildSpecZip: buildSpecZip };
});
