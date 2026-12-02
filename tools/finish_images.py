"""Denoise the cropped scans, remove stray specks and write WebP files for the app.

Usage: python3 -I tools/finish_images.py <crop_out_dir> <app_img_dir>
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image


def despeck(img, min_area=80):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    ink = ((hsv[..., 2] < 235) | (hsv[..., 1] > 45)).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(ink, connectivity=8)
    small = np.isin(lab, [i for i in range(1, n) if stats[i][4] < min_area])
    img = img.copy()
    img[small] = 255
    return img


def write_webp(img, path, quality=74):
    Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)).save(path, "WEBP", quality=quality, method=6)


def main():
    src, dst = sys.argv[1], sys.argv[2]
    manifest = json.load(open(os.path.join(src, "manifest.json")))
    for kind in ("modellen", "onderbouw", "voorbeelden"):
        os.makedirs(os.path.join(dst, kind), exist_ok=True)
        for item in manifest[kind]:
            img = cv2.imread(os.path.join(src, kind, item["img"]))
            if kind != "voorbeelden":
                img = cv2.fastNlMeansDenoisingColored(img, None, 7, 7, 7, 21)
                img = despeck(img)
            else:
                img = cv2.fastNlMeansDenoisingColored(img, None, 4, 4, 7, 21)
            name = os.path.splitext(item["img"])[0] + ".webp"
            write_webp(img, os.path.join(dst, kind, name))
            item["img"] = f"img/{kind}/{name}"
            item["w"], item["h"] = img.shape[1], img.shape[0]
    with open(os.path.join(dst, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)


if __name__ == "__main__":
    main()
