"""Fast Workbench previews of clips from several angles, for iterating on motion.

blender -b cat-rig.blend --python quick_preview.py -- OUT_DIR [--frames N] [--views side,front,top,quarter] [CLIP ...]
Use the clip name REST to render the unanimated rest pose.
"""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
out = Path(args.pop(0))
frames, views, clips = 6, ["side", "quarter"], []
while args:
    item = args.pop(0)
    if item == "--frames":
        frames = int(args.pop(0))
    elif item == "--views":
        views = args.pop(0).split(",")
    else:
        clips.append(item)
out.mkdir(parents=True, exist_ok=True)

scene = bpy.context.scene
tabby = bpy.data.objects["Tabby"]
scene.render.engine = "BLENDER_WORKBENCH"
shading = scene.display.shading
shading.light = "STUDIO"
shading.color_type = "TEXTURE"
shading.show_shadows = True
shading.show_cavity = False
scene.render.film_transparent = False
scene.render.resolution_x = 360
scene.render.resolution_y = 280
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
world = bpy.data.worlds.get("Quick") or bpy.data.worlds.new("Quick")
world.color = (.36, .38, .40)
scene.world = world

# Ground grid so contact and sliding are visible.
if "QuickGround" not in bpy.data.objects:
    bpy.ops.mesh.primitive_plane_add(size=3, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.name = "QuickGround"
    mat = bpy.data.materials.new("QuickGround")
    mat.diffuse_color = (.55, .56, .52, 1)
    ground.data.materials.append(mat)

props = {}
for bone_name, maker, color in (("Toy", "sphere", (.75, .25, .18, 1)), ("Bowl", "bowl", (.25, .45, .65, 1))):
    if bone_name not in tabby.data.bones:
        continue
    if maker == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.025, location=(0, 0, 0))
    else:
        bpy.ops.mesh.primitive_cylinder_add(radius=.052, depth=.026, location=(0, 0, .013))
        bpy.ops.object.transform_apply(location=True)
    prop = bpy.context.active_object
    mat = bpy.data.materials.new(bone_name + "Prop")
    mat.diffuse_color = color
    prop.data.materials.append(mat)
    prop.parent = tabby
    prop.parent_type = "BONE"
    prop.parent_bone = bone_name
    # Bone parenting places the child at the bone tail; offset back to the head and undo the bone's rotation.
    bone = tabby.data.bones[bone_name]
    prop.matrix_parent_inverse = (bone.matrix_local @ __import__("mathutils").Matrix.Translation((0, bone.length, 0))).inverted()
    props[bone_name] = prop

camera = bpy.data.objects.get("QuickCam") or bpy.data.objects.new("QuickCam", bpy.data.cameras.new("QuickCam"))
if camera.name not in scene.collection.objects:
    scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = "ORTHO"
camera.data.ortho_scale = .78
aim = Vector((-.03, 0, .2))
placements = {
    "side": Vector((0, -2, .2)),
    "app": Vector((.22, -1.72, .40)),
    "front": Vector((2, 0, .25)),
    "top": Vector((0, -.001, 2.2)),
    "quarter": Vector((1.3, -1.5, .9)),
    "back": Vector((-1.6, -.9, .7)),
}

def frame_list(action):
    first, last = (int(x) for x in action.frame_range)
    if frames == 1:
        return [first]
    return sorted({round(first + (last - first) * i / (frames - 1)) for i in range(frames)})

for spec in clips or [a.name for a in bpy.data.actions]:
    clip, _, only = spec.partition("@")
    if clip == "REST":
        tabby.animation_data.action = None
        for bone in tabby.pose.bones:
            bone.location = (0, 0, 0)
            bone.rotation_quaternion = (1, 0, 0, 0)
            bone.scale = (1, 1, 1)
        picks = [1]
    else:
        action = bpy.data.actions[clip]
        tabby.animation_data.action = action
        tabby.animation_data.action_slot = action.slots[0]
        picks = [int(f) for f in only.split("+")] if only else frame_list(action)
    for bone_name, prop in props.items():
        show = (clip == "Play") if bone_name == "Toy" else clip in ("Eat", "Drink")
        prop.hide_render = not show
    for view in views:
        camera.location = aim + placements[view]
        camera.rotation_euler = (aim - camera.location).to_track_quat("-Z", "Y").to_euler()
        for frame in picks:
            scene.frame_set(frame)
            scene.render.filepath = str(out / f"{clip}__{view}__{frame:03d}.png")
            bpy.ops.render.render(write_still=True)
print("PREVIEW DONE", flush=True)
