from pathlib import Path
import argparse
from PIL import Image, ImageDraw

parser = argparse.ArgumentParser()
parser.add_argument("frames", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("clips", nargs="*")
args = parser.parse_args()
clips = args.clips or sorted(p.name for p in args.frames.iterdir() if p.is_dir())
width, height, label = 210, 172, 27
sheet = Image.new("RGB", (width*5, (height+label)*len(clips)), "#e8e8df")
draw = ImageDraw.Draw(sheet)
for row, clip in enumerate(clips):
    frames = sorted((args.frames/clip).glob("*.png"))
    for col, frame in enumerate(frames[:5]):
        with Image.open(frame) as image:
            sheet.paste(image.resize((width,height), Image.Resampling.LANCZOS), (col*width,row*(height+label)+label))
    draw.text((8,row*(height+label)+8), clip, fill="#17221e")
sheet.save(args.output)
