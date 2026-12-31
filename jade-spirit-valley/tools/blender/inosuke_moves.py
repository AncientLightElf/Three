"""Bare-handed claw forms and gestures for the boar warrior: arms and legs are solved from where hands and feet go.
usage: python inosuke_moves.py <in.glb> <out.glb>   (clips of the same name are replaced)
Channels: turn; hip offset; hr, cr, head = (yaw, pitch, roll) of hips, chest, head; f? = foot (x, z, lift, yaw, pitch); h? = wrist; p? = where the palm looks; e? = where the elbow points; curl."""
import sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from pose import E, Rot, between, frame, limb, sample, unit  # noqa: E402
from skinned import Glb  # noqa: E402

FPS = 30
g = Glb(sys.argv[-2]); nodes = g.j["nodes"]; world = g.world(); at = {n["name"][5:]: i for i, n in enumerate(nodes) if n.get("name", "").startswith("bone_")}
parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}; up = {k: next((n for n, j in at.items() if j == parent.get(i)), None) for k, i in at.items()}
P0 = {k: world[i][:3, 3] for k, i in at.items()}; R0 = {k: Rot.from_matrix(world[i][:3, :3]) for k, i in at.items()}; base = world[parent[at["Hips"]]]; root = Rot.from_matrix(base[:3, :3])
depth = lambda k: 0 if up[k] is None else 1 + depth(up[k])
order = [k for k in sorted(at, key=depth) if not k.endswith("_end") and "Weapon" not in k and "Backpack" not in k and "Dummy" not in k]
dist = lambda a, b: np.linalg.norm(P0[a] - P0[b])
SIDES = (("Left", "l", 1), ("Right", "r", -1))
FD, PALM = {}, {}
for s, _, q in SIDES:
    FD[s] = unit(P0[f"{s}_Finger21"] - P0[s + "Hand"]); n = np.cross(FD[s], P0[f"{s}_Finger41"] - P0[f"{s}_Finger11"]); PALM[s] = unit(n * np.sign(n @ [-q, -.6, 0]))

LOW = dict(fl=[.26, .26, 0, 26, 0], fr=[-.26, -.24, 0, -42, 0])
LUNGE = dict(fl=[.17, .52, 0, 8, 0], fr=[-.20, -.46, 0, -40, 0])
WIDE = dict(fl=[.36, .06, 0, 34, 0], fr=[-.36, .06, 0, -34, 0])
STAND = dict(fl=[.17, .05, 0, 18, 0], fr=[-.17, -.04, 0, -22, 0])
GUARD = dict(LOW, turn=[0], hip=[0, -.16, 0], hr=[-10, 6, 0], cr=[-14, 18, 0], head=[12, -14, 0], hl=[.36, 1.06, .34], hr_=[-.34, .92, .24], pl=[-.3, -.9, .3], pr=[.3, -.9, .3], curl=[.55])
REST = dict(STAND, turn=[0], hip=[0, -.02, 0], hr=[0, 0, 0], cr=[0, 2, 0], head=[0, 0, 0], hl=[.42, .84, .04], hr_=[-.42, .84, .04], pl=[-1, 0, 0], pr=[1, 0, 0], curl=[.3])
BASE = dict(REST, el=[.7, -.4, -.7], er=[-.7, -.4, -.7])


def k(t, *parts, **own):
    d = {}
    for p in parts: d |= p
    return t, d | own


MOVES = {
    # right claw, from above the shoulder down across the body
    "hit1": [k(0, GUARD), k(.15, hip=[-.04, -.14, -.06], hr=[-34, 4, 0], cr=[-52, 4, 0], head=[44, -6, 0], hr_=[-.46, 1.62, -.06], hl=[.30, 1.16, .44], pr=[.2, -.3, 1], curl=[.3]),
             k(.30, LUNGE, hip=[.03, -.26, .12], hr=[12, 8, 0], cr=[42, 26, 0], head=[-34, -18, 0], hr_=[.24, .84, .56], hl=[.50, 1.04, -.10], pr=[.9, -.4, 0]), k(.40, hr_=[.36, .74, .42], cr=[52, 28, 0], hr=[14, 8, 0]), k(.72, GUARD)],
    # left claw, rising from the hip
    "hit2": [k(0, GUARD), k(.16, hip=[.06, -.28, -.02], hr=[30, 8, 0], cr=[50, 26, 0], head=[-40, -20, 0], hl=[.52, .66, -.12], hr_=[-.26, 1.10, .42], pl=[-.2, .3, 1], curl=[.3]),
             k(.32, LOW, hip=[-.02, -.08, .12], hr=[-16, -2, 0], cr=[-40, -8, 0], head=[34, 4, 0], hl=[-.12, 1.56, .52], hr_=[-.50, 1.00, -.10], pl=[-.9, .3, 0]), k(.42, hl=[-.28, 1.72, .30], cr=[-50, -10, 0]), k(.74, GUARD)],
    # both arms thrown forward like tusks
    "hit3": [k(0, GUARD), k(.18, LOW, hip=[0, -.30, -.16], hr=[0, 10, 0], cr=[0, 24, 0], head=[0, -26, 0], hl=[.38, .84, -.26], hr_=[-.38, .84, -.26], pl=[0, -.4, 1], pr=[0, -.4, 1], curl=[.4]),
             k(.32, LUNGE, hip=[0, -.28, .22], cr=[0, 30, 0], head=[0, -28, 0], hl=[.13, 1.16, .84], hr_=[-.13, 1.08, .84], pl=[-.6, -.6, .3], pr=[.6, -.6, .3]), k(.46, LUNGE, hl=[.13, 1.16, .84], hr_=[-.13, 1.08, .84]), k(.56, hl=[.52, 1.24, .46], hr_=[-.52, 1.24, .46], cr=[0, 14, 0]), k(.84, GUARD)],
    # leap, full turn, both claws into the ground
    "hit4": [k(0, GUARD), k(.20, WIDE, hip=[0, -.40, 0], cr=[-30, 30, 0], head=[20, -24, 0], hl=[.40, .74, -.20], hr_=[-.40, .74, -.20]),
             k(.48, turn=[180], hip=[0, .42, .10], hr=[0, 0, 0], cr=[0, -8, 0], head=[0, 0, 0], fl=[.16, .10, .52, 8, 40], fr=[-.16, -.16, .60, -8, 50], hl=[.66, 1.78, .08], hr_=[-.66, 1.78, .08], pl=[0, -1, 0], pr=[0, -1, 0], curl=[.2]),
             k(.70, turn=[360], hip=[0, .30, .16], cr=[0, -20, 0], fl=[.24, .20, .36, 20, 20], fr=[-.24, -.10, .40, -20, 30], hl=[.34, 2.10, .10], hr_=[-.34, 2.10, .10]),
             k(.86, WIDE, hip=[0, -.44, .08], hr=[0, 22, 0], cr=[0, 58, 0], head=[0, -40, 0], hl=[.24, .30, .62], hr_=[-.24, .30, .62], pl=[0, -1, .2], pr=[0, -1, .2], curl=[.1]), k(1.12, WIDE, hip=[0, -.43, .08], cr=[0, 56, 0], hl=[.24, .30, .62], hr_=[-.24, .30, .62], turn=[360]), k(1.70, GUARD, turn=[360])],
    # the long form: charge, a storm of claws, whirl, roar
    "form": [k(0, GUARD), k(.35, WIDE, hip=[0, -.40, -.06], cr=[0, 34, 0], head=[0, -34, 0], hl=[.54, .60, -.10], hr_=[-.54, .60, -.10], curl=[.6]),
             k(.60, LUNGE, hip=[0, -.26, .16], cr=[44, 22, 0], head=[-36, -16, 0], hr_=[.22, .90, .60], hl=[.50, 1.50, -.04], pr=[.9, -.4, 0]), k(.80, cr=[-44, 20, 0], head=[36, -14, 0], hl=[-.22, .90, .60], hr_=[-.50, 1.50, -.04], pl=[-.9, -.4, 0]),
             k(1.00, cr=[46, 14, 0], head=[-36, -10, 0], hr_=[.20, 1.42, .58], hl=[.50, .74, -.10]), k(1.20, cr=[-46, 10, 0], head=[36, -8, 0], hl=[-.20, 1.48, .56], hr_=[-.50, .74, -.10]), k(1.40, LUNGE, cr=[0, 28, 0], head=[0, -26, 0], hl=[.12, 1.14, .84], hr_=[-.12, 1.06, .84]),
             k(1.65, LOW, turn=[0], hip=[0, -.24, 0], cr=[-40, 10, 0], head=[20, -6, 0], hl=[.10, 1.10, .40], hr_=[-.62, 1.14, -.20]), k(2.05, turn=[360], fl=[.20, .06, .04, 10, 10], fr=[-.20, -.04, 0, -10, 0], hip=[0, -.12, 0], cr=[0, 4, 0], head=[0, -4, 0], hl=[.76, 1.34, .10], hr_=[-.76, 1.34, .10], pl=[0, -1, 0], pr=[0, -1, 0], curl=[.25]),
             k(2.45, turn=[720], hl=[.76, 1.40, .10], hr_=[-.76, 1.40, .10]), k(2.70, WIDE, turn=[720], hip=[0, -.34, .04], cr=[0, 34, 0], head=[0, -20, 0], hl=[.30, .80, .44], hr_=[-.30, .80, .44], curl=[.8]),
             k(3.05, WIDE, hip=[0, -.12, .06], cr=[0, -24, 0], head=[0, -24, 0], hl=[.66, 1.28, -.08], hr_=[-.66, 1.28, -.08], pl=[-.2, .4, 1], pr=[.2, .4, 1], curl=[.5]), k(3.65, WIDE, hip=[0, -.12, .06], cr=[0, -26, 0], head=[0, -26, 0], hl=[.68, 1.30, -.08], hr_=[-.68, 1.30, -.08]), k(4.20, REST, turn=[720])],
    "roar": [k(0, REST), k(.40, WIDE, hip=[0, -.26, 0], cr=[0, 38, 0], head=[0, -10, 0], hl=[.16, 1.00, .34], hr_=[-.16, 1.00, .34], pl=[-1, 0, 0], pr=[1, 0, 0], curl=[.9]), k(.72, WIDE, hip=[0, -.10, .06], cr=[0, -22, 0], head=[0, -30, 0], hl=[.70, 1.20, -.06], hr_=[-.70, 1.20, -.06], pl=[-.2, .4, 1], pr=[.2, .4, 1], curl=[.5]),
             k(1.00, head=[5, -30, 3], cr=[2, -24, 0]), k(1.30, head=[-5, -31, -3], cr=[-2, -24, 0]), k(1.70, WIDE, head=[0, -28, 0], cr=[0, -22, 0], hip=[0, -.10, .06], hl=[.70, 1.20, -.06], hr_=[-.70, 1.20, -.06]), k(2.20, REST)],
    "victory": [k(0, REST), k(.40, STAND, hip=[-.03, -.04, 0], cr=[8, 4, 0], head=[-6, -4, 0], hl=[.33, .98, .02], hr_=[-.36, 1.20, .30], pl=[-1, 0, 0], el=[1, .1, -.4], curl=[1]), k(.75, hip=[-.02, .0, 0], cr=[4, -10, 0], head=[0, -16, 0], hr_=[-.34, 2.02, .06], pr=[0, 0, 1], er=[-1, .2, .2]),
                k(1.05, hr_=[-.34, 1.90, .08]), k(1.30, hr_=[-.34, 2.03, .06]), k(1.55, hr_=[-.34, 1.90, .08]), k(1.80, hr_=[-.34, 2.03, .06], hl=[.33, .98, .02], hip=[-.02, 0, 0], cr=[4, -10, 0], head=[0, -16, 0], el=[1, .1, -.4], curl=[1]), k(2.45, REST, el=[.7, -.4, -.7], er=[-.7, -.4, -.7])],
    "taunt": [k(0, REST), k(.40, LOW, hip=[-.04, -.10, 0], hr=[-22, 2, 0], cr=[-30, 6, 0], head=[34, -6, 4], hl=[.30, 1.22, .52], pl=[0, 1, 0], hr_=[-.36, .94, -.02], curl=[.1]), k(.65, hl=[.30, 1.28, .46], curl=[.9]), k(.85, hl=[.30, 1.22, .52], curl=[.1]), k(1.05, hl=[.30, 1.28, .46], curl=[.9]), k(1.25, hl=[.30, 1.22, .52], curl=[.1]),
              k(1.45, LOW, hl=[.30, 1.28, .46], curl=[.9], hip=[-.04, -.10, 0], hr=[-22, 2, 0], cr=[-30, 6, 0], head=[34, -6, -6]), k(2.00, REST)],
}


def solve(c, prev):
    T = E(c["turn"][0]); D, pos = {}, {}; place = lambda v: T.apply(np.asarray(v, float))
    D["Hips"], D["Spine1"] = T * E(*c["hr"]), T * E(*c["cr"]); D["Spine"] = Rot.concatenate([D["Hips"], D["Spine1"]]).mean(); D["Head"] = D["Spine1"] * E(*c["head"]); D["Neck"] = Rot.concatenate([D["Spine1"], D["Head"]]).mean()
    pos["Hips"] = np.array([0, P0["Hips"][1], 0]) + place(c["hip"]); put = lambda b: pos[up[b]] + D[up[b]].apply(P0[b] - P0[up[b]]); miss = 0
    for b in ("Spine", "Spine1", "Neck", "Head", "LeftClav", "RightClav", "LeftLegUpper", "RightLegUpper"): pos[b] = put(b)
    for s, q, sg in SIDES:
        f = c["f" + q]; toe = T * E(f[3]); goal = place([f[0], 0, f[1]]) + [0, P0[s + "Ankle"][1] + f[2], 0]; a, b, x = s + "LegUpper", s + "Leg", s + "Ankle"
        kn, an = limb(pos[a], goal, toe.apply([0, .15, 1]), dist(b, a), dist(x, b)); side = toe.apply([1, 0, 0]); hinge = np.array([1., 0, 0])
        D[a] = Rot.from_matrix(frame(kn - pos[a], side) @ frame(P0[b] - P0[a], hinge).T); D[b] = Rot.from_matrix(frame(an - kn, side) @ frame(P0[x] - P0[b], hinge).T); D[x] = toe * E(0, f[4]); D[s + "Toe"] = toe * E(0, f[4] * .25)
        goal = place(c["h" + q if q == "l" else "hr_"]); a, b, x = s + "Arm", s + "ForeArm", s + "Hand"
        lift = np.clip((goal[1] - P0[a][1]) / .5, 0, 1) * 22; D[s + "Clav"] = D["Spine1"] * Rot.from_rotvec([0, 0, np.radians(lift) * sg]); pos[a] = put(a)
        el, w = limb(pos[a], goal, D["Spine1"].apply(c["e" + q]), dist(b, a), dist(x, b)); miss = max(miss, np.linalg.norm(w - goal)); h, h0 = np.cross(el - pos[a], w - el), np.cross(P0[b] - P0[a], P0[x] - P0[b])
        if np.linalg.norm(h0) < 2e-3: h0 = np.cross(P0[b] - P0[a], [0, 0, 1.]) * 0 + np.cross(P0[b] - P0[a], np.array([.7 * sg, -.4, -.7])) * -1
        D[a] = Rot.from_matrix(frame(el - pos[a], h) @ frame(P0[b] - P0[a], h0).T)
        hand = Rot.from_matrix(frame(w - el, T.apply(c["p" + q])) @ frame(FD[s], PALM[s]).T)
        if s in prev:
            st = hand * prev[s].inv(); m = st.magnitude(); hand = Rot.from_rotvec(st.as_rotvec() * min(1, .7 / max(m, 1e-6))) * prev[s]
        prev[s] = hand; D[x] = hand
        half = Rot.from_matrix(frame(w - el, h) @ frame(P0[x] - P0[b], h0).T); D[b] = between((half * Rot.concatenate([half.inv() * hand, Rot.identity()]).mean()).apply(P0[x] - P0[b]), w - el) * half * Rot.concatenate([half.inv() * hand, Rot.identity()]).mean()   # the forearm carries half of the twist
        axis = np.cross(FD[s], PALM[s])
        for b in order:
            if b.startswith(s + "_Finger"):
                j = b[-1]; thumb = b[-2] == "0"; D[b] = hand * Rot.from_rotvec(axis * np.radians((30 if thumb else 78) * c["curl"][0] * (1 if j == "1" else 1.9)))
    return D, pos, miss


def clip(name, keys):
    end = keys[-1][0]; t = np.arange(round(end * FPS) + 1) / FPS; ch = sample(keys, BASE, t); prev, rows, worst = {}, [], 0
    for i in range(len(t)): D, P, m = solve({c: v[i] for c, v in ch.items()}, prev); rows.append((D, P)); worst = max(worst, m)
    print(f"{name:8s} {end:4.2f}s  hand short of its target by at most {worst * 100:.0f} cm")
    ti = g.add(t, "SCALAR", bounds=True); an = dict(name=name, channels=[], samplers=[])
    def track(node, path, val): an["samplers"].append(dict(input=ti, output=g.add(val, "VEC4" if path == "rotation" else "VEC3"), interpolation="LINEAR")); an["channels"].append(dict(sampler=len(an["samplers"]) - 1, target=dict(node=node, path=path)))
    G = lambda D, b: D[b] * R0[b]
    for b in order:
        q = np.array([((G(D, up[b]) if up[b] else root).inv() * G(D, b)).as_quat() for D, _ in rows])
        for i in range(1, len(q)):
            if q[i] @ q[i - 1] < 0: q[i] = -q[i]
        track(at[b], "rotation", q)
    track(at["Hips"], "translation", np.array([root.inv().apply(P["Hips"] - base[:3, 3]) for _, P in rows])); g.j["animations"].append(an)


g.j["animations"] = [a for a in g.j["animations"] if a["name"] not in MOVES]
for name, keys in MOVES.items(): clip(name, keys)
g.save(sys.argv[-1])
