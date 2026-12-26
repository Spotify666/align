"""How much of the light around him reaches each point: between two fingers of a glove, under the peak of the
helmet, where a pad meets the leg. Worked out once by Blender's own light, standing at rest, and kept with
the batter so that a phone doesn't have to."""
import bpy
import numpy as np


def scene(parts):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    out = {}
    for name, (p, t) in parts.items():
        m = bpy.data.meshes.new(name)
        m.from_pydata(np.asarray(p).tolist(), [], np.asarray(t).tolist())
        m.update()
        o = bpy.data.objects.new(name, m)
        bpy.context.scene.collection.objects.link(o)
        out[name] = o
    return out


def reaching(parts, extra=(), distance=0.16, samples=96):
    """For every point of every part, 0 (dark) to 1 (open). `extra`: things that shade and are not asked about."""
    objects = scene({**parts, **{f"extra{i}": q for i, q in enumerate(extra)}})
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device, s.cycles.samples = "CPU", samples
    s.world = bpy.data.worlds.new("w")
    s.world.light_settings.distance = distance
    s.render.bake.target = "VERTEX_COLORS"
    s.render.bake.margin = 0
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    for o in objects.values():
        o.data.materials.append(mat)
        for f in o.data.polygons:
            f.use_smooth = True
    out = {}
    for name in parts:
        o = objects[name]
        a = o.data.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
        o.data.color_attributes.active_color = a
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type="AO")
        v = np.zeros(len(a.data) * 4, np.float32)
        o.data.color_attributes["ao"].data.foreach_get("color", v)
        out[name] = v.reshape(-1, 4)[:, 0].astype(float)
    return out
