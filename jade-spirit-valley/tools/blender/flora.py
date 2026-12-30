"""Garden plants of Qingyun Peak: golden bodhi with a leaning trunk, weeping willow, flower and leaf clumps, all sharing one alpha atlas.
usage: python flora.py <model dir> <texture dir>  ->  qingyun_bodhi_lod{0,1,2}, qingyun_willow_lod{0,1}, qingyun_plants (one mesh per kind); qingyun_diff.webp
attributes as in peach.py: COLOR_0 tint, _WIND (sway, phase, flutter, occlusion)"""
import sys
from pathlib import Path
import numba as nb
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree
OUT, TEX = sys.argv[1:3]
sys.path.insert(0, str(Path(__file__).parent))
import peach as pe  # noqa: E402
from pbr import write  # noqa: E402
from peach import TAU, Mesh, flower, leaf, lin, resample, skeleton, stick, strands, tube, unit  # noqa: E402

r = np.random.default_rng(8); S = 768; GRID = 4


@nb.njit(cache=False)
def heart(H, C, G, A, cx, cy, a, L, sq, z, col, rim):
    """bodhi leaf: heart with a long drip tip, stalk at (cx, cy), pointing along a; sq squeezes it sideways"""
    n = H.shape[0]; m = int(L * 1.3) + 2; ca, sa = np.cos(a), np.sin(a)
    for j in range(max(0, int(cy) - m), min(n, int(cy) + m + 1)):
        for i in range(max(0, int(cx) - m), min(n, int(cx) + m + 1)):
            u = ((i - cx) * ca + (j - cy) * sa) / L; v = (-(i - cx) * sa + (j - cy) * ca) / (L * sq)
            if u < -.16 or u > 1.22: continue
            av = abs(v)
            lobe = .30 * .30 - (u - .14) ** 2; q0 = np.sqrt(lobe) if lobe > 0 else 0.
            w = (.28 + q0 if u < .14 else .58 * (1. - ((u - .14) / .86) ** 1.65)) if u < 1. else 0.
            if u > .72: w = max(w, .035 * (1.24 - u) / .5 + .004)
            if u < .14 and av < .28 - q0: continue                                 # notch between the lobes
            if av > w: continue
            d = av / max(w, 1e-3); zz = z + .05 * (1 - d)
            if zz <= H[j, i]: continue
            H[j, i] = zz; A[j, i] = 1.; q = (u * .9 - av * .75) * 7.; vein = max(0., 1. - abs(q - np.floor(q) - .5) / .06) * (av > .03) * .13; mid = .22 if av < .018 else 0.
            g = .86 + .20 * (1 - d) + vein + mid - (.13 if v > 0 else 0.) - .10 * max(0., d - .8) / .2; G[j, i, 0] = -sa * v; G[j, i, 1] = ca * v; k = max(0., (d - .72) / .28) * .55
            for c in range(3): C[j, i, c] = (col[c] * (1 - k) + rim[c] * k) * g


def atlas():
    im = np.zeros((GRID * S, GRID * S, 4)); GOLD = [lin(c) for c in ("#f6c52e", "#eeb524", "#fbd850", "#e5a31f", "#f8cf3e")]; RIM = lin("#b9661a"); GREEN = [lin(c) for c in ("#5f8f4a", "#4d7d46", "#7fa24c")]; WOOD = lin("#6a4a30")
    def canvas(h=1): return np.full((S * h, S * h), -9.), np.zeros((S * h, S * h, 3)), np.zeros((S * h, S * h, 2)), np.zeros((S * h, S * h))
    def paste(c, x, y, h=1):
        """h = 2: a cell twice as tall, drawn centred on a square canvas"""
        _, C, _, A = c; A[[0, -1]] = 0; A[:, [0, -1]] = 0; i = distance_transform_edt(A < .5, return_distances=False, return_indices=True); q = np.dstack([C[i[0], i[1]], A]); w = S * h; q = q[:, (w - S) // 2:(w + S) // 2]; q[:, [0, -1], 3] = 0; im[y * S:(y + h) * S, x * S:(x + 1) * S] = q
    for k in range(4):                                                            # hanging sprays of heart leaves
        c = canvas(); n = (24, 20, 27, 15)[k]; pts = []
        for b in range(3 if k < 3 else 2):
            x, y, a = S * .5, 6., np.pi / 2 + (b - 1) * .55 + r.normal(0, .08)
            for q in range(12): a += r.normal(0, .09) + (np.pi / 2 - a) * .05; x2, y2 = x + np.cos(a) * S * .058, y + np.sin(a) * S * .058; stick(*c, x, y, x2, y2, 6 - q * .35, 5.6 - q * .35, .02, WOOD); x, y = x2, y2; pts.append((x, y, a))
        o = r.permutation(len(pts))[:n]; o = o[np.argsort([-pts[i][1] for i in o])]
        for q, i in enumerate(o):
            x, y, a = pts[i]; L = S * r.uniform(.17, .27); s = r.choice([-1, 1]); x2, y2 = np.clip(x + s * S * r.uniform(.03, .14), S * .17, S * .83), y + S * r.uniform(.02, .07); y2 = min(y2, S - L * 1.26); z = .1 + .8 * q / n; stick(*c, x, y, x2, y2, 2.6, 2.2, z * .99, lin("#a8782c")); d = r.uniform(.72, 1.05) * (.80 + .28 * q / n); col = GREEN[r.integers(3)] if r.random() < .07 else GOLD[r.integers(5)]
            heart(*c, x2, y2, np.pi / 2 - s * r.uniform(-.1, .5), L, r.uniform(.62, 1.), z, col * d, (RIM if col[0] > .3 else lin("#3f6a35")) * d)
        paste(c, k, 0)
    for k in range(2):                                                            # willow curtains
        c = canvas(2)
        for b in range(7):
            x, y = S + (b - 3) * S * .115 + r.normal(0, 8), 4.; L = 2 * S * r.uniform(.70, .97); p = r.random() * 9; tone = r.uniform(.72, 1.1); n = int(L / 15)
            for q in range(n):
                t = q / n; x2, y2 = x + np.sin(t * 4 + p) * 1.6, y + L / n; stick(*c, x, y, x2, y2, 2.8 * (1 - .6 * t), 2.7 * (1 - .6 * t), .5, lin("#8f9a3c")); x, y = x2, y2
                if q > 1: s = 1 if q % 2 else -1; leaf(*c, x, y, np.pi / 2 - s * r.uniform(.22, .62), r.uniform(58, 92) * (1 - .35 * t), r.uniform(5.5, 8), .1 + .8 * r.random(), [lin("#8fb03f"), lin("#a9c552"), lin("#789c38"), lin("#c3d468")][r.integers(4)] * tone)
        paste(c, k, 1, 2)
    for k, (x, y) in enumerate(((2, 1), (3, 1), (2, 2), (3, 2))):                  # white lilies, then azaleas
        c = canvas(); white = k < 2
        for q in range(34 if white else 54):
            a = -np.pi / 2 + r.normal(0, .95); L = S * r.uniform(.30, .60) if white else S * r.uniform(.10, .17); o = (S * .5 + r.normal(0, S * .07), S * .97) if white else (S * .5 + r.normal(0, S * .20), S * .56 + r.normal(0, S * .19)); d = r.uniform(.55, 1.05)
            leaf(*c, *o, a if white else r.random() * TAU, min(L, S * .9), L * .13 if white else L * .24, .02 + .3 * r.random(), [lin("#3f7a35"), lin("#5c9440"), lin("#2f6a3a")][r.integers(3)] * d)
        n = 11 if white else 44
        for q in range(n):
            R = S * (r.uniform(.075, .105) if white else r.uniform(.044, .062)); a = r.random() * TAU; t = np.sqrt(r.random()); fx, fy = S * .5 + np.cos(a) * t * S * .36, S * (.40 if white else .52) + np.sin(a) * t * S * (.27 if white else .34); fx, fy = np.clip(fx, R * 1.2, S - R * 1.2), np.clip(fy, R * 1.2, S - R * 1.2); d = .82 + .22 * q / n
            if white: stick(*c, fx, fy, S * .5 + (fx - S * .5) * .3, S * .95, 3.4, 4, .3, lin("#5d8f43"))
            flower(*c, fx, fy, R, r.uniform(.6, 1.), r.random() * TAU, r.random() * TAU, .4 + .5 * q / n, (lin("#fbf8f0") if white else [lin("#f2a3bd"), lin("#ea86a8"), lin("#f6bfd0")][q % 3]) * d, (lin("#f0d267") if white else lin("#c94f7d")) * d, r.random(), r.random() * 9)
        paste(c, x, y)
    c = canvas()                                                                  # broad leaves
    for q in range(26): a = -np.pi / 2 + (q / 25 - .5) * 2.7 * r.choice([-1, 1]); L = S * r.uniform(.34, .50); leaf(*c, S * .5, S * .97, a, L * (1.8 if abs(a + np.pi / 2) < .8 else 1.), L * .16, q / 30, [lin("#3c7c3c"), lin("#5e9a45"), lin("#2d6538")][q % 3] * r.uniform(.7, 1.1))
    paste(c, 0, 3); c = canvas()
    for q in range(70): a = -np.pi / 2 + r.normal(0, .42); L = S * r.uniform(.42, .93); leaf(*c, S * .5 + r.normal(0, S * .10), S * .985, a, L, r.uniform(8, 13), r.random(), [lin("#6d9a3c"), lin("#8bb14a"), lin("#4f7f35")][q % 3] * r.uniform(.6, 1.1))
    paste(c, 1, 3); c = canvas(); heart(*c, S * .5, S * .14, np.pi / 2, S * .66, 1., .5, GOLD[0], RIM); paste(c, 2, 3); c = canvas()
    for q in range(120): p = S * .5 + r.normal(0, S * .16, 2); leaf(*c, p[0], p[1], r.random() * TAU, S * r.uniform(.10, .16), S * .024, r.random(), [lin("#4f8a3a"), lin("#77a845"), lin("#3a7035")][q % 3] * r.uniform(.6, 1.1))
    paste(c, 3, 3); rgb = np.clip(im[..., :3], 0, 1) ** (1 / 2.2); return Image.fromarray((np.clip(np.dstack([rgb, im[..., 3]]), 0, 1) * 255).round().astype(np.uint8)).resize((2048, 2048), Image.LANCZOS)


def uvs(x, y, h=1, k=2, flip=False):
    X = np.array([x + .006, x + .994]) / GRID; X = X[::-1] if flip else X; Y = (y + .006 + np.linspace(0, 1, k) * (h - .012)) / GRID; return np.array([(a, b) for b in Y for a in X])


def card(m, top, down, side, w, L, cell, h, nn, tint, sway, phase, occ, k=2, bend=None):
    """strip hanging from `top` along `down`; row 0 of the cell is the attachment"""
    t = np.linspace(0, 1, k); P = top + np.outer(t, down * L) + (np.outer(t * t, bend) if bend is not None else 0); V = np.array([p + side * w * s for p in P for s in (-.5, .5)]); n = len(V); N = np.broadcast_to(nn, (n, 3)) if np.ndim(nn) == 1 else nn(V); W_ = np.c_[np.repeat(sway + (1 - sway) * .5 * t, 2), np.full(n, phase), np.repeat(t, 2), np.full(n, occ)]
    m.add(V, unit(N), uvs(*cell, h, k, r.random() < .5), np.tile(tint, (n, 1)), W_, [q for i in range(k - 1) for q in ((2 * i, 2 * i + 2, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 1))])


def wood(S4, l, cut, scale, sides, ridge, roots=None):
    P, par, kids, rad = S4; m = Mesh(); depth = np.zeros(len(P))
    for i in range(1, len(P)): depth[i] = depth[par[i]] + np.linalg.norm(P[i] - P[par[i]])
    sway = np.clip((depth - 1.4) / (depth.max() - 1.4), 0, 1) ** 1.7
    for q, run in enumerate(strands(P, par, kids, rad)):
        Q, R = P[run].copy(), rad[run].copy()
        if q and len(run) > 1: R[0] = min(R[0], R[1] * 1.3)
        if R[min(1, len(R) - 1)] < cut or len(run) < 2: continue
        if not q:
            for _ in range(9): Q[1:-1] = (Q[:-2] + 2 * Q[1:-1] + Q[2:]) / 4; R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
        if q and len(Q) > 2: Q[1:-1] = (Q[:-2] + 2 * Q[1:-1] + Q[2:]) / 4
        if not q: R = R * (1 + 1.0 * np.exp(-np.maximum(Q[:, 1] + .1, 0) * 3.2))
        n = max(2, int(len(run) * (.75, .5, .3)[l])); th = R[min(1, len(R) - 1)]; Q2, R2 = resample(Q, R, n); _, w = resample(Q, sway[run], n); tube(m, Q2, R2, int(np.clip(3 + th * sides, 4, (30, 14, 8)[l])), w, ridge if th > .07 else ridge * .3, 1.2, q * .37)
    if roots and l < 2: roots(m, l)
    m.v = [v * scale for v in m.v]; m.t = [t * [1.4, .55 * scale] for t in m.t]; return m, sway


def bodhi_limbs(chain, pos, at):
    t = chain([(0, -.3, 0), (.10, .35, .05), (.42, .85, -.06), (.55, 1.35, .12), (.85, 1.72, .05)])
    a = chain([pos[t], (1.7, 2.15, .10), (3.0, 2.50, -.15), (4.4, 2.95, .10), (6.0, 3.05, .35), (7.8, 3.35, .25)], t); chain([pos[a - 16], (6.2, 3.55, -.35), (7.4, 4.0, -.5)], a - 16)
    b = chain([pos[t], (1.15, 2.6, -.35), (2.1, 3.35, -.65), (3.5, 3.95, -.5), (5.0, 4.45, -.8)], t); chain([pos[b - 14], (3.2, 4.4, .2), (4.1, 4.9, .6)], b - 14)
    c = chain([pos[t], (.55, 2.55, .05), (-.15, 3.3, .20), (-.6, 4.2, .0), (-.4, 5.0, -.2)], t); chain([pos[c - 10], (.6, 4.2, .5), (1.5, 4.9, .5)], c - 10)
    k = at(1.2, t); d = chain([pos[k], (-.35, 1.75, .30), (-1.3, 2.25, .55), (-2.5, 2.55, .35), (-3.8, 2.95, .55)], k); chain([pos[d - 12], (-2.2, 3.2, -.2), (-2.9, 3.8, -.4)], d - 12)
    e = chain([pos[t], (1.35, 2.15, .75), (2.2, 2.55, 1.55), (3.5, 2.75, 2.2), (4.7, 3.05, 2.5)], t); chain([pos[e - 14], (2.3, 3.0, 2.5), (2.0, 3.4, 3.4)], e - 14)
    chain([pos[t], (1.0, 2.3, -.9), (1.6, 2.7, -1.9), (2.7, 3.1, -2.6)], t); chain([pos[at(1.45, t)], (.2, 2.1, .9), (-.3, 2.7, 1.8), (-.8, 3.2, 2.6)], at(1.45, t))


def gnarled(m, l):
    for k in range(17 if not l else 9):
        a = k * TAU / (17 if not l else 9) + r.normal(0, .16); L = r.uniform(1.0, 2.3); d = np.array([np.cos(a), 0, np.sin(a)]); s = np.array([-d[2], 0, d[0]]) * r.normal(0, .42); h = r.uniform(.05, .12); Q = np.array([d * .16 + [0, 1.05, 0], d * .40 + [0, .42, 0], d * .55 + d * L * .22 + s * .3 + [0, h + .05, 0], d * .55 + d * L * .5 + s * .9 + [0, h * .5, 0], d * .55 + d * L * .8 + s * .7 + [0, h * .2, 0], d * .55 + d * L + s * 1.3 - [0, .16, 0]])
        q, R = resample(Q, np.array([.24, .25, .16, .10, .065, .02]) * r.uniform(.8, 1.25), 14 if not l else 7); tube(m, q, R, 9 if not l else 6, np.zeros(len(q)), .12, 1.5, k)


def bodhi():
    pe.r = np.random.default_rng(5)
    blobs = [((x, y, z), (a, b, c)) for x, y, z, a, b, c in ((7.6, 3.7, .2, 1.5, .55, 1.3), (6.0, 3.7, .6, 1.4, .6, 1.4), (4.6, 3.6, -.1, 1.4, .6, 1.3), (7.0, 4.3, -.6, 1.3, .5, 1.2), (5.0, 4.9, -.8, 1.5, .6, 1.3), (3.6, 4.7, .2, 1.4, .7, 1.3), (2.0, 4.0, -.9, 1.3, .7, 1.2), (-.4, 5.1, -.1, 1.5, .7, 1.4), (1.5, 5.2, .5, 1.3, .6, 1.2), (-1.4, 4.0, .3, 1.3, .7, 1.2), (-3.6, 3.4, .5, 1.4, .7, 1.4), (-2.7, 4.1, -.5, 1.3, .6, 1.2), (4.6, 3.5, 2.6, 1.4, .55, 1.2), (3.0, 3.4, 2.2, 1.2, .6, 1.1), (1.9, 3.9, 3.4, 1.3, .6, 1.1), (-.8, 3.7, 2.7, 1.4, .7, 1.2), (2.8, 3.6, -2.6, 1.5, .7, 1.2), (.8, 4.3, -1.6, 1.2, .6, 1.1))]
    S4 = skeleton(bodhi_limbs, blobs, 210, 2.4, .56, .011); P, par, kids, rad = S4; K = 3.1; print("bodhi nodes", len(P))
    thin = np.array([i for i in range(len(P)) if rad[i] < .034 and P[i][1] > 2.2]); T = cKDTree(P[thin]); dens = np.array([len(q) for q in T.query_ball_point(P[thin], .8)], float); occ = np.clip(1.12 - dens / np.percentile(dens, 96) * .5, .5, 1.); mid = P[thin].mean(0) - [0, 1.6, 0]
    for l in range(3):
        global r; r = np.random.default_rng(3 + l); m, sway = wood(S4, l, (.015, .026, .06)[l], K, 52, .11, gnarled); b = Mesh(); n = (4300, 1650, 460)[l]; size = (1.28, 1.85, 3.3)[l]; pk = r.choice(len(thin), n)
        for j in pk:
            i = thin[j]; p = P[i] * K + r.normal(0, .16 * size, 3); o = unit(P[i] - mid); down = unit(np.array([0, -1, 0]) + r.normal(0, .42, 3) + o * [.35, .1, .35]); side = unit(np.cross(down, r.normal(size=3))); s = size * r.uniform(.72, 1.2); high = np.clip((P[i][1] - 2.6) / 2.6, 0, 1); hue = r.random(); tint = (np.array([1., .97, .80]) * (1 - hue) + np.array([1.02, 1.08, 1.]) * hue) * (.70 + .32 * occ[j]) * (.90 + .14 * high)
            card(b, p, down, side, s, s, (r.choice(4), 0), 1, lambda V: unit(V / K - mid) + np.array([0, .4, 0]) + r.normal(0, .12, 3), tint, .30 + .5 * sway[i], hue, occ[j])
        write(f"{OUT}/qingyun_bodhi_lod{l}.glb", "bodhi", [m.prim(material="bark"), b.prim(material="leaf")]); print("bodhi", l, len(np.concatenate(m.f)), len(np.concatenate(b.f)), flush=True)


def willow_limbs(chain, pos, at):
    t = chain([(0, -.25, 0), (.06, .5, .05), (-.08, 1.1, .0), (.05, 1.7, .08)])
    for k in range(8): a = k * TAU / 8 + .3 * np.sin(k * 5); q = at(1.0 + .7 * ((k * 5) % 8) / 8, t); d = np.array([np.cos(a), 0, np.sin(a)]); h = 3.0 + .6 * np.sin(k * 3.1); chain([pos[q], pos[q] + d * .5 + [0, .75, 0], d * 1.15 + [0, h, 0], d * 1.9 + [0, h + .15, 0], d * 2.45 + [0, h - .35, 0]], q)


def willow():
    pe.r = np.random.default_rng(15); S4 = skeleton(willow_limbs, [((np.cos(a) * 1.5, 3.2 + .35 * np.sin(a * 3), np.sin(a) * 1.5), (.9, .5, .9)) for a in np.arange(7) * TAU / 7] + [((0, 3.8, 0), (1.1, .5, 1.1))], 130, 2.4, .20, .010); P, par, kids, rad = S4; K = 1.9
    thin = np.array([i for i in range(len(P)) if rad[i] < .03 and P[i][1] > 2.2])
    for l in range(2):
        global r; r = np.random.default_rng(30 + l); m, sway = wood(S4, l, (.012, .024)[l], K, 50, .10); b = Mesh(); n = (520, 230)[l]
        for j in r.choice(len(thin), n):
            i = thin[j]; p = P[i] * K; o = np.array([P[i][0], 0, P[i][2]]); q = np.linalg.norm(o); o = unit(o + r.normal(0, .3, 3) * [1, 0, 1]); L = min(p[1] - r.uniform(.5, 1.6), r.uniform(1.6, 5.4) * (.6 + .3 * q)); a = r.random() * np.pi; side = np.array([np.cos(a), 0, np.sin(a)]); side = unit(side * .6 + np.cross([0, 1, 0], o) * .8); hue = r.random(); oc = np.clip(.45 + .28 * q, .45, 1)
            if L > 1: card(b, p + [0, .1, 0], np.array([0, -1., 0]), side, (.85, 1.5)[l] * r.uniform(.7, 1.2), L, (r.choice(2), 1), 2, unit(o * .9 + [0, .5, 0]), (np.array([.70, .92, .62]) * (1 - hue) + np.array([1., 1.05, .8]) * hue) * (.72 + .28 * oc), .35, hue, oc, (5, 3)[l], o * r.uniform(.15, .55))
        write(f"{OUT}/qingyun_willow_lod{l}.glb", "willow", [m.prim(material="bark"), b.prim(material="leaf")]); print("willow", l, len(np.concatenate(m.f)), len(np.concatenate(b.f)), flush=True)


def plants():
    """clumps of crossed cards: lily, azalea, broad leaves, tall grass, shrub"""
    global r; r = np.random.default_rng(77); out = []
    for name, cells, h, w, n, spread in (("lily", [(2, 1), (3, 1)], .85, .95, 7, .32), ("azalea", [(2, 2), (3, 2)], .8, .95, 16, .48), ("hosta", [(0, 3)], .75, 1.05, 6, .22), ("reed", [(1, 3)], .8, .8, 6, .20), ("shrub", [(3, 3)], .85, .95, 14, .42)):
        m = Mesh(); mound = name in ("azalea", "shrub")
        for i in range(n):
            a = i * 2.4 + r.normal(0, .3); q = np.sqrt((i + .5) / n) * spread; o = np.array([np.cos(a), 0, np.sin(a)]); side = unit(np.cross([0, 1, 0], unit(o + r.normal(0, .5, 3) * [1, 0, 1]))); up = unit(np.array([0, 1, 0]) + o * (.55 if mound else .30) * r.uniform(.4, 1.4)); s = r.uniform(.8, 1.15); base = o * q + ([0, (.36 - .5 * q * q) * r.uniform(.3, 1.), 0] if mound else [0, 0, 0]); hue = r.random(); oc = .6 + .4 * q / spread
            k = Mesh(); card(k, base + up * h * s * (.62 if mound else 1.), -up, side, w * s, h * s * (1. if mound else 1.03), cells[i % len(cells)], 1, unit(o * .7 + [0, .9, 0]), np.array([1, 1, 1.]) * (.80 + .25 * hue), .10, hue, oc); W_ = k.w[0]; W_[:, 0] = [.10, .10, 0, 0]; W_[:, 2] = [1, 1, .1, .1]; m.add(k.v[0], k.n[0], k.t[0], k.c[0], W_, np.array(k.f[0]))
        out.append(m.prim(material=name))
    m = Mesh(); n = 6                                                              # solid blade tuft for lawns
    for i in range(n):
        a = i * 2.4; o = np.array([np.cos(a), 0, np.sin(a)]); L = r.uniform(.20, .42); s = np.array([-o[2], 0, o[0]]); b = o * r.uniform(.01, .10); t = np.array([0, .5, 1]); P = b + np.outer(t, [0, L, 0]) + np.outer(t * t, o * L * r.uniform(.3, .8)); wd = .022 * np.array([1, .72, .06]); V = np.array([p + s * w * q for p, w in zip(P, wd) for q in (-1, 1)]); c = np.repeat(np.array([[.10, .16, .035], [.20, .32, .065], [.36, .46, .12]]), 2, 0) * r.uniform(.8, 1.2)
        m.add(V, np.tile(unit(o * .35 + [0, 1, 0]), (6, 1)), np.zeros((6, 2)), c, np.c_[np.repeat(t * t * .10, 2), np.full(6, i / n), np.repeat(t, 2), np.repeat([.6, .9, 1], 2)], [(0, 1, 3), (0, 3, 2), (2, 3, 5), (2, 5, 4)])
    out.append(m.prim(material="tuft")); write(f"{OUT}/qingyun_plants.glb", "plants", out)


a = atlas(); a.save(f"{TEX}/qingyun_diff.webp", quality=88, method=6, exact=True); print("atlas", flush=True)
plants(); willow(); bodhi()
