"""Draws the app icon (plate ring + progress arc + leaf) and writes PNGs. Usage: python3 scripts/make_icons.py <outdir>"""
import math, sys
from PIL import Image, ImageDraw

G1, G2 = (23, 99, 74), (46, 156, 111)   # deep green gradient
ORANGE = (255, 138, 61)
WHITE = (255, 255, 255)
LEAF = (126, 214, 150)

def leaf_points(cx, cy, length, width, angle, n=60):
    # leaf = intersection of two circle arcs, pointing along `angle`
    pts = []
    for i in range(n + 1):
        t = i / n
        x = (t - 0.5) * length
        y = width / 2 * math.sin(math.pi * t) * (1 - 0.15 * t)
        pts.append((x, y))
    for i in range(n, -1, -1):
        t = i / n
        x = (t - 0.5) * length
        y = -width / 2 * math.sin(math.pi * t) * (1 - 0.15 * t)
        pts.append((x, y))
    a = math.radians(angle)
    return [(cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)) for x, y in pts]

def draw(size, maskable=False, rounded=True):
    S = size * 4
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    bg = Image.new('RGBA', (S, S))
    px = bg.load()
    for y in range(S):
        for x in range(S):
            t = (x + y) / (2 * S)
            px[x, y] = tuple(int(G1[i] + (G2[i] - G1[i]) * (1 - t)) for i in range(3)) + (255,)
    mask = Image.new('L', (S, S), 0)
    md = ImageDraw.Draw(mask)
    if rounded and not maskable:
        md.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    else:
        md.rectangle([0, 0, S, S], fill=255)
    img.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(img)
    scale = 0.78 if maskable else 1.0  # keep the mark inside the maskable safe zone
    cx = cy = S / 2
    R = S * 0.30 * scale
    w = S * 0.065 * scale
    box = [cx - R, cy - R, cx + R, cy + R]
    track = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(track).ellipse(box, outline=(255, 255, 255, 70), width=int(w))
    img.alpha_composite(track)
    d = ImageDraw.Draw(img)
    d.arc(box, start=-90, end=180, fill=ORANGE + (255,), width=int(w))
    # round caps on the arc
    for ang in (-90, 180):
        a = math.radians(ang)
        ex, ey = cx + (R - w / 2) * math.cos(a), cy + (R - w / 2) * math.sin(a)
        d.ellipse([ex - w / 2, ey - w / 2, ex + w / 2, ey + w / 2], fill=ORANGE + (255,))
    L = S * 0.37 * scale
    d.polygon(leaf_points(cx, cy + S * 0.01 * scale, L, L * 0.55, -45), fill=WHITE + (255,))
    # leaf vein
    a = math.radians(-45)
    x1, y1 = cx - L * 0.38 * math.cos(a), cy + S * 0.01 * scale - L * 0.38 * math.sin(a)
    x2, y2 = cx + L * 0.30 * math.cos(a), cy + S * 0.01 * scale + L * 0.30 * math.sin(a)
    d.line([x1, y1, x2, y2], fill=G2 + (255,), width=max(2, int(S * 0.012 * scale)))
    return img.resize((size, size), Image.LANCZOS)

out = sys.argv[1]
draw(180, rounded=False).convert('RGB').save(out + '/apple-touch-icon.png')
draw(192).save(out + '/icon-192.png')
draw(512).save(out + '/icon-512.png')
draw(512, maskable=True).convert('RGB').save(out + '/icon-512-maskable.png')
draw(96).save(out + '/logo-96.png')
print('ok')
