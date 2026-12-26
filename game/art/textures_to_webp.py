"""Makes the textures inside the game's GLBs lighter: PNG and JPEG become WebP (EXT_texture_webp).

Only the image bytes change: geometry, skeletons, animations and the size of the textures stay as they are.
Each one is saved at QUALITY, or lossless where that is no bigger. An image that would not shrink by MIN_SAVING
keeps its format. WebP images are left alone.

Run it from game/ after a model with textures is exported again:
    python3 art/textures_to_webp.py public/3D/cars/police_car_rigged.glb ...
Needs Pillow. Do not run it on source files or on buildings/commercial_01/intact.glb.
"""

import io
import json
import struct
import sys
from multiprocessing import Pool

from PIL import Image

QUALITY = 90
MIN_SAVING = 0.3
WEBP = "EXT_texture_webp"


def read_glb(path):
    data = open(path, "rb").read()
    magic, version, _ = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF" and version == 2, f"{path}: not a glTF 2 binary"
    size = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20 : 20 + size]), data[20 + size + 8 :]


def write_glb(path, gltf, binary):
    text = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    binary += b"\0" * (-len(binary) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(binary)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text)
        f.write(struct.pack("<I4s", len(binary), b"BIN\0") + binary)


def to_webp(raw):
    image = Image.open(io.BytesIO(raw))
    assert image.mode in ("RGB", "RGBA", "P", "L", "LA"), f"cannot convert an image of mode {image.mode}"
    alpha = "A" in image.mode or "transparency" in image.info
    image = image.convert("RGBA" if alpha else "RGB")
    if alpha and image.getchannel("A").getextrema() == (255, 255):
        image = image.convert("RGB")
    lossy, lossless = io.BytesIO(), io.BytesIO()
    image.save(lossy, "WEBP", quality=QUALITY, method=6, use_sharp_yuv=True, exact=True)
    image.save(lossless, "WEBP", lossless=True, quality=100, method=6, exact=True)
    return min(lossless.getvalue(), lossy.getvalue(), key=len)


def convert(path):
    gltf, binary = read_glb(path)
    assert len(gltf["buffers"]) == 1 and "uri" not in gltf["buffers"][0], f"{path}: expected one embedded buffer"
    views = gltf["bufferViews"]
    chunks = [binary[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]] for v in views]
    done = set()
    for i, image in enumerate(gltf.get("images", [])):
        if "bufferView" not in image or image.get("mimeType") == "image/webp":
            continue
        raw = chunks[image["bufferView"]]
        new = to_webp(raw)
        keep = len(new) > len(raw) * (1 - MIN_SAVING)
        print(f"{path} {image.get('name', i)}: {len(raw) // 1024} -> {len(new) // 1024} KB{', kept as it was' if keep else ''}")
        if keep:
            continue
        chunks[image["bufferView"]] = new
        image["mimeType"] = "image/webp"
        done.add(i)
    if not done:
        return
    for texture in gltf["textures"]:
        if texture.get("source") in done:
            texture.setdefault("extensions", {})[WEBP] = {"source": texture.pop("source")}
    for key in ("extensionsUsed", "extensionsRequired"):
        gltf[key] = sorted({*gltf.get(key, []), WEBP})
    out = bytearray()
    for view, chunk in zip(views, chunks):
        out += b"\0" * (-len(out) % 8)
        view["byteOffset"] = len(out)
        view["byteLength"] = len(chunk)
        out += chunk
    gltf["buffers"][0]["byteLength"] = len(out)
    write_glb(path, gltf, bytes(out))


if __name__ == "__main__":
    with Pool(2) as pool:
        pool.map(convert, sys.argv[1:], chunksize=1)
