// COCOMI3D設計ノート - 仕様書づくり（spec.md と spec.json）。画面に依存しない純粋な関数だけ。
// 「注意」は設計部長のノウハウ（穴は小さく出る・ABSは縮む・積層方向の強さ など）を答えに応じて自動で付ける。
'use strict';
(function (root, factory) {
  var m = factory(root.C3DModel || (typeof require === 'function' ? require('./model.js') : null),
    root.C3DWizard || (typeof require === 'function' ? require('./wizard.js') : null),
    root.C3DCalc || (typeof require === 'function' ? require('./calc.js') : null),
    root.C3DSources || (typeof require === 'function' ? require('./sources.js') : null),
    root.C3DTrial || (typeof require === 'function' ? require('./trial.js') : null),
    root.C3DLedger || (typeof require === 'function' ? require('./ledger.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C3DSpec = m;
})(typeof window !== 'undefined' ? window : this, function (M, W, C, SRC, T, LG) {
  // schema 2: calculations / materials_reference / references / cautions[].basis,sources / dimensions[].reason,spread_mm を追加。
  // schema 1 の項目は全部そのまま残している（古い読み手でも読める）。
  // schema 3: brief（合格条件）/ dimensions[].source,flex / checks / trials（試作記録）/ comparison / designer_checklist / unanswered を追加。
  //   dimensions[].priority は must / ai に加えて pending（まだ測ってない・未回答）が入ることがある。pending は「おまかせ」ではない。
  // schema 4: status / essentials（5つの必須チェック）/ parts / joints / look / decisions（いきさつ）/ next / open を追加。
  //   長い質問の流れはやめた。answers には「古い版で答えた質問」だけが入る（答えていない質問は出さない）。
  var SPEC_SCHEMA_VERSION = 4;
  var CAUTION_NOT_STRENGTH = '「ぶつからない」の確認（ぶつかり確認）は、強さの確認ではありません。ぶつからなくても、力がかかれば折れたり割れたりします。';
  var CAUTION_CALC_ONLY = '計算だけでは、安全や長持ちは証明できません。計算は目安で、試作して測って確かめます。';

  // ネジの目安（mm）: 通し穴 / プラに直接ねじ込む下穴 / ナット二面幅
  var SCREW = {
    'M2': { through: '2.3〜2.4', tap: '1.6〜1.8', nutAF: 4.0 },
    'M2.5': { through: '2.8〜2.9', tap: '2.1〜2.2', nutAF: 5.0 },
    'M3': { through: '3.3〜3.4', tap: '2.5〜2.7', nutAF: 5.5 },
    'M4': { through: '4.4〜4.5', tap: '3.3〜3.5', nutAF: 7.0 }
  };

  function ans(note, id) { return (note.answers || {})[id]; }
  function has(note, id, v) { return W.has(note.answers || {}, id, v); }
  function cell(s) { return String(s == null ? '' : s).replace(/\r?\n/g, ' ').replace(/\|/g, '／').trim(); }
  function line(s) { return String(s == null ? '' : s).replace(/\r?\n/g, ' ').trim(); }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function photoExt(mime) { return mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg'); }
  function photoFiles(note) {
    return (note.photos || []).map(function (p, i) {
      var base = 'p' + pad2(i + 1) + '_' + p.label;
      return { photo: p, index: i + 1, base: base,
        file: 'photos/' + base + '.' + photoExt(p.mime), annotated: 'photos/' + base + '_arrows.png' };
    });
  }
  function filesById(note) {
    var m = {};
    photoFiles(note).forEach(function (f) { m[f.photo.id] = f; });
    return m;
  }

  function jstString(iso) {
    try {
      var d = new Date(iso);
      return new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) + '（日本時間）';
    } catch (e) { return String(iso); }
  }

  function dimShort(d) {
    return M.circled(d.no) + '（' + M.dimKindLabel(d.kind) + ' ' + M.formatMm(d.value) + '）';
  }

  function cautions(note) {
    var out = [];
    function add(id, text, opt) { opt = opt || {}; out.push({ id: id, text: text, basis: opt.basis || 'rule', sources: opt.src || [] }); }
    var calcRes = C.runAll(note.calc);
    var dims = M.allDims(note).map(function (x) { return x.dim; });
    var holes = dims.filter(function (d) { return d.kind === 'hole' || d.kind === 'inner'; });
    var outers = dims.filter(function (d) { return d.kind === 'outer'; });
    var tol = 'プリンターの誤差は±0.1〜0.2mmくらい。穴・内側は小さめに、外形・外側は大きめに仕上がりやすいので、穴やはめる所は補正を入れてください（穴は+0.2〜0.3mmが目安。実験では設計より0.1〜0.25mm小さく出た例があり、機種や材料で違います）。最初の1回は穴の校正片を刷って測り、補正値を決めてください（Bambu Studioの「XY穴補正」は、合った補正値を入れると穴の直径が2倍の値だけ広がります）。';
    if (holes.length) tol += ' 対象になりそうな寸法: ' + holes.map(dimShort).join('、') + '。';
    if (outers.length) tol += ' 外側の寸法 ' + outers.map(function (d) { return M.circled(d.no); }).join('') + ' は少し大きく出る前提で。';
    add('tolerance', tol, { basis: 'source', src: ['S14', 'S19', 'S15'] });
    add('measure', '寸法は人が実物を測った値です。外側／内側／穴径／深さ／中心間のどれかは表の「種類」で、どこからどこまでかは矢印入りの写真（*_arrows.png）で確認してください。');

    var noVal = dims.filter(function (d) { return d.value == null; });
    if (noVal.length) add('missing', '数値が未入力の寸法があります: ' + noVal.map(function (d) { return M.circled(d.no); }).join('') + '。写真から推測せず、必要なら質問で返してください。');
    var rough = dims.filter(function (d) { return M.dimFlex(d) === 'fixed' && d.value != null && ['ruler', 'tape', 'guess', 'other'].indexOf(d.tool) >= 0; });
    if (rough.length) add('rough', '「変えちゃダメ」なのに定規・目分量などで測った寸法があります: ' + rough.map(function (d) { return M.circled(d.no) + '（' + M.toolLabel(d.tool) + '）'; }).join('、') + '。誤差が大きいかもしれないので、合わない場合はノギスで測り直します。');
    if (!dims.some(function (d) { return M.dimFlex(d) === 'fixed'; })) add('nomust', '「変えちゃダメ」の寸法がまだありません。相手の部品に合わせる寸法（穴の位置・はまる幅など）は、実物を測って入れるのがおすすめです。');

    var musts = dims.filter(function (d) { return M.dimFlex(d) === 'fixed'; });
    var noReason = musts.filter(function (d) { return !d.reason; });
    var anyReason = musts.filter(function (d) { return d.reason === 'none'; });
    if (anyReason.length) add('reason_none', '「変えちゃダメ」でも、理由が「なんとなく」の寸法があります: ' + anyReason.map(function (d) { return M.circled(d.no); }).join('') + '。理由がなければ、設計部長がもっと良い値に変えてもかまいません（変えたら理由を書いてください）。', { basis: 'source', src: ['S01'] });
    if (noReason.length) add('reason_blank', '「変えちゃダメ」の寸法のうち、理由が未入力のもの: ' + noReason.map(function (d) { return M.circled(d.no); }).join('') + '。理由が書いてあると、設計部長が変えてよいか判断できます。', { basis: 'source', src: ['S01'] });
    var shaky = dims.filter(function (d) { return M.dimFlex(d) === 'fixed' && (d.source === 'assumed' || d.source === ''); });
    if (shaky.length) add('src_shaky', '「変えちゃダメ」なのに、出どころが「仮定」または未回答の寸法があります: ' + shaky.map(function (d) { return M.circled(d.no); }).join('') + '。仮の数字を動かせないものとして扱うと、合わない部品になりがちです。測るか、メーカー資料で確かめてください。');
    var unm = dims.filter(function (d) { return M.dimFlex(d) === 'unmeasured'; });
    if (unm.length) add('unmeasured', '「まだ測ってない」寸法があります: ' + unm.map(function (d) { return M.circled(d.no) + '（今の数字 ' + M.formatMm(d.value) + ' は仮）'; }).join('、') + '。この数字をもとに決めきらず、測れたら入れ直してもらう前提で、変更しやすい作りにしてください。');
    var calHole = dims.filter(function (d) { return (d.kind === 'hole' || d.kind === 'inner') && d.tool === 'caliper'; });
    if (calHole.length) add('caliper', 'ノギスで内径・穴を測った寸法があります: ' + calHole.map(function (d) { return M.circled(d.no); }).join('') + '。ノギスは測る位置が目盛りから離れていて、ジョウが傾くと誤差が出ます（アッベの原理）。3回測って平均を取り、相手の部品やピンを実際に差して確かめてください。', { basis: 'source', src: ['S33'] });
    var wide = dims.filter(function (d) { return d.spread != null && d.spread > 0.1; });
    if (wide.length) add('spread', '3回測った差が0.1mmより大きい寸法があります: ' + wide.map(function (d) { return M.circled(d.no) + '（差' + M.formatMm(d.spread) + '）'; }).join('、') + '。測り直すか、「相談すれば変えてOK」の寸法にしてください。（0.1mmは目安の値＝推測）', { basis: 'guess' });

    var screw = ans(note, 'screw');
    var size = screw && !screw.unknown && typeof screw.choice === 'string' ? screw.choice : '';
    var sc = SCREW[size];
    if (has(note, 'fix', 'screw')) {
      var t = 'ネジ穴: ';
      if (sc) {
        if (has(note, 'screwHole', 'through')) t += size + ' の通し穴は直径' + sc.through + 'mmが目安。';
        else if (has(note, 'screwHole', 'tap')) t += size + ' を直接ねじ込む下穴は直径' + sc.tap + 'mmが目安。ネジ山がかかる深さ（ネジ径の2倍以上）と、周りの肉厚を確保してください。';
        else if (has(note, 'screwHole', 'insert')) t += size + ' のインサートナット用の穴は、使うインサートの説明書の下穴径に合わせてください。';
        else t += size + ' の通し穴は' + sc.through + 'mm、直接ねじ込む下穴は' + sc.tap + 'mmが目安。';
      } else {
        t += 'ネジの太さが未定です。相手の穴の寸法から決めて、使ったネジ径を書いてください。';
      }
      if (has(note, 'screwHole', 'tap') || has(note, 'screwHole', 'insert')) t += (has(note, 'screwHole', 'tap') ? ' 直接ねじ込むと、締めすぎで壊れやすい（M3・PLAの実験では約1N·mで壊れ、金属のインサートは3〜4N·mまで耐えた例）。' : '') + (size === 'M3' || !size ? ' M3のインサートの穴は、CADで4.2mm前後が“ちょうど良い”例がありました（1つのプリンター・PLAでの実験なので、校正して決めてください）。' : '');
      t += '（どれも目安。試し刷りで確認）';
      if (screw && screw.dims && screw.dims.length) t += ' ネジが入る穴: ' + screw.dims.map(M.circled).join('') + '。';
      add('screw', t, { basis: 'source', src: ['S19', 'S20'] });
    }
    if (has(note, 'fix', 'nut')) {
      var nt = 'ナットの埋め込み: 六角穴は';
      nt += sc ? (' ' + size + ' ナット（二面幅' + sc.nutAF + 'mm）なら二面幅' + (sc.nutAF + 0.2).toFixed(1) + '〜' + (sc.nutAF + 0.4).toFixed(1) + 'mm') : 'ナットの二面幅+0.2〜0.4mm';
      nt += 'が目安。ナットを入れる向き（横から差す／上から落とす）と、途中で一時停止して入れるかどうかも提案してください。';
      add('nut', nt);
    }

    var mat = ans(note, 'material');
    var m = mat && !mat.unknown ? mat.choice : '';
    var hot = has(note, 'heat', 'motor') || has(note, 'heat', 'sun');
    function hdtList() { return C.MATERIALS.map(function (x) { return x.short + ' ' + x.hdt + '℃'; }).join('、'); }
    if (m === 'ABS') add('abs', 'ABSは冷えると縮み、角が反りやすい。大きな平面や長い部品は反り対策（ブリム・角の丸め・エンクロージャ）を考えて、はめる寸法は縮みも見込んでください。熱には強いほうです（熱変形温度の目安87℃）。', { basis: 'source', src: ['S12'] });
    if (m === 'PETG') add('petg', 'PETGは糸を引きやすく、はめる所が少しきつく出がち。すき間はPLAより少し多めに。');
    if (m === 'PLA') add('pla', 'PLAは熱に弱く、車の中や直射日光・モーターの近くでは変形することがあります。熱変形温度の目安は57℃（Bambu PLA Basicの試験値。比べるとPETG HFは69℃、ABSは87℃）。', { basis: 'source', src: ['S09', 'S10', 'S12'] });
    if (hot && (m === 'PLA' || !m)) add('heat', '熱くなる所の近くです' + (m === 'PLA' ? 'が、材料はPLAです' : '（材料はまだ決まっていません）') + '。熱変形温度の目安は ' + hdtList() + '（Bambuの試験値）。サーボ・モーターの近くや車内なら、PETG HFかABSを考えてください。', { basis: 'source', src: ['S09', 'S10', 'S12'] });

    var force = ans(note, 'force');
    var strong = has(note, 'force', 'pull') || has(note, 'force', 'weight') || has(note, 'force', 'impact');
    if (strong || W.isAnswered(ans(note, 'forceDetail'))) {
      var ft = '力がかかる部品です。3D印刷は層と層の間（積層方向）に引っ張ると割れやすいので、力の向きに層が沿うように刷る向きを決め、外周の壁を3〜4周以上・角に丸みを付けてください。';
      var fd = ans(note, 'forceDetail');
      if (fd && W.isAnswered(fd)) ft += ' 力の向き・大きさ: ' + W.answerText(W.byId('forceDetail'), fd, M.circled) + '。';
      add('force', ft);
    }
    var layerAcross = has(note, 'layer', 'across');
    if (strong || layerAcross || W.isAnswered(ans(note, 'forceDetail'))) {
      var mid = C.MATERIAL_FOR_CHOICE[m];
      var cand = mid ? [C.materialById(mid)] : C.MATERIALS;
      var ot = (layerAcross ? '力が積み重ね（上下）の向きにかかります。' : '') + '層をまたぐ向き（Z）の曲げ強さは、層に沿う向き（XY）より弱くなります。Bambuの試験片では ' +
        cand.map(function (x) { return x.short + ' は ' + x.strengthWeak + '/' + x.strengthAlong + 'MPa（約' + C.weakPct(x) + '%）'; }).join('、') +
        '。実際の部品は、形や壁の厚さでさらに弱くなることがあります。強さの計算ではいつも弱いほう（Z）の値を使います。';
      add('orient', ot, { basis: 'source', src: ['S09', 'S10', 'S11', 'S16'] });
    }
    if (has(note, 'force', 'pull') || has(note, 'force', 'weight')) add('creep', '長い時間ずっと力がかかる部品は、樹脂がゆっくり伸びて緩むことがあります（推測。数字の出典は確認できていません）。肉を厚く・PETGやABSに・金属で補強、を考えて、試し刷りを1週間置いて確かめてください。', { basis: 'guess' });
    if (has(note, 'attach', 'wire') || has(note, 'force', 'pull')) {
      var wq = ans(note, 'wire'), wd = null;
      if (wq && wq.text) { var mm = /(\d+(?:[.．]\d+)?)/.exec(String(wq.text).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })); if (mm) { wd = C.parseNum(mm[1], { min: 0.05, max: 5 }); if (Number.isNaN(wd)) wd = null; } }
      var wt = 'ワイヤー・糸が通る穴や角は丸く（R0.5mm以上）して、引っ張ったときに削れたり切れたりしないようにしてください。曲げて掛ける丸い部分（プーリー）の直径は、ワイヤーの直径の8倍以上が出発点です（ダイニーマなどUHMWPEの目安は8〜15倍）。';
      if (wd) wt += ' 太さ' + wd + 'mm なら、プーリーは直径' + Math.round(wd * 8 * 100) / 100 + 'mm以上。';
      if (has(note, 'wire', 'steel') || has(note, 'wire', 'thread') || has(note, 'wire', 'other')) wt += ' （この「8倍」の出典はUHMWPEのものだけです。金属のワイヤーや糸は、ワイヤーの説明書の最小曲げ径を見てください）';
      add('wire', wt, { basis: 'source', src: ['S54'] });
    }
    var pos = ans(note, 'position');
    if (has(note, 'position', 'tip') || has(note, 'position', 'mid')) add('tip', (has(note, 'position', 'tip') ? '先（指先・足先）の部品です。' : '途中（腕・もも）の部品です。') + '動かすのに必要な力と揺れは、回る中心からの距離の2乗で効きます（慣性 I ≒ 質量×距離²）。先に行くほど、薄く・肉抜き・内部のうめ具合を減らして軽くしてください。重いもの（モーター）はできるだけ根元（胴体）の近くへ。' + (pos && pos.text ? ' 重さの上限: ' + line(pos.text) + '。' : ''), { basis: 'source', src: ['S04'] });

    var moving = has(note, 'move', 'rotate') || has(note, 'move', 'slide') || has(note, 'move', 'bend');
    if (moving) {
      var mt = '動く部品です。動く範囲の両端（例: 0°と90°）で隣の部品と当たらないか確認し、動く所のすき間は0.3〜0.5mmが目安です。';
      var rg = ans(note, 'range');
      if (rg && W.isAnswered(rg)) mt += ' 動く範囲: ' + W.answerText(W.byId('range'), rg, M.circled) + '。';
      add('move', mt + '（動く部分のすき間は0.3mm以上を勧める資料があります）', { basis: 'source', src: ['S15'] });
    }
    if (has(note, 'move', 'bend')) add('bend', 'しなる部品は、しなる方向と積層の向きが大事です（層をまたいで曲げると折れやすい）。PETGの方がPLAより折れにくいです。');

    var fit = ans(note, 'fit');
    if (fit && !fit.unknown && fit.choice) {
      var fv = { tight: 'きつめ: 片側0.05〜0.1mm', normal: '普通: 片側0.15〜0.2mm', loose: 'ゆるめ・よく回る: 片側0.25〜0.4mm' }[fit.choice];
      if (fv) add('fit', 'はめあいのすき間の目安 → ' + fv + '（材料とプリンターのくせで変わるので、試し刷りで調整）。' + (fit.dims && fit.dims.length ? ' はめる場所: ' + fit.dims.map(M.circled).join('') + '。' : ''));
    }
    var cl = ans(note, 'clearance');
    if (cl && W.isAnswered(cl) && !cl.unknown) add('clearance', '隣の部品とのすき間: ' + W.answerText(W.byId('clearance'), cl, M.circled) + '。');

    var bt = ans(note, 'bottom');
    add('support', '45°より寝た張り出し（オーバーハング）や横向きの穴はサポートが要りやすい。サポートを付けた面は荒れるので、はめる面・見える面に付かない向きを優先し、横向きの穴は上をとがらせる（ティアドロップ形）と支え無しで刷りやすいです。ベッドにつく底の角は、丸め（フィレット）にせず斜めの面取り（チャンファ）にすると、サポートなしで刷りやすくなります。' + (has(note, 'bottom', 'slanted') ? ' 底にしたい面が斜め・丸いので、底に平らな面を足せないか考えてください。' : '') + (bt && bt.text ? ' 下にしたい面・見せたい面: ' + line(bt.text) + '。' : ''), { basis: 'source', src: ['S13', 'S15'] });
    var nz = ans(note, 'nozzle');
    var nzv = nz && !nz.unknown ? nz.choice : '';
    if (nzv === '0.8') add('nozzle', '0.8mmノズルは細かい形が苦手です。壁は2.4mm以上、直径2mm以下の小さな穴や細い文字は潰れやすいので、穴は後からドリルで仕上げる前提も検討してください。');
    else add('wall', '壁の厚さは、押し出す線の太さの整数倍にします。0.4mmノズルの線は約0.45mmなので、壁は2〜4周分＝0.9〜1.8mm。力がかかる所は3周（約1.35mm）以上、ネジ周りは2mm前後。1周分（約0.45mm）より薄い壁は刷れません。', { basis: 'source', src: ['S15'] });
    if (has(note, 'needPart', 'merge')) add('merge', '「隣の部品とまとめて1個にしたい」と答えています。ネジやブラケットを減らせると軽く壊れにくくなります（GEは燃料ノズルの約20点の部品を3Dプリントの1点にまとめました）。ただし、組み立てや刷る向き・サポートが難しくならないか確認し、案を出してください。', { basis: 'source', src: ['S26', 'S01'] });
    if (has(note, 'needPart', 'split')) add('split', '「分けた方が強い・刷りやすいかも」と答えています。力がかかる向きに層が沿うように、部品を分けて別々の向きで刷る案も考えてください。', { basis: 'source', src: ['S16'] });
    var pinch = has(note, 'pinch', 'joint') || has(note, 'pinch', 'gear') || has(note, 'pinch', 'edge');
    if (pinch || moving) {
      var pn = calcRes.settings.pinchN;
      var pt = '指をはさむ危険に注意してください' + (pinch ? '（はさまりそうな所: ' + W.answerText(W.byId('pinch'), ans(note, 'pinch'), M.circled) + '）' : '') + '。協働ロボットの規格（ISO/TS 15066）では、手・指に許される力の最大値の目安は' + (pn === C.DEFAULT_SETTINGS.pinchN ? '140N' : pn + 'N（画面で変えた値。規格の値は140N）') + 'です。サーボが全力を出したとき先端で何Nになるかを「③ お試し計算」で確かめ、すき間を作る・力を弱める・はさまない形にしてください。これは目安の表示で、おもちゃの安全基準ではありません。';
      add('pinch', pt, { basis: 'source', src: ['S38'] });
    }
    // 計算の結果から出る注意
    if (calcRes.bend && calcRes.bend.ok && calcRes.bend.judge !== 'ok') add('calc_bend', '簡易計算（曲げ）で「' + calcRes.bend.judge_text + '」: 実際の安全率 ' + calcRes.bend.safety_actual + '倍（必要 ' + calcRes.bend.sf_required + '倍）。太く・短く・角に丸みを付けるか、材料や刷る向きを見直してください。目安の数字です。試し刷りで確かめてね。', { basis: 'guess' });
    if (calcRes.servo && calcRes.servo.ok && calcRes.servo.judge !== 'ok') add('calc_servo', '簡易計算（サーボ）で「' + calcRes.servo.judge_text + '」: 使用率 ' + calcRes.servo.usage_pct + '%（目安 ' + calcRes.servo.limit_pct + '%）。腕を短く・軽くするか、トルクの大きいサーボを検討してください。目安の数字です。試し刷りで確かめてね。', { basis: 'guess' });
    if (calcRes.servo && calcRes.servo.ok && calcRes.servo.pinch_over) add('calc_pinch', '簡易計算で、サーボが全力を出すと先端で約' + Math.round(calcRes.servo.tip_force_N) + 'N（挟み込みの目安' + calcRes.servo.pinch_ref_N + 'Nを超える）。指を挟まない形にしてください。目安の数字です。', { basis: 'source', src: ['S38', 'S59'] });
    if (calcRes.cog && calcRes.cog.ok && calcRes.cog.foot && calcRes.cog.judge !== 'ok') add('calc_cog', '簡易計算（重心）で「' + calcRes.cog.judge_text + '」。重い部品を足の近く・低い位置へ寄せるか、足の裏を広げることを考えてください。目安の数字です。試し刷りで確かめてね。', { basis: 'guess' });
    if (has(note, 'qty', 'pair')) add('pair', '左右ペアは鏡うつしの形です。左右を取り違えないよう、ファイル名に L / R を付けてください。');
    return out;
  }

  function requests(note) {
    var r = [
      'CadQueryでモデル化して、STEP と STL を出してください（ファイル名に版 例: _v1 を付ける）。',
      'まずは「たたき台」でOKです。「変えちゃダメ」の寸法は変えないでください。「相談すれば変えてOK」の寸法は、変える案とその理由を添えて提案してください。',
      '「変えちゃダメ」でも、理由が「なんとなく」・未入力のものは、もっと良い値に変えて提案してかまいません（変えたら理由を書いてください）。',
      '「未回答」「まだ測ってない」と書いてある項目は、勝手に決めたり補ったりしないでください。作る前に質問で返してください（「おまかせ」ではありません）。',
      '最初に「合格条件」を読んで、それを満たせる形かどうか確かめてください。決まっていない・足りないときは質問で返してください。',
      '形を整える前に、なくせる部品やネジ、隣の部品とまとめられる所を先に提案してください。',
      '刷る向きとサポートの有無を提案してください（力の向き・はめる面・見た目も考えて）。',
      '穴やはめあいに入れた補正値を書いてください（試し刷りで調整するため）。',
      '完成したら、質量（g）と重心の位置（部品の基準点から mm）を書いてください（全体の重さと重心の計算に使います）。',
      'わからない点や矛盾があれば、作る前に質問で返してください。'
    ];
    var strong = has(note, 'force', 'pull') || has(note, 'force', 'weight') || has(note, 'force', 'impact') || has(note, 'layer', 'across');
    var cr = C.runAll(note.calc);
    if (strong || (cr.bend && cr.bend.ok)) r.push('力がかかる部品なので、できれば有限要素法（FEM）で、力の向きと大きさ（この仕様書の答えと③計算の入力）から、最大の応力・たわみ・安全率を出してください。材料の強さは、層をまたぐ向き（Z）の弱い値で見てください。');
    if (has(note, 'qty', 'pair')) r.push('左右ペア（鏡うつし）の2つを作ってください。');
    return r;
  }

  // 古い版の質問の答え（答えたもの・「わからない」を選んだものだけ）。答えていない質問は出さない（質問の流れはやめたため）
  function visibleAnswered(note) {
    return W.visibleQuestions(note.answers || {}).map(function (q) { return { q: q, a: ans(note, q.id) }; })
      .filter(function (x) { return x.a && (W.isAnswered(x.a) || x.a.unknown); });
  }

  // 「相談してよい点」と「まだ決まっていない点」。未回答を「おまかせ」にしない（勝手に決めず、質問で返してもらう）。
  function aiItems(note) {
    var items = [];
    M.allDims(note).forEach(function (x) {
      var d = x.dim, f = M.dimFlex(d), base = '寸法 ' + M.circled(d.no) + ' ' + M.dimKindLabel(d.kind) + ' ' + M.formatMm(d.value);
      var memo = d.memo ? ' — ' + line(d.memo) : '';
      if (f === 'ask') items.push(base + '（相談すれば変えてOK。変えるなら案と理由を添えて）' + memo);
      else if (f === 'unmeasured') items.push(base + '（まだ測ってない。今の数字は仮。勝手に確定せず質問してください）' + memo);
      else if (f === '') items.push(base + '（変えてよいか 未回答。変えず、質問で返してください）' + memo);
    });
    visibleAnswered(note).forEach(function (x) {
      var t = x.q.title.replace(/（いくつでも）/, '');
      if (!x.a || !W.isAnswered(x.a)) items.push(t + ' → 未回答（まだ決まっていません。勝手に決めず、作る前に質問してください）');
      else if (x.a.unknown) items.push(t + ' → わからない（本人が「わからない」と選んだ。案と理由を添えて提案してください）' + (x.a.text ? '（メモ: ' + line(x.a.text) + '）' : ''));
    });
    if (M.briefIsEmpty(note.brief)) items.push('合格条件 → 未回答（まだ書かれていません。合格の基準が決まっていないので、作る前に質問してください）');
    ((note.open) || []).forEach(function (o) { if (o && !o.done && String(o.text || '').trim()) items.push(line(o.text) + ' → まだ決まっていません（勝手に決めず、作る前に質問してください）'); });
    items.push('上に書いていない形や寸法（肉厚、角の丸み、補強のリブ、肉抜きなど）');
    return items;
  }

  // 未回答の一覧（機械が数えられるように別に出す）
  function unansweredList(note) {
    var out = [];
    if (M.briefIsEmpty(note.brief)) out.push({ kind: 'brief', what: '合格条件' });
    else if (!(note.brief.criteria || []).some(function (c) { return String(c.text || '').trim(); })) out.push({ kind: 'brief', what: '合格の基準（合格条件の一覧）' });
    M.allDims(note).forEach(function (x) {
      var d = x.dim;
      if (!M.dimFlex(d)) out.push({ kind: 'dim_flex', no: d.no, what: '寸法' + M.circled(d.no) + ' 変えてよさ' });
      if (!d.source) out.push({ kind: 'dim_source', no: d.no, what: '寸法' + M.circled(d.no) + ' 出どころ' });
      if (M.dimFlex(d) === 'unmeasured') out.push({ kind: 'dim_unmeasured', no: d.no, what: '寸法' + M.circled(d.no) + ' まだ測ってない' });
      if (d.value == null) out.push({ kind: 'dim_value', no: d.no, what: '寸法' + M.circled(d.no) + ' 長さ未入力' });
    });
    ((note.open) || []).forEach(function (o) { if (o && !o.done && String(o.text || '').trim()) out.push({ kind: 'open', what: String(o.text).slice(0, 300) }); });
    return out;
  }

  // 出力前のチェックリスト（葵 工事設計部長へ）
  function designerChecklist(note) {
    var L = [
      '印刷データ（STL / STEP）を書き出す前に、正面図・横から見た図・背面図・断面図（切り口の図）を出して、アキヤさんに見せる',
      '「変えちゃダメ」の寸法が、図の中でそのまま守られている',
      'すき間・はめあい・穴の補正値を、図か一覧に書いてある',
      '「未回答」「まだ測ってない」の項目を、勝手に決めずに質問へ戻した',
      'ファイル名に版（例: _v1）を付けた（試作の号と対応させる）'
    ];
    if (note.checks && (note.checks.assembly || note.checks.motion)) L.push('組み立ての順や、動く範囲の全部（端と途中）で、ぶつからないことを図やモデルで確かめた（これは強さの確認ではありません）');
    if (note.checks && note.checks.load) L.push('力がかかる所は、ぶつかり確認とは別に、強さを確かめた（FEM・厚みの見直し・試作での確認など）。計算だけで「安全」とは言わない');
    return L;
  }

  function calcJson(note) {
    var r = C.runAll(note.calc);
    function strip(x) { return x; }
    return {
      note: C.DISCLAIMER + ' 材料の値は標準の試験片での結果です。安全率・使用率の初期値は推測、Ktは目安です。',
      settings: r.settings,
      settings_info: Object.keys(C.SETTING_INFO).reduce(function (o, k) { o[k] = { label: C.SETTING_INFO[k].label, unit: C.SETTING_INFO[k].unit, basis: C.SETTING_INFO[k].basis === 'guess' ? '推測' : '出典あり', default: C.DEFAULT_SETTINGS[k], changed: r.settings[k] !== C.DEFAULT_SETTINGS[k] }; return o; }, {}),
      bend: r.bend ? strip(r.bend) : null,
      servo: r.servo ? strip(r.servo) : null,
      cog: r.cog ? strip(r.cog) : null
    };
  }
  function materialsJson() {
    return {
      source: 'Bambu Lab 公式の試験データ（標準の試験片。実際の部品はもっと弱いことがあります）',
      units: { strength: 'MPa（曲げ強さ）', modulus: 'MPa（曲げ弾性率）', impact: 'kJ/m²（XY）', hdt: '℃（0.45MPa）' },
      items: C.MATERIALS.map(function (m) {
        return { id: m.id, name: m.name, bend_strength_weak_z: m.strengthWeak, bend_strength_along_xy: m.strengthAlong, weak_pct_of_xy: C.weakPct(m),
          bend_modulus_weak_z: m.modWeak, bend_modulus_along_xy: m.modAlong, impact_xy_kjm2: m.impact, hdt_c: m.hdt, sources: m.src.split(' ') };
      })
    };
  }
  function refsJson(cs) {
    var ids = {};
    cs.forEach(function (c) { (c.sources || []).forEach(function (i) { ids[i] = 1; }); });
    ['S09', 'S10', 'S11', 'S12'].forEach(function (i) { ids[i] = 1; });
    return Object.keys(ids).sort().filter(function (i) { return SRC[i]; }).map(function (i) { return { id: i, title: SRC[i].title, url: SRC[i].url }; });
  }

  // ---------- 合格条件・確かめるブロック・試作記録（schema 3） ----------
  function briefJson(note) {
    var b = note.brief || { purpose: '', usage: '', criteria: [] };
    return {
      answered: !M.briefIsEmpty(b), purpose: b.purpose || '', usage: b.usage || '',
      criteria: (b.criteria || []).filter(function (c) { return String(c.text || '').trim(); }).map(function (c) { return { text: c.text, how_to_check: c.how || '' }; })
    };
  }
  function checksJson(note) {
    return M.CHECK_DEFS.filter(function (def) { return note.checks && note.checks[def.id]; }).map(function (def) {
      var c = note.checks[def.id];
      var r = {
        id: def.id, title: def.title, memo: c.memo || '',
        items: def.items.map(function (it) {
          var x = c.items[it.id] || { st: '', text: '' };
          var o = { id: it.id, question: it.q, text: x.text || '' };
          if (it.type === 'st') { o.state = x.st || 'unchecked'; o.state_label = M.stLabel(x.st); }
          return o;
        })
      };
      if (def.id === 'load') {
        var cr = C.runAll(note.calc);
        r.calc_link = { see: 'calculations', bend: cr.bend && cr.bend.ok ? { judge: cr.bend.judge, judge_text: cr.bend.judge_text, safety_actual: cr.bend.safety_actual } : null,
          servo: cr.servo && cr.servo.ok ? { judge: cr.servo.judge, judge_text: cr.servo.judge_text, usage_pct: cr.servo.usage_pct } : null };
        r.notice = CAUTION_CALC_ONLY;
      } else r.notice = CAUTION_NOT_STRENGTH;
      return r;
    });
  }
  function trialPhotoFiles(note) {
    var out = [];
    (note.prints || []).forEach(function (p) {
      (p.photos || []).forEach(function (ph, i) { out.push({ print: p, photo: ph, file: T.printPhotoName(p, i, ph.mime) }); });
    });
    return out;
  }
  function trialsJson(note) {
    return T.sortedPrints(note).map(function (p) {
      return {
        no: p.no, label: '第' + p.no + '号', created_at: p.createdAt, locked_at: p.lockedAt || null,
        material: p.material, orientation: p.orientation, settings: p.settings,
        changes_and_why: p.changes, verdict: p.verdict || 'unjudged', verdict_label: M.verdictLabel(p.verdict),
        criteria_at_the_time: p.criteriaSig,
        points: p.points.map(function (x) {
          var df = T.diffMm(x);
          return { label: x.label, dim_no: x.dimNo, design_mm: x.designMm, measured_mm: x.measuredMm, diff_mm: df,
            method: x.method || '', method_label: x.method ? M.toolLabel(x.method) : '未記入',
            cause: x.cause || '', cause_label: M.causeLabel(x.cause), next_change: x.next };
        }),
        feel: { tightness: p.feel.tight || '', tightness_label: lookupLabel(M.FEEL_TIGHT, p.feel.tight), wobble: p.feel.wobble || '', wobble_label: lookupLabel(M.FEEL_AMOUNT, p.feel.wobble),
          snag_place: p.feel.snag, warp: p.feel.warp || '', warp_label: lookupLabel(M.FEEL_AMOUNT, p.feel.warp), memo: p.feel.memo },
        photos: p.photos.map(function (ph, i) { return { file: T.printPhotoName(p, i, ph.mime), caption: ph.caption || '' }; }),
        edits_after_locked: p.edits || [],
        changed_from_previous: (function () { var prev = T.sortedPrints(note).filter(function (q) { return q.no < p.no; }).pop(); return prev ? T.changedConditions(prev, p) : []; })()
      };
    });
  }
  function lookupLabel(list, v) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][1]; return ''; }
  function comparisonJson(note) {
    var l = T.sortedPrints(note);
    if (l.length < 2) return null;
    var a = l[l.length - 2], b = l[l.length - 1];
    var c = T.compare(note, a.no, b.no);
    return {
      from: a.no, to: b.no, warnings: c.warnings, changed_conditions: c.changed, hint: c.hint,
      rows: c.rows.map(function (r) {
        return { label: r.label,
          from: r.a ? { design_mm: r.a.designMm, measured_mm: r.a.measuredMm, diff_mm: r.diffA, cause_label: M.causeLabel(r.a.cause), next_change: r.a.next } : null,
          to: r.b ? { design_mm: r.b.designMm, measured_mm: r.b.measuredMm, diff_mm: r.diffB, cause_label: M.causeLabel(r.b.cause), next_change: r.b.next } : null,
          diff_moved_mm: r.moved == null ? null : r.moved, same_method: r.methodSame };
      })
    };
  }

  // ---------- 台帳（schema 4） ----------
  function ledgerJson(note) {
    var n = LG.migrate(JSON.parse(JSON.stringify(note)));   // 元のノートは変えない
    return {
      status: { code: LG.status(n), label: LG.statusText(n), auto: !n.status },
      essentials: LG.essentials(n).map(function (e) { return { id: e.id, label: e.label, done: e.done }; }),
      parts: n.parts.map(function (p) { return { name: p.name, shape: p.shape, shape_label: LG.shapeLabel(p.shape), make: p.make, make_label: LG.makeLabel(p.make), memo: p.memo }; }),
      curve_note: n.parts.some(function (p) { return p.shape === 'curve'; }) ? LG.CURVE_NOTE : '',
      no_joints: n.noJoints,
      joints: n.joints.map(function (j) {
        var g = LG.gapJudge(j);
        return { name: j.name, kind: j.kind, kind_label: LG.jointKindLabel(j.kind), a: { name: j.aName, mm: j.aMm, source: j.aSource }, b: { name: j.bName, mm: j.bMm, source: j.bSource },
          gap_mm: g.g, gap_target_mm: { min: j.gapMin, max: j.gapMax }, gap_judge: g.judge, gap_judge_text: g.text, flex: j.flex, flex_label: M.flexLabel(j.flex), memo: j.memo };
      }),
      look: (n.lookOn || LG.lookHasArt(n.look)) ? n.look : null,   // v0.6.0: つくり方 build_mode・質感 surface_texture は look.buildMode / look.surfaceTexture（選んだときだけ）
      look_art: (function () { var a = M.lookArt(n.look), o = { text_on: !!n.lookOn }; if (a.buildMode) { o.build_mode = a.buildMode; o.build_mode_label = M.buildModeLabel(a.buildMode); } if (a.surfaceTexture) { o.surface_texture = a.surfaceTexture; o.surface_texture_label = M.surfaceLabel(a.surfaceTexture); } return o.build_mode || o.surface_texture ? o : null; })(),
      next: n.next.filter(function (x) { return !x.done && x.text; }).map(function (x) { return { who: x.who, who_label: LG.whoLabel(x.who), text: x.text }; }),
      open: n.open.filter(function (x) { return !x.done && x.text; }).map(function (x) { return x.text; }),
      decisions: LG.sortedDecisions(n).reverse().map(function (d) { return { at: d.at, who: d.who, who_label: LG.whoLabel(d.who, d.whoName), kind: d.kind, kind_label: LG.kindLabel(d.kind), text: d.text, why: d.why, voided: d.voided, void_why: d.voidWhy }; })
    };
  }

  // v0.6.0: 写真の向き・真似したい所・ピンと枠。あるものだけ出す（ない写真には何も足さない）。
  // しるしの座標は寸法と同じ「写真の画素」。point/circle の x,y は中心、rect の x,y は左上（w,h は大きさ）。x_rel,y_rel は 0〜1 の割合。
  function photoArtJson(p) {
    var x = M.photoExtras(p), o = {};
    if (x.view) { o.view = x.view; o.view_text = M.viewLabel(x.view); }
    if (x.borrow) { o.borrow = x.borrow; o.borrow_text = x.borrow.map(M.borrowLabel); }
    if (x.marks) {
      var W = p.width || 0, H = p.height || 0;
      o.marks = x.marks.map(function (m, i) {
        var r = { letter: M.markLetter(i), id: m.id, shape: m.shape, shape_text: M.markShapeLabel(m.shape), x: m.x, y: m.y };
        if (m.shape === 'circle') r.r = m.r;
        if (m.shape === 'rect') { r.w = m.w; r.h = m.h; }
        if (W > 0 && H > 0) { r.x_rel = Math.round(m.x / W * 10000) / 10000; r.y_rel = Math.round(m.y / H * 10000) / 10000; }
        r.label = m.label; r.priority = m.priority; r.priority_text = M.markPriorityLabel(m.priority);
        if (m.color) r.color = m.color;
        if (m.memo) r.memo = m.memo;
        return r;
      });
    }
    return o;
  }

  function buildJson(note, opts) {
    opts = opts || {};
    var lj = ledgerJson(note);
    var files = filesById(note);
    var answers = {};
    visibleAnswered(note).forEach(function (x) {
      var a = x.a || null;
      answers[x.q.id] = {
        question: x.q.title,
        answered: W.isAnswered(a),
        unknown: !!(a && a.unknown),
        choice: a ? a.choice : null,
        choice_labels: a && a.choice != null ? (Array.isArray(a.choice) ? a.choice : [a.choice]).map(function (v) { return W.choiceLabel(x.q, v); }) : [],
        text: a ? (a.text || '') : '',
        dims: a ? (a.dims || []) : [],
        display: W.answerText(x.q, a, M.circled)
      };
    });
    var dims = M.allDims(note).map(function (x) {
      var d = x.dim, p = x.photo, f = files[p.id];
      var w = p.width || 1, h = p.height || 1;
      return {
        no: d.no, label: M.circled(d.no), value_mm: d.value, kind: d.kind, kind_label: M.dimKindLabel(d.kind),
        priority: M.dimPriority(d), priority_label: { must: '変えちゃダメ（必ず守る）', ai: '相談すれば変えてOK' }[M.dimPriority(d)] || M.flexLabel(M.dimFlex(d)),
        flex: M.dimFlex(d), flex_label: M.flexLabel(M.dimFlex(d)),
        source: d.source || '', source_label: M.sourceLabel(d.source),
        tool: d.tool, tool_label: M.toolLabel(d.tool), memo: d.memo || '',
        reason: d.reason || '', reason_label: d.reason ? M.reasonLabel(d.reason) : '', spread_mm: d.spread == null ? null : d.spread,
        photo: { index: f.index, file: f.file, annotated_file: f.annotated, label: p.label },
        line_px: { x1: Math.round(d.x1), y1: Math.round(d.y1), x2: Math.round(d.x2), y2: Math.round(d.y2) },
        line_rel: { x1: +(d.x1 / w).toFixed(4), y1: +(d.y1 / h).toFixed(4), x2: +(d.x2 / w).toFixed(4), y2: +(d.y2 / h).toFixed(4) }
      };
    });
    var cs = cautions(note).map(function (c) { c.basis_label = c.basis === 'guess' ? '推測' : (c.basis === 'source' ? '出典あり' : '経験則（出典なし）'); return c; });
    function choice1(id) { var a = ans(note, id); return a && !a.unknown && a.choice != null ? a.choice : null; }
    return {
      schema: 'cocomi3d-spec',
      schema_version: SPEC_SCHEMA_VERSION,
      generator: { app: 'COCOMI3D設計ノート', version: opts.version || '' },
      created_at: opts.now || new Date().toISOString(),
      note_id: note.id,
      part: { name: note.name },
      units: 'mm',
      answers: answers,
      dimensions: dims,
      must_keep: dims.filter(function (d) { return d.priority === 'must'; }).map(function (d) { return d.no; }),
      ai_free: dims.filter(function (d) { return d.priority === 'ai'; }).map(function (d) { return d.no; }),
      pending: dims.filter(function (d) { return d.priority === 'pending'; }).map(function (d) { return d.no; }),
      brief: briefJson(note),
      checks: checksJson(note),
      trials: trialsJson(note),
      comparison: comparisonJson(note),
      designer_checklist: designerChecklist(note),
      unanswered: unansweredList(note),
      status: lj.status, essentials: lj.essentials, parts: lj.parts, curve_note: lj.curve_note, no_joints: lj.no_joints, joints: lj.joints,
      look: lj.look, look_art: lj.look_art || undefined, next: lj.next, open: lj.open, decisions: lj.decisions,
      notices: { interference_is_not_strength: CAUTION_NOT_STRENGTH, calculation_is_not_proof: CAUTION_CALC_ONLY },
      print: {
        printer: 'Bambu Lab P2S',
        material: choice1('material'),
        nozzle_mm: choice1('nozzle') ? Number(choice1('nozzle')) : null,
        quantity: choice1('qty'),
        size_limit: ans(note, 'sizeLimit') ? (ans(note, 'sizeLimit').text || choice1('sizeLimit')) : null,
        wishes: choice1('wishes') || []
      },
      cautions: cs,
      calculations: calcJson(note),
      materials_reference: materialsJson(),
      references: refsJson(cs),
      requests: requests(note),
      ai_items: aiItems(note),
      photos: photoFiles(note).map(function (f) {
        return Object.assign({ index: f.index, file: f.file, annotated_file: f.annotated, label: f.photo.label, label_text: M.photoLabel(f.photo.label),
          caption: f.photo.caption || '', width: f.photo.width, height: f.photo.height,
          dims: (f.photo.dims || []).map(function (d) { return d.no; }).sort(function (a, b) { return a - b; }) }, photoArtJson(f.photo));
      }),
      future: { prints: [], revisions: note.revisions || [] }   // 古い版との互換のために残す。試作記録は trials に入っています
    };
  }

  function buildMarkdown(note, opts) {
    opts = opts || {};
    var json = opts.json || buildJson(note, opts);
    var L = [];
    function A(id, label) {
      var q = W.byId(id); var a = ans(note, id);
      var vis = W.visibleQuestions(note.answers || {}).some(function (x) { return x.id === id; });
      if (!vis || !a || !(W.isAnswered(a) || a.unknown)) return;
      L.push('- ' + label + ': ' + line(W.answerText(q, a, M.circled)));
    }
    L.push('# 部品仕様書: ' + line(note.name));
    L.push('');
    L.push('> COCOMI3D設計ノート ' + (opts.version || '') + ' で作成 / ' + jstString(json.created_at) + ' / spec schema_version ' + SPEC_SCHEMA_VERSION + '（2で計算・理由・出典、3で合格条件・出どころ・確かめるブロック・試作記録、4で台帳（いきさつ・部品・つなぎ目・見た目）を追加。前の項目はそのまま）');
    L.push('> この spec.md・spec.json・photos/ の写真はセットです。寸法の矢印は photos/*_arrows.png を見てください。単位はすべて mm。');
    L.push('');
    L.push('## 1. 合格条件（先に決めたこと）');
    var br = json.brief;
    if (!br.answered) L.push('（未回答: まだ書かれていません。合格の基準が決まっていないので、作る前に質問してください）');
    else {
      L.push('- めあて: ' + (br.purpose ? line(br.purpose) : '（未回答）'));
      L.push('- 使う場面・条件: ' + (br.usage ? line(br.usage) : '（未回答）'));
      if (!br.criteria.length) L.push('- 合格の基準: （未回答）');
      else { L.push('- 合格の基準:'); br.criteria.forEach(function (c, i) { L.push('  ' + (i + 1) + '. ' + line(c.text) + (c.how_to_check ? '（確かめ方: ' + line(c.how_to_check) + '）' : '')); }); }
    }
    L.push('');
    L.push('## 2. どんな物か（台帳から）');
    L.push('- 状態: ' + json.status.label);
    L.push('- 5つの必須チェック: ' + json.essentials.map(function (e) { return (e.done ? '✓' : '□') + e.label; }).join(' / '));
    L.push('- 次にやること: ' + (json.next.length ? json.next.map(function (x) { return x.who_label + '「' + line(x.text) + '」'; }).join('、') : '（まだ決めていない）'));
    L.push('- まだ決まっていないこと: ' + (json.open.length ? json.open.map(line).join('、') + '（おまかせではありません。勝手に決めず質問してください）' : '（なし）'));
    if (json.parts.length) {
      L.push('');
      L.push('### 部品');
      json.parts.forEach(function (p) { L.push('- ' + line(p.name) + '（' + p.shape_label + '・作り方: ' + p.make_label + '）' + (p.memo ? ' ' + line(p.memo) : '')); });
      if (json.curve_note) L.push('- ⚠ ' + json.curve_note);
    }
    L.push('');
    L.push('### つなぎ目（部品どうしがくっつく所）');
    if (!json.joints.length) L.push(json.no_joints ? '（つなぎ目なし）' : '（未回答: つなぎ目があるかどうか、まだ決まっていません）');
    else {
      L.push('| つなぎ目 | 種類 | A | B | すき間（A−B） | ねらい | 判定 | 変えてよさ | メモ |');
      L.push('|---|---|---|---|---|---|---|---|---|');
      json.joints.forEach(function (j) {
        function side(x) { return cell(x.name || '—') + ' ' + (x.mm == null ? '—' : M.formatMm(x.mm)) + (x.source ? '（' + M.sourceLabel(x.source) + '）' : ''); }
        L.push('| ' + cell(j.name || '—') + ' | ' + j.kind_label + ' | ' + side(j.a) + ' | ' + side(j.b) + ' | ' + (j.gap_mm == null ? '—' : M.formatMm(j.gap_mm)) + ' | ' + (j.gap_target_mm.min == null ? '?' : j.gap_target_mm.min) + '〜' + (j.gap_target_mm.max == null ? '?' : j.gap_target_mm.max) + 'mm | ' + j.gap_judge_text + ' | ' + (j.flex ? j.flex_label : '未回答') + ' | ' + cell(j.memo) + ' |');
      });
    }
    if (json.look) {
      L.push('');
      L.push('### 見た目を大事にするところ');
      if (!json.look_art || json.look_art.text_on) [['mood', '雰囲気'], ['refs', '参考の絵'], ['place', '置き場所・見る向き'], ['size', '大きさ'], ['keep', 'ゆずれない所'], ['free', 'おまかせにする所']].forEach(function (k) { L.push('- ' + k[1] + ': ' + (json.look[k[0]] ? line(json.look[k[0]]) : '未回答')); });
      if (json.look_art) { if (json.look_art.build_mode) L.push('- つくり方: ' + json.look_art.build_mode_label); if (json.look_art.surface_texture) L.push('- 表面の質感: ' + json.look_art.surface_texture_label); }
    }
    if (json.answers && Object.keys(json.answers).length) { L.push(''); L.push('### 古い版の質問の答え（答えたものだけ）'); }
    A('what', '部品'); A('needPart', '本当に要る？'); A('attach', '付ける相手'); A('fix', '留め方'); A('screw', 'ネジ'); A('screwHole', 'ネジの効かせ方');
    A('move', '動き'); A('position', 'ロボットのどこ'); A('range', '動く範囲'); A('pinch', '指がはさまる所'); A('force', '力'); A('forceDetail', '力の向き・大きさ'); A('layer', '積み重ねの向きに力？'); A('wire', 'ワイヤー'); A('clearance', '隣とのすき間'); A('fit', 'はめあい');
    L.push('');
    L.push('## 3. 寸法（出どころと、変えてよいか）');
    L.push('> 出どころ: 実測＝自分で測った / メーカー資料＝説明書の値 / 仮定＝とりあえずの数字 / 計算＝計算で出した。「未回答」「まだ測ってない」は、おまかせではありません。');
    function dimTable(title, list) {
      L.push('');
      L.push('### ' + title);
      if (!list.length) { L.push('（なし）'); return; }
      L.push('| 番号 | 寸法 | 種類 | 出どころ | 変えてよさ | 理由 | 写真 | 測った道具 | 3回測った差 | メモ |');
      L.push('|---|---|---|---|---|---|---|---|---|---|');
      list.forEach(function (d) {
        L.push('| ' + d.label + ' | ' + M.formatMm(d.value_mm) + ' | ' + d.kind_label + ' | ' + (d.source ? d.source_label : '未回答') + ' | ' + (d.flex ? d.flex_label : '未回答') + ' | ' + (d.priority === 'must' ? (d.reason_label || '未入力') : '—') + ' | ' + cell(d.photo.annotated_file) + ' | ' + (d.source === 'measured' || !d.source ? d.tool_label : '—') + ' | ' + (d.spread_mm == null ? '—' : M.formatMm(d.spread_mm)) + ' | ' + cell(d.memo) + ' |');
      });
    }
    if (!json.dimensions.length) L.push('（まだ寸法がありません）');
    dimTable('3-1. 変えちゃダメ', json.dimensions.filter(function (d) { return d.priority === 'must'; }));
    dimTable('3-2. 相談すれば変えてOK', json.dimensions.filter(function (d) { return d.priority === 'ai'; }));
    dimTable('3-3. まだ測ってない・変えてよいか未回答（勝手に決めず質問してください）', json.dimensions.filter(function (d) { return d.priority === 'pending'; }));
    L.push('');
    L.push('## 4. 相談してよい点・まだ決まっていない点');
    json.ai_items.forEach(function (s) { L.push('- ' + line(s)); });
    L.push('');
    L.push('## 5. 印刷の条件');
    L.push('- プリンター: Bambu Lab P2S');
    A('heat', '熱くなる所'); A('material', '材料'); A('nozzle', 'ノズル'); A('bottom', '下にする面'); A('qty', '個数'); A('sizeLimit', '大きさの上限'); A('wishes', '希望');
    L.push('');
    L.push('## 6. 確かめるブロック（必要なものだけ）');
    if (!json.checks.length) L.push('（追加なし。組み立て・動く・力がかかる、のうち必要なものがあれば、ノートで足せます）');
    json.checks.forEach(function (c) {
      L.push('### ' + c.title);
      c.items.forEach(function (it) { L.push('- ' + it.question + ' → ' + (it.state ? it.state_label + (it.text ? '（' + line(it.text) + '）' : '') : (it.text ? line(it.text) : '（未回答）'))); });
      if (c.memo) L.push('- メモ: ' + line(c.memo));
      if (c.calc_link) {
        var cb = c.calc_link.bend, cs2 = c.calc_link.servo;
        L.push('- お試し計算とのつながり: ' + (cb || cs2 ? [cb ? '曲げ「' + cb.judge_text + '」（安全率 ' + cb.safety_actual + '倍）' : '', cs2 ? 'サーボ「' + cs2.judge_text + '」（使用率 ' + cs2.usage_pct + '%）' : ''].filter(Boolean).join(' / ') + '（詳しくは「8. 計算の結果」）' : 'まだ計算していません'));
      }
      L.push('- ⚠ ' + c.notice);
    });
    L.push('');
    L.push('## 7. 注意（設計部長のノウハウから自動で付けています）');
    json.cautions.forEach(function (c) { L.push('- ' + line(c.text) + (c.basis === 'guess' ? ' 【推測】' : '') + (c.sources && c.sources.length ? ' 〔出典: ' + c.sources.join(' ') + '〕' : '')); });
    L.push('');
    L.push('## 8. 計算の結果（お試し・目安）');
    L.push('> ' + json.notices.calculation_is_not_proof);
    L.push('> ' + json.calculations.note);
    var cj = json.calculations;
    var any = cj.bend || cj.servo || cj.cog;
    if (!any) L.push('（まだ計算していません）');
    if (cj.bend) {
      var b = cj.bend; L.push('');
      L.push('### 8-1. 片持ちの曲げ（簡易）');
      if (!b.ok) L.push('- 入力が足りません: ' + b.errors.join(' / '));
      else {
        L.push('- 入力: 力 ' + b.input.F_N + 'N / 長さ ' + b.input.L_mm + 'mm / 幅 ' + b.input.b_mm + 'mm / 厚み ' + b.input.h_mm + 'mm / 形のかたさ Kt ' + b.input.Kt + '（目安）');
        L.push('- 材料: ' + b.material.name + '（' + (b.material.orient === 'weak' ? '層をまたぐ向き（Z・弱い）' : '層に沿う向き（XY）') + '）強さ ' + b.material.strength_MPa + 'MPa・曲げ弾性率 ' + b.material.modulus_MPa + 'MPa');
        L.push('- 安全率の必要値: ' + b.sf_required + '倍（' + (b.load === 'impact' ? 'ぶつかる・落とす' : 'ゆっくり力がかかる') + '・初期値は推測）');
        L.push('- 結果: 曲げ応力 ' + b.sigma_nom_MPa + 'MPa → Ktをかけて ' + b.sigma_peak_MPa + 'MPa / 許容 ' + b.allowable_MPa + 'MPa / 実際の安全率 ' + b.safety_actual + '倍 / たわみ ' + b.deflection_mm + 'mm → **' + b.judge_text + '**');
        b.warnings.forEach(function (w) { L.push('- 注意: ' + w); });
      }
    }
    if (cj.servo) {
      var v = cj.servo; L.push('');
      L.push('### 8-2. サーボのトルク余裕');
      if (!v.ok) L.push('- 入力が足りません: ' + v.errors.join(' / '));
      else {
        L.push('- 入力: ' + v.servo.name + '（停動トルク ' + v.servo.stall_kgcm + 'kg·cm ＝ ' + v.servo.stall_Nm + 'N·m） / 重さ ' + v.input.mass_g + 'g / 腕の長さ ' + v.input.arm_mm + 'mm');
        L.push('- 結果: 必要トルク ' + v.need_Nm + 'N·m / 使用率 ' + v.usage_pct + '%（目安 ' + v.limit_pct + '%以下・推測） / この目安での最大の重さ 約' + v.max_mass_g_at_limit + 'g → **' + v.judge_text + '**');
        L.push('- 指はさみの目安: ' + v.pinch_text);
      }
    }
    if (cj.cog) {
      var g = cj.cog; L.push('');
      L.push('### 8-3. 重心と倒れにくさ');
      if (!g.ok) L.push('- 入力が足りません: ' + g.errors.join(' / '));
      else {
        L.push('- 部品 ' + g.count + '個 / 合計 ' + g.total_mass_g + 'g / 重心（x前+・y左+・z上+, mm）= (' + g.cog_mm.x + ', ' + g.cog_mm.y + ', ' + g.cog_mm.z + ')');
        if (g.foot) {
          L.push('- 足の裏 ' + g.foot.len_mm + '×' + g.foot.wid_mm + 'mm（基準点＝足の裏の中央の真下）。端までの余り 前' + g.margin_mm.front + ' / 後ろ' + g.margin_mm.back + ' / 左' + g.margin_mm.left + ' / 右' + g.margin_mm.right + 'mm');
          if (g.tilt_deg) L.push('- 倒れる角度の目安 前' + g.tilt_deg.front + '° / 後ろ' + g.tilt_deg.back + '° / 左' + g.tilt_deg.left + '° / 右' + g.tilt_deg.right + '°。一歩出さずに立て直せる押され速さの目安 前' + g.max_push_m_s.front + ' / 後ろ' + g.max_push_m_s.back + ' / 左' + g.max_push_m_s.left + ' / 右' + g.max_push_m_s.right + 'm/s');
          if (g.push) L.push('- 押された速さ ' + g.push.speed_m_s + 'm/s のとき、重心から ' + g.push.capture_offset_mm + 'mm 先に足を置く必要（余りの最小 ' + g.push.min_margin_mm + 'mm）');
          L.push('- 結果: **' + g.judge_text + '**');
        } else L.push('- 足の裏の大きさが未入力なので、倒れにくさは計算していません。');
        g.warnings.forEach(function (w) { L.push('- 注意: ' + w); });
      }
    }
    L.push('');
    L.push('### 使った前提（画面で変えられます）');
    Object.keys(cj.settings_info).forEach(function (k) {
      var i = cj.settings_info[k];
      L.push('- ' + i.label + ': ' + cj.settings[k] + i.unit + '（' + i.basis + (i.changed ? '・初期値' + i.default + i.unit + 'から変更' : '・初期値のまま') + '）');
    });
    L.push('');
    L.push('## 9. 試作の記録と比べ表');
    L.push('> 前の号は上書きしません。測ったときの道具・基準をそろえて比べます。原因は「刷ったら寸法がずれた（印刷のくせ）」と「設計のすき間が足りなかった」を分けて見立てます。');
    if (!json.trials.length) L.push('（まだ試作していません）');
    json.trials.forEach(function (t) {
      L.push('');
      L.push('### ' + t.label + (t.locked_at ? '（固定済み）' : ''));
      L.push('- 材料: ' + (t.material || '（未記入）') + ' / 刷る向き: ' + (t.orientation || '（未記入）') + ' / 設定: ' + (t.settings || '（未記入）'));
      L.push('- 合格判定: ' + t.verdict_label + (t.criteria_at_the_time ? ' / そのときの合格条件: ' + line(t.criteria_at_the_time) : ''));
      if (t.changes_and_why) L.push('- 前の号から変えたこと・理由: ' + line(t.changes_and_why));
      if (t.changed_from_previous.length) L.push('- 変えた条件: ' + t.changed_from_previous.join('・') + '（' + t.changed_from_previous.length + 'か所）');
      if (t.points.length) {
        L.push('');
        L.push('| 測った場所 | 設計値 | 実測値 | 差（実測−設計） | 測った道具 | 原因の見立て | 次に変えること |');
        L.push('|---|---|---|---|---|---|---|');
        t.points.forEach(function (x) {
          L.push('| ' + cell(x.label) + (x.dim_no && String(x.label).indexOf(M.circled(x.dim_no)) < 0 ? '（寸法' + M.circled(x.dim_no) + '）' : '') + ' | ' + (x.design_mm == null ? '未入力' : M.formatMm(x.design_mm)) + ' | ' + (x.measured_mm == null ? '未測定' : M.formatMm(x.measured_mm)) + ' | ' + T.fmtDiff(x.diff_mm) + ' | ' + x.method_label + ' | ' + x.cause_label + ' | ' + cell(x.next_change) + ' |');
        });
      }
      var fe = t.feel;
      L.push('');
      L.push('- 手ざわり: きつさ ' + (fe.tightness_label || '未記入') + ' / ガタ ' + (fe.wobble_label || '未記入') + ' / 引っかかる所 ' + (fe.snag_place ? line(fe.snag_place) : '未記入') + ' / 反り ' + (fe.warp_label || '未記入') + (fe.memo ? ' / メモ: ' + line(fe.memo) : ''));
      if (t.photos.length) L.push('- 写真: ' + t.photos.map(function (p) { return p.file + (p.caption ? '（' + line(p.caption) + '）' : ''); }).join('、'));
      if (t.edits_after_locked.length) L.push('- 固定したあとに直した記録: ' + t.edits_after_locked.length + '回（' + t.edits_after_locked.map(function (e) { return jstString(e.at).replace('（日本時間）', '') + ' ' + line(e.what); }).join(' / ') + '）');
    });
    var cmp = json.comparison;
    if (cmp) {
      L.push('');
      L.push('### 比べ表（第' + cmp.from + '号 → 第' + cmp.to + '号）');
      L.push('| 測った場所 | ' + cmp.from + '号 設計 | ' + cmp.from + '号 実測 | ' + cmp.from + '号 差 | ' + cmp.to + '号 設計 | ' + cmp.to + '号 実測 | ' + cmp.to + '号 差 | 差の動き |');
      L.push('|---|---|---|---|---|---|---|---|');
      function mm(v) { return v == null ? '—' : M.formatMm(v); }
      cmp.rows.forEach(function (r) {
        L.push('| ' + cell(r.label) + ' | ' + mm(r.from && r.from.design_mm) + ' | ' + mm(r.from && r.from.measured_mm) + ' | ' + T.fmtDiff(r.from ? r.from.diff_mm : null) + ' | ' + mm(r.to && r.to.design_mm) + ' | ' + mm(r.to && r.to.measured_mm) + ' | ' + T.fmtDiff(r.to ? r.to.diff_mm : null) + ' | ' + (r.diff_moved_mm == null ? '—' : T.fmtDiff(r.diff_moved_mm)) + ' |');
      });
      cmp.warnings.forEach(function (w) { L.push('- ⚠ ' + line(w)); });
      if (cmp.hint) L.push('- ' + cmp.hint);
    }
    L.push('');
    L.push('### いきさつ（だれが決めたか・古い順）');
    if (!json.decisions.length) L.push('（まだなし）');
    json.decisions.forEach(function (d) { L.push('- ' + jstString(d.at).replace('（日本時間）', '') + ' ' + d.who_label + '【' + d.kind_label + '】' + (d.voided ? '（取り消し' + (d.void_why ? ': ' + line(d.void_why) : '') + '）' : '') + line(d.text) + (d.why ? ' — 理由: ' + line(d.why) : '')); });
    L.push('');
    L.push('## 10. 設計部長へのお願い');
    json.requests.forEach(function (s, i) { L.push((i + 1) + '. ' + s); });
    L.push('');
    L.push('### 印刷データを書き出す前のチェックリスト（葵 工事設計部長）');
    json.designer_checklist.forEach(function (s) { L.push('- [ ] ' + s); });
    L.push('');
    L.push('## 11. 写真');
    if (!json.photos.length) L.push('（写真なし）');
    json.photos.forEach(function (p) {
      L.push('- ' + p.file + '（' + p.label_text + (p.caption ? '・' + line(p.caption) : '') + '）→ 矢印入り: ' + p.annotated_file +
        (p.dims.length ? ' / この写真の寸法: ' + p.dims.map(M.circled).join('') : '') +
        (p.view ? ' / 向き: ' + p.view_text : '') + (p.borrow ? ' / 真似したい所: ' + p.borrow_text.join('・') : ''));
      (p.marks || []).forEach(function (m) {
        var pos = m.shape === 'rect' ? '左上(' + m.x + ',' + m.y + ')px 大きさ ' + m.w + '×' + m.h + 'px' : '中心(' + m.x + ',' + m.y + ')px' + (m.shape === 'circle' ? ' 半径 ' + m.r + 'px' : '');
        L.push('  - ' + m.letter + ' ' + m.shape_text + '［' + m.priority_text + '］' + (m.label ? '「' + line(m.label) + '」' : '') + ' ' + pos + (m.memo ? '（' + line(m.memo) + '）' : ''));
      });
    });
    L.push('');
    L.push('');
    L.push('## 12. 材料の参考値（Bambu Lab 公式の試験データ）');
    L.push('標準の試験片での値です。実際の部品は形や壁の厚さでもっと弱いことがあります。弱い向き＝層をまたぐ向き（Z）、沿う向き＝XY。');
    L.push('');
    L.push('| 材料 | 曲げ強さ 弱い/沿う (MPa) | 弱い向きは沿う向きの | 曲げ弾性率 弱い/沿う (MPa) | 衝撃 XY (kJ/m²) | 耐熱 (℃) |');
    L.push('|---|---|---|---|---|---|');
    json.materials_reference.items.forEach(function (m) {
      L.push('| ' + m.name + ' | ' + m.bend_strength_weak_z + ' / ' + m.bend_strength_along_xy + ' | ' + m.weak_pct_of_xy + '% | ' + m.bend_modulus_weak_z + ' / ' + m.bend_modulus_along_xy + ' | ' + m.impact_xy_kjm2 + ' | ' + m.hdt_c + ' |');
    });
    L.push('');
    L.push('## 13. 出典');
    json.references.forEach(function (r) { L.push('- ' + r.id + ' ' + r.title + ' ' + r.url); });
    L.push('');
    L.push('---');
    L.push('spec.json に同じ内容が機械で読める形で入っています（dimensions[].line_px は写真の画素座標、line_rel は 0〜1 の割合）。');
    return L.join('\n') + '\n';
  }

  function build(note, opts) {
    opts = opts || {};
    var json = buildJson(note, opts);
    var md = buildMarkdown(note, { version: opts.version, json: json });
    return { json: json, md: md, files: photoFiles(note), trialFiles: trialPhotoFiles(note) };
  }

  function safeName(s) {
    var t = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, '_').replace(/^\.+/, '').slice(0, 40);
    return t || 'part';
  }
  function zipName(note, nowIso, printNo) {
    var d = new Date(nowIso || Date.now());
    var j = new Date(d.getTime() + 9 * 3600 * 1000); // 日本時間で日付を付ける
    var stamp = j.getUTCFullYear() + pad2(j.getUTCMonth() + 1) + pad2(j.getUTCDate()) + '-' + pad2(j.getUTCHours()) + pad2(j.getUTCMinutes());
    return 'COCOMI3D_' + safeName(note.name) + (printNo ? '_第' + printNo + '号' : '') + '_' + stamp + '.zip';
  }

  return { SPEC_SCHEMA_VERSION: SPEC_SCHEMA_VERSION, build: build, buildJson: buildJson, buildMarkdown: buildMarkdown,
    noteUpTo: T.noteUpTo, cautions: cautions, photoFiles: photoFiles, trialPhotoFiles: trialPhotoFiles, unansweredList: unansweredList, zipName: zipName, safeName: safeName, SCREW: SCREW };
});
