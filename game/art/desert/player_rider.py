"""The player as he sits on a motorcycle he stole from the Urubus: hood, long coat, boots, respirator. Without a window:

  blender -b --factory-startup --python-exit-code 1 -P art/desert/player_rider.py [-- picture folder]

Writes public/3D/desert/player_rider.glb: the rider alone, in the same place as the riders in urubu_01.glb and urubu_02.glb.
The motorcycle is not in it and must not be changed: it is the one of the Urubus (material rsMaterial1SG of their models).
He is only seen from behind and above, from some 14 m (CHASE_CAMERA in app/city/config/cars.ts): the outline counts.

Legs and hands are those of the gangster "runner", posed like in ride.py; everything else is made here.
Shape keys: "wind" lifts the tails of the coat (0 to 1), "lean" moves the upper body to his left (-1 to 1, minus is right).
Units: metres. Blender axes: -Y is the front, +Z up, +X his left.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector, noise
from mathutils.bvhtree import BVHTree

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
PICTURES = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else None
NAME = "player_rider"
BIKE = "rsMaterial1SG"
TEXTURE = 1024

# Linear colours. Not black: at night he would be a hole in the picture.
COAT = Vector((0.021, 0.022, 0.028))
EDGE = Vector((0.105, 0.115, 0.145))  # worn seams and hems, they draw the outline
TROUSERS = Vector((0.020, 0.021, 0.026))
LEATHER = Vector((0.016, 0.015, 0.016))
SKIN = Vector((0.40, 0.25, 0.18))
RUBBER = Vector((0.012, 0.012, 0.014))
CYAN = (0.02, 0.55, 1.0)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
up = lambda: bpy.context.view_layer.update()


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the motorcycle, to sit on
def load_bike(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GAME, "public/3D/desert", name + ".glb"))
    o = next(o for o in bpy.data.objects if o not in before and o.type == "MESH")
    o.data.transform(o.matrix_world)
    o.parent = None
    o.matrix_world = Matrix()
    return o


def only_bike(o):
    keep = next(i for i, m in enumerate(o.data.materials) if m.name.split(".")[0] == BIKE)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != keep], context="FACES")
    bm.to_mesh(o.data)
    bm.free()


bike = load_bike("urubu_02")
only_bike(bike)
bm = bmesh.new()
bm.from_mesh(bike.data)
bike_tree = BVHTree.FromBMesh(bm)
bm.free()

# ---------------------------------------------------------------- the body, posed like in ride.py
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(GAME, "public/3D/enemies/runner.glb"))
arm = bpy.data.objects["Soldier"]
body = bpy.data.objects["runner"]
arm.animation_data_clear()
P = arm.pose.bones
for b in P:
    b.matrix_basis = Matrix()
up()
W = lambda n: arm.matrix_world @ P[n].head
K = 0.0466  # m per unit of the source of the motorcycle
M = Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Scale(K, 4) @ Matrix.Translation((0, 0, 0.1))
spot = lambda x, y, z: M @ Vector((x, y, z))


def turn(n, q):
    h = W(n)
    m = arm.matrix_world @ P[n].matrix
    P[n].matrix = arm.matrix_world.inverted() @ (Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ m)
    up()


def aim(n, child, to):
    turn(n, (W(child) - W(n)).rotation_difference(to - W(n)))


def reach(a, b, c, to, pole):
    start = W(a)
    l1, l2 = (W(b) - start).length, (W(c) - W(b)).length
    v = to - start
    d = min(v.length, (l1 + l2) * 0.995)
    v.normalize()
    x = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    side = (pole - v * pole.dot(v)).normalized()
    aim(a, b, start + v * x + side * math.sqrt(max(0, l1 * l1 - x * x)))
    aim(b, c, start + v * d)
    print("reach", c, "misses by", round((W(c) - to).length, 3))


m = arm.matrix_world @ P["Waist"].matrix
m.translation = spot(1.5, 0, 18.3) + Vector((0, 0, 0.12))
P["Waist"].matrix = arm.matrix_world.inverted() @ m
up()
for n, deg in (("Waist", 14), ("Spine", 14), ("Chest", 8), ("Neck", -10), ("Head", -16)):
    turn(n, Quaternion((1, 0, 0), math.radians(deg)))
for s, k in (("Left", 1), ("Right", -1)):
    reach(s + "UpLeg", s + "Leg", s + "Foot", spot(3.2, 4.6 * k, 9.9), Vector((0.35 * k, -1, 0.5)))
    reach(s + "Arm", s + "ForeArm", s + "Hand", spot(15.2, 8.3 * k, 25.6) + Vector((0, 0.085, 0.035)), Vector((0.8 * k, 0.4, -0.5)))
    for n, to in ((s + "Hand", (0, -1, -0.25)), (s + "Foot", (0.05 * k, -1, -0.45))):
        turn(n, ((arm.matrix_world @ P[n].matrix).to_3x3() @ Vector((0, 1, 0))).rotation_difference(Vector(to)))
J = {b.name: W(b.name).copy() for b in P}
print("JOINTS", {n: tuple(round(c, 3) for c in v) for n, v in J.items()})

bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.convert(target="MESH")
body.data.transform(body.matrix_world)
body.parent = None
body.matrix_world = Matrix()
head_at = [body.data.vertices[v].co for p in body.data.polygons if body.data.materials[p.material_index].name.startswith("mask") for v in p.vertices]
HEAD = Vector(((min(v[a] for v in head_at) + max(v[a] for v in head_at)) / 2 for a in range(3)))
print("HEAD", HEAD)
# only what the coat does not cover
group = {g.index: g.name for g in body.vertex_groups}
bm = bmesh.new()
bm.from_mesh(body.data)
dl = bm.verts.layers.deform.active


def stays(f):
    if not body.data.materials[f.material_index].name.startswith("soldier_body"):
        return False
    w = {}
    for v in f.verts:
        for g, k in v[dl].items():
            w[group[g]] = w.get(group[g], 0) + k
    top = max(w, key=w.get)
    c = f.calc_center_median()
    if any(t in top for t in ("UpLeg", "Leg", "Foot")):
        return True
    return "Hand" in top or ("ForeArm" in top and (c - J[top.replace("ForeArm", "Hand")]).length < 0.07)


bmesh.ops.delete(bm, geom=[f for f in bm.faces if not stays(f)], context="FACES")
paint = bm.verts.layers.float_color.new("paint")
for v in bm.verts:
    w = max(v[dl].items(), key=lambda i: i[1])[0]
    hand = "Hand" in group[w] or "ForeArm" in group[w]
    c = LEATHER * 1.6 if hand else LEATHER if "Foot" in group[w] else TROUSERS
    v[paint] = (*c, 1)
bm.to_mesh(body.data)
bm.free()
body.vertex_groups.clear()
for n in [n for o in set(bpy.data.objects) - before - {body} for n in [o.name]]:
    bpy.data.objects.remove(bpy.data.objects[n])
parts = [body]


# ---------------------------------------------------------------- tools
def new_object(name, bm, colour):
    """colour: a function of the place of a vertex, or nothing if the vertices have theirs already."""
    layer = bm.verts.layers.float_color.get("paint") or bm.verts.layers.float_color.new("paint")
    if colour:
        for v in bm.verts:
            v[layer] = (*colour(v.co), 1)
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    parts.append(o)
    return o


def modify(o, kind, **values):
    m = o.modifiers.new("m", kind)
    for k, v in values.items():
        setattr(m, k, v)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier="m")


def loft(bm, rings, count=24, closed=True):
    """rings: (centre, half width, half depth, axis of the tube). Width lies along X as far as it can."""
    rows = []
    for c, rx, ry, axis in rings:
        axis = axis.normalized()
        x = (Vector((1, 0, 0)) - axis * axis.x)
        x = x.normalized() if x.length > 0.3 else axis.orthogonal().normalized()
        y = axis.cross(x)
        rows.append([bm.verts.new(c + x * rx * math.cos(a) + y * ry * math.sin(a)) for a in (2 * math.pi * i / count for i in range(count))])
    for a, b in zip(rows, rows[1:]):
        for i in range(count):
            bm.faces.new((a[i], a[(i + 1) % count], b[(i + 1) % count], b[i]))
    if closed:
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])
    return rows


def wrinkle(p, size, seed):
    return noise.noise(p / size + Vector((seed, 0, 0)))


# ---------------------------------------------------------------- coat: trunk and sleeves, one skin
hip, chest, neck = J["Waist"], J["Chest"], J["Neck"]
spine = (neck - hip).normalized()
back = Vector((0, spine.z, -spine.y))  # out of his back
along = lambda t, off=0: hip.lerp(neck, t) + back * off
bm = bmesh.new()
loft(bm, [(along(-0.16, 0.0), 0.180, 0.150, spine), (along(0.02, 0.0), 0.178, 0.145, spine), (along(0.22, 0.0), 0.160, 0.128, spine), (along(0.45, 0.005), 0.180, 0.138, spine),
          (along(0.68, 0.01), 0.205, 0.148, spine), (along(0.84, 0.01), 0.205, 0.135, spine), (along(0.95, 0.005), 0.150, 0.105, spine), (along(1.06, 0), 0.085, 0.085, spine)], 32)
for s in ("Left", "Right"):
    a, b, c = J[s + "Arm"], J[s + "ForeArm"], J[s + "Hand"]
    k = 1 if s == "Left" else -1
    root = a.lerp(along(0.80), 0.55)
    wrist = b.lerp(c, 0.93)
    d1, d2 = (b - a).normalized(), (c - b).normalized()
    loft(bm, [(root, 0.088, 0.088, a - root), (a + Vector((0.004 * k, 0, 0.004)), 0.090, 0.090, (a - root).normalized() + d1)], 20)
    loft(bm, [(a - d1 * 0.03, 0.078, 0.078, d1), (a + d1 * 0.03, 0.088, 0.088, d1), (a.lerp(b, 0.5), 0.074, 0.074, d1), (b, 0.066, 0.066, d1 + d2),
              (b.lerp(c, 0.45), 0.062, 0.062, d2), (wrist - d2 * 0.05, 0.056, 0.056, d2), (wrist, 0.062, 0.062, d2)], 20)
# from the hood down to the shoulders, loose cloth
look = Vector((0, -1, -0.16)).normalized()  # where he looks
nape = along(0.90, 0.012)
axis = (HEAD - nape).normalized()
loft(bm, [(nape.lerp(HEAD, t) - look * off, rx, ry, spine.lerp(axis, max(0, t))) for t, rx, ry, off in (
    (-0.30, 0.185, 0.112, 0), (-0.10, 0.176, 0.122, 0.004), (0.12, 0.158, 0.128, 0.012), (0.34, 0.142, 0.130, 0.022), (0.56, 0.138, 0.130, 0.034), (0.80, 0.136, 0.118, 0.054), (1.0, 0.126, 0.100, 0.070))], 26)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
trunk = new_object("trunk", bm, None)
modify(trunk, "REMESH", mode="VOXEL", voxel_size=0.011)
modify(trunk, "SMOOTH", factor=0.6, iterations=7)
arms = [(J[s + "Arm"], J[s + "ForeArm"], J[s + "Hand"]) for s in ("Left", "Right")]


def near_line(p, a, b):
    t = min(1, max(0, (p - a).dot(b - a) / (b - a).length_squared))
    return (p - a.lerp(b, t)).length, t


bm = bmesh.new()
bm.from_mesh(trunk.data)
bm.normal_update()
layer = bm.verts.layers.float_color.get("paint") or bm.verts.layers.float_color.new("paint")
for v, p, n in [(v, v.co.copy(), v.normal.copy()) for v in bm.verts]:
    t = (p - hip).dot(spine) / (neck - hip).length
    far, _ = min(near_line(p, a, b) for a, b, _ in arms)
    low, s = min(near_line(p, b, c) for _, b, c in arms)
    sleeve = smooth(0.17, 0.11, min(far, low))
    # folds: across the sleeves, most at the elbow; slanted over the back, tight at the belt
    elbow = max(math.exp(-(((p - b).length / 0.10) ** 2)) for _, b, _ in arms)
    fold = sleeve * (0.35 + elbow) * wrinkle(Vector((p.x, p.y * 2.2, p.z * 2.2)), 0.085, 3) * 0.022
    fold += (1 - sleeve) * (0.4 + math.exp(-(((t - 0.22) / 0.16) ** 2))) * wrinkle(Vector((p.x * 1.6 + p.z * 0.5, p.y, p.z * 0.9)), 0.075, 9) * 0.018
    seam = math.exp(-((p.x / 0.006) ** 2)) * (n.dot(back) > 0.5) * smooth(0.2, 0.3, t)  # down the middle of his back
    v.co = p + n * (fold - 0.004 * seam)
    worn = 0.45 * seam + 0.35 * smooth(0.25, 0.75, fold / 0.012) + 0.75 * (s > 0.86 and low < 0.09) + 0.35 * smooth(0.55, 1, n.z) * smooth(0.6, 0.9, t)
    v[layer] = (*COAT.lerp(EDGE, min(1, worn)), 1)
bm.to_mesh(trunk.data)
bm.free()
modify(trunk, "DECIMATE", ratio=4600 / sum(len(p.vertices) - 2 for p in trunk.data.polygons))
trunk.data.shade_smooth()

# ---------------------------------------------------------------- coat: tails
LENGTH = 0.80
legs = [(J[s + "UpLeg"], J[s + "Leg"], J[s + "Foot"]) for s in ("Left", "Right")]
FLOW = [(0, Vector((0.06, 0.86, -0.42))), (35, Vector((0.22, 0.70, -0.66))), (70, Vector((0.30, 0.46, -0.84))), (112, Vector((0.26, 0.10, -0.96)))]


def flow(deg):
    for (a, p), (b, q) in zip(FLOW, FLOW[1:]):
        if deg <= b:
            return p.lerp(q, (deg - a) / (b - a)).normalized()
    return FLOW[-1][1].normalized()


def clear(p, gap):
    """Out of the motorcycle and out of his legs."""
    if abs(p.x) < 0.13:
        hit = bike_tree.ray_cast(Vector((p.x, p.y, 1.5)), Vector((0, 0, -1)))[0]
        if hit and p.z < hit.z + gap and hit.z - p.z < 0.30:
            p.z = hit.z + gap
    for a, b, c in legs:
        for s, e, r0, r1 in ((a, b, 0.100, 0.075), (b, c, 0.072, 0.055)):
            far, t = near_line(p, s, e)
            r = r0 + (r1 - r0) * t + gap
            if far < r:
                out = p - s.lerp(e, t)
                p += out.normalized() * (r - far)
    return p


WIND = {}  # place of a vertex at rest -> where the wind takes it
key = lambda p: tuple(round(c, 4) for c in p)
for k in (1, -1):
    bm = bmesh.new()
    layer = bm.verts.layers.float_color.new("paint")
    across, down = 20, 17
    grid = []
    for i in range(across + 1):
        deg = -3 + 115 * i / across  # the two halves lie over each other at the top of the vent
        a = math.radians(deg)
        start = along(0.21) + Vector((math.sin(a) * 0.178 * k, 0, 0)) + back * math.cos(a) * 0.146
        d = flow(max(0, deg))
        d = Vector((d.x * k, d.y, d.z))
        length = LENGTH * (1 - 0.12 * smooth(60, 112, deg))
        row, p = [], start.copy()
        for j in range(down + 1):
            t = j / down
            if j:
                sag = Vector((0, -0.10, -0.55)) * t * smooth(0, 50, deg)
                open_vent = Vector((0.24 * k, 0, 0)) * smooth(30, 0, deg) * smooth(0.25, 0.9, t)
                p = p + (d + sag + open_vent).normalized() * length / down
            q = p.copy()
            ripple = math.sin(math.radians(deg) * 7.5 + 0.9 * k + t * 1.2) * 0.026 * smooth(0.05, 0.9, t) + wrinkle(Vector((a * 0.3, t * 0.25, k)), 0.11, 5) * 0.016
            q += Vector((math.sin(a) * k, math.cos(a) * 0.5, 0.5 * math.cos(a))).normalized() * ripple
            q = clear(q, 0.022)
            v = bm.verts.new(q)
            hem = smooth(0.93, 0.97, t) + smooth(5, -3, deg) * (t > 0.2) + smooth(107, 112, deg)
            v[layer] = (*COAT.lerp(EDGE, min(1, 0.85 * min(1, hem) + 0.45 * smooth(0.008, 0.026, ripple))), 1)
            lift = t ** 1.6
            WIND[key(q)] = Vector((0.07 * k * lift * smooth(0, 60, deg), 0.13 * lift * smooth(20, 110, deg), lift * (0.20 + 0.12 * smooth(20, 90, deg) + 0.03 * math.sin(a * 6 + t * 5))))
            row.append(v)
        grid.append(row)
    for i in range(across):
        for j in range(down):
            quad = (grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j])
            bm.faces.new(quad if k > 0 else quad[::-1])
    bm.normal_update()
    new_object(f"tail{k}", bm, None)
    # the front of the coat, over the thigh
    a, b, _ = legs[0 if k > 0 else 1]
    d = (b - a).normalized()
    side = Vector((k, 0, 0)) - d * d.x * k
    side.normalize()
    top = d.cross(side) * (1 if d.cross(side).z > 0 else -1)
    bm = bmesh.new()
    layer = bm.verts.layers.float_color.new("paint")
    grid = []
    for i in range(13):
        row = []
        for j in range(11):
            w, t = math.radians(-50 + 165 * i / 12), j / 10
            at = a.lerp(b, -0.12 + t * 0.92)
            r = 0.128 - 0.018 * t + 0.008 * math.sin(w * 5 + t * 4) * t
            v = bm.verts.new(at + (top * math.cos(w) + side * math.sin(w)) * r)
            hem = max(smooth(0.9, 0.97, t), i in (0, 12))
            v[layer] = (*COAT.lerp(EDGE, 0.85 * hem), 1)
            row.append(v)
        grid.append(row)
    for i in range(12):
        for j in range(10):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sum(f.normal.dot(f.calc_center_median() - a.lerp(b, 0.4)) for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    new_object(f"front{k}", bm, None)

# ---------------------------------------------------------------- belt
bm = bmesh.new()
for t0, t1, r in ((0.17, 0.27, 0.0),):
    loft(bm, [(along(t0), 0.180, 0.148, spine), (along(t0 + 0.01), 0.190, 0.158, spine), (along(t1 - 0.01), 0.187, 0.155, spine), (along(t1), 0.160, 0.128, spine)], 32, False)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
new_object("belt", bm, lambda p: LEATHER * 2.2)

# ---------------------------------------------------------------- hood, collar, head
crown = Vector((0, look.z, -look.y))
frame = lambda x, f, z: HEAD + Vector((x, 0, 0)) + look * f + crown * z
bm = bmesh.new()
layer = bm.verts.layers.float_color.new("paint")
around, rows = 26, 15
grid = []
for j in range(rows + 1):
    t = j / rows  # 0 at the rim of the opening, 1 at the back
    row = []
    for i in range(around + 1):
        a = math.radians(-148 + 296 * i / around)  # 0 is on top, the gap is under the chin
        s, c = math.sin(a), math.cos(a)
        size = math.cos(max(0, t - 0.30) / 0.70 * math.pi / 2) ** 0.62 if t > 0.30 else 1
        f = 0.125 - 0.315 * t
        rx, top = 0.146 * size, (0.172 + 0.012 * math.sin(t * math.pi)) * size
        low = 0.165 * size
        x = rx * math.copysign(abs(s) ** 0.9, s)
        z = (top if c > 0 else low) * c
        x *= 1 - 0.22 * max(0, c) ** 3  # a ridge on top, not a ball
        f += 0.035 * max(0, c) ** 2 * (1 - t) + 0.02 * min(0, c) * (1 - t)  # the peak
        q = frame(x, f, z + 0.005)
        q += (q - HEAD).normalized() * wrinkle(q, 0.07, 21) * 0.012 * smooth(0.1, 0.4, t)
        v = bm.verts.new(q)
        ridge = math.exp(-((s / 0.10) ** 2)) * (c > 0)
        v[layer] = (*COAT.lerp(EDGE, min(1, 0.9 * (j < 2) + 0.45 * ridge)), 1)
        row.append(v)
    grid.append(row)
for j in range(rows):
    for i in range(around):
        bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
if sum(f.normal.dot(f.calc_center_median() - HEAD) for f in bm.faces) < 0:
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
hood = new_object("hood", bm, None)
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=1)
for v in bm.verts:
    v.co = frame(v.co.x * 0.088, v.co.y * -0.105, v.co.z * 0.125)
new_object("face", bm, lambda p: SKIN if (p - HEAD).dot(look) > 0.02 else RUBBER)
bm = bmesh.new()
loft(bm, [(frame(0, 0.02, -0.055), 0.092, 0.070, look), (frame(0, 0.075, -0.050), 0.080, 0.064, look), (frame(0, 0.118, -0.054), 0.050, 0.046, look), (frame(0, 0.135, -0.060), 0.030, 0.028, look)], 14)
for k in (1, -1):
    out = Vector((k, 0, 0))
    loft(bm, [(frame(0.070 * k, 0.045, -0.052), 0.036, 0.036, out), (frame(0.100 * k, 0.045, -0.052), 0.034, 0.034, out)], 14)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
new_object("respirator", bm, lambda p: RUBBER * 1.5)
bm = bmesh.new()
for k in (1, -1):
    ring = [[bm.verts.new(frame(0.102 * k, 0.045 + r * math.cos(a), -0.052 + r * math.sin(a))) for a in (2 * math.pi * i / 16 for i in range(16))] for r in (0.020, 0.028)]
    for i in range(16):
        quad = (ring[0][i], ring[1][i], ring[1][(i + 1) % 16], ring[0][(i + 1) % 16])
        bm.faces.new(quad[::k])
bm.normal_update()
for f in bm.faces:
    if f.normal.x * f.calc_center_median().x < 0:
        f.normal_flip()
lamp = new_object("lamp", bm, lambda p: RUBBER)

# ---------------------------------------------------------------- boots over the shins
bm = bmesh.new()
for _, b, c in legs:
    d = (c - b).normalized()
    loft(bm, [(b.lerp(c, 0.50), 0.066, 0.066, d), (b.lerp(c, 0.53), 0.071, 0.071, d), (b.lerp(c, 0.75), 0.062, 0.064, d), (b.lerp(c, 0.97), 0.056, 0.060, d)], 14)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
new_object("boots", bm, lambda p: LEATHER)

# ---------------------------------------------------------------- one mesh, one texture
for o in parts:
    if o.name.startswith(("tail", "front", "hood")):
        modify(o, "SOLIDIFY", thickness=0.009, offset=-1, use_rim=True)


def plain_material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


cloth, shader = plain_material(NAME)
neon, glow = plain_material(NAME + "_neon")
glow.inputs["Base Color"].default_value = (0.01, 0.01, 0.01, 1)
glow.inputs["Emission Color"].default_value = (*CYAN, 1)
glow.inputs["Emission Strength"].default_value = 4
for o in parts:
    o.data.materials.clear()
    o.data.materials.append(neon if o is lamp else cloth)
    for uv in list(o.data.uv_layers):
        o.data.uv_layers.remove(uv)
    for name in [a.name for a in o.data.color_attributes if a.name != "paint"]:
        o.data.color_attributes.remove(o.data.color_attributes[name])
bpy.ops.object.select_all(action="DESELECT")
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
rider = body
rider.name = rider.data.name = NAME
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.004)
bpy.ops.object.mode_set(mode="OBJECT")

image = bpy.data.images.new(NAME, TEXTURE, TEXTURE)
tree = cloth.node_tree
target = tree.nodes.new("ShaderNodeTexImage")
target.image = image
colour = tree.nodes.new("ShaderNodeVertexColor")
colour.layer_name = "paint"
place = tree.nodes.new("ShaderNodeTexCoord")
grain = tree.nodes.new("ShaderNodeTexNoise")
grain.inputs["Scale"].default_value = 26
grain.inputs["Detail"].default_value = 6
tree.links.new(place.outputs["Object"], grain.inputs["Vector"])
span = tree.nodes.new("ShaderNodeMapRange")
span.inputs["From Min"].default_value, span.inputs["From Max"].default_value = 0.3, 0.7
span.inputs["To Min"].default_value, span.inputs["To Max"].default_value = 0.65, 1.4
tree.links.new(grain.outputs[0], span.inputs["Value"])
shade = tree.nodes.new("ShaderNodeAmbientOcclusion")
shade.inputs["Distance"].default_value = 0.12
shade.samples = 16
soft = tree.nodes.new("ShaderNodeMapRange")
soft.inputs["To Min"].default_value = 0.25
tree.links.new(shade.outputs["AO"], soft.inputs["Value"])
both = tree.nodes.new("ShaderNodeMath")
both.operation = "MULTIPLY"
tree.links.new(span.outputs[0], both.inputs[0])
tree.links.new(soft.outputs[0], both.inputs[1])
light = tree.nodes.new("ShaderNodeEmission")
tree.links.new(colour.outputs["Color"], light.inputs["Color"])
tree.links.new(both.outputs[0], light.inputs["Strength"])
output = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
tree.links.new(light.outputs[0], output.inputs["Surface"])
# the lamps need a target too
spare = neon.node_tree.nodes.new("ShaderNodeTexImage")
spare.image = bpy.data.images.new("spare", 8, 8)
for t, n in ((tree, target), (neon.node_tree, spare)):
    t.nodes.active = n
scene.render.engine = "CYCLES"
scene.cycles.samples = 8
bike.hide_render = True
bpy.ops.object.bake(type="EMIT", margin=6)
bike.hide_render = False
neon.node_tree.nodes.remove(spare)
image.pack()
tree.links.new(shader.outputs[0], output.inputs["Surface"])
tree.links.new(target.outputs["Color"], shader.inputs["Base Color"])
shader.inputs["Roughness"].default_value = 0.62
shader.inputs["Metallic"].default_value = 0
for n in (colour, place, grain, span, shade, soft, both, light):
    tree.nodes.remove(n)
rider.data.color_attributes.remove(rider.data.color_attributes["paint"])

# ---------------------------------------------------------------- shape keys
rider.shape_key_add(name="Basis", from_mix=False)
wind = rider.shape_key_add(name="wind", from_mix=False)
lean = rider.shape_key_add(name="lean", from_mix=False)
found = list(WIND)
from mathutils.kdtree import KDTree  # noqa: E402

places = KDTree(len(found))
for i, p in enumerate(found):
    places.insert(p, i)
places.balance()
grips = [J["LeftHand"], J["RightHand"]]
moved = 0
for v in rider.data.vertices:
    _, i, far = places.find(v.co)
    if far < 0.0125:
        wind.data[v.index].co = v.co + WIND[found[i]]
        moved += 1
    height = smooth(hip.z - 0.02, HEAD.z, v.co.z) * smooth(0.05, 0.42, min((v.co - g).length for g in grips))
    lean.data[v.index].co = v.co + Vector((0.13, 0, -0.01)) * height
print("moved by the wind:", moved)
low = [min(v.co[a] for v in rider.data.vertices) for a in range(3)]
high = [max(v.co[a] for v in rider.data.vertices) for a in range(3)]
print("RIDER", [round(h - l, 2) for h, l in zip(high, low)], "triangles", sum(len(p.vertices) - 2 for p in rider.data.polygons))
bpy.ops.object.select_all(action="DESELECT")
rider.select_set(True)
out = os.path.join(GAME, "public/3D/desert", NAME + ".glb")
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_image_format="WEBP", export_animations=False, export_skins=False, export_morph=True,
                          export_morph_normal=False, export_draco_mesh_compression_enable=True, export_vertex_color="NONE")
print("FILE", os.path.getsize(out))

# ---------------------------------------------------------------- pictures
if not PICTURES:
    sys.exit()
os.makedirs(PICTURES, exist_ok=True)
world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
sky = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
sky.inputs[0].default_value = (0.42, 0.44, 0.5, 1)
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3
sun.rotation_euler = (0.7, -0.5, 0.3)
scene.collection.objects.link(sun)
bpy.ops.mesh.primitive_plane_add(size=300)
sand, s = plain_material("sand")
s.inputs["Base Color"].default_value = (0.20, 0.13, 0.085, 1)
bpy.context.object.data.materials.append(sand)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
scene.camera = cam
scene.cycles.samples = 12
scene.render.resolution_x, scene.render.resolution_y = 600, 600


def shoot(name, at, to, lens=None, fov=None):
    cam.data.sensor_fit = "VERTICAL"
    if fov:
        cam.data.angle_y = math.radians(fov)
    else:
        cam.data.lens = lens
    cam.location = at
    cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(PICTURES, name + ".png")
    bpy.ops.render.render(write_still=True)


middle = Vector((0, -0.25, 0.95))
for name, v in dict(back=(0.0, 1, 0.45), high=(0.35, 1, 0.9), side=(-1, 0.05, 0.08), top=(0, 0.2, 1), front=(-0.7, -1, 0.3)).items():
    shoot(name, middle + Vector(v).normalized() * 4.6, middle, lens=36)
rider.data.shape_keys.key_blocks["wind"].value = 0.8
shoot("wind", middle + Vector((0.5, 1, 0.55)).normalized() * 4.6, middle, lens=36)
# like in the game: next to an Urubu, and the light of the desert at night
other = load_bike("urubu_02")
other.location.x = 2.2
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
sky.inputs[0].default_value = (0.10, 0.08, 0.16, 1)
sun.data.energy = 0.9
sun.data.color = (1.0, 0.72, 0.62)
shoot("game", (0, 10.5, 9.5), (0, -3.5, 1), fov=70)
