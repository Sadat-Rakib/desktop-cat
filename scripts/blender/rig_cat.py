"""Fit and skin a quadruped armature to the original SketchUp tabby."""
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from math import pi, sin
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
# White stitches are painted into the dark fur all along the seam where each ear meets the head, and show as light
# dashes. Repaint every small bright spot on the ears and around their base from the dark fur next to it.
paint = np.array(atlas.pixels[:], dtype=np.float32).reshape(2048, 2048, 4)
light = paint[..., :3].mean(-1)
R = 9
near_ear = np.zeros((2048, 2048), dtype=bool)
head_skin = next(o for o in meshes if o.name == "G-chest001").data
corners = head_skin.uv_layers.active.data
for face in head_skin.polygons:
    c = face.center
    if (.362 if abs(c.x - .188) < .034 else .345) < c.z < .43 and .012 < abs(c.x - .188) < .075 and -.125 < c.y < -.02:
        uvs = [corners[i].uv for i in face.loop_indices]
        u0, u1 = (int(f(q.x for q in uvs) * 2048) for f in (min, max))
        v0, v1 = (int(f(q.y for q in uvs) * 2048) for f in (min, max))
        if u1 - u0 < 120 and v1 - v0 < 120:
            near_ear[max(0, v0 - 2):v1 + 3, max(0, u0 - 2):u1 + 3] = True
white = near_ear & (light > .40)
for v, u in zip(*np.nonzero(white)):                   # only where there is dark fur right beside it
    white[v, u] = np.percentile(light[max(0, v - R):v + R + 1, max(0, u - R):u + R + 1], 25) < .17
for _ in range(2):                                     # and the halo that filtering left around them
    grown = white.copy()
    grown[1:] |= white[:-1]; grown[:-1] |= white[1:]; grown[:, 1:] |= white[:, :-1]; grown[:, :-1] |= white[:, 1:]
    white = grown
source = paint.copy()
for v, u in zip(*np.nonzero(white)):
    a, b = max(0, v - R), max(0, u - R)
    dv, du = np.nonzero(~white[a:v + R + 1, b:u + R + 1] & (light[a:v + R + 1, b:u + R + 1] < .28))
    if len(dv):
        pick = np.argsort((dv + a - v) ** 2 + (du + b - u) ** 2)[:12]
        k = pick[(v * 7 + u * 3) % len(pick)]
        paint[v, u, :3] = source[a + dv[k], b + du[k], :3]
print("EAR DASHES repainted", int(white.sum()), "of", int(near_ear.sum()), "texels", flush=True)
atlas.pixels.foreach_set(paint.ravel())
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
bone("Fang.L", (.188,-.1436,.3112), (.188,-.1436,.3146), "Jaw")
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
# The source tail is about 35 cm on a 48 cm head and body, longer than a house cat's (roughly 25-30 cm on 46 cm),
# and it read as unnatural. Shorten every segment along its own direction, keeping each vertex's offset from the
# segment, so the tail keeps its thickness and joins the rump unchanged.
TAIL_SCALE = .80
tail_body = next(o for o in meshes if o.name == "G-chest001")
rough = [Vector(p) for p in tail_points]
# Two joints per measured segment, so the tail bends in a smooth curve and not in six straight pieces.
tail_old = [p for a, b in zip(rough, rough[1:]) for p in (a, (a + b) / 2)] + [rough[-1]]

def on_tail(co, line):
    """(distance, segment, position on it) of the closest point of the tail's centre line; past its tip t exceeds 1."""
    best = None
    for i, (a, b) in enumerate(zip(line, line[1:])):
        d = b - a
        t = (co - a).dot(d) / d.length_squared
        t = max(0., t) if i == len(line) - 2 else min(1., max(0., t))
        gap = (co - a - d * t).length
        if best is None or gap < best[0]:
            best = (gap, i, t)
    return best

# Pull the hand-measured line onto the true middle of the tail, then measure its thickness along the way.
free = [v.co.copy() for v in tail_body.data.vertices if v.co.x < -.262]
for _ in range(6):
    near = [[] for _ in tail_old]
    for co in free:
        gap, i, t = on_tail(co, tail_old)
        near[round(i + min(1., t))].append(co)
    for k in range(3, len(tail_old) - 1):
        if len(near[k]) > 8:
            lows, highs = [min(c[a] for c in near[k]) for a in range(3)], [max(c[a] for c in near[k]) for a in range(3)]
            tail_old[k] = tail_old[k].lerp(sum(near[k], Vector()) / len(near[k]), .5).lerp(
                Vector([(a + b) / 2 for a, b in zip(lows, highs)]), .2)
    tail_old = tail_old[:3] + [(tail_old[k - 1] + tail_old[k] * 4 + tail_old[k + 1]) / 6 for k in range(3, len(tail_old) - 1)] + tail_old[-1:]
STATIONS = 24
rings = [[] for _ in range(STATIONS + 1)]
for co in free:
    gap, i, t = on_tail(co, tail_old)
    rings[round((i + min(1., t)) / (len(tail_old) - 1) * STATIONS)].append(gap)
thick = [sum(r) / len(r) if r else None for r in rings]
print("TAIL thickness mm", [t and round(t * 1000, 1) for t in thick], flush=True)
root_thick = next(t for k, t in enumerate(thick) if t and k >= STATIONS // 5)
def wanted(u):                                         # full at the root, slimming evenly to a rounded tip
    return root_thick * (1.10 - .46 * u)
def measured(u):
    k = min(STATIONS - 1, int(u * STATIONS))
    a, b = thick[k] or wanted(u), thick[k + 1] or wanted(u)
    return a + (b - a) * (u * STATIONS - k)

tail_new = [tail_old[0]]
for a, b in zip(tail_old, tail_old[1:]):
    tail_new.append(tail_new[-1] + (b - a) * TAIL_SCALE)
moved = 0
for v in tail_body.data.vertices:
    if v.co.x > -.185:
        continue
    gap, i, t = on_tail(v.co, tail_old)
    if gap > .045 and v.co.x > -.262:
        continue
    u = (i + min(1., t)) / (len(tail_old) - 1)
    ease = min(1., max(0., (u - .10) / .15))           # the root keeps its own shape where it joins the rump
    girth = 1 + ease * (min(1.6, max(.5, wanted(u) / measured(u))) - 1)
    if u > .95:
        girth = min(girth, 1.)                         # the tip's own end cap stays round
    centre = tail_old[i] + (tail_old[i + 1] - tail_old[i]) * t
    v.co = tail_new[i] + (tail_new[i + 1] - tail_new[i]) * t + (v.co - centre) * girth
    moved += 1
tail_body.data.update()
print("tail vertices shortened:", moved)
tail_points = [tuple(p) for p in tail_new]
for i, (a, b) in enumerate(zip(tail_points, tail_points[1:])):
    bone(f"Tail{i+1}", a, b, f"Tail{i}" if i else "Pelvis")

# The elbow sits at the belly line, as in life: humerus and forearm are about equally long. (It used to be 3 cm
# lower, below the belly, so the visible leg bent in the middle like a tube.)
# hip/shoulder, knee/elbow, ankle/wrist, ball of the foot, toe tip (measured from the paw profiles)
legs = {
    "Front.R": ((.103,-.033,.226), (.070,-.029,.136), (.076,-.029,.038), (.087,-.034,.016), (.108,-.038,.012), "Chest"),
    "Front.L": ((.110,.045,.226), (.106,.044,.136), (.147,.042,.038), (.157,.040,.016), (.184,.038,.012), "Chest"),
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
    # The head is sculpted turned to the side, so the skin under the jaw hangs beside the neck, low enough to be
    # taken for chest. It is throat: it goes with the neck and head.
    under_jaw = (1-smooth(-.060,-.022,y)) * smooth(.105,.150,x)
    neck = max(neck, under_jaw * smooth(.170,.262,z))
    mix(weights, neck, {"Neck": 1})
    head = smooth(.274,.351,z) * smooth(.09,.16,x)
    if y < -.065 and x > .115:
        head = max(head, smooth(.255,.300,z) * (1-smooth(-.088,-.046,y)))
    mix(weights, head, {"Head": 1})
    mix(weights, jaw_weight(p + Vector((0, 0, seam_drop(p)))), {"Jaw": 1})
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
        # Only the tail itself: the rump below its root belongs to the hips, or it swells out behind when the tail lifts.
        names = [f"Tail{i}" for i in range(1, len(tail_points))]
        away = min(project(p, *rest[name])[0] for name in names) ** .5
        tail = max((1-smooth(-.233,-.192,x)) * (1-smooth(.019,.034,away)), 1-smooth(-.275,-.255,x))
        mix(weights, tail, chain(p, names))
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

def smooth_skin(obj, weights, apart=(), rounds=6, area=None):
    # Diffuse the regional weights over real mesh edges at shared joints and UV seams.
    pairs = np.array([edge.vertices[:] for edge in obj.data.edges], dtype=np.int32)
    src, dst = pairs.T
    counts = np.maximum(1, np.bincount(np.r_[src, dst], minlength=len(weights)))
    split = np.array([tuple(round(x, 5) for x in v.co) for v in obj.data.vertices])
    for index in apart:
        split[index, 0] += 10                      # lower-lip copies of the cut stay apart from the upper lip
    _, inverse, weld_counts = np.unique(split, axis=0, return_inverse=True, return_counts=True)
    for _ in range(rounds):
        before = weights
        sums = np.zeros_like(weights)
        np.add.at(sums, src, weights[dst])
        np.add.at(sums, dst, weights[src])
        weights = .48*weights + .52*sums/counts[:, None]
        weld = np.zeros((len(weld_counts), weights.shape[1]))
        np.add.at(weld, inverse, weights)
        weights = weld[inverse] / weld_counts[inverse, None]
        if area is not None:
            weights = before + (weights - before) * area[:, None]
    return weights

# The source mesh is closed over the mouth, so opening the jaw could only stretch skin. Cut the lip slit
# along the boundary between jaw and head faces so the mouth really opens.
import bmesh
lip_jaw, lip_head = set(), set()
body = next(o for o in meshes if o.name == "G-chest001")
sys.path.insert(0, str(Path(__file__).parent))
from lips import flatten, in_mouth, lip_side, seam_drop, tag_lip_line
flatten(body.data)                                     # undone at the very end, once every lip step is done
bm = bmesh.new()
bm.from_mesh(body.data)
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
# The upper lip overhangs the lower: its underside (facing down) stays on the head, so closed lips keep the
# sculpted crease with nothing to see through. Whatever faces up inside the slit would hang as ragged strips.
slit = [f for f in bm.faces if in_mouth(f.calc_center_median()) and f.normal.z > .45
        and abs(f.calc_center_median().x - .188) < .017       # at the corners nothing overhangs: that is outer skin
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
# A closed cat mouth is a fine line where the lips meet. With the slit flaps gone the two lip edges sat about
# half a millimetre either side of the gape plane, leaving a dark lens-shaped slot. Pull each lip edge onto
# the plane (a hair apart so they never cross) and ease the skin just behind it along.
shift = {}
for v in bm.verts:
    if v.is_boundary and in_mouth(v.co):
        side = lip_side(v.co)
        shift[v] = -side + (.00004 if side >= 0 else -.00004)
eased = {}
for v, s in shift.items():
    for e in v.link_edges:
        w = e.other_vert(v)
        if w not in shift and in_mouth(w.co):
            eased.setdefault(w, []).append(s)
for v, s in shift.items():
    v.co.z += s
for w, s in eased.items():
    w.co.z += .5 * sum(s) / len(s)
# The original model also has inner surfaces behind the lips (the inside of its sealed mouth). The mouth
# lining replaces them, and left in place they hang inside an open mouth as ragged flaps. A face is inner if
# the head's own skin closes it in on every side, so the outer lips (open to the front) are never caught.
from mathutils.bvhtree import BVHTree
bm.normal_update()
tree = BVHTree.FromBMesh(bm)
def inner(f):
    c = f.calc_center_median()
    if not (in_mouth(c) or (c.y < -.118 and abs(lip_side(c)) < .010 and abs(c.x - .188) < .03)):
        return False
    # Enclosed on every side: out along its normal, forward out of the face, up and down.
    for d in (f.normal, Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((0, 0, -1))):
        if tree.ray_cast(c + d * 1e-5, d, .06)[0] is None:
            return False
    return True
# They stay in the mesh (closed, they are part of how the lips meet) and are tagged; the app hides them only
# while the mouth is open.
hidden = {f for f in bm.faces if inner(f)}
bm.verts.index_update()
inner_verts = {v.index for v in bm.verts if v.link_faces and all(f in hidden for f in v.link_faces)}
inner_touch = {v.index for f in hidden for v in f.verts}
print("INNER mouth faces tagged", len(hidden), flush=True)
print("SLIT removed", len(slit), "faces", flush=True)
bm.verts.index_update()
# Specks of faces left on the lip plane by the snapping, with corners on both lips: open, each would stretch
# into a thin dark thread from lip to lip. They have no area closed, so they go (their vertices stay, to keep
# the indices above).
jaw_side = lambda v: sum(f in jaw_faces for f in v.link_faces) * 2 >= len(v.link_faces)
specks = [f for f in bm.faces if in_mouth(f.calc_center_median()) and f.calc_area() < 1e-7
          and len({jaw_side(v) for v in f.verts}) == 2]
bmesh.ops.delete(bm, geom=specks, context="FACES_ONLY")
print("LIP SPECKS removed", len(specks), flush=True)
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
        p = vertex.co.copy()
        if obj is body:
            p.z -= seam_drop(p)                        # weights go by the real shape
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
        # The throat and nape bend over a wide band. With the head turned forward and down to a bowl, the narrow
        # blend folded the throat skin over itself into a hard white crease. The face itself stays rigid.
        nape = np.array([smooth(.05, .09, v.co.x) * smooth(-.104, -.086, v.co.y) * smooth(.15, .19, v.co.z)
                         * (1 - smooth(.345, .372, v.co.z)) for v in obj.data.vertices])
        data = smooth_skin(obj, data, sorted(lip_jaw), rounds=150, area=nape)
        jaw_col, head_col = columns["Jaw"], columns["Head"]
        # Towards the mouth corners both lips share the jaw's motion, so the gape tapers into the corners and
        # the mouth opens as a rounded shape, not a box torn open to full height right to its corners.
        for index in lip_jaw | lip_head:
            y = obj.data.vertices[index].co.y
            # Only near the lips: further down, the chin moves wholly with the jaw (tapered, it got a notch).
            deep = min(1., max(0., (-lip_side(obj.data.vertices[index].co) - .002) / .006))
            whole = data[index].copy()
            taper = min(1., max(0., (y + .136) / .012))
            share = .5 * taper * taper * (3 - 2 * taper)
            jaw = 1 - share if index in lip_jaw else share
            data[index] = 0
            data[index, jaw_col], data[index, head_col] = jaw, 1 - jaw
            data[index] = (1 - deep) * data[index] + deep * whole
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
    width = .0100 * (.80 + .20 * along)
    groove = -.0006 * max(0., 1 - abs(x) * 3) if z > 0 else 0
    v.co = Vector((x * width, y * .0165, z * .0020 + groove))
bm.to_mesh(tongue_mesh)
bm.free()
for face in tongue_mesh.polygons:
    face.use_smooth = True
tongue_mesh.transform(Matrix.Translation((.188, -.1265, .3092)))      # lying in the floor of the mouth
pink = bpy.data.materials.new("Tongue2")
pink.use_nodes = True
surface = pink.node_tree.nodes.get("Principled BSDF")
surface.inputs["Base Color"].default_value = (.50, .12, .16, 1)        # a wet, rosy cat tongue
surface.inputs["Roughness"].default_value = .55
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

# The mouth lining is a fold that starts right at the lips and runs back to the throat: the palate behind
# the upper lip (on the head), down the back of the throat, and forward again as the floor behind the lower
# lip (on the jaw, dipping to hold the tongue). Its rim follows the measured lip outline seen from above,
# so it meets the lips exactly. Closed, it sits flat behind the meeting lips; open, it lines the whole gape.
RINGS, THROAT_Y, PLANE_Z = 7, -.112, .3122
edge_uses = defaultdict(int)
for poly in body.data.polygons:
    for key in poly.edge_keys:
        edge_uses[key] += 1
cut_verts = {i for key, uses in edge_uses.items() if uses == 1 for i in key}      # the open lip edges themselves
edge_rim, outer_rim = defaultdict(list), defaultdict(list)       # the cut itself; the upper lip's edge in front of it
for v in body.data.vertices:
    if v.index in lip_head and in_mouth(v.co) and abs(lip_side(v.co)) < .0004:
        outer_rim[round((v.co.x - .188) / .001)].append(v.co.y)
    if v.index in cut_verts and in_mouth(v.co) and abs(lip_side(v.co)) < .0002:
        edge_rim[round((v.co.x - .188) / .001)].append(v.co.y)
bins = sorted(edge_rim)
lo, hi = bins[0], bins[-1]
while lo < 0 and lo + 1 in edge_rim and edge_rim.get(lo) is None: lo += 1
outline = {b: min(edge_rim[b]) for b in range(lo, hi + 1) if b in edge_rim}
xs = sorted(outline)
smooth = {b: sum(outline[c] for c in xs if abs(c - b) <= 2) / sum(1 for c in xs if abs(c - b) <= 2) for b in xs}
front_lip = {b: min(min(outer_rim.get(b, [0])), outline[b]) for b in xs}
front_lip = {b: sum(front_lip[c] for c in xs if abs(c - b) <= 2) / sum(1 for c in xs if abs(c - b) <= 2) for b in xs}
def corner_share(y):                                   # the same corner taper as the lip skin
    taper = min(1., max(0., (y + .136) / .012))
    return .5 * taper * taper * (3 - 2 * taper)
lining = bpy.data.meshes.new("Mouth")
mouth_obj = bpy.data.objects.new("Mouth", lining)
scene.collection.objects.link(mouth_obj)
bm = bmesh.new()
grid, info = {}, {}
for c, b in enumerate(xs):
    x0 = .188 + b * .00096
    for row in range(2 * RINGS + 2):
        upper = row <= RINGS
        y0 = (front_lip if upper else smooth)[b] + .0006
        share = corner_share(y0)
        t = (row if upper else 2 * RINGS + 1 - row) / RINGS
        x = .188 + (x0 - .188) * (1 - .80 * t ** 1.6)
        y = y0 + (THROAT_Y - y0) * t
        z = PLANE_Z + (.0018 * sin(pi * t) + .0006 * t if upper else -.0052 * (1 - (b / 24) ** 2) * sin(pi / 2 * min(1., t * 1.6)) ** .7)
        jaw = share if upper else 1 - share
        grid[c, row] = bm.verts.new((x, y, z))
        info[grid[c, row]] = (1 - jaw, jaw, t, upper)
for c in range(len(xs) - 1):
    for row in range(2 * RINGS + 1):
        face = bm.faces.new([grid[c, row], grid[c + 1, row], grid[c + 1, row + 1], grid[c, row + 1]])
# Cheek walls close the fold at both corners, from the palate's edge down to the floor's, so the inside of
# the cheek fur never shows in an open mouth.
cheeks = set()
for c in (0, len(xs) - 1):
    for r in range(RINGS):
        cheeks.add(bm.faces.new([grid[c, r], grid[c, r + 1], grid[c, 2 * RINGS - r], grid[c, 2 * RINGS + 1 - r]]))
# A dark divider down the middle, shown only while the mouth is barely open: from the side, one could otherwise look
# in between the lips and out at the other corner.
divider = []
for k in range(4):
    y = smooth[0] + .006 + (THROAT_Y - smooth[0] - .006) * k / 3
    for upper in (True, False):
        v = bm.verts.new((.188, y, PLANE_Z + (.001 if upper else -.004)))
        info[v] = (1., 0., 2., True) if upper else (0., 1., 2., False)
        divider.append(v)
walls = {bm.faces.new([divider[2 * k + i] for i in order]) for k in range(3) for order in ((0, 1, 3, 2),)}
bm.normal_update()
centre = Vector((.188, (smooth[0] + THROAT_Y) / 2, PLANE_Z))
for face in set(bm.faces) - walls:                     # palate faces down, floor up, throat wall forward
    ups = [info[v][3] for v in face.verts]
    if face in cheeks:                                 # cheeks face the middle of the mouth
        want = (centre - face.calc_center_median()).dot(face.normal)
    else:
        want = -face.normal.z if all(ups) else face.normal.z if not any(ups) else -face.normal.y
    if want < 0:
        face.normal_flip()
order = list(bm.verts)
bm.to_mesh(lining)
bm.free()
for face in lining.polygons:
    face.use_smooth = True
lining.materials.append(flat_material("Mouth2", (.42, .13, .15), .85))
vg_head, vg_jaw = mouth_obj.vertex_groups.new(name="Head"), mouth_obj.vertex_groups.new(name="Jaw")
for i, v in enumerate(order):
    h, j, t, upper = info[v]
    if h > 0: vg_head.add([i], h, "REPLACE")
    if j > 0: vg_jaw.add([i], j, "REPLACE")
lining.attributes.new("_MDEPTH", "FLOAT", "POINT").data.foreach_set("value", [info[v][2] for v in order])
lining.attributes.new("_MROOF", "FLOAT", "POINT").data.foreach_set("value", [1. if info[v][3] else 0. for v in order])
mouth_obj.parent = rig
mouth_obj.modifiers.new("Tabby skin", "ARMATURE").object = rig
print("MOUTH lining", len(xs), "columns from x", round(.188 + xs[0] * .001, 3), "to", round(.188 + xs[-1] * .001, 3), flush=True)

def teeth(upper):
    # A cat shows two long curved canines in each jaw and a row of six tiny incisors between them.
    def build(bm):
        tip_dir = -1 if upper else 1
        root_z = .3130 if upper else .3112
        front = -.1502 if upper else -.1436         # the lower lip sits behind the upper
        def cone(x, y, radius, depth, rake):
            made = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=radius, radius2=radius * .08, depth=depth)
            for v in made["verts"]:
                along = (v.co.z + depth / 2) / depth                      # 0 at the gum, 1 at the tip
                v.co = Vector((x + v.co.x, y + v.co.y + rake * along * along, root_z + tip_dir * along * depth))
        canine = (.0060, .0054, .0013) if upper else (.0050, .0044, .0011)
        for side in (-1, 1):
            cone(.188 + side * canine[0], front, canine[2], canine[1], .0009)      # canines curve back
            for k in (.0012, .0026, .0040 if upper else .0034):
                cone(.188 + side * k, front - .0010 + .00012 * (k / .001) ** 2, .00045, .0011, 0)
    return build
enamel = flat_material("Teeth2", (.93, .90, .82), .35)
skinned_part("TeethUpper", teeth(True), enamel, lambda co: {"Fang.U": 1.0})
skinned_part("TeethLower", teeth(False), enamel, lambda co: {"Fang.L": 1.0})

bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
# The source cat's trunk is short for its height, which made it look like a box on legs. Measured against
# Muybridge's photographs of a walking cat, lengthen the loin: everything behind the ribs moves back, eased over
# the waist. The head and mouth (whose shader uses fixed positions) do not move. Skin weights are already set.
LOIN = .042
def lengthen(x):
    return x - LOIN * (1 - smooth_step(-.105, .045, x))
def smooth_step(a, b, v):
    u = min(1., max(0., (v - a) / (b - a)))
    return u * u * (3 - 2 * u)
for v in body.data.vertices:
    v.co.x = lengthen(v.co.x)
body.data.update()
bpy.ops.object.mode_set(mode="EDIT")
for name in rest:
    if name == "Root":
        continue
    a, b = rest[name]
    a, b = Vector((lengthen(a.x), a.y, a.z)), Vector((lengthen(b.x), b.y, b.z))
    rest[name] = (a, b)
    armature.edit_bones[name].head, armature.edit_bones[name].tail = a, b
bpy.ops.object.mode_set(mode="OBJECT")
legs = {k: (*(((lengthen(q[0]), q[1], q[2])) for q in v[:5]), v[5]) for k, v in legs.items()}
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
# Ease the tint out over the neighbouring skin (vertices at one place count as one), so the dark lip corner of an
# open mouth ends softly instead of in single black triangles.
place = {}
spot = np.array([place.setdefault(tuple(round(x, 5) for x in v.co), len(place)) for v in body.data.vertices])
ends = spot[np.array([e.vertices[:] for e in body.data.edges])]
tint = np.zeros(len(place)); np.maximum.at(tint, spot, corner)
links = np.maximum(1, np.bincount(ends.ravel(), minlength=len(place)))
for _ in range(5):
    around = np.bincount(ends[:, 0], tint[ends[:, 1]], len(place)) + np.bincount(ends[:, 1], tint[ends[:, 0]], len(place))
    tint = .5 * tint + .5 * around / links
corner = tint[spot].astype(np.float32)
inner_tag = np.zeros(len(body.data.vertices), dtype=np.float32)
inner_tag[sorted(inner_verts)] = 1.
# Also the lips' own inner walls: skin behind the measured lip outline, near the lip plane, that does not
# face outward (the outer upper lip faces up, the outer lower lip faces down).
# Inside means between the left and right lip edges at that depth (not merely behind the U, which would also
# catch the outer skin at the sides of the lips).
span = defaultdict(list)
for v in body.data.vertices:
    if v.index in cut_verts and in_mouth(v.co) and abs(lip_side(v.co)) < .0002:
        span[round(v.co.y / .001)].append(v.co.x)
walls = 0
for v in body.data.vertices:
    xs_here = span.get(round(v.co.y / .001))
    side = lip_side(v.co)
    if (xs_here and abs(side) < .006 and min(xs_here) + .0012 < v.co.x < max(xs_here) - .0012
            and v.co.y > lip_front + .0012 and (1 if side >= 0 else -1) * v.normal.z < .25):
        if inner_tag[v.index] == 0:
            walls += 1
            inner_tag[v.index] = .6       # lip walls stay, dark, as the inner rim of an open lip (the app hides 1s)
# How far each point of the upper lip's underside lies inside the lip's edge. Open, the app cuts the underside off
# along a smooth line a little way in, where the mouth lining takes over (its own inner edge is ragged).
# Skin with a clear view out to the side, up or down, is outer skin, whatever else suggests it is inside.
skin = BVHTree.FromPolygons([v.co for v in body.data.vertices], [p.vertices for p in body.data.polygons])
seen_outside = set()
for v in body.data.vertices:
    if v.co.y < -.105 and .296 < v.co.z < .330 and abs(v.co.x - .188) < .032:
        out = 1 if v.co.x > .188 else -1
        for d in (Vector((out, -.6, -.6)).normalized(), Vector((out, -.6, .4)).normalized()):
            if v.normal.dot(d) > .1 and skin.ray_cast(v.co + v.normal * 2e-5 + d * 2e-5, d, .05)[0] is None:
                seen_outside.add(v.index)
rim_points = [Vector((.188 + b * .001, front_lip[b])) for b in xs]
under = np.zeros(len(body.data.vertices), dtype=np.float32)
for v in body.data.vertices:
    b = (v.co.x - .188) / .001
    near = .012 if v.index in inner_touch else .002
    if v.index in seen_outside and v.normal.z > -.35 and abs(v.co.x - .188) > .019:
        continue
    if v.index not in lip_jaw and -.002 < lip_side(v.co) < near and xs[0] < b < xs[-1]:
        if v.co.y > np.interp(b, xs, [front_lip[c] for c in xs]):
            q = Vector((v.co.x, v.co.y))
            under[v.index] = min((q - r).length for r in rim_points)
body.data.attributes.new("_UNDER", "FLOAT", "POINT").data.foreach_set("value", under)
print("LIP WALLS tagged", walls, flush=True)
# And whatever of the original sealed mouth lies deeper still: anything between the lip edges, more than a
# centimetre behind the front of the lips and near the lip plane, is inside the head (the outer muzzle, chin
# and cheeks are all in front of it or outside the lip edges). Behind the mouth corners it keeps the width
# of the deepest lip edges, back to the throat. Left in, these pieces hang in an open mouth as pink slivers.
deepest = max(b for b, xs in span.items() if max(xs) - min(xs) > .02)     # the last depth with both corners
deep = 0
for v in body.data.vertices:
    co = v.co
    if not (lip_front + .010 < co.y < -.100 and .304 < co.z < .330):
        continue
    b = round(co.y / .001)
    xs_here, margin = (span.get(b), .002) if b <= deepest else (span[deepest], .004)
    if xs_here and max(xs_here) - min(xs_here) > .02 and min(xs_here) + margin < co.x < max(xs_here) - margin             and inner_tag[v.index] == 0:
        inner_tag[v.index] = 1.
        deep += 1
inner_tag[sorted(i for i in seen_outside if lip_side(body.data.vertices[i].co) < 0)] = 0.
print("DEEP MOUTH tagged", deep, "seen from outside", len(seen_outside), flush=True)
body.data.attributes.new("_INNER", "FLOAT", "POINT").data.foreach_set("value", inner_tag)
attribute = body.data.attributes.new("_LIPCORNER", "FLOAT", "POINT")
attribute.data.foreach_set("value", corner)
print("LIP LINE verts", tag_lip_line(body), flush=True)
rig.animation_data.action = None
scene.frame_set(0)
# Back to the sculpted shape. The body keeps each vertex's shift (_SEAM), so the app can measure from the lip seam.
body.data.attributes.new("_SEAM", "FLOAT", "POINT").data.foreach_set("value", [seam_drop(v.co) for v in body.data.vertices])
for part in (body, tongue, mouth_obj, *(o for o in scene.objects if o.name.startswith("Teeth"))):
    flatten(part.data, -1)
print("MOUTH LINING faces", stretched, flush=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/processed/cat-rig.blend"))
bpy.ops.export_scene.gltf(
    filepath=str(ROOT / "assets/processed/cat.glb"), export_format="GLB",
    export_yup=True, export_skins=True, export_animations=True, export_animation_mode="ACTIONS",
    export_force_sampling=True, export_frame_range=False, export_image_format="AUTO",
    export_materials="EXPORT", export_cameras=False, export_lights=False, export_attributes=True,
)
