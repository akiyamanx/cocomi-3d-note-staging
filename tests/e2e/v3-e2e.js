// e2e v0.3.0: 合格条件 → 確かめる → 寸法の出どころ/変えてよさ → 試作記録（第1号・第2号）→ 比べ表 → 仕様書ZIP（号ごと）→ 再読み込み → バックアップ往復 → 古い形の移行。
// 使い方: NODE_PATH=<puppeteer-core がある node_modules> BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/v3-e2e.js [shotsDir]
'use strict';
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const os = require('os');
const JSZip = require(path.resolve(__dirname, '../../vendor/jszip.min.js'));
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const SHOTS = process.argv[2] || '';
const FIX = path.resolve(__dirname, '../fixtures');
let fails = 0;
function ok(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name, full) {
  if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true });
  await page.evaluate(() => document.getElementById('toast').classList.remove('show'));
  await sleep(300);
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: !!full });
}
async function waitFile(dir, re, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const f = fs.readdirSync(dir).find((x) => re.test(x) && !/\.crdownload$/.test(x));
    if (f) { await sleep(200); return path.join(dir, f); }
    await sleep(150);
  }
  return null;
}
async function scr(page, ix, iy) {
  return page.evaluate((ix, iy) => { const s = window.C3DEditor.state(); const r = s.canvas.getBoundingClientRect(); return { x: r.left + ix * s.view.scale + s.view.ox, y: r.top + iy * s.view.scale + s.view.oy }; }, ix, iy);
}
async function typeInto(page, sel, text) {
  await page.click(sel); await page.$eval(sel, (e) => e.select()); // 全部選んでから消す（3回クリックだと選べないことがある）
  await page.keyboard.press('Backspace'); await page.keyboard.type(text);
}
async function setSel(page, sel, v) { await page.select(sel, v); await sleep(60); }
const V2_NOTE = {
  id: 'note_v2old', schema: 'cocomi3d-note', schema_version: 2, name: '古いノート（schema 2・旧試作メモ付き）',
  createdAt: '2026-11-20T00:00:00.000Z', updatedAt: '2026-11-21T00:00:00.000Z', dimSeq: 2,
  photos: [{ id: 'photo_v2a', label: 'front', caption: '', mime: 'image/jpeg', width: 800, height: 600, addedAt: '2026-11-20T00:00:00.000Z',
    dims: [
      { id: 'dim_x', no: 1, x1: 100, y1: 100, x2: 400, y2: 100, value: 20, kind: 'outer', priority: 'must', tool: 'datasheet', memo: '', reason: 'mate', spread: null },
      { id: 'dim_y', no: 2, x1: 100, y1: 200, x2: 400, y2: 200, value: 8, kind: 'hole', priority: 'ai', tool: 'guess', memo: '', reason: '', spread: 0.2 }
    ] }],
  answers: {}, wizardPos: 0, calc: null,
  prints: [{ id: 'oldprint1', date: '2026-11-21T00:00:00.000Z', material: 'PLA', memo: '昔の試し刷りメモ', evil: '<script>' }], revisions: []
};

(async () => {
  const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'c3d-v3-'));
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--lang=ja-JP'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
  let dialogs = 0;
  page.on('dialog', (d) => { dialogs++; d.accept(); });
  const cdp = await page.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.goto(BASE + '?noopening=1', { waitUntil: 'networkidle0' });
  ok((await page.title()).length > 0 && (await page.$eval('#verText', (e) => e.textContent)).includes('v0.4.1-stg'), '画面の版が v0.4.1-stg');

  // 1) サンプルノート → 合格条件
  await shot(page, 'v3-00-home');
  await page.click('#btnSample');
  await page.waitForSelector('#screenNote:not([hidden])');
  await page.waitForSelector('#panelTop:not([hidden])');
  ok(await page.$eval('#panelTop', (e) => !e.hidden), 'サンプルは「まとめ」から始まる');
  await page.click('#tab-goal'); await page.waitForSelector('#panelGoal:not([hidden])');
  ok((await page.$eval('#gaPurpose', (e) => e.value)).includes('ふた付きの箱') && (await page.$$('#gaCriteria li.crit')).length === 3, '合格条件（めあて・場面・基準3つ）が入っている');
  ok(await page.$eval('#noteName', (e) => e.value) === 'ふたがはまる小物ケース（練習）', 'ノート名がサンプルの名前');
  await shot(page, 'v3-01-goal', true);
  // 基準を足して、<script>っぽい文字も入れる（HTMLとして解釈されない）
  await page.click('#gaAddCrit');
  await page.keyboard.type('<img src=x onerror="window.__xss=1"> 角がささらない');
  await sleep(100);
  ok(await page.evaluate(() => !window.__xss && document.querySelectorAll('#gaCriteria img').length === 0), '合格条件の文字はHTMLとして解釈されない');
  ok((await page.$$('#gaCriteria li.crit')).length === 4 && await page.evaluate(() => window.C3DApp.current().brief.criteria[3].text.includes('<img')), '基準を足せる');
  await page.click('#gaCriteria li.crit:last-child .btn.danger'); // 消す（確認ダイアログは自動で承諾）
  await sleep(100);
  ok((await page.$$('#gaCriteria li.crit')).length === 3, '基準を消せる');

  // 2) 確かめる
  await page.click('#tab-checks'); await page.waitForSelector('#panelChecks:not([hidden])');
  ok(await page.$eval('#ckList', (e) => e.textContent.includes('組み立てのチェック')), 'サンプルには組み立てのチェックが入っている');
  ok(await page.$eval('#panelChecks', (e) => e.textContent.includes('強さの確認ではありません') && e.textContent.includes('計算だけでは、安全や長持ちは証明できません')), '「ぶつかり確認≠強さの確認」「計算だけでは証明できない」の注意が出る');
  await page.click('[data-add-check="motion"]'); await page.waitForSelector('#ck_motion_full');
  await typeInto(page, '#ck_motion_range', '0°〜90°');
  await setSel(page, '#ck_motion_full', 'ok'); await setSel(page, '#ck_motion_mid', 'ng');
  await page.click('[data-add-check="load"]'); await page.waitForSelector('#ck_load_dir');
  await typeInto(page, '#ck_load_dir', 'ふたを上に引っぱる');
  ok(await page.$eval('#ckList', (e) => e.textContent.includes('お試し計算とのつながり') && e.textContent.includes('計算だけでは、安全や長持ちは証明できません')), '力がかかるチェックに、お試し計算へのつながりと注意がある');
  ok((await page.$$('[data-add-check]')).length === 0, '3つとも足すと追加ボタンは消える');
  await shot(page, 'v3-02-checks', true);
  await page.click('#ckList .ck-card:nth-child(3) .btn.danger'); await sleep(100); // 「力がかかる」を外す
  ok((await page.$$('[data-add-check="load"]')).length === 1, 'ブロックを外せる（もう一度足せる）');

  // 3) 写真と寸法の出どころ・変えてよさ
  await page.click('#tab-dims'); await page.waitForSelector('#panelPhotos:not([hidden])');
  await page.waitForFunction(() => document.querySelectorAll('#dimSummary .dimc').length === 2);
  const sum = await page.$eval('#dimSummary', (e) => e.textContent);
  ok(sum.includes('変えちゃダメ') && sum.includes('相談すれば変えてOK') && sum.includes('仮定') && sum.includes('計算'), '寸法一覧に「変えてよさ」と「出どころ」が出る');
  ok(await page.$eval('#goalNudge', (e) => e.hidden), '合格条件が入っているので「先に書こう」の案内は出ない');
  await shot(page, 'v3-03-photos-tags', true);
  await page.click('#dimSummary .dimc .btn'); // ①を直す
  await page.waitForSelector('#dimSheet:not([hidden])'); await sleep(200);
  ok(await page.$eval('#dsSource input[value="assumed"]', (e) => e.checked) && await page.$eval('#dsFlex input[value="fixed"]', (e) => e.checked), '寸法①: 出どころ=仮定・変えてよさ=変えちゃダメ が選ばれている');
  await shot(page, 'v3-04-dim-sheet');
  await page.click('#dsSave'); await page.waitForSelector('#dimSheet[hidden]');
  // 何も選ばない寸法 → 未回答
  await sleep(200);
  const a = await scr(page, 100, 470), b = await scr(page, 300, 470);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
  await page.mouse.up();
  await page.waitForSelector('#dimSheet:not([hidden])'); await sleep(150);
  ok(await page.evaluate(() => !document.querySelector('input[name="source"]:checked') && !document.querySelector('input[name="flex"]:checked')), '新しい寸法は、出どころも変えてよさも最初は未選択（おまかせにならない）');
  await page.type('#dsValue', '12');
  await page.click('#dsSave'); await page.waitForSelector('#dimSheet[hidden]');
  ok((await page.$eval('#toast', (e) => e.textContent)).includes('未回答'), '保存の知らせに「未回答」が出る');
  await page.click('#edBack'); await page.waitForSelector('#screenNote:not([hidden])');
  await page.waitForFunction(() => document.querySelectorAll('#dimSummary .dimc').length === 3);
  ok((await page.$eval('#dimSummary', (e) => e.textContent)).includes('出どころ: 未回答') && (await page.$eval('#dimSummary', (e) => e.textContent)).includes('変えてよさ: 未回答'), '一覧にも「未回答」と出る');
  await shot(page, 'v3-05-photos-unanswered', true);

  // 4) 試作の記録（第1号）
  await page.click('#tab-trial'); await page.waitForSelector('#panelTrial:not([hidden])');
  ok(await page.$eval('#trHost', (e) => e.textContent.includes('第1号の記録')) && (await page.$$('#trPoints .tr-point')).length === 2, 'サンプルは第1号の下書き（測る場所2つ）が入っている');
  await shot(page, 'v3-06-trial-1', true);
  await typeInto(page, '#trp_0_measuredMm', '59.7');
  ok(await page.$eval('#trPoints .tr-point:nth-child(1) .tr-diff', (e) => e.textContent) === '−0.3mm', '差が自動で出る（59.7 − 60 = −0.3mm）');
  await typeInto(page, '#trp_1_measuredMm', '59.5');
  ok(await page.$eval('#trPoints .tr-point:nth-child(2) .tr-diff', (e) => e.textContent) === '−0.1mm', '2つ目の差も自動（59.5 − 59.6）');
  await page.type('#trp_0_measuredMm', 'x');
  ok(await page.$eval('#trp_0_measuredMm', (e) => e.getAttribute('aria-invalid') === 'true'), '数字でない値は警告になり、保存されない');
  await typeInto(page, '#trp_0_measuredMm', '59.7');
  await setSel(page, '#trp_0_c', 'print'); await setSel(page, '#trp_1_c', 'design');
  await typeInto(page, '#trp_1_n', 'ふたの外のりを0.2mm小さくする');
  await setSel(page, '#trf_tight', 'tight'); await setSel(page, '#trf_wobble', 'none'); await setSel(page, '#trf_warp', 'some');
  await typeInto(page, '#trf_snag', '押し込む途中の右のかど');
  await setSel(page, '#trf_verdict', 'near');
  await (await page.$('#trPick')).uploadFile(path.join(FIX, 'sample-front.jpg'));
  await page.waitForFunction(() => document.querySelectorAll('#trGallery .tr-fig').length === 1, { timeout: 8000 });
  ok(true, '第1号に写真を足せる');
  const c1 = await page.evaluate(() => window.C3DApp.current().prints[0]);
  ok(c1.points[0].cause === 'print' && c1.points[1].cause === 'design' && c1.feel.tight === 'tight' && c1.feel.snag.includes('右のかど') && c1.verdict === 'near' && c1.photos.length === 1, '第1号の内容がデータに入る（原因は「印刷のくせ」と「設計のすき間」を分けられる）');
  ok(await page.$eval('#trp_0_c', (e) => Array.from(e.options).map((o) => o.textContent).join('|').includes('刷ったら寸法がずれた') && Array.from(e.options).map((o) => o.textContent).join('|').includes('設計のすき間が足りなかった')), '原因の選択肢が2種類に分かれている');

  // 第2号を作る → 第1号は固定
  ok((await page.$$('#trDelete')).length === 1, '第1号（最新・固定前）は消せる');
  await page.click('#trAdd'); await sleep(250);
  ok(await page.$eval('#trHost', (e) => e.textContent.includes('第2号の記録')) && (await page.$$('#trPoints .tr-point')).length === 2, '第2号ができ、測る場所が写される');
  ok(await page.$eval('#trp_0_measuredMm', (e) => e.value === '') && await page.$eval('#trp_0_designMm', (e) => e.value === '60'), '第2号は測った値が空・設計値は前の号から');
  const p1 = await page.evaluate(() => window.C3DApp.current().prints[0]);
  ok(!!p1.lockedAt && p1.points[0].measuredMm === 59.7, '第1号は固定され、測った値はそのまま残る');
  await page.click('[data-print="1"]'); await sleep(200);
  ok(await page.$eval('#tr_material', (e) => e.disabled) && (await page.$$('#trDelete')).length === 0, '固定した第1号は読むだけ・消せない');
  await shot(page, 'v3-07-trial-locked', true);
  await page.click('#trUnlock'); await sleep(200);
  ok(await page.$eval('#tr_material', (e) => !e.disabled), '「直す」で第1号を直せる（確認あり）');
  await typeInto(page, '#tr_orientation', 'ふたも箱も平らな面を下に（直した）');
  const p1b = await page.evaluate(() => window.C3DApp.current().prints[0]);
  ok(p1b.orientation.includes('直した') && p1b.edits.length >= 1 && p1b.edits.length <= 3, '直した記録が残る（' + p1b.edits.length + '件・同じ種類は1回だけ）');
  await page.click('#trUnlock'); await sleep(150);
  ok(await page.$eval('#tr_material', (e) => e.disabled), '固定にもどせる');

  // 第2号: 条件を3か所変える → ヒント
  await page.click('[data-print="2"]'); await sleep(200);
  await typeInto(page, '#tr_material', 'PETG');
  await typeInto(page, '#tr_orientation', 'ふたを立てて刷る');
  await typeInto(page, '#trp_1_designMm', '59.4');
  ok(await page.evaluate(() => window.C3DApp.current().prints[1].points[1].designMm) === 59.4, '設計の値を打ち直せる（途中の「59.」では保存されず、59.4 で保存）');
  ok((await page.$eval('#trHint', (e) => e.textContent)).includes('3 か所') && (await page.$eval('#trHint', (e) => e.textContent)).includes('1〜2か所ずつ'), '3か所変えたら「1〜2か所ずつ」のヒントが出る');
  await typeInto(page, '#tr_changes', 'ふたが少しきつかったので、ふたを0.2mm小さくした');
  await typeInto(page, '#trp_0_measuredMm', '60.1');
  await typeInto(page, '#trp_1_measuredMm', '59.4');
  await setSel(page, '#trp_1_m', 'ruler'); // 道具を変えたら比べ表で警告
  await (await page.$('#trPick')).uploadFile(path.join(FIX, 'sample-side.jpg'));
  await page.waitForFunction(() => document.querySelectorAll('#trGallery .tr-fig').length === 1, { timeout: 8000 });
  // 比べ表（v0.4.0: 「比べる」タブに縦のカードで出る）
  ok(await page.$('#trCompare') === null, '試作の画面には比べ表を出さない（「比べる」タブへ）');
  await page.click('#tab-compare'); await page.waitForSelector('#panelCompare:not([hidden])');
  ok((await page.$$('#trCompare .vs')).length === 2, '比べる: 測る場所ごとの縦のカード（2枚）');
  const cmpOv = await page.evaluate(() => { const r = document.getElementById('trCompare').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth + 1 && r.right <= innerWidth + 1; });
  ok(cmpOv, '比べるカードがスマホ幅（390px）で横にはみ出さない');
  const cmp = await page.$eval('#trCompare', (e) => e.textContent);
  ok(cmp.includes('第1号') && cmp.includes('第2号') && cmp.includes('+0.1mm') && cmp.includes('−0.3mm') && cmp.includes('差の動き'), '比べ表に 設計→測った→差 が号ごとに並び、差の動きも出る');
  ok(cmp.includes('測り方が違います'), '道具が違うと比べ表に警告が出る');
  ok((await page.$$('#trCompare .tr-side-col')).length === 2 && (await page.$$('#trCompare .tr-side-col img')).length === 2, '写真が号ごとに左右に並ぶ');
  await page.evaluate(() => document.getElementById('trCompare').scrollIntoView());
  await shot(page, 'v3-08-compare');
  await page.click('#tab-trial'); await page.waitForSelector('#panelTrial:not([hidden])');
  await page.evaluate(() => document.getElementById('trEditor').scrollIntoView());
  await shot(page, 'v3-09-trial-2');
  await setSel(page, '#trp_1_m', 'caliper');

  // 5) 仕様書（schema 3）とZIP（号ごと）
  await page.click('#tab-spec'); await page.waitForSelector('#panelSpec:not([hidden])');
  const md = await page.$eval('#specPreview', (e) => e.textContent);
  ok(md.includes('## 1. 合格条件（先に決めたこと）') && md.includes('ふたが、手で軽く押すだけでスッとはまる'), '仕様書の最初が合格条件');
  ok(md.includes('### 3-3. まだ測ってない・変えてよいか未回答') && /\| ③ \| 12mm \|[^\n]*\| 未回答 \| 未回答 \|/.test(md), '出どころ・変えてよさが未回答の寸法③は「3-3」に「未回答」で出る');
  ok(!md.includes('未回答（おまかせ）') && md.includes('→ まだ決まっていません（勝手に決めず'), '「おまかせ」と書かない。未回答は質問で返す指示になる');
  ok(md.includes('### 組み立てのチェック') && md.includes('### 動くところのチェック') && md.includes('強さの確認ではありません') && md.includes('0°〜90°'), '確かめるブロックと注意が入る');
  ok(md.includes('### 第1号（固定済み）') && md.includes('### 第2号') && md.includes('### 比べ表（第1号 → 第2号）') && md.includes('固定したあとに直した記録'), '試作記録・比べ表・直した記録が入る');
  ok(md.includes('正面図・横から見た図・背面図・断面図') && md.includes('- [ ] '), '出力前チェックリスト（正面・横・背面・断面）が入る');
  await shot(page, 'v3-10-spec', false);
  ok((await page.$$('#specPrint option')).length === 3, 'ZIPに入れる号の選択（すべて / 第1号まで / 第2号まで）');
  await page.click('#btnZip');
  const zip1 = await waitFile(dl, /^COCOMI3D_.*\.zip$/, 15000);
  ok(!!zip1 && !/第\d号/.test(path.basename(zip1)), 'ZIP（すべて）が保存された: ' + (zip1 ? path.basename(zip1) : '-'));
  if (zip1) {
    const z = await JSZip.loadAsync(fs.readFileSync(zip1));
    const names = Object.keys(z.files).filter((n) => !z.files[n].dir).sort();
    console.log('     ZIP中身:', names.join(', '));
    ok(names.includes('prints/01go_photo01.jpg') && names.includes('prints/02go_photo01.jpg') && names.includes('spec.json') && names.includes('spec.md') && names.includes('photos/p01_sketch_arrows.png'), 'ZIPに試作の写真（号ごと）と寸法の写真が入る');
    const sj = JSON.parse(await z.file('spec.json').async('string'));
    ok(sj.schema_version === 4 && sj.trials.length === 2 && sj.comparison && sj.comparison.from === 1 && sj.comparison.to === 2 && sj.brief.answered && sj.brief.criteria.length === 3, 'spec.json: schema 4・trials 2件・comparison・brief');
    ok(sj.pending.includes(3) && sj.must_keep.includes(1) && sj.ai_free.includes(2) && sj.unanswered.some((u) => u.kind === 'dim_flex' && u.no === 3), 'spec.json: 未回答の寸法③は pending（must_keep にも ai_free にも入らない）');
    ok(sj.trials[0].points[0].diff_mm === -0.3 && sj.trials[1].points[0].diff_mm === 0.1 && sj.trials[0].points[0].cause === 'print' && sj.trials[0].points[1].cause === 'design', 'spec.json: 差が計算され、原因の見立てが入る');
    ok(sj.designer_checklist.some((s) => s.includes('断面図')) && sj.notices.interference_is_not_strength && sj.future && Array.isArray(sj.future.prints), 'spec.json: 出力前チェックリスト・注意・古い読み手向けの future');
    ok(sj.dimensions.every((d) => 'priority' in d && 'priority_label' in d && 'tool' in d && 'reason' in d && 'photo' in d) && Array.isArray(sj.answers ? Object.keys(sj.answers) : null) && sj.requests.length > 5 && sj.cautions.length >= 1, 'spec.json: schema 1・2 の項目はそのまま残る');
  }
  await setSel(page, '#specPrint', '1');
  ok(await page.$eval('#specPreview', (e) => !e.textContent.includes('### 第2号') && e.textContent.includes('### 第1号')), '「第1号まで」を選ぶとプレビューも第1号までになる');
  await page.click('#btnZip');
  const zip2 = await waitFile(dl, /^COCOMI3D_.*第1号_.*\.zip$/, 15000);
  ok(!!zip2, '号ごとのZIP（名前に第1号）が保存された: ' + (zip2 ? path.basename(zip2) : '-'));
  if (zip2) {
    const z2 = await JSZip.loadAsync(fs.readFileSync(zip2));
    const n2 = Object.keys(z2.files).filter((n) => !z2.files[n].dir);
    const sj2 = JSON.parse(await z2.file('spec.json').async('string'));
    ok(n2.includes('prints/01go_photo01.jpg') && !n2.includes('prints/02go_photo01.jpg') && sj2.trials.length === 1 && sj2.comparison === null, '第1号までのZIPには第2号が入らない');
  }
  ok(await page.evaluate(() => window.C3DApp.current().prints.length) === 2, 'ZIPを作っても、ノートの記録は減らない');
  await setSel(page, '#specPrint', '');

  // 6) 再読み込みで残る
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('#screenNote:not([hidden])');
  const rl = await page.evaluate(() => window.C3DDB.listNotes().then((l) => { const n = l[0]; return { n: l.length, prints: n.prints.length, v: n.schema_version, pid: n.prints[0].photos[0].id, c: n.checks && Object.keys(n.checks).sort().join(), crit: n.brief.criteria.length }; }));
  ok(rl.n === 1 && rl.prints === 2 && rl.v === 4 && rl.c === 'assembly,motion' && rl.crit === 3, '再読み込みしても 合格条件・確かめる・試作記録2件 が残る');

  // 7) バックアップ往復（試作の写真も）→ ノート削除で試作の写真も消える
  await page.click('#navSet'); await page.waitForSelector('#screenSettings:not([hidden])');
  await page.click('#btnBackup');
  const bk = await waitFile(dl, /^COCOMI3D_backup_stg_\d{8}\.json$/, 15000);
  ok(!!bk, 'バックアップが保存された');
  const bj = JSON.parse(fs.readFileSync(bk, 'utf8'));
  ok(bj.schema_version === 4 && bj.photos.length === 3 && bj.notes[0].prints.length === 2, 'バックアップに 試作記録2件と写真3枚（寸法の図1＋試作2）が入る');
  await page.click('#navList'); await sleep(400);
  await page.evaluate(() => document.querySelector('#noteList .pitem').click()); await page.waitForSelector('#screenNote:not([hidden])');
  await page.click('#btnDeleteNote'); await page.waitForSelector('#screenHome:not([hidden])');
  await page.waitForFunction(() => !document.getElementById('noteEmpty').hidden, { timeout: 5000 });
  ok(await page.evaluate((id) => window.C3DDB.getPhoto(id).then((b) => b === null), rl.pid), 'ノートを消すと、試作の写真も消える');
  await page.click('#navSet'); await page.waitForSelector('#screenSettings:not([hidden])');
  await (await page.$('#inRestore')).uploadFile(bk);
  await page.waitForFunction(() => window.C3DDB.listNotes().then((l) => l.length === 1), { timeout: 10000 });
  ok(await page.evaluate((id) => window.C3DDB.getPhoto(id).then((b) => !!b && b.size > 1000), rl.pid), 'バックアップから試作の写真も戻る');
  const back = await page.evaluate(() => window.C3DDB.listNotes().then((l) => l[0]));
  ok(back.prints.length === 2 && back.prints[0].lockedAt && back.prints[0].edits.length >= 1 && back.prints[1].points[0].measuredMm === 60.1, '戻したノートも 固定・直した記録・測った値 がそのまま');
  // 新しい版のバックアップは読まない
  const fut = JSON.parse(JSON.stringify(bj)); fut.schema_version = 5;
  const futPath = path.join(dl, 'future.json'); fs.writeFileSync(futPath, JSON.stringify(fut));
  await (await page.$('#inRestore')).uploadFile(futPath);
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('新しい版'), { timeout: 5000 }).then(() => ok(true, '新しい版のバックアップは断る'), () => ok(false, '新しい版のバックアップは断る'));

  // 8) 古い形（schema 2・旧 prints）を開く
  const jpg = fs.readFileSync(path.join(FIX, 'sample-front.jpg')).toString('base64');
  await page.evaluate(async (note, b64) => {
    const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    await window.C3DDB.putPhoto('photo_v2a', new Blob([u8], { type: 'image/jpeg' }));
    await window.C3DDB.putNote(note);
  }, V2_NOTE, jpg);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.click('#navList');
  await page.waitForSelector('#noteList .pitem'); await sleep(300);
  const idx = await page.evaluate(() => Array.from(document.querySelectorAll('#noteList .pitem')).findIndex((e) => e.textContent.includes('schema 2')));
  ok(idx >= 0, '古い形（schema 2）のノートが一覧に出る');
  await page.evaluate((i) => document.querySelectorAll('#noteList .pitem')[i].click(), idx);
  await page.waitForSelector('#screenNote:not([hidden])');
  await page.click('#tab-dims');
  await page.waitForFunction(() => document.querySelectorAll('#dimSummary .dimc').length === 2);
  const up = await page.evaluate(() => { const n = window.C3DApp.current(); const d = n.photos[0].dims; return { s: [d[0].source, d[0].flex, d[1].source, d[1].flex], p: n.prints.map((p) => ({ no: p.no, m: p.material, memo: p.feel.memo, ev: p.evil })), b: M_ok(n) }; function M_ok(n) { return !!n.brief && Array.isArray(n.checks) === false && typeof n.checks === 'object'; } });
  ok(up.s.join() === 'maker,fixed,assumed,ask', '古い寸法: データシート→メーカー資料・目分量→仮定、必ず守る→変えちゃダメ・任せる→相談すれば変えてOK');
  ok(up.p.length === 1 && up.p[0].no === 1 && up.p[0].m === 'PLA' && up.p[0].memo === '昔の試し刷りメモ' && up.p[0].ev === undefined && up.b, '昔の試し刷りメモは第1号として残り、知らない項目は捨てられる');
  const rawV2 = await page.evaluate(() => window.C3DDB.getNote('note_v2old').then((n) => n.schema_version));
  ok(rawV2 === 2, '開いて見ただけでは、保存データは書き換えない（schema 2 のまま）');
  await page.click('#tab-trial'); await page.waitForSelector('#panelTrial:not([hidden])');
  ok(await page.$eval('#trHost', (e) => e.textContent.includes('第1号の記録') && e.textContent.includes('PLA')) || (await page.$eval('#tr_material', (e) => e.value)) === 'PLA', '旧メモが試作の記録画面に出る');
  await page.click('#tab-spec'); await page.waitForSelector('#panelSpec:not([hidden])');
  const md2 = await page.$eval('#specPreview', (e) => e.textContent);
  ok(md2.includes('合格条件 → 未回答（まだ書かれていません') && md2.includes('### 3-1. 変えちゃダメ') && md2.includes('昔の試し刷りメモ'), '古いノートの仕様書: 合格条件は「未回答」・寸法の区分・旧メモ');

  ok(dialogs >= 3, '確認ダイアログが出た（消す・直す）: ' + dialogs + '回');
  ok(errors.length === 0, 'ページのエラー・通信失敗なし' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} 件失敗` : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
