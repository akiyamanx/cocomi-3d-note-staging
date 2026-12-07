// COCOMI3D設計ノート - 起動時の処理（お試し帯とオープニング）。body の先頭で読み込む。
// v0.4.1: オープニングは「はじめの画面」→タップで音つき再生。音あり/なしは c3d.opening.sound(_stg) に覚える。
'use strict';
(function () {
  var P = window.C3DProfile;
  if (P && P.staging) {
    document.documentElement.classList.add('is-staging');
    var bar = document.createElement('div');
    bar.id = 'stagingBanner';
    bar.setAttribute('role', 'note');
    bar.textContent = 'お試し版です（本番とは別のデータ）';
    document.body.insertBefore(bar, document.body.firstChild);
    document.title = P.appName;
  }
  function reveal() { document.body.classList.remove('opening-play'); }
  try {
    if (window.CocomiOpening && !/[?&]noopening=1/.test(location.search)) {
      document.body.classList.add('opening-play');
      var ctl = window.CocomiOpening.start({ onEnd: reveal, soundKey: 'c3d.opening.sound' + (P && P.staging ? '_stg' : '') });
      if (!ctl) reveal();
    }
  } catch (e) { reveal(); }
})();
