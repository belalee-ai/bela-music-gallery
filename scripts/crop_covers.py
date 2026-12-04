"""Crop album artwork squares out of Apple Music screenshots into public/covers/NN.jpg."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path('/Users/lidali/github/bela-music-gallery')
SRC = ROOT / 'references'
OUT = ROOT / 'public' / 'covers'
OUT.mkdir(parents=True, exist_ok=True)

FILES = [
    'IMG_0252.jpg', 'IMG_0266.PNG', 'IMG_0267.PNG', 'IMG_0268.PNG',
    'IMG_0269.PNG', 'IMG_0271.PNG', 'IMG_0272.PNG', 'IMG_0273.PNG',
    'IMG_0277.PNG', 'IMG_0278.PNG', 'IMG_0279.PNG', 'IMG_0280.jpg',
]

# Full-bleed screenshots (artwork fills the screen, title overlaid): manual (x, y, side)
MANUAL = {
    1: (160, 150, 830),
    11: (232, 197, 708),
    2: (154, 0, 830),
    9: (300, 0, 830),
}


def detect_card(img: Image.Image):
    a = np.asarray(img.convert('RGB')).astype(np.int32)
    h, w, _ = a.shape
    bg = np.median(np.concatenate([a[: h // 2, :6].reshape(-1, 3), a[: h // 2, -6:].reshape(-1, 3)]), axis=0)
    diff = np.abs(a - bg).sum(axis=2) > 60
    top = diff[: int(h * 0.8)]
    cols = np.where(top.mean(axis=0) > 0.35)[0]
    rows = np.where(top.mean(axis=1) > 0.35)[0]
    x0, x1 = cols.min(), cols.max()
    y0, y1 = rows.min(), rows.max()
    side = min(x1 - x0, y1 - y0)
    inset = int(side * 0.012)  # trim rounded corners / soft edge
    return x0 + inset, y0 + inset, side - inset * 2


for i, name in enumerate(FILES, start=1):
    img = Image.open(SRC / name).convert('RGB')
    if i in MANUAL:
        x, y, s = MANUAL[i]
    else:
        x, y, s = detect_card(img)
    crop = img.crop((x, y, x + s, y + s)).resize((1000, 1000), Image.LANCZOS)
    dst = OUT / f'{i:02d}.jpg'
    crop.save(dst, quality=88)
    print(f'{i:02d} {name} -> crop x={x} y={y} side={s}', file=sys.stdout)
