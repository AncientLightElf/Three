"""Zhangjiajie-style quartz sandstone pillars and a seamless cliff module: density field -> marching cubes -> decimated LODs with one
baked PBR set each (base colour, tangent normal, occlusion/roughness/metal).
usage: python karst.py <outdir> [names…]   ->  <outdir>/<name>_lod{0,1,2}.glb   (textures are embedded, 1 unit = 1 m, Y up, origin on the ground)"""
import sys
from pathlib import Path
import bpy
import numba as nb
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, label
from skimage.measure import marching_cubes

sys.path.insert(0, str(Path(__file__).parent))
from pbr import jpg, write  # noqa: E402

OUT, ONLY = sys.argv[1], sys.argv[2:]
WALL_ = WALL = 48.  # period of the wall module along x
lin = lambda h: (np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.) ** 2.2
# name: seed, columns (x, z, radius, height, lean), texture size, LOD triangles, voxel
ASSETS = {
    "karst_pillar_a": dict(seed=3, cols=[(0, 0, 11, 118, .02), (9, 4, 7.5, 84, .03), (-8.5, 5.5, 6, 58, -.02), (3, -9.5, 5.5, 38, 0)], tex=2048, tris=(14000, 3600, 700), vox=.55),
    "karst_pillar_b": dict(seed=11, cols=[(0, 0, 7.5, 92, -.03), (6.5, -4, 5, 61, .02), (-5, -5, 4.5, 30, 0)], tex=1024, tris=(9000, 2400, 500), vox=.5),
    "karst_pillar_c": dict(seed=23, cols=[(-8, 0, 8.5, 76, .02), (5, 2, 9.5, 101, -.01), (16, -3, 6, 47, .03), (-17, 5, 5.5, 33, -.02)], tex=2048, tris=(14000, 3600, 700), vox=.55),
    "karst_wall": dict(seed=31, cols=[(-20, -3, 9, 66, 0), (-7, 0, 10, 84, 0), (6, -4, 8.5, 71, 0), (17, 1, 9.5, 90, 0)], tex=2048, tris=(12000, 3200, 640), vox=.55, wall=True),
}


@nb.njit(cache=False, inline="always")
def h3(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF) / 16777215.


@nb.njit(cache=False)
def vn(x, y, z, s, px):
    """value noise, periodic along x with period px cells when px > 0"""
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); f, g, h = x - i, y - j, z - k
    f, g, h = f * f * f * (f * (f * 6 - 15) + 10), g * g * g * (g * (g * 6 - 15) + 10), h * h * h * (h * (h * 6 - 15) + 10); r = 0.
    for a in (0, 1):
        ia = (i + a) % px if px > 0 else i + a
        for b in (0, 1):
            for c in (0, 1): r += (f if a else 1 - f) * (g if b else 1 - g) * (h if c else 1 - h) * h3(ia, j + b, k + c, s)
    return r


@nb.njit(cache=False)
def fbm(x, y, z, s, px, o):
    a, r, w = .5, 0., 0.
    for q in range(o):
        r += a * vn(x, y, z, s + q * 17, px); w += a; a *= .5; x *= 2; y *= 2; z *= 2; px *= 2
    return r / w


@nb.njit(cache=False)
def cell(x, y, s, px):
    """2d voronoi: distance to the border, id of the nearest and of the second cell"""
    i, j = int(np.floor(x)), int(np.floor(y)); d1 = d2 = 9.; a = 0.
    for u in range(-1, 2):
        for v in range(-1, 2):
            iu = (i + u) % px if px > 0 else i + u; w = np.hypot(i + u + .15 + .7 * h3(iu, j + v, 1, s) - x, j + v + .15 + .7 * h3(iu, j + v, 2, s) - y)
            if w < d1: d2 = d1; d1 = w; a = h3(iu, j + v, 3, s)
            elif w < d2: d2 = w
    return d2 - d1, a


@nb.njit(cache=False)
def field(x, y, z, C, seed, wall, fine):
    """positive inside, metres.  returns density, bed hardness, fissure depth, height below the summit"""
    per = lambda cells: int(round(WALL_ / cells)) if wall else 0
    wx = x + (fbm(x / 12., y / 26., z / 12., seed, per(12.), 3) - .5) * 5.; wz = z + (fbm(x / 12., y / 26., z / 12. + 40., seed + 5, per(12.), 3) - .5) * 5.
    # beds: hard ones stand proud, soft ones are cut back
    t = y + (fbm(x / 24., 0., z / 24., seed + 9, per(24.), 2) - .5) * 5. ; t = t / 4.6 + .9 * np.sin(t * .11 + seed); k = np.floor(t); f = t - k
    hard = h3(int(k), 7, 7, seed); soft = h3(int(k) + 1, 7, 7, seed); e = f * f * (3 - 2 * f); e = e * e * (3 - 2 * e); bed = hard + (soft - hard) * e
    lam = vn(3.3, y * 1.9 + 2.5 * fbm(x / 6., y / 9., z / 6., seed + 13, per(6.), 2), 1., seed + 21, 0)
    best, top, second = -99., 0., -99.
    for c in range(C.shape[0]):
        cx, cz, R, H, lean = C[c]
        for sh in range(-1, 2):
            if sh and not wall: continue
            dx = wx - cx - lean * y - sh * WALL_; dz = wz - cz
            # squarish footprint broken by joints
            a = np.arctan2(dz, dx); r = (abs(dx) ** 3.4 + abs(dz) ** 3.4) ** (1 / 3.4) if (c % 2 == 0) else (abs(dx * .8 + dz * .6) ** 3. + abs(dz * .8 - dx * .6) ** 3.) ** (1 / 3.)
            h = y / H; w = R * (1.16 - .30 * h + .20 * np.exp(-h * 9.)) * (1. + .10 * np.sin(h * 9. + c * 2.1)) * (.90 + .20 * vn(np.cos(a) * 1.7 + 5, np.sin(a) * 1.7 + 5, y / 30., seed + 31 + c, 0))
            cap = (H + 6. * (fbm(x / 6., z / 6., 3., seed + 41, per(6.), 3) - .5) * 2. - y) * .9
            d = min(w - r, cap)
            if d > best: second = best; best = d; top = H - y
            elif d > second: second = d
    if wall:
        b = min(-4.5 - z, z + 22., (62. + 9. * fbm(x / 8., z / 8., 9., seed + 43, per(8.), 2) - y) * .8)
        if b > best: second = best; best = b; top = 66. - y
    crease = max(0., 1. - abs(best - second) / 2.6) if second > -9. else 0.; d = best - crease * 1.5            # deep slots between columns
    # vertical joints on two scales
    j1, id1 = cell(wx / 4.8, wz / 4.8, seed + 51, per(4.8) if wall else 0); j2, id2 = cell(wx / 2.4, wz / 2.4, seed + 61, per(2.4) if wall else 0)
    broken = .35 + .65 * vn(x / 8., y / 16., z / 8., seed + 71, per(8.))
    s1 = max(0., 1. - j1 / .22); s2 = max(0., 1. - j2 / .20) * broken
    d += (id1 - .5) * 2.6 * broken + (id2 - .5) * 1.0 - s1 * s1 * 1.9 - s2 * .55
    d += (bed - .5) * 2.4 + (lam - .5) * .55
    d += (fbm(x / 6., y / 5., z / 6., seed + 81, per(6.), 4) - .5) * 2.4
    fis = min(1., s1 + .6 * s2 + crease)
    if fine:
        j3, id3 = cell(wx / .96, wz / .96 + y * .05, seed + 91, per(.96) if wall else 0); chip = fbm(x / .96, y / .6, z / .96, seed + 95, per(.96), 4) - .5
        d += (id3 - .5) * .22 - max(0., 1. - j3 / .16) * .10 * broken + chip * .30 + (vn(9.1, y * 6.5 + 2. * fbm(x / 3., y / 4., z / 3., seed + 97, per(3.), 2), 2., seed + 99, 0) - .5) * .16
    return d, bed, fis, top


@nb.njit(parallel=True, cache=False)
def grid(X, Y, Z, C, seed, wall):
    out = np.empty((len(X), len(Y), len(Z)), np.float32)
    for i in nb.prange(len(X)):
        for j in range(len(Y)):
            for k in range(len(Z)): out[i, j, k] = min(field(X[i], Y[j], Z[k], C, seed, wall, False)[0], 4.)
    return out


@nb.njit(parallel=True, cache=False)
def shade(P, Nn, C, seed, wall, rays):
    """walk each texel onto the detailed surface, then sample normal, occlusion and rock data there"""
    n = len(P); N = np.empty((n, 3)); ao = np.empty(n); D = np.empty((n, 4))
    for i in nb.prange(n):
        p = P[i].copy(); e = .05
        for _ in range(7):
            d = field(p[0], p[1], p[2], C, seed, wall, True)[0]; p += Nn[i] * max(-.6, min(.6, d * .6))
        g = np.empty(3)
        for a in range(3):
            q = p.copy(); q[a] += e; u = field(q[0], q[1], q[2], C, seed, wall, True)[0]; q[a] -= 2 * e; g[a] = field(q[0], q[1], q[2], C, seed, wall, True)[0] - u
        g /= max(np.sqrt((g * g).sum()), 1e-9); N[i] = g; occ = 0.; w = 0.
        for r in range(len(rays)):
            v = rays[r] if (rays[r] * Nn[i]).sum() > 0 else -rays[r]; c = (v * Nn[i]).sum() + .15; hit = 1.; t = .35
            for _ in range(6):
                q = p + Nn[i] * .12 + v * t
                if field(q[0], q[1], q[2], C, seed, wall, False)[0] > .05: hit = min(1., t / 9.); break
                t *= 1.85
            occ += hit * c; w += c
        ao[i] = occ / w; _, b, f, top = field(p[0], p[1], p[2], C, seed, wall, True); D[i] = (b, f, top, fbm(p[0] / 8., p[1] / 7., p[2] / 8., seed + 200, int(round(WALL_ / 8.)) if wall else 0, 5))
    return N, ao, D



def mesh_from(V, F):
    me = bpy.data.meshes.new("k"); me.from_pydata(V.tolist(), [], F.tolist()); ob = bpy.data.objects.new("k", me); bpy.context.scene.collection.objects.link(ob); return ob


def arrays(ob):
    me = ob.data; me.calc_loop_triangles(); T = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get("loops", T); L = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", L)
    V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); N = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("normal", N); uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get("uv", uv)
    key = np.c_[L, (uv.reshape(-1, 2) * 65535).round().astype(int)]; _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    return V.reshape(-1, 3)[L[first]], N.reshape(-1, 3)[L[first]], uv.reshape(-1, 2)[first], inv[T].reshape(-1, 3)


@nb.njit(cache=False)
def raster(uv, F, S):
    tri = np.full((S, S), -1, np.int64); B = np.zeros((S, S, 3))
    for t in range(len(F)):
        a, b, c = uv[F[t, 0]] * S - .5, uv[F[t, 1]] * S - .5, uv[F[t, 2]] * S - .5; den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-12: continue
        for y in range(max(0, int(np.floor(min(a[1], b[1], c[1])))), min(S - 1, int(np.ceil(max(a[1], b[1], c[1])))) + 1):
            for x in range(max(0, int(np.floor(min(a[0], b[0], c[0])))), min(S - 1, int(np.ceil(max(a[0], b[0], c[0])))) + 1):
                u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den; v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den; w = 1 - u - v; m = -.02 if tri[y, x] < 0 else 0.
                if u >= m and v >= m and w >= m: tri[y, x] = t; B[y, x] = (u, v, w)
    return tri, B


def bake(V, N, uv, F, a, S):
    C = np.array(a["cols"], float); tri, B = raster(uv, F, S); ys, xs = np.nonzero(tri >= 0); f = F[tri[ys, xs]]; b = B[ys, xs]; mix = lambda A: (A[f] * b[..., None]).sum(1)
    P, Nn = mix(V), mix(N); Nn /= np.linalg.norm(Nn, axis=1, keepdims=True); r = np.random.default_rng(1); R = r.normal(size=(14, 3)); R /= np.linalg.norm(R, axis=1, keepdims=True)
    G, ao, D = shade(P, Nn, C, a["seed"], bool(a.get("wall")), R); bed, fis, top, n = D.T; ss = lambda lo, hi, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - lo) / (hi - lo), 0, 1))
    # tangent frame per triangle, as reconstructed by renderers from uv derivatives
    e1, e2 = V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]; d1, d2 = uv[f[:, 1]] - uv[f[:, 0]], uv[f[:, 2]] - uv[f[:, 0]]; det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    T = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det[:, None]; T -= Nn * (T * Nn).sum(1, keepdims=True); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9); W = np.cross(Nn, T) * np.sign(det)[:, None]
    tn = np.stack([(G * T).sum(1), (G * W).sum(1), np.maximum((G * Nn).sum(1), .05)], 1); tn /= np.linalg.norm(tn, axis=1, keepdims=True)
    # pale quartz sandstone, iron-stained beds, grey weathering, dark water stains, lichen, moss on ledges
    k = lambda v: v[:, None]
    base = lin("#a08a70") * (1 - k(bed)) + lin("#b9a88c") * k(bed); base = base * (1 - k(ss(.60, .85, 1 - bed) * .55)) + lin("#8d5f42") * k(ss(.60, .85, 1 - bed) * .55); grey = k(ss(.40, .62, n) * .62); base = base * (1 - grey) + lin("#7d7c74") * grey
    base *= 1 - .52 * k(np.clip(fis, 0, 1)) * .9; base *= .74 + .42 * k(ss(.15, .75, ao)); g2 = np.clip(G[:, 1], -1, 1); stain = ss(.50, .72, np.abs(np.sin(n * 23)) * (1 - np.abs(g2))) * .28; base *= 1 - k(stain)
    lich = k(ss(.60, .72, np.abs(np.sin(n * 41 + bed * 5))) * ss(.35, .8, ao) * .16); base = base * (1 - lich) + lin("#a9aa92") * lich
    m = ss(.34, .70, g2 + (n - .5) * .9 + .10 * ss(30, 4, top)) * ss(.12, .4, ao + .25); m = np.maximum(m, ss(.55, .8, n + .25 * ss(.5, 1, fis)) * ss(-.1, .4, g2) * .7); moss = lin("#4b5a26") * k(1 - n) + lin("#6f7a3a") * k(n); base = base * (1 - k(m)) + moss * k(m) * (.75 + .5 * k(ao))
    rough = np.clip(.86 + .10 * m - .16 * stain - .06 * bed, .5, 1)
    out = []
    for val, fill in ((np.clip(base, 0, 1) ** (1 / 2.2), None), (tn * .5 + .5, None), (np.stack([np.clip(ao * 1.08, 0, 1), rough, np.zeros_like(ao)], 1), None)):
        im = np.zeros((S, S, 3)); im[ys, xs] = val; idx = distance_transform_edt(tri < 0, return_distances=False, return_indices=True); out.append(Image.fromarray((im[idx[0], idx[1]] * 255).round().astype(np.uint8)))
    return out


def surface(a, C, l):
    """one closed shell; lower levels come from a smoothed field so that narrow slots close instead of tearing"""
    wall = bool(a.get("wall")); v = a["vox"] * (1, 1.6, 2.4)[l]; m = C[:, 2].max() * 1.5 + 6; H = C[:, 3].max() + 12
    X = np.linspace(-WALL / 2, WALL / 2, int(WALL / v) + 1) if wall else np.arange(C[:, 0].min() - m, C[:, 0].max() + m, v); Y = np.arange(-4, H, v); Z = np.arange(C[:, 1].min() - m, C[:, 1].max() + m, v)
    D = np.clip(grid(X, Y, Z, C, a["seed"], wall), -3, 3).astype(np.float32)
    if l:
        s = (0, .9, 1.1)[l]
        if wall: D[:-1] = gaussian_filter(D[:-1], s, mode=("wrap", "nearest", "nearest")); D[-1] = D[0]
        else: D = gaussian_filter(D, s)
        D += (0, .15, .35)[l]
    if not wall: D[[0, -1]] = -1
    D[:, -1] = -1; D[:, :, [0, -1]] = -1; D[:, 0] = -1
    lab, n = label(D > 0); big = np.argmax(np.bincount(lab.ravel())[1:]) + 1; D[(lab != big) & (D > 0)] = -.05   # nothing floats
    P, F, _, _ = marching_cubes(D, 0.); P = np.stack([np.interp(P[:, q], np.arange(len(A)), A) for q, A in enumerate((X, Y, Z))], 1)
    c = P[F]; keep = ~((c[..., 1] < -3.).all(1) | (wall & (c[..., 2] < -14).all(1))); n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); q = len(F) // 2
    out = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); mid = c.mean(1); pick = np.random.default_rng(0).integers(0, len(F), 200)
    sgn = sum(np.sign(field(*(mid[i] - out[i] * .5), C, a["seed"], wall, False)[0] - field(*(mid[i] + out[i] * .5), C, a["seed"], wall, False)[0]) for i in pick)
    return P, (F if sgn > 0 else F[:, ::-1])[keep]


def build(name, a):
    C = np.array(a["cols"], float); wall = bool(a.get("wall")); stats = []
    for l, n in enumerate(a["tris"]):
        bpy.ops.wm.read_factory_settings(use_empty=True); o = mesh_from(*surface(a, C, l)); bpy.context.view_layer.objects.active = o; o.select_set(True)
        d = o.modifiers.new("d", "DECIMATE"); d.ratio = min(1., n / len(o.data.polygons))
        if wall:  # both seams stay untouched so neighbours share every border vertex
            g = o.vertex_groups.new(name="free"); g.add([q.index for q in o.data.vertices if abs(abs(q.co.x) - WALL / 2) > 1e-3], 1., "REPLACE"); d.vertex_group = "free"
        bpy.ops.object.modifier_apply(modifier="d"); o.data.validate(); [setattr(q, "use_smooth", True) for q in o.data.polygons]
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.delete_loose(); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.002 * (l + 1), area_weight=.2, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode="OBJECT")
        V, N, uv, T = arrays(o); uv[:, 1] = 1 - uv[:, 1]
        if wall:  # identical normals on both sides of the seam
            e = np.abs(np.abs(V[:, 0]) - WALL / 2) < 1e-3; key = np.round(V[e][:, 1:], 2); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); s = np.zeros((inv.max() + 1, 3)); np.add.at(s, inv, N[e]); N[e] = s[inv] / np.linalg.norm(s[inv], axis=1, keepdims=True)
        size = a["tex"] >> l; c, nm, orm = bake(V, N, uv, T, a, size)
        write(f"{OUT}/{name}_lod{l}.glb", f"{name}_lod{l}", [dict(material="karst", V=V, N=N, uv=uv, F=T, maps=[jpg(c, 78), jpg(nm, 76), jpg(orm, 70)])]); stats.append((len(T), size))
    print(name, stats, flush=True)


if __name__ == "__main__":
    for n, a in ASSETS.items():
        if not ONLY or n in ONLY: build(n, a)
