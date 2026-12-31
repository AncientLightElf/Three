"""Staff forms, dance and gestures for the elf. A move is keyed by where the staff, feet, hips and gaze go; arms and legs are solved, hair is simulated.
usage: python elf_moves.py <elf.glb from elf_repair.py> <out.glb>
World: Y up, she faces +Z, her left is +X. Angles in degrees: yaw + turns left, pitch + leans forward, roll + leans to her right.
Staff: s=(yaw, elevation, plane): elevation 0 points the bronze head forward, 90 up, 180 back; plane tilts the circle it travels in; g = right hand."""
import re
import sys
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation as Rot

sys.path.insert(0, str(Path(__file__).parent))
from elf_choreography import MOVES  # noqa: E402
from skinned import Glb  # noqa: E402

FPS = 30
g = Glb(sys.argv[-2]); nodes = g.j["nodes"]; world = g.world(); at = {n["name"][5:]: i for i, n in enumerate(nodes) if n.get("name", "").startswith("bone_")}
parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}; up = {k: next((n for n, j in at.items() if j == parent.get(i)), None) for k, i in at.items()}
P0 = {k: world[i][:3, 3] for k, i in at.items()}; R0 = {k: Rot.from_matrix(world[i][:3, :3]) for k, i in at.items()}; root = Rot.from_matrix(world[parent[at["Hips"]]][:3, :3]); rootp = world[parent[at["Hips"]]][:3, 3]
order = sorted(at, key=lambda k: (lambda f: f(f, k))(lambda f, q: 0 if up[q] is None else 1 + f(f, up[q])))
unit = lambda v: v / (np.linalg.norm(v) + 1e-12)
E = lambda yaw=0, pitch=0, roll=0: Rot.from_euler("YXZ", [yaw, pitch, -roll], degrees=True)
I = Rot.identity()


def between(a, b, limit=np.pi):
    a, b = unit(a), unit(b); ax = np.cross(a, b); s = np.linalg.norm(ax); an = np.arctan2(s, a @ b); return Rot.from_rotvec(ax / s * min(an, limit)) if s > 1e-8 else I


def frame(d, h): d = unit(d); h = unit(h - d * (h @ d)); return np.stack([d, h, np.cross(d, h)], 1)


def limb(a, c, pole, l1, l2):
    """two-bone solve: middle joint and end, end clamped to reach"""
    v = c - a; L = min(np.linalg.norm(v), (l1 + l2) * .998); L = max(L, abs(l1 - l2) + .02); d = unit(v); q = unit(pole - d * (pole @ d)); x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); return a + d * x + q * np.sqrt(max(l1 * l1 - x * x, 0)), a + d * L


LEVEL = {"Hips": between(P0["LeftLegUpper"] - P0["RightLegUpper"], np.array([1., 0, 0])), "Chest": Rot.from_rotvec(between(P0["LeftArm"] - P0["RightArm"], np.array([1., 0, 0])).as_rotvec() * .8)}
dist = lambda a, b: np.linalg.norm(P0[a] - P0[b])
AX = R0["Staff"].apply([0, 1, 0]); GR = P0["Staff"] - P0["RightHand"]                    # staff axis and grip, from the right wrist
FD = R0["LeftFingers"].apply([0, 1, 0]); ACROSS = unit(np.array([0, 1., 0]) - FD * FD[1]); PALM = unit(np.array([-.74, -.30, -.60]) - FD * (FD @ [-.74, -.30, -.60])); GL = P0["LeftFingers"] - P0["LeftHand"] - FD * .006 + PALM * .024
SOLE = {s: P0[s + "Ankle"][1] for s in ("Left", "Right")}

BASE = dict(turn=[0], hip=[0, -.05, 0], hr=[0, 0, 0], cr=[0, 0, 0], head=[0, 0, 0], fl=[.12, .10, 0, 12, 0], fr=[-.12, -.08, 0, -28, 0], g=[-.30, 1.375, .15], s=[0, 88, -3], slide=[0],
            on=[0], off=[.42], lh=[.30, .95, .12], lf=[0, -1, .3], lp=[-1, 0, 0], curl=[.35], el=[.5, -.6, -.6], er=[-.6, -.7, -.3], shrug=[0], hair=[0, 0], hold=[1])


def solve(k, prev):
    T = E(k["turn"][0]); D = {}; pos = {}
    place = lambda v: T.apply(np.asarray(v, float))
    hips = T * E(*k["hr"]); chest = T * E(*k["cr"]); mid = Rot.concatenate([hips, chest]).mean()
    D["Hips"], D["Spine"], D["Spine1"] = hips * LEVEL["Hips"], mid * Rot.concatenate([LEVEL["Hips"], LEVEL["Chest"]]).mean(), chest * LEVEL["Chest"]
    head = chest * E(*k["head"]); D["Neck"] = Rot.concatenate([chest, head]).mean(); D["Head"] = head
    pos["Hips"] = place([0, 0, 0]) + np.array([0, P0["Hips"][1], 0]) + place(k["hip"])
    put = lambda c: pos[up[c]] + D[up[c]].apply(P0[c] - P0[up[c]])
    for c in ("Spine", "Spine1", "Neck", "Head", "LeftClav", "RightClav", "LeftLegUpper", "RightLegUpper"): pos[c] = put(c)
    for s, q in (("Left", 1), ("Right", -1)): D[s + "Clav"] = D["Spine1"] * Rot.from_rotvec([0, 0, np.radians(k["shrug"][0]) * q]); pos[s + "Arm"] = put(s + "Arm")
    for s, f in (("Left", k["fl"]), ("Right", k["fr"])):                                    # legs: ankle target, knee over the toes
        toe = T * E(f[3]); goal = place([f[0], 0, f[1]]) + [0, SOLE[s] + f[2], 0]; pole = toe.apply([0, .15, 1]); kn, an = limb(pos[s + "LegUpper"], goal, pole, dist(s + "Leg", s + "LegUpper"), dist(s + "Ankle", s + "Leg")); hinge = np.array([1., 0, 0])
        a, b = P0[s + "Leg"] - P0[s + "LegUpper"], P0[s + "Ankle"] - P0[s + "Leg"]; h = np.cross(pole, unit(goal - pos[s + "LegUpper"])) * -1; h = h if h @ T.apply(hinge) > 0 else -h
        D[s + "LegUpper"] = Rot.from_matrix(frame(kn - pos[s + "LegUpper"], h) @ frame(a, hinge).T); D[s + "Leg"] = Rot.from_matrix(frame(an - kn, h) @ frame(b, hinge).T); pos[s + "Leg"], pos[s + "Ankle"] = kn, an; D[s + "Ankle"] = toe * E(0, f[4]); D[s + "Toe"] = toe * E(0, min(f[4], 0) if f[4] < 0 else f[4] * .25); pos[s + "Toe"] = put(s + "Toe")
    # staff
    yaw, el, pl = k["s"]; d = (T * E(yaw) * Rot.from_euler("Z", pl, degrees=True)).apply([0, np.sin(np.radians(el)), np.cos(np.radians(el))]); G = place(k["g"])

    def arm(s, grip, across, off, axis, free, pole, wide):
        """hand that puts `off` (from the wrist, rest pose) on `grip` with `across` along the staff; returns the grip it can reach"""
        S, l1, l2 = pos[s + "Arm"], dist(s + "Arm", s + "ForeArm"), dist(s + "ForeArm", s + "Hand"); a, b = P0[s + "ForeArm"] - P0[s + "Arm"], P0[s + "Hand"] - P0[s + "ForeArm"]; h0 = np.cross(a, b); H = prev.get(s, chest)
        was, way = prev.get(s), prev.get(s + "way")
        for i in range(16):
            e, w = limb(S, grip - H.apply(off), pole, l1, l2); h = np.cross(e - S, w - e); f = Rot.from_matrix(frame(w - e, h) @ frame(b, h0).T)
            if free is not None: H = free; continue
            v = f.apply(across); lean = v @ axis
            if way is None or lean * way < -.75: way = 1. if lean > 0 else -1.               # the hand turns over only when it must
            H = Rot.concatenate([H, between(v, axis * way, wide) * f]).mean([1, .8])
        if was is not None:
            step = H * was.inv(); turn = step.magnitude()                                   # wrists do not snap
            if turn > .55: H = Rot.from_rotvec(step.as_rotvec() * .55 / turn) * was
            e, w = limb(S, grip - H.apply(off), pole, l1, l2); h = np.cross(e - S, w - e); f = Rot.from_matrix(frame(w - e, h) @ frame(b, h0).T)
        if free is None: prev[s + "way"] = way
        D[s + "Arm"] = Rot.from_matrix(frame(e - S, h) @ frame(a, h0).T); D[s + "ForeArm"] = f; D[s + "Hand"] = H; pos[s + "ForeArm"], pos[s + "Hand"] = e, w; prev[s] = H; return w + H.apply(off)
    Gr = arm("Right", G, AX, GR, d, None, chest.apply(k["er"]), np.radians(62)); D["Staff"] = between(prev["d"], d) * prev["staff"] if "d" in prev else Rot.from_matrix(frame(d, D["RightHand"].apply([1., .2, 0])) @ frame(AX, np.array([1., .2, 0])).T); prev["d"], prev["staff"] = d, D["Staff"]; pos["Staff"] = Gr - d * k["slide"][0]
    on = np.clip(k["on"][0], 0, 1); ref = head if k["hold"][0] > 1.5 else T; org = pos["Head"] if k["hold"][0] > 1.5 else np.zeros(3); target = org + ref.apply(k["lh"]); free = Rot.from_matrix(frame(ref.apply(k["lf"]), ref.apply(k["lp"])) @ frame(FD, PALM).T); pole = chest.apply(k["el"])
    a = b = None
    span = dist("LeftArm", "LeftForeArm") + dist("LeftForeArm", "LeftHand") - .012; offs = np.arange(k["off"][0], .11, -.01); near = [np.linalg.norm(Gr + d * o - pos["LeftArm"]) for o in offs]; off = next((o for o, q in zip(offs, near) if q < span), offs[int(np.argmin(near))])   # slide along the staff to what she can reach
    if on > 0: a = arm("Left", Gr + d * off, ACROSS, GL, d, None, pole, np.radians(75)), {n: D["Left" + n] for n in ("Arm", "ForeArm", "Hand")}, {n: pos["Left" + n] for n in ("ForeArm", "Hand")}; miss = np.linalg.norm(a[0] - Gr - d * off) if on > .98 else 0
    if on < 1: b = arm("Left", target, ACROSS, GL, d, free, pole, 1.), {n: D["Left" + n] for n in ("Arm", "ForeArm", "Hand")}, {n: pos["Left" + n] for n in ("ForeArm", "Hand")}; miss = 0
    if a and b: goal = (a[2]["Hand"] * on + b[2]["Hand"] * (1 - on)); H = Rot.from_quat(np.array([b[1]["Hand"].as_quat(), a[1]["Hand"].as_quat() * np.sign(a[1]["Hand"].as_quat() @ b[1]["Hand"].as_quat())]).T @ [1 - on, on]); arm("Left", goal + H.apply(GL), ACROSS, GL, d, H, pole, 1.)
    elif a: [D.__setitem__("Left" + n, v) for n, v in a[1].items()]; [pos.__setitem__("Left" + n, v) for n, v in a[2].items()]
    D["LeftFingers"] = D["LeftHand"] * Rot.from_rotvec(np.cross(FD, PALM) * np.radians(20 + 62 * max(on * .85, k["curl"][0]) - 20)); pos["LeftFingers"] = pos["LeftHand"] + D["LeftHand"].apply(P0["LeftFingers"] - P0["LeftHand"]); pos["Hair1"] = put("Hair1")
    return D, pos, dict(miss=miss, reach=np.linalg.norm(Gr - G), tips=(pos["Staff"] - d * 1.37, pos["Staff"] + d * .41), d=d)


def hair(P, D, k, st, dt):
    """two chained pendulums behind the head, kept off the back; `hair` keys push them out and sideways"""
    chest, head = D["Spine1"] * LEVEL["Chest"].inv(), D["Head"]; back = chest.apply([0, 0, -1]); o = P["Hair1"]; L1, L2 = dist("Hair1", "Hair2"), .22; r1, r2 = P0["Hair2"] - P0["Hair1"], np.array([0, -.217, -.02]); out, side = k["hair"]
    rest = unit(Rot.concatenate([head, chest]).mean().apply(r1) + back * out + chest.apply([side, 0, 0])); rest2 = unit(chest.apply([0, -1, -.12]) + back * out * 1.5 + chest.apply([side * 1.6, abs(side) * .5, 0]))
    if not st: st.update(a=o + rest * L1, b=o + rest * L1 + rest2 * L2, va=np.zeros(3), vb=np.zeros(3))
    n = 6; h = dt / n
    for _ in range(n):
        st["va"] += ((o + rest * L1 - st["a"]) * 130 - st["va"] * 9) * h; st["a"] = st["a"] + st["va"] * h; st["a"] = o + unit(st["a"] - o) * L1
        st["vb"] += ((st["a"] + rest2 * L2 - st["b"]) * 60 - st["vb"] * 5.5) * h; st["b"] = st["b"] + st["vb"] * h; st["b"] = st["a"] + unit(st["b"] - st["a"]) * L2
        for q in ("a", "b"):                                                                 # stay behind the shoulder blades
            deep = (st[q] - P["Spine1"]) @ back - (.085 if q == "a" else .115)
            if deep < 0: st[q] = st[q] - back * deep; v = st["v" + q]; st["v" + q] = v - back * min(v @ back, 0)
    f = head.apply([1, 0, 0]); D["Hair1"] = Rot.from_matrix(frame(st["a"] - o, f) @ frame(r1, np.array([1., 0, 0])).T); P["Hair2"] = o + D["Hair1"].apply(r1); D["Hair2"] = Rot.from_matrix(frame(st["b"] - st["a"], chest.apply([1, 0, 0])) @ frame(P0["Hair2"] - P0["Hair1"], np.array([1., 0, 0])).T)


def clip(name, keys, loop=False):
    """keys: [(time, {channel: value})]; every channel is interpolated through the keys that name it"""
    end = keys[-1][0]; n = round(end * FPS); t = np.arange(n + 1) / FPS; ch = {}
    for c, d in BASE.items():
        k = [(a, v[c]) for a, v in keys if c in v] or [(0, d)]
        if k[0][0] > 0: k.insert(0, (0, d))
        x = np.array([a for a, _ in k]); y = np.array([np.atleast_1d(v) for _, v in k], float)
        if len(x) < 2: ch[c] = np.repeat(y, len(t), 0); continue
        ch[c] = PchipInterpolator(x, y, extrapolate=False)(np.minimum(t, x[-1]))
    bad = []; prev, st, rows, worst = {}, {}, [], dict(miss=0, reach=0, low=9)
    for lap in range(2 if loop else 1):
        rows = []
        for i in range(n + 1):
            k = {c: v[i] for c, v in ch.items()}; D, P, info = solve(k, prev)
            if not st: [hair(P, D, k, st, 1 / FPS) for _ in range(20)]
            hair(P, D, k, st, 1 / FPS); rows.append((D, P)); worst["miss"] = max(worst["miss"], info["miss"]); worst["reach"] = max(worst["reach"], info["reach"]); bad += [f"{i / FPS:.2f}:{info[q]*100:.0f}{q[0]}" for q in ("miss", "reach") if info[q] > .04]; worst["low"] = min(worst["low"], *(q[1] for q in info["tips"]))
    print(f"{name:9s} {end:4.1f}s  left hand off staff {worst['miss']*100:4.1f} cm  right hand short {worst['reach']*100:4.1f} cm  staff lowest {worst['low']:.2f} m", *bad)
    ti = g.add(t, "SCALAR", bounds=True); an = dict(name=name, channels=[], samplers=[])
    def track(node, path, val): an["samplers"].append(dict(input=ti, output=g.add(val, "VEC4" if path == "rotation" else "VEC3"), interpolation="LINEAR")); an["channels"].append(dict(sampler=len(an["samplers"]) - 1, target=dict(node=node, path=path)))
    G = lambda D, k: D[k] * R0[k]
    for b in order:
        q = np.array([((G(D, up[b]) if up[b] else root).inv() * G(D, b)).as_quat() for D, _ in rows])
        for i in range(1, len(q)):
            if q[i] @ q[i - 1] < 0: q[i] = -q[i]
        track(at[b], "rotation", q)
    track(at["Hips"], "translation", np.array([root.inv().apply(P["Hips"] - rootp) for _, P in rows])); track(at["Staff"], "translation", np.array([G(D, "RightHand").inv().apply(P["Staff"] - P["RightHand"]) for D, P in rows]))
    g.j["animations"].append(an)


for name, (keys, loop) in MOVES.items(): clip(name, keys, loop)
g.save(sys.argv[-1])
