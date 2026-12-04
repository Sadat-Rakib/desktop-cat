"""Close-up Workbench renders of the mouth: blender -b cat-rig.blend --python mouth_shot.py -- OUT.png Clip frame [Clip frame ...]"""
import sys, bpy
from mathutils import Vector
args = sys.argv[sys.argv.index("--") + 1:]
out = args.pop(0)
shots = [(args[i], int(args[i + 1])) for i in range(0, len(args), 2)]
scene = bpy.context.scene
rig = bpy.data.objects["Tabby"]
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "MATERIAL"
scene.render.resolution_x, scene.render.resolution_y = 300, 260
scene.view_settings.view_transform = "Standard"
cam = bpy.data.objects.new("MouthCam", bpy.data.cameras.new("MouthCam"))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.lens = 85
import os, tempfile
tiles = []
for clip, frame in shots:
    for hide_skin in (False, True):
        rig.animation_data.action = bpy.data.actions[clip]
        scene.frame_set(frame)
        bpy.data.objects["G-chest001"].hide_render = hide_skin
        head = rig.matrix_world @ rig.pose.bones["Head"].matrix
        jaw = rig.matrix_world @ rig.pose.bones["Jaw"].matrix
        target = (jaw @ Vector((0, rig.pose.bones["Jaw"].length, 0)) + head.translation) * .5
        target = jaw @ Vector((0, rig.pose.bones["Jaw"].length * .7, 0))
        fwd = (jaw.to_3x3() @ Vector((0, 1, 0))).normalized()
        cam.location = target + fwd * .16 + Vector((0, 0, .03))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        path = os.path.join(tempfile.gettempdir(), f"mouth_{len(tiles)}.png")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        tiles.append(path)
bpy.data.objects["G-chest001"].hide_render = False
import numpy as np
imgs = [np.array(bpy.data.images.load(p).pixels[:]).reshape(260, 300, 4) for p in tiles]
cols = 4
rows = (len(imgs) + cols - 1) // cols
sheet = np.ones((rows * 260, cols * 300, 4))
for i, im in enumerate(imgs):
    r, c = divmod(i, cols)
    sheet[(rows - 1 - r) * 260:(rows - r) * 260, c * 300:(c + 1) * 300] = im
img = bpy.data.images.new("sheet", cols * 300, rows * 260)
img.pixels = sheet.ravel()
img.filepath_raw = out
img.file_format = "PNG"
img.save()
print("MOUTH SHEET", out)
