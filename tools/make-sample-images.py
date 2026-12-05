# テスト・サンプル用の「手書き風の図」画像を作る（架空の部品。寸法は例）。
# 使い方: python3 tools/make-sample-images.py tests/fixtures
import sys, random, math
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1] if len(sys.argv) > 1 else 'tests/fixtures'
F = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
random.seed(7)
def font(s): return ImageFont.truetype(F, s)
def wobbly(d, pts, w=5, col=(40, 50, 70)):
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        n = max(2, int(math.hypot(x2 - x1, y2 - y1) / 30))
        prev = (x1, y1)
        for i in range(1, n + 1):
            t = i / n
            p = (x1 + (x2 - x1) * t + random.uniform(-2, 2), y1 + (y2 - y1) * t + random.uniform(-2, 2))
            d.line([prev, p], fill=col, width=w)
            prev = p
def paper(w, h):
    im = Image.new('RGB', (w, h), (250, 248, 240))
    d = ImageDraw.Draw(im)
    for y in range(60, h, 60): d.line([(0, y), (w, y)], fill=(214, 226, 236), width=2)
    return im, d
def stamp(d, w, h, title):
    d.text((40, 30), title, font=font(52), fill=(30, 40, 60))
    d.text((w - 330, h - 90), '例・架空の部品', font=font(48), fill=(200, 60, 40))
# 正面（L字ブラケットとサーボの取付耳）
im, d = paper(1600, 1200)
stamp(d, 1600, 1200, 'STS3215ブラケット（例） 正面')
wobbly(d, [(300, 300), (1300, 300), (1300, 820), (300, 820), (300, 300)])
wobbly(d, [(420, 420), (1180, 420), (1180, 700), (420, 700), (420, 420)], w=4, col=(90, 100, 120))
for cx in (360, 1240):
    for cy in (360, 760):
        d.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], outline=(40, 50, 70), width=5)
d.text((560, 520), 'サーボが入る', font=font(56), fill=(90, 100, 120))
im.save(f'{out}/sample-front.jpg', quality=90)
# 横（板の厚みと高さ）
im, d = paper(1600, 1200)
stamp(d, 1600, 1200, 'STS3215ブラケット（例） 横')
wobbly(d, [(400, 260), (520, 260), (520, 900), (1250, 900), (1250, 1010), (400, 1010), (400, 260)])
d.text((620, 700), '板の厚み・高さ', font=font(56), fill=(90, 100, 120))
im.save(f'{out}/sample-side.jpg', quality=90)
print('ok')
