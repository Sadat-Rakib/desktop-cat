"""Report paw and section centroids in the fitted cat coordinate frame."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[2]
v = np.load(root / "work/vertices.npy")
def clusters(points, count):
    centers = np.array([points[np.argmin(points[:, 0])]])
    for _ in range(count-1):
        distances = np.linalg.norm(points[:, None, :] - centers[None, :, :], axis=2)
        centers = np.append(centers, [points[np.argmax(distances.min(axis=1))]], axis=0)
    for _ in range(30):
        labels = np.linalg.norm(points[:, None, :] - centers[None, :, :], axis=2).argmin(axis=1)
        centers = np.array([points[labels == i].mean(axis=0) for i in range(count)])
    return centers

paws = clusters(v[v[:, 2] < -0.092], 4)
paws = paws[np.argsort(paws[:, 0])]
hind, front = paws[:2].mean(axis=0), paws[2:].mean(axis=0)
origin = (hind + front) / 2
origin[2] = v[:, 2].min()
axis = front - hind
axis[2] = 0
axis /= np.linalg.norm(axis)
basis = np.array([axis, [-axis[1],axis[0],0], [0,0,1]])
q = ((v - origin) @ basis.T)
print("origin", list(origin), "basis",basis.tolist())
print("paws",np.round((paws - origin) @ basis.T,4))
print("bounds", q.min(axis=0), q.max(axis=0))
for major, minor in [(0,2), (0,1), (1,2)]:
    img = Image.new("RGB",(860,760),"#efeee9")
    draw = ImageDraw.Draw(img)
    scale = 1100
    def point(x,y):
        return (430 + x * scale, 685 - (y + (0.31 if minor == 1 else 0)) * scale)
    for i in range(-6, 9):
        u = i * .05
        x,_ = point(u,0)
        _,y = point(0,u)
        draw.line((x,0,x,760),fill="#d4d2cb")
        draw.line((0,y,860,y),fill="#d4d2cb")
        draw.text((x+2,6), f"{u:.2f}", fill="#242423")
        draw.text((4,y+2), f"{u:.2f}", fill="#242423")
    other = 3 - major - minor
    for p in sorted(q, key=lambda p: p[other]):
        position = point(p[major],p[minor])
        color = (31,117,144) if p[other] < 0 else (145,49,47)
        draw.point(position, fill=color)
    img.save(root / f"work/landmarks-{major}{minor}.png")
