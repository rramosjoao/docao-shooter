#!/usr/bin/env python3
# Pinta as expressões do vinil na textura do TRELLIS.
# O atlas não tem um retângulo único do rosto: olhos, sobrancelha e boca
# estão em várias ilhas. Este script desenha no espaço da cara (olhando +Z)
# e grava a cor de volta nos texels que a malha usa. O feliz é a textura original.
import array
import json
import math
import os
from collections import deque

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GLB = os.path.join(ROOT, 'assets', 'docao-trellis-folha.glb')
OUT = os.path.join(ROOT, 'assets', 'vinil-face')
PREV = '/tmp/vinil-expr'

S = 900
X0, X1 = -0.30, 0.30
Y0, Y1 = 0.08, 0.50


def load_glb():
    data = open(GLB, 'rb').read()
    off = 12
    js = None
    blob = None
    while off + 8 <= len(data):
        clen = int.from_bytes(data[off:off + 4], 'little')
        ctype = int.from_bytes(data[off + 4:off + 8], 'little')
        chunk = data[off + 8:off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk)
        else:
            blob = chunk
        off += 8 + clen
    bvs = js['bufferViews']

    def f32(i, count, comps):
        bv = bvs[i]
        start = bv.get('byteOffset', 0)
        a = array.array('f')
        a.frombytes(blob[start:start + count * comps * 4])
        return a

    def u32(i, count):
        bv = bvs[i]
        start = bv.get('byteOffset', 0)
        a = array.array('I')
        a.frombytes(blob[start:start + count * 4])
        return a

    bv = bvs[2]
    png = blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
    tex = Image.open(__import__('io').BytesIO(png)).convert('RGBA')
    return u32(0, 57882), f32(1, 13369, 3), f32(3, 13369, 2), tex


def to_s(x, y):
    return (x - X0) / (X1 - X0) * (S - 1), (Y1 - y) / (Y1 - Y0) * (S - 1)


def is_skin(r, g, b):
    if not (r > 165 and 88 < g < 195 and 42 < b < 112):
        return False
    if (r - g) < 32 or (g - b) < 16:
        return False
    # bochecha e focinho: o azul sobe e chega perto do verde
    if b > 96 and (g - b) < 36:
        return False
    return False if (b > 90 and g < 150 and (r - g) > 70 and (g - b) < 40) else True


def is_snout(r, g, b):
    if r > 170 and 70 < g < 175 and 55 < b < 165 and (r - g) > 35 and (g - b) < 48 and b > 58:
        return True
    return False


def is_nostril(x, y, r, g, b):
    return 300 < x < 520 and 470 < y < 640 and r < 180 and g < 55 and b < 45


def is_mouth(x, y, r, g, b, snout_bottom):
    if y < snout_bottom or not (180 < x < S - 180):
        return False
    if is_snout(r, g, b) or is_skin(r, g, b):
        return False
    if g < 80 and b < 90 and r > g + 25 and r > 30:
        return True
    return False


def render_face(idx, pos, uv, tex):
    W, H = tex.size
    tp = tex.load()
    img = Image.new('RGB', (S, S), (0, 0, 0))
    ip = img.load()
    depth = [-1e9] * (S * S)
    for t in range(0, len(idx), 3):
        tri = (idx[t], idx[t + 1], idx[t + 2])
        pts = []
        for i in tri:
            x, y, z = pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]
            u, v = uv[i * 2], uv[i * 2 + 1]
            sx, sy = to_s(x, y)
            pts.append((sx, sy, z, u, v))
        minx = int(max(0, min(p[0] for p in pts)))
        maxx = int(min(S - 1, max(p[0] for p in pts)))
        miny = int(max(0, min(p[1] for p in pts)))
        maxy = int(min(S - 1, max(p[1] for p in pts)))
        if maxx - minx > 280 or maxy - miny > 280 or maxx < minx:
            continue
        (X0, Y0, Z0, U0, V0), (X1, Y1, Z1, U1, V1), (X2, Y2, Z2, U2, V2) = pts
        den = (Y1 - Y2) * (X0 - X2) + (X2 - X1) * (Y0 - Y2)
        if abs(den) < 1e-5:
            continue
        for py in range(miny, maxy + 1):
            for px in range(minx, maxx + 1):
                w0 = ((Y1 - Y2) * (px - X2) + (X2 - X1) * (py - Y2)) / den
                w1 = ((Y2 - Y0) * (px - X2) + (X0 - X2) * (py - Y2)) / den
                w2 = 1 - w0 - w1
                if w0 < -0.01 or w1 < -0.01 or w2 < -0.01:
                    continue
                z = w0 * Z0 + w1 * Z1 + w2 * Z2
                if z < 0.12:
                    continue
                di = py * S + px
                if z <= depth[di]:
                    continue
                depth[di] = z
                u = w0 * U0 + w1 * U1 + w2 * U2
                v = w0 * V0 + w1 * V1 + w2 * V2
                r, g, b, _a = tp[int(min(W - 1, max(0, u * W))), int(min(H - 1, max(0, v * H)))]
                ip[px, py] = (r, g, b)
    return img


def grow(pix, seeds, pred, bounds):
    x0, y0, x1, y1 = bounds
    seen = set()
    q = deque()
    for s in seeds:
        if s not in seen:
            seen.add(s)
            q.append(s)
    comp = []
    while q:
        x, y = q.popleft()
        if not (x0 <= x < x1 and y0 <= y < y1):
            continue
        if not pred(x, y, *pix[x, y]):
            continue
        comp.append((x, y))
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (x + dx, y + dy)
            if n not in seen:
                seen.add(n)
                q.append(n)
    return comp


def mask_from(pts, dilate=0, block=None):
    m = Image.new('L', (S, S), 0)
    p = m.load()
    for x, y in pts:
        p[x, y] = 255
    if dilate:
        m = m.filter(ImageFilter.MaxFilter(dilate * 2 + 1))
        if block:
            p = m.load()
            bp = block.load()
            for y in range(S):
                for x in range(S):
                    if bp[x, y]:
                        p[x, y] = 0
    return m


def nearest_skin(pix, region):
    # BFS a partir da pele. Cada pixel da região recebe a cor da pele mais perto.
    src = {}
    q = deque()
    seen = set()
    rx0, ry0, rx1, ry1 = region
    for y in range(ry0, ry1):
        for x in range(rx0, rx1):
            r, g, b = pix[x, y]
            if is_skin(r, g, b):
                src[(x, y)] = (r, g, b)
                q.append((x, y))
                seen.add((x, y))
    while q:
        x, y = q.popleft()
        col = src[(x, y)]
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (x + dx, y + dy)
            if n in seen:
                continue
            nx, ny = n
            if not (rx0 <= nx < rx1 and ry0 <= ny < ry1):
                continue
            seen.add(n)
            src[n] = col
            q.append(n)
    return src


def paint_fill(img, mask, skin, protect):
    ip = img.load()
    mp = mask.load()
    pp = protect.load()
    changed = Image.new('L', (S, S), 0)
    cp = changed.load()
    for y in range(S):
        for x in range(S):
            if mp[x, y] < 128 or pp[x, y]:
                continue
            col = skin.get((x, y))
            if not col:
                continue
            if ip[x, y] != col:
                ip[x, y] = col
                cp[x, y] = 255
    return changed


def ellipse_pts(cx, cy, rx, ry):
    pts = []
    for y in range(int(cy - ry - 1), int(cy + ry + 2)):
        for x in range(int(cx - rx - 1), int(cx + rx + 2)):
            if 0 <= x < S and 0 <= y < S:
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
                    pts.append((x, y))
    return pts


def draw_soft(base, shapes, protect):
    # shapes: list of (draw_fn(draw), color already in the draw)
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(layer)
    for fn in shapes:
        fn(dr)
    layer = layer.filter(ImageFilter.GaussianBlur(radius=1.15))
    out = base.copy()
    op = out.load()
    lp = layer.load()
    pp = protect.load()
    changed = Image.new('L', (S, S), 0)
    cp = changed.load()
    for y in range(S):
        for x in range(S):
            r, g, b, a = lp[x, y]
            if a < 8 or pp[x, y]:
                continue
            br, bg, bb = op[x, y]
            t = a / 255
            op[x, y] = (int(br * (1 - t) + r * t), int(bg * (1 - t) + g * t), int(bb * (1 - t) + b * t))
            if a > 24:
                cp[x, y] = 255
    return out, changed


def merge_changed(a, b):
    ap = a.load()
    bp = b.load()
    for y in range(S):
        for x in range(S):
            if bp[x, y]:
                ap[x, y] = 255
    return a


def capsule(draw, x0, y0, x1, y1, rad, color):
    draw.line((x0, y0, x1, y1), fill=color, width=int(rad * 2))
    draw.ellipse((x0 - rad, y0 - rad, x0 + rad, y0 + rad), fill=color)
    draw.ellipse((x1 - rad, y1 - rad, x1 + rad, y1 + rad), fill=color)


def closed_eye(draw, cx, cy, rx, color=(62, 32, 24), thick=15, lift=26):
    pts_a = []
    pts_b = []
    n = 24
    for i in range(n + 1):
        t = i / n
        x = cx - rx + t * 2 * rx
        y = cy + 6 - math.sin(t * math.pi) * lift
        pts_a.append((x, y - thick / 2))
        pts_b.append((x, y + thick / 2))
    draw.polygon(pts_a + pts_b[::-1], fill=color)
    draw.ellipse((pts_a[0][0] - thick / 2, pts_a[0][1] - thick / 3, pts_a[0][0] + thick / 2, pts_a[0][1] + thick), fill=color)
    draw.ellipse((pts_a[-1][0] - thick / 2, pts_a[-1][1] - thick / 3, pts_a[-1][0] + thick / 2, pts_a[-1][1] + thick), fill=color)


def frown(draw, cx, cy, rx, ry, color=(150, 36, 28), width=10):
    # 200→340 passa pelo topo da elipse: no desenho, o meio fica mais alto que as pontas.
    box = (cx - rx, cy - ry, cx + rx, cy + ry)
    draw.arc(box, start=200, end=340, fill=color, width=width)


def oh_mouth(draw, cx, cy):
    rx, ry = S * 0.048, S * 0.058
    draw.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(96, 18, 18))
    draw.ellipse((cx - rx * 0.62, cy - ry * 0.55, cx + rx * 0.62, cy + ry * 0.35), fill=(46, 8, 10))
    draw.ellipse((cx - rx * 0.40, cy + ry * 0.05, cx + rx * 0.40, cy + ry * 0.62), fill=(214, 112, 128))


def bbox(pts):
    return min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)


def build_masks(pix):
    def eye_pred(x, y, r, g, b):
        if r > 185 and g > 175 and b > 160:
            return True
        if r < 70 and g < 70 and b < 70:
            return True
        if abs(r - g) < 28 and abs(g - b) < 28 and 70 < r < 200:
            return True
        return False

    # semente: pixel mais escuro de cada metade, na faixa dos olhos
    seeds = []
    for side in (0, 1):
        best = None
        x_lo, x_hi = (int(S * 0.22), int(S * 0.46)) if side == 0 else (int(S * 0.54), int(S * 0.80))
        for y in range(int(S * 0.38), int(S * 0.68)):
            for x in range(x_lo, x_hi):
                r, g, b = pix[x, y]
                if r < 40 and g < 40 and b < 40:
                    lum = r + g + b
                    if best is None or lum < best[0]:
                        best = (lum, x, y)
        if best:
            seeds.append((best[1], best[2]))
    if len(seeds) < 2:
        raise SystemExit('não achei os dois olhos na textura')
    eye_l = grow(pix, [seeds[0]], eye_pred, (int(S * 0.16), int(S * 0.32), int(S * 0.48), int(S * 0.74)))
    eye_r = grow(pix, [seeds[1]], eye_pred, (int(S * 0.52), int(S * 0.32), int(S * 0.86), int(S * 0.74)))

    def brow_pred(x, y, r, g, b):
        return 25 < r < 140 and g < 95 and b < 85 and r > g + 8 and g < r * 0.8

    def brow_seed(x0, x1, y0, y1):
        best = None
        for y in range(y0, y1):
            for x in range(x0, x1):
                r, g, b = pix[x, y]
                if brow_pred(x, y, r, g, b):
                    if best is None or r + g + b < best[0]:
                        best = (r + g + b, x, y)
        return None if best is None else (best[1], best[2])

    # sobrancelha fica acima do olho
    bl = brow_seed(int(S * 0.18), int(S * 0.46), int(S * 0.22), int(S * 0.42))
    br = brow_seed(int(S * 0.54), int(S * 0.82), int(S * 0.22), int(S * 0.42))
    brow_l = grow(pix, [bl], brow_pred, (int(S * 0.14), int(S * 0.18), int(S * 0.50), int(S * 0.46))) if bl else []
    brow_r = grow(pix, [br], brow_pred, (int(S * 0.50), int(S * 0.18), int(S * 0.88), int(S * 0.46))) if br else []

    # o focinho rosa termina onde o centro da cara volta a ser pele; a boca é o que vem abaixo
    cx = S // 2
    snout_bottom = int(S * 0.62)
    for y in range(int(S * 0.50), int(S * 0.86)):
        r, g, b = pix[cx, y]
        if is_snout(r, g, b):
            snout_bottom = y + 8
    mouth = [(x, y) for y in range(S) for x in range(S) if is_mouth(x, y, *pix[x, y], snout_bottom)]
    return eye_l, eye_r, brow_l, brow_r, mouth, snout_bottom


def protect_mask(pix):
    m = Image.new('L', (S, S), 0)
    p = m.load()
    for y in range(S):
        for x in range(S):
            r, g, b = pix[x, y]
            if is_snout(r, g, b) or is_nostril(x, y, r, g, b):
                p[x, y] = 255
    return m


def squint_pts(pts, keep=0.62, top_bias=0.0):
    if not pts:
        return []
    ys = [p[1] for p in pts]
    y0, y1 = min(ys), max(ys)
    mid = (y0 + y1) / 2 + top_bias
    half = (y1 - y0) * 0.5 * keep
    return [p for p in pts if abs(p[1] - mid) > half]


def smooth_fill(img, mask):
    # A cor da borda entra na área apagada e um desfoque tira o aspecto de retalho.
    ip = img.load()
    mp = mask.load()
    src = {}
    q = deque()
    for y in range(1, S - 1):
        for x in range(1, S - 1):
            if mp[x, y]:
                continue
            if not (mp[x + 1, y] or mp[x - 1, y] or mp[x, y + 1] or mp[x, y - 1]):
                continue
            r, g, b = ip[x, y]
            if r < 30 and g < 30 and b < 30:
                continue
            src[(x, y)] = (r, g, b)
            q.append((x, y))
    seen = set(src)
    while q:
        x, y = q.popleft()
        col = src[(x, y)]
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (x + dx, y + dy)
            if n in seen:
                continue
            nx, ny = n
            if not (0 <= nx < S and 0 <= ny < S) or not mp[nx, ny]:
                continue
            seen.add(n)
            src[n] = col
            q.append(n)
    out = img.copy()
    op = out.load()
    for (x, y), col in src.items():
        if mp[x, y]:
            op[x, y] = col
    blur = out.filter(ImageFilter.GaussianBlur(radius=5.5))
    bp = blur.load()
    for y in range(S):
        for x in range(S):
            if mp[x, y]:
                op[x, y] = bp[x, y]
            else:
                op[x, y] = ip[x, y]
    return out


def ellipse_on(draw, box, pad):
    x0, y0, x1, y1 = box
    draw.ellipse((x0 - pad, y0 - pad, x1 + pad, y1 + pad), fill=255)


def draw_eye(draw, cx, cy, rx, ry):
    draw.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(236, 233, 228))
    draw.ellipse((cx - rx * 0.70, cy - ry * 0.52, cx + rx * 0.74, cy + ry * 0.68), fill=(18, 12, 14))
    hx, hy = cx - rx * 0.30, cy - ry * 0.34
    draw.ellipse((hx - rx * 0.20, hy - ry * 0.16, hx + rx * 0.14, hy + ry * 0.12), fill=(248, 248, 245))


def make_expression(base, pix, masks, kind):
    eye_l, eye_r, brow_l, brow_r, _mouth, _snout_bottom = masks
    boxes = {
        'eyeL': bbox(eye_l), 'eyeR': bbox(eye_r),
        'browL': bbox(brow_l), 'browR': bbox(brow_r),
    }
    mask = Image.new('L', (S, S), 0)
    md = ImageDraw.Draw(mask)
    # boca: o sorriso sobe ao lado do focinho, então o polígono é mais largo que a abertura escura
    mouth_poly = [
        (int(S * 0.18), int(S * 0.66)),
        (int(S * 0.50), int(S * 0.73)),
        (int(S * 0.82), int(S * 0.66)),
        (int(S * 0.74), int(S * 1.02)),
        (int(S * 0.26), int(S * 1.02)),
    ]
    if kind in ('bravo', 'surpreso', 'triste'):
        ellipse_on(md, boxes['browL'], 28)
        ellipse_on(md, boxes['browR'], 28)
        md.polygon(mouth_poly, fill=255)
    if kind == 'blink':
        ellipse_on(md, boxes['eyeL'], 26)
        ellipse_on(md, boxes['eyeR'], 26)
    elif kind == 'piscadinha':
        ellipse_on(md, boxes['eyeR'], 26)
    elif kind == 'bravo':
        ellipse_on(md, boxes['eyeL'], 22)
        ellipse_on(md, boxes['eyeR'], 22)
    # o focinho e as narinas ficam de fora da área apagada
    mp = mask.load()
    for y in range(S):
        for x in range(S):
            if not mp[x, y]:
                continue
            r, g, b = pix[x, y]
            if is_snout(r, g, b) or is_nostril(x, y, r, g, b) or (r, g, b) == (0, 0, 0):
                mp[x, y] = 0
    img = smooth_fill(base, mask)
    shapes = []
    bl, br = boxes['browL'], boxes['browR']
    el, er = boxes['eyeL'], boxes['eyeR']
    brow_c = (62, 32, 24)

    def brow_seg(box, mode):
        x0, y0, x1, y1 = box
        cy = (y0 + y1) / 2
        if (x0 + x1) / 2 < S / 2:
            outer, inner = x0 - 8, x1 + 12
        else:
            outer, inner = x1 + 8, x0 - 12
        if mode == 'angry':
            return (outer, cy - 18, inner, cy + 34)
        if mode == 'sad':
            return (outer, cy + 26, inner, cy - 22)
        return (outer, cy - 30, inner, cy - 14)

    if kind == 'bravo':
        shapes.append(lambda d, a=brow_seg(bl, 'angry'): capsule(d, *a, 15, brow_c))
        shapes.append(lambda d, a=brow_seg(br, 'angry'): capsule(d, *a, 15, brow_c))
        for box, scale in ((el, 0.60), (er, 0.60)):
            cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2 + 4
            rx, ry = (box[2] - box[0]) / 2 * 0.90, (box[3] - box[1]) / 2 * scale
            shapes.append(lambda d, cx=cx, cy=cy, rx=rx, ry=ry: draw_eye(d, cx, cy, rx, ry))
        shapes.append(lambda d: frown(d, S * 0.50, S * 0.86, S * 0.09, S * 0.045, (124, 28, 24), 15))
    elif kind == 'triste':
        shapes.append(lambda d, a=brow_seg(bl, 'sad'): capsule(d, *a, 14, brow_c))
        shapes.append(lambda d, a=brow_seg(br, 'sad'): capsule(d, *a, 14, brow_c))
        shapes.append(lambda d: frown(d, S * 0.50, S * 0.875, S * 0.07, S * 0.034, (156, 48, 42), 12))
    elif kind == 'surpreso':
        shapes.append(lambda d, a=brow_seg(bl, 'up'): capsule(d, *a, 14, brow_c))
        shapes.append(lambda d, a=brow_seg(br, 'up'): capsule(d, *a, 14, brow_c))
        shapes.append(lambda d: oh_mouth(d, S * 0.50, S * 0.855))
    elif kind == 'blink':
        for box in (el, er):
            cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
            rx = (box[2] - box[0]) / 2 * 0.92
            shapes.append(lambda d, cx=cx, cy=cy, rx=rx: closed_eye(d, cx, cy, rx, brow_c, thick=16, lift=28))
    elif kind == 'piscadinha':
        box = er
        cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        rx = (box[2] - box[0]) / 2 * 0.92
        shapes.append(lambda d, cx=cx, cy=cy, rx=rx: closed_eye(d, cx, cy, rx, brow_c, thick=16, lift=28))
    protect = Image.new('L', (S, S), 0)
    if shapes:
        img, ch = draw_soft(img, shapes, protect)
        mask = merge_changed(mask, ch)
    # o focinho pintado do TRELLIS não entra na troca
    ip = img.load()
    bp = base.load()
    mp = mask.load()
    for y in range(S):
        for x in range(S):
            r, g, b = pix[x, y]
            if is_snout(r, g, b) or is_nostril(x, y, r, g, b) or (r, g, b) == (0, 0, 0):
                ip[x, y] = bp[x, y]
                mp[x, y] = 0
    # a borda da área editada volta para a cor original, senão o atlas mostra a emenda
    soft = mask.filter(ImageFilter.GaussianBlur(radius=5))
    sp = soft.load()
    blended = base.copy()
    op = blended.load()
    for y in range(S):
        for x in range(S):
            r0, g0, b0 = pix[x, y]
            if is_snout(r0, g0, b0) or is_nostril(x, y, r0, g0, b0) or (r0, g0, b0) == (0, 0, 0):
                mp[x, y] = 0
                continue
            a = sp[x, y] / 255
            if a <= 0.04:
                mp[x, y] = 0
                continue
            r, g, b = ip[x, y]
            br, bg, bb = bp[x, y]
            op[x, y] = (int(r * a + br * (1 - a)), int(g * a + bg * (1 - a)), int(b * a + bb * (1 - a)))
            # grava até a borda quase transparente: um corte no meio do degradê vira costura no atlas
            mp[x, y] = 255 if a > 0.08 else 0
    return blended, mask


def sample_paint(pp, ix, iy):
    # O raster da cara deixa buracos pretos. Não gravar esse preto no atlas.
    r, g, b = pp[ix, iy]
    if (r, g, b) != (0, 0, 0):
        return r, g, b
    for rad in (1, 2, 3):
        for dy in range(-rad, rad + 1):
            for dx in range(-rad, rad + 1):
                x, y = ix + dx, iy + dy
                if x < 0 or y < 0 or x >= S or y >= S:
                    continue
                r, g, b = pp[x, y]
                if (r, g, b) != (0, 0, 0):
                    return r, g, b
    return None, None, None


def bake(idx, pos, uv, tex, painted, changed):
    W, H = tex.size
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    op = out.load()
    pp = painted.load()
    cp = changed.load()
    for t in range(0, len(idx), 3):
        tri = (idx[t], idx[t + 1], idx[t + 2])
        pts = []
        for i in tri:
            x, y, z = pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]
            u, v = uv[i * 2], uv[i * 2 + 1]
            sx, sy = to_s(x, y)
            pts.append((u * W, v * H, sx, sy, z))
        if max(p[4] for p in pts) < 0.1:
            continue
        span = max(max(p[0] for p in pts) - min(p[0] for p in pts), max(p[1] for p in pts) - min(p[1] for p in pts))
        if span > 80:
            continue
        (X0, Y0, S0, T0, _), (X1, Y1, S1, T1, _), (X2, Y2, S2, T2, _) = pts
        minx = int(max(0, math.floor(min(X0, X1, X2))))
        maxx = int(min(W - 1, math.ceil(max(X0, X1, X2))))
        miny = int(max(0, math.floor(min(Y0, Y1, Y2))))
        maxy = int(min(H - 1, math.ceil(max(Y0, Y1, Y2))))
        den = (Y1 - Y2) * (X0 - X2) + (X2 - X1) * (Y0 - Y2)
        if abs(den) < 1e-4:
            continue
        for py in range(miny, maxy + 1):
            for px in range(minx, maxx + 1):
                w0 = ((Y1 - Y2) * (px - X2) + (X2 - X1) * (py - Y2)) / den
                w1 = ((Y2 - Y0) * (px - X2) + (X0 - X2) * (py - Y2)) / den
                w2 = 1 - w0 - w1
                if w0 < -0.02 or w1 < -0.02 or w2 < -0.02:
                    continue
                sx = w0 * S0 + w1 * S1 + w2 * S2
                sy = w0 * T0 + w1 * T1 + w2 * T2
                ix = int(round(sx))
                iy = int(round(sy))
                if not (0 <= ix < S and 0 <= iy < S):
                    continue
                a = cp[ix, iy]
                if a < 20:
                    continue
                r, g, b = sample_paint(pp, ix, iy)
                if r is None:
                    continue
                op[px, py] = (r, g, b, 255)
    return out


def cover_old_mouth(idx, pos, uv, tex, painted, out):
    # O sorriso original fica na borda de várias ilhas. O recorte da tela não pega
    # todos esses texels, e o vinil mostra a linha do sorriso antigo.
    W, H = tex.size
    tp = tex.load()
    pp = painted.load()
    op = out.load()
    for t in range(0, len(idx), 3):
        tri = (idx[t], idx[t + 1], idx[t + 2])
        acc = [0, 0, 0]
        pts = []
        for i in tri:
            x, y, z = pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]
            acc[0] += x
            acc[1] += y
            acc[2] += z
            u, v = uv[i * 2], uv[i * 2 + 1]
            sx, sy = to_s(x, y)
            pts.append((u * W, v * H, sx, sy))
        if acc[2] / 3 < 0.14 or not (0.04 < acc[1] / 3 < 0.20) or abs(acc[0] / 3) > 0.22:
            continue
        span = max(max(p[0] for p in pts) - min(p[0] for p in pts), max(p[1] for p in pts) - min(p[1] for p in pts))
        if span > 80:
            continue
        (X0, Y0, S0, T0), (X1, Y1, S1, T1), (X2, Y2, S2, T2) = pts
        minx = int(max(0, math.floor(min(X0, X1, X2))))
        maxx = int(min(W - 1, math.ceil(max(X0, X1, X2))))
        miny = int(max(0, math.floor(min(Y0, Y1, Y2))))
        maxy = int(min(H - 1, math.ceil(max(Y0, Y1, Y2))))
        den = (Y1 - Y2) * (X0 - X2) + (X2 - X1) * (Y0 - Y2)
        if abs(den) < 1e-4:
            continue
        for py in range(miny, maxy + 1):
            for px in range(minx, maxx + 1):
                w0 = ((Y1 - Y2) * (px - X2) + (X2 - X1) * (py - Y2)) / den
                w1 = ((Y2 - Y0) * (px - X2) + (X0 - X2) * (py - Y2)) / den
                w2 = 1 - w0 - w1
                if w0 < -0.02 or w1 < -0.02 or w2 < -0.02:
                    continue
                r, g, b, _a = tp[px, py]
                if not (g < 75 and b < 90 and r > g + 18 and 35 < r < 230):
                    continue
                ix = int(round(w0 * S0 + w1 * S1 + w2 * S2))
                iy = int(round(w0 * T0 + w1 * T1 + w2 * T2))
                if not (0 <= ix < S and 0 <= iy < S):
                    continue
                cr, cg, cb = sample_paint(pp, ix, iy)
                if cr is None:
                    continue
                op[px, py] = (cr, cg, cb, 255)


def rerender(idx, pos, uv, base_tex, patch):
    # composite patch over base and render the face again
    tex = base_tex.copy()
    tex.alpha_composite(patch)
    return render_face(idx, pos, uv, tex)


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(PREV, exist_ok=True)
    print('carregando GLB')
    idx, pos, uv, tex = load_glb()
    print('textura', tex.size)
    print('render da cara')
    face = render_face(idx, pos, uv, tex)
    face.save(os.path.join(PREV, 'feliz.png'))
    pix = face.load()
    print('máscaras')
    masks = build_masks(pix)
    for name, pts in zip(('eyeL', 'eyeR', 'browL', 'browR', 'mouth'), masks[:5]):
        if pts:
            print(name, len(pts), 'bbox', bbox(pts))
        else:
            print(name, 0)
    print('snout_bottom', masks[5])
    for kind in ('blink', 'piscadinha', 'bravo', 'surpreso', 'triste'):
        print('pintando', kind)
        painted, changed = make_expression(face, pix, masks, kind)
        painted.save(os.path.join(PREV, f'{kind}-screen.png'))
        ch = changed.copy()
        ch.save(os.path.join(PREV, f'{kind}-mask.png'))
        print('  gravando atlas')
        patch = bake(idx, pos, uv, tex, painted, changed)
        if kind in ('bravo', 'surpreso', 'triste'):
            cover_old_mouth(idx, pos, uv, tex, painted, patch)
        path = os.path.join(OUT, f'{kind}.png')
        patch.save(path, optimize=True)
        print(' ', path, os.path.getsize(path))
        again = rerender(idx, pos, uv, tex, Image.open(path).convert('RGBA'))
        again.save(os.path.join(PREV, f'{kind}.png'))
    print('pronto')


if __name__ == '__main__':
    main()
