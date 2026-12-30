"""Tiny GLB writer: one mesh, one primitive per material."""
import json
import struct
import numpy as np


def write(path, prims):
    """prims: {material: dict(position, normal, uv, color, index)}"""
    blob, views, acc, out, mats = b"", [], [], [], []
    def add(a, target, ctype, kind, mm=False):
        nonlocal blob
        raw = a.tobytes(); views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(raw), target=target)); blob += raw + b"\0" * (-len(raw) % 4)
        d = dict(bufferView=len(views) - 1, componentType=ctype, count=len(a), type=kind)
        if ctype == 5121: d["normalized"] = True
        if mm: d.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        acc.append(d); return len(acc) - 1
    for name, p in prims.items():
        n = p["normal"] / np.maximum(np.linalg.norm(p["normal"], axis=1, keepdims=True), 1e-6)
        at = dict(POSITION=add(p["position"].astype("<f4"), 34962, 5126, "VEC3", True), NORMAL=add(n.astype("<f4"), 34962, 5126, "VEC3"), TEXCOORD_0=add(p["uv"].astype("<f4"), 34962, 5126, "VEC2"))
        c = np.c_[p["color"], np.ones(len(p["color"]))]; at["COLOR_0"] = add((np.clip(c, 0, 1) * 255).round().astype("u1"), 34962, 5121, "VEC4")
        idx = p["index"].ravel(); t = ("<u2", 5123) if len(n) < 65535 else ("<u4", 5125)
        out.append(dict(attributes=at, indices=add(idx.astype(t[0]), 34963, t[1], "SCALAR"), material=len(mats))); mats.append(dict(name=name, doubleSided=name == "leaf"))
    js = json.dumps(dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0)], meshes=[dict(primitives=out)], materials=mats, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))]), separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + blob)
