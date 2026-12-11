// e2e: 古い形（schema 1）のノートを IndexedDB に入れておき、新しい版で開いても壊れないか。
//  - 寸法・答え・写真が残る / 計算の欄が足される / 理由と3回の差を入れて保存できる / 古い形のバックアップも読み込める
// 使い方: NODE_PATH=<puppeteer-core がある node_modules> BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/upgrade-e2e.js [shotsDir]
'use strict';
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const os = require('os');
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const SHOTS = process.argv[2] || '';
const FIX = path.resolve(__dirname, '../fixtures');
let fails = 0;
function ok(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name) {
  if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true });
  const vp = page.viewport(); await sleep(250);
  await page.screenshot({ path: path.join(SHOTS, `${name}-${vp.width}x${vp.height}.png`) });
}
const V1_NOTE = {
  id: 'note_old1', schema: 'cocomi3d-note', schema_version: 1, name: '古いノート（schema 1）',
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', dimSeq: 2,
  photos: [{ id: 'photo_old1', label: 'front', caption: '', mime: 'image/jpeg', width: 800, height: 600, addedAt: '2026-11-01T00:00:00.000Z',
    dims: [
      { id: 'dim_a', no: 1, x1: 100, y1: 100, x2: 400, y2: 100, value: 45.2, kind: 'outer', priority: 'must', tool: 'caliper', memo: '昔のメモ' },
      { id: 'dim_b', no: 2, x1: 100, y1: 200, x2: 400, y2: 200, value: 10, kind: 'depth', priority: 'ai', tool: 'ruler', memo: '' }
    ] }],
  answers: { what: { choice: 'bracket', text: '昔の答え', dims: [], unknown: false }, material: { choice: 'PETG', text: '', dims: [], unknown: false } },
  wizardPos: 4, prints: [], revisions: []
};

(async () => {
  const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'c3d-up-'));
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--lang=ja-JP'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
  // 古い形のノートと写真を直接入れる
  const jpg = fs.readFileSync(path.join(FIX, 'sample-front.jpg')).toString('base64');
  await page.evaluate(async (note, b64) => {
    const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    await window.C3DDB.putPhoto('photo_old1', new Blob([u8], { type: 'image/jpeg' }));
    await window.C3DDB.putNote(note);
  }, V1_NOTE, jpg);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('#noteList .pitem');
  ok((await page.$eval('#noteList', (e) => e.textContent)).includes('古いノート（schema 1）'), '古い形のノートが一覧に出る');
  const mig = await page.evaluate(() => { const t = localStorage.getItem('c3d.migbackup.v3_stg'); return t && JSON.parse(t); });
  ok(mig && mig.notes.length === 1 && mig.notes[0].schema_version === 1 && mig.notes[0].name === '古いノート（schema 1）', '開く前に、古いノートの控えを端末に残す（そのままの形）');
  await page.click('#navSet'); await page.waitForSelector('#screenSettings:not([hidden])');
  ok(await page.$eval('#migWrap', (e) => !e.hidden) && (await page.$eval('#migText', (e) => e.textContent)).includes('1件'), 'せっていに「移行前の控え」が出る');
  await page.click('#navList'); await sleep(300);
  await page.evaluate(() => document.querySelector('#noteList .pitem').click());
  await page.waitForSelector('#screenNote:not([hidden])');
  await page.click('#tab-dims');
  await page.waitForFunction(() => document.querySelectorAll('#dimSummary .dimc').length === 2, { timeout: 5000 });
  ok(true, '古いノートを開ける（寸法2つ）');
  const cur = await page.evaluate(() => { const n = window.C3DApp.current(); return { ver: n.schema_version, led: Array.isArray(n.decisions) && Array.isArray(n.joints) && Array.isArray(n.next), hasCalc: !!n.calc && !!n.calc.bend, d0: n.photos[0].dims[0], pos: n.wizardPos, ans: n.answers.what.text }; });
  ok(cur.hasCalc && cur.d0.reason === '' && cur.d0.spread === null && cur.d0.value === 45.2 && cur.d0.memo === '昔のメモ', '開くと計算・理由・差の欄が足され、元の値はそのまま');
  ok(cur.ans === '昔の答え', '昔の答えが残る');
  ok(cur.ver === 4 && cur.led, '開くと台帳の欄（いきさつ・つなぎ目・次にやること）が足される（schema 4）');
  const tags = await page.evaluate(() => { const n = window.C3DApp.current(); const d = n.photos[0].dims; return { a: [d[0].source, d[0].flex], b: [d[1].source, d[1].flex], brief: !!n.brief && n.brief.criteria.length === 0, prints: n.prints.length }; });
  ok(tags.a.join() === 'measured,fixed' && tags.b.join() === 'measured,ask' && tags.brief && tags.prints === 0, '出どころ・変えてよさは、測った道具と必ず守る/任せるから対応づく（schema 1 → 4）: ' + JSON.stringify(tags));
  ok(await page.evaluate(() => window.C3DApp.current().photos[0].id) === 'photo_old1', '写真が残る');
  // 触っていないので、保存されたデータはまだ schema 1 のまま（勝手に書き換えない）
  const raw = await page.evaluate(() => window.C3DDB.getNote('note_old1').then((n) => ({ v: n.schema_version, calc: !!n.calc })));
  ok(raw.v === 1 && raw.calc === false, '見ただけでは保存データを書き換えない');
  await page.click('#tab-top'); await sleep(200);
  ok(await page.$eval('#topEssentials', (e) => e.textContent.includes('何を作る？')), 'まとめの画面が開く（古い質問位置でもエラーなし）');
  await page.click('#tab-calc'); await page.waitForSelector('#panelCalc:not([hidden])');
  await page.click('#cb_example');
  await sleep(300);
  const after = await page.evaluate(() => window.C3DDB.getNote('note_old1').then((n) => ({ v: n.schema_version, F: n.calc && n.calc.bend && n.calc.bend.F })));
  ok(after.v === 4 && after.F === '5', '計算に数字を入れると schema 4 で保存される');
  // 寸法の理由と差
  await page.click('#tab-dims');
  await page.waitForSelector('#photoList .photo-card');
  await sleep(500);
  await page.evaluate(() => document.querySelector('#photoList li:nth-child(1) .btn.primary').click());
  await page.waitForSelector('#screenEditor:not([hidden])');
  await sleep(300);
  await page.evaluate(() => { const li = Array.from(document.querySelectorAll('#edDimList button'))[0]; li.click(); });
  await page.waitForSelector('#dimSheet:not([hidden])');
  await sleep(150);
  await page.$eval('#dsMore', (e) => { e.open = true; });   // v0.6.2: くわしい項目はふだん閉じている
  ok(await page.$eval('#dsReasonWrap', (e) => !e.hidden), '「変えちゃダメ」では理由の欄が出る');
  await page.select('#dsReason', 'mate'); await page.type('#dsSpread', '0.05');
  await shot(page, '04b-dim-sheet-reason');
  await page.click('#dsFlex input[value="ask"]');
  ok(await page.$eval('#dsReasonWrap', (e) => e.hidden), '「相談すれば変えてOK」にすると理由の欄は隠れる');
  await page.click('#dsFlex input[value="fixed"]');
  await page.$eval('#dsSpread', (e) => { e.value = ''; }); await page.type('#dsSpread', 'abc');
  await page.click('#dsSave');
  ok((await page.$eval('#dsSpreadErr', (e) => e.textContent)).includes('数字'), '差に文字を入れるとエラー表示');
  await page.$eval('#dsSpread', (e) => { e.value = ''; }); await page.type('#dsSpread', '0.05');
  await page.click('#dsSave');
  await page.waitForSelector('#dimSheet[hidden]', { timeout: 4000 });
  await page.click('#edBack'); await page.waitForSelector('#screenNote:not([hidden])');
  await sleep(300);
  const d0 = await page.evaluate(() => window.C3DDB.getNote('note_old1').then((n) => n.photos[0].dims[0]));
  ok(d0.reason === 'mate' && d0.spread === 0.05 && d0.value === 45.2, '理由と差が保存され、長さはそのまま');
  const sumTxt = await page.$eval('#dimSummary', (e) => e.textContent);
  ok(sumTxt.includes('守る理由: 相手の部品に合わせる') && sumTxt.includes('3回の差 0.05mm'), '一覧に理由と差が出る');
  await shot(page, '02b-photos-dims-reason');
  // 仕様書
  await page.click('#tab-spec'); await page.waitForSelector('#panelSpec:not([hidden])');
  const md = await page.$eval('#specPreview', (e) => e.textContent);
  ok(md.includes('相手の部品に合わせる') && md.includes('0.05'), '仕様書に理由と差が入る');
  ok(md.includes('## 8. 計算の結果') && md.includes('試し刷りで確かめてね'), '仕様書に計算の節と注意文');
  // 古い形のバックアップを読み込む
  const bkPath = path.join(dl, 'old-backup.json');
  // バックアップの実際の形は app.js の書き出しに合わせる: まず今のバックアップを書き出して、古い形に書き換えて読み込む
  await page.click('#navSet'); await page.waitForSelector('#screenSettings:not([hidden])');
  const cdp = await page.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
  await page.click('#btnBackup'); await sleep(1500);
  const f = fs.readdirSync(dl).find((x) => /^COCOMI3D_backup_stg_\d{8}\.json$/.test(x));
  ok(!!f, 'バックアップを書き出せる');
  if (f) {
    const j = JSON.parse(fs.readFileSync(path.join(dl, f), 'utf8'));
    j.schema_version = 1;
    j.notes = j.notes.filter((n) => n.id === 'note_old1').map((n) => {
      const o = Object.assign({}, n, { id: 'note_old2', name: '古い形のバックアップ', schema_version: 1, updatedAt: '2026-12-31T00:00:00.000Z' });
      delete o.calc;
      o.photos.forEach((p) => p.dims.forEach((d) => { delete d.reason; delete d.spread; }));
      return o;
    });
    fs.writeFileSync(bkPath, JSON.stringify(j));
    await (await page.$('#inRestore')).uploadFile(bkPath);
    await page.waitForFunction(() => window.C3DDB.getNote('note_old2').then((n) => !!n), { timeout: 10000 })
      .then(() => ok(true, '古い形のバックアップを読み込める'), () => ok(false, '古い形のバックアップを読み込める'));
    const rest = await page.evaluate(() => window.C3DDB.getNote('note_old2').then((n) => n && ({ v: n.schema_version, calc: !!(n.calc && n.calc.bend), dims: n.photos[0].dims.length, rs: n.photos[0].dims[0].reason })));
    ok(rest && rest.v === 4 && rest.calc && rest.dims === 2 && rest.rs === '', '読み込んだノートは schema 4 に整い、寸法も残る');
  }
  ok(errors.length === 0, 'ページのエラー・通信失敗なし' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} 件失敗` : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
