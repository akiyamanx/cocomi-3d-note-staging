// e2e: ノート作成 → 写真 → 矢印で寸法 → 質問 → ZIP保存 → 再読み込みで残っているか → バックアップ往復。
// 使い方: NODE_PATH=<puppeteer-core と jszip がある node_modules> BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/flow-e2e.js [shotsDir] [sampleZipOut]
'use strict';
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const os = require('os');
const JSZip = require(path.resolve(__dirname, '../../vendor/jszip.min.js'));
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const SHOTS = process.argv[2] || '';
const SAMPLE_OUT = process.argv[3] || '';
const FIX = path.resolve(__dirname, '../fixtures');
let fails = 0;
function ok(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const vp = page.viewport();
  await sleep(250);
  await page.screenshot({ path: path.join(SHOTS, `${name}-${vp.width}x${vp.height}.png`) });
}
async function scr(page, ix, iy) {
  return page.evaluate((ix, iy) => {
    const s = window.C3DEditor.state(); const r = s.canvas.getBoundingClientRect();
    return { x: r.left + ix * s.view.scale + s.view.ox, y: r.top + iy * s.view.scale + s.view.oy };
  }, ix, iy);
}
async function drawArrow(page, x1, y1, x2, y2) {
  const a = await scr(page, x1, y1), b = await scr(page, x2, y2);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
  await page.mouse.up();
  await page.waitForSelector('#dimSheet:not([hidden])', { timeout: 3000 });
}
async function fillSheet(page, d) {
  await sleep(80); await page.type('#dsValue', d.value);
  await page.click(`#dsKinds input[value="${d.kind}"]`);
  await page.click(`#dsSource input[value="${d.source || 'measured'}"]`);
  await page.click(`#dsFlex input[value="${d.prio === 'ai' ? 'ask' : 'fixed'}"]`);
  await page.select('#dsTool', d.tool);
  await page.click('#dsMemo', { clickCount: 3 }); await page.type('#dsMemo', d.memo);
  if (d.shot) await shot(page, d.shot);
  await page.click('#dsSave');
  await page.waitForSelector('#dimSheet[hidden]', { timeout: 3000 });
}
async function clickText(page, sel, text) {
  const ok2 = await page.evaluate((sel, text) => {
    const b = Array.from(document.querySelectorAll(sel)).find((x) => x.textContent.trim() === text);
    if (!b) return false; b.click(); return true;
  }, sel, text);
  if (!ok2) throw new Error('見つからない: ' + sel + ' ' + text);
  await sleep(60);
}
async function curQ(page) { return page.$eval('#wzTitle', (e) => e.textContent); }
async function waitFile(dir, re, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const f = fs.readdirSync(dir).find((x) => re.test(x) && !/\.crdownload$/.test(x));
    if (f) { await sleep(200); return path.join(dir, f); }
    await sleep(150);
  }
  return null;
}

(async () => {
  const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'c3d-dl-'));
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--lang=ja-JP'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  const cdp = await page.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 2, isMobile: false, hasTouch: false });
  await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
  ok(await page.$eval('#stagingBanner', (e) => e.textContent.includes('お試し')), 'お試し帯が出ている');
  ok(await page.evaluate(() => window.C3DProfile.dbName) === 'Cocomi3DNoteDB_stg', 'DB名がお試し版用 (Cocomi3DNoteDB_stg)');
  ok(await page.$eval('#noteEmpty', (e) => !e.hidden), '空のときの案内が出る');
  await shot(page, '01-home-empty');

  // 1) ノート作成（長い名前・記号も入れる。HTMLとして解釈されないこと）
  const NAME = SAMPLE_OUT ? 'STS3215サーボのブラケット（例）' : 'STS3215サーボのブラケット（例）<b>x</b>';
  await page.type('#newNoteName', NAME);
  await page.click('#btnNewNote');
  await page.waitForSelector('#screenNote:not([hidden])');
  ok(await page.$eval('#noteName', (e) => e.value) === NAME, 'ノートが開き、名前がそのまま入っている');
  ok(await page.$eval('#panelGoal', (e) => !e.hidden), '新しいノートは「1 合格条件」から始まる');
  await page.click('#tab-photos'); await page.waitForSelector('#panelPhotos:not([hidden])');
  ok(await page.$eval('#photoEmpty', (e) => !e.hidden), '写真なしの案内が出る');

  // 2) 写真（2枚）
  const input = await page.$('#inPick');
  await input.uploadFile(path.join(FIX, 'sample-front.jpg'), path.join(FIX, 'sample-side.jpg'));
  await page.waitForFunction(() => document.querySelectorAll('#photoList .photo-card').length === 2, { timeout: 10000 });
  ok(true, '写真2枚を追加できた');
  await page.select('#photoList li:nth-child(1) select', 'sketch');
  await page.select('#photoList li:nth-child(2) select', 'side');

  // 3) 矢印で寸法（1枚目）
  await page.click('#photoList li:nth-child(1) .btn.primary');
  await page.waitForSelector('#screenEditor:not([hidden])');
  await sleep(200);
  await shot(page, '03-editor-empty');
  await drawArrow(page, 300, 250, 1300, 250);
  await fillSheet(page, { value: '45.2', kind: 'outer', prio: 'must', tool: 'caliper', memo: '例: サーボ本体の長さ（実物は未計測）', shot: '04-dim-sheet' });
  await drawArrow(page, 1360, 300, 1360, 820);
  await fillSheet(page, { value: '24.7', kind: 'outer', prio: 'must', tool: 'caliper', memo: '例: サーボ本体の幅' });
  await drawArrow(page, 360, 760, 1240, 760);
  await fillSheet(page, { value: '49.5', kind: 'pitch', prio: 'must', tool: 'caliper', memo: '例: 取付穴の中心から中心' });
  // 小さい穴は拡大してから（ホイールで穴の上を拡大）
  const h = await scr(page, 360, 360);
  await page.mouse.move(h.x, h.y);
  for (let i = 0; i < 8; i++) { await page.mouse.wheel({ deltaY: -120 }); await sleep(30); }
  const zoomed = await page.evaluate(() => { const s = window.C3DEditor.state(); return s.view.scale / s.fit; });
  ok(zoomed > 2.5, '拡大できる（' + zoomed.toFixed(1) + '倍）');
  await drawArrow(page, 338, 360, 382, 360);
  await fillSheet(page, { value: '3.4', kind: 'hole', prio: 'must', tool: 'caliper', memo: '例: M3ネジの通し穴' });
  await page.click('#edFit');
  await shot(page, '05-editor-arrows');
  // 取り消し: 短すぎる線は作られない
  const before = await page.evaluate(() => window.C3DApp.current().dimSeq);
  const t = await scr(page, 800, 600);
  await page.mouse.move(t.x, t.y); await page.mouse.down(); await page.mouse.move(t.x + 3, t.y + 2); await page.mouse.up();
  ok(await page.evaluate(() => window.C3DApp.current().dimSeq) === before, 'ちょっと触っただけでは矢印が増えない');
  // 数値エラー
  await drawArrow(page, 420, 420, 420, 700);
  await page.type('#dsValue', 'abc');
  await page.click('#dsSave');
  ok((await page.$eval('#dsErr', (e) => e.textContent)).includes('数字'), '数字以外はエラー表示');
  await page.click('#dsDelete');
  await page.waitForSelector('#dimSheet[hidden]');
  ok(await page.evaluate(() => window.C3DApp.current().dimSeq) === before, '新しい矢印の取り消しで番号が戻る');
  await page.click('#edBack');
  await page.waitForSelector('#screenNote:not([hidden])');

  // 2枚目
  await page.click('#photoList li:nth-child(2) .btn.primary');
  await page.waitForSelector('#screenEditor:not([hidden])');
  await sleep(200);
  await drawArrow(page, 400, 230, 520, 230);
  await fillSheet(page, { value: '3', kind: 'depth', prio: 'ai', tool: 'ruler', memo: '例: 板の厚み（おまかせ）' });
  await drawArrow(page, 1330, 260, 1330, 1010);
  await fillSheet(page, { value: '35', kind: 'outer', prio: 'ai', tool: 'ruler', memo: '例: 全体の高さの目安' });
  // 既存の寸法を下の一覧から開いて直せる
  await clickText(page, '#edDimList button', '⑥ 35mm 外側（相談OK）');
  await page.waitForSelector('#dimSheet:not([hidden])');
  await sleep(100); await page.type('#dsValue', '35.0');
  await page.click('#dsSave');
  await page.waitForSelector('#dimSheet[hidden]');
  ok(await page.evaluate(() => window.C3DApp.current().photos[1].dims[1].value) === 35, '既存の寸法を開いて数値を直せる（全選択して上書き）');
  await page.click('#edBack');
  await page.waitForSelector('#screenNote:not([hidden])');
  const dimRows = await page.$$eval('#dimSummary .dim-row', (r) => r.length);
  ok(dimRows === 6, '寸法の一覧に6つ（' + dimRows + '）');
  await shot(page, '02-photos-dims');

  // 4) 質問（新しい質問も通る）
  await page.click('[data-goto="wizard"]');
  await page.waitForSelector('#panelWizard:not([hidden])');
  ok((await curQ(page)) === 'これは何の部品？', '最初の質問');
  await clickText(page, '#wzChoices .choice', '取り付け台・ブラケット');
  await page.type('#wzText', '例: ここちゃんロボットの肩にSTS3215を固定する台');
  await shot(page, '06-wizard-q1');
  await page.click('#wzNext');
  ok((await curQ(page)) === 'この部品は本当に要る？', '2番目は「本当に要る？」');
  await clickText(page, '#wzChoices .choice', '隣の部品とまとめて1個にしたい');
  await shot(page, '06b-wizard-needpart');
  await page.click('#wzNext');
  await clickText(page, '#wzChoices .choice', 'サーボ・モーター');
  await clickText(page, '#wzChoices .choice', '板・フレーム');
  await clickText(page, '#wzChoices .choice', 'ワイヤー・糸');
  await page.type('#wzText', 'STS3215サーボ（例）');
  await page.click('#wzNext');
  ok((await curQ(page)).startsWith('どうやって留める'), '「何に付ける」の次は留め方');
  await clickText(page, '#wzChoices .choice', 'ネジで留める');
  await clickText(page, '#wzChoices .choice', 'ナットを部品に埋め込む');
  await page.click('#wzNext');
  ok((await curQ(page)) === 'ネジの太さは？', 'ネジを選ぶとネジの質問が出る');
  await clickText(page, '#wzChoices .choice', 'M3');
  await clickText(page, '#wzDims .chip', '④ 3.4mm 穴径');
  await page.type('#wzText', '例: M3×8 を4本');
  await shot(page, '07-wizard-dims');
  await page.click('#wzNext');
  await clickText(page, '#wzChoices .choice', '穴に通して反対側のナットで留める（通し穴）');
  await page.click('#wzNext');
  ok((await curQ(page)) === 'この部品は動く？', '動きの質問');
  await clickText(page, '#wzChoices .choice', '回る（関節など）');
  await page.click('#wzNext');
  ok((await curQ(page)).startsWith('この部品はロボットのどのあたり'), '位置の質問');
  await clickText(page, '#wzChoices .choice', '先（指先・足先）');
  await page.type('#wzText', '20gまで');
  await page.click('#wzNext');
  ok((await curQ(page)) === 'どのくらい動く？', '回るなら範囲の質問');
  await page.type('#wzText', '0〜90°');
  await page.click('#wzNext');
  ok((await curQ(page)).startsWith('指がはさまりそう'), '動くなら「はさまる？」の質問');
  await clickText(page, '#wzChoices .choice', '関節のすき間');
  await page.click('#wzNext');
  ok((await curQ(page)) === '力はかかる？', '力の質問');
  await clickText(page, '#wzChoices .choice', 'ワイヤーや糸で強く引っ張られる');
  await page.click('#wzNext');
  ok((await curQ(page)).startsWith('力の向きと大きさ'), '力がかかると向きの質問が出る');
  await clickText(page, '#wzChoices .choice', '引っ張り');
  await clickText(page, '#wzChoices .choice', '曲げ');
  await page.type('#wzText', '例: 腕の重さ 300g くらい');
  await page.click('#wzNext');
  ok((await curQ(page)).startsWith('いちばん強い力は、刷るとき'), '積み重ねの向きの質問');
  await clickText(page, '#wzChoices .choice', '同じ（上下に引っ張る・曲げる）');
  await shot(page, '07b-wizard-layer');
  await page.click('#wzNext');
  ok((await curQ(page)).startsWith('ワイヤー（糸）の材質と太さ'), 'ワイヤーの質問');
  await clickText(page, '#wzChoices .choice', 'ダイニーマなどの高強度ひも（UHMWPE）');
  await page.type('#wzText', '0.5mm');
  await page.click('#wzNext');
  await clickText(page, '#wzChoices .choice', '少し（0.5mmくらい）');
  await clickText(page, '#wzDims .chip', '① 45.2mm 外側');
  await page.click('#wzNext');
  ok((await curQ(page)).startsWith('はめあい'), 'ナット埋め込みならはめあいの質問');
  await page.click('#wzUnknown');
  ok(await page.$eval('#wzUnknown', (e) => e.getAttribute('aria-pressed')) === 'true', '「わからない・AIに任せる」を押せる');
  await page.click('#wzNext');
  ok((await curQ(page)).startsWith('熱くなる所'), '熱の質問');
  await clickText(page, '#wzChoices .choice', 'サーボ・モーターの近く');
  await page.click('#wzNext');
  ok((await curQ(page)) === '材料はどれにする？', '材料の質問');
  ok(await page.$eval('#wzExtra', (e) => !e.hidden && e.querySelectorAll('tbody tr, tr').length >= 4), '材料の比べる表が出る');
  await clickText(page, '#wzChoices .choice', 'PLA');
  await shot(page, '07c-wizard-material');
  await page.click('#wzNext');
  await clickText(page, '#wzChoices .choice', '0.4mm（細かい・きれい）');
  await page.click('#wzNext');
  await clickText(page, '#wzChoices .choice', '特になし');
  await page.click('#wzNext');
  ok((await curQ(page)).startsWith('刷るとき、どの面を下'), '下にする面の質問');
  await clickText(page, '#wzChoices .choice', '平らな面がある（それを下に）');
  await page.click('#wzNext');
  await clickText(page, '#wzChoices .choice', '丈夫に');
  await clickText(page, '#wzChoices .choice', 'サポート（支え）を少なく');
  await page.click('#wzNext');
  ok((await curQ(page)) === 'いくつ作る？', '最後の質問');
  await clickText(page, '#wzChoices .choice', '左右ペア（鏡うつし）');
  ok((await page.$eval('#wzNext', (e) => e.textContent)).includes('仕様書'), '最後は「仕様書を見る」ボタン');
  await shot(page, '08-wizard-last');

  // 4b) ③ 計算（お試し）
  await page.click('#tab-calc');
  await page.waitForSelector('#panelCalc:not([hidden])');
  ok(await page.$eval('#cb_result', (e) => e.textContent.includes('結果が出ます')), '数字を入れる前は案内が出る');
  ok(await page.$eval('#panelCalc', (e) => e.textContent.includes('目安')), '計算の画面に「目安」の注意がある');
  await page.click('#cb_example');
  await page.click('#cs_example');
  await page.click('#cg_example');
  const bendTxt = await page.$eval('#cb_result', (e) => e.textContent);
  ok(bendTxt.includes('目安の数字です。試し刷りで確かめてね') && bendTxt.includes('4.72') && bendTxt.includes('0.31'), '曲げの結果（安全率4.72・たわみ0.31mm）と注意文');
  ok(/PLA Basic/.test(bendTxt), '曲げの結果に材料名');
  const svTxt = await page.$eval('#cs_result', (e) => e.textContent);
  ok(svTxt.includes('2.94') && svTxt.includes('15') && svTxt.includes('140'), 'サーボの結果（2.94N·m・15%・140N）');
  const cgTxt = await page.$eval('#cg_result', (e) => e.textContent);
  ok(cgTxt.includes('6600') && cgTxt.includes('7.6') , '重心の結果（6600g・倒れる角度7.6°）');
  // 変えると結果が変わる（Z→XY、静荷重→衝撃）
  await page.click('#cvBend [data-v="along"]');
  ok(await page.$eval('#cb_result', (e) => !e.textContent.includes('4.72')), '向きを変えると結果が変わる');
  await page.click('#cvBend [data-v="weak"]');
  await page.click('#cvBend [data-v="impact"]');
  ok(await page.$eval('#cb_result', (e) => e.textContent.includes('5倍')), '衝撃にすると必要な安全率が5倍');
  await page.click('#cvBend [data-v="static"]');
  // 前提の数字を変える
  await page.evaluate(() => { document.getElementById('cvSettings').open = true; });
  await page.type('#cs_sfStatic', '6');
  ok(await page.$eval('#cb_result', (e) => e.textContent.includes('許していい応力')), '前提を変えても結果が出る');
  ok(await page.$eval('#cb_result', (e) => e.querySelector('.cv-judge.tight') !== null), '安全率6にすると「ぎりぎり」');
  await page.click('#cvResetSettings');
  ok(await page.$eval('#cs_sfStatic', (e) => e.value === ''), '初期値に戻す');
  // おかしい入力
  await page.click('#cb_F', { clickCount: 3 }); await page.type('#cb_F', 'abc');
  ok(await page.$eval('#cb_result', (e) => e.textContent.includes('入力待ち')), '文字を入れると入力待ちに戻る（エラーで止まらない）');
  await page.click('#cb_example');
  await clickText(page, '#cvCog button', '＋ 部品を足す');
  await page.type('#cg_name_1', '指先の部品（例）'); await page.type('#cg_mass_g_1', '20'); await page.type('#cg_x_1', '60'); await page.type('#cg_y_1', '0'); await page.type('#cg_z_1', '600');
  ok(await page.$eval('#cg_result', (e) => e.textContent.includes('部品 2個')), '部品を足すと重心に入る');
  await shot(page, '08b-calc');

  // 5) 仕様書
  await page.click('#cvNext');
  await page.waitForSelector('#panelTrial:not([hidden])');
  await page.click('#tab-spec');
  await page.waitForSelector('#panelSpec:not([hidden])');
  const md = await page.$eval('#specPreview', (e) => e.textContent);
  ok(md.includes('# 部品仕様書: ' + NAME), '仕様書の見出しに名前（文字のまま）');
  ok(await page.$eval('#specPreview', (e) => e.querySelector('b') === null), '名前の <b> がHTMLとして解釈されない');
  ok(md.includes('### 3-1. 変えちゃダメ') && md.includes('| ① | 45.2mm | 外側 | 実測 | 変えちゃダメ |'), '「変えちゃダメ」の寸法の表（出どころ付き）');
  ok(/## 4\. 相談してよい点[\s\S]*寸法 ⑤ 深さ・厚み 3mm（相談すれば変えてOK/.test(md), '「相談すれば変えてOK」の寸法が相談してよい点に入る');
  ok(md.includes('はめあい（入れたときの固さ）は？ → わからない（本人が'), '「わからない」を選んだ質問が相談してよい点に入る');
  ok(md.includes('合格条件 → 未回答（まだ書かれていません') && !md.includes('未回答（おまかせ）'), '未回答は「おまかせ」ではなく「未回答」と出る');
  ok(md.includes('M3 の通し穴は直径3.3〜3.4mm'), 'ネジ穴の注意が自動で付く');
  ok(md.includes('二面幅5.7〜5.9mm'), 'ナット埋め込みの注意');
  ok(md.includes('左右ペア（鏡うつし）の2つ'), '左右ペアのお願い');
  ok(md.includes('ネジ: M3 / 「例: M3×8 を4本」 / 寸法 ④'), '答えに寸法番号が付く');
  ok(md.includes('## 8. 計算の結果（お試し・目安）') && md.includes('目安の数字です。試し刷りで確かめてね'), '仕様書に計算の結果と注意文');
  ok(md.includes('4.72') && md.includes('2.94'), '仕様書に計算の数字が入る');
  ok(/PLA[\s\S]*(熱|57)/.test(md) && md.includes('【推測】'), '熱の注意と【推測】の表示');
  ok(md.includes('## 12. 材料の参考値') && md.includes('## 13. 出典'), '材料の表と出典の節');
  await page.click('#specPreview'); await shot(page, '09-spec');
  await page.click('#btnZip');
  const zipPath = await waitFile(dl, /^COCOMI3D_.*\.zip$/, 15000);
  ok(!!zipPath, 'ZIPが保存された: ' + (zipPath ? path.basename(zipPath) : '-'));
  if (zipPath) {
    const z = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const names = Object.keys(z.files).filter((n) => !z.files[n].dir).sort();
    console.log('     ZIP中身:', names.join(', '));
    const want = ['photos/p01_sketch.jpg', 'photos/p01_sketch_arrows.png', 'photos/p02_side.jpg', 'photos/p02_side_arrows.png', 'spec.json', 'spec.md'];
    ok(JSON.stringify(names) === JSON.stringify(want), 'ZIPの中身がそろっている');
    const sj = JSON.parse(await z.file('spec.json').async('string'));
    ok(sj.schema === 'cocomi3d-spec' && sj.schema_version === 3, 'spec.json に schema_version 3');
    ok(sj.dimensions.length === 6 && JSON.stringify(sj.must_keep) === '[1,2,3,4]' && JSON.stringify(sj.ai_free) === '[5,6]', 'spec.json の寸法と区分');
    const png = await z.file('photos/p01_sketch_arrows.png').async('uint8array');
    ok(png[0] === 0x89 && png[1] === 0x50 && png.length > 20000, '矢印入りPNGが入っている (' + png.length + 'B)');
    const zmd = await z.file('spec.md').async('string');
    ok(zmd.includes('## 7. 注意') && zmd.includes('## 10. 設計部長へのお願い'), 'ZIPの spec.md に注意とお願い');
    ok(sj.calculations && sj.calculations.bend && sj.calculations.bend.ok && Math.abs(sj.calculations.bend.safety_actual - 4.72) < 0.01, 'spec.json の calculations.bend に安全率');
    ok(sj.calculations.note && sj.calculations.note.includes('試し刷り') && sj.materials_reference.items.length === 3 && sj.references.length > 3, 'spec.json に注意文・材料3種・出典');
    ok(sj.cautions.length >= 8 && sj.cautions.every((c) => c.basis && Array.isArray(c.sources)), 'spec.json の注意すべてに basis と sources（' + sj.cautions.length + '件）');
  }

  // 6) 再読み込み
  const noteUrl = page.url();
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('#screenNote:not([hidden])');
  ok(page.url() === noteUrl, '再読み込みしても同じノートが開く');
  await page.click('#tab-photos');
  await page.waitForFunction(() => document.querySelectorAll('#dimSummary .dim-row').length === 6, { timeout: 5000 }).then(() => ok(true, '再読み込み後も寸法6つ'), () => ok(false, '再読み込み後も寸法6つ'));
  await page.click('#tab-wizard');
  await page.waitForSelector('#panelWizard:not([hidden])');
  const sum = await page.$$eval('#wzSummary .a', (a) => a.map((x) => x.textContent));
  ok(sum.some((s) => s.includes('PLA')) && sum.some((s) => s.includes('左右ペア')), '再読み込み後も答えが残る');

  // 7) バックアップ往復（書き出し → ノート削除 → 読み込み）
  await page.click('#btnBackHome');
  await page.waitForSelector('#screenHome:not([hidden])');
  await page.waitForSelector('#noteList .note-item');
  await shot(page, '10-home-list');
  await page.evaluate(() => { document.getElementById('homeTools').open = true; });
  await page.click('#btnBackup');
  const bk = await waitFile(dl, /^COCOMI3D_backup_stg_\d{8}\.json$/, 15000);
  ok(!!bk, 'バックアップが保存された');
  await page.click('#noteList .note-item .btn');
  await page.waitForSelector('#screenNote:not([hidden])');
  await page.click('#btnDeleteNote');
  await page.waitForSelector('#screenHome:not([hidden])');
  await page.waitForFunction(() => !document.getElementById('noteEmpty').hidden, { timeout: 5000 });
  ok(true, 'ノートを削除できた');
  if (bk) {
    await (await page.$('#inRestore')).uploadFile(bk);
    await page.waitForSelector('#noteList .note-item', { timeout: 10000 });
    await page.click('#noteList .note-item .btn');
    await page.waitForSelector('#screenNote:not([hidden])');
    await page.waitForFunction(() => document.querySelectorAll('#dimSummary .dim-row').length === 6, { timeout: 5000 }).then(() => ok(true, 'バックアップから写真・寸法ごと戻る'), () => ok(false, 'バックアップから写真・寸法ごと戻る'));
    const imgOk = await page.waitForFunction(() => { const i = document.querySelector('#photoList img'); return i && i.naturalWidth > 0; }, { timeout: 5000 }).then(() => true, () => false);
    ok(imgOk, '戻した写真が表示できる');
    // 変なファイルは読み込まない
    const badPath = path.join(dl, 'bad.json');
    fs.writeFileSync(badPath, '{"format":"other"}');
    await page.click('#btnBackHome');
    await page.waitForSelector('#screenHome:not([hidden])');
    await (await page.$('#inRestore')).uploadFile(badPath);
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('バックアップではありません'), { timeout: 5000 }).then(() => ok(true, '違うファイルはエラー表示'), () => ok(false, '違うファイルはエラー表示'));
  }

  // 8) PC幅のスクショ
  if (SHOTS) {
    await page.setViewport({ width: 1280, height: 860, deviceScaleFactor: 1 });
    await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
    await shot(page, '11-pc-home');
    await page.click('#noteList .note-item .btn');
    await page.waitForSelector('#screenNote:not([hidden])');
    await sleep(400);
    await shot(page, '12-pc-photos');
    await page.click('#photoList li:nth-child(1) .btn.primary');
    await page.waitForSelector('#screenEditor:not([hidden])');
    await sleep(300);
    await shot(page, '13-pc-editor');
    await page.click('#edBack');
    await page.click('#tab-wizard');
    await sleep(300);
    await shot(page, '14-pc-wizard');
    await page.click('#tab-calc');
    await sleep(300);
    await shot(page, '15-pc-calc');
    await page.click('#tab-spec');
    await sleep(300);
    await shot(page, '16-pc-spec');
  }
  ok(errors.length === 0, 'ページのエラーなし' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  if (SAMPLE_OUT && zipPath) { fs.copyFileSync(zipPath, SAMPLE_OUT); console.log('サンプルZIP:', SAMPLE_OUT); }
  console.log(fails ? `\n${fails} 件失敗` : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
