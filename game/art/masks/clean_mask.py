"""The clean gas mask every variation starts from: one mask, real size, light, in named parts.

Run from the game/ folder:
    blender -b --factory-startup --python-exit-code 1 --python art/masks/clean_mask.py
        writes art/masks/mask_base.blend (to work on) and art/masks/mask_base.glb (to look at)

Steps: keep the dark one of the two masks, weld it, drop the faces that a part hides from itself or that lie on the
head, decimate, mirror the side parts so both sides match, one UV layout for all parts, four materials. The parts stay
apart and whole where another part covers them: a variation swaps or drops parts, and only then joins them.
The round look of the rubber is in its smooth normals, not in its triangles, so they are copied from the source.

Source: "Gas Mask "Hamster"" by DenisKorablyov on Sketchfab, CC-BY-4.0: the credit is due
    https://sketchfab.com/3d-models/gas-mask-hamster-81f4750839c74cb0bb088de8ff79cd11
Units: metres. Blender axes: -Y is the front of the face, +Z up. Origin: the middle of the head.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.join(os.environ.get("MASK_ROOT") or os.getcwd(), "art/masks")
SOURCE = os.path.join(HERE, "source/gas_mask_hamster.glb")
OUT = os.path.join(HERE, "mask_base")

# ---------------------------------------------------------------- tuning: edit these
SCALE = 0.095  # the hood becomes 0.19 m wide and 0.26 m high
CENTRE = Vector((1.523, 0.153, 0.04))  # source units: the middle of the hood
RAYS = 96  # directions tried per face to find out whether anybody can ever see it
HEAD_INSET = 0.004  # m: the head is taken to be the hood, this much smaller
FLAT = math.radians(1)  # faces closer to flat than this are merged (not on rubber)
SHARP = math.radians(38)  # edges above this are drawn hard (not on rubber)

HEM = math.radians(60)  # the same for the hood: only the fold at the neck

# part: (source object, material, triangles after decimating or None to leave it alone, also mirror it to the right)
PARTS = {
    "hood": ("Sphere002", "rubber", 700, False),
    "face": ("Cylinder012", "rubber", 800, False),
    "eye_right": ("Cylinder010", "rubber", None, False),
    "eye_left": ("Cylinder011", "rubber", None, False),
    "lens_right": ("Object011", "lens", None, False),
    "lens_left": ("Object009", "lens", None, False),
    "cheek": ("Cylinder013", "rubber", None, True),
    "filter": ("Cylinder017", "plastic", None, True),
    "snout": ("Cylinder015", "rubber", None, False),
    "snout_trim": ("Object007", "trim", None, False),
    "snout_cover": ("Object008", "plastic", None, False),
    "valve": ("Cylinder016", "plastic", None, False),
}
# "neon" in the name: load-skinned.ts lets such a material keep its own colour and glow
MATERIALS = {
    "rubber": dict(name="mask_rubber", color=(0.027, 0.027, 0.027), metal=0.0, rough=0.5),
    "plastic": dict(name="mask_plastic", color=(0.031, 0.031, 0.031), metal=0.0, rough=0.6),
    "trim": dict(name="mask_trim", color=(0.45, 0.45, 0.45), metal=1.0, rough=0.5),
    "lens": dict(name="mask_neon_lens", color=(0.02, 0.02, 0.025), metal=0.0, rough=0.1),
}


def tris(mesh):
    return sum(len(p.vertices) - 2 for p in mesh.polygons)


def directions(n):
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(1 - z * z)
        yield Vector((r * math.cos(golden * i), r * math.sin(golden * i), z))


def load(obj):
    """Welded, in metres around the head, facing outwards also where the source is mirrored."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    world = Matrix.Scale(SCALE, 4) @ Matrix.Translation(-CENTRE) @ obj.matrix_world
    bm.transform(world)
    if world.determinant() < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
    bm.normal_update()
    return bm


def drop_hidden(bm, occluders, dirs):
    """Delete the faces from which no ray gets out, but keep the neighbours of the seen ones: no ragged edge."""
    kept = set()
    for f in bm.faces:
        c = f.calc_center_median()
        points = [c] + [c.lerp(v.co, 0.8) for v in f.verts]
        seen = any(
            d.dot(f.normal) > 0.05 and all(t.ray_cast(p + f.normal * 2e-4, d)[0] is None for t in occluders)
            for p in points for d in dirs
        )
        if seen:
            kept.update(n for v in f.verts for n in v.link_faces)
    gone = [f for f in bm.faces if f not in kept]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    return len(gone)


def reduce(obj, target):
    bpy.context.view_layer.objects.active = obj
    if target is None or tris(obj.data) <= target:
        return
    m = obj.modifiers.new("d", "DECIMATE")
    m.ratio = target / tris(obj.data)
    m.use_symmetry = obj.name in ("hood", "face")
    m.symmetry_axis = "X"
    bpy.ops.object.modifier_apply(modifier=m.name)


def copy_normals(obj, reference):
    bpy.context.view_layer.objects.active = obj
    m = obj.modifiers.new("n", "DATA_TRANSFER")
    m.object = reference
    m.use_loop_data = True
    m.data_types_loops = {"CUSTOM_NORMAL"}
    m.loop_mapping = "POLYINTERP_LNORPROJ"
    bpy.ops.object.modifier_apply(modifier=m.name)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SOURCE)
    bpy.context.view_layer.update()
    source = {o.name.split("_")[0]: o for o in bpy.context.scene.objects if o.type == "MESH"}
    meshes = {part: load(source[spec[0]]) for part, spec in PARTS.items()}
    trees = {part: BVHTree.FromBMesh(bm) for part, bm in meshes.items()}
    head = meshes["hood"].copy()
    for v in head.verts:
        v.co -= v.normal * HEAD_INSET
    head_tree = BVHTree.FromBMesh(head)
    dirs = list(directions(RAYS))
    for old in list(bpy.data.objects):
        bpy.data.objects.remove(old)
    for block in (bpy.data.meshes, bpy.data.materials):
        for item in list(block):
            block.remove(item)

    materials = {}
    for key, spec in MATERIALS.items():
        mat = materials[key] = bpy.data.materials.new(spec["name"])
        if mat.node_tree is None:
            mat.use_nodes = True
        node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        node.inputs["Base Color"].default_value = (*spec["color"], 1)
        node.inputs["Metallic"].default_value = spec["metal"]
        node.inputs["Roughness"].default_value = spec["rough"]

    done = []
    for part, (_, material, target, mirrored) in PARTS.items():
        bm = meshes[part]
        rubber = material == "rubber"
        if rubber:
            whole = bpy.data.meshes.new("whole")
            bm.to_mesh(whole)
            whole.shade_smooth()
            for attribute in ("custom_normal", "sharp_edge"):
                if attribute in whole.attributes:
                    whole.attributes.remove(whole.attributes[attribute])
            reference = bpy.data.objects.new("whole", whole)
            bpy.context.scene.collection.objects.link(reference)
        before = sum(len(f.verts) - 2 for f in bm.faces)
        if part == "hood":  # whole under the mask, so parts can be moved; its inside only shows from the neck
            hidden = drop_hidden(bm, [trees["hood"]], [d for d in dirs if d.z > -0.35])
        else:
            hidden = drop_hidden(bm, [trees[part], head_tree], dirs)
        if not rubber:
            bmesh.ops.dissolve_limit(bm, angle_limit=FLAT, verts=bm.verts, edges=bm.edges)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        for layer in list(bm.loops.layers.uv):
            bm.loops.layers.uv.remove(layer)
        name = part + "_left" if mirrored else part
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        for attribute in ("custom_normal", "sharp_edge", "sharp_face"):
            if attribute in mesh.attributes:
                mesh.attributes.remove(mesh.attributes[attribute])
        mesh.materials.clear()
        mesh.materials.append(materials[material])
        for p in mesh.polygons:
            p.material_index = 0
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        reduce(obj, target)
        mesh.shade_smooth()
        if rubber:
            if part == "hood":  # a thin shell: it would get the normals of its inside
                mesh.set_sharp_from_angle(angle=HEM)
            else:
                copy_normals(obj, reference)
            bpy.data.objects.remove(reference)
            bpy.data.meshes.remove(whole)
        else:
            mesh.set_sharp_from_angle(angle=SHARP)
        mesh = obj.data
        done.append(obj)
        print(f"PART {name}: {before} -> {tris(mesh)} triangles, {hidden} hidden faces dropped")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in done:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = done[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.006)
    bpy.ops.object.mode_set(mode="OBJECT")

    for obj in list(done):  # after the UVs: both sides share the same texture space
        if not obj.name.endswith("_left") or not PARTS.get(obj.name[:-5], (0, 0, 0, False))[3]:
            continue
        mesh = obj.data.copy()
        mesh.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
        mesh.flip_normals()
        twin = bpy.data.objects.new(obj.name[:-5] + "_right", mesh)
        mesh.name = twin.name
        bpy.context.scene.collection.objects.link(twin)
        done.append(twin)

    root = bpy.data.objects.new("mask_base", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in done:
        obj.parent = root
    print("TOTAL", sum(tris(o.data) for o in done), "without hood", sum(tris(o.data) for o in done if o.name != "hood"))
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=OUT + ".blend", compress=True)
    bpy.ops.export_scene.gltf(filepath=OUT + ".glb", export_format="GLB", export_yup=True)


if __name__ == "__main__":
    main()
