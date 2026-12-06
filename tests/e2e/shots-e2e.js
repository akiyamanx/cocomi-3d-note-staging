// 画面の確認用: スマホ幅(390x844)とPC幅(1280x860)で、新しい画面のスクショを撮る。ついでに横あふれ・エラーも調べる。
// 使い方: NODE_PATH=... BASE=... node tests/e2e/shots-e2e.js <出力フォルダ>
'use strict';
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const OUT = process.argv[2]; if (!OUT) { console.error('出力フォルダを指定してね'); process.exit(2); }
const FIX = path.resolve(__dirname, '../fixtures');
let fails = 0;
function ok(c, m) { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--lang=ja-JP'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
  page.on('requestfailed', (r) => errors.push('通信失敗 ' + r.url()));
  page.on('dialog', (d) => d.accept());
  async function shot(name, full) {
    const vp = page.viewport(); await sleep(300);
    await page.screenshot({ path: path.join(OUT, `v2-${name}-${vp.width}x${vp.height}.png`), fullPage: !!full });
  }
  async function noOverflow(label) {
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    ok(w.sw <= w.cw + 1, label + ' 横にはみ出さない（' + w.sw + '/' + w.cw + '）');
  }
  const note = {
    id: 'note_shot1', schema: 'cocomi3d-note', schema_version: 2, name: '指の第2関節ブラケット（例）',
    createdAt: '2026-12-05T00:00:00.000Z', updatedAt: '2026-12-05T00:00:00.000Z', dimSeq: 2,
    photos: [{ id: 'photo_shot1', label: 'front', caption: '', mime: 'image/jpeg', width: 800, height: 600, addedAt: '2026-12-05T00:00:00.000Z',
      dims: [
        { id: 'dim_a', no: 1, x1: 100, y1: 100, x2: 400, y2: 100, value: 12.5, kind: 'pitch', priority: 'must', tool: 'caliper', reason: 'mate', spread: 0.05, memo: 'サーボ取付穴の中心から中心（例）' },
        { id: 'dim_b', no: 2, x1: 100, y1: 200, x2: 400, y2: 200, value: 30, kind: 'outer', priority: 'ai', tool: 'ruler', reason: '', spread: null, memo: '' }] }],
    answers: {
      what: { choice: 'joint', text: '人さし指の第2関節（例）', dims: [], unknown: false },
      move: { choice: 'rotate', text: '', dims: [], unknown: false },
      position: { choice: 'tip', text: '15gまで', dims: [], unknown: false },
      force: { choice: 'pull', text: '', dims: [], unknown: false },
      layer: { choice: 'across', text: '', dims: [], unknown: false },
      attach: { choice: ['wire'], text: '', dims: [], unknown: false },
      wire: { choice: 'uhmwpe', text: '0.5mm', dims: [], unknown: false },
      pinch: { choice: ['joint'], text: '', dims: [], unknown: false },
      heat: { choice: ['motor'], text: '', dims: [], unknown: false },
      material: { choice: 'PLA', text: '', dims: [], unknown: false }
    },
    wizardPos: 0,
    calc: { settings: {}, bend: { materialId: 'pla_basic', orient: 'weak', load: 'static', F: '5', L: '40', b: '8', h: '6', kt: '3', custom: { strengthWeak: '', strengthAlong: '', modWeak: '', modAlong: '' } },
      servo: { modelId: 'sts3215_12', customKgcm: '', mass_g: '300', arm_mm: '150' },
      cog: { parts: [{ name: 'ここちゃん全体（例）', mass_g: '6600', x: '0', y: '0', z: '450' }, { name: '頭（例）', mass_g: '400', x: '10', y: '0', z: '700' }], foot: { len_mm: '120', wid_mm: '100' }, push: '0.2' } },
    prints: [], revisions: []
  };
  const jpg = fs.readFileSync(path.join(FIX, 'sample-front.jpg')).toString('base64');
  for (const vp of [{ width: 390, height: 844, deviceScaleFactor: 2 }, { width: 1280, height: 860, deviceScaleFactor: 1 }]) {
    await page.setViewport(vp);
    await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
    await page.evaluate(async (n, b64) => {
      const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      await window.C3DDB.putPhoto('photo_shot1', new Blob([u8], { type: 'image/jpeg' }));
      await window.C3DDB.putNote(n);
    }, note, jpg);
    await page.goto(BASE + '?noopening=1#note/note_shot1/photos', { waitUntil: 'networkidle0' });
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('#screenNote:not([hidden])'); await sleep(400);
    await noOverflow(vp.width + ' 写真タブ'); await shot('photos-reason', false);
    await page.click('#tab-wizard'); await sleep(200);
    await page.evaluate(() => { document.querySelector('#wzSummary li:nth-child(22) button, #wzSummary li:last-child button'); });
    // 材料の質問まで進める
    for (let i = 0; i < 40; i++) { const t = await page.$eval('#wzTitle', (e) => e.textContent); if (t === '材料はどれにする？') break; await page.click('#wzNext'); await sleep(30); }
    await noOverflow(vp.width + ' 材料の質問'); await shot('wizard-material', false);
    await page.evaluate(() => document.getElementById('wzExtra').scrollIntoView({ block: 'center' })); await shot('wizard-material-table', false);
    for (let i = 0; i < 40; i++) { const t = await page.$eval('#wzTitle', (e) => e.textContent); if (t.startsWith('いちばん強い力')) break; await page.click('#wzPrev'); await sleep(30); }
    await shot('wizard-layer', false);
    await page.click('#tab-calc'); await page.waitForSelector('#panelCalc:not([hidden])'); await sleep(300);
    await noOverflow(vp.width + ' 計算タブ'); await shot('calc-top', false);
    await page.evaluate(() => { document.getElementById('cvSettings').open = true; });
    await sleep(200); await shot('calc-settings', false);
    await page.evaluate(() => { document.getElementById('cvSettings').open = false; });
    await shot('calc-full', true);
    // NG の見え方（弱い向きでもっと細く）
    await page.$eval('#cb_h', (e) => { e.value = ''; }); await page.type('#cb_h', '3');
    const ngTxt = await page.$eval('#cb_result', (e) => e.textContent);
    ok(ngTxt.includes('目安の数字です'), vp.width + ' 細くしても注意文つきで結果が出る');
    await page.evaluate(() => document.getElementById('cb_result').scrollIntoView({ block: 'center' }));
    await shot('calc-ng', false);
    await page.click('#cvNext'); await page.waitForSelector('#panelTrial:not([hidden])'); await page.click('#tab-spec'); await page.waitForSelector('#panelSpec:not([hidden])'); await sleep(300);
    await noOverflow(vp.width + ' 仕様書タブ');
    await page.evaluate(() => window.scrollTo(0, 0)); await shot('spec-top', false);
    await page.evaluate(() => { const p = document.getElementById('specPreview'); const i = p.textContent.indexOf('## 8.'); p.scrollTop = Math.max(0, (i / p.textContent.length) * p.scrollHeight - 20); document.getElementById('specPreview').scrollIntoView(); });
    await shot('spec-calc-section', false);
  }
  ok(errors.length === 0, 'ページのエラー・通信失敗なし' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} 件失敗` : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
