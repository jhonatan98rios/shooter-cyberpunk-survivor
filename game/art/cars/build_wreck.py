"""The burnt-out wrecks that replace the cars when they blow up, each made from the car's own GLB.

Run from the game/ folder:
    blender -b --factory-startup --python art/cars/build_wreck.py -- export [car ...]
        writes public/3D/cars/<file>_wreck.glb for the cars named (keys of CARS below), or for all of them
Without "export" it only builds the scenes CAR_WRECK_<car>, to look at (set WRECK_ROOT to the game/ folder if needed).

There is one recipe, written in the measurements of the Panamera. Every other car lists where its own nose, axles,
doors, roof... are (Car.y and Car.z), and the recipe is stretched to fit.

Two meshes, one material each, no textures (colour is per vertex):
    Wreck  the shell, cabin, engine, wheels and torn-off panels. Lit, opaque
    Fire   flames. Unlit, opaque
The game adds the smoke itself (app/city/cars/damage-fx.ts).
Both have their origin at the car's centre, on the ground, in metres and with the front at +Z in the GLB.
That is also how the Panamera's own GLB is; the two police cars are not (see Car.turn, scale and centre).
The source cars are CC-BY-4.0 (authors in CARS): the credit is due for the wrecks too.
Units: metres. Blender axes: -Y is the front of the car, +Z up, +X its left.
"""
import json
import math
import os
import random
import struct
import sys
from dataclasses import dataclass

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

ROOT = os.environ.get("WRECK_ROOT") or os.getcwd()
FOLDER = os.path.join(ROOT, "public/3D/cars")

# ---------------------------------------------------------------- tuning: edit these
SEED = 7
CRUMPLE = 0.055  # m, random dents
CHAR = (0.010, 0.009, 0.009)  # linear rgb
SOOT = (0.028, 0.025, 0.024)
RUST = (0.15, 0.046, 0.014)
ASH = (0.15, 0.14, 0.13)
RED = (0.16, 0.012, 0.014)  # what is left of the paint
WHITE = (0.30, 0.29, 0.27)
LAMP_RED = (0.30, 0.012, 0.010)
LAMP_BLUE = (0.012, 0.030, 0.26)
OLD_PAINT = (0.075, 0.07, 0.06)  # for the old cars, which come in several colours
STEEL = (0.065, 0.062, 0.06)
FLAMES = ((1.0, 0.10, 0.008), (1.0, 0.32, 0.02), (1.0, 0.78, 0.22))  # outside to core
# base (x, y, z), radius, height
FIRES = [
    ((0.12, -1.72, 0.55), 0.30, 1.05),
    ((-0.40, -1.50, 0.52), 0.20, 0.70),
    ((0.50, -2.00, 0.45), 0.15, 0.50),
    ((0.10, -0.25, 0.40), 0.22, 0.62),
    ((-0.38, 0.72, 0.42), 0.27, 0.85),
    ((0.35, 1.75, 0.60), 0.20, 0.72),
    ((-0.98, 0.35, 0.02), 0.12, 0.36),
    ((1.00, 1.90, 0.02), 0.10, 0.28),
]


# ---------------------------------------------------------------- the cars
# Where things are on the Panamera. y: nose, front and back of the bonnet's lid, ..., z: ground, floor, sill, waist, roof
REF_Y = (-2.58, -2.2, -1.55, -1.22, -0.72, 0.33, 1.24, 1.34, 2.45)  # nose, lid, front axle, lid, door, door, rear seat, rear axle, tail
REF_Z = (0.0, 0.17, 0.36, 0.85, 1.33)


@dataclass
class Car:
    file: str
    glass: object  # of a texture colour (r, g, b): is it a window?
    paint: tuple
    painted: object  # of a face's centre in the Panamera's measurements: may paint have survived there?
    y: tuple = REF_Y  # the same places on this car, once it is turned, scaled and centred
    z: tuple = REF_Z
    turn: float = 0.0  # degrees around Z that bring its front to -Y
    scale: float = 1.0
    centre: tuple = (0.0, 0.0, 0.0)  # its middle on the ground, after the turn and the scale
    axle: float = 0.80  # m from the middle to a wheel
    rim: float = 1.0  # size of the bare wheels
    sink: float = 0.13  # m the body drops: the tyres are gone
    # Of the separate pieces of the model, by their box (low corner, high corner). None: the shell is the biggest piece
    shell: object = None
    light_bar: object = None
    lamps: tuple = ()  # colours of the light bar at -X and at +X
    door_paint: bool = False  # paint left on the doors that came off
    script: tuple = ()  # (file in art/, name) of a car that a script of ours builds: its shell comes from there, not from the GLB


CARS = {
    # kulonee, https://sketchfab.com/3d-models/porsche-panamera-low-poly-stylized-f38a3a838e134e5981dea90f235be6c2
    "panamera": Car(
        file="porsche_panamera",
        glass=lambda c: max(c) < 0.15,
        paint=RED,
        painted=lambda r: r.y > 1.2 and r.z < 0.72,
    ),
    # Jasmin Daniel, https://sketchfab.com/3d-models/police-car-low-poly-0f5b12ea1f474887b9664fd7a171c17a
    "police_car": Car(
        file="police_car",
        glass=lambda c: c[2] > 0.2 and c[2] > 1.25 * c[0],
        paint=WHITE,
        painted=lambda r: abs(r.x) > 0.7 and -0.72 < r.y < 1.3 and r.z < 0.95,
        y=(-2.84, -2.40, -1.72, -0.98, -0.88, 0.30, 1.10, 1.476, 2.84),
        z=(0.0, 0.25, 0.40, 1.03, 1.57),
        turn=-90,
        centre=(0.0, -0.156, -0.227),
        axle=0.85,
        shell=lambda lo, hi: lo.z > 0.2 and hi.z < 1.59 and max(abs(lo.x), abs(hi.x)) < 1.05 and hi.y - lo.y > 0.22 or hi.y < -2.4,
        light_bar=lambda lo, hi: lo.z > 1.5,
        lamps=(LAMP_RED, LAMP_BLUE),
        door_paint=True,
    ),
    # TSB3DMODELS, https://sketchfab.com/3d-models/2019-ford-ranger-raptor-police-cities-skylines-47ce3eac47524efc85363cca7513751a
    "ranger": Car(
        file="ford_ranger_raptor_police",
        glass=lambda c: c[2] > 0.2 and c[2] > 1.25 * c[0],
        paint=WHITE,
        painted=lambda r: abs(r.x) > 0.7 and -0.72 < r.y < 1.24 and r.z < 0.95,
        y=(-2.68, -2.40, -1.81, -1.42, -1.17, -0.07, 0.78, 1.47, 2.68),
        z=(0.0, 0.50, 0.62, 1.33, 1.86),
        scale=0.0259,
        centre=(0.0, 0.17, -0.76),
        axle=0.84,
        rim=1.15,
        sink=0.15,
        shell=lambda lo, hi: lo.z > 0.2 and hi.z < 1.88 and hi.x - lo.x > 1.0,
        light_bar=lambda lo, hi: lo.z > 1.8,
        lamps=(LAMP_BLUE, LAMP_RED),
        door_paint=True,
    ),
    # ours, for the suburb
    "old_car": Car(
        file="old_car_01",
        glass=None,
        paint=OLD_PAINT,
        painted=lambda r: r.y > 1.2 and r.z < 0.72 or r.x < -0.7 and r.y > 0.3,
        y=(-2.1, -1.95, -1.27, -0.93, -0.71, 0.19, 0.95, 1.23, 2.1),
        z=(0.0, 0.17, 0.23, 0.90, 1.37),
        axle=0.70,
        rim=0.8,
        sink=0.10,
        door_paint=True,
        script=("props/suburb_cars.py", "OldCar01"),
    ),
    "old_truck": Car(
        file="old_truck_01",
        glass=None,
        paint=OLD_PAINT,
        painted=lambda r: r.y > 1.2 and r.z < 0.85 or r.x < -0.7 and r.y > 0.3,
        y=(-2.35, -2.2, -1.50, -0.84, -0.78, 0.27, 0.36, 1.40, 2.35),
        z=(0.0, 0.40, 0.46, 1.09, 1.70),
        axle=0.76,
        rim=1.1,
        sink=0.13,
        door_paint=True,
        script=("props/suburb_cars.py", "OldTruck01"),
    ),
}

rng = random.Random(SEED)
car = CARS["panamera"]  # the one being built


def stretch(v, a, b):
    """v, measured on the scale a, on the scale b."""
    if a == b:
        return v
    i = next((i for i in range(1, len(a) - 1) if v < a[i]), len(a) - 1)
    return b[i - 1] + (v - a[i - 1]) * (b[i] - b[i - 1]) / (a[i] - a[i - 1])


def ref(p):
    """A point of this car in the Panamera's measurements."""
    return Vector((p.x, stretch(p.y, car.y, REF_Y), stretch(p.z, car.z, REF_Z)))


def fit(x, y, z):
    """The other way round."""
    return x, stretch(y, REF_Y, car.y), stretch(z, REF_Z, car.z)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


class Mesh:
    """Collects loose faces with one flat colour each."""

    def __init__(self):
        self.verts, self.faces, self.colors = [], [], []

    def add(self, verts, faces, color):
        """color: rgb(a), or a function of the face's centre."""
        n = len(self.verts)
        self.verts += [Vector(v) for v in verts]
        for f in faces:
            self.faces.append([n + i for i in f])
            centre = sum((Vector(verts[i]) for i in f), Vector()) / len(f)
            self.colors.append(color(centre) if callable(color) else color)

    def build(self, name, material):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)
        layer = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        for p, c in zip(me.polygons, self.colors):
            for i in p.loop_indices:
                layer.data[i].color = c if len(c) == 4 else (*c, 1.0)
        me.color_attributes.active_color = layer
        me.materials.append(material)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        return o


# ---------------------------------------------------------------- colour
def burnt(c, paint=True, everywhere=False):
    """Soot everywhere, rust in patches, ash on what looks up, paint only where the car says (or everywhere)."""
    n = noise.noise(c * 1.7 + Vector((3, 1, 7)))
    fine = noise.noise(c * 5.0)
    col = mix(CHAR, SOOT, 0.5 + fine)
    col = mix(col, RUST, (n + 0.35 * fine - 0.08) * 3.2)
    if paint and (everywhere or car.painted(ref(c))):
        col = mix(col, car.paint, (noise.noise(c * 2.3) + 0.25) * 2)
    if ref(c).z > 0.8:
        col = mix(col, ASH, (noise.noise(c * 2.9 + Vector((9, 0, 0))) - 0.12) * 1.8)
    k = rng.uniform(0.75, 1.3)
    return tuple(x * k for x in col)


def metal(c):
    return mix(burnt(c, paint=False), STEEL, rng.uniform(0.1, 0.7))


# ---------------------------------------------------------------- shapes
def box(out, size, matrix, color=metal, jitter=0.012):
    x, y, z = (s / 2 for s in size)
    v = [matrix @ Vector((a * x, b * y, c * z)) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    v = [p + Vector([rng.uniform(-jitter, jitter) for _ in range(3)]) for p in v]
    out.add(v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], color)


def inside(x, y, z, *turn):
    """at(), with the place given in the Panamera's measurements."""
    return at(*fit(x, y, z), *turn)


def at(x, y, z, rx=0.0, ry=0.0, rz=0.0):
    return Matrix.Translation((x, y, z)) @ Euler([math.radians(a) for a in (rx, ry, rz)]).to_matrix().to_4x4()


def rim(out, matrix, sides=10):
    """A bare wheel: barrel, five spokes and rags of melted tyre. Its axle is X."""
    matrix = matrix @ Matrix.Scale(car.rim, 4)
    r, half, inner = 0.27, 0.10, 0.20
    ring = lambda x, rad: [matrix @ Vector((x, math.cos(2 * math.pi * i / sides) * rad, math.sin(2 * math.pi * i / sides) * rad)) for i in range(sides)]
    v = ring(-half, r) + ring(half, r) + ring(-half * 0.8, inner) + ring(half * 0.8, inner)
    f = []
    for i in range(sides):
        j = (i + 1) % sides
        a, b, c, d = 0, sides, 2 * sides, 3 * sides
        f += [(a + i, a + j, b + j, b + i), (a + i, c + i, c + j, a + j), (b + i, b + j, d + j, d + i), (c + i, d + i, d + j, c + j)]
    out.add(v, f, metal)
    for i in range(5):
        turn = Matrix.Rotation(2 * math.pi * i / 5, 4, "X")
        box(out, (0.05, 0.055, 0.20), matrix @ turn @ at(0.03, 0, 0.11), jitter=0.004)
    box(out, (0.12, 0.10, 0.10), matrix)


# ---------------------------------------------------------------- the shell
def own_shell():
    """load_shell() for a car of our own: its body, open where the windows were and under the cabin."""
    path = os.path.join(ROOT, "art", car.script[0])
    source = {"__name__": "source", "__file__": path}
    exec(compile(open(path).read(), path, "exec"), source)
    scene = bpy.context.scene
    objects = source["build"](car.script[1])
    bpy.context.window.scene = scene
    find = lambda *names: [o for o in objects if o.name.startswith(names)]
    bm = bmesh.new()
    for o in find("Cabin"):
        bm.from_mesh(o.data)
    corners = [v.co.copy() for v in bm.verts]
    low, high = (Vector([pick(v[i] for v in corners) for i in range(3)]) for pick in (min, max))
    for o in find("Windows", "Plastic"):
        for pane in o.data.polygons:
            p = [o.data.vertices[i].co.copy() for i in pane.vertices]
            n, centre = pane.normal.copy(), sum(p, Vector()) / len(p)
            wall = lambda f: abs(f.normal.dot(n)) > 0.97 and abs((f.calc_center_median() - centre).dot(n)) < 0.03
            planes = []
            for a, b in zip(p, p[1:] + p[:1]):
                out = (b - a).cross(n).normalized()
                planes.append((a, out if out.dot(a - centre) > 0 else -out))
            for a, out in planes:
                bm.normal_update()
                faces = [f for f in bm.faces if wall(f)]
                bmesh.ops.bisect_plane(bm, geom=[*{v for f in faces for v in f.verts}, *{e for f in faces for e in f.edges}, *faces], plane_co=a, plane_no=out, dist=0.001)
            bm.normal_update()
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if wall(f) and all((f.calc_center_median() - a).dot(out) < 0 for a, out in planes)], context="FACES")
    for f in [f for f in bm.faces if f.normal.z < -0.9]:  # its bottom
        bm.faces.remove(f)
    for o in find("Body_shell", "Bed_shell"):
        body = bmesh.new()
        body.from_mesh(o.data)
        body.normal_update()
        under = lambda f, c: abs(f.normal.z) > 0.6 and c.z > low.z - 0.15 and abs(c.x) < high.x - 0.09 and low.y + 0.06 < c.y < high.y - 0.06
        bmesh.ops.delete(body, geom=[f for f in body.faces if under(f, f.calc_center_median())], context="FACES")
        me = bpy.data.meshes.new("part")
        body.to_mesh(me)
        body.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    bm.faces.layers.int.new("glass")
    return bm, None


def load_shell():
    """The bodywork as one bmesh, turned and in metres, with the glass marked; and the light bar as (vertices, faces)."""
    if car.script:
        return own_shell()
    before = set(bpy.data.objects)
    images, materials, meshes = set(bpy.data.images), set(bpy.data.materials), set(bpy.data.meshes)
    bpy.ops.import_scene.gltf(filepath=os.path.join(FOLDER, car.file + ".glb"))
    bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in before]
    body = max((o for o in new if o.type == "MESH"), key=lambda o: len(o.data.polygons))
    links = body.data.materials[0].node_tree.links
    image = next(l.from_node.image for l in links if l.from_node.type == "TEX_IMAGE" and l.to_socket.identifier in ("Base Color", "A_Color", "B_Color"))
    w, h = image.size
    pixels = image.pixels[:]
    bm = bmesh.new()
    bm.from_mesh(body.data)
    turn = Matrix.Rotation(math.radians(car.turn), 4, "Z") @ Matrix.Scale(car.scale, 4)
    bm.transform(Matrix.Translation(-Vector(car.centre)) @ turn @ body.matrix_world)
    uv = bm.loops.layers.uv[0]
    glass = bm.faces.layers.int.new("glass")
    for f in bm.faces:
        u = sum((l[uv].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
        i = (int(u.y * h) % h * w + int(u.x * w) % w) * 4
        f[glass] = int(car.glass(pixels[i : i + 3]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
    todo, pieces = set(bm.faces), []
    while todo:
        stack, piece = [todo.pop()], []
        while stack:
            f = stack.pop()
            piece.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g in todo:
                        todo.remove(g)
                        stack.append(g)
        pieces.append(piece)

    def chosen(test):
        corners = lambda p: [Vector([pick(v.co[i] for f in p for v in f.verts) for i in range(3)]) for pick in (min, max)]
        return {f for p in pieces if test(*corners(p)) for f in p}

    bar = chosen(car.light_bar) if car.light_bar else set()
    light_bar = take(bm, lambda f, c: f in bar) if bar else None
    pieces = [p for p in pieces if p[0].is_valid]
    keep = chosen(car.shell) if car.shell else set(max(pieces, key=len))
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in keep], context="FACES")
    for o in new:
        bpy.data.objects.remove(o)
    for block, old in ((bpy.data.meshes, meshes), (bpy.data.materials, materials), (bpy.data.images, images)):
        for x in set(block) - old:
            block.remove(x)
    return bm, light_bar


def cut(bm, axis, value):
    normal = Vector([float(i == axis) for i in range(3)])
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=normal * value, plane_no=normal, dist=0.004)


def take(bm, test):
    """Removes the faces that pass the test and returns them as (vertices, faces)."""
    picked = [f for f in bm.faces if test(f, f.calc_center_median())]
    verts = list({v for f in picked for v in f.verts})
    index = {v: i for i, v in enumerate(verts)}
    piece = [v.co.copy() for v in verts], [[index[v] for v in f.verts] for f in picked]
    bmesh.ops.delete(bm, geom=picked, context="FACES")
    return piece


def crush(p):
    """Where a point of the healthy body ends up."""
    q, r = p.copy(), ref(p)
    nose = max(0.0, min(1.0, (-r.y - 1.2) / 1.35))
    q.y += 0.30 * nose**2  # the front is pushed in...
    q.z += 0.10 * nose * math.sin(p.x * 5 + 1)
    q.x += 0.10 * nose * math.sin(p.z * 7)
    roof = max(0.0, min(1.0, (r.z - 0.95) / 0.4))
    dent = math.exp(-(((p.x - 0.25) / 0.55) ** 2) - ((r.y - 0.1) / 0.75) ** 2)
    q.z -= roof * (0.07 + 0.24 * dent)  # ...the roof caved in, more on one side
    q.x += roof * 0.07
    q += noise.noise_vector(p * 2.6) * CRUMPLE * 1.3 + noise.noise_vector(p * 6.5) * CRUMPLE * 0.6
    q.z += -car.sink + 0.018 * p.x - 0.022 * p.y  # sits on its rims, nose up
    q.z = max(q.z, 0.015)
    return q


def panel(out, piece, matrix, bend=0.06, color=burnt):
    """A torn-off panel: centred, dented, then put where `matrix` says."""
    verts, faces = piece
    if not faces:
        raise SystemExit("a panel came out empty: check the cuts against the source model")
    centre = sum(verts, Vector()) / len(verts)
    out.add([matrix @ (v - centre + noise.noise_vector(v * 3.1) * bend) for v in verts], faces, color)


def fallen_light_bar(out, piece):
    """It broke loose and lies askew on the sunken roof, its lamps melted."""
    verts, faces = piece
    centre = sum(verts, Vector()) / len(verts)
    rest = crush(Vector((centre.x, centre.y, car.z[-1])))
    half = (max(v.z for v in verts) - min(v.z for v in verts)) / 2
    matrix = at(rest.x - 0.10, rest.y - 0.12, rest.z + half + 0.02, 6, 9, 17)

    def lamp(c):
        x = (matrix.inverted() @ c).x
        color = burnt(c, paint=False)
        return mix(color, car.lamps[x > 0], 0.35 + noise.noise(c * 6)) if abs(x) > 0.17 else color

    out.add([matrix @ (v - centre + noise.noise_vector(v * 4) * 0.05) for v in verts], faces, lamp)


def build_wreck(out):
    bm, light_bar = load_shell()
    glass = bm.faces.layers.int["glass"]
    for axis, value in ((1, -2.2), (1, -1.22), (1, -0.72), (1, 0.33), (1, 1.12), (2, 0.36), (0, -0.62), (0, 0.62)):
        cut(bm, axis, fit(*[value] * 3)[axis])
    bm.normal_update()
    up = lambda f: abs(f.normal.z)

    def rip(test):  # take(), with the face's centre in the Panamera's measurements
        return take(bm, lambda f, c: test(f, ref(c)))

    # windscreen and rear window
    rip(lambda f, c: f[glass] and c.z > 0.9 and up(f) > 0.25 and abs(c.x) < 0.85)
    hood = rip(lambda f, c: -2.2 < c.y < -1.22 and abs(c.x) < 0.62 and c.z > 0.68 and up(f) > 0.6)
    side = lambda f, c: abs(f.normal.x) > 0.45 and abs(c.x) > 0.62 and 0.36 < c.z < 1.0
    door_l = rip(lambda f, c: c.x > 0 and -0.72 < c.y < 0.33 and side(f, c))
    door_r = rip(lambda f, c: c.x < 0 and -0.72 < c.y < 0.33 and side(f, c))
    # holes torn in the thin parts
    take(bm, lambda f, c: noise.noise(c * 3.3 + Vector((5, 2, 0))) > 0.47 and c.z > 0.4)
    # finer triangles where it bends most
    long = [e for e in bm.edges if e.calc_length() > 0.55]
    bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    out.add([crush(v.co) for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], burnt)
    bm.free()

    # panels: bonnet thrown open, one door hanging, the other on the ground
    door = lambda c: burnt(c, everywhere=car.door_paint)
    panel(out, hood, inside(0.10, -1.42, 1.12, -48, 9, 6), 0.16)
    panel(out, door_l, inside(1.12, -0.62, 0.48, 0, 8, 52), 0.07, door)
    panel(out, door_r, at(-1.55, 0.30, 0.10, 6, 84, 24), 0.07, door)

    # floor, firewall and pillars that the glass used to hide
    dark = lambda c: tuple(x * 0.8 for x in burnt(c))
    box(out, (1.55, 3.3, 0.06), inside(0, 0.2, 0.17, 1), dark, 0.02)
    box(out, (1.45, 0.05, 0.55), inside(0, -1.12, 0.46, 6), dark, 0.03)
    box(out, (1.40, 0.24, 0.16), inside(0, -0.88, 0.66, 12, 3), dark, 0.03)
    box(out, (1.35, 0.06, 0.45), inside(0, 1.45, 0.45, -10), dark, 0.03)
    # seats: bare frames
    for x, lean in ((0.36, -16), (-0.36, -28)):
        box(out, (0.46, 0.46, 0.10), inside(x, 0.0, 0.36, 4))
        for dx in (-0.19, 0.19):
            box(out, (0.05, 0.06, 0.62), inside(x + dx, 0.30, 0.64, lean))
        for dz in (0.50, 0.66, 0.84):
            box(out, (0.40, 0.035, 0.05), inside(x, 0.30 + (dz - 0.64) * math.tan(math.radians(-lean)), dz, lean))
    box(out, (1.15, 0.42, 0.10), inside(0, 0.98, 0.36, 5))
    box(out, (1.15, 0.07, 0.42), inside(0, 1.24, 0.58, -20))
    # steering wheel on its column
    box(out, (0.05, 0.36, 0.05), inside(0.36, -0.68, 0.66, -22))
    wheel = inside(0.36, -0.50, 0.73, 68)
    for i in range(8):
        box(out, (0.135, 0.03, 0.03), wheel @ Matrix.Rotation(math.pi * i / 4, 4, "Z") @ at(0, 0.165, 0), jitter=0.004)
    # engine
    box(out, (0.62, 0.62, 0.34), inside(0.02, -1.66, 0.42, 3, 5, 8))
    for x in (-0.18, 0.20):
        box(out, (0.17, 0.55, 0.12), inside(x, -1.66, 0.62, 3, x * 90, 8))
    box(out, (1.0, 0.07, 0.32), inside(0.03, -2.08, 0.40, -14, 0, 5))

    # wheels: three on their axles, askew; the fourth rolled off
    front, rear, drop = car.y[2], car.y[7], 0.27 * car.rim
    rim(out, at(car.axle, front, drop, 0, 10, 16))
    rim(out, at(car.axle, rear, drop, 20, -7, -4))
    rim(out, at(-car.axle, rear, drop, 40, 6, 5))
    rim(out, at(-1.36, front - 0.17, 0.11 * car.rim, 0, 86, 30))
    for y in (front, rear):
        box(out, (1.5, 0.07, 0.07), at(0, y, drop - 0.02, 0, 2))
    if light_bar:
        fallen_light_bar(out, light_bar)

    # scraps around it
    for _ in range(16):
        a, r = rng.uniform(0, 2 * math.pi), rng.uniform(1.0, 1.35)
        s = rng.uniform(0.05, 0.17)
        box(out, (s, s * rng.uniform(0.5, 1.6), 0.018), at(math.cos(a) * r, math.sin(a) * r * 2.1, 0.03, rng.uniform(-14, 14), rng.uniform(-14, 14), rng.uniform(0, 180)), jitter=0.02)


# ---------------------------------------------------------------- fire
def flame(out, base, radius, height, color, sides=6):
    """A crooked teardrop: narrow foot, belly, and a tip that leans back."""
    lean = Vector((rng.uniform(-0.3, 0.3), rng.uniform(0.02, 0.42), 0)) * height
    phase = rng.uniform(0, 6.3)
    verts, faces = [], []
    profile = ((0.0, 0.55), (0.18, 1.0), (0.45, 0.72), (0.74, 0.26))
    for k, (t, r) in enumerate(profile):
        for i in range(sides):
            a = 2 * math.pi * i / sides + phase + k * 0.35
            rad = radius * r * rng.uniform(0.78, 1.2)
            verts.append(base + lean * t * t + Vector((math.cos(a) * rad, math.sin(a) * rad, t * height + rng.uniform(-0.05, 0.05) * height * (k > 0))))
    verts.append(base + lean + Vector((0, 0, height)))
    for k in range(len(profile) - 1):
        for i in range(sides):
            a, b = k * sides + i, k * sides + (i + 1) % sides
            faces += [(a, b, b + sides), (a, b + sides, a + sides)]
    top = (len(profile) - 1) * sides
    faces += [(top + i, top + (i + 1) % sides, len(verts) - 1) for i in range(sides)]
    out.add(verts, faces, color)


def build_fire(out):
    # Opaque, so a hotter flame only shows where it sticks out of the colder one: it is shifted and split into tongues
    outer, middle, core = FLAMES
    for base, r, h in FIRES:
        base = Vector(fit(*base) if base[2] > 0.1 else base)

        def shade(c, z0=base.z, h=h):  # yellow at the foot, orange, red tip
            t = (c.z - z0) / h + rng.uniform(-0.10, 0.10)
            return mix(core, middle, t / 0.32) if t < 0.32 else mix(middle, outer, (t - 0.32) / 0.4)

        flame(out, base, r, h, shade)
        for i in range(3):
            a = 2.1 * i + rng.uniform(0, 1)
            off = Vector((math.cos(a), math.sin(a), 0)) * r * 0.9
            flame(out, base + off, r * 0.5, h * rng.uniform(0.4, 0.85), shade, 5)
        for _ in range(2):  # sparks
            p = base + Vector((rng.uniform(-r, r), rng.uniform(-r, r), h * rng.uniform(0.95, 1.35)))
            s = rng.uniform(0.02, 0.04)
            out.add([p + Vector(d) * s for d in ((1, 0, 0), (-0.5, 0.9, 0), (-0.5, -0.9, 0), (0, 0, 1.8))], [(0, 2, 1), (0, 1, 3), (1, 2, 3), (2, 0, 3)], middle)


# ---------------------------------------------------------------- materials, scene, export
def material(name, kind):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    tree.nodes.clear()
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    color = tree.nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Color"
    if kind == "unlit":  # see make_unlit for the export
        shader = tree.nodes.new("ShaderNodeEmission")
        tree.links.new(color.outputs["Color"], shader.inputs["Color"])
    else:
        shader = tree.nodes.new("ShaderNodeBsdfPrincipled")
        tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
        shader.inputs["Metallic"].default_value = 0.0
        shader.inputs["Roughness"].default_value = 0.85
    tree.links.new(shader.outputs[0], output.inputs["Surface"])
    m.use_backface_culling = kind != "wreck"  # the shell is one sheet, seen from inside too
    return m


def build(key):
    global car
    car = CARS[key]
    name = "CAR_WRECK_" + key
    old = bpy.data.scenes.get(name)
    if old:
        for o in list(old.objects):
            data = o.data
            bpy.data.objects.remove(o)
            if isinstance(data, bpy.types.Mesh) and not data.users:  # frees the names for the new ones
                used = list(data.materials)
                bpy.data.meshes.remove(data)
                for m in used:
                    if not m.users:
                        bpy.data.materials.remove(m)
        scene = old
    else:
        scene = bpy.data.scenes.new(name)
    bpy.context.window.scene = scene
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials):  # the game looks for these names: free them of the car built before
        for x in block:
            if x.name in ("Wreck", "Fire", "Car_Wreck", "Car_Fire"):
                x.name += "_before"
    objects = []
    for name, kind, fill in (("Wreck", "wreck", build_wreck), ("Fire", "unlit", build_fire)):
        rng.seed(SEED)
        mesh = Mesh()
        fill(mesh)
        o = mesh.build(name, material("Car_" + name, kind))
        o.data.calc_loop_triangles()
        size = [(round(min(v.co[i] for v in o.data.vertices), 2), round(max(v.co[i] for v in o.data.vertices), 2)) for i in range(3)]
        print(name, len(o.data.loop_triangles), "triangles, x y z:", size)
        objects.append(o)
    return objects


def make_unlit(path, name):
    """Blender writes an emission shader as a white glow without the vertex colours: say "unlit" in the GLB instead."""
    with open(path, "rb") as f:
        data = f.read()
    size = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + size])
    i = next(i for i, m in enumerate(gltf["materials"]) if m["name"] == name)
    gltf["materials"][i] = {
        "name": name,
        "pbrMetallicRoughness": {"metallicFactor": 0, "roughnessFactor": 1},
        "extensions": {"KHR_materials_unlit": {}},
    }
    gltf["extensionsUsed"] = sorted({*gltf.get("extensionsUsed", []), "KHR_materials_unlit"})
    text = json.dumps(gltf, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    rest = data[20 + size :]
    with open(path, "wb") as f:
        f.write(struct.pack("<4sIIII", b"glTF", 2, 20 + len(text) + len(rest), len(text), 0x4E4F534A) + text + rest)


def export(objects):
    out = os.path.join(FOLDER, car.file + "_wreck.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out, use_selection=True, use_active_scene=True, export_yup=True, export_animations=False, export_texcoords=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False,
    )
    make_unlit(out, "Car_Fire")
    print("exported:", out, os.path.getsize(out) // 1024, "KB")


args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
for key in [a for a in args if a != "export"] or CARS:
    built = build(key)
    if "export" in args or os.environ.get("WRECK_EXPORT"):
        export(built)
