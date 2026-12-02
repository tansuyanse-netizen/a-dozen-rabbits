"""Extract and clean individual sprites from the supplied illustration sheets.

Run from the repo root:  python3 scripts/extract_assets.py
Sources live in art-source/, output goes to public/assets/.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
import json

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art-source"
OUT = ROOT / "public" / "assets"
ALPHA_FLOOR = 24  # faint haze from the generator's background removal
PAD = 6
MANIFEST = {"sprites": {}}


def clean(rgba: np.ndarray, keep_box=None) -> np.ndarray:
    """Zero faint alpha haze, then keep only blobs inside keep_box (x0,y0,x1,y1)."""
    a = rgba.copy()
    alpha = a[..., 3]
    alpha[alpha < ALPHA_FLOOR] = 0
    if keep_box is not None:
        mask = np.zeros(alpha.shape, bool)
        x0, y0, x1, y1 = keep_box
        mask[y0:y1, x0:x1] = True
        alpha[~mask] = 0
    a[..., 3] = alpha
    a[alpha == 0, :3] = 0
    return a


def remove_specks(rgba: np.ndarray, min_area=60) -> np.ndarray:
    alpha = rgba[..., 3]
    lab, n = nd.label(nd.binary_dilation(alpha > 40, iterations=3))
    if n == 0:
        return rgba
    sizes = nd.sum(alpha > 40, lab, range(1, n + 1))
    for i, s in enumerate(sizes):
        if s < min_area:
            rgba[lab == i + 1, 3] = 0
    return rgba


def trim(rgba: np.ndarray, pad=PAD) -> Image.Image:
    alpha = rgba[..., 3]
    ys, xs = np.where(alpha > 0)
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, rgba.shape[0])
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, rgba.shape[1])
    return Image.fromarray(rgba[y0:y1, x0:x1])


def save(img: Image.Image, rel: str, max_h=None):
    p = OUT / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    if max_h and img.height > max_h:
        img = img.resize((round(img.width * max_h / img.height), max_h), Image.LANCZOS)
    img.save(p, optimize=True)
    print(f"{rel:45s} {img.size}")
    return img


def crop_sheet(sheet, box, extra_boxes=()):
    """box/extra_boxes are (x0,y0,x1,y1) regions on the sheet that belong to one sprite."""
    xs = [b[0] for b in (box, *extra_boxes)] + [b[2] for b in (box, *extra_boxes)]
    ys = [b[1] for b in (box, *extra_boxes)] + [b[3] for b in (box, *extra_boxes)]
    X0, Y0, X1, Y1 = min(xs), min(ys), max(xs), max(ys)
    region = sheet[Y0:Y1, X0:X1].copy()
    mask = np.zeros(region.shape[:2], bool)
    for b in (box, *extra_boxes):
        mask[b[1] - Y0:b[3] - Y0, b[0] - X0:b[2] - X0] = True
    region[~mask, 3] = 0
    return trim(remove_specks(clean(region)))


def rabbits():
    sheet = np.array(Image.open(SRC / "rabbits-sheet.png").convert("RGBA"))
    sprites = {
        "rabbits/ginger/sit.png": [(60, 0, 340, 360)],
        "rabbits/spotted/sit.png": [(346, 20, 655, 357)],
        "rabbits/white/sit-leaf.png": [(659, 13, 921, 360)],
        "rabbits/lop-eared/sit.png": [(913, 78, 1196, 354)],
        "rabbits/black/sleep.png": [(1196, 145, 1522, 351)],
        "rabbits/ginger/hop.png": [(18, 365, 392, 633)],
        "rabbits/grey/hop.png": [(376, 357, 675, 663)],
        "rabbits/ginger/nibble.png": [(663, 439, 973, 685)],
        "rabbits/ginger/alert.png": [(973, 371, 1216, 691)],
        "rabbits/lop-eared/sleep-white.png": [(1208, 491, 1518, 679)],
        "effects/zzz.png": [(1388, 435, 1484, 521)],
        "environment/burrows/burrow.png": [(9, 666, 490, 939)],
        "environment/burrows/burrow-peek.png": [(494, 666, 931, 939)],
        "environment/flowers/white.png": [(1071, 706, 1236, 869)],
        "environment/flowers/yellow.png": [(1236, 709, 1375, 852)],
        "environment/flowers/purple.png": [(1376, 719, 1522, 871)],
        "environment/grass/tuft-1.png": [(927, 726, 1069, 835)],
        "environment/grass/tuft-2.png": [(745, 922, 884, 1011)],
        "environment/bushes/bush-1.png": [(894, 842, 1216, 1017)],
        "environment/bushes/bush-2.png": [(1215, 863, 1508, 1015)],
    }
    for rel, boxes in sprites.items():
        img = crop_sheet(sheet, boxes[0], boxes[1:])
        out = save(img, rel, max_h=300)
        # sheetH keeps every sprite's size relative to the others as drawn
        MANIFEST["sprites"][rel] = {"w": out.width, "h": out.height, "sheetW": img.width, "sheetH": img.height}


def paper():
    sheet = np.array(Image.open(SRC / "paper-sheet.png").convert("RGBA"))
    h, w = sheet.shape[:2]
    cw, ch = w / 5, h / 2
    frames = []
    for row in range(2):
        for col in range(5):
            x0, y0 = round(col * cw), round(row * ch)
            x1, y1 = round((col + 1) * cw), round((row + 1) * ch)
            # the cells overlap slightly; widen and then keep the biggest blob
            X0, Y0 = max(x0 - 20, 0), max(y0 - 20, 0)
            X1, Y1 = min(x1 + 20, w), min(y1 + 20, h)
            cell = clean(sheet[Y0:Y1, X0:X1].copy())
            alpha = cell[..., 3]
            lab, n = nd.label(nd.binary_dilation(alpha > 40, iterations=4))
            sizes = nd.sum(alpha > 40, lab, range(1, n + 1))
            keep = lab == (int(np.argmax(sizes)) + 1)
            cell[~keep, 3] = 0
            ys, xs = np.where(cell[..., 3] > 0)
            frames.append((cell, xs.min(), xs.max(), ys.min(), ys.max()))
    # consistent canvas: anchor every frame on bottom-centre so the paper
    # unfolds upwards from a fixed fold line instead of jumping around
    max_w = max(f[2] - f[1] + 1 for f in frames) + 2 * PAD
    max_h = max(f[4] - f[3] + 1 for f in frames) + 2 * PAD
    for i, (cell, x0, x1, y0, y1) in enumerate(frames):
        sprite = cell[y0:y1 + 1, x0:x1 + 1]
        canvas = np.zeros((max_h, max_w, 4), np.uint8)
        sh, sw = sprite.shape[:2]
        ox = (max_w - sw) // 2
        oy = max_h - PAD - sh
        canvas[oy:oy + sh, ox:ox + sw] = sprite
        save(Image.fromarray(canvas), f"paper/unfold-{i + 1:02d}.png")
        if i == len(frames) - 1:
            MANIFEST["paper"] = {"w": int(max_w), "h": int(max_h),
                                 "box": [int(ox), int(oy), int(ox + sw), int(oy + sh)]}
    Image.open(SRC / "paper-sheet.png").save(OUT / "paper" / "source-spritesheet.png", optimize=True)


def carrot():
    img = np.array(Image.open(SRC / "carrot.png").convert("RGBA"))
    img = trim(remove_specks(clean(img)), pad=2)
    save(img, "cursor/carrot-full.png", max_h=400)
    # cursor: rotate so the tip points to the top-left, where the hotspot is
    rot = img.rotate(-90, expand=True, resample=Image.BICUBIC)
    rot = trim(np.array(rot), pad=1)
    for size, name in ((40, "carrot.png"), (80, "carrot@2x.png")):
        r = rot.copy()
        r.thumbnail((size, size), Image.LANCZOS)
        canvas = Image.new("RGBA", (size, size))
        canvas.paste(r, (0, 0))
        save(canvas, f"cursor/{name}")
        if size == 40:
            a = np.array(canvas)[..., 3] > 128
            ys, xs = np.where(a)
            k = int(np.argmin(xs + ys))  # opaque pixel closest to the top-left corner: the carrot tip
            MANIFEST["cursor"] = {"size": size, "hotspot": [int(xs[k]), int(ys[k])]}


MEADOW_CROP = (40, 30, 1642, 901)  # trims the deckled watercolour border
# cloud boxes in source-meadow pixels
CLOUDS = {"cloud-1": (140, 45, 555, 225), "cloud-2": (790, 165, 1010, 275), "cloud-3": (1215, 100, 1575, 255)}


def meadow():
    img = np.array(Image.open(SRC / "meadow.png").convert("RGB")).astype(np.float32)
    sky = img.copy()
    for name, (x0, y0, x1, y1) in CLOUDS.items():
        reg = img[y0:y1, x0:x1]
        r, g, b = reg[..., 0], reg[..., 1], reg[..., 2]
        warm = (r - b) > 4
        outline = reg.sum(-1) < 420
        mask = nd.binary_fill_holes(nd.binary_closing(warm | outline, iterations=2))
        lab, n = nd.label(mask)
        if n:
            sizes = nd.sum(mask, lab, range(1, n + 1))
            mask = lab == (int(np.argmax(sizes)) + 1)
        mask = nd.binary_fill_holes(nd.binary_closing(mask, iterations=3))
        mask_d = nd.binary_dilation(mask, iterations=3)
        # cloud sprite: cream body + pencil outline, soft 1px edge
        alpha = nd.gaussian_filter(nd.binary_dilation(mask, iterations=1).astype(np.float32), 0.8)
        sprite = np.dstack([reg, np.clip(alpha * 255, 0, 255)]).astype(np.uint8)
        save(trim(sprite, pad=2), f"environment/clouds/{name}.png")
        # paint the sky back in where the cloud was (normalised convolution)
        known = (~mask_d & (reg.sum(-1) > 520) & ((b - r) > 10)).astype(np.float32)
        filled = np.dstack([nd.gaussian_filter(reg[..., c] * known, 22) for c in range(3)])
        weight = nd.gaussian_filter(known, 22)[..., None] + 1e-6
        filled = filled / weight
        grain = nd.gaussian_filter(np.random.default_rng(1).normal(0, 3.0, reg.shape[:2]), 1.2)[..., None]
        blend = nd.gaussian_filter(mask_d.astype(np.float32), 2)[..., None]
        sky[y0:y1, x0:x1] = reg * (1 - blend) + (filled + grain) * blend
    x0, y0, x1, y1 = MEADOW_CROP
    for arr, name in ((img, "meadow"), (sky, "meadow-clear-sky")):
        out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).crop(MEADOW_CROP)
        out.save(OUT / "environment" / f"{name}.jpg", quality=90, optimize=True, progressive=True)
        print(f"environment/{name}.jpg", out.size)
    MANIFEST["meadow"] = {"w": x1 - x0, "h": y1 - y0}
    MANIFEST["clouds"] = {}
    for name, (cx0, cy0, cx1, cy1) in CLOUDS.items():
        MANIFEST["clouds"][name] = {"x": cx0 - x0, "y": cy0 - y0, **dict(zip("wh", Image.open(OUT / "environment" / "clouds" / f"{name}.png").size))}


if __name__ == "__main__":
    rabbits()
    paper()
    carrot()
    meadow()
    path = ROOT / "src" / "generated" / "asset-manifest.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(MANIFEST, indent=2) + "\n")
    print("wrote", path.relative_to(ROOT))
