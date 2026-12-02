"""Haalt de vormen uit de getekende modellen en onderbouwen, voor het 3D-voorbeeld en de maatschets.

Gebruik:  python3 tools/vormen.py [controlemap]
Leest img/modellen/*.webp en img/onderbouw/*.webp en schrijft js/vormen.js.
Met een controlemap erbij komen er ook overzichtsplaatjes in om de herkenning na te kijken.

Letterplaat (vooraanzicht): onderaan staat de sokkel, een donkere band (bovenkant, in perspectief)
met daaronder een licht blok (voorkant). Alles daarboven is de letterplaat.
Maten: eenheid 1000 = breedte van de sokkel; x vanaf het midden, y omhoog vanaf de bovenkant sokkel.

Onderbouw (bovenaanzicht): bovenaan een dwarsbalk (daar staat de letterplaat op), daaronder de
banden en dekplaten; witte vlakken zijn open (grind of beplanting).
Maten: eenheid 1000 = totale breedte; x van links, y van boven (hoofdeinde) naar beneden.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
WIT = 238  # lichter dan dit is achtergrond


def laad(pad):
    return np.asarray(Image.open(pad).convert("L")).astype(np.int16)


def schoon(mask, min_opp):
    """Kleine losse vlekjes weg, kleine gaatjes dicht."""
    n, lab, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    keep = np.zeros(n, bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= min_opp
    mask = keep[lab]
    inv = ~mask
    n, lab, stats, _ = cv2.connectedComponentsWithStats(inv.astype(np.uint8), 4)
    h, w = mask.shape
    for i in range(1, n):
        x, y, bw, bh, opp = stats[i]
        raakt_rand = x == 0 or y == 0 or x + bw == w or y + bh == h
        if not raakt_rand and opp < min_opp:
            mask[lab == i] = True
    return mask


def contouren(mask, eps):
    """Buitenranden met gaten (RETR_CCOMP), vereenvoudigd."""
    cs, hier = cv2.findContours(mask.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    if hier is None:
        return []
    hier = hier[0]
    vormen = []
    for i, c in enumerate(cs):
        if hier[i][3] != -1:
            continue  # gat, komt hieronder bij de ouder
        if cv2.contourArea(c) < 60:
            continue
        buiten = cv2.approxPolyDP(c, eps, True)[:, 0, :]
        gaten = []
        j = hier[i][2]
        while j != -1:
            if cv2.contourArea(cs[j]) >= 40:
                gaten.append(cv2.approxPolyDP(cs[j], eps, True)[:, 0, :])
            j = hier[j][0]
        vormen.append((buiten, gaten))
    return vormen


def grootste_rechthoek(mask, stap, min_ratio, max_ratio):
    """Grootste rechthoek binnen mask (op een grof raster) met breedte/hoogte tussen min_ratio en max_ratio."""
    h, w = mask.shape
    gh, gw = h // stap, w // stap
    g = mask[: gh * stap, : gw * stap].reshape(gh, stap, gw, stap).all(axis=(1, 3))
    best = (0, None)
    for top in range(gh):
        kol = np.ones(gw, bool)
        for bot in range(top, gh):
            kol &= g[bot]
            if not kol.any():
                break
            rh = bot - top + 1
            # langste aaneengesloten reeks kolommen
            d = np.diff(np.concatenate(([0], kol.astype(np.int8), [0])))
            starts, ends = np.where(d == 1)[0], np.where(d == -1)[0]
            for s, e in zip(starts, ends):
                rw = e - s
                bw = min(rw, int(rh * max_ratio))
                if bw < rh * min_ratio:
                    continue
                opp = bw * rh
                if opp > best[0]:
                    x0 = s + (rw - bw) // 2
                    best = (opp, (x0 * stap, top * stap, bw * stap, rh * stap))
    return best[1]


def sokkel_zoeken(a, fg):
    """Geeft (band_boven, band_onder, onder, x0, x1) in pixels."""
    h, w = a.shape
    rijen = [r for r in range(h) if fg[r].any()]
    onder = rijen[-1]
    # breedte van de sokkel: mediaan van de onderste rijen (de onderrand loopt soms scheef)
    xs0, xs1 = [], []
    for r in range(onder - 40, onder - 5):
        idx = np.where(fg[r])[0]
        if len(idx):
            xs0.append(idx[0])
            xs1.append(idx[-1])
    x0, x1 = int(np.median(xs0)), int(np.median(xs1))
    breed = x1 - x0
    donker = np.array([(a[r, x0 : x1 + 1] < 150).mean() for r in range(h)])
    wijd = np.zeros(h, int)
    for r in range(h):
        idx = np.where(fg[r])[0]
        if len(idx):
            wijd[r] = idx[-1] - idx[0]
    # van onder naar boven: eerst het lichte blok (de onderste rijen kunnen een schaduwrand hebben) ...
    r = onder - 12
    while r > 0 and donker[r] < 0.12:
        r -= 1
    band_onder = r
    # ... dan de donkere band (trapezium in perspectief). Die houdt op waar de breedte ineens kleiner
    # wordt (daar begint de letterplaat) of waar het niet meer donker is.
    sprong = max(12, int(0.025 * breed))
    while r > 0 and donker[r - 1] >= 0.12 and wijd[r] - wijd[r - 1] <= sprong:
        r -= 1
    band_boven = r
    if onder - band_onder < 8 or band_onder - band_boven > 0.12 * breed or band_onder - band_boven < 3:
        raise ValueError("sokkel niet gevonden")
    return band_boven, band_onder, onder, x0, x1


def model(pad):
    a = laad(pad)
    h, w = a.shape
    fg = schoon(a < WIT, 120)
    bb, bo, onder, x0, x1 = sokkel_zoeken(a, fg)
    sw = x1 - x0
    s = 1000.0 / sw
    cx = (x0 + x1) / 2

    plaat = fg.copy()
    plaat[bb:, :] = False
    plaat = schoon(plaat, 120)
    ys, xs = np.where(plaat)
    px0, px1, py0, py1 = xs.min(), xs.max(), ys.min(), bb

    def omzet(p):
        return [[int(round((x - cx) * s)), int(round((bb - y) * s))] for x, y in p]

    vormen = [{"rand": omzet(b), "gaten": [omzet(g) for g in gat]} for b, gat in contouren(plaat, 0.9)]

    # tekstvak: grootste rechthoek in het lichte vlak, met wat marge
    licht = plaat & (a > 165)
    licht = cv2.morphologyEx(licht.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool)
    marge = max(6, int(0.035 * sw))
    licht = cv2.erode(licht.astype(np.uint8), np.ones((2 * marge + 1, 2 * marge + 1), np.uint8)).astype(bool)
    vak = grootste_rechthoek(licht, 4, 0.8, 3.0)
    if vak is None:
        vak = grootste_rechthoek(licht, 2, 0.2, 6.0)
    tekstvak = None
    if vak:
        vx, vy, vw, vh = vak
        tekstvak = [int(round((vx - cx) * s)), int(round((bb - vy) * s)), int(round(vw * s)), int(round(vh * s))]

    return {
        # vlak van het plaatje dat de letterplaat bevat (voor de tekening op de voorkant), in pixels
        "px": [int(px0), int(py0), int(px1 - px0 + 1), int(py1 - py0)],
        "plaatje": [w, h],
        "schaal": round(s, 5),  # eenheden per pixel
        "midden": round(float(cx), 1),
        "basis": int(bb),
        "sokkel": {"hoogte": int(round((onder - bo) * s)), "band": int(round((bo - bb) * s))},
        "vormen": vormen,
        "tekstvak": tekstvak,
    }, (bb, bo, onder, x0, x1, vak, plaat)


def onderbouw(pad):
    a = laad(pad)
    h, w = a.shape
    fg = schoon(a < WIT, 150)
    ys, xs = np.where(fg)
    X0, X1, Y0, Y1 = xs.min(), xs.max(), ys.min(), ys.max()
    W = X1 - X0
    s = 1000.0 / W
    # dwarsbalk: eerste horizontale donkere lijn onder de bovenrand
    donker = np.array([(a[r, X0 : X1 + 1] < 170).mean() for r in range(h)])
    L = Y1 - Y0
    r = Y0 + int(0.06 * L)
    while r < Y0 + 0.2 * L and donker[r] < 0.15:
        r += 1
    if r >= Y0 + 0.2 * L:  # vage lijn: neem de donkerste rij in de buurt
        a0, a1 = Y0 + int(0.06 * L), Y0 + int(0.18 * L)
        r = a0 + int(np.argmax(donker[a0:a1]))
    balk_onder = r - 1
    # de dwarsbalk is in alle tekeningen even diep (± 10 % van de lengte); wijkt het af, dan is een andere lijn gevonden
    if abs((balk_onder - Y0) / L - 0.1) > 0.008:
        balk_onder = Y0 + int(round(0.1 * L))
    lijf = fg.copy()
    lijf[: balk_onder + 1, :] = False
    lijf = schoon(lijf, 150)

    def omzet(p):
        return [[int(round((x - X0) * s)), int(round((y - Y0) * s))] for x, y in p]

    vormen = [{"rand": omzet(b), "gaten": [omzet(g) for g in gat]} for b, gat in contouren(lijf, 0.9)]
    return {
        "lengte": int(round((Y1 - Y0) * s)),
        "balk": int(round((balk_onder - Y0) * s)),
        "vormen": vormen,
    }, (X0, X1, Y0, Y1, balk_onder, lijf)


def main():
    controle = sys.argv[1] if len(sys.argv) > 1 else None
    if controle:
        os.makedirs(controle, exist_ok=True)
    tekst = open(os.path.join(ROOT, "js/data.js"), encoding="utf8").read()
    data = json.loads(tekst[tekst.index("{") : tekst.rindex("}") + 1])
    uit = {"modellen": {}, "onderbouw": {}}
    plaatjes = []
    for m in data["modellen"]:
        r, dbg = model(os.path.join(ROOT, m["img"]))
        uit["modellen"][m["id"]] = r
        if controle:
            plaatjes.append((m["id"], m["img"], "m", dbg, r))
    for o in data["onderbouw"]:
        r, dbg = onderbouw(os.path.join(ROOT, o["img"]))
        uit["onderbouw"][o["id"]] = r
        if controle:
            plaatjes.append((o["id"], o["img"], "o", dbg, r))

    tekst = json.dumps(uit, separators=(",", ":"))
    with open(os.path.join(ROOT, "js/vormen.js"), "w", encoding="utf8") as f:
        f.write("/* Gegenereerd door tools/vormen.py uit de tekeningen in img/. Niet met de hand aanpassen. */\n")
        f.write("self.VORMEN = " + tekst + ";\n")
    print("js/vormen.js", len(tekst) // 1024, "kB")

    if controle:
        cel = 230
        for soort in "mo":
            lijst = [p for p in plaatjes if p[2] == soort]
            cols = 10
            rows = (len(lijst) + cols - 1) // cols
            vel = np.full((rows * cel, cols * cel, 3), 255, np.uint8)
            for i, (pid, img, _, dbg, r) in enumerate(lijst):
                im = np.asarray(Image.open(os.path.join(ROOT, img)).convert("RGB")).copy()
                ov = im.copy()
                if soort == "m":
                    bb, bo, onder, x0, x1, vak, plaat = dbg
                    ov[plaat] = (ov[plaat] * 0.5 + np.array([60, 160, 60]) * 0.5).astype(np.uint8)
                    cv2.rectangle(ov, (x0, bo), (x1, onder), (200, 60, 60), 2)
                    cv2.line(ov, (x0, bb), (x1, bb), (0, 0, 255), 2)
                    if vak:
                        cv2.rectangle(ov, (vak[0], vak[1]), (vak[0] + vak[2], vak[1] + vak[3]), (230, 140, 0), 2)
                else:
                    X0, X1, Y0, Y1, bal, lijf = dbg
                    ov[lijf] = (ov[lijf] * 0.5 + np.array([60, 160, 60]) * 0.5).astype(np.uint8)
                    cv2.rectangle(ov, (X0, Y0), (X1, bal), (200, 60, 60), 2)
                hh, ww = ov.shape[:2]
                f = (cel - 24) / max(hh, ww)
                t = cv2.resize(ov, (int(ww * f), int(hh * f)), interpolation=cv2.INTER_AREA)
                y, x = (i // cols) * cel, (i % cols) * cel
                vel[y + 20 : y + 20 + t.shape[0], x + 2 : x + 2 + t.shape[1]] = t
                cv2.putText(vel, pid, (x + 4, y + 15), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
            Image.fromarray(vel).save(os.path.join(controle, soort + ".png"))


if __name__ == "__main__":
    main()
