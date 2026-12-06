# -*- coding: utf-8 -*-
# 台帳型アプリのレイアウト見本を作るスクリプト（例データのみ。アプリ本体とは無関係）
import os
OUT = os.path.dirname(os.path.abspath(__file__))

# ---- 写真のかわりの絵（SVG）。すべて「例」の絵です ----
def svg(inner, bg="#eaf2f4"):
    return f'<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><rect width="120" height="120" fill="{bg}"/>{inner}</svg>'
def panda(cx=60, cy=40, r=15):
    return (f'<circle cx="{cx-r*.8}" cy="{cy-r*.85}" r="{r*.4}" fill="#222"/><circle cx="{cx+r*.8}" cy="{cy-r*.85}" r="{r*.4}" fill="#222"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#fff" stroke="#333" stroke-width="1.6"/>'
            f'<ellipse cx="{cx-r*.42}" cy="{cy-r*.05}" rx="{r*.22}" ry="{r*.3}" fill="#222"/><ellipse cx="{cx+r*.42}" cy="{cy-r*.05}" rx="{r*.22}" ry="{r*.3}" fill="#222"/>'
            f'<circle cx="{cx-r*.4}" cy="{cy-r*.1}" r="{r*.07}" fill="#fff"/><circle cx="{cx+r*.4}" cy="{cy-r*.1}" r="{r*.07}" fill="#fff"/>'
            f'<ellipse cx="{cx}" cy="{cy+r*.35}" rx="{r*.17}" ry="{r*.11}" fill="#222"/>')
PANDA_CASE = svg('<rect x="22" y="70" width="76" height="34" rx="5" fill="#f3d9a4" stroke="#8a6a2b" stroke-width="2"/><rect x="18" y="60" width="84" height="14" rx="4" fill="#f9e7bf" stroke="#8a6a2b" stroke-width="2"/>' + panda(60, 38, 17) + '<rect x="56" y="52" width="8" height="9" fill="#c9ccd0" stroke="#666"/>', "#e7f1f2")
BOX = svg('<rect x="20" y="42" width="80" height="50" rx="5" fill="#f3d9a4" stroke="#8a6a2b" stroke-width="2"/><rect x="28" y="50" width="64" height="34" rx="3" fill="#fff8e6" stroke="#8a6a2b" stroke-dasharray="4 3"/>')
LID = svg('<rect x="14" y="52" width="92" height="22" rx="5" fill="#f9e7bf" stroke="#8a6a2b" stroke-width="2"/><circle cx="60" cy="63" r="5" fill="#fff" stroke="#8a6a2b" stroke-width="2"/>')
PANDA_FIG = svg(panda(60, 52, 28) + '<rect x="54" y="82" width="12" height="16" fill="#c9ccd0" stroke="#666"/>', "#eef6ee")
SMALLCASE = svg('<rect x="22" y="48" width="76" height="40" rx="5" fill="#cfe8f0" stroke="#3a6b7c" stroke-width="2"/><rect x="18" y="40" width="84" height="14" rx="4" fill="#e3f3f8" stroke="#3a6b7c" stroke-width="2"/>')
BRACKET = svg('<path d="M30 28 H46 V76 H92 V92 H30 Z" fill="#d9dde3" stroke="#556" stroke-width="2"/><circle cx="38" cy="40" r="3" fill="#fff" stroke="#556"/><circle cx="38" cy="64" r="3" fill="#fff" stroke="#556"/><circle cx="76" cy="84" r="3" fill="#fff" stroke="#556"/>')
STAND = svg('<path d="M30 96 L52 40 H70 L92 96 Z" fill="#ddd2f2" stroke="#6b52a8" stroke-width="2"/><rect x="40" y="86" width="42" height="8" fill="#c9b9ea" stroke="#6b52a8" stroke-width="2"/>')
PRINT1 = svg('<rect x="26" y="52" width="68" height="40" rx="4" fill="#f3d9a4" stroke="#8a6a2b" stroke-width="2"/><rect x="26" y="40" width="68" height="10" fill="#f9e7bf" stroke="#8a6a2b" stroke-width="2" transform="rotate(-8 60 45)"/><text x="60" y="108" text-anchor="middle" font-size="9" fill="#556">ふたがきつい（例）</text>', "#f4efe6")
PRINT2 = svg('<rect x="26" y="58" width="68" height="36" rx="4" fill="#f3d9a4" stroke="#8a6a2b" stroke-width="2"/><rect x="24" y="48" width="72" height="12" rx="3" fill="#f9e7bf" stroke="#8a6a2b" stroke-width="2"/><text x="60" y="108" text-anchor="middle" font-size="9" fill="#556">ほぼぴったり（例）</text>', "#f4efe6")
CALIPER = svg('<rect x="14" y="62" width="92" height="10" fill="#c9ced6" stroke="#556"/><rect x="30" y="40" width="8" height="32" fill="#aab1bd" stroke="#556"/><rect x="62" y="48" width="8" height="24" fill="#aab1bd" stroke="#556"/><rect x="40" y="44" width="52" height="14" rx="3" fill="#fff" stroke="#556"/><text x="66" y="55" text-anchor="middle" font-size="10" fill="#222">59.7</text><text x="60" y="104" text-anchor="middle" font-size="9" fill="#556">ノギスで測る（例）</text>', "#eef0f6")
SKETCH = svg('<rect x="24" y="30" width="72" height="52" fill="none" stroke="#2a4a6b" stroke-width="2"/><line x1="24" y1="92" x2="96" y2="92" stroke="#d62828" stroke-width="2"/><text x="60" y="108" text-anchor="middle" font-size="9" fill="#d62828">① 60.0mm（例）</text><circle cx="60" cy="56" r="10" fill="none" stroke="#7c3aed" stroke-width="2"/>', "#fbfbf3")

def page(title, body, nav=None, ex="例データです（パンダのケースは説明用のつくり話）／これは画面の見本でアプリではありません"):
    navhtml = ""
    if nav:
        items = [("list", "📋", "いちらん"), ("proj", "📒", "この件"), ("photo", "📷", "写真"), ("set", "⚙️", "せってい")]
        navhtml = '<div class="nav"><div>' + "".join(f'<a class="{"on" if k==nav else ""}"><span>{ic}</span>{lb}</a>' for k, ic, lb in items) + '</div></div>'
    return f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title><link rel="stylesheet" href="mock.css"></head><body><div class="ex">{ex}</div><div class="app">{body}</div>{navhtml}</body></html>'''

def w(name, html):
    open(os.path.join(OUT, name), "w", encoding="utf-8").write(html)

# ================= 01 いちらん =================
def item(thumb, name, badge, bcls, nxt, sub=""):
    return f'<li><a class="pitem"><div class="thumb">{thumb}</div><div class="pbody"><span class="badge {bcls}">{badge}</span><b>{name}</b><div class="next"><i>次：</i>{nxt}</div>{sub}</div></a></li>'
body = '''
<div class="top"><h1>📒 COCOMI3D 台帳</h1></div>
<p class="sub" style="margin:0 0 6px">決めたことを、あとから見返すためのノートです。考えるのは葵ちゃんとお話しして、ここには「決めたこと」が残ります。</p>
<div class="filter"><span class="on">ぜんぶ 5</span><span>やり取り中 3</span><span>完成 1</span></div>
<ul class="plist">''' + "".join([
    item(PANDA_CASE, "パンダのふた付きケース（例）", "補正中・第2号まで", "b-fix", "第3号のデータを作る（ふたの穴径 −0.1mm）"),
    item(STAND, "スマホスタンド（例）", "第1号 印刷待ち", "b-wait", "アキヤ：第1号を印刷して、結果を知らせる"),
    item(BRACKET, "サーボのブラケット（例）", "測定待ち", "b-meas", "アキヤ：穴の位置をノギスで測る（3か所）"),
    item(BOX, "ねこの餌入れ台（例）", "相談中", "b-talk", "葵：合格条件の案を3つ出す"),
    item(SMALLCASE, "ふたがはまる小物ケース（練習）", "完成", "b-done", "なし（第2号で合格）"),
]) + '''</ul>
<div class="row" style="margin-top:16px"><div class="btn p">＋ あたらしい件をつくる</div></div>
<p class="sub" style="text-align:center;margin-top:10px">☁️ 同期ずみ（読むだけ） ・ 12/07 03:40</p>
'''
w("mock-01-list.html", page("いちらん", body, "list"))

# ================= 02 この件（要約カード） =================
body = '''
<div class="top"><a class="back">‹ いちらん</a><span class="sub" style="flex:1"></span><span class="badge b-fix">補正中</span></div>
<div class="card sum">
 <div class="hero"><div class="thumb">''' + PANDA_CASE + '''</div><div><b style="font-size:18px;line-height:1.35;display:block">パンダのふた付きケース（例）</b><span class="sub">いま：<b style="color:var(--ink)">第2号まで印刷・測定ずみ</b></span></div></div>
 <dl class="kv">
  <dt>目的</dt><dd>机の上に置く小物入れ。ふたの上にパンダの置物をのせる。</dd>
  <dt>合格条件</dt><dd><ul class="crit" style="margin:0">
    <li><span class="mark m-ok">○</span><span>ふたが、きつすぎずガタつかず閉まる <small class="sub">（第2号で○）</small></span></li>
    <li><span class="mark m-ng">△</span><span>ふたを持ち上げても、パンダが取れない <small class="sub">（第2号は少しゆるい）</small></span></li>
    <li><span class="mark m-un">？</span><span>机の上で、横から見てパンダが正面を向く <small class="sub">（まだ見ていない）</small></span></li></ul></dd>
 </dl>
 <div class="nextbox"><b>👉 次にやること</b><ol><li><u>葵</u>：パンダの軸の穴を 0.1mm せまくして、第3号のデータを作る</li><li><u>アキヤ</u>：第3号を印刷して、軸の穴径をノギスで測る</li></ol></div>
</div>
<div class="chips"><a class="on">いきさつ</a><a>部品・つなぎ目</a><a>寸法</a><a>試作</a><a>比べる</a><a>写真</a></div>
<div class="card"><h2>🧭 まだ決まっていないこと <span class="badge t-pend tag">3つ</span></h2>
<ul class="chk"><li class="todo">パンダの形を、どの方法で作るか（アキヤと相談）</li><li class="todo">ふたの色（見た目：おまかせ？ゆずれない？）</li><li class="todo">机に置いたときの、パンダの向き</li></ul>
<p class="sub" style="margin:8px 0 0">※「まだ決まっていない」は、おまかせではありません。決まるまで葵ちゃんは勝手に決めません。</p></div>
<div class="card"><h2>📌 いちばん大事な約束</h2>
<ul class="chk"><li>合格条件を、設計より先に決める</li><li>寸法には「どこから来た数字か」を付ける</li><li>「変えちゃダメ／相談OK／まだ測ってない」を分ける</li><li>ぶつからない確認は、強さの確認ではない</li></ul></div>
'''
w("mock-02-project-top.html", page("この件", body, "proj"))

# ================= 03 いきさつ =================
def ev(av, cls, who, date, kind, kcls, text, why=""):
    wh = f'<div class="why">{why}</div>' if why else ""
    return f'<li><div class="av {cls}">{av}</div><div class="box"><div class="who"><b>{who}</b> ・ {date}</div><span class="kind {kcls}">{kind}</span>{text}{wh}</div></li>'
body = '''
<div class="top"><a class="back">‹ パンダのケース</a></div>
<h1 style="font-size:19px;margin:4px 0">🕘 いきさつ <span class="sub">（だれが決めたか）</span></h1>
<div class="chips" style="position:static"><a class="on">ぜんぶ</a><a>決めた</a><a>相談</a><a>補正</a><a>結果</a></div>
<ul class="tl">''' + "".join([
 ev("葵", "a-aoi", "葵", "12/06 21:10", "補正", "k-fix", "第3号の案：パンダの軸の穴 6.2 → 6.1mm（−0.1）。箱の内のりは 60.3 のまま。", "第2号の軸と穴のすき間が 0.3mm で、少しゆるかった。変えるのは1か所だけにする。"),
 ev("ア", "a-aki", "アキヤ", "12/06 20:30", "結果", "k-res", "第2号を測った。箱の内のり 60.1、ふた 59.5、穴径 6.0。ふたはいい感じ。パンダは少しグラグラ。"),
 ev("葵", "a-aoi", "葵", "12/05 22:00", "決めた", "k-dec", "第2号は、箱の内のり 60.0 → 60.3 にする（印刷で 0.3mm 小さくなったから）。", "原因の見立て：刷ったら小さくなった（設計のすき間は足りていた）。"),
 ev("ア", "a-aki", "アキヤ", "12/05 19:20", "結果", "k-res", "第1号を測った。箱 59.7、ふた 59.5。ふたはきつくて、入れるのに力がいる。", ""),
 ev("澪", "a-mio", "澪（ChatGPT）", "12/04 08:40", "助言", "k-adv", "「印刷で縮む分を、すき間に足しておくといいよ」", "葵が採用 → ふたの外のりを 59.6 にした。"),
 ev("葵", "a-aoi", "葵", "12/03 22:15", "決めた", "k-dec", "ふたの外のり 59.6mm。出どころ＝計算（箱の内のり 60 − すき間 0.4）。", "変えてよさ：相談すれば変えてOK"),
 ev("ア", "a-aki", "アキヤ", "12/03 21:50", "決めた", "k-dec", "合格条件を3つ決めた（上の「この件」を見てね）。ふたの上にパンダをのせたい。", "パンダのスケッチ写真を葵に渡した。"),
]) + '</ul>'
w("mock-03-timeline.html", page("いきさつ", body, "proj"))

# ================= 04 部品・つなぎ目・見た目 =================
body = '''
<div class="top"><a class="back">‹ パンダのケース</a></div>
<h1 style="font-size:19px;margin:4px 0">🧩 部品とつなぎ目</h1>
<div class="parts">
 <div class="part"><div class="thumb">''' + BOX + '''</div>① 箱<small>四角・きっちり</small></div>
 <div class="part"><div class="thumb">''' + LID + '''</div>② ふた<small>四角・きっちり</small></div>
 <div class="part"><div class="thumb">''' + PANDA_FIG + '''</div>③ パンダ<small>まるい・曲線</small></div>
</div>
<div class="warnbox">③ パンダは曲線が多くて、CadQuery（数字で形をつくる道具）は苦手です。画像から3DにするAI・Blender・ダウンロードした形、のどれで作るか <b>相談中</b>。ただし<b>つなぎ目の寸法は、数字で決めて動かしません</b>。</div>
<h2 class="sec">🔗 つなぎ目 <small>（部品どうしがくっつく所）</small></h2>
<div class="card joint"><div class="jhead"><b>A　箱 ⇔ ふた</b><span class="tag t-must">変えちゃダメ</span></div>
 <div class="gap"><div><em>箱の内のり</em><strong>60.1</strong>実測 第2号</div><div><em>ふたの外のり</em><strong>59.5</strong>実測 第2号</div><div style="background:#e5f6ea"><em>すき間（合計）</em><strong>0.6</strong><span class="ok">ちょうどいい</span></div></div>
 <div class="gapbar"><i style="left:44%"></i></div><div class="gaplabels"><span>きつい</span><span>ちょうどいい</span><span>ゆるい</span></div>
 <p class="sub" style="margin:8px 0 0">ねらい：すき間 0.4〜0.8mm（合計）。印刷で小さくなる分は第1号で確かめた。</p></div>
<div class="card joint" style="border-left-color:var(--ask)"><div class="jhead"><b>B　ふた ⇔ パンダ（軸と穴）</b><span class="tag t-ask">相談すれば変えてOK</span></div>
 <div class="gap"><div><em>ふたの穴径</em><strong>6.0</strong>実測 第2号</div><div><em>パンダの軸</em><strong>5.7</strong>実測 第2号</div><div style="background:#fff3dc"><em>すき間（合計）</em><strong>0.3</strong><span style="color:var(--warn);font-weight:700">少しゆるい</span></div></div>
 <div class="gapbar"><i style="left:76%"></i></div><div class="gaplabels"><span>きつい</span><span>ちょうどいい</span><span>ゆるい</span></div>
 <p class="sub" style="margin:8px 0 0">ねらい：すき間 0.1〜0.2mm。パンダ側は形が自由でも、<b>軸の太さ 5.8mm・長さ 8mm は動かさない</b>。</p></div>
<h2 class="sec">🎨 見た目を大事にするところ <small>（パンダ）</small></h2>
<div class="card look"><dl>
 <dt>雰囲気</dt><dd>まるくて、ちょっとねむそうなパンダ</dd>
 <dt>参考の絵</dt><dd>📷 アキヤの描いたスケッチ 1枚（写真タブ）</dd>
 <dt>置き場所</dt><dd>机の上。横から見る</dd>
 <dt>大きさ</dt><dd>高さ 40mm くらい</dd>
 <dt>ゆずれない所</dt><dd><span class="tag t-must">変えちゃダメ</span>ねむそうな目</dd>
 <dt>おまかせ</dt><dd><span class="tag t-ask">葵におまかせ</span>耳の形・足の太さ（つなぎ目は除く）</dd>
</dl></div>
'''
w("mock-04-parts-joints.html", page("部品とつなぎ目", body, "proj"))

# ================= 05 寸法 =================
def dim(n, cls, name, val, unit_note, tags, why=""):
    wh = f'<div class="why">{why}</div>' if why else ""
    return f'<div class="dim {cls}"><div class="num">{n}</div><div><div class="nm">{name}</div><div>{tags}</div></div><div class="val">{val}<br><small>{unit_note}</small></div>{wh}</div>'
T = lambda c, t: f'<span class="tag {c}">{t}</span>'
body = '''
<div class="top"><a class="back">‹ パンダのケース</a></div>
<h1 style="font-size:19px;margin:4px 0">📏 寸法 <span class="sub">（設計の最新）</span></h1>
<div class="infobox">色の見かた：<span class="tag t-must">赤＝変えちゃダメ</span><span class="tag t-ask">青＝相談すれば変えてOK</span><span class="tag t-pend">紫＝まだ測っていない／未回答</span></div>
<div class="card">''' + "".join([
 dim("①", "must", "箱の内のり", "60.3mm", "設計（第2号）", T("t-must", "変えちゃダメ") + T("t-src", "仮定"), "最初は60.0。印刷で縮む分を見込んで +0.3（12/05 葵）"),
 dim("②", "ask", "ふたの外のり", "59.6mm", "設計（第2号）", T("t-ask", "相談OK") + T("t-src", "計算"), "箱の内のり − すき間。箱側を変えたので、ふたは変えない"),
 dim("③", "ask", "ふたの穴径", "6.2mm", "設計（第2号）", T("t-ask", "相談OK") + T("t-src", "計算")),
 dim("④", "must", "パンダの軸の太さ", "5.8mm", "実測 5.7", T("t-must", "変えちゃダメ") + T("t-src", "メーカー資料"), "つなぎ目Bの基準。形が変わっても動かさない"),
 dim("⑤", "pend", "パンダの高さ", "—", "まだ測っていない", T("t-pend", "まだ測ってない"), "見た目の相談が終わるまで未回答。おまかせではありません"),
]) + '''</div>
<p class="sub">数字の下の小さい文字は「理由」です。理由が空のまま「変えちゃダメ」にすると、葵ちゃんが後で「なぜ？」と聞きます。</p>
'''
w("mock-05-dims.html", page("寸法", body, "proj"))

# ================= 06 試作カード =================
body = '''
<div class="top"><a class="back">‹ パンダのケース</a></div>
<h1 style="font-size:19px;margin:4px 0">🖨 試作の記録</h1>
<div class="card pv cur"><div class="hd"><b>第3号</b><span class="badge b-wait">データ作り中</span></div>
 <p style="margin:0;font-size:14.5px"><b>変えること：</b>③ ふたの穴径 6.2 → 6.1mm（1か所だけ）</p>
 <p class="sub" style="margin:4px 0 0">理由：軸と穴のすき間が 0.3mm でゆるいため</p></div>
<div class="card pv"><div class="hd"><b>第2号</b><span class="badge b-done">測定ずみ</span><span class="lock">🔒 ロック（直すと履歴が残る）</span></div>
 <div class="sp"><div><b>材料</b>PLA 白</div><div><b>向き</b>ふた下向き</div><div><b>設定</b>0.2mm 20%</div></div>
 <p class="feel"><b>さわった感じ：</b>ふた＝ちょうどいい／パンダ＝ グラグラ（少し）</p>
 <p class="sub" style="margin:2px 0"><b style="color:var(--ink)">原因の見立て：</b>設計のすき間が大きすぎた</p>
 <div class="mini"><div class="thumb">''' + PRINT2 + '''</div><div class="thumb">''' + CALIPER + '''</div><div class="thumb">''' + SKETCH + '''</div></div></div>
<div class="card pv"><div class="hd"><b>第1号</b><span class="badge b-done">測定ずみ</span><span class="lock">🔒 ロック</span></div>
 <div class="sp"><div><b>材料</b>PLA 白</div><div><b>向き</b>ふた下向き</div><div><b>設定</b>0.2mm 20%</div></div>
 <p class="feel"><b>さわった感じ：</b>ふた＝きつい（力がいる）</p>
 <p class="sub" style="margin:2px 0"><b style="color:var(--ink)">原因の見立て：</b>刷ったら小さくなった</p>
 <div class="mini"><div class="thumb">''' + PRINT1 + '''</div><div class="thumb">''' + CALIPER + '''</div></div></div>
<div class="row"><div class="btn">＋ 次の号をつくる</div></div>
'''
w("mock-06-prints.html", page("試作", body, "proj"))

# ================= 07 比べる =================
def vs(n, name, rows, cause):
    trs = "".join(f'<tr><td>{a}</td><td>{b}</td><td>{c}</td><td class="diff {cl}">{d}</td></tr>' for a, b, c, d, cl in rows)
    return f'<div class="vs"><div class="t"><div class="num">{n}</div><span class="l">{name}</span></div><table><tr><th></th><th>設計</th><th>測った</th><th>差</th></tr>{trs}</table><div class="cause"><b>原因の見立て</b>　{cause}</div></div>'
body = '''
<div class="top"><a class="back">‹ パンダのケース</a></div>
<h1 style="font-size:19px;margin:4px 0">⚖️ 比べる</h1>
<div class="sel2"><div class="sel"><small>前（比べる元）</small>第1号 ▾</div><div class="sel"><small>今（新しいほう）</small>第2号 ▾</div></div>
<div class="infobox" style="margin-top:12px">差 ＝ 測った値 − 設計値。「−」は設計より小さく刷れたということ。</div>
<div class="warnbox">⚠ 測り方が同じです（ノギス）。合格条件も同じなので、そのまま比べられます。</div>
<div class="warnbox" style="background:#fff;border-color:var(--line)">💡 変えたのは 2 か所（①箱の内のり・③穴径）。1〜2か所ずつなら、何が効いたか分かります。</div>
''' + vs("①", "箱の内のり", [("第1号", "60.0", "59.7", "−0.3", "neg"), ("第2号", "60.3", "60.1", "−0.2", "neg")], "第1号：刷ったら小さくなった　→　次に：設計を +0.3　→　第2号：ほぼ狙いどおり") \
  + vs("②", "ふたの外のり", [("第1号", "59.6", "59.5", "−0.1", "neg"), ("第2号", "59.6", "59.5", "−0.1", "neg")], "変えていない（同じ結果になった＝刷りのくせが安定）") \
  + vs("③", "ふたの穴径", [("第1号", "6.0", "5.8", "−0.2", "neg"), ("第2号", "6.2", "6.0", "−0.2", "neg")], "第2号：設計のすき間が大きすぎた　→　次に：6.1 にする") + '''
<h2 class="sec">📷 写真ならべ</h2>
<div class="sidebyside"><figure><div class="thumb">''' + PRINT1 + '''</div>第1号</figure><figure><div class="thumb">''' + PRINT2 + '''</div>第2号</figure></div>
<div class="sidebyside" style="margin-top:6px"><figure><div class="thumb">''' + CALIPER + '''</div>第1号 ノギス</figure><figure><div class="thumb">''' + CALIPER + '''</div>第2号 ノギス</figure></div>
'''
w("mock-07-compare.html", page("比べる", body, "proj"))

# ================= 08 写真 =================
def ph(thumb, cap, meta):
    return f'<div class="ph"><div class="thumb">{thumb}</div><p><b>{meta}</b>{cap}</p></div>'
body = '''
<div class="top"><h1>📷 写真</h1></div>
<div class="filter"><span class="on">ぜんぶ</span><span>設計の元</span><span>第1号</span><span>第2号</span></div>
<div class="gal">''' + "".join([
 ph(PRINT2, "第2号 完成（ふた下向き）", "第2号 ・ 12/06 アキヤ"),
 ph(CALIPER, "箱の内のりを測る", "第2号 ・ 12/06 アキヤ"),
 ph(PRINT1, "第1号 ふたがきつい", "第1号 ・ 12/05 アキヤ"),
 ph(CALIPER, "ふたの外のり 59.5", "第1号 ・ 12/05 アキヤ"),
 ph(SKETCH, "パンダのスケッチ（元の絵）", "設計の元 ・ 12/03 アキヤ"),
 ph(PANDA_FIG, "参考のパンダ（見た目の元）", "設計の元 ・ 12/03 葵が追加"),
]) + '''</div>
<div class="row" style="margin-top:14px"><div class="btn p">📷 撮る</div><div class="btn">🖼 選ぶ</div></div>
<p class="sub" style="margin-top:8px">写真は小さくして（長いほう1600px・約0.3MB）保存します。アキヤも葵も、同じ写真を見られます。</p>
'''
w("mock-08-photos.html", page("写真", body, "photo"))

# ================= 09 せってい（つなぐ） =================
body = '''
<div class="top"><h1>⚙️ せってい</h1></div>
<div class="card"><h2>☁️ 台帳の保管場所</h2>
 <p style="margin:0 0 6px;font-size:14.5px">決めたこと・写真は、<b>アキヤだけが見られる非公開の置き場</b>に保存します。この公開ページ自体には、記録も写真も入っていません。</p>
 <div class="lbl">置き場所の名前</div><div class="field">akiyamanx / （名前はこれから相談）</div>
 <div class="lbl">アクセスキー（トークン）</div><div class="field">●●●●●●●●●●●●　（入力ずみ）</div>
 <div class="row"><div class="btn">キーを入れ直す</div><div class="btn" style="color:#b42318;border-color:#e3a3a3">キーを消す</div></div>
 <p class="ok" style="margin:10px 0 0">✔ つながっています（読む・書く）</p></div>
<div class="card"><h2>🔒 キーの扱い（安全のこと）</h2><ul class="chk">
 <li>キーは<b>この置き場1つだけ</b>に使える専用のもの（他のものは触れない）</li>
 <li>できること：「中身を読む・書く」だけ。削除や設定変更はできない</li>
 <li>使える期間を決めておく（例：90日）。切れたら入れ直す</li>
 <li>スマホの中では、合言葉でかぎをかけて保存（キーそのものは見えない形）</li>
 <li>キーは、会話やコードや記録に書き込まない</li></ul></div>
<div class="card"><h2>📤 ほかのAIに渡す</h2>
 <p style="margin:0 0 8px;font-size:14.5px">ここちゃん（AI Studio）は非公開の置き場を読めないので、貼りつけ用のまとめを作ります。</p>
 <div class="row"><div class="btn p">まとめをコピー</div><div class="btn">仕様書(spec.md)を保存</div></div></div>
<div class="card"><h2>📖 考え方の説明</h2><p style="margin:0;font-size:14.5px">合格条件が先／出どころ／変えちゃダメ・相談OK・まだ測ってない／未回答はおまかせではない／ぶつからない確認≠強さ／1号→測る→直す→2号。<br><span class="sub">葵ちゃんは、作業の最初にこれを読みます。</span></p>
 <div class="row" style="margin-top:8px"><div class="btn">説明を開く</div></div></div>
'''
w("mock-09-settings.html", page("せってい", body, "set"))
print("ok")
