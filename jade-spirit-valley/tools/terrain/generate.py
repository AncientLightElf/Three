"""Jade Spirit Valley - south-east coast of a continent; land runs off the west and north borders so the next map can join
Heightfield with droplet erosion and baked light.
Water runs: volcano springs -> highland lakes -> highland rivers -> 60 m falls over the escarpment -> village -> delta -> harbour.
usage: python generate.py <outdir> [--preview]
  height.bin (u16)  shadow.bin (9 sun positions, u8)  mask.bin (rgba8: path, wetness, forest, sky visibility)
  farm.bin (rg8: standing water, tilled soil; both = canal)  flow.bin (rgba8 half res: flow xz, ash, paved)  layout.json"""
import heapq
import json
import sys
import numba as nb
from matplotlib.path import Path as MplPath
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, map_coordinates

OUT = sys.argv[1]
N, SIZE = 1024, 2048.0
CELL = SIZE / N
HMIN, HMAX, SEA = -26.0, 660.0, 0.0
rng = np.random.default_rng(7)
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
ax = (np.arange(N) - N / 2) * CELL
X, Z = np.meshgrid(ax, ax)  # row = z, col = x


@nb.njit(parallel=True, fastmath=True, cache=False)
def _noise(x, y, perm, gx, gy):
    out = np.empty(x.shape)
    for i in nb.prange(x.shape[0]):
        for j in range(x.shape[1]):
            xf, yf = np.floor(x[i, j]), np.floor(y[i, j]); u, v = x[i, j] - xf, y[i, j] - yf
            xi, yi = int(xf) & 255, int(yf) & 255
            s = u * u * u * (u * (u * 6 - 15) + 10); t = v * v * v * (v * (v * 6 - 15) + 10)
            def_ = 0.0
            r = np.zeros(4)
            for k in range(4):
                dx, dy = k & 1, k >> 1
                h = perm[(perm[(xi + dx) & 255] + yi + dy) & 255]
                r[k] = gx[h] * (u - dx) + gy[h] * (v - dy)
            out[i, j] = ((r[0] * (1 - s) + r[1] * s) * (1 - t) + (r[2] * (1 - s) + r[3] * s) * t) * 1.5
    return out


_p = rng.permutation(256).astype(np.int64); _a = rng.uniform(0, 2 * np.pi, 256); _gx, _gy = np.cos(_a), np.sin(_a)
noise = lambda x, z, s, o=0.0: _noise(x / s + o * 17.3, z / s - o * 9.1, _p, _gx, _gy)
def fbm(x, z, s, n=5, g=.5, o=0.0):
    return sum(g ** i * noise(x, z, s / 2 ** i, o + i) for i in range(n))
def ridged(x, z, s, n=5, o=0.0):
    r = 0; a = .5; w = 1
    for i in range(n):
        v = (1 - np.abs(noise(x, z, s / 2 ** i, o + i))) ** 2 * w; w = np.clip(v * 1.6, 0, 1); r = r + a * v; a *= .5
    return r


def curve(p, n=600):
    p = np.asarray(p, float); return CubicSpline(np.arange(len(p)), p)(np.linspace(0, len(p) - 1, n))
def by_z(pts):
    z, x = zip(*pts); f = CubicSpline(z, x); return lambda v: f(np.clip(v, z[0], z[-1]))


def dist_poly(px, pz):
    """distance to polyline + index of nearest sample (dense raster EDT)"""
    m = np.ones((N, N), bool); idx = np.zeros((N, N), np.int32)
    t = np.linspace(0, len(px) - 1, 12000); fx, fz = np.interp(t, np.arange(len(px)), px), np.interp(t, np.arange(len(px)), pz)
    c = ((fx + SIZE / 2) / CELL).round().astype(int); r = ((fz + SIZE / 2) / CELL).round().astype(int)
    k = (c >= 0) & (c < N) & (r >= 0) & (r < N); m[r[k], c[k]] = False; idx[r[k], c[k]] = t[k]
    _, (ri, ci) = distance_transform_edt(m, return_indices=True)
    i = idx[ri, ci]; j0 = np.clip(i - 6, 0, len(px) - 1)
    best = np.full((N, N), 1e9)
    for o in range(-3, 4):  # exact distance to nearby segments
        a = np.clip(i + o, 0, len(px) - 2); ax_, az_, bx, bz = px[a], pz[a], px[a + 1], pz[a + 1]
        dx, dz = bx - ax_, bz - az_; q = np.clip(((X - ax_) * dx + (Z - az_) * dz) / (dx * dx + dz * dz), 0, 1)
        best = np.minimum(best, np.hypot(X - ax_ - q * dx, Z - az_ - q * dz))
    return best, i


samp = lambda f, p: map_coordinates(f, [(p[:, 1] + SIZE / 2) / CELL, (p[:, 0] + SIZE / 2) / CELL], order=1)

# --- layout ------------------------------------------------------------------------------------
VOLC = (-835.0, -835.0)  # north-west corner
MX, MZ, MR, MY = -575.0, -470.0, 92.0, 106.0  # medieval town
TWX, TWZ, TWA, TWB = 640.0, 318.0, 80.0, 50.0; TY = 2.6; QUAY = TWZ + TWB  # harbour
LAKES = [(372.0, -186.0, 158.0, 114.0, .32), (-322.0, -64.0, 80.0, 52.0, -.35)]  # cx, cz, rx, rz, slant
BROOK = curve([[84, -172], [90, -132], [92, -92], [104, -52], [136, -28], [178, -30], [214, -54], [246, -88], [286, -118]], 160)  # World Tree -> elven city -> big lake
east_hi = by_z([(-110, 322), (-40, 322), (20, 332), (70, 322), (120, 292), (160, 266), (196, 254), (230, 250), (270, 240), (310, 220), (350, 200), (400, 184), (446, 174)])
west_hi = by_z([(-110, -326), (-40, -324), (20, -336), (80, -362), (140, -394), (196, -412), (250, -432), (320, -482), (390, -520), (460, -530), (530, -544), (610, -588), (690, -600), (770, -588), (840, -604), (900, -630)])
river_x = by_z([(440, 175), (446, 174), (490, 160), (540, 148), (590, 144), (650, 150), (710, 156), (780, 152), (840, 154), (900, 158)])
west_x = by_z([(520, 153), (545, 134), (580, 98), (630, 48), (690, 6), (760, -28), (840, -52), (900, -60)])
east_x = by_z([(556, 146), (580, 164), (614, 206), (660, 262), (720, 304), (790, 334), (850, 346), (900, 350)])
LEVEL = PchipInterpolator([-330, 14, 60, 150, 190, 195, 198.5, 240, 330, 343, 346.5, 398, 408, 411.5, 500, 600, 720, 815, 850, 1100],
                          [110, 110, 108, 102, 100, 98, 41, 39, 31, 30, 20.5, 18, 17.5, 12.5, 10, 6, 2.6, .35, 0, 0])
level = lambda z: LEVEL(np.clip(z, -330, 1100))
FALLS_Z = [196.5, 345.0, 410.0]
zz = lambda a, b: np.arange(a, b, 3.0)
CH = [  # polyline, half width
    (np.c_[river_x(zz(443, 900)), zz(443, 900)], lambda z: 5.6 + 3.1 * ss(560, 860, z)),
    (np.c_[east_hi(zz(-108, 449)), zz(-108, 449)], lambda z: 5.4 + 2.2 * np.exp(-((z - 200) / 26) ** 2)),
    (np.c_[west_hi(zz(-66, 900)), zz(-66, 900)], lambda z: 5.2 + 2.6 * ss(720, 860, z) + 2.2 * np.exp(-((z - 200) / 26) ** 2)),
    (np.c_[west_x(zz(520, 900)), zz(520, 900)], lambda z: 4.6 + 3 * ss(700, 860, z)),
    (np.c_[east_x(zz(556, 900)), zz(556, 900)], lambda z: 4.4 + 2.5 * ss(720, 860, z)),
    (BROOK, lambda z: 4.6 + 0 * z),
]
dr = np.full((N, N), 1e9); hw = np.zeros((N, N)); FXm = np.zeros((N, N)); FZm = np.zeros((N, N)); edge = np.full((N, N), 1e9)
for p, w in CH:
    d, i = dist_poly(p[:, 0], p[:, 1]); wz = w(Z); t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    k = d - wz < edge; edge = np.where(k, d - wz, edge); dr = np.where(k, d, dr); hw = np.where(k, wz, hw); FXm = np.where(k, t[i, 0], FXm); FZm = np.where(k, t[i, 1], FZm)
wl = level(Z)

# --- island ------------------------------------------------------------------------------------
COAST = np.array([(-800, 1070), (-640, 965), (-480, 905), (-330, 886), (-180, 902), (20, 916), (210, 902), (330, 852), (440, 762), (520, 640), (548, 520), (554, 410), (600, 370), (726, 370), (756, 330), (806, 236), (822, 120), (856, -20), (930, -170), (1060, -290)], float)
sx = X + 46 * noise(X, Z, 230, 193) * (np.abs(X - TWX) > 170) + 15 * noise(X, Z, 92, 93) + 7 * noise(X, Z, 38, 95); sz = Z + 40 * noise(X, Z, 210, 194) * (np.hypot(X - TWX, Z - TWZ) > 230) + 13 * noise(X, Z, 84, 97)
c_ = curve(COAST, 260); inside = ~MplPath(np.r_[c_, [[1400, -290], [1400, 1400], [-800, 1400]]]).contains_points(np.c_[sx.ravel(), sz.ravel()]).reshape(N, N)
for f_ in (river_x, west_x, east_x, west_hi):  # estuaries
    inside &= ~((Z > 822) & (np.abs(X + 9 * noise(X, Z, 48, 101) - f_(np.clip(Z, 800, 900))) < 7 + 17 * ss(822, 910, Z)))
inside |= (np.abs(X - TWX) < TWA + 9) & (Z > TWZ - 90) & (Z < QUAY + 9)
sd = gaussian_filter(np.where(inside, -distance_transform_edt(inside), distance_transform_edt(~inside)) * CELL, 1.2)  # > 0 at sea
south = ss(330, 480, Z)
rocky = .75 * ss(.02, .3, noise(X, Z, 230, 92)) * (1 - south)

half = PchipInterpolator([180, 260, 330, 410, 470, 540, 640, 780, 1000], [470, 400, 300, 200, 190, 240, 330, 420, 460])(np.clip(Z, 180, 1000))
warp = 26 * fbm(X, Z, 170, 4, o=3)
flute = 13 * np.abs(noise(X, Z, 34, 11)) + 7 * np.abs(noise(X, Z, 15, 12))
e = np.minimum(np.abs(X - 110) - half, np.abs(X - west_hi(np.clip(Z, -110, 900)) - 30) - 140) + warp + flute
soft_level = lambda z: np.interp(z, np.arange(-330, 1101), gaussian_filter1d(level(np.maximum(np.arange(-330., 1101.), 199.)), 34, mode='nearest'))
nb_ = ss(70, 22, dr); base = level(np.maximum(Z, 199.) + 4 * noise(X, X * 0, 30, 9)) * nb_ + soft_level(Z) * (1 - nb_)
floor = base + 1.7 + 2.6 * (fbm(X, Z, 90, 5, o=8) + .25) + 6 * ss(28, 130, dr) * ss(700, 520, Z)
strata = lambda t: t + .035 * np.sin(t * 34 + 3 * noise(X, Z, 60, 23)) * (t > 0) * (t < 1)
prof = lambda t: .16 * ss(-.6, .1, t) + .60 * ss(0, .42, t) + .24 * ss(.55, 1.25, t)
inland = ss(-50, -260, sd)
hills = ridged(X, Z, 300, 5, 21)
lower = floor + inland * ss(24, 150, dr) * (1 - .93 * ss(400, 540, Z)) * (10 + 44 * hills + 90 * ss(420, 230, Z) * hills) * strata(prof(e / 90))
lim = base + 46 + 40 * noise(X, Z, 90, 33);


# highland plateau: rolling meadow at ~112 m, ranges along the cranium
eyes = np.full((N, N), 9.)
for lx, lz, la, lb, ph in LAKES:
    u, v = X - lx, Z - lz; eyes = np.minimum(eyes, np.hypot((u * np.cos(ph) - v * np.sin(ph)) / la, (u * np.sin(ph) + v * np.cos(ph)) / lb) + (.16 * noise(X, Z, 115, 71) + .08 * noise(X, Z, 48, 73) + .03 * noise(X, Z, 17, 72)) * min(1, la / 130))
ridge = ridged(X + warp, Z, 330, 6, 37)
RANGE = curve([[-420, -250], [-300, -420], [-150, -560], [80, -640], [300, -640], [520, -560]], 500); drg, irg = dist_poly(RANGE[:, 0], RANGE[:, 1])
massif = np.exp(-((drg + 26 * noise(X, Z, 120, 76)) / 112) ** 2) * (.72 + .28 * np.sin(irg / 500 * 21 + 1.)) * ss(0, 40, irg) * ss(500, 455, irg)  # chain of peaks behind the volcano
border = np.maximum(ss(-690, -960, Z) * .85, ss(-720, -970, X) * ss(260, -120, Z) * .7) * (.75 + .5 * noise(X, Z, 260, 77)); massif = np.maximum(massif, border)  # ranges carrying on inland
massif = massif * 0  # mountains are grown further down
upper = 112 + 7 * fbm(X, Z, 110, 5, o=36) + 9 * ss(20, 120, dr) * (dr < 900) + (70 + 330 * ridge ** 1.1) * massif * ss(1.15, 1.6, eyes)
upper += 9 * ss(.1, .6, hills) * ss(1.5, 2.1, eyes) * ss(110, 220, np.hypot(X - MX, Z - MZ)) * inland
upper = upper - np.maximum(0, upper - 150) * ss(240, 100, np.abs(np.abs(X) - 330)) * ss(-20, 60, Z) * .8  # open shelf above the falls
esc = Z - 198 - (150 * noise(X, X * 0 + 3, 300, 143) + 60) * ss(480, 700, np.abs(X)) - 15 * noise(X, X * 0 + 7, 47, 43) * ss(12, 30, dr) + .55 * (flute - 9) * ss(8, 22, dr) 
drop = strata(prof(-esc / 30 + .45))
# outer flank: the highland eases down to a coastal plain on every side
fl = np.clip((-sd - 62 + 34 * noise(X, Z, 130, 47) + 14 * noise(X, Z, 48, 48)) / 205, 0, 1); plain = 5 + 6 * ss(-50, -140, sd) + 3.5 * fbm(X, Z, 80, 4, o=49) + 14 * hills * ss(-90, -200, sd)
upper = plain + (upper - plain) * (fl * fl * (3 - 2 * fl) * .7 + .3 * strata(fl))
h = lower * (1 - drop) + np.maximum(upper, np.minimum(lower, plain + 4)) * drop


# volcano: concave cone, radial gullies, crater with lava lake, breach towards the south-east
vx, vz = X - VOLC[0], Z - VOLC[1]; vr = np.hypot(vx, vz) + 9 * noise(X, Z, 60, 38); va = np.arctan2(vz, vx)
# basalt apron with a few long tongues of old lava
nq = vr / (172 + 52 * noise(np.cos(va) * 300, np.sin(va) * 300, 170, 46) + 26 * noise(np.cos(va) * 300, np.sin(va) * 300, 60, 47)) + .12 * noise(X, Z, 60, 44) + .06 * noise(X, Z, 22, 45)
ash = ss(1.10, .90, nq)
gul = np.abs(noise(np.cos(va) * 260 + 900, np.sin(va) * 260 + vr * .16, 34, 39)) * 1.0 + .5 * np.abs(noise(np.cos(va) * 260, np.sin(va) * 260 + vr * .2, 15, 40))
vs = vr * (1 - ss(70, 200, vr) * (1 - np.clip(nq * 165 / np.maximum(vr, 1), .82, 1.25)))
cone = 860 * np.exp(-vs / 158) + 10 + 9 * ash * ss(120, 200, vr) - (32 * gul) * ss(60, 150, vr) * ss(520, 260, vr)
RIM, LAVA = 74.0, 545.0
rimh = 588 + 20 * noise(X, Z, 55, 41) + 10 * np.abs(noise(X, Z, 17, 42))
breach = np.exp(-((va - .95) / .20) ** 2)
cone = np.minimum(cone, rimh - 34 * breach)
cone = np.where(vr < RIM, np.minimum(cone, LAVA - 14 + (rimh - LAVA + 14) * ss(38, RIM, vr) ** .8 - 26 * breach * ss(38, 60, vr)), cone)
cmask = ss(1.02, 1.32, eyes) * ss(6, 34, edge)
k_ = 22.; a_, b_ = h, cone * cmask; m_ = np.maximum(k_ - np.abs(a_ - b_), 0) / k_; h = np.maximum(a_, b_) + m_ * m_ * k_ * .25
# spring ravine down the south flank
SPRS = [curve([[-52, -330], [-98, -308], [-146, -262], [-186, -196], [-222, -130], [-262, -80]], 300)]
for sp in SPRS:
    dspr, _ = dist_poly(sp[:, 0], sp[:, 1]); h -= 11 * np.exp(-(dspr / 8) ** 2) * ss(1.0, 1.12, eyes)

# pavilion terrace on the brink beside the eastern fall
PX, PZ, plat = 306.0, 176.0, 113.0
pq = np.hypot(X - PX, (Z - PZ) / 1.05) + 5 * noise(X, Z, 24, 61) + 2.0 * np.abs(noise(X, Z, 8, 62))
h = np.where(pq < 60, np.maximum(h, 40 + (plat - 40) * ss(33, 23, pq)), h); h = np.where((pq < 40) & (Z < 196), np.minimum(h, plat + 5 * ss(20, 40, pq)), h)
pup = np.hypot(X - LAKES[0][0] - 34, Z - LAKES[0][1] + 16) + 5 * noise(X, Z, 15, 73)  # wooded islet in the big lake
L0 = 110.0
shore = ss(1.0, 1.42, eyes); h = np.where(eyes < 1.45, np.minimum(h, L0 + .5 + 26 * shore), h); h = np.where((eyes >= 1) & (eyes < 1.45) & (edge > .8), np.maximum(h, L0 + .3), h)

# coast: beaches in coves, cliffs elsewhere
width = 30 + 70 * (1 - rocky)
beach = np.where(sd < 0, .042 * -sd + 1.2 * ss(-34, -60, sd), -.055 * sd - 4 * ss(25, 110, sd) - 9 * ss(80, 260, sd))
sb = ss(-width, -.16 * width, sd); h = h * (1 - sb) + np.maximum(beach, HMIN + 1) * sb

# farmland
STEP = 1.0
fields = [(230., 712., 47., 72., 65), (86., 706., 56., 78., 75)]
paddy = np.zeros((N, N)); fblend = np.zeros((N, N)); fh = np.zeros((N, N))
for cx, cz, rx, rz, o in fields:
    q = np.hypot((X - cx) / rx, (Z - cz) / rz) + .10 * noise(X, Z, 40, o)
    ramp = level(cz + rz) + 1.5 + .062 * (cz + rz - Z) + .9 * noise(X, Z, 66, o + 1) + .35 * noise(X, Z, 25, o + 2)
    lv = np.floor(ramp / STEP); fr = ramp / STEP - lv; inn = ss(1.05, .95, q)
    th_ = lv * STEP + STEP * ss(-.13, .0, fr) + .38 * ss(.0, .12, fr) * ss(.27, .15, fr)
    b = ss(1.32, .98, q); fh = np.where(b > fblend, np.where(inn > 0, th_, ramp + .5), fh); fblend = np.maximum(fblend, b)
    paddy = np.maximum(paddy, inn * ss(.23, .28, fr) * ss(1.0, .94, fr))
FARMS = [(-86., 668., 54., 66., .10, 25., 19., 85), (366., 646., 50., 56., -.06, 23., 20., 87)]
tilled = np.zeros((N, N))
for cx, cz, hx, hz, ang, w, d, o in FARMS:
    c, s_ = np.cos(ang), np.sin(ang); u, v = (X - cx) * c + (Z - cz) * s_, -(X - cx) * s_ + (Z - cz) * c + 3 * noise(X, Z, 60, o)
    pu, pv = u / w, v / d + .5 * (np.floor(u / w) % 2); q = np.maximum(np.abs(u) / hx, np.abs(v) / hz) + .05 * noise(X, Z, 30, o + 1)
    ed = np.minimum((.5 - np.abs(pu - np.floor(pu) - .5)) * w, (.5 - np.abs(pv - np.floor(pv) - .5)) * d); inn = ss(1.02, .97, q)
    tilled = np.maximum(tilled, inn * ss(1.6, 2.4, ed)); b = ss(1.7, 1.02, q)
    fh = np.where(b > fblend, level(cz) + 5.0 + .012 * (cz - Z) + .4 * noise(X, Z, 80, 89) + .22 * inn * ss(1.4, 2.6, ed), fh); fblend = np.maximum(fblend, b)
fblend *= ss(4, 16, edge) * ss(-14, -40, sd)
# village and harbour town pads
VX, VZ, VR = -440.0, 470.0, 47.0; VY = float(level(VZ)) + 4.4
vq = np.hypot(X - VX, Z - VZ) + 2.5 * noise(X, Z, 30, 68); pv = ss(VR + 32, VR + 3, vq) * ss(3, 14, edge)
tb = np.maximum(np.abs(X - TWX) / TWA, np.abs(Z - TWZ) / TWB)
tdx = np.maximum(np.abs(X - TWX) - TWA, np.maximum(np.abs(Z - TWZ) - TWB, -9)); BASIN = (np.abs(X - TWX) < 14) & (Z > QUAY - 40) & (Z < QUAY + 12); pt = ss(170 + 45 * noise(X, Z, 70, 70), 0, tdx) ** 1.35 * ss(3, 12, edge) * np.where(np.abs(X - TWX) < TWA + 8, Z < QUAY + 1, ss(QUAY + 55, QUAY - 5, Z)) * ~BASIN

# medieval town on the forehead plateau and the portal pads
mq = np.hypot(X - MX, Z - MZ) + 4 * noise(X, Z, 40, 66); pm = ss(MR + 55, MR + 2, mq)
# World Tree hill, throne terrace, stair ramp and the elven city floor
TX, TZ, CY = 0.0, -338.0, 114.0
hq = np.hypot((X - TX) / 158, (Z - TZ + 6) / 118) + .10 * noise(X, Z, 52, 151) + .05 * np.abs(noise(X, Z, 19, 152))
hill = CY + 62 * (.22 * ss(1.15, .86, hq) + .30 * ss(.84, .76, hq) + .26 * ss(.66, .56, hq) + .22 * ss(.5, .2, hq))
cq = np.hypot((X - 12) / 150, (Z + 72) / 88) + .05 * noise(X, Z, 40, 153); pc = ss(1.35, 1.0, cq) * ss(2, 10, edge)
TERR = 150.0; ramp = CY + (TERR - CY) * np.clip((-150 - Z) / 78, 0, 1)
pr = ss(16, 9, np.abs(X - TX)) * ((Z < -148) & (Z > -232)); ptt = ss(40, 30, np.abs(X - TX)) * ss(-228, -231, Z) * ss(-304, -296, Z)
PORTALS = [("Kota Aldermoor", MX + 52, MZ + 34, 0.), ("Paviliun Tebing", PX + 34, PZ - 30, 0.), ("Desa Giok", VX - 58, VZ - 30, 0.), ("Pelabuhan", TWX - 62, TWZ - 34, 0.),
           ("Danau Barat", -372., -128., 0.), ("Bibir Kawah", VOLC[0] + 6, VOLC[1] + RIM + 10, 0.), ("Sawah Muara", 232., 566., 0.), ("Kota Pohon Dunia", -44., -30., 0.)]

# --- erosion -----------------------------------------------------------------------------------
@nb.njit(cache=False)
def erode(h, n, seed):
    np.random.seed(seed); N = h.shape[0]; flow = np.zeros_like(h)
    R = 3; ker = [(i, j, max(0., R - np.hypot(i, j))) for i in range(-R, R + 1) for j in range(-R, R + 1) if np.hypot(i, j) < R]
    tot = 0.
    for a in ker: tot += a[2]
    for _ in range(n):
        x, y = np.random.uniform(4, N - 5), np.random.uniform(4, N - 5); dx = dy = 0.; v = 1.; w = 1.; s = 0.
        for _ in range(64):
            i, j = int(y), int(x); fy, fx = y - i, x - j
            a, b, c, d = h[i, j], h[i, j + 1], h[i + 1, j], h[i + 1, j + 1]
            gx = (b - a) * (1 - fy) + (d - c) * fy; gy = (c - a) * (1 - fx) + (d - b) * fx
            H = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy
            dx = dx * .1 - gx * .9; dy = dy * .1 - gy * .9; l = np.hypot(dx, dy)
            if l < 1e-6: break
            dx /= l; dy /= l; x2, y2 = x + dx, y + dy
            if x2 < 4 or y2 < 4 or x2 > N - 5 or y2 > N - 5: break
            i2, j2 = int(y2), int(x2); u, t = y2 - i2, x2 - j2
            H2 = h[i2, j2] * (1 - t) * (1 - u) + h[i2, j2 + 1] * t * (1 - u) + h[i2 + 1, j2] * (1 - t) * u + h[i2 + 1, j2 + 1] * t * u
            dh = H2 - H; cap = max(-dh, .02) * v * w * 3.; flow[i, j] += w
            if s > cap or dh > 0:
                q = min(dh, s) if dh > 0 else (s - cap) * .25
                s -= q; h[i, j] += q * (1 - fx) * (1 - fy); h[i, j + 1] += q * fx * (1 - fy); h[i + 1, j] += q * (1 - fx) * fy; h[i + 1, j + 1] += q * fx * fy
            else:
                q = min((cap - s) * .22, -dh)
                for a in ker: h[i + a[0], j + a[1]] -= q * a[2] / tot
                s += q
            v = np.sqrt(max(0., v * v - dh * .5)); v = min(v, 6.); w *= .985; x, y = x2, y2
    return flow


keep = h.copy(); flow = erode(h, 420_000, 3)
prot = np.clip(sb + ss(38, 24, pq) + ss(80, 60, vr) + ss(1.2, 1.05, eyes) + ss(1.3, 1.1, hq) + pc, 0, 1); h = h * (1 - prot) + keep * prot
h = h * (1 - fblend) + fh * fblend; paddy *= fblend > .97; tilled *= fblend > .97
h = h * (1 - pv) + (VY + .5 * noise(X, Z, 45, 69)) * pv
h = h * (1 - pt) + TY * pt
h = np.maximum(h, np.where(hq < 1.3, hill, -99)); h = h * (1 - pc) + (CY + .25 * noise(X, Z, 45, 154)) * pc
h = h * (1 - ptt) + TERR * ptt; h = h * (1 - pr) + (ramp - .5) * pr
h = h * (1 - pm) + (MY + .5 * noise(X, Z, 60, 67)) * pm
h = np.where((np.abs(X - TWX) < TWA + 6) & (((Z >= QUAY + 1) & (Z < QUAY + 74)) | BASIN), np.minimum(h, -4.5 - .05 * (Z - QUAY)), h)

# --- carve water -------------------------------------------------------------------------------
pn = np.where(Z < 0, eyes, 9.)
wmin = np.minimum(wl, level(Z + 2.6)); lj = edge + 1.3 * noise(X, Z, 8, 74)
bank = ss(-1.5, 19, edge); river = (Z > -178) & (Z < 905)
low = np.minimum(h, wl + .3 + 24 * bank ** 1.4)
bed = wmin - .25 - 1.5 * ss(.5, -5, lj)
h = np.where(river & (edge < 25), np.where(edge < 0, np.minimum(low, bed), low), h)
h = np.where(river & (edge > .8) & (edge < 60) & (sd < -30) & (pn > .98), np.maximum(h, np.maximum(wl, level(Z - 2.6)) + .14), h)
pb = L0 - .25 - 1.8 * ss(1.0, .86, pn) - 9 * ss(.9, .3, pn)
h = np.where(pn < 1, np.minimum(h, pb), h); h = np.where(pn < .6, np.maximum(h, L0 - 9 + 14 * ss(27, 11, pup)), h)

CVX, CVZ = 436.0, -108.0
cvq = np.hypot((X - CVX) / 50, (Z - CVZ) / 30) + .12 * noise(X, Z, 22, 161) + .06 * noise(X, Z, 9, 162)
near_c = np.hypot(X - CVX, Z - CVZ) < 130
shelf = L0 + 1.3 + 1.1 * noise(X, Z, 17, 163) + .5 * np.abs(noise(X, Z, 6, 164)) + 2.6 * ss(1.2, 2.2, cvq)
spit = ss(1.75, 1.45, cvq) * ss(-60, -78, Z) * ss(8, 16, np.abs(X - CVX - 24 - .2 * (Z + 140)) + 60 * (Z > -120)); land = np.maximum(spit, ss(1.9, 1.5, cvq) * (Z > -100))
h = np.where(near_c & (cvq >= 1), np.where(cvq < 1.9, h * (1 - land) + np.maximum(h, shelf) * land, h), h)
h = np.where(near_c & (cvq < 1.06), L0 + .5 - 2.3 * ss(1.06, .45, cvq) + .28 * noise(X, Z, 8, 165) * ss(1, .8, cvq), h)
MDX, MDZ = 384.0, -86.0; mdq = np.hypot((X - MDX) / 24, (Z - MDZ) / 30) + .16 * noise(X, Z, 15, 166); mound = 19 * (.45 * ss(1.15, .8, mdq) + .35 * ss(.8, .5, mdq) + .2 * ss(.5, .1, mdq)) + 1.6 * np.abs(noise(X, Z, 6, 167)) * ss(1.1, .8, mdq)
h = np.where(near_c & (mdq < 1.2), np.maximum(h, L0 + .6 + mound), h)
TH = (486.0, -104.0, L0 + 4.2); tq = np.hypot(X - TH[0], Z - TH[1]) + 2 * noise(X, Z, 12, 168); h = np.where(tq < 26, h * (1 - ss(22, 10.5, tq)) + TH[2] * ss(22, 10.5, tq), h)
cv_ = lambda: near_c & (cvq < 1.3)

# --- irrigation --------------------------------------------------------------------------------
W_, E_x, M_ = lambda z: float(west_x(float(z))), lambda z: float(east_x(float(z))), lambda z: float(river_x(float(z)))
CANALS = [
    (curve([[M_(622) + 5, 622], [170, 632], [226, 634], [276, 640], [282, 690], [283, 745], [278, 788], [242, 795], [190, 796], [M_(797) + 6, 797]]), 1.7),
    (curve([[283, 684], [254, 688], [230, 690], [200, 690], [180, 693]]), 1.3), (curve([[283, 742], [250, 744], [216, 745], [178, 746]]), 1.3),
    (curve([[M_(612) - 5, 612], [110, 618], [70, 622], [38, 634], [24, 680], [18, 735], [26, 784], [70, 794], [116, 794], [M_(793) - 6, 793]]), 1.7),
    (curve([[22, 700], [54, 700], [90, 701], [134, 702]]), 1.3),
    (curve([[-146, 590], [-147, 640], [-146, 700], [-138, 740], [-86, 744], [W_(745) - 6, 745]]), 1.7), (curve([[-147, 668], [-86, 667], [-30, 668], [W_(669) - 5, 669]]), 1.3),
    (curve([[422, 578], [422, 640], [418, 704], [368, 710], [E_x(711) + 5, 711]]), 1.7),
]
canal = np.zeros((N, N)); dry = np.where((edge < 0) | (pn < 1), 0., 1.)
for p, w in CANALS:
    y = np.minimum.accumulate(gaussian_filter1d(samp(np.maximum(h, wl), p), 9, mode="nearest")); d, i = dist_poly(p[:, 0], p[:, 1])
    f = ss(w + 5, w + 1.6, d) * ss(1.5, 6, edge); h = h * (1 - f) + (y[i] + .12) * f; g = ss(w + .9, w - .5, d) * ss(1, 4, edge)
    h -= .75 * g; canal = np.maximum(canal, ss(w + .7, w - .1, d) * ss(1.5, 5, edge)); paddy *= 1 - f; tilled *= 1 - f

# --- paths -------------------------------------------------------------------------------------
A = curve([[PX + 26, PZ - 24], [PX + 12, PZ - 14], [PX, PZ - 7]])
ez = np.arange(142, 50, -18.0)
B = curve(np.r_[[[PX + 26, PZ - 24]], np.c_[east_hi(ez) + 21 + 4 * np.sin(ez / 30), ez], [[408, 8], [470, -14], [528, -56], [566, -130], [566, -214], [520, -286]]], 1000)
C = curve([[404, 284], [392, 262], [372, 240], [350, 226], [334, 219]])
S = curve([[PX + 26, PZ - 24], [372, 148], [424, 158], [462, 192], [466, 236], [436, 274], [394, 290], [352, 312], [318, 338], [284, 372], [252, 404], [222, 434], [208, 458], [202, 494], [204, 540], [214, 576], [202, 602], [188, 624], [184, 660], [184, 700], [174, 740], [180, 780], [200, 812], [214, 846], [222, 868]], 1700)
H_ = curve([[394, 290], [450, 300], [505, 312], [560, 318], [TWX - 60, TWZ], [TWX, TWZ]], 600)
G_ = curve([[VX - 56, VZ], [VX - VR - 2, VZ], [VX - 26, VZ], [VX - 4, VZ]])
V_ = curve([[318, 338], [262, 331], [207, 329], [140, 331], [62, 326], [0, 340], [-90, 392], [-180, 452], [-270, 508], [-330, 536], [-380, 548], [-450, 556], [-490, 536], [VX - 56, VZ + 24], [VX - 56, VZ]], 1100)  # long road to the far western village
E_ = curve([[52, -30], [84, -4], [130, 8], [190, 4], [250, -18], [290, -36], [322, -38], [370, -32], [410, -42], [440, -56], [470, -72], [482, -92]], 600)  # elven city -> lake cove
Q_ = curve([[-36, -36], [-84, -26], [-138, -34], [-200, -88], [-262, -142], [-330, -150], [-372, -132]], 500)
E2_ = curve([[440, -56], [466, -36], [470, -14]], 100)
Wp = curve([[186, 648], [160, 642], [136, 637], [102, 634], [60, 632], [32, 634], [2, 640], [-38, 650], [-86, 654], [-132, 660]], 500)
CAVE_Y = 70.0
path_mask = np.zeros((N, N)); wet_guard = np.where(((edge < .5) & river) | (pn < 1), 0., 1.)
@nb.njit(cache=False)
def route(H, cs, si, sj, ti, tj, gmax, pen):
    """least-cost trail on a coarse grid; grade above gmax gets expensive quickly, which yields switchbacks"""
    n = H.shape[0]; D = np.full(n * n, 1e18); par = np.full(n * n, -1); heap = [(0., sj * n + si)]; D[sj * n + si] = 0.
    mv = [(1, 0), (0, 1), (-1, 0), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1), (2, 1), (1, 2), (-2, 1), (-1, 2), (2, -1), (1, -2), (-2, -1), (-1, -2)]
    while heap:
        d, k = heapq.heappop(heap)
        if d > D[k]: continue
        j, i = k // n, k % n
        if i == ti and j == tj: break
        for a, b in mv:
            x, y = i + a, j + b
            if not (0 <= x < n and 0 <= y < n): continue
            L = np.hypot(a, b) * cs; g = abs(H[y, x] - H[j, i]) / L; c = d + L * (1 + 1.5 * (g / gmax) ** 4) * (1 + pen[y, x]); q = y * n + x
            if c < D[q]: D[q] = c; par[q] = k; heapq.heappush(heap, (c, q))
    out = [tj * n + ti]
    while par[out[-1]] >= 0: out.append(par[out[-1]])
    return np.array(out[::-1])


def trail(a, b, gmax, w):
    f = 3; m = N // f; hc = gaussian_filter(h, 1.5)[:m * f:f, :m * f:f]; cs = CELL * f; g = lambda v: int(round((v + SIZE / 2) / cs))
    pen = np.where((edge[:m * f:f, :m * f:f] < 7) | (pn[:m * f:f, :m * f:f] < 1.1), 60., 0.) + 30. * (hc < 2.5); k = route(hc, cs, g(a[0]), g(a[1]), g(b[0]), g(b[1]), gmax, pen)
    p = np.c_[k % m, k // m] * cs - SIZE / 2; p = np.r_[[a], p[1:-1], [b]]; p = np.c_[gaussian_filter1d(p[:, 0], 1.1, mode="nearest"), gaussian_filter1d(p[:, 1], 1.1, mode="nearest")]; p[0], p[-1] = a, b
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.arange(0, L[-1], 1.6); p = np.c_[np.interp(t, L, p[:, 0]), np.interp(t, L, p[:, 1])]; lay(p, w); return p
def lay(p, w, end=None, raw=None):
    global h, path_mask
    y = np.maximum(samp(h, p), np.where(samp(edge, p) < 14, level(p[:, 1]) + .9, -99)); y = gaussian_filter1d(y, 13, mode="nearest") if raw is None else raw
    if end is not None:
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; k = L > L[-1] * .30; y = y.copy()
        y[k] = np.interp(L[k], [L[k][0], L[-1] - 14, L[-1]], [y[~k][-1], end, end]); y = gaussian_filter1d(y, 8, mode="nearest")
    d, i = dist_poly(p[:, 0], p[:, 1]); f = ss(w + 5, w, d) * wet_guard * ss(-.5, 2.5, edge); h = h * (1 - f) + y[i] * f
    path_mask = np.maximum(path_mask, ss(w + 1.1, w - .7, d + .7 * noise(X, Z, 4, 81)) * wet_guard)
# --- mountains: uplift against stream-power erosion (Braun & Willett implicit scheme), which grows branching ridges and valleys ---
@nb.njit(cache=False)
def evolve(z, U, talus, fixed, cs, dt, steps, seed):
    n = z.shape[0]; M = n * n; np.random.seed(seed); z = z.ravel().copy(); U = U.ravel(); talus = talus.ravel(); fixed = fixed.ravel(); jit = 1 + .5 * (np.random.rand(M) - .5)
    rec = np.empty(M, np.int64); L = np.empty(M); A = np.empty(M); cnt = np.empty(M + 1, np.int64); don = np.empty(M, np.int64); st = np.empty(M, np.int64)
    for it in range(steps):
        for k in range(M):
            rec[k] = k; L[k] = cs; A[k] = cs * cs
            if fixed[k]: continue
            i, j = k // n, k % n; b = 0.
            for a in range(-1, 2):
                for c in range(-1, 2):
                    if (a or c) and 0 <= i + a < n and 0 <= j + c < n:
                        q = (i + a) * n + j + c; l = cs * (1.41421 if a and c else 1.); g = (z[k] - z[q]) / l
                        if g > 0 and g * jit[q] > b: b = g * jit[q]; rec[k] = q; L[k] = l
        cnt[:] = 0
        for k in range(M):
            if rec[k] != k: cnt[rec[k] + 1] += 1
        for k in range(M): cnt[k + 1] += cnt[k]
        pos = cnt[:-1].copy()
        for k in range(M):
            if rec[k] != k: don[pos[rec[k]]] = k; pos[rec[k]] += 1
        m = 0
        for k in range(M):
            if rec[k] == k: st[m] = k; m += 1
        r = 0
        while r < m:
            for q in range(cnt[st[r]], cnt[st[r] + 1]): st[m] = don[q]; m += 1
            r += 1
        for r in range(m - 1, -1, -1):
            k = st[r]
            if rec[k] != k: A[rec[k]] += A[k]
        for r in range(m):
            k = st[r]
            if fixed[k]: continue
            q = rec[k]; z[k] += dt * U[k]
            if q != k: f = dt * A[k] ** .45 / L[k]; z[k] = min((z[k] + f * z[q]) / (1 + f), z[q] + talus[k] * L[k])
    return z.reshape(n, n), A.reshape(n, n)


roads = np.full((N, N), 1e9)
for p in (B, E_, Q_, V_, S, A, C, H_): roads = np.minimum(roads, dist_poly(p[:, 0], p[:, 1])[0])
free = ss(6, 46, roads) * ss(8, 60, edge) * ss(1.1, 1.5, eyes) * ss(1.15, 1.5, hq) * ss(1.15, 1.6, cq) * ss(MR + 8, MR + 80, mq) * ss(VR + 12, VR + 70, vq) * ss(-30, -130, sd) * ss(1.1, 1.8, tb) * ss(300, 400, vr) * (1 - np.clip(fblend * 1.5, 0, 1)) * ss(40, 75, np.hypot(X - PX, Z - PZ))
blob = lambda x, z, a, b: np.exp(-((X - x + 24 * noise(X, Z, 90, 203)) / a) ** 2 - ((Z - z + 24 * noise(X, Z, 90, 204)) / b) ** 2)
lift = np.maximum.reduce([34 * ss(-250, -470, Z), 26 * ss(500, 660, X) * ss(150, 40, Z), 25 * ss(-430, -570, X) * ss(560, 380, Z), 17 * blob(-235, 340, 120, 62), 15 * blob(455, 436, 60, 46), 13 * blob(-150, 60, 120, 60), 13 * blob(-300, 660, 90, 70), 9 * blob(30, 520, 70, 46)])
lift *= free * np.clip(.85 + .5 * noise(X, Z, 210, 201) + .2 * noise(X, Z, 80, 202), .42, 1.5); grow = ss(.6, 3.2, lift)
h2 = lambda a: a.reshape(N // 2, 2, N // 2, 2).mean((1, 3)); z0 = np.minimum(h, 150) + 3 * noise(X, Z, 14, 205) * grow; hard = 1.02 + .5 * noise(X, Z, 130, 206) + .35 * noise(X, Z, 34, 207)
ev, area = evolve(h2(z0), h2(lift), h2(np.clip(hard, .62, 1.7)), h2(grow) < .02, CELL * 2, .15, 110, 5)
up2 = lambda a: map_coordinates(a, np.mgrid[0:N, 0:N] / 2 - .25, order=3, mode="nearest"); ev = up2(gaussian_filter(ev, .55)); foot = gaussian_filter(z0, 40)
# granite walls: the slope jumps where it crosses a wandering, vertically jointed contour
joint = 12 * np.abs(noise(X, Z, 21, 208)) + 6 * np.abs(noise(X, Z, 8, 209)); rise = ev - foot; band = 46 + 34 * noise(X, Z, 170, 210) + joint
for k_, sd_ in ((1., 211), (2.15, 212), (3.6, 213)): ev = ev + 58 * ss(-.12, .22, noise(X, Z, 190, sd_)) * ss(band * k_ - 5, band * k_ + 6, rise)
ev += (1.6 * np.abs(noise(X, Z, 11, 214)) + .7 * noise(X, Z, 5, 215)) * ss(4, 30, rise)
h = h * (1 - grow) + np.maximum(ev, np.minimum(h, 150) - 1) * grow; ktop = grow * ss(6, 26, rise)
rk = np.random.default_rng(21); yy, xx = np.where((area > 2500) & (h2(grow) > .5) & (h2(rise) > 6)); pick = rk.permutation(len(yy))[:150]
mist = [[(xx[k] + .5) * CELL * 2 - SIZE / 2, float(h[yy[k] * 2, xx[k] * 2]), (yy[k] + .5) * CELL * 2 - SIZE / 2] for k in pick]
lay(A, 2.0, plat); lay(B, 1.7)
Ls = np.r_[0, np.cumsum(np.hypot(*np.diff(S, axis=0).T))]; k1, k2 = np.argmin(np.hypot(S[:, 0] - 372, S[:, 1] - 148)), np.argmin(np.hypot(S[:, 0] - 352, S[:, 1] - 312))
ys = gaussian_filter1d(np.maximum(samp(h, S), level(S[:, 1]) + .9), 16, mode="nearest"); ys[k1:k2] = np.interp(Ls[k1:k2], [Ls[k1], Ls[k2]], [ys[k1], ys[k2]]); ys = gaussian_filter1d(ys, 10, mode="nearest")
lay(S, 2.2, raw=ys); kc = np.argmin(np.hypot(S[:, 0] - C[0, 0], S[:, 1] - C[0, 1]))
lay(C, 2.4, raw=np.interp(np.arange(len(C)), [0, len(C) * .9, len(C) - 1], [ys[kc], CAVE_Y, CAVE_Y])); lay(G_, 2.3); lay(V_, 2.1); lay(E_, 2.0); lay(E2_, 1.7); lay(Q_, 2.0); lay(H_, 2.4); lay(Wp, 1.5)
path_mask = np.maximum(path_mask, np.clip(ss(15, 10, vq) + .75 * ss(VR - 9, VR - 14, vq) * ss(.05, .3, noise(X, Z, 13, 70) + .12), 0, 1))
path_mask = np.maximum(path_mask, ss(1.04, .97, tb) * (.55 + .45 * ss(-.2, .2, noise(X, Z, 17, 98))) * wet_guard)
path_mask = np.maximum(path_mask, np.clip(ss(24, 20, mq) + ss(4.2, 3, np.abs(mq - 56)) + ss(3.6, 2.6, np.abs(X - MX)) * ss(78, 74, mq), 0, 1))
path_mask *= 1 - ss(-42, -20, sd) * (tb > 1.02)
mouth = ss(7.5, 5, np.hypot(X - C[-1, 0], Z - C[-1, 1])); h = h * (1 - mouth) + CAVE_Y * mouth
VQ = [PORTALS[5][1], PORTALS[5][2]]; sm = np.where((np.abs(X + 205) < 125) & (np.abs(Z + 540) < 100), gaussian_filter(h, 3), 0); pk = np.unravel_index(sm.argmax(), sm.shape); PEAK = np.array([X[pk], Z[pk]])
TR = [trail(B[-1], (MX + MR - 6, MZ), .15, 2.0),                      # mountain road: lake -> medieval town
      trail((MX + 8, MZ + MR - 8), (-372., -124.), .17, 1.7),          # town -> western tarn
      trail((VX - 56, VZ - 4), (-372., -124.), .19, 1.8),              # village -> western tarn
      trail((MX - MR + 12, MZ - 24), VQ, .36, 1.25),                                    # crater climb
      trail((MX + MR - 10, MZ + 20), PEAK, .34, 1.25),
      trail((MX - MR + 6, MZ), (-1012., -470.), .15, 2.0)]             # continental road, continues on the next map                 # summit climb
q_ = np.hypot(X - PEAK[0], Z - PEAK[1]); f = ss(13, 6, q_); PY = float(samp(h, PEAK[None])[0]); h = h * (1 - f) + PY * f; path_mask = np.maximum(path_mask, ss(6, 4.5, q_)); h = np.minimum(h, HMAX - 1)
brook = dist_poly(BROOK[:, 0], BROOK[:, 1])[0]; box_ = lambda x, z, a, b: np.maximum(np.abs(X - x) - a, np.abs(Z - z) - b)
city = np.maximum.reduce([ss(38, 33, np.hypot(X, Z + 92)), ss(9.5, 7, np.abs(X)) * (Z < -100) * (Z > -156), ss(13.5, 12, brook) * (Z < -46) * (Z > -164), *(ss(4, 0, box_(*b_)) for b_ in ((-44, -90, 13, 58), (-84, -84, 24, 9), (72, -92, 20, 9), (124, -92, 14, 36), (0, -148, 62, 7), (-40, -34, 10, 14))), ss(.7, .95, ptt)]) * ss(4.5, 5.6, brook)
path_mask = np.maximum(path_mask, city * (.62 + .38 * ss(-.25, .05, noise(X, Z, 9, 171))))
PORT = []
for nm, qx, qz, _ in PORTALS:
    qy = float(samp(h, np.array([[qx, qz]]))[0]); d = np.hypot(X - qx, Z - qz); f = ss(12, 5.5, d); h = h * (1 - f) + qy * f
    path_mask = np.maximum(path_mask, ss(5.5, 4.2, d) * (nm != "Bibir Kawah")); PORT.append([nm, round(qx, 2), round(qy, 2), round(qz, 2)])
top = ss(15, 11, np.hypot(X - PX, Z - PZ)); h = h * (1 - top) + plat * top
for m in (paddy, tilled, canal): m *= 1 - path_mask

CASC = []
def cascade(pts, w, step, n=220):
    """stream stepping down the slope: carve a terraced bed and record the water line"""
    global h
    p = curve(pts, n); y = np.minimum.accumulate(gaussian_filter1d(samp(h, p), 3, mode="nearest")); f = y / step; k = np.floor(f); ys = np.minimum.accumulate((k + ss(.0, .32, f - k)) * step); ys = np.maximum(ys, L0 - .1); ys = np.minimum(ys, y + .4)
    d, i = dist_poly(p[:, 0], p[:, 1]); g = ss(w * 1.9 + 1.5, w * .8, d); h = h * (1 - g) + (ys[i] - .35 * ss(w * 1.2, w * .5, d)) * g; CASC.append((p, ys, w)); return d
wetc = np.full((N, N), 1e9)
for pts, w, st in (([[380, -78], [388, -84], [396, -91], [404, -99], [412, -105]], 3.4, 4.2), ([[376, -88], [384, -96], [393, -105], [402, -112]], 2.4, 3.6), ([[384, -70], [394, -75], [405, -83], [414, -92]], 1.8, 3.0),
                   ([[34, -304], [50, -278], [64, -250], [74, -222], [82, -190], [84, -170]], 5.0, 15.), (SPRS[0][::20], 3.6, 12.)): wetc = np.minimum(wetc, cascade(pts, w, st) - w)
soft = gaussian_filter(h, .7); near = ((edge < 30) & river | (np.abs(pn - 1) < .3)) & (tb > 1.1) & (np.abs(X - TWX) > TWA + 8); h = np.where(near, soft, h)
h = np.where(river & (edge < -.6), np.minimum(h, wmin - .3), h)
gy, gx = np.gradient(h, CELL); slope = np.hypot(gx, gy)
wet = np.clip(ss(8, 0, edge) * river + ss(1.12, 1.0, pn) , 0, 1) * (tb > 1.05); wet = np.maximum(wet, .55 * ss(2.5, 0, wetc)); mossy = near_c * ss(2.6, 1.6, cvq); wet = np.where(cvq < 1.0, np.maximum(wet, near_c * 1.), wet)
forest = np.clip(ss(-.15, .35, fbm(X, Z, 120, 4, o=91)) * .75 + .45 * ss(.05, .5, fl) * ss(1., .8, fl) + .35 * (drop > .5) + .4 * ss(.25, .6, hills), 0, 1) * ss(1.5, .7, slope) * (1 - wet) * (1 - path_mask)
forest *= ss(5, 22, edge) * ss(-34, -80, sd) * (1 - np.clip(fblend * 1.3, 0, 1)) * ss(VR + 2, VR + 14, vq) * ss(1.08, 1.4, tb) * ss(MR + 2, MR + 26, mq) * ss(28, 50, np.hypot(X - PX - 10, Z - PZ + 8)) * ss(430, 330, h) * (1 - ash) * ss(110, 150, vr)
forest = np.maximum(forest, ktop * ss(1.75, 1.15, slope) * .98 * (1 - path_mask))
h = np.clip(h, HMIN + .01, HMAX - .01)

# --- bake light --------------------------------------------------------------------------------
# sun arc: rises behind the volcano, leans west at noon, sets over the sea
SET = np.array([.46, 0, .89]); SET /= np.linalg.norm(SET)
TOP = np.array([-.89 * .50, .866, .46 * .50]); TOP /= np.linalg.norm(TOP)
ARC = np.linspace(8, 172, 9)
sun_at = lambda deg: -SET * np.cos(np.radians(deg)) + TOP * np.sin(np.radians(deg))


@nb.njit(parallel=True, cache=False)
def bake(h, cell, sx, sz, tan):
    """shadow height (point is lit when y > value) and hemispheric sky visibility, at half resolution"""
    N = h.shape[0]; M = N // 2; S = np.empty((M, M)); A = np.empty((M, M))
    def at(y, x):
        y = min(max(y, 0.), N - 1.001); x = min(max(x, 0.), N - 1.001); i, j = int(y), int(x); u, v = y - i, x - j
        return (h[i, j] * (1 - v) + h[i, j + 1] * v) * (1 - u) + (h[i + 1, j] * (1 - v) + h[i + 1, j + 1] * v) * u
    for i in nb.prange(M):
        for j in range(M):
            y, x = i * 2 + .5, j * 2 + .5; best = -50.; t = 1.5
            while t < 420:
                best = max(best, at(y + sz * t, x + sx * t) - t * cell * tan); t += 1. + t * .012
            S[i, j] = best; o = at(y, x) + 1.; acc = 0.
            for k in range(12):
                a = k * np.pi / 6; m = 0.; t = 1.5
                while t < 90:
                    m = max(m, (at(y + np.sin(a) * t, x + np.cos(a) * t) - o) / (t * cell)); t *= 1.35
                acc += 1 - m / np.sqrt(1 + m * m)
            A[i, j] = acc / 12
    return S, A


half2 = lambda a: a.reshape(N // 2, 2, N // 2, 2).mean((1, 3))
u8 = lambda a: (np.clip(a, 0, 1) * 255).round().astype(np.uint8)
((h - HMIN) / (HMAX - HMIN) * 65535).round().astype("<u2").tofile(f"{OUT}/height.bin")
layers = []
for deg in ARC:
    d = sun_at(deg); lh = np.hypot(d[0], d[2]); SH, AO = bake(h, CELL, d[0] / lh, d[2] / lh, d[1] / lh)
    layers.append(u8(np.sqrt((np.clip(gaussian_filter(SH, .6) - half2(h), -12, 212) + 12) / 224)))
np.stack(layers).tofile(f"{OUT}/shadow.bin")  # rel = (v/255)^2 * 224 - 12 metres above ground
np.dstack([u8(half2(path_mask)), u8(half2(wet)), u8(half2(forest)), u8(AO)]).tofile(f"{OUT}/mask.bin")
np.dstack([u8(np.maximum(paddy, canal)), u8(np.maximum(tilled, canal))]).tofile(f"{OUT}/farm.bin")
fk = ss(9, -1, edge) * river * ss(.55, 1.05, pn)
np.dstack([u8(half2(FXm * fk) * .5 + .5), u8(half2(FZm * fk) * .5 + .5), u8(half2(ash)), u8(half2(np.maximum(np.maximum(ss(MR + 4, MR - 2, mq), ss(1.08, 1.0, tb)), city)))]).tofile(f"{OUT}/flow.bin")

r3 = lambda a: [round(float(v), 2) for v in np.ravel(a)]
pl = lambda p, k=6: dict(x=r3(p[::k, 0]), z=r3(p[::k, 1]))
def crossing(p, q):  # path over channel -> bridge x, z, yaw (path heading), channel level
    d = np.hypot(p[:, None, 0] - q[None, :, 0], p[:, None, 1] - q[None, :, 1]); i = np.unravel_index(d.argmin(), d.shape)[0]
    t = p[min(i + 4, len(p) - 1)] - p[max(i - 4, 0)]; return r3([*p[i], np.arctan2(t[0], t[1]), level(p[i, 1])])
half_s = [i for i in range(len(S)) if S[i, 1] < 640]; 
lz = np.arange(-330, 1101, 1.0)
json.dump(dict(
    n=N, size=SIZE, hmin=HMIN, hmax=HMAX, sea=SEA, sunSet=r3(SET), sunTop=r3(TOP), arc=r3(ARC),
    level=r3(level(lz)), levelZ0=-330, fallsZ=FALLS_Z, channels=[dict(**pl(p, 3), w=r3(w(p[::3, 1]))) for p, w in CH],
    lakes=[[*l[:4], L0] for l in LAKES], volcano=r3([*VOLC, RIM, LAVA]), springs=[pl(p, 10) for p in SPRS],
    pavilion=r3([PX, plat, PZ]), cave=r3([C[-1, 0], CAVE_Y, C[-1, 1], -np.pi / 2]), village=r3([VX, VZ, VR, VY, np.pi]), town=r3([TWX, TWZ, TWA, TWB, TY]),
    fields=[r3(f[:4]) for f in fields], farms=[r3(f[:5]) for f in FARMS], canals=[pl(p, 12) for p, _ in CANALS],
    paths=[pl(p) for p in (A, B, C, S, G_, Wp, H_, V_, *TR)], summit=r3([*PEAK[:1], PY, *PEAK[1:]]), medieval=r3([MX, MZ, MR, MY]), portals=PORT, bridges=[crossing(S[half_s], CH[4][0]), crossing(Wp, CH[0][0]), crossing(Wp, CH[3][0]), crossing(V_, CH[1][0]), crossing(E_, CH[1][0]), crossing(np.array([[60., -92.], [76., -92.], [92., -92.], [108., -92.], [124., -92.]]), BROOK)],
    mist=[r3(k) for k in mist], elven=r3([TX, CY, TERR, TZ, 0]), cove=r3([CVX, L0, CVZ]), tea=r3([TH[0], TH[2], TH[1]]),
    cascades=[dict(x=r3(p[::2, 0]), y=r3(y[::2]), z=r3(p[::2, 1]), w=w) for p, y, w in CASC],
    spawn=[CVX + 6, CVZ + 35], spawnYaw=0.10), open(f"{OUT}/layout.json", "w"), separators=(",", ":"))

if "--preview" in sys.argv:
    from PIL import Image
    up = lambda a: np.kron(a, np.ones((2, 2))); nn = np.dstack([-gx, np.ones_like(gx), -gy]); nn /= np.linalg.norm(nn, axis=2, keepdims=True)
    lit = (np.clip(nn @ sun_at(110), 0, 1) * ss(-1.5, 2.5, h - up(half2(h)) + 1.5 - up((layers[5] / 255.) ** 2 * 224 - 12)) * 1.05 + .34 * up(AO))[..., None]
    mix = lambda c, m, k: c * (1 - m[..., None]) + m[..., None] * np.array(k); g_ = .5 + .5 * fbm(X, Z, 60, 4, o=50)
    c = mix(np.ones((N, N, 3)) * [.50, .56, .30], g_, [.62, .62, .38]); c = mix(c, ss(.3, .7, forest) * .85, [.15, .25, .12]); c = mix(c, ss(.75, 1.15, slope), [.50, .47, .42])
    c = mix(c, ash, [.13, .11, .11]); c = mix(c, ss(5, 2.6, h) * (h > 0) * ss(.5, .2, slope), [.90, .80, .58]); c = mix(c, tilled, [.42, .28, .16]); c = mix(c, np.maximum(paddy, canal), [.45, .62, .58]); c = mix(c, path_mask, [.80, .70, .50])
    c = c * lit; dp = np.clip(-h / 24, 0, 1)[..., None] ** .6; sea_ = np.array([.22, .60, .62]) * (1 - dp) + np.array([.03, .16, .27]) * dp; c = np.where((h < SEA)[..., None], sea_, c)
    c[pn < 1] = [.05, .22, .30]; c[(h < wl) & (edge < 3) & river & (pn >= 1) & (h > SEA)] = [.16, .46, .52]; c = mix(c, ss(50, 42, vr), [1.5, .42, .06])
    im = Image.fromarray((np.clip(c, 0, 1) ** (1 / 1.7) * 255).astype(np.uint8)); im.save(f"{OUT}/preview.png"); im.crop((212, 300, 812, 1000)).resize((1200, 1400), 3).save(f"{OUT}/preview_zoom.png")
    print("summit", PEAK, PY, "ocean share", round(float((h < SEA).mean()), 3), "peak", round(float(h.max())), "cave", C[-1], CAVE_Y, "bridges", [crossing(S[half_s], CH[4][0]), crossing(Wp, CH[0][0]), crossing(Wp, CH[3][0]), crossing(V_, CH[1][0])])
