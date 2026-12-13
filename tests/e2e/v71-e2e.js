// e2e v0.7.1: 写真の画像本体を GitHub（にせ）に送り、別の端末（まっさらな DB）で取ってきて表示する。
// スマホ(390px): 参照写真・完成イメージ・現物の写真（+ 1MB超の大きい現物写真）を追加 → 「GitHubに保存」。
// Surface(1280px): つなぐだけで、「🧊 3D・完成」「写真」「寸法」どこでも画像が出る（naturalWidth > 0）・拡大・端末に控え・ネットなしでも出る・つないでいないときの案内。
// 使い方: NODE_PATH=... BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/v71-e2e.js [shotsDir]
'use strict';
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const SHOTS = process.argv[2] || '';
const FIX = path.resolve(__dirname, '../fixtures');
let fails = 0;
function ok(c, m) { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TOKEN = 'github_pat_E2EFAKE_' + 'w'.repeat(50);
const REPO = 'akiyamanx/cocomi-3d-notes-data';

const gh = { files: {}, blobs: {}, log: [], offline: false };
const gitSha = (buf) => crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + buf.length + '\0'), buf])).digest('hex');
function put(p, buf) { const sha = gitSha(buf); gh.files[p] = { buf, sha }; gh.blobs[sha] = buf; }
put('README.md', Buffer.from('# 置き場\n'));
const cors = (extra) => Object.assign({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, X-GitHub-Api-Version', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS' }, extra || {});
function answer(req) {
  const method = req.method();
  if (method === 'OPTIONS') return { status: 204, headers: cors(), body: '' };
  const send = (status, obj) => ({ status, headers: cors({ 'Content-Type': 'application/json' }), body: JSON.stringify(obj) });
  if ((req.headers()['authorization'] || '') !== 'Bearer ' + TOKEN) return send(401, { message: 'Bad credentials' });
  const u = new URL(req.url()); gh.log.push(method + ' ' + decodeURIComponent(u.pathname));
  let m = /^\/repos\/([^/]+)\/([^/]+)\/git\/blobs\/([0-9a-f]{40})$/.exec(u.pathname);
  if (m) { const b = gh.blobs[m[3]]; return b ? send(200, { sha: m[3], size: b.length, encoding: 'base64', content: b.toString('base64') }) : send(404, { message: 'Not Found' }); }
  m = /^\/repos\/([^/]+)\/([^/]+)(?:\/contents\/(.*))?$/.exec(u.pathname);
  if (!m || m[1] + '/' + m[2] !== REPO) return send(404, { message: 'Not Found' });
  if (m[3] === undefined) return send(200, { full_name: REPO, private: true });
  const p = decodeURIComponent(m[3]);
  if (method === 'GET') {
    if (p === 'inbox') return send(200, []);
    const f = gh.files[p]; if (!f) return send(404, { message: 'Not Found' });
    const big = f.buf.length > 1024 * 1024;
    return send(200, { type: 'file', path: p, sha: f.sha, size: f.buf.length, encoding: big ? 'none' : 'base64', content: big ? '' : f.buf.toString('base64') });
  }
  if (method === 'PUT') {
    const b = JSON.parse(req.postData() || '{}'); const f = gh.files[p];
    if (f && b.sha !== f.sha) return send(409, { message: 'does not match' });
    put(p, Buffer.from(b.content, 'base64')); return send(f ? 200 : 201, { content: { sha: gh.files[p].sha, path: p } });
  }
  return send(405, { message: 'no' });
}
const data = () => (gh.files['notes/data.json'] ? JSON.parse(gh.files['notes/data.json'].buf.toString('utf8')) : null);

async function device(browser, name, vp) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [], outside = [];
  page.on('pageerror', (e) => errors.push('PE ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errors.push('CE ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = req.url();
    if (u.startsWith('https://api.github.com/')) { if (gh.offline) return req.abort('internetdisconnected'); return req.respond(answer(req)); }
    if (!u.startsWith(new URL(BASE).origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u);
    req.continue();
  });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().startsWith('https://api.github.com/')) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
  await page.setViewport(vp);
  await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
  return { ctx, page, errors, outside, name };
}
async function connect(page) {
  await page.click('#navSet'); await page.waitForSelector('#screenSettings:not([hidden])');
  await page.$eval('#ghSetup', (e) => { e.open = true; });
  await page.$eval('#ghRepo', (e) => { e.value = ''; }); await page.type('#ghRepo', REPO); await page.type('#ghToken', TOKEN);
  await page.click('#btnGhConnect');
  const end = Date.now() + 15000;
  while (Date.now() < end) { const t = await page.$eval('#ghStatus', (e) => e.textContent); if (/最終同期/.test(t)) return t; await sleep(200); }
  return page.$eval('#ghStatus', (e) => e.textContent);
}
const cur = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.C3DApp.current())));
async function shot(page, name) { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.evaluate(() => document.getElementById('toast').classList.remove('show')); await sleep(300); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }
async function noOverflow(page, label) { const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(w <= 1, label + ': 横にはみ出さない（' + w + 'px）'); }
const tab = async (page, t) => { await page.click('#tab-' + t); await sleep(500); };
// 画像が ぜんぶ 描かれている（naturalWidth > 0）か。待つ
async function imgsReady(page, sel, count, ms) {
  const end = Date.now() + (ms || 15000); let last = [];
  while (Date.now() < end) {
    last = await page.$$eval(sel, (l) => l.map((i) => (i.complete && i.naturalWidth > 0 ? 1 : 0)));
    if (last.length >= count && last.every((x) => x)) return true;
    await sleep(250);
  }
  console.log('   (' + sel + ' → ' + JSON.stringify(last) + ')');
  return false;
}
async function dbPhotoCount(page) {
  return page.evaluate(() => new Promise((res) => { const r = indexedDB.open('Cocomi3DNoteDB_stg'); r.onsuccess = () => { const q = r.result.transaction('photos').objectStore('photos').count(); q.onsuccess = () => { r.result.close(); res(q.result); }; }; r.onerror = () => res(-1); }));
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--lang=ja-JP'] });

  // ===== スマホ役 =====
  const ph = await device(browser, 'phone', { width: 390, height: 844, deviceScaleFactor: 2 });
  const p = ph.page;
  ok((await p.$eval('#verText', (e) => e.textContent)).includes('v0.7.1-stg'), '画面の版が v0.7.1-stg');
  await p.type('#newNoteName', '現場写真つきの件'); await p.click('#btnNewNote');
  await p.waitForSelector('#screenNote:not([hidden])');
  await tab(p, 'dims');
  await (await p.$('#inPick')).uploadFile(path.join(FIX, 'sample-front.jpg'));       // 参照写真（view なし）
  await p.waitForFunction(() => document.querySelectorAll('#photoList .photo-card').length === 1, { timeout: 10000 });
  await tab(p, 'model3d');
  await (await p.$('#m3dRenderFile')).uploadFile(path.join(FIX, 'sample-side.jpg'));
  await p.waitForFunction(() => document.querySelectorAll('#m3dRenderGrid .m3d-ph').length === 1, { timeout: 10000 });
  await (await p.$('#m3dActualFile')).uploadFile(path.join(FIX, 'sample-front.jpg'));
  await p.waitForFunction(() => document.querySelectorAll('#m3dActualGrid .m3d-ph').length === 1, { timeout: 10000 });
  // 1MB を超える大きい現物写真（ノイズ。Blob API の道をとおるため）
  const bigInfo = await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 1800; c.height = 1400; const x = c.getContext('2d'); const im = x.createImageData(c.width, c.height);
    for (let i = 0; i < im.data.length; i += 4) { im.data[i] = Math.random() * 255; im.data[i + 1] = Math.random() * 255; im.data[i + 2] = Math.random() * 255; im.data[i + 3] = 255; }
    x.putImageData(im, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    const M = window.C3DModel, n = window.C3DApp.current();
    const ph = M.newPhoto({ mime: 'image/jpeg', width: c.width, height: c.height, caption: 'おおきい現物' }); ph.view = 'actual';
    await window.C3DDB.putPhoto(ph.id, blob); n.photos.push(ph); window.C3DApp.api.touch(); await window.C3DApp.flush();
    return { id: ph.id, size: blob.size };
  });
  ok(bigInfo.size > 1100 * 1024 && bigInfo.size < 4.5 * 1024 * 1024, '大きい現物写真を用意（' + Math.round(bigInfo.size / 1024) + 'KB・1MB超・5MB未満）');
  await tab(p, 'top'); await tab(p, 'model3d');
  await p.waitForFunction(() => document.querySelectorAll('#m3dActualGrid .m3d-ph').length === 2, { timeout: 8000 });
  let n = await cur(p);
  ok(n.photos.length === 4 && n.photos.filter((x) => !x.view).length === 1 && n.photos.filter((x) => x.view === 'actual').length === 2 && n.photos.filter((x) => x.view === 'render').length === 1, 'スマホ: 参照1・完成イメージ1・現物2（view がつく）');
  ok(n.photos.every((x) => !x.repoPath), '保存の前は repoPath なし');

  const noteId = n.id;
  const st = await connect(p); await sleep(800);
  await p.click('#navProj'); await sleep(600);
  n = await cur(p);
  const imgs = Object.keys(gh.files).filter((k) => k.startsWith('images/'));
  ok(imgs.length === 4 && imgs.every((k) => new RegExp('^images/' + noteId + '/photo_[\\w-]+\\.jpg$').test(k)), 'GitHub に写真4枚が images/<noteId>/<photoId>.jpg で送られた: ' + imgs.map((k) => k.split('/').pop()).join(', '));
  ok(n.photos.every((x) => x.repoPath === 'images/' + noteId + '/' + x.id + '.jpg'), '送れた写真ぜんぶに repoPath（開いているノートにも）');
  ok(/写真 4枚をGitHubに送りました/.test(st), '状態の文: ' + st.slice(0, 90));
  const dj = data(), dn = dj.notes.find((x) => x.id === noteId);
  ok(dn.photos.every((x) => x.repoPath) && dn.photos.length === 4, 'notes/data.json の写真に repoPath');
  ok(gh.files['notes/data.json'].buf.length < 20000 && !/\/9j\/|JFIF/.test(gh.files['notes/data.json'].buf.toString('utf8')), 'notes/data.json に画像の中身は入らない（' + gh.files['notes/data.json'].buf.length + 'B）');
  ok(gh.files[imgs.find((k) => k.includes(bigInfo.id))].buf.length === bigInfo.size, '大きい写真も欠けずに届いた');
  // もう一度「GitHubに保存」しても二重に送らない
  const putsBefore = gh.log.filter((l) => /^PUT .*images\//.test(l)).length;
  await p.click('#navSet'); await p.click('#btnGhPush'); await sleep(1500);
  ok(gh.log.filter((l) => /^PUT .*images\//.test(l)).length === putsBefore, 'もう一度保存しても写真は二重に送らない');
  // 写真を消しても置き場のファイルは消えない
  await p.click('#navProj'); await sleep(500); await tab(p, 'model3d');
  await p.click('#m3dRenderGrid .btn.danger'); await sleep(500);
  ok(Object.keys(gh.files).filter((k) => k.startsWith('images/')).length === 4, 'アプリで写真を消しても、置き場のファイルは消さない');
  await shot(p, 'v71-phone-390');
  await noOverflow(p, 'スマホ');

  // ===== Surface 役（まっさらな端末） =====
  const pc = await device(browser, 'pc', { width: 1280, height: 900, deviceScaleFactor: 1 });
  const q = pc.page;
  ok((await dbPhotoCount(q)) === 0, 'Surface: 端末の写真は 0 枚（まっさら）');
  gh.log.length = 0;
  await connect(q);
  await q.click('#navList'); await sleep(700);
  await q.evaluate(() => { const a = [...document.querySelectorAll('#noteList .pitem')].find((e) => /現場写真つきの件/.test(e.textContent)); (a.querySelector('button, a') || a).click(); });
  await q.waitForSelector('#screenNote:not([hidden])'); await sleep(300);
  await tab(q, 'model3d');
  ok(await imgsReady(q, '#m3dActualGrid img', 2), 'Surface: 「🧊 3D・完成」の現物写真2枚が描かれた（naturalWidth > 0）');
  await q.evaluate(() => window.scrollTo(0, 0));
  ok(await q.$$eval('#m3dRenderGrid .m3d-ph', (l) => l.length) === 1 && await imgsReady(q, '#m3dRenderGrid img', 1), 'Surface: 完成イメージも描かれた');
  ok(gh.log.some((l) => /GET .*git\/blobs\//.test(l)), '1MB超の写真は Git Blob API で取った');
  ok(gh.log.some((l) => /GET .*contents\/images\//.test(l)), '小さい写真は Contents API で取った');
  // 拡大
  await q.click('#m3dActualGrid .m3d-thumb');
  await q.waitForSelector('#m3dLightbox');
  ok(await imgsReady(q, '#m3dLightbox img', 1), 'Surface: 拡大表示にも画像が出る');
  const lb = await q.$eval('#m3dLightbox img', (e) => e.getBoundingClientRect().width);
  ok(lb > 300, '拡大の幅 ' + Math.round(lb) + 'px');
  await q.keyboard.press('Escape'); await sleep(200);
  await shot(q, 'v71-pc-1280-3d');
  // 写真タブ（寸法）・参照写真
  await tab(q, 'dims');
  ok(await imgsReady(q, '#photoList img', 4), 'Surface: 「寸法」の写真4枚（参照写真ふくむ）が描かれた');
  await shot(q, 'v71-pc-1280-dims');
  await tab(q, 'gallery');
  ok(await imgsReady(q, '#galGrid img', 4), 'Surface: 「写真」タブの4枚が描かれた');
  ok(/完成イメージ/.test(await q.$eval('#galGrid', (e) => e.textContent)) && /できた現物/.test(await q.$eval('#galGrid', (e) => e.textContent)), '「写真」タブに 完成イメージ / できた現物 の名前');
  // 矢印・ピンの編集画面でも開ける
  await tab(q, 'dims');
  await q.click('#photoList li:nth-child(1) .btn.primary');
  await q.waitForSelector('#screenEditor:not([hidden])'); await sleep(700);
  const ed = await q.evaluate(() => { const s = window.C3DEditor.state(); return { w: s.photo && s.photo.width, ok: !!s.canvas }; });
  ok(ed.ok && ed.w > 0, 'Surface: 取ってきた写真を寸法の編集画面で開ける');
  await q.click('#edBack'); await sleep(400);
  ok((await dbPhotoCount(q)) === 4, 'Surface: 端末にも写真4枚の控え（IndexedDB）');
  await noOverflow(q, 'PC');

  // ネットがなくても（控えから）出る
  gh.offline = true; gh.log.length = 0;
  await q.reload({ waitUntil: 'networkidle0' }); await sleep(800);
  await q.evaluate((id) => { location.hash = '#note/' + id + '/model3d'; }, noteId); await sleep(800);
  ok(await imgsReady(q, '#m3dActualGrid img', 2), 'ネットがなくても、控えから現物写真が出る');
  gh.offline = false;

  // つないでいない端末: 控えがなくて置き場にある写真には、やさしい案内
  await q.evaluate(() => new Promise((res) => { const r = indexedDB.open('Cocomi3DNoteDB_stg'); r.onsuccess = () => { const t = r.result.transaction('photos', 'readwrite'); t.objectStore('photos').clear(); t.oncomplete = () => { r.result.close(); res(); }; }; }));
  await q.click('#navSet'); await q.$eval('#ghSetup', (e) => { e.open = true; }); await q.click('#btnGhForget'); await sleep(500);
  await q.evaluate((id) => { location.hash = '#note/' + id + '/model3d'; }, noteId); await sleep(1500);
  const txt = await q.$eval('#m3dActualGrid', (e) => e.textContent);
  ok(/「せってい」でつなぐと出ます/.test(txt), '合鍵がないときの案内: ' + txt.replace(/\s+/g, ' ').slice(0, 70));
  ok(/せってい」でGitHubにつなぐと見られます/.test(await q.$eval('#toast', (e) => e.textContent)), 'しらせ（トースト）にも案内が出る');
  await shot(q, 'v71-pc-1280-unconnected');

  [ph, pc].forEach((dv) => {
    ok(dv.errors.length === 0, dv.name + ': コンソールのエラー・ページのエラー 0件' + (dv.errors.length ? ' → ' + dv.errors.slice(0, 4).join(' | ') : ''));
    ok(dv.outside.length === 0, dv.name + ': 外のサーバーへの通信 0件');
  });
  await browser.close();
  console.log(fails ? '\n' + fails + ' 件 失敗' : '\nぜんぶ OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
