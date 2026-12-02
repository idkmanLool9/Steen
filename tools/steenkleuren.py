"""Meet de kleuren van elke steensoort op foto's van leveranciers en schrijft js/steenkleuren.js.

Gebruik:  python3 -I tools/steenkleuren.py FOTOMAP [FOTOMAP ...] --info batch1.json [batch2.json ...]

- FOTOMAP bevat <id>.jpg (id zoals in js/data.js). De foto's zelf komen NIET in de app of in git:
  ze zijn van de leveranciers. Alleen de gemeten kleuren (een paar kleurcodes per steen) worden bewaard.
- De info-bestanden (JSON) geven per steen: patroon, korrel_grootte, beschrijving, zekerheid, bron_pagina,
  en voor stenen zonder foto een geschat palet in "kleuren_hex" (bijv. "#2b2b2b 60%").
- HAND hieronder vult aan of overschrijft (voor foto's zonder info-bestand en een paar bijzonderheden).

Per steen komt in js/steenkleuren.js:
  p  patroon (korrel, golf, ader, labradoriet, effen, gelaagd)    k  korrelgrootte in cm
  c  [["#rrggbb", aandeel], ...]                                    b  korte beschrijving
  z  zekerheid (hoog, middel, laag)                                 f  "foto" of "schatting"
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
KORREL = {"fijn": 0.25, "middel": 0.5, "grof": 1.0}

# Stenen waarvan de foto van brachot.com komt (daar staat geen patroon bij), plus correcties.
HAND = {
    "african-red": {"p": "korrel", "k": 1.2, "b": "rood met grote grijze en zwarte vlekken, grof"},
    "angola-silver": {"p": "korrel", "k": 1.0, "b": "zwart met grijze kristallen en zilverige glans, grof"},
    "aurora-indian": {"p": "golf", "k": 0.5, "b": "roodbruin met donkere gevlamde zones"},
    "azul-macaubas": {"p": "ader", "k": 0.3, "b": "blauwgrijs met fijne donkere lijnen (kwartsiet)"},
    "bararp": {"p": "golf", "k": 0.3, "b": "roodbruin met fijne blauwzwarte golvende strepen"},
    "black-pearl": {"p": "labradoriet", "k": 0.8, "b": "zwart met donkere kristallen en een vleugje blauwe glans"},
    "blue-in-the-night": {"p": "labradoriet", "k": 1.2, "b": "zwart met grote kristallen en blauwe glans"},
    "bohus-red": {"p": "korrel", "k": 0.3, "b": "zalmroze met fijne grijze en zwarte korrels"},
    "carrara-white-marble": {"p": "ader", "k": 0.2, "b": "wit marmer met zachte grijze aders"},
    "himalaya-blue": {"p": "golf", "k": 0.5, "b": "donkerbruin tot zwartblauw met golvende tekening"},
    "imperial-red-nh-red": {"p": "korrel", "k": 0.8, "b": "rood met grijze en zwarte korrels, middelgrof"},
    "indian-juperana": {"p": "golf", "k": 0.5, "b": "zalmrood met grijze en crème golvende banden"},
    "juperana-colombo": {"p": "golf", "k": 0.5, "b": "goudbeige tot bruin met golvende banden"},
    "labrador-donker": {"p": "labradoriet", "k": 1.4, "b": "donkergrijs met grote kristallen, zilverblauwe glans"},
    "labrador-licht": {"p": "korrel", "k": 0.3, "b": "donkergrijs met fijne lichtere spikkels"},
    "multicolor-red": {"p": "golf", "k": 0.5, "b": "oranjerood met grijze en donkere golvende tekening"},
    "olive-green": {"p": "korrel", "k": 1.0, "b": "grijs-groen met witte en donkere kristallen"},
    "paradiso-bash": {"p": "golf", "k": 0.6, "b": "donker met goudbruine en grijze vlammen"},
    "paradiso-violet": {"p": "golf", "k": 0.3, "b": "oudroze tot lila met fijne golvende strepen"},
    "shivakashi": {"p": "golf", "k": 0.5, "b": "crèmewit met bordeauxrode stippen en vlammen"},
    # spikkels zijn te klein voor de meting: met de hand toegevoegd
    "star-galaxy": {"p": "effen", "k": 0.3, "c": [["#151515", 0.88], ["#232323", 0.08], ["#a8834f", 0.04]], "b": "zwart met goud/koperkleurige spikkels"},
    "star-ruby": {"p": "korrel", "k": 1.0, "b": "blauwzwart met langgerekte koperrode vlekken"},
    "stargate": {"p": "effen", "k": 0.2, "c": [["#222526", 0.9], ["#2f3334", 0.07], ["#d9d9d6", 0.03]], "b": "zwart met kleine witte spikkels"},
    # de dunne rode lagen vallen weg bij het meten
    "iron-red": {"c": [["#3a3640", 0.42], ["#56495a", 0.24], ["#7c3a2e", 0.2], ["#29252e", 0.14]]},
    "steel-grey": {"p": "korrel", "k": 0.3, "b": "middengrijs, fijn en egaal"},
    "viscount-white": {"p": "golf", "k": 0.4, "b": "wit tot lichtgrijs met golvende grijze en zwarte banden"},
    # foto is een keuken of gezoet (mat) oppervlak: gepolijst is de steen veel donkerder
    "indian-black": {"p": "effen", "k": 0.2, "c": [["#1b1b1d", 0.86], ["#303034", 0.14]], "b": "zwart, fijn en bijna egaal", "f": "schatting"},
    "zimbabwe-black": {"p": "effen", "k": 0.2, "c": [["#151515", 0.9], ["#2a2a2a", 0.1]], "b": "diepzwart, nagenoeg egaal", "f": "schatting"},
}


def bijsnijden(im):
    """Witte achtergrond (foto van een hele plaat op een standaard) en randen weg."""
    a = np.asarray(im.convert("RGB")).astype(np.int16)
    grijs = a.mean(axis=2)
    sat = a.max(axis=2) - a.min(axis=2)
    steen = ~((grijs > 225) & (sat < 18))
    rij = steen.mean(axis=1) > 0.6
    kol = steen.mean(axis=0) > 0.6
    ys, xs = np.where(rij)[0], np.where(kol)[0]
    if len(ys) > 10 and len(xs) > 10:
        y0, y1, x0, x1 = ys[0], ys[-1], xs[0], xs[-1]
    else:
        y0, y1, x0, x1 = 0, a.shape[0] - 1, 0, a.shape[1] - 1
    h, w = y1 - y0, x1 - x0
    m = 0.12
    return im.crop((x0 + int(w * m), y0 + int(h * m), x1 - int(w * m), y1 - int(h * m)))


def palet(pad, k=6):
    im = bijsnijden(Image.open(pad))
    im.thumbnail((260, 260), Image.LANCZOS)
    rgb = np.asarray(im.convert("RGB"))
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)
    # glimlichten (spiegeling van lampen) niet meetellen
    L = lab[:, 0]
    lab = lab[L <= np.percentile(L, 99.5)]
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 60, 0.5)
    _, lab_idx, centra = cv2.kmeans(lab, k, None, crit, 4, cv2.KMEANS_PP_CENTERS)
    aandeel = np.bincount(lab_idx.ravel(), minlength=k) / len(lab_idx)
    groepen = [[c, a] for c, a in zip(centra, aandeel)]
    # samenvoegen wat bijna dezelfde kleur is
    samen = True
    while samen and len(groepen) > 2:
        samen = False
        best = None
        for i in range(len(groepen)):
            for j in range(i + 1, len(groepen)):
                d = np.linalg.norm((groepen[i][0] - groepen[j][0]) * np.array([100 / 255, 1, 1]))
                if d < 7 and (best is None or d < best[0]):
                    best = (d, i, j)
        if best:
            _, i, j = best
            ci, ai = groepen[i]
            cj, aj = groepen[j]
            groepen[i] = [(ci * ai + cj * aj) / (ai + aj), ai + aj]
            groepen.pop(j)
            samen = True
    groepen = [g for g in groepen if g[1] >= 0.025]
    tot = sum(g[1] for g in groepen)
    uit = []
    for c, a in sorted(groepen, key=lambda g: -g[1]):
        r = cv2.cvtColor(np.uint8([[c]]), cv2.COLOR_LAB2RGB)[0, 0]
        uit.append(["#%02x%02x%02x" % tuple(int(v) for v in r), round(float(a / tot), 3)])
    return uit


def hex_palet(lijst):
    uit = []
    for s in lijst or []:
        delen = s.replace("%", "").split()
        if delen and delen[0].startswith("#"):
            uit.append([delen[0].lower(), float(delen[1]) / 100 if len(delen) > 1 else 0.25])
    tot = sum(a for _, a in uit) or 1
    return [[h, round(a / tot, 3)] for h, a in uit]


def main():
    args = sys.argv[1:]
    if "--info" in args:
        i = args.index("--info")
        mappen, infos = args[:i], args[i + 1 :]
    else:
        mappen, infos = args, []
    tekst = open(os.path.join(ROOT, "js/data.js"), encoding="utf8").read()
    stenen = json.loads(tekst[tekst.index("{") : tekst.rindex("}") + 1])["stenen"]
    info = {}
    for f in infos:
        for x in json.load(open(f, encoding="utf8")):
            info[x["id"]] = x
    uit, ontbreekt = {}, []
    for s in stenen:
        sid = s["id"]
        i = info.get(sid, {})
        r = {
            "p": i.get("patroon") or "korrel",
            "k": KORREL.get(i.get("korrel_grootte"), 0.5),
            "b": (i.get("beschrijving") or "").strip(),
            "z": i.get("zekerheid") or "middel",
            "f": "foto",
        }
        if r["p"] == "labradoriet":
            r["k"] = max(r["k"], 1.2)
        foto = next((os.path.join(m, sid + ".jpg") for m in mappen if os.path.exists(os.path.join(m, sid + ".jpg"))), None)
        if foto and "c" not in HAND.get(sid, {}):
            r["c"] = palet(foto)
        elif i.get("kleuren_hex"):
            r["c"] = hex_palet(i["kleuren_hex"])
            r["f"] = "schatting"
        r.update(HAND.get(sid, {}))
        if not r.get("c"):
            ontbreekt.append(sid)
            continue
        if not r["b"]:
            r["b"] = s["naam"]
        uit[sid] = {k: r[k] for k in ("p", "k", "c", "b", "z", "f")}
    with open(os.path.join(ROOT, "js/steenkleuren.js"), "w", encoding="utf8") as f:
        f.write("/* Kleuren per steensoort, gemeten op foto's van leveranciers (tools/steenkleuren.py).\n"
                " * Een indicatie: natuursteen verschilt per blok. f=\"schatting\": geen goede foto gevonden.\n"
                " * Aanpassen mag: p = patroon, k = korrelgrootte (cm), c = [kleur, aandeel]. */\n")
        f.write("self.STEENKLEUREN = {\n")
        f.write(",\n".join('  "%s": %s' % (k, json.dumps(v, ensure_ascii=False)) for k, v in uit.items()))
        f.write("\n};\n")
    print(len(uit), "stenen;", "geen kleur:", ontbreekt)


if __name__ == "__main__":
    main()
