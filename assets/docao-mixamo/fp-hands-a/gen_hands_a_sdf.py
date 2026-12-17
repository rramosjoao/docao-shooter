# Gera as malhas das mãos (Opção A) por superfície implícita + marching cubes, em coords Blender.
# Rodar: <venv com numpy+scikit-image>/bin/python gen_hands_a_sdf.py   -> hands_a_sdf.npz
import sys, os, numpy as np
from skimage.measure import marching_cubes
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hands_a_def import HANDS, hand_sd, bounds, clearance_report

CELL = float(os.environ.get("CELL", "0.0022"))

def mesh(H):
    lo, hi = bounds(H)
    dims = np.ceil((hi - lo) / CELL).astype(int) + 1
    xs = [lo[i] + np.arange(dims[i]) * CELL for i in range(3)]
    D = np.empty(tuple(dims), np.float32)
    for i in range(dims[0]):
        g = np.meshgrid(xs[1], xs[2], indexing='ij')
        P = np.stack([np.full(g[0].size, xs[0][i]), g[0].ravel(), g[1].ravel()], 1)
        D[i] = hand_sd(P, H).reshape(dims[1], dims[2])
    v, f, _, _ = marching_cubes(D, 0.0)
    v = v * CELL + lo
    vb = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)   # three -> Blender
    return vb, f[:, ::-1].copy()  # marching_cubes devolve normais pra dentro do SDF; inverte o giro

if __name__ == "__main__":
    bad = [r for r in clearance_report() if r[2] < 0]
    print("folgas negativas:", bad)
    out = {}
    for s, fn in HANDS.items():
        v, f = mesh(fn())
        out[s + "v"] = v; out[s + "f"] = f
        print(s, len(v), len(f))
    np.savez(os.path.join(os.path.dirname(os.path.abspath(__file__)), "hands_a_sdf.npz"), **out)
