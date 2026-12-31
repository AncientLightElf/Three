"""Weld the Phoenix Flame Dancer, turn her to +Z and tell body, hair, skirt and sleeves apart.
usage: python -I phoenix_segment.py <source.glb> <out.npz>
Labels: 1 body, 2 hair, 3 skirt, 4 sleeves. Every vertex belongs to the seed that is closest along the surface."""
import sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree
sys.path.insert(0, str(Path(__file__).parent))
from skinned import Glb  # noqa: E402

BODY, HAIR, SKIRT, SLEEVE = 1, 2, 3, 4
g = Glb(sys.argv[-2]); V, U, F, base = [], [], [], 0
for m in g.j["meshes"]:
    p = m["primitives"][0]; v = g.read(p["attributes"]["POSITION"]); V.append(v); U.append(g.read(p["attributes"]["TEXCOORD_0"])); F.append(g.read(p["indices"]).reshape(-1, 3).astype(np.int64) + base); base += len(v)
V, U, F = map(np.concatenate, (V, U, F)); im = np.asarray(g.image(0).convert("RGB")); h, w = im.shape[:2]
_, first, weld = np.unique(np.round(V * 32768).astype(np.int64), axis=0, return_index=True, return_inverse=True); weld = weld.ravel(); n = len(first)
c, s = np.cos(np.radians(-95)), np.sin(np.radians(-95)); P = V[first] @ np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]).T
C = im[(U[first, 1] % 1 * h).astype(int).clip(0, h - 1), (U[first, 0] % 1 * w).astype(int).clip(0, w - 1)].astype(float)
corner, F = F, weld[F]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F, corner = F[ok], corner[ok]; x, y, z = P.T

R, G, B = C.T; sat = 1 - C.min(1) / (C.max(1) + 1e-6); hue = np.degrees(np.arctan2(np.sqrt(3) * (G - B), 2 * R - G - B))
cloth = (sat > .62) & (hue < 34); skin = (sat < .5) & (hue < 40) & ~cloth


def circle(q): s = np.linalg.lstsq(np.c_[2 * q, np.ones(len(q))], (q ** 2).sum(1), rcond=None)[0]; return s[:2], np.sqrt(max(s[2] + s[:2] @ s[:2], 0))


def track(p, d, step, count, r):
    """centre line and radius of a limb"""
    p, d, out = np.array(p, float), np.array(d, float) / np.linalg.norm(d), []
    for _ in range(count):
        for _ in range(3):
            u = np.cross(d, [1, 0, .1]); u /= np.linalg.norm(u); v = np.cross(d, u); q = P - p; t = q @ d; m = (np.abs(t) < .004) & (np.linalg.norm(q - t[:, None] * d, axis=1) < r * 1.45); o, rr = circle(np.c_[q[m] @ u, q[m] @ v])
            if np.linalg.norm(o) > .02 or m.sum() < 20: break
            p = p + u * o[0] + v * o[1]
        r = .6 * r + .4 * np.clip(rr, r * .8, r * 1.2); out.append((*p, r))
        if len(out) > 2: e = np.array(out[-1][:3]) - np.array(out[-3][:3]); d = d + e / np.linalg.norm(e); d /= np.linalg.norm(d)
        p = p + d * step
    return np.array(out)


both = lambda a, b: np.r_[a[::-1], b]
LINE = dict(RightLeg=both(track([-.015, -.2, .147], [0, 1, 0], .02, 12, .034), track([-.015, -.22, .147], [.1, -1, 0], .015, 16, .034)), LeftLeg=both(track([-.02, -.2, .026], [0, 1, 0], .02, 12, .034), track([-.02, -.22, .026], [-.1, -1, 0], .015, 16, .034)),
            RightArm=both(track([-.1, .21, .058], [.3, 1, 0], .012, 9, .02), track([-.105, .2, .058], [-.5, -1, .1], .012, 12, .02)), LeftArm=both(track([.093, .21, .003], [-.2, 1, 0], .012, 9, .02), track([.096, .2, .003], [.3, -1, 0], .012, 12, .02)))


def near(line, k, add, cap):
    q = np.concatenate([np.linspace(a, b, 8, endpoint=False) for a, b in zip(line, line[1:])] + [line[-1:]]); d, i = cKDTree(q[:, :3]).query(P); return d < np.minimum(q[i, 3] * k + add, cap)


leg = lambda k, add, cap: near(LINE["RightLeg"], k, add, cap) | near(LINE["LeftLeg"], k, add, cap)
arm = lambda k, add, cap, end=99: near(LINE["RightArm"][:end], k, add, cap) | near(LINE["LeftArm"][:end], k, add, cap)
ax, legs = np.abs(x), leg(1.16, .002, .06) & (y < 0); feet = (y < -.34) & (np.minimum(np.hypot(x - .03, z - .165), np.hypot(x + .068, z - .02)) < .065) & ~((hue < 30) & (sat > .6) & (z < -.03))
S = np.zeros(n, int)
S[legs | feet | (arm(1.12, .002, .03, 15) & ~cloth & (y < .29))] = BODY
S[skin & (((ax < .09) & (y > .1) & (y < .33) & (z > -.01)) | ((y > .33) & (z > .02) & (ax < .06)) | ((ax > .17) & (y > .03) & (y < .15)))] = BODY
S[(y > .45) | ((z < -.045) & (y > .12) & (y < .36) & (ax < .12)) | ((y > .13) & (ax > .2))] = HAIR
S[(y < -.07) & (y > -.33) & ~leg(1.3, .012, .07) & ~feet & (ax < .13) & (z > -.12)] = SKIRT
S[(ax > .16) & (y < 0) & (y > -.12)] = SLEEVE
S[(y < .12) & (y > .045) & cloth & (np.hypot(x + .01, z - .06) < .13) & (ax < .12) & (z < .12)] = SKIRT
S[cloth & (y < .24) & (y > 0) & (z > -.055) & (((ax > .085) & (y > .14)) | (x > .115) | (x < -.16) | ((x < -.125) & (z > .06) & (y > .085)))] = SLEEVE
S[cloth & (y < .05) & (y > -.33) & (ax < .13) & ~((x < -.13) & (z < 0)) & (S != SLEEVE) & ~legs] = SKIRT
S[(hue > 30) & (y < .02) & (y > -.08) & (z > .1) & (np.abs(x + .095) < .03)] = SKIRT
E = np.unique(np.sort(np.r_[F[:, :2], F[:, 1:], F[:, [2, 0]]], 1), axis=0); kind = np.where(cloth, 2, np.where(skin, 0, 1))
far = np.linalg.norm(P[E[:, 0]] - P[E[:, 1]], axis=1) * np.where(kind[E[:, 0]] != kind[E[:, 1]], 7, 1) + 1e-7
_, _, src = dijkstra(coo_matrix((far, (E[:, 0], E[:, 1])), shape=(n, n)).tocsr(), False, indices=np.flatnonzero(S), return_predecessors=True, min_only=True); lab = S[np.maximum(src, 0)]
lab[(lab == BODY) & cloth & (y < .05) & (y > -.3) & (ax < .13)] = SKIRT; lab[(lab == BODY) & cloth & (y > .325) & ~((np.hypot(x, z - .05) < .05) & (y < .36))] = HAIR
lab[(lab == SKIRT) & ((skin & (y < .1)) | legs)] = BODY; lab[(lab == SLEEVE) & ((~cloth & arm(1.25, .006, .04)) | ((ax < .12) & (z > .1)))] = BODY
for _ in range(12):  # small islands take the label of their neighbours
    same = lab[E[:, 0]] == lab[E[:, 1]]; k, c = connected_components(coo_matrix((np.ones(same.sum()), (E[same, 0], E[same, 1])), shape=(n, n)), False); small = np.bincount(c)[c] < 1500; e = np.r_[E, E[:, ::-1]]; m = small[e[:, 0]] & ~small[e[:, 1]]
    if not m.any(): break
    vote = np.zeros((k, 5)); np.add.at(vote, (c[e[m, 0]], lab[e[m, 1]]), 1); u = small & (vote.sum(1) > 0)[c]; lab = np.where(u, vote.argmax(1)[c], lab)
print("body, hair, skirt, sleeves:", np.bincount(lab)[1:]); np.savez(sys.argv[-1], P=P, F=F, UV=U[corner], lab=lab, skin=skin, cloth=cloth, **LINE)
