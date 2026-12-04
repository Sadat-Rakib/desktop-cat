"""Render orthographic inspection views, with the supplied scene geometry and materials."""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index("--") + 1])
out.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == "MESH"]
points = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
low = Vector(tuple(min(p[i] for p in points) for i in range(3)))
high = Vector(tuple(max(p[i] for p in points) for i in range(3)))
center = (low + high) * 0.5
size = max(high - low)
print("BOUNDS", list(low), list(high), flush=True)

scene.render.engine = "CYCLES"
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.render.resolution_x = 650
scene.render.resolution_y = 580
scene.render.resolution_percentage = 100
scene.world = bpy.data.worlds.new("Inspection")
scene.world.use_nodes = True
scene.world.node_tree.nodes.get("Background").inputs["Color"].default_value = (0.34, 0.37, 0.40, 1)
scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0.7
scene.view_settings.view_transform = "Standard"

def light(name, offset, power):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power * size**2
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = center + Vector(offset) * size
    obj.rotation_euler = (center - obj.location).to_track_quat("-Z", "Y").to_euler()

light("Key", (1, -1, 1.2), 160)
light("Fill", (-1, 0.4, 1), 95)
camera = bpy.data.objects.new("Inspection camera", bpy.data.cameras.new("Inspection camera"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = "ORTHO"
camera.data.ortho_scale = size * 1.19
camera.data.clip_end = size * 10
camera.data.clip_start = size * 0.001

for name, direction in (("side-x", (3,0,0.05)),("side-y",(0,-3,0.05)),("quarter", (2,-2,1))):
    camera.location = center + Vector(direction) * size
    camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(out / (name + ".png"))
    bpy.ops.render.render(write_still=True)
