"""Puts one of the masks on an enemy in place of its head.

Run from the game/ folder, after build_masks.py: <enemy> <mask>
    blender -b --factory-startup --python-exit-code 1 --python art/masks/fit_mask.py -- tactical assault
        reads public/3D/enemies/<enemy>.glb, writes art/masks/out/<enemy>_<mask>.glb; the enemy itself is not touched
    ... -- tactical assault install
        writes over public/3D/enemies/<enemy>.glb instead. To change the mask later, first make the enemy with his own
        head again: art/soldiers/build_soldier.py -- <enemy>

Steps: delete what hangs on the Head bone, put the mask there at the size of the old head, tie it to that bone, join. The
lenses take the neon of the enemy.
Skeleton and clips stay as they are. Units: metres, -Y is the front.
"""
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.environ.get("MASK_ROOT") or os.getcwd()
OUT = os.path.join(ROOT, "art/masks/out")

# ---------------------------------------------------------------- tuning: edit these
SCALE = 1.08  # of the mask: the bodies are a little bigger than life
MIDDLE = Vector((0.0, 0.004, 1.765))  # where the middle of the head goes, body at rest


SHADE = {"soldier": 0.16, "trooper": 0.3}  # brightness of the mask on this enemy: the white shell of `panorama` turns graphite


def tris(mesh):
    return sum(len(p.vertices) - 2 for p in mesh.polygons)


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def cut_head(body):
    """Delete the faces whose corners all follow the Head bone."""
    head = body.vertex_groups["Head"].index
    bm = bmesh.new()
    bm.from_mesh(body.data)
    weights = bm.verts.layers.deform.active
    on_head = {v for v in bm.verts if v[weights].get(head, 0) > 0.5}
    faces = [f for f in bm.faces if all(v in on_head for v in f.verts)]
    bmesh.ops.delete(bm, geom=faces, context="FACES")
    bm.to_mesh(body.data)
    bm.free()
    return len(faces)


def darken(mask, factor):
    """Multiplies the colour texture; exported as the base colour factor, so the texture itself stays."""
    for material in mask.data.materials:
        if "neon" in material.name:
            continue
        tree = material.node_tree
        base = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"]
        source = base.links[0].from_socket
        mix = tree.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs[0].default_value = 1
        a, b = [s for s in mix.inputs if s.type == "RGBA"]
        b.default_value = (factor, factor, factor, 1)
        tree.links.new(source, a)
        tree.links.new(next(s for s in mix.outputs if s.type == "RGBA"), base)


def main():
    enemy, mask_name, *rest = sys.argv[sys.argv.index("--") + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24
    objs = load(os.path.join(ROOT, f"public/3D/enemies/{enemy}.glb"))
    rig = next(o for o in objs if o.type == "ARMATURE")
    body = next(o for o in objs if o.type == "MESH" and o.vertex_groups)
    if any(m.name.split(".")[0] == "mask" for m in body.data.materials):
        sys.exit(f"{enemy} wears a mask already: run art/soldiers/build_soldier.py -- {enemy} first")
    mask = next(o for o in load(os.path.join(OUT, f"mask_{mask_name}_low.glb")) if o.type == "MESH")
    bpy.context.view_layer.update()

    before, cut = tris(body.data), cut_head(body)
    place = Matrix.Translation(MIDDLE) @ Matrix.Scale(SCALE, 4) @ mask.matrix_world
    mask.parent = None
    mask.matrix_world = place
    mask.vertex_groups.new(name="Head").add(range(len(mask.data.vertices)), 1.0, "REPLACE")
    mask.data.uv_layers[0].name = body.data.uv_layers[0].name  # or joining makes a second layer
    neon = next(m for m in body.data.materials if "neon" in m.name)  # the lenses glow like his gun
    for i, material in enumerate(mask.data.materials):
        if "neon" in material.name:
            mask.data.materials[i] = neon
    if enemy in SHADE:
        darken(mask, SHADE[enemy])
    colour = body.data.color_attributes.active_color  # the body has vertex colours: without its own the mask gets black
    if colour:
        for old in list(mask.data.color_attributes):
            mask.data.color_attributes.remove(old)
        white = mask.data.color_attributes.new(colour.name, colour.data_type, colour.domain)
        white.data.foreach_set("color", [1.0] * 4 * len(white.data))
    count = tris(mask.data)

    bpy.ops.object.select_all(action="DESELECT")
    mask.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    print(f"FIT {enemy}: {before} - {cut} head + {count} mask = {tris(body.data)} triangles")

    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    body.select_set(True)
    for material in body.data.materials:
        material.name = material.name.split(".")[0]  # "mask.001": the importer made a second one
    path = os.path.join(OUT, f"{enemy}_{mask_name}.glb")
    if "install" in rest:
        path = os.path.join(ROOT, f"public/3D/enemies/{enemy}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                              export_animation_mode="NLA_TRACKS", export_image_format="AUTO",
                              export_all_influences=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False)
    print(f"DONE {path} {os.path.getsize(path) // 1024} KB")


if __name__ == "__main__":
    main()
