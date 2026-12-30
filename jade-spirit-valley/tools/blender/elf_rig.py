"""Build the shared 'bone_*' skeleton for the elf, skin it, cut the hand off the hip, decimate.
usage: python elf_rig.py <elf_seg.blend> <out.blend> [target_tris]"""
import sys
import bpy
import bmesh  # only importable after bpy
import numpy as np
from scipy.sparse import coo_matrix, diags

SRC, OUT, TRIS = sys.argv[-3], sys.argv[-2], int(sys.argv[-1])
GROUND, SCALE = -.952, .94  # -> ~1.72 m tall
BONES = [  # name, parent, head, tail
    ("bone_Hips", None, (-.003, -.045, .075), (.0, -.045, .17)),
    ("bone_Spine", "bone_Hips", (.0, -.045, .17), (.012, -.03, .32)),
    ("bone_Spine1", "bone_Spine", (.012, -.03, .32), (.03, .045, .535)),
    ("bone_Neck", "bone_Spine1", (.03, .045, .535), (.034, .03, .62)),
    ("bone_Head", "bone_Neck", (.034, .03, .62), (.034, .02, .88)),
    ("bone_LeftClav", "bone_Spine1", (.05, .02, .52), (.155, .0, .495)),
    ("bone_LeftArm", "bone_LeftClav", (.155, .0, .495), (.298, -.005, .325)),
    ("bone_LeftForeArm", "bone_LeftArm", (.298, -.005, .325), (.180, -.108, .212)),
    ("bone_LeftHand", "bone_LeftForeArm", (.180, -.108, .212), (.09, -.17, .22)),
    ("bone_RightClav", "bone_Spine1", (.01, .02, .52), (-.110, -.01, .495)),
    ("bone_RightArm", "bone_RightClav", (-.110, -.01, .495), (-.245, -.014, .29)),
    ("bone_RightForeArm", "bone_RightArm", (-.245, -.014, .29), (-.295, -.116, .45)),
    ("bone_RightHand", "bone_RightForeArm", (-.295, -.116, .45), (-.325, -.156, .51)),
    ("bone_LeftLegUpper", "bone_Hips", (.095, -.055, .05), (.09, -.063, -.32)),
    ("bone_LeftLeg", "bone_LeftLegUpper", (.09, -.063, -.32), (.03, -.015, -.80)),
    ("bone_LeftAnkle", "bone_LeftLeg", (.03, -.015, -.80), (.02, -.12, -.905)),
    ("bone_LeftToe", "bone_LeftAnkle", (.02, -.12, -.905), (.012, -.18, -.915)),
    ("bone_RightLegUpper", "bone_Hips", (-.105, -.025, .05), (-.125, -.183, -.30)),
    ("bone_RightLeg", "bone_RightLegUpper", (-.125, -.183, -.30), (-.10, .014, -.80)),
    ("bone_RightAnkle", "bone_RightLeg", (-.10, .014, -.80), (-.12, -.075, -.905)),
    ("bone_RightToe", "bone_RightAnkle", (-.12, -.075, -.905), (-.135, -.13, -.915)),
    ("bone_Hair1", "bone_Head", (.03, .12, .62), (.03, .19, .44)),
    ("bone_Hair2", "bone_Hair1", (.03, .19, .44), (.03, .21, .22)),
]
NAMES = [b[0] for b in BONES]
IDX = {b: i for i, b in enumerate(NAMES)}
PARTS = ["torso", "head", "hair", "cape", "larm", "rarm", "spear", "lleg", "rleg"]

bpy.ops.wm.open_mainfile(filepath=SRC)
for o in list(bpy.context.scene.objects):
    if o.type != "MESH" or len(o.data.vertices) < 1000: bpy.data.objects.remove(o)
obj = bpy.context.scene.objects[0]
bpy.context.view_layer.objects.active = obj; obj.select_set(True)
me = obj.data

# --- cut left hand / forearm from hip, close both openings -------------------------------------
bm = bmesh.new(); bm.from_mesh(me)
part = bm.verts.layers.int["part"]; uvl = bm.loops.layers.uv[0]
T, LA, H = PARTS.index("torso"), PARTS.index("larm"), PARTS.index("hair")
def split(a, b, zmax):
    fs = [f for f in bm.faces if {a, b} <= {v[part] for v in f.verts} and f.calc_center_median().z < zmax]
    bmesh.ops.delete(bm, geom=fs, context="FACES")
split(T, LA, .30); split(LA, PARTS.index("lleg"), .30); split(LA, H, 9)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
rim = [e for e in bm.edges if e.is_boundary]
from mathutils import Vector
from mathutils.kdtree import KDTree
from scipy.spatial import Delaunay
filled = 0
for pid, sign in ((T, -1), (LA, 1)):  # skin each contact footprint with a Delaunay patch over its rim
    rv = [v for v in {v for e in rim for v in e.verts} if v[part] == pid and v.co.z < .30]
    near, front = set(rv), set(rv)
    for _ in range(4):
        front = {e.other_vert(v) for v in front for e in v.link_edges} - near; near |= front
    clean = [v for v in bm.verts if v[part] == pid and v not in near and v.link_loops and v.co.z < .30]
    kd = KDTree(len(clean)); [kd.insert(v.co, i) for i, v in enumerate(clean)]; kd.balance()
    for tri in Delaunay(np.array([(v.co.x, v.co.z) for v in rv])).simplices:
        vs = [rv[i] for i in tri]
        if max((vs[i].co - vs[i - 1].co).length for i in range(3)) > .075 or bm.faces.get(vs): continue
        f = bm.faces.new(vs); f.normal_update(); f.smooth = True; filled += 1
        if f.normal.y * sign < 0: f.normal_flip()
        c = clean[kd.find(f.calc_center_median())[1]].link_loops[0][uvl].uv.copy()
        for l in f.loops: l[uvl].uv = c
print("RIM", len(rim), "PATCH", filled)
bm.normal_update(); bm.to_mesh(me); bm.free()

n = len(me.vertices)
co = np.empty(n * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3).astype(float)
lab = np.empty(n, np.int32); me.attributes["part"].data.foreach_get("value", lab)

def seg(p, a, b):
    a, b = np.array(a), np.array(b); d = b - a
    t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * d), axis=1)

ALLOW = {
    "torso": ["Hips", "Spine", "Spine1", "LeftLegUpper", "RightLegUpper", "Neck", "LeftClav", "RightClav"],
    "head": ["Head", "Neck", "Spine1"],
    "cape": ["Spine1", "Spine", "LeftClav", "RightClav", "LeftArm", "RightArm", "Neck"],
    "larm": ["LeftClav", "LeftArm", "LeftForeArm", "LeftHand"],
    "rarm": ["RightClav", "RightArm", "RightForeArm", "RightHand"],
    "spear": ["RightHand"],
    "lleg": ["LeftLegUpper", "LeftLeg", "LeftAnkle", "LeftToe"],
    "rleg": ["RightLegUpper", "RightLeg", "RightAnkle", "RightToe"],
    "hair": ["Head"],
}
D = np.stack([seg(co, b[2], b[3]) for b in BONES], 1)
W = np.zeros((n, len(BONES)))
for i, p in enumerate(PARTS):
    m = lab == i; k = [IDX["bone_" + a] for a in ALLOW[p]]
    w = 1 / (D[np.ix_(m, k)] + .004) ** (4 if p == "torso" else 6)
    W[np.ix_(m, k)] = w / w.sum(1, keepdims=True)
z = co[:, 2]
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
# hair: head -> two spring bones; front braids follow the chest instead
m = lab == PARTS.index("hair"); W[m] = 0
a, b = 1 - ss(.50, .68, z), 1 - ss(.26, .46, z)
back = ss(.0, .07, co[:, 1])
W[m, IDX["bone_Head"]] = (1 - a)[m]
W[m, IDX["bone_Hair1"]] = (a * back * (1 - b))[m]; W[m, IDX["bone_Hair2"]] = (a * back * b)[m]
W[m, IDX["bone_Spine1"]] = (a * (1 - back))[m]
m = (lab == PARTS.index("head")) & (z > .635); W[m] = 0; W[m, IDX["bone_Head"]] = 1
# cape hem below the shoulders is pure torso so arm swing never drags it
m = (lab == PARTS.index("cape")) & (co[:, 1] > .05); f = ss(.34, .5, z)[:, None]
base = np.zeros_like(W); base[:, IDX["bone_Spine1"]] = 1
W[m] = (W * f + base * (1 - f))[m]

ne = len(me.edges); ev = np.empty(ne * 2, np.int32); me.edges.foreach_get("vertices", ev); ev = ev.reshape(-1, 2)
A = coo_matrix((np.ones(2 * ne), (np.r_[ev[:, 0], ev[:, 1]], np.r_[ev[:, 1], ev[:, 0]])), shape=(n, n)).tocsr()
A = diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A
hard = np.isin(lab, [PARTS.index("spear")]) | ((lab == PARTS.index("head")) & (z > .635)) | ((lab == PARTS.index("rarm")) & (D[:, IDX["bone_RightHand"]] < .035))
fix = W[hard].copy()
fix[:] = 0
fix[np.arange(hard.sum()), np.where(lab[hard] == PARTS.index("head"), IDX["bone_Head"], IDX["bone_RightHand"])] = 1
for _ in range(45):
    W = .5 * W + .5 * (A @ W); W[hard] = fix
W[W < .01] = 0
top4 = np.argsort(-W, 1)[:, :4]; keep = np.zeros_like(W); np.put_along_axis(keep, top4, np.take_along_axis(W, top4, 1), 1)
W = keep / keep.sum(1, keepdims=True)

obj.vertex_groups.clear()
for i, nme in enumerate(NAMES):
    g = obj.vertex_groups.new(name=nme)
    q = np.round(W[:, i], 3)
    for v in np.unique(q[q > 0]): g.add(np.flatnonzero(q == v).tolist(), float(v), "REPLACE")

mod = obj.modifiers.new("dec", "DECIMATE"); mod.ratio = TRIS / len(me.polygons)
bpy.ops.object.modifier_apply(modifier="dec")
me = obj.data
while len(me.uv_layers) > 1: me.uv_layers.remove(me.uv_layers[-1])
for a in ("part", "partcol"): me.attributes.remove(me.attributes[a])
bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)

arm = bpy.data.objects.new("Elf", bpy.data.armatures.new("Elf")); bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for nme, par, hd, tl in BONES:
    e = arm.data.edit_bones.new(nme); e.head, e.tail = hd, tl
    if par: e.parent = arm.data.edit_bones[par]
bpy.ops.object.mode_set(mode="OBJECT")
obj.name = "ElfBody"; obj.parent = arm; obj.modifiers.new("arm", "ARMATURE").object = arm
bpy.ops.object.select_all(action="DESELECT"); arm.select_set(True); obj.select_set(True)
arm.scale = (SCALE,) * 3; arm.location.z = -GROUND * SCALE
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# one UV set, no fake emissive (the source baked an emissive copy that flattens lighting)
mat = obj.data.materials[0]; nt = mat.node_tree
bsdf = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
for l in list(bsdf.inputs["Emission Color"].links): nt.links.remove(l)
bsdf.inputs["Emission Strength"].default_value = 0
for x in nt.nodes:
    if x.type == "UVMAP": x.uv_map = obj.data.uv_layers[0].name
    if x.type == "NORMAL_MAP": x.uv_map = obj.data.uv_layers[0].name
print("RESULT tris", len(obj.data.polygons), "verts", len(obj.data.vertices))
bpy.ops.wm.save_as_mainfile(filepath=OUT)
