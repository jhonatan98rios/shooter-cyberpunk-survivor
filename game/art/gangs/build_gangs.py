"""The gangsters: one civilian body, dressed, painted and sized in several ways, each with a gas mask and a gun.

Run from the game/ folder, after art/masks/build_masks.py (all of them, or only the ones named after --):
    blender -b --factory-startup --python-exit-code 1 --python art/gangs/build_gangs.py -- scav spike
        writes public/3D/enemies/<name>.glb and prints height and muzzle for config/enemies.ts

Steps: split the model into its pieces (they are loose parts), drop the ones not worn and everything of the face, change the
build of the body, drop hidden faces, decimate piece by piece, paint the texture piece by piece, put the mask on. Skeleton, clips and
gun come from art/soldiers/build_soldier.py.

Sources: art/gangs/source/gangster_2255.glb, "Gangster 2255" by 00amza on Sketchfab, CC-BY-4.0: the credit is due.
The masks: see art/masks/. Motion: see build_soldier.py.
Units: metres. Blender axes: -Y is the front, +Z up, +X his left.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.environ.get("GANG_ROOT") or os.getcwd()
sys.path.insert(0, os.path.join(ROOT, "art/soldiers"))
import build_soldier as S  # noqa: E402

SOURCE = os.path.join(ROOT, "art/gangs/source/gangster_2255.glb")
MASK_BASE = os.path.join(ROOT, "art/masks/mask_base.glb")
MASKS = os.path.join(ROOT, "art/masks/out")
OUT = os.path.join(ROOT, "public/3D/enemies")

# ---------------------------------------------------------------- tuning: edit these
# Colours are linear. wear: pieces he has on; "scalp" is a shaved head, "sleeves" long sleeves instead of bare arms.
# build: thickness of torso, arms and legs, 1 = as modelled; chest: of the upper torso and shoulders, if not in between; belly: m it sticks out. height: m, without spikes.
# tattoo: keep the one on his left arm. spray: what was painted over the mask, see spray(). shade: brightness of the mask.
GANG = {
    "scav": dict(  # thin, everything second-hand
        mask="patched", gun="smg", neon=(1.0, 0.30, 0.03), height=2.06, build=(0.80, 0.84, 0.82), belly=0,
        wear=("vest", "shirt", "sleeves", "beanie", "gaiter", "watch"), skin=(0.20, 0.10, 0.06),
        paint=dict(vest=(0.060, 0.042, 0.026), shirt=(0.055, 0.052, 0.045), sleeves=(0.075, 0.070, 0.060), pants=(0.050, 0.046, 0.034),
                   beanie=(0.035, 0.040, 0.024), gaiter=(0.045, 0.035, 0.028), shoes=(0.050, 0.036, 0.024)), dirt=0.8, patches=7),
    "spike": dict(  # muscles, shaved head, spikes
        mask="mohawk", gun="shotgun", neon=(1.0, 0.02, 0.03), height=2.18, build=(0.98, 1.20, 0.96), belly=0,
        wear=("vest", "shirt", "scalp", "gaiter", "necklace"), skin=(0.52, 0.31, 0.23),
        paint=dict(vest=(0.014, 0.013, 0.014), shirt=(0.10, 0.012, 0.012), pants=(0.022, 0.022, 0.025), gaiter=(0.09, 0.012, 0.012), shoes=(0.020, 0.018, 0.018)),
        dirt=0.4, patches=2, tattoo=True),
    "looter": dict(  # wears the mask of a dead policeman
        mask="patrol", gun="rifle", neon=(0.35, 1.0, 0.08), height=2.12, build=(0.91, 0.96, 0.92), belly=0, spray="stripe", shade=0.9,
        wear=("vest", "shirt", "gaiter", "watch", "necklace"), skin=(0.36, 0.20, 0.125),
        paint=dict(vest=(0.032, 0.045, 0.030), shirt=(0.13, 0.12, 0.10), pants=(0.030, 0.042, 0.066), gaiter=(0.030, 0.030, 0.032), shoes=(0.12, 0.11, 0.10)),
        dirt=0.6, patches=4),
    "brute": dict(  # big and heavy
        mask="assault", gun="lmg", neon=(1.0, 0.42, 0.04), height=2.30, build=(1.10, 1.16, 1.08), chest=0.93, belly=0.035, spray="teeth", shade=0.9,
        wear=("shirt", "gaiter", "necklace"), skin=(0.075, 0.036, 0.022),
        paint=dict(shirt=(0.19, 0.17, 0.14), pants=(0.040, 0.036, 0.028), gaiter=(0.12, 0.020, 0.014)), dirt=0.7, patches=3, tattoo=True),
    "runner": dict(  # short and lean
        mask="panorama", gun="smg", neon=(1.0, 0.62, 0.10), height=2.02, build=(0.80, 0.86, 0.80), belly=0, spray="cross", shade=0.75,
        wear=("shirt", "sleeves", "gaiter"), skin=(0.42, 0.26, 0.17),
        paint=dict(shirt=(0.085, 0.030, 0.022), sleeves=(0.085, 0.030, 0.022), pants=(0.055, 0.056, 0.058), gaiter=(0.022, 0.022, 0.024), shoes=(0.09, 0.022, 0.016)),
        dirt=0.55, patches=2),
}
TRIS = {"arms": 2000, "vest": 1500, "pants": 1000, "shoes": 800, "shirt": 900, "beanie": 260, "gaiter": 320, "head": 260, "watch": 130, "necklace": 100, "socks": 60}
MASK_SCALE = 1.08
MASK_MIDDLE = Vector((0, 0.012, 1.665))  # middle of the head, body at rest
NECK = 1.585  # m: above this only the open masks leave something of the head
SLEEVE = 0.012  # m the cloth stands off the arm
CUFF = 0.70  # m from the middle, arms stretched out: where a sleeve ends
SPRAY = {"stripe": (0.55, 0.04, 0.02), "teeth": (0.62, 0.58, 0.50), "cross": (0.50, 0.03, 0.02)}

# piece: index among the loose parts of the source, the one with most faces first
PIECES = {"head": [0], "arms": [1, 2], "vest": [3], "shoes": [5, 7], "pants": [6], "gaiter": [8], "shirt": [9], "beanie": [11],
          "watch": [13, 14, 19, 46, 78], "socks": [43, 44], "necklace": [25, 34, 45, 63]}

FINGER = ("Index", "Middle", "Ring", "Pinky")


def bone_names():
    """Mixamo bone -> name of the same bone in the soldiers' pack, which build_soldier.py speaks."""
    old = {new: o for new, (o, _, _) in S.BONES.items()}
    out = {"Hips": old["Pelvis"], "Spine": old["Spine"], "Spine1": old["Spine"], "Spine2": old["Chest"], "Neck": old["Neck"], "Head": old["Head"]}
    for side in ("Left", "Right"):
        for b in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot"):
            out[side + b] = old[side + b]
        out[side + "ToeBase"] = old[side + "Foot"]
        thumb, fingers = S.FINGERS[side + "Hand"]
        for k in range(3):
            out[f"{side}HandThumb{k + 1}"] = thumb[k]
            for f, chain in zip(FINGER, fingers):
                out[f"{side}Hand{f}{k + 1}"] = chain[k + 1]  # chain[0] is the bone inside the palm, which Mixamo has not
    return out


def read_source():
    """The model as a bmesh in metres with the soldiers' bone names, its joints, its image. The faces carry their piece."""
    objs = S.load(SOURCE)
    bpy.context.view_layer.update()
    arm = next(o for o in objs if o.type == "ARMATURE")
    obj = next(o for o in objs if o.type == "MESH" and o.vertex_groups)
    plain = lambda n: n.split(":")[-1].split("_")[0]
    to = bone_names()
    joints = {}
    for b in arm.data.bones:
        if plain(b.name) in to:
            joints.setdefault(to[plain(b.name)], arm.matrix_world @ b.head_local)
    for hand, (_, fingers) in S.FINGERS.items():
        for chain in fingers:
            joints[chain[0]] = joints[S.BONES[hand][0]].lerp(joints[chain[1]], 0.35)
    names = sorted({*joints})
    me = obj.data.copy()
    me.transform(obj.matrix_world)
    me.uv_layers[0].name = "UVMap"
    image = next(n for n in obj.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE").image.copy()
    image.pack()
    groups = [to.get(plain(g.name)) for g in obj.vertex_groups]
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    dl = bm.verts.layers.deform.active
    for v in bm.verts:
        w = {}
        for g, k in v[dl].items():
            if groups[g] and k > 0:
                i = names.index(groups[g])
                w[i] = w.get(i, 0) + k
        v[dl].clear()
        total = sum(w.values())
        for i, k in w.items():
            v[dl][i] = k / total
    S.drop(objs)
    layer = bm.faces.layers.int.new("piece")
    parts = sorted(({f for v in p for f in v.link_faces} for p in S.loose_parts(bm)), key=len, reverse=True)
    index = {n: i + 1 for i, n in enumerate(PIECES)}
    for name, ids in PIECES.items():
        for i in ids:
            for f in parts[i]:
                f[layer] = index[name]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not f[layer]], context="FACES")
    return bm, names, joints, image, index


def mask_head():
    """The head the straps of the masks were laid on, where it sits on this body."""
    objs = S.load(MASK_BASE)
    bpy.context.view_layer.update()
    hood = next(o for o in objs if o.name.split(".")[0] == "hood")
    bm = bmesh.new()
    bm.from_mesh(hood.data)
    bm.transform(Matrix.Translation(MASK_MIDDLE) @ Matrix.Scale(MASK_SCALE, 4) @ hood.matrix_world)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    S.drop(objs)
    return tree


def scarf(bm, names, index):
    """A tube around the neck, on the place in the texture of the gaiter it replaces."""
    layer, uv, dl = bm.faces.layers.int["piece"], bm.loops.layers.uv.active, bm.verts.layers.deform.active
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layer] == index["gaiter"]], context="FACES")
    neck, chest = names.index(S.BONES["Neck"][0]), names.index(S.BONES["Chest"][0])
    rings, count = [], 18
    for z, rx, ry, y in ((1.445, 0.125, 0.115, 0.045), (1.475, 0.118, 0.110, 0.045), (1.50, 0.100, 0.098, 0.040), (1.515, 0.103, 0.102, 0.036),
                         (1.545, 0.094, 0.096, 0.028), (1.56, 0.097, 0.100, 0.024), (1.60, 0.082, 0.088, 0.018)):
        ring = []
        for k in range(count):
            a = 2 * math.pi * k / count
            droop = 0.012 * math.cos(a) * (1.6 - z) / 0.15  # lower in front
            v = bm.verts.new((rx * math.sin(a), y - ry * math.cos(a), z - droop + 0.004 * math.sin(3 * a + z * 90)))
            t = min(1, max(0, (z - 1.46) / 0.08))
            v[dl][neck], v[dl][chest] = t, 1 - t
            ring.append(v)
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(count):
            f = bm.faces.new((rings[i][k], rings[i][(k + 1) % count], rings[i + 1][(k + 1) % count], rings[i + 1][k]))
            f[layer] = index["gaiter"]
            f.smooth = True
            for loop, (a, b) in zip(f.loops, ((k, i), (k + 1, i), (k + 1, i + 1), (k, i + 1))):
                loop[uv].uv = (0.100 + 0.036 * a / count, 0.110 + 0.090 * b / (len(rings) - 1))


def new_shirt(bm, index, sleeves):
    """The shirt of the source has holes, creases and a ragged hem, because the vest hides them. Without a vest he gets a
    new one: rings around the trunk, laid on whatever is outermost there, with the skin weights of the old one."""
    layer, uv, dl = bm.faces.layers.int["piece"], bm.loops.layers.uv.active, bm.verts.layers.deform.active
    old = [f for f in bm.faces if f[layer] == index["shirt"]]
    under = {index[n] for n in ("shirt", "arms", "head", "pants")}
    rest = bm.copy()
    bmesh.ops.delete(rest, geom=[f for f in rest.faces if f[rest.faces.layers.int["piece"]] not in under], context="FACES")
    body = BVHTree.FromBMesh(rest)
    rest.free()
    points = [(v.co.copy(), dict(v[dl].items())) for v in {v for f in old for v in f.verts}]
    count = 28  # around; k = 0 in front
    heights = [0.945, 0.97, 1.0, 1.04, 1.08, 1.12, 1.16, 1.20, 1.24, 1.28, 1.32, 1.36, 1.40, 1.435, 1.465, 1.49, 1.51]
    wide = max(abs(p.x) for p, _ in points) * 0.97
    radius = np.zeros((len(heights), count))
    for i, z in enumerate(heights):
        limit = wide - max(0, z - 1.40) * (wide - 0.095) / 0.11  # the slope of the shoulders
        for k in range(count):
            a = 2 * math.pi * k / count
            d = Vector((math.sin(a), -math.cos(a), 0))
            far = min(0.5, limit / max(abs(d.x), 1e-6))
            axis = Vector((0, 0.035, z))
            edge = axis + d * far
            if far < 0.5 and 1.29 < z and -0.075 < edge.y < 0.15:  # the arm goes out here
                radius[i, k] = far
                continue
            hit = body.ray_cast(edge, -d, far)[0]
            radius[i, k] = (hit - axis).length if hit else np.nan
    for i in range(len(heights)):  # where nothing was hit: what lies next to it
        row = radius[i]
        ok = np.flatnonzero(~np.isnan(row))
        row[:] = np.interp(np.arange(count), np.concatenate((ok - count, ok, ok + count)), np.tile(row[ok], 3))
    for _ in range(3):
        soft = (np.roll(radius, 1, 1) + np.roll(radius, -1, 1) + 2 * radius) / 4
        soft[1:-1] = (soft[:-2] + soft[2:] + 2 * soft[1:-1]) / 4
        radius = soft
    radius[:3] = np.maximum(radius[:3], radius[3])  # the hem hangs, it does not follow the hips inwards
    bmesh.ops.delete(bm, geom=old, context="FACES")
    rings = []
    for i, z in enumerate(heights):
        ring = []
        for k in range(count):
            a = 2 * math.pi * k / count
            out = radius[i, k] + (SLEEVE + 0.004 if sleeves else 0.010) + 0.010 * max(0, 1 - i / 4)
            v = bm.verts.new((math.sin(a) * out, 0.035 - math.cos(a) * out, z + 0.006 * math.sin(2 * a + 1) * (i < 2)))
            near = sorted(((p - v.co).length_squared, n) for n, (p, _) in enumerate(points))[:6]
            total = {}
            for far, n in near:
                for g, w in points[n][1].items():
                    total[g] = total.get(g, 0) + w / (far + 1e-5)
            for g, w in total.items():
                v[dl][g] = w / sum(total.values())
            ring.append(v)
        rings.append(ring)
    size = 1024  # places of the old shirt in the texture, pixels from the top left: front, back
    boxes = ((750, 30, 900, 215), (118, 442, 298, 632))
    for i in range(len(rings) - 1):
        for k in range(count):
            f = bm.faces.new((rings[i][k], rings[i][(k + 1) % count], rings[i + 1][(k + 1) % count], rings[i + 1][k]))
            f[layer] = index["shirt"]
            f.smooth = True
            f.material_index = 1  # drop_hidden() leaves these alone
            q = (k + count // 4) % count  # 0 at his right side, the front half first
            x0, y0, x1, y1 = boxes[q >= count // 2]
            for loop, (a, b) in zip(f.loops, ((0, i), (1, i), (1, i + 1), (0, i + 1))):
                t = (q % (count // 2) + a) / (count // 2)
                loop[uv].uv = ((x0 + (x1 - x0) * t) / size, 1 - (y1 - (y1 - y0) * b / (len(rings) - 1)) / size)
    bm.normal_update()
    loose = {v for f in bm.faces if f[layer] == index["necklace"] for v in f.verts}
    while loose:  # the chain follows the cloth, the pendant and its rings move as they are
        part, todo = set(), [next(iter(loose))]
        while todo:
            v = todo.pop()
            if v not in part:
                part.add(v)
                todo += [e.other_vert(v) for e in v.link_edges]
        loose -= part
        push = {}
        for v in part:
            row = min(range(len(heights)), key=lambda i: abs(heights[i] - v.co.z))
            front = min(rings[row][k].co.y for k in range(count) if abs(rings[row][k].co.x - v.co.x) < 0.06 and rings[row][k].co.y < 0.03)
            push[v] = max(0, v.co.y - front + 0.005)
        chain = max(v.co.z for v in part) - min(v.co.z for v in part) > 0.045
        for v in part:
            v.co.y -= push[v] if chain else max(push.values())


def drop_covered(bm, index):
    """Skin and trousers under the shirt go, or they come through it when he moves. Under it is what has the inside of the
    shirt nearest, not its edge. The shoulders stay: a raised arm shows them."""
    layer = bm.faces.layers.int["piece"]
    shirt = [f for f in bm.faces if f[layer] == index["shirt"]]
    verts = list({v for f in shirt for v in f.verts})
    number = {v: i for i, v in enumerate(verts)}
    tree = BVHTree.FromPolygons([v.co for v in verts], [[number[v] for v in f.verts] for f in shirt])
    edges = [(e.verts[0].co, e.verts[1].co) for e in {e for f in shirt for e in f.edges} if e.is_boundary]

    def covered(p):
        at, _, _, far = tree.find_nearest(p)
        if far > 0.05:
            return False
        for a, b in edges:
            t = min(1, max(0, (at - a).dot(b - a) / max((b - a).length_squared, 1e-12)))
            if (a.lerp(b, t) - at).length < 0.012:
                return False
        return True

    under = {index[n] for n in ("arms", "head", "pants")}
    memo = {v: covered(v.co) for v in {v for f in bm.faces if f[layer] in under for v in f.verts} if abs(v.co.x) < 0.13 and v.co.z > 0.9}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layer] in under and all(memo.get(v) for v in f.verts)], context="FACES")


def dress(bm, spec, index, names):
    """Takes off what he does not wear. A shaved head is the cap, tight on the skull; a long sleeve is the arm, thicker."""
    layer = bm.faces.layers.int["piece"]
    wear = spec["wear"]
    open_mask = "beanie" in wear or "scalp" in wear
    on = {index[n] for n in ("arms", "pants", "shoes", "socks", "head", *[w for w in wear if w in index])}
    if "scalp" in wear:
        on.add(index["beanie"])
    kill = [f for f in bm.faces if f[layer] not in on]
    kill += [f for f in bm.faces if f[layer] == index["head"] and not open_mask and f.calc_center_median().z > NECK]
    kill += [f for f in bm.faces if f[layer] == index["gaiter"] and f.calc_center_median().z > NECK + 0.01]
    bmesh.ops.delete(bm, geom=list(set(kill)), context="FACES")
    bm.normal_update()
    if open_mask:  # the straps lie on the head the masks were made on: cap, skull and face go just under it
        hood = mask_head()
        for v in {v for f in bm.faces if f[layer] in (index["beanie"], index["head"]) for v in f.verts}:
            low = 1.60 if v.link_faces[0][layer] == index["beanie"] else 1.62
            ray = v.co - MASK_MIDDLE
            hit = hood.ray_cast(MASK_MIDDLE, ray.normalized())[0]
            if hit and v.co.z > low:
                inner = MASK_MIDDLE + (hit - MASK_MIDDLE) * (0.965 if v.link_faces[0][layer] == index["beanie"] else 0.93)
                v.co = inner if v.link_faces[0][layer] == index["beanie"] or (v.co - MASK_MIDDLE).length > (inner - MASK_MIDDLE).length else v.co
    if "vest" not in wear:  # without its hood the back of the neck is open: a scarf all around instead
        scarf(bm, names, index)
    if "sleeves" in wear:
        for v, n in [(v, v.normal.copy()) for v in {v for f in bm.faces if f[layer] == index["arms"] for v in f.verts}]:
            v.co += n * SLEEVE * min(1, max(0, (CUFF - abs(v.co.x)) / 0.012))
    bm.normal_update()  # the new faces have none yet, and drop_hidden() looks along them


def shape(bm, names, joints, spec):
    """Thicker or thinner around every bone; the skin weights blend it. The joints stay where they are."""
    torso, arms, legs = spec["build"]
    chest = spec.get("chest", 1 + (torso - 1) * 0.8)
    new = {n: o for n, (o, _, _) in S.BONES.items()}
    axis = {}
    for side in ("Left", "Right"):
        for a, b, k in (("Arm", "ForeArm", arms), ("ForeArm", "Hand", 1 + (arms - 1) * 0.6), ("UpLeg", "Leg", legs), ("Leg", "Foot", 1 + (legs - 1) * 0.7)):
            p, q = joints[new[side + a]], joints[new[side + b]]
            axis[names.index(new[side + a])] = (p, (q - p).normalized(), k)
        axis[names.index(new[side + "Shoulder"])] = (joints[new["Chest"]], Vector((0, 0, 1)), 1 + (chest - 1) * 0.75)
    for b, k in (("Pelvis", 1 + (torso - 1) * 0.7), ("Spine", torso), ("Chest", chest), ("Neck", 1 + (torso - 1) * 0.4)):
        axis[names.index(new[b])] = (joints[new[b]], Vector((0, 0, 1)), k)
    dl = bm.verts.layers.deform.active
    for v in bm.verts:
        move = Vector()
        for g, w in v[dl].items():
            if g in axis:
                p, d, k = axis[g]
                r = v.co - p
                move += (r - d * r.dot(d)) * (k - 1) * w
        if spec["belly"] and abs(v.co.x) < 0.3 and v.co.y < 0.05:
            up = math.exp(-(((v.co.z - 1.13) / 0.14) ** 2))
            move.y -= spec["belly"] * up * math.cos(min(1, abs(v.co.x) / 0.26) * math.pi / 2) * min(1, (0.05 - v.co.y) / 0.08)
        v.co += move


def decimate(bm, names, index):
    out = []
    for piece, i in index.items():
        part = bm.copy()
        layer = part.faces.layers.int["piece"]
        bmesh.ops.delete(part, geom=[f for f in part.faces if f[layer] != i], context="FACES")
        bmesh.ops.triangulate(part, faces=part.faces)
        count = len(part.faces)
        if not count:
            part.free()
            continue
        me = bpy.data.meshes.new(piece)
        part.to_mesh(me)
        part.free()
        o = bpy.data.objects.new(piece, me)
        bpy.context.scene.collection.objects.link(o)
        for n in names:
            o.vertex_groups.new(name=n)
        if count > TRIS[piece]:
            bpy.context.view_layer.objects.active = o
            m = o.modifiers.new("d", "DECIMATE")
            m.ratio = TRIS[piece] / count
            bpy.ops.object.modifier_apply(modifier="d")
        me.shade_smooth()
        print(f"  {piece}: {count} -> {len(o.data.polygons)}")
        out.append(o)
    return out


# ---------------------------------------------------------------- paint
def noise(p, size, seed):
    """Smooth value noise, 0..1, at points p (n, 3); size: m between its knots."""
    table = np.random.default_rng(seed).random(4096)
    q = p / size
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in range(8):
        d = np.array((c & 1, c >> 1 & 1, c >> 2))
        h = i + d
        out = out + table[(h[:, 0] * 73856093 ^ h[:, 1] * 19349663 ^ h[:, 2] * 83492791) & 4095] * np.prod(np.where(d, f, 1 - f), axis=1)
    return out


def surface(objs, size, grow=6):
    """For every pixel of a texture: which object lies there (-1 none), and the place and normal of it on the body."""
    who = np.full((size, size), -1, dtype=np.int16)
    where, facing = np.zeros((size, size, 3), np.float32), np.zeros((size, size, 3), np.float32)
    for n, o in enumerate(objs):
        me = o.data
        uv = me.uv_layers[0].data
        me.calc_loop_triangles()
        for t in me.loop_triangles:
            a, b, c = (np.array(uv[i].uv) * size - 0.5 for i in t.loops)
            lo, hi = np.floor(np.minimum(np.minimum(a, b), c)).astype(int), np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
            lo, hi = np.maximum(lo, 0), np.minimum(hi, size - 1)
            det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(det) < 1e-9 or (hi < lo).any():
                continue
            y, x = np.mgrid[lo[1] : hi[1] + 1, lo[0] : hi[0] + 1]
            v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det
            w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det
            inside = (v >= -0.02) & (w >= -0.02) & (v + w <= 1.02)
            y, x, v, w = y[inside], x[inside], v[inside, None], w[inside, None]
            p = [np.array(me.vertices[i].co) for i in t.vertices]
            who[y, x] = n
            where[y, x] = p[0] * (1 - v - w) + p[1] * v + p[2] * w
            facing[y, x] = np.array(t.normal)
    for _ in range(grow):  # past the seams, or the old colour shows there
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(who, step, axis)
            fill = (who < 0) & (near >= 0)
            where[fill], facing[fill], who[fill] = np.roll(where, step, axis)[fill], np.roll(facing, step, axis)[fill], near[fill]
    return who, where, facing


def pixels(image):
    px = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(px)
    rgb = px.reshape(image.size[1], image.size[0], 4)[:, :, :3]
    return np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)


def store(image, linear):
    linear = np.clip(linear, 0, 1)
    px = np.ones((*linear.shape[:2], 4), dtype=np.float32)
    px[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)
    image.pixels.foreach_set(px.ravel())
    image.update()
    image.pack()


def light_of(rgb):
    return np.maximum(rgb @ np.array((0.2126, 0.7152, 0.0722)), 1e-4)


def paint_body(image, objs, spec, seed):
    size = image.size[0]
    rgb = pixels(image)
    who, where, facing = surface(objs, size)
    paint, skin = spec["paint"], np.array(spec["skin"])
    colour = {o.name.split(".")[0]: n for n, o in enumerate(objs)}
    rng = np.random.default_rng(seed)

    def cloth(on, c, folds=0.8):
        light = light_of(rgb[on])
        light = np.clip(light / np.median(light), 0.15, 3) ** folds
        rgb[on] = light[:, None] * np.array(c)

    def bare(on):
        old = np.median(rgb[on], axis=0)
        grey = light_of(rgb[on])[:, None] / light_of(old)
        rgb[on] = 0.45 * rgb[on] / old * skin + 0.55 * grey * skin  # some of the reds of the source go: they do not suit every skin

    for piece, n in colour.items():
        on = who == n
        if piece == "arms":
            sleeve = on & (np.abs(where[:, :, 0]) < CUFF) if "sleeves" in spec["wear"] else on & False
            if not spec.get("tattoo"):
                bright = light_of(rgb[on])
                ink = np.zeros_like(on)
                ink[on] = bright < 0.62 * np.median(bright)
                for _ in range(2):
                    ink = ink | np.roll(ink, 1, 0) | np.roll(ink, -1, 0) | np.roll(ink, 1, 1) | np.roll(ink, -1, 1)
                rgb[ink & on] = np.median(rgb[on], axis=0) * (0.9 + 0.2 * noise(where[ink & on], 0.01, seed))[:, None]
            bare(on & ~sleeve)
            if sleeve.any():
                p = where[sleeve]
                rgb[sleeve] = np.array(paint["sleeves"]) * (0.72 + 0.56 * noise(p * (2.5, 1, 1), 0.035, seed))[:, None]  # folds around the arm
                cuff = sleeve & (np.abs(where[:, :, 0]) > CUFF - 0.035)
                rgb[cuff] *= 0.55
        elif piece == "head":
            bare(on)
        elif piece == "beanie" and "scalp" in spec["wear"]:
            stubble = 0.55 + 0.25 * noise(where[on], 0.004, seed)
            rgb[on] = skin * stubble[:, None]
        elif piece == "shirt":  # its back was never meant to be seen
            rgb[on] = np.array(paint["shirt"]) * (0.75 + 0.5 * noise(where[on] * (1.6, 1, 0.6), 0.05, seed))[:, None]
        elif piece == "gaiter":
            rgb[on] = np.array(paint["gaiter"]) * (0.7 + 0.6 * noise(where[on] * (0.5, 0.5, 2), 0.02, seed))[:, None]
        elif piece in paint:
            cloth(on, paint[piece], {"pants": 2.2, "vest": 1.25, "shoes": 0.9}.get(piece, 0.8))
            rgb[on] *= (0.8 + 0.4 * noise(where[on] * (1, 1, 0.5), 0.07, seed + 5))[:, None]  # faded here and there
    # patches: squares of other cloth with a stitched edge, on vest, trousers and sleeves
    spots = [colour[p] for p in ("vest", "pants", "shirt") if p in colour]
    for k in range(spec["patches"]):
        on = who == spots[k % len(spots)]
        if spots[k % len(spots)] == colour["shirt"]:  # not over its hem or an armhole
            on &= (np.abs(where[:, :, 0]) < 0.13) & (np.abs(where[:, :, 2] - 1.2) < 0.12)
        if spots[k % len(spots)] == colour["pants"]:  # thighs and knees
            on &= where[:, :, 2] < 0.80
        at = np.argwhere(on & (facing[:, :, 1] < (0.3 if k % 3 else -0.4)) & (where[:, :, 2] > 0.3))
        if not len(at):
            continue
        cy, cx = at[rng.integers(len(at))]
        centre, half, turn = where[cy, cx], rng.uniform(0.026, 0.048, 2), rng.uniform(-0.4, 0.4)
        y, x = np.mgrid[0:size, 0:size]
        near = on & (np.abs(y - cy) < 90) & (np.abs(x - cx) < 90) & (np.linalg.norm(where - centre, axis=2) < 0.09)
        d = where[near] - centre
        side = np.where(abs(facing[cy, cx, 0]) > 0.7, d[:, 1], d[:, 0])
        a, b = side * math.cos(turn) + d[:, 2] * math.sin(turn), d[:, 2] * math.cos(turn) - side * math.sin(turn)
        edge = np.maximum(np.abs(a) / half[0], np.abs(b) / half[1])
        c = np.array(((0.10, 0.030, 0.022), (0.085, 0.078, 0.062), (0.034, 0.044, 0.060), (0.075, 0.052, 0.028))[rng.integers(4)])
        old = light_of(rgb[near])
        new = c * np.clip(old / np.median(old), 0.5, 1.6)[:, None]
        stitch = (edge > 0.80) & (edge < 0.90) & (np.sin((a + b) * 900) > 0)
        new[stitch] = (0.22, 0.20, 0.16)
        rgb[near] = np.where((edge < 1)[:, None], new, np.where((edge < 1.08)[:, None], rgb[near] * 0.4, rgb[near]))
    # dirt: everywhere a little, more towards the ground
    on = who >= 0
    p = where[on]
    low = np.clip(1 - p[:, 2] / 0.55, 0, 1)
    spot = np.clip(noise(p, 0.11, seed + 1) * 0.6 + noise(p, 0.028, seed + 2) * 0.4 - 0.45 + 0.35 * low, 0, 1) * 1.5 * spec["dirt"]
    spot = np.clip(spot, 0, 0.75)[:, None]
    rgb[on] = rgb[on] * (1 - spot) + np.array((0.040, 0.032, 0.023)) * spot
    rgb[~on] = 0.03
    store(image, rgb)


def spray(image, mask, kind, seed):
    """A looted mask: scratched, dirty, and painted over by hand so that nobody takes him for police. Mask space, metres."""
    rgb = pixels(image)
    who, where, facing = surface([mask], image.size[0], 3)
    on = who >= 0
    p, front = where[on], facing[on][:, 1] < 0.25
    rng = np.random.default_rng(seed)
    x, z = p[:, 0], p[:, 2]
    c = rgb[on]
    dirt = np.clip(noise(p, 0.05, seed) * 0.6 + noise(p, 0.012, seed + 1) * 0.4 - 0.42, 0, 1)[:, None] * 1.8
    c = c * (1 - np.clip(dirt, 0, 0.7)) + np.array((0.050, 0.038, 0.025)) * np.clip(dirt, 0, 0.7)

    def line(a, b, width):
        a, b = np.array(a), np.array(b)
        q = np.stack((x, z), 1) - a
        t = np.clip(q @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        return np.linalg.norm(q - t[:, None] * (b - a), axis=1) / width

    rough = 0.75 + 0.5 * noise(p, 0.006, seed + 2)
    mark = np.full(len(p), 9.0)
    if kind == "stripe":
        for a, b, w in (((0.035, 0.16), (0.045, -0.13), 0.017), ((-0.02, 0.135), (-0.055, 0.06), 0.006)):
            mark = np.minimum(mark, line(a, b, w))
    if kind == "cross":
        for a, b in (((-0.055, 0.125), (0.05, 0.045)), ((0.055, 0.13), (-0.045, 0.045))):
            mark = np.minimum(mark, line(a, b, 0.010))
    if kind == "teeth":
        mark = line((-0.075, -0.052), (0.075, -0.052), 0.004)
        for k in range(-4, 5):
            mark = np.minimum(mark, line((k * 0.017, -0.030), (k * 0.016, -0.076), 0.0045))
    for _ in range(0 if kind == "teeth" else 5):  # it ran down
        i = rng.choice(np.flatnonzero((mark < 0.8) & front))
        mark = np.minimum(mark, line((x[i], z[i]), (x[i], z[i] - rng.uniform(0.02, 0.05)), 0.0022))
    cover = np.clip((1.15 - mark * rough) * 5, 0, 0.93)[:, None] * front[:, None]
    c = c * (1 - cover) + np.array(SPRAY[kind]) * cover
    for _ in range(26):
        a = np.array((rng.uniform(-0.09, 0.09), rng.uniform(-0.09, 0.14)))
        b = a + rng.uniform(-0.035, 0.035, 2)
        cut = (line(a, b, 0.0009) < 1) & front
        c[cut] = c[cut] * 0.3 + 0.16
    rgb[on] = c
    store(image, rgb)


# ---------------------------------------------------------------- mask
def bring_mask(spec, names, neon, seed):
    mask = next(o for o in S.load(os.path.join(MASKS, f"mask_{spec['mask']}_low.glb")) if o.type == "MESH")
    bpy.context.view_layer.update()
    mask.data.transform(mask.matrix_world)
    mask.parent = None
    mask.matrix_world = Matrix.Identity(4)
    for i, m in enumerate(mask.data.materials):
        if "neon" in m.name:
            mask.data.materials[i] = neon
            continue
        m.name = "mask"
        if "spray" in spec:
            base = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].links[0].from_node
            while base.type != "TEX_IMAGE":
                base = base.inputs[0].links[0].from_node
            painted = base.image.copy()
            whole = mask.data.copy()  # only what this texture is on
            bm = bmesh.new()
            bm.from_mesh(whole)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != i], context="FACES")
            bm.to_mesh(whole)
            bm.free()
            part = bpy.data.objects.new("part", whole)
            spray(painted, part, spec["spray"], seed)
            rgb = pixels(painted) * spec.get("shade", 1)
            store(painted, rgb)
            base.image = painted
            bpy.data.objects.remove(part)
    mask.data.transform(Matrix.Translation(MASK_MIDDLE) @ Matrix.Scale(MASK_SCALE, 4))
    mask.data.uv_layers[0].name = "UVMap"
    mask.vertex_groups.clear()
    for n in names:
        mask.vertex_groups.new(name=n)
    mask.vertex_groups[S.BONES["Head"][0]].add(range(len(mask.data.vertices)), 1, "REPLACE")
    for a in list(mask.data.color_attributes):
        mask.data.color_attributes.remove(a)
    return mask


def build(name, spec):
    print(f"---- {name}")
    seed = sum(map(ord, name))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = S.FPS
    bm, names, joints, image, index = read_source()
    dress(bm, spec, index, names)
    shape(bm, names, joints, spec)
    if "vest" not in spec["wear"]:
        new_shirt(bm, index, "sleeves" in spec["wear"])
        drop_covered(bm, index)
    print("hidden faces dropped:", S.drop_hidden(bm))
    for f in bm.faces:
        f.material_index = 0
    objs = decimate(bm, names, index)
    bm.free()
    paint_body(image, objs, spec, seed)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    body = bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    body.data.attributes.remove(body.data.attributes["piece"])
    bm = bmesh.new()
    bm.from_mesh(body.data)
    palms = S.curl_fingers(bm, names, joints)
    bm.to_mesh(body.data)
    bm.free()
    neon = S.material("soldier_neon", color=(0.02, 0.02, 0.02), glow=spec["neon"])
    body.data.materials.clear()
    body.data.materials.append(S.material("soldier_body", image))
    body.data.materials.append(neon)
    skull = MASK_MIDDLE.z + 0.147 * MASK_SCALE  # top of the head: spikes do not count for his height
    mask = bring_mask(spec, names, neon, seed)
    bpy.ops.object.select_all(action="DESELECT")
    mask.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    top = max(v.co.z for v in body.data.vertices)
    S.OUT = OUT
    S.finish(name, body, joints, palms, spec["gun"], neon, "WEBP")
    print(f"height for the config, spikes included: {spec['height'] * max(1, top / skull):.2f} m")


if __name__ == "__main__":
    chosen = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    for one in chosen or GANG:
        build(one, GANG[one])
