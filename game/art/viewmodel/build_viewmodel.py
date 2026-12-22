"""The modular first-person hands and the weapons they hold. Plan and rules: docs/viewmodel.md.

Run from the game/ folder. NAMES are entries of ARSENAL; none means all.
    blender -b --factory-startup --python art/viewmodel/build_viewmodel.py -- preview NAMES --out DIR
        renders DIR/NAME.png: the game's camera, both sides and the front
    blender -b --factory-startup --python art/viewmodel/build_viewmodel.py -- export NAMES
        writes public/3D/viewmodel/hand.glb, and one GLB and one SVG icon per weapon that has `points`
Run inside an open Blender (no arguments) it builds one scene per weapon, named VM_*, to look at.

One right hand (rigged, rigid weights: each part follows exactly one bone) is used for both sides;
the left one is the same mesh with X mirrored. A weapon only says WHERE each hand goes (a socket)
and WHICH finger pose it uses. Units: metres. Blender axes: +Y is the barrel, +Z up, +X right.

Hand axes (right hand): +Y along the open fingers, +Z the thumb side, -X where the palm faces.
The hand's origin is the centre of the handle it holds, so a socket is the centre of the handle.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

PREFIX = "VM_"

# ---------------------------------------------------------------- tuning: edit these
GRIP = Vector((-0.034, 0.080, 0.0))  # handle centre, measured from the wrist
ELBOW = Vector((0.0, -0.27, 0.0))  # rest elbow, measured from the wrist

MATERIALS = {  # name: (metallic, roughness, emission strength)
    "hand": (0.1, 0.7, 0),
    "gun": (0.45, 0.42, 0),
    "hand_neon": (0.0, 0.5, 1.2),
    "gun_neon": (0.0, 0.5, 2.0),
}
COLORS = {  # name: (linear rgb, material). Parts of one material are one draw call: the colour is per vertex
    "glove": ((0.045, 0.045, 0.065), "hand"),
    "plate": ((0.17, 0.18, 0.23), "hand"),
    "sleeve": ((0.050, 0.034, 0.085), "hand"),
    "neon": ((0.0, 0.8, 1.0), "hand_neon"),
    "gun": ((0.05, 0.055, 0.07), "gun"),
    "gun_light": ((0.17, 0.18, 0.22), "gun"),
    "gun_neon": ((1.0, 0.08, 0.35), "gun_neon"),
}

# name: (knuckle position from the wrist, segment lengths, thickness)
FINGERS = {
    "index": ((0.000, 0.094, 0.030), (0.044, 0.027, 0.022), 0.0205),
    "middle": ((0.002, 0.098, 0.009), (0.047, 0.030, 0.023), 0.0210),
    "ring": ((0.001, 0.094, -0.012), (0.044, 0.028, 0.022), 0.0200),
    "pinky": ((-0.002, 0.086, -0.032), (0.035, 0.022, 0.020), 0.0180),
}
THUMB = ((-0.012, 0.030, 0.030), (0.042, 0.034, 0.027), 0.0225)
THUMB_DIR = Vector((-0.45, 0.70, 0.55)).normalized()
THUMB_AXIS = Vector((0.25, -0.45, 0.86)).normalized()

# Finger poses, degrees of curl per joint. The same table works for both hands.
# "thumb" is (curl x3); "thumb_side" lifts (+) or lowers (-) the whole thumb.
POSES = {
    "open": dict(index=(8, 10, 6), middle=(8, 10, 6), ring=(10, 12, 8), pinky=(14, 14, 8), thumb=(0, 0, 0), thumb_side=0),
    # holds a handle, index on the trigger
    "grip": dict(index=(28, 62, 30), middle=(62, 82, 52), ring=(64, 82, 52), pinky=(66, 82, 52), thumb=(4, 14, 10), thumb_side=-24),
    # wraps over the other hand (two-handed pistol)
    "support": dict(index=(48, 58, 30), middle=(48, 58, 30), ring=(48, 58, 30), pinky=(50, 58, 30), thumb=(2, 8, 6), thumb_side=-34),
    # holds a fat handguard, a pump or a tube from below
    "cradle": dict(index=(34, 52, 34), middle=(34, 54, 36), ring=(36, 54, 36), pinky=(40, 54, 36), thumb=(-22, 14, 12), thumb_side=0),
}


# ---------------------------------------------------------------- helpers
def material(name, rgb):
    """Plain materials read their colour from the mesh; the neon ones have their own."""
    m = bpy.data.materials.get(PREFIX + name)
    if m:
        return m
    metallic, rough, glow = MATERIALS[name]
    m = bpy.data.materials.new(PREFIX + name)
    m.use_nodes = True
    m.use_backface_culling = True  # exported as single-sided
    nodes = m.node_tree.nodes
    b = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Base Color"].default_value = (*rgb, 1)
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = glow
        m.diffuse_color = (*rgb, 1)
    else:
        color = nodes.new("ShaderNodeVertexColor")
        color.layer_name = "Color"
        m.node_tree.links.new(color.outputs["Color"], b.inputs["Base Color"])
    return m


def frame(a, b, up):
    """Rotation whose Y goes from a to b, with Z as near to `up` as possible."""
    y = (b - a).normalized()
    x = y.cross(up).normalized()
    return Matrix((x, y, x.cross(y))).transposed()


class Builder:
    """Collects tapered prisms into one mesh. Every prism belongs to one bone and one colour."""

    def __init__(self):
        self.verts, self.faces, self.face_colors, self.groups = [], [], [], {}
        self.bars = []  # the corners of each bar, for the icon

    def loft(self, bone, color, a, b, size_a, size_b, up=Vector((0, 0, 1)), bevel=0.3, rings=None):
        """Eight-sided bar from a to b. size = (width across, height along `up`)."""
        a, b = Vector(a), Vector(b)
        r = frame(a, b, Vector(up))
        start = len(self.verts)
        rings = rings or [(0, 1), (1, 1)]
        for t, k in rings:
            c = a.lerp(b, t)
            w = (size_a[0] + (size_b[0] - size_a[0]) * t) * k / 2
            h = (size_a[1] + (size_b[1] - size_a[1]) * t) * k / 2
            e = min(w, h) * 2 * bevel
            for x, z in ((w, h - e), (w - e, h), (e - w, h), (-w, h - e), (-w, e - h), (e - w, -h), (w - e, -h), (w, e - h)):
                self.verts.append(c + r @ Vector((x, 0, z)))
        n = len(rings)
        faces = [tuple(start + i for i in range(8)), tuple(start + (n - 1) * 8 + i for i in reversed(range(8)))]
        for j in range(n - 1):
            p = start + j * 8
            faces += [(p + i, p + 8 + i, p + 8 + (i + 1) % 8, p + (i + 1) % 8) for i in range(8)]
        self.faces += faces
        self.face_colors += [color] * len(faces)
        self.bars.append(self.verts[start:])
        self.groups.setdefault(bone, []).extend(range(start, len(self.verts)))

    def object(self, name, collection):
        me = bpy.data.meshes.new(PREFIX + name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        slots = list(dict.fromkeys(COLORS[c][1] for c in self.face_colors))
        for slot in slots:
            me.materials.append(material(slot, next(COLORS[c][0] for c in self.face_colors if COLORS[c][1] == slot)))
        layer = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        for poly, c in zip(me.polygons, self.face_colors):
            rgb, slot = COLORS[c]
            poly.material_index = slots.index(slot)
            for i in poly.loop_indices:
                layer.data[i].color = (*rgb, 1) if slot in ("hand", "gun") else (1, 1, 1, 1)  # neon: the material has it
        ob = bpy.data.objects.new(PREFIX + name, me)
        collection.objects.link(ob)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        for bone, idx in self.groups.items():
            if bone:
                ob.vertex_groups.new(name=bone).add(idx, 1.0, "REPLACE")
        return ob


CAP = [(0, 0.82), (0.14, 1), (0.86, 1), (1, 0.78)]  # rounded ends: gaps stay hidden when a joint bends


# ---------------------------------------------------------------- the hand
def finger_joints(base, lengths, direction):
    pts = [Vector(base)]
    for length in lengths:
        pts.append(pts[-1] + direction * length)
    return pts


def build_hand(collection):
    b = Builder()
    o = lambda x, y, z: Vector((x, y, z)) - GRIP  # wrist space -> hand space
    bones = {"hand": (o(0, 0, 0), o(0, 0.09, 0), None)}
    bones["forearm"] = (o(0, 0, 0), ELBOW - GRIP, "hand")

    # palm: heel, body, and the plate on its back
    b.loft("hand", "glove", o(0, -0.012, 0), o(-0.001, 0.099, 0), (0.034, 0.062), (0.027, 0.086), rings=[(0, 0.8), (0.12, 1), (0.9, 1), (1, 0.85)])
    b.loft("hand", "glove", o(-0.010, 0.012, 0.018), o(-0.012, 0.060, 0.030), (0.030, 0.034), (0.024, 0.026), rings=CAP)  # thumb muscle
    b.loft("hand", "plate", o(0.016, 0.018, 0), o(0.0145, 0.082, 0), (0.008, 0.046), (0.008, 0.066), bevel=0.4)
    b.loft("hand", "neon", o(0.0205, 0.030, 0), o(0.0190, 0.070, 0), (0.002, 0.005), (0.002, 0.005), bevel=0.2)

    for name, (base, lengths, thick) in FINGERS.items():
        pts = [p - GRIP for p in finger_joints(base, lengths, Vector((0, 1, 0)))]
        b.loft("hand", "plate", pts[0] + Vector((0.010, -0.010, 0)), pts[0] + Vector((0.010, 0.008, 0)), (0.010, thick * 0.85), (0.008, thick * 0.75), bevel=0.4)  # knuckle
        for i in range(3):
            bone = f"{name}_{i + 1}"
            bones[bone] = (pts[i], pts[i + 1], f"{name}_{i}" if i else "hand")
            t = thick * (1 - 0.07 * i)
            over = Vector((0, t * 0.32, 0))
            b.loft(bone, "glove", pts[i] - over, pts[i + 1] + (over if i < 2 else Vector()), (t, t), (t * 0.94, t * 0.94), rings=CAP)
            if i < 2:
                d = pts[i + 1] - pts[i]
                off = Vector((t * 0.47, 0, 0))
                b.loft(bone, "plate", pts[i] + d * 0.24 + off, pts[i] + d * 0.86 + off, (0.005, t * 0.74), (0.005, t * 0.66), bevel=0.4)

    base, lengths, thick = THUMB
    pts = [p - GRIP for p in finger_joints(base, lengths, THUMB_DIR)]
    for i in range(3):
        bone = f"thumb_{i + 1}"
        bones[bone] = (pts[i], pts[i + 1], f"thumb_{i}" if i else "hand")
        t = thick * (1 - 0.07 * i)
        over = THUMB_DIR * t * 0.32
        b.loft(bone, "glove", pts[i] - over, pts[i + 1] + (over if i < 2 else Vector()), (t, t), (t * 0.92, t * 0.92), up=THUMB_AXIS, rings=CAP)

    # forearm: cuff, sleeve and a small wrist screen
    e = lambda t: (o(0, 0, 0)).lerp(ELBOW - GRIP, t)
    b.loft("forearm", "glove", e(-0.05), e(0.16), (0.046, 0.058), (0.056, 0.066), rings=CAP)
    b.loft("forearm", "plate", e(0.10), e(0.17), (0.062, 0.072), (0.066, 0.076), bevel=0.35)
    b.loft("forearm", "neon", e(0.17), e(0.183), (0.0635, 0.0735), (0.0635, 0.0735), bevel=0.35)
    b.loft("forearm", "sleeve", e(0.18), e(1.7), (0.066, 0.076), (0.110, 0.116), bevel=0.32)
    b.loft("forearm", "plate", e(0.27) + Vector((0.036, 0, 0)), e(0.62) + Vector((0.045, 0, 0)), (0.012, 0.050), (0.012, 0.056), bevel=0.4)

    arm = bpy.data.armatures.new(PREFIX + "hand")
    rig = bpy.data.objects.new(PREFIX + "hand_rig", arm)
    collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (head, tail, parent) in bones.items():
        eb = arm.edit_bones.new(name)
        eb.head, eb.tail = head, tail
        if parent:
            eb.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")

    mesh = b.object("hand_mesh", collection)
    bind(mesh, rig)
    return rig, mesh


def bind(mesh, rig):
    mesh.parent = rig
    mesh.modifiers.new("Armature", "ARMATURE").object = rig


def turn(rig, bone, axis, degrees):
    """Rotates a bone about an axis given in hand space (carried along by its parents)."""
    rest = rig.data.bones[bone].matrix_local.to_quaternion()
    q = rest.inverted() @ Quaternion(axis, math.radians(degrees)) @ rest
    pb = rig.pose.bones[bone]
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = q


def set_pose(rig, pose):
    P = POSES[pose]
    for name in FINGERS:
        for i, deg in enumerate(P[name]):
            turn(rig, f"{name}_{i + 1}", (0, 0, 1), deg)
    side = Quaternion(Vector((1, 0, 0)), math.radians(P["thumb_side"]))
    for i, deg in enumerate(P["thumb"]):
        q = Quaternion(THUMB_AXIS, math.radians(deg))
        if i == 0:
            q = side @ q
        axis, angle = q.to_axis_angle()
        turn(rig, f"thumb_{i + 1}", axis, math.degrees(angle))


def aim_forearm(rig, elbow_world):
    """The forearm points at a fixed elbow place: this is all the arm 'IK' the game needs."""
    local = rig.matrix_world.inverted() @ Vector(elbow_world)
    wrist = -GRIP
    q = (ELBOW - Vector()).rotation_difference(local - wrist)
    axis, angle = q.to_axis_angle()
    turn(rig, "forearm", axis, math.degrees(angle))


def place_hand(source, collection, weapon, socket, side, elbow):
    """socket = (position, rotation in degrees xyz, pose name), in weapon space."""
    rig0, mesh0 = source
    rig = bpy.data.objects.new(f"{rig0.name}_{side}", rig0.data)
    mesh = bpy.data.objects.new(f"{mesh0.name}_{side}", mesh0.data)
    collection.objects.link(rig)
    collection.objects.link(mesh)
    bind(mesh, rig)  # the vertex groups live on the shared mesh: nothing to copy
    pos, rot, pose = socket
    empty = bpy.data.objects.new(f"{weapon.name}_socket_{side}", None)
    empty.empty_display_type, empty.empty_display_size = "ARROWS", 0.03
    empty["pose"] = pose
    collection.objects.link(empty)
    empty.parent = weapon
    empty.location = pos
    empty.rotation_euler = [math.radians(a) for a in rot]
    rig.parent = empty
    rig.scale = (-1 if side == "L" else 1, 1, 1)
    bpy.context.view_layer.update()  # creates rig.pose
    set_pose(rig, pose)
    bpy.context.view_layer.update()
    aim_forearm(rig, elbow)
    return rig


# ---------------------------------------------------------------- weapons
def bar(b, color, a, c, size, size2=None, **kw):
    b.loft(None, color, a, c, size, size2 or size, **{"bevel": 0.2, **kw})


class Parts(dict):
    """p["body"] is the weapon; any other name is a separate moving piece (slide, pump, bolt...)."""

    def __missing__(self, name):
        self[name] = Builder()
        return self[name]


def handle(b, y=0.0, h=0.05):  # a pistol grip centred at (0, y, 0), leaning like a real one
    bar(b, "gun", (0, y - 0.010, -h), (0, y + 0.006, 0.040), (0.028, 0.042), (0.028, 0.044), up=(0, 1, 0), bevel=0.28)


def trigger(b, y=0.045):
    bar(b, "gun", (0, y - 0.018, 0.016), (0, y + 0.030, 0.016), (0.010, 0.004))
    bar(b, "gun", (0, y + 0.030, 0.014), (0, y + 0.030, 0.042), (0.010, 0.004), up=(0, 1, 0))
    bar(b, "gun_light", (0, y + 0.002, 0.020), (0, y - 0.002, 0.042), (0.006, 0.005), up=(0, 1, 0))


def pistol(p):
    b, slide = p["body"], p["slide"]  # the game kicks "slide" back on each shot
    handle(b)
    trigger(b)
    bar(b, "gun_light", (0, -0.013, -0.058), (0, -0.011, -0.049), (0.031, 0.052), up=(0, 1, 0), bevel=0.28)  # magazine base
    bar(b, "gun", (0, -0.044, 0.034), (0, -0.018, 0.040), (0.020, 0.010), (0.026, 0.016))  # beavertail
    bar(b, "gun", (0, -0.030, 0.046), (0, 0.135, 0.046), (0.026, 0.018))
    bar(b, "gun_neon", (0, 0.055, 0.0475), (0, 0.125, 0.0475), (0.0275, 0.003))
    bar(b, "gun_light", (0, 0.070, 0.034), (0, 0.128, 0.034), (0.018, 0.010))  # rail
    bar(b, "gun", (0, 0.10, 0.066), (0, 0.152, 0.066), (0.013, 0.013), bevel=0.3)  # barrel

    bar(slide, "gun_light", (0, -0.040, 0.067), (0, 0.145, 0.067), (0.029, 0.028))
    for i in range(4):  # serrations
        bar(slide, "gun", (0, -0.034 + i * 0.008, 0.067), (0, -0.031 + i * 0.008, 0.067), (0.0302, 0.020))
    bar(slide, "gun", (0.006, 0.040, 0.0765), (0.006, 0.072, 0.0765), (0.018, 0.010))  # ejection port
    for x in (-0.0065, 0.0065):  # rear sight: a notch with two dots
        bar(slide, "gun", (x, -0.034, 0.0845), (x, -0.026, 0.0845), (0.007, 0.009))
        bar(slide, "gun_neon", (x, -0.0345, 0.0855), (x, -0.0338, 0.0855), (0.002, 0.002))
    bar(slide, "gun", (0, 0.130, 0.084), (0, 0.139, 0.084), (0.0036, 0.009))
    bar(slide, "gun_neon", (0, 0.1293, 0.0860), (0, 0.1302, 0.0860), (0.0030, 0.0035))


def rifle(p):
    b = p["body"]
    handle(b)
    trigger(b)
    bar(b, "gun_light", (0, -0.07, 0.066), (0, 0.17, 0.066), (0.040, 0.054))  # receiver
    bar(b, "gun", (0, -0.13, 0.072), (0, -0.07, 0.072), (0.022, 0.022), bevel=0.3)  # stock tube
    bar(b, "gun", (0, -0.25, 0.052), (0, -0.13, 0.060), (0.034, 0.100), (0.030, 0.060))  # stock
    bar(b, "gun", (0, 0.17, 0.066), (0, 0.36, 0.066), (0.044, 0.046), (0.038, 0.040))  # handguard
    bar(b, "gun_light", (0, -0.05, 0.0955), (0, 0.35, 0.0905), (0.016, 0.007))  # top rail
    bar(b, "gun", (0, 0.36, 0.068), (0, 0.46, 0.068), (0.015, 0.015), bevel=0.3)  # barrel
    bar(b, "gun_light", (0, 0.45, 0.068), (0, 0.50, 0.068), (0.022, 0.022), bevel=0.3)  # muzzle brake
    bar(b, "gun", (0, 0.125, -0.080), (0, 0.105, 0.045), (0.024, 0.050), (0.024, 0.046), up=(0, 1, 0))  # magazine
    bar(b, "gun_neon", (0, 0.02, 0.080), (0, 0.15, 0.080), (0.0415, 0.004))
    red_dot(b, 0.03, 0.098)


def red_dot(b, y, z):
    """An open sight: the aim point is at z + 0.022."""
    bar(b, "gun", (0, y - 0.025, z + 0.004), (0, y + 0.025, z + 0.004), (0.026, 0.010))
    for x in (-0.0145, 0.0145):
        bar(b, "gun", (x, y + 0.004, z + 0.022), (x, y + 0.016, z + 0.022), (0.003, 0.034))
    bar(b, "gun", (0, y + 0.004, z + 0.039), (0, y + 0.016, z + 0.039), (0.032, 0.003))
    bar(b, "gun_neon", (0, y + 0.009, z + 0.022), (0, y + 0.010, z + 0.022), (0.0016, 0.0016))


def smg(p):
    b = p["body"]
    handle(b)
    trigger(b)
    bar(b, "gun_light", (0, -0.06, 0.066), (0, 0.13, 0.066), (0.038, 0.052))
    bar(b, "gun", (0, 0.13, 0.066), (0, 0.23, 0.066), (0.042, 0.046), (0.038, 0.042))  # shroud
    bar(b, "gun", (0, 0.23, 0.068), (0, 0.29, 0.068), (0.026, 0.026), bevel=0.3)  # fat muzzle
    bar(b, "gun", (0, -0.17, 0.080), (0, -0.06, 0.080), (0.010, 0.010))  # folding stock: two rods and a plate
    bar(b, "gun", (0, -0.17, 0.050), (0, -0.06, 0.055), (0.010, 0.010))
    bar(b, "gun_light", (0, -0.175, 0.052), (0, -0.162, 0.052), (0.026, 0.080))
    bar(b, "gun", (0, 0.095, -0.095), (0, 0.090, 0.045), (0.020, 0.030), (0.020, 0.032), up=(0, 1, 0))  # long magazine
    bar(b, "gun_neon", (0, 0.14, 0.066), (0, 0.22, 0.066), (0.0435, 0.004), (0.0405, 0.004))
    red_dot(b, 0.03, 0.090)


def lmg(p):
    b = p["body"]
    handle(b)
    trigger(b)
    bar(b, "gun_light", (0, -0.09, 0.070), (0, 0.20, 0.070), (0.056, 0.068))
    bar(b, "gun", (0, -0.28, 0.050), (0, -0.09, 0.064), (0.038, 0.105), (0.034, 0.060))
    bar(b, "gun", (0, 0.20, 0.068), (0, 0.40, 0.068), (0.050, 0.052), (0.046, 0.048))
    bar(b, "gun", (0, 0.40, 0.072), (0, 0.60, 0.072), (0.022, 0.022), bevel=0.3)
    bar(b, "gun_light", (0, 0.57, 0.072), (0, 0.63, 0.072), (0.030, 0.030), bevel=0.3)
    bar(b, "gun", (0, 0.075, -0.010), (0, 0.175, -0.010), (0.092, 0.092), bevel=0.3)  # drum
    bar(b, "gun_neon", (0, 0.070, -0.010), (0, 0.075, -0.010), (0.050, 0.050), bevel=0.3)
    for i in range(4):  # heat shield
        bar(b, "gun_light", (0, 0.225 + i * 0.045, 0.068), (0, 0.240 + i * 0.045, 0.068), (0.054, 0.056))
    for x in (-0.030, 0.030):  # folded bipod
        bar(b, "gun", (x, 0.44, 0.050), (x, 0.56, 0.044), (0.009, 0.009))
    bar(b, "gun_neon", (0, -0.05, 0.088), (0, 0.18, 0.088), (0.0575, 0.004))
    red_dot(b, 0.03, 0.102)


def shotgun(p):
    b, pump = p["body"], p["pump"]
    handle(b)
    trigger(b)
    bar(b, "gun_light", (0, -0.05, 0.062), (0, 0.15, 0.062), (0.040, 0.054))  # receiver
    bar(b, "gun", (0, -0.27, 0.040), (0, -0.05, 0.060), (0.034, 0.090), (0.030, 0.046))  # stock
    bar(b, "gun", (0, 0.15, 0.076), (0, 0.48, 0.076), (0.026, 0.026), bevel=0.3)  # barrel
    bar(b, "gun", (0, 0.15, 0.048), (0, 0.43, 0.048), (0.024, 0.024), bevel=0.3)  # magazine tube
    bar(b, "gun_neon", (0, 0.00, 0.070), (0, 0.13, 0.070), (0.0415, 0.004))
    for x in (-0.006, 0.006):  # rear notch
        bar(b, "gun", (x, 0.000, 0.0925), (x, 0.010, 0.0925), (0.006, 0.009))
    bar(b, "gun_neon", (0, 0.465, 0.092), (0, 0.475, 0.092), (0.004, 0.010))  # front bead
    bar(pump, "gun_light", (0, 0.22, 0.050), (0, 0.36, 0.050), (0.044, 0.040), bevel=0.3)
    for i in range(4):
        bar(pump, "gun", (0, 0.235 + i * 0.032, 0.050), (0, 0.247 + i * 0.032, 0.050), (0.0465, 0.0425), bevel=0.3)


def sniper(p):
    b = p["body"]
    handle(b)
    trigger(b)
    bar(b, "gun_light", (0, -0.08, 0.062), (0, 0.20, 0.062), (0.038, 0.050))
    bar(b, "gun", (0, -0.31, 0.046), (0, -0.08, 0.056), (0.036, 0.100), (0.030, 0.050))
    bar(b, "gun_light", (0, -0.25, 0.103), (0, -0.14, 0.093), (0.030, 0.014))  # cheek rest
    bar(b, "gun", (0, 0.20, 0.060), (0, 0.42, 0.062), (0.040, 0.040), (0.032, 0.032))
    bar(b, "gun", (0, 0.42, 0.068), (0, 0.80, 0.068), (0.018, 0.018), (0.015, 0.015), bevel=0.3)
    bar(b, "gun_light", (0, 0.78, 0.068), (0, 0.85, 0.068), (0.030, 0.026))
    bar(b, "gun", (0, 0.110, -0.030), (0, 0.105, 0.045), (0.024, 0.056), up=(0, 1, 0))
    bar(b, "gun_light", (0.020, 0.000, 0.066), (0.055, -0.012, 0.050), (0.008, 0.008), up=(0, 1, 0))  # bolt handle
    for y in (0.01, 0.11):  # scope rings
        bar(b, "gun", (0, y, 0.082), (0, y, 0.105), (0.014, 0.014), up=(0, 1, 0))
    bar(b, "gun", (0, -0.03, 0.118), (0, 0.15, 0.118), (0.028, 0.028), bevel=0.3)  # scope
    bar(b, "gun", (0, -0.07, 0.118), (0, -0.03, 0.118), (0.038, 0.038), (0.030, 0.030), bevel=0.3)
    bar(b, "gun", (0, 0.15, 0.118), (0, 0.21, 0.118), (0.030, 0.030), (0.046, 0.046), bevel=0.3)
    bar(b, "gun_neon", (0, 0.2095, 0.118), (0, 0.2115, 0.118), (0.034, 0.034), bevel=0.3)
    bar(b, "gun_neon", (0, 0.21, 0.066), (0, 0.40, 0.066), (0.0415, 0.004), (0.0335, 0.004))


def revolver(p):
    b = p["body"]
    handle(b)
    trigger(b)
    bar(b, "gun", (0, -0.030, 0.050), (0, 0.030, 0.060), (0.026, 0.036), (0.026, 0.050))  # frame
    bar(b, "gun_light", (0, 0.026, 0.062), (0, 0.074, 0.062), (0.044, 0.044), bevel=0.3)  # cylinder
    bar(b, "gun_neon", (0, 0.048, 0.062), (0, 0.052, 0.062), (0.0455, 0.0455), bevel=0.3)
    bar(b, "gun", (0, -0.020, 0.0855), (0, 0.090, 0.0855), (0.018, 0.010))  # top strap
    bar(b, "gun_light", (0, 0.074, 0.074), (0, 0.225, 0.074), (0.024, 0.028))  # barrel
    bar(b, "gun", (0, 0.080, 0.050), (0, 0.200, 0.052), (0.018, 0.020))  # underlug
    bar(b, "gun", (0, 0.225, 0.074), (0, 0.230, 0.074), (0.016, 0.016), bevel=0.3)
    bar(b, "gun_light", (0, -0.040, 0.082), (0, -0.026, 0.066), (0.008, 0.012))  # hammer
    for x in (-0.006, 0.006):
        bar(b, "gun", (x, -0.018, 0.094), (x, -0.010, 0.094), (0.006, 0.008))
    bar(b, "gun_neon", (0, 0.205, 0.093), (0, 0.220, 0.092), (0.0035, 0.010))


def launcher(p):
    b = p["body"]
    handle(b)
    trigger(b)
    handle(b, y=0.20)
    bar(b, "gun", (0, -0.33, 0.095), (0, 0.40, 0.095), (0.092, 0.092), bevel=0.3)  # tube
    bar(b, "gun_light", (0, 0.40, 0.095), (0, 0.48, 0.095), (0.112, 0.112), bevel=0.3)
    bar(b, "gun_light", (0, -0.40, 0.095), (0, -0.33, 0.095), (0.120, 0.120), (0.096, 0.096), bevel=0.3)  # exhaust
    bar(b, "gun_neon", (0, 0.385, 0.095), (0, 0.400, 0.095), (0.098, 0.098), bevel=0.3)
    bar(b, "gun_light", (0, 0.40, 0.095), (0, 0.50, 0.095), (0.060, 0.060), (0.018, 0.018), bevel=0.3)  # the missile's nose
    bar(b, "gun_light", (0, 0.05, 0.095), (0, 0.13, 0.095), (0.098, 0.098), bevel=0.3)
    red_dot(b, 0.09, 0.143)


def grenade(p):
    b = p["body"]
    handle(b)
    trigger(b)
    bar(b, "gun", (0, -0.24, 0.042), (0, -0.05, 0.060), (0.036, 0.095), (0.030, 0.050))
    bar(b, "gun_light", (0, -0.06, 0.064), (0, 0.05, 0.064), (0.040, 0.054))
    bar(b, "gun", (0, 0.055, 0.050), (0, 0.155, 0.050), (0.108, 0.108), bevel=0.3)  # six-round drum
    bar(b, "gun_neon", (0, 0.100, 0.050), (0, 0.108, 0.050), (0.1095, 0.1095), bevel=0.3)
    bar(b, "gun_light", (0, 0.155, 0.072), (0, 0.36, 0.072), (0.054, 0.054), bevel=0.3)  # fat barrel
    bar(b, "gun", (0, 0.35, 0.072), (0, 0.375, 0.072), (0.062, 0.062), bevel=0.3)
    bar(b, "gun", (0, 0.375, 0.072), (0, 0.378, 0.072), (0.040, 0.040), bevel=0.3)
    bar(b, "gun", (0, 0.18, 0.038), (0, 0.33, 0.038), (0.040, 0.034), bevel=0.3)  # fore grip
    red_dot(b, 0.02, 0.106)


# One entry per weapon.
#   at      where the handle is in camera space, for the preview (the game reads restPos)
#   R, L    sockets: (position, rotation in degrees xyz, finger pose). At least one
#   points  muzzle: tip of the barrel. sight: rear end of the line of sight, at the top of the sights.
#           A weapon without points is a block-out: it can be previewed, not exported
GRIP_SOCKET = ((0, 0, 0), (0, 0, 0), "grip")  # any handle made by handle(b)
R_ELBOW, L_ELBOW = (0.18, -0.38, -0.25), (-0.38, -0.38, -0.25)  # from the weapon; same as HANDS.elbow in config/weapons.ts
UNDER = (0, -90, -55)  # left hand under a handguard
ARSENAL = {
    "pistol": dict(
        build=pistol,
        at=(0.12, 0.36, -0.15),
        R=GRIP_SOCKET,
        L=((-0.014, 0.012, -0.014), (12, 0, -14), "support"),
        points={"muzzle": (0, 0.156, 0.066), "sight": (0, -0.030, 0.0885)},
    ),
    "revolver": dict(
        build=revolver,
        at=(0.12, 0.36, -0.15),
        R=GRIP_SOCKET,
        L=((-0.014, 0.012, -0.014), (12, 0, -14), "support"),
        points={"muzzle": (0, 0.232, 0.074), "sight": (0, -0.014, 0.0975)},
    ),
    "smg": dict(
        build=smg,
        at=(0.12, 0.34, -0.17),
        R=GRIP_SOCKET,
        L=((0, 0.175, 0.060), UNDER, "cradle"),
        points={"muzzle": (0, 0.292, 0.068), "sight": (0, 0.040, 0.112)},
    ),
    "rifle": dict(
        build=rifle,
        at=(0.12, 0.33, -0.18),
        R=GRIP_SOCKET,
        L=((0, 0.27, 0.060), UNDER, "cradle"),
        points={"muzzle": (0, 0.502, 0.068), "sight": (0, 0.040, 0.120)},
    ),
    "lmg": dict(
        build=lmg,
        at=(0.13, 0.33, -0.20),
        R=GRIP_SOCKET,
        L=((0, 0.30, 0.058), UNDER, "cradle"),
        points={"muzzle": (0, 0.632, 0.072), "sight": (0, 0.040, 0.124)},
    ),
    "shotgun": dict(
        build=shotgun,
        at=(0.13, 0.36, -0.18),
        R=GRIP_SOCKET,
        L=((0, 0.28, 0.048), UNDER, "cradle"),
        points={"muzzle": (0, 0.485, 0.076), "sight": (0, 0.000, 0.097)},
    ),
    "sniper": dict(
        build=sniper,
        at=(0.13, 0.33, -0.19),
        R=GRIP_SOCKET,
        L=((0, 0.30, 0.056), UNDER, "cradle"),
        points={"muzzle": (0, 0.852, 0.068), "sight": (0, -0.070, 0.118)},
    ),
    "grenade": dict(
        build=grenade,
        at=(0.13, 0.33, -0.19),
        R=GRIP_SOCKET,
        L=((0, 0.255, 0.046), UNDER, "cradle"),
        points={"muzzle": (0, 0.380, 0.072), "sight": (0, 0.030, 0.128)},
    ),
    "launcher": dict(
        build=launcher,
        at=(0.17, 0.36, -0.22),
        R=GRIP_SOCKET,
        L=((0, 0.20, 0), (0, 0, 0), "grip"),
        points={"muzzle": (0, 0.500, 0.095), "sight": (0, 0.100, 0.165)},
    ),
}


def build_scene(name, weapon):
    old = bpy.data.scenes.get(PREFIX + name)
    sc = bpy.data.scenes.new(PREFIX + name + "_new")
    if old:
        for ob in list(old.objects):
            bpy.data.objects.remove(ob)
        bpy.data.scenes.remove(old)
    sc.name = PREFIX + name
    bpy.context.window.scene = sc
    col = sc.collection

    cam = bpy.data.objects.new(PREFIX + "cam", bpy.data.cameras.new(PREFIX + "cam"))
    col.objects.link(cam)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle = math.radians(70)  # RENDER.camera.fovFps
    cam.data.clip_start = 0.02
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720

    world = bpy.data.worlds.get(PREFIX + "world") or bpy.data.worlds.new(PREFIX + "world")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.12, 0.08, 0.25, 1), 1.0
    sc.world = world
    for pos, color, watts in (((-0.6, 0.0, 0.8), (0.72, 0.77, 1), 22), ((0.8, 0.5, 0.2), (1, 0.16, 0.54), 10), ((-0.7, 0.9, -0.1), (0.1, 0.6, 1), 6)):
        d = bpy.data.lights.new(PREFIX + "light", "POINT")
        d.color, d.energy, d.shadow_soft_size = color, watts, 0.15
        ob = bpy.data.objects.new(PREFIX + "light", d)
        ob.location = pos
        col.objects.link(ob)

    source = build_hand(col)
    gun = build_weapon(weapon["build"], name, col)
    gun.location = weapon["at"]
    bpy.context.view_layer.update()
    for side, elbow in (("R", R_ELBOW), ("L", L_ELBOW)):
        if side in weapon:
            place_hand(source, col, gun, weapon[side], side, gun.location + Vector(elbow))
    for ob in source:
        ob.hide_viewport = ob.hide_render = True
    return sc, gun


def build_weapon(build, name, col):
    parts = Parts()
    build(parts)
    body = parts.pop("body").object(name, col)
    for part, b in parts.items():
        b.object(part, col).parent = body
    return body


def clean():
    """Drops what an earlier run left, so changed colours show. Only touches names starting with VM_."""
    for data in (bpy.data.materials, bpy.data.meshes, bpy.data.armatures):
        for x in [x for x in data if x.name.startswith(PREFIX) and (data is bpy.data.materials or not x.users)]:
            data.remove(x)


def preview(name, out):
    """One picture: game camera, left side, right side, front."""
    sc, gun = build_scene(name, ARSENAL[name])
    sc.render.engine = "CYCLES"
    sc.cycles.samples, sc.cycles.use_denoising = 16, False
    w, h = sc.render.resolution_x, sc.render.resolution_y = 800, 450
    cam, tiles = sc.camera, []
    box = [gun.matrix_world @ Vector(c) for c in gun.bound_box]
    lo, hi = min(v.y for v in box), max(v.y for v in box)
    middle = Vector((gun.location.x, (lo + hi) / 2, gun.location.z + 0.03))
    for view in (None, (-1, 0.1, 0.15), (1, 0.1, 0.15), (-0.5, 1, 0.35)):
        if view:
            cam.location = middle + Vector(view).normalized() * max(0.3, (hi - lo) * 0.75)
            cam.rotation_euler = (middle - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(out, "_tile.png")
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(sc.render.filepath, check_existing=False)
        tiles.append(np.array(img.pixels[:]).reshape(h, w, 4))
        bpy.data.images.remove(img)
    os.remove(sc.render.filepath)
    sheet = np.vstack([np.hstack(tiles[2:]), np.hstack(tiles[:2])])  # image rows start at the bottom
    img = bpy.data.images.new("sheet", w * 2, h * 2)
    img.pixels = sheet.ravel()
    img.filepath_raw, img.file_format = os.path.join(out, name + ".png"), "PNG"
    img.save()
    print("preview:", img.filepath_raw)


# ---------------------------------------------------------------- export
def add_pose_clips(rig):
    """Every finger pose becomes a one-frame clip with the pose's name."""
    data = rig.animation_data_create()
    for pose in POSES:
        data.action = bpy.data.actions.new(pose)
        set_pose(rig, pose)
        for pb in rig.pose.bones:
            if pb.name not in ("hand", "forearm"):
                pb.keyframe_insert("rotation_quaternion", frame=1)
        track = data.nla_tracks.new()
        track.name = pose
        track.strips.new(pose, 1, data.action)
        data.action = None


def add_socket(weapon, col, name, position, rotation=(0, 0, 0), pose=None):
    e = bpy.data.objects.new(name, None)
    col.objects.link(e)
    e.parent = weapon
    e.location = position
    e.rotation_euler = [math.radians(a) for a in rotation]
    if pose:
        e["pose"] = pose


def export(objects, path, animations=False):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        for x in (o, *o.children_recursive):
            x.name = x.name.removeprefix(PREFIX)  # the game looks nodes up by name
            x.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_yup=True, export_extras=True, export_animations=animations, export_animation_mode="NLA_TRACKS", export_texcoords=False)


def hull(points):
    """Convex outline of 2D points (monotone chain)."""
    points = sorted(set(points))

    def half(pts):
        out = []
        for q in pts:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (q[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (q[0] - out[-2][0]) <= 0:
                out.pop()
            out.append(q)
        return out[:-1]

    return half(points) + half(points[::-1])


def export_icon(build, path):
    """Side silhouette for the weapon selector: millimetres, barrel to the right, white."""
    parts = Parts()
    build(parts)
    shapes = [hull([(round(v.y * 1000, 1), round(-v.z * 1000, 1)) for v in bar_]) for b in parts.values() for bar_ in b.bars]
    xs, ys = [x for h in shapes for x, _ in h], [y for h in shapes for _, y in h]
    d = "".join("M" + "L".join(f"{x:g} {y:g}" for x, y in h) + "Z" for h in shapes)
    box = f"{min(xs):g} {min(ys):g} {max(xs) - min(xs):g} {max(ys) - min(ys):g}"
    with open(path, "w") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}"><path fill="#fff" d="{d}"/></svg>\n')


def export_models(names):
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.normpath(os.path.join(here, "../../public/3D/viewmodel"))
    os.makedirs(out, exist_ok=True)
    col = bpy.context.scene.collection
    for o in list(bpy.data.objects):  # the start-up cube, light and camera
        bpy.data.objects.remove(o)

    rig, _ = build_hand(col)
    bpy.context.view_layer.update()
    add_pose_clips(rig)
    export([rig], os.path.join(out, "hand.glb"), animations=True)

    for name in names:
        weapon = ARSENAL[name]
        if "points" not in weapon:
            print("skipped, no points:", name)
            continue
        gun = build_weapon(weapon["build"], name, col)
        for side in "RL":
            if side in weapon:
                add_socket(gun, col, f"socket_{side}", *weapon[side])
        for point, at in weapon["points"].items():
            add_socket(gun, col, point, at)
        export([gun], os.path.join(out, name + ".glb"))
        export_icon(weapon["build"], os.path.join(out, name + ".svg"))
        tris = sum(len(p.vertices) - 2 for o in (gun, *gun.children) if o.type == "MESH" for p in o.data.polygons)
        print("exported:", name, tris, "triangles")
        for o in (*gun.children, gun):  # frees the names (muzzle, socket_R...) for the next weapon
            bpy.data.objects.remove(o)


def main(argv):
    out = os.getcwd()
    if "--out" in argv:
        i = argv.index("--out")
        out = os.path.abspath(argv[i + 1])
        del argv[i : i + 2]
    command, names = (argv[0], argv[1:]) if argv else (None, [])
    unknown = [n for n in names if n not in ARSENAL]
    if unknown or command not in (None, "preview", "export"):
        raise SystemExit(f"unknown: {unknown or command}. Weapons: {', '.join(ARSENAL)}")
    clean()
    if command == "export":
        export_models(names or list(ARSENAL))
    elif command == "preview":
        os.makedirs(out, exist_ok=True)
        for name in names or ARSENAL:
            preview(name, out)
    else:
        for name, weapon in ARSENAL.items():
            build_scene(name, weapon)


main(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
