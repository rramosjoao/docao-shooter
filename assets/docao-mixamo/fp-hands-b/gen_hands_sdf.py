# Gera as malhas das mãos (superfície implícita + marching cubes) em coords Blender.
# Rodar com /workspace/.venv-wp/bin/python gen_hands_sdf.py  (gera hands_sdf.npz)
import math, numpy as np
from skimage.measure import marching_cubes

TH = 0.22
UP = np.array([0, math.cos(TH), math.sin(TH)])
BACK = np.array([0, -math.sin(TH), math.cos(TH)])
SIDE = np.array([1.0, 0, 0])
C = np.array([0.0, -0.12, 0.03])

def grip(a, b, x):
    return C + UP * a + BACK * b + SIDE * x

def to_bl(v):
    return (v[0], -v[2], v[1])

class Field:
    def __init__(s): s.prims = []
    def sphere(s, c, r, k=0.02): s.prims.append(('s', (np.array(c, float), r), k))
    def capsule(s, a, b, r, k=0.02): s.prims.append(('c', (np.array(a, float), np.array(b, float), r), k))
    def ellipsoid(s, c, radii, axes=(SIDE, UP, BACK), k=0.02):
        # radii nas direções (lateral x, eixo do cabo, trás)
        s.prims.append(('e', (np.array(c, float), np.array(radii, float), np.stack(axes, axis=1)), k))
    def taper(s, a, b, ra, rb, k=0.02, n=16):
        a = np.array(a, float); b = np.array(b, float)
        for i in range(n + 1):
            t = i / n
            s.sphere(a + (b - a) * t, ra + (rb - ra) * t, k)
    def box(s, center, half, rot_x=0.0, sub_k=0.006):
        s.prims.append(('box', (np.array(center, float), np.array(half, float), rot_x), ('sub', sub_k)))
    def bounds(s):
        pts = []
        for kind, p, k in s.prims:
            if kind == 'box':
                r = p[1].max()
                pts.append((p[0] - r, p[0] + r)); continue
            if kind == 's': pts.append((p[0] - p[1] - k, p[0] + p[1] + k))
            elif kind == 'c':
                r = p[2] + k; pts.append((np.minimum(p[0], p[1]) - r, np.maximum(p[0], p[1]) + r))
            else:
                r = p[1].max() + k; pts.append((p[0] - r, p[0] + r))
        return np.min([a for a, b in pts], 0), np.max([b for a, b in pts], 0)

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)

def evaluate(f, P):
    d = None
    for kind, p, k in f.prims:
        if kind == 'box':
            c, h, rx = p
            q = P - c
            if rx:
                cc, ss = math.cos(-rx), math.sin(-rx)
                q = np.stack([q[:, 0], q[:, 1] * cc - q[:, 2] * ss, q[:, 1] * ss + q[:, 2] * cc], 1)
            q = np.abs(q) - h
            db = np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(np.max(q, axis=1), 0)
            kk = k[1]
            # subtração suave: max(d, -db)
            a_, b_ = d, -db
            d = -smin(-a_, -b_, kk)
            continue
        if kind == 's':
            di = np.linalg.norm(P - p[0], axis=1) - p[1]
        elif kind == 'c':
            a, b, r = p; ab = b - a
            t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)
            di = np.linalg.norm(P - (a + t[:, None] * ab), axis=1) - r
        else:
            c, radii, axes = p
            q = (P - c) @ axes
            k0 = np.linalg.norm(q / radii, axis=1)
            k1 = np.linalg.norm(q / radii ** 2, axis=1)
            di = k0 * (k0 - 1) / np.maximum(k1, 1e-9)
        d = di if d is None else smin(d, di, k)
    return d

def mesh(f, cell=0.0035):
    lo, hi = f.bounds(); lo = lo - 3 * cell; hi = hi + 3 * cell
    dims = np.ceil((hi - lo) / cell).astype(int) + 1
    xs = [lo[i] + np.arange(dims[i]) * cell for i in range(3)]
    g = np.meshgrid(*xs, indexing='ij')
    P = np.stack([a.ravel() for a in g], 1)
    D = evaluate(f, P).reshape(tuple(dims))
    v, fc, _, _ = marching_cubes(D, 0.0)
    v = v * cell + lo
    vb = np.array([to_bl(p) for p in v])
    return vb, fc

R_ELBOW = np.array([0.25, -0.55, 0.40])
L_ELBOW = np.array([-0.30, -0.55, 0.34])

def cut_pistol(f):
    # tira o volume da pistola (com folga mínima) pra mão encostar sem atravessar
    e = 0.0025
    f.box((0, 0.03, -0.1), (0.0375 + e, 0.04 + e, 0.15 + e))            # ferrolho
    f.box((0, -0.02, -0.08), (0.035 + e, 0.025 + e, 0.13 + e))          # armação
    f.box((0, -0.12, 0.03), (0.0325 + e, 0.085 + e, 0.045 + e), 0.22)   # cabo
    f.box((0, -0.14, 0.035), (0.0275 * 0.9 + e, 0.08 + e, 0.0375 * 0.9 + e), 0.22)  # pente

def right():
    f = Field()
    K = 0.026
    wrist = grip(-0.075, 0.10, 0.07)
    f.taper(R_ELBOW, wrist, 0.090, 0.073, k=0.018)
    f.capsule(wrist, grip(-0.03, 0.065, 0.056), 0.070, k=K)
    f.ellipsoid(grip(-0.01, 0.05, 0.05), (0.0381, 0.0896, 0.0538), k=K)     # palma direita/atrás
    f.ellipsoid(grip(-0.01, 0.072, 0.0), (0.0538, 0.0829, 0.0381), k=K)     # atrás do cabo
    f.ellipsoid(grip(-0.012, -0.058, 0.0), (0.0672, 0.0806, 0.0381), k=K)   # bloco na frente
    f.ellipsoid(grip(-0.01, -0.005, 0.054), (0.0336, 0.0851, 0.0694), k=K)  # lateral direita
    f.ellipsoid(grip(-0.03, -0.035, 0.045), (0.0403, 0.0784, 0.0504), k=K)  # fecha frente-direita
    f.ellipsoid(grip(-0.085, 0.0, 0.0), (0.0538, 0.0314, 0.0694), k=K)      # base
    # polegar direito: gorducho e curto, sobe pela esquerda/trás, abaixo do ferrolho
    f.capsule(grip(0.04, 0.04, -0.038), grip(0.068, 0.018, -0.046), 0.028, k=0.02)
    f.sphere(grip(0.068, 0.018, -0.046), 0.029, k=0.018)
    cut_pistol(f)
    return f

def left():
    f = Field()
    K = 0.026
    wrist = grip(-0.10, -0.05, -0.10)
    f.taper(L_ELBOW, wrist, 0.088, 0.071, k=0.018)
    f.capsule(wrist, grip(-0.04, -0.05, -0.062), 0.068, k=K)
    f.ellipsoid(grip(-0.025, -0.03, -0.058), (0.0358, 0.0851, 0.0515), k=K)  # palma esquerda encostada
    f.ellipsoid(grip(-0.03, -0.072, -0.02), (0.0717, 0.0784, 0.0358), k=K)   # bloco na frente
    f.ellipsoid(grip(-0.02, -0.045, -0.05), (0.0448, 0.0784, 0.0504), k=K)   # liga palma e bloco
    f.ellipsoid(grip(-0.098, -0.045, -0.035), (0.0605, 0.0314, 0.0538), k=K) # base
    f.ellipsoid(grip(-0.005, 0.0, -0.058), (0.0336, 0.0806, 0.0448), k=K)    # cobre a lateral esquerda do cabo
    # polegar esquerdo gorducho deitado no lado esquerdo da armação
    f.capsule(grip(0.048, -0.028, -0.054), grip(0.064, -0.06, -0.052), 0.026, k=0.018)
    f.sphere(grip(0.064, -0.06, -0.052), 0.027, k=0.016)
    cut_pistol(f)
    return f

if __name__ == "__main__":
    out = {}
    for name, f in (("R", right()), ("L", left())):
        v, fc = mesh(f)
        out[name + "v"] = v; out[name + "f"] = fc
        print(name, len(v), len(fc))
    np.savez("hands_sdf.npz", **out)
