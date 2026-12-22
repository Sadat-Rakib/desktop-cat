"""The cat's mouth region and its dark lip tagging, shared by rig_cat.py and retag_lips.py."""
from collections import Counter, defaultdict
import numpy as np


# Height of the sculpted lip seam (where the upper lip overhangs the lower), traced on the original model from one
# corner of the mouth to the other: (mm right of the muzzle's middle, y there, z there).
SEAM = [(-22.1, -.1275, .3106), (-20.6, -.1293, .3096), (-19.4, -.1314, .3089), (-18.3, -.1338, .3085), (-17.2, -.1365, .3082),
        (-15.2, -.1384, .3079), (-13.6, -.1411, .3080), (-11.5, -.1437, .3082), (-9.0, -.1457, .3087), (-6.3, -.1479, .3096),
        (-2.8, -.1490, .3109), (0, -.1496, .3110), (3.1, -.1479, .3095), (6.1, -.1463, .3088), (8.7, -.1445, .3084),
        (11.1, -.1425, .3083), (13.3, -.1405, .3084), (14.8, -.1376, .3086), (16.7, -.1358, .3090), (18.1, -.1336, .3095),
        (19.7, -.1317, .3103), (21.2, -.1298, .3112)]
_XS = [-28.] + [x for x, _, _ in SEAM] + [27.]
_DROP = [0.] + [.3122 - .05 * (y + .150) - z for _, y, z in SEAM] + [0.]


def seam_drop(co):
    """How far the sculpted seam lies below the flat gape plane at this x (and y: only the muzzle has one).
    It never depends on z, so raising a point by it (`flat`) and lowering it again are exact opposites."""
    ramp = min(1., max(0., (-.086 - co.y) / .024))
    return float(np.interp((co.x - .188) * 1000, _XS, _DROP)) * ramp * ramp * (3 - 2 * ramp)


def flatten(mesh, sign=1):
    """Raise the muzzle so the lip seam lies on the gape plane, where all the lip work happens; -1 undoes it."""
    for v in mesh.vertices:
        v.co.z += sign * seam_drop(v.co)
    mesh.update()


def in_mouth(co):
    depth = max(0., co.y + .150)
    return co.y < -.122 and .298 < co.z < .324 and abs(co.x - .188) < .015 + .38 * depth


def lip_side(co):                                   # signed distance from the gape plane used by jaw_weight
    return co.z - (.3122 - .05 * max(0., co.y + .150))


def tag_lip_line(body):
    """Cats' lips are edged in near-black skin. Tag the cut lip edges, the inner lip walls that face the gap,
    and a soft ring around them as _LIPLINE, so the app draws a dark lip line. This also hides the pale
    fur and pinkish lip texture that otherwise shows as light specks in the hairline gap of closed lips."""
    edge_faces = Counter(k for poly in body.data.polygons for k in poly.edge_keys)
    verts = body.data.vertices
    line = np.zeros(len(verts), dtype=np.float32)
    neighbours = defaultdict(set)
    for a, b in edge_faces:
        neighbours[a].add(b)
        neighbours[b].add(a)
    open_edges = [(a, b) for (a, b), count in edge_faces.items()
                  if count == 1 and in_mouth(verts[a].co) and in_mouth(verts[b].co)]
    # Only the lip opening itself (the open edges connected through the front of the lips), not the small
    # holes near the corners, which would show as black spikes.
    links = defaultdict(set)
    for a, b in open_edges:
        links[a].add(b)
        links[b].add(a)
    if links:
        front = min(links, key=lambda i: (verts[i].co.x - .188) ** 2 + (verts[i].co.y + .16) ** 2 + (lip_side(verts[i].co) * 4) ** 2)
        loop, todo = {front}, [front]
        while todo:
            for n in links[todo.pop()]:
                if n not in loop:
                    loop.add(n)
                    todo.append(n)
        for i in loop:                                # the cut lip edges
            line[i] = 1.
    for i, v in enumerate(verts):
        if not in_mouth(v.co):
            continue
        side = lip_side(v.co)
        if abs(side) < .0012:                         # what is left of the slit's inner walls
            line[i] = 1.
    for step, falloff in enumerate((.85, .7, .4)):
        ring = line.copy()
        for i in np.nonzero(line)[0]:
            for j in neighbours[i]:
                # The lower lip is dark all the way down to the chin fur (its texture is pink there), while the
                # upper lip's dark rim stays fine, so the mouth never reads as a grimace.
                lower = lip_side(verts[j].co) < 0
                if in_mouth(verts[j].co) and (lower or step == 0):
                    ring[j] = max(ring[j], line[i] * (falloff if lower else .45))
        line = ring
    attribute = body.data.attributes.get("_LIPLINE") or body.data.attributes.new("_LIPLINE", "FLOAT", "POINT")
    attribute.data.foreach_set("value", line)
    return int((line > .9).sum())
