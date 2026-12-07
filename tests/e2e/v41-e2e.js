// e2e v0.4.1: はじめの画面 → タップでオープニング（音つき）→ アプリへ。音なし・スキップ・せっていの切替。エラーなし。
// 使い方: NODE_PATH=... BASE=http://127.0.0.1:18931/cocomi-3d-note-staging/ node tests/e2e/v41-e2e.js [shotsDir]
'use strict';
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:18931/cocomi-3d-note-staging/';
const SHOTS = process.argv[2] || '';
let fails = 0;
function ok(c, m) { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VP = { width: 390, height: 844, deviceScaleFactor: 2 };
async function shot(page, name) {
  if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true });
  await sleep(200);
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}
async function fresh(browser, qs) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PE ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CE ' + m.text()); });
  await page.setViewport(VP);
  await page.goto(BASE + (qs || ''), { waitUntil: 'domcontentloaded' });
  return { page, errors };
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--lang=ja-JP'] });

  // 1) はじめの画面
  const a = await fresh(browser);
  await a.page.waitForSelector('#op-start', { timeout: 8000 });
  ok((await a.page.$eval('#op-start-label', (e) => e.textContent)).includes('タップしてはじめる'), 'はじめの画面に「タップしてはじめる」');
  ok((await a.page.$eval('#op-alt', (e) => e.textContent)).includes('音なしではじめる'), 'すみに「音なしではじめる」');
  ok((await a.page.$eval('#op-skip', (e) => e.textContent)).includes('スキップ'), '「スキップ」ボタンがある');
  ok(await a.page.$eval('#opening-overlay', (e) => !e.classList.contains('op-playing')), 'まだ再生していない');
  ok(await a.page.evaluate(() => document.body.classList.contains('opening-play') && getComputedStyle(document.getElementById('app')).visibility === 'hidden'), 'このときアプリは隠している');
  ok(await a.page.$('#op-start .op-mark, #op-start svg'), 'COCOMI のマーク（正20面体）がある');
  const ac0 = await a.page.evaluate(() => !window.__cocomiOpeningAudio);
  ok(ac0, 'タップする前は AudioContext を作っていない（自動再生しない）');
  await shot(a.page, 'v41-01-start');

  // 2) タップ → 再生開始。AudioContext が running。途中の画面を撮る
  await a.page.click('#op-start');
  await a.page.waitForFunction(() => document.getElementById('opening-overlay') && document.getElementById('opening-overlay').classList.contains('op-playing'), { timeout: 4000 });
  ok(true, 'タップでオープニングが始まる');
  const st = await a.page.evaluate(() => {
    const a2 = window.__cocomiOpeningAudio;
    return a2 ? { has: true, state: a2.state(), ctx: a2.context && a2.context.state } : { has: false };
  });
  ok(st.has && (st.state === 'running' || st.ctx === 'running'), 'タップのあと AudioContext は running（' + JSON.stringify(st) + '）');
  // 正20面体が中心へ入るあたり（約11秒）を撮るためにシーク
  await a.page.evaluate(() => { const c = window.__cocomiOpening; if (c && c.seek) c.seek(11.4); });
  await sleep(200);
  await shot(a.page, 'v41-02-opening');
  // もう一度タップでスキップ
  await a.page.mouse.click(200, 420);
  await a.page.waitForFunction(() => !document.getElementById('opening-overlay') && !document.body.classList.contains('opening-play'), { timeout: 4000 })
    .then(() => ok(true, '再生中にもう一度タップするとスキップしてアプリへ'), () => ok(false, '再生中にもう一度タップするとスキップしてアプリへ'));
  ok(await a.page.$('#btnNewNote'), 'ホーム（いちらん）が見える');
  ok(a.errors.length === 0, 'エラーなし（音あり）' + (a.errors.length ? ': ' + a.errors.join(' | ') : ''));
  await a.page.close();

  // 3) 音なしではじめる → アプリまで（AudioContext は作らないか、作っても鳴らさない）
  const b = await fresh(browser);
  await b.page.waitForSelector('#op-alt', { timeout: 8000 });
  await b.page.click('#op-alt');
  await b.page.waitForFunction(() => { const o = document.getElementById('opening-overlay'); return o && o.classList.contains('op-playing'); }, { timeout: 4000 });
  const muted = await b.page.evaluate(() => {
    const a2 = window.__cocomiOpeningAudio;
    return { pref: localStorage.getItem('c3d.opening.sound_stg'), hasAudio: !!a2, playing: window.__cocomiOpening && window.__cocomiOpening.isPlaying() };
  });
  ok(muted.pref === 'off' && muted.playing, '「音なしではじめる」で再生が始まり、記憶は off（' + JSON.stringify(muted) + '）');
  ok(!muted.hasAudio, '音なしのときは AudioContext を作らない');
  await b.page.click('#op-skip');
  await b.page.waitForFunction(() => !document.getElementById('opening-overlay'), { timeout: 4000 })
    .then(() => ok(true, '音なしのあと「スキップ」でアプリへ'), () => ok(false, '音なしのあと「スキップ」でアプリへ'));
  ok(b.errors.length === 0, 'エラーなし（音なし）' + (b.errors.length ? ': ' + b.errors.join(' | ') : ''));
  await b.page.close();

  // 4) 覚えていても、はじめの画面は毎回出る。せっていの切替
  const c = await fresh(browser);
  await c.page.waitForSelector('#op-start', { timeout: 8000 });
  ok((await c.page.$eval('#op-start-label', (e) => e.textContent)).includes('音なし'), '前回「音なし」と覚えていても、はじめの画面は出る（音なしの案内）');
  ok((await c.page.$eval('#op-alt', (e) => e.textContent)).includes('音ありではじめる'), 'すみは「音ありではじめる」に変わる');
  await c.page.click('#op-skip');
  await c.page.waitForSelector('#btnNewNote', { timeout: 4000 });
  await c.page.click('#navSet');
  await c.page.waitForSelector('#screenSettings:not([hidden])');
  ok((await c.page.$eval('#btnOpSound', (e) => e.textContent)).includes('音なし'), 'せっていに音の切替がある（いま音なし）');
  await c.page.click('#btnOpSound'); await sleep(150);
  ok((await c.page.$eval('#btnOpSound', (e) => e.textContent)).includes('音あり'), 'せっていで音ありに戻せる');
  ok(await c.page.evaluate(() => localStorage.getItem('c3d.opening.sound_stg') === 'on'), 'せっていの切替が記憶される');
  await c.page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.classList.remove('show'); document.getElementById('soundCard').scrollIntoView({ block: 'center' }); });
  await sleep(250);
  await shot(c.page, 'v41-03-settings-sound');
  // せっていからもう一度見る
  await c.page.click('#btnOpReplay');
  await c.page.waitForSelector('#op-start', { timeout: 4000 });
  ok(true, 'せっていからオープニングをもう一度見られる');
  await c.page.click('#op-skip');
  await c.page.waitForSelector('#screenSettings:not([hidden]), #btnNewNote', { timeout: 4000 });
  ok(c.errors.length === 0, 'エラーなし（せってい）' + (c.errors.length ? ': ' + c.errors.join(' | ') : ''));
  await c.page.close();

  // 5) ?noopening=1 はこれまでどおり飛ばせる
  const d = await fresh(browser, '?noopening=1');
  await d.page.waitForSelector('#btnNewNote', { timeout: 8000 });
  ok(await d.page.$('#opening-overlay') === null, '?noopening=1 ならはじめの画面は出ない');
  await d.page.close();

  await browser.close();
  console.log(fails ? `\n${fails} 件失敗` : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
