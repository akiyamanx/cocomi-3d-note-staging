// 単体テスト v0.5.1: 家族からのお届け（送り主）・ここちゃんに渡す用・送り主: ここ
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const L = require('../../js/ledger.js');
const S = require('../../js/ghsync.js');
const M = require('../../js/model.js');
const fx = (n) => fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8');

test('送り主: koko/mio/kuro/kimi/aoi と日本語の名前・絵文字つき。書いていなければ葵、知らない名前は不明', () => {
  assert.strictEqual(L.senderKey('koko'), 'koko');
  assert.strictEqual(L.senderKey('mio'), 'mio');
  assert.strictEqual(L.senderKey('kuro'), 'kuro');
  assert.strictEqual(L.senderKey('kimi'), 'kimi');
  assert.strictEqual(L.senderKey('aoi'), 'aoi');
  assert.strictEqual(L.senderKey('🔮クロちゃん'), 'kuro');
  assert.strictEqual(L.senderKey('お姉ちゃん'), 'mio');
  assert.strictEqual(L.senderKey('ここちゃんから'), 'koko');
  assert.strictEqual(L.senderKey(undefined), 'aoi');
  assert.strictEqual(L.senderKey(''), 'aoi');
  assert.strictEqual(L.senderKey('だれか'), 'unknown');
  assert.strictEqual(L.senderKey({ a: 1 }), 'unknown');
  assert.strictEqual(L.senderLabel('kuro'), '🔮クロちゃんから');
  assert.strictEqual(L.senderLabel('unknown'), '❓不明から');
  assert.strictEqual(L.senderLabel('zzz'), '❓不明から');
});

test('お届け: 前からの葵のお届け（from: 葵）はそのまま。送り主はそろえて持つ。題の制御文字は消す', () => {
  const old = S.parseInboxItem(fx('inbox-dice.json'));
  assert.ok(old.ok); assert.strictEqual(old.item.from, 'aoi');
  assert.strictEqual(S.parseInboxItem(fx('inbox-kuro.json')).item.from, 'kuro');
  assert.strictEqual(S.parseInboxItem(fx('inbox-kimi.json')).item.from, 'kimi');
  assert.strictEqual(S.parseInboxItem(fx('inbox-unknown.json')).item.from, 'unknown');
  const o = JSON.parse(fx('inbox-kuro.json')); o.title = 'a\u0000b\u202ec';
  assert.strictEqual(S.parseInboxItem(JSON.stringify(o)).item.title, 'abc');
});

test('お届けのファイル名: inbox/YYYYMMDD-HHMM-<送り主>-<slug>.json', () => {
  assert.strictEqual(S.inboxFileName('2026-12-09T12:30:00Z', 'dice-rule', 'kuro'), 'inbox/20261209-2130-kuro-dice-rule.json');
  assert.strictEqual(S.inboxFileName('2026-12-09T12:30:00Z', 'dice-rules'), 'inbox/20261209-2130-dice-rules.json');
});

test('お届けの中身は「お届けから」の印（via）を自分で付けられない', () => {
  const n = M.newNote('サイコロ');
  const txt = JSON.stringify({ cocomi3d_import: 1, decisions: [{ text: 'x', via: { inbox_id: 'fake', from: 'aoi' } }] });
  const r = L.parseImport(txt, n);
  assert.ok(r.ok); assert.strictEqual(r.plan.decisions[0].via, undefined);
  const d = L.normDecision({ text: 'y', via: { inbox_id: 'inbox_1', from: 'kimi' } });
  assert.deepStrictEqual(d.via, { inbox_id: 'inbox_1', from: 'kimi' });
  const bad = L.normDecision({ text: 'y', via: { inbox_id: 'inbox_1', from: '<b>' } });
  assert.strictEqual(bad.via.from, 'unknown');
});

test('取り込み文: 「送り主: ここ」で、だれも書いていない行はここちゃんになる。[澪] は澪のまま', () => {
  const n = M.newNote('サイコロ');
  const r = L.parseImport('ここちゃんの返事だよ\n送り主: ここ\n助言: 角はR1.5\n[澪] 質問: 色は？', n);
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.plan.sender, 'koko');
  assert.deepStrictEqual(r.plan.decisions.map((d) => d.who), ['koko', 'mio']);
  L.applyImport(n, r.plan);
  assert.ok(n.decisions.some((d) => d.text.indexOf('🌸ここちゃんからの取り込み文を取り込んだ') === 0));
  const j = L.parseImport('```json\n{"cocomi3d_import":1,"from":"きみちゃん","decisions":[{"text":"x"}]}\n```', n);
  assert.strictEqual(j.plan.sender, 'kimi'); assert.strictEqual(j.plan.decisions[0].who, 'kimi');
  const plain = L.parseImport('決めた: z', n);
  assert.strictEqual(plain.plan.sender, null); assert.strictEqual(plain.plan.decisions[0].who, 'aoi');
});

test('ここちゃんに渡す用のまとめ: ここちゃん向けの見出しと返事の形。ふつうのまとめは変わらない', () => {
  const n = M.newNote('サイコロ');
  const k = L.summary(n, { version: 'v0.5.1-stg', forKoko: true });
  assert.ok(k.startsWith('# ここちゃんへ：台帳のまとめ「サイコロ」'));
  assert.ok(/送り主 → ここ/.test(k) && /「→」を「:」に変えて/.test(k) && /使える言葉: 決めた \/ 助言 \/ 補正 \/ 結果 \/ 質問 \/ メモ \/ 次 \/ 未定/.test(k));
  const a = L.summary(n, { version: 'v0.5.1-stg' });
  assert.ok(a.startsWith('# 台帳のまとめ: サイコロ') && !/送り主: ここ/.test(a));
});

test('画面: お届けと いきさつは textContent でだけ出す。ボタン名は「家族からのお届けを見る」', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  assert.ok(html.includes('📬 家族からのお届けを見る') && !html.includes('葵からのお届けを見る'));
  const sv = fs.readFileSync(path.join(__dirname, '../../js/syncview.js'), 'utf8');
  const lv = fs.readFileSync(path.join(__dirname, '../../js/ledgerview.js'), 'utf8');
  assert.ok(!/innerHTML/.test(sv));
  assert.ok(lv.includes("'kokoExport'") && lv.includes('🌸 ここちゃんに渡す用で書き出す'));
});
