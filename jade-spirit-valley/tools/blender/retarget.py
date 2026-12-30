"""Bake Mixamo locomotion clips onto a 'bone_*' rig and export a game-ready GLB.
usage: python retarget.py <elf|inosuke> <in.blend|in.glb> <mixamo.glb> <out.glb>"""
import math
import re
import sys
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

WHO, SRC, MOCAP, OUT = sys.argv[-4:]
ELF = WHO == "elf"
FPS = 30
MAP = {"Hips": "Hips", "Spine": "Spine", "Spine2": "Spine1", "Neck": "Neck", "Head": "Head"}
for s in ("Left", "Right"):
    MAP |= {f"{s}Shoulder": f"{s}Clav", f"{s}Arm": f"{s}Arm", f"{s}ForeArm": f"{s}ForeArm", f"{s}Hand": f"{s}Hand",
            f"{s}UpLeg": f"{s}LegUpper", f"{s}Leg": f"{s}Leg", f"{s}Foot": f"{s}Ankle", f"{s}ToeBase": f"{s}Toe"}

if SRC.endswith(".blend"): bpy.ops.wm.open_mainfile(filepath=SRC)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene; sc.render.fps = FPS
tgt = next(o for o in sc.objects if o.type == "ARMATURE")
for b in tgt.data.bones:
    new = re.sub(r"_\d+$", "", b.name)
    if new != b.name: b.name = new
if not ELF:  # bake the imported pose (it carries scale) as the new rest pose
    for o in [o for o in sc.objects if o.type == "MESH" and o.vertex_groups]:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        o.modifiers.new("arm", "ARMATURE").object = tgt
    bpy.context.view_layer.objects.active = tgt
    bpy.ops.object.mode_set(mode="POSE"); bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode="OBJECT")
if not ELF:  # flatten Sketchfab node chain, normalise to 1.74 m
    meshes = [o for o in sc.objects if o.type == "MESH" and o.vertex_groups]
    for o in [tgt, *meshes]:
        m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m
    for o in list(sc.objects):
        if o is not tgt and o not in meshes: bpy.data.objects.remove(o)
    k = 1.74 / .9865
    bpy.ops.object.select_all(action="DESELECT")
    for o in [tgt, *meshes]:
        o.matrix_world = Matrix.Scale(k, 4) @ o.matrix_world; o.select_set(True)
    bpy.context.view_layer.objects.active = tgt
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in meshes: o.parent = tgt
tgt.animation_data_clear()
have = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=MOCAP)
src = next(o for o in set(bpy.data.objects) - have if o.type == "ARMATURE")
SN = {b.name.split(":")[-1]: b.name for b in src.data.bones}
sw = src.matrix_world
q = lambda m: m.to_quaternion().normalized()
wq = lambda ob, m: q(ob.matrix_world @ m)
head = lambda ob, m: (ob.matrix_world @ m).translation

acts = {re.split(r"[_.]", a.name.lower())[0]: a for a in bpy.data.actions}
for k, a in acts.items(): a.name = "SRC-" + k
def use(ob, act):
    ob.animation_data_create(); ob.animation_data.action = act
    if act is not None and act.slots: ob.animation_data.action_slot = act.slots[0]

def frames(name):
    a = acts[name]; use(src, a); f0, f1 = a.frame_range; out = []
    N = max(2, round(f1 - f0))
    for i in range(N + 1):
        f = f0 + (f1 - f0) * i / N; sc.frame_set(int(f), subframe=f - int(f))
        out.append({s: (wq(src, src.pose.bones[SN[s]].matrix), head(src, src.pose.bones[SN[s]].matrix)) for s in MAP})
    return out

# ---- reference poses: source bind pose is a T-pose facing -Y ------------------------------------
srest = {s: (wq(src, src.data.bones[SN[s]].matrix_local), head(src, src.data.bones[SN[s]].matrix_local)) for s in MAP}
B = tgt.data.bones
trest = {b.name: (wq(tgt, b.matrix_local), head(tgt, b.matrix_local)) for b in B}
T = lambda n: trest["bone_" + n][1]
S = lambda n: srest[n][1]
def frame(d, h):
    d = d.normalized(); a = d.cross(h).normalized(); return Matrix((d, a, d.cross(a))).transposed()
def frame_align(td, th, sd, sh): return (frame(sd, sh) @ frame(td, th).transposed()).to_quaternion()
def minrot(a, b): return a.normalized().rotation_difference(b.normalized())
yaw = lambda v: Vector((v.x, v.y, 0))

align = {}
hipR = frame_align(T("LeftLegUpper") - T("RightLegUpper"), T("Spine1") - T("Hips"), S("LeftUpLeg") - S("RightUpLeg"), Vector((0, 0, 1))) if ELF else Quaternion()
chR = frame_align(T("LeftArm") - T("RightArm"), T("Neck") - T("Spine1"), S("LeftArm") - S("RightArm"), Vector((0, 0, 1))) if ELF else Quaternion()
soft = lambda r, t: Quaternion().slerp(r, t)
align |= {"Hips": soft(hipR, .85), "Spine": soft(hipR, .5) , "Spine1": soft(chR, .6), "Neck": Quaternion(), "Head": Quaternion()}
for s, sg in (("Left", 1), ("Right", -1)):
    up, fo = T(s + "ForeArm") - T(s + "Arm"), T(s + "Hand") - T(s + "ForeArm")
    su, sf = S(s + "ForeArm") - S(s + "Arm"), S(s + "Hand") - S(s + "ForeArm")
    hinge_s = Vector((0, 0, -sg)); hinge_t = up.cross(fo)
    align[s + "Clav"] = align["Spine1"]
    align[s + "Arm"] = frame_align(up, hinge_t, su, hinge_s)
    align[s + "ForeArm"] = frame_align(fo, hinge_t, sf, hinge_s)
    tip = next((c for c in B["bone_" + s + "Hand"].children if "Finger2" in c.name), None)
    hd = (wq(tgt, tip.matrix_local) and head(tgt, tip.matrix_local) - T(s + "Hand")) if tip else (tgt.matrix_world @ B["bone_" + s + "Hand"].tail_local - T(s + "Hand"))
    align[s + "Hand"] = minrot(align[s + "ForeArm"] @ hd, sf) @ align[s + "ForeArm"]
    align[s + "LegUpper"] = minrot(T(s + "Leg") - T(s + "LegUpper"), S(s + "Leg") - S(s + "UpLeg"))
    align[s + "Leg"] = minrot(T(s + "Ankle") - T(s + "Leg"), S(s + "Foot") - S(s + "Leg"))
    align[s + "Ankle"] = minrot(yaw(T(s + "Toe") - T(s + "Ankle")), yaw(S(s + "ToeBase") - S(s + "Foot")))
    align[s + "Toe"] = align[s + "Ankle"]
leg = lambda P, a, b, c: (P(b) - P(a)).length + (P(c) - P(b)).length
ratio = leg(T, "LeftLegUpper", "LeftLeg", "LeftAnkle") / leg(S, "LeftUpLeg", "LeftLeg", "LeftFoot")
print("ratio", round(ratio, 3))

order = []
def walk(b): order.append(b.name); [walk(c) for c in b.children]
[walk(b) for b in B if b.parent is None]
INV = {v: k for k, v in MAP.items()}
ANK0 = min(T("LeftAnkle").z, T("RightAnkle").z)
SOLE = {s: T(s + "Ankle").z for s in ("Left", "Right")}

def solve(fr, spear_tilt, lift):
    """fr: {src bone: (world quat, world pos)} -> pose matrices (armature space)."""
    G = {}
    iw = tgt.matrix_world.inverted()
    dchest = None
    for n in order:
        b = B[n]; short = n.replace("bone_", "")
        par = G.get(b.parent.name) if b.parent else None
        rel = (b.parent.matrix_local.inverted() @ b.matrix_local) if b.parent else b.matrix_local
        base = tgt.matrix_world @ (par @ rel if par is not None else rel)
        rot = q(base); pos = base.translation
        if short in INV and INV[short] in fr:
            sq, sp = fr[INV[short]]
            rot = (sq @ srest[INV[short]][0].inverted() @ align[short] @ trest[n][0]).normalized()
            if short == "Hips":
                d = sp - srest["Hips"][1]
                pos = trest[n][1] + Vector((d.x, d.y, d.z)) * ratio + Vector((0, 0, lift))
        if short == "Spine1": dchest = rot @ trest[n][0].inverted()
        if short in ("Hair1", "Hair2"):  # hang from the head but keep to the back plate
            hd = G["bone_Head"]; hq = q(tgt.matrix_world @ hd) @ trest["bone_Head"][0].inverted()
            rot = hq.slerp(dchest, .8 if short == "Hair1" else 1) @ trest[n][0]
        if ELF and short.startswith("Right") and short[5:] in ("Clav", "Arm", "ForeArm", "Hand"):
            # spear arm: carried pose, damped chest motion, spear pitched by `spear_tilt`
            f = dchest @ Vector((0, -1, 0)); yw = Quaternion((0, 0, 1), math.atan2(f.x, -f.y))
            keep = {"Clav": dchest, "Arm": yw.slerp(dchest, .5), "ForeArm": yw, "Hand": yw}[short[5:]]
            if short == "RightHand": keep = keep @ Quaternion((1, 0, 0), math.radians(spear_tilt))
            rot = keep @ trest[n][0]
        G[n] = iw @ Matrix.LocRotScale(pos, rot, (1, 1, 1))
    return G

def key(name, poses, fps_scale=1.0):
    act = bpy.data.actions.new(name); act.use_fake_user = True; use(tgt, act); prev = {}
    for i, G in enumerate(poses):
        for n in order:
            b = B[n]; pb = tgt.pose.bones[n]; pb.rotation_mode = "QUATERNION"
            loc = b.matrix_local.inverted() @ G[n] if b.parent is None else (b.parent.matrix_local.inverted() @ b.matrix_local).inverted() @ (G[b.parent.name].inverted() @ G[n])
            r = q(loc)
            if n in prev and prev[n].dot(r) < 0: r.negate()
            prev[n] = r; pb.rotation_quaternion = r
            f = 1 + i * fps_scale
            pb.keyframe_insert("rotation_quaternion", frame=f)
            if n == "bone_Hips": pb.location = loc.translation; pb.keyframe_insert("location", frame=f)
    if not act.slots: return
    tr = tgt.animation_data.nla_tracks.new(); tr.name = name; tr.strips.new(name, 1, act); tr.mute = True
    tgt.animation_data.action = None

def ground(fr_list, tilt, lift=0., pin=True):
    """Shift the whole clip so the lowest stance ankle meets its rest height."""
    P = [solve(f, tilt, lift) for f in fr_list]
    if pin:
        lo = sorted(min((tgt.matrix_world @ G[f"bone_{s}Ankle"]).translation.z - SOLE[s] for s in SOLE) for G in P)
        P = [solve(f, tilt, lift - lo[max(0, len(lo) // 6)]) for f in fr_list]
    return P

clips = {k: frames(k) for k in ("idle", "walk", "run")}
key("idle", ground(clips["idle"], 0)); key("walk", ground(clips["walk"], 14)); key("run", ground(clips["run"], 42))

# ---- jump / fall / land authored on top of mocap keys -------------------------------------------
def blend(a, b, t): return {s: (a[s][0].slerp(b[s][0], t), a[s][1].lerp(b[s][1], t)) for s in a}
def bend(fr, spec, dz=0):
    o = dict(fr)
    for s, deg in spec.items():
        o[s] = (Quaternion((1, 0, 0), math.radians(deg)) @ o[s][0], o[s][1])
    o["Hips"] = (o["Hips"][0], o["Hips"][1] + Vector((0, 0, dz)))
    return o
idle = clips["idle"][0]; run = clips["run"]
def tuck(l, r, k, body, arms):
    sp = {"Hips": body * .4, "Spine": body * .7, "Spine2": body}
    for s, a in (("Left", l), ("Right", r)):
        sp |= {f"{s}UpLeg": -a, f"{s}Leg": -a + k, f"{s}Foot": -a * .6 + k * .8, f"{s}ToeBase": -a * .6 + k * .8}
        sp |= {f"{s}Arm": arms, f"{s}ForeArm": arms * 1.3, f"{s}Hand": arms * 1.3}
    return sp
crouch = bend(idle, tuck(48, 48, 88, 16, 18), -.16)
push = bend(idle, tuck(-8, 6, 10, -4, -30))
air = bend(idle, tuck(52, 18, 62, 6, -34))
fall = bend(idle, tuck(30, 8, 44, 4, -24))
fall2 = bend(idle, tuck(26, 12, 40, 2, -30))
def seq(ks):
    out = []
    for (a, n), (b, _) in zip(ks, ks[1:]):
        out += [blend(a, b, (1 - math.cos(math.pi * i / n)) / 2) for i in range(n)]
    return out + [ks[-1][0]]
P = lambda s, tilt: [solve(f, tilt, 0) for f in s]
key("jump", P(seq([(crouch, 3), (push, 7), (air, 8), (fall, 0)]), 30))
key("fall", P(seq([(fall, 12), (fall2, 12), (fall, 0)]), 30))
key("land", P(seq([(fall, 3), (crouch, 9), (idle, 0)]), 14))

for o in set(bpy.data.objects) - have: bpy.data.objects.remove(o)
for a in list(bpy.data.actions):
    if a.name not in ("idle", "walk", "run", "jump", "fall", "land"): bpy.data.actions.remove(a)
for pb in tgt.pose.bones: pb.matrix_basis = Matrix()
for i in bpy.data.images: print("img", i.name, i.size[:])
bpy.ops.wm.save_as_mainfile(filepath=OUT.replace(".glb", ".blend"))
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_animation_mode="NLA_TRACKS", export_image_format="WEBP",
                          export_image_quality=88, export_tangents=False, export_skins=True, export_optimize_animation_size=True, export_yup=True)
print("DONE", OUT)
