"""Rebuild every clip on the existing rigged blend, then save and export the GLB.

blender -b assets/processed/cat-rig.blend --python scripts/blender/reanimate.py -- PROJECT_ROOT [--no-export]
"""
from pathlib import Path
import importlib
import json
import sys
import bpy

args = sys.argv[sys.argv.index("--") + 1:]
ROOT = Path(args[0])
sys.path.insert(0, str(Path(__file__).parent))
import animate_cat
importlib.reload(animate_cat)

scene = bpy.context.scene
rig = bpy.data.objects["Tabby"]
if rig.animation_data:
    rig.animation_data.action = None
for action in list(bpy.data.actions):
    bpy.data.actions.remove(action)

animate_cat.ensure_helper_bones(rig)
bones = rig.data.bones
order, seen = [], set()
def visit(bone):
    if bone.name in seen:
        return
    if bone.parent:
        visit(bone.parent)
    seen.add(bone.name)
    order.append(bone)
for bone in bones:
    visit(bone)
rest = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in order}
parents = {b.name: b.parent.name if b.parent else None for b in order}
legs = {}
for label, parent in (("Front.R", "Chest"), ("Front.L", "Chest"), ("Hind.R", "Pelvis"), ("Hind.L", "Pelvis")):
    hip, knee = rest[label + "Upper"]
    ankle = rest[label + "Lower"][1]
    ball, tip = rest[label + "Toe"]
    legs[label] = (tuple(hip), tuple(knee), tuple(ankle), tuple(ball), tuple(tip), parent)

info = animate_cat.animate(rig, rest, parents, legs, scene)
(ROOT / "assets/processed/clips.json").write_text(json.dumps(info, indent=2))
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/processed/cat-rig.blend"))
if "--no-export" not in args:
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "assets/processed/cat.glb"), export_format="GLB",
        export_yup=True, export_skins=True, export_animations=True, export_animation_mode="ACTIONS",
        export_force_sampling=True, export_frame_range=False, export_image_format="AUTO",
        export_materials="EXPORT", export_cameras=False, export_lights=False, export_attributes=True,
    )
print("REANIMATE DONE", json.dumps(info), flush=True)
