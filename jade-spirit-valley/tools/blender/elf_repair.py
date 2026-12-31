"""Repair the elf: rebuild the hip where the hand rested on it, clear the palm, give the staff its own mesh and bone, add a finger hinge
and the face overlay that carries expressions.
usage: python elf_repair.py <elf.glb from retarget.py> <out.glb> [--keep-face]"""
import sys
from pathlib import Path
import numba as nb
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from matplotlib.path import Path as Poly
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter
from scipy.spatial import Delaunay, cKDTree

sys.path.insert(0, str(Path(__file__).parent))
from skinned import Glb  # noqa: E402
import elf_face  # noqa: E402

SRC, OUT = [a for a in sys.argv[1:] if not a.startswith('--')]
g = Glb(SRC); prim = g.j["meshes"][0]["primitives"][0]; at = prim["attributes"]
V, N, UV = (g.read(at[k]).astype(float) for k in ("POSITION", "NORMAL", "TEXCOORD_0")); J0, W0 = g.read(at["JOINTS_0"]), g.read(at["WEIGHTS_0"]).astype(float)
F = g.read(prim["indices"]).reshape(-1, 3).astype(int); skin = g.j["skins"][0]; nodes = g.j["nodes"]
names = [nodes[i]["name"][5:] for i in skin["joints"]]; B = len(names) + 2; ID = {n: i for i, n in enumerate(names)} | {"Staff": B - 2, "LeftFingers": B - 1}
full = np.zeros((len(V), B)); np.add.at(full, (np.arange(len(V))[:, None], J0), W0)
album = np.asarray(g.image(1).convert("RGB")).copy(); H, W = album.shape[:2]
w = lambda *n: full[:, [ID[x] for x in n]].sum(1)
unit = lambda v: v / np.linalg.norm(v)
length = lambda P: np.linalg.norm(P[F] - P[F][:, [1, 2, 0]], axis=2).sum(1)
C = V[F].mean(1); stretched = length(UV) / length(V) < .12          # faces the rig script stitched in carry no texture area
drop = np.zeros(len(F), bool)


@nb.njit
def rast(P, uv, F, S, buf, z, im, who):
    h, w = im.shape[:2]
    for t in range(len(F)):
        a, b, c = F[t]; ax, ay, bx, by, cx, cy = P[a, 0], P[a, 1], P[b, 0], P[b, 1], P[c, 0], P[c, 1]; ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if ar == 0: continue
        for y in range(max(0, int(min(ay, by, cy))), min(S - 1, int(max(ay, by, cy)) + 1) + 1):
            for x in range(max(0, int(min(ax, bx, cx))), min(S - 1, int(max(ax, bx, cx)) + 1) + 1):
                l1 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / ar; l2 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / ar; l3 = 1 - l1 - l2
                if l1 < 0 or l2 < 0 or l3 < 0: continue
                d = l1 * P[a, 2] + l2 * P[b, 2] + l3 * P[c, 2]
                if d <= z[y, x]: continue
                z[y, x] = d; who[y, x] = t; u = min(max((l1 * uv[a, 0] + l2 * uv[b, 0] + l3 * uv[c, 0]) * w - .5, 0.), w - 1.001); v = min(max((l1 * uv[a, 1] + l2 * uv[b, 1] + l3 * uv[c, 1]) * h - .5, 0.), h - 1.001)
                i, j = int(v), int(u); fv, fu = v - i, u - j
                for k in range(3): buf[y, x, k] = (im[i, j, k] * (1 - fu) + im[i, j + 1, k] * fu) * (1 - fv) + (im[i + 1, j, k] * (1 - fu) + im[i + 1, j + 1, k] * fu) * fv


def look(Q, R, faces, S=900):
    """orthographic albedo picture of `faces`; Q in metres, x right, y up, z towards the viewer"""
    P = np.c_[(Q[:, 0] + R) / (2 * R) * S, (R - Q[:, 1]) / (2 * R) * S, Q[:, 2]]; b = np.zeros((S, S, 3)); z = np.full((S, S), -9.); who = np.full((S, S), -1)
    rast(P, UV, F[faces], S, b, z, album, who); return b, who


_, weld = np.unique(np.round(V, 5), axis=0, return_inverse=True); weld = weld.ravel()


def patch(Q, n, ux, uy, o, left, close, pick, R, reach, top, bulge=0.):
    """close the opening in `left` that `pick` accepts with a smooth sheet through its surroundings; drops what floats inside it"""
    global drop
    E = np.sort(np.r_[weld[F[left]][:, [0, 1]], weld[F[left]][:, [1, 2]], weld[F[left]][:, [2, 0]]], 1); key, cnt = np.unique(E, axis=0, return_counts=True)
    first = np.full(weld.max() + 1, -1); first[weld[::-1]] = np.arange(len(V))[::-1]; link = {}
    for a, b in key[cnt == 1]: link.setdefault(a, []).append(b); link.setdefault(b, []).append(a)
    loops, seen = [], set()
    for a in link:                                                                        # walk the open edges, keep the longest loop
        if a in seen: continue
        loop, cur = [a], a; seen.add(a)
        while (nx := next((b for b in link[cur] if b not in seen), None)) is not None: loop.append(nx); seen.add(nx); cur = nx
        loops.append(loop)
    rim = first[max((l for l in loops if pick(Q[first[l]][:, :2])), key=len)]; ring = Poly(Q[rim][:, :2]); print("rim", len(rim), sorted((len(l) for l in loops), reverse=True)[:5])
    drop |= close & left & ring.contains_points(Q[F].mean(1)[:, :2]) if not bulge else False; left = left & ~drop
    grid = np.stack(np.meshgrid(np.arange(-R, R, .0055), np.arange(-R, R, .0055)), -1).reshape(-1, 2); grid = grid[ring.contains_points(grid) & (cKDTree(Q[rim][:, :2]).query(grid)[0] > .0035)]
    clean = np.unique(F[left & close]); d = cKDTree(Q[rim][:, :2]).query(Q[clean][:, :2])[0]; clean = clean[(d < reach) & (Q[clean][:, 1] < top)]; clean = rim if bulge else np.unique(np.r_[clean[::2], rim]); _, u = np.unique(np.round(Q[clean][:, :2], 4), axis=0, return_index=True); clean = clean[u]
    depth = RBFInterpolator(Q[clean][:, :2], Q[clean][:, 2], smoothing=2e-5, kernel="thin_plate_spline", neighbors=min(len(clean), 140))
    m = len(rim); cuts = [(i, (i + 1) % m, k / c) for i in range(m) if (c := int(np.ceil(np.linalg.norm(Q[rim[i]] - Q[rim[(i + 1) % m]]) / .0022))) > 1 for k in range(1, c)]; ia, ib, f = (np.array(x) for x in zip(*cuts))      # split long rim edges so that the triangulation keeps them
    mid = lambda X: X[rim[ia]] * (1 - f[:, None]) + X[rim[ib]] * f[:, None]
    P2 = np.r_[Q[rim][:, :2], mid(Q)[:, :2], grid]; T = Delaunay(P2).simplices; T = T[ring.contains_points(P2[T].mean(1))]
    z = depth(grid) + bulge * np.clip(cKDTree(P2[:m + len(f)]).query(grid)[0] / .012, 0, 1); Vp = np.r_[V[rim], mid(V), o + grid @ np.stack([ux, uy]) + z[:, None] * n]
    flip = np.einsum("ij,j->i", np.cross(Vp[T[:, 1]] - Vp[T[:, 0]], Vp[T[:, 2]] - Vp[T[:, 0]]), n) < 0; T[flip] = T[flip][:, ::-1]
    Np = np.zeros_like(Vp); fn = np.cross(Vp[T[:, 1]] - Vp[T[:, 0]], Vp[T[:, 2]] - Vp[T[:, 0]]); [np.add.at(Np, T[:, k], fn) for k in range(3)]; Np /= np.linalg.norm(Np, axis=1, keepdims=True) + 1e-12
    if not bulge: Np[:m] = N[rim]; Np[m:m + len(f)] = mid(N); Np /= np.linalg.norm(Np, axis=1, keepdims=True)
    dd, ii = cKDTree(V[clean]).query(Vp, 6); ww = 1 / (dd + 1e-4); Wp = (full[clean][ii] * ww[..., None]).sum(1) / ww.sum(1)[:, None]; Wp[:m] = full[rim]; Wp[m:m + len(f)] = mid(full); return Vp, Np, P2, T, Wp


def settle(q, r, but, passes=4):
    """give skin, lining and cloth around a joint one smooth field of weights, so that no layer pokes through another when it bends"""
    dq = np.linalg.norm(V - q, axis=1); near = np.where((dq < r) & (full[:, [ID[k] for k in but]].sum(1) < .3))[0]; tree = cKDTree(V[near]); keep = 1 - np.clip((dq[near] - r * .58) / (r * .4), 0, 1); keep = (keep * keep * (3 - 2 * keep))[:, None]
    dd, ii = tree.query(V[near], 90, workers=-1); ww = np.exp(-(dd / .016) ** 2)[..., None]
    for _ in range(passes): full[near] = full[near] * (1 - keep) + keep * (full[near][ii] * ww).sum(1) / ww.sum(1)


def grow(pic, ok, sizes=(8, 24, 70, 200)):
    """fill a picture from the pixels that are right"""
    acc, wt = np.zeros_like(pic), np.zeros(pic.shape[:2])
    for i, sg in enumerate(sizes): k = 100. ** -i; acc += k * np.stack([gaussian_filter(pic[..., c] * ok, sg) for c in range(3)], -1); wt += k * gaussian_filter(ok.astype(float), sg)
    return acc / (wt[..., None] + 1e-12)


# ---- palm: the footprint was closed with one sheet across all fingers, the hand below it is complete ------------------------------
hand = w("LeftForeArm", "LeftHand") > .5
drop |= stretched & hand[F].all(1) & (C[:, 1] > 1.03) & (C[:, 1] < 1.14)

HX = unit(np.cross([0, 1, 0], [-.5, -.3, -.8])); HN = unit(np.array([-.5, -.3, -.8])); HY = np.cross(HN, HX); HO = np.array([.105, 1.086, .138])
Qh = np.c_[(V - HO) @ HX, (V - HO) @ HY, (V - HO) @ HN]; lefthand = hand[F].any(1) & ~drop & (np.abs(Qh[F][:, :, 0]) < .1).all(1)
palm = patch(Qh, HN, HX, HY, HO, lefthand, lefthand, lambda r: np.abs(r.mean(0)).max() < .06, .09, .03, 9, .003); hpic, hwho = look(Qh, .09, lefthand)
hx_ = np.mgrid[:900, :900][1] / 900 * .18 - .09; hs = (hpic.max(2) - hpic.min(2)) / (hpic.max(2) + 1); hl = hpic @ [.3, .59, .11]; front = distance_transform_edt(hwho >= 0) > 4
glove = grow(hpic, front & (hl < 75) & (hx_ < -.012)); flesh = grow(hpic, front & (hl > 135) & (hs > .16) & (hs < .42) & (hx_ > -.006)); q = np.clip((hx_ + .0125) / .002, 0, 1)[..., None]; hpaint = glove * (1 - q) + flesh * .97 * q; hpaint *= 1 - .35 * np.exp(-((hx_ + .0125) / .0016) ** 2)[..., None]

# ---- hip: new surface through the clean surroundings, painted as suit, seam and skin ----------------------------------------------
n = unit(np.array([.74, .30, .60])); ux = unit(np.cross([0, 1, 0], n)); uy = np.cross(n, ux); o = np.array([.092, 1.086, .138]); R, S = .09, 900
plane = lambda p: np.c_[(p - o) @ ux, (p - o) @ uy, (p - o) @ n]
px = lambda p: (np.asarray(p, float) / S * 2 * R - R) * [1, -1]
Q = plane(V); body = ~(w("LeftArm", "LeftForeArm", "LeftHand") > .3)[F].any(1) & ~(w("Head", "Hair1", "Hair2") > .1)[F].any(1)
hole = Poly(px([(140, 350), (180, 235), (240, 190), (330, 172), (420, 165), (520, 172), (600, 215), (660, 285), (712, 330), (722, 370), (700, 430), (790, 540), (812, 620), (770, 720), (700, 770), (655, 800), (600, 700), (520, 632), (430, 602), (330, 602), (250, 712), (225, 700), (165, 582), (128, 500)]))
gone = body & hole.contains_points(Q[F].mean(1)[:, :2]) & (Q[F].mean(1)[:, 2] > -.06); drop |= gone
settle(np.array([.13, .95, .02]), .24, ("LeftHand", "LeftForeArm", "LeftFingers", "RightHand", "Hair1", "Hair2"))
Vp, Np, P2, T, Wp = patch(Q, n, ux, uy, o, left := body & ~drop, body & (Q[F].mean(1)[:, 2] > -.075), lambda r: np.linalg.norm(r.mean(0)) < .06, R, .035, .042)
close = body & (Q[F].mean(1)[:, 2] > -.075); left &= ~drop
pic, who = look(Q, R, left & close); lum = pic @ [.3, .59, .11]; mx, mn = pic.max(2), pic.min(2); sat = (mx - mn) / (mx + 1)
seam = np.array([(96, 960), (97, 890), (103, 780), (117, 680), (150, 555), (180, 440), (216, 345), (268, 270), (342, 228), (430, 214), (520, 226), (605, 272), (684, 320), (760, 343), (850, 380), (920, 428)], float)
from scipy.interpolate import splev, splprep  # noqa: E402
sm = np.array(splev(np.linspace(0, 1, 900), splprep(seam.T, s=60)[0])).T
yy, xx = np.mgrid[:S, :S]; suit = np.ones((S, S), bool); im = Image.new("L", (S, S)); ImageDraw.Draw(im).polygon([tuple(p) for p in sm] + [(920, 960)], fill=255); suit = np.asarray(im) < 128
valid = (who >= 0) & (distance_transform_edt(~((who < 0))) >= 0); rimd = distance_transform_edt(who >= 0); valid = (who >= 0) & (rimd > 5)
paint = np.zeros_like(pic)
for cls, ok in ((suit, valid & suit & (sat < .16) & (lum > 120)), (~suit, valid & ~suit & (sat > .13) & (lum > 110) & (yy > 330))):
    paint[cls] = grow(pic, ok)[cls]
ds = np.minimum(distance_transform_edt(suit), distance_transform_edt(~suit) + 0) ; ds = np.where(suit, distance_transform_edt(suit), distance_transform_edt(~suit))
paint *= (1 - .10 * np.exp(-(ds / 16) ** 2))[..., None]; k = np.where(suit, np.exp(-((ds - 5) / 3.5) ** 2) * .35, 0) ; paint = paint * (1 - k[..., None]) + 236 * k[..., None]
k = np.exp(-(ds / 2.6) ** 2)[..., None] * .8; paint = paint * (1 - k) + np.array([112, 78, 80]) * k
inside = np.clip(rimd / 9, 0, 1) * (who >= 0); inside = inside * np.where(np.isin(np.arange(S * S).reshape(S, S), np.flatnonzero(valid)), 1, 0); inside = gaussian_filter(inside, 1.5) * (who >= 0)
paint = paint * (1 - inside[..., None]) + pic * inside[..., None]
tile = Image.fromarray(paint.clip(0, 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS)
uvp = np.c_[(P2[:, 0] + R) / (2 * R), (R - P2[:, 1]) / (2 * R)] * .5; uvh = np.c_[(palm[2][:, 0] + .09) / .18, (.09 - palm[2][:, 1]) / .18] * .5 + [0, .5]

# ---- places the source texture never saw (inner arm, lining of the cape): repaint from the nearest clean cloth or skin -------------------
fc = np.stack([(UV[F] * [W, H]).mean(1) * .4 + UV[F][:, k] * [W, H] * .6 for k in range(3)] + [(UV[F] * [W, H]).mean(1)], 1).astype(int).clip(0, [W - 1, H - 1]); tint = album[fc[..., 1], fc[..., 0]].astype(float).mean(1)
def hsv(c): mx, mn = c.max(-1), c.min(-1); d = mx - mn + 1e-6; return np.where(mx == c[..., 0], ((c[..., 1] - c[..., 2]) / d) % 6, np.where(mx == c[..., 1], (c[..., 2] - c[..., 0]) / d + 2, (c[..., 0] - c[..., 1]) / d + 4)) * 60, d / (mx + 1), mx
hue, sa, va = hsv(tint); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
sh, elb, wri = [g.world()[skin["joints"][ID[k]]][:3, 3] for k in ("LeftArm", "LeftForeArm", "LeftHand")]
def axis(P, a, b): d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(P - a - t[:, None] * d, axis=1), t
d1, t1 = axis(C, sh, elb); d2, t2 = axis(C, elb, wri); limb = np.minimum(d1, d2); soft = w("Hair1", "Hair2", "Head")[F].max(1) < .05
arm = (w("LeftArm", "LeftForeArm") > .5)[F].all(1)
flesh_ = arm & (limb < .052) & (va > 120) & ~((hue > 80) & (hue < 190)) & ((d1 < d2) | (t2 < .52)); outer = (fn @ np.array([.85, 0, .52])) > .15; good = flesh_ & outer & (sa > .16) & (sa < .36) & (hue < 24)
rs, re_, rw = [g.world()[skin["joints"][ID[k]]][:3, 3] for k in ("RightArm", "RightForeArm", "RightHand")]; neck = g.world()[skin["joints"][ID["Neck"]]][:3, 3]
other = np.minimum(axis(C, rs, re_)[0], axis(C, re_, rw)[0]); throat = np.hypot(C[:, 0] - neck[0], C[:, 2] - neck[2]) < .07; hair = (w("Hair1", "Hair2", "Head"))[F].mean(1)
trunk = (C[:, 1] < 1.38) & (((C[:, 0] / .150) ** 2 + ((C[:, 2] - .0) / .098) ** 2) < 1) | (C[:, 1] < 1.10) & (hair < .5)
cloth = ~drop & (hair < .45) & (C[:, 1] > 1.04) & (C[:, 1] < 1.56) & (C[:, 2] < .035) & (limb > .046) & (other > .050) & ~throat & ~trunk & ((C[:, 2] < -.02) | (np.abs(C[:, 0]) > .13)) & (w("LeftHand", "RightHand", "LeftFingers", "LeftForeArm", "RightForeArm")[F].max(1) < .1)
spots = hsv(album[fc[..., 1], fc[..., 0]].astype(float)); leaf = (spots[0] > 85) & (spots[0] < 190) & (spots[1] > .2); odd = (~leaf) & (spots[2] > 48) & ((spots[1] > .1) | (spots[2] < 150))
green = cloth & leaf.all(1) & (va > 40); tan = cloth & odd.any(1) & (cKDTree(C[green]).query(C)[0] < .05)
relief = np.asarray(g.image(0).convert("RGB")).copy(); taken = np.zeros((H, W), bool)
def uvmask(m):
    im = Image.new("1", (W, H)); dr = ImageDraw.Draw(im); [dr.polygon([tuple(p) for p in q], fill=1, outline=1) for q in UV[F[m]] * [W, H]]; return np.asarray(im)
def repaint(m, src, k, shade=1.):
    vs = np.unique(F[m]); dd, ii = cKDTree(C[src]).query(V[vs], k); ww = 1 / (dd + .004); col = np.zeros((len(V), 3)); col[vs] = (tint[src][ii] * ww[..., None]).sum(1) / ww.sum(1)[:, None] * shade
    P = np.c_[UV * [W, H], np.zeros(len(V))]; b = np.zeros((W, W, 3)); z = np.full((W, W), -9.); who = np.full((W, W), -1); rast(P, col[:, :2] / 256, F[m], W, b, z, ramp, who); b2 = np.zeros((W, W, 3)); z[:] = -9; rast(P, np.c_[col[:, 2] / 256, np.zeros(len(V))], F[m], W, b2, z, ramp, who); b[..., 2] = b2[..., 0]
    far, near_ = distance_transform_edt(who < 0, return_indices=True); hit = (far < 4) & ~binary_dilation(uvmask(~drop & ~m), iterations=2); b = b[near_[0], near_[1]]; album[hit] = b[hit].clip(0, 255); relief[hit] = [128, 128, 255]; print("repaint", int(m.sum()), "faces,", int(hit.sum()), "texels, shared", int(((who >= 0) & ~hit).sum()))
ramp = np.zeros((256, 256, 3), np.uint8); ramp[..., 0] = np.arange(256)[None]; ramp[..., 1] = np.arange(256)[:, None]
repaint(flesh_ & ~good & ~drop, good, 40, .97); repaint(tan, green, 14, .92)
back = np.where(~drop & ~trunk & (C[:, 1] > .98) & (C[:, 1] < 1.52) & (C[:, 2] < .0) & (limb > .046) & (other > .05) & ~throat & (hair + w("Spine1", "Spine", "LeftClav", "RightClav", "Neck")[F].mean(1) > .3) & (sa + (va < 150) > .1))[0]; blond = (spots[0] > 21) & (spots[0] < 50) & (spots[1] > .14) & (spots[1] < .55) & (spots[2] > 105)
dark = spots[2] < 62; vote = np.where((leaf | dark)[back].all(1), 1., np.where(blond[back].all(1), -1., 0.)); sure = vote.copy(); dd, ii = cKDTree(np.c_[C[back], fn[back] * .022]).query(np.c_[C[back], fn[back] * .022], 60, workers=-1); ww = np.exp(-(dd / .02) ** 2)      # cloth or hair: ask the neighbours that face the same way
for _ in range(12): vote = (vote[ii] * ww).sum(1) / ww.sum(1) * .85 + sure * .15
odd_ = np.zeros(len(F), bool); fair = odd_.copy(); leafy = odd_.copy(); fair[back[(vote < -.1) & (sure < 0)]] = True; leafy[back[(vote > .1) & leaf[back].all(1)]] = True
m = odd_.copy(); m[back[(vote < 0) & ~blond[back].all(1)]] = True; repaint(m, fair, 40, .86); m = odd_.copy(); m[back[(vote >= 0) & ~(leaf | dark)[back].all(1)]] = True; repaint(m, leafy, 20, .92)
hc = (C - HO) @ HX; mitt = hand[F].all(1) & ~drop & (np.abs((C - HO) @ HY) < .09); skinny = mitt & (hc > -.010) & (hc < .1); back = skinny & (fn @ HN < -.15) & (hue < 22) & (sa > .18) & (sa < .42) & (va > 150); repaint(skinny & ~back, back, 30, .95)
cuff = mitt & (hc < -.0145) & (hc > -.07); black = cuff & (va < 85); repaint(cuff & ~black, black, 10)

# ---- staff: lathe with the measured profile, eight flutes, bronze ferrules ---------------------------------------------------------
AC, AX = np.array([-.2799, .7795, .1312]), unit(np.array([-.0323, .9992, .0228])); GRIP = .595
t = (V - AC) @ AX; rad = np.linalg.norm(V - AC - t[:, None] * AX, axis=1); fist = (t > .50) & (t < .655)
rod = (w("RightHand") > .5) & np.where(fist, rad < .0162, rad < .045); drop |= (rod[F].sum(1) >= 2) & (w("RightHand") > .5)[F].all(1)
drop |= ((w("RightHand") > .5)[F].all(1)) & (~fist)[F].all(1) & (rad[F] < .06).all(1)
prof = [(-.780, .0), (-.772, .006), (-.752, .0145), (-.728, .021), (-.700, .030), (-.688, .0350), (-.678, .0350), (-.668, .019), (-.652, .0172), (-.640, .0196), (-.632, .0196), (-.626, .0156), (-.02, .0153), (.35, .0156), (.905, .0156), (.911, .0188), (.930, .0190), (.937, .0166), (.950, .0168), (.966, .0238), (.976, .0246), (.990, .015), (1.004, .006), (1.012, .0)]
K = 16; e1 = unit(np.cross(AX, [0, 0, 1])); e2 = np.cross(AX, e1); Vs, Us = [], []
for h, r in prof:
    metal = h < -.62 or h > .904
    for k in range(K + 1):
        a = 2 * np.pi * k / K; q = r * (1 if metal or k % 2 == 0 else .88); Vs.append(AC + AX * h + (e1 * np.cos(a) + e2 * np.sin(a)) * q); Us.append((.5 + .5 * (.02 + .96 * k / K), .5 * (.02 + .96 * (1.012 - h) / 1.792)))
Vs, Us = np.array(Vs), np.array(Us); Fs = np.array([(i * (K + 1) + k + a, i * (K + 1) + k + b, i * (K + 1) + k + c) for i in range(len(prof) - 1) for k in range(K) for a, b, c in ((0, 1, K + 1), (1, K + 2, K + 1))])
Ns = np.zeros_like(Vs); fn = np.cross(Vs[Fs[:, 1]] - Vs[Fs[:, 0]], Vs[Fs[:, 2]] - Vs[Fs[:, 0]]); [np.add.at(Ns, Fs[:, k], fn) for k in range(3)]
for i in range(len(prof)): Ns[i * (K + 1)] = Ns[i * (K + 1) + K] = Ns[i * (K + 1)] + Ns[i * (K + 1) + K]
Ns /= np.linalg.norm(Ns, axis=1, keepdims=True) + 1e-12
if ((Vs - AC - ((Vs - AC) @ AX)[:, None] * AX) * Ns).sum() < 0: Fs = Fs[:, ::-1]; Ns = -Ns
Ns[:K + 1] = -AX; Ns[-K - 1:] = AX
sy, sx = np.mgrid[:512, :512]; hh = 1.012 - (sy / 511 - .02) / .96 * 1.792; r = np.random.default_rng(3); grain = gaussian_filter(r.normal(0, 1, (512, 512)), (26, .8)); grain /= grain.std()
wood = np.array([50, 43, 42]) * (1 + .16 * grain[..., None]) * (1 + .30 * np.cos((sx / 511 - .02) / .96 * 2 * np.pi * 8))[..., None]; metal = (hh < -.626) | (hh > .905); bronze = np.array([128, 98, 64]) * (1 + .10 * grain[..., None])
for e in (-.690, -.672, -.645, -.63, .909, .934, .955, .982): bronze = bronze * (1 - .45 * np.exp(-((hh - e) / .003) ** 2))[..., None]
rodtex = np.where(metal[..., None], bronze, wood).clip(0, 255).astype(np.uint8)
low = np.asarray(Image.fromarray(hpaint.clip(0, 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS)); sheet = np.concatenate([np.concatenate([np.asarray(tile), rodtex], 1), np.concatenate([low, low], 1)]); surf = np.zeros_like(sheet); surf[..., 0] = 255; surf[..., 1] = 150; surf[:512, 512:, 1] = np.where(metal, 82, 112); surf[:512, 512:, 2] = np.where(metal, 246, 0)
surf[:512, :512, 1] = np.where(np.asarray(Image.fromarray(suit).resize((512, 512))), 112, 128)

# ---- finger hinge on the left hand ------------------------------------------------------------------------------------------------
knuckle = .014                                                                             # x runs from the wrist to the fingertips
def hinge(P, M):
    f = np.clip(((P - HO) @ HX - knuckle + .009) / .018, 0, 1); f = f * f * (3 - 2 * f) * (M[:, [ID["LeftHand"], ID["LeftForeArm"], ID["LeftFingers"]]].sum(1) > .5); M = M.copy(); move = M[:, ID["LeftHand"]] * f; M[:, ID["LeftFingers"]] += move; M[:, ID["LeftHand"]] -= move; return M
for side in ("Left", "Right"): settle(g.world()[skin["joints"][ID[side + "Arm"]]][:3, 3], .26, ("Hair1", "Hair2", "Head", side + "Hand"))
full = hinge(V, full); hx = (V - HO) @ HX

world = g.world(); joint = {nm: skin["joints"][ID[nm]] for nm in names}
def bone(name, parent, origin, y, x):
    x = unit(x - y * (x @ y)); m = np.eye(4); m[:3, :3] = np.stack([x, y, np.cross(x, y)], 1); m[:3, 3] = origin; l = np.linalg.inv(world[joint[parent]]) @ m; M = l[:3, :3]
    from scipy.spatial.transform import Rotation
    nodes.append(dict(name="bone_" + name, translation=l[:3, 3].tolist(), rotation=Rotation.from_matrix(M).as_quat().tolist())); nodes[joint[parent]].setdefault("children", []).append(len(nodes) - 1); skin["joints"].append(len(nodes) - 1); return np.linalg.inv(m).T.reshape(1, 16)
fd = HX; hv = hand & (np.abs(hx - knuckle) < .004); kn = V[hv].mean(0)
ibm = np.concatenate([g.read(skin["inverseBindMatrices"]).reshape(-1, 16), bone("Staff", "RightHand", AC + AX * GRIP, AX, np.array([1., 0, 0])), bone("LeftFingers", "LeftHand", kn, fd, np.array([0., 1, 0]))]); skin["inverseBindMatrices"] = g.add(ibm, "MAT4")


def four(M):
    k = np.argsort(-M, 1)[:, :4]; x = np.take_along_axis(M, k, 1); return np.where(x > 0, k, 0), x / x.sum(1, keepdims=True)


def pack(V, N, uv, F, M, mat):
    keep = np.unique(F); inv = np.full(len(V), -1); inv[keep] = np.arange(len(keep)); j, x = four(M[keep]); return g.primitive(V[keep], N[keep], uv[keep], inv[F], j, x, mat)


# ---- face overlay ------------------------------------------------------------------------------------------------------------------
x0, y0, half = elf_face.CX, elf_face.CY, elf_face.HALF; front = (w("Head", "Neck") > .6)[F].all(1) & (np.abs(V[F][:, :, 0] - x0) < half).all(1) & (np.abs(V[F][:, :, 1] - y0) < half).all(1) & (C[:, 2] > .02) & ~drop
pic, who = look(np.c_[V[:, 0] - x0, V[:, 1] - y0, V[:, 2]], half, front, 1024); shown = np.flatnonzero(front)[np.unique(who[who >= 0])]
cache = Path(OUT.replace('.glb', '_expr.png')); atlas = Image.open(cache) if '--keep-face' in sys.argv and cache.exists() else elf_face.build(pic); uvf = np.c_[(V[:, 0] - x0 + half) / (2 * half), (y0 + half - V[:, 1]) / (2 * half)]
Image.fromarray(pic.astype(np.uint8)).save(OUT.replace(".glb", "_face.png")); atlas.save(OUT.replace(".glb", "_expr.png"))

staffM = np.zeros((len(Vs), B)); staffM[:, ID["Staff"]] = 1; mats = g.j["materials"]
base = lambda tex, orm: dict(doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=tex), **({"metallicRoughnessTexture": dict(index=orm)} if orm is not None else dict(metallicFactor=0, roughnessFactor=.55))))
mats.append(dict(name="patch", **base(g.texture(Image.fromarray(sheet), 92), g.texture(Image.fromarray(surf), 90)))); mats.append(dict(name="face", alphaMode="BLEND", **base(g.texture(atlas, 92), None)))
g.replace_image(1, Image.fromarray(album), 90); g.replace_image(0, Image.fromarray(relief), 90)
Fb = F[~drop]; mesh = g.j["meshes"][0]; mesh["primitives"] = [pack(V, N, UV, Fb, full, 0), pack(np.r_[Vp, Vs, palm[0]], np.r_[Np, Ns, palm[1]], np.r_[uvp, Us, uvh], np.r_[T, Fs + len(Vp), palm[3] + len(Vp) + len(Vs)], np.r_[Wp, staffM, hinge(palm[0], palm[4])], len(mats) - 2)]
g.j["meshes"].append(dict(name="Face", primitives=[pack(V + N * .0005, N, uvf, F[shown], full, len(mats) - 1)]))
me = next(i for i, x in enumerate(nodes) if x.get("mesh") == 0); nodes.append(dict(name="Face", mesh=1, skin=nodes[me]["skin"])); parent = next((x for x in nodes if me in x.get("children", [])), None)
(parent["children"] if parent else g.j["scenes"][0]["nodes"]).append(len(nodes) - 1)
g.save(OUT); print("faces", len(F), "->", len(Fb), "patch", len(T), "staff", len(Fs), "overlay", len(shown))
