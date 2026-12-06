// e2e: スマホの指操作（1本指でなぞる→矢印、2本指ピンチ→拡大で矢印は増えない、動かすモードで移動）
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
let fails = 0;
function ok(c, m) { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox'] });
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await page.target().createCDPSession();
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i })) });
  await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
  await page.type('#newNoteName', '指テスト');
  await page.click('#btnNewNote');
  await page.waitForSelector('#screenNote:not([hidden])');
  await page.click('#tab-photos');
  await (await page.$('#inPick')).uploadFile(path.resolve(__dirname, '../fixtures/sample-front.jpg'));
  await page.waitForSelector('#photoList .photo-card');
  await page.click('#photoList .btn.primary');
  await page.waitForSelector('#screenEditor:not([hidden])');
  await sleep(200);
  const r = await page.$eval('#edCanvas', (c) => { const b = c.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  // 1本指でなぞる
  await touch('touchStart', [[cx - 120, cy]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[cx - 120 + 40 * i, cy + 1]]);
  await touch('touchEnd', []);
  ok(await page.waitForSelector('#dimSheet:not([hidden])', { timeout: 2000 }).then(() => true, () => false), '1本指でなぞると矢印ができて寸法入力が開く');
  const d = await page.evaluate(() => { const n = window.C3DApp.current(); return n.photos[0].dims[0]; });
  ok(d && Math.abs(d.y1 - d.y2) < 0.01, 'ほぼ水平の線はまっすぐにそろう');
  await page.type('#dsValue', '20');
  await page.tap('#dsSave');
  await page.waitForSelector('#dimSheet[hidden]');
  // 2本指ピンチ
  const s0 = await page.evaluate(() => window.C3DEditor.state().view.scale);
  await touch('touchStart', [[cx - 30, cy], [cx + 30, cy]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[cx - 30 - 15 * i, cy], [cx + 30 + 15 * i, cy]]);
  await touch('touchEnd', []);
  await sleep(100);
  const s1 = await page.evaluate(() => window.C3DEditor.state().view.scale);
  ok(s1 > s0 * 2, '2本指で広げると拡大（' + (s1 / s0).toFixed(1) + '倍）');
  ok(await page.evaluate(() => window.C3DApp.current().dimSeq) === 1 && await page.$eval('#dimSheet', (e) => e.hidden), 'ピンチでは矢印が増えない');
  // 動かすモード
  await page.tap('#edModePan');
  const o0 = await page.evaluate(() => window.C3DEditor.state().view.ox);
  await touch('touchStart', [[cx, cy + 150]]);
  for (let i = 1; i <= 5; i++) await touch('touchMove', [[cx + 20 * i, cy + 150]]);
  await touch('touchEnd', []);
  const o1 = await page.evaluate(() => window.C3DEditor.state().view.ox);
  ok(Math.abs(o1 - o0 - 100) < 2, '動かすモードの1本指で写真が動く');
  ok(await page.evaluate(() => window.C3DApp.current().dimSeq) === 1, '動かすモードでは矢印が増えない');
  ok(errors.length === 0, 'エラーなし' + (errors.length ? ': ' + errors.join('|') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} 件失敗` : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
