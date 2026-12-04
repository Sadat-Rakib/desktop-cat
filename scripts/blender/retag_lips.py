"""Re-tag the dark lip line on the rigged blend without a full rebuild.

blender -b assets/processed/cat-rig.blend --python scripts/blender/retag_lips.py -- PROJECT_ROOT
then run reanimate.py to export.
"""
from pathlib import Path
import sys
import bpy
sys.path.insert(0, str(Path(__file__).parent))
import lips

print("LIP LINE verts", lips.tag_lip_line(bpy.data.objects["G-chest001"]), flush=True)
bpy.ops.wm.save_mainfile()
