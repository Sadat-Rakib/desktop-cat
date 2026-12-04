"""Render animation contacts and selected full-motion sequences from the processed blend."""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--")+1:]
out = Path(args[0])
out.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
tabby = bpy.data.objects["Tabby"]
scene.render.engine = "CYCLES"
scene.cycles.samples = 7
scene.cycles.use_denoising = True
scene.render.resolution_x = 390
scene.render.resolution_y = 320
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "AgX"
scene.world = bpy.data.worlds.new("Preview ambient")
scene.world.use_nodes = True
ambient = scene.world.node_tree.nodes.get("Background")
ambient.inputs["Color"].default_value = (.33,.34,.36,1)
ambient.inputs["Strength"].default_value = .6

aim = Vector((-.055,-.012,.23))
def orient(obj, at):
    obj.rotation_euler = (at - obj.location).to_track_quat("-Z", "Y").to_euler()

for name, xyz, power in (("Key",(.35,-.55,.80),25),("Fill",(-.45,.35,.70),12)):
    light = bpy.data.lights.new(name,"AREA")
    light.energy = power
    light.size = .65
    obj = bpy.data.objects.new(name,light)
    scene.collection.objects.link(obj)
    obj.location = xyz
    orient(obj, aim)
camera = bpy.data.objects.new("Preview",bpy.data.cameras.new("Preview"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = "ORTHO"
camera.data.ortho_scale = .93
camera.location = (.25,-1.65,.62)
aim.z = .29
orient(camera, aim)

clips = [x for x in args[1:] if x != "--motion"] or list(bpy.data.actions.keys())
full = "--motion" in args
for clip in clips:
    action = bpy.data.actions[clip]
    tabby.animation_data.action = action
    tabby.animation_data.action_slot = action.slots[0]
    last = int(action.frame_range[1])
    picks = range(1,last+1,2) if full else sorted({1, round(last*.27), round(last*.52), round(last*.77),last})
    directory = out / clip
    directory.mkdir(exist_ok=True)
    for frame in picks:
        scene.frame_set(frame)
        scene.render.filepath = str(directory / f"{frame:03d}.png")
        bpy.ops.render.render(write_still=True)
