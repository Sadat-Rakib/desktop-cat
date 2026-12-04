"""Fit and skin a quadruped armature to the original SketchUp tabby."""
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from math import pi
import sys
import bpy
from mathutils import Matrix, Vector
import numpy as np

ROOT = Path(sys.argv[sys.argv.index("--") + 1])
scene = bpy.context.scene
scene.render.fps = 30
scene.render.fps_base = 1
origin = Vector((-0.03289216, 0.22767445, -0.11918760))
basis = Matrix(((0.86925107, -0.49437089, 0), (0.49437089, 0.86925107, 0), (0, 0, 1)))
NORMALIZE = basis.to_4x4() @ Matrix.Translation(-origin)
meshes = [o for o in scene.objects if o.type == "MESH"]
worlds = [(o, o.matrix_world.copy()) for o in meshes]
for obj, world in worlds:
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    obj.data.transform(NORMALIZE @ world)
    obj.data.update()
    for face in obj.data.polygons:
        face.use_smooth = True
for obj in list(scene.objects):
    if obj.type != "MESH":
        bpy.data.objects.remove(obj, do_unlink=True)

atlas = bpy.data.images.get("GreyTabb.png")
if not atlas or not atlas.packed_file:
    raise RuntimeError("The original texture atlas is missing")
atlas.scale(2048, 2048)
padded = ROOT / "assets/processed/fur-atlas.png"
if padded.exists():
    # Islands padded with their own edge colours (pad_atlas.py) so filtering never pulls in the white background.
    source = bpy.data.images.load(str(padded))
    atlas.pixels.foreach_set(np.array(source.pixels[:], dtype=np.float32))
    bpy.data.images.remove(source)
atlas.pack()
atlas.name = "GreyTabb atlas"
for material in list(bpy.data.materials):
    if not material.node_tree:
        continue
    surface = next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not surface:
        continue
    surface.inputs["Roughness"].default_value = 0.58 if material.name in {"Iris1", "Pupil1", "EyeWhite1"} else 0.82
    surface.inputs["Specular IOR Level"].default_value = 0.23 if material.name in {"Iris1", "Pupil1", "EyeWhite1"} else 0.12
    for node in material.node_tree.nodes:
        if node.type == "TEX_IMAGE":
            node.image = atlas
    for link in list(surface.inputs["Alpha"].links):
        material.node_tree.links.remove(link)
    if material.name == "Cornea1":
        # The outer sclera shell covers the separate textured iris in raster glTF.
        material.surface_render_method = "BLENDED"
        surface.inputs["Alpha"].default_value = 0.035
        surface.inputs["Roughness"].default_value = 0.24
    else:
        surface.inputs["Alpha"].default_value = 1
for img in list(bpy.data.images):
    if img != atlas and not img.users:
        bpy.data.images.remove(img)

armature = bpy.data.armatures.new("Quadruped skeleton")
rig = bpy.data.objects.new("Tabby", armature)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
rig.show_in_front = True
bpy.ops.object.mode_set(mode="EDIT")
rest = {}
parents = {}

def bone(name, a, b, parent=None):
    part = armature.edit_bones.new(name)
    part.head, part.tail = a, b
    if parent:
        part.parent = armature.edit_bones[parent]
    part.use_deform = name != "Root"
    rest[name] = (Vector(a), Vector(b))
    parents[name] = parent

bone("Root", (0, 0, 0), (.10, 0, 0))
bone("Pelvis", (-.17,.005,.246), (-.065,.014,.264), "Root")
bone("Spine", (-.065,.014,.264), (.041,.017,.264), "Pelvis")
bone("Chest", (.041,.017,.264), (.123,.018,.273), "Spine")
bone("Neck", (.103,.007,.268), (.174,-.072,.338), "Chest")
bone("Head", (.174,-.072,.338), (.193,-.145,.343), "Neck")
bone("Jaw", (.188,-.092,.313), (.188,-.150,.302), "Head")
bone("Tongue", (.188,-.113,.3115), (.188,-.141,.3105), "Jaw")
# Canines retract into the gums while the mouth is shut (scaled along these bones by the animation).
bone("Fang.U", (.188,-.1502,.3130), (.188,-.1502,.3090), "Head")
bone("Fang.L", (.188,-.1487,.3112), (.188,-.1487,.3146), "Jaw")
bone("Ear.R", (.142,-.090,.375), (.130,-.090,.420), "Head")
bone("Ear.L", (.226,-.080,.375), (.240,-.095,.417), "Head")
eye_names = {"G-rightEye002": "Lid.R", "G-leftEye003": "Lid.L"}
eye_centers = {}
for mesh in meshes:
    if mesh.name in eye_names:
        center = sum((v.co for v in mesh.data.vertices), Vector()) / len(mesh.data.vertices)
        name = eye_names[mesh.name]
        eye_centers[name] = center
        bone(name, center, center + Vector((0, 0, .035)), "Head")

tail_points = [
    (-.197,-.008,.278), (-.253,-.029,.273), (-.309,-.039,.298), (-.341,-.020,.351),
    (-.344,.023,.394), (-.357,.049,.439), (-.389,.043,.472),
]
for i, (a, b) in enumerate(zip(tail_points, tail_points[1:])):
    bone(f"Tail{i+1}", a, b, f"Tail{i}" if i else "Pelvis")

# hip/shoulder, knee/elbow, ankle/wrist, ball of the foot, toe tip (measured from the paw profiles)
legs = {
    "Front.R": ((.103,-.033,.226), (.065,-.024,.104), (.076,-.029,.038), (.087,-.034,.016), (.108,-.038,.012), "Chest"),
    "Front.L": ((.110,.045,.226), (.114,.044,.106), (.147,.042,.038), (.157,.040,.016), (.184,.038,.012), "Chest"),
    "Hind.R": ((-.158,-.037,.242), (-.125,-.047,.137), (-.167,-.059,.074), (-.142,-.056,.016), (-.110,-.054,.012), "Pelvis"),
    "Hind.L": ((-.152,.047,.242), (-.121,.047,.137), (-.171,.039,.072), (-.138,.050,.015), (-.102,.054,.012), "Pelvis"),
}
for name, (hip, knee, ankle, ball, tip, parent) in legs.items():
    bone(name+"Upper", hip, knee, parent)
    bone(name+"Lower", knee, ankle, name+"Upper")
    bone(name+"Paw", ankle, ball, name+"Lower")
    bone(name+"Toe", ball, tip, name+"Paw")
bpy.ops.object.mode_set(mode="OBJECT")

def smooth(a, b, value):
    t = min(1, max(0, (value-a)/(b-a)))
    return t*t*(3-2*t)

def project(p, a, b):
    v = b - a
    t = min(1, max(0, (p-a).dot(v)/v.length_squared))
    return (p-a-v*t).length_squared, t

def mix(weights, scale, additions):
    for name in weights:
        weights[name] *= 1-scale
    for name, weight in additions.items():
        weights[name] += weight*scale

def chain(p, names, spread=.68):
    distances = [(name, *project(p, *rest[name])) for name in names]
    index = min(range(len(distances)), key=lambda i: distances[i][1])
    name, _, position = distances[index]
    if position < .5 and index > 0:
        factor = .5 * (1-smooth(0, spread, position))
        return {name: 1-factor, names[index-1]: factor}
    if position >= .5 and index < len(names)-1:
        factor = .5 * (1-smooth(0, spread, 1-position))
        return {name: 1-factor, names[index+1]: factor}
    return {name: 1}

def jaw_weight(p):
    """Lower jaw: the chin and lower lip under the lip slit, with the gape running straight back to a hinge
    level with the mouth. The upper lip, muzzle and cheeks stay with the head."""
    x, y, z = p
    if y > -.086:
        return 0
    front = -.150
    depth = max(0., y - front)                       # 0 at the lips, ~.06 at the hinge
    line = .3122 - .05 * depth                        # gape dips slightly toward the hinge
    soft = .0008 + .05 * depth                        # crisp at the lips, gentle along the cheek
    below = 1 - smooth(-soft, soft, z - line)
    hinge = 1 - smooth(-.120, -.094, y)
    throat = smooth(.262, .290, z)
    half = .016 + .30 * depth                         # a narrow V: the jaw widens toward its hinges
    side = 1 - smooth(half, half + .010, abs(x - .188))
    return below * hinge * throat * side

def weights_for(p, mesh_name):
    x, y, z = p
    weights = defaultdict(float)
    if mesh_name != "G-chest001":
        weights[eye_names.get(mesh_name, "Head")] = 1
        return weights
    weights.update(chain(p, ["Pelvis", "Spine", "Chest"]))
    neck = smooth(.080,.162,x) * smooth(.237,.336,z)
    mix(weights, neck, {"Neck": 1})
    head = smooth(.274,.351,z) * smooth(.09,.16,x)
    if y < -.065 and x > .115:
        head = max(head, smooth(.277,.316,z) * (1-smooth(-.083,-.042,y)))
    mix(weights, head, {"Head": 1})
    mix(weights, jaw_weight(p), {"Jaw": 1})
    ear = smooth(.378,.419,z) * smooth(.10,.125,x)
    mix(weights, ear, {"Ear.L" if x > .185 else "Ear.R": 1})
    if .320 < z < .380 and x > .140 and y < -.100:
        # Only a thin ring of eyelid skin follows the lid; the muzzle stays with the head.
        for name, center in eye_centers.items():
            dx, dy, dz = p - center
            ring = (dx * dx + dz * dz) ** .5
            lid = (1 - smooth(.0105, .0150, ring)) * (1 - smooth(.004, .010, abs(dy + .006)))
            if lid:
                mix(weights, lid, {name: 1})
    if x < -.192:
        tail = 1-smooth(-.233,-.192,x)
        mix(weights, tail, chain(p,[f"Tail{i}" for i in range(1,7)]))
    if z < .244:
        side = "L" if y > .011 else "R"
        fore = x > -.004
        key = ("Front." if fore else "Hind.") + side
        influence = 1-smooth(.147,.244,z)
        if fore:
            influence *= smooth(.012,.060,x)
        else:
            influence *= 1-smooth(-.110,-.046,x)
        if z > .139:
            influence *= smooth(.006,.045,abs(y-.011))
        mix(weights, influence, chain(p, [key+"Upper",key+"Lower",key+"Paw",key+"Toe"], spread=.26))
    return weights

def smooth_skin(obj, weights, apart=()):
    # Diffuse the regional weights over real mesh edges at shared joints and UV seams.
    pairs = np.array([edge.vertices[:] for edge in obj.data.edges], dtype=np.int32)
    src, dst = pairs.T
    counts = np.maximum(1, np.bincount(np.r_[src, dst], minlength=len(weights)))
    split = np.array([tuple(round(x, 5) for x in v.co) for v in obj.data.vertices])
    for index in apart:
        split[index, 0] += 10                      # lower-lip copies of the cut stay apart from the upper lip
    _, inverse, weld_counts = np.unique(split, axis=0, return_inverse=True, return_counts=True)
    for _ in range(6):
        sums = np.zeros_like(weights)
        np.add.at(sums, src, weights[dst])
        np.add.at(sums, dst, weights[src])
        weights = .48*weights + .52*sums/counts[:, None]
        weld = np.zeros((len(weld_counts), weights.shape[1]))
        np.add.at(weld, inverse, weights)
        weights = weld[inverse] / weld_counts[inverse, None]
    return weights

# The source mesh is closed over the mouth, so opening the jaw could only stretch skin. Cut the lip slit
# along the boundary between jaw and head faces so the mouth really opens.
import bmesh
lip_jaw, lip_head = set(), set()
body = next(o for o in meshes if o.name == "G-chest001")
bm = bmesh.new()
bm.from_mesh(body.data)
def in_mouth(co):
    depth = max(0., co.y + .150)
    return co.y < -.122 and .298 < co.z < .324 and abs(co.x - .188) < .015 + .38 * depth
def lip_side(co):                                   # signed distance from the gape plane used by jaw_weight
    return co.z - (.3122 - .05 * max(0., co.y + .150))
# Slice the muzzle cleanly along the gape plane, then open the slice.
region = [f for f in bm.faces if all(in_mouth(v.co) for v in f.verts)]
bmesh.ops.bisect_plane(bm, geom=list({*region, *(e for f in region for e in f.edges), *(v for f in region for v in f.verts)}),
                       plane_co=Vector((.188, -.150, .3122)), plane_no=Vector((0, .05, 1)).normalized(), dist=1e-6)
bm.faces.ensure_lookup_table()
on_plane = lambda v: abs(lip_side(v.co)) < 2e-5 and in_mouth(v.co)
def face_is_jaw(f):
    sides = [lip_side(v.co) for v in f.verts]
    if in_mouth(f.calc_center_median()) and max(abs(d) for d in sides) < .0012 and abs(f.normal.z) > .3:
        # Inside the closed lip slit the upper lip's underside faces down and the lower lip's top faces up.
        return f.normal.z > 0
    return sum(sides) / len(sides) < 0
bm.normal_update()
# The slit's inner surfaces (thin horizontal flaps between the lips) would hang as ragged strips once the
# mouth opens. Remove them so the opening edge is the outer lip line, and the mouth interior fills it.
slit = [f for f in bm.faces if in_mouth(f.calc_center_median()) and abs(f.normal.z) > .45
        and max(abs(lip_side(v.co)) for v in f.verts) < .0012]
jaw_faces = {f for f in bm.faces if f not in slit and face_is_jaw(f)}
bmesh.ops.delete(bm, geom=slit, context="FACES_ONLY")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_edges], context="VERTS")
cut = [e for e in bm.edges if len(e.link_faces) == 2 and (e.link_faces[0] in jaw_faces) != (e.link_faces[1] in jaw_faces)
       and all(in_mouth(v.co) for v in e.verts)]
bmesh.ops.split_edges(bm, edges=cut)
# Smooth the ragged lip edges along themselves (both lips the same way, so they still meet when closed).
for _ in range(6):
    moved = {}
    for v in bm.verts:
        if not (v.is_boundary and in_mouth(v.co)):
            continue
        ring = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
        if len(ring) == 2:
            moved[v] = v.co * .5 + (ring[0].co + ring[1].co) * .25
    for v, co in moved.items():
        v.co = co
print("SLIT removed", len(slit), "faces", flush=True)
bm.verts.index_update()
for v in bm.verts:
    # Everything in the mouth area belongs wholly to the head or wholly to the jaw, by its faces.
    if in_mouth(v.co) and v.link_faces:
        on_jaw = sum(f in jaw_faces for f in v.link_faces) * 2 >= len(v.link_faces)
        (lip_jaw if on_jaw else lip_head).add(v.index)
bm.to_mesh(body.data)
bm.free()
body.data.update()
lip_front = min(v.co.y for v in body.data.vertices if abs(v.co.x - .188) < .003 and abs(v.co.z - .312) < .003)
print("LIP CUT", len(cut), "edges", len(lip_jaw), "jaw-side", len(lip_head), "head-side; lip front y", round(lip_front, 4), flush=True)

for obj in meshes:
    names = [name for name in rest if name != "Root"]
    columns = {name: i for i, name in enumerate(names)}
    groups = [obj.vertex_groups.new(name=name) for name in names]
    data = np.zeros((len(obj.data.vertices), len(names)))
    cache = {}
    for vertex in obj.data.vertices:
        p = vertex.co
        key = tuple(round(float(x), 5) for x in p)
        weights = cache.get(key)
        if weights is None:
            weighted = weights_for(p, obj.name)
            weights = [(w, columns[name]) for name, w in weighted.items() if w > 0]
            cache[key] = weights
        for w, index in weights:
            data[vertex.index, index] = w
    if obj.name == "G-chest001":
        data = smooth_skin(obj, data, sorted(lip_jaw))
        jaw_col, head_col = columns["Jaw"], columns["Head"]
        for index in lip_jaw | lip_head:
            data[index] = 0
            data[index, jaw_col if index in lip_jaw else head_col] = 1
    for vertex in obj.data.vertices:
        weights = data[vertex.index]
        strongest = np.argsort(weights)[-4:]
        total = weights[strongest].sum()
        for index in strongest:
            if weights[index] > 0:
                groups[index].add([vertex.index], float(weights[index]/total), "REPLACE")
    obj.parent = rig
    modifier = obj.modifiers.new("Tabby skin", "ARMATURE")
    modifier.object = rig
    modifier.use_deform_preserve_volume = False

# A soft pink tongue resting on the floor of the mouth, skinned to the Tongue bone.
import bmesh
tongue_mesh = bpy.data.meshes.new("Tongue")
tongue = bpy.data.objects.new("Tongue", tongue_mesh)
scene.collection.objects.link(tongue)
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1)
for v in bm.verts:
    x, y, z = v.co
    along = (y + 1) / 2                                  # 0 at the tip (-Y), 1 at the root
    width = .0062 * (.82 + .18 * along)
    groove = -.0007 * max(0., 1 - abs(x) * 3) if z > 0 else 0
    v.co = Vector((x * width, y * .0150, z * .0021 + groove))
bm.to_mesh(tongue_mesh)
bm.free()
for face in tongue_mesh.polygons:
    face.use_smooth = True
tongue_mesh.transform(Matrix.Translation((.188, -.1265, .3108)))
pink = bpy.data.materials.new("Tongue2")
pink.use_nodes = True
surface = pink.node_tree.nodes.get("Principled BSDF")
surface.inputs["Base Color"].default_value = (.80, .30, .36, 1)
surface.inputs["Roughness"].default_value = .42
tongue_mesh.materials.append(pink)
group = tongue.vertex_groups.new(name="Tongue")
group.add(list(range(len(tongue_mesh.vertices))), 1.0, "REPLACE")
tongue.parent = rig
tongue.modifiers.new("Tabby skin", "ARMATURE").object = rig

# Mouth interior: a dark pink cavity whose roof follows the head and floor follows the jaw, plus four canines.
def skinned_part(name, build, material, groups_of):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(mesh)
    bm.free()
    for face in mesh.polygons:
        face.use_smooth = True
    mesh.materials.append(material)
    vg = {n: obj.vertex_groups.new(name=n) for n in ("Head", "Jaw", "Fang.U", "Fang.L")}
    for v in mesh.vertices:
        for n, w in groups_of(v.co).items():
            if w > 0:
                vg[n].add([v.index], w, "REPLACE")
    obj.parent = rig
    obj.modifiers.new("Tabby skin", "ARMATURE").object = rig
    return obj

def flat_material(name, colour, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = rough
    return m

MOUTH_C = Vector((.188, lip_front + .022, .3110))
def cavity(bm):
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1)
    for v in bm.verts:
        x, y, z = v.co
        v.co = MOUTH_C + Vector((x * (.0185 + .0040 * max(0., y)), y * .0185, z * .0040))
def cavity_groups(co):
    t = min(1, max(0, (co.z - MOUTH_C.z) / .002 + .5))
    return {"Head": t, "Jaw": 1 - t}
skinned_part("Mouth", cavity, flat_material("Mouth2", (.36, .10, .12), .6), cavity_groups)

def teeth(upper):
    def build(bm):
        tip_dir = -1 if upper else 1
        depth = .0036 if upper else .0030
        for side in (-1, 1):
            base = Vector((.188 + side * (.0060 if upper else .0050), -.1502 if upper else -.1487, .3130 if upper else .3112))
            cone = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=.0011, radius2=.0001, depth=depth)
            for v in cone["verts"]:
                v.co = Vector((v.co.x, v.co.y, v.co.z * tip_dir)) + base + Vector((0, 0, tip_dir * depth / 2))
    return build
enamel = flat_material("Teeth2", (.93, .90, .82), .35)
skinned_part("TeethUpper", teeth(True), enamel, lambda co: {"Fang.U": 1.0})
skinned_part("TeethLower", teeth(False), enamel, lambda co: {"Fang.L": 1.0})

bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
sys.path.insert(0, str(Path(__file__).parent))
from animate_cat import animate
animate(rig, rest, parents, legs, scene)
# Skin at the mouth corners stretches hugely when the jaw opens wide and would show as pale streaks.
# Tag how much each vertex stretches in the yawn (a custom glTF attribute); the app darkens tagged skin
# to a cat's near-black lip colour only while the jaw is open, so a closed mouth shows plain fur.
rig.animation_data.action = bpy.data.actions["Yawn"]
scene.frame_set(36)
depsgraph = bpy.context.evaluated_depsgraph_get()
evaluated = body.evaluated_get(depsgraph).to_mesh()
corner = np.zeros(len(body.data.vertices), dtype=np.float32)
stretched = 0
for face, open_face in zip(body.data.polygons, evaluated.polygons):
    co = face.center
    if co.y < -.10 and .29 < co.z < .33 and abs(co.x - .188) < .04 and face.area > 0:
        amount = min(1., max(0., (open_face.area / face.area - 2.5) / 4))
        if amount > 0:
            stretched += 1
            for i in face.vertices:
                corner[i] = max(corner[i], amount)
body.evaluated_get(depsgraph).to_mesh_clear()
attribute = body.data.attributes.new("_LIPCORNER", "FLOAT", "POINT")
attribute.data.foreach_set("value", corner)
rig.animation_data.action = None
scene.frame_set(0)
print("MOUTH LINING faces", stretched, flush=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/processed/cat-rig.blend"))
bpy.ops.export_scene.gltf(
    filepath=str(ROOT / "assets/processed/cat.glb"), export_format="GLB",
    export_yup=True, export_skins=True, export_animations=True, export_animation_mode="ACTIONS",
    export_force_sampling=True, export_frame_range=False, export_image_format="AUTO",
    export_materials="EXPORT", export_cameras=False, export_lights=False, export_attributes=True,
)
