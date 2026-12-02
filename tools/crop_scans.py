"""Crop every model / onderbouw drawing and every 3D render out of the page scans.

Usage: python3 -I crop.py <pages_dir> <out_dir>
"""
import json
import os
import sys

import cv2
import numpy as np


def rng(a, b):
    return [str(i) for i in range(a, b + 1)]


MODEL_PAGES = {
    "p-002": rng(1001, 1008),
    "p-003": rng(1009, 1024),
    "p-004": rng(1025, 1036),
    "p-006": rng(1501, 1516),
    "p-007": rng(1517, 1524),
    "p-008": rng(2001, 2012),
    "p-009": rng(2013, 2027),
    "p-010": rng(2501, 2516),
    "p-011": rng(2517, 2529),
    "p-012": rng(3001, 3016),
    "p-013": rng(3017, 3023) + ["3023b"],
    "p-014": rng(3501, 3508),
    "p-015": rng(3509, 3523),
    "p-016": rng(4001, 4004) + rng(5001, 5006) + ["5006b"],
}
BASE_PAGES = {
    "p-020": rng(1, 9),
    "p-021": rng(10, 18),
    "p-022": rng(19, 27),
    "p-023": rng(28, 36),
    "p-024": rng(37, 45),
    "p-025": rng(46, 48),
}
RENDER_PAGES = ["p-002", "p-005", "p-007", "p-008", "p-013", "p-014"]


def ink_mask(img):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    red = ((h < 12) | (h > 165)) & (s > 60)
    return (((v < 215) & ~red).astype(np.uint8)) * 255


def find_blobs(img, dil=25):
    H = img.shape[0]
    m = ink_mask(img)
    m[:150] = 0
    m[H - 150:] = 0
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    d = cv2.dilate(m, np.ones((dil, dil), np.uint8))
    n, _, stats, _ = cv2.connectedComponentsWithStats(d)
    return [tuple(int(v) for v in stats[i][:4]) for i in range(1, n) if stats[i][2] * stats[i][3] >= 2000]


def is_label(b):
    x, y, w, h = b
    return 30 <= w <= 230 and 40 <= h <= 85


def is_band(b):
    return not is_label(b) and 150 < b[3] < 1000


def has_band_above(lb, bands):
    lx = lb[0] + lb[2] / 2
    return any(lb[1] - 200 <= b[1] + b[3] <= lb[1] + 50 and b[0] <= lx <= b[0] + b[2] for b in bands)


def clean(crop):
    """Push the paper tone to pure white and lift contrast a little."""
    img = crop.astype(np.float32)
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    v = hsv[..., 2].astype(np.float32)
    s = hsv[..., 1].astype(np.float32)
    paper = (v > 222) & (s < 40)
    # levels: map 0..235 -> 0..255
    img = np.clip(img * (255.0 / 235.0), 0, 255)
    img[paper] = 255
    return img.astype(np.uint8)


def tight(crop, pad=24):
    m = ink_mask(crop)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    ys, xs = np.nonzero(m)
    if len(xs) == 0:
        return crop
    H, W = crop.shape[:2]
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad, W)
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad, H)
    return crop[y0:y1, x0:x1]


def save(img, path, max_w):
    h, w = img.shape[:2]
    if w > max_w:
        img = cv2.resize(img, (max_w, int(h * max_w / w)), interpolation=cv2.INTER_AREA)
    cv2.imwrite(path, img, [cv2.IMWRITE_JPEG_QUALITY, 82])


def crop_grid(pages_dir, page, names, out_dir, prefix, max_w):
    img = cv2.imread(os.path.join(pages_dir, page + ".jpg"))
    blobs = find_blobs(img)
    bands = [b for b in blobs if is_band(b)]
    labels = [b for b in blobs if is_label(b) and has_band_above(b, bands)]
    labels.sort(key=lambda b: (round(b[1] / 100), b[0]))
    if len(labels) != len(names):
        raise SystemExit(f"{page}: found {len(labels)} labels, expected {len(names)}: {labels}")
    xs_all = sorted(b[0] + b[2] / 2 for b in labels)
    gaps = [b - a for a, b in zip(xs_all, xs_all[1:]) if b - a > 200]
    col_w = int(np.median(gaps)) if gaps else 520
    results = []
    for name, lb in zip(names, labels):
        lx = lb[0] + lb[2] / 2
        above = [b for b in bands if b[1] + b[3] <= lb[1] + 50 and b[0] <= lx <= b[0] + b[2]]
        if not above:
            raise SystemExit(f"{page}: no drawing above label {name} {lb}")
        band = max(above, key=lambda b: b[1] + b[3])
        x0 = int(max(lx - col_w / 2, 0))
        x1 = int(min(lx + col_w / 2, img.shape[1]))
        y0 = max(band[1] - 5, 0)
        y1 = min(band[1] + band[3] + 5, lb[1] - 2)
        crop = tight(img[y0:y1, x0:x1])
        crop = clean(crop)
        fn = f"{prefix}{name}.jpg"
        save(crop, os.path.join(out_dir, fn), max_w)
        results.append({"id": name, "page": int(page[2:]) + 1, "img": fn})
    return results


def crop_renders(pages_dir, page, out_dir, start):
    img = cv2.imread(os.path.join(pages_dir, page + ".jpg"))
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    # render boxes: grey gradient (not paper-white), large rectangles
    m = ((hsv[..., 2] < 238) & (hsv[..., 1] < 50)).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    n, _, stats, _ = cv2.connectedComponentsWithStats(m)
    boxes = [tuple(int(v) for v in stats[i][:4]) for i in range(1, n)
             if stats[i][2] > 700 and stats[i][3] > 600 and stats[i][3] < 1600]
    boxes.sort(key=lambda b: (b[1] // 300, b[0]))
    res = []
    for i, (x, y, w, h) in enumerate(boxes):
        fn = f"r{start + i:02d}.jpg"
        crop = img[y:y + h, x:x + w]
        save(crop, os.path.join(out_dir, fn), 1400)
        res.append({"id": f"r{start + i:02d}", "page": int(page[2:]) + 1, "img": fn, "box": [x, y, w, h]})
    return res


def main():
    pages_dir, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(os.path.join(out_dir, "modellen"), exist_ok=True)
    os.makedirs(os.path.join(out_dir, "onderbouw"), exist_ok=True)
    os.makedirs(os.path.join(out_dir, "voorbeelden"), exist_ok=True)
    manifest = {"modellen": [], "onderbouw": [], "voorbeelden": []}
    for page, names in MODEL_PAGES.items():
        manifest["modellen"] += crop_grid(pages_dir, page, names, os.path.join(out_dir, "modellen"), "", 560)
    for page, names in BASE_PAGES.items():
        manifest["onderbouw"] += crop_grid(pages_dir, page, names, os.path.join(out_dir, "onderbouw"), "o", 420)
    k = 1
    for page in RENDER_PAGES:
        r = crop_renders(pages_dir, page, os.path.join(out_dir, "voorbeelden"), k)
        k += len(r)
        manifest["voorbeelden"] += r
    print(json.dumps({k: len(v) for k, v in manifest.items()}))
    with open(os.path.join(out_dir, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)


if __name__ == "__main__":
    main()
