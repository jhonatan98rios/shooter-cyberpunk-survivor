"""Houses of the suburb: inherited, more than 50 years old. Flat slab, water tank, porch.

House01: one floor, beige. House02: the same house in white, with a second floor and a balcony over the porch.
Run inside Blender (exec, or the text editor), then build("House02") and, for the pictures, stage("House02"). Each house
has its own scene of the same name; no other is touched.
Units: metres. Front towards -Y, x along the street, ground at z = 0. The look is procedural and has to be baked for the game.
"""
import bpy
import bmesh
from mathutils import Vector

W, D = 13.0, 9.0          # of the walls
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
}


def build(NAME):
    spec = HOUSES[NAME]
    floors = spec["floors"]
    PRE = "H" + str(int(NAME[-2:])) + "_"
    TOP_CEIL, TOP = CEIL + (floors - 1) * STOREY, ROOF + (floors - 1) * STOREY

    scene = bpy.data.scenes.get(NAME) or bpy.data.scenes.new(NAME)
    for o in list(scene.collection.all_objects):
        if not o.name.startswith(("Stage", "Cam")):
            bpy.data.objects.remove(o, do_unlink=True)
    for m in [m for m in bpy.data.materials if m.name.startswith(PRE)]:
        bpy.data.materials.remove(m)
    bpy.context.window.scene = scene

    # ---- materials ----
    def material(name, color, rough=0.8, metal=0.0, emit=None, wear=None):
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
            n = N("ShaderNodeMath"); n.operation = op; n.use_clamp = True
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

        dirt, much, under = wear
        z = xyz.outputs[2]
        col = mix(ramp(noise(0.9), 0.35, 0.7), color, tuple(c * 0.84 for c in color))  # the paint has faded unevenly
        under_slab = ramp(z, TOP_CEIL - 1.85, TOP_CEIL, 0.0, 1.0)
        if floors > 1:  # and under the slab between the floors
            under_slab = math_("ADD", under_slab, math_("MULTIPLY", ramp(z, 1.2, CEIL), math_("LESS_THAN", z, ROOF)))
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
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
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

    def wall(origin, u, length, holes, z0=0.0, z1=CEIL):
        n = (u[1], -u[0])

        def at(a, z, out=0.0):
            return (origin[0] + u[0] * a + n[0] * out, origin[1] + u[1] * a + n[1] * out, z)

        def quad(*p):
            wall_bm.faces.new([wall_bm.verts.new(q) for q in p])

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
    add("Walls", wall_bm, WALL)
    for kind, mat in (("frame", FRAME), ("iron", IRON), ("glass", GLASS), ("lit", CURTAIN), ("sill", CONCRETE), ("wood", WOOD), ("metal", METAL)):
        boxes(kind.capitalize(), mat, parts[kind])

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
    bm = bmesh.new()
    tube(bm, (tx, ty, z), (tx, ty, z + 0.85), 0.70, 24, 0.84)
    tube(bm, (tx, ty, z + 0.85), (tx, ty, z + 0.93), 0.90, 24)       # rim of the lid
    tube(bm, (tx, ty, z + 0.93), (tx, ty, z + 1.08), 0.88, 24, 0.35)  # lid
    tube(bm, (tx, ty, z + 1.08), (tx, ty, z + 1.13), 0.2, 12)
    for h in (0.3, 0.58):
        r = 0.70 + 0.14 * h / 0.85
        tube(bm, (tx, ty, z + h - 0.02), (tx, ty, z + h + 0.02), r + 0.02, 24)
    add("Water_tank", bm, TANK, smooth=True)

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

    own = [o for o in scene.collection.objects if not o.name.startswith(("Stage", "Cam"))]
    print(NAME, "objects", len(own), "triangles", sum(len(p.vertices) - 2 for o in own for p in o.data.polygons))
    return own


def stage(NAME):
    """Neutral studio light and two cameras, Cam_front and Cam_back, for the review pictures."""
    scene = bpy.data.scenes[NAME]
    up = (HOUSES[NAME]["floors"] - 1) * STOREY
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
    scene.camera = camera("Cam_front", (3.6 + up / 2, -14.5 - up, 2.5 + up / 2), (0.1, 2, 1.95 + up * 0.55), 31)
    camera("Cam_back", (15 + up / 2, 20 + up / 2, 9.5 + up), (0, 4.5, 1.6 + up / 2), 34)
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 64, True
