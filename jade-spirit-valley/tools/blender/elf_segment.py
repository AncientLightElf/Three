"""Segment the fused elf mesh into anatomical parts (geodesic watershed over concave creases).
usage: python elf_segment.py <elf_mid.blend> <out.blend>"""
import sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra, connected_components

SRC, OUT = sys.argv[-2:]
PARTS = ["torso", "head", "hair", "cape", "larm", "rarm", "spear", "lleg", "rleg"]
J = dict(
    LSh=(.165, .0, .49), LEl=(.298, -.005, .325), LWr=(.180, -.108, .212), LKn=(.09, -.063, -.32), LAn=(.03, -.023, -.80),
    RSh=(-.115, -.01, .49), REl=(-.245, -.014, .29), RWr=(-.295, -.116, .45), RHa=(-.325, -.156, .51),
    RKn=(-.125, -.183, -.30), RAn=(-.10, .014, -.80), LHip=(.095, -.07, .05), RHip=(-.105, -.02, .05),
)
J = {k: np.array(v) for k, v in J.items()}


def seg_dist(p, a, b):
    d = b - a
    t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * d), axis=1)


bpy.ops.wm.open_mainfile(filepath=SRC)
obj = next(o for o in bpy.context.scene.objects if o.type == "MESH" and len(o.data.vertices) > 1000)
me = obj.data
n = len(me.vertices)
co = np.empty(n * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3).astype(float)
nl = len(me.loops)
lv = np.empty(nl, np.int32); me.loops.foreach_get("vertex_index", lv)
uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
img = bpy.data.images["Image_0"]
w, h = img.size
px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)[..., :3]
rgb = np.zeros((n, 3)); cnt = np.zeros(n)
s = px[(uv[:, 1] * h).astype(int).clip(0, h - 1), (uv[:, 0] * w).astype(int).clip(0, w - 1)]
np.add.at(rgb, lv, s); np.add.at(cnt, lv, 1); rgb /= cnt[:, None]
mx, mn = rgb.max(1), rgb.min(1); c = np.maximum(mx - mn, 1e-6)
hue = np.where(mx == rgb[:, 0], ((rgb[:, 1] - rgb[:, 2]) / c) % 6, np.where(mx == rgb[:, 1], (rgb[:, 2] - rgb[:, 0]) / c + 2, (rgb[:, 0] - rgb[:, 1]) / c + 4)) * 60
sat = c / np.maximum(mx, 1e-6)
x, y, z = co.T
blonde = (hue > 24) & (hue < 52) & (sat > .22) & (mx > .3) & (z > .15)
green = (hue > 90) & (hue < 180) & (sat > .25) & (z > .15)
dark = mx < .22
pale = (sat < .14) & (mx > .45)
skin = ((hue < 22) | (hue > 340)) & (sat > .17) & (mx > .4)

# spear axis from its two extreme tips
tip = co[z > .94].mean(0); top = tip
foot = co[(z < -.90) & (x < -.24)].mean(0)
d_spear = seg_dist(co, top, foot)
spear = d_spear < .0165
spear |= (d_spear < .04) & ((z > .80) | (z < -.80)) & (x < -.24)

lab = np.full(n, -1)
P = {k: i for i, k in enumerate(PARTS)}
bvh = BVHTree.FromObject(obj, bpy.context.evaluated_depsgraph_get())
hand = []
for a, b in (((.125, .22), (.047, .243)), ((.125, .22), (.047, .216)), ((.13, .21), (.059, .197)), ((.14, .205), (.09, .181)), ((.18, .20), (.125, .22))):
    for t in np.linspace(0, 1, 14):
        q = Vector((a[0] + (b[0] - a[0]) * t, -1, a[1] + (b[1] - a[1]) * t))
        hit = bvh.ray_cast(q, Vector((0, 1, 0)))[0]
        if hit: hand.append(hit)
hand = np.array(hand)
from scipy.spatial import cKDTree
dh = cKDTree(hand).query(co)[0]
la = np.minimum(seg_dist(co, J["LSh"] + (J["LEl"] - J["LSh"]) * .35, J["LEl"]), seg_dist(co, J["LEl"], J["LWr"]))
ra = np.minimum(np.minimum(seg_dist(co, J["RSh"] + (J["REl"] - J["RSh"]) * .35, J["REl"]), seg_dist(co, J["REl"], J["RWr"])), seg_dist(co, J["RWr"], J["RHa"]))

lab[pale & (z > .0) & (z < .5) & (dh > .013) & (la > .045)] = P["torso"]
lab[skin & (z > .02) & (z < .19) & (dh > .018) & (la > .06)] = P["torso"]
lab[skin & (z > .43) & (z < .56) & (y < .02) & (np.abs(x - .02) < .08)] = P["torso"]
lab[(z < -.06) & (seg_dist(co, J["LHip"], J["LKn"]) < .075)] = P["lleg"]
lab[(z < -.06) & (seg_dist(co, J["RHip"], J["RKn"]) < .075)] = P["rleg"]
lab[(z < -.3) & (seg_dist(co, J["LKn"], J["LAn"]) < .05)] = P["lleg"]
lab[(z < -.3) & (seg_dist(co, J["RKn"], J["RAn"]) < .05)] = P["rleg"]
lab[skin & (z > .62)] = P["head"]
lab[(la < .052) & ~blonde & ~green & ~pale & (x > .16) & (z > .15) & (y < .05)] = P["larm"]
lab[(dh < .007) & skin] = P["larm"]
lab[(ra < .05) & ~blonde & ~green & ~pale & (x < -.17)] = P["rarm"]
lab[dark & (y > .06) & (z > .2) & (np.abs(x - .02) < .16)] = P["cape"]
lab[green] = P["cape"]
lab[blonde & (dh > .02)] = P["hair"]
lab[spear] = P["spear"]

ne = len(me.edges)
ev = np.empty(ne * 2, np.int32); me.edges.foreach_get("vertices", ev); ev = ev.reshape(-1, 2)
no = np.array([v.normal[:] for v in me.vertices])
d = co[ev[:, 1]] - co[ev[:, 0]]; L = np.linalg.norm(d, axis=1) + 1e-9
concave = np.maximum(0, ((no[ev[:, 0]] - no[ev[:, 1]]) * d).sum(1) / L)  # normals converge
dc = np.linalg.norm(rgb[ev[:, 0]] - rgb[ev[:, 1]], axis=1)
cost = L * (1 + 60 * concave + 25 * dc)
G = coo_matrix((np.r_[cost, cost], (np.r_[ev[:, 0], ev[:, 1]], np.r_[ev[:, 1], ev[:, 0]])), shape=(n, n)).tocsr()
_, _, src = dijkstra(G, indices=np.flatnonzero(lab >= 0), min_only=True, return_predecessors=True)
lab = lab[src]

# drop tiny label islands
for _ in range(2):
    same = lab[ev[:, 0]] == lab[ev[:, 1]]
    k, cc = connected_components(coo_matrix((np.ones(same.sum()), (ev[same, 0], ev[same, 1])), shape=(n, n)), directed=False)
    size = np.bincount(cc)
    small = size[cc] < 250
    _, _, src = dijkstra(G, indices=np.flatnonzero(~small), min_only=True, return_predecessors=True)
    lab = lab[src]
at = me.attributes.new("part", "INT", "POINT"); at.data.foreach_set("value", lab.astype(np.int32))
pal = np.array([[.8, .8, .8], [1, .5, .5], [1, .8, .1], [.1, .6, .2], [.1, .4, 1], [.6, .1, .9], [.2, .2, .2], [1, .4, 0], [0, .8, .8]])
ca = me.color_attributes.new("partcol", "FLOAT_COLOR", "POINT")
ca.data.foreach_set("color", np.c_[pal[lab], np.ones(n)].astype(np.float32).ravel())
pairs = {}
for a, b in np.sort(lab[ev[lab[ev[:, 0]] != lab[ev[:, 1]]]], axis=1):
    pairs[(PARTS[a], PARTS[b])] = pairs.get((PARTS[a], PARTS[b]), 0) + 1
print("PARTS", dict(zip(PARTS, np.bincount(lab, minlength=9)))); print("CONTACT", pairs)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
