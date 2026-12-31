"""Rotation helpers shared by the move generators. World: Y up, characters face +Z, their left is +X."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation as Rot

I = Rot.identity()
unit = lambda v: v / (np.linalg.norm(v) + 1e-12)
E = lambda yaw=0, pitch=0, roll=0: Rot.from_euler("YXZ", [yaw, pitch, -roll], degrees=True)


def between(a, b, limit=np.pi):
    a, b = unit(a), unit(b); ax = np.cross(a, b); s = np.linalg.norm(ax); an = np.arctan2(s, a @ b); return Rot.from_rotvec(ax / s * min(an, limit)) if s > 1e-8 else I


def frame(d, h): d = unit(d); h = unit(h - d * (h @ d)); return np.stack([d, h, np.cross(d, h)], 1)


def limb(a, c, pole, l1, l2):
    """two-bone solve: middle joint and end, end clamped to reach"""
    v = c - a; L = min(np.linalg.norm(v), (l1 + l2) * .998); L = max(L, abs(l1 - l2) + .02); d = unit(v); q = unit(pole - d * (pole @ d)); x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); return a + d * x + q * np.sqrt(max(l1 * l1 - x * x, 0)), a + d * L


def sample(keys, base, t):
    """keys: [(time, {channel: value})]; every channel is interpolated through the keys that name it"""
    ch = {}
    for c, d in base.items():
        k = [(a, v[c]) for a, v in keys if c in v] or [(0, d)]
        if k[0][0] > 0: k.insert(0, (0, d))
        x = np.array([a for a, _ in k]); y = np.array([np.atleast_1d(v) for _, v in k], float)
        ch[c] = np.repeat(y, len(t), 0) if len(x) < 2 else PchipInterpolator(x, y, extrapolate=False)(np.minimum(t, x[-1]))
    return ch
