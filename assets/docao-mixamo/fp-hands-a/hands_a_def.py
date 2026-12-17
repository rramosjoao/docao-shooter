# Definição das mãos de vinil 1ª pessoa — OPÇÃO A (4 dedos cartoon + polegar) na Pistolinha Leitão fp.
# Só numpy: é importado tanto pelo gerador da malha (venv com scikit-image) quanto pelo Blender (pesos).
# Espaço: local do grupo 'ps' da pistola em main.js (three.js: Y pra cima, -Z pra frente). Mesmo frame do 7334ecd.
import math
import numpy as np

TH = 0.22
UP = np.array([0.0, math.cos(TH), math.sin(TH)])      # eixo do cabo (rotation.x = 0.22 em main.js)
BACK = np.array([0.0, -math.sin(TH), math.cos(TH)])   # normal da face de trás do cabo
SIDE = np.array([1.0, 0.0, 0.0])
C = np.array([0.0, -0.12, 0.03])                       # centro do cabo

def grip(a, b, x):
    """a = ao longo do cabo (pra cima), b = pra trás (+) / frente (-), x = lateral (+ direita)"""
    return C + UP * a + BACK * b + SIDE * x

def to_bl(v):
    return np.array([v[0], -v[2], v[1]])

def from_bl(P):
    P = np.asarray(P, float)
    return np.stack([P[..., 0], P[..., 2], -P[..., 1]], -1)

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)

# ---------------- primitivas SDF ----------------
def sd_sphere(P, c, r):
    return np.linalg.norm(P - c, axis=1) - r

def sd_cone(P, a, b, ra, rb):
    a = np.asarray(a, float); b = np.asarray(b, float)
    ab = b - a
    t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * ab), axis=1) - (ra + (rb - ra) * t)

def sd_ellipsoid(P, c, radii, axes):
    q = (P - c) @ axes
    k0 = np.linalg.norm(q / radii, axis=1)
    k1 = np.linalg.norm(q / radii ** 2, axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)

GAXES = np.stack([SIDE, UP, BACK], axis=1)   # ellipsoide com raios (lateral, cabo, trás)

def prim_sd(P, pr):
    kind = pr[0]
    if kind == 'e': return sd_ellipsoid(P, pr[1], pr[2], pr[3])
    if kind == 'c': return sd_cone(P, pr[1], pr[2], pr[3], pr[4])
    if kind == 's': return sd_sphere(P, pr[1], pr[2])
    raise ValueError(kind)

def group_sd(P, prims, k):
    d = None
    for pr in prims:
        di = prim_sd(P, pr)
        d = di if d is None else smin(d, di, k)
    return d

# ---------------- pistola (só pra encaixar / cortar) ----------------
PISTOL_BOXES = [  # (centro, meia-extensão, rot_x) — idêntico ao main.js, sem mexer em nada da arma
    ((0, 0.03, -0.1), (0.0375, 0.04, 0.15), 0.0),             # ferrolho
    ((0, -0.02, -0.08), (0.035, 0.025, 0.13), 0.0),           # armação
    ((0, -0.12, 0.03), (0.0325, 0.085, 0.045), 0.22),         # cabo
    ((0, -0.14, 0.035), (0.0275 * 0.9, 0.08, 0.0375 * 0.9), 0.22),  # pente
]

def sd_pistol(P, e=0.0):
    d = None
    for c, h, rx in PISTOL_BOXES:
        q = P - np.array(c, float)
        if rx:
            cc, ss = math.cos(-rx), math.sin(-rx)
            q = np.stack([q[:, 0], q[:, 1] * cc - q[:, 2] * ss, q[:, 1] * ss + q[:, 2] * cc], 1)
        q = np.abs(q) - (np.array(h, float) + e)
        db = np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(np.max(q, axis=1), 0)
        d = db if d is None else np.minimum(d, db)
    return d

# ---------------- dedos ----------------
DIGITS = ("Thumb", "Index", "Middle", "Ring", "Pinky")

def digit(p0, p1, p2, r):
    """cadeia de 2 segmentos: base (MCP) -> junta (PIP) -> ponta. r = raio base; perfil gordinho com
    leve cintura no meio das falanges e junta um pouco mais cheia (vinco suave entre falanges)."""
    p0, p1, p2 = (np.asarray(p, float) for p in (p0, p1, p2))
    return {"pts": [p0, p1, p2], "r": r}

def digit_prims(dg):
    p0, p1, p2 = dg["pts"]; r = dg["r"]
    m1 = (p0 + p1) / 2; m2 = (p1 + p2) / 2
    d2 = (p2 - p1) / np.linalg.norm(p2 - p1)
    tip = p2 - d2 * r * 0.15
    return [
        ('c', p0, m1, r * 1.0, r * 0.94),
        ('c', m1, p1, r * 0.94, r * 1.04),
        ('c', p1, m2, r * 1.04, r * 0.95),
        ('c', m2, tip, r * 0.95, r * 1.02),   # pontinha cheinha, arredondada
    ]

def digit_sd(P, dg):
    return group_sd(P, digit_prims(dg), 0.005)

# ---------------- mãos ----------------
R_ELBOW = np.array([0.25, -0.55, 0.40])
L_ELBOW = np.array([-0.30, -0.55, 0.34])

def wrap_r(a, r, tipx, b0=0.005):
    # dedo direito que sai do lado direito do cabo, contorna a quina e atravessa a face da frente
    return digit(grip(a, b0, 0.066), grip(a - 0.004, -0.0685, 0.053), grip(a - 0.007, -0.0695, tipx), r)

def wrap_l(a, r, tipx):
    # dedo esquerdo: sai da frente-esquerda e abraça a frente dos dedos da mão direita
    return digit(grip(a, -0.072, -0.074), grip(a + 0.002, -0.116, -0.034), grip(a + 0.005, -0.116, tipx), r)

def right_hand():
    wrist = grip(-0.065, 0.105, 0.068)
    palm_tip = grip(-0.01, 0.025, 0.062)
    fa0 = R_ELBOW + (wrist - R_ELBOW) * 0.42
    digits = {
        "Thumb": digit(grip(0.015, 0.092, -0.04), grip(0.05, 0.035, -0.068), grip(0.07, -0.03, -0.067), 0.025),
        "Index": digit((0.066, -0.068, 0.032), (0.060, -0.066, -0.055), (0.017, -0.074, -0.075), 0.0195),
        "Middle": wrap_r(0.0, 0.0205, -0.008),
        "Ring": wrap_r(-0.045, 0.0195, -0.002),
        "Pinky": wrap_r(-0.087, 0.0175, 0.010, b0=0.012),
    }
    palm = [
        ('e', grip(-0.005, 0.058, 0.05), np.array([0.040, 0.078, 0.05]), GAXES),     # palma/costas da mão
        ('e', grip(-0.035, 0.018, 0.062), np.array([0.031, 0.085, 0.042]), GAXES),   # almofada dos nós dos dedos
        ('e', grip(0.012, 0.085, 0.002), np.array([0.05, 0.06, 0.032]), GAXES),      # costas atrás do cabo (membrana do polegar)
        ('c', wrist, grip(-0.03, 0.07, 0.058), 0.066, 0.064),                         # punho
        ('c', fa0, wrist, 0.086, 0.069),                                              # antebraço (entra na manga)
    ]
    return {"side": "R", "elbow": R_ELBOW, "wrist": wrist, "palm_tip": palm_tip, "palm": palm, "digits": digits}

def left_hand():
    wrist = grip(-0.15, 0.0, -0.10)
    palm_tip = grip(-0.075, -0.05, -0.075)
    fa0 = L_ELBOW + (wrist - L_ELBOW) * 0.42
    digits = {
        "Thumb": digit(grip(-0.03, 0.02, -0.075), grip(0.004, -0.03, -0.082), grip(0.022, -0.088, -0.076), 0.024),
        "Index": wrap_l(-0.026, 0.0195, 0.024),
        "Middle": wrap_l(-0.070, 0.0205, 0.028),
        "Ring": wrap_l(-0.114, 0.0195, 0.024),
        "Pinky": wrap_l(-0.155, 0.0175, 0.016),
    }
    palm = [
        ('e', grip(-0.075, -0.02, -0.078), np.array([0.036, 0.085, 0.058]), GAXES),
        ('e', grip(-0.09, -0.058, -0.082), np.array([0.038, 0.075, 0.032]), GAXES),
        ('c', wrist, grip(-0.10, -0.02, -0.088), 0.064, 0.062),
        ('c', fa0, wrist, 0.084, 0.067),
    ]
    return {"side": "L", "elbow": L_ELBOW, "wrist": wrist, "palm_tip": palm_tip, "palm": palm, "digits": digits}

HANDS = {"R": right_hand, "L": left_hand}

def palm_sd(P, H):
    return group_sd(P, H["palm"], 0.024)

def hand_parts(P, H):
    dp = palm_sd(P, H)
    dd = {n: digit_sd(P, dg) for n, dg in H["digits"].items()}
    return dp, dd

def hand_sd(P, H, cut=True):
    dp, dd = hand_parts(P, H)
    tot = None
    for n, d in dd.items():
        k = 0.016 if n == "Thumb" else 0.012
        c = smin(dp, d, k)
        tot = c if tot is None else smin(tot, c, 0.003)   # vinco macio entre dedos, sem colar
    if cut:
        dpist = sd_pistol(P, 0.0025)
        tot = -smin(-tot, dpist, 0.006)   # subtração suave da pistola
    return tot

def bounds(H, pad=0.03):
    pts = [H["wrist"], H["elbow"] + (H["wrist"] - H["elbow"]) * 0.42]
    for dg in H["digits"].values(): pts += dg["pts"]
    for pr in H["palm"]:
        if pr[0] == 'e': pts += [pr[1] - pr[2].max(), pr[1] + pr[2].max()]
    pts = np.array(pts)
    return pts.min(0) - 0.1, pts.max(0) + 0.1

def centerline_samples(dg, n=24):
    p0, p1, p2 = dg["pts"]
    out = []
    for i in range(n + 1):
        t = i / n * 2
        p = p0 + (p1 - p0) * t if t <= 1 else p1 + (p2 - p1) * (t - 1)
        out.append(p)
    return np.array(out)

def clearance_report():
    Hs = {s: f() for s, f in HANDS.items()}
    rep = []
    samples = {}
    for s, H in Hs.items():
        for n, dg in H["digits"].items():
            P = centerline_samples(dg)
            samples[(s, n)] = P
            dpist = sd_pistol(P) - dg["r"]
            rep.append(("pistola", s + n, float(dpist.min())))
    keys = list(samples)
    for i in range(len(keys)):
        for j in range(i + 1, len(keys)):
            A = samples[keys[i]]; B = samples[keys[j]]
            ra = Hs[keys[i][0]]["digits"][keys[i][1]]["r"]; rb = Hs[keys[j][0]]["digits"][keys[j][1]]["r"]
            d = np.linalg.norm(A[:, None] - B[None], axis=2)
            # ignora a base (encosta na palma) só pra dedos da mesma mão
            if keys[i][0] == keys[j][0]:
                d = d[4:, 4:]
            rep.append(("dedo", keys[i][0] + keys[i][1] + "~" + keys[j][0] + keys[j][1], float(d.min() - ra * 1.04 - rb * 1.04)))
    # dedos x palma da outra mão
    for s, H in Hs.items():
        o = Hs["L" if s == "R" else "R"]
        for n, P in ((k[1], v) for k, v in samples.items() if k[0] == s):
            rep.append(("palma-outra", s + n, float((palm_sd(P, o) - H["digits"][n]["r"]).min())))
    return rep
