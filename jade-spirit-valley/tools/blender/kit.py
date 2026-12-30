"""Mesh kit shared by the building scripts. Material names are bound to PBR sets at runtime."""
import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

OUT = os.path.abspath(sys.argv[-1])
V = Vector
random.seed(4)
MATS = ["wood", "woodDark", "plaster", "roof", "stone", "paper", "gold", "cloth", "thatch", "roofRed", "canvas", "glow", "iron", "glow_warm", "banner", "paving", "bark", "stained"]


class Kit:
    """Accumulates faces with world-scale box-mapped UVs (1 UV = 1 m). Z up, +Y = front facing -Y."""
    def __init__(s, name):
        s.name = name; s.bm = bmesh.new(); s.uv = s.bm.loops.layers.uv.new("UVMap")

    def face(s, pts, mat, smooth=False, uvs=None):
        vs = [s.bm.verts.new(p) for p in pts]; f = s.bm.faces.new(vs)
        f.material_index = MATS.index(mat); f.smooth = smooth; f.normal_update(); n = f.normal
        if uvs is None:
            a = max(range(3), key=lambda i: abs(n[i])); u, v = [(1, 2), (0, 2), (0, 1)][a]
            uvs = [(p[u], p[v]) for p in pts]
        for l, t in zip(f.loops, uvs): l[s.uv].uv = t
        return f

    def box(s, c, d, mat, rz=0., m=None, taper=1., grain=None, bevel=.0):
        x, y, z = d[0] / 2, d[1] / 2, d[2] / 2; M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z") @ (m or Matrix())
        P = [V((sx * x * (taper if sz > 0 else 1), sy * y * (taper if sz > 0 else 1), sz * z)) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
        g = grain if grain is not None else max(range(3), key=lambda i: d[i]); o = random.random() * 7
        for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
            p = [P[i] for i in q]; n = (p[1] - p[0]).cross(p[2] - p[0]); a = max(range(3), key=lambda i: abs(n[i]))
            axes = [i for i in range(3) if i != a]; v = g if g in axes else axes[1]; u = [i for i in axes if i != v][0]
            s.face([M @ i for i in p], mat, uvs=[(i[u] + o, i[v] + o * 1.7) for i in p])

    def beam(s, a, b, w, h, mat):
        a, b = V(a), V(b); d = b - a; q = d.to_track_quat("Y", "Z").to_matrix().to_4x4()
        s.box((a + b) / 2, (w, d.length, h), mat, m=q)

    def cyl(s, a, b, r0, r1, mat, n=12, cap=True):
        a, b = V(a), V(b); q = (b - a).to_track_quat("Z", "Y"); L = (b - a).length; o = random.random() * 5
        R = [[p + q @ V((math.cos(t) * r, math.sin(t) * r, 0)) for t in [i * math.tau / n for i in range(n + 1)]] for p, r in ((a, r0), (b, r1))]
        for i in range(n):
            u0, u1 = i / n * math.tau * r0 + o, (i + 1) / n * math.tau * r0 + o
            s.face([R[0][i], R[0][i + 1], R[1][i + 1], R[1][i]], mat, True, [(u0, o), (u1, o), (u1, o + L), (u0, o + L)])
        if cap: s.face(list(reversed(R[0][:-1])), mat); s.face(R[1][:-1], mat)

    def lathe(s, c, prof, mat, n=14):
        c = V(c); acc = 0; ru = max(.5, max(r for r, _ in prof) * .8)
        for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
            L = math.hypot(r1 - r0, z1 - z0)
            for i in range(n):
                a, b = i * math.tau / n, (i + 1) * math.tau / n; f = lambda r, t, z: c + V((r * math.cos(t), r * math.sin(t), z))
                pts = [f(r0, a, z0), f(r0, b, z0), f(r1, b, z1), f(r1, a, z1)]
                uv = [(a * ru, acc), (b * ru, acc), (b * ru, acc + L), (a * ru, acc + L)]
                if r0 < 1e-4: pts.pop(1); uv.pop(1)
                elif r1 < 1e-4: pts.pop(2); uv.pop(2)
                s.face(pts, mat, True, uv)
            acc += L

    def roof(s, c, w, d, h, ridge, lift=.55, curve=1.55, tile=.27, mat="roof", rz=0.):
        """hip roof with concave slopes, up-swept corners, rolled tile rows, ridges, rafters and soffit"""
        M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z"); W, D, R = w / 2, d / 2, ridge / 2
        def pt(side, u, v, bump=0.):
            if side < 2: e, r, sg = V((u * W, -D, 0)), V((u * R, 0, h)), -1
            else: e, r = V((W, u * D, 0)), V((R, 0, h))
            p = r.lerp(e, v); p.z = h * (1 - v) ** curve + lift * abs(u) ** 5 * v ** 2.2 + bump
            if side == 1: p = V((-p.x, -p.y, p.z))
            if side == 3: p = V((-p.x, -p.y, p.z))
            return p
        nv = 9
        for side in range(4):
            half = W if side < 2 else D; rows = max(4, round(2 * half / tile)); sub = 4
            for i in range(rows * sub):
                for j in range(nv):
                    q = []
                    for a, b in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)):
                        u = -1 + 2 * a / (rows * sub); v = .02 + .98 * b / nv; k = abs(math.sin(math.pi * a / sub))
                        q.append((pt(side, u, v, .055 * k - .01), (u * half / 1.1, v * math.hypot(D if side < 2 else W, h) / 1.1)))
                    if side in (0, 1, 2, 3): q = [q[0], q[1], q[2], q[3]]
                    s.face([M @ p for p, _ in q], mat, True, [t for _, t in q])
            for i in range(16):  # soffit
                u0, u1 = -1 + i / 8, -1 + (i + 1) / 8
                for v0 in (.42, .56, .70, .85):
                    v1 = min(1, v0 + .15); s.face([M @ (pt(side, u, v) - V((0, 0, .12))) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))], "woodDark")
                s.face([M @ p for p in (pt(side, u0, 1, .05), pt(side, u0, 1) - V((0, 0, .10)), pt(side, u1, 1) - V((0, 0, .10)), pt(side, u1, 1, .05))], "woodDark")
            n = max(4, round(2 * half / .5))
            for i in range(n + 1):
                u = -1 + 2 * i / n
                s.beam(M @ (pt(side, u, .5) - V((0, 0, .2))), M @ (pt(side, u, .985) - V((0, 0, .18))), .07, .10, "woodDark")
        for sx, sy in ((1, 1), (1, -1), (-1, 1), (-1, -1)):  # hip ridges with finial
            pr = None
            for j in range(9):
                v = j / 8; p = V((sx * (R + (W - R) * v), sy * D * v, h * (1 - v) ** curve + lift * v ** 2.2 + .10))
                if pr: s.cyl(M @ pr, M @ p, .11, .11, mat, 8, False)
                pr = p
            s.lathe(M @ (pr + V((0, 0, -.02))), [(.12, 0), (.15, .1), (.07, .22), (.10, .3), (0, .46)], mat, 8)
        s.cyl(M @ V((-R - .15, 0, h + .12)), M @ V((R + .15, 0, h + .12)), .17, .17, mat, 10)
        for sx in (-1, 1): s.lathe(M @ V((sx * (R + .1), 0, h + .1)), [(.2, 0), (.23, .16), (.11, .34), (.15, .46), (0, .74)], mat, 10)

    def lattice(s, c, w, h, rz=0., nx=5, nz=6, paper=True):
        M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z"); P = lambda x, y, z: M @ V((x, y, z))
        if paper: s.face([P(-w / 2, .0, -h / 2), P(w / 2, .0, -h / 2), P(w / 2, .0, h / 2), P(-w / 2, .0, h / 2)], "paper", uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
        for x in (-w / 2, w / 2): s.box(P(x, 0, 0), (.09, .10, h + .09), "woodDark", rz)
        for z in (-h / 2, h / 2): s.box(P(0, 0, z), (w, .10, .09), "woodDark", rz)
        for i in range(1, nx): s.box(P(-w / 2 + w * i / nx, -.02, 0), (.028, .035, h), "woodDark", rz)
        for i in range(1, nz): s.box(P(0, -.02, -h / 2 + h * i / nz), (w, .03, .028), "woodDark", rz)

    def rail(s, a, b, h=.95, post=1.6):
        a, b = V(a), V(b); d = b - a; L = d.length; n = max(1, round(L / post)); rz = math.atan2(d.y, d.x)
        for i in range(n + 1): p = a + d * i / n; s.box(p + V((0, 0, h / 2)), (.12, .12, h + .12), "wood", rz); s.lathe(p + V((0, 0, h + .06)), [(.07, 0), (.09, .05), (0, .15)], "gold", 8)
        for z in (h - .06, h * .55, .16): s.beam(a + V((0, 0, z)), b + V((0, 0, z)), .07, .07, "wood")
        m = max(2, round(L / .22))
        for i in range(m): s.box(a + d * (i + .5) / m + V((0, 0, h * .36)), (.03, .03, h * .42), "wood", rz)

    def lantern(s, p, drop=.5, k=1.):
        p = V(p); s.cyl(p, p - V((0, 0, drop)), .012, .012, "gold", 5, False); c = p - V((0, 0, drop + .32 * k))
        s.lathe(c, [(0, -.26 * k), (.10 * k, -.24 * k), (.15 * k, -.2 * k)], "gold", 8)
        s.lathe(c, [(.15 * k, -.2 * k), (.19 * k, 0), (.15 * k, .2 * k)], "paper", 8)
        s.lathe(c, [(.21 * k, .19 * k), (.12 * k, .27 * k), (.03 * k, .35 * k), (0, .36 * k)], "gold", 8)
        for i in range(8): a = i * math.tau / 8; s.beam(c + V((math.cos(a) * .16 * k, math.sin(a) * .16 * k, -.2 * k)), c + V((math.cos(a) * .16 * k, math.sin(a) * .16 * k, .2 * k)), .015, .015, "gold")

    def steps(s, c, w, n, rise=.17, run=.34, rz=0.):
        M = Matrix.Rotation(rz, 4, "Z")
        for i in range(n): s.box(V(c) + M @ V((0, -(i + .5) * run, -(i + .5) * rise - .3)), (w, run + .03, rise + .6), "stone", rz)

    def save(s):
        bmesh.ops.remove_doubles(s.bm, verts=[v for v in s.bm.verts], dist=1e-4); bmesh.ops.recalc_face_normals
        me = bpy.data.meshes.new(s.name)
        for m in MATS: me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
        s.bm.to_mesh(me); s.bm.free(); o = bpy.data.objects.new(s.name, me); bpy.context.scene.collection.objects.link(o)
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.export_scene.gltf(filepath=f"{OUT}/{s.name}.glb", export_format="GLB", use_selection=True, export_yup=True, export_animations=False)
        print("BUILT", s.name, len(me.polygons)); return o


bpy.ops.wm.read_factory_settings(use_empty=True)
os.makedirs(OUT, exist_ok=True)
