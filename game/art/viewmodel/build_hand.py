"""The player's right hand: a real hand in a tactical glove, with a jacket sleeve. build_viewmodel.py uses it for both sides.

The hand is cut from art/gangs/source/gangster_2255.glb, "Gangster 2255" by 00amza on Sketchfab, CC-BY-4.0: the credit is due.
Glove, plates, sleeve, weights and textures are made here. The joints are ours too: those of the source sit too far forward.

Wrist space, metres: origin at the wrist, +Y along the open fingers, +Z the thumb side, -X where the palm faces.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "../gangs/source/gangster_2255.glb")
SOURCE_WRIST = Vector((-0.7282, 0.0454, 1.4369))  # his right wrist, arms stretched out

# ---------------------------------------------------------------- tuning: edit these
JOINTS = {  # knuckle, two joints, tip
    "index": ((0.003, 0.092, 0.032), (0.001, 0.135, 0.032), (0.001, 0.162, 0.032), (0.001, 0.187, 0.032)),
    "middle": ((0.004, 0.094, 0.011), (0.003, 0.140, 0.011), (0.003, 0.172, 0.011), (0.003, 0.196, 0.011)),
    "ring": ((0.002, 0.090, -0.010), (0.001, 0.137, -0.010), (0.001, 0.167, -0.010), (0.001, 0.190, -0.010)),
    "pinky": ((-0.001, 0.083, -0.028), (-0.001, 0.119, -0.028), (-0.001, 0.145, -0.028), (0.000, 0.166, -0.028)),
    "thumb": ((-0.007, 0.022, 0.022), (-0.007, 0.056, 0.053), (-0.007, 0.085, 0.075), (-0.007, 0.112, 0.091)),
}
GAPS = (0.0225, 0.0, -0.0200)  # z between index and middle, middle and ring, ring and pinky
WEB = 0.107  # y where the fingers part
GLOVE = 0.0010  # m the glove stands off the skin
TRIS = 3000  # of the glove
WRIST = (1.36, 1.27)  # how much thicker and wider the wrist is than the one of the source, too thin for a glove this size
STRAP = (-0.004, -0.025)  # y of the strap around the wrist
SLEEVE = (-0.040, -0.460)  # y of its two ends
TEXTURE = 1024
NEON = (0.0, 0.8, 1.0)


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- glove
def cut_hand():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SOURCE)
    bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in before]
    body = next(o for o in new if o.type == "MESH" and o.vertex_groups)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.transform(body.matrix_world)
    for o in new:
        bpy.data.objects.remove(o)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    first = min(bm.verts, key=lambda v: v.co.x)  # a tip of his right hand: keep what hangs together with it
    stack, keep = [first], {first}
    while stack:
        for e in stack.pop().link_edges:
            for v in e.verts:
                if v not in keep:
                    keep.add(v)
                    stack.append(v)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context="VERTS")
    for v in bm.verts:
        p = v.co - SOURCE_WRIST
        v.co = (p.z, -p.x, -p.y)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, -0.03, 0), plane_no=(0, 1, 0), clear_inner=True)
    for v in bm.verts:  # from the heel of the hand back
        k = 1 - float(smooth(-0.002, 0.052, v.co.y))
        v.co.x = -0.003 + (v.co.x + 0.003) * (1 + (WRIST[0] - 1) * k)
        v.co.z *= 1 + (WRIST[1] - 1) * k
    return bm


def make_glove():
    bm = cut_hand()
    tips = [Vector(j[3]) for j in JOINTS.values()]
    near = [v for v in bm.verts if min((v.co - t).length for t in tips) < 0.013]
    for _ in range(2):  # a glove has no nails
        bmesh.ops.smooth_vert(bm, verts=near, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for y, wide in ((-0.050, 1.02), (-0.075, 1.0)):  # its cuff goes on inside the sleeve
        edges = [e for e in bm.edges if e.is_boundary]
        verts = [g for g in bmesh.ops.extrude_edge_only(bm, edges=edges)["geom"] if isinstance(g, bmesh.types.BMVert)]
        for v in verts:
            v.co = Vector((v.co.x * wide, y, v.co.z * wide))
    bmesh.ops.join_triangles(bm, faces=bm.faces, angle_face_threshold=0.7, angle_shape_threshold=0.7)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * GLOVE
    for f in bm.faces:
        f.material_index = 0
        f.smooth = True
    me = bpy.data.meshes.new("glove")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("glove", me)
    bpy.context.scene.collection.objects.link(ob)
    ob.modifiers.new("s", "SUBSURF").levels = 1
    bpy.context.view_layer.update()
    tris = sum(len(p.vertices) - 2 for p in ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)
    ob.modifiers.new("d", "DECIMATE").ratio = min(1, TRIS / tris)
    bpy.context.view_layer.update()
    out = bmesh.new()
    out.from_object(ob, bpy.context.evaluated_depsgraph_get())
    bpy.data.objects.remove(ob)
    for y in hidden_glove():
        bmesh.ops.bisect_plane(out, geom=out.verts[:] + out.edges[:] + out.faces[:], plane_co=(0, y, 0), plane_no=(0, 1, 0))
    return out


def hidden_glove():
    """The glove has no faces under the strap: they would come through it when the wrist bends."""
    return STRAP[0] - 0.0025, STRAP[1] + 0.0025


def weights(P, edges):
    """Bone name -> weight per point, from the place of the point in the open hand; then evened out along the mesh."""
    x, y, z = P.T
    W = {}
    thumb = [np.array(j) for j in JOINTS["thumb"]]
    is_thumb = (y >= 0.066) & (z > 0.053 + (y - 0.070) * 0.5)
    along = thumb[1] - thumb[0]
    length = np.linalg.norm(along)
    along = along / length
    t = (P - thumb[0]) @ along
    off = np.linalg.norm((P - thumb[0]) - np.outer(np.clip(t, 0, length), along), axis=1)
    root = np.where(is_thumb, 1, (1 - smooth(0.014, 0.034, off)) * smooth(-0.004, 0.024, t))
    a = root * np.where(is_thumb | (y < 0.066), smooth(length - 0.008, length + 0.012, t), 0)
    d2 = thumb[2] - thumb[1]
    l2 = np.linalg.norm(d2)
    b = smooth(l2 - 0.008, l2 + 0.008, (P - thumb[1]) @ (d2 / l2)) * is_thumb
    W["thumb_1"], W["thumb_2"], W["thumb_3"] = root - a, a * (1 - b), a * b

    free = ~is_thumb
    left = 1 - root
    side = np.where(y < WEB, 0.006, 0.0004)  # one finger blends into the next only where they have not parted
    cuts = [smooth(-1, 1, (z - g) / side) for g in GAPS]
    share = {"index": cuts[0], "middle": cuts[1] - cuts[0], "ring": cuts[2] - cuts[1], "pinky": 1 - cuts[2]}
    for name, s in share.items():
        j = JOINTS[name]
        k = [smooth(q[1] - r, q[1] + r, y) for q, r in zip(j[:3], (0.014, 0.009, 0.008))]
        s = s * left * free
        W[f"{name}_1"], W[f"{name}_2"], W[f"{name}_3"] = s * k[0] * (1 - k[1]), s * k[0] * k[1] * (1 - k[2]), s * k[0] * k[1] * k[2]
    W["forearm"] = (1 - smooth(-0.042, -0.002, y)) * left
    names = [*W, "hand"]
    M = np.stack(list(W.values()), 1)
    M = np.hstack([M, np.clip(1 - M.sum(1, keepdims=True), 0, 1)])
    count = np.bincount(edges.ravel(), minlength=len(P))[:, None]
    for _ in range(3):
        total = np.zeros_like(M)
        np.add.at(total, edges[:, 0], M[edges[:, 1]])
        np.add.at(total, edges[:, 1], M[edges[:, 0]])
        M = 0.5 * M + 0.5 * total / np.maximum(count, 1)
    M[np.argsort(-M, 1).argsort(1) >= 4] = 0  # four bones per vertex
    return names, M / M.sum(1, keepdims=True)


def borrow(tree, glove, all_faces, glove_weights, point):
    """The weights of the glove right under a point, so that what lies on it bends exactly as it does."""
    _, _, face, _ = tree.find_nearest(point)
    corners = all_faces[face]
    near = np.array([1 / ((glove.verts[i] - point).length + 1e-5) for i in corners])
    return near @ glove_weights[list(corners)] / near.sum()


# ---------------------------------------------------------------- hard parts and cloth
class Piece:
    """A mesh of one kind (a material of LOOKS) whose vertices follow one bone, or the glove's weights when bone is None."""

    def __init__(self, look, bone, verts, faces):
        self.look, self.bone, self.verts, self.faces = look, bone, verts, faces


def shell(tree, look, bone, center, u, v, size, out, height, n=(8, 8), power=6.0, taper=1.0):
    """A moulded plate on the glove: a rounded rectangle around `center`, spanned by u and v, dropped on the surface against `out`."""
    center, u, v, out = Vector(center), Vector(u).normalized(), Vector(v).normalized(), Vector(out).normalized()
    levels = [(0.0, 1.0), (0.78, 1.0), (0.92, 0.80), (1.0, 0.30), (1.02, -0.6)]
    sides = 4 * n[0]
    verts, faces = [], []
    for r, h in levels:
        for i in range(sides if r else 1):
            a = 2 * math.pi * i / sides
            c, s = math.cos(a), math.sin(a)
            k = (abs(c) ** power + abs(s) ** power) ** (-1 / power) * r
            pu, pv = c * k, s * k
            p = center + u * pu * size[0] / 2 + v * pv * size[1] / 2 * (1 + (taper - 1) * (pu + 1) / 2)
            hit, normal, _, _ = tree.ray_cast(p + out * 0.05, -out, 0.09)
            if hit is None:
                hit = tree.find_nearest(p)[0]
            verts.append(hit + out * height * h)
    faces += [(0, 1 + i, 1 + (i + 1) % sides) for i in range(sides)]
    for k in range(len(levels) - 2):
        a, b = 1 + k * sides, 1 + (k + 1) * sides
        faces += [(a + i, b + i, b + (i + 1) % sides, a + (i + 1) % sides) for i in range(sides)]
    return Piece(look, bone, verts, faces)


def rings(look, bone, rows):
    """A tube through rows of points."""
    n = len(rows[0])
    faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(rows) - 1) for i in range(n)]
    return Piece(look, bone, [p for row in rows for p in row], faces)


def band(tree, look, y0, y1, height, sides=24):
    """A strap around the wrist."""
    rows = []
    for y, h in ((y0, -0.001), (y0, height * 0.8), (y0 - 0.0015, height), (y1 + 0.0015, height), (y1, height * 0.8), (y1, -0.001)):
        row = []
        for i in range(sides):
            a = 2 * math.pi * i / sides
            d = Vector((math.cos(a), 0, math.sin(a)))
            hit = tree.ray_cast(Vector((0, y, 0)) + d * 0.08, -d, 0.08)[0] or d * 0.03 + Vector((0, y, 0))
            row.append(hit + d * h)
        rows.append(row)
    return rings(look, None, rows)


def sleeve_point(y, a, grow=0.0):
    """The jacket: gets wider towards the elbow, bunches up at the wrist, and hangs in slanted folds."""
    t = max(0.0, (SLEEVE[0] - y) / (SLEEVE[0] - SLEEVE[1]))
    rx, rz = 0.0400 + 0.017 * t**0.8, 0.0450 + 0.015 * t**0.8
    c, s = math.cos(a), math.sin(a)
    bunch = math.exp(-((t - 0.09) / 0.07) ** 2)
    slant = y * 95 + 1.1 * math.sin(a + 0.6) + 1.6 * noise.noise(Vector((c * 1.3, s * 1.3, y * 9)))
    fold = (0.0011 + 0.0022 * bunch) * math.sin(slant) * (0.55 + 0.45 * math.sin(a * 2 + y * 14))
    fold += 0.0028 * noise.noise(Vector((c * 1.6, s * 1.6, y * 16 + 4))) + 0.0035 * bunch
    r = 1 if t > 0.02 else 0.3
    return Vector((c * (rx + fold * r + grow), y, s * (rz + fold * r + grow)))


def make_sleeve(sides=24, steps=26):
    turn = [2 * math.pi * i / sides for i in range(sides)]
    y0, y1 = SLEEVE
    rows = [[sleeve_point(y0 - 0.012, a, -0.004) for a in turn], [sleeve_point(y0, a, -0.0035) for a in turn], [sleeve_point(y0 + 0.001, a, -0.001) for a in turn]]
    for k in range(steps):
        t = (k / (steps - 1)) ** 1.35  # finer at the wrist, which is what one sees
        rows.append([sleeve_point(y0 - 0.0015 + (y1 - y0) * t, a) for a in turn])
    return rings("sleeve", "forearm", rows)


def arm_plate():
    """The guard on the outside of the forearm, with a neon line set into it."""
    out = []
    for look, y, half, height, edge in (("plate", (-0.085, -0.185), 0.62, 0.0065, 0.10), ("neon", (-0.105, -0.165), 0.045, 0.0072, 0.04)):
        nu, nv = 14, 12
        verts, faces = [], []
        for i in range(nu + 1):
            for j in range(nv + 1):
                u, v = i / nu, j / nv
                rim = min(u, 1 - u) * (nu / 1.6), min(v, 1 - v) * (nv / 1.6)
                h = height if look == "neon" else height * min(1, 0.05 + 0.95 * min(1, rim[0]) ** 0.6) * min(1, 0.05 + 0.95 * min(1, rim[1]) ** 0.6) - (0.002 if min(rim) == 0 else 0)
                wide = half * (1 - 0.18 * u) if look == "plate" else half
                verts.append(smooth_sleeve(y[0] + (y[1] - y[0]) * u, (v * 2 - 1) * wide, h))
        w = nv + 1
        faces = [(i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1) for i in range(nu) for j in range(nv)]
        out.append(Piece(look, "forearm", verts, faces))
    return out


def smooth_sleeve(y, a, h):
    t = max(0.0, (SLEEVE[0] - y) / (SLEEVE[0] - SLEEVE[1]))
    return Vector((math.cos(a) * (0.0420 + 0.017 * t**0.8 + h), y, math.sin(a) * (0.0470 + 0.015 * t**0.8 + h)))


def make_pieces(tree):
    back, across, along = (1, 0, 0), (0, 0, 1), (0, 1, 0)
    out = [
        shell(tree, "plate", "hand", (0, 0.048, 0.002), along, across, (0.046, 0.044), back, 0.0034, taper=1.22),
        shell(tree, "neon", "hand", (0, 0.048, 0.002), along, across, (0.026, 0.0026), back, 0.0042, n=(4, 4)),
        band(tree, "strap", *STRAP, 0.0030),
        shell(tree, "plate", None, (0, -0.0145, 0.004), along, across, (0.017, 0.020), back, 0.0095, n=(5, 5)),
        make_sleeve(),
        *arm_plate(),
    ]
    for name in ("index", "middle", "ring", "pinky"):
        j = [Vector(p) for p in JOINTS[name]]
        w = 0.0155 if name != "pinky" else 0.0135
        out.append(shell(tree, "plate", "hand", j[0] - Vector((0, 0.002, 0)), along, across, (0.022, w + 0.0015), back, 0.0046, n=(4, 4), power=4.5))
        for i, (a, b) in enumerate(((0.36, 0.80), (0.28, 0.80))):
            c = j[i].lerp(j[i + 1], (a + b) / 2)
            out.append(shell(tree, "pad", f"{name}_{i + 1}", c, along, across, ((j[i + 1] - j[i]).length * (b - a), w * (0.80 - 0.05 * i)), back, 0.0024, n=(3, 3), power=4.5))
    j = [Vector(p) for p in JOINTS["thumb"]]
    d = (j[2] - j[1]).normalized()
    nail = thumb_nail()
    out.append(shell(tree, "pad", "thumb_2", j[1].lerp(j[2], 0.55), d, d.cross(nail), (0.018, 0.0125), nail, 0.0024, n=(3, 3), power=4.5))
    return out


def thumb_axis():
    """The hinge of the thumb: a positive turn bends its tip away from the nail."""
    j = JOINTS["thumb"]
    d = (Vector(j[3]) - Vector(j[1])).normalized()
    return d.cross(-thumb_nail()).normalized()


def thumb_nail():
    j = JOINTS["thumb"]
    d = (Vector(j[3]) - Vector(j[1])).normalized()
    n = Vector((0.35, -0.55, 0.75))
    return (n - d * n.dot(d)).normalized()


# ---------------------------------------------------------------- look
class Nodes:
    """Short names for making shader nodes."""

    def __init__(self, tree):
        self.tree = tree

    def new(self, kind, **props):
        n = self.tree.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.tree.links.new(a, b)

    def math(self, op, a, b=0.0, c=0.0):
        n = self.new("ShaderNodeMath", operation=op)
        for socket, v in zip(n.inputs, (a, b, c)):
            if isinstance(v, (int, float)):
                socket.default_value = v
            else:
                self.link(v, socket)
        return n.outputs[0]

    def noise(self, at, scale, detail=3.0):
        n = self.new("ShaderNodeTexNoise")
        self.link(at, n.inputs["Vector"])
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, detail
        return next(s for s in n.outputs if s.type == "VALUE")

    def mix(self, k, a, b):
        n = self.new("ShaderNodeMix", data_type="RGBA")
        for socket, v in zip([s for s in n.inputs if s.enabled], (k, a, b)):
            if isinstance(v, tuple):
                socket.default_value = (*v, 1)
            elif isinstance(v, (int, float)):
                socket.default_value = v
            else:
                self.link(v, socket)
        return next(s for s in n.outputs if s.enabled)

    def range(self, v, a, b):
        n = self.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.link(v, n.inputs[0])
        n.inputs[1].default_value, n.inputs[2].default_value = a, b
        return n.outputs[0]


def rich_material(look):
    """The full look with procedural detail. It is only baked, never exported. Returns colour, roughness, metal and height."""
    m = bpy.data.materials.new("rich_" + look)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    n = Nodes(m.node_tree)
    at = n.new("ShaderNodeAttribute", attribute_name="rest").outputs["Vector"]
    split = n.new("ShaderNodeSeparateXYZ")
    n.link(at, split.inputs[0])
    x, y, z = split.outputs
    ribs = lambda v, period: n.math("SINE", n.math("MULTIPLY", v, 2 * math.pi / period))
    grime = n.range(n.noise(at, 55, 5), 0.42, 0.70)
    grain = n.noise(at, 750, 2)
    metal = 0.0
    if look == "glove":
        palm = n.new("ShaderNodeAttribute", attribute_name="palm").outputs["Fac"]
        leather = n.range(palm, 0.49, 0.51)
        seam = n.math("SUBTRACT", 1.0, n.range(n.math("ABSOLUTE", n.math("SUBTRACT", palm, 0.5)), 0.03, 0.10))
        knit = n.math("MULTIPLY", ribs(n.math("ADD", y, z), 0.0019), ribs(n.math("SUBTRACT", y, z), 0.0019))
        creases = n.noise(at, 190, 4)
        color = n.mix(leather, n.mix(grime, (0.042, 0.043, 0.050), (0.062, 0.062, 0.069)), n.mix(grime, (0.026, 0.025, 0.026), (0.048, 0.044, 0.042)))
        color = n.mix(seam, color, (0.009, 0.009, 0.010))
        rough = n.math("SUBTRACT", 0.86, n.math("MULTIPLY", leather, n.math("ADD", 0.22, n.math("MULTIPLY", grime, 0.12))))
        height = n.math("ADD", n.math("MULTIPLY", n.math("SUBTRACT", 1.0, leather), n.math("MULTIPLY", knit, 0.00016)), n.math("MULTIPLY", leather, n.math("ADD", n.math("MULTIPLY", creases, 0.0012), n.math("MULTIPLY", grain, 0.00025))))
        height = n.math("SUBTRACT", height, n.math("MULTIPLY", seam, 0.0006))
    elif look == "sleeve":
        weave = n.math("MULTIPLY", ribs(n.math("ADD", y, n.math("MULTIPLY", z, 0.6)), 0.0042), 0.5)
        hem = n.range(y, SLEEVE[0] - 0.016, SLEEVE[0] - 0.014)
        stitch = n.math("SUBTRACT", 1.0, n.range(n.math("ABSOLUTE", n.math("SUBTRACT", y, SLEEVE[0] - 0.015)), 0.0008, 0.0018))
        color = n.mix(grime, (0.021, 0.019, 0.030), (0.034, 0.030, 0.044))
        color = n.mix(n.math("MULTIPLY", hem, 0.5), color, (0.014, 0.013, 0.017))
        color = n.mix(stitch, color, (0.007, 0.007, 0.009))
        rough = n.math("ADD", 0.78, n.math("MULTIPLY", grime, 0.12))
        height = n.math("ADD", n.math("MULTIPLY", weave, 0.00016), n.math("MULTIPLY", n.noise(at, 60, 4), 0.0035))
        height = n.math("SUBTRACT", height, n.math("MULTIPLY", stitch, 0.0007))
    elif look == "strap":
        color = n.mix(grime, (0.013, 0.013, 0.015), (0.026, 0.025, 0.027))
        rough = n.math("ADD", 0.80, 0.0)
        height = n.math("MULTIPLY", ribs(y, 0.0026), 0.0003)
    else:  # plate: hard shell; pad: rubber on the fingers
        hard = look == "plate"
        geo = n.new("ShaderNodeNewGeometry")
        bevel = n.new("ShaderNodeBevel", samples=6)
        bevel.inputs["Radius"].default_value = 0.0016
        dot = n.new("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        n.link(bevel.outputs[0], dot.inputs[0])
        n.link(geo.outputs["Normal"], dot.inputs[1])
        edge = n.math("MULTIPLY", n.range(n.math("SUBTRACT", 1.0, dot.outputs["Value"]), 0.004, 0.05), n.range(n.noise(at, 260, 4), 0.38, 0.60))
        long = n.new("ShaderNodeVectorMath", operation="MULTIPLY")
        n.link(at, long.inputs[0])
        long.inputs[1].default_value = (1, 0.12, 1.6)
        stretched = long.outputs[0]
        scratch = n.range(n.noise(stretched, 300, 5), 0.66, 0.72)
        wear = n.math("MAXIMUM", edge, n.math("MULTIPLY", scratch, 0.25)) if hard else n.math("MULTIPLY", edge, 0.5)
        base = ((0.034, 0.036, 0.043), (0.050, 0.052, 0.060)) if hard else ((0.016, 0.016, 0.018), (0.027, 0.026, 0.028))
        color = n.mix(wear, n.mix(grime, *base), (0.20, 0.21, 0.23) if hard else (0.06, 0.06, 0.065))
        rough = n.math("SUBTRACT", n.math("ADD", 0.46 if hard else 0.70, n.math("MULTIPLY", grime, 0.18)), n.math("MULTIPLY", wear, 0.12))
        metal = n.math("MULTIPLY", wear, 0.8) if hard else 0.0
        height = n.math("MULTIPLY", grain, 0.00012)
    bump = n.new("ShaderNodeBump")
    bump.inputs["Distance"].default_value = 1.0
    n.link(height, bump.inputs["Height"])
    return m, n, dict(color=color, rough=rough, metal=metal, normal=bump.outputs[0])


def bake(ob, looks):
    """Bakes the rich materials to three textures: colour, normal, and occlusion + roughness + metal. The neon is no texture."""
    scene = bpy.context.scene
    engine = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    size = TEXTURE
    rich = {look: rich_material(look) for look in looks if look != "neon"}
    plain = bpy.data.materials.new("bake_neon")
    plain.use_nodes = True
    target = bpy.data.images.new("bake", size, size, float_buffer=True)
    target.colorspace_settings.name = "Non-Color"
    outs = {}
    for look, (m, n, _) in rich.items():
        out, emit, diff = n.new("ShaderNodeOutputMaterial"), n.new("ShaderNodeEmission"), n.new("ShaderNodeBsdfDiffuse")
        outs[look] = (out, emit, diff)
        n.link(_["normal"], diff.inputs["Normal"])
    for m in [r[0] for r in rich.values()] + [plain]:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = target
        m.node_tree.nodes.active = t
    old = list(ob.data.materials)
    for i, look in enumerate(looks):
        ob.data.materials[i] = rich[look][0] if look in rich else plain
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob

    def run(kind, channel=None, samples=1):
        for look, (m, n, c) in rich.items():
            out, emit, diff = outs[look]
            if channel:
                v = c[channel]
                if isinstance(v, float):
                    for l in list(emit.inputs[0].links):
                        n.tree.links.remove(l)
                    emit.inputs[0].default_value = (v, v, v, 1)
                else:
                    n.link(v, emit.inputs[0])
            n.link((emit if channel else diff).outputs[0], out.inputs[0])
        scene.cycles.samples = samples
        bpy.ops.object.bake(type=kind, margin=6, use_clear=True)
        px = np.empty(size * size * 4, np.float32)
        target.pixels.foreach_get(px)
        return px.reshape(-1, 4)[:, :3].copy()

    color, rough, metal = (run("EMIT", c, 4) for c in ("color", "rough", "metal"))
    normal = run("NORMAL", samples=4)
    scene.world = scene.world or bpy.data.worlds.new("w")
    scene.world.light_settings.distance = 0.03
    ao = run("AO", samples=48)
    images = {}
    color = color * (0.45 + 0.55 * ao)  # the cheap materials have no occlusion map
    srgb = np.where(color <= 0.0031308, color * 12.92, 1.055 * np.clip(color, 0, None) ** (1 / 2.4) - 0.055)
    for name, data, space in (("hand_color", srgb, "sRGB"), ("hand_normal", normal, "Non-Color"), ("hand_orm", np.stack([ao[:, 0], rough[:, 0], metal[:, 0]], 1), "Non-Color")):
        im = bpy.data.images.new(name, size, size)
        im.colorspace_settings.name = space
        im.pixels.foreach_set(np.hstack([np.clip(data, 0, 1), np.ones((len(data), 1))]).astype(np.float32).ravel())
        im.update()
        im.pack()
        images[name] = im
    for i, m in enumerate(old):
        ob.data.materials[i] = m
    for m in [r[0] for r in rich.values()] + [plain]:
        bpy.data.materials.remove(m)
    bpy.data.images.remove(target)
    scene.render.engine = engine
    return images


def occlusion_group():
    """The glTF exporter reads the occlusion map from a node group with this name."""
    name = "glTF Material Output"
    g = bpy.data.node_groups.get(name)
    if not g:
        g = bpy.data.node_groups.new(name, "ShaderNodeTree")
        g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return g


def final_materials(prefix, images):
    m = bpy.data.materials.new(prefix + "hand")
    m.use_nodes = True
    m.use_backface_culling = True
    n = Nodes(m.node_tree)
    b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    tex = {k: n.new("ShaderNodeTexImage", image=im) for k, im in images.items()}
    n.link(tex["hand_color"].outputs[0], b.inputs["Base Color"])
    split = n.new("ShaderNodeSeparateColor")
    n.link(tex["hand_orm"].outputs[0], split.inputs[0])
    n.link(split.outputs[1], b.inputs["Roughness"])
    n.link(split.outputs[2], b.inputs["Metallic"])
    group = n.new("ShaderNodeGroup", node_tree=occlusion_group())
    n.link(split.outputs[0], group.inputs[0])
    normal = n.new("ShaderNodeNormalMap")
    n.link(tex["hand_normal"].outputs[0], normal.inputs["Color"])
    n.link(normal.outputs[0], b.inputs["Normal"])
    glow = bpy.data.materials.new(prefix + "hand_neon")
    glow.use_nodes = True
    glow.use_backface_culling = True
    b = next(x for x in glow.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = b.inputs["Emission Color"].default_value = (*NEON, 1)
    b.inputs["Roughness"].default_value, b.inputs["Emission Strength"].default_value = 0.5, 1.2
    return m, glow


def unwrap(ob, looks):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = ob.data.uv_layers.active.data
    for p in ob.data.polygons:  # the sleeve is big and plain, and the far half of it is never seen
        k = {"sleeve": 0.5, "neon": 0.1}.get(looks[p.material_index], 1)
        for i in p.loop_indices:
            uv[i].uv *= k
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.006)
    bpy.ops.object.mode_set(mode="OBJECT")


# ---------------------------------------------------------------- everything together
def build(collection, prefix, origin):
    """The hand as a skinned mesh, with `origin` (wrist space) at zero. Returns (rig, mesh)."""
    glove = make_glove()
    glove.normal_update()
    tree = BVHTree.FromBMesh(glove)
    glove.verts.index_update()
    P = [v.co.copy() for v in glove.verts]
    high, low = hidden_glove()
    pieces = [Piece("glove", None, P, [tuple(v.index for v in f.verts) for f in glove.faces if not low < f.calc_center_median().y < high]), *make_pieces(tree)]
    edges = np.array([[v.index for v in e.verts] for e in glove.edges])
    names, glove_weights = weights(np.array(P), edges)
    all_faces = [[v.index for v in f.verts] for f in glove.faces]
    palm = [0.5 - 0.5 * (v.normal.x * 1.6 + 0.35) for v in glove.verts]
    glove.free()

    looks = list(dict.fromkeys(p.look for p in pieces))
    verts, faces, slots, W = [], [], [], []
    for piece in pieces:
        start = len(verts)
        verts += piece.verts
        faces += [tuple(start + i for i in f) for f in piece.faces]
        slots += [looks.index(piece.look)] * len(piece.faces)
        if piece.look == "glove":
            W.append(glove_weights)
        elif piece.bone:
            w = np.zeros((len(piece.verts), len(names)))
            w[:, names.index(piece.bone)] = 1
            W.append(w)
        else:
            W.append(np.array([borrow(tree, pieces[0], all_faces, glove_weights, p) for p in (piece.verts if piece.look == "strap" else [piece.verts[0]] * len(piece.verts))]))  # the buckle does not bend: it all moves as its middle
    W = np.vstack(W)

    me = bpy.data.meshes.new(prefix + "hand_mesh")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    rest = me.attributes.new("rest", "FLOAT_VECTOR", "POINT")
    rest.data.foreach_set("vector", np.array(verts, np.float32).ravel())
    side = me.attributes.new("palm", "FLOAT", "POINT")
    side.data.foreach_set("value", np.array(palm + [0.0] * (len(verts) - len(palm)), np.float32))
    me.transform(Matrix.Translation(-Vector(origin)))
    for _ in looks:
        me.materials.append(None)
    me.polygons.foreach_set("material_index", slots)
    ob = bpy.data.objects.new(prefix + "hand_mesh", me)
    collection.objects.link(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    # every piece is an open sheet or a tube: turn it by what it should face
    done = 0
    bm.faces.ensure_lookup_table()
    for piece in pieces:
        fs = bm.faces[done : done + len(piece.faces)]
        done += len(piece.faces)
        middle = sum((f.calc_center_median() for f in fs), Vector()) / len(fs)
        if piece.look == "glove":
            continue
        closed = piece.look in ("sleeve", "strap")
        score = 0
        for f in fs:
            f.normal_update()
            c = f.calc_center_median() + Vector(origin)
            out = Vector((c.x, 0, c.z)) if closed or piece.bone == "forearm" else (Vector((1, 0, 0)) if not (piece.bone or "").startswith("thumb") else thumb_nail())
            score += f.normal.dot(out) * f.calc_area()
        if score < 0:
            bmesh.ops.reverse_faces(bm, faces=fs)
    bm.to_mesh(me)
    bm.free()
    me.update()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    unwrap(ob, looks)
    images = bake(ob, looks)
    main, glow = final_materials(prefix, images)
    slot = np.array([1 if looks[i] == "neon" else 0 for i in slots])
    me.materials.clear()
    me.materials.append(main)
    me.materials.append(glow)
    me.polygons.foreach_set("material_index", slot)
    me.attributes.remove(me.attributes["rest"])
    me.attributes.remove(me.attributes["palm"])

    for i, name in enumerate(names):
        group = ob.vertex_groups.new(name=name)
        for v in np.nonzero(W[:, i] > 1e-4)[0]:
            group.add([int(v)], float(W[v, i]), "REPLACE")

    o = lambda p: Vector(p) - Vector(origin)
    bones = {"hand": (o((0, 0, 0)), o((0, 0.09, 0)), None), "forearm": (o((0, 0, 0)), o((0, -0.27, 0)), "hand")}
    for finger, j in JOINTS.items():
        for i in range(3):
            bones[f"{finger}_{i + 1}"] = (o(j[i]), o(j[i + 1]), f"{finger}_{i}" if i else "hand")
    arm = bpy.data.armatures.new(prefix + "hand")
    rig = bpy.data.objects.new(prefix + "hand_rig", arm)
    collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (head, tail, parent) in bones.items():
        eb = arm.edit_bones.new(name)
        eb.head, eb.tail = head, tail
        if parent:
            eb.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    print("hand:", sum(len(p.vertices) - 2 for p in me.polygons), "triangles")
    return rig, ob
