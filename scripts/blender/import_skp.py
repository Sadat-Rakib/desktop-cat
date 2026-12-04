"""Run under Blender's background Python with importer directory and workspace arguments."""
import addon_utils
import json
from pathlib import Path
import sys
import bpy

importer, root = map(Path, sys.argv[sys.argv.index("--") + 1:])
sys.path.insert(0, str(importer))
bpy.ops.wm.read_factory_settings(use_empty=True)
addon = addon_utils.enable("sketchup_importer", default_set=True)
if not addon:
    raise RuntimeError("SketchUp importer could not be enabled")
operators = [name for name in dir(bpy.ops.import_scene) if "sketch" in name or "skp" in name]
print("SketchUp operators:", operators, flush=True)
op = getattr(bpy.ops.import_scene, operators[0])
result = op(filepath=str(root / "assets/original/33eqw.skp"))
if "FINISHED" not in result or not any(o.type == "MESH" for o in bpy.data.objects):
    raise RuntimeError(f"SketchUp conversion failed: {result}")
bpy.ops.file.pack_all()
report = {
    "version": bpy.app.version_string,
    "objects": [
        {"name": o.name, "type": o.type, "parent": o.parent.name if o.parent else None,
         "world_matrix": [list(row) for row in o.matrix_world],
         "bounds": [list(o.matrix_world @ __import__("mathutils").Vector(c)) for c in o.bound_box],
         **({"vertices": len(o.data.vertices), "faces": len(o.data.polygons),
             "edges": len(o.data.edges), "uv_maps": list(o.data.uv_layers.keys()),
             "materials": list(o.data.materials.keys())} if o.type == "MESH" else {})}
        for o in bpy.context.scene.objects],
    "images": [{"name": i.name, "size": list(i.size), "packed": bool(i.packed_file)} for i in bpy.data.images],
    "actions": list(bpy.data.actions.keys()),
}
(root / "docs/asset-import.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
bpy.ops.wm.save_as_mainfile(filepath=str(root / "assets/processed/original-import.blend"))
