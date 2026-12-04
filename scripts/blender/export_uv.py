"""Save the packed atlas and every UV triangle of every mesh, for pad_atlas.py.

blender -b assets/processed/cat-rig.blend --python scripts/blender/export_uv.py -- OUT_DIR
"""
import json
import sys
import bpy

out = sys.argv[sys.argv.index("--") + 1]
img = next(i for i in bpy.data.images if i.packed_file and i.size[0] >= 1024)
img.filepath_raw = out + "/atlas.png"
img.file_format = "PNG"
img.save()
polys = []
for obj in bpy.data.objects:
    if obj.type != "MESH" or not obj.data.uv_layers:
        continue
    uv = obj.data.uv_layers.active.data
    for poly in obj.data.polygons:
        polys.append([list(uv[i].uv) for i in poly.loop_indices])
json.dump(polys, open(out + "/uv-all.json", "w"))
print("UV EXPORT", img.name, img.size[:], len(polys), flush=True)
