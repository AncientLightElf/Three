"""Minimal reader/writer for a skinned GLB: read accessors, append data, drop what is no longer used."""
import io
import json
import struct
import numpy as np
from PIL import Image

TYPE = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Glb:
    def __init__(self, path):
        b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]
        self.j = json.loads(b[20:20 + n]); data = b[28 + n:]
        self.views = [data[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in self.j["bufferViews"]]
        self.meta = [{k: v[k] for k in ("target", "byteStride") if k in v} for v in self.j["bufferViews"]]

    def read(self, i):
        a = self.j["accessors"][i]; t, w = TYPE[a["componentType"]], WIDTH[a["type"]]; raw = self.views[a["bufferView"]]
        size, stride = np.dtype(t).itemsize * w, self.meta[a["bufferView"]].get("byteStride")
        x = np.frombuffer(raw, np.uint8)[a.get("byteOffset", 0):]
        if stride and stride != size: x = np.concatenate([x, np.zeros(stride, np.uint8)])[:stride * a["count"]].reshape(-1, stride)[:, :size]
        x = np.frombuffer(x[:a["count"] * size] if x.ndim == 1 else x.tobytes(), t)
        x = x.reshape(-1, w) if w > 1 else x
        return x / np.iinfo(t).max if a.get("normalized") else x

    def view(self, raw, **meta): self.views.append(bytes(raw)); self.meta.append(meta); return len(self.views) - 1

    def add(self, x, kind, comp=5126, target=None, bounds=False):
        x = np.ascontiguousarray(x, TYPE[comp]); a = dict(bufferView=self.view(x.tobytes(), **({"target": target} if target else {})), componentType=comp, count=len(x), type=kind)
        if bounds: y = x.reshape(len(x), -1); a |= dict(min=y.min(0).tolist(), max=y.max(0).tolist())
        self.j["accessors"].append(a); return len(self.j["accessors"]) - 1

    def image(self, i): return Image.open(io.BytesIO(self.views[self.j["images"][i]["bufferView"]]))

    def texture(self, img, quality=90):
        b = io.BytesIO(); img.save(b, "WEBP", quality=quality, method=6)
        self.j["images"].append(dict(bufferView=self.view(b.getvalue()), mimeType="image/webp"))
        self.j["textures"].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(self.j["images"]) - 1)))); return len(self.j["textures"]) - 1

    def replace_image(self, i, img, quality=90):
        b = io.BytesIO(); img.save(b, "WEBP", quality=quality, method=6); self.views[self.j["images"][i]["bufferView"]] = b.getvalue()

    def primitive(self, V, N, uv, F, J, W, material):
        a = dict(POSITION=self.add(V, "VEC3", target=34962, bounds=True), NORMAL=self.add(N, "VEC3", target=34962), TEXCOORD_0=self.add(uv, "VEC2", target=34962), JOINTS_0=self.add(J, "VEC4", 5121, 34962), WEIGHTS_0=self.add(W, "VEC4", target=34962))
        return dict(attributes=a, indices=self.add(np.ravel(F), "SCALAR", 5123 if len(V) < 65536 else 5125, 34963), material=material)

    def world(self):
        """rest matrix of every node"""
        nodes, out = self.j["nodes"], {}
        def visit(i, m):
            n = nodes[i]; x, y, z, w = n.get("rotation", (0, 0, 0, 1)); r = np.eye(4)
            r[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(n.get("scale", (1, 1, 1)))
            r[:3, 3] = n.get("translation", (0, 0, 0)); out[i] = m @ r
            for c in n.get("children", []): visit(c, out[i])
        for i in self.j["scenes"][self.j.get("scene", 0)]["nodes"]: visit(i, np.eye(4))
        return out

    def save(self, path):
        j = self.j; used = set()
        for m in j["meshes"]:
            for p in m["primitives"]: used |= {*p["attributes"].values(), p["indices"]}
        used |= {s["inverseBindMatrices"] for s in j.get("skins", [])} | {s[k] for a in j.get("animations", []) for s in a["samplers"] for k in ("input", "output")}
        acc = {o: n for n, o in enumerate(sorted(used))}
        for m in j["meshes"]:
            for p in m["primitives"]: p["attributes"] = {k: acc[v] for k, v in p["attributes"].items()}; p["indices"] = acc[p["indices"]]
        for s in j.get("skins", []): s["inverseBindMatrices"] = acc[s["inverseBindMatrices"]]
        for a in j.get("animations", []):
            for s in a["samplers"]: s["input"], s["output"] = acc[s["input"]], acc[s["output"]]
        j["accessors"] = [j["accessors"][o] for o in sorted(used)]
        keep = sorted({a["bufferView"] for a in j["accessors"]} | {i["bufferView"] for i in j["images"]}); view = {o: n for n, o in enumerate(keep)}
        for x in (*j["accessors"], *j["images"]): x["bufferView"] = view[x["bufferView"]]
        blob, j["bufferViews"] = b"", []
        for o in keep:
            j["bufferViews"].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(self.views[o]), **self.meta[o])); blob += self.views[o] + b"\0" * (-len(self.views[o]) % 4)
        j["buffers"] = [dict(byteLength=len(blob))]; t = json.dumps(j, separators=(",", ":")).encode(); t += b" " * (-len(t) % 4)
        open(path, "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(t) + len(blob)) + struct.pack("<I4s", len(t), b"JSON") + t + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
