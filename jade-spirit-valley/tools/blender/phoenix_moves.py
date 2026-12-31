"""Clips for the phoenix dancer: idle, walk and run from the Mixamo clips of three.js, everything else solved from phoenix_choreography.py.
usage: python phoenix_moves.py <rig.glb> <Xbot.glb> <out.glb>"""
import sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Slerp
sys.path.insert(0, str(Path(__file__).parent))
from phoenix_choreography import MOVES, OUT, REST  # noqa: E402
from pose import E, I, Rot, between, frame, limb, sample, unit  # noqa: E402
from skinned import Glb  # noqa: E402

FPS = 30
g, bot = Glb(sys.argv[-3]), Glb(sys.argv[-2]); nodes = g.j["nodes"]; W = g.world(); CLOTH = ("Hair", "Skirt", "Sleeve"); at = {n["name"][5:]: i for i, n in enumerate(nodes) if n["name"].startswith("bone_") and not n["name"][5:].startswith(CLOTH)}
P0 = {k: W[i][:3, 3] for k, i in at.items()}; up = {nodes[c]["name"][5:]: k for k, i in at.items() for c in nodes[i].get("children", [])}; order = sorted(at, key=lambda k: (lambda f: f(f, k))(lambda f, a: 0 if a not in up else 1 + f(f, up[a])))
SIDES = (("Left", "l", 1), ("Right", "r", -1)); dist = lambda a, b: np.linalg.norm(P0[a] - P0[b]); X = np.array([1., 0, 0])
FD = {s: unit(P0[s + "Fingers1"] - P0[s + "Hand"]) for s, _, _ in SIDES}; PALM = {s: unit(np.cross(FD[s], P0[s + "Thumb"] - P0[s + "Hand"])) * q for s, _, q in SIDES}


def fingers(D, s, hand, fist):
    axis = np.cross(FD[s], PALM[s]); D[s + "Fingers1"] = hand * Rot.from_rotvec(axis * np.radians(74 * fist)); D[s + "Fingers2"] = hand * Rot.from_rotvec(axis * np.radians(160 * fist)); D[s + "Thumb"] = hand * Rot.from_rotvec(axis * np.radians(50 * fist))


def solve(c, prev):
    T = E(c["turn"][0]); hip = np.array([0, P0["Hips"][1], 0]) + T.apply(c["hip"]); O = Rot.from_rotvec(T.apply(X) * np.radians(c["flip"][0])); place = lambda v: hip + O.apply(T.apply(np.asarray(v, float)) - hip); T = O * T; rise = max(0, c["hip"][1]); air = rise * min(1, abs(np.sin(np.radians(c["flip"][0]) / 2)) * 3)   # off the ground, hands and somersaulting feet go with the body
    D, pos, miss = {}, {"Hips": hip}, 0.; D["Hips"], D["Spine1"] = T * E(*c["hr"]), T * E(*c["cr"]); D["Spine"] = Rot.concatenate([D["Hips"], D["Spine1"]]).mean(); D["Head"] = D["Spine1"] * E(*c["head"]); D["Neck"] = Rot.concatenate([D["Spine1"], D["Head"]]).mean(); put = lambda b: pos[up[b]] + D[up[b]].apply(P0[b] - P0[up[b]])
    for b in ("Spine", "Spine1", "Neck", "Head", "LeftClav", "RightClav", "LeftLegUpper", "RightLegUpper"): pos[b] = put(b)
    for s, q, sg in SIDES:
        f = c["f" + q]; toe = T * E(f[3]); a, b, x = s + "LegUpper", s + "Leg", s + "Ankle"; goal = place([f[0], P0[x][1] + f[2] + air, f[1]]); kn, an = limb(pos[a], goal, toe.apply([0, .15, 1]), dist(b, a), dist(x, b)); side = toe.apply(X)
        D[a] = Rot.from_matrix(frame(kn - pos[a], side) @ frame(P0[b] - P0[a], X).T); D[b] = Rot.from_matrix(frame(an - kn, side) @ frame(P0[x] - P0[b], X).T); D[x] = toe * E(0, f[4]); D[s + "Toe"] = toe * E(0, f[4] * .3)
        a, b, x = s + "Arm", s + "ForeArm", s + "Hand"; v = np.asarray(c["a" + q]); goal = place(v + [0, rise, 0]); lift = np.clip((v[1] - P0[a][1]) / .45, 0, 1) * 20; D[s + "Clav"] = D["Spine1"] * Rot.from_rotvec([0, 0, np.radians(lift) * sg]); pos[a] = put(a)
        el, w = limb(pos[a], goal, D["Spine1"].apply(c["e" + q]), dist(b, a), dist(x, b)); miss = max(miss, np.linalg.norm(w - goal)); h, h0 = np.cross(el - pos[a], w - el), np.cross(P0[b] - P0[a], P0[x] - P0[b]); D[a] = Rot.from_matrix(frame(el - pos[a], h) @ frame(P0[b] - P0[a], h0).T)
        hand = Rot.from_matrix(frame(w - el, T.apply(c["p" + q])) @ frame(FD[s], PALM[s]).T)
        if s in prev: st = hand * prev[s].inv(); hand = Rot.from_rotvec(st.as_rotvec() * min(1, .9 / max(st.magnitude(), 1e-6))) * prev[s]
        prev[s] = hand; D[x] = hand; half = Rot.from_matrix(frame(w - el, h) @ frame(P0[x] - P0[b], h0).T); D[b] = half * Rot.concatenate([half.inv() * hand, I]).mean(); D[b] = between(D[b].apply(P0[x] - P0[b]), w - el) * D[b]; fingers(D, s, hand, c["g" + q][0])
    return D, hip, miss


def write(name, t, rows):
    ti = g.add(t, "SCALAR", bounds=True); an = dict(name=name, channels=[], samplers=[])
    def track(b, path, val): an["samplers"].append(dict(input=ti, output=g.add(val, "VEC4" if path == "rotation" else "VEC3"), interpolation="LINEAR")); an["channels"].append(dict(sampler=len(an["samplers"]) - 1, target=dict(node=at[b], path=path)))
    for b in order:
        q = np.array([((D[up[b]] if b in up else I).inv() * D[b]).as_quat() for D, _ in rows])
        for i in range(1, len(q)):
            if q[i] @ q[i - 1] < 0: q[i] = -q[i]
        track(b, "rotation", q)
    track("Hips", "translation", np.array([p for _, p in rows])); g.j["animations"].append(an)


def mocap(name):
    """world rotations of the source, carried over by the difference between both rest poses"""
    j = bot.j; BW = bot.world(); node = {n["name"].split(":")[-1]: i for i, n in enumerate(j["nodes"]) if ":" in n.get("name", "")}; par = {c: i for i, n in enumerate(j["nodes"]) for c in n.get("children", [])}; an = next(a for a in j["animations"] if a["name"] == name)
    MAP = {"Hips": "Hips", "Spine": "Spine", "Spine1": "Spine2", "Neck": "Neck", "Head": "Head"} | {s + a: s + b for s, _, _ in SIDES for a, b in dict(Clav="Shoulder", Arm="Arm", ForeArm="ForeArm", Hand="Hand", LegUpper="UpLeg", Leg="Leg", Ankle="Foot", Toe="ToeBase").items()}
    clean = lambda m: Rot.from_matrix(m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0)); SP = {k: BW[node[v]][:3, 3] for k, v in MAP.items()}; SR = {k: clean(BW[node[v]]) for k, v in MAP.items()}; tr = {(c["target"]["node"], c["target"]["path"]): an["samplers"][c["sampler"]] for c in an["channels"]}
    end = max(bot.read(s["input"])[-1] for s in an["samplers"]); t = np.linspace(0, end, round(end * FPS) + 1); rot, hips = {}, None
    for i, n in enumerate(j["nodes"]):
        s = tr.get((i, "rotation")); rot[i] = Slerp(bot.read(s["input"]), Rot.from_quat(bot.read(s["output"])))(np.clip(t, bot.read(s["input"])[0], bot.read(s["input"])[-1])) if s else Rot.from_quat(np.tile(n.get("rotation", (0, 0, 0, 1)), (len(t), 1)))
    s = tr[(node["Hips"], "translation")]; hips = np.stack([np.interp(t, bot.read(s["input"]), bot.read(s["output"])[:, i]) for i in range(3)], 1); top = BW[par[node["Hips"]]] if node["Hips"] in par else np.eye(4); hips = hips @ top[:3, :3].T + top[:3, 3]; wr = {}
    def world(i): 
        if i not in wr: wr[i] = (world(par[i]) if i in par else I) * rot[i]
        return wr[i]
    A = {k: I for k in ("Hips", "Spine", "Spine1", "Neck", "Head")}; leg = lambda Q: np.linalg.norm(Q["LeftLeg"] - Q["LeftLegUpper"]) + np.linalg.norm(Q["LeftAnkle"] - Q["LeftLeg"]); flat = lambda v: v * [1, 0, 1]
    for s, _, q in SIDES:
        a, b, x = s + "Arm", s + "ForeArm", s + "Hand"; ht = np.cross(P0[b] - P0[a], P0[x] - P0[b]); hs = np.array([0, -q, 0.]); A[s + "Clav"] = I; A[a] = Rot.from_matrix(frame(SP[b] - SP[a], hs) @ frame(P0[b] - P0[a], ht).T); A[b] = Rot.from_matrix(frame(SP[x] - SP[b], hs) @ frame(P0[x] - P0[b], ht).T)
        A[x] = Rot.from_matrix(frame(SP[x] - SP[b], [0, -1, 0]) @ frame(FD[s], PALM[s]).T); A[s + "LegUpper"] = between(P0[s + "Leg"] - P0[s + "LegUpper"], SP[s + "Leg"] - SP[s + "LegUpper"]); A[s + "Leg"] = between(P0[s + "Ankle"] - P0[s + "Leg"], SP[s + "Ankle"] - SP[s + "Leg"])
        A[s + "Ankle"] = A[s + "Toe"] = between(flat(P0[s + "Toe"] - P0[s + "Ankle"]), flat(SP[s + "Toe"] - SP[s + "Ankle"]))
    k = leg(P0) / leg(SP); rows = []
    for f in range(len(t)):
        D = {b: world(node[v])[f] * SR[b].inv() * A[b] for b, v in MAP.items()}
        for s, _, _ in SIDES: fingers(D, s, D[s + "Hand"], .32)
        rows.append([D, P0["Hips"] + (hips[f] - SP["Hips"]) * k])
    def ankle(D, p, s): 
        for a, b in (("Hips", s + "LegUpper"), (s + "LegUpper", s + "Leg"), (s + "Leg", s + "Ankle")): p = p + D[a].apply(P0[b] - P0[a])
        return p[1] - P0[s + "Ankle"][1]
    low = sorted(min(ankle(D, p, s) for s, _, _ in SIDES) for D, p in rows); lift = low[len(low) // 6]; mean = np.mean([p[[0, 2]] for _, p in rows], 0)
    return t, [(D, p - [mean[0], lift, mean[1]]) for D, p in rows]


g.j["animations"] = []
for n in ("idle", "walk", "run"): write(n, *mocap(n))
for name, keys in MOVES.items():
    t = np.arange(round(keys[-1][0] * FPS) + 1) / FPS; ch = sample(keys, REST, t); prev, rows, far = {}, [], 0
    for i in range(len(t)): D, p, m = solve({c: v[i] for c, v in ch.items()}, prev); rows.append((D, p)); far = max(far, m)
    write(name, t, rows); print(f"{name:8s} {t[-1]:4.2f}s  hand short of its target by at most {far * 100:.0f} cm")
g.save(sys.argv[-1]); print("KB", Path(sys.argv[-1]).stat().st_size // 1024)
