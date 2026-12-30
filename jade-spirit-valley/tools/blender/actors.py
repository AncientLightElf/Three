"""Residents of Qingyun Peak, posed from rigged models and baked to static meshes: the Sword Emperor at rest, the white nine-tailed fox, the horned black wolf.
usage: python actors.py <dir with decoded hero-azure.glb, fox.glb, wolf.glb> <outdir>  ->  qingyun_{emperor,fox,wolf}.glb"""
import sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from scipy.ndimage import gaussian_filter
sys.path.insert(0, str(Path(__file__).parent))
from pbr import jpg, write  # noqa: E402

SRC, OUT = sys.argv[1:3]; TAU = 2 * np.pi; unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def load(name, drop=()):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f"{SRC}/{name}.glb"); arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere") or o.name in drop: bpy.data.objects.remove(o)
    if arm.animation_data: arm.animation_data_clear()
    for b in arm.pose.bones: b.matrix_basis.identity()
    for b in arm.pose.bones: b.rotation_mode = "QUATERNION"
    return arm


def aim(arm, bone, d=None, roll=None, tip=None):
    """turn a bone about its head so that it (or the line to the head of bone `tip`) points along d; `roll` = (axis, degrees) in world space"""
    b = arm.pose.bones[bone]; bpy.context.view_layer.update(); M = arm.matrix_world @ b.matrix; h = M.translation.copy(); R = Matrix()
    if d is not None: e = (arm.matrix_world @ (arm.pose.bones[tip].head if tip else b.tail)) - h; R = e.rotation_difference(Vector(d)).to_matrix().to_4x4()
    if roll: R = Matrix.Rotation(np.radians(roll[1]), 4, Vector(roll[0])) @ R
    b.matrix = arm.matrix_world.inverted() @ Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ M; bpy.context.view_layer.update()


def bake(tris, keep=lambda n: True):
    """evaluated mesh, glTF axes, one block per material"""
    out = {}
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        n = len(o.data.polygons); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); q = bpy.data.objects.new("b", me); bpy.context.scene.collection.objects.link(q); q.matrix_world = o.matrix_world
        t = tris.get(o.name) or tris.get("*")
        if t and t < n: m = q.modifiers.new("d", "DECIMATE"); m.ratio = t / n; bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(q.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        me.transform(q.matrix_world); me.calc_loop_triangles(); L = np.array([l.vertex_index for l in me.loops]); T = np.array([t.loops[:] for t in me.loop_triangles]); V = np.array([v.co[:] for v in me.vertices]); N = np.array([c.vector[:] for c in me.corner_normals]); uv = np.array([u.uv[:] for u in me.uv_layers[0].data])
        key = np.c_[L, (uv * 8192).round(), (N * 40).round()].astype(int); _, f, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); z = lambda a: np.c_[a[:, 0], a[:, 2], -a[:, 1]]; uv[:, 1] = 1 - uv[:, 1]
        out[o.name] = dict(V=z(V[L[f]]), N=z(N[f]), uv=uv[f], F=inv.ravel()[T], mat=o.data.materials[0])
    return out


def image(mat, socket):
    n = mat.node_tree.nodes["Principled BSDF"].inputs[socket]; todo = [n]
    while todo:
        s = todo.pop()
        for l in s.links:
            if l.from_node.type == "TEX_IMAGE": i = l.from_node.image; a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(i.size[1], i.size[0], 4)[::-1, :, :3]
            todo += list(l.from_node.inputs)
    return None


pic = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8))
def maps(mat, recolor=lambda c: c, size=1024, rough=None):
    c, n, o = [image(mat, s) for s in ("Base Color", "Normal", "Roughness")]; f = lambda a: pic(a).resize((size, size), Image.LANCZOS); flat = np.ones((8, 8, 3)) * [.5, .5, 1]; o = np.ones((8, 8, 3)) * [1, rough or .75, 0] if o is None or rough else o * [0, 1, 0] + [1, 0, 0]
    return [jpg(f(recolor(c)), 86), jpg(f(n), 84, 0) if n is not None else jpg(pic(flat)), jpg(f(o), 76) if o.shape[0] > 8 else jpg(pic(o))]


def sweep(P, R, sides=8, color=(1, 1, 1), mat="horn", flat=1.):
    """tapered tube through points"""
    P = np.asarray(P, float); T = unit(np.gradient(P, axis=0)); u = unit(np.cross(T[0], [.3, .2, 1.])); a = np.arange(sides) / sides * TAU; V, N = [], []
    for p, t, r in zip(P, T, R): u = unit(u - t * (u @ t)); w = np.cross(t, u); d = np.cos(a)[:, None] * u + np.sin(a)[:, None] * w * flat; V.append(p + d * r); N.append(unit(d))
    k = len(P); F = [t for i in range(k - 1) for j in range(sides) for t in ((i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides), (i * sides + j, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j))]
    V, N = np.concatenate(V), np.concatenate(N); return dict(material=mat, V=V, N=N, uv=V[:, :2], F=np.array(F), color=color)


def join(ps):
    k = 0; out = {}
    for p in ps:
        if "extra" in p or "maps" in p: out[p["material"]] = dict(p, V=[p["V"]], N=[p["N"]], uv=[p["uv"]], F=[p["F"]]); continue
        q = out.setdefault(p["material"], dict(p, V=[], N=[], uv=[], F=[], k=0)); [q[s].append(p[s]) for s in ("V", "N", "uv")]; q["F"].append(np.asarray(p["F"]) + q["k"]); q["k"] += len(p["V"])
    return [dict(q, **{s: np.concatenate(q[s]) for s in ("V", "N", "uv", "F")}) for q in out.values()]


def drape(V, mask, n=84):
    """outer robe laid over the legs: the highest point under each cell, relaxed like heavy cloth, with folds running from the waist to the hem"""
    L = V[mask]; x0, x1, z0, z1 = -.86, .66, -.10, 1.10; X, Z = np.meshgrid(np.linspace(x0, x1, n), np.linspace(z0, z1, n), indexing="ij"); H = np.zeros((n, n)); i = np.clip(((L[:, 0] - x0) / (x1 - x0) * n).astype(int), 0, n - 1); j = np.clip(((L[:, 2] - z0) / (z1 - z0) * n).astype(int), 0, n - 1); np.maximum.at(H, (i, j), L[:, 1])
    from scipy.ndimage import grey_dilation
    H = grey_dilation(H, 5); top = H.copy()
    for _ in range(9): H = np.maximum(gaussian_filter(H, 1.), top * .97)
    H = gaussian_filter(H, 1.2) + .022; a = np.arctan2(X + .06, Z + .12); r = np.hypot(X + .06, Z + .12); fold = np.sin(a * 13 + 2.2 * np.sin(a * 3.1) + r * 1.5) * .5 + np.sin(a * 29 + 4 * r) * .22; H = H + fold * .030 * np.clip((r - .22) / .5, 0, 1)
    edge = np.hypot((X + .10) / .74, (Z - .42) / .58) + .055 * np.sin(a * 9 + 1) + .03 * np.sin(a * 21); m = np.where((edge > 1) & (edge < 1.12), 1 / edge, 1); X = (X + .10) * m - .10; Z = (Z - .42) * m + .42; k = np.clip((1.04 - edge) / .16, 0, 1); H = np.where(edge < 1.04, H * (k * k * (3 - 2 * k)) + .006, 0)
    P = np.stack([X, H, Z], -1).reshape(-1, 3); gx, gz = np.gradient(H, (x1 - x0) / (n - 1), (z1 - z0) / (n - 1)); N = unit(np.stack([-gx, np.ones_like(H), -gz], -1).reshape(-1, 3)); q = lambda i, j: i * n + j; ok = edge < 1.10
    F = [t for i in range(n - 1) for j in range(n - 1) if ok[i, j] and ok[i + 1, j] and ok[i, j + 1] and ok[i + 1, j + 1] for t in ((q(i, j), q(i, j + 1), q(i + 1, j + 1)), (q(i, j), q(i + 1, j + 1), q(i + 1, j)))]
    hem = np.clip((edge - .86) / .05, 0, 1) * np.clip((.99 - edge) / .03, 0, 1); C = (np.array([.86, .87, .88]) * (.80 + .20 * np.clip(fold.reshape(-1, 1) + .6, 0, 1))) * (1 - hem.reshape(-1, 1)) + np.array([.46, .56, .68]) * hem.reshape(-1, 1); return dict(material="robe", V=P, N=N, uv=P[:, [0, 2]], F=np.array(F), extra=dict(COLOR_0=np.c_[C, np.ones(len(C))]))


def hair(head, r):
    """long locks from the crown down the back and over the right shoulder"""
    out = []
    for i in range(26):
        a = (i / 25 - .5) * 2.5; s = np.array([np.sin(a), 0, -np.cos(a)]); L = r.uniform(.50, .74); side = np.array([np.sin(a) * .5, 0, -.25]) * r.uniform(.6, 1.2); o = head + s * .085 + [0, .075, 0]
        out.append(sweep([o, o + s * .035 + [0, -.10, 0], o + s * .055 + side * .15 + [0, -.24, 0], o + s * .09 + side * .28 + [0, -L * .7, 0], o + s * .10 + side * .42 + [r.normal(0, .02), -L, 0]], np.array([.020, .026, .024, .018, .002]) * r.uniform(.8, 1.2), 5, (.028, .026, .032), "hair", .5))
    return out


def emperor():
    a = load("hero-azure"); A = lambda *v, **k: aim(a, *v, **k)
    A("hips", roll=((1, 0, 0), 13)); A("spine", roll=((1, 0, 0), -7)); A("upperChest", roll=((0, 0, 1), -10)); A("neck", roll=((1, 0, 0), 12)); A("head", roll=((1, 0, 0), 16)); A("head", roll=((0, 0, 1), -16))
    A("leftUpperLeg", (.30, -.74, .60), tip="leftLowerLeg"); A("leftLowerLeg", (.06, -.30, -.95), tip="leftFoot"); A("leftFoot", roll=((1, 0, 0), 14))
    A("rightUpperLeg", (-.50, -.86, -.02), tip="rightLowerLeg"); A("rightLowerLeg", (.30, -.94, -.06), tip="rightFoot"); A("rightFoot", roll=((1, 0, 0), -62))
    A("leftUpperArm", (.42, -.72, -.42), tip="leftLowerArm"); A("leftLowerArm", (.02, -.86, -.12), tip="leftHand"); A("leftHand", roll=((1, 0, 0), -50))
    A("rightUpperArm", (-.52, -.40, -.76), tip="rightLowerArm"); A("rightLowerArm", (-.14, -.86, -.36), tip="rightHand")
    b = bake({"*": 16000})["hero-azure"]; lo = np.percentile(b["V"][:, 1], .6); b["V"][:, 1] -= lo; h = a.matrix_world @ a.pose.bones["head"].head; head = np.array([h.x, h.z - lo, -h.y]); hip = a.matrix_world @ a.pose.bones["hips"].head; hz = -hip.y; V = b["V"]; legs = (V[:, 1] < hip.z - lo + .16) & (V[:, 2] > hz + .02); print("head", head, "hip", hip, lo); warm = lambda c: np.clip(c ** .82 * [1.06, 1.03, 1.0], 0, 1)
    write(f"{OUT}/qingyun_emperor.glb", "emperor", join([dict(b, F=b["F"][~(legs & (V[:, 2] > hz + .10))[b["F"]].all(1)], material="emperor", maps=maps(b["mat"], warm)), drape(V, legs)] + hair(head, np.random.default_rng(4))))


def beast(name, down, head, tails, tris, recolor, scale, fur, extra=lambda B: []):
    a = load(name, ("Body_LOD1",)); a.location.z -= down; A = lambda *v, **k: aim(a, *v, **k); A("hips", roll=((1, 0, 0), -5))
    for s, q in ((".L", 1), (".R", -1)):
        A("h_upper" + s, (q * .42, -.80, -.12)); A("h_lower" + s, (q * .10, .92, -.36)); A("h_meta" + s, (q * .10, -1, -.10)); A("h_toe" + s, (q * .04, -1, -.03)); A("f_upper" + s, (q * .12, .42, -.55)); A("f_lower" + s, (q * .04, -1, -.36)); A("f_meta" + s, (q * .03, -1, -.10)); A("f_toe" + s, (q * .02, -1, -.02))
    for b, d in head: A(b, d)
    tails(A, a); B = bake(tris); lo = np.percentile(B["Body_LOD0"]["V"][:, 1], .4); bones = {b.name: (lambda h: np.array([h.x, h.z - lo, -h.y]))(a.matrix_world @ b.head) for b in a.pose.bones}; P = []
    for n, b in B.items(): b["V"][:, 1] -= lo; P.append(dict(b, material=n.split("_")[0].lower(), maps=maps(b["mat"], recolor if n != "Eyes" else lambda c: c, 1024 if n != "Eyes" else 64, .8 if n != "Eyes" else .15)))
    P += extra(bones); P += mane(B["Body_LOD0"], bones, *fur)
    for p in P: p["V"] = p["V"] * scale
    write(f"{OUT}/qingyun_{name}.glb", name, P)


def mane(body, bones, color, n, reach, L, r=np.random.default_rng(2)):
    """tapered locks on neck, cheeks and chest, combed backwards"""
    V, N = body["V"], body["N"]; a, b = bones["neck3"], bones["chest"]; d = b - a; t = ((V - a) @ d) / (d @ d); near = np.linalg.norm(V - a - np.clip(t, 0, 1)[:, None] * d, axis=1); w = np.nonzero((t > -.12) & (t < reach) & (near < .34) & (V[:, 1] > bones["f_lower.L"][1] + .04))[0]; out = []; back = unit(d) * .75 + np.array([0, -.55, 0])
    for i in r.choice(w, n): g = unit(back - N[i] * (back @ N[i]) + r.normal(0, .22, 3)); l = L * r.uniform(.6, 1.25); p = V[i] - N[i] * .012; out.append(sweep([p, p + g * l * .35 + N[i] * .030, p + g * l * .7 + N[i] * .034, p + g * l + N[i] * .016], np.array([.020, .026, .017, .001]) * (L / .17) ** .5, 5, np.array(color) * r.uniform(.8, 1.35), "fur", .5))
    c = np.concatenate([np.tile(np.r_[o["color"], 1.], (len(o["V"]), 1)) for o in out]); m = join([dict(o, color=(1, 1, 1)) for o in out])[0]; return [dict(m, extra=dict(COLOR_0=np.clip(c, 0, 1)))]


def white(c): l = c.mean(2); d = (l + .05) / (gaussian_filter(l, 14) + .05); return np.clip(np.array([.93, .905, .87]) * np.clip(d, .55, 1.25)[..., None] ** .8, 0, 1)
def black(c): l = c.mean(2); d = (l + .03) / (gaussian_filter(l, 14) + .03); return np.clip(np.array([.150, .140, .145]) * np.clip(d, .45, 2.0)[..., None] ** 1.1, 0, 1)


def fan(A, a):
    for t in range(9):
        q = (t - 4) / 4                                            # low fan behind the body, tips curling up
        for k in range(5): h = .10 + .16 * (1 - q * q) + .10 * k * (1 - .5 * q * q); A(f"tail{t}_{k}", (q * 1.15 + .25 * q * (k > 2), .75 - .16 * k * abs(q), h + .06 * (t % 2)))


def regalia(B):
    h, n = B["head"], B["neck2"]; out = []; horn = (.33, .25, .16)
    for s in (1, -1):                                               # antler-like horns swept back
        b = h + [s * .055, .10, -.10]; out.append(sweep([b, b + [s * .05, .10, -.04], b + [s * .10, .19, -.11], b + [s * .10, .28, -.20], b + [s * .06, .36, -.25]], [.026, .022, .017, .011, .002], color=horn)); out.append(sweep([b + [s * .06, .12, -.05], b + [s * .11, .18, .0], b + [s * .13, .25, .02]], [.015, .010, .002], 6, horn))
    f = unit(B["neck3"] - B["neck1"]); u = unit(np.cross([1., 0, 0], f)); q = np.linspace(0, TAU, 25); n = B["neck1"] * .55 + n * .45; ring = [n + np.array([1., 0, 0]) * np.cos(t) * .195 + u * np.sin(t) * .235 for t in q]; out.append(sweep(ring, [.022] * 25, 8, (.8, .55, .2), "gold")); 
    g = max((n - u * .25, n + u * .25), key=lambda p: p[2] - p[1]); out.append(sweep([g + [0, .03, .02], g + [0, -.0, .03], g + [0, -.06, .035], g + [0, -.10, .03]], [.004, .036, .036, .004], 10, (.2, .62, .45), "jade", .4)); out.append(sweep([g + [0, -.10, .03], g + [0, -.16, .03], g + [0, -.24, .025]], [.006, .012, .018], 6, (.2, .55, .42), "jade")); return out


emperor()
beast("fox", .37, [("neck1", (-.12, -1, -.12)), ("neck2", (-.10, -1, -.34)), ("neck3", (.10, -1, -.20)), ("head", (.10, -1, -.12))], fan, {"Body_LOD0": 7000, "Tails": 9000}, white, 1.45, ((.80, .77, .72), 150, .55, .10))
beast("wolf", .49, [("neck1", (0, -.62, .60)), ("neck2", (0, -.50, .75)), ("neck3", (0, -.62, .66)), ("head", (0, -1, .10))], lambda A, a: [A(f"tail0_{k}", (.35 + .22 * k, .8 - .2 * k, -.20 + .05 * k)) for k in range(4)], {"Body_LOD0": 11000}, black, 1.55, ((.030, .027, .030), 420, .95, .19), regalia)
