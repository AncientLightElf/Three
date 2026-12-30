"""Old flowering peach (Prunus persica): grown by space colonisation, twisted trunk, surface roots, alpha-tested blossom cards.
usage: python peach.py <outdir>  ->  peach_lod{0,1,2}.glb   two materials: bark (tiling) and blossom (atlas)
COLOR_0 = tint.  _WIND = (sway weight 0 at the root .. 1 at the tips, phase, flutter, canopy occlusion)"""
import sys
from pathlib import Path
import numba as nb
import numpy as np
from PIL import Image
from scipy.interpolate import CubicSpline
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree
sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[1] / "textures")]
import generate as tx  # noqa: E402
from pbr import jpg, png, write  # noqa: E402

OUT = sys.argv[1] if len(sys.argv) > 1 else "."; r = np.random.default_rng(12); TAU = 2 * np.pi; unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9); lin = tx.lin


# --- blossom atlas: 3 x 3 cells ---------------------------------------------------------------
@nb.njit(cache=False)
def flower(H, C, G, A, cx, cy, R, sq, ax, spin, z, col, core, age, seed):
    """five notched, overlapping, cupped petals; sq = foreshortening along ax"""
    n = H.shape[0]; m = int(R * 1.15) + 2; ca, sa = np.cos(ax), np.sin(ax); x0, y0 = int(cx), int(cy)
    for j in range(max(0, y0 - m), min(n, y0 + m + 1)):
        for i in range(max(0, x0 - m), min(n, x0 + m + 1)):
            dx, dy = (i - cx) / R, (j - cy) / R; u = (dx * ca + dy * sa) / sq; v = -dx * sa + dy * ca; rr = np.sqrt(u * u + v * v)
            if rr > 1.12: continue
            th = np.arctan2(v, u) - spin; best = -1.; bd = 0.; bp = 0
            for p in range(5):
                q = (th - p * 1.2566 + 3.14159) % 6.28318 - 3.14159; wob = .5 * np.sin(p * 3.7 + seed)
                if abs(q) > 1.15: continue
                w = q / (.80 + .06 * wob); edge = (1 - abs(w) ** 2.6) ** .5 * (1. + .06 * wob) if abs(w) < 1 else 0.; edge *= .93 + .07 * min(1., abs(w) * 6) - .02 * np.sin(q * 19 + seed + p)
                if rr < edge:
                    lay = .5 + .5 * np.sin(p * 2.4 + seed) + .3 * (1 - abs(w))
                    if lay > best: best = lay; bd = w; bp = p
            if best < 0: continue
            zz = z + .10 * rr * rr + .035 * best
            if zz <= H[j, i]: continue
            H[j, i] = zz; A[j, i] = 1.; t = rr; vein = .045 * np.sin(bd * 26 + bp) * (1 - abs(bd)); f = min(1., max(0., (t - .06) / .55)); f = f * f * (3 - 2 * f); sh = (1.03 - .20 * bd * bd - .13 * (1 - f)) * (1 - vein) * (.93 + .10 * np.sin(bp * 5.1 + seed)) * (1 - age * .12)
            nu, nv = -.75 * u / (rr + .15) * (.35 + rr) + .45 * bd * np.sin(th), -.75 * v / (rr + .15) * (.35 + rr) - .45 * bd * np.cos(th)
            G[j, i, 0] = nu * ca - nv * sa; G[j, i, 1] = nu * sa + nv * ca
            for k in range(3): C[j, i, k] = (core[k] * (1 - f) + col[k] * f) * sh
            # stamens
            s = (th * 17 / 6.28318) % 1. - .5; L = .40 + .16 * np.sin(np.floor(th * 17 / 6.28318) * 7.1 + seed)
            if .05 < rr < L and abs(s) < .035 / max(rr, .05): C[j, i, 0], C[j, i, 1], C[j, i, 2] = .80, .42, .44; H[j, i] = zz + .06
            if abs(rr - L) < .045 and abs(s) * rr * .37 < .020: C[j, i, 0], C[j, i, 1], C[j, i, 2] = .72, .38, .10; H[j, i] = zz + .08


@nb.njit(cache=False)
def leaf(H, C, G, A, cx, cy, a, L, w, z, col):
    n = H.shape[0]; m = int(L) + 2; ca, sa = np.cos(a), np.sin(a)
    for j in range(max(0, int(cy) - m), min(n, int(cy) + m + 1)):
        for i in range(max(0, int(cx) - m), min(n, int(cx) + m + 1)):
            u = ((i - cx) * ca + (j - cy) * sa) / L; v = (-(i - cx) * sa + (j - cy) * ca) / w
            if u < 0 or u > 1: continue
            e = np.sin(3.14159 * u ** .75) ** .85 * (1 + .05 * np.sin(u * 70)); d = v / max(e, 1e-3)
            if abs(d) > 1: continue
            zz = z + .05 * abs(d)
            if zz > H[j, i]:
                H[j, i] = zz; A[j, i] = 1.; g = (1.12 - .25 * (d > 0) - .10 * abs(np.sin((u * 1.3 - abs(d) * .25) * 30)) ** 8) * (1.25 if abs(d) < .07 else 1.); G[j, i, 0] = -sa * d * .5; G[j, i, 1] = ca * d * .5
                for k in range(3): C[j, i, k] = col[k] * g


@nb.njit(cache=False)
def stick(H, C, G, A, x0, y0, x1, y1, w0, w1, z, col):
    n = H.shape[0]; L = np.hypot(x1 - x0, y1 - y0) + 1e-6; m = int(max(w0, w1)) + 2
    for j in range(max(0, int(min(y0, y1)) - m), min(n, int(max(y0, y1)) + m)):
        for i in range(max(0, int(min(x0, x1)) - m), min(n, int(max(x0, x1)) + m)):
            t = min(1., max(0., ((i - x0) * (x1 - x0) + (j - y0) * (y1 - y0)) / L / L)); px, py = i - x0 - t * (x1 - x0), j - y0 - t * (y1 - y0); w = w0 + (w1 - w0) * t; d = np.hypot(px, py) / w
            if d < 1 and z > H[j, i]:
                H[j, i] = z; A[j, i] = 1.; G[j, i, 0] = px / w; G[j, i, 1] = py / w
                for k in range(3): C[j, i, k] = col[k] * (1.1 - .5 * d)


def atlas(S=1024):
    """each cell is drawn at S px and reduced"""
    PINK = [lin(c) for c in ("#f4c3cf", "#f0b1c2", "#f7d3da", "#eba3b8", "#f8dfe2")]; CORE = [lin(c) for c in ("#c4486e", "#d0587c", "#b83c62")]; WOOD = lin("#5b4336"); LEAF = [lin(c) for c in ("#7d9a45", "#8fa84e", "#6b8a3e", "#a08a4c")]
    size = 2048 // 2; cell = [0] * 9; kinds = [("spray", 190, 1.02), ("spray", 165, .96), ("spray", 130, 1.06), ("spray", 210, .92), ("cluster", 120, 1.05), ("cluster", 95, 1.1), ("young", 64, .95), ("young", 80, .9), ("single", 9, 1.7)]
    im = np.zeros((3 * size, 3 * size, 4)); nm = np.zeros((3 * size, 3 * size, 3)); ht = np.zeros((3 * size, 3 * size))
    for c, (kind, n, sc) in enumerate(kinds):
        H = np.full((S, S), -9.); C = np.zeros((S, S, 3)); G = np.zeros((S, S, 2)); A = np.zeros((S, S)); pts = []
        if kind in ("spray", "young"):
            def grow(x, y, a, L, w, lev):
                m = 12
                for k in range(m):
                    a += r.normal(0, .07); x2, y2 = x + np.cos(a) * L / m, y + np.sin(a) * L / m; stick(H, C, G, A, x, y, x2, y2, w * (1 - .5 * k / m), w * (1 - .5 * (k + 1) / m), .05, WOOD); x, y = x2, y2
                    if lev < 2 and k in ((2, 4, 6, 8, 10) if lev == 0 else (4, 8)): grow(x, y, a + r.choice([-1, 1]) * r.uniform(.45, .95), L * r.uniform(.42, .64), w * .6, lev + 1)
                    if k > (1 if lev else 2): pts.append((x, y, a))
            grow(S * .5, S * .985, -np.pi / 2 + r.normal(0, .08), S * .80, 7, 0)
        else: pts = [(S * .5 + r.normal(0, S * .19), S * .5 + r.normal(0, S * .19), r.random() * TAU) for _ in range(60)]
        P = np.array(pts); o = r.integers(0, len(P), n)
        for q in range(n):
            x, y, a = P[o[q]]; d = r.random() * TAU; k = r.uniform(4, 58) if kind != "single" else 90; x, y = np.clip([x + np.cos(d) * k, y + np.sin(d) * k], 52 * sc, S - 52 * sc); z = .1 + .9 * q / n; R = r.uniform(33, 47) * sc; dark = .66 + .38 * (q / n)
            stick(H, C, G, A, P[o[q]][0], P[o[q]][1], x, y, 3, 2.4, z * .9, lin("#7c6a42"))
            if r.random() < (.16 if kind != "young" else .34):    # bud with calyx
                b = d; leaf(H, C, G, A, x, y, b, R * .95, R * .30, z, lin("#d9607f") * dark); leaf(H, C, G, A, x - np.cos(b) * R * .1, y - np.sin(b) * R * .1, b, R * .42, R * .24, z + .06, lin("#7a3f3a") * dark)
            else: flower(H, C, G, A, x, y, R, r.uniform(.42, 1.) ** .6, r.random() * TAU, r.random() * TAU, z, PINK[r.integers(len(PINK))] * r.uniform(.92, 1.06) * dark, CORE[r.integers(3)] * dark, r.random(), r.random() * 9)
            if r.random() < (.72 if kind == "young" else .16): leaf(H, C, G, A, x, y, d + r.normal(0, .5), r.uniform(60, 105) * sc, r.uniform(8, 12), z - .05, LEAF[r.integers(4)] * dark)
        A[[0, -1]] = 0; A[:, [0, -1]] = 0; y, x = divmod(c, 3); sl = np.s_[y * size:(y + 1) * size, x * size:(x + 1) * size]; idx = distance_transform_edt(A < .5, return_distances=False, return_indices=True); C = C[idx[0], idx[1]]
        im[sl] = np.dstack([C, A]); nm[sl] = np.dstack([np.clip(G[..., 0], -1, 1), np.clip(-G[..., 1], -1, 1), np.full((S, S), 1.1)]) * A[..., None] + np.array([0, 0, 1.]) * (1 - A[..., None]); ht[sl] = np.where(A > 0, np.clip(H, 0, 1), .5)
    n = unit(nm); rgb = np.clip(im[..., :3], 0, 1) ** (1 / 2.2); f = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8))
    return f(np.dstack([rgb, im[..., 3]])), f(n * .5 + .5), f(np.dstack([.45 + .55 * ht, np.full_like(ht, .72), np.zeros_like(ht)]))


def bark():
    """grey-brown peach bark: raised plates split along the stem, horizontal lenticel bands, lichen"""
    n = tx.noise; ss = tx.ss; w = n(1.8, 1, 24, 1); d, i, q = tx.cells(150, 2); dx = ((tx.U + .06 * (w - .5)) * tx.N).astype(int) % tx.N; dy = ((tx.V * .5 + .03 * (w - .5)) * tx.N).astype(int) % tx.N; e = (d[..., 1] - d[..., 0])[dy, dx]; crack = np.abs(n(1.3, 3, 110, 3, ay=4.5) - .5) * 2
    plate = ss(.0, .32, e) * .55 + .45 * ss(.03, .42, crack); band = ss(.60, .74, n(1.2, 6, 240, 4, ax=9.)) * plate; g = n(1., 20, 500, 5); H = .72 * plate + .20 * band + .16 * g + .15 * w
    c = lin("#4a3c33") * (.35 + .85 * plate)[..., None] * (.8 + .4 * w)[..., None] * (.8 + .4 * g)[..., None]; c = c * (1 - .45 * band[..., None]) + lin("#8a7460") * .45 * band[..., None]; l = ss(.60, .72, n(1.4, 3, 140, 6))[..., None] * plate[..., None] * .55; c = c * (1 - l) + lin("#87907a") * l; m = ss(.66, .8, n(1.6, 2, 60, 7))[..., None] * .5; c = c * (1 - m) + lin("#58602f") * m
    gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * 9; gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * 9; nn = unit(np.dstack([-gx, gy, np.ones_like(H)])); ao = np.clip(1 - 1.6 * np.maximum(0, tx.blur(H, 9) - H), .2, 1); f = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8))
    return f(np.clip(c, 0, 1) ** (1 / 2.2)), f(nn * .5 + .5), f(np.dstack([ao, .92 - .12 * band, np.zeros_like(H)]))


# --- structure --------------------------------------------------------------------------------
def peach_limbs(chain, pos, at):
    t = chain([(0, -.25, 0), (.10, .35, .04), (.34, .85, -.10), (.20, 1.35, -.28), (-.12, 1.75, -.12)])
    a = chain([pos[t], (-.75, 2.15, .12), (-1.55, 2.35, .55), (-2.35, 2.85, .50)], t); chain([pos[t], (.02, 2.35, -.30), (.42, 2.95, -.75), (.35, 3.75, -1.05)], t); b = at(1.25, t); chain([pos[b], (.75, 1.75, -.05), (1.45, 1.95, .45), (2.35, 2.45, .55), (2.95, 2.55, 1.05)], b); m = a - 8; chain([pos[m], (-1.35, 2.95, .85), (-1.25, 3.65, 1.25)], m)
    b2 = at(1.55, t); chain([pos[b2], (.25, 2.05, .55), (.55, 2.45, 1.35), (.35, 2.95, 1.95)], b2); chain([pos[a - 3], (-2.1, 2.55, -.35), (-2.3, 2.75, -1.25)], a - 3)


def skeleton(pose=None, blobs=None, per=560, low=2.0, trunk=.235, twig=.006):
    """trunk and scaffold limbs are posed, everything finer grows towards attraction points in a lopsided crown"""
    pos, par = [], []
    def chain(p, start=-1, step=.16):
        p = np.asarray(p, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; q = CubicSpline(L, p)(np.linspace(0, L[-1], max(3, int(L[-1] / step)))); last = start
        for v in q[(1 if start >= 0 else 0):]: pos.append(v); par.append(last); last = len(pos) - 1
        return last
    at = lambda h, top: min(range(top + 1), key=lambda i: abs(pos[i][1] - h))
    (pose or peach_limbs)(chain, pos, at)
    blobs = blobs or [((-2.5, 3.3, .3), (1.7, 1.0, 1.4)), ((.3, 4.2, -.9), (1.5, 1.1, 1.4)), ((2.7, 2.9, .8), (1.6, .85, 1.3)), ((-1.0, 4.0, 1.2), (1.3, .95, 1.2)), ((.6, 3.3, 1.9), (1.3, .85, 1.1)), ((-2.2, 3.1, -1.3), (1.2, .8, 1.1)), ((1.5, 3.7, -.2), (1.1, .8, 1.1))]; att = []
    for c, s in blobs: q = unit(r.normal(size=(per, 3))) * r.random((per, 1)) ** .42; att.append(np.array(c) + q * s)
    att = np.concatenate(att); att = att[att[:, 1] > low]
    for _ in range(90):
        P = np.array(pos); d, i = cKDTree(P).query(att); far = d > .26; att, d, i = att[far], d[far], i[far]; ok = d < 1.6
        if not ok.any(): break
        G = np.zeros_like(P); np.add.at(G, i[ok], unit(att[ok] - P[i[ok]]))
        for k in np.unique(i[ok]):
            prev = unit(P[k] - P[par[k]]) if par[k] >= 0 else np.array([0, 1, 0]); v = unit(unit(G[k]) + .35 * prev + r.normal(0, .22, 3) + [0, .04, 0]); n = P[k] + v * .15
            if cKDTree(P).query(n)[0] > .07: pos.append(n); par.append(int(k))
    P, par = np.array(pos), np.array(par); kids = [[] for _ in P]; [kids[p].append(i) for i, p in enumerate(par) if p >= 0]; rad = np.zeros(len(P)); order = np.argsort(-np.arange(len(P)))
    e = np.log(sum(not k for k in kids)) / np.log(trunk / twig)   # pipe model: 6 mm twigs add up to a 47 cm trunk
    for i in order: rad[i] = twig if not kids[i] else sum(rad[k] ** e for k in kids[i]) ** (1 / e)
    rad = np.maximum(rad, twig * .8); return P, par, kids, rad


def strands(P, par, kids, rad):
    """cut the tree into smooth runs, always following the thickest child"""
    out, todo = [], [(0, -1)]
    while todo:
        i, p = todo.pop(); run = ([p] if p >= 0 else []) + [i]
        while kids[i]:
            k = max(kids[i], key=lambda q: rad[q]); todo += [(q, i) for q in kids[i] if q != k]; run.append(k); i = k
        out.append(run)
    return out


class Mesh:
    def __init__(s): s.v, s.n, s.t, s.c, s.w, s.f, s.k = [], [], [], [], [], [], 0
    def add(s, v, n, t, c, w, f): s.v.append(v); s.n.append(n); s.t.append(t); s.c.append(c); s.w.append(w); s.f.append(np.asarray(f) + s.k); s.k += len(v)
    def prim(s, **k): c = np.concatenate; return dict(V=c(s.v), N=unit(c(s.n)), uv=c(s.t), F=c(s.f), extra=dict(COLOR_0=np.c_[c(s.c), np.ones(s.k)], _WIND=c(s.w)), **k)


def tube(m, Q, R, sides, sway, ridge=0., twist=0., seed=0.):
    T = unit(np.gradient(Q, axis=0)); u = unit(np.cross(T[0], [.3, .1, 1.])); a = np.linspace(0, TAU, sides + 1); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; rep = max(1, round(TAU * R[0] / .55)); V, N, UV = [], [], []
    for i in range(len(Q)):
        u = unit(u - T[i] * (u @ T[i])); w = np.cross(T[i], u); q = a + twist * L[i]; f = 1 + ridge * (.55 * np.cos(3 * q + seed) + .35 * np.cos(5 * q + 1.7 + seed) + .22 * np.sin(8 * q + L[i] * 3)) if ridge else np.ones_like(a); d = np.cos(a)[:, None] * u + np.sin(a)[:, None] * w; V.append(Q[i] + d * (R[i] * f)[:, None])
        df = np.gradient(f, a[1]); df[0] = df[-1] = (f[1] - f[-2]) / (2 * a[1]); N.append(d - (df / f)[:, None] * (-np.sin(a)[:, None] * u + np.cos(a)[:, None] * w)); UV.append(np.c_[a / TAU * rep, np.full(sides + 1, -L[i] / .9)])
    k = sides + 1; F = [t for i in range(len(Q) - 1) for j in range(sides) for t in ((i * k + j, i * k + j + 1, (i + 1) * k + j + 1), (i * k + j, (i + 1) * k + j + 1, (i + 1) * k + j))]; n = len(Q) * k; W = np.zeros((n, 4)); W[:, 0] = np.repeat(sway, k); W[:, 1] = seed % 1; W[:, 3] = 1
    m.add(np.concatenate(V), np.concatenate(N), np.concatenate(UV), np.full((n, 3), 1.), W, F)


def resample(Q, R, n): s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; u = np.linspace(0, s[-1], n); return (CubicSpline(s, Q)(u) if len(Q) > 3 else np.stack([np.interp(u, s, Q[:, k]) for k in range(3)], 1)), np.interp(u, s, R)


def build(l, S):
    global r; r = np.random.default_rng(40); P, par, kids, rad = S; m, b = Mesh(), Mesh(); depth = np.zeros(len(P)); cut = (.0085, .014, .03)[l]
    for i in range(1, len(P)): depth[i] = depth[par[i]] + np.linalg.norm(P[i] - P[par[i]])
    sway = np.clip((depth - 1.2) / 5.2, 0, 1) ** 1.6
    for q, run in enumerate(strands(P, par, kids, rad)):
        Q, R = P[run].copy(), rad[run].copy()
        if q and len(run) > 1: R[0] = min(R[0], R[1] * 1.35)
        if R[min(1, len(R) - 1)] < cut or len(run) < 2: continue
        if q: Q[1:-1] = (Q[:-2] + 2 * Q[1:-1] + Q[2:]) / 4 if len(Q) > 2 else Q[1:-1]
        else: R = R * (1 + 1.15 * np.exp(-np.maximum(Q[:, 1] + .1, 0) * 3.4))
        n = max(2, int(len(run) * ((1.8 if not q else .72), .55 if q else .8, .3)[l] * (.62 if q and not l else 1))); th = R[min(1, len(R) - 1)]; sides = (int(np.clip(4 + th * 90, 4, 20)), int(np.clip(3 + th * 50, 3, 11)), int(np.clip(3 + th * 18, 3, 6)))[l]; Q2, R2 = resample(Q, R, n); _, w = resample(Q, sway[run], n); tube(m, Q2, R2, sides, w, .16 if not q else .08 * (th > .04), 1.5, q * .37)
    if l < 2:                                                                    # surface roots: leave the flare, dive, resurface
        for k in range(9 if not l else 7):
            a = k * TAU / 9 + r.normal(0, .18); L = r.uniform(.9, 2.1); d = np.array([np.cos(a), 0, np.sin(a)]); s = np.array([-d[2], 0, d[0]]) * r.normal(0, .38); h = r.uniform(.02, .07)
            Q = np.array([d * .10 + [0, .42, 0], d * .30 + [0, .15, 0], d * .30 + d * L * .25 + s * .3 + [0, h, 0], d * .3 + d * L * .55 + s * .9 + [0, h * .2, 0], d * .3 + d * L * .8 + s * .7 + [0, h * .3, 0], d * .3 + d * L + s * 1.2 - [0, .14, 0]]); q, R = resample(Q, np.array([.12, .105, .075, .055, .038, .012]) * r.uniform(.8, 1.15), 15 if not l else 7); tube(m, q, R, 9 if not l else 5, np.zeros(len(q)), .10, 2., k)
    # blossom cards: along and at the end of last-year wood, denser outside, turned towards light
    thin = [i for i in range(len(P)) if rad[i] < .016 and P[i][1] > 1.9]; C = P[thin].mean(0) - [0, .5, 0]; tree = cKDTree(P[thin]); dens = np.array([len(x) for x in tree.query_ball_point(P[thin], .7)], float); occ = np.clip(1.12 - dens / np.percentile(dens, 96) * .55, .45, 1.)
    n = (3400, 1200, 330)[l]; size = (.44, .70, 1.25)[l]; w = np.array([1.8 if not kids[i] else .8 for i in thin]); pick = r.choice(len(thin), n, p=w / w.sum())
    zone = lambda p: .5 + .5 * np.sin(p[0] * 1.3 + 1.) * np.cos(p[2] * 1.1 + p[1] * .8)
    for j in pick:
        i = thin[j]; g = unit(P[i] - P[par[i]]); o = unit(P[i] - C); up = unit(g * .8 + o * .55 + r.normal(0, .45, 3)); side = unit(np.cross(up, unit(r.normal(size=3) + o * .6))); fw = np.cross(side, up); side, fw = (side, fw) if fw @ (o + [0, .3, 0]) > 0 else (-side, -fw); z = zone(P[i]); kind = r.choice(9, p=np.array([.20, .18, .14, .18, .11, .07, .04 + .05 * z, .03 + .05 * z, .05]) / (1 + .1 * z)); s = size * r.uniform(.72, 1.18) * (.62 if kind in (4, 5) else .30 if kind == 8 else 1.)
        c0 = P[i] - up * s * (.16 if kind < 4 or kind in (6, 7) else .5); bend = fw * s * .10; row = [c0, c0 + up * s * .5 + bend, c0 + up * s] if l == 0 and kind < 4 and s > .40 else [c0, c0 + up * s]; k = len(row); V = np.array([p + side * s * x for p in row for x in (-.5, .5)]); y, x = divmod(kind, 3)
        if r.random() < .5: X = np.array([(x + .996) / 3, (x + .004) / 3])
        else: X = np.array([(x + .004) / 3, (x + .996) / 3])
        Y = (y + .996 - np.linspace(0, 1, k) * .992) / 3; uv = np.array([(a, b_) for b_ in Y for a in X]); nn = unit(unit(V - C) * 1. + np.array([0, .45, 0]) + fw * .15); hue = r.random(); col = (np.array([1., .94, .95]) * (1 - z) + np.array([1., .80, .86]) * z) * (.90 + .10 * hue) * (.70 + .30 * occ[j]); wv = np.c_[np.repeat(np.linspace(.75, 1, k), 2) * (.35 + .65 * sway[i]), np.full(2 * k, hue), np.repeat(np.linspace(.1, 1, k), 2), np.full(2 * k, occ[j])]
        b.add(V, nn, uv, np.tile(col, (2 * k, 1)), wv, [t for q in range(k - 1) for t in ((2 * q, 2 * q + 1, 2 * q + 3), (2 * q, 2 * q + 3, 2 * q + 2))])
    size = (2048, 1024, 512)[l]; A, An, Ao = [t.resize((size, size), Image.LANCZOS) for t in ATLAS]; B = [t.resize((size // 2,) * 2, Image.LANCZOS) for t in BARK]
    a = np.asarray(A).copy(); al = a[..., 3].astype(float); a[..., 3] = np.clip((al - 128) * 1.6 + 140, 0, 255); An, Ao = An.resize((size // 2,) * 2, Image.LANCZOS), Ao.resize((size // 2,) * 2, Image.LANCZOS)
    prims = [m.prim(material="bark", maps=[jpg(B[0]), jpg(B[1], 86, 0), jpg(B[2], 78)], repeat=True), b.prim(material="blossom", maps=[png(Image.fromarray(a)), jpg(An, 84, 0), jpg(Ao, 76)], mask=.42)]
    write(f"{OUT}/peach_lod{l}.glb", f"peach_lod{l}", prims); return [len(p["F"]) for p in prims]


if __name__ == "__main__":
    ATLAS, BARK, S = atlas(), bark(), skeleton()
    if "--atlas" in sys.argv: ATLAS[0].save(f"{OUT}/peach_atlas.png")
    for l in range(3): print(l, build(l, S), flush=True)
