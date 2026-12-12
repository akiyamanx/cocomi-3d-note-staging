// 単体テスト v0.4.1: オープニング（はじめの画面・音・控え・版）。映像の見た目は変えていないこと、外部通信・音声ファイルなし。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('オープニング一式がある。外部のURLも音声ファイルも使わない', () => {
  for (const f of ['opening.js', 'opening-scene.js', 'opening-audio.js', 'opening.css']) {
    assert.ok(fs.existsSync(path.join(root, f)), f);
    const t = read(f);
    assert.doesNotMatch(t.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, ''), /https?:\/\//); // SVG の名前空間の文字は通信ではない
    assert.doesNotMatch(t, /\.(mp3|wav|ogg|m4a|aac)(['"]|$)/);
  }
  assert.match(read('opening-scene.js'), /getContext\s*\(\s*'2d'\s*\)/);
  assert.match(read('opening-scene.js'), /var DUR = 18\.5/);
});

test('映像の描画（opening-scene.js）は、取り込んだときの中身を変えていない', () => {
  const t = read('opening-scene.js');
  assert.match(t, /act1: idle \+ hop/);
  assert.match(t, /act3: dive into the core/);
  assert.match(t, /spaced\('COCOMI CORE'/);
});

test('はじめの画面の文言・音の記憶・スキップ。音はタップの中で作る', () => {
  const js = read('opening.js');
  assert.match(js, /タップしてはじめる/);
  assert.match(js, /音なしではじめる/);
  assert.match(js, /スキップ/);
  assert.match(js, /prefers-reduced-motion/);
  assert.match(js, /getSound|setSound/);
  assert.match(js, /CocomiOpeningAudio\.create/);
  assert.match(js, /function play\(/);
  const aud = read('opening-audio.js');
  assert.match(aud, /new \(window\.AudioContext\|\|window\.webkitAudioContext\)|new C\(\)/);
  assert.match(aud, /\.resume\(/);
  assert.match(aud, /renderOffline/);
  assert.match(aud, /createDynamicsCompressor/);
});

test('index.html: scene → audio → opening の順。?noopening=1 で飛ばせる', () => {
  const html = read('index.html');
  const a = html.indexOf('opening-scene.js'), b = html.indexOf('opening-audio.js'), c = html.indexOf('opening.js');
  assert.ok(a > 0 && a < b && b < c);
  assert.match(html, /btnOpSound/);
  assert.match(read('js/boot.js'), /noopening=1/);
  assert.match(read('js/boot.js'), /c3d\.opening\.sound/);
});

test('SW の控えにオープニング一式があり、キャッシュ名は v0.7.0（版を上げた）', () => {
  const sw = read('sw.js');
  for (const f of ['./opening.css', './opening.js', './opening-scene.js', './opening-audio.js']) {
    assert.ok(sw.includes("'" + f + "'"), f);
  }
  assert.match(sw, /const VERSION = 'v0.7.0'/);
  assert.match(read('js/profile.js'), /var VERSION = 'v0.7.0'/);
});
