"""Houses of the suburb: inherited, more than 50 years old. Flat slab, water tank, porch.

House01: one floor, beige. House02: the same house in white, with a second floor and a balcony over the porch.
House03: 4 m wide, 14 m deep, three floors that lean to one side, the last one of bare brick, never finished.
Market01: a small shop, the owner lives above it. One LED strip over a painted sign, nothing else.
Workshop01: the same building as a workshop for tires and repairs, with a broken car half out of it. The car is part of the model.
Run inside Blender (exec, or the text editor), then build("House02") and, for the pictures, stage("House02"). Each house
has its own scene of the same name; no other is touched.
Units: metres. Front towards -Y, x along the street, ground at z = 0. The look is procedural and has to be baked for the game.
"""
import math
import random
import bpy
import bmesh
from types import SimpleNamespace
from mathutils import Matrix, Vector

W, D = 13.0, 9.0          # of the walls of House01 and House02
X0, X1 = -W / 2, W / 2
XP = -0.8                 # left of it the bedrooms, right of it the porch
PORCH = 2.2               # how deep the porch is
FLOOR, CEIL, ROOF = 0.18, 3.05, 3.3  # of the ground floor; ROOF is the top of its slab
STOREY = 3.05             # what a second floor adds
OVER = 0.35               # the slab reaches past the walls
PARAPET = 0.4

# paint, dirt on it; shift: moves the stains, so that two houses do not have the same ones; lit: windows with a light on, (floor, number)
HOUSES = {
    "House01": {"floors": 1, "paint": (0.62, 0.49, 0.33), "dirt": (0.13, 0.10, 0.07), "shift": 0, "lit": {(0, 0)}},
    "House02": {"floors": 2, "paint": (0.74, 0.73, 0.69), "dirt": (0.13, 0.12, 0.10), "shift": 37, "lit": {(0, 1), (1, 0)}},
    "House03": {"floors": 3, "paint": (0.30, 0.43, 0.36), "dirt": (0.09, 0.09, 0.07), "shift": 81, "lit": {(1, 0), (2, 1)}, "shape": "narrow"},
    "Market01": {"floors": 2, "paint": (0.66, 0.43, 0.12), "dirt": (0.12, 0.09, 0.06), "shift": 143, "lit": {(1, 0)}, "shape": "market",
                 "sign": ("ZÉ'S MARKET", 0.5, (0.05, 0.15, 0.10)), "led": ((0.3, 1, 0.6), (0.16, 1.0, 0.45)), "card": ("NO CREDIT TODAY\nTRY TOMORROW", 0.095), "banner": ("NOT FOR SALE", 0.27)},
    "Workshop01": {"floors": 2, "paint": (0.17, 0.27, 0.40), "dirt": (0.06, 0.055, 0.05), "shift": 211, "lit": {(1, 1)}, "shape": "workshop",
                   "sign": ("TONHO'S TIRES & REPAIR", 0.4, (0.24, 0.035, 0.025)), "led": ((1, 0.6, 0.25), (1.0, 0.36, 0.06)), "card": ("IF IT ROLLS\nWE FIX IT", 0.15), "banner": ("WE ARE STAYING", 0.24)},
}


def kit(NAME):
    """An empty scene for the house, its materials and the mesh helpers."""
    spec = HOUSES[NAME]
    floors = spec["floors"]
    PRE = NAME[0] + str(int(NAME[-2:])) + "_"
    TOP_CEIL, TOP = CEIL + (floors - 1) * STOREY, ROOF + (floors - 1) * STOREY

    scene = bpy.data.scenes.get(NAME) or bpy.data.scenes.new(NAME)
    for o in list(scene.collection.all_objects):
        if not o.name.startswith(("Stage", "Cam")):
            bpy.data.objects.remove(o, do_unlink=True)
    for m in [m for m in bpy.data.materials if m.name.startswith(PRE)]:
        bpy.data.materials.remove(m)
    bpy.context.window.scene = scene

    # ---- materials ----
    def material(name, color, rough=0.8, metal=0.0, emit=None, wear=None, brick=False):
        """wear: (color of the dirt, how much of it, color under the paint or None)"""
        m = bpy.data.materials.new(PRE + name)
        m.use_nodes = True
        t = m.node_tree
        p = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
        p.inputs["Base Color"].default_value = (*color, 1)
        p.inputs["Roughness"].default_value = rough
        p.inputs["Metallic"].default_value = metal
        if emit:
            p.inputs["Emission Color"].default_value = (*emit[0], 1)
            p.inputs["Emission Strength"].default_value = emit[1]
        if not wear:
            return m
        N, L = t.nodes.new, t.links.new
        pos = N("ShaderNodeNewGeometry").outputs["Position"]
        xyz = N("ShaderNodeSeparateXYZ")
        L(pos, xyz.inputs[0])
        if spec["shift"]:
            moved = N("ShaderNodeVectorMath"); moved.inputs[1].default_value = (spec["shift"], 0, 0)
            L(pos, moved.inputs[0])
            pos = moved.outputs[0]

        def noise(scale, stretch=(1, 1, 1), detail=5):
            v = N("ShaderNodeVectorMath"); v.operation = "MULTIPLY"; v.inputs[1].default_value = stretch
            L(pos, v.inputs[0])
            n = N("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = detail
            L(v.outputs[0], n.inputs["Vector"])
            return n.outputs[0]

        def ramp(value, a, b, lo=0.0, hi=1.0):
            r = N("ShaderNodeMapRange"); r.interpolation_type = "SMOOTHSTEP"
            for k, x in zip(("From Min", "From Max", "To Min", "To Max"), (a, b, lo, hi)):
                r.inputs[k].default_value = x
            L(value, r.inputs["Value"])
            return r.outputs[0]

        def math_(op, a, b):
            n = N("ShaderNodeMath"); n.operation = op; n.use_clamp = op != "LESS_THAN"
            for i, x in enumerate((a, b)):
                if isinstance(x, (int, float)): n.inputs[i].default_value = x
                else: L(x, n.inputs[i])
            return n.outputs[0]

        def mix(fac, a, b):
            n = N("ShaderNodeMix"); n.data_type = "RGBA"
            L(fac, n.inputs[0])
            for i, x in ((6, a), (7, b)):
                if isinstance(x, tuple): n.inputs[i].default_value = (*x, 1)
                else: L(x, n.inputs[i])
            return n.outputs[2]

        if brick:  # rows along x or y, whichever way the wall runs
            along = math_("ADD", xyz.outputs[0], xyz.outputs[1]); along.node.use_clamp = False
            v = N("ShaderNodeCombineXYZ"); L(along, v.inputs[0]); L(xyz.outputs[2], v.inputs[1])
            b = N("ShaderNodeTexBrick")
            for k, x in (("Scale", 1), ("Brick Width", 0.3), ("Row Height", 0.2), ("Mortar Size", 0.011), ("Mortar Smooth", 0.2), ("Bias", 0),
                         ("Color1", (*color, 1)), ("Color2", (*(c * 0.62 for c in color), 1)), ("Mortar", (0.30, 0.28, 0.25, 1))):
                b.inputs[k].default_value = x
            L(v.outputs[0], b.inputs["Vector"])
            color, faded = b.outputs[0], mix(ramp(noise(0.9), 0.2, 0.8), b.outputs[0], (0.25, 0.13, 0.08))
        else:
            faded = tuple(c * 0.84 for c in color)
        dirt, much, under = wear
        z = xyz.outputs[2]
        col = mix(ramp(noise(0.9), 0.35, 0.7), color, faded)  # the paint has faded unevenly
        under_slab = ramp(z, TOP_CEIL - 1.85, TOP_CEIL, 0.0, 1.0)
        for up in (k * STOREY for k in range(floors - 1)):  # and under the slabs between the floors
            under_slab = math_("ADD", under_slab, math_("MULTIPLY", ramp(z, 1.2 + up, CEIL + up), math_("LESS_THAN", z, ROOF + up)))
        streaks = math_("MULTIPLY", ramp(noise(3.2, (1, 1, 0.09)), 0.47, 0.72), under_slab)  # rain from the slab
        splash = math_("MULTIPLY", ramp(z, 1.0, 0.1), ramp(noise(2.0), 0.25, 0.65))  # damp from the ground
        col = mix(math_("MULTIPLY", math_("ADD", streaks, splash), much), col, dirt)
        if under:
            low = ramp(z, 1.3, 0.2, 0.0, 0.11)
            peel = ramp(math_("ADD", noise(1.5, detail=9), low), 0.665, 0.675)
            col = mix(peel, col, under)
        L(col, p.inputs["Base Color"])
        bump = N("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.12; bump.inputs["Distance"].default_value = 0.02
        L(noise(45), bump.inputs["Height"])
        L(bump.outputs[0], p.inputs["Normal"])
        return m

    WALL = material("wall", spec["paint"], 0.9, wear=(spec["dirt"], 0.6, (0.36, 0.33, 0.29)))
    CONCRETE = material("concrete", (0.40, 0.385, 0.36), 0.92, wear=((0.09, 0.085, 0.075), 0.65, None))
    RED = material("floor", (0.27, 0.065, 0.04), 0.45, wear=((0.10, 0.05, 0.04), 0.5, None))  # red waxed cement
    WOOD = material("wood", (0.16, 0.07, 0.03), 0.55)
    FRAME = material("frame", (0.62, 0.61, 0.58), 0.4, 0.3)
    IRON = material("iron", (0.05, 0.045, 0.045), 0.6, 0.6)
    GLASS = material("glass", (0.025, 0.035, 0.045), 0.08)
    CURTAIN = material("lit", (0.5, 0.3, 0.14), 0.3, emit=((1.0, 0.55, 0.22), 0.9))
    TANK = material("tank", (0.03, 0.14, 0.34), 0.5)
    PVC = material("pvc", (0.55, 0.53, 0.48), 0.6)
    METAL = material("metal", (0.35, 0.35, 0.36), 0.45, 0.8)
    LAMP = material("lamp", (1, 0.8, 0.5), 0.4, emit=((1.0, 0.7, 0.35), 9))

    # ---- mesh helpers: one object per part ----
    def add(name, bm, mat, smooth=False):
        # a face with no neighbour already looks the right way, and Blender would only guess
        bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if any(len(e.link_faces) > 1 for e in f.edges)])
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me); bm.free()
        if smooth:
            for f in me.polygons: f.use_smooth = len(f.vertices) == 4
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        scene.collection.objects.link(o)
        return o

    def boxes(name, mat, items):
        """items: (x0, x1, y0, y1, z0, z1)"""
        bm = bmesh.new()
        for x0, x1, y0, y1, z0, z1 in items:
            v = [bm.verts.new((x, y, z)) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
            for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
                bm.faces.new([v[i] for i in f])
        return add(name, bm, mat)

    def tube(bm, a, b, r, seg=8, r2=None):
        a, b = Vector(a), Vector(b)
        q = (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
        q.translation = (a + b) / 2
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=(b - a).length, matrix=q)

    # A wall seen from outside: u runs to the right, n points out. Holes get reveals of 0.16 m and a window or a door.
    DEEP = 0.16
    wall_bm = bmesh.new()
    parts = {"frame": [], "iron": [], "glass": [], "lit": [], "sill": [], "wood": [], "metal": []}

    def wall(origin, u, length, holes, z0=0.0, z1=CEIL, bm=None):
        n = (u[1], -u[0])

        def at(a, z, out=0.0):
            return (origin[0] + u[0] * a + n[0] * out, origin[1] + u[1] * a + n[1] * out, z)

        def quad(*p):
            to = bm or wall_bm
            to.faces.new([to.verts.new(q) for q in p])

        def block(kind, a0, a1, h0, h1, o0, o1):
            p, q = at(a0, h0, o0), at(a1, h1, o1)
            parts[kind].append((min(p[0], q[0]), max(p[0], q[0]), min(p[1], q[1]), max(p[1], q[1]), h0, h1))

        us = sorted({0, length, *(x for h in holes for x in h[1:3])})
        zs = sorted({z0, z1, *(x for h in holes for x in h[3:5])})
        for a0, a1 in zip(us, us[1:]):
            for h0, h1 in zip(zs, zs[1:]):
                if not any(h[1] <= a0 and a1 <= h[2] and h[3] <= h0 and h1 <= h[4] for h in holes):
                    quad(at(a0, h0), at(a1, h0), at(a1, h1), at(a0, h1))
        for kind, a0, a1, h0, h1 in holes:
            for p, q in (((a0, h0), (a1, h0)), ((a1, h0), (a1, h1)), ((a1, h1), (a0, h1)), ((a0, h1), (a0, h0))):
                quad(at(*p), at(*q), at(*q, -DEEP), at(*p, -DEEP))
            if kind == "open":
                continue
            f = 0.05
            if kind == "door":
                block("frame", a0, a0 + f, h0, h1, -DEEP, -0.04); block("frame", a1 - f, a1, h0, h1, -DEEP, -0.04)
                block("frame", a0 + f, a1 - f, h1 - f, h1, -DEEP, -0.04)
                block("wood", a0 + f, a1 - f, h0, h1 - f, -DEEP, -0.10)
                mid = (a0 + a1) / 2
                for b0, b1 in ((a0 + 0.15, mid - 0.04), (mid + 0.04, a1 - 0.15)):  # raised panels
                    for c0, c1 in ((h0 + 0.18, h0 + 0.92), (h0 + 1.08, h1 - 0.2)):
                        block("wood", b0, b1, c0, c1, -0.10, -0.08)
                block("metal", a1 - 0.16, a1 - 0.12, h0 + 0.93, h0 + 1.07, -0.10, -0.05)
                block("metal", a1 - 0.27, a1 - 0.12, h0 + 0.99, h0 + 1.02, -0.05, -0.03)
                continue
            block("lit" if kind == "lit" else "glass", a0, a1, h0, h1, -DEEP, -0.13)
            for b0, b1, c0, c1 in ((a0, a0 + f, h0, h1), (a1 - f, a1, h0, h1), (a0 + f, a1 - f, h0, h0 + f), (a0 + f, a1 - f, h1 - f, h1)):
                block("frame", b0, b1, c0, c1, -0.13, -0.07)
            panes = max(1, round((a1 - a0) / 0.6))
            for i in range(1, panes):
                c = a0 + (a1 - a0) * i / panes
                block("frame", c - 0.02, c + 0.02, h0 + f, h1 - f, -0.13, -0.08)
            block("sill", a0 - 0.08, a1 + 0.08, h0 - 0.07, h0, -DEEP, 0.07)
            # iron grille in front of the glass
            bars = max(2, round((a1 - a0) / 0.14))
            for i in range(1, bars):
                c = a0 + (a1 - a0) * i / bars
                block("iron", c - 0.008, c + 0.008, h0, h1, -0.045, -0.029)
            for c in (h0 + 0.12, (h0 + h1) / 2, h1 - 0.12):
                block("iron", a0, a1, c - 0.012, c + 0.012, -0.029, -0.021)

    def finish_walls():
        add("Walls", wall_bm, WALL)
        for kind, mat in (("frame", FRAME), ("iron", IRON), ("glass", GLASS), ("lit", CURTAIN), ("sill", CONCRETE), ("wood", WOOD), ("metal", METAL)):
            boxes(kind.capitalize(), mat, parts[kind])

    def railing(path, f0, f1):
        """Bars along a path of points, with a rail at the bottom and at the top."""
        rail = []
        for (px, py), (qx, qy) in zip(path, path[1:]):
            n = round((abs(qx - px) + abs(qy - py)) / 0.13)
            rail += [(px + (qx - px) * i / n - 0.008, px + (qx - px) * i / n + 0.008, py + (qy - py) * i / n - 0.008, py + (qy - py) * i / n + 0.008, f0, f1) for i in range(1, n + 1)]
            gx, gy = (0, 0.02) if py == qy else (0.02, 0)
            rail += [(min(px, qx) - gx, max(px, qx) + gx, min(py, qy) - gy, max(py, qy) + gy, h, h + 0.04) for h in (f0 + 0.08, f1)]
        boxes("Railing", IRON, rail)

    def text(name, words, mat, size, x, y, z, tilt=0.0):
        """Flat letters on a wall that faces the street, centred on x."""
        c = bpy.data.curves.new(name, "FONT")
        c.body, c.size, c.align_x, c.align_y, c.resolution_u = words, size, "CENTER", "CENTER", 2
        o = bpy.data.objects.new(name, c)
        scene.collection.objects.link(o)
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(o); bpy.data.curves.remove(c)
        for v in me.vertices:
            u, h = v.co.x * math.cos(tilt) - v.co.y * math.sin(tilt), v.co.x * math.sin(tilt) + v.co.y * math.cos(tilt)
            v.co = (x + u, y, z + h)
        me.materials.clear(); me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        scene.collection.objects.link(o)

    def water_tank(tx, ty, z):
        bm = bmesh.new()
        tube(bm, (tx, ty, z), (tx, ty, z + 0.85), 0.70, 24, 0.84)
        tube(bm, (tx, ty, z + 0.85), (tx, ty, z + 0.93), 0.90, 24)       # rim of the lid
        tube(bm, (tx, ty, z + 0.93), (tx, ty, z + 1.08), 0.88, 24, 0.35)  # lid
        tube(bm, (tx, ty, z + 1.08), (tx, ty, z + 1.13), 0.2, 12)
        for h in (0.3, 0.58):
            r = 0.70 + 0.14 * h / 0.85
            tube(bm, (tx, ty, z + h - 0.02), (tx, ty, z + h + 0.02), r + 0.02, 24)
        add("Water_tank", bm, TANK, smooth=True)

    return SimpleNamespace(**{k: v for k, v in locals().items() if k != "NAME"})


def build(NAME):
    k = kit(NAME)
    {"wide": wide, "narrow": narrow, "market": market, "workshop": workshop}[HOUSES[NAME].get("shape", "wide")](k)
    own = [o for o in k.scene.collection.objects if not o.name.startswith(("Stage", "Cam"))]
    print(NAME, "objects", len(own), "triangles", sum(len(p.vertices) - 2 for o in own for p in o.data.polygons))
    return own


def wide(kit):
    """House01 and House02."""
    spec, floors, TOP_CEIL, TOP = kit.spec, kit.floors, kit.TOP_CEIL, kit.TOP
    wall, boxes, tube, add = kit.wall, kit.boxes, kit.tube, kit.add
    WALL, CONCRETE, RED, IRON, PVC, METAL, LAMP = kit.WALL, kit.CONCRETE, kit.RED, kit.IRON, kit.PVC, kit.METAL, kit.LAMP
    for k in range(floors):
        z0 = ROOF + (k - 1) * STOREY if k else 0.0
        z1 = CEIL + k * STOREY
        F = z0 + (0.05 if k else FLOOR)
        pane = lambda i: "lit" if (k, i) in spec["lit"] else "glass"
        wall((X0, 0), (1, 0), XP - X0, [(pane(0), 1.65, 4.05, F + 1.0, F + 2.2)], z0, z1)  # bedroom, to the street
        wall((XP, 0), (0, 1), PORCH, [], z0, z1)  # side of the porch
        wall((XP, PORCH), (1, 0), X1 - XP, [("door", 0.7, 1.65, F, F + 2.15), (pane(1), 2.9, 5.9, F + 0.85, F + 2.2)], z0, z1)  # door and living room
        wall((X1, PORCH), (0, 1), D - PORCH, [("glass", 1.0, 2.4, F + 1.0, F + 2.2), ("glass", 4.4, 5.8, F + 1.0, F + 2.2)], z0, z1)
        middle = ("glass", 4.1, 5.2, F + 1.0, F + 2.2) if k else ("door", 4.2, 5.1, F, F + 2.15)
        wall((X1, D), (-1, 0), W, [("glass", 1.2, 3.0, F + 1.0, F + 2.2), middle, ("glass", 6.6, 7.4, F + 1.5, F + 2.2), ("glass", 9.2, 11.2, F + 1.0, F + 2.2)], z0, z1)
        wall((X0, D), (0, -1), D, [("glass", 1.6, 3.2, F + 1.0, F + 2.2), ("glass", 5.4, 7.0, F + 1.0, F + 2.2)], z0, z1)
    kit.finish_walls()

    # ---- floor, slab, roof ----
    boxes("Porch_floor", RED, [(XP, X1, -0.05, PORCH, 0, FLOOR), (XP + 0.4, XP + 2.4, -0.4, -0.05, 0, FLOOR / 2)])
    boxes("Back_step", CONCRETE, [(X1 - 5.4, X1 - 3.9, D, D + 0.45, 0, FLOOR - 0.03)])
    boxes("Pillars", WALL, [(X1 - 0.3, X1, 0, 0.3, FLOOR, CEIL), (X1 - 3.75, X1 - 3.45, 0, 0.3, FLOOR, CEIL)])
    boxes("Slab", CONCRETE, [(X0 - OVER, X1 + OVER, -OVER - 0.25, D + OVER, TOP_CEIL, TOP)])
    if floors > 1:
        e = 0.12
        boxes("Floor_slab", CONCRETE, [(X0 - e, X1 + e, -OVER, D + e, CEIL, ROOF)])
        boxes("Balcony_floor", RED, [(XP, X1, -0.05, PORCH, ROOF, ROOF + 0.05)])
        boxes("Balcony_pillars", WALL, [(X1 - 0.3, X1, 0, 0.3, ROOF + 0.05, TOP_CEIL), (X1 - 3.75, X1 - 3.45, 0, 0.3, ROOF + 0.05, TOP_CEIL)])
        f0, f1, y = ROOF + 0.05, ROOF + 1.05, 0.15
        spans = [((XP, y), (X1 - 3.75, y)), ((X1 - 3.45, y), (X1 - 0.3, y)), ((X1 - 0.15, 0.3), (X1 - 0.15, PORCH))]  # iron railing
        rail = []
        for (ax, ay), (bx, by) in spans:
            n = round((bx - ax + by - ay) / 0.13)
            rail += [(ax + (bx - ax) * i / n - 0.008, ax + (bx - ax) * i / n + 0.008, ay + (by - ay) * i / n - 0.008, ay + (by - ay) * i / n + 0.008, f0 + 0.1, f1) for i in range(1, n)]
            gx, gy = (0, 0.02) if ay == by else (0.02, 0)
            rail += [(ax - gx, bx + gx, ay - gy, by + gy, h, h + 0.04) for h in (f0 + 0.08, f1)]
        boxes("Railing", IRON, rail)
    t, top = 0.15, TOP + PARAPET
    boxes("Parapet", WALL, [(X0, X1, 0, t, TOP, top), (X0, X1, D - t, D, TOP, top), (X0, X0 + t, t, D - t, TOP, top), (X1 - t, X1, t, D - t, TOP, top)])
    c = 0.04
    boxes("Coping", CONCRETE, [(X0 - c, X1 + c, -c, t + c, top, top + 0.05), (X0 - c, X1 + c, D - t - c, D + c, top, top + 0.05),
                               (X0 - c, X0 + t + c, t + c, D - t - c, top, top + 0.05), (X1 - t - c, X1 + c, t + c, D - t - c, top, top + 0.05)])

    # ---- water tank on its stand, at the back so that the roof stays free ----
    tx, ty, s = X0 + 2.0, D - 2.0, 0.95
    boxes("Tank_stand", WALL, [(tx - s, tx + s, ty - s, ty + s, TOP, TOP + 1.0)])
    boxes("Tank_slab", CONCRETE, [(tx - s - 0.08, tx + s + 0.08, ty - s - 0.08, ty + s + 0.08, TOP + 1.0, TOP + 1.1)])
    z = TOP + 1.1
    kit.water_tank(tx, ty, z)

    # ---- pipes, antenna, power ----
    bm = bmesh.new()
    for x, y in ((X0 + 0.25, -0.06), (X1 + 0.06, D - 0.4)):
        tube(bm, (x, y, 0.05), (x, y, TOP_CEIL), 0.045)
    tube(bm, (tx + 0.72, ty - 0.2, z + 0.12), (tx + s + 0.16, ty - 0.2, z + 0.12), 0.025)
    tube(bm, (tx + s + 0.16, ty - 0.2, z + 0.12), (tx + s + 0.16, ty - 0.2, TOP), 0.025)
    add("Pipes", bm, PVC, smooth=True)
    bm = bmesh.new()
    ax, ay = X1 - 1.2, D - 1.0
    tube(bm, (ax, ay, TOP), (ax, ay, TOP + 2.3), 0.02, 6)
    tube(bm, (ax - 0.55, ay, TOP + 2.2), (ax + 0.55, ay, TOP + 2.2), 0.012, 4)
    for i in range(6):
        l = 0.42 - i * 0.05; x = ax - 0.5 + i * 0.2
        tube(bm, (x, ay - l, TOP + 2.2), (x, ay + l, TOP + 2.2), 0.008, 4)
    mx, my = X0 - 0.05, 0.8  # mast where the power comes in
    tube(bm, (mx, my, 1.9), (mx, my, CEIL), 0.025, 6)
    add("Antenna", bm, METAL)
    boxes("Meter", METAL, [(X0 - 0.18, X0, my - 0.2, my + 0.2, 1.35, 1.9)])
    lx = XP + 0.35
    boxes("Door_lamp_base", IRON, [(lx - 0.06, lx + 0.06, PORCH - 0.05, PORCH, 2.05, 2.3)])
    boxes("Door_lamp", LAMP, [(lx - 0.05, lx + 0.05, PORCH - 0.15, PORCH - 0.05, 2.08, 2.25)])
    if floors > 1:
        h = ROOF - 0.13
        boxes("Balcony_lamp_base", IRON, [(lx - 0.06, lx + 0.06, PORCH - 0.05, PORCH, h + 2.05, h + 2.3)])
        boxes("Balcony_lamp", LAMP, [(lx - 0.05, lx + 0.05, PORCH - 0.15, PORCH - 0.05, h + 2.08, h + 2.25)])


# ---- House03 ----
NW, ND = 4.0, 14.0
LEAN = (0.035, 0.085, 0.05)  # m to the right per m up, one for each floor
ROLL = 0.0042               # and its floors sink to that side, more on every one


def lean(x, z):
    """Where a point of the straight house ends up. The bends are at the tops of the slabs."""
    at, dx = 0.0, 0.0
    for k, slope in enumerate(LEAN):
        to = ROOF + k * STOREY if k < len(LEAN) - 1 else 99
        dx += slope * max(0.0, min(z, to) - at)
        at = to
    return x + dx, z - ROLL * min(z, 9.4) * x


def narrow(kit):
    spec, TOP_CEIL, TOP = kit.spec, kit.TOP_CEIL, kit.TOP
    wall, boxes, tube, add = kit.wall, kit.boxes, kit.tube, kit.add
    WALL, CONCRETE, RED, IRON, PVC, METAL, LAMP, WOOD = kit.WALL, kit.CONCRETE, kit.RED, kit.IRON, kit.PVC, kit.METAL, kit.LAMP, kit.WOOD
    BRICK = kit.material("brick", (0.42, 0.17, 0.085), 0.92, wear=((0.08, 0.06, 0.05), 0.55, None), brick=True)
    CRACK = kit.material("crack", (0.03, 0.028, 0.025), 1.0)
    CABLE = kit.material("cable", (0.015, 0.015, 0.015), 0.6)
    bricks = bmesh.new()
    a, b = -NW / 2, NW / 2
    # every floor: its left, right and front; the last one was built out over the street and the alley
    plan = [(a, b, 0.0), (a, b, 0.0), (a, b + 0.2, -0.4)]
    base = [0.0, ROOF, ROOF + STOREY]
    small = lambda u, F: ("glass", u, u + 0.7, F + 1.5, F + 2.2)
    for k, (x0, x1, y0) in enumerate(plan):
        z0, z1, F = base[k], CEIL + k * STOREY, base[k] + (0.05 if k else FLOOR)
        pane = lambda i: "lit" if (k, i) in spec["lit"] else "glass"
        win = lambda u, w, i=9: (pane(i), u, u + w, F + 1.0, F + 2.2)
        front = [[("door", 0.4, 1.3, F, F + 2.15), win(1.95, 1.5, 0)], [win(0.45, 1.5, 0), ("door", 2.6, 3.45, F, F + 2.15)], [win(0.5, 1.1, 0), win(2.5, 1.1, 1)]][k]
        right = [[small(5.2, F), win(9.4, 1.2)], [win(3.0, 1.2), small(9.2, F)], [win(2.4, 1.2), win(7.6, 1.2), small(11.6, F)]][k]
        left = [[win(3.0, 1.2)], [small(2.6, F), win(7.0, 1.2)], [win(4.6, 1.2), small(9.8, F)]][k]
        back = [[("door", 0.5, 1.4, F, F + 2.15), small(2.4, F)], [win(1.2, 1.5)], [win(0.6, 1.2), small(2.8, F)]][k]
        to = bricks if k == 2 else None
        wall((x0, y0), (1, 0), x1 - x0, front, z0, z1, to)
        wall((x1, y0), (0, 1), ND - y0, right, z0, z1, to)
        wall((x1, ND), (-1, 0), x1 - x0, back, z0, z1, to)
        wall((x0, ND), (0, -1), ND - y0, left, z0, z1, to)
    add("Bricks", bricks, BRICK)
    kit.finish_walls()

    # ---- slabs, balcony, the bare frame of the last floor ----
    x0, x1, y0 = plan[2]
    e = 0.05
    boxes("Floor_slabs", CONCRETE, [(a - e, b + e, -0.95, ND + e, CEIL, ROOF), (x0 - e, x1 + e, y0 - e, ND + e, CEIL + STOREY, ROOF + STOREY)])
    boxes("Slab", CONCRETE, [(x0 - 0.15, x1 + 0.15, y0 - 0.3, ND + 0.15, TOP_CEIL, TOP)])
    boxes("Balcony_floor", RED, [(a, b, -0.9, 0, ROOF, ROOF + 0.05)])
    boxes("Step", RED, [(a + 0.3, a + 1.5, -0.35, 0, 0, FLOOR - 0.03)])
    boxes("Back_step", CONCRETE, [(b - 1.5, b - 0.4, ND, ND + 0.35, 0, FLOOR - 0.03)])
    c, o = 0.2, 0.02
    ys = (y0, 4.4, 9.1, ND - c)
    z0 = base[2]
    boxes("Columns", CONCRETE, [(x, x + c + o, y - (o if y == y0 else 0), y + c + (o if y == ys[-1] else 0), z0, TOP_CEIL) for y in ys for x in (x0 - o, x1 - c)])
    kit.railing([(a + 0.05, 0), (a + 0.05, -0.85), (b - 0.05, -0.85), (b - 0.05, 0)], ROOF + 0.05, ROOF + 1.05)

    # ---- roof: a wall of brick, and rods sticking out of the columns for a floor that never came ----
    t, top = 0.15, TOP + PARAPET
    boxes("Parapet", BRICK, [(x0, x1, y0, y0 + t, TOP, top), (x0, x1, ND - t, ND, TOP, top), (x0, x0 + t, y0 + t, ND - t, TOP, top), (x1 - t, x1, y0 + t, ND - t, TOP, top)])
    boxes("Stubs", CONCRETE, [(x - o, x + c + o, y - o, y + c + o, TOP, top + 0.25) for y in ys for x in (x0, x1 - c)])
    bm = bmesh.new()
    for i, y in enumerate(ys):
        for j, x in enumerate((x0, x1 - c)):
            for m, (dx, dy) in enumerate(((0.04, 0.04), (0.16, 0.04), (0.04, 0.16), (0.16, 0.16))):
                s = i * 8 + j * 4 + m
                tube(bm, (x + dx, y + dy, top + 0.2), (x + dx + 0.09 * math.sin(s * 2.4), y + dy + 0.09 * math.cos(s * 1.7), top + 0.8 + 0.12 * math.sin(s)), 0.009, 4)
    add("Rods", bm, kit.material("rust", (0.17, 0.065, 0.03), 0.9))
    tx, ty, s = x0 + 1.35, ND - 1.5, 0.95
    boxes("Tank_stand", BRICK, [(tx - s, tx + s, ty - s, ty + s, TOP, TOP + 1.0)])
    boxes("Tank_slab", CONCRETE, [(tx - s - 0.08, tx + s + 0.08, ty - s - 0.08, ty + s + 0.08, TOP + 1.0, TOP + 1.1)])
    kit.water_tank(tx, ty, TOP + 1.1)

    # ---- pipes, cables, antenna. In pieces from bend to bend, so that they follow the walls ----
    bends = [0.05, ROOF, ROOF + STOREY, TOP_CEIL]
    bm = bmesh.new()
    for x, y in ((a - 0.06, 0.5), (b + 0.27, ND - 0.5)):
        for z0, z1 in zip(bends, bends[1:]):
            tube(bm, (x, y, z0), (x, y, z1), 0.045)
    add("Pipes", bm, PVC, smooth=True)
    bm = bmesh.new()
    for i, (y, up) in enumerate(((0.9, 2), (1.05, 3), (1.2, 3))):  # one more line for every family that moved in
        path = [(b + 0.03, y, 1.9)] + [(b + 0.03 + (0.2 if z >= ROOF + STOREY else 0), y + 0.12 * math.sin(i * 2 + z), z) for z in (2.9, ROOF, 4.6, ROOF + STOREY, 7.4, TOP_CEIL)[: up * 2]]
        for p, q in zip(path, path[1:]):
            tube(bm, p, q, 0.012, 5)
    add("Cables", bm, CABLE)
    boxes("Meters", METAL, [(b, b + 0.16, y - 0.15, y + 0.15, z, z + 0.42) for y, z in ((0.8, 1.45), (1.18, 1.45), (0.8, 0.95))])
    bm = bmesh.new()
    ax, ay = x1 - 0.8, 8.0
    tube(bm, (ax, ay, TOP), (ax, ay, TOP + 2.3), 0.02, 6)
    tube(bm, (ax - 0.55, ay, TOP + 2.2), (ax + 0.55, ay, TOP + 2.2), 0.012, 4)
    for i in range(6):
        l, x = 0.42 - i * 0.05, ax - 0.5 + i * 0.2
        tube(bm, (x, ay - l, TOP + 2.2), (x, ay + l, TOP + 2.2), 0.008, 4)
    add("Antenna", bm, METAL)
    lamps = [(a + 1.55, 2.05), (b - 1.65, ROOF + 1.92)]
    boxes("Lamp_bases", IRON, [(x - 0.06, x + 0.06, -0.05, 0, z, z + 0.25) for x, z in lamps])
    boxes("Lamps", LAMP, [(x - 0.05, x + 0.05, -0.15, -0.05, z + 0.03, z + 0.2) for x, z in lamps])

    # ---- cracks, as thin strips on the walls, and timber that props the house up ----
    bm = bmesh.new()

    def crack(at, u, z, du, dz, n, width, seed):
        """at(u, z) -> point on the wall. Thin at both ends."""
        pts = [(u + du * i / n + 0.09 * math.sin(seed + i * 2.3), z + dz * i / n + 0.05 * math.sin(seed + i * 4.1)) for i in range(n + 1)]
        for i, ((u0, h0), (u1, h1)) in enumerate(zip(pts, pts[1:])):
            w0, w1 = (width * math.sin(math.pi * (0.04 + 0.92 * j / n)) for j in (i, i + 1))
            bm.faces.new([bm.verts.new(at(*q)) for q in ((u0 - w0, h0), (u0 + w0, h0 + w0), (u1 + w1, h1 + w1), (u1 - w1, h1))])

    street, alley, far = (lambda u, z: (u, -0.006, z)), (lambda u, z: (b + 0.006, u, z)), (lambda u, z: (a - 0.006, u, z))
    crack(street, 0.0, 2.35, -0.55, 0.65, 6, 0.012, 1)
    crack(street, 1.5, 0.3, -0.5, 0.85, 6, 0.010, 4)
    crack(street, -0.05, 5.6, 0.5, 0.5, 5, 0.010, 2)
    crack(alley, 6.0, 2.4, 2.2, 0.6, 9, 0.016, 3)
    crack(alley, 4.3, 4.3, 3.0, 1.7, 13, 0.018, 5)
    crack(alley, 2.2, 0.2, 1.7, 2.6, 11, 0.018, 7)
    crack(far, 4.0, 0.4, 2.0, 2.5, 11, 0.018, 6)
    crack(far, 9.0, 3.5, -1.8, 2.3, 10, 0.016, 8)
    add("Cracks", bm, CRACK)
    beams = bmesh.new()
    for y in (4.2, 8.2):
        tube(beams, (b + 1.05, y, 0), (b + 0.07, y, CEIL + 0.05), 0.075, 4)
    add("Props", beams, WOOD)
    for o in kit.scene.collection.objects:
        if o.type == "MESH" and not o.name.startswith("Stage"):
            for v in o.data.vertices:
                v.co.x, v.co.z = lean(v.co.x, v.co.z)


# ---- Market01 and Workshop01 ----
MW, MD = 8.0, 9.0


def shop(kit):
    """The building of Market01 and Workshop01: two openings with shutters, a door to the stairs, the home of the owner above."""
    spec, TOP_CEIL, TOP = kit.spec, kit.TOP_CEIL, kit.TOP
    wall, boxes, tube, add, material = kit.wall, kit.boxes, kit.tube, kit.add, kit.material
    WALL, CONCRETE, RED, IRON, PVC, METAL, LAMP, WOOD = kit.WALL, kit.CONCRETE, kit.RED, kit.IRON, kit.PVC, kit.METAL, kit.LAMP, kit.WOOD
    a, b = -MW / 2, MW / 2
    F, HIGH = 0.12, 2.6  # the floor of the shop and the top of its two openings
    bays = [(a + 0.45, a + 2.95), (a + 3.3, a + 5.8)]
    win = lambda u, w, f, kind="glass": (kind, u, u + w, f + 1.0, f + 2.2)

    pane = lambda i: "lit" if (1, i) in spec["lit"] else "glass"

    # ---- walls: the shop with the door to the stairs beside it, and the home of the owner ----
    U = ROOF + 0.05
    wall((a, 0), (1, 0), MW, [("open", x0 - a, x1 - a, F, HIGH) for x0, x1 in bays] + [("door", 6.95, 7.8, F, F + 2.15)])
    wall((b, 0), (0, 1), MD, [win(5.0, 1.2, F)])
    wall((b, MD), (-1, 0), MW, [("door", 1.0, 1.9, F, F + 2.15), ("glass", 4.6, 5.6, F + 1.5, F + 2.2)])
    wall((a, MD), (0, -1), MD, [("glass", 2.0, 2.8, F + 1.5, F + 2.2)])
    wall((a, 0), (1, 0), MW, [win(0.7, 1.9, U, pane(0)), ("door", 3.4, 4.3, U, U + 2.15), win(5.4, 1.6, U, pane(1))], ROOF, TOP_CEIL)
    wall((b, 0), (0, 1), MD, [win(1.6, 1.4, U), win(5.4, 1.4, U)], ROOF, TOP_CEIL)
    wall((b, MD), (-1, 0), MW, [win(0.9, 1.5, U), ("glass", 3.6, 4.3, U + 1.5, U + 2.2), win(5.4, 1.5, U)], ROOF, TOP_CEIL)
    wall((a, MD), (0, -1), MD, [win(1.8, 1.4, U), win(5.8, 1.4, U)], ROOF, TOP_CEIL)
    kit.finish_walls()

    # ---- slabs; the one between the floors reaches over the sidewalk and is the balcony ----
    e, out = 0.1, 1.2
    boxes("Floor_slab", CONCRETE, [(a - e, b + e, -out, MD + e, CEIL, ROOF)])
    boxes("Balcony_floor", RED, [(a, b, -out + 0.03, 0, ROOF, U)])
    boxes("Slab", CONCRETE, [(a - 0.3, b + 0.3, -0.55, MD + 0.3, TOP_CEIL, TOP)])
    boxes("Shop_step", CONCRETE, [(a + 0.3, b - 0.3, -0.3, 0, 0, F)])
    kit.railing([(a + 0.05, 0), (a + 0.05, -out + 0.07), (b - 0.05, -out + 0.07), (b - 0.05, 0)], U, U + 1.0)
    t, top, c = 0.15, TOP + PARAPET, 0.04
    boxes("Parapet", WALL, [(a, b, 0, t, TOP, top), (a, b, MD - t, MD, TOP, top), (a, a + t, t, MD - t, TOP, top), (b - t, b, t, MD - t, TOP, top)])
    boxes("Coping", CONCRETE, [(a - c, b + c, -c, t + c, top, top + 0.05), (a - c, b + c, MD - t - c, MD + c, top, top + 0.05),
                               (a - c, a + t + c, t + c, MD - t - c, top, top + 0.05), (b - t - c, b + c, t + c, MD - t - c, top, top + 0.05)])

    # ---- the shop: a room of 3.4 m behind the openings ----
    x0, x1, y0, y1 = a + 0.1, a + 6.2, 0.16, 3.6
    boxes("Shop_room", material("room", (0.55, 0.53, 0.46), 0.9), [(x0, x1, y1, y1 + 0.05, F, CEIL), (x0 - 0.05, x0, y0, y1, F, CEIL), (x1, x1 + 0.05, y0, y1, F, CEIL), (x0, x1, y0, y1, CEIL - 0.05, CEIL - 0.01)])
    boxes("Shop_floor", material("tiles", (0.33, 0.30, 0.26), 0.5), [(x0, x1, y0, y1, F - 0.05, F)])
    boxes("Shop_tubes", material("tube", (1, 1, 1), 0.4, emit=((0.92, 1.0, 0.9), 40)), [(x - 0.6, x + 0.6, 1.4, 1.46, CEIL - 0.12, CEIL - 0.07) for x in (a + 1.7, a + 4.5)])
    # ---- roller shutters: the left one is up, the right one half down ----
    bm = bmesh.new()
    for (s0, s1), low in zip(bays, (HIGH - 0.22, F + 1.45)):
        n = round((HIGH - low) / 0.045)
        for i in range(n):  # slats, seen as a zigzag
            h0, h1 = HIGH - i * (HIGH - low) / n, HIGH - (i + 1) * (HIGH - low) / n
            d0, d1 = (-0.06, -0.035) if i % 2 else (-0.035, -0.06)
            bm.faces.new([bm.verts.new(q) for q in ((s0, 0.11 + d0, h0), (s0, 0.11 + d1, h1), (s1, 0.11 + d1, h1), (s1, 0.11 + d0, h0))])
    SHUTTER = material("shutter", (0.36, 0.37, 0.37), 0.5, 0.5, wear=((0.14, 0.075, 0.04), 0.7, None))
    add("Shutters", bm, SHUTTER)
    boxes("Shutter_frames", METAL, [(x - 0.03, x + 0.03, 0.02, 0.12, F, HIGH) for bay in bays for x in bay] + [(bays[1][0], bays[1][1], 0.04, 0.09, F + 1.4, F + 1.45), (bays[0][0], bays[0][1], 0.04, 0.09, HIGH - 0.27, HIGH - 0.22)])

    # ---- the sign: painted by hand on a board, one LED strip over it ----
    PAINT = material("letters", (0.72, 0.68, 0.55), 0.7)
    sx, front = a + 3.1, -out - 0.06
    boxes("Sign", material("sign", spec["sign"][2], 0.7, wear=((0.10, 0.09, 0.07), 0.5, None)), [(sx - 2.7, sx + 2.7, front, -out, 2.78, 3.4)])
    kit.text("Sign_name", spec["sign"][0], PAINT, spec["sign"][1], sx, front - 0.006, 3.03)
    boxes("Sign_rail", IRON, [(sx - 2.7, sx + 2.7, front - 0.09, front, 3.4, 3.43)])
    boxes("Sign_led", material("led", spec["led"][0], 0.4, emit=(spec["led"][1], 16)), [(sx - 2.65, sx + 2.65, front - 0.08, front - 0.05, 3.375, 3.4)])
    CARD = material("card", (0.42, 0.33, 0.21), 0.9)
    INK = material("ink", (0.05, 0.03, 0.03), 0.8)
    boxes("Card", CARD, [(bays[1][0] + 0.75, bays[1][0] + 1.75, 0.0, 0.015, 1.85, 2.3)])
    kit.text("Card_words", spec["card"][0], INK, spec["card"][1], bays[1][0] + 1.25, -0.006, 2.075)
    boxes("Banner", material("cloth", (0.60, 0.57, 0.49), 0.95), [(b - 2.45, b - 0.35, -out + 0.02, -out + 0.03, U + 0.3, U + 0.92)])
    kit.text("Banner_words", spec["banner"][0], material("banner_ink", (0.42, 0.03, 0.025), 0.8), spec["banner"][1], b - 1.4, -out + 0.012, U + 0.6, 0.03)

    # ---- roof and pipes ----
    tx, ty, s = b - 1.7, MD - 1.7, 0.95
    boxes("Tank_stand", WALL, [(tx - s, tx + s, ty - s, ty + s, TOP, TOP + 1.0)])
    boxes("Tank_slab", CONCRETE, [(tx - s - 0.08, tx + s + 0.08, ty - s - 0.08, ty + s + 0.08, TOP + 1.0, TOP + 1.1)])
    kit.water_tank(tx, ty, TOP + 1.1)
    bm = bmesh.new()
    for x, y in ((a - 0.06, 0.5), (b + 0.06, MD - 0.4)):
        tube(bm, (x, y, 0.05), (x, y, TOP_CEIL), 0.045)
    add("Pipes", bm, PVC, smooth=True)
    bm = bmesh.new()
    ax, ay = a + 1.2, MD - 1.0
    tube(bm, (ax, ay, TOP), (ax, ay, TOP + 2.3), 0.02, 6)
    tube(bm, (ax - 0.55, ay, TOP + 2.2), (ax + 0.55, ay, TOP + 2.2), 0.012, 4)
    for i in range(6):
        l, x = 0.42 - i * 0.05, ax - 0.5 + i * 0.2
        tube(bm, (x, ay - l, TOP + 2.2), (x, ay + l, TOP + 2.2), 0.008, 4)
    tube(bm, (b + 0.05, 0.7, 1.9), (b + 0.05, 0.7, TOP_CEIL), 0.025, 6)
    add("Antenna", bm, METAL)
    boxes("Meters", METAL, [(b, b + 0.17, 0.5, 0.9, 1.35, 1.9)])
    lamps = [(a + 6.65, 2.05), (a + 3.15, U + 1.87)]
    boxes("Lamp_bases", IRON, [(x - 0.06, x + 0.06, -0.05, 0, z, z + 0.25) for x, z in lamps])
    boxes("Lamps", LAMP, [(x - 0.05, x + 0.05, -0.15, -0.05, z + 0.03, z + 0.2) for x, z in lamps])
    return SimpleNamespace(a=a, b=b, F=F, bays=bays, x0=x0, x1=x1, y1=y1)


def market(kit):
    at = shop(kit)
    a, b, F, bays, x0, x1, y1 = at.a, at.b, at.F, at.bays, at.x0, at.x1, at.y1
    boxes, tube, add, material, IRON, METAL, WOOD = kit.boxes, kit.tube, kit.add, kit.material, kit.IRON, kit.METAL, kit.WOOD
    rng = random.Random(7)
    goods = {n: (material("goods_" + n, col, 0.5), []) for n, col in (("red", (0.45, 0.04, 0.03)), ("yellow", (0.65, 0.40, 0.04)), ("green", (0.07, 0.26, 0.09)), ("white", (0.62, 0.60, 0.55)), ("blue", (0.05, 0.13, 0.38)))}
    shelves = []
    for sx0, sx1 in ((x0 + 0.45, x0 + 2.85), (x0 + 3.15, x0 + 5.8)):  # against the back wall. Not everything is in stock
        shelves += [(x - 0.02, x + 0.02, y1 - 0.4, y1, F, F + 2.05) for x in (sx0, sx1)]
        for h in (0.1, 0.6, 1.1, 1.6):
            shelves.append((sx0, sx1, y1 - 0.4, y1, F + h - 0.03, F + h))
            x = sx0 + 0.06
            while x < sx1 - 0.3:
                kind, w, tall, n = rng.choice(list(goods)), rng.uniform(0.09, 0.2), rng.uniform(0.16, 0.36), rng.choice((1, 2, 2, 3))
                if rng.random() < 0.22:
                    x += 0.3
                    continue
                for _ in range(n):
                    if x + w < sx1 - 0.04:
                        goods[kind][1].append((x, x + w - 0.015, y1 - 0.36, y1 - 0.12, F + h, F + h + tall))
                    x += w
    boxes("Shelves", METAL, shelves)
    boxes("Counter", WOOD, [(x1 - 2.0, x1 - 0.25, 1.35, 1.85, F, F + 0.95), (x1 - 2.05, x1 - 0.2, 1.3, 1.9, F + 0.95, F + 1.0)])
    boxes("Till", IRON, [(x1 - 1.0, x1 - 0.6, 1.45, 1.75, F + 1.0, F + 1.18), (x1 - 0.95, x1 - 0.65, 1.62, 1.72, F + 1.18, F + 1.4)])

    # ---- on the sidewalk, under the balcony: crates of fruit, water in jugs, a chest freezer ----
    crates, fruit = [], {"orange": (material("orange", (0.70, 0.22, 0.02), 0.6), bmesh.new()), "lime": (material("lime", (0.16, 0.33, 0.04), 0.6), bmesh.new())}
    for x, z, kind in ((a + 0.02, 0, None), (a + 0.02, 0.3, "orange"), (a + 2.98, 0, None), (a + 2.98, 0.3, "lime")):
        y, w, d, h = -0.82, 0.62 if x < a + 1 else 0.6, 0.44, 0.28
        crates += [(x, x + w, y, y + d, z, z + 0.02)]
        for s0 in (0.03, 0.12, 0.21):
            crates += [(x, x + w, y, y + 0.015, z + s0, z + s0 + 0.06), (x, x + w, y + d - 0.015, y + d, z + s0, z + s0 + 0.06), (x, x + 0.015, y, y + d, z + s0, z + s0 + 0.06), (x + w - 0.015, x + w, y, y + d, z + s0, z + s0 + 0.06)]
        if kind:
            for i in range(6):
                for j in range(4):
                    m = Matrix.Translation((x + 0.07 + i * (w - 0.14) / 5, y + 0.07 + j * (d - 0.14) / 3, z + 0.24 + rng.uniform(0, 0.05)))
                    bmesh.ops.create_icosphere(fruit[kind][1], subdivisions=1, radius=0.052, matrix=m)
    boxes("Crates", WOOD, crates)
    for kind, (mat, bm) in fruit.items():
        add("Fruit_" + kind, bm, mat, smooth=True)
    bm = bmesh.new()
    for i, (x, z) in enumerate(((0, 0), (0.33, 0), (0.66, 0), (0.17, 0.46), (0.5, 0.46))):  # water is what sells here
        cx, cy = b - 1.95 + x, -0.5 + 0.02 * (i % 2)
        tube(bm, (cx, cy, z), (cx, cy, z + 0.36), 0.14, 12)
        tube(bm, (cx, cy, z + 0.36), (cx, cy, z + 0.43), 0.14, 12, 0.04)
        tube(bm, (cx, cy, z + 0.43), (cx, cy, z + 0.47), 0.035, 8)
    add("Water_jugs", bm, material("jug", (0.10, 0.30, 0.48), 0.12), smooth=True)
    fx = bays[1][0] + 0.75
    boxes("Freezer", material("freezer", (0.58, 0.58, 0.55), 0.45, wear=((0.16, 0.10, 0.06), 0.6, None)), [(fx, fx + 1.15, -0.85, -0.25, 0.06, 0.86)])
    boxes("Freezer_lid", METAL, [(fx - 0.02, fx + 1.17, -0.87, -0.23, 0.86, 0.91), (fx + 0.05, fx + 1.1, -0.8, -0.3, 0, 0.06)])
    for n, (mat, items) in goods.items():
        boxes("Goods_" + n, mat, items)


def tire(bm, c, axis="z", R=0.29, w=0.18, seg=14):
    """A ring around the point c."""
    r = R * 0.58
    profile = ((r, -0.4), (R * 0.88, -0.5), (R, -0.32), (R, 0.32), (R * 0.88, 0.5), (r, 0.4))
    rings = []
    for i in range(seg):
        t = 2 * math.pi * i / seg
        ring = []
        for q, o in profile:
            u, v, o = q * math.cos(t), q * math.sin(t), o * w
            ring.append(bm.verts.new({"x": (c[0] + o, c[1] + u, c[2] + v), "y": (c[0] + u, c[1] + o, c[2] + v), "z": (c[0] + u, c[1] + v, c[2] + o)}[axis]))
        rings.append(ring)
    for i in range(seg):
        p, q = rings[i], rings[(i + 1) % seg]
        for j in range(len(profile)):
            k = (j + 1) % len(profile)
            bm.faces.new((p[j], p[k], q[k], q[j]))


def old_car(kit, x, y, place):
    """A small hatchback of no make, 3.8 m long, nose towards the street. The bonnet is up and its front wheel on the +x side is off.
    place: (height of the rear wheels, height of the front wheels)"""
    boxes, tube, add, material, IRON, METAL = kit.boxes, kit.tube, kit.add, kit.material, kit.IRON, kit.METAL
    before = set(kit.scene.collection.objects)
    PAINT = material("car", (0.52, 0.46, 0.34), 0.5, wear=((0.17, 0.075, 0.035), 0.95, (0.17, 0.07, 0.035)))
    OTHER = material("car_door", (0.09, 0.20, 0.13), 0.55)
    RUBBER, DARK = material("rubber", (0.018, 0.018, 0.018), 0.85), material("car_dark", (0.02, 0.02, 0.022), 0.6)
    HALF, FRONT, REAR, R = 0.78, -1.2, 1.2, 0.29
    WR = R + 0.07

    def arch(c):
        return [(c + WR * math.cos(t), 0.27 + WR * math.sin(t)) for t in (math.pi * i / 7 for i in range(8))]

    # the body: its outline from the side, as wide as the car
    outline = [(-1.88, 0.24), (-1.9, 0.5), (-1.84, 0.8), (-0.62, 0.9), (1.8, 0.92), (1.9, 0.6), (1.88, 0.24)] + arch(REAR) + arch(FRONT)
    bm = bmesh.new()
    left, right = ([bm.verts.new((s * HALF, u, h)) for u, h in outline] for s in (-1, 1))
    n = len(outline)
    bm.faces.new(left); bm.faces.new(right)
    for i in range(n):
        if i != 2:  # the hole under the bonnet
            bm.faces.new((left[i], left[(i + 1) % n], right[(i + 1) % n], right[i]))
    add("Car_body", bm, PAINT)

    # the cabin, with glass a little in front of its faces
    base, roof = ((-0.6, 0.9), (1.78, 0.92)), ((0.02, 1.38), (1.34, 1.38))
    B, T = HALF - 0.03, 0.6
    c = {(s, e, up): Vector((s * (T if up else B), *(roof if up else base)[e])) for s in (-1, 1) for e in (0, 1) for up in (0, 1)}
    bm = bmesh.new()
    glass = bmesh.new()
    mid = Vector((0, 0.6, 1.1))

    def side(p00, p10, p11, p01, panes):
        bm.faces.new([bm.verts.new(q) for q in (p00, p10, p11, p01)])
        out = (p10 - p00).cross(p01 - p00).normalized() * 0.006
        if out.dot(p00 - mid) < 0:
            out = -out
        for u0, u1, v0, v1 in panes:
            glass.faces.new([glass.verts.new(p00.lerp(p10, u).lerp(p01.lerp(p11, u), v) + out) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])

    for s in (-1, 1):
        side(c[s, 0, 0], c[s, 1, 0], c[s, 1, 1], c[s, 0, 1], [(0.07, 0.5, 0.08, 0.86), (0.54, 0.92, 0.08, 0.86)])
    for e in (0, 1):
        side(c[-1, e, 0], c[1, e, 0], c[1, e, 1], c[-1, e, 1], [(0.06, 0.94, 0.08, 0.88)])
    side(c[-1, 0, 1], c[1, 0, 1], c[1, 1, 1], c[-1, 1, 1], [])
    add("Car_cabin", bm, PAINT)
    add("Car_glass", glass, kit.GLASS)

    # under the bonnet, and the bonnet on its stick
    boxes("Car_bay", DARK, [(-0.7, 0.7, -1.8, -0.66, 0.42, 0.46), (-0.74, -0.7, -1.82, -0.64, 0.42, 0.8), (0.7, 0.74, -1.82, -0.64, 0.42, 0.8), (-0.74, 0.74, -0.66, -0.62, 0.42, 0.86), (-0.74, 0.74, -1.82, -1.79, 0.42, 0.78)])
    boxes("Car_engine", METAL, [(-0.3, 0.28, -1.45, -0.95, 0.46, 0.72), (-0.22, 0.2, -1.36, -1.04, 0.72, 0.79), (0.4, 0.62, -1.1, -0.85, 0.46, 0.7), (-0.6, -0.4, -1.6, -1.25, 0.46, 0.66)])
    bm = bmesh.new()
    t = math.radians(52)
    hinge, L = (-0.63, 0.91), 1.2
    d, up = (-math.cos(t), math.sin(t)), (math.sin(t), math.cos(t))
    v = [bm.verts.new((sx * (HALF - 0.03), hinge[0] + d[0] * l + up[0] * o, hinge[1] + d[1] * l + up[1] * o)) for o in (0, 0.03) for sx, l in ((-1, 0), (1, 0), (1, L), (-1, L))]
    for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
        bm.faces.new([v[i] for i in f])
    add("Car_bonnet", bm, PAINT)
    bm = bmesh.new()
    tube(bm, (0.66, -1.5, 0.78), (0.66, hinge[0] + d[0] * 0.95, hinge[1] + d[1] * 0.95), 0.008, 5)
    # jack under the side without a wheel
    tube(bm, (0.62, -0.72, -0.1), (0.62, -0.72, 0.24), 0.03, 8)
    add("Car_sticks", bm, METAL)

    # bumpers, lamps, grille, doors
    boxes("Car_trim", DARK, [(-0.8, 0.8, -1.98, -1.86, 0.34, 0.48), (-0.8, 0.8, 1.86, 1.98, 0.34, 0.48), (-0.42, 0.42, -1.9, -1.875, 0.56, 0.74)]
          + [(min(s * 0.779, s * 0.792), max(s * 0.779, s * 0.792), *q) for s in (-1, 1) for q in ((-0.8, 0.8, 0.5, 0.55), (-0.5, -0.49, 0.28, 0.9), (0.56, 0.57, 0.28, 0.9), (0.38, 0.5, 0.76, 0.79))]
          + [(min(s * 0.76, s * 0.92), max(s * 0.76, s * 0.92), -0.42, -0.34, 0.92, 1.04) for s in (-1, 1)])
    boxes("Car_odd_door", OTHER, [(0.779, 0.786, -0.49, 0.56, 0.29, 0.89)])  # from another car
    boxes("Car_headlamps", material("headlamp", (0.55, 0.56, 0.52), 0.15), [(s * 0.6 - 0.15, s * 0.6 + 0.15, -1.905, -1.87, 0.56, 0.74) for s in (-1, 1)])
    boxes("Car_taillamps", material("taillamp", (0.35, 0.02, 0.015), 0.25), [(s * 0.63 - 0.11, s * 0.63 + 0.11, 1.84, 1.905, 0.6, 0.78) for s in (-1, 1)])
    bm, hubs = bmesh.new(), bmesh.new()
    for s, u in ((-1, FRONT), (-1, REAR), (1, REAR)):
        tire(bm, (s * 0.68, u, R), "x", R, 0.17)
        tube(hubs, (s * 0.63, u, R), (s * 0.735, u, R), R * 0.6, 12)
        tube(hubs, (s * 0.735, u, R), (s * 0.75, u, R), 0.05, 8)
    tube(hubs, (0.55, FRONT, R), (0.66, FRONT, R), 0.12, 12)  # only the drum
    add("Car_tires", bm, RUBBER)
    add("Car_hubs", hubs, material("hub", (0.30, 0.29, 0.28), 0.5, 0.6))

    # down the ramp: the rear wheels stand higher than the front ones
    rear, front = place
    turn = Matrix.Translation((x, y, (rear + front) / 2)) @ Matrix.Rotation(0.03, 4, "Z") @ Matrix.Rotation(math.atan2(rear - front, REAR - FRONT), 4, "X")
    for o in set(kit.scene.collection.objects) - before:
        o.data.transform(turn)
    return RUBBER


def workshop(kit):
    at = shop(kit)
    a, b, F, bays, x0, x1, y1 = at.a, at.b, at.F, at.bays, at.x0, at.x1, at.y1
    boxes, tube, add, material, IRON, METAL, WOOD = kit.boxes, kit.tube, kit.add, kit.material, kit.IRON, kit.METAL, kit.WOOD
    rng = random.Random(7)
    cx = (bays[0][0] + bays[0][1]) / 2
    RUBBER = old_car(kit, cx, -0.1, (F, 0.03))
    HUB = bpy.data.materials[kit.PRE + "hub"]
    bm = bmesh.new()
    v = [bm.verts.new((x, y, z)) for x in (bays[0][0] - 0.1, bays[0][1] + 0.1) for y, z in ((0, 0), (0, F + 0.004), (-0.3, F + 0.004), (-1.15, 0))]
    for f in ((0, 1, 2, 3), (7, 6, 5, 4), (1, 5, 6, 2), (2, 6, 7, 3)):
        bm.faces.new([v[i] for i in f])
    add("Ramp", bm, kit.CONCRETE)

    # ---- inside: racks of tires, a bench with tools over it ----
    rack = []
    tires = bmesh.new()
    for h in (0.5, 1.35):
        rack += [(x0 + 0.1, x0 + 3.0, y1 - 0.5, y1 - 0.46, F + h, F + h + 0.04), (x0 + 0.1, x0 + 3.0, y1 - 0.14, y1 - 0.1, F + h, F + h + 0.04)]
        for i in range(10):
            if rng.random() > 0.2:
                tire(tires, (x0 + 0.3 + i * 0.27, y1 - 0.3, F + h + 0.27 + 0.02), "x", 0.28, 0.17, 12)
    rack += [(x, x + 0.04, y1 - 0.5, y1 - 0.1, F, F + 2.0) for x in (x0 + 0.08, x0 + 1.55, x0 + 3.0)]
    boxes("Rack", METAL, rack)
    boxes("Bench", WOOD, [(x0 + 3.4, x1 - 0.2, y1 - 0.65, y1 - 0.02, F + 0.86, F + 0.93)] + [(x, x + 0.07, y, y + 0.07, F, F + 0.86) for x in (x0 + 3.45, x1 - 0.32) for y in (y1 - 0.62, y1 - 0.12)])
    boxes("Tool_board", material("board", (0.30, 0.21, 0.12), 0.9), [(x0 + 3.5, x1 - 0.3, y1 - 0.03, y1 - 0.005, F + 1.15, F + 2.1)])
    tools = [(x0 + 3.65 + i * 0.19, x0 + 3.65 + i * 0.19 + rng.uniform(0.03, 0.07), y1 - 0.05, y1 - 0.03, F + 1.95 - rng.uniform(0.2, 0.6), F + 1.95) for i in range(11)]
    boxes("Tools", IRON, tools + [(x0 + 4.0, x0 + 4.2, y1 - 0.55, y1 - 0.3, F + 0.93, F + 1.12)])
    boxes("Toolbox", material("toolbox", (0.40, 0.05, 0.03), 0.45), [(x0 + 4.6, x0 + 5.1, y1 - 0.5, y1 - 0.25, F + 0.93, F + 1.15)])

    # ---- on the sidewalk: old tires, an air compressor, the tub where a puncture shows, a drum ----
    for (x, y), n in (((bays[1][0] + 0.45, -0.55), 4), ((bays[1][0] + 1.08, -0.62), 3), ((b - 1.72, -0.42), 5)):
        for i in range(n):
            tire(tires, (x + rng.uniform(-0.03, 0.03), y + rng.uniform(-0.03, 0.03), 0.1 + i * 0.185), "z", 0.3, 0.19)
    tire(tires, (bays[1][0] + 0.45, -1.02, 0.31), "y", 0.3, 0.18)  # the wheel of the car
    add("Tires", tires, RUBBER)
    bm = bmesh.new()
    tube(bm, (bays[1][0] + 0.45, -1.07, 0.31), (bays[1][0] + 0.45, -0.98, 0.31), 0.18, 12)
    add("Loose_hub", bm, HUB)
    bm = bmesh.new()
    kx = bays[1][0] + 1.6
    tube(bm, (kx, -0.55, 0.38), (kx + 0.85, -0.55, 0.38), 0.2, 14)
    add("Compressor", bm, material("compressor", (0.42, 0.10, 0.03), 0.45, wear=((0.10, 0.06, 0.04), 0.7, None)), smooth=True)
    boxes("Compressor_motor", IRON, [(kx + 0.12, kx + 0.42, -0.67, -0.43, 0.58, 0.8), (kx + 0.5, kx + 0.7, -0.64, -0.46, 0.58, 0.74)] + [(kx + u, kx + u + 0.05, w, w + 0.04, 0, 0.26) for u in (0.08, 0.72) for w in (-0.7, -0.44)])
    bm = bmesh.new()
    tube(bm, (b - 2.0, -1.0, 0), (b - 2.0, -1.0, 0.24), 0.26, 14, 0.32)
    add("Tub", bm, material("tub", (0.05, 0.05, 0.055), 0.7))
    bm = bmesh.new()
    tube(bm, (b - 2.0, -1.0, 0.2), (b - 2.0, -1.0, 0.242), 0.3, 14)
    add("Tub_water", bm, material("water", (0.03, 0.05, 0.05), 0.04))


def stage(NAME):
    """Neutral studio light and two cameras, Cam_front and Cam_back, for the review pictures."""
    scene = bpy.data.scenes[NAME]
    up = (HOUSES[NAME]["floors"] - 1) * STOREY
    shape = HOUSES[NAME].get("shape", "wide")
    slim = shape == "narrow"
    for o in [o for o in scene.collection.all_objects if o.name.startswith(("Stage", "Cam"))]:
        bpy.data.objects.remove(o, do_unlink=True)

    def place(name, data, loc, to):
        o = bpy.data.objects.new(name, data)
        scene.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector(to) - o.location).to_track_quat("-Z", "Y").to_euler()
        return o

    def lamp(name, loc, to, size, energy, color):
        d = bpy.data.lights.new(name, "AREA")
        d.size, d.energy, d.color = size, energy, color
        place(name, d, loc, to)

    def camera(name, loc, to, lens):
        d = bpy.data.cameras.new(name)
        d.lens = lens
        return place(name, d, loc, to)

    def principled(tree, kind):
        return next(n for n in tree.nodes if n.type == kind)

    me = bpy.data.meshes.new("Stage_ground")
    me.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.get("Stage") or bpy.data.materials.new("Stage")
    m.use_nodes = True
    p = principled(m.node_tree, "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (0.16, 0.16, 0.165, 1)
    p.inputs["Roughness"].default_value = 0.85
    me.materials.append(m)
    scene.collection.objects.link(bpy.data.objects.new("Stage_ground", me))
    scene.world = bpy.data.worlds.get("Stage") or bpy.data.worlds.new("Stage")
    scene.world.use_nodes = True
    bg = principled(scene.world.node_tree, "BACKGROUND")
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.42, 0.46, 0.52, 1), 0.6
    lamp("Stage_key", (9, -13, 9 + up), (0, 2, 1 + up / 2), 4, 3000 + 350 * up, (1, 0.94, 0.86))
    lamp("Stage_back", (12, 20, 12 + up), (0, 5, 1 + up / 2), 8, 1800 + 200 * up, (0.85, 0.92, 1))
    if slim:
        scene.camera = camera("Cam_front", (4.6, -16.5, 3.0), (0.75, 2.5, 5.3), 38)
        camera("Cam_back", (15, 24, 14.5), (0.5, 6.6, 5.0), 42)
    elif shape in ("market", "workshop"):
        scene.camera = camera("Cam_front", (3.4, -13.2, 2.2), (0.0, 1.0, 3.35), 32)
        camera("Cam_back", (-13, 18, 11.5), (0, 4.3, 3.6), 30)
        camera("Cam_car", (1.9, -5.2, 1.6), (-1.7, 0.2, 1.0), 30)
        camera("Cam_shop", (-0.6, -5.6, 1.7), (-0.75, 1.0, 1.75), 26)
    else:
        scene.camera = camera("Cam_front", (3.6 + up / 2, -14.5 - up, 2.5 + up / 2), (0.1, 2, 1.95 + up * 0.55), 31)
        camera("Cam_back", (15 + up / 2, 20 + up / 2, 9.5 + up), (0, 4.5, 1.6 + up / 2), 34)
    scene.render.resolution_x, scene.render.resolution_y = (1200, 1200) if slim else (1600, 900)
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 64, True
