"""Cuts the renders into page assets: python art/pack.py RENDER_DIR INVOICE_PDF

part-N / blank-N  the item in its own colour and as an unpainted form
shadow-N          its floor shadow, kept apart so that no shadow ever lies on a neighbour
parts.json        where every picture stands in the frame, its outline and the camera shifts
"""
import json
import sys
from pathlib import Path

import numpy as np
import pypdfium2
from PIL import Image, ImageFilter
from scipy.spatial import ConvexHull

src, pdf = Path(sys.argv[1]), sys.argv[2]
root = Path(__file__).resolve().parent.parent / "src"
out = root / "assets" / "parts"
out.mkdir(parents=True, exist_ok=True)
camera = json.loads((src / "camera.json").read_text())
mouths = camera.pop("mouths")
info = {"camera": camera, "parts": {}}


def pct(box, size):
    x0, y0, x1, y1 = box
    return [round(100 * v, 3) for v in (x0 / size[0], y0 / size[1], (x1 - x0) / size[0], (y1 - y0) / size[1])]


for pid in range(1, 11):
    mask = np.asarray(Image.open(src / f"mask-{pid}.png").convert("RGBA"))[..., 3]
    H, W = mask.shape
    ys, xs = np.nonzero(mask > 8)
    box = (max(0, xs.min() - 3), max(0, ys.min() - 3), min(W, xs.max() + 4), min(H, ys.max() + 4))
    for kind in ("part", "blank"):
        rgba = np.asarray(Image.open(src / f"{kind}-{pid}.png").convert("RGBA")).copy()
        if kind == "part":
            full = rgba[..., 3].astype(float)
        rgba[..., 3] = mask
        Image.fromarray(rgba).crop(box).save(out / f"{kind}-{pid}.webp", quality=84, alpha_quality=90, method=6)
    # under the part the shadow is a hole: fill it, the part always covers that place
    shade = np.where(mask > 4, np.nan, full)
    small = Image.fromarray(np.where(mask > 4, 150, full).astype("uint8")).resize((W // 3, H // 3), Image.LANCZOS)
    small = np.asarray(small.filter(ImageFilter.GaussianBlur(2))).astype(float)
    ys, xs = np.nonzero(small > 5)
    sb = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    cut = small[sb[1]:sb[3], sb[0]:sb[2]]
    h, w = cut.shape
    edge = np.minimum.outer(np.minimum(np.arange(h), np.arange(h)[::-1]), np.full(w, 999))
    edge = np.minimum(edge, np.minimum(np.arange(w), np.arange(w)[::-1])[None, :])
    cut = np.clip(cut - 4, 0, 255) * np.clip(edge / 18, 0, 1)
    img = np.zeros((h, w, 4), "uint8")
    img[..., :3] = (3, 18, 24)
    img[..., 3] = cut
    Image.fromarray(img).save(out / f"shadow-{pid}.webp", quality=70, method=6)
    pts = np.argwhere(mask[box[1]:box[3], box[0]:box[2]] > 128)[:, ::-1]
    hull = pts[ConvexHull(pts).vertices]
    hull = hull[:: max(1, len(hull) // 14)]
    size = (box[2] - box[0], box[3] - box[1])
    info["parts"][pid] = {
        "box": pct(box, (W, H)),
        "shadow": pct(sb, (W // 3, H // 3)),
        "outline": [[round(100 * x / size[0], 1), round(100 * y / size[1], 1)] for x, y in hull.tolist()],
    }
    if str(pid) in mouths:
        info["parts"][pid]["mouth"] = [[round(100 * (x * W - box[0]) / size[0], 2), round(100 * (y * H - box[1]) / size[1], 2)]
                                       for x, y in mouths[str(pid)]]

(root / "scene").mkdir(exist_ok=True)
(root / "scene" / "parts.json").write_text(json.dumps(info, separators=(",", ":")) + "\n", encoding="utf8")

page = pypdfium2.PdfDocument(pdf)[0].render(scale=1).to_pil().convert("RGB")
page.thumbnail((264, 400))
page.save(root / "assets" / "invoice-page.webp", quality=80, method=6)
print(sum(f.stat().st_size for f in out.iterdir()) // 1024, "KB in", len(list(out.iterdir())), "files; page", page.width, page.height)
