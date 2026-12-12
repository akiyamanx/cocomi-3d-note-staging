// 単体テスト v0.6.2: 寸法の入力が「写真の下の小さな欄」になったこと／矢印の端をつかむ範囲／既存の寸法の欄がなくなっていないこと
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const html = read('index.html'), app = read('js/app.js'), ed = read('js/editor.js'), draw = read('js/draw.js'), css = read('css/app.css');

test('寸法の欄は、全画面のシート（.sheet）ではなく、編集画面の中の小さな欄', () => {
  assert.ok(!/class="sheet"/.test(html) && !/sheet-body/.test(html));
  const editor = html.slice(html.indexOf('id="screenEditor"'), html.indexOf('</section>', html.indexOf('id="screenEditor"')));
  assert.match(editor, /id="dimSheet" class="dim-panel"/, '編集画面の中にある');
  assert.ok(!/\.sheet\{/.test(css), '古いシートのCSSを残さない');
  assert.match(css, /\.dim-panel\{[^}]*max-height:48vh/);
});
test('長さの欄: inputmode=decimal・「決定」「消す」が同じ行。自動でフォーカスしない', () => {
  assert.match(html, /<input id="dsValue" type="text" inputmode="decimal"/);
  const row = html.slice(html.indexOf('class="dp-row"'), html.indexOf('</div>', html.indexOf('class="dp-row"')));
  assert.ok(/id="dsValue"/.test(row) && /id="dsSave"/.test(row) && /id="dsDelete"/.test(row));
  assert.ok(!/\.focus\(\)[^;]*\/\/ 無視 \*\/ \}\s*\}, 30\)/.test(app) && !/setTimeout\(function \(\) \{ var v = \$\('dsValue'\); v\.focus\(\)/.test(app), '開いた直後に長さの欄へ飛ばない');
});
test('くわしい項目: <details> は閉じて始まり、今までの欄がぜんぶ中にある（schema 4 の寸法の欄を失わない）', () => {
  const m = /<details id="dsMore"([^>]*)>([\s\S]*?)<\/details>/.exec(html);
  assert.ok(m, 'details がある'); assert.ok(!/\bopen\b/.test(m[1]), '最初は閉じている');
  for (const id of ['dsKinds', 'dsSource', 'dsFlex', 'dsReason', 'dsTool', 'dsSpread', 'dsMemo', 'dsReasonWrap', 'dsToolWrap', 'dsSpreadErr']) assert.ok(m[2].includes('id="' + id + '"'), id + ' が details の中にある');
  assert.ok(!m[2].includes('id="dsValue"'), '長さは外（いつも見える）');
  assert.match(m[2], /name="source"/); assert.match(m[2], /name="flex"/);
});
test('保存する欄は今までと同じ（長さ・どこを測った・出どころ・変えてよさ・理由・道具・差・メモ）', () => {
  for (const k of ['d.value', 'd.kind', 'd.source', 'd.flex', 'd.priority', 'd.tool', 'd.reason', 'd.spread', 'd.memo']) assert.ok(app.includes(k + ' ='), k + ' を書く');
  assert.match(app, /d\.priority = d\.flex === 'ask' \? 'ai' : 'must'/);
});
test('何もない所をさわる・別の矢印を描く・閉じるときは、書きかけを残す（失わない）', () => {
  assert.match(app, /onDeselect: function \(\) \{ commitSheet\(\); \}/);
  assert.match(app, /function closeEditor\(\) \{ commitSheet\(\);/);
  assert.match(app, /if \(st\.sheetDim && st\.sheetDim !== d\) applySheet\(st\.sheetDim, true\)/);
});
test('矢印の端のつかむ範囲は広く（28〜30px）、見た目は細い輪（太いぬりつぶしの丸ではない）', () => {
  const m = /var HANDLE_HIT = (\d+)/.exec(ed); assert.ok(m && Number(m[1]) >= 28 && Number(m[1]) <= 32);
  assert.match(ed, /var r = HANDLE_HIT/);
  const dh = draw.slice(draw.indexOf('端の「つかみ」'), draw.indexOf('ctx.restore();', draw.indexOf('端の「つかみ」')));
  assert.ok(!/rgba\(245,158,11,\.35\)/.test(dh), '半透明のぬりつぶしをやめた');
  assert.ok(/s \* 2\.7/.test(dh));
});
test('選びを外す道: 何もない所・短いなぞり・ピンのモード', () => {
  assert.match(ed, /function clearSelection\(\)/);
  assert.match(ed, /else \{ draw\(\); clearSelection\(\); \}/);
  assert.match(ed, /a\.type === 'pan'\) \{\s*if \(!a\.moved && S\.selected\) clearSelection\(\)/);
  assert.match(ed, /else if \(S\.selected\) \{ S\.selected = null; S\.onDeselect\(\); \}/);
});
test('指の位置は、枠の大きさが変わった直後でも内部の座標にそろえる', () => {
  assert.match(ed, /var kx = r\.width > 0 && S\.w \? S\.w \/ r\.width : 1/);
});
test('版は v0.7.0（v0.7.0 で上げた）', () => {
  assert.match(read('sw.js'), /const VERSION = 'v0\.7\.0'/);
  assert.match(read('js/profile.js'), /var VERSION = 'v0\.7\.0'/);
  assert.match(html, /app\.js\?v=0\.7\.0-stg/);
});
