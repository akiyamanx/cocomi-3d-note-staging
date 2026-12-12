// e2e v0.7.0: 🧊 3D・完成イメージ・できた現物。実際の .stl / .glb を WebGL で描く・寸法・視点・線だけ・完成イメージと現物の写真（拡大・メモ・削除）・
// にせの GitHub への3Dの保存（PUT）と、別の端末での取り出し（1MB超は Git Blob API）。スマホ幅390（スマホ役）とPC幅1280（Surface役）。
// 使い方: NODE_PATH=... BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/v7-e2e.js [shotsDir]
// 本物の GitHub・本物の合鍵は使わない。サイコロの実データ（/workspace/dice_design/print_files_2p6/dice_A_body.stl）があれば、それも読む（リポには入れない）。
'use strict';
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const SHOTS = process.argv[2] || '';
const FIX = path.resolve(__dirname, '../fixtures');
const DICE = process.env.DICE_STL || '/workspace/dice_design/print_files_2p6/dice_A_body.stl';
let fails = 0;
function ok(c, m) { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TOKEN = 'github_pat_E2EFAKE_' + 'q'.repeat(50);
const REPO = 'akiyamanx/cocomi-3d-notes-data';

// ---- にせの GitHub（バイナリ・1MB超は content 空・git/blobs） ----
const gh = { files: {}, blobs: {}, log: [] };
function gitSha(buf) { return crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + buf.length + '\0'), buf])).digest('hex'); }
function put(p, buf) { const sha = gitSha(buf); gh.files[p] = { buf, sha }; gh.blobs[sha] = buf; }
put('README.md', Buffer.from('# 置き場\n'));
function cors(extra) { return Object.assign({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, X-GitHub-Api-Version', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS' }, extra || {}); }
function answer(req) {
  const method = req.method();
  if (method === 'OPTIONS') return { status: 204, headers: cors(), body: '' };
  const send = (status, obj) => ({ status, headers: cors({ 'Content-Type': 'application/json' }), body: JSON.stringify(obj) });
  if ((req.headers()['authorization'] || '') !== 'Bearer ' + TOKEN) return send(401, { message: 'Bad credentials' });
  const u = new URL(req.url());
  gh.log.push(method + ' ' + decodeURIComponent(u.pathname));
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
    put(p, Buffer.from(b.content, 'base64'));
    return send(f ? 200 : 201, { content: { sha: gh.files[p].sha, path: p } });
  }
  return send(405, { message: 'no' });
}
const data = () => (gh.files['notes/data.json'] ? JSON.parse(gh.files['notes/data.json'].buf.toString('utf8')) : null);

async function device(browser, name, vp) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [], outside = [];
  page.on('pageerror', (e) => errors.push('PE ' + e.message));
  // にせの GitHub の 404（はじめは notes/data.json がない）は想定どおり。自分のサイトの 4xx は下の response で全部数える
  page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errors.push('CE ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = req.url();
    if (u.startsWith('https://api.github.com/')) return req.respond(answer(req));
    if (!u.startsWith(new URL(BASE).origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u);
    req.continue();
  });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().startsWith('https://api.github.com/')) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
  await page.setViewport(vp);
  await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
  return { ctx, page, errors, outside, name, vp };
}
const vinfo = (page) => page.evaluate(() => window.C3DModel3DView.viewerInfo());
async function waitModel(page, pred, ms) {
  const end = Date.now() + (ms || 20000);
  let i = null;
  while (Date.now() < end) { i = await vinfo(page); if (i && i.hasModel && (!pred || pred(i))) return i; await sleep(200); }
  return i;
}
async function sizeText(page) { return page.$eval('#m3dSize', (e) => (e.hidden ? '' : e.textContent)); }
async function shot(page, name) { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.evaluate(() => document.getElementById('toast').classList.remove('show')); await sleep(300); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }
async function noOverflow(page, label) { const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(w <= 1, label + ': 横にはみ出さない（' + w + 'px）'); }
async function openTab(page) { await page.click('#tab-model3d'); await page.waitForSelector('#panelModel3d:not([hidden])'); await sleep(300); }
async function connect(page) {
  await page.click('#navSet'); await page.waitForSelector('#screenSettings:not([hidden])');
  await page.$eval('#ghSetup', (e) => { e.open = true; });
  await page.$eval('#ghRepo', (e) => { e.value = ''; }); await page.type('#ghRepo', REPO); await page.type('#ghToken', TOKEN);
  await page.click('#btnGhConnect');
  const end = Date.now() + 15000;
  while (Date.now() < end) { const t = await page.$eval('#ghStatus', (e) => e.textContent); if (/最終同期/.test(t)) return t; await sleep(200); }
  return page.$eval('#ghStatus', (e) => e.textContent);
}
async function cur(page) { return page.evaluate(() => JSON.parse(JSON.stringify(window.C3DApp.current()))); }

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new',
    args: ['--no-sandbox', '--lang=ja-JP', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

  // ===== スマホ役（390px） =====
  const ph = await device(browser, 'phone', { width: 390, height: 844, deviceScaleFactor: 2 });
  const p = ph.page;
  ok((await p.$eval('#verText', (e) => e.textContent)).includes('v0.7.0-stg'), '画面の版が v0.7.0-stg');
  ok(await p.evaluate(() => !window.C3DModel3DView.viewerInfo()), 'ふだんは three.js を読み込まない（起動を重くしない）');
  ok(!(await p.evaluate(() => performance.getEntriesByType('resource').some((r) => /three-viewer/.test(r.name)))), '起動時に vendor/three を取りに行かない');
  await p.type('#newNoteName', 'サイコロ 3D'); await p.click('#btnNewNote');
  await p.waitForSelector('#screenNote:not([hidden])');
  const tabLabel = await p.$eval('#tab-model3d', (e) => e.textContent.trim());
  ok(/3D・完成/.test(tabLabel), 'タブ「' + tabLabel + '」がある');
  await openTab(p);
  ok(/🧊 3Dモデル・完成イメージ・できた現物/.test(await p.$eval('#panelModel3d', (e) => e.textContent)), '欄の見出しがわかりやすい');
  ok(/まだ3Dモデルがありません/.test(await p.$eval('#m3dMsg', (e) => e.textContent)), '空のときの案内が出る');
  const labels = await p.$$eval('#panelModel3d button, #panelModel3d label.btn', (l) => l.map((b) => b.textContent.trim()));
  ['🧊 3Dモデルを追加（.glb / .stl）', '🧪 お試し3Dを見てみる', '✨ 完成イメージを追加', '📷 現物の写真を追加'].forEach((t) => ok(labels.includes(t), 'ボタン「' + t + '」'));
  ok(await p.$eval('#m3dActualFile', (e) => e.accept === 'image/*' && !e.hasAttribute('capture')), '現物の写真はカメラでもアルバムからでも選べる（accept=image/*・capture なし）');

  // お試しのサイコロ（ノートには入らない）
  await p.click('#m3dSample');
  let vi = await waitModel(p, (i) => i.painted > 500);
  ok(vi && vi.hasModel && vi.painted > 500, 'お試しのサイコロが WebGL で描かれる（背景以外の画素 ' + (vi && vi.painted) + '・three r' + (vi && vi.revision) + '）');
  ok(/幅 20 × 奥行 20 × 高さ 20 mm/.test(await sizeText(p)), 'お試しの大きさ: ' + (await sizeText(p)).slice(0, 40));
  ok(!(await cur(p)).models3d, 'お試しはノートに入らない');
  ok(await p.evaluate(() => performance.getEntriesByType('resource').some((r) => /vendor\/three\/three-viewer\.min\.js/.test(r.name))), 'three.js は同梱の vendor/three から読み込んだ');
  const ta = await p.$eval('#m3dStage', (e) => getComputedStyle(e).touchAction + '/' + getComputedStyle(e.querySelector('canvas')).touchAction);
  ok(/^none\/none$/.test(ta), '3Dの欄は touch-action: none（ページのスクロールとぶつからない）');

  // STL を読み込む
  await (await p.$('#m3dFile')).uploadFile(path.join(FIX, 'test-part.stl'));
  await p.waitForFunction(() => document.querySelectorAll('#m3dChips [data-model]').length === 1, { timeout: 10000 });
  vi = await waitModel(p, (i) => i.format === 'stl' && Math.abs(i.size.x - 40) < 0.01);
  ok(vi && vi.painted > 300 && vi.triangles === 12, 'STL を描いた（三角形 ' + (vi && vi.triangles) + '・画素 ' + (vi && vi.painted) + '）');
  const dark = await p.evaluate(() => {
    const c = document.querySelector('#m3dStage canvas'); window.C3DModel3DView.viewerInfo();
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const x = t.getContext('2d'); x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, t.width, t.height).data; let m = 0, k = 0; for (let i = 0; i < d.length; i += 16) { const diff = Math.abs(d[i] - 0xee) + Math.abs(d[i + 1] - 0xf4) + Math.abs(d[i + 2] - 0xf6); if (diff > 40) { m++; if (d[i] + d[i + 1] + d[i + 2] < 90) k++; } } return m ? k / m : 1;
  });
  ok(dark < 0.2, 'STL（法線が 0 のファイル）でも真っ黒にならず陰影が出る（暗い画素 ' + Math.round(dark * 100) + '%）');
  ok(/幅 40 × 奥行 30 × 高さ 12 mm/.test(await sizeText(p)), 'STL の寸法（Z が上 → 高さ 12mm）: ' + (await sizeText(p)).slice(0, 40));
  let n = await cur(p);
  ok(n.models3d && n.models3d.length === 1 && n.models3d[0].format === 'stl' && n.models3d[0].localBlobKey === n.models3d[0].id && !n.models3d[0].repoPath, 'ノートに models3d（場所はまだ無い・中身は端末）');
  ok(!JSON.stringify(n).includes('solid') && JSON.stringify(n).length < 5000, 'ノートの JSON に3Dの中身は入らない');
  ok(await p.evaluate((id) => window.C3DDB.getModelBlob(id).then((b) => !!b && b.size === 684), n.models3d[0].id), 'IndexedDB の modelBlobs に中身（684B）');

  // 視点・線だけ・床
  const c0 = (await vinfo(p)).camera;
  await p.click('#m3dView_front'); await sleep(250); let i1 = await vinfo(p);
  ok(i1.view === 'front' && Math.abs(i1.camera[0]) < 0.01 && i1.camera[2] > 0, '正面: カメラが前に来る ' + JSON.stringify(i1.camera));
  ok(await p.$eval('#m3dView_front', (e) => e.getAttribute('aria-pressed') === 'true'), '正面のボタンが選ばれた印');
  await p.click('#m3dView_top'); await sleep(250); i1 = await vinfo(p);
  ok(i1.view === 'top' && i1.camera[1] > 50, '上から: カメラが上に来る ' + JSON.stringify(i1.camera));
  await p.click('#m3dView_iso'); await sleep(250); i1 = await vinfo(p);
  ok(i1.view === 'iso' && i1.camera[0] > 0 && i1.camera[1] > 0 && i1.camera[2] > 0, 'ななめ');
  // 指でドラッグして回す → リセットで戻る
  const box = await (await p.$('#m3dStage canvas')).boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down();
  for (let k = 1; k <= 10; k++) await p.mouse.move(box.x + box.width / 2 + k * 12, box.y + box.height / 2 + k * 3);
  await p.mouse.up(); await sleep(700);
  const moved = (await vinfo(p)).camera;
  ok(JSON.stringify(moved) !== JSON.stringify(c0), 'ドラッグで回る');
  await p.click('#m3dView_reset'); await sleep(700);
  const back = (await vinfo(p)).camera;
  ok(back.every((v, k) => Math.abs(v - c0[k]) < 0.5), 'リセットで、はじめの見え方に戻る');
  const px0 = (await vinfo(p)).painted;
  await p.click('#m3dWire'); await sleep(200); i1 = await vinfo(p);
  ok(i1.wireframe && await p.$eval('#m3dWire', (e) => e.getAttribute('aria-pressed') === 'true') && i1.painted < px0, '線だけ表示に切りかわる（画素 ' + px0 + ' → ' + i1.painted + '）');
  await p.click('#m3dWire'); await sleep(200);
  ok(!(await vinfo(p)).wireframe, '線だけ表示をもどす');
  await p.click('#m3dGrid'); await sleep(150);
  ok((await vinfo(p)).grid === false, '床の目盛りを消せる');
  await p.click('#m3dGrid'); await sleep(150);

  // GLB（色・テクスチャつき、1=1m）
  await (await p.$('#m3dFile')).uploadFile(path.join(FIX, 'test-cube.glb'));
  vi = await waitModel(p, (i) => i.format === 'glb', 15000);
  await sleep(500); vi = await vinfo(p);
  ok(vi && vi.format === 'glb' && vi.painted > 300, 'GLB（埋め込みテクスチャつき）を描いた（画素 ' + (vi && vi.painted) + '）');
  ok(/約 幅 30 × 奥行 20 × 高さ 10 mm/.test(await sizeText(p)), 'GLB の寸法を m → mm に直す: ' + (await sizeText(p)).slice(0, 40));
  const orange = await p.evaluate(() => {
    const c = document.querySelector('#m3dStage canvas'); window.C3DModel3DView.viewerInfo();
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const x = t.getContext('2d'); x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, t.width, t.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] > 150 && d[i + 1] > 50 && d[i + 1] < 160 && d[i + 2] < 90) n++; return n;
  });
  ok(orange > 20, 'GLB の色（オレンジのテクスチャ）が出ている（' + orange + '）');
  await shot(p, 'v7-phone-390-glb');

  // 本物のサイコロ（あれば）
  let haveDice = fs.existsSync(DICE);
  if (haveDice) {
    await (await p.$('#m3dFile')).uploadFile(DICE);
    vi = await waitModel(p, (i) => i.format === 'stl' && i.triangles > 1000, 20000);
    const st = await sizeText(p);
    ok(vi && vi.painted > 500 && /幅 18 × 奥行 18 × 高さ 18 mm/.test(st), '本物のサイコロ（dice_A_body.stl・' + Math.round(fs.statSync(DICE).size / 1024) + 'KB）: ' + st.slice(0, 40) + '・三角形 ' + (vi && vi.triangles));
    await shot(p, 'v7-phone-390-dice');
  } else console.log('skip サイコロの実データがないので、その確認はとばす');
  // 名前とメモ
  await p.$eval('#m3dTitle', (e) => { e.value = 'サイコロ A 本体'; e.dispatchEvent(new Event('change')); });
  await p.$eval('#m3dMemo', (e) => { e.value = '目のくぼみ 0.7mm'; e.dispatchEvent(new Event('change')); });
  await sleep(400);
  n = await cur(p);
  const last = n.models3d[n.models3d.length - 1];
  ok(last.title === 'サイコロ A 本体' && last.memo === '目のくぼみ 0.7mm', '名前・ひとことメモを直せる');
  ok(await p.$$eval('#m3dChips [data-model]', (l) => l.length) === n.models3d.length, 'チップで切りかえ（' + n.models3d.length + '個）');
  await p.click('#m3dChips [data-model="' + n.models3d[0].id + '"]');
  vi = await waitModel(p, (i) => i.format === 'stl' && Math.abs(i.size.x - 40) < 0.01);
  ok(!!vi, 'チップで最初の STL にもどる');

  // まちがったファイルは止める
  const bad = path.join(require('os').tmpdir(), 'fake.glb'); fs.writeFileSync(bad, 'this is not a glb file at all...');
  await (await p.$('#m3dFile')).uploadFile(bad); await sleep(800);
  ok((await cur(p)).models3d.length === n.models3d.length, 'GLB でないファイル（中身チェック）は入れない');

  // 完成イメージ・現物の写真
  await (await p.$('#m3dRenderFile')).uploadFile(path.join(FIX, 'sample-front.jpg'));
  await p.waitForFunction(() => document.querySelectorAll('#m3dRenderGrid .m3d-ph').length === 1, { timeout: 10000 });
  await (await p.$('#m3dActualFile')).uploadFile(path.join(FIX, 'sample-side.jpg'));
  await p.waitForFunction(() => document.querySelectorAll('#m3dActualGrid .m3d-ph').length === 1, { timeout: 10000 });
  n = await cur(p);
  ok(n.photos.filter((x) => x.view === 'render').length === 1 && n.photos.filter((x) => x.view === 'actual').length === 1, '写真に view: render / actual が自動でつく');
  await p.waitForFunction(() => { const i = document.querySelector('#m3dActualGrid img'); return i && i.complete && i.naturalWidth > 0; }, { timeout: 8000 });
  ok(true, '現物の写真のサムネが出る');
  await p.click('#m3dActualGrid .m3d-thumb');
  await p.waitForSelector('#m3dLightbox');
  await p.waitForFunction(() => { const i = document.querySelector('#m3dLightbox img'); return i && i.complete && i.naturalWidth > 0; }, { timeout: 8000 });
  const lb = await p.$eval('#m3dLightbox img', (e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; });
  ok(lb.w > 300, 'タップで大きく表示（幅 ' + Math.round(lb.w) + 'px）');
  ok(await p.evaluate(() => document.activeElement && document.activeElement.id === 'm3dLbClose'), '拡大のとき「✕ とじる」にフォーカス');
  ok(await p.evaluate(() => { const b = document.getElementById('m3dLbClose').getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && !!e.closest('#m3dLbClose'); }), '「✕ とじる」が帯やメニューに隠れず押せる');
  ok(await p.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight - 20); return !!e && !!e.closest('#m3dLightbox'); }), '拡大の画面が下のメニューより上に出る');
  await shot(p, 'v7-phone-390-lightbox');
  await p.keyboard.press('Escape'); await sleep(200);
  ok(!(await p.$('#m3dLightbox')), 'Esc でとじる');
  await p.$eval('#m3dActualGrid .m3d-cap', (e) => { e.value = '第1号できた！'; e.dispatchEvent(new Event('change')); }); await sleep(400);
  ok((await cur(p)).photos.find((x) => x.view === 'actual').caption === '第1号できた！', '現物の写真にひとことメモ');
  await (await p.$('#m3dActualFile')).uploadFile(path.join(FIX, 'sample-front.jpg'));
  await p.waitForFunction(() => document.querySelectorAll('#m3dActualGrid .m3d-ph').length === 2, { timeout: 10000 });
  await p.click('#m3dActualGrid .m3d-ph:nth-child(2) .btn.danger');
  await p.waitForFunction(() => document.querySelectorAll('#m3dActualGrid .m3d-ph').length === 1, { timeout: 5000 });
  ok((await cur(p)).photos.filter((x) => x.view === 'actual').length === 1, '現物の写真を消せる（確認つき）');
  ok(/できた現物/.test(await p.$eval('#panelModel3d', (e) => e.textContent)), '完成イメージと現物が同じ欄で見比べられる');
  // 「写真」タブでも区別して出る
  await p.click('#tab-gallery'); await sleep(400);
  const gtxt = await p.$eval('#galGrid', (e) => e.textContent);
  ok(/完成イメージ/.test(gtxt) && /できた現物/.test(gtxt), '「写真」タブでも 完成イメージ / できた現物 と出る');
  await openTab(p);
  vi = await waitModel(p);
  ok(!!vi, 'もう一度開くと、同じ WebGL を使い回して描く');
  await noOverflow(p, 'スマホ 3D の欄');
  await p.evaluate(() => window.scrollTo(0, document.getElementById('m3dModels').getBoundingClientRect().top + window.scrollY - 60)); await sleep(300);
  await shot(p, 'v7-phone-390-stl');

  // ほかのタブに行くと形を片づける
  await p.click('#tab-top'); await sleep(300);
  i1 = await vinfo(p);
  ok(i1 && !i1.hasModel && !i1.inDom, 'ほかのタブに行くと3Dの形を捨てる（dispose）');

  // GitHub に保存（3Dを先に送る）
  const st1 = await connect(p);
  await sleep(500);
  const before = Object.keys(gh.files).filter((k) => k.startsWith('models/'));
  ok(before.length === (haveDice ? 3 : 2), 'GitHub に3Dモデルが送られた（' + before.join(', ') + '）');
  ok(before.every((k) => /^models\/note_[\w-]+\/[A-Za-z0-9._-]+\.(stl|glb)$/.test(k)), '置き場の場所は models/<noteId>/<安全な名前>');
  let d = data();
  const dn = d && d.notes.find((x) => x.name === 'サイコロ 3D');
  ok(dn && dn.models3d.every((m) => m.repoPath && gh.files[m.repoPath]), 'notes/data.json の models3d に repoPath が入った（送れた分だけ）');
  ok(dn && dn.photos.some((x) => x.view === 'actual' && x.caption === '第1号できた！') && dn.photos.some((x) => x.view === 'render'), 'GitHub 同期データに 現物の写真・完成イメージ（view）が入る');
  ok(gh.files['notes/data.json'].buf.length < 20000, 'notes/data.json に3Dの中身は入らない（' + gh.files['notes/data.json'].buf.length + 'B）');
  ok(/3Dモデル \d件をGitHubに送りました/.test(st1), '状態の文: ' + st1.slice(0, 80));
  n = await cur(p) || null;

  // ===== Surface 役（1280px）: 読み込んで、3Dを置き場から持ってくる =====
  const pc = await device(browser, 'pc', { width: 1280, height: 900, deviceScaleFactor: 1 });
  const q = pc.page;
  await connect(q);
  await q.click('#navList'); await sleep(600);
  const items = await q.$$('#noteList .pitem');
  ok(items.length >= 1, 'Surface に件が来た');
  await q.evaluate(() => { const a = [...document.querySelectorAll('#noteList .pitem')].find((e) => /サイコロ 3D/.test(e.textContent)); (a.querySelector('button, a') || a).click(); });
  await q.waitForSelector('#screenNote:not([hidden])'); await sleep(300);
  gh.log.length = 0;
  await openTab(q);
  vi = await waitModel(q, (i) => i.format === 'stl', 20000);
  ok(vi && vi.painted > 300, 'Surface: 置き場の3Dを自動で取ってきて描いた');
  ok(gh.log.some((l) => /GET .*\/contents\/models\//.test(l)), 'Contents API で取りに行った');
  ok(await q.evaluate(() => { const n = window.C3DApp.current(); return window.C3DDB.getModelBlob(n.models3d[0].localBlobKey || n.models3d[0].id).then((b) => !!b); }), '取ってきた3Dは端末にも控え（次はネットなしで見られる）');
  if (haveDice) {
    const id = await q.evaluate(() => window.C3DApp.current().models3d.find((m) => /サイコロ A/.test(m.title)).id);
    gh.log.length = 0;
    await q.click('#m3dChips [data-model="' + id + '"]');
    vi = await waitModel(q, (i) => i.triangles > 1000, 25000);
    ok(vi && /幅 18 × 奥行 18 × 高さ 18 mm/.test(await sizeText(q)), 'Surface: 1MB超のサイコロも描けた');
    ok(gh.log.some((l) => /git\/blobs\//.test(l)), '1MB超は Git Blob API で取った: ' + gh.log.filter((l) => /blobs/.test(l)).length + '回');
    await sleep(400);
    await shot(q, 'v7-pc-1280-dice');
  }
  // 葵（家族）が置き場に入れた3Dを見る: お届けで場所を入れる → 取ってくる
  const noteId = await q.evaluate(() => window.C3DApp.current().id);
  put('models/' + noteId + '/aoi-cube.glb', fs.readFileSync(path.join(FIX, 'test-cube.glb')));
  const before2 = await q.evaluate(() => window.C3DApp.current().models3d.length);
  await q.evaluate((nid) => {
    const L = window.C3DLedger, n = window.C3DApp.current();
    const res = L.parseImport(JSON.stringify({ cocomi3d_import: 1, note: n.name, models3d: [{ title: '葵の完成形', format: 'glb', repoPath: 'models/' + nid + '/aoi-cube.glb', addedBy: '葵 工事設計部長' }] }), n);
    L.applyImport(n, res.plan); window.C3DApp.api.touch();
  }, noteId);
  await q.click('#tab-top'); await sleep(300);
  await openTab(q); await sleep(300);
  const aoiId = await q.evaluate(() => window.C3DApp.current().models3d.find((m) => m.title === '葵の完成形').id);
  await q.click('#m3dChips [data-model="' + aoiId + '"]');
  vi = await waitModel(q, (i) => i.format === 'glb', 15000);
  ok(vi && /約 幅 30 × 奥行 20 × 高さ 10 mm/.test(await sizeText(q)) && before2 + 1 === (await q.evaluate(() => window.C3DApp.current().models3d.length)), '葵が置き場に入れた GLB を取ってきて描いた');
  ok(/葵 工事設計部長/.test(await q.$eval('#m3dInfo', (e) => e.textContent)), '入れた人が出る');
  const lay = await q.evaluate(() => { const a = document.getElementById('m3dRender').getBoundingClientRect(), b = document.getElementById('m3dActual').getBoundingClientRect(); return { sameRow: Math.abs(a.top - b.top) < 2 && a.left < b.left }; });
  ok(lay.sameRow, 'PC幅では 完成イメージ と 現物の写真 が横に並んで見比べられる');
  await noOverflow(q, 'PC 3D の欄');
  await q.evaluate(() => window.scrollTo(0, 0)); await sleep(200);
  await shot(q, 'v7-pc-1280-glb');

  [ph, pc].forEach((dv) => {
    ok(dv.errors.length === 0, dv.name + ': コンソールのエラー・ページのエラー 0件' + (dv.errors.length ? ' → ' + dv.errors.slice(0, 4).join(' | ') : ''));
    ok(dv.outside.length === 0, dv.name + ': 外のサーバー（CDN など）への通信 0件' + (dv.outside.length ? ' → ' + dv.outside.slice(0, 3).join(' ') : ''));
  });
  await browser.close();
  console.log(fails ? '\n' + fails + ' 件 失敗' : '\nぜんぶ OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
