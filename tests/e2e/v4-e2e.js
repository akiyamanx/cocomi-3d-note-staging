// e2e v0.4.0（台帳型）: いちらん → まとめ → いきさつ → 部品とつなぎ目・見た目 → 寸法カード → 試作の号 → 比べる（縦カード）
//  → 葵からの取り込み文（読み取り→確認→取り込む→取り消す）→ 葵に見せる → 写真 → せってい。スマホ幅(390px)の画面も撮る。
// 使い方: NODE_PATH=<puppeteer-core がある node_modules> BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/v4-e2e.js [shotsDir]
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
const VP = { width: 390, height: 844, deviceScaleFactor: 2 };
// ページ全体を撮る（下のナビが途中に重ならないよう、画面の高さをページの高さに合わせて撮る）
async function shot(page, name, full) {
  if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true });
  await page.evaluate(() => document.getElementById('toast').classList.remove('show'));
  await sleep(250);
  if (full) {
    const h = await page.evaluate(() => Math.min(6000, Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)));
    await page.setViewport(Object.assign({}, VP, { height: h })); await sleep(250);
    await page.screenshot({ path: path.join(SHOTS, name + '.png') });
    await page.setViewport(VP); await sleep(150);
  } else await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}
async function typeInto(page, sel, text) {
  await page.click(sel); await page.$eval(sel, (e) => e.select());
  await page.keyboard.press('Backspace'); await page.keyboard.type(text);
}
async function noOverflow(page, what) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth }));
  ok(r.sw <= r.w + 1, what + ' がスマホ幅で横にはみ出さない（' + r.sw + '/' + r.w + '）');
}
async function tab(page, t) { await page.click('#tab-' + t); await page.waitForSelector('#panel' + { top: 'Top', log: 'Log', goal: 'Goal', parts: 'Parts', dims: 'Photos', checks: 'Checks', trial: 'Trial', compare: 'Compare', calc: 'Calc', gallery: 'Gallery', spec: 'Spec', aoi: 'Aoi' }[t] + ':not([hidden])'); await sleep(150); }
const cur = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.C3DApp.current())));

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--lang=ja-JP'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.type() + ':' + d.message().slice(0, 40)); d.type() === 'prompt' ? d.accept('テストの取り消し理由') : d.accept(); });
  await page.setViewport(VP);
  await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
  ok((await page.$eval('#verText', (e) => e.textContent)).includes('v0.6.0-stg'), '画面の版が v0.6.0-stg');
  ok(await page.$('#tab-wizard') === null && await page.$('#panelWizard') === null, '長い質問の流れ（ウィザード）はない');
  ok(await page.$eval('#bottomNav', (e) => getComputedStyle(e).position === 'fixed'), '下のナビ（いちらん・この件・写真・せってい）がある');

  // 1) 練習サンプル → いちらん
  await page.click('#btnSample');
  await page.waitForSelector('#screenNote:not([hidden])'); await page.waitForSelector('#panelTop:not([hidden])');
  ok(true, 'サンプルは「まとめ」から始まる');
  await page.click('#navList'); await page.waitForSelector('#noteList .pitem'); await sleep(300);
  const item = await page.$eval('#noteList .pitem', (e) => e.textContent);
  ok(item.includes('第1号 印刷待ち') && item.includes('次：') && item.includes('アキヤ'), 'いちらんに 状態（第1号 印刷待ち）と 次にやること が出る');
  ok(await page.$eval('#noteList .pitem .lthumb img, #noteList .pitem img', (e) => !!e).catch(() => false), 'いちらんにサムネイルが出る');
  ok((await page.$eval('#homeFilter', (e) => e.textContent)).includes('ぜんぶ 1'), 'しぼりこみ（ぜんぶ / やり取り中 / 完成）に件数');
  await noOverflow(page, 'いちらん');
  await shot(page, 'v4-01-home', true);

  // 2) まとめ
  await page.evaluate(() => document.querySelector('#noteList .pitem').click());
  await page.waitForSelector('#panelTop:not([hidden])'); await sleep(200);
  ok(await page.$eval('#noteStatus', (e) => e.textContent.includes('印刷待ち')), '見出しに状態のバッジ');
  ok((await page.$$('#topEssentials li.done')).length === 5, 'サンプルは5つの必須チェックがそろっている');
  await page.type('#nxText', '<img src=x onerror="window.__xss=1">ふたの色を決める');
  await page.click('#nxAdd'); await sleep(150);
  ok(await page.evaluate(() => !window.__xss && document.querySelectorAll('#topNext img').length === 0), '次にやることの文字はHTMLとして解釈されない');
  ok((await cur(page)).next.length === 2, '次にやることを足せる');
  await page.click('#nx_0'); await sleep(150);
  ok((await cur(page)).next[0].done === true, '次にやることに「できた」を付けられる');
  await noOverflow(page, 'まとめ');
  await shot(page, 'v4-02-top', true);

  // 3) いきさつ
  await tab(page, 'log');
  ok((await page.$$('#logList li')).length === 2, 'サンプルのいきさつ2件');
  await page.click('#logAdd > summary'); await sleep(100);
  await page.select('#lgWho', 'other'); await sleep(50);
  ok(await page.$eval('#lgWhoName', (e) => !e.closest('.field, label, div').hidden), '「その他」を選ぶと名前の欄が出る');
  await page.type('#lgWhoName', 'ほかのAI');
  await page.select('#lgKind', 'advice');
  await page.type('#lgText', 'すき間は 0.4mm くらいがよい（未確認）');
  await page.type('#lgWhy', 'PLA の目安');
  await page.click('#lgAdd'); await sleep(200);
  const top = await page.$eval('#logList li:first-child', (e) => e.textContent);
  ok(top.includes('ほかのAI') && top.includes('助言') && top.includes('PLA の目安'), 'いきさつを足すと、だれ・種類・理由つきで一番上に出る');
  await page.click('#logList li:first-child .btn'); await sleep(200);
  const n3 = await cur(page);
  ok(n3.decisions.length === 3 && n3.decisions.some((d) => d.voided && d.voidWhy === 'テストの取り消し理由'), '取り消しは消さずに線を引く（理由つき）');
  ok(await page.$eval('#logList li.voided', (e) => !!e), '取り消したいきさつは線つきで残る');
  await page.click('#logList + * , .filter [data-kind="decide"]').catch(() => {});
  await page.click('[data-kind="decide"]'); await sleep(150);
  ok((await page.$$('#logList li')).length === 2, '種類でしぼれる（決めた 2件）');
  await page.click('[data-kind="all"]'); await sleep(150);
  await noOverflow(page, 'いきさつ');
  await page.click('#logAdd > summary'); await sleep(100);
  await shot(page, 'v4-03-log', true);

  // 4) 部品とつなぎ目・見た目
  await tab(page, 'parts');
  ok((await page.$$('#partList .card, #partList > *')).length === 2, '部品2つ（箱・ふた）');
  const jt = await page.$eval('#jointList', (e) => e.textContent);
  ok(jt.includes('箱 ⇔ ふた') && jt.includes('0.4mm') && jt.includes('ちょうどいい'), 'つなぎ目に すき間 0.4mm と「ちょうどいい」');
  await page.click('#lkOn'); await sleep(150);
  await page.type('#lk_mood', 'まるくて、ちょっとねむそう');
  await sleep(100);
  ok((await cur(page)).look.mood.includes('ねむそう'), '見た目の欄に書ける');
  await noOverflow(page, '部品とつなぎ目');
  await shot(page, 'v4-04-parts', true);

  // 5) 寸法カード
  await tab(page, 'dims');
  ok((await page.$$('#dimSummary .dimc')).length === 2, '寸法カード2枚');
  const dimTxt = await page.$eval('#dimSummary', (e) => e.textContent);
  ok(dimTxt.includes('変えちゃダメ') && dimTxt.includes('相談すれば変えてOK') && dimTxt.includes('仮定') && dimTxt.includes('計算'), '寸法カードに 変えてよさ・出どころ のタグ');
  await noOverflow(page, '寸法');
  await shot(page, 'v4-05-dims', true);

  // 6) 試作の号
  await tab(page, 'trial');
  await typeInto(page, '#trp_0_measuredMm', '59.7');
  await typeInto(page, '#trp_1_measuredMm', '59.8');
  await page.select('#trf_verdict', 'near'); await sleep(500);
  ok(await page.$eval('#noteStatus', (e) => e.textContent.includes('補正中')), '測った値を入れると状態が「補正中」に（自動）');
  await page.click('#trAdd'); await sleep(250);
  ok((await cur(page)).prints[0].lockedAt, '次の号をつくると前の号は固定（🔒）');
  ok(await page.$eval('.pv-list', (e) => e.textContent.includes('第1号') && e.textContent.includes('🔒')), '号カードに 🔒 が出る');
  await page.evaluate(() => window.scrollTo(0, 0));
  await noOverflow(page, '試作');
  await shot(page, 'v4-06-trial', true);

  // 7) 葵からの取り込み文（第2号の結果と寸法②の補正）
  await tab(page, 'aoi');
  const IMPORT = '葵です。第2号の結果をまとめたよ。\n```json\n' + JSON.stringify({
    cocomi3d_import: 1, note: 'ふたがはまる小物ケース（練習）',
    decisions: [{ who: '澪', kind: 'advice', text: '第2号のすき間は合格の範囲', why: '測った差が 0.1mm 以内' }],
    dims: [{ no: 2, value: 59.5, why: '第1号が少しきつかった' }],
    prints: [{ no: 2, points: [{ dimNo: 1, label: '箱の内のり', measuredMm: 60.0 }, { dimNo: 2, label: 'ふたの外のり', measuredMm: 59.5 }], verdict: 'pass' }],
    next: [{ who: 'アキヤ', text: '色ちがいでもう1個刷る' }]
  }, null, 1) + '\n```';
  await page.$eval('#aoiIn', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, IMPORT);
  const before = await cur(page);
  await page.click('#aoiParse'); await sleep(200);
  const pv = await page.$eval('#aoiPreview', (e) => e.textContent);
  ok(pv.includes('こう変わります') && pv.includes('寸法② を直す') && pv.includes('第2号の記録') && pv.includes('いきさつを足す'), '読み取ると、何が変わるかを先に見せる');
  ok(JSON.stringify(await cur(page)) === JSON.stringify(before), '読み取っただけではノートは変わらない');
  await shot(page, 'v4-07-import-preview', true);
  await page.click('#aoiApply'); await sleep(400);
  const af = await cur(page);
  const d2 = af.photos[0].dims.find((d) => d.no === 2);
  ok(d2.value === 59.5 && af.prints[1].verdict === 'pass' && af.prints[1].points[1].measuredMm === 59.5, '取り込むと、寸法②・第2号の結果が入る');
  ok(af.decisions.some((d) => d.kind === 'fix' && d.text.includes('59.6mm → 59.5mm')) && af.decisions.some((d) => d.text.includes('取り込み文を取り込んだ')), '寸法を直したことと、取り込んだことがいきさつに残る');
  ok(af.prints[0].points[0].measuredMm === 59.7, '固定した第1号は上書きしない');
  ok(await page.$eval('#noteStatus', (e) => e.textContent.includes('完成')), '第2号が合格なので状態が「完成」に（自動）');
  const raw = await page.evaluate((id) => window.C3DDB.getNote(id), af.id);
  ok(raw.schema_version === 4 && raw.photos[0].dims[1].value === 59.5, '取り込んだ内容が保存される（schema 4）');
  await page.click('#aoiUndo'); await sleep(400);
  const un = await cur(page);
  ok(un.photos[0].dims[1].value === 59.6 && un.prints[1].verdict !== 'pass' && un.decisions.length === before.decisions.length, '「さっきの取り込みを取り消す」で前にもどる');
  // もう一度取り込んでおく（スクショ用）
  await page.$eval('#aoiIn', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, IMPORT);
  await page.click('#aoiParse'); await sleep(150); await page.click('#aoiApply'); await sleep(400);
  // 変えちゃダメの寸法は確認つき・壊れた文は断る
  const nd = dialogs.length;
  await page.$eval('#aoiIn', (e) => { e.value = '{"cocomi3d_import":1,"dims":[{"no":1,"value":61}]}'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#aoiParse'); await sleep(150);
  ok((await page.$eval('#aoiPreview', (e) => e.textContent)).includes('変えちゃダメ'), '「変えちゃダメ」の寸法を変える取り込み文には注意が出る');
  await page.click('#aoiCancel'); await sleep(100);
  ok(dialogs.length === nd && (await cur(page)).photos[0].dims[0].value === 60, '「やめる」で何も変わらない');
  await page.$eval('#aoiIn', (e) => { e.value = '{"cocomi3d_import":1, "dims": ['; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#aoiParse'); await sleep(150);
  ok((await page.$eval('#aoiPreview', (e) => e.textContent)).includes('読み取れませんでした'), '壊れた取り込み文は断る');
  await page.$eval('#aoiIn', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#aoiParse'); await sleep(100);
  // 葵に見せる
  const sum = await page.$eval('#aoiSummary', (e) => e.textContent);
  ok(sum.includes('# 台帳のまとめ') && sum.includes('5つの必須チェック') && sum.includes('第2号') && sum.includes('いきさつ'), '「葵に見せる」まとめに 状態・必須チェック・試作・いきさつ');
  ok(!/data:image|base64/.test(sum), 'まとめに写真のデータは入らない');
  await page.evaluate(() => window.scrollTo(0, 0));
  await noOverflow(page, '葵とやりとり');
  await shot(page, 'v4-08-aoi', true);

  // 8) 比べる（縦のカード）
  await tab(page, 'compare');
  ok((await page.$$('#trCompare .vs')).length === 2, '比べる: 測る場所ごとの縦カード');
  const cmp = await page.$eval('#trCompare', (e) => e.textContent);
  ok(cmp.includes('第1号') && cmp.includes('第2号') && cmp.includes('差'), '比べるカードに 号ごとの 設計・測った・差');
  const clip = await page.evaluate(() => Array.from(document.querySelectorAll('#trCompare .vs')).every((c) => c.scrollWidth <= c.clientWidth + 1 && c.getBoundingClientRect().right <= innerWidth + 1));
  ok(clip, '比べるカードの中身が切れない（スマホ幅）');
  await noOverflow(page, '比べる');
  await shot(page, 'v4-09-compare', true);

  // 9) 写真（取り込むと小さくして保存）
  await tab(page, 'gallery');
  const ph0 = (await page.$$('#galGrid .ph')).length;
  await (await page.$('#galPick')).uploadFile(path.join(FIX, 'sample-front.jpg'));
  await page.waitForFunction((n) => document.querySelectorAll('#galGrid .ph').length > n, { timeout: 8000 }, ph0).then(() => ok(true, '写真タブから写真を足せる'), () => ok(false, '写真タブから写真を足せる'));
  const big = await page.evaluate(async () => {
    const n = window.C3DApp.current(); const p = n.photos[n.photos.length - 1];
    return { w: p.width, h: p.height };
  });
  ok(Math.max(big.w, big.h) <= 1600, '写真は長い辺 1600px 以下で保存（' + big.w + '×' + big.h + '）');
  await noOverflow(page, '写真');
  await shot(page, 'v4-10-photos', true);

  // 10) いちらん（完成）・せってい
  await page.click('#navList'); await page.waitForSelector('#noteList .pitem'); await sleep(300);
  ok((await page.$eval('#homeFilter', (e) => e.textContent)).includes('完成 1'), 'いちらんの「完成」に1件');
  await page.click('#homeFilter [data-filter="active"]'); await sleep(200);
  ok((await page.$$('#noteList .pitem')).length === 0, '「やり取り中」でしぼると完成した件は出ない');
  await page.click('#homeFilter [data-filter="all"]'); await sleep(200);
  await page.click('#navSet'); await page.waitForSelector('#screenSettings:not([hidden])'); await sleep(200);
  const set = await page.$eval('#screenSettings', (e) => e.textContent);
  ok(set.includes('GitHubに保存') && set.includes('つないでいません') && (await page.$eval('#ghRepo', (e) => e.value)) === 'akiyamanx/cocomi-3d-notes-data', 'せっていに GitHubに保存（まだつないでいない・置き場の名前は入っている）');
  ok(!/github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{20,}/.test(await page.content()), '画面にキーらしき文字はない（説明の「github_pat_ で始まる」は除く）');
  await noOverflow(page, 'せってい');
  await shot(page, 'v4-11-settings', true);
  // 再読み込みしても残る
  await page.reload({ waitUntil: 'networkidle0' });
  await page.click('#navList'); await page.waitForSelector('#noteList .pitem'); await sleep(300);
  ok((await page.$eval('#noteList .pitem', (e) => e.textContent)).includes('完成'), '再読み込みしても状態が残る');

  ok(errors.length === 0, 'ページのエラー・通信失敗なし' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} 件失敗` : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
