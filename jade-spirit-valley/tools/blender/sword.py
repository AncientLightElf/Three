"""Qingyun Peak: a cracked cliff shaped like a jian driven into the summit. Blade = cliff, crossguard = garden terrace, hilt = spire.
usage: python sword.py <outdir>  ->  qingyun_sword_lod{0,1,2}.glb   (origin on the terrace, Y up, blade runs down to -235 m, garden faces -Z)"""
import sys
from pathlib import Path
import bpy
import numba as nb
import numpy as np
from scipy.ndimage import gaussian_filter, label
from skimage.measure import marching_cubes

sys.path.insert(0, str(Path(__file__).parent))
import karst  # noqa: E402
from karst import cell, fbm, vn, h3  # noqa: E402
from pbr import jpg, write  # noqa: E402

OUT = sys.argv[1]; TRIS, TEX, VOX = (24000, 6500, 1500), 2048, .8
AX, AZ, CZ, EXP = 45., 34., 7., 2.6      # terrace outline, shared with qingyun.py


@nb.njit(cache=False)
def smin(a, b, k): h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25


@nb.njit(cache=False)
def field(x, y, z, C, seed, wall, fine):
    """positive inside; returns density, bed hardness, crack depth, height below the terrace"""
    wx = x + (fbm(x / 14., y / 20., z / 14., seed, 0, 3) - .5) * 1.8; wz = z + (fbm(x / 14., y / 20., z / 14. + 40., seed + 5, 0, 3) - .5) * 1.8
    # blade: diamond section with a ridge down the middle, chipped edges
    t = -y; w = 24.5 - .022 * t - 2.4 * max(0., vn(3., y / 7., np.sign(x) * 5., seed + 3, 0) - .62) / .38; h = 15. - .012 * t
    if t > 205: k = max(0., (240. - t) / 35.); w *= k; h *= k
    flare = np.exp(-max(t - 14., 0.) / 9.); w += 12. * flare; h += 15. * flare
    blade = (1. - abs(wx) / max(w, .1) - (abs(wz - CZ) / max(h, .1)) ** .92) * w * h / np.hypot(w, h) if t > 4 else -9.
    q = abs(wx) - 6.2; gr = max(0., 1. - (q / 2.6) ** 2) * (1. - np.exp(-max(t - 24., 0.) / 8.)); blade -= 2.6 * gr if blade > -4. else 0.      # twin fullers beside the ridge
    # crossguard
    rho = ((abs(wx) / AX) ** EXP + (abs(wz - CZ) / AZ) ** EXP) ** (1. / EXP); low = -8.5 - 15. * max(0., 1. - rho) ** 1.1 - 2.5 * vn(x / 9., 1., z / 9., seed + 7, 0)
    guard = min((1. - rho) * 34., min(-.9 - y, y - low))
    a = abs(x) - 34.
    if a > 0:                                    # swept wings of the guard
        q = min(1., a / 30.); cy = -7. + 9. * q * q; ry = 6.8 * (1. - q) ** .8 + .1; rz = 17. * (1. - q) ** .75 + .1; wing = (1. - np.hypot((y - cy) / ry, (wz - CZ) / rz)) * ry
        if q < 1: guard = max(guard, min(wing, -.9 - y if a < 11 else 9.))
    # hilt: flat bound grip, collar and a cut-gem pommel
    hx, hz = x + (wx - x) * .3, z + (wz - z) * .3 - 34.5; r = np.hypot(hx, hz * 1.4); band = abs(((y - .30 * hx * np.sign(hz)) / 4.4) % 1. - .5) * 2.
    grip = min(4.3 + .5 * np.cos((y - 17.) / 17. * np.pi) * -1. + .8 * (1. - band ** 4) + 3.2 * np.exp(-max(y, 0.) / 2.2) - r, min(37. - y, y + 9.)) if y > -9 else -9.
    pom = max((1. - abs(hx) / 9.2 - abs(hz) / 5.2 - (abs(y - 42.5) / 8.6) ** 1.25) * 4.4, min(6.6 - r, 1.3 - abs(y - 35.)), 1.9 - np.sqrt(hx * hx + hz * hz + (y - 51.6) ** 2))
    hilt = max(grip, pom); d = max(-smin(-blade, -guard, 6.), hilt); rock = (.95 if y > -26 else .56) if d > hilt + .01 else .34; edge = min(1., .45 + max(0., d) / 5.)
    # beds and joints, softer than on natural pillars so that the sword stays readable
    b = y + (fbm(x / 24., 0., z / 24., seed + 9, 0, 2) - .5) * 9. + .12 * x; b = b / 6.2 + .9 * np.sin(b * .09); k0 = np.floor(b); f = b - k0; hard = h3(int(k0), 7, 7, seed); soft = h3(int(k0) + 1, 7, 7, seed); e = f * f * (3 - 2 * f); e = e * e * (3 - 2 * e); bed = hard + (soft - hard) * e
    # cracks: large plates cut obliquely across the blade, smaller ones inside them
    u, v = (x * .9 + z * .5) / 15. + y * .018, y / 27. - (x - z) * .012; ww = (fbm(x / 9., y / 9., z / 9., seed + 15, 0, 4) - .5) * .7; c1, i1 = cell(u + ww, v + ww * .8, seed + 51, 0); c2, i2 = cell((u + ww * .8) * 2.7, (v + ww * .6) * 3.1, seed + 61, 0)
    s1 = max(0., 1. - c1 / .085); s2 = max(0., 1. - c2 / .10) * (.3 + .7 * vn(x / 12., y / 14., z / 12., seed + 71, 0)); j, ij = cell(wx / 3.1, wz / 3.1, seed + 81, 0); s3 = max(0., 1. - j / .2) * (.2 + .8 * vn(x / 7., y / 18., z / 7., seed + 73, 0))
    d += rock * edge * ((i1 - .5) * 2.6 + (i2 - .5) * 1.5 + (ij - .5) * 1.5 + (bed - .5) * (1.7 if y > -26 else .5) + (fbm(x / 6., y / 5., z / 6., seed + 91, 0, 4) - .5) * 2.2 - s3 * .5) - s1 ** .6 * 2.3 * (.4 + .6 * rock) - s2 ** .7 * 1.1
    fis = min(1., s1 ** .5 + .75 * s2 ** .6 + .35 * s3)
    if fine:
        j3, i3 = cell(wx / .96 + y * .06, y / 1.7 + wz / .96, seed + 93, 0); chip = fbm(x / .96, y / .7, z / .96, seed + 95, 0, 4) - .5; d += (i3 - .5) * .20 - max(0., 1. - j3 / .16) * .10 + chip * .30
    return d, bed, fis, max(0., -y)


karst.field = field                               # grid() and shade() compile on first use and pick this one up


def surface(l):
    v = VOX * (1, 1.5, 2.3)[l]; X, Y, Z = np.arange(-68, 68, v), np.arange(-243, 58, v), np.arange(-34, 48, v); D = np.clip(karst.grid(X, Y, Z, np.zeros((1, 5)), 5, False), -3, 3).astype(np.float32)
    if l: D = gaussian_filter(D, (0, .8, 1.)[l]) + (0, .1, .3)[l]
    for a in range(3): D[tuple([0, -1] if k == a else slice(None) for k in range(3))] = -1
    lab, _ = label(D > 0); big = np.argmax(np.bincount(lab.ravel())[1:]) + 1; D[(lab != big) & (D > 0)] = -.05
    P, F, _, _ = marching_cubes(D, 0.); P = np.stack([np.interp(P[:, q], np.arange(len(A)), A) for q, A in enumerate((X, Y, Z))], 1); c = P[F]; vol = np.einsum("ij,ij->i", c[:, 0], np.cross(c[:, 1], c[:, 2])).sum()
    return P, F if vol > 0 else F[:, ::-1]


for l, n in enumerate(TRIS):
    bpy.ops.wm.read_factory_settings(use_empty=True); o = karst.mesh_from(*surface(l)); bpy.context.view_layer.objects.active = o; o.select_set(True); d = o.modifiers.new("d", "DECIMATE"); d.ratio = min(1., n / len(o.data.polygons)); bpy.ops.object.modifier_apply(modifier="d"); o.data.validate(); [setattr(q, "use_smooth", True) for q in o.data.polygons]
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.delete_loose(); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.002 * (l + 1), area_weight=.2, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode="OBJECT")
    V, N, uv, T = karst.arrays(o); uv[:, 1] = 1 - uv[:, 1]; c, nm, orm = karst.bake(V, N, uv, T, dict(cols=np.zeros((1, 5)), seed=5), TEX >> l)
    write(f"{OUT}/qingyun_sword_lod{l}.glb", f"qingyun_sword_lod{l}", [dict(material="karst", V=V, N=N, uv=uv, F=T, maps=[jpg(c, 80), jpg(nm, 78), jpg(orm, 72)])]); print(l, len(T), flush=True)
