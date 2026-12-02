"""Crop 3D render panels using fixed boxes (x0, y0, x1, y1) in 300-dpi page pixels."""
import json, os, sys
import cv2
BOXES = [
    ("p-002", (222, 1872, 2306, 2800)),
    ("p-005", (226, 484, 2306, 1420)),
    ("p-005", (226, 1772, 2306, 2700)),
    ("p-007", (210, 1872, 2296, 2800)),
    ("p-008", (198, 2478, 1238, 2930)),
    ("p-008", (1250, 2478, 2290, 2930)),
    ("p-013", (196, 1856, 2290, 2790)),
    ("p-014", (196, 1856, 2290, 2790)),
]
pages_dir, out_dir = sys.argv[1], sys.argv[2]
vdir = os.path.join(out_dir, "voorbeelden")
for f in os.listdir(vdir):
    os.remove(os.path.join(vdir, f))
res = []
for k, (page, (x0, y0, x1, y1)) in enumerate(BOXES, 1):
    img = cv2.imread(os.path.join(pages_dir, page + ".jpg"))
    crop = img[y0:y1, x0:x1]
    if crop.shape[1] > 1400:
        s = 1400 / crop.shape[1]
        crop = cv2.resize(crop, (1400, int(crop.shape[0] * s)), interpolation=cv2.INTER_AREA)
    fn = f"r{k:02d}.jpg"
    cv2.imwrite(os.path.join(vdir, fn), crop, [cv2.IMWRITE_JPEG_QUALITY, 80])
    res.append({"id": f"r{k:02d}", "page": int(page[2:]) + 1, "img": fn})
m = json.load(open(os.path.join(out_dir, "manifest.json")))
m["voorbeelden"] = res
json.dump(m, open(os.path.join(out_dir, "manifest.json"), "w"), indent=1)
print(len(res))
