// 単体テスト v0.6.1: 選んでいる印の座標の文（ピン・まる・しかく）と、版の番号
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const M = require('../../js/model.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const P = { width: 800, height: 800 };

test('ピン（点）: 座標: x 412, y 285（横 52%・縦 36%）', () => {
  assert.strictEqual(M.markCoordText({ shape: 'point', x: 412, y: 285 }, P), '座標: x 412, y 285（横 52%・縦 36%）');
});
test('まる: 中心の x, y と割合、半径 r', () => {
  assert.strictEqual(M.markCoordText({ shape: 'circle', x: 412, y: 285, r: 30 }, P), '座標: 中心 x 412, y 285（横 52%・縦 36%）・半径 r 30');
});
test('しかく: 左上の x, y と割合、幅 w × 高さ h', () => {
  assert.strictEqual(M.markCoordText({ shape: 'rect', x: 100, y: 200, w: 120, h: 80 }, { width: 1000, height: 800 }), '座標: 左上 x 100, y 200（横 10%・縦 25%）・幅 w 120 × 高さ h 80');
});
test('小数は1けたまで。写真の大きさが分からなくても落ちない', () => {
  assert.strictEqual(M.markCoordText({ shape: 'point', x: 412.26, y: 285.04 }, P), '座標: x 412.3, y 285（横 52%・縦 36%）');
  assert.doesNotThrow(() => M.markCoordText({ shape: 'point', x: 1, y: 1 }, {}));
  assert.strictEqual(M.markCoordText(null, P), '');
});
test('座標の文は、入れた文字を含まない（名前やメモは出さない）', () => {
  const t = M.markCoordText({ shape: 'point', x: 1, y: 1, label: '<b>x</b>', memo: 'm' }, P);
  assert.ok(!/<|>|b/.test(t.replace(/座標/, '')));
});
test('拡大の上限: ＋・つまみ広げの両方が、全体表示の16倍以上まで行ける', () => {
  const ed = read('js/editor.js');
  assert.ok(!/S\.fit \* 12/.test(ed), '古い 12倍の上限が残っていない');
  assert.match(ed, /MAX_ZOOM_FIT = 16/);
  assert.strictEqual((ed.match(/Math\.min\(maxScale\(\)/g) || []).length, 2, 'ボタンとつまみ広げの両方');
  assert.match(read('js/app.js'), /ED\.zoomBy\(2\)/);
});
test('ピン（点）の見た目: 太い丸を描かず、細い十字と小さな点。つかむ範囲は今までどおり', () => {
  const d = read('js/draw.js');
  assert.ok(!/ctx\.arc\(m\.x, m\.y, s \* 3\.4/.test(d));
  assert.match(d, /function drawPointMark/);
  assert.match(read('js/editor.js'), /d = Math\.hypot\(sp\.x - c\.x, sp\.y - c\.y\) - 8/);
});
test('版は SW と画面で同じ（v0.7.0 から 0.x.y で見る）', () => {
  const a = /const VERSION = 'v(0\.\d+\.\d+)'/.exec(read('sw.js')), b = /var VERSION = 'v(0\.\d+\.\d+)'/.exec(read('js/profile.js'));
  assert.ok(a && b && a[1] === b[1]);
});
