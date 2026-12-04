"""Compose a labelled 15 fps MP4 from Blender's sequential PNGs."""
from pathlib import Path
import subprocess
import sys
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[2]
source = root / "work/motion"
destination = Path(sys.argv[1]) if len(sys.argv)>1 else root / "docs/motion-preview.mp4"
clips = ("Walk", "Run", "SitDown", "Wake", "Jump", "Wave")
command = ["ffmpeg", "-y", "-loglevel", "warning", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", "570x420", "-r", "15", "-i", "-", "-an", "-c:v", "libx264",
           "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(destination)]
with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
    for clip in clips:
        frames = sorted((source/clip).glob("*.png"))
        if not frames:
            raise RuntimeError(f"No visible frames for {clip}")
        repeat = 3 if clip in ("Walk","Run") else 1
        for frame in frames*repeat + [frames[-1]]*5:
            with Image.open(frame) as image:
                card = Image.new("RGB", (570,420), "#e8e9df")
                image.thumbnail((570,388), Image.Resampling.LANCZOS)
                card.paste(image,(90,75))
                draw = ImageDraw.Draw(card)
                draw.text((22,22), {"SitDown":"Stand to sit"}.get(clip,clip), fill="#2a3429", font_size=21)
                encoder.stdin.write(card.tobytes())
    encoder.stdin.close()
    if encoder.wait():
        raise RuntimeError("Preview encoding failed")
