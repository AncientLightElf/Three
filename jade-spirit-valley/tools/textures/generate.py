"""Seamless PBR sets, built by splatting real shapes (blades, leaves, pebbles, planks) into a height buffer.
usage: python generate.py <outdir> [names…]  ->  {name}_{diff,nor,arm}.webp   (arm: r = AO, g = roughness, b = height)"""
import sys
from concurrent.futures import ProcessPoolExecutor
import numba as nb
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

OUT, N = sys.argv[1], 1024
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
lin = lambda h: (np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.) ** 2.2
V, U = np.meshgrid(np.arange(N) / N, np.arange(N) / N, indexing="ij")
blur = lambda a, s: gaussian_filter(a, s, mode="wrap")


def noise(beta, lo, hi, seed, ax=1., ay=1.):
    """tileable power-law noise, band-limited to lo..hi cycles per tile, unit range ~0..1"""
    r = np.random.default_rng(seed); f = np.fft.fft2(r.standard_normal((N, N))); k = np.fft.fftfreq(N) * N
    q = np.hypot(k[None, :] * ax, k[:, None] * ay); w = np.where((q >= lo) & (q <= hi), np.maximum(q, 1) ** -beta, 0)
    a = np.fft.ifft2(f * w).real; return np.clip(a / a.std() * .2 + .5, 0, 1)


def cells(n, seed, jitter=1.):
    r = np.random.default_rng(seed); g = int(np.sqrt(n)); p = (np.stack(np.meshgrid(np.arange(g), np.arange(g)), -1).reshape(-1, 2) + .5 + jitter * (r.random((g * g, 2)) - .5)) / g % 1
    d, i = cKDTree(p, boxsize=1).query(np.stack([U, V], -1).reshape(-1, 2), k=2); return d.reshape(N, N, 2) * g, i[:, 0].reshape(N, N), r


@nb.njit(cache=False)
def blades(H, C, P, K, curl):
    n = H.shape[0]
    for q in range(P.shape[0]):
        x, y, a, L, w, h0, h1, sh = P[q]; c = K[q]; s = 0.
        while s < L:
            t = s / L; a2 = a + curl[q] * t; x += np.cos(a2) * .7; y += np.sin(a2) * .7; s += .7
            ww = w * (1 - t) ** .7 * min(1., .45 + t * 4); z = h0 + (h1 - h0) * np.sin(t * 2.2) / .9; m = int(ww + 1.5)
            for k in range(-m, m + 1):
                if abs(k) > ww + .5: continue
                px = int(np.floor(x - np.sin(a2) * k)) % n; py = int(np.floor(y + np.cos(a2) * k)) % n; e = k / (ww + .6); zz = z + sh * (1 - abs(e)) * .06
                if zz > H[py, px]:
                    H[py, px] = zz; g = (.62 + .5 * t) * (1.1 - .22 * abs(e)) * (.93 + .14 * (k > 0))
                    for j in range(3): C[py, px, j] = c[j] * g


@nb.njit(cache=False)
def leaves(H, C, P, K, lobes):
    n = H.shape[0]
    for q in range(P.shape[0]):
        x, y, a, L, w, h0, tilt, f = P[q]; m = int(L + 2); ca, sa = np.cos(a), np.sin(a)
        for j in range(-m, m + 1):
            for i in range(-m, m + 1):
                u = (i * ca + j * sa) / L; v = (-i * sa + j * ca) / w
                if abs(u) >= 1: continue
                e = (1 - u * u) ** .8 * (1 - .25 * u) * (1 + lobes[q] * .35 * np.sin(u * 13)); d = abs(v) / max(e, 1e-3)
                if d > 1: continue
                z = h0 + tilt * u + .10 * f * v * v - .03 * (abs(v) < .06); px, py = int(x + i) % n, int(y + j) % n
                if z > H[py, px]:
                    H[py, px] = z; g = (1.06 - .28 * d) * (1.18 if abs(v) < .07 else 1.) * (1 - .12 * (np.sin(u * 26 + abs(v) * 9) > .8))
                    for k in range(3): C[py, px, k] = K[q, k] * g


@nb.njit(cache=False)
def pebbles(H, C, P, K, NZ):
    n = H.shape[0]
    for q in range(P.shape[0]):
        x, y, a, rx, ry, h0, hh, p = P[q]; m = int(max(rx, ry) + 2); ca, sa = np.cos(a), np.sin(a)
        for j in range(-m, m + 1):
            for i in range(-m, m + 1):
                px, py = int(x + i) % n, int(y + j) % n; nz = NZ[(py + q * 37) % n, (px + q * 91) % n]
                u = (i * ca + j * sa) / rx; v = (-i * sa + j * ca) / ry; d = (abs(u) ** p + abs(v) ** p) ** (1 / p) + (nz - .5) * .35
                if d > 1: continue
                z = h0 + hh * (1 - d ** 2.6) ** .6 + (nz - .5) * hh * .25
                if z > H[py, px]:
                    H[py, px] = z; g = .72 + .56 * nz
                    for k in range(3): C[py, px, k] = K[q, k] * g


def pick(r, n, cols, var=.12):
    c = np.array([lin(x) for x in cols])[r.integers(0, len(cols), n)]; return c * (1 + var * r.standard_normal((n, 1))).clip(.4, 1.7) * (1 + .05 * r.standard_normal((n, 3)))


def save(name, col, h, rough, depth, ao_r=9, ao_k=1.5):
    h = np.asarray(h, float); n = N
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * depth; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * depth
    nn = np.dstack([-gx, gy, np.ones_like(h)]); nn /= np.linalg.norm(nn, axis=2, keepdims=True)
    ao = np.clip(1 - ao_k * (np.maximum(0, blur(h, ao_r) - h) + .6 * np.maximum(0, blur(h, 2.5) - h)), .12, 1)
    lo, hi = np.percentile(h, [1, 99]); hn = np.clip((h - lo) / (hi - lo + 1e-6), 0, 1)
    img = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8))
    img(np.clip(col, 0, 1) ** (1 / 2.2)).save(f"{OUT}/{name}_diff.webp", quality=88)
    img(nn * .5 + .5).save(f"{OUT}/{name}_nor.webp", quality=90); img(np.dstack([ao, np.broadcast_to(rough, h.shape), hn])).save(f"{OUT}/{name}_arm.webp", quality=88)


def grass():
    r = np.random.default_rng(1); base = noise(1.4, 2, 200, 2); H = base * .15; C = np.outer(base.ravel(), lin("#3a3320")).reshape(N, N, 3) * 1.2
    n = 46000; big = noise(1.6, 1, 8, 5); x, y = r.random((2, n)) * N; g = big[y.astype(int), x.astype(int)]
    P = np.c_[x, y, r.random(n) * 6.283, r.uniform(18, 58, n), r.uniform(1.0, 2.5, n), r.uniform(.0, .3, n) + .2 * g, r.uniform(.35, .95, n), np.ones(n)]
    K = pick(r, n, ["#56682f", "#667538", "#4a5c2b", "#747f45", "#7f8450", "#51653a", "#949062"]); K[::23] = pick(r, len(K[::23]), ["#a8975c", "#8f7c48"]); blades(H, C, P[np.argsort(P[:, 6])], K, r.normal(0, .8, n))
    save("grass", C * (.72 + .5 * H[..., None]), H, .86, 5, 12, 1.3)


def forest():
    r = np.random.default_rng(3); b = noise(1.5, 2, 300, 4); H = b * .3; C = np.outer((.5 + b).ravel(), lin("#3a2b1c")).reshape(N, N, 3)
    m = ss(.45, .62, noise(1.5, 2, 24, 6)); n = 26000; x, y = r.random((2, n)) * N; k = m[y.astype(int), x.astype(int)] > r.random(n)  # moss
    P = np.c_[x, y, r.random(n) * 6.283, r.uniform(4, 13, n), r.uniform(.8, 1.7, n), r.uniform(.15, .4, n), r.uniform(.35, .6, n), np.ones(n)][k]; blades(H, C, P, pick(r, len(P), ["#5a6f22", "#48601f", "#6f7f30"]), r.normal(0, .8, len(P)))
    n = 14000; P = np.c_[r.random((n, 2)) * N, r.random(n) * 6.283, r.uniform(14, 40, n), r.uniform(.5, 1., n), r.uniform(.1, .5, n), r.uniform(.3, .6, n), np.ones(n)]; blades(H, C, P, pick(r, n, ["#7d5a34", "#94703f", "#5f4427"]), r.normal(0, .3, n))
    n = 1300; L = r.uniform(11, 26, n); P = np.c_[r.random((n, 2)) * N, r.random(n) * 6.283, L, L * r.uniform(.35, .55, n), r.uniform(.35, .8, n), r.normal(0, .09, n), r.random(n)]; leaves(H, C, P, pick(r, n, ["#7a5a30", "#94713c", "#5d4122", "#8a5a2a", "#6e6a34", "#a08548"], .2), (r.random(n) > .6) * 1.)
    save("forest", C * (.75 + .4 * H[..., None]), H, .9, 6, 10, 1.5)


def rock():
    w = noise(2., 1, 30, 11); e = noise(1.7, 1, 400, 12); sh = np.abs(noise(1.8, 1, 120, 13) - .5) * 2; H = .7 * w + .55 * e + .45 * (1 - sh) ** 3
    for n, s, k in ((30, 14, .5), (170, 15, .30), (1100, 16, .14)):
        d, i, r = cells(n, s); dx = ((U + .16 * (w - .5) + .05 * (e - .5)) * N).astype(int) % N; dy = ((V + .13 * (sh - .5) * .5 + .05 * (e - .5)) * .5 * N * 2).astype(int) % N; d, i = d[dy, dx], i[dy, dx]
        tilt = r.normal(0, 1, (i.max() + 1, 2)); H += k * (.30 * r.random(i.max() + 1)[i] + .35 * ((U * tilt[i, 0] + V * tilt[i, 1]) * np.sqrt(n) % 1 - .5) * .9); H -= k * .13 * ss(.05, .0, d[..., 1] - d[..., 0])
    st = noise(1.3, 3, 90, 17, ax=6); H += .16 * st; g = noise(.4, 60, 512, 18); H += .035 * g
    c = lin("#8b8778") * (1 - w[..., None]) + lin("#6f7068") * w[..., None]; o = ss(.55, .75, noise(1.6, 2, 60, 19))[..., None]; c = c * (1 - .4 * o) + lin("#9a8260") * .4 * o
    l = (ss(.60, .68, noise(1.1, 6, 120, 20)) * ss(.4, .6, w))[..., None]; c = c * (1 - .45 * l) + lin("#a9ab93") * .45 * l; hh = blur(H, 1); cav = np.clip((hh - blur(hh, 14)) * 3.4, -.55, .4)
    save("rock", c * (.92 + cav[..., None] + .22 * (g[..., None] - .5)) , H, .84 - .1 * l[..., 0], 16, 12, 2.6)


def stones(name, sizes, cols, base, seed, depth, rough=.75, hh=1.):
    r = np.random.default_rng(seed); b = noise(1.2, 2, 400, seed + 1); H = .12 * b; C = np.outer((.45 + b).ravel(), lin(base)).reshape(N, N, 3); NZ = noise(1.3, 3, 120, seed + 2)
    for n, a, z in sizes:
        R = r.uniform(.55, 1, n) ** 1.4 * a; P = np.c_[r.random((n, 2)) * N, r.random(n) * 6.283, R, R * r.uniform(.62, .95, n), r.uniform(-.05, .12, n), R / a * z * hh, r.uniform(2, 2.8, n)]; pebbles(H, C, P, pick(r, n, cols, .16), NZ)
    H += .02 * noise(.5, 40, 512, seed + 3); save(name, C * (.8 + .35 * (blur(H, 1) - blur(H, 9)))[..., None], H, rough, depth, 8, 1.8)


def gravel(): stones("gravel", [(26000, 5, .12), (5200, 12, .25), (900, 26, .5), (90, 52, .8)], ["#8d8a80", "#77766e", "#9a9384", "#686a68", "#a59c88", "#5d6262"], "#5b564a", 30, 9)
def path(): stones("path", [(15000, 3.2, .05), (1500, 8, .12), (130, 17, .2)], ["#9b8a6c", "#87775b", "#a89878", "#7d745f"], "#a58c66", 40, 8, .9, .8)
def soil():
    stones("soil", [(16000, 7, .2), (3800, 15, .35), (600, 28, .5)], ["#5a4029", "#4c3521", "#664a30", "#553c28"], "#46311e", 50, 7, .92)
def sand():
    g = noise(.15, 90, 512, 61); w = noise(1.8, 1, 20, 62); ph = V * 2 * np.pi * 15 + 5.5 * (w - .5) * 2 + 1.2 * noise(1.5, 3, 40, 63); s = (np.sin(ph) * .5 + .5) ** 1.5; H = .30 * w + .15 * s + .05 * g + .05 * noise(1., 10, 90, 64)
    c = lin("#d2b98c") * (.78 + .16 * s + .30 * (g - .5) + .22 * (w - .5))[..., None]; k = (noise(.1, 200, 512, 65) > .94)[..., None]; save("sand", np.where(k, c * .55, c), H, .88, 7, 10, 1.)
def cobble():
    d, i, r = cells(121, 70, .55); e = d[..., 1] - d[..., 0] + .10 * (noise(1.4, 4, 90, 71) - .5); m = ss(.05, .26, e); g = noise(1.1, 4, 400, 72); H = m * (.7 + .25 * r.random(i.max() + 1)[i]) + .10 * g + .1 * ss(.2, .7, e)
    K = pick(r, i.max() + 1, ["#8a8579", "#76736b", "#978f7e", "#6b6b66", "#857a68"], .14)[i]; c = K * (.75 + .5 * g)[..., None] * m[..., None] + lin("#4d4632") * (1 - m)[..., None] * (.6 + .7 * g)[..., None]; save("cobble", c, H, .82 - .15 * m, 9, 10, 1.6)


def planks(name, a, b, seed, rows=5):
    r = np.random.default_rng(seed); k = (V * rows).astype(int); f = V * rows - k; off = r.random(rows)[k]; u = (U + off) % 1; seg = (u * 1.0001 * 1).astype(int); t = r.random(rows)[k]
    warp = noise(1.7, 1, 14, seed + 1, ax=.5, ay=1.4); gr = noise(1.0, 6, 512, seed + 2, ax=9, ay=1); ring = np.sin((f * 5 + warp * 9 + t * 40) * 6.283) * .5 + .5
    edge = ss(0, .035, np.minimum(f, 1 - f)) * ss(0, .004, np.minimum(u, 1 - u)); crack = ss(.71, .80, noise(1.1, 4, 256, seed + 3, ax=14, ay=1)); H = edge * (.7 + .12 * t) + .13 * gr + .06 * ring - .28 * crack
    c = (lin(a) * (1 - ring[..., None] * .55) + lin(b) * ring[..., None] * .55) * (.62 + .5 * gr + .3 * t)[..., None]; c = c * (1 - .65 * crack)[..., None] * (.25 + .75 * edge)[..., None]; w = ss(.5, .8, warp)[..., None] * .25; g = c.mean(2, keepdims=True); save(name, c * (1 - w) + g * 1.15 * w, H, .78 - .12 * ring, 6, 6, 1.8)


def wood(): planks("wood", "#7b5a3a", "#a3805a", 80)
def woodDark(): planks("woodDark", "#3d2a1c", "#5a4029", 90)
def plaster():
    w = noise(1.8, 1, 60, 101); g = noise(.7, 20, 512, 102); cr = np.abs(noise(1.9, 1, 60, 103) - .5); k = ss(.006, .001, cr) * ss(.5, .7, w); H = .4 * w + .12 * g - .3 * k; st = ss(.55, .85, noise(1.7, 1, 40, 104, ay=.35))
    save("plaster", (lin("#d9cdb2") * (.84 + .22 * w + .12 * (g - .5))[..., None]) * (1 - .30 * st[..., None] * (1 - lin("#8a7a5c"))) * (1 - .5 * k[..., None]), H, .92, 4, 10, 1.)
def roof():
    rows, cols = 10, 10; r = np.random.default_rng(110); k = (V * rows).astype(int); f = V * rows - k; uu = U * cols + .5 * (k % 2); c = np.floor(uu).astype(int) % cols; q = uu - np.floor(uu); idx = k * cols + c; t = r.random(rows * cols)[idx]; e = np.abs(q - .5) * 2
    H = .55 * f + .25 * (1 - e ** 2) + .1 * t - .5 * ss(.90, .99, e) + .06 * noise(1.2, 6, 400, 111); m = ss(.55, .75, noise(1.6, 2, 60, 112)) * (1 - f) ** .5
    C = pick(r, rows * cols, ["#4d565a", "#5a6266", "#444c50", "#626662", "#525b56"], .12)[idx] * (.72 + .45 * noise(1.2, 4, 300, 113) + .12 * f)[..., None] * (1 - .6 * ss(.9, .99, e))[..., None]; save("roof", C * (1 - .5 * m[..., None]) + lin("#5c6a34") * .5 * m[..., None], H, .72 + .15 * m, 8, 8, 1.8)
def roofRed():
    rows, cols = 12, 12; r = np.random.default_rng(210); k = (V * rows).astype(int); f = V * rows - k; uu = U * cols + .5 * (k % 2); c = np.floor(uu).astype(int) % cols; q = uu - np.floor(uu); idx = k * cols + c; t = r.random(rows * cols)[idx]; e = np.abs(q - .5) * 2; tip = f + .22 * e ** 3 > .16
    H = np.where(tip, .5 * (1 - f) + .5, .3) * .8 + .12 * t - .4 * ss(.92, .99, e) + .06 * noise(1.2, 6, 400, 211); g = noise(1.2, 3, 300, 213)
    C = pick(r, rows * cols, ["#8e4a30", "#a1583a", "#7b3f2b", "#96603f", "#6d4030"], .14)[idx] * (.68 + .6 * g)[..., None] * np.where(tip, 1, .5)[..., None]; m = ss(.62, .8, noise(1.6, 2, 60, 212))[..., None] * .5; save("roofRed", C * (1 - m) + lin("#6f7048") * m, H, .84, 7, 8, 1.6)
def stone():
    rows = 7; r = np.random.default_rng(120); w = noise(1.7, 2, 60, 121) - .5; v = (V + .02 * w) % 1; k = (v * rows).astype(int) % rows; f = v * rows % 1; uu = (U + .025 * w) % 1 * 5 + .5 * (k % 2) + .16 * np.sin(k * 7.); c = np.floor(uu).astype(int) % 5; q = uu % 1; idx = k * 5 + c; e = np.minimum(np.minimum(f, 1 - f), np.minimum(q, 1 - q) * 1.5)
    m = ss(.02, .10, e); g = noise(1.25, 2, 500, 122); H = m * (.6 + .3 * r.random(rows * 5)[idx]) + .28 * g; K = pick(r, rows * 5, ["#8f8a7d", "#7d7a70", "#9c9482", "#74746e", "#8a7f6c"], .1)[idx]; ms = ss(.58, .74, noise(1.6, 2, 60, 123))[..., None] * .45; C = K * (.62 + .7 * g)[..., None] * m[..., None] + lin("#6b6353") * (1 - m)[..., None] * .8; save("stone", C * (1 - ms) + lin("#5a6838") * ms, H, .86, 9, 9, 1.7)
def thatch():
    r = np.random.default_rng(130); H = np.zeros((N, N)); C = np.ones((N, N, 3)) * lin("#4b3b22"); n = 52000; lay = r.random(n); P = np.c_[r.random(n) * N, lay * N, np.pi / 2 + r.normal(0, .10, n), r.uniform(60, 150, n), r.uniform(.9, 2.1, n), r.uniform(.1, .5, n), r.uniform(.3, .9, n), np.ones(n)]; blades(H, C, P, pick(r, n, ["#a98f58", "#8f7746", "#bfa56b", "#776038", "#86795a"], .16), r.normal(0, .1, n)); save("thatch", C * (.65 + .5 * H[..., None]), H, .95, 5, 9, 1.4)
def bark():
    w = noise(1.8, 1, 30, 141); d, i, r = cells(230, 142); dx = ((U * 1.0 + .07 * (w - .5)) * N).astype(int) % N; dy = ((V * .5) * N).astype(int) % N; a = np.abs(noise(1.25, 3, 90, 143, ax=1, ay=5.) - .5) * 2; b = np.abs(noise(1.2, 6, 200, 144, ax=1, ay=4.) - .5) * 2; g = noise(.9, 10, 512, 145, ax=1, ay=3)
    H = ss(.02, .55, a) * .75 + .22 * ss(0, .5, b) + .14 * g; c = lin("#6b5745") * (.35 + .75 * H)[..., None] * (.85 + .3 * w)[..., None]; l = ss(.62, .72, noise(1.4, 3, 120, 146))[..., None] * .4; save("bark", c * (1 - l) + lin("#8a8d72") * l * .8, H, .9, 9, 8, 1.6)

def cliff():
    """64 m of granite wall: joints, strata ledges and water runnels.  {cliff}.webp: r,g = normal, b = relief (cavity dark, ridge light)"""
    w = noise(1.9, 1, 14, 301) - .5; w2 = noise(1.7, 3, 60, 302) - .5; H = np.zeros((N, N)); r = np.random.default_rng(303)
    for n, sx, a, seed in ((26, .42, 1.1, 304), (110, .5, .7, 305), (520, .8, .30, 310)):   # tall blocks split by joints, each block at its own depth
        g = int(np.sqrt(n)); P = r.random((n, 2)); Q = np.stack([(U + .05 * w + .012 * w2) % 1 * 2.6, (V + .06 * w2) % 1], -1).reshape(-1, 2); P[:, 0] *= 2.6
        d, i = cKDTree(P * [1, sx], boxsize=[2.6, sx]).query(Q * [1, sx], k=2); e = ((d[:, 1] - d[:, 0]) * np.sqrt(n / (2.6 * sx))).reshape(N, N); H += a * (.62 * r.random(n)[i[:, 0]].reshape(N, N) - .24 * ss(.14, .0, e) * ss(.35, .62, noise(1.6, 2, 24, seed + 20)) - .10 * ss(.6, .0, e) + .10 * (np.sin(r.random(n)[i[:, 0]].reshape(N, N) * 40) * (U * 2.6 - P[i[:, 0], 0].reshape(N, N)) * np.sqrt(n)).clip(-1, 1))
    s = (V + .05 * w + .014 * w2 + .035 * np.sin(V * 12.566)) % 1 * 7; k = np.floor(s).astype(int) % 7; f = s - np.floor(s); t = r.random(7)[k]; on = ss(.42, .62, noise(1.6, 1, 10, 306))
    H += on * (.30 * t * (1 - ss(.0, .75, f)) - .30 * ss(.10, .0, np.minimum(f, 1 - f)))                                                 # bedding steps
    run = noise(1.35, 5, 220, 307, ax=1., ay=9.); H += .13 * (run - .5) + .20 * (noise(1.3, 8, 512, 308) - .5) - .10 * ss(.06, .0, np.abs(noise(1.3, 4, 120, 309, ax=1., ay=7.) - .5)); H = blur(H, 1.6)
    gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * 6; gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * 6; q = np.sqrt(1 + gx ** 2 + gy ** 2); c = np.clip(.5 + .80 * (H - blur(H, 34)) + .35 * (H - blur(H, 6)), 0, 1)
    Image.fromarray((np.clip(np.dstack([-gx / q * .5 + .5, gy / q * .5 + .5, c]), 0, 1) * 255).round().astype(np.uint8)).save(f"{OUT}/cliff.webp", quality=88)


if __name__ == "__main__":
    F = [f for f in [grass, forest, rock, gravel, path, sand, soil, cobble, wood, woodDark, plaster, roof, roofRed, stone, thatch, bark, cliff] if len(sys.argv) < 3 or f.__name__ in sys.argv[2:]]
    with ProcessPoolExecutor(4) as ex: [f.result() for f in [ex.submit(f) for f in F]]
