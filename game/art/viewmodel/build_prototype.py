"""PROTOTYPE of the modular first-person hands. Run inside Blender (or over the Blender MCP).

One right hand (rigged, rigid weights: each part follows exactly one bone) is used for both sides;
the left one is the same mesh with X mirrored. A weapon only says WHERE each hand goes (a socket)
and WHICH finger pose it uses. Units: metres. Blender axes: +Y is the barrel, +Z up, +X right.

Hand axes (right hand): +Y along the open fingers, +Z the thumb side, -X where the palm faces.
The hand's origin is the centre of the handle it holds, so a socket is the centre of the handle.
"""
import math

import bpy
from mathutils import Matrix, Quaternion, Vector

PREFIX = "VM_"

# ---------------------------------------------------------------- tuning: edit these
GRIP = Vector((-0.034, 0.080, 0.0))  # handle centre, measured from the wrist
ELBOW = Vector((0.0, -0.27, 0.0))  # rest elbow, measured from the wrist

COLORS = {  # name: (rgb, metallic, roughness, emission)
    "glove": ((0.035, 0.035, 0.05), 0.0, 0.8, 0),
    "plate": ((0.16, 0.17, 0.22), 0.5, 0.45, 0),
    "sleeve": ((0.055, 0.04, 0.085), 0.0, 0.9, 0),
    "neon": ((0.0, 0.8, 1.0), 0.0, 0.5, 4),
    "gun": ((0.05, 0.055, 0.07), 0.6, 0.4, 0),
    "gun_light": ((0.22, 0.23, 0.27), 0.6, 0.45, 0),
    "gun_neon": ((1.0, 0.08, 0.35), 0.0, 0.5, 4),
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
    "grip": dict(index=(28, 62, 30), middle=(62, 82, 52), ring=(64, 82, 52), pinky=(66, 82, 52), thumb=(4, 14, 10), thumb_side=-8),
    # wraps over the other hand (two-handed pistol)
    "support": dict(index=(48, 58, 30), middle=(48, 58, 30), ring=(48, 58, 30), pinky=(50, 58, 30), thumb=(2, 10, 8), thumb_side=-10),
    # holds a fat handguard, a pump or a tube from below
    "cradle": dict(index=(34, 52, 34), middle=(34, 54, 36), ring=(36, 54, 36), pinky=(40, 54, 36), thumb=(-22, 14, 12), thumb_side=0),
}


# ---------------------------------------------------------------- helpers
def material(name):
    m = bpy.data.materials.get(PREFIX + name)
    if m:
        return m
    rgb, metallic, rough, glow = COLORS[name]
    m = bpy.data.materials.new(PREFIX + name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = glow
    m.diffuse_color = (*rgb, 1)
    return m


def frame(a, b, up):
    """Rotation whose Y goes from a to b, with Z as near to `up` as possible."""
    y = (b - a).normalized()
    x = y.cross(up).normalized()
    return Matrix((x, y, x.cross(y))).transposed()


class Builder:
    """Collects tapered prisms into one mesh. Every prism belongs to one bone and one colour."""

    def __init__(self):
        self.verts, self.faces, self.mats, self.groups = [], [], [], {}
        self.colors = []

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
        if color not in self.colors:
            self.colors.append(color)
        n = len(rings)
        faces = [tuple(start + i for i in range(8)), tuple(start + (n - 1) * 8 + i for i in reversed(range(8)))]
        for j in range(n - 1):
            p = start + j * 8
            faces += [(p + i, p + 8 + i, p + 8 + (i + 1) % 8, p + (i + 1) % 8) for i in range(8)]
        self.faces += faces
        self.mats += [self.colors.index(color)] * len(faces)
        self.groups.setdefault(bone, []).extend(range(start, len(self.verts)))

    def object(self, name, collection):
        me = bpy.data.meshes.new(PREFIX + name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        for c in self.colors:
            me.materials.append(material(c))
        me.polygons.foreach_set("material_index", self.mats)
        ob = bpy.data.objects.new(PREFIX + name, me)
        collection.objects.link(ob)
        import bmesh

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
    b.loft("forearm", "sleeve", e(0.18), e(1.0), (0.066, 0.076), (0.094, 0.100), bevel=0.32)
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
    for g in mesh0.vertex_groups:
        mesh.vertex_groups.new(name=g.name)
    bind(mesh, rig)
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
    set_pose(rig, pose)
    bpy.context.view_layer.update()
    aim_forearm(rig, elbow)
    return rig


# ---------------------------------------------------------------- block-out weapons (stand-ins)
def bar(b, color, a, c, size, size2=None, **kw):
    b.loft(None, color, a, c, size, size2 or size, **{"bevel": 0.2, **kw})


def handle(b, y=0.0, h=0.05):  # a pistol grip centred at (0, y, 0), leaning like a real one
    bar(b, "gun", (0, y - 0.010, -h), (0, y + 0.006, 0.040), (0.028, 0.042), (0.028, 0.044), up=(0, 1, 0), bevel=0.28)


def trigger(b, y=0.045):
    bar(b, "gun", (0, y - 0.018, 0.016), (0, y + 0.030, 0.016), (0.010, 0.004))
    bar(b, "gun", (0, y + 0.030, 0.014), (0, y + 0.030, 0.042), (0.010, 0.004), up=(0, 1, 0))
    bar(b, "gun_light", (0, y + 0.002, 0.020), (0, y - 0.002, 0.042), (0.006, 0.005), up=(0, 1, 0))


def pistol(b):
    handle(b)
    trigger(b)
    bar(b, "gun", (0, -0.030, 0.046), (0, 0.135, 0.046), (0.026, 0.018))
    bar(b, "gun_light", (0, -0.040, 0.067), (0, 0.145, 0.067), (0.029, 0.028))
    bar(b, "gun_neon", (0, 0.02, 0.050), (0, 0.125, 0.050), (0.0275, 0.003))
    bar(b, "gun", (0, 0.145, 0.066), (0, 0.152, 0.066), (0.014, 0.014))
    bar(b, "gun", (0, -0.034, 0.084), (0, -0.026, 0.084), (0.020, 0.008))
    bar(b, "gun_neon", (0, 0.132, 0.084), (0, 0.138, 0.084), (0.004, 0.007))


def rifle(b):
    handle(b)
    trigger(b)
    bar(b, "gun_light", (0, -0.07, 0.066), (0, 0.17, 0.066), (0.040, 0.056))
    bar(b, "gun", (0, -0.24, 0.055), (0, -0.07, 0.066), (0.034, 0.085), (0.030, 0.044))
    bar(b, "gun", (0, 0.17, 0.066), (0, 0.38, 0.066), (0.044, 0.046), (0.040, 0.042))
    bar(b, "gun", (0, 0.38, 0.068), (0, 0.50, 0.068), (0.016, 0.016))
    bar(b, "gun", (0, 0.118, -0.075), (0, 0.105, 0.045), (0.024, 0.052), (0.024, 0.048), up=(0, 1, 0))
    bar(b, "gun_neon", (0, 0.0, 0.082), (0, 0.36, 0.082), (0.0425, 0.004))
    bar(b, "gun", (0, 0.0, 0.106), (0, 0.07, 0.106), (0.026, 0.026))
    bar(b, "gun_neon", (0, 0.068, 0.106), (0, 0.071, 0.106), (0.018, 0.018))


def launcher(b):
    handle(b)
    trigger(b)
    bar(b, "gun", (0, -0.35, 0.095), (0, 0.42, 0.095), (0.105, 0.105), bevel=0.3)
    bar(b, "gun_light", (0, 0.42, 0.095), (0, 0.50, 0.095), (0.125, 0.125), bevel=0.3)
    bar(b, "gun_neon", (0, 0.40, 0.095), (0, 0.42, 0.095), (0.112, 0.112), bevel=0.3)
    handle(b, y=0.20)
    bar(b, "gun_light", (-0.07, 0.02, 0.150), (-0.07, 0.12, 0.150), (0.030, 0.045))


# name: weapon meshes and hands. at = weapon in camera space. A second gun is a second entry.
R_GRIP = ((0, 0, 0), (0, 0, 0), "grip")
L_GRIP = ((0, 0, 0), (0, 0, 0), "grip")
R_ELBOW, L_ELBOW = (0.30, 0.08, -0.42), (-0.26, 0.08, -0.42)
LOADOUTS = {
    "pistol": [dict(build=pistol, at=(0.12, 0.46, -0.17), R=R_GRIP, L=((-0.014, 0.012, -0.014), (12, 0, -14), "support"))],
    "rifle": [dict(build=rifle, at=(0.13, 0.36, -0.19), R=R_GRIP, L=((0, 0.27, 0.050), (-90, 0, 0), "cradle"))],
    "dual": [
        dict(build=pistol, at=(0.17, 0.46, -0.17), R=R_GRIP),
        dict(build=pistol, at=(-0.17, 0.46, -0.17), L=L_GRIP),
    ],
    "launcher": [dict(build=launcher, at=(0.17, 0.34, -0.19), R=R_GRIP, L=((0, 0.20, 0), (0, 0, 0), "grip"))],
}


def build_scene(name, parts):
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
    for part in parts:
        b = Builder()
        part["build"](b)
        gun = b.object(name, col)
        gun.location = part["at"]
        bpy.context.view_layer.update()
        if "R" in part:
            place_hand(source, col, gun, part["R"], "R", R_ELBOW)
        if "L" in part:
            place_hand(source, col, gun, part["L"], "L", L_ELBOW)
    for ob in source:
        ob.hide_viewport = ob.hide_render = True
    me = source[1].data
    me.calc_loop_triangles()
    print(name, "hand tris:", len(me.loop_triangles), "bones:", len(source[0].data.bones))


for _name, _parts in LOADOUTS.items():
    build_scene(_name, _parts)
