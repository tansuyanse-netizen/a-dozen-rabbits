"""Cut the five-pose rabbit strips (hop, sit, nibble, sleep, burrow) and the thought bubble
from art-source/ into public/assets/, and merge their sizes into src/generated/asset-manifest.json."""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'assets'
MANIFEST = ROOT / 'src' / 'generated' / 'asset-manifest.json'
POSES = ['hop', 'sit', 'nibble', 'sleep', 'burrow']
BREEDS = ['dutch', 'smoke', 'cream', 'ginger', 'lop', 'speckled']
FILE_SCALE = 0.62  # sprites are drawn at most ~230px tall on a 2x screen
SHEET_SIT_HEIGHT = 340  # height of a sitting rabbit on the original sheet (SHEET_RABBIT_HEIGHT)


def column_runs(mask, gap=15):
    cols = np.where(mask.any(0))[0]
    runs, start, prev = [], cols[0], cols[0]
    for c in cols[1:]:
        if c - prev > gap:
            runs.append((start, prev))
            start = c
        prev = c
    runs.append((start, prev))
    return runs


def crop(img, x0, x1, pad=6):
    a = np.array(img)
    m = a[:, x0:x1 + 1, 3] > 8
    rows = np.where(m.any(1))[0]
    box = (max(0, x0 - pad), max(0, rows[0] - pad), min(img.width, x1 + 1 + pad), min(img.height, rows[-1] + 1 + pad))
    return img.crop(box)


def main():
    manifest = json.loads(MANIFEST.read_text())
    for breed in BREEDS:
        img = Image.open(ROOT / 'art-source' / 'poses' / f'{breed}.png').convert('RGBA')
        runs = column_runs(np.array(img)[..., 3] > 40)
        assert len(runs) == 5, (breed, runs)
        parts = [crop(img, x0, x1) for x0, x1 in runs]
        k = SHEET_SIT_HEIGHT / parts[1].height
        (OUT / 'rabbits' / breed).mkdir(parents=True, exist_ok=True)
        for pose, part in zip(POSES, parts):
            key = f'rabbits/{breed}/{pose}.png'
            part = part.resize((round(part.width * FILE_SCALE), round(part.height * FILE_SCALE)), Image.LANCZOS)
            part.save(OUT / key, optimize=True)
            manifest['sprites'][key] = {
                'w': part.width, 'h': part.height,
                'sheetW': round(part.width / FILE_SCALE * k), 'sheetH': round(part.height / FILE_SCALE * k),
            }
    bubble = Image.open(ROOT / 'art-source' / 'thought-bubble.png').convert('RGBA')
    bb = bubble.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    bubble = bubble.crop(bb)
    bubble.thumbnail((640, 640), Image.LANCZOS)
    (OUT / 'effects').mkdir(parents=True, exist_ok=True)
    bubble.save(OUT / 'effects' / 'thought-bubble.png', optimize=True)
    manifest['sprites']['effects/thought-bubble.png'] = {'w': bubble.width, 'h': bubble.height, 'sheetW': bubble.width, 'sheetH': bubble.height}
    MANIFEST.write_text(json.dumps(manifest, indent=2) + '\n')


if __name__ == '__main__':
    main()
