"""glTF 2.0 writer for standalone props: one mesh, one primitive per material, embedded textures."""
import io, json, struct  # noqa: E401
import numpy as np


def png(im): b = io.BytesIO(); im.save(b, "PNG", optimize=True); return b.getvalue(), "image/png"
def jpg(im, q=84, chroma=2): b = io.BytesIO(); im.save(b, "JPEG", quality=q, subsampling=chroma); return b.getvalue(), "image/jpeg"


def write(path, name, prims):
    """prims: list of dict(material, V, N, uv, F, maps=(base, normal, orm) encoded images or color=(r, g, b), repeat, mask, extra={ATTRIBUTE: float array})"""
    blob, views, acc, images, tex, mats, out = bytearray(), [], [], [], [], [], []
    def put(raw, target=None):
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(raw), **({"target": target} if target else {}))); blob.extend(raw + b"\0" * (-len(raw) % 4)); return len(views) - 1
    def attr(x, t="<f4", ct=5126, target=34962, mm=False):
        x = np.asarray(x, t); d = dict(bufferView=put(x.tobytes(), target), componentType=ct, count=len(x), type="SCALAR" if x.ndim == 1 else f"VEC{x.shape[1]}")
        if mm: d.update(min=x.min(0).tolist(), max=x.max(0).tolist())
        if ct == 5121: d["normalized"] = True
        acc.append(d); return len(acc) - 1
    for p in prims:
        at = dict(POSITION=attr(p["V"], mm=True), NORMAL=attr(p["N"]), TEXCOORD_0=attr(p["uv"]))
        for k, v in p.get("extra", {}).items(): at[k] = attr((np.clip(v, 0, 1) * 255).round(), "u1", 5121)
        big = len(p["V"]) > 65535; base = len(tex)
        for raw, mime in p.get("maps", ()): images.append(dict(bufferView=put(raw), mimeType=mime)); tex.append(dict(source=len(images) - 1, sampler=1 if p.get("repeat") else 0))
        if p.get("maps"): m = dict(name=p["material"], pbrMetallicRoughness=dict(baseColorTexture=dict(index=base), metallicRoughnessTexture=dict(index=base + 2), metallicFactor=0), normalTexture=dict(index=base + 1), occlusionTexture=dict(index=base + 2))
        else: m = dict(name=p["material"], pbrMetallicRoughness=dict(baseColorFactor=[*p.get("color", (1, 1, 1)), 1], metallicFactor=0, roughnessFactor=.7))
        if p.get("mask"): m.update(alphaMode="MASK", alphaCutoff=p["mask"], doubleSided=True)
        out.append(dict(attributes=at, indices=attr(np.asarray(p["F"]).ravel(), "<u4" if big else "<u2", 5125 if big else 5123, 34963), material=len(mats))); mats.append(m)
    js = dict(asset=dict(version="2.0", generator="jade-spirit-valley"), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0, name=name)], meshes=[dict(name=name, primitives=out)], materials=mats,
        samplers=[dict(magFilter=9729, minFilter=9987, wrapS=w, wrapT=w) for w in (33071, 10497)], images=images, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    if tex: js["textures"] = tex
    else: del js["images"], js["samplers"]
    j = json.dumps(js, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4)
    open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
