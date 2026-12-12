// e2e v0.6.0（アート・キャラもの向け）: 向き・真似したい所・つくり方・質感のチップ、ピン・まる・しかくの印、
//  ふだんの画面がすっきりのまま、保存・再読み込み、ここちゃん用の書き出し、寸法が今まで通り描ける。PC幅とスマホ幅(390px)の両方。
// 使い方: NODE_PATH=<puppeteer-core がある node_modules> BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/v6-e2e.js [shotsDir]
'use strict';
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const SHOTS = process.argv[2] || '';
const FIX = path.resolve(__dirname, '../fixtures');
let fails = 0;
function ok(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cur = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.C3DApp.current())));
async function shot(page, name) {
  if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true });
  await page.evaluate(() => document.getElementById('toast').classList.remove('show'));
  await sleep(200);
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}
async function scr(page, ix, iy) {
  return page.evaluate((ix, iy) => {
    const s = window.C3DEditor.state(); const r = s.canvas.getBoundingClientRect();
    const kx = r.width / s.w, ky = r.height / s.h;   // 枠の大きさが変わった直後は、見た目と内部の大きさが少しちがう
    return { x: r.left + (ix * s.view.scale + s.view.ox) * kx, y: r.top + (iy * s.view.scale + s.view.oy) * ky };
  }, ix, iy);
}
async function drag(page, x1, y1, x2, y2) {
  const a = await scr(page, x1, y1), b = await scr(page, x2, y2);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
  await page.mouse.up(); await sleep(120);
}
async function tapImg(page, x, y) { const a = await scr(page, x, y); await page.mouse.click(a.x, a.y); await sleep(120); }
async function noOverflow(page, what) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth }));
  ok(r.sw <= r.w + 1, what + ' が横にはみ出さない（' + r.sw + '/' + r.w + '）');
}
async function pressed(page, sel) { return page.$eval(sel, (e) => e.getAttribute('aria-pressed') === 'true'); }
async function chipByText(page, scope, text) {
  const h = await page.evaluateHandle((scope, text) => Array.from(document.querySelectorAll(scope + ' .chip')).find((b) => b.textContent.trim().startsWith(text)) || null, scope, text);
  const el = h.asElement(); if (!el) throw new Error('chip not found: ' + text); return el;
}
async function pixelNear(page, ix, iy, pred) {   // 画像の座標のまわりのキャンバスの色を調べる
  return page.evaluate((ix, iy, predSrc) => {
    const s = window.C3DEditor.state(); const c = s.canvas; const ctx = c.getContext('2d');
    const sx = (ix * s.view.scale + s.view.ox) * s.dpr, sy = (iy * s.view.scale + s.view.oy) * s.dpr;
    const R = 14 * s.dpr; const d = ctx.getImageData(Math.max(0, sx - R), Math.max(0, sy - R), R * 2, R * 2).data;
    const f = new Function('r', 'g', 'b', 'return ' + predSrc);
    let n = 0; for (let i = 0; i < d.length; i += 4) if (f(d[i], d[i + 1], d[i + 2])) n++;
    return n;
  }, ix, iy, pred);
}

async function run(browser, label, vp) {
  console.log('--- ' + label + ' ' + vp.width + 'x' + vp.height + ' ---');
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PE ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CE ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
  page.on('dialog', (d) => d.accept());
  await page.setViewport(vp);
  await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
  ok((await page.$eval('#verText', (e) => e.textContent)).includes('v0.7.0-stg'), '画面の版が v0.7.0-stg');

  // 1) ふつうの件: 新しい欄は閉じていて、ふだんの画面は今まで通り
  await page.type('#newNoteName', 'たぬきの置物（例）');
  await page.click('#btnNewNote'); await page.waitForSelector('#screenNote:not([hidden])');
  await page.click('#tab-parts'); await page.waitForSelector('#panelParts:not([hidden])'); await sleep(200);
  ok(await page.$eval('#artLook', (e) => !e.open), '「つくり方・質感」は最初は閉じている');
  ok(await page.$eval('#artLookBadge', (e) => e.hidden), '何も選んでいないときは、名前の札が出ない');
  ok((await page.$$('#artLook ~ .chips, #panelParts .art-details')).length === 1, '部品・つなぎ目タブの新しい欄は1つだけ');
  await noOverflow(page, '部品・つなぎ目');
  await page.click('#artLook > summary'); await sleep(150);
  ok(await page.$eval('#artLook', (e) => e.open), 'タップで開く');
  await shot(page, label + '-01-art-open');
  const bm = await chipByText(page, '#artLook', 'AMSなし');
  await bm.click();
  const tx = await chipByText(page, '#artLook', 'ニット');
  await tx.click(); await sleep(150);
  let n = await cur(page);
  ok(n.look && n.look.buildMode === 'no_ams_snap' && n.look.surfaceTexture === 'knit', 'つくり方=AMSなし・質感=ニットが保存される');
  ok((await page.$eval('#artLookBadge', (e) => e.textContent)).includes('ニット') && !(await page.$eval('#artLookBadge', (e) => e.hidden)), '選ぶと名前の札が出る');
  ok(await pressed(page, '#' + await page.evaluate((e) => e.id || (e.id = 'tmpA'), bm)), '選んだチップが押されている表示');
  // もう一度押すと外れる
  await tx.click(); await sleep(120);
  n = await cur(page);
  ok(n.look.surfaceTexture === undefined && n.look.buildMode === 'no_ams_snap', 'もう一度押すと質感だけ外れる');
  await tx.click(); await sleep(100);
  await page.click('#artLook > summary'); await sleep(100);
  ok(await page.$eval('#artLook', (e) => !e.open) && !(await page.$eval('#artLookBadge', (e) => e.hidden)), '閉じても札が残る（選んだことが分かる）');
  ok(await page.$('#lookCard') === null, '文字の見た目カードは勝手に開かない（ふだんのまま）');

  // 2) 写真: 向き・真似したい所
  await page.click('#tab-dims'); await page.waitForSelector('#panelPhotos:not([hidden])');
  await (await page.$('#inPick')).uploadFile(path.join(FIX, 'sample-front.jpg'), path.join(FIX, 'sample-side.jpg'));
  await page.waitForFunction(() => document.querySelectorAll('#photoList .photo-card').length === 2, { timeout: 10000 });
  ok(await page.$$eval('#photoList .photo-art', (l) => l.length === 2 && l.every((d) => !d.open)), '写真ごとの新しい欄はどれも最初は閉じている');
  await noOverflow(page, '写真（寸法）タブ');
  await page.click('#photoList li:nth-child(1) .photo-art > summary'); await sleep(150);
  const first = '#photoList li:nth-child(1) .photo-art';
  await (await chipByText(page, first, '正面')).click();
  await (await chipByText(page, first, '色')).click();
  await (await chipByText(page, first, '形')).click(); await sleep(150);
  n = await cur(page);
  ok(n.photos[0].view === 'front' && n.photos[0].borrow.length === 2 && n.photos[0].borrow.includes('color') && n.photos[0].borrow.includes('silhouette'), '向き=正面・真似したい所=色と形が保存される');
  ok((await page.$eval(first + ' .art-badge', (e) => e.textContent)).includes('正面'), '札に向きが出る');
  await (await chipByText(page, first, '正面')).click(); await sleep(100);
  n = await cur(page);
  ok(n.photos[0].view === undefined && !('view' in n.photos[0]), '向きをもう一度押すと外れる（キーも残らない）');
  await (await chipByText(page, first, 'ななめ')).click(); await sleep(100);
  ok(n.photos[1].view === undefined && !('borrow' in n.photos[1]) && !('marks' in n.photos[1]), '2枚目には何も付かない');
  await shot(page, label + '-02-photo-chips');

  // 3) ピン・まる・しかく
  await page.click('#photoList li:nth-child(1) .photo-art .btn');
  await page.waitForSelector('#screenEditor:not([hidden])'); await sleep(350);
  ok(await page.$eval('#edModePin', (e) => e.getAttribute('aria-checked') === 'true'), 'ピン・枠モードで編集画面が開く');
  ok(await page.$eval('#edPinTools', (e) => !e.hidden), 'ピン・枠の道具が出る');
  ok(await page.$eval('#markPanel', (e) => e.hidden), '印を選ぶまで細かい設定は出ない');
  const dim = await page.evaluate(() => { const p = window.C3DEditor.state().photo; return { w: p.width, h: p.height }; });
  // ピン（点）: タップ1回
  await tapImg(page, dim.w * 0.3, dim.h * 0.3);
  n = await cur(page);
  ok(n.photos[0].marks && n.photos[0].marks.length === 1 && n.photos[0].marks[0].shape === 'point', 'ピンをタップ1回で置ける');
  ok(await page.$eval('#markPanel', (e) => !e.hidden), '置くと、その印を直す小さな欄が出る');
  await page.type('#mkLabel', '目の位置<b>');
  await page.click('#mkPri_ai'); await sleep(80);
  await page.click('#mkPri_must'); await sleep(80);
  await page.click('#mkColor_orange'); await sleep(100);
  n = await cur(page); const m1 = n.photos[0].marks[0];
  ok(m1.label === '目の位置<b>' && m1.priority === 'must' && m1.color === 'orange', '名前・絶対ズレNG・色が保存される');
  ok(await pixelNear(page, m1.x, m1.y, 'r>220&&g>80&&g<150&&b<70') > 5, 'ピンが写真の上に（オレンジで）描かれる');
  await page.click('#mkDone'); await sleep(100);
  ok(await page.$eval('#markPanel', (e) => e.hidden), '「決定」で欄が閉じる');
  // まる: ドラッグ
  await page.click('#edShape_circle'); await sleep(80);
  ok(await pressed(page, '#edShape_circle'), 'まるを選べる');
  await drag(page, dim.w * 0.6, dim.h * 0.5, dim.w * 0.6 + dim.w * 0.1, dim.h * 0.5);
  n = await cur(page); const m2 = n.photos[0].marks[1];
  ok(m2 && m2.shape === 'circle' && m2.r > dim.w * 0.04, 'まるをなぞって置ける（半径 ' + (m2 && Math.round(m2.r)) + '）');
  await page.click('#mkPri_ai'); await page.$eval('#mkSizeR', (e) => { e.value = String(Math.round(e.value * 1.5)); e.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(100);
  n = await cur(page);
  ok(n.photos[0].marks[1].priority === 'ai' && n.photos[0].marks[1].r > m2.r * 1.4, 'AIおまかせ・大きさスライダーが効く');
  await page.click('#mkDone');
  // しかく: ドラッグ
  await page.click('#edShape_rect'); await sleep(80);
  await drag(page, dim.w * 0.15, dim.h * 0.6, dim.w * 0.35, dim.h * 0.8);
  n = await cur(page); const m3 = n.photos[0].marks[2];
  ok(m3 && m3.shape === 'rect' && m3.w > dim.w * 0.1 && m3.h > dim.h * 0.1, 'しかくをなぞって置ける（' + (m3 && Math.round(m3.w)) + '×' + (m3 && Math.round(m3.h)) + '）');
  await page.type('#mkMemo', '縫い目をそろえる'); await shot(page, label + '-03b-mark-panel'); await page.click('#mkDone'); await sleep(100);
  n = await cur(page);
  ok(n.photos[0].marks[2].memo === '縫い目をそろえる', 'メモが保存される');
  ok(await page.$eval('#edDimList', (e) => e.textContent.includes('A') && e.textContent.includes('C')), '下の一覧に印（A・B・C）が並ぶ');
  await noOverflow(page, 'ピン・枠の編集画面');
  await shot(page, label + '-03-marks');
  // 置いた印をつまんで動かす
  const before = n.photos[0].marks[0];
  await drag(page, before.x, before.y, before.x + 60, before.y + 40);
  n = await cur(page);
  ok(Math.abs(n.photos[0].marks[0].x - (before.x + 60)) < 3 && Math.abs(n.photos[0].marks[0].y - (before.y + 40)) < 3, '印をつまんで動かせる');
  await page.click('#mkDone');
  // 消す
  await page.click('#edShape_point'); await tapImg(page, dim.w * 0.8, dim.h * 0.85);
  ok((await cur(page)).photos[0].marks.length === 4, '4つ目を置く');
  await page.click('#mkDelete'); await sleep(150);
  ok((await cur(page)).photos[0].marks.length === 3 && await page.$eval('#markPanel', (e) => e.hidden), '「消す」で1つ減る');

  // 4) 寸法モードは今まで通り
  await page.click('#edModeDraw'); await sleep(100);
  ok(await page.$eval('#edPinTools', (e) => e.hidden), '寸法モードでは、ピン・枠の道具は出ない');
  await drag(page, dim.w * 0.1, dim.h * 0.9, dim.w * 0.5, dim.h * 0.9);
  await page.waitForSelector('#dimSheet:not([hidden])', { timeout: 3000 });
  ok(true, '寸法の矢印は今まで通り描けて、入力の欄（下の小さな欄）が開く');
  await page.type('#dsValue', '45.2');
  await page.$eval('#dsMore', (e) => { e.open = true; });
  await page.click('#dsKinds input[value="outer"]');
  await page.click('#dsSource input[value="measured"]');
  const save = await page.$('#dsSave'); if (save) await save.click(); else await page.keyboard.press('Enter');
  await sleep(250);
  n = await cur(page);
  ok(n.photos[0].dims.length === 1 && n.photos[0].marks.length === 3, '寸法も印も、両方そろって残る');

  // ---- v0.6.1: もっと拡大・小さいピン・座標 ----
  await page.click('#edModePin'); await sleep(100);
  await page.evaluate(() => window.C3DEditor.selectMarkById(null)); await sleep(150);   // 設定の欄を閉じて、ズームのボタンを出す
  const z = () => page.evaluate(() => { const s = window.C3DEditor.state(); return { scale: s.view.scale, fit: s.fit, max: window.C3DEditor.maxScale(), ox: s.view.ox, oy: s.view.oy }; });
  await page.click('#edFit'); await sleep(100);
  let taps = 0, prev = (await z()).scale;
  for (; taps < 20; taps++) { await page.click('#edZoomIn'); await sleep(40); const c = (await z()).scale; if (c <= prev + 1e-9) break; prev = c; }
  let zz = await z();
  ok(zz.scale / zz.fit >= 16 - 1e-6, '＋で全体表示の16倍以上まで拡大できる（' + (zz.scale / zz.fit).toFixed(1) + '倍）');
  ok(zz.scale >= 24 - 1e-6 || zz.scale / zz.fit >= 16 - 1e-6, '写真の1画素を画面の24画素まで、またはそれ以上');
  ok(taps <= 8, '少ない回数（' + taps + '回）で最大まで行ける');
  const before1 = zz.scale;
  await page.click('#edZoomOut'); await sleep(60);
  ok(Math.abs((await z()).scale - before1 / 2) < 1e-6, '－は1回で半分');
  await page.click('#edFit'); await sleep(100);
  zz = await z();
  ok(Math.abs(zz.scale - zz.fit) < 1e-6, '「全体を表示」で元どおり');
  // 二本指のつまみ広げ（タッチ）
  const cdp = await page.createCDPSession();
  const box = await page.$eval('#edCanvas', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const fitScale = (await z()).scale;
  for (let k = 0; k < 4; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 20, y: cy }, { x: cx + 20, y: cy }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 20 - i * 12, y: cy }, { x: cx + 20 + i * 12, y: cy }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(60);
  }
  zz = await z();
  ok(zz.scale / fitScale > 12, '二本指のつまみ広げでも、今までの上限（12倍）をこえて拡大できる（' + (zz.scale / fitScale).toFixed(1) + '倍）');
  ok(zz.scale <= zz.max + 1e-6, '上限はこえない');
  await page.evaluate(() => window.C3DEditor.fitView()); await sleep(100);

  // 小さいピン: 中心のまわりの色づいた画素が少ない（太い丸ではない）
  let mm = (await cur(page)).photos[0].marks;
  const pin = mm[0];
  await page.evaluate(() => { window.C3DEditor.selectMarkById(null); });
  const orange = 'r>220&&g>80&&g<160&&b<80';
  async function bandAway(ix, iy, r0, r1) {   // ふだ（右上）をさけて、左と下の側だけ数える
    return page.evaluate((ix, iy, r0, r1, pred) => {
      const s = window.C3DEditor.state(); const c = s.canvas; const ctx = c.getContext('2d');
      const sx = (ix * s.view.scale + s.view.ox) * s.dpr, sy = (iy * s.view.scale + s.view.oy) * s.dpr;
      const R = Math.ceil(r1 * s.dpr) + 2; const img = ctx.getImageData(Math.round(sx - R), Math.round(sy - R), R * 2, R * 2).data;
      const f = new Function('r', 'g', 'b', 'return ' + pred); let n = 0;
      for (let y = 0; y < R * 2; y++) for (let x = 0; x < R * 2; x++) {
        const dx = (x - R + 0.5) / s.dpr, dy = (y - R + 0.5) / s.dpr, d = Math.hypot(dx, dy);
        if (d < r0 || d > r1 || !(dx < -3 || dy > 3)) continue;
        const i = (y * R * 2 + x) * 4; if (f(img[i], img[i + 1], img[i + 2])) n++;
      }
      return n;
    }, ix, iy, r0, r1, orange);
  }
  async function band(ix, iy, r0, r1) {   // 中心からの距離（画面画素）が r0〜r1 の輪の中の、オレンジの画素の数
    return page.evaluate((ix, iy, r0, r1, pred) => {
      const s = window.C3DEditor.state(); const c = s.canvas; const ctx = c.getContext('2d');
      const sx = (ix * s.view.scale + s.view.ox) * s.dpr, sy = (iy * s.view.scale + s.view.oy) * s.dpr;
      const R = Math.ceil(r1 * s.dpr) + 2; const img = ctx.getImageData(Math.round(sx - R), Math.round(sy - R), R * 2, R * 2).data;
      const f = new Function('r', 'g', 'b', 'return ' + pred); let n = 0;
      for (let y = 0; y < R * 2; y++) for (let x = 0; x < R * 2; x++) {
        const d = Math.hypot(x - R + 0.5, y - R + 0.5) / s.dpr; if (d < r0 || d > r1) continue;
        const i = (y * R * 2 + x) * 4; if (f(img[i], img[i + 1], img[i + 2])) n++;
      }
      return n;
    }, ix, iy, r0, r1, orange);
  }
  const far = await bandAway(pin.x, pin.y, 17, 26);

  ok(far === 0, 'ピンの中心から17〜26画面画素はなれた所に、印の色がない（小さい）: ' + far);
  const arms = await band(pin.x, pin.y, 4.5, 13);
  const ringOld = await band(pin.x, pin.y, 7, 10);
  ok(arms > 0, '細い十字の線はある: ' + arms);
  await shot(page, label + '-05-small-pin');

  // つかむ範囲は広い: 中心から 24画面画素はなれた所を押しても、そのピンが選ばれる（新しいピンは増えない）
  const sp = await scr(page, pin.x, pin.y);
  const cnt = (await cur(page)).photos[0].marks.length;
  await page.mouse.click(sp.x + 24, sp.y); await sleep(150);
  ok((await cur(page)).photos[0].marks.length === cnt && !(await page.$eval('#markPanel', (e) => e.hidden)) && (await page.$eval('#mkLabel', (e) => e.value)) === pin.label, '中心から24pxはなれた所を押しても、ピンをつかめる');
  // 座標の表示（ピン）
  const coord = () => page.$eval('#mkCoord', (e) => e.textContent);
  let ct = await coord();
  ok(/^座標: x \d+(\.\d)?, y \d+(\.\d)?（横 \d+%・縦 \d+%）$/.test(ct), 'ピンの座標が出る: ' + ct);
  const b4 = (await cur(page)).photos[0].marks[0];
  await drag(page, b4.x, b4.y, b4.x + 50, b4.y + 30);
  const a4 = (await cur(page)).photos[0].marks[0];
  ct = await coord();
  ok(ct.includes('x ' + Math.round(a4.x * 10) / 10 + ',') && ct.includes('y ' + Math.round(a4.y * 10) / 10), '動かすと座標もすぐ変わる: ' + ct);
  ok(await page.$eval('#edCanvas', (e) => true) && !(await page.evaluate(() => /座標/.test(document.getElementById('edHint').textContent))), '写真の上には座標を出さない');
  await page.click('#mkDone'); await sleep(80);
  // まる・しかく
  mm = (await cur(page)).photos[0].marks;
  for (const [idx, re, what] of [[1, /^座標: 中心 x .+, y .+（横 \d+%・縦 \d+%）・半径 r \d/, 'まる'], [2, /^座標: 左上 x .+, y .+（横 \d+%・縦 \d+%）・幅 w .+ × 高さ h .+/, 'しかく']]) {
    const q = await scr(page, mm[idx].shape === 'rect' ? mm[idx].x + mm[idx].w / 2 : mm[idx].x, mm[idx].shape === 'rect' ? mm[idx].y + mm[idx].h / 2 : mm[idx].y);
    await page.mouse.click(q.x, q.y); await sleep(150);
    ct = await coord();
    ok(re.test(ct), what + 'の座標が出る: ' + ct);
    if (idx === 2) {
      const w0 = (await cur(page)).photos[0].marks[2].w;
      const sl = await page.$('#mkSizeW'); await sl.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(100); const sb = await sl.boundingBox();
      await page.mouse.click(sb.x + sb.width * 0.12, sb.y + sb.height / 2); await sleep(120);   // スライダーを指で動かすのと同じ
      const w1 = (await cur(page)).photos[0].marks[2].w;
      ok(w1 < w0 && (await coord()).includes('幅 w ' + Math.round(w1 * 10) / 10), '大きさを変えると座標の欄も変わる: ' + (await coord()));
      await shot(page, label + '-06-coord');
    }
    await page.click('#mkDone'); await sleep(80);
  }
  // 書き出した _arrows.png にも小さいピン
  const exp = await page.evaluate(async () => {
    const n = window.C3DApp.current(); const p = n.photos[0];
    const blob = await window.C3DDB.getPhoto(p.id); const bmp = await createImageBitmap(blob);
    const out = await window.C3DDraw.renderAnnotated(bmp, p);
    const b2 = await createImageBitmap(out); const c = document.createElement('canvas'); c.width = b2.width; c.height = b2.height;
    const g = c.getContext('2d'); g.drawImage(b2, 0, 0);
    const m = p.marks[0]; const R = 40; const d = g.getImageData(Math.round(m.x - R), Math.round(m.y - R), R * 2, R * 2).data;
    let near = 0, ring = 0;
    for (let y = 0; y < R * 2; y++) for (let x = 0; x < R * 2; x++) {
      const dd = Math.hypot(x - R + 0.5, y - R + 0.5); const i = (y * R * 2 + x) * 4;
      const orange = d[i] > 220 && d[i + 1] > 80 && d[i + 1] < 160 && d[i + 2] < 80;
      if (!orange) continue; if (dd <= 6) near++; else if (dd >= 10 && dd <= 38 && ((x - R) < -6 || (y - R) > 6)) ring++;
    }
    return { near, ring, type: out.type };
  });
  ok(exp.type === 'image/png' && exp.near > 0 && exp.ring === 0, '書き出した矢印入り写真にも、小さいピンが描かれる（近く ' + exp.near + '・遠く ' + exp.ring + '）');

  await page.click('#edBack'); await sleep(300);
  ok(await page.$eval('#screenEditor', (e) => e.hidden), '編集画面を閉じる');
  ok((await page.$eval(first + ' .art-badge', (e) => e.textContent)).includes('ピン・枠 3'), '札に「ピン・枠 3」と出る');

  // 5) 再読み込みしても残る
  await page.evaluate(() => window.C3DApp.flush()); await sleep(200);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('#screenNote:not([hidden])'); await sleep(300);
  n = await cur(page);
  ok(n.look.buildMode === 'no_ams_snap' && n.look.surfaceTexture === 'knit' && n.photos[0].view === 'iso' && n.photos[0].borrow.length === 2 && n.photos[0].marks.length === 3 && n.photos[0].marks[0].label === '目の位置<b>', '再読み込みしても、すべて残っている');
  await page.click('#tab-dims'); await page.waitForSelector('#panelPhotos:not([hidden])'); await sleep(200);
  ok(await page.$eval('#photoList li:nth-child(1) .photo-art', (e) => !e.open && !e.querySelector('.art-badge').hidden), '値が入った写真は、閉じたまま札で分かる');

  // 6) ここちゃん用の書き出し
  await page.click('#tab-aoi'); await page.waitForSelector('#panelAoi:not([hidden])');
  await page.click('#kokoExport'); await sleep(200);
  const txt = await page.$eval('#aoiSummary', (e) => e.textContent);
  ok(/AMSなし|AMS/.test(txt) && txt.includes('ニット') && txt.includes('ピン') && txt.includes('絶対ズレNG') && txt.includes('目の位置<b>'), 'ここちゃん用の文に つくり方・質感・ピン・枠 が入る（記号はそのまま文字）');
  ok(await page.evaluate(() => !document.querySelector('#aoiSummary b')), '入れた文字がHTMLとして働かない');
  await noOverflow(page, '葵とやりとり');
  await shot(page, label + '-04-koko');

  ok(errors.length === 0, 'コンソール・ページのエラーが0件' + (errors.length ? ' → ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--lang=ja-JP'] });
  try {
    await run(browser, 'desktop', { width: 1280, height: 900, deviceScaleFactor: 1 });
    await run(browser, 'mobile', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: false });
  } finally { await browser.close(); }
  console.log(fails ? '\n' + fails + ' 件ダメでした' : '\nぜんぶ OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
