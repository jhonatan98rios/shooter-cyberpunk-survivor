"""Puts one of the masks on the police officer in place of his helmet.

Run from the game/ folder, after build_masks.py (plain Python with numpy, no Blender):
    python3 art/masks/fit_officer.py patrol
        reads public/3D/police_1.glb, which stays as downloaded, and writes public/3D/enemies/officer.glb

His model is not one of ours (58 bones, not in metres), and passing it through Blender would bake his clips to three times
as many channels. So the mask is written straight into a copy of the file: body, gun, skeleton and clips stay as they are.
"""
import json
import os
import struct
import sys

import numpy as np

ROOT = os.environ.get("MASK_ROOT") or os.getcwd()

# ---------------------------------------------------------------- tuning: edit these
SCALE = 8.5  # units of his mesh per metre of mask
MIDDLE = (0.0, 13.0, 0.44)  # where the middle of the head goes, his units: +Y up, +Z front
HELMET = "Bone_024_011"  # what hangs on this bone goes; the neck hangs on another one and stays

FLOAT, UINT, USHORT = 5126, 5125, 5123
KINDS = {FLOAT: "<f4", UINT: "<u4", USHORT: "<u2"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


class Glb:
    def __init__(self, path):
        data = open(path, "rb").read()
        size = struct.unpack("<I", data[12:16])[0]
        self.json = json.loads(data[20 : 20 + size])
        self.bin = bytearray(data[28 + size :][: self.json["buffers"][0]["byteLength"]])

    def read(self, index):
        a = self.json["accessors"][index]
        view = self.json["bufferViews"][a["bufferView"]]
        kind, n = np.dtype(KINDS[a["componentType"]]), WIDTH[a["type"]]
        start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        step = view.get("byteStride") or kind.itemsize * n
        return np.ndarray((a["count"], n), kind, bytes(self.bin), start, (step, kind.itemsize)).copy()

    def view(self, data, **more):
        self.bin += b"\0" * (-len(self.bin) % 4)
        self.json["bufferViews"].append({"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data), **more})
        self.bin += data
        return len(self.json["bufferViews"]) - 1

    def write(self, array, component, kind, target):
        array = np.ascontiguousarray(array, dtype=KINDS[component])
        a = {"bufferView": self.view(array.tobytes(), target=target), "componentType": component, "count": len(array), "type": kind}
        if kind == "VEC3":
            a |= {"min": array.min(0).tolist(), "max": array.max(0).tolist()}
        self.json["accessors"].append(a)
        return len(self.json["accessors"]) - 1

    def save(self, path):
        self.bin += b"\0" * (-len(self.bin) % 4)
        self.json["buffers"][0]["byteLength"] = len(self.bin)
        head = json.dumps(self.json, separators=(",", ":")).encode()
        head += b" " * (-len(head) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(self.bin)))
            f.write(struct.pack("<I4s", len(head), b"JSON") + head)
            f.write(struct.pack("<I4s", len(self.bin), b"BIN\0") + self.bin)


def cut_helmet(man, primitive, joint):
    """Drops the triangles whose three corners follow the bone of the helmet."""
    at = primitive["attributes"]
    on = ((man.read(at["JOINTS_0"]) == joint) * man.read(at["WEIGHTS_0"])).sum(1) > 0.5
    faces = man.read(primitive["indices"]).reshape(-1, 3)
    keep = faces[~on[faces].all(1)]
    primitive["indices"] = man.write(keep.reshape(-1, 1), UINT, "SCALAR", 34963)
    return len(faces) - len(keep)


def bring_materials(man, mask):
    """Copies images, textures and materials of the mask; returns how far their numbers moved."""
    j, k = man.json, mask.json
    images, samplers, textures, materials = (len(j.setdefault(x, [])) for x in ("images", "samplers", "textures", "materials"))
    for image in k["images"]:
        v = k["bufferViews"][image["bufferView"]]
        start = v.get("byteOffset", 0)
        j["images"].append({**image, "bufferView": man.view(bytes(mask.bin[start : start + v["byteLength"]]))})
    j["samplers"] += k["samplers"]
    for t in k["textures"]:
        source = t["extensions"]["EXT_texture_webp"]["source"] + images
        j["textures"].append({"sampler": t["sampler"] + samplers, "extensions": {"EXT_texture_webp": {"source": source}}})
    for m in k["materials"]:
        m = json.loads(json.dumps(m))
        m["name"] = m["name"].split(".")[0]
        pbr = m["pbrMetallicRoughness"]
        for slot in (m.get("normalTexture"), pbr.get("baseColorTexture"), pbr.get("metallicRoughnessTexture")):
            if slot:
                slot["index"] += textures
        j["materials"].append(m)
    j["extensionsUsed"] = sorted({*j["extensionsUsed"], *k["extensionsUsed"]})
    return materials


def main():
    name = sys.argv[1]
    man = Glb(os.path.join(ROOT, "public/3D/police_1.glb"))
    mask = Glb(os.path.join(ROOT, f"art/masks/out/mask_{name}_low.glb"))
    j = man.json
    joint = [j["nodes"][n].get("name") for n in j["skins"][0]["joints"]].index(HELMET)
    mesh = next(m for m in j["meshes"] if "helmet" in m["name"])
    cut = cut_helmet(man, mesh["primitives"][0], joint)
    first = bring_materials(man, mask)
    added = 0
    for p in mask.json["meshes"][0]["primitives"]:
        at = p["attributes"]
        place = mask.read(at["POSITION"]) * SCALE + np.array(MIDDLE)
        faces = mask.read(p["indices"])
        joints = np.zeros((len(place), 4))
        weights = np.zeros((len(place), 4))
        joints[:, 0], weights[:, 0] = joint, 1
        mesh["primitives"].append({
            "attributes": {
                "POSITION": man.write(place, FLOAT, "VEC3", 34962),
                "NORMAL": man.write(mask.read(at["NORMAL"]), FLOAT, "VEC3", 34962),
                "TEXCOORD_0": man.write(mask.read(at["TEXCOORD_0"]), FLOAT, "VEC2", 34962),
                "JOINTS_0": man.write(joints, USHORT, "VEC4", 34962),
                "WEIGHTS_0": man.write(weights, FLOAT, "VEC4", 34962),
            },
            "indices": man.write(faces, UINT, "SCALAR", 34963),
            "material": p["material"] + first,
        })
        added += len(faces) // 3
    path = os.path.join(ROOT, "public/3D/enemies/officer.glb")
    man.save(path)
    print(f"DONE officer: - {cut} helmet + {added} mask triangles, {path} {os.path.getsize(path) // 1024} KB")


if __name__ == "__main__":
    main()
