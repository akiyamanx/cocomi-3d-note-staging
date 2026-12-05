// COCOMI3D設計ノート - 質問（ひとつずつ聞く）。答えによって次の質問が増えたり減ったりする。
// どの質問も「わからない・AIに任せる」で進める。写真の寸法番号（①②…）を答えに付けられる質問もある。
'use strict';
(function (root, factory) {
  var m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DWizard = m;
})(typeof window !== 'undefined' ? window : this, function () {
  function has(ans, id, v) {
    var a = ans && ans[id];
    if (!a || a.unknown || a.choice == null) return false;
    return Array.isArray(a.choice) ? a.choice.indexOf(v) >= 0 : a.choice === v;
  }
  function answeredNot(ans, id, list) {
    var a = ans && ans[id];
    if (!a || a.unknown || a.choice == null || (Array.isArray(a.choice) && !a.choice.length)) return false;
    var c = Array.isArray(a.choice) ? a.choice : [a.choice];
    return c.some(function (x) { return list.indexOf(x) < 0; });
  }

  var QUESTIONS = [
    { id: 'what', title: 'これは何の部品？', help: '近いものを選んでね。名前や役目を一言書いてもOK（例: ここちゃんロボットの人さし指の第2関節）。',
      type: 'single', allowText: true, textLabel: '名前・役目（自由に）',
      choices: [['joint', '関節・ヒンジ'], ['bracket', '取り付け台・ブラケット'], ['case', 'ケース・カバー'], ['gear', 'ギア・プーリー・ローラー'],
        ['spacer', 'スペーサー・台座'], ['holder', 'ホルダー・クリップ'], ['other', 'その他']] },
    { id: 'needPart', title: 'この部品は本当に要る？', help: '部品もネジも、少ないほど軽くて壊れにくいよ。隣の部品とくっつけて1個にできないかも考えてみてね。逆に、分けた方が強く刷れることもあります。',
      type: 'single', allowText: true, textLabel: 'メモ（例: 隣のカバーとまとめたい）',
      choices: [['need', '要る（このままでいい）'], ['merge', '隣の部品とまとめて1個にしたい'], ['split', '分けた方が強い・刷りやすいかも']] },
    { id: 'attach', title: '何に付ける？（いくつでも）', help: '相手の部品の写真があれば「相手部品」で撮っておくと伝わりやすいよ。',
      type: 'multi', allowText: true, allowDims: true, textLabel: '相手の名前・型番（例: STS3215サーボ）',
      choices: [['servo', 'サーボ・モーター'], ['frame', '板・フレーム'], ['printed', '別の3D印刷部品'], ['bearing', 'ベアリング・軸'],
        ['wire', 'ワイヤー・糸'], ['none', '何にも付けない']] },
    { id: 'fix', title: 'どうやって留める？（いくつでも）', type: 'multi', allowText: true,
      when: function (a) { return !(has(a, 'attach', 'none') && !answeredNot(a, 'attach', ['none'])); },
      choices: [['screw', 'ネジで留める'], ['nut', 'ナットを部品に埋め込む'], ['snap', 'パチッとはめ込む'], ['press', '差し込む・押し込む'],
        ['glue', '接着する'], ['magnet', '磁石']] },
    { id: 'screw', title: 'ネジの太さは？', help: 'わからなければ実物の写真に寸法を書いて「AIに任せる」でOK。長さも分かれば書いてね。',
      type: 'single', allowText: true, allowDims: true, textLabel: '長さ・本数など（例: M3×8 を4本）', dimsLabel: 'ネジが入る穴の寸法番号',
      when: function (a) { return has(a, 'fix', 'screw') || has(a, 'fix', 'nut'); },
      choices: [['M2', 'M2'], ['M2.5', 'M2.5'], ['M3', 'M3'], ['M4', 'M4'], ['other', 'その他']] },
    { id: 'screwHole', title: 'ネジはどう効かせる？', type: 'single', allowText: true,
      when: function (a) { return has(a, 'fix', 'screw'); },
      choices: [['through', '穴に通して反対側のナットで留める（通し穴）'], ['tap', '部品に直接ねじ込む（下穴）'], ['insert', '金属のインサートナットを熱で埋める']] },
    { id: 'move', title: 'この部品は動く？', type: 'single', allowText: true,
      choices: [['fixed', '動かない'], ['rotate', '回る（関節など）'], ['slide', '滑る（スライド）'], ['bend', 'しなる・曲がる']] },
    { id: 'position', title: 'この部品はロボットのどのあたり？', help: '根元（胴体に近い）か、先（指先・足先）か。先の部品ほど軽くしたいので、聞いています。',
      type: 'single', allowText: true, textLabel: '重さの上限（例: 20gまで）',
      choices: [['body', '根元（胴体に近い）'], ['mid', '途中（腕・ももなど）'], ['tip', '先（指先・足先）'], ['na', 'ロボットの部品ではない']] },
    { id: 'range', title: 'どのくらい動く？', help: '例: 0〜90°曲がる / 10mm スライドする。回る軸の中心の寸法があれば番号を付けてね。',
      type: 'text', allowText: true, allowDims: true, textLabel: '動く範囲', dimsLabel: '軸・中心の寸法番号',
      when: function (a) { return has(a, 'move', 'rotate') || has(a, 'move', 'slide') || has(a, 'move', 'bend'); } },
    { id: 'pinch', title: '指がはさまりそうな所はある？（いくつでも）', help: '関節のすき間、歯車、ワイヤーが出てくる所、フタの合わせ目など。人やお子さんが触るなら大事です。',
      type: 'multi', allowText: true, textLabel: 'どこが危なそう？',
      when: function (a) { return has(a, 'move', 'rotate') || has(a, 'move', 'slide') || has(a, 'move', 'bend'); },
      choices: [['none', 'はさまらない'], ['joint', '関節のすき間'], ['gear', '歯車・ワイヤーの出口'], ['edge', 'フタ・合わせ目']] },
    { id: 'force', title: '力はかかる？', type: 'single', allowText: true,
      choices: [['none', 'ほとんどかからない'], ['light', '指で押す程度'], ['pull', 'ワイヤーや糸で強く引っ張られる'], ['weight', '重さを支える'], ['impact', 'ぶつかる・落とすかも']] },
    { id: 'forceDetail', title: '力の向きと大きさは？（いくつでも）', help: '大きさは「500gくらい」「指で強くつまむくらい」でOK。',
      type: 'multi', allowText: true, allowDims: true, textLabel: 'どこに・どのくらい', dimsLabel: '力がかかる場所の寸法番号',
      when: function (a) { return answeredNot(a, 'force', ['none']); },
      choices: [['pull', '引っ張り'], ['push', '押し'], ['twist', 'ねじり'], ['bend', '曲げ']] },
    { id: 'layer', title: 'いちばん強い力は、刷るときの積み重ねの向き（上下）にかかる？', help: '3Dプリントは層を積んで作るので、層をはがす向き（上下に引っ張る・曲げる）にいちばん弱いよ。わからなければ「わからない」でOK。',
      type: 'single', allowText: true, textLabel: 'メモ',
      when: function (a) { return answeredNot(a, 'force', ['none']); },
      choices: [['across', '同じ（上下に引っ張る・曲げる）'], ['along', 'ちがう（横向きにかかる）']] },
    { id: 'wire', title: 'ワイヤー（糸）の材質と太さは？', help: '太さはmmで書いてね（例: 0.5mm）。曲げて通す所の丸い部分（プーリー）の大きさを決めるのに使います。',
      type: 'single', allowText: true, textLabel: '太さ・メモ（例: 0.5mm）',
      when: function (a) { return has(a, 'attach', 'wire') || has(a, 'force', 'pull'); },
      choices: [['uhmwpe', 'ダイニーマなどの高強度ひも（UHMWPE）'], ['steel', '金属のワイヤー'], ['thread', '糸・ナイロン'], ['other', 'その他']] },
    { id: 'clearance', title: '隣の部品とのすき間は？', help: '動く部品なら、動いた先で当たらないかも大事。隣の部品の寸法番号を付けられるよ。',
      type: 'single', allowText: true, allowDims: true, textLabel: '隣の部品・気になる場所', dimsLabel: '関係する寸法番号',
      choices: [['tight', 'ぎりぎり（0.2mmくらい）'], ['normal', '少し（0.5mmくらい）'], ['wide', 'しっかり（1mm以上）']] },
    { id: 'fit', title: 'はめあい（入れたときの固さ）は？', help: '穴に軸やナットを入れるときの感じ。',
      type: 'single', allowText: true, allowDims: true, dimsLabel: 'はめる場所の寸法番号',
      when: function (a) { return has(a, 'fix', 'snap') || has(a, 'fix', 'press') || has(a, 'fix', 'nut') || has(a, 'attach', 'bearing') || has(a, 'move', 'rotate') || has(a, 'move', 'slide'); },
      choices: [['tight', 'きつめ（押し込んで抜けにくい）'], ['normal', '普通'], ['loose', 'ゆるめ（スッと入る・よく回る）']] },
    { id: 'heat', title: '熱くなる所の近く？（いくつでも）', help: 'サーボやモーターは熱くなります。日なたや車の中も。PLAは57℃くらいで柔らかくなり始めます（Bambuの試験値）。',
      type: 'multi', allowText: true, textLabel: 'どこが熱い？',
      choices: [['none', '熱くならない'], ['motor', 'サーボ・モーターの近く'], ['sun', '日なた・車の中'], ['other', 'ほかの熱いもの']] },
    { id: 'material', title: '材料はどれにする？', help: 'PLA: 刷りやすい・熱に弱い / PETG: ねばり強い・少し糸を引く / ABS: 熱に強い・縮みや反りが出やすい。下の比べる表も見てね。',
      type: 'single', allowText: true, choices: [['PLA', 'PLA'], ['PETG', 'PETG'], ['ABS', 'ABS']] },
    { id: 'nozzle', title: 'ノズルは？', type: 'single', allowText: false,
      choices: [['0.4', '0.4mm（細かい・きれい）'], ['0.8', '0.8mm（速い・太くて丈夫）']] },
    { id: 'sizeLimit', title: '大きさの上限はある？', type: 'single', allowText: true, textLabel: '上限（例: 幅40×奥行30×高さ20mm以内）',
      choices: [['none', '特になし'], ['limit', '決まっている']] },
    { id: 'bottom', title: '刷るとき、どの面を下にする？', help: '底になる面は、ベッドに平らにつく面が一番きれいです。斜めや丸い面が底だと、支え（サポート）が要ります。わからなければ「AIに任せる」でOK。',
      type: 'single', allowText: true, allowDims: false, textLabel: '下にしたい面・見せたい面',
      choices: [['flat', '平らな面がある（それを下に）'], ['slanted', '斜め・丸い面が多い']] },
    { id: 'wishes', title: '重さ・見た目の希望は？（いくつでも）', type: 'multi', allowText: true,
      choices: [['light', '軽く'], ['strong', '丈夫に'], ['pretty', '見た目きれいに'], ['fast', '早く刷りたい'], ['nosupport', 'サポート（支え）を少なく']] },
    { id: 'qty', title: 'いくつ作る？', type: 'single', allowText: true, textLabel: '数・メモ',
      choices: [['1', '1個'], ['2', '2個'], ['pair', '左右ペア（鏡うつし）'], ['many', 'たくさん']] }
  ];

  function byId(id) { for (var i = 0; i < QUESTIONS.length; i++) if (QUESTIONS[i].id === id) return QUESTIONS[i]; return null; }
  function visibleQuestions(answers) {
    return QUESTIONS.filter(function (q) { return !q.when || q.when(answers || {}); });
  }
  function choiceLabel(q, v) {
    for (var i = 0; i < (q.choices || []).length; i++) if (q.choices[i][0] === v) return q.choices[i][1];
    return String(v);
  }
  function isAnswered(a) {
    if (!a) return false;
    if (a.unknown) return true;
    if (Array.isArray(a.choice) ? a.choice.length : (a.choice != null && a.choice !== '')) return true;
    return !!(a.text && a.text.trim()) || !!(a.dims && a.dims.length);
  }
  // 人が読む1行の答え（寸法番号は ③ の形で付ける）
  function answerText(q, a, circled) {
    if (!a || !isAnswered(a)) return '（未回答）';
    var parts = [];
    if (a.unknown) parts.push('わからない・AIに任せる');
    var c = a.choice;
    if (c != null && !(Array.isArray(c) && !c.length)) {
      parts.push((Array.isArray(c) ? c : [c]).map(function (v) { return choiceLabel(q, v); }).join('、'));
    }
    if (a.text && a.text.trim()) parts.push('「' + a.text.trim() + '」');
    if (a.dims && a.dims.length) parts.push('寸法 ' + a.dims.map(function (n) { return circled ? circled(n) : '#' + n; }).join(''));
    return parts.join(' / ');
  }
  // 答えの中で無くなった寸法番号を外す
  function pruneDims(answers, existingNos) {
    Object.keys(answers || {}).forEach(function (k) {
      var a = answers[k];
      if (a && Array.isArray(a.dims)) a.dims = a.dims.filter(function (n) { return existingNos.indexOf(n) >= 0; });
    });
  }
  return { QUESTIONS: QUESTIONS, byId: byId, visibleQuestions: visibleQuestions, choiceLabel: choiceLabel,
    isAnswered: isAnswered, answerText: answerText, has: has, pruneDims: pruneDims };
});
