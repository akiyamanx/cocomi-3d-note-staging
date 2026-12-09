// e2e v0.5.0: GitHub 同期（にせの GitHub で）。スマホ役と Surface 役の2つの端末で、つなぐ → 合わせる → お届けを入れる → ぶつかったら読み直す → 合鍵を消す。
// 本物の GitHub・本物の合鍵は使わない。api.github.com への通信はテストの中で答える。
// 使い方: NODE_PATH=... BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/v5-e2e.js [shotsDir]
'use strict';
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const SHOTS = process.argv[2] || '';
let fails = 0;
function ok(c, m) { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VP = { width: 390, height: 844, deviceScaleFactor: 2 };
const TOKEN = 'github_pat_E2EFAKE_' + 'z'.repeat(50);   // テスト用のにせもの
const REPO = 'akiyamanx/cocomi-3d-notes-data';
const FIX = fs.readFileSync(path.join(__dirname, '../fixtures/inbox-dice.json'), 'utf8');

// ---- にせの GitHub ----
const gh = { files: {}, n: 0, log: [], race: null, fail401: false };
function sha() { return crypto.createHash('sha1').update(String(gh.n++)).digest('hex'); }
function putFile(p, text) { gh.files[p] = { text, sha: sha() }; }
putFile('README.md', '# 台帳の置き場\n');
putFile('inbox/20261209-2040-dice-2b.json', FIX);
function cors(extra) { return Object.assign({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, X-GitHub-Api-Version', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS' }, extra || {}); }
function answer(req) {
  const url = req.url(), method = req.method();
  if (method === 'OPTIONS') return { status: 204, headers: cors(), body: '' };
  const auth = req.headers()['authorization'] || '';
  gh.log.push({ method, url, body: req.postData() || '' });
  const send = (status, obj) => ({ status, headers: cors({ 'Content-Type': 'application/json' }), body: JSON.stringify(obj) });
  if (auth !== 'Bearer ' + TOKEN) return send(401, { message: 'Bad credentials' });
  const u = new URL(url);
  const m = /^\/repos\/([^/]+)\/([^/]+)(?:\/contents\/(.*))?$/.exec(u.pathname);
  if (!m || m[1] + '/' + m[2] !== REPO) return send(404, { message: 'Not Found' });
  if (m[3] === undefined) return send(200, { full_name: REPO, private: true });
  const p = decodeURIComponent(m[3]);
  if (method === 'GET') {
    if (p === 'inbox') return send(200, Object.keys(gh.files).filter((k) => k.startsWith('inbox/')).map((k) => ({ type: 'file', name: k.slice(6), path: k, sha: gh.files[k].sha })));
    const f = gh.files[p]; if (!f) return send(404, { message: 'Not Found' });
    return send(200, { type: 'file', encoding: 'base64', content: Buffer.from(f.text).toString('base64'), sha: f.sha, path: p });
  }
  const b = JSON.parse(req.postData() || '{}');
  if (method === 'PUT') {
    if (gh.race) { const r = gh.race; gh.race = null; r(); }   // 別の端末が先に書いた、を再現
    const f = gh.files[p];
    if (f && b.sha !== f.sha) return send(409, { message: p + ' does not match ' + b.sha });
    if (!f && b.sha) return send(409, { message: 'conflict' });
    putFile(p, Buffer.from(b.content, 'base64').toString('utf8'));
    return send(f ? 200 : 201, { content: { sha: gh.files[p].sha, path: p } });
  }
  if (method === 'DELETE') {
    const f = gh.files[p]; if (!f) return send(404, { message: 'Not Found' });
    if (b.sha !== f.sha) return send(409, { message: 'does not match' });
    delete gh.files[p]; return send(200, { commit: {} });
  }
  return send(405, { message: 'no' });
}
function data() { return gh.files['notes/data.json'] ? JSON.parse(gh.files['notes/data.json'].text) : null; }

async function device(browser, name) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PE ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401|409|Failed to load resource/.test(m.text())) errors.push('CE ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.setRequestInterception(true);
  page.on('request', (req) => { if (req.url().startsWith('https://api.github.com/')) req.respond(answer(req)); else req.continue(); });
  const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'c3d-dl-' + name + '-'));
  const cdp = await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
  await page.setViewport(VP);
  await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
  return { ctx, page, errors, dl, name };
}
async function newNote(page, name) {
  await page.click('#navList'); await page.waitForSelector('#newNoteName');
  await page.type('#newNoteName', name);
  const typed = await page.$eval('#newNoteName', (e) => e.value); if (typed !== name) console.log('DEBUG typed', JSON.stringify(typed), await page.evaluate(() => location.hash));
  await page.click('#btnNewNote');
  await page.waitForSelector('#screenNote:not([hidden])'); await sleep(300);
  await page.click('#navList'); await sleep(300);
}
async function homeNames(page) { await page.click('#navList'); await sleep(500); return page.$$eval('#noteList .pitem', (l) => l.map((e) => e.textContent)); }
async function settings(page) { await page.click('#navSet'); await page.waitForSelector('#screenSettings:not([hidden])'); await sleep(200); }
async function status(page) { return page.$eval('#ghStatus', (e) => e.textContent); }
async function waitStatus(page, re, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) { const t = await status(page); if (re.test(t)) return t; await sleep(150); }
  return await status(page);
}
async function connect(d, token) {
  await settings(d.page);
  await d.page.$eval('#ghSetup', (e) => { e.open = true; });
  await d.page.$eval('#ghRepo', (e) => { e.value = ''; });
  await d.page.type('#ghRepo', REPO);
  await d.page.type('#ghToken', token || TOKEN);
  await d.page.click('#btnGhConnect');
}
async function shot(page, name) { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await sleep(250); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); }
async function noOverflow(page, label) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(w <= 1, label + ': 横にはみ出さない（' + w + 'px）');
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--lang=ja-JP'] });

  // 1) スマホ: 件を2つ作る（サイコロはスマホにだけある）
  const phone = await device(browser, 'phone');
  await newNote(phone.page, 'サイコロ');
  await newNote(phone.page, 'ふた付きケース');
  await settings(phone.page);
  ok(/つないでいません/.test(await status(phone.page)), 'スマホ: はじめは「GitHubにはつないでいません」');
  ok(await phone.page.$eval('#btnGhPush', (e) => e.disabled) && await phone.page.$eval('#btnGhPull', (e) => e.disabled), 'つなぐ前は「GitHubに保存」「GitHubから読み込む」は押せない');
  const labels = await phone.page.$$eval('#syncCard button', (l) => l.map((b) => b.textContent.trim()));
  ok(labels.some((t) => t.includes('GitHubに保存')) && labels.some((t) => t.includes('GitHubから読み込む')) && labels.some((t) => t.includes('葵からのお届けを見る')) && labels.some((t) => t.includes('合鍵を消す')), 'ボタンの名前がはっきり分かれている: ' + labels.join(' / '));
  ok((await phone.page.$eval('#ghRepo', (e) => e.value)) === REPO, '置き場の名前は最初から入っている');
  ok((await phone.page.$eval('#ghToken', (e) => e.type)) === 'password', '合鍵の欄は伏せ字');

  // 2) まちがった合鍵 → ふつうの日本語のエラー。保存しない
  await connect(phone, 'github_pat_WRONG_' + 'q'.repeat(50));
  const bad = await waitStatus(phone.page, /合鍵が使えません/);
  ok(/合鍵が使えません/.test(bad), 'まちがった合鍵: 「合鍵が使えません…」と出る: ' + bad);
  ok(await phone.page.evaluate(() => !localStorage.getItem('c3d.gh.token_stg')), 'まちがった合鍵は保存しない');
  ok(!data(), 'まちがった合鍵では何も書かない');

  // 3) 正しい合鍵でつなぐ → 控えが自動で残る → 置き場が空なので端末の台帳を上げる
  await connect(phone);
  const st1 = await waitStatus(phone.page, /最終同期/);
  ok(/最終同期/.test(st1) && /GitHubに保存しました/.test(st1), 'スマホ: つないだら保存して「最終同期: 時刻」: ' + st1);
  ok(data() && data().notes.length === 2 && data().format === 'cocomi3d-notes-data', '置き場の notes/data.json に2件（形は cocomi3d-notes-data）');
  await sleep(800);
  const dls = fs.readdirSync(phone.dl);
  ok(dls.some((f) => /^COCOMI3D_before_github_stg_.*\.json$/.test(f)), 'つなぐ前の控えファイルが自動で保存された: ' + dls.join(','));
  ok(await phone.page.evaluate(() => { try { return JSON.parse(localStorage.getItem('c3d.gh.prebackup_stg')).notes.length === 2; } catch (e) { return false; } }), 'つなぐ前の控えは端末にも残っている（2件）');
  ok((await phone.page.$eval('#ghToken', (e) => e.value)) === '', 'つないだ後、合鍵の欄は空に戻る');
  ok((await phone.page.$eval('#ghTokenState', (e) => e.textContent)).includes('保存済み') && !(await phone.page.content()).includes(TOKEN), '画面には「保存済み」だけ。合鍵の文字は画面に出ない');
  await noOverflow(phone.page, 'せってい（つないだ後）');
  await shot(phone.page, 'v5-01-settings-connected');

  // 4) Surface: 自分の件が1つある状態でつなぐ → 両方の件が合わさる（何も消えない）
  const pc = await device(browser, 'surface');
  await newNote(pc.page, 'Surfaceで作った件');
  await connect(pc);
  const st2 = await waitStatus(pc.page, /最終同期/);
  ok(/最終同期/.test(st2), 'Surface: つないで同期: ' + st2);
  const pcNames = (await homeNames(pc.page)).join('|');
  ok(/サイコロ/.test(pcNames) && /ふた付きケース/.test(pcNames) && /Surfaceで作った件/.test(pcNames), 'Surface: スマホの2件＋自分の1件が見える');
  ok(data().notes.length === 3, '置き場は3件');
  await phone.page.reload({ waitUntil: 'networkidle0' }); await sleep(1200);   // 開いたときに自動で読み込む
  ok(/Surfaceで作った件/.test((await homeNames(phone.page)).join('|')), 'スマホ: 開き直すと Surface の件も見える（自動で読み込み）');

  // 5) 葵からのお届け（スマホ）: いちらんにボタン → 中身を見る → 入れる
  await phone.page.click('#navList'); await sleep(600);
  const hb = await phone.page.$eval('#homeInboxBtn', (e) => e.textContent);
  ok(!(await phone.page.$eval('#homeInbox', (e) => e.hidden)) && /葵からのお届けを見る/.test(hb), 'いちらんに「葵からのお届けを見る」: ' + hb);
  await phone.page.click('#homeInboxBtn');
  await phone.page.waitForSelector('#inboxList .inbox-item', { timeout: 8000 });
  const card = await phone.page.$eval('#inboxList .inbox-item', (e) => e.textContent);
  ok(/サイコロ：決めたこと/.test(card) && /入れる先: 「サイコロ」（今ある件に足します）/.test(card), 'お届けの中身と入れる先（今あるサイコロの件）が見える');
  ok(/2\.6mm/.test(card) && /倍率の上限/.test(card) && /次にやることを足す/.test(card), '中身: 目2.6mm・未定「倍率の上限」・次にやることは足す');
  await phone.page.click('#inboxList .inbox-full summary'); await sleep(200);
  const full = await phone.page.$eval('#inboxList .inbox-full', (e) => e.textContent);
  ok(/て」＝もらう、「す」＝はらう/.test(full) && /理由: 目をもう少し大きく/.test(full) && /次: アキヤ: Surface の Bambu Studio/.test(full), '「中身を全部読む」で省略なしの全文（理由・次にやることも）');
  await noOverflow(phone.page, 'お届け');
  await shot(phone.page, 'v5-02-inbox');
  await phone.page.click('#inboxList .inbox-item .btn.primary');
  await phone.page.waitForFunction(() => /入れました|もう入って/.test(document.getElementById('inboxStatus').textContent), { timeout: 10000 }).catch(() => {});
  await sleep(1500);
  const ist = await phone.page.$eval('#inboxStatus', (e) => e.textContent);
  ok(/新しいお届けはありません|入れました/.test(ist), '入れた後: ' + ist);
  const d5 = data();
  const dice = d5.notes.filter((n) => n.name === 'サイコロ');
  ok(dice.length === 1 && dice[0].decisions.some((x) => /2\.6mm/.test(x.text)) && dice[0].open.some((o) => /上限/.test(o.text)), '置き場のサイコロの件に、決めたこと・未定が入った（件は1つのまま）');
  ok(d5.applied_inbox.some((x) => x.id === 'inbox_20261209-2040_dice-2b'), '置き場に「入れた印」（applied_inbox）');
  ok(!gh.files['inbox/20261209-2040-dice-2b.json'], 'お届けのファイルは片づけた（削除）');
  const decCount = dice[0].decisions.length;

  // 6) 二重に入らない: 消せなかった場合を再現（同じファイルがまた置かれている）
  putFile('inbox/20261209-2040-dice-2b.json', FIX);
  await phone.page.click('#btnInboxReload'); await sleep(1500);
  ok((await phone.page.$$('#inboxList .inbox-item')).length === 0, 'スマホ: 同じお届けは「入れた印」があるので出ない');
  await pc.page.reload({ waitUntil: 'networkidle0' }); await sleep(1200);
  await pc.page.goto(BASE + '?noopening=1#inbox', { waitUntil: 'networkidle0' }); await sleep(1500);
  ok((await pc.page.$$('#inboxList .inbox-item')).length === 0, 'Surface: 同じお届けは出ない（置き場の印を読む）');
  // 無い件へのお届けは新しく作る（Surface）
  const fx2 = JSON.parse(FIX); fx2.id = 'inbox_20261209-2100_lid'; fx2.title = 'ふたの件'; fx2.project.name = '小物のふた'; fx2.import.note = '小物のふた';
  putFile('inbox/20261209-2100-lid.json', JSON.stringify(fx2));
  await pc.page.click('#btnInboxReload'); await pc.page.waitForSelector('#inboxList .inbox-item', { timeout: 8000 });
  ok(/新しく作ります/.test(await pc.page.$eval('#inboxList .inbox-item', (e) => e.textContent)), 'Surface: 無い件へのお届けは「新しく作ります」');
  await pc.page.click('#inboxList .inbox-item .btn.primary'); await sleep(2500);
  ok(data().notes.some((n) => n.name === '小物のふた') && data().notes.filter((n) => n.name === 'サイコロ')[0].decisions.length === decCount, '小物のふたの件ができた・サイコロは二重に入っていない');
  ok(/サイコロ/.test((await homeNames(pc.page)).join('|')), 'Surface でもサイコロの件が見える');

  // 7) ぶつかったとき: 読んだ後に別の端末が先に保存 → 読み直して合わせる（上書きしない）
  await newNote(phone.page, 'スマホで足した件');
  gh.race = () => {
    const d = data(); d.notes.push({ id: 'note_elsewhere01', schema: 'cocomi3d-note', schema_version: 4, name: 'よその端末で足した件', createdAt: '2026-12-09T12:00:00.000Z', updatedAt: '2026-12-09T12:00:00.000Z', photos: [], prints: [], decisions: [] });
    putFile('notes/data.json', JSON.stringify(d));
  };
  await settings(phone.page);
  await phone.page.click('#btnGhPush');
  const st7 = await waitStatus(phone.page, /読み直して合わせました|保存しました/);
  ok(/読み直して合わせました/.test(st7), 'ぶつかったら読み直して保存: ' + st7);
  const names7 = data().notes.map((n) => n.name);
  if (!(names7.includes('スマホで足した件') && names7.includes('よその端末で足した件'))) console.log('DEBUG names7', JSON.stringify(names7), st7);
  ok(names7.includes('スマホで足した件') && names7.includes('よその端末で足した件'), '置き場に両方の件が残った（黙って上書きしない）');
  ok(gh.log.filter((x) => x.method === 'PUT' && /data\.json/.test(x.url)).some((x) => JSON.parse(x.body).sha), '保存は sha つき（前の版を確かめて書く）');

  // 8) 合鍵が外に出ていない
  const allText = JSON.stringify(gh.files) + gh.log.map((x) => x.url + x.body).join('');
  ok(!allText.includes(TOKEN) && !allText.includes('github_pat_'), '置き場のファイル・コミットの説明・URLに合鍵が入っていない');
  ok(gh.log.every((x) => !/token|github_pat/i.test(x.url)), 'URL に合鍵がない');

  // 9) 合鍵を消す
  await settings(phone.page);
  await phone.page.$eval('#ghSetup', (e) => { e.open = true; });
  await phone.page.click('#btnGhForget'); await sleep(400);
  ok(await phone.page.evaluate(() => !localStorage.getItem('c3d.gh.token_stg')), '「合鍵を消す」で端末から消えた');
  ok(/合鍵を消しました|つないでいません/.test(await status(phone.page)), '状態の行も変わる: ' + await status(phone.page));
  ok((await homeNames(phone.page)).length >= 4, '台帳はこの端末に残っている（オフラインの控え）');
  await shot(phone.page, 'v5-03-forgot');

  // 10) サービスワーカー: 自分のキャッシュだけ
  const caches = await phone.page.evaluate(async () => { await navigator.serviceWorker.ready; await new Promise((r) => setTimeout(r, 800)); return caches.keys(); });
  ok(caches.every((c) => c.indexOf('c3dnote-stg-') === 0) && caches.includes('c3dnote-stg-v0.5.0-stg'), 'キャッシュは c3dnote-stg-v0.5.0-stg（自分のだけ）: ' + caches.join(','));

  const errs = phone.errors.concat(pc.errors);
  ok(errs.length === 0, 'ページのエラーなし' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} 件失敗` : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
