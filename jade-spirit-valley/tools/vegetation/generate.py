"""Foliage atlas, trees (2 LODs), plants and rocks.   usage: python generate.py <models_dir> <textures_dir>
COLOR_0: r = canopy occlusion, g = wind weight, b = per-card random"""
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt
from glb import write

OUT, TEX = sys.argv[1], sys.argv[2]
r = np.random.default_rng(5)
TAU = 2 * np.pi
v3 = lambda *a: np.array(a, float)
unit = lambda a: a / max(np.linalg.norm(a), 1e-9)
CELL, SSA = 512, 2
S = CELL * SSA
CELLS = {n: i for i, n in enumerate("needle needle2 broad maple palm fern bamboo bush grass tall flowerA flowerB rice wheat cabbage reed".split())}


# --- atlas -------------------------------------------------------------------------------------
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)
class Cell:
    def __init__(s): s.im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); s.d = ImageDraw.Draw(s.im)
    def leaf(s, x, y, a, L, w, c, tip=1., fold=.80):
        """two-tone blade: lit half, shaded half, bright midrib"""
        c = hexc(c) * r.normal(1, .10); d, n = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)]); o = np.array([x, y]); t = np.linspace(0, 1, 9); e = np.sin(np.pi * t ** (.72 * tip)) ** .8 * w / 2
        mid = o + np.outer(t * L, d); f = lambda k: tuple(int(v) for v in np.clip(k, 0, 255)) + (255,)
        for sg, g in ((1, 1.08), (-1, fold)): s.d.polygon([tuple(p) for p in np.r_[mid, (mid + sg * e[:, None] * n)[::-1]]], fill=f(c * g))
        s.d.line([tuple(p) for p in mid], fill=f(c * 1.28), width=int(np.clip(w * .06, 1, 7)))
    def line(s, p, c, w): s.d.line([tuple(q) for q in p], fill=tuple(int(v) for v in hexc(c)) + (255,), width=int(w), joint="curve")
    def blade(s, x, a, L, w, c, bend):
        n = 14; t = np.linspace(0, 1, n); ang = a + bend * t ** 1.6; p = np.cumsum(np.c_[np.sin(ang), -np.cos(ang)] * L / n, 0) + [x, S]; nn = np.c_[np.cos(ang), np.sin(ang)] * (w * (1 - t ** 1.8) / 2)[:, None]; c = hexc(c) * r.normal(1, .1)
        for i in range(n - 1):
            g = .52 + .62 * t[i]
            for k, (u, v) in enumerate(((-1, 0), (0, 1))): s.d.polygon([tuple(p[i] + nn[i] * u), tuple(p[i] + nn[i] * v), tuple(p[i + 1] + nn[i + 1] * v), tuple(p[i + 1] + nn[i + 1] * u)], fill=tuple(int(q) for q in np.clip(c * g * (1.06 if k else .86), 0, 255)) + (255,))
        return p[-1]
pick = lambda *c: c[r.integers(len(c))]
def twig(c, x, y, a, L, fn, n, col="#4a3626", w=9, bend=.35):
    P = []; b = r.normal(0, bend)
    for i in range(n): x += np.cos(a) * L / n; y += np.sin(a) * L / n; a += b / n; P.append((x, y, a))
    c.line([p[:2] for p in P], col, w); [fn(i / n, *p) for i, p in enumerate(P)]

def needle(dense):
    c = Cell()
    def spray(x, y, a, L, k):
        def f(t, x, y, a):
            for sg in (-1, 1):
                for _ in range(k * 2): c.leaf(x, y, a + sg * r.uniform(.35, .95), r.uniform(80, 130) * (1.1 - .4 * t), 4.6, pick("#4a6534", "#58753b", "#3f5a30", "#68844a", "#516d42", "#768c50"), 1, .72)
        twig(c, x, y, a, L, f, 24, "#4d3a28", 8)
    for a in np.linspace(-.85, .85, 7 if dense else 5): spray(S * .5, S * .98, -np.pi / 2 + a, S * r.uniform(.62, .8) * (1 - .25 * abs(a)), 3 if dense else 2)
    return c
def cluster(shape, cols, n, L, w, tw="#4a3626"):
    c = Cell()
    for k in range(9):
        a = -np.pi / 2 + (k - 4) * .36 + r.normal(0, .1)
        def f(t, x, y, a):
            for sg in (-1, 1):
                if t < .15: continue
                b = a + sg * r.uniform(.4, 1.2); l = L * r.uniform(.7, 1.15)
                if shape == "maple": [c.leaf(x + np.cos(b) * 14, y + np.sin(b) * 14, b + q, l * (1 - .33 * abs(q)), w * .8, pick(*cols), 1.1) for q in (-1., -.5, .5, 1., 0)]
                else: c.leaf(x, y, b, l, w, pick(*cols), 1, .78)
        twig(c, S * .5 + r.normal(0, 14), S * .95, a, S * r.uniform(.55, .82) * (1 - .10 * abs(k - 4)), f, n, tw, 7)
    return c
def palm():
    c = Cell(); n = 78
    for i in range(n):
        t = i / n; y = S * (.99 - .97 * t); L = S * .47 * np.sin(np.pi * (.10 + .86 * t)) ** .6
        for sg in (-1, 1): c.leaf(S / 2, y, -np.pi / 2 + sg * (1.25 - .75 * t), L * r.uniform(.88, 1), 24, pick("#5d7a34", "#6b8a3c", "#4f6b2e", "#7b9147"), .8, .74)
    c.line([(S / 2, S), (S / 2, S * .03)], "#8c8a4a", 13); return c
def fern():
    c = Cell()
    for i in range(34):
        t = i / 34; y = S * (.98 - .95 * t); L = S * .40 * (1 - t) ** .8 * min(1, .5 + t * 4) + 14
        for sg in (-1, 1):
            a = -np.pi / 2 + sg * 1.15; m = max(3, int(L / 26))
            for k in range(m): q = k / m * L; [c.leaf(S / 2 + np.cos(a) * q, y + np.sin(a) * q, a + z * .9, 38 * (1 - .6 * k / m), 17, pick("#4f7030", "#5e8038", "#44642c"), 1) for z in (-1, 1)]
    c.line([(S / 2, S), (S / 2, S * .04)], "#6d6a38", 9); return c
def tuft(n, cols, w, L, spread, bend=.8):
    c = Cell()
    for _ in range(n): c.blade(S * .5 + r.normal(0, S * spread), r.normal(0, .22), r.uniform(*L) * S, r.uniform(*w), pick(*cols), r.normal(0, bend))
    return c
def flowers(cols, core):
    c = tuft(30, ["#5f7b36", "#6f8a42", "#54702f"], (9, 15), (.3, .6), .14)
    for _ in range(9):
        x, y = c.blade(S * .5 + r.normal(0, S * .12), r.normal(0, .3), r.uniform(.5, .88) * S, 9, "#66803c", r.normal(0, .4)); q = r.uniform(26, 44); col = pick(*cols); sq = r.uniform(.45, .9)
        for k in range(9): a = k * TAU / 9 + r.normal(0, .1); c.leaf(x, y, np.arctan2(np.sin(a) * sq, np.cos(a)), q * 1.5 * (np.cos(a) ** 2 + (sq * np.sin(a)) ** 2) ** .5, q * .62, col, .75, .88)
        c.d.ellipse([x - q * .34, y - q * .34 * sq, x + q * .34, y + q * .34 * sq], fill=tuple(int(v) for v in hexc(core)) + (255,))
    return c
def grain(cols, ear, n, up):
    c = tuft(30, cols, (10, 18), (.55, .85), .12, .7)
    for _ in range(n):
        a = r.normal(0, .14); L = r.uniform(.66, .8) * S; b = r.normal(0, .3) if up else r.choice([-1, 1]) * r.uniform(.8, 1.5); x, y = c.blade(S * .5 + r.normal(0, S * .11), a, L, 7, cols[0], b); d = -np.pi / 2 + a + b
        for k in range(13): x += np.cos(d) * 11; y += np.sin(d) * 11; d += .0 if up else np.sign(b) * .07; [c.leaf(x, y, d + z * .55, 30, 11, pick(*ear), 1) for z in (-1, 1)]; up and [c.line([(x, y), (x + np.cos(d + z * .25) * 62, y + np.sin(d + z * .25) * 62)], ear[0], 2) for z in (-1, 1)]
    return c
def seeded():
    c = tuft(95, ["#6f833c", "#7f8d48", "#8f9550"], (5, 9), (.3, .72), .14, .6)
    for _ in range(17):
        a = r.normal(0, .13); b = r.normal(0, .5); x, y = c.blade(S * .5 + r.normal(0, S * .12), a, r.uniform(.62, .84) * S, 5, "#9a9a58", b); d = -np.pi / 2 + a + b
        for k in range(16): x += np.cos(d) * 8; y += np.sin(d) * 8; [c.leaf(x, y, d + z * r.uniform(.3, .6), 24 * (1.1 - k / 18), 6, pick("#b8a86a", "#a8985c", "#c6b87c"), 1) for z in (-1, 1)]
    return c
def cabbage():
    c = Cell()
    for ring, k in ((1., 11), (.74, 9), (.5, 8), (.3, 6)):
        for i in range(k): a = i * TAU / k + ring * 5; c.leaf(S / 2, S / 2, a, S * .49 * ring, S * .30 * ring, pick("#7f9d5c", "#8fae6a", "#6e8d50", "#a3bd80"), .62, .88)
    return c
def atlas():
    G = ["#6a7f3a", "#7a8c44", "#5a7033", "#8a9650", "#97995a"]
    C = [needle(True), needle(False), cluster("leaf", ["#5b7233", "#6a823c", "#4c632c", "#7a8f48", "#86964c"], 13, 88, 46), cluster("maple", ["#8f4526", "#a4592c", "#ad7038", "#7f3d26", "#b08a45", "#94803f"], 8, 82, 24), palm(), fern(), cluster("leaf", ["#6d8a3f", "#7f9a4a", "#5d7a36", "#93a65a"], 10, 150, 22, "#7a8648"), cluster("leaf", ["#4b6530", "#587339", "#3f582a", "#6b8244"], 17, 60, 34),
         tuft(170, G, (5, 9), (.42, .97), .20, .9), tuft(120, G + ["#a59a5c"], (5, 9), (.5, .98), .15, .55), flowers(["#f1ede0", "#f3d777", "#efe6c8"], "#d8a02c"), flowers(["#8f78c4", "#c784b0", "#7d8fd6"], "#e8d080"), grain(["#7e9a45", "#8ea552", "#6c8a3c"], ["#c2b060", "#b5a052"], 7, False), grain(["#c0a458", "#b0924a", "#cdb46c"], ["#d9bd74", "#c9a85a", "#e2cb8a"], 11, True), cabbage(), seeded()]
    A = np.zeros((4 * CELL, 4 * CELL, 4), np.uint8)
    for i, c in enumerate(C):
        a = np.asarray(c.im.resize((CELL, CELL), Image.LANCZOS)).astype(float); m = a[..., 3] > 150; idx = distance_transform_edt(~m, return_distances=False, return_indices=True); rgb = a[..., :3][idx[0], idx[1]]
        A[i // 4 * CELL:(i // 4 + 1) * CELL, i % 4 * CELL:(i % 4 + 1) * CELL] = np.dstack([rgb, a[..., 3]]).astype(np.uint8)
    Image.fromarray(A[..., :3]).save(f"{TEX}/foliage_diff.webp", quality=90); Image.fromarray(A[..., 3]).save(f"{TEX}/foliage_alpha.webp", quality=90)


# --- meshes ------------------------------------------------------------------------------------
class Mesh:
    def __init__(s): s.p = {}
    def add(s, mat, pos, nor, uv, col, idx):
        d = s.p.setdefault(mat, dict(position=[], normal=[], uv=[], color=[], index=[], n=0)); d["index"].append(np.asarray(idx) + d["n"]); d["n"] += len(pos)
        for k, a in zip(("position", "normal", "uv", "color"), (pos, nor, uv, col)): d[k].append(np.asarray(a, float))
    def save(s, name):
        write(f"{OUT}/{name}.glb", {m: {k: np.concatenate(v) for k, v in d.items() if k != "n"} for m, d in s.p.items()}); return sum(sum(len(i) for i in d["index"]) for d in s.p.values())
    def tube(s, P, R, n, sway=0., flare=0.):
        P, R = np.asarray(P, float), np.asarray(R, float); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); a = np.linspace(0, TAU, n + 1); u = unit(np.cross(T[0], v3(.3, .1, 1))); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; pos, nor, uv, col = [], [], [], []; rep = max(1, round(R[0] * TAU / 1.1))
        for i in range(len(P)):
            u = unit(u - T[i] * (u @ T[i])); w = np.cross(T[i], u); q = np.outer(np.cos(a), u) + np.outer(np.sin(a), w); f = 1 + (flare * (np.abs(np.sin(a * 2.5 + .4)) ** .7) if i == 0 else 0); pos.append(P[i] + q * R[i] * np.reshape(f, (-1, 1))); nor.append(q); uv.append(np.c_[a / TAU * rep, np.full(n + 1, L[i] / 1.6)]); col.append(np.c_[np.full(n + 1, .55 + .45 * (i / len(P)) if flare else .8), np.full(n + 1, sway * (L[i] / L[-1]) ** 1.5), np.zeros(n + 1)])
        I = [[(i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1), (i * (n + 1) + j, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j)] for i in range(len(P) - 1) for j in range(n)]; s.add("bark", np.concatenate(pos), np.concatenate(nor), np.concatenate(uv), np.concatenate(col), np.reshape(I, (-1, 3)))
    def card(s, cell, base, up, side, h, w, normal, occ, sway, bend=0., seg=1):
        """quad growing from `base` along `up`; optional droop"""
        i = CELLS[cell]; u0, v0 = i % 4 / 4, i // 4 / 4; e = .002; N = np.asarray(normal, float); pos, nor, uv, col = [], [], [], []; p = np.asarray(base, float).copy(); d = unit(up); side = unit(side); rnd = r.random()
        for k in range(seg + 1):
            t = k / seg
            for sg in (-1, 1): pos.append(p + side * sg * w / 2); nor.append(unit(N + side * sg * .35)); uv.append((u0 + e + (.25 - 2 * e) * (sg + 1) / 2, v0 + e + (.25 - 2 * e) * (1 - t))); col.append((occ * (.72 + .28 * t), sway * (.5 + .5 * t), rnd))
            if k < seg: p += d * h / seg; d = unit(d - v3(0, bend / seg, 0))
        s.add("leaf", pos, nor, uv, col, [t for k in range(seg) for t in ((2 * k, 2 * k + 1, 2 * k + 3), (2 * k, 2 * k + 3, 2 * k + 2))])

def path(p, n=7):
    from scipy.interpolate import CubicSpline
    p = np.asarray(p, float); return CubicSpline(np.arange(len(p)), p)(np.linspace(0, len(p) - 1, n))
sph = lambda: unit(r.normal(size=3))

def sansui_pine(name, H, lean, lod, seed):
    """Huangshan pine: twisted trunk, near-horizontal limbs carrying flat needle pads"""
    global r; r = np.random.default_rng(seed); m = Mesh(); P = path([(0, -.6, 0), (lean * .10, H * .22, .25), (lean * .55, H * .5, -.2), (lean * .7, H * .76, .25), (lean * 1.1, H, 0)], 11 if not lod else 5); m.tube(P, np.linspace(.40, .10, len(P)) * H / 9, 12 if not lod else 5, .15, .5); C = path(P, 60); pads = []
    n = 11
    for i in range(n):
        t = .42 + .56 * i / (n - 1); b = C[int(t * 59)]; a = i * 2.4 + r.normal(0, .3) + (0 if lean > 0 else np.pi); L = H * (.62 - .50 * (t - .42)) * r.uniform(.7, 1.1) * (1.15 if np.cos(a) * lean > 0 else .75); d = v3(np.cos(a), 0, np.sin(a)); q = v3(-d[2], 0, d[0]) * r.normal(0, .22)
        Q = path([b, b + d * L * .35 + q * L * .3 + v3(0, L * .02, 0), b + d * L * .7 + q * L * .2 - v3(0, L * .06, 0), b + d * L + v3(0, L * .06, 0)], 7 if not lod else 3); m.tube(Q, np.linspace(.13, .035, len(Q)) * H / 9, 6 if not lod else 3, .4); D = path(Q, 20)
        for k in ((.42, .7, 1.) if not lod else (.6, 1.)): pads.append((D[int(k * 19)] + v3(r.normal(0, .3), .1, r.normal(0, .3)), H * (.115 + .055 * r.random()) * (1.25 if k == 1 else .95)))
    pads.append((C[-1], H * .17))
    for c, R in pads:
        for k in range(20 if not lod else 5):
            a = r.random() * TAU; q = np.sqrt(r.random()) * (R * .75); o = v3(np.cos(a), 0, np.sin(a)); s = (1.05 if not lod else 2.1) * R * r.uniform(.75, 1.05); up = unit(o + v3(0, r.uniform(-.02, .55), 0)); side = np.cross(up, unit(v3(r.normal(0, .35), 1, r.normal(0, .35)))); h = r.uniform(-.10, .16) * R
            m.card("needle" if k % 3 else "needle2", c + o * (q - s * .35) + v3(0, h + .10 * R * (1 - q / R), 0), up, side, s, s, v3(o[0] * .45, 1, o[2] * .45), .55 + .45 * np.clip((h / R + .12) * 3.4, 0, 1), .8)
    return m.save(name)

def conifer(name, H, lod, seed):
    global r; r = np.random.default_rng(seed); m = Mesh(); P = path([(0, -.6, 0), (.08, H * .4, .05), (-.05, H * .75, 0), (0, H, 0)], 8 if not lod else 3); m.tube(P, np.linspace(.30, .03, len(P)) * H / 15, 9 if not lod else 4, .2, .35); n = 74 if not lod else 32
    for i in range(n):
        t = (i / n) ** .92; y = H * (.13 + .85 * t); a = i * 2.4 + r.normal(0, .25); L = H * (.235 * (1 - t) ** .82 + .035) * r.uniform(.8, 1.12); d = v3(np.cos(a), 0, np.sin(a)); up = unit(d + v3(0, .22 - .50 * (1 - t), 0)); side = v3(-d[2], 0, d[0])
        for z in (0, 1): m.card("needle", d * .05 + v3(0, y - z * .14 * L, 0), unit(up + v3(0, -.35 * z, 0)), unit(side + v3(0, r.normal(0, .30) + z * .5, 0)), L * (1.05 if not lod else 1.15), L * (.82 if not lod else 1.15), v3(d[0], .75, d[2]), .42 + .5 * t, .7, .35, 2 if not lod else 1)
    m.card("needle2", v3(0, H * .93, 0), v3(0, 1, 0), v3(1, 0, 0), H * .10, H * .06, v3(0, 1, .3), 1, 1); return m.save(name)

def broadleaf(name, H, spread, cell, lod, seed, k=1.):
    global r; r = np.random.default_rng(seed); m = Mesh(); tips = []; top = v3(r.normal(0, .3), H * .42, r.normal(0, .3)); P = path([(0, -.6, 0), (.12, H * .2, -.08), top], 7 if not lod else 3); m.tube(P, np.linspace(.36, .24, len(P)) * H / 10, 11 if not lod else 5, .05, .55)
    def grow(b, d, L, R, lev):
        e = b + d * L; mid = b + d * L * .5 + r.normal(0, .06, 3) * L; Q = path([b, mid, e + v3(0, .06 * L, 0)], 5 if lev < 2 else 3); (not lod or lev < 1) and m.tube(Q, np.linspace(R, R * .55, len(Q)), 7 - 2 * lev if not lod else 3, .3 + .2 * lev)
        if lev == 2: tips.append(e); return
        for i in range(3 if lev else 4): a = i * TAU / (3 if lev else 4) + r.random(); u = unit(np.cross(d, v3(.1, .2, 1))); w = np.cross(d, u); grow(e if i else b + d * L * .75, unit(d * .75 + (u * np.cos(a) + w * np.sin(a)) * .8 * spread + v3(0, .16, 0)), L * .68, R * .5, lev + 1)
    for i in range(4): a = i * TAU / 4 + r.random(); grow(top - v3(0, H * .03 * i, 0), unit(v3(np.cos(a) * .75 * spread, .8, np.sin(a) * .75 * spread)), H * .25, .16 * H / 10, 0)
    T = np.array(tips); c = T.mean(0) - v3(0, H * .06, 0); rad = np.abs(T - c).max(0) + .5; sel = T if not lod else T[r.permutation(len(T))[:54]]
    for t in sel:
        for _ in range(4 if not lod else 1):
            q = t + r.normal(0, .045 * H, 3); o = (q - c) / rad; s = H * (.135 if not lod else .30) * r.uniform(.8, 1.15) * k; up = unit(o + r.normal(0, .55, 3) + v3(0, .25, 0)); side = np.cross(up, sph()); m.card(cell, q - up * s * .45, up, side, s, s, unit(o * v3(1, .8, 1) + v3(0, .55, 0)), np.clip(.30 + .62 * np.linalg.norm(o) + .18 * o[1], .25, 1), .9)
    return m.save(name)

def palmtree(name, H, lod, seed):
    global r; r = np.random.default_rng(seed); m = Mesh(); P = path([(0, -.6, 0), (H * .10, H * .3, 0), (H * .24, H * .68, 0), (H * .33, H, 0)], 11 if not lod else 5); R = np.linspace(.21, .13, len(P)); R[0] = .32; m.tube(P, R, 10 if not lod else 5, .3); c = P[-1]; n = 19 if not lod else 9
    for i in range(n): a = i * 2.4; e = r.uniform(-.15, 1.1) * (1 - .4 * (i > n * .7)); d = v3(np.cos(a), e, np.sin(a)); m.card("palm", c, d, np.cross(unit(d), v3(0, 1, 0)) + v3(0, r.normal(0, .2), 0), H * .43, H * .17 * (1 if not lod else 1.3), v3(d[0] * .4, 1, d[2] * .4), .7 + .3 * (e > .2), .8, 1.7 - .5 * e, 6 if not lod else 2)
    if not lod:
        for i in range(5): a = i * TAU / 5; q = c + v3(np.cos(a) * .2, -.25, np.sin(a) * .2); m.tube([q - v3(0, .15, 0), q - v3(0, .05, 0), q + v3(0, .07, 0), q + v3(0, .15, 0)], [.02, .14, .13, .02], 7)
    return m.save(name)

def bamboo(name, H, lod, seed):
    global r; r = np.random.default_rng(seed); m = Mesh()
    for i in range(11 if not lod else 7):
        a = r.random() * TAU; q = np.sqrt(r.random()) * 1.1; b = v3(np.cos(a) * q, -.3, np.sin(a) * q); h = H * r.uniform(.72, 1.05); d = v3(np.cos(a), 0, np.sin(a)) * h * r.uniform(.08, .22); P = path([b, b + d * .15 + v3(0, h * .5, 0), b + d + v3(0, h, 0)], 7 if not lod else 3); m.tube(P, np.linspace(.055, .02, len(P)), 6 if not lod else 3, .5); C = path(P, 30)
        for k in range(10 if not lod else 4): t = r.uniform(.42, 1); o = sph(); o[1] = abs(o[1]) * .2 + .1; s = H * (.13 if not lod else .24) * r.uniform(.8, 1.2); m.card("bamboo", C[int(t * 29)], unit(o), np.cross(o, sph()), s, s, v3(o[0] * .6, .8, o[2] * .6), .5 + .5 * t, 1, .6, 2 if not lod else 1)
    return m.save(name)

def bush(name, cell, R, n, seed):
    global r; r = np.random.default_rng(seed); m = Mesh()
    for i in range(n): o = sph(); o[1] = abs(o[1]) * .8 + .05; q = o * v3(R, R * .75, R) * r.uniform(.45, .85); s = R * r.uniform(.65, .95); up = unit(o + r.normal(0, .35, 3) + v3(0, .3, 0)); m.card(cell, q - up * s * .4 + v3(0, .1, 0), up, np.cross(up, sph()), s, s, unit(o + v3(0, .5, 0)), .45 + .55 * o[1], .6)
    return m.save(name)
def fernplant(name, seed):
    global r; r = np.random.default_rng(seed); m = Mesh()
    for i in range(10): a = i * 2.4; d = v3(np.cos(a), r.uniform(.7, 1.3), np.sin(a)); m.card("fern", v3(0, 0, 0), d, v3(-d[2], 0, d[0]), r.uniform(.7, 1.0), .42, v3(d[0] * .3, 1, d[2] * .3), .8, .5, 1.5, 4)
    return m.save(name)

def rock(name, seed, sx, sy, sz, detail, rough=1.):
    """faceted boulder: icosphere cut by random planes, then displaced"""
    import bpy  # noqa: F401  registers bmesh
    import bmesh
    b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=detail, radius=1); V = np.array([v.co[:] for v in b.verts]); F = np.array([[v.index for v in f.verts] for f in b.faces]); b.free(); q = np.random.default_rng(seed); N = V.copy(); R = np.full(len(V), 9.)
    for _ in range(22): n = q.normal(size=3); n /= np.linalg.norm(n); R = np.minimum(R, q.uniform(.72, 1.05) / np.maximum(N @ n, .12))
    for f, a in ((2.3, .10), (5.1, .05), (11, .022), (23, .010)): K = q.normal(size=(7, 3)) * f; ph = q.random(7) * TAU; R += rough * a * (np.abs(np.sin(N @ K.T + ph)).mean(1) - .6) * 2
    P = N * R[:, None] * [sx, sy, sz]; n = np.zeros_like(P); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); [np.add.at(n, F[:, k], fn) for k in range(3)]; m = Mesh(); m.add("rock", P, n, P[:, [0, 2]] * .3, np.c_[np.full(len(P), 1.), np.zeros((len(P), 2))], F); return m.save(name)


atlas()
if "--atlas" in sys.argv: sys.exit()
for l in (0, 1):
    s = f"_lod{l}"
    print(l, dict(pine_a=sansui_pine("pine_a" + s, 9.5, 2.4, l, 3), pine_b=sansui_pine("pine_b" + s, 7., -2.6, l, 8), conifer=conifer("conifer" + s, 17., l, 4), broad=broadleaf("broad" + s, 11., 1., "broad", l, 6), maple=broadleaf("maple" + s, 8., 1.15, "maple", l, 9), palm=palmtree("palm" + s, 9., l, 2), bamboo=bamboo("bamboo" + s, 9., l, 7)))
print(bush("bush", "bush", .9, 30, 1), fernplant("fern", 2), [rock(f"rock_{c}", i, *d) for i, (c, d) in enumerate(dict(a=(1.2, .9, 1., 4), b=(1., 1.3, .9, 4), c=(1.5, .6, 1.1, 4)).items())], [rock(f"rock_{c}_low", i, *d) for i, (c, d) in enumerate(dict(a=(1.2, .9, 1., 3), b=(1., 1.3, .9, 3), c=(1.5, .6, 1.1, 3)).items())])
