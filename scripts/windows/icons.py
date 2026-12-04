from pathlib import Path
from PIL import Image, ImageDraw

out = Path(__file__).resolve().parents[2] / "build"
out.mkdir(exist_ok=True)
image = Image.new("RGBA", (256, 256))
d = ImageDraw.Draw(image)
d.rounded_rectangle((7,7,249,249), radius=63, fill="#394d34")
fur, shadow = "#f6ead0", "#222e20"
d.polygon([(56,123),(57,56),(108,87),(151,87),(199,56),(200,123)], fill=fur)
d.rounded_rectangle((51,86,205,190), radius=47, fill=fur)
d.polygon([(66,71),(93,90),(67,106)], fill="#cbac90")
d.polygon([(190,71),(163,90),(189,106)], fill="#cbac90")
d.line([(109,94),(120,110),(128,95),(136,110),(147,94)], fill="#b39b7e", width=5, joint="curve")
d.ellipse((91,119,108,136), fill=shadow)
d.ellipse((148,119,165,136), fill=shadow)
d.polygon([(122,144),(134,144),(128,151)], fill="#a76861")
d.arc((102,142,129,162), 12, 155, fill=shadow, width=3)
d.arc((127,142,154,162), 25, 168, fill=shadow, width=3)
image.save(out / "icon.ico", sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
image.resize((32,32), Image.Resampling.LANCZOS).save(out / "tray.png")
