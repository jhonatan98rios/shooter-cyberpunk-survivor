"""Tools to model a detailed weapon: solid pieces, cuts and baked textures. The weapons are in guns.py.

Gun space, metres: +Y the barrel, +Z up, +X right, origin at the centre of the main handle.
A piece is a closed bmesh. Make it (prof, beam, lathe, loft, box), cut it (cut), then add it to a Kit with a look:
    metal    dark coated metal, bright where the edges are worn
    dark     the same, almost black
    polymer  grippy plastic
    rubber   butt pad
    steel    bare steel: barrel, screws
    shell    dull red plastic: cartridges, the tip of a missile
    glass    a lens
    neon     the glowing strip; it has no texture
"""
import math

import bmesh
import bpy
import numpy as np
from bpy_extras.mesh_utils import mesh_linked_uv_islands
from mathutils import Matrix, Vector

from baking import Nodes, bake, textured_material

ROUND = 0.0007  # m: edges look this round, in the normal map only
FAR_SIDE = 0.55  # texture scale of what faces right, down or forward: the player hardly sees it


# ---------------------------------------------------------------- pieces
def chamfer(bm, edges, width, segments=1):
    if width:
        bmesh.ops.bevel(bm, geom=list(edges), offset=width, segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True)


def extrude(points, a, b, to3d, rim, corner):
    """A flat outline made solid between a and b. rim: chamfer around both faces. corner: rounds the outline."""
    bm = bmesh.new()
    ends = [[bm.verts.new(to3d(p, t)) for p in points] for t in (a, b)]
    n = len(points)
    for end in ends:
        bm.faces.new(end)
    along = []
    for i in range(n):
        f = bm.faces.new((ends[0][i], ends[0][(i + 1) % n], ends[1][(i + 1) % n], ends[1][i]))
        along.append(next(e for e in f.edges if set(e.verts) == {ends[0][i], ends[1][i]}))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    chamfer(bm, along, corner, 2)
    axis = (to3d(points[0], b) - to3d(points[0], a)).normalized()
    bm.normal_update()
    flat = [f for f in bm.faces if abs(f.normal.dot(axis)) > 0.99]
    chamfer(bm, {e for f in flat for e in f.edges}, rim)
    return bm


def prof(points, width, rim=0.002, corner=0.0, x=0.0):
    """A side view, (y, z) points, `width` thick across."""
    return extrude(points, x - width / 2, x + width / 2, lambda p, t: Vector((t, p[0], p[1])), rim, corner)


def beam(points, y0, y1, rim=0.002, corner=0.0):
    """A cross-section, (x, z) points, drawn out along the barrel."""
    return extrude(points, y0, y1, lambda p, t: Vector((p[0], t, p[1])), rim, corner)


def box(a, b, rim=0.0):
    (x0, y0, z0), (x1, y1, z1) = a, b
    return prof([(y0, z0), (y1, z0), (y1, z1), (y0, z1)], abs(x1 - x0), rim, 0, (x0 + x1) / 2)


def ribbon(path, thick, width, rim=0.0008):
    """A bent strip: (y, z) points along its middle."""
    P = [Vector(p) for p in path]
    left, right = [], []
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        side = Vector((-d.y, d.x)) * thick / 2
        left.append(tuple(p + side))
        right.append(tuple(p - side))
    return prof(left + right[::-1], width, rim)


def lathe(points, x=0.0, y=0.0, z=0.0, axis="Y", n=16):
    """A turned part: (along, radius) points, from the axis back to the axis (radius 0 at both ends)."""
    bm = bmesh.new()
    at = {"X": lambda a, u, v: (x + a, y + u, z + v), "Y": lambda a, u, v: (x + u, y + a, z + v), "Z": lambda a, u, v: (x + u, y + v, z + a)}[axis]
    rings = []
    for a, r in points:
        if r == 0:
            rings.append([bm.verts.new(at(a, 0, 0))])
        else:
            rings.append([bm.verts.new(at(a, r * math.cos(t), r * math.sin(t))) for t in ((i + 0.5) * 2 * math.pi / n for i in range(n))])
    for p, q in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            vs = list(dict.fromkeys((p[i % len(p)], p[j % len(p)], q[j % len(q)], q[i % len(q)])))
            if len(vs) > 2:
                bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def loft(sections, n=14, power=2.6):
    """A grip: rounded cross-sections (y, z, width, depth) from the bottom to the top."""
    bm = bmesh.new()
    rings = []
    for y, z, w, d in sections:
        ring = []
        for i in range(n):
            t = i * 2 * math.pi / n
            c, s = math.cos(t), math.sin(t)
            ring.append(bm.verts.new((w / 2 * math.copysign(abs(c) ** (2 / power), c), y + d / 2 * math.copysign(abs(s) ** (2 / power), s), z)))
        rings.append(ring)
    for p, q in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def screw(side, x, y, z, r=0.0032, h=0.0009):
    """A hex screw on the side of the gun. side: 1 right, -1 left. x: the surface it sits on."""
    s = side
    return lathe([(-0.001 * s, 0), (-0.001 * s, r), (h * s, r), (h * s, r * 0.52), (h * 0.1 * s, r * 0.46), (h * 0.1 * s, 0)], x, y, z, "X", 6)


def cut(bm, *cutters):
    """Takes the cutters out of a piece."""
    scene = bpy.context.scene
    obs = []
    for b in (bm, *cutters):
        me = bpy.data.meshes.new("cut")
        b.to_mesh(me)
        b.free()
        obs.append(bpy.data.objects.new("cut", me))
        scene.collection.objects.link(obs[-1])
    for tool in obs[1:]:
        m = obs[0].modifiers.new("cut", "BOOLEAN")
        m.operation, m.object, m.solver = "DIFFERENCE", tool, "EXACT"
    bpy.context.view_layer.update()
    out = bmesh.new()
    out.from_mesh(obs[0].evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
    for ob in obs:
        me = ob.data
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(out, verts=out.verts, dist=1e-5)
    bmesh.ops.dissolve_limit(out, angle_limit=0.01, verts=out.verts, edges=out.edges)
    return out


def outline(bm):
    """The side view of a piece: loops around everything that faces right. Loops around holes run the other way."""
    bm.normal_update()
    front = {f for f in bm.faces if f.normal.x > 0.05}
    after = {}
    for f in front:
        for loop in f.loops:
            if not any(g in front for g in loop.edge.link_faces if g is not f):
                after.setdefault(loop.vert, []).append(loop.link_loop_next.vert)
    loops = []
    while after:
        start = v = next(iter(after))
        path = []
        while v in after:
            path.append((v.co.y, v.co.z))
            to = after[v].pop()
            if not after[v]:
                del after[v]
            v = to
            if v is start:
                break
        loops.append(path)
    return loops


# ---------------------------------------------------------------- the weapon
class Kit:
    """Collects pieces into one mesh, which `object` makes with its textures (`texture` px wide).
    Pieces added while `part` is set become a child object with that name, which the game can move. All share the textures.
    pivots[part] = (its centre as modelled, where it sits in the weapon): for a part that turns, or is modelled away from
    the body so the body does not darken it."""

    def __init__(self, texture=1024):
        self.texture = texture
        self.part = ""
        self.pivots = {}
        self.pieces = []
        self.outlines = []  # side views, (y, z) loops, for the icon

    def add(self, look, *pieces):
        for bm in pieces:
            bm.verts.index_update()
            verts = [v.co.copy() for v in bm.verts]
            self.pieces.append((look, verts, [tuple(v.index for v in f.verts) for f in bm.faces], self.part))
            self.outlines += outline(bm)
            bm.free()

    def object(self, name, collection, prefix, neon):
        looks = list(dict.fromkeys(piece[0] for piece in self.pieces))
        parts = list(dict.fromkeys(["", *(piece[3] for piece in self.pieces)]))
        verts, faces, slots, owner = [], [], [], []
        for look, v, f, part in self.pieces:
            start = len(verts)
            verts += v
            faces += [tuple(start + i for i in q) for q in f]
            slots += [looks.index(look)] * len(f)
            owner += [parts.index(part)] * len(f)
        me = bpy.data.meshes.new(prefix + name)
        me.from_pydata([tuple(v) for v in verts], [], faces)
        for _ in looks:
            me.materials.append(None)
        me.polygons.foreach_set("material_index", slots)
        me.attributes.new("part", "INT", "FACE").data.foreach_set("value", owner)
        ob = bpy.data.objects.new(prefix + name, me)
        collection.objects.link(ob)
        shade(ob)
        unwrap(ob, looks)
        me.attributes.new("rest", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", np.array([v.co for v in me.vertices], np.float32).ravel())
        images = bake(ob, looks, rich_material, name, self.texture, 0.025)
        slot = [1 if looks[p.material_index] == "neon" else 0 for p in me.polygons]
        me.materials.clear()
        me.materials.append(textured_material(prefix + name, images))
        me.materials.append(neon)
        me.polygons.foreach_set("material_index", slot)
        me.attributes.remove(me.attributes["rest"])
        for i, part in list(enumerate(parts))[::-1]:  # the body last: it is what the others are cut from
            piece = ob
            if part:
                piece = bpy.data.objects.new(prefix + part, me.copy())
                collection.objects.link(piece)
                piece.parent = ob
            keep_part(piece.data, i)
            if part in self.pivots:
                centre, place = self.pivots[part]
                piece.data.transform(Matrix.Translation(-Vector(centre)))
                piece.location = place
        return ob


def keep_part(me, i):
    bm = bmesh.new()
    bm.from_mesh(me)
    layer = bm.faces.layers.int["part"]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layer] != i], context="FACES")
    bm.to_mesh(me)
    bm.free()
    me.attributes.remove(me.attributes["part"])


def select(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def shade(ob):
    """Smooth over the chamfers, flat on the big faces, sharp at real corners. In triangles, as the game draws it."""
    me = ob.data
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(50))
    select(ob)
    m = ob.modifiers.new("n", "WEIGHTED_NORMAL")
    m.keep_sharp, m.weight = True, 80
    m = ob.modifiers.new("t", "TRIANGULATE")
    m.keep_custom_normals = True
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def unwrap(ob, looks):
    me = ob.data
    select(ob)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = me.uv_layers.active.data
    for island in mesh_linked_uv_islands(me):
        ps = [me.polygons[i] for i in island]
        n = sum((p.normal * p.area for p in ps), Vector()).normalized()
        k = FAR_SIDE if max(n.x, -n.z, n.y) > 0.6 else 1
        if looks[ps[0].material_index] == "neon":
            k = 0.05
        for p in ps:
            for i in p.loop_indices:
                uv[i].uv *= k
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")


def rich_material(look):
    """The full look with procedural detail. It is only baked, never exported."""
    m = bpy.data.materials.new("rich_" + look)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    n = Nodes(m.node_tree)
    at = n.new("ShaderNodeAttribute", attribute_name="rest").outputs["Vector"]
    geo = n.new("ShaderNodeNewGeometry")

    def edge(radius, a, b):  # 1 on the edges, broken up by noise
        bevel = n.new("ShaderNodeBevel", samples=8)
        bevel.inputs["Radius"].default_value = radius
        dot = n.new("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        n.link(bevel.outputs[0], dot.inputs[0])
        n.link(geo.outputs["Normal"], dot.inputs[1])
        return n.math("MULTIPLY", n.range(n.math("SUBTRACT", 1.0, dot.outputs["Value"]), 0.01, 0.10), n.range(n.noise(at, 170, 5), a, b))

    def stretched(x, y, z):
        v = n.new("ShaderNodeVectorMath", operation="MULTIPLY")
        n.link(at, v.inputs[0])
        v.inputs[1].default_value = (x, y, z)
        return v.outputs[0]

    grime = n.range(n.noise(at, 38, 6), 0.40, 0.68)
    grain = n.noise(at, 900, 2)
    if look in ("metal", "dark"):
        scratch = n.range(n.noise(stretched(1, 0.10, 1.4), 240, 5), 0.67, 0.72)
        wear = n.math("MAXIMUM", edge(0.0014, 0.30, 0.52), n.math("MULTIPLY", scratch, 0.35))
        base = ((0.128, 0.135, 0.158), (0.152, 0.160, 0.186)) if look == "metal" else ((0.030, 0.032, 0.039), (0.046, 0.048, 0.057))
        color = n.mix(wear, n.mix(grime, *base), (0.42, 0.43, 0.46) if look == "metal" else (0.24, 0.25, 0.28))
        rough = n.math("SUBTRACT", n.math("ADD", 0.40, n.math("MULTIPLY", grime, 0.20)), n.math("MULTIPLY", wear, 0.14))
        metal = n.math("ADD", 0.45, n.math("MULTIPLY", wear, 0.45))
        height = n.math("SUBTRACT", n.math("MULTIPLY", grain, 0.00006), n.math("MULTIPLY", scratch, 0.00010))
    elif look == "steel":
        lines = n.noise(stretched(1, 0.05, 1), 700, 3)
        heat = n.range(n.noise(at, 24, 4), 0.35, 0.70)
        color = n.mix(edge(0.0009, 0.30, 0.55), n.mix(heat, (0.085, 0.086, 0.095), (0.150, 0.148, 0.155)), (0.46, 0.46, 0.48))
        rough = n.math("ADD", 0.26, n.math("MULTIPLY", heat, 0.16))
        metal = 0.85
        height = n.math("MULTIPLY", lines, 0.00006)
    elif look == "polymer":
        dots = n.new("ShaderNodeTexVoronoi")
        n.link(at, dots.inputs["Vector"])
        dots.inputs["Scale"].default_value = 560
        stipple = n.range(dots.outputs["Distance"], 0.10, 0.55)
        color = n.mix(edge(0.0010, 0.42, 0.66), n.mix(grime, (0.020, 0.021, 0.025), (0.034, 0.034, 0.039)), (0.085, 0.086, 0.095))
        rough = n.math("ADD", 0.62, n.math("MULTIPLY", grime, 0.16))
        metal = 0.0
        height = n.math("MULTIPLY", stipple, -0.00010)
    elif look == "shell":
        color = n.mix(edge(0.0010, 0.40, 0.62), n.mix(grime, (0.150, 0.018, 0.022), (0.210, 0.030, 0.032)), (0.36, 0.14, 0.13))
        rough, metal = 0.50, 0.0
        height = n.math("MULTIPLY", grain, 0.00006)
    elif look == "glass":
        color = n.mix(grime, (0.010, 0.030, 0.050), (0.014, 0.044, 0.070))
        rough, metal = 0.08, 0.6
        height = n.math("MULTIPLY", grain, 0.0)
    else:  # rubber
        color = n.mix(grime, (0.010, 0.010, 0.012), (0.022, 0.021, 0.022))
        rough, metal = 0.85, 0.0
        height = n.math("MULTIPLY", grain, 0.0002)
    soft = n.new("ShaderNodeBevel", samples=8)
    soft.inputs["Radius"].default_value = ROUND
    bump = n.new("ShaderNodeBump")
    bump.inputs["Distance"].default_value = 1.0
    n.link(height, bump.inputs["Height"])
    n.link(soft.outputs[0], bump.inputs["Normal"])
    return m, n, dict(color=color, rough=rough, metal=metal, normal=bump.outputs[0])
