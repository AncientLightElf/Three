"""Decimate the segmented Phoenix Flame Dancer, skin her to the 'bone_*' skeleton with chains for hair, skirt and sleeves, and bring her into a neutral rest pose.
usage: python phoenix_rig.py <source.glb> <segment.npz> <out.glb> [triangles]
In the result every bone rests without rotation, so bone space is world space: Y up, she faces +Z, her left is +X."""
import sys
from pathlib import Path
import bpy
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.sparse import coo_matrix, diags
sys.path.insert(0, str(Path(__file__).parent))
from pose import I, Rot, between, frame  # noqa: E402
from skinned import Glb  # noqa: E402

SRC, SEG, OUT, TRIS = sys.argv[-4], sys.argv[-3], sys.argv[-2], int(sys.argv[-1])
HEIGHT = 1.68
CHAINS = {  # parent and joints; the last point is the tip
    "HairC": ("Head", (0, .36, -.03), (0, .28, -.07), (0, .20, -.13), (0, .10, -.14)),
    "HairL": ("Head", (.05, .36, -.02), (.11, .29, -.06), (.17, .21, -.12), (.21, .10, -.14)), "HairR": ("Head", (-.05, .36, -.02), (-.11, .29, -.06), (-.17, .21, -.12), (-.21, .10, -.14)),
    "SkirtLO": ("Hips", (.09, .02, .05), (.11, -.12, .04), (.14, -.25, -.01), (.19, -.35, -.05), (.16, -.46, -.09)), "SkirtRO": ("Hips", (-.10, .02, .03), (-.125, -.12, .03), (-.16, -.25, -.01), (-.19, -.36, -.05), (-.18, -.45, -.09)),
    "SkirtLI": ("Hips", (.05, .02, -.05), (.06, -.12, -.07), (.08, -.24, -.09), (.09, -.35, -.10)), "SkirtRI": ("Hips", (-.06, .02, -.05), (-.075, -.12, -.07), (-.09, -.24, -.09), (-.10, -.34, -.10)),
    "SleeveLO": ("LeftArm", (.12, .20, -.02), (.18, .08, -.03), (.20, -.03, -.07), (.27, -.10, -.11), (.24, -.25, -.18)), "SleeveRO": ("RightArm", (-.12, .20, .03), (-.19, .08, 0), (-.21, -.02, -.05), (-.28, -.10, -.10), (-.23, -.26, -.17)),
    "SleeveLI": ("LeftArm", (.10, .24, .02), (.105, .17, .01), (.135, .09, .02)), "SleeveRI": ("RightArm", (-.10, .24, .07), (-.115, .17, .08), (-.14, .09, .085)),
}
BODY = [  # name, parent, head, tail, reach
    ("Hips", None, (-.005, .085, .072), (-.005, .15, .078), .09), ("Spine", "Hips", (-.005, .15, .078), (.008, .21, .07), .07), ("Spine1", "Spine", (.008, .21, .07), (0, .325, .045), .08),
    ("Neck", "Spine1", (0, .325, .045), (0, .365, .055), .03), ("Head", "Neck", (0, .365, .055), (0, .48, .05), .08),
    ("LeftClav", "Spine1", (.015, .315, .035), (.062, .312, .012), .04), ("LeftArm", "LeftClav", (.062, .312, .012), (.107, .182, .002), .024), ("LeftForeArm", "LeftArm", (.107, .182, .002), (.183, .088, .02), .024), ("LeftHand", "LeftForeArm", (.183, .088, .02), (.225, .06, .024), .024),
    ("LeftFingers1", "LeftHand", (.225, .060, .024), (.245, .046, .026), .016), ("LeftFingers2", "LeftFingers1", (.245, .046, .026), (.262, .030, .028), .016), ("LeftThumb", "LeftHand", (.200, .066, .045), (.216, .048, .062), .012),
    ("RightClav", "Spine1", (-.015, .315, .042), (-.064, .312, .062), .04), ("RightArm", "RightClav", (-.064, .312, .062), (-.120, .190, .070), .024), ("RightForeArm", "RightArm", (-.120, .190, .070), (-.206, .113, .097), .024), ("RightHand", "RightForeArm", (-.206, .113, .097), (-.245, .088, .101), .024),
    ("RightFingers1", "RightHand", (-.245, .088, .101), (-.264, .073, .103), .016), ("RightFingers2", "RightFingers1", (-.264, .073, .103), (-.280, .056, .104), .016), ("RightThumb", "RightHand", (-.224, .095, .122), (-.240, .078, .134), .012),
    ("LeftLegUpper", "Hips", (.052, .070, .045), (-.003, -.135, .052), .045), ("LeftLeg", "LeftLegUpper", (-.003, -.135, .052), (-.063, -.390, .008), .032), ("LeftAnkle", "LeftLeg", (-.063, -.390, .008), (-.070, -.452, .038), .026), ("LeftToe", "LeftAnkle", (-.070, -.452, .038), (-.072, -.476, .055), .022),
    ("RightLegUpper", "Hips", (-.061, .070, .104), (-.017, -.135, .153), .045), ("RightLeg", "RightLegUpper", (-.017, -.135, .153), (.025, -.398, .160), .032), ("RightAnkle", "RightLeg", (.025, -.398, .160), (.034, -.460, .185), .026), ("RightToe", "RightAnkle", (.034, -.460, .185), (.036, -.488, .203), .022),
]
SHORTS = np.array([112, 20, 34]); HEM = np.array([214, 150, 62])   # worn under the skirt, because she kicks above her head

NAME, PAR, HEADS, TAILS, REACH = [], [], [], [], []
for n, p, h, t, r in BODY: NAME.append(n); PAR.append(p); HEADS.append(h); TAILS.append(t); REACH.append(r)
for c, (p, *pts) in CHAINS.items():
    for i in range(len(pts) - 1): NAME.append(f"{c}{i + 1}"); PAR.append(p if i == 0 else f"{c}{i}"); HEADS.append(pts[i]); TAILS.append(pts[i + 1]); REACH.append(.05)
HEADS, TAILS, ID = np.array(HEADS, float), np.array(TAILS, float), {n: i for i, n in enumerate(NAME)}
S = np.load(SEG); lab, F, P = S["lab"], S["F"], S["P"]

# cloth that merely touches the body, the arms or other cloth is cut loose
a, b, top = lab[F].min(1), lab[F].max(1), P[F][:, :, 1].max(1)
F_ = F[~(((a == 1) & (b == 3) & (top < .02)) | ((a == 1) & (b == 2) & (top < .31)) | ((a == 1) & (b == 4) & (top < .22)) | ((a > 1) & (a != b)))]; keep = np.isin(np.arange(len(F)), np.flatnonzero(~(((a == 1) & (b == 3) & (top < .02)) | ((a == 1) & (b == 2) & (top < .31)) | ((a == 1) & (b == 4) & (top < .22)) | ((a > 1) & (a != b)))))
bpy.ops.wm.read_factory_settings(use_empty=True); me = bpy.data.meshes.new("Phoenix"); me.from_pydata(P.tolist(), [], F_.tolist()); uv = me.uv_layers.new(name="uv"); uv.data.foreach_set("uv", S["UV"][keep].ravel().astype(np.float32))
ob = bpy.data.objects.new("Phoenix", me); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
for k in (1, 2, 3, 4): ob.vertex_groups.new(name=str(k)).add(np.flatnonzero(lab == k).tolist(), 1, "REPLACE")
fine = ob.vertex_groups.new(name="fine"); fine.add(np.flatnonzero((lab == 1) & ((P[:, 1] > .34) | (np.abs(P[:, 0]) > .18))).tolist(), 1, "REPLACE")   # face and hands keep more detail
mod = ob.modifiers.new("d", "DECIMATE"); mod.ratio = TRIS / len(F_); mod.vertex_group = "fine"; mod.vertex_group_factor = .6; mod.invert_vertex_group = True; bpy.ops.object.modifier_apply(modifier="d")
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.mesh.delete_loose(); bpy.ops.object.mode_set(mode="OBJECT"); me = ob.data
get = lambda x, k, n, t: (lambda q: (x.foreach_get(k, q), q)[1])(np.empty(n, t))
V = get(me.vertices, "co", len(me.vertices) * 3, np.float32).reshape(-1, 3).astype(float); T = get(me.loops, "vertex_index", len(me.loops), np.int32).reshape(-1, 3); UV = get(me.uv_layers[0].data, "uv", len(me.loops) * 2, np.float32).reshape(-1, 3, 2); n = len(V)
L = np.zeros((n, 5))
for v in me.vertices:
    for q in v.groups:
        if q.group < 4: L[v.index, q.group + 1] = q.weight
lab = L.argmax(1); x, y, z = V.T; print("triangles", len(T), "vertices", n)

# ---- weights -----------------------------------------------------------------------------------
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def seg(i): a, d = HEADS[i], TAILS[i] - HEADS[i]; t = np.clip((V - a) @ d / (d @ d), 0, 1); return np.linalg.norm(V - a - t[:, None] * d, axis=1)
D = np.stack([seg(i) for i in range(len(NAME))], 1); W = np.zeros((n, len(NAME)))
def give(mask, names, power=6, soft=.02):
    k = [ID[a] for a in names]; w = 1 / (D[np.ix_(mask, k)] / np.array([REACH[i] for i in k]) + soft) ** power; W[np.ix_(mask, k)] = w / w.sum(1, keepdims=True)
line = lambda k, a, b: np.linalg.norm(V[:, None] - S[k][None, a:b, :3], axis=2)
armd = {s: (line(s + "Arm", 0, 99) / 1.5 < S[s + "Arm"][None, :, 3]).any(1) for s in ("Left", "Right")}
body = lab == 1; low = body & (y < -.02); left = D[:, ID["LeftLegUpper"]] / 1; near = {s: np.min([D[:, ID[s + k]] for k in ("LegUpper", "Leg", "Ankle", "Toe")], 0) for s in ("Left", "Right")}
torso = ["Hips", "Spine", "Spine1", "Neck", "LeftClav", "RightClav"]
give(body & (y >= -.02), torso + ["LeftLegUpper", "RightLegUpper"], 5)
for s, q in (("Left", 1), ("Right", -1)):
    m = body & armd[s] & (q * x > .035) & (y < .345); give(m, torso + [s + k for k in ("Arm", "ForeArm", "Hand", "Fingers1", "Fingers2", "Thumb")], 6)
    m = body & (q * x > .11) & (y > .0) & (y < .24) & ~((y < .03) & (q * x < .15)); m &= armd[s] | (q * x > .165); give(m, [s + k for k in ("Arm", "ForeArm", "Hand", "Fingers1", "Fingers2", "Thumb")], 6)
    give(low & (near[s] <= near["Right" if q > 0 else "Left"]), ["Hips"] + [s + k for k in ("LegUpper", "Leg", "Ankle", "Toe")] if s else [], 6)
m = body & (y > .345); give(m, ["Neck", "Head"], 6); m = body & (y > .368); W[m] = 0; W[m, ID["Head"]] = 1
of = lambda *c: [k for k in NAME for p in c if k.startswith(p) and k[len(p):].isdigit()]
def cloth(mask, chains, root, f):   # f: share of the chain, the rest stays with the body
    give(mask, of(*chains), 4, .05); W[mask] *= f[mask, None]; W[mask] += root[mask] * (1 - f[mask, None])
one = lambda k: np.eye(len(NAME))[ID[k]][None].repeat(n, 0)
hair = lab == 2; cloth(hair, ("HairC", "HairL", "HairR"), one("Head"), 1 - ss(.31, .385, y))
hip = one("Hips"); reach = {s: 1 - ss(1.1, 2.0, D[:, ID[s + "LegUpper"]] / .045) for s in ("Left", "Right")}
for s in ("Left", "Right"): h = .55 * reach[s] * (1 - ss(-.01, .075, y)) * (z > .0); hip = hip * (1 - h[:, None]) + one(s + "LegUpper") * h[:, None]
skirt = lab == 3; flap = np.exp(-(x / .05) ** 2) * (z < 0) * ss(-.075, -.04, y); tassel = (x < -.07) & (z > .125); f = (1 - ss(-.09, .045, y)) * (1 - flap) * (~tassel * 1.); cloth(skirt, ("SkirtLO", "SkirtLI"), hip, f); m = skirt & (x < 0); cloth(m, ("SkirtRO", "SkirtRI"), hip, f)
sl = lab == 4; cloth(sl & (x > 0), ("SleeveLO", "SleeveLI"), one("LeftArm"), 1 - ss(.18, .235, y)); cloth(sl & (x < 0), ("SleeveRO", "SleeveRI"), one("RightArm"), 1 - ss(.18, .235, y))
E = np.unique(np.sort(np.r_[T[:, :2], T[:, 1:], T[:, [2, 0]]], 1), axis=0); A = coo_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(n, n)).tocsr(); A = diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A
hard = W[:, ID["Head"]] > .999; fingers = body & (np.abs(x) > .2)
for i in range(14): X = .5 * W + .5 * (A @ W); X[hard] = W[hard]; X[fingers] = X[fingers] if i < 2 else W[fingers]; W = X
top = np.argsort(-W, 1)[:, :4]; w4 = np.take_along_axis(W, top, 1); w4[w4 < .01] = 0; w4 /= w4.sum(1, keepdims=True)

# ---- neutral rest pose -------------------------------------------------------------------------
pt = lambda k: HEADS[ID[k]]; tip = lambda k: TAILS[ID[k]]; UP = np.array([0, 1., 0]); depth = lambda k: 0 if PAR[ID[k]] is None else 1 + depth(PAR[ID[k]])
yaw = lambda l, r: Rot.from_euler("Y", -np.degrees(np.arctan2(-(l - r)[2], (l - r)[0])), degrees=True); Q = {}
Q["Hips"], Q["Spine1"] = yaw(pt("LeftLegUpper"), pt("RightLegUpper")), yaw(pt("LeftArm"), pt("RightArm")); Q["Spine"] = Rot.concatenate([Q["Hips"], Q["Spine1"]]).mean(); Q["Head"] = Rot.from_euler("X", -4, degrees=True); Q["Neck"] = Rot.concatenate([Q["Spine1"], Q["Head"]]).mean()
turn = lambda k, d, base: between(base.apply(tip(k) - pt(k)), np.array(d, float)) * base
for s, q in (("Left", 1), ("Right", -1)):
    Q[s + "Clav"] = Q["Spine1"]; Q[s + "Arm"] = turn(s + "Arm", (q * .5, -.86, 0), Q["Spine1"]); Q[s + "ForeArm"] = turn(s + "ForeArm", (q * .46, -.87, .16), Q[s + "Arm"]); Q[s + "Hand"] = turn(s + "Hand", (q * .40, -.90, .14), Q[s + "ForeArm"])
    for k in ("Fingers1", "Fingers2", "Thumb"): Q[s + k] = Q[s + "Hand"]
    toe = yaw_ = Rot.from_euler("Y", {"Left": 9, "Right": -8}[s] + q * 6, degrees=True)
    Q[s + "LegUpper"] = turn(s + "LegUpper", (q * .02, -1, 0), I); Q[s + "Leg"] = turn(s + "Leg", (q * .0, -1, -.045), I); Q[s + "Ankle"] = toe * Rot.from_euler("X", -40, degrees=True); Q[s + "Toe"] = toe * Rot.from_euler("X", -46, degrees=True)
order = sorted(NAME, key=depth); at = {}
for k in order:
    p = PAR[ID[k]]; Q.setdefault(k, Q[p] if p and k[:-1] not in () else I); at[k] = np.zeros(3) if p is None else at[p] + Q[p].apply(pt(k) - pt(p))
move = np.zeros((n, 3))
for j in range(4):
    for i in np.unique(top[:, j]): m = (top[:, j] == i) & (w4[:, j] > 0); k = NAME[i]; move[m] += w4[m, j, None] * (Q[k].apply(V[m] - pt(k)) + at[k])
sole = move[body & (np.isin(top[:, 0], [ID["LeftToe"], ID["RightToe"], ID["LeftAnkle"], ID["RightAnkle"]]))][:, 1]; floor = np.percentile(sole, 1); crown = move[(lab == 2) & (np.abs(x) < .02)][:, 1].max(); k_ = HEIGHT / (crown - floor)
for s in ("Left", "Right"): m = body & np.isin(top[:, 0], [ID[s + "Toe"], ID[s + "Ankle"]]); print(s, "sole", (move[m][:, 1].min() - floor).round(3))
V = (move - [at["Hips"][0] * 0, floor, 0]) * k_; at = {k: (v - [0, floor, 0]) * k_ for k, v in at.items()}; tips = {k: at[k] + Q[k].apply(tip(k) - pt(k)) * k_ for k in NAME}
mid = np.array([(at["LeftLegUpper"][0] + at["RightLegUpper"][0]) / 2, 0, at["Hips"][2]]); V -= mid; at = {k: v - mid for k, v in at.items()}; tips = {k: v - mid for k, v in tips.items()}

# ---- textures: shorts under the skirt ----------------------------------------------------------
src = Glb(SRC); tex = [src.image(i).convert("RGB") for i in range(3)]; size = tex[0].size[0]; paint = Image.new("L", tex[0].size); hem = Image.new("L", tex[0].size); d0, d1 = ImageDraw.Draw(paint), ImageDraw.Draw(hem)
Y0 = S["P"]; UV0 = S["UV"]; l0 = S["lab"]; skin = S["skin"] | (~S["cloth"] & (Y0[:, 2] < .1))
along = np.min([np.linalg.norm(Y0 - pt(s + "LegUpper"), axis=1) for s in ("Left", "Right")], 0); part = (l0 == 1) & (Y0[:, 1] < .098) & (np.abs(Y0[:, 0] + .005) < .13)
fa = F[(part & (Y0[:, 1] > -.045 + .0))[F].all(1)]; fu = UV0[(part & (Y0[:, 1] > -.045))[F].all(1)] * size; hm = (Y0[fa][:, :, 1].mean(1) < -.037)
for t, h in zip(fu, hm):
    q = [tuple(v) for v in t]; d0.polygon(q, fill=255, outline=255)
    if h: d1.polygon(q, fill=255, outline=255)
base = np.asarray(tex[0]).astype(float); shade = np.clip(base.max(2) / 215, .35, 1.05)[..., None]; k0, k1 = (np.asarray(i.filter(ImageFilter.MaxFilter(3))).astype(float)[..., None] / 255 for i in (paint, hem))
base = base * (1 - k0) + SHORTS * shade * k0; base = base * (1 - k1) + HEM * shade * k1; tex[0] = Image.fromarray(base.clip(0, 255).astype(np.uint8))

# ---- file --------------------------------------------------------------------------------------
key = np.c_[T.ravel(), np.round(UV.reshape(-1, 2) * 8192).astype(int)]; _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); vi = T.ravel()[first]; uv = UV.reshape(-1, 2)[first]; tri = inv.reshape(-1, 3)
fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); N = np.zeros_like(V); [np.add.at(N, T[:, i], fn) for i in range(3)]; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
g = Glb.__new__(Glb); g.views, g.meta = [], []
g.j = dict(asset=dict(version="2.0", generator="phoenix_rig.py", copyright="Phoenix Flame Dancer by Lucia Eriksen, CC BY 4.0, modified"), scene=0, accessors=[], images=[], textures=[], samplers=[dict(magFilter=9729, minFilter=9987)], extensionsUsed=["EXT_texture_webp"], extensionsRequired=["EXT_texture_webp"], animations=[], nodes=[], meshes=[], skins=[])
t = [g.texture(i, q) for i, q in zip(tex, (90, 82, 86))]; g.j["materials"] = [dict(name="phoenix", doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=t[0]), metallicRoughnessTexture=dict(index=t[1])), normalTexture=dict(index=t[2]))]
g.j["meshes"] = [dict(name="Phoenix", primitives=[g.primitive(V[vi], N[vi], uv, tri, top[vi], w4[vi], 0)])]
used = {k: i for i, k in enumerate(NAME)}
for k in NAME:
    p = PAR[ID[k]]; node = dict(name="bone_" + k, translation=(at[k] - (at[p] if p else 0)).tolist()); kids = [i for i, c in enumerate(NAME) if PAR[i] == k]
    if k[:-1] in CHAINS and not kids: node["children"] = [len(NAME) + len(g.j.setdefault("_tips", []))]; g.j["_tips"].append(dict(name=f"bone_{k[:-1]}Tip", translation=(tips[k] - at[k]).tolist()))
    elif kids: node["children"] = kids
    g.j["nodes"].append(node)
g.j["nodes"] += g.j.pop("_tips"); m = len(g.j["nodes"]); g.j["nodes"] += [dict(name="PhoenixBody", mesh=0, skin=0), dict(name="Phoenix", children=[0, m])]; g.j["scenes"] = [dict(nodes=[m + 1])]
inv = np.tile(np.eye(4), (len(NAME), 1, 1)); inv[:, 3, :3] = [-at[k] for k in NAME]; g.j["skins"] = [dict(joints=list(range(len(NAME))), inverseBindMatrices=g.add(inv.reshape(-1, 16), "MAT4"), skeleton=0)]
g.save(OUT); print("bones", len(NAME), "height", round(float(V[:, 1].max()), 2), "KB", Path(OUT).stat().st_size // 1024)
