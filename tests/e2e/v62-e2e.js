// e2e v0.6.2: 矢印の端をつまんで直せる／寸法の入力は写真の下の小さな欄（全画面のシートではない）。PC幅とスマホ幅(390px)。
// 使い方: NODE_PATH=<puppeteer-core がある node_modules> BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/v62-e2e.js [shotsDir]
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
  await sleep(200); await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}
async function scr(page, ix, iy) {
  return page.evaluate((ix, iy) => {
    const s = window.C3DEditor.state(); const r = s.canvas.getBoundingClientRect();
    const kx = r.width / s.w, ky = r.height / s.h;
    return { x: r.left + (ix * s.view.scale + s.view.ox) * kx, y: r.top + (iy * s.view.scale + s.view.oy) * ky };
  }, ix, iy);
}
async function dragScr(page, a, b) {
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
  await page.mouse.up(); await sleep(150);
}
async function dragImg(page, x1, y1, x2, y2) { await dragScr(page, await scr(page, x1, y1), await scr(page, x2, y2)); }
async function noOverflow(page, what) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth }));
  ok(r.sw <= r.w + 1, what + ' が横にはみ出さない（' + r.sw + '/' + r.w + '）');
}
// 画面の上で、琥珀色（選んでいる印）の画素が点のまわりにいくつあるか
async function amberAround(page, ix, iy) {
  return page.evaluate((ix, iy) => {
    const s = window.C3DEditor.state(); const ctx = s.canvas.getContext('2d');
    const sx = (ix * s.view.scale + s.view.ox) * s.dpr, sy = (iy * s.view.scale + s.view.oy) * s.dpr;
    const R = Math.ceil(14 * s.dpr); const d = ctx.getImageData(Math.max(0, Math.round(sx - R)), Math.max(0, Math.round(sy - R)), R * 2, R * 2).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 225 && d[i + 1] > 135 && d[i + 1] < 185 && d[i + 2] < 60) n++;
    return n;
  }, ix, iy);
}
const dims = async (page) => (await cur(page)).photos[0].dims;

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
  await page.type('#newNoteName', '矢印のテスト（例）'); await page.click('#btnNewNote');
  await page.waitForSelector('#screenNote:not([hidden])');
  await page.click('#tab-dims'); await page.waitForSelector('#panelPhotos:not([hidden])');
  await (await page.$('#inPick')).uploadFile(path.join(FIX, 'sample-front.jpg'));
  await page.waitForFunction(() => document.querySelectorAll('#photoList .photo-card').length === 1, { timeout: 10000 });
  await page.click('#photoList li:nth-child(1) .btn.primary');
  await page.waitForSelector('#screenEditor:not([hidden])'); await sleep(350);
  const W = await page.evaluate(() => window.C3DEditor.state().photo.width), H = await page.evaluate(() => window.C3DEditor.state().photo.height);
  const vh = vp.height;
  const canvasH0 = await page.$eval('#edCanvas', (e) => e.getBoundingClientRect().height);

  // 1) 描くと、写真は見えたまま、下に小さな欄が出る
  await dragImg(page, W * 0.2, H * 0.3, W * 0.5, H * 0.45);   // ななめ（まっすぐにそろわない）
  await page.waitForSelector('#dimSheet:not([hidden])', { timeout: 3000 }); await sleep(250);
  let d = (await dims(page))[0];
  ok(!!d, '矢印ができた');
  const panel = await page.$eval('#dimSheet', (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return { top: r.top, h: r.height, pos: c.position }; });
  const cv = await page.$eval('#edCanvas', (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; });
  ok(panel.pos !== 'fixed' && panel.pos !== 'absolute', '全画面のシートではなく、並んでいる小さな欄（position: ' + panel.pos + '）');
  ok(cv.h >= 200 && cv.bottom <= panel.top + 1, '写真（キャンバス）が欄の上に見えている（高さ ' + Math.round(cv.h) + 'px）');
  ok(panel.h <= vh * 0.5, '欄は画面の半分以下（' + Math.round(panel.h) + '/' + vh + '）');
  ok(await page.$eval('#screenEditor', (e) => e.classList.contains('dm-open')), '選んでいる間は、ズーム・一覧・ヒントをたたむ');
  ok(await page.$eval('#edDimList', (e) => getComputedStyle(e).display === 'none') && await page.$eval('.zoom', (e) => getComputedStyle(e).display === 'none'), 'ズーム・一覧が隠れている');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.id !== 'dsValue'), '長さの欄に勝手に入らない（先に矢印を確かめられる）');
  ok(!(await page.$eval('#dsMore', (e) => e.open)), 'くわしい項目は閉じている');
  ok((await page.$eval('#dsTitle', (e) => e.textContent)).includes('いま選んでいる') && (await page.$eval('#dsTitle', (e) => e.textContent)).includes('①'), '見出し: ' + await page.$eval('#dsTitle', (e) => e.textContent));
  ok(await page.$eval('#dsValue', (e) => e.getAttribute('inputmode') === 'decimal'), '長さの欄は数字キー（inputmode=decimal）');
  ok(await page.$eval('#dsSave', (e) => e.textContent.trim() === '決定') && await page.$eval('#dsDelete', (e) => e.textContent.includes('消す')), '「決定」と「消す」が同じ行にある');
  ok(await page.evaluate(() => window.C3DEditor.state().selected === window.C3DApp.current().photos[0].dims[0].id), '描いた矢印は選ばれたまま');
  ok(await amberAround(page, d.x1, d.y1) >= 3 && await amberAround(page, d.x2, d.y2) >= 3, '両はしに、つかむ輪が見える');
  await shot(page, label + '-01-drawn');
  await noOverflow(page, '矢印を選んだ画面');

  // 2) はしをつまんで動かす（つかめる範囲は見た目より広い）
  const before = JSON.parse(JSON.stringify(d));
  const e2 = await scr(page, d.x2, d.y2);
  await dragScr(page, { x: e2.x + 18, y: e2.y + 14 }, await scr(page, W * 0.6, H * 0.7));   // 中心から約23px はなれた所からつかむ
  d = (await dims(page))[0];
  ok(Math.abs(d.x2 - before.x2) > 10 && d.x1 === before.x1 && d.y1 === before.y1, '終わりのはしを動かせる（はじまりは動かない）: (' + Math.round(before.x2) + ',' + Math.round(before.y2) + ')→(' + Math.round(d.x2) + ',' + Math.round(d.y2) + ')');
  ok(await page.$eval('#dimSheet', (e) => !e.hidden), '動かしても欄は開いたまま');
  const mid = JSON.parse(JSON.stringify(d));
  const s1 = await scr(page, d.x1, d.y1);
  await dragScr(page, { x: s1.x - 16, y: s1.y - 16 }, await scr(page, W * 0.1, H * 0.15));
  d = (await dims(page))[0];
  ok(Math.abs(d.x1 - mid.x1) > 10 && d.x2 === mid.x2 && d.y2 === mid.y2, 'はじまりのはしも動かせる');
  ok((await dims(page)).length === 1, '動かしても矢印は増えない');
  // 画像の外へ引っぱっても、写真の中にとどまる
  const e3 = await scr(page, d.x2, d.y2); const cb = await page.$eval('#edCanvas', (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top }; });
  await dragScr(page, e3, { x: cb.l + 2, y: cb.t + 2 });
  d = (await dims(page))[0];
  ok(d.x2 >= 0 && d.y2 >= 0 && d.x2 <= W && d.y2 <= H, '写真の外へは出ない（' + Math.round(d.x2) + ',' + Math.round(d.y2) + '）');
  await dragImg(page, d.x2, d.y2, W * 0.55, H * 0.55); d = (await dims(page))[0];

  // 3) 長さを入れる・くわしい項目を開く・決定
  await page.click('#dsValue'); await page.type('#dsValue', '47.5');
  await page.click('#dsMore > summary'); await sleep(120);
  ok(await page.$eval('#dsMore', (e) => e.open) && await page.$eval('#dsKinds', (e) => e.offsetHeight > 0), 'くわしい項目を開ける');
  await shot(page, label + '-02-details');
  await page.click('#dsKinds input[value="inner"]'); await page.click('#dsSource input[value="measured"]'); await page.click('#dsFlex input[value="fixed"]');
  await page.select('#dsReason', 'mate'); await page.select('#dsTool', 'caliper');
  await page.type('#dsSpread', '0.05'); await page.type('#dsMemo', '内のり<b>');
  await noOverflow(page, 'くわしい項目を開いた欄');
  await page.click('#dsSave'); await page.waitForSelector('#dimSheet[hidden]', { timeout: 3000 }); await sleep(250);
  d = (await dims(page))[0];
  ok(d.value === 47.5 && d.kind === 'inner' && d.source === 'measured' && d.flex === 'fixed' && d.reason === 'mate' && d.tool === 'caliper' && d.spread === 0.05 && d.memo === '内のり<b>', '長さ・どこを測った・出どころ・変えてよさ・理由・道具・差・メモがぜんぶ保存される');
  ok(await page.$eval('#screenEditor', (e) => !e.classList.contains('dm-open')) && await page.$eval('.zoom', (e) => getComputedStyle(e).display !== 'none'), '決定で欄が閉じ、ズームなどが戻る');
  ok(await page.evaluate(() => window.C3DEditor.state().selected === null), '選びも外れる');
  ok(Math.abs((await page.$eval('#edCanvas', (e) => e.getBoundingClientRect().height)) - canvasH0) < 3, '写真の大きさが元にもどる');
  await noOverflow(page, '決定のあと');

  // 4) もう一度さわると選ばれる。何もない所をさわると外れ（書きかけは残る）
  const labelPos = await scr(page, (d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2);
  await page.mouse.click(labelPos.x, labelPos.y); await sleep(250);
  ok(await page.$eval('#dimSheet', (e) => !e.hidden) && await page.$eval('#dsValue', (e) => e.value) === '47.5', '矢印をさわると、また選ばれて値が入っている');
  ok(!(await page.$eval('#dsMore', (e) => e.open)), 'くわしい項目は閉じて始まる');
  await page.click('#dsValue'); await page.type('#dsValue', '48');   // 全部えらばれるので、上書き
  ok(await page.$eval('#dsValue', (e) => e.value) === '48', '長さの欄をさわると全部えらばれ、そのまま打てば上書き');
  const seq = (await cur(page)).dimSeq;
  const empty = await scr(page, W * 0.85, H * 0.1);
  await page.mouse.click(empty.x, empty.y); await sleep(250);
  ok(await page.$eval('#dimSheet', (e) => e.hidden) && (await cur(page)).dimSeq === seq && (await dims(page)).length === 1, '何もない所をさわると欄が閉じる（矢印は増えない）');
  ok((await dims(page))[0].value === 48, '書きかけの長さは残る（48）');

  // 5) 新しい矢印は今までどおり描ける（選んでいる矢印があっても）
  await page.mouse.click(labelPos.x, labelPos.y); await sleep(250);
  await dragImg(page, W * 0.15, H * 0.8, W * 0.45, H * 0.8);
  await page.waitForSelector('#dimSheet:not([hidden])'); await sleep(250);
  ok((await dims(page)).length === 2, '選んでいる最中でも、はなれた所から新しい矢印が描ける');
  ok((await page.$eval('#dsTitle', (e) => e.textContent)).includes('②'), '新しい矢印②が選ばれる');
  await page.type('#dsValue', '30');
  await page.keyboard.press('Escape'); await sleep(250);   // Esc でも保存して閉じる
  ok(await page.$eval('#dimSheet', (e) => e.hidden) && (await dims(page))[1].value === 30, 'Esc でも保存して閉じる');

  // 6) 消す
  const d2 = (await dims(page))[1];
  const p2 = await scr(page, (d2.x1 + d2.x2) / 2, (d2.y1 + d2.y2) / 2);
  await page.mouse.click(p2.x, p2.y); await sleep(250);
  await page.click('#dsDelete'); await sleep(250);
  ok((await dims(page)).length === 1 && await page.$eval('#dimSheet', (e) => e.hidden), '「消す」で矢印が1つ減り、欄が閉じる');
  ok((await cur(page)).dimSeq === 2, '番号は戻さない（既存の矢印の番号をずらさない）');

  // 7) 再読み込みしても、動かした位置が残る
  const keep = (await dims(page))[0];
  await page.evaluate(() => window.C3DApp.flush()); await sleep(250);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('#screenNote:not([hidden])'); await sleep(300);
  const after = (await dims(page))[0];
  ok(after && after.x1 === keep.x1 && after.y1 === keep.y1 && after.x2 === keep.x2 && after.y2 === keep.y2 && after.value === 48 && after.memo === '内のり<b>', '再読み込みしても、はしの位置と値が残っている');

  // 8) もう一度ひらいて、選んだ見た目をスマホ幅でも確かめる
  await page.click('#tab-dims'); await page.waitForSelector('#panelPhotos:not([hidden])'); await sleep(300);
  await page.click('#photoList li:nth-child(1) .btn.primary'); await page.waitForSelector('#screenEditor:not([hidden])'); await sleep(350);
  const q = await scr(page, (after.x1 + after.x2) / 2, (after.y1 + after.y2) / 2);
  await page.mouse.click(q.x, q.y); await sleep(300);
  await page.click('#dsMore > summary'); await sleep(150);
  await shot(page, label + '-03-selected-details');
  await page.click('#dsMore > summary'); await sleep(150);
  await shot(page, label + '-04-selected');
  await noOverflow(page, '選んだ矢印の画面');
  ok(await page.$eval('#dimSheet', (e) => { const r = e.getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1; }), '欄が画面の中に収まっている');
  ok(errors.length === 0, 'コンソール・ページのエラーが0件' + (errors.length ? ' → ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--lang=ja-JP'] });
  try {
    await run(browser, 'desktop', { width: 1280, height: 900, deviceScaleFactor: 1 });
    await run(browser, 'mobile', { width: 390, height: 844, deviceScaleFactor: 2 });
  } finally { await browser.close(); }
  console.log(fails ? '\n' + fails + ' 件ダメでした' : '\nぜんぶ OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
