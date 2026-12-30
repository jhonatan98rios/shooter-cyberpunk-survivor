"""Procedural materials baked to textures, for build_hand.py and gun_kit.py."""
import os
import tempfile

import bpy
import numpy as np

QUALITY = {"color": 88, "normal": 80, "orm": 85}  # WebP. The exporter copies these files as they are
ORM_MAX = 512  # px: roughness, metal and occlusion are soft, half the size does not show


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


def bake(ob, looks, rich_material, name, size, reach=0.03):
    """Bakes rich_material(look) of each slot to three textures: colour, normal, and occlusion + roughness + metal.
    The neon is no texture. reach: how far occlusion looks, metres."""
    scene = bpy.context.scene
    engine = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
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
    scene.world.light_settings.distance = reach
    ao = run("AO", samples=48)
    images = {}
    orm = shrink(np.stack([ao[:, 0], rough[:, 0], metal[:, 0]], 1).reshape(size, size, 3), ORM_MAX)
    color = color * (0.45 + 0.55 * ao)  # the cheap materials have no occlusion map
    srgb = np.where(color <= 0.0031308, color * 12.92, 1.055 * np.clip(color, 0, None) ** (1 / 2.4) - 0.055)
    for kind, data, space in (("color", srgb.reshape(size, size, 3), "sRGB"), ("normal", normal.reshape(size, size, 3), "Non-Color"), ("orm", orm, "Non-Color")):
        images[kind] = webp(f"{name}_{kind}", data, space, QUALITY[kind])
    for i, m in enumerate(old):
        ob.data.materials[i] = m
    for m in [r[0] for r in rich.values()] + [plain]:
        bpy.data.materials.remove(m)
    bpy.data.images.remove(target)
    scene.render.engine = engine
    return images


def shrink(data, most):
    """Averages blocks of pixels until the side is at most `most`. Sizes are powers of two."""
    k = max(1, len(data) // most)
    side = len(data) // k
    return data.reshape(side, k, side, k, -1).mean((1, 3))


def webp(name, data, space, quality):
    """An image packed as a WebP file of the given quality."""
    size = len(data)
    im = bpy.data.images.new(name, size, size)
    im.colorspace_settings.name = space
    im.pixels.foreach_set(np.dstack([np.clip(data, 0, 1), np.ones((size, size))]).astype(np.float32).ravel())
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, name + ".webp")
        im.file_format = "WEBP"
        im.save(filepath=path, quality=quality)
        bpy.data.images.remove(im)
        im = bpy.data.images.load(path)
        im.pack()
    im.name = name
    im.colorspace_settings.name = space
    return im


def occlusion_group():
    """The glTF exporter reads the occlusion map from a node group with this name."""
    name = "glTF Material Output"
    g = bpy.data.node_groups.get(name)
    if not g:
        g = bpy.data.node_groups.new(name, "ShaderNodeTree")
        g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return g


def textured_material(name, images):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    n = Nodes(m.node_tree)
    b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    tex = {k: n.new("ShaderNodeTexImage", image=im) for k, im in images.items()}
    n.link(tex["color"].outputs[0], b.inputs["Base Color"])
    split = n.new("ShaderNodeSeparateColor")
    n.link(tex["orm"].outputs[0], split.inputs[0])
    n.link(split.outputs[1], b.inputs["Roughness"])
    n.link(split.outputs[2], b.inputs["Metallic"])
    group = n.new("ShaderNodeGroup", node_tree=occlusion_group())
    n.link(split.outputs[0], group.inputs[0])
    normal = n.new("ShaderNodeNormalMap")
    n.link(tex["normal"].outputs[0], normal.inputs["Color"])
    n.link(normal.outputs[0], b.inputs["Normal"])
    return m
