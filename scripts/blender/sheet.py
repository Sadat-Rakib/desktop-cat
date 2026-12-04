"""Tile quick_preview.py frames into a labelled grid (row-major, in file order)."""
from pathlib import Path
import os
import sys
from PIL import Image, ImageDraw

folder, output = Path(sys.argv[1]), Path(sys.argv[2])
scale = float(sys.argv[3]) if len(sys.argv) > 3 else .6
cols = int(os.environ.get("COLS", "4"))
paths = sorted(folder.glob("*.png"), key=lambda p: (p.stem.split("__")[0], p.stem.split("__")[2], p.stem.split("__")[1]))
order = os.environ.get("ORDER")
if order:
    rank = {c: i for i, c in enumerate(order.split(","))}
    paths.sort(key=lambda p: (rank.get(p.stem.split("__")[0], 99), int(p.stem.split("__")[2]), p.stem.split("__")[1]))
with Image.open(paths[0]) as probe:
    w, h = int(probe.width * scale), int(probe.height * scale)
label = 16
rows = (len(paths) + cols - 1) // cols
sheet = Image.new("RGB", (w * cols, (h + label) * rows), "#e8e8df")
draw = ImageDraw.Draw(sheet)
for i, path in enumerate(paths):
    x, y = (i % cols) * w, (i // cols) * (h + label)
    clip, view, frame = path.stem.split("__")
    draw.text((x + 4, y + 2), f"{clip} {view} f{int(frame)}", fill="#111")
    with Image.open(path) as im:
        sheet.paste(im.resize((w, h), Image.Resampling.LANCZOS), (x, y + label))
sheet.save(output)
print(output)
