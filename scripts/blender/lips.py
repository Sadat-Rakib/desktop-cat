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
