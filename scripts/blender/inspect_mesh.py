from collections import Counter
from hashlib import sha256
from pathlib import Path
import sys
import bpy
import numpy as np

root = Path(sys.argv[sys.argv.index("--") + 1])
mesh = bpy.data.objects["G-chest001"]
coords = np.array([list(mesh.matrix_world @ v.co) for v in mesh.data.vertices])
np.save(root / "work/vertices.npy", coords)
for material in bpy.data.materials:
    if not material.node_tree:
        continue
    print("MATERIAL", material.name)
    for node in material.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image and node.image.packed_file:
            print("IMAGE", node.image.name, sha256(node.image.packed_file.data).hexdigest(), node.image.alpha_mode)
    print("LINKS", [(l.from_node.type,l.from_socket.name,l.to_node.type,l.to_socket.name) for l in material.node_tree.links])
for i, mat in enumerate(mesh.data.materials):
    ids = {j for p in mesh.data.polygons if p.material_index == i for j in p.vertices}
    if ids:
        q = coords[sorted(ids)]
        print("BODY REGION", mat.name, np.round(q.min(axis=0), 4), np.round(q.max(axis=0), 4), np.round(q.mean(axis=0), 4))
print("SOURCE FACE TYPES", Counter(len(p.vertices) for p in mesh.data.polygons))
