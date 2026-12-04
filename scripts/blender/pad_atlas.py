"""Pad every UV island of the atlas outward with its own edge colours.

Without padding, texture filtering and mipmaps pull the atlas's white background
into island borders, which shows as bright outlines on the ears, tail and paws.

python scripts/blender/pad_atlas.py work/atlas.png work/uv-all.json assets/processed/fur-atlas.png
"""
import json
import sys
import warnings
import numpy as np
from PIL import Image, ImageDraw
warnings.filterwarnings("ignore")
from scipy import ndimage

src, uv_path, dst = sys.argv[1:4]
image = Image.open(src).convert("RGBA")
w, h = image.size
mask_img = Image.new("L", (w, h), 0)
draw = ImageDraw.Draw(mask_img)
for poly in json.load(open(uv_path)):
    pts = [(u * w - .5, (1 - v) * h - .5) for u, v in poly]
    draw.polygon(pts, fill=255, outline=255)
mask = np.array(mask_img) > 0
# Shrink coverage by one pixel: the outermost ring is partly background in the source.
core = ndimage.binary_erosion(mask, iterations=1)
pixels = np.array(image)
_, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
padded = pixels[iy, ix]
padded[..., 3] = 255
Image.fromarray(padded).save(dst)
print("padded", dst, f"coverage {mask.mean():.1%}")
