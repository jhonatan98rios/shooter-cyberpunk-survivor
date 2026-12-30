"""The soldier enemies: light, animated and armed, made from the three soldiers of one Sketchfab pack.

Run from the game/ folder (all of them, or only the ones named after --):
    blender -b --factory-startup --python art/soldiers/build_soldier.py -- trooper riot
        writes public/3D/enemies/<name>.glb and prints the muzzle position for config/enemies.ts

Steps: keep one soldier, drop tiny parts and faces nobody can see, decimate, rebuild the skeleton with 20 bones
(fingers are curled into a grip and then follow the hand), copy the motion of the Mixamo clips, put a viewmodel gun
in the right hand and place the left hand on its handguard with IK.

Sources (in public/3D/soldiers/, not in git):
    "3 soldier low poly (outdated)" by buh-late on Sketchfab, CC-BY-4.0: the credit is due
    Mixamo "Firing Rifle" and "Rifle Start Run", FBX without skin: may ship inside a game, not as loose files
Units: metres. Blender axes: -Y is the front of the soldier, +Z up, +X his left.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.environ.get("SOLDIER_ROOT") or os.getcwd()
PACK = os.path.join(ROOT, "public/3D/soldiers/3_soldier_low_poly_outdated.glb")
AIM = os.path.join(ROOT, "public/3D/soldiers/animations/Firing Rifle (1).fbx")
RUN = os.path.join(ROOT, "public/3D/soldiers/animations/Rifle Start Run.fbx")
GUNS = os.path.join(ROOT, "art/soldiers/guns")  # plain copies of the player's first weapons: his own have textures, too heavy for a crowd
OUT = os.path.join(ROOT, "public/3D/enemies")

# ---------------------------------------------------------------- tuning: edit these
# body: letter of the soldier in the pack (A sand, S green, same mesh; R gas mask and chest plate). neon: visor and gun.
# paint: the uniform in this colour (linear, its average) instead of the camouflage, whose pattern stays faintly visible
SOLDIERS = {
    "trooper": dict(body="A", gun="smg", neon=(0.35, 0.65, 1.0), paint=(0.034, 0.041, 0.052)),
    "riot": dict(body="R", gun="shotgun", neon=(0.05, 0.45, 1.0), paint=(0.016, 0.026, 0.048)),
    "tactical": dict(body="S", gun="rifle", neon=(0.55, 0.12, 1.0)),
    "soldier": dict(body="R", gun="lmg", neon=(0.75, 0.012, 0.01), paint=(0.017, 0.013, 0.014)),
}
# gun space (origin at the handle, +X right, +Y barrel, +Z up), from ARSENAL in art/viewmodel/build_viewmodel.py
HANDGUARD = {"smg": (0, 0.175, 0.045), "rifle": (0, 0.27, 0.045), "lmg": (0, 0.30, 0.043), "shotgun": (0, 0.28, 0.033)}
MUZZLE = {"smg": (0, 0.292, 0.068), "rifle": (0, 0.502, 0.068), "lmg": (0, 0.632, 0.072), "shotgun": (0, 0.485, 0.076)}
TRIS = {"hands": 900, "head": 1500, "body": 4100}  # after decimating, per region (the visor is left alone)
RAYS = 48  # directions tried per face to find out whether anybody can ever see it
MIN_PART = 0.03  # m: loose parts with a smaller diagonal are dropped
FINGER_CURL = (15, 50, 55, 40)  # degrees per joint, knuckle first
THUMB_CURL = (10, 20, 25)
PATTERN = 0.5  # contrast of the camouflage left under the paint, 1 = as it was
GUN_SCALE = 1.15
GUN_FINGERS = Vector((0.85, 0.5, 0))  # gun space: where the left fingers point, palm up (+X right, +Y barrel)
PALM = 0.030  # m from the middle of the hand to what it holds
AIM_FRAME = 50  # of AIM: both feet on the ground
RUN_LOOP = (64, 104)  # of RUN: the one full stride whose ends match best, 2.6 m/s
SOURCE_FPS = 60  # of the Mixamo clips
FPS = 24

# new bone: (old bone, parent, old bone its tail points at)
BONES = {
    "Waist": ("Bone", None, "Bone.003"),
    "Pelvis": ("Bone.001", "Waist", None),
    "LeftUpLeg": ("Bone.007", "Pelvis", "Bone.008"),
    "LeftLeg": ("Bone.008", "LeftUpLeg", "Bone.009"),
    "LeftFoot": ("Bone.009", "LeftLeg", None),
    "RightUpLeg": ("Bone.010", "Pelvis", "Bone.011"),
    "RightLeg": ("Bone.011", "RightUpLeg", "Bone.012"),
    "RightFoot": ("Bone.012", "RightLeg", None),
    "Spine": ("Bone.002", "Waist", "Bone.003"),
    "Chest": ("Bone.003", "Spine", "Bone.004"),
    "Neck": ("Bone.004", "Chest", "Bone.005"),
    "Head": ("Bone.005", "Neck", None),
    "LeftShoulder": ("Bone.006", "Chest", "Bone.013"),
    "LeftArm": ("Bone.013", "LeftShoulder", "Bone.014"),
    "LeftForeArm": ("Bone.014", "LeftArm", "Bone.015"),
    "LeftHand": ("Bone.015", "LeftForeArm", "Bone.024"),
    "RightShoulder": ("Bone.035", "Chest", "Bone.036"),
    "RightArm": ("Bone.036", "RightShoulder", "Bone.037"),
    "RightForeArm": ("Bone.037", "RightArm", "Bone.038"),
    "RightHand": ("Bone.038", "RightForeArm", "Bone.047"),
}
FINGERS = {
    "LeftHand": (["Bone.016", "Bone.017", "Bone.018"], [[f"Bone.{a + 4 * k:03d}" for k in range(4)] for a in (19, 20, 21, 22)]),
    "RightHand": (["Bone.039", "Bone.040", "Bone.041"], [[f"Bone.{a + 4 * k:03d}" for k in range(4)] for a in (42, 43, 44, 45)]),
}
# new bone -> donor bone it copies the rotation of
DONOR = {
    "Pelvis": "Hips", "Spine": "Spine1", "Chest": "Spine2", "Neck": "Neck", "Head": "Head",
    **{s + b: s + b for s in ("Left", "Right") for b in ("UpLeg", "Leg", "Foot", "Shoulder", "Arm", "ForeArm", "Hand")},
}
DONOR_TIP = {"UpLeg": "Leg", "Leg": "Foot", "Shoulder": "Arm", "Arm": "ForeArm", "ForeArm": "Hand", "Hand": "HandMiddle1"}
LOWER_BODY = {"Pelvis", "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot"}


def short(name):
    """'Bone.007_S_xxx' -> 'Bone.007', 'mixamorig:LeftArm_17' -> 'LeftArm'."""
    return name.replace("mixamorig:", "").split("_")[0]


def load(path):
    before = set(bpy.data.objects)
    if path.endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=path)
        bpy.context.scene.render.fps = FPS  # the importer sets the file's own
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def drop(objs):
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)


# ---------------------------------------------------------------- mesh
def read_soldier(letter):
    """One soldier of the pack as a bmesh in world space with its feet around the origin, its joints and its base colour image."""
    objs = load(PACK)
    bpy.context.view_layer.update()
    arm = next(o for o in objs if o.type == "ARMATURE" and o.name.startswith(letter))
    joints = {short(b.name): arm.matrix_world @ b.head_local for b in arm.data.bones}
    move = Vector((-joints["Bone.001"].x, -joints["Bone.001"].y, 0))
    joints = {k: v + move for k, v in joints.items()}
    bm = bmesh.new()
    meshes = [o for o in objs if o.type == "MESH" and o.parent == arm]
    image = None
    names = []
    for o in meshes:
        tex = [n for n in (o.data.materials[0].node_tree.nodes) if n.type == "TEX_IMAGE" and any(l.to_socket.name == "Base Color" for l in n.outputs["Color"].links)]
        visor = not tex
        if tex:
            image = tex[0].image
        names = [short(g.name) for g in o.vertex_groups] if not names else names
        assert names == [short(g.name) for g in o.vertex_groups]
        me = o.data.copy()
        me.transform(Matrix.Translation(move) @ o.matrix_world)
        while len(me.uv_layers) > 1:
            me.uv_layers.remove(me.uv_layers[-1])
        me.uv_layers[0].name = "UVMap"
        start = len(bm.faces)
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        for f in bm.faces[start:]:
            f.material_index = 1 if visor else 0
    image = image.copy()
    image.pack()
    drop(objs)
    return bm, names, joints, image


def repaint(image, colour):
    """Turns the camouflage into shades of one colour; folds, seams and dirt stay."""
    px = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(px)
    rgb = px.reshape(-1, 4)[:, :3]
    linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    light = np.maximum(linear @ np.array((0.2126, 0.7152, 0.0722), dtype=np.float32), 1e-4)
    cloth = light > 0.01  # not the empty black between the pieces, nor the belts, which are black already
    light **= PATTERN
    out = np.clip((light / light[cloth].mean())[:, None] * np.array(colour, dtype=np.float32), 0, 1)
    px.reshape(-1, 4)[:, :3] = np.where(out <= 0.0031308, out * 12.92, 1.055 * out ** (1 / 2.4) - 0.055)
    image.pixels.foreach_set(px)
    image.update()
    image.pack()


def loose_parts(bm):
    seen, parts = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        seen.add(v)
        stack, part = [v], []
        while stack:
            x = stack.pop()
            part.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y not in seen:
                    seen.add(y)
                    stack.append(y)
        parts.append(part)
    return parts


def drop_tiny(bm):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    kill = []
    for part in loose_parts(bm):
        size = [max(p.co[i] for p in part) - min(p.co[i] for p in part) for i in range(3)]
        if math.hypot(*size) < MIN_PART and all(f.material_index == 0 for p in part for f in p.link_faces):
            kill += part
    bmesh.ops.delete(bm, geom=kill, context="VERTS")


def drop_hidden(bm):
    """Deletes the faces nobody can see: linings, and the body under the vest. A face stays if a ray from it,
    on its front side, gets away without hitting anything."""
    bm.faces.ensure_lookup_table()
    tree = BVHTree.FromBMesh(bm)
    golden = math.pi * (3 - math.sqrt(5))
    dirs = []
    for i in range(RAYS * 2):
        z = 1 - (i + 0.5) / RAYS
        r = math.sqrt(1 - z * z)
        dirs.append(Vector((r * math.cos(i * golden), r * math.sin(i * golden), z)))
    kill = []
    for f in bm.faces:
        if f.material_index:
            continue
        # a point near each corner too: a big face can be half covered
        c = f.calc_center_median()
        points = [c] + [c.lerp(v.co, 0.8) for v in f.verts]
        start = [p + f.normal * 0.0015 for p in points]
        if not any(d.dot(f.normal) > 0.1 and tree.ray_cast(p, d, 3)[0] is None for p in start for d in dirs):
            kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    return len(kill)


def mark_regions(bm, names):
    """Labels every face visor, hands, head or body, by the bone that moves most of its loose part."""
    layer = bm.faces.layers.int.new("region")
    dl = bm.verts.layers.deform.active
    hands = {names.index(b) for h, (t, f) in FINGERS.items() for b in [BONES[h][0], *t, *sum(f, [])]}
    head = {names.index("Bone.004"), names.index("Bone.005")}
    for part in loose_parts(bm):
        w = {}
        for v in part:
            for g, k in v[dl].items():
                w[g] = w.get(g, 0) + k
        top = max(w, key=w.get)
        region = 1 if top in hands else 2 if top in head else 3
        for v in part:
            for f in v.link_faces:
                f[layer] = 0 if f.material_index else region


def decimate(me, groups):
    """Decimates each region on its own, so that hands and head keep more detail, and joins them again."""
    out = []
    for i, region in enumerate(("visor", "hands", "head", "body")):
        bm = bmesh.new()
        bm.from_mesh(me)
        layer = bm.faces.layers.int["region"]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layer] != i], context="FACES")
        part = me.copy()
        bm.to_mesh(part)
        bm.free()
        o = bpy.data.objects.new("Soldier_" + region, part)
        bpy.context.scene.collection.objects.link(o)
        for n in groups:
            o.vertex_groups.new(name=n)
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        before = len(part.polygons)
        if region in TRIS and before > TRIS[region]:
            mod = o.modifiers.new("Decimate", "DECIMATE")
            mod.ratio = TRIS[region] / before
            bpy.ops.object.modifier_apply(modifier="Decimate")
        print(f"{region}: {before} -> {len(o.data.polygons)} tris")
        out.append(o)
    for o in out:
        o.select_set(True)
    bpy.context.view_layer.objects.active = out[0]
    bpy.ops.object.join()
    out[0].data.attributes.remove(out[0].data.attributes["region"])
    return out[0]


def curl_fingers(bm, names, joints):
    """Bends the fingers into a grip and hands their weights to the hand."""
    dl = bm.verts.layers.deform.active
    index = {n: i for i, n in enumerate(names)}
    turn = {}  # old bone -> matrix that moves its vertices
    palms = {}
    for hand, (thumb, fingers) in FINGERS.items():
        wrist = joints[BONES[hand][0]]
        ahead = (joints[fingers[1][1]] - wrist).normalized()
        across = (joints[fingers[3][1]] - joints[fingers[0][1]]).normalized()
        normal = ahead.cross(across).normalized()
        if normal.z > 0:  # at rest the palms face down
            normal = -normal
        palms[hand] = (wrist.lerp(joints[fingers[1][1]], 0.75) + normal * PALM, ahead, normal)
        for chain, angles, axis in [(f, FINGER_CURL, ahead.cross(normal)) for f in fingers] + [(thumb, THUMB_CURL, ahead.cross(normal))]:
            m = Matrix.Identity(4)
            for bone, a in zip(chain, angles):
                p = m @ joints[bone]
                m = Matrix.Translation(p) @ Matrix.Rotation(math.radians(a), 4, axis) @ Matrix.Translation(-p) @ m
                turn[index[bone]] = (m.copy(), index[BONES[hand][0]])
    for v in bm.verts:
        w = v[dl]
        if not any(g in turn for g in w.keys()):
            continue
        co = Vector()
        total = sum(w.values())
        for g, k in w.items():
            co += (turn[g][0] @ v.co if g in turn else v.co) * (k / total)
        v.co = co
        for g in [g for g in w.keys() if g in turn]:
            w[turn[g][1]] = w.get(turn[g][1], 0) + w[g]
            del w[g]
    return palms


# ---------------------------------------------------------------- skeleton
def build_armature(joints):
    arm = bpy.data.objects.new("Soldier", bpy.data.armatures.new("Soldier"))
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (old, parent, tip) in BONES.items():
        b = arm.data.edit_bones.new(name)
        b.head = joints["Bone.001"] if name == "Waist" else joints[old]
        if tip:
            b.tail = joints[tip]
        elif "Foot" in name:
            b.tail = b.head + Vector((0, -0.18, -0.06))
        elif name == "Head":
            b.tail = b.head + Vector((0, 0, 0.2))
        else:
            b.tail = b.head + Vector((0, 0, -0.15))
        if parent:
            b.parent = arm.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


# ---------------------------------------------------------------- motion
def frame_of(up, left):
    up = up.normalized()
    back = up.cross(left).normalized()
    return Matrix((back.cross(up), back, up)).transposed()


class Donor:
    """World rotations of the donor's bones, as the turn from its upright rest pose."""

    def __init__(self, path):
        self.objs = load(path)
        self.arm = next(o for o in self.objs if o.type == "ARMATURE")
        bpy.context.view_layer.update()
        self.pose = {short(p.name): p for p in self.arm.pose.bones}
        W = self.arm.matrix_world
        rest = {k: W @ p.bone.matrix_local for k, p in self.pose.items()}
        head = {k: m.translation for k, m in rest.items()}
        upright = frame_of(head["Head"] - head["Hips"], head["LeftArm"] - head["RightArm"]).inverted()
        self.rest_rot = {k: upright @ m.to_3x3().normalized() for k, m in rest.items()}
        self.rest_head = {k: upright @ v for k, v in head.items()}
        leg = lambda h: (h["LeftUpLeg"] - h["LeftLeg"]).length + (h["LeftLeg"] - h["LeftFoot"]).length
        self.leg = leg(self.sample(1)[2])

    def sample(self, frame):
        """(turn from rest per bone, middle of the hip joints, world joints)"""
        bpy.context.scene.frame_set(int(frame), subframe=frame % 1)
        W = self.arm.matrix_world
        m = {k: W @ p.matrix for k, p in self.pose.items()}
        heads = {k: v.translation.copy() for k, v in m.items()}
        turn = {k: v.to_3x3().normalized() @ self.rest_rot[k].inverted() for k, v in m.items()}
        return turn, (heads["LeftUpLeg"] + heads["RightUpLeg"]) / 2, heads

    def direction(self, bone):
        tip = DONOR_TIP.get(bone.replace("Left", "").replace("Right", ""))
        side = "Left" if bone.startswith("Left") else "Right"
        return (self.rest_head[side + tip] - self.rest_head[bone]).normalized() if tip else None


class Rig:
    def __init__(self, arm, palms, gun):
        self.arm, self.palms = arm, palms
        self.guard = Vector(HANDGUARD[gun])
        self.rest = {b.name: b.matrix_local.copy() for b in arm.data.bones}
        self.head = {k: m.translation.copy() for k, m in self.rest.items()}
        self.hips = (self.head["LeftUpLeg"] + self.head["RightUpLeg"]) / 2
        self.gun = None

    def learn(self, donor):
        """How to copy this donor: its size against ours, and the turn from our rest pose (A) to its own (T)."""
        leg = (self.head["LeftUpLeg"] - self.head["LeftLeg"]).length + (self.head["LeftLeg"] - self.head["LeftFoot"]).length
        donor.scale = leg / donor.leg
        donor.align = {}
        for name, src in DONOR.items():
            d = donor.direction(src) if not name.endswith("Foot") else None
            ours = self.palms[name][1] if name in self.palms else (self.arm.data.bones[name].tail_local - self.head[name]).normalized()
            donor.align[name] = ours.rotation_difference(d).to_matrix() if d else Matrix.Identity(3)
        return donor

    def turns(self, donor, frame):
        t, hips, _ = donor.sample(frame)
        return {n: t[s] @ donor.align[n] for n, s in DONOR.items()}, hips * donor.scale

    def solve(self, turn, hips):
        """Joint positions from the turn of every bone (the bone lengths are ours)."""
        turn = {**turn, "Waist": Matrix.Identity(3)}
        pos = {"Waist": hips - turn["Pelvis"] @ (self.hips - self.head["Waist"])}
        for name, (_, parent, _) in BONES.items():
            if parent:
                pos[name] = pos[parent] + turn[parent] @ (self.head[name] - self.head[parent])
        return turn, pos

    def hold(self, turn, pos):
        """Where the gun sits, fixed to the right hand, from a frame where it must point straight ahead."""
        palm, _, _ = self.palms["RightHand"]
        aim = Matrix.Rotation(math.pi, 3, "Z")  # gun space: barrel +Y. World: front -Y
        R = turn["RightHand"].inverted() @ aim
        self.gun = Matrix.Translation(palm) @ R.to_4x4() @ Matrix.Scale(GUN_SCALE, 4)  # in our rest pose
        # the left hand lies under the handguard, palm up
        _, ahead, normal = self.palms["LeftHand"]
        self.left = frame_of(Vector((0, 0, 1)), GUN_FINGERS.normalized()) @ frame_of(normal, ahead).inverted()

    def gun_at(self, turn, pos):
        h = self.head["RightHand"]
        return Matrix.Translation(pos["RightHand"]) @ turn["RightHand"].to_4x4() @ Matrix.Translation(-h) @ self.gun

    def left_on_gun(self, turn, pos):
        """Two-bone IK: the left palm goes to the handguard, the elbow stays on the side it was."""
        G = self.gun_at(turn, pos)
        hand = G.to_3x3().normalized() @ self.left
        palm = self.palms["LeftHand"][0]
        goal = G @ self.guard - hand @ (palm - self.head["LeftHand"])
        a, b = pos["LeftArm"], pos["LeftForeArm"]
        l1 = (self.head["LeftForeArm"] - self.head["LeftArm"]).length
        l2 = (self.head["LeftHand"] - self.head["LeftForeArm"]).length
        to = goal - a
        d = min(to.length, (l1 + l2) * 0.995)
        self.short = max(self.short, to.length - d)
        n = to.normalized()
        side = (b - a) - n * (b - a).dot(n)
        side.normalize()
        x = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
        elbow = a + n * x + side * math.sqrt(max(0, l1 * l1 - x * x))
        end = a + n * d
        for bone, p, q, child in (("LeftArm", a, elbow, "LeftForeArm"), ("LeftForeArm", elbow, end, "LeftHand")):
            now = turn[bone] @ (self.head[child] - self.head[bone])
            turn[bone] = now.rotation_difference(q - p).to_matrix() @ turn[bone]
        turn["LeftHand"] = hand
        pos["LeftForeArm"], pos["LeftHand"] = elbow, end

    def write(self, name, frames):
        """frames: list of (turn, pos), one per frame."""
        act = bpy.data.actions.new(name)
        ad = self.arm.animation_data or self.arm.animation_data_create()
        ad.action = act
        last = {}
        for f, (turn, pos) in enumerate(frames, 1):
            full = {n: Matrix.Translation(pos[n]) @ (turn[n] @ self.rest[n].to_3x3()).to_4x4() for n in BONES}
            for n, (_, parent, _) in BONES.items():
                rest = self.rest[parent].inverted() @ self.rest[n] if parent else self.rest[n]
                base = (full[parent] @ rest if parent else rest).inverted() @ full[n]
                pb = self.arm.pose.bones[n]
                pb.rotation_mode = "QUATERNION"
                q = base.to_quaternion()
                if n in last and last[n].dot(q) < 0:
                    q = -q
                last[n] = q
                pb.rotation_quaternion = q
                pb.keyframe_insert("rotation_quaternion", frame=f, group=n)
                if not parent:
                    pb.location = base.translation
                    pb.keyframe_insert("location", frame=f, group=n)
        ad.action = None
        track = ad.nla_tracks.new()
        track.name = name
        track.strips.new(name, 1, act)
        track.mute = True


def run_loop(rig, donor):
    """One stride of the run on the spot. What its last frame differs from the first is spread over the whole stride."""
    f0, f1 = RUN_LOOP
    n = round((f1 - f0) / SOURCE_FPS * FPS)
    raw = [rig.turns(donor, f0 + (f1 - f0) * i / n) for i in range(n + 1)]
    (first, h0), (last, h1) = raw[0], raw[-1]
    fix = {b: (first[b] @ last[b].inverted()).to_quaternion() for b in first}
    out = []
    for i, (turn, hips) in enumerate(raw):
        k = i / n
        turn = {b: Matrix.Identity(3).to_quaternion().slerp(fix[b], k).to_matrix() @ t for b, t in turn.items()}
        out.append((turn, hips - h0.lerp(h1, k) + Vector((0, 0, h0.z))))
    print(f"run: {(h0 - h1).y / (n / FPS):.2f} m/s")
    return out


def make_clips(rig, aiming, running):
    aim, aim_hips = rig.turns(aiming, AIM_FRAME)
    aim_hips = Vector((0, 0, aim_hips.z))  # this clip walks forward: stand him on the origin
    rig.hold(*rig.solve(aim, aim_hips))
    stride = run_loop(rig, running)

    def breathe(i, count):
        s = math.sin(2 * math.pi * i / (count - 1))
        r = Matrix.Rotation(math.radians(0.9 * s), 3, "X")
        return {b: t if b in LOWER_BODY else r @ t for b, t in aim.items()}, aim_hips + Vector((0, 0, 0.004 * s))

    count = 2 * FPS + 1
    poses = {
        "Walk": stride,
        "Fire Walk": [({b: (t if b in LOWER_BODY else aim)[b] for b in t}, hips) for t, hips in stride],
        "Fire Idle": [breathe(i, count) for i in range(count)],
    }
    clips = {}
    for name, frames in poses.items():
        rig.short = 0
        clips[name] = [rig.solve(turn, hips) for turn, hips in frames]
        for turn, pos in clips[name]:
            rig.left_on_gun(turn, pos)
        print(f"{name}: {len(frames)} frames, left hand misses the handguard by at most {rig.short:.3f} m")
    return clips


def ground(rig, frames, sole):
    """Shifts a whole clip so that its lowest sole touches the ground."""
    low = min((pos[f] + turn[f] @ (p - rig.head[f])).z for turn, pos in frames for f, pts in sole.items() for p in pts)
    for _, pos in frames:
        for p in pos.values():
            p.z -= low


# ---------------------------------------------------------------- result
def material(name, image=None, color=(0.05, 0.05, 0.06), glow=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Metallic"].default_value = 0
    p.inputs["Roughness"].default_value = 0.8
    p.inputs["Base Color"].default_value = (*color, 1)
    if image:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = image
        m.node_tree.links.new(t.outputs["Color"], p.inputs["Base Color"])
    if glow:
        p.inputs["Emission Color"].default_value = (*glow, 1)
        p.inputs["Emission Strength"].default_value = 2
    return m


def build(name, spec):
    print(f"---- {name}")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS

    bm, names, joints, image = read_soldier(spec["body"])
    if "paint" in spec:
        repaint(image, spec["paint"])
    source = len(bm.faces)
    drop_tiny(bm)
    mark_regions(bm, names)
    print("hidden faces dropped:", drop_hidden(bm))
    palms = curl_fingers(bm, names, joints)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material("soldier_body", image))
    me_neon = material("soldier_neon", color=(0.02, 0.02, 0.02), glow=spec["neon"])
    me.materials.append(me_neon)
    body = decimate(me, names)
    finish(name, body, joints, palms, spec["gun"], me_neon)
    print("source tris:", source)


def finish(name, body, joints, palms, gun_name, me_neon, image_format="JPEG"):
    """From a mesh weighted to the bones of the pack to a GLB: skeleton, clips, gun. art/gangs/build_gangs.py uses it too."""
    body.name = body.data.name = name
    arm = build_armature(joints)
    back = {old: new for new, (old, _, _) in BONES.items()}
    for g in list(body.vertex_groups):
        if g.name in back:
            g.name = back[g.name]
        else:
            body.vertex_groups.remove(g)

    rig = Rig(arm, palms, gun_name)
    aiming, running = rig.learn(Donor(AIM)), rig.learn(Donor(RUN))
    clips = make_clips(rig, aiming, running)
    feet = {n: body.vertex_groups[n].index for n in ("LeftFoot", "RightFoot")}
    sole = {n: [v.co.copy() for v in body.data.vertices if v.co.z < 0.03 and any(g.group == i and g.weight > 0.5 for g in v.groups)] for n, i in feet.items()}
    for clip, frames in clips.items():
        ground(rig, frames, sole)
        rig.write(clip, frames)
    turn, pos = clips["Fire Idle"][0]
    muzzle = rig.gun_at(turn, pos) @ Vector(MUZZLE[gun_name])
    drop(aiming.objs + running.objs)
    for a in list(bpy.data.actions):
        if a.name not in clips:
            bpy.data.actions.remove(a)

    # the gun is coloured per vertex: the body needs white in the same attribute, or it would turn black
    guns = [o for o in load(os.path.join(GUNS, gun_name + ".glb")) if o.type == "MESH"]
    bpy.context.view_layer.update()
    colour = guns[0].data.color_attributes[0]
    white = body.data.color_attributes.new(colour.name, colour.data_type, colour.domain)
    for c in white.data:
        c.color = (1, 1, 1, 1)
    for gun in guns:
        gun.data.transform(rig.gun @ gun.matrix_world)
        gun.parent = None
        gun.matrix_world = Matrix.Identity(4)
        gun.vertex_groups.new(name="RightHand").add(range(len(gun.data.vertices)), 1, "REPLACE")
        for i, m in enumerate(gun.data.materials):  # one glow for the visor and the gun, so one draw call
            if "neon" in m.name:
                gun.data.materials[i] = me_neon
    bpy.ops.object.select_all(action="DESELECT")
    for gun in guns:
        gun.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    body.parent = arm
    body.modifiers.new("Armature", "ARMATURE").object = arm
    for o in list(bpy.data.objects):
        if o not in (body, arm):
            bpy.data.objects.remove(o, do_unlink=True)
    body.data.color_attributes.active_color_index = 0
    body.data.validate()
    for p in arm.pose.bones:
        p.matrix_basis = Matrix.Identity(4)
    top = max(v.co.z for v in body.data.vertices)
    print("model height", round(top, 3), "muzzle for a height of 1 m (x left, y up, z front):", [round(x / top, 3) for x in (muzzle.x, muzzle.z, -muzzle.y)])
    print("tris:", len(body.data.polygons), "bones:", len(arm.data.bones), "materials:", [m.name for m in body.data.materials])

    bpy.ops.object.select_all(action="SELECT")
    os.makedirs(OUT, exist_ok=True)
    out = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=out, use_selection=True, export_yup=True, export_animations=True, export_animation_mode="NLA_TRACKS",
        export_image_format=image_format, export_image_quality=85, export_all_influences=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False,
    )
    print("exported:", out, os.path.getsize(out) // 1024, "KB")


if __name__ == "__main__":
    chosen = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    for name in chosen or SOLDIERS:
        build(name, SOLDIERS[name])
