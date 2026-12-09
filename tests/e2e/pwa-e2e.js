// e2e: オープニング（タップでスキップ）・PWA（インストール可能・SWの範囲・キャッシュ名・オフライン起動）・CSP違反なし
// 使い方: NODE_PATH=... BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/pwa-e2e.js [shotsDir]
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const SHOTS = process.argv[2] || '';
let fails = 0;
function ok(c, m) { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox'] });
  const ctx = browser.defaultBrowserContext(); // インストール判定はシークレットでは出ないので通常の文脈で
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 2 });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#opening-overlay #op-start', { timeout: 5000 }).then(() => ok(true, 'オープニング（はじめの画面）が出る'), () => ok(false, 'オープニング（はじめの画面）が出る'));
  ok((await page.$eval('#op-start-label', (e) => e.textContent)).includes('タップしてはじめる'), '「タップしてはじめる」と出る');
  await sleep(400);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, '00-opening-412x915.png') }); }
  ok(await page.evaluate(() => document.body.classList.contains('opening-play')), 'オープニング中はアプリを隠す');
  await page.click('#op-skip');
  await page.waitForFunction(() => !document.getElementById('opening-overlay') && !document.body.classList.contains('opening-play'), { timeout: 3000 })
    .then(() => ok(true, '「スキップ」でホームへ'), () => ok(false, '「スキップ」でホームへ'));
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, { timeout: 10000 }).catch(() => {});
  await page.reload({ waitUntil: 'networkidle0' });
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return r ? r.scope : null; });
  ok(sw && new URL(sw).pathname === '/cocomi-3d-note-staging/', 'SWの範囲はこのアプリのフォルダだけ: ' + sw);
  const caches = await page.evaluate(async () => (await window.caches.keys()));
  ok(caches.length > 0 && caches.every((k) => k.indexOf('c3dnote-stg-') === 0), 'キャッシュ名は c3dnote-stg- だけ: ' + caches.join(','));
  ok(caches.length === 1 && caches[0] === 'c3dnote-stg-v0.5.2-stg', 'キャッシュ名が新しい版（v0.5.2）になり、古いキャッシュは残らない: ' + caches.join(','));
  const cachedJs = await page.evaluate(async () => { const c = await window.caches.open((await window.caches.keys())[0]); return (await c.keys()).map((r) => new URL(r.url).pathname.split('/').pop()); });
  ok(['calc.js', 'sources.js', 'calcview.js', 'trial.js', 'goalview.js', 'trialview.js'].every((f) => cachedJs.includes(f)), '計算まわりのファイルも控えに入っている');
  const cdp = await page.target().createCDPSession();
  const man = await cdp.send('Page.getAppManifest');
  const mj = JSON.parse(man.data || '{}');
  ok(mj.id === '/cocomi-3d-note-staging/' && mj.scope === '/cocomi-3d-note-staging/' && mj.short_name === '3D(お試し)' && mj.name === 'COCOMI3D設計ノート（お試し）', 'manifest の id・scope・名前');
  const inst = await cdp.send('Page.getInstallabilityErrors');
  ok(inst.installabilityErrors.length === 0, 'インストールできる（エラーなし）' + (inst.installabilityErrors.length ? ': ' + JSON.stringify(inst.installabilityErrors) : ''));
  // オフラインで起動
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.goto(BASE + '?noopening=1', { waitUntil: 'domcontentloaded' }).catch(() => {});
  const offOk = await page.waitForSelector('#btnNewNote', { timeout: 5000 }).then(() => true, () => false);
  ok(offOk, 'オフラインでも開ける');
  const jsOk = await page.evaluate(() => !!(window.JSZip && window.C3DSpec && window.C3DEditor));
  ok(jsOk, 'オフラインでもZIP・仕様書・書き込みの部品が読み込まれる');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const real = errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e));
  ok(real.length === 0, 'エラー・CSP違反なし' + (real.length ? ': ' + real.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} 件失敗` : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
