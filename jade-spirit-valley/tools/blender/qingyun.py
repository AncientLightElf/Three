"""Garden on the crossguard of Qingyun Peak: ground with pond basin, flagstones, kerb, lotus, koi, spirit dragon, distant peaks and the placement list.
usage: python qingyun.py <outdir> <data dir>  ->  qingyun_garden.glb (one mesh per material), qingyun_peaks.glb, <data dir>/qingyun.json
local frame: origin on the terrace, x right, y up, the view opens towards -z"""
import json
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.spatial import Voronoi, cKDTree
from skimage.measure import find_contours
sys.path.insert(0, str(Path(__file__).parent))
from pbr import write  # noqa: E402

OUT, DATA = sys.argv[1:3]; r = np.random.default_rng(21); TAU = 2 * np.pi
AX, AZ, CZ, EXP = 45., 34., 7., 2.6                    # terrace outline, shared with sword.py
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9); ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); A = np.asarray
hexc = lambda h: (A([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.) ** 2.2
LEVEL, DEEP = -.22, 1.35                              # water line and pond depth
TREE, PAV, SEAT = (-17., 1.), (24.5, -14.5), (-10.3, 5.4)
PATHS = [[(-10, 33), (-7, 27.5), (-7.5, 22), (-11.5, 16), (-14.5, 11), (-20, 9), (-24.5, 5), (-27, -3), (-25, -10), (-17, -13.5), (-7, -14.6), (2.6, -15)], [(15.6, -15), (17.4, -12.5), (17.6, -8.6), (20.2, -6.6), (23.4, -7.4), (24.5, -9.4)], [(-7, 27.5), (2, 25), (8, 27.5), (12, 31)], [(-7.5, 23), (-16, 26), (-22, 26)]]
STAIR = 1


def spline(P, step=.5):
    P = A(P, float); q = [P[0]]
    for i in range(len(P) - 1):
        a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]; n = max(2, int(np.linalg.norm(c - b) / step))
        for t in np.arange(1, n + 1) / n: q.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return A(q)


CURVES = [spline(p) for p in PATHS]; ARC = [np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))] / np.linalg.norm(np.diff(c, axis=0), axis=1).sum() for c in CURVES]; TREES = [cKDTree(c) for c in CURVES]
def noise(x, z, s=0.):
    return (np.sin(x * .31 + s) * np.cos(z * .27 + s * 1.7) + .5 * np.sin(x * .73 + z * .41 + s * 2.1) + .25 * np.sin(x * 1.7 - z * 1.3 + s)) / 1.75


def rho(x, z): return ((np.abs(x) / AX) ** EXP + (np.abs(z - CZ) / AZ) ** EXP) ** (1 / EXP)


def pond(x, z):
    """signed distance-like, negative in the water"""
    a = np.arctan2(z - 4, x - 6.5); R = 1 + .07 * np.sin(3 * a + .6) + .05 * np.sin(5 * a + 2); d = (np.hypot((x - 6.5) / 15.6, (z - 4) / 12.4) / R - 1) * 12.5
    c = np.maximum(np.abs(x - 9.1 - .8 * np.sin(z * .25)) - 3.3 - .5 * np.sin(z * .5), np.maximum(z + 2, -60 - z)); k = np.clip(3 - np.abs(d - c), 0, None) / 3; return np.minimum(d, c) - k * k * .75


def height(x, z):
    x, z = np.broadcast_arrays(A(x, float), A(z, float)); p = np.c_[x.ravel(), z.ravel()]; h = .16 * noise(x, z) + .10
    h = h + 1.25 * np.exp(-(np.hypot(x - TREE[0], z - TREE[1]) / 4.6) ** 2) + .9 * np.exp(-(np.hypot(x + 32, z - 8) / 8) ** 2) + .5 * np.exp(-(np.hypot(x - 30, z - 12) / 7) ** 2)
    d, i = TREES[STAIR].query(p); t = ARC[STAIR][i].reshape(x.shape); d = d.reshape(x.shape); crag = 4.3 * (1 - ss(5.4, 8.2, np.hypot(x - PAV[0], (z - PAV[1])) + .5 * noise(x * 2, z * 2, 3))); ramp = .05 + 4.25 * np.clip((t - .10) / .82, 0, 1); k = ss(2.7, 1.5, d); h = np.maximum(h, crag) * (1 - k) + ramp * k
    for j, c in enumerate(TREES):                                       # level walkways
        if j != STAIR: h = h + (.06 - h) * ss(3., 1.5, c.query(p)[0].reshape(x.shape))
    h = h + (.06 - h) * ss(4.2, 2.2, np.hypot(x - SEAT[0], (z - SEAT[1]) * .62)); h = h + (.06 - h) * ss(7., 5.5, np.hypot(x + 27, z - 25)); q = rho(x, z); h = h + .35 * ss(.86, .95, q) * (1 + noise(x * 3, z * 3, 5)) * (pond(x, z) > 2)
    w = pond(x, z); h = np.where(w < .9, h * ss(.2, .9, w) + (.02 * (1 - ss(.2, .9, w))), h); h = h - (DEEP + .02 + .12 * noise(x * 2, z * 2, 9)) * ss(.35, -.9, w) * (1 - .35 * ss(-5, -1, w)); return h - 3.4 * ss(.965, 1.04, q)


class M:
    def __init__(s): s.v, s.n, s.c, s.f, s.w, s.k = [], [], [], [], [], 0
    def add(s, v, f, c=(1, 1, 1), n=None, w=None):
        v = A(v, float); f = A(f, int)
        if n is None: n = normals(v, f)
        s.v.append(v); s.n.append(n); s.c.append(np.broadcast_to(A(c, float), (len(v), 3))); s.w.append(np.zeros((len(v), 4)) + [0, 0, 0, 1] if w is None else w); s.f.append(f + s.k); s.k += len(v)
    def prim(s, m): c = np.concatenate; V = c(s.v); return dict(material=m, V=V, N=unit(c(s.n)), uv=V[:, [0, 2]], F=c(s.f), extra=dict(COLOR_0=np.c_[np.clip(c(s.c), 0, 1), np.ones(s.k)], _WIND=c(s.w)))


def normals(v, f): n = np.zeros_like(v); q = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); [np.add.at(n, f[:, k], q) for k in range(3)]; return unit(n)


def ground():
    """r = trodden earth, g = moss, b = rock"""
    X, Z = np.meshgrid(np.arange(-48, 48.1, 1.), np.arange(-30, 44.1, 1.), indexing="ij"); H = height(X, Z); m, n = X.shape; q = rho(X, Z); keep = q < 1.045; idx = -np.ones((m, n), int); idx[keep] = np.arange(keep.sum())
    P = np.c_[X.ravel(), Z.ravel()]; road = np.max([ss(2.3, 1.2, t.query(P)[0]) for t in TREES], 0).reshape(m, n); gx, gz = np.gradient(H); slope = np.hypot(gx, gz); moss = ss(6, 1, pond(X, Z)) * .6 + ss(8, 2.5, np.hypot(X - TREE[0], Z - TREE[1])); V = np.stack([X, H, Z], -1)[keep]
    a, b, c, d = idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]; ok = (a >= 0) & (b >= 0) & (c >= 0) & (d >= 0); F = np.concatenate([np.c_[a[ok], d[ok], c[ok]], np.c_[a[ok], c[ok], b[ok]]]); g = M(); g.add(V, F, np.stack([road, np.clip(moss, 0, 1), np.clip(ss(.7, 1.3, slope) + ss(.96, .99, q), 0, 1)], -1)[keep]); return g


def slab(poly, y, t, bevel, tilt=0.):
    """convex polygon -> bevelled stone, y = function(x, z) of the bed"""
    c = poly.mean(0); d = poly - c; L = np.linalg.norm(d, axis=1, keepdims=True); inn = c + d * (1 - bevel / np.maximum(L, bevel * 2)); k = len(poly); top = max(y(*p) for p in np.r_[poly, [c]]) if tilt == 0 else None; h = lambda p: (top if top is not None else y(*p)) + t
    V = [(p[0], h(p), p[1]) for p in inn] + [(p[0], h(p) - bevel * .55, p[1]) for p in poly] + [(p[0], h(p) - t - .35, p[1]) for p in poly] + [(c[0], h(c) + .008, c[1])]; F = []
    for i in range(k):
        j = (i + 1) % k; F += [(3 * k, j, i)]
        for a in (0, k): F += [(a + i, a + j, a + k + j), (a + i, a + k + j, a + k + i)]
    V = A(V); F = A(F); n = np.cross(V[F[0][1]] - V[F[0][0]], V[F[0][2]] - V[F[0][0]]); return V, (F if n[1] > 0 else F[:, ::-1])


def paving(g):
    hf = lambda x, z: float(height(x, z))
    for j, c in enumerate(CURVES):
        w = 1.75 if j != STAIR else 1.45
        if j == STAIR:                                                 # stairs: one tread every 15 cm of climb
            n = 34; pts = A([[np.interp(t, ARC[j], c[:, k]) for k in (0, 1)] for t in np.linspace(.02, .96, n + 1)])
            for i in range(n):
                d = unit(pts[i + 1] - pts[i]); s = A([-d[1], d[0]]); e = .10 * r.normal(size=4); a, b = pts[i] - d * .06, pts[i + 1] + d * .10; V, F = slab(A([a - s * (w + e[0]), b - s * (w + e[1]), b + s * (w + e[2]), a + s * (w + e[3])]), hf, .06, .06); g.add(V, F, hexc("#b7a98f") * r.uniform(.8, 1.12))
            continue
        L = np.linalg.norm(np.diff(c, axis=0), axis=1).sum(); n = int(L * 2 * w / 1.15); S = []
        for _ in range(n * 9):
            t = r.random(); p = A([np.interp(t, ARC[j], c[:, k]) for k in (0, 1)]); q = A([np.interp(min(1, t + .01), ARC[j], c[:, k]) for k in (0, 1)]); d = unit(q - p) if np.linalg.norm(q - p) > 1e-6 else A([0, 1.]); p = p + A([-d[1], d[0]]) * r.uniform(-w, w)
            if all(np.hypot(*(p - o)) > .92 for o in S): S.append(p)
        S = A(S); far = A([(x, z) for x in np.arange(-50, 51, 1.1) for z in np.arange(-32, 46, 1.1)]); far = far[cKDTree(c).query(far)[0] > w + .55]; far = far[cKDTree(c).query(far)[0] < w + 3]; vor = Voronoi(np.r_[S, far])
        for i in range(len(S)):
            R = vor.regions[vor.point_region[i]]
            if -1 in R or len(R) < 3: continue
            P = vor.vertices[R]; P = P[np.argsort(np.arctan2(*(P - P.mean(0)).T[::-1]))]
            if np.linalg.norm(P - S[i], axis=1).max() > 2 or pond(*S[i]) < 1.1 or any(TREES[o].query(S[i])[0] < 1.3 for o in range(j) if o != STAIR): continue
            P = P.mean(0) + (P - P.mean(0)) * (1 - .055 / np.maximum(np.linalg.norm(P - P.mean(0), axis=1, keepdims=True), .3)); V, F = slab(P, hf, .055, .05); g.add(V, F, hexc(("#c2b49a", "#b3a58d", "#a89c8a", "#c9bda6")[r.integers(4)]) * r.uniform(.82, 1.1))


def boulder(g, p, s, yaw=0., seed=0, flat=.5, c=(1, 1, 1), nu=10, nv=7):
    a = np.linspace(0, TAU, nu, endpoint=False); b = np.linspace(-np.pi / 2, np.pi / 2, nv); q = lambda v, e: np.sign(v) * np.abs(v) ** e; V = []
    for t in b[1:-1]:
        for u in a: k = 1 + .10 * np.sin(u * 3 + seed) + .06 * np.sin(u * 5 + seed * 2 + t * 3); V.append((q(np.cos(t), flat) * q(np.cos(u), .7) * k, q(np.sin(t), flat), q(np.cos(t), flat) * q(np.sin(u), .7) * k))
    V = A(V + [(0, -1, 0), (0, 1, 0)]) * s; m = nv - 2; F = [f for i in range(m - 1) for j in range(nu) for f in ((i * nu + j, (i + 1) * nu + j, (i + 1) * nu + (j + 1) % nu), (i * nu + j, (i + 1) * nu + (j + 1) % nu, i * nu + (j + 1) % nu))] + [(m * nu, j, (j + 1) % nu) for j in range(nu)] + [(m * nu + 1, (m - 1) * nu + (j + 1) % nu, (m - 1) * nu + j) for j in range(nu)]
    co, si = np.cos(yaw), np.sin(yaw); g.add(np.c_[V[:, 0] * co + V[:, 2] * si, V[:, 1], -V[:, 0] * si + V[:, 2] * co] + p, F, c)


def rim():
    """pond outline as polylines inside the terrace"""
    X, Z = np.meshgrid(np.arange(-20, 30.1, .25), np.arange(-34, 24.1, .25), indexing="ij"); return [np.c_[c[:, 0] * .25 - 20, c[:, 1] * .25 - 34] for c in find_contours(pond(X, Z), .30) if len(c) > 30]


def kerb(g):
    for c in rim():
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]; t = 0.
        while t < s[-1] - .4:
            L = r.uniform(.75, 1.35); p, q = [A([np.interp(v, s, c[:, k]) for k in (0, 1)]) for v in (t, min(t + L, s[-1]))]; m = (p + q) / 2; t += L
            if rho(*m) > .985 or (abs(m[1] + 15) < 2.1 and 2 < m[0] < 16): continue
            d = q - p; boulder(g, (m[0], .02 + r.uniform(-.03, .05), m[1]), (np.linalg.norm(d) * .53, r.uniform(.20, .26), r.uniform(.38, .52)), -np.arctan2(d[1], d[0]), r.random() * 9, .42, hexc("#cdbfa2") * r.uniform(.8, 1.1), 8, 6)


STEPS = [(6.0, 11.6, 1.45), (11.0, 7.4, 1.15), (10.2, 2.6, .95), (15.8, 5.2, 1.0), (8.6, -2.6, .85)]
def drums(g):
    for x, z, s in STEPS: boulder(g, (x, LEVEL - .55, z), (s, .80, s * .92), r.random() * 6, r.random() * 9, .36, hexc("#c4b79c"), 14, 8)


PAD_GROUPS = [(1.2, 13.2, 8), (4.6, 15.0, 4), (14.6, 9.0, 9), (18.6, 6.0, 5), (8.6, 4.0, 7), (-3.0, -4.4, 7), (1.6, -6.2, 5), (18.4, -2.6, 7), (15.0, -4.6, 4), (-4.4, 8.6, 3)]
def lotus(g):
    PINK = [hexc("#fbdbe4"), hexc("#f3a8c2"), hexc("#e2719c")]
    def pad(x, z, s):
        n = 20; a0 = r.random() * TAU; a = np.linspace(.16, TAU - .16, n) + a0; tone = r.uniform(.8, 1.2); up = r.uniform(.02, .10) * s; tilt = r.normal(0, .03, 2); rows = [(.0, 0), (.45, .0), (.86, .004), (1.0, up)]; V = [(x + np.cos(t) * q * s, LEVEL + .035 + h + (np.cos(t) * tilt[0] + np.sin(t) * tilt[1]) * q * s, z + np.sin(t) * q * s) for q, h in rows for t in a]; rib = np.tile(.86 + .16 * (np.arange(n) % 2), 4); C = np.outer(rib * np.repeat([1.25, 1.0, .92, 1.15], n) * tone, hexc("#6fa04a")); C[-n:] = C[-n:] * [1.25, 1.0, .7]
        g.add(V, [f for i in range(3) for j in range(n - 1) for f in ((i * n + j, i * n + j + 1, (i + 1) * n + j + 1), (i * n + j, (i + 1) * n + j + 1, (i + 1) * n + j))], C)
    def petal(o, a, tilt, L, w, c0, c1):
        t = np.linspace(0, 1, 5); wd = w * np.sin(np.pi * np.clip(t * .86 + .10, 0, 1)) ** .8; wd[-1] = .01; ang = tilt + (t - .3) * .9; dy, dr = np.cumsum(np.sin(ang)) * L / 5, np.cumsum(np.cos(ang)) * L / 5; d, s = A([np.cos(a), 0, np.sin(a)]), A([-np.sin(a), 0, np.cos(a)]); V, C = [], []
        for i in range(5):
            for q in (-1, 0, 1): V.append(o + d * (dr[i] - .0 + abs(q) * -.18 * wd[i]) + s * q * wd[i] + A([0, dy[i] + abs(q) * .30 * wd[i], 0])); C.append(c0 * (1 - t[i]) + c1 * t[i])
        F = [f for i in range(4) for q in range(2) for f in ((i * 3 + q, (i + 1) * 3 + q, (i + 1) * 3 + q + 1), (i * 3 + q, (i + 1) * 3 + q + 1, i * 3 + q + 1))]; V = A(V); g.add(V, F, C, unit(np.tile(d * .5 + [0, .9, 0], (15, 1)) + .2 * normals(V, A(F))))
    def flowerhead(x, z, s, h, bud=False):
        o = A([x, LEVEL + h, z]); a0 = r.random() * TAU; k = 5; q = np.linspace(0, TAU, k, endpoint=False); g.add([(x + np.cos(t) * .022, y, z + np.sin(t) * .022) for y in (LEVEL - .6, LEVEL + h + .02) for t in q], [f for j in range(k) for f in ((j, k + j, k + (j + 1) % k), (j, k + (j + 1) % k, (j + 1) % k))], hexc("#7f9a4c"))
        for ring, (n, tilt, L) in enumerate(((5, 1.35, .62), (5, 1.22, .66)) if bud else ((9, .30, 1.), (8, .68, .98), (7, 1.02, .88), (5, 1.28, .70))):
            for i in range(n): petal(o, a0 + (i + ring * .5) / n * TAU, tilt + r.normal(0, .05), L * s, (.17 if bud else .24) * s, PINK[0] if ring < 3 else PINK[1], PINK[2] if ring % 2 else PINK[1])
        if not bud: boulder(g, o + [0, .10 * s, 0], (.13 * s, .10 * s, .13 * s), 0, 0, .8, hexc("#e8c84c"), 8, 5)
    for x, z, n in PAD_GROUPS:
        P = []
        for _ in range(60):
            p = (x + r.normal(0, 1.25), z + r.normal(0, 1.0), r.uniform(.42, .95))
            if len(P) < n and pond(p[0], p[1]) < -p[2] - .2 and all(np.hypot(p[0] - q[0], p[1] - q[1]) > (p[2] + q[2]) * .93 for q in P) and all(np.hypot(p[0] - q[0], p[1] - q[1]) > p[2] + q[2] for q in STEPS): P.append(p); pad(*p)
        for i, p in enumerate(P[: max(1, n // 3)]): flowerhead(p[0] + p[2] * .8, p[1] + .1, r.uniform(.52, .72), r.uniform(.28, .5))
        if P: flowerhead(P[-1][0] - P[-1][2], P[-1][1], .55, r.uniform(.5, .8), True)


def koi(g, tint, patch, spots, seed):
    """swims towards -z, about 0.9 m long; _WIND.x = distance from the head for the tail beat"""
    u = np.linspace(0, 1, 13); R = .115 * (np.sin(np.pi * u ** .62) ** .75 + .02); n = 10; a = np.arange(n) * TAU / n; V = A([(np.cos(t) * q * .80, np.sin(t) * q, (s - .4) * .82) for s, q in zip(u, R) for t in a]); q = np.sin(V[:, 2] * 17 + seed) + np.sin(V[:, 0] * 22 + seed * 3 + V[:, 2] * 9) * .8; C = np.where((q > spots)[:, None], patch, tint); C = C * np.where(V[:, 1:2] < -.03, 1.1, 1.)
    ring = [f for i in range(12) for j in range(n) for f in ((i * n + j, (i + 1) * n + j, (i + 1) * n + (j + 1) % n), (i * n + j, (i + 1) * n + (j + 1) % n, i * n + (j + 1) % n))]; w = lambda v: np.c_[np.clip((v[:, 2] + .33) / .95, 0, 1), np.zeros((len(v), 2)), np.ones(len(v))]; g.add(V, ring, C, None, w(V))
    fins = [([(0, 0, .46), (0, .17, .70), (0, .03, .62), (0, -.15, .69)], [(0, 1, 2), (0, 2, 3)])] + [([(0, .10, -.12), (0, .20, -.02), (0, .16, .16), (0, .08, .20)], [(0, 1, 2), (0, 2, 3)])] + [([(s * .07, -.03, -.16), (s * .24, -.07, -.05), (s * .20, -.06, .03), (s * .08, -.03, -.05)], [(0, 1, 2), (0, 2, 3)]) for s in (-1, 1)]
    for v, f in fins: v = A(v, float); g.add(v, f, tint * .5 + patch * .4 + .1, np.tile([0, 1., 0], (len(v), 1)), w(v))


def tube(g, P, R, n=8, c=(1, 1, 1), flat=1., phase=0., cap=1.):
    P = A(P, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; T = unit(np.gradient(P, axis=0)); u = unit(np.cross(T[0], [.2, 1, .1])); V = []
    for p, t, q in zip(P, T, R): u = unit(u - t * (u @ t)); w = np.cross(t, u); V += [p + (np.cos(b) * u + np.sin(b) * w * flat) * q for b in np.arange(n) * TAU / n]
    k = len(P); g.add(V, [f for i in range(k - 1) for j in range(n) for f in ((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n), (i * n + j, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))], c, None, np.c_[np.repeat(s / s[-1], n), np.full(k * n, phase), np.zeros(k * n), np.full(k * n, cap)])


def dragon(g):
    """translucent spirit rising behind the wolf, looking right; _WIND.x = 0 at the tail .. 1 at the head"""
    B = spline([(-3.4, .3), (-2.3, .9), (-1.2, .8), (-.6, 1.5), (-.75, 2.3), (-.2, 2.95), (.45, 3.1)], .14); Z = .5 * np.sin(np.linspace(0, 5, len(B))); q = np.linspace(0, 1, len(B)); tube(g, np.c_[B, Z], .03 + .26 * q ** .7, 10); h = A([.45, 3.1, Z[-1]]); L = lambda *v: h + A(v)
    tube(g, [L(-.25, -.04, 0), L(.05, .06, 0), L(.32, .05, 0), L(.55, -.02, 0), L(.85, -.06, 0), L(1.08, -.05, 0), L(1.18, -.08, 0)], [.24, .30, .27, .18, .135, .145, .02], 10); tube(g, [L(.10, -.14, 0), L(.45, -.24, 0), L(.80, -.26, 0), L(1.0, -.22, 0)], [.14, .11, .08, .02], 8)   # skull, snout, jaw
    for s in (-1, 1):
        tube(g, [L(.10, .22, s * .12), L(-.15, .45, s * .20), L(-.50, .55, s * .26), L(-.85, .75, s * .24)], [.06, .05, .035, .004], 6, cap=1.4); tube(g, [L(-.25, .50, s * .22), L(-.30, .72, s * .30), L(-.42, .86, s * .30)], [.03, .02, .004], 5); boulder(g, L(.38, .13, s * .17), (.07, .05, .05), 0, 0, .8, (1, 1, 1), 8, 5)
        W_ = np.linspace(0, 1, 12); tube(g, np.c_[h[0] + 1.02 + .5 * W_ - .9 * W_ ** 2, h[1] - .1 - .55 * W_ + .35 * np.sin(W_ * 5), h[2] + s * (.12 + .45 * W_)], .022 * (1 - W_) + .003, 4)
        for i in range(17):                                               # flowing mane
            a = i / 16; k = np.linspace(0, 1, 9); l = r.uniform(1.0, 2.1) * (1.1 - .4 * a); o = L(-.05 - .5 * a, .30 - .75 * a + .1 * r.normal(), s * r.uniform(.06, .24)); tube(g, np.c_[o[0] - k * l, o[1] + .30 * k * l * (1 - a * 1.1) + .16 * np.sin(k * 5 + i) * k, o[2] + s * .20 * k + .10 * np.sin(k * 4 + i * 2)], .075 * np.sin(np.pi * np.clip(k * .85 + .12, 0, 1)) + .004, 5, flat=.4, phase=i / 17, cap=.8)


def stream(g):
    """ribbon of sword qi drifting from under the bridge"""
    c = spline([(9.4, -17), (9.0, -13), (10.6, -9.6), (13.4, -7.8), (14.2, -5.2), (11.6, -3.4), (7.4, -2.0), (4.4, 1.0)], .3); k = np.linspace(0, 1, len(c)); T = unit(np.gradient(c, axis=0)); s = np.c_[-T[:, 1], T[:, 0]]; w = .85 * np.sin(np.pi * k ** .8) ** .6 + .02
    V = A([(p[0] + q[0] * e * d, LEVEL + .06 + .22 * np.sin(np.pi * t) * (.5 + .5 * np.sin(t * 9)), p[1] + q[1] * e * d) for p, q, e, t in zip(c, s, w, k) for d in (-1, 0, 1)]); n = len(c); g.add(V, [f for i in range(n - 1) for j in range(2) for f in ((i * 3 + j, (i + 1) * 3 + j, (i + 1) * 3 + j + 1), (i * 3 + j, (i + 1) * 3 + j + 1, i * 3 + j + 1))], (1, 1, 1), np.tile([0, 1., 0], (3 * n, 1)), np.c_[np.repeat(k, 3), np.tile([0, .5, 1], n), np.zeros(3 * n), np.ones(3 * n)])


def peak(seed, n=44):
    """jagged island range that rises out of the cloud sea, radius 1, height about 1"""
    x = np.linspace(-1, 1, n); X, Z = np.meshgrid(x, x, indexing="ij"); q = np.random.default_rng(seed); H = np.zeros_like(X); a, f = .5, 1.6
    for _ in range(5): o = q.random(2) * 9; t = q.random() * 6; u, v = X * f * np.cos(t) + Z * f * np.sin(t) + o[0], Z * f * np.cos(t) - X * f * np.sin(t) + o[1]; H += a * (1 - np.abs(np.sin(u * 1.9 + .8 * np.sin(v * 1.3)) * np.cos(v * 1.7 + .7 * np.sin(u)))) ** 1.6; a *= .52; f *= 2.05
    e = np.zeros_like(X)
    for c in [(q.normal(0, .34), q.normal(0, .2), q.uniform(.5, 1)) for _ in range(5)]: e = np.maximum(e, c[2] * np.exp(-(np.hypot(X - c[0], (Z - c[1]) * 1.2) / .30) ** 2))
    H = H * (.18 + e) * (1 - np.hypot(X, Z) ** 2).clip(0) ; H = H / H.max() - .05; V = np.stack([X, H, Z], -1).reshape(-1, 3); i = np.arange(n * n).reshape(n, n); a, b, c, d = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel(); F = np.r_[np.c_[a, d, c], np.c_[a, c, b]]; F = F[(V[F][:, :, 1] > -.045).any(1)]; N = normals(V * [1, .75, 1], F); m = ss(.55, .82, N[:, 1])[:, None]; g = M(); g.add(V, F, hexc("#6f7f86") * (1 - m) + hexc("#4c6a4a") * m, N); return g


# --- placements: kind -> [x, y, z, yaw, scale] ---
P = {}
def put(k, x, z, s=1., yaw=None, dy=0., y=None): P.setdefault(k, []).append([round(float(v), 3) for v in (x, (float(height(x, z)) if y is None else y) + dy, z, r.random() * TAU if yaw is None else yaw, s)])
def free(x, z, m=.4, path=1.9): return rho(x, z) < .955 and pond(x, z) > m and min(t.query([x, z])[0] for t in TREES) > path and np.hypot(x - PAV[0], z - PAV[1]) > 5.6 and np.hypot(x - SEAT[0], z - SEAT[1]) > 3.2 and np.hypot(x - SEAT[0] - .4, z - 1.4) > 2.6 and np.hypot(x, z - 34.5) > 8 and max(abs(x + 27), abs(z - 26) * 1.1) > 7.4 and np.hypot(x - 12, z - 31) > 3.4


def place():
    put("bodhi", *TREE, 1., .12, -.25)
    for x, z, s, a in ((-3.5, -20.5, 1.15, 1), (17.5, -21.5, 1.05, 2.4), (21.5, 13.5, 1.45, .6), (-33, 21, 1.1, 4)): put("willow", x, z, s, a, -.1)
    for x, z, s, a in ((-7.5, -18.5, .42, .4), (19.6, -11.0, .30, 2), (30.5, -17, .42, 4), (29.4, -8.8, .46, 1.2), (14.0, -20.5, .30, 3), (-21.5, -7.5, .40, 5), (35, 6, .6, .3), (-15, -19, .5, 2)): put("pine", x, z, s, a, -.1)
    for x, z, s, a in ((20.2, -19.5, .62, .3), (30.5, -11.8, .60, 2), (16.8, -5.0, .42, 4), (-1.2, -17.6, .44, 1), (20.5, 18.0, .70, 3.5), (33, -2, .7, 5.1), (-30, -12, .7, 2.2), (6, 26.5, .62, 1)): put("peach", x, z, s, a, -.1)
    for k, x, z, a, s in (("emperor", *SEAT, .55, 1.3), ("fox", SEAT[0] - .95, SEAT[1] + 1.1, 1.25, 1.12), ("wolf", SEAT[0] + 1.35, SEAT[1] - 2.3, .8, 1.3), ("dragon", SEAT[0] + .6, SEAT[1] - 4.6, -.1, 1.25)): put(k, x, z, s, a, .05)
    put("portal", 12., 31., 1., 0.)
    for i in range(46): put("bamboo", -36.5 + r.normal(0, 2.6), r.uniform(-11, 21), r.uniform(.85, 1.25))
    for x, z, s in ((-17.5, 19.5, 1.05), (-19.2, 21.0, 1.1), (-18.6, 18.0, .95), (-21, 18.6, 1.1), (-29.5, 13, 1), (-30, 10.8, 1.1), (-31, -1.5, 1.1), (-30.5, -6, 1)): put("bamboo", x, z, s)
    P["bamboo"] = [p for p in P["bamboo"] if rho(p[0], p[2]) < .95 and TREES[0].query([p[0], p[2]])[0] > 2.2]
    for x, z, s, a in ((-10.4, 18.2, 1.25, .3), (-18.2, 12.0, 1., 1), (-22.0, 2.0, 1., 2), (-29.0, -8.0, .95, 1), (-13, -11.4, 1., 0), (-1.0, -12.5, 1.05, 0), (3.6, -11.2, 1., .2), (16.2, -10.6, 1.05, .2), (20.5, -4.4, .9, .5), (-10.4, 28.2, 1.1, 0), (8.2, 33.6, 1., 0), (15.8, 33.6, 1., 0), (-17.5, 28.5, 1, 1)): put("lantern", x, z, s, a, -.04)
    put("bridge", 9.1, -15., 1., 0., 0., .02); put("pavilion", *PAV, 1., 0., -.02); put("house", -27.5, 26., .86, 1.35, .02); put("stele", -.6, 27.6, 1., np.pi + .12, -.05); put("table", -14, 30.5, 1., .3)
    for x, z, a in ((14.5, 26.5, .2), (16.4, 25.2, -.1), (18.0, 27.2, .15), (6.4, 22.4, -.2), (20.2, 25.8, .1), (12.6, 24.6, -.18)): put("sword", x, z, r.uniform(.9, 1.25), r.uniform(-.5, .5), -.05)
    for x, z, s in ((16.6, 13.4, 1.9), (19.4, 10.8, 1.3), (1.8, 18.0, .85), (4.2, 18.4, 1.15), (6.8, 18.6, .9), (-2.8, 17.0, .6), (14.2, 16.4, 1.1), (21.6, 1.4, 1.5), (22.6, 4.2, .9), (-7.2, -6.2, 1.1), (-5.0, -8.8, .8), (-9.0, -3.4, .9), (17.8, -16.8, 1.2), (19.0, -18.2, .9), (28.6, -20, 2.), (31.6, -13.6, 1.8), (30.2, -6.6, 1.6), (18.6, -14.2, 1.3), (20.6, -11.6, 1.2), (13.6, -11.2, .8), (4.2, -10.2, .7), (-13.6, 6.8, .75), (-20.6, 6.0, .9), (26, -22, 1.6), (22.2, -21.4, 1.5)): put("rock", x, z, s, None, .12 * s)
    for i in range(64):                                                    # broken rim
        a = i / 64 * TAU; q = .955 + r.normal(0, .012); x, z = np.sign(np.cos(a)) * abs(np.cos(a)) ** (2 / EXP) * AX * q, CZ + np.sign(np.sin(a)) * abs(np.sin(a)) ** (2 / EXP) * AZ * q
        if pond(x, z) > 1.5 and np.hypot(x, z - 34.5) > 9: put("rock", x, z, r.uniform(.6, 1.7), None, .1)
    for i in range(34):                                                    # scree and shrubs hide the foot of the hilt
        a = -np.pi + i / 34 * TAU; q = r.normal(0, .4); x, z = np.cos(a) * (8.2 + q), 34.5 + np.sin(a) * (6.6 + q)
        if rho(x, z) < .955 and min(t.query([x, z])[0] for t in TREES) > 1.6 and np.hypot(x - 12, z - 31) > 3.6 and np.hypot(x + .6, z - 27.) > 3.4: put("rock" if i % 3 else "shrub", x, z, r.uniform(.9, 2.) if i % 3 else 1.7, None, .1)
    n = {"lily": 34, "azalea": 60, "hosta": 40, "reed": 36, "shrub": 80}
    for k, c in n.items():
        while c > 0:
            x, z = (r.uniform(-42, 42), r.uniform(-26, 38)); near = pond(x, z) < 4.5 or min(t.query([x, z])[0] for t in TREES) < 3.4 or rho(x, z) > .85
            if free(x, z, .85) and (near or r.random() < .2): put(k, x, z, r.uniform(.7, 1.35) * (1.1 if k == "azalea" else 1.), None, -.05); c -= 1
    for x, z, s in ((-11.4, 20.4, 1.5), (-9.2, 20.6, 1.3), (-8.6, 18.6, 1.1), (-12.6, 18.4, 1.3), (-13.2, 14.6, 1.1), (3.0, 17.4, .9), (-15.6, 8.0, 1.), (-14.4, 5.4, .9)): put("lily", x, z, s, None, -.05)
    for x, z, s in ((-12.8, 20.4, 1.6), (-10.6, 22, 1.4), (-16, 14.6, 1.3)): put("hosta", x, z, s, None, -.05)
    c = 0
    while c < 9000:                                                       # lawn, denser along edges
        x, z = r.uniform(-44, 44), r.uniform(-26, 40) if r.random() < .45 else r.uniform(-14, 26)
        if free(x, z, .75, 1.75) and height(x, z) > -.1: put("tuft", x, z, r.uniform(.7, 1.6), None, -.02); c += 1
    c = 0
    while c < 900:                                                        # fallen gold leaves, also on the water
        a, q = r.random() * TAU, abs(r.normal(0, 11)); x, z = -4 + np.cos(a) * q * 1.4, 2 + np.sin(a) * q
        if rho(x, z) > .93: continue
        w = pond(x, z) < -.3; put("fallen", x, z, r.uniform(.7, 1.3), None, .0, LEVEL + .03 if w else max(float(height(x, z)), .12 if min(t.query([x, z])[0] for t in TREES) < 1.8 else -9) + .03); c += 1


def surface():
    """water sheet with the ground height below each vertex"""
    X, Z = np.meshgrid(np.arange(-14, 27.1, .5), np.arange(-28.5, 20.1, .5), indexing="ij"); w = pond(X, Z); q = rho(X, Z); keep = (w < 1.) & (q < .985); idx = -np.ones(X.shape, int); idx[keep] = np.arange(keep.sum()); a, b, c, d = idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]; ok = (a >= 0) & (b >= 0) & (c >= 0) & (d >= 0); return dict(p=np.round(np.c_[X[keep], Z[keep], height(X, Z)[keep]], 2).ravel().tolist(), i=np.r_[np.c_[a[ok], d[ok], c[ok]], np.c_[a[ok], c[ok], b[ok]]].ravel().tolist())


place(); G = {k: M() for k in ("ground", "slab", "lotus", "koi_a", "koi_b", "koi_c", "spirit", "qi")}; G["ground"] = ground(); paving(G["slab"]); kerb(G["slab"]); drums(G["slab"]); lotus(G["lotus"]); dragon(G["spirit"]); stream(G["qi"])
koi(G["koi_a"], hexc("#f6efe4"), hexc("#e2562a"), .15, 1.); koi(G["koi_b"], hexc("#f0b53a"), hexc("#f6cf6a"), .5, 2.); koi(G["koi_c"], hexc("#eef0f2"), hexc("#2e4468"), -.1, 4.)
write(f"{OUT}/qingyun_garden.glb", "garden", [g.prim(k) for k, g in G.items()]); write(f"{OUT}/qingyun_peaks.glb", "peaks", [peak(3).prim("peak_a"), peak(8).prim("peak_b")])
json.dump(dict(level=LEVEL, outline=[AX, AZ, CZ, EXP], seat=[SEAT[0], round(float(height(*SEAT)), 3) + .06, SEAT[1]], spill=[9.1 + .8 * np.sin(-27 * .25), 2.9], place=P, water=surface()), open(f"{DATA}/qingyun.json", "w"), separators=(",", ":"))
print({k: len(np.concatenate(g.f)) for k, g in G.items()}, {k: len(v) for k, v in P.items()})
