"""The cat's mouth region and its dark lip tagging, shared by rig_cat.py and retag_lips.py."""
from collections import Counter, defaultdict
import numpy as np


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
    for (a, b), count in edge_faces.items():          # the cut lip edges
        if count == 1 and in_mouth(verts[a].co) and in_mouth(verts[b].co):
            line[a] = line[b] = 1.
    for i, v in enumerate(verts):
        if not in_mouth(v.co):
            continue
        side = lip_side(v.co)
        if abs(side) < .0012:                         # what is left of the slit's inner walls
            line[i] = 1.
    for falloff in (.7, .35):
        ring = line.copy()
        for i in np.nonzero(line)[0]:
            for j in neighbours[i]:
                if in_mouth(verts[j].co):
                    ring[j] = max(ring[j], line[i] * falloff)
        line = ring
    attribute = body.data.attributes.get("_LIPLINE") or body.data.attributes.new("_LIPLINE", "FLOAT", "POINT")
    attribute.data.foreach_set("value", line)
    return int((line > .9).sum())
