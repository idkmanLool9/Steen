/* Maakt een plaatje van een steensoort (natuurgetrouw ogende korrel, golven, aders…) uit een paar
 * gemeten kleuren. Het plaatje is naadloos: het kan als tegel herhaald worden.
 *
 *   SteenTextuur.maak(kleur, px, cm)  → canvas van px × px dat cm × cm steen laat zien
 *   SteenTextuur.gemiddeld(kleur)     → "#rrggbb", gemiddelde kleur (voor tekeningen en bolletjes)
 *   SteenTextuur.staal(kleur, px)     → dataURL van een klein staaltje (in het geheugen bewaard)
 *
 * kleur = { p: patroon, k: korrelgrootte in cm, c: [["#rrggbb", aandeel], ...], s: zaadje (optioneel) }
 * patroon: "korrel" (graniet), "golf" (gestreept/gevlamd), "ader" (marmerachtig),
 *          "labradoriet" (donker met blauwe glans), "effen" (bijna egaal), "gelaagd" (zandsteen).
 * De kleuren komen van foto's van leveranciers; het blijft een indicatie.
 */
(function () {
  "use strict";

  function hexRgb(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbHex(c) {
    return "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  }
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

  // Kleine, vaste toevalsgenerator (zelfde steen → zelfde plaatje).
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  /* Naadloze ruis: rooster van per × per waarden, zacht geïnterpoleerd; x en y in roostereenheden. */
  function ruisVeld(r, per) {
    const v = new Float32Array(per * per);
    for (let i = 0; i < v.length; i++) v[i] = r();
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      let fx = x - xi, fy = y - yi;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      const x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per;
      const x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
      const a = v[y0 * per + x0], b = v[y0 * per + x1], c = v[y1 * per + x0], d = v[y1 * per + x1];
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    };
  }
  /* fbm: som van ruis op oplopende schaal, waarde ongeveer 0..1. u en v lopen van 0 tot 1 over de tegel. */
  function fbm(r, basis, octaven) {
    const lagen = [];
    for (let o = 0; o < octaven; o++) lagen.push(ruisVeld(r, basis << o));
    return (u, v) => {
      let som = 0, amp = 0.5, tot = 0;
      for (let o = 0; o < octaven; o++) {
        const per = basis << o;
        som += amp * lagen[o](u * per, v * per);
        tot += amp;
        amp *= 0.5;
      }
      return som / tot;
    };
  }

  /* Naadloze voronoi (kristallen): n × n cellen met elk een punt en een eigen toevalswaarde. */
  function voronoi(r, n) {
    const px = new Float32Array(n * n), py = new Float32Array(n * n), w = new Float32Array(n * n), w2 = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) { px[i] = r(); py[i] = r(); w[i] = r(); w2[i] = r(); }
    return (u, v, uit) => {
      const x = u * n, y = v * n;
      const cx = Math.floor(x), cy = Math.floor(y);
      let d1 = 9, d2 = 9, best = 0;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const gx = cx + i, gy = cy + j;
          const wx = ((gx % n) + n) % n, wy = ((gy % n) + n) % n;
          const k = wy * n + wx;
          const dx = gx + px[k] - x, dy = gy + py[k] - y;
          const d = dx * dx + dy * dy;
          if (d < d1) { d2 = d1; d1 = d; best = k; } else if (d < d2) { d2 = d; }
        }
      }
      uit.w = w[best];
      uit.w2 = w2[best];
      uit.rand = Math.sqrt(d2) - Math.sqrt(d1); // 0 op de grens tussen twee kristallen
      return uit;
    };
  }

  function normaal(kleur) {
    const c = (kleur && kleur.c && kleur.c.length ? kleur.c : [["#8a8580", 1]]).map(([h, a]) => ({ rgb: hexRgb(h), a: +a || 0 }));
    const tot = c.reduce((s, x) => s + x.a, 0) || 1;
    c.forEach((x) => (x.a /= tot));
    return c;
  }

  function kiesKleur(pal, t) {
    let acc = 0;
    for (const x of pal) {
      acc += x.a;
      if (t <= acc) return x.rgb;
    }
    return pal[pal.length - 1].rgb;
  }

  function maak(kleur, px, cm) {
    kleur = kleur || {};
    const pal = normaal(kleur);
    const patroon = kleur.p || "korrel";
    const r = rng(kleur.s || hash(JSON.stringify(kleur.c || "")));
    const pxPerCm = px / cm;
    const korrel = Math.max(0.08, +kleur.k || 0.5); // cm
    // aantal cellen per tegel, minstens 2 pixels per kristal
    const n = Math.max(4, Math.min(Math.round(cm / korrel), Math.floor(px / 2)));
    const vor = voronoi(r, n);
    const fijn = voronoi(r, Math.max(4, Math.min(n * 2, Math.floor(px / 1.5))));
    const warpX = fbm(r, Math.max(2, Math.round(n / 3)), 2), warpY = fbm(r, Math.max(2, Math.round(n / 3)), 2);
    const wolk = fbm(r, 3, 4);
    const golfA = fbm(r, 2, 5), golfB = fbm(r, 3, 4);
    // grillige kristalranden (vervorming op de schaal van een kristal)
    const warp2X = fbm(r, Math.max(4, Math.min(n, 128)), 2), warp2Y = fbm(r, Math.max(4, Math.min(n, 128)), 2);
    // donkere mineralen liggen in groepjes bij elkaar, lichte ook
    const klont = fbm(r, Math.max(2, Math.round(n / 5)), 3);
    // kleurverloop binnen een kristal
    const binnen = fbm(r, Math.max(8, Math.min(n * 3, 128)), 2);
    const out = new Uint8ClampedArray(px * px * 4);
    const tmp = {}, tmp2 = {};
    const opLum = pal.slice().sort((a, b) => lum(a.rgb) - lum(b.rgb));
    const donker = opLum[0].rgb, licht = opLum[opLum.length - 1].rgb;
    const hoofd = pal.slice().sort((a, b) => b.a - a.a)[0].rgb;
    // richting en onrust van de golven verschillen per steen (hele getallen: naadloos)
    const RICHTING = [[1, 3], [2, 3], [1, 2], [3, 2], [0, 3], [1, 4]];
    const [ga, gb] = RICHTING[Math.floor(r() * RICHTING.length)];
    const gw = 1.2 + r() * 1.4;
    // dwarsdoorsnede van de banden: onregelmatig, brede en smalle strepen door elkaar (naadloos per golf)
    const prof1 = ruisVeld(r, 7), prof2 = ruisVeld(r, 19);
    // voor golf/gelaagd: drempels zo kiezen dat de aandelen kloppen
    let drempels = null;
    if (patroon === "golf" || patroon === "gelaagd") {
      const monster = [];
      for (let i = 0; i < 4000; i++) {
        const u = r(), v = r();
        monster.push(golfWaarde(u, v));
      }
      monster.sort((a, b) => a - b);
      let acc = 0;
      drempels = opLum.map((x) => {
        acc += x.a;
        return monster[Math.min(monster.length - 1, Math.floor(acc * monster.length))];
      });
    }
    function golfWaarde(u, v) {
      if (patroon === "gelaagd") {
        return 0.5 + 0.5 * Math.sin(2 * Math.PI * (3 * v + 0.9 * golfA(u, v) + 0.3 * golfB(u, v)));
      }
      const wu = u + 0.25 * (golfB(u, v) - 0.5);
      const fase = gb * v + ga * wu + gw * golfA(u, v);
      return 0.6 * prof1(fase * 7, 3.5) + 0.4 * prof2(fase * 19, 9.5);
    }
    function band(t) {
      for (let i = 0; i < drempels.length; i++) {
        if (t <= drempels[i]) {
          // zachte overgang naar de volgende band
          const lo = i ? drempels[i - 1] : 0, breed = drempels[i] - lo || 1;
          const f = (t - lo) / breed;
          const a = opLum[i].rgb, b = opLum[Math.min(i + 1, opLum.length - 1)].rgb;
          const m = f > 0.85 ? (f - 0.85) / 0.15 * 0.5 : 0;
          return [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, a[2] + (b[2] - a[2]) * m];
        }
      }
      return licht;
    }
    // kristalkleur: toeval per kristal + klontering; drempels zo dat de aandelen blijven kloppen
    const KLONT = patroon === "labradoriet" ? 0.25 : 0.4;
    let kDrempels = null;
    if (patroon === "korrel" || patroon === "ader" || patroon === "labradoriet" || patroon === "golf") {
      const monster = [];
      for (let i = 0; i < 4000; i++) monster.push(r() * (1 - KLONT) + klont(r(), r()) * KLONT);
      monster.sort((a, b) => a - b);
      let acc = 0;
      kDrempels = opLum.map((x) => {
        acc += x.a;
        return monster[Math.min(monster.length - 1, Math.floor(acc * monster.length))];
      });
    }
    function kristalKleur(cel, u, v) {
      const t = cel.w * (1 - KLONT) + klont(u, v) * KLONT;
      let i = 0;
      while (i < kDrempels.length - 1 && t > kDrempels[i]) i++;
      const c = opLum[i].rgb;
      // geen twee kristallen precies gelijk: helderheid en verzadiging wijken iets af
      const w3 = (cel.w * 7.31 + cel.w2 * 3.77) % 1;
      const grijs = lum(c);
      const sat = 1 + (w3 - 0.5) * 0.55;
      const hel = 1 + (cel.w2 - 0.5) * 0.16;
      return [(grijs + (c[0] - grijs) * sat) * hel, (grijs + (c[1] - grijs) * sat) * hel, (grijs + (c[2] - grijs) * sat) * hel];
    }
    // aders: richting met hele getallen, zodat de tegel naadloos blijft
    const ak = 1 + Math.floor(r() * 2), al = 1 + Math.floor(r() * 2);

    for (let y = 0; y < px; y++) {
      const v = y / px;
      for (let x = 0; x < px; x++) {
        const u = x / px;
        let c;
        const cloud = (wolk(u, v) - 0.5) * 0.12; // grote vlekken, ±6 % helderheid
        if (patroon === "effen") {
          const f = fijn(u, v, tmp2);
          c = hoofd.slice();
          const j = (f.w - 0.5) * 0.07;
          c = c.map((q) => q * (1 + j + cloud * 0.6));
          if (pal.length > 1 && f.w2 < 0.06) c = kiesKleur(pal.slice(1), f.w * (1 - pal[0].a) / (1 - pal[0].a || 1)).slice();
        } else if (patroon === "golf" || patroon === "gelaagd") {
          const t = golfWaarde(u, v);
          c = band(t);
          if (patroon === "golf") {
            // gevlamde steen is ook korrelig: kristallen door de banden heen
            const du = (warp2X(u, v) - 0.5) * 0.9 / n, dv = (warp2Y(u, v) - 0.5) * 0.9 / n;
            const f = fijn(u + du, v + dv, tmp2);
            const k = kristalKleur(f, u, v);
            c = [c[0] + (k[0] - c[0]) * 0.45, c[1] + (k[1] - c[1]) * 0.45, c[2] + (k[2] - c[2]) * 0.45];
            c = c.map((q) => q * (1 + (binnen(u, v) - 0.5) * 0.1 + cloud * 0.5));
          } else {
            const f = fijn(u, v, tmp2);
            const k = kiesKleur(pal, f.w);
            c = [c[0] + (k[0] - c[0]) * 0.12, c[1] + (k[1] - c[1]) * 0.12, c[2] + (k[2] - c[2]) * 0.12];
            c = c.map((q) => q * (1 + (f.w2 - 0.5) * 0.08 + cloud * 0.5));
          }
        } else {
          // korrel, ader en labradoriet: kristallen met een beetje vervorming
          const du = (warpX(u, v) - 0.5) * 1.2 / n + (warp2X(u, v) - 0.5) * 0.8 / n;
          const dv = (warpY(u, v) - 0.5) * 1.2 / n + (warp2Y(u, v) - 0.5) * 0.8 / n;
          let cel = vor(u + du, v + dv, tmp);
          // niet alle kristallen even groot: een deel van de grote cellen bestaat uit kleine korrels
          if (cel.w2 < 0.35) cel = fijn(u + du * 0.7, v + dv * 0.7, tmp2);
          c = kristalKleur(cel, u, v);
          // binnen een kristal is de kleur ook niet egaal
          c = c.map((q) => q * (1 + (binnen(u, v) - 0.5) * 0.14 + cloud));
          // kristalranden heel licht donkerder
          if (cel.rand < 0.03) c = c.map((q) => q * (0.96 + cel.rand * 1.3));
          if (patroon === "labradoriet" && cel.w2 > 0.84) {
            // zilverblauwe glans in een klein deel van de kristallen
            const g = Math.min(1, Math.max(0, golfB(u * 3 % 1, v * 3 % 1) - 0.35) * 1.8) * (cel.w2 - 0.84) / 0.16;
            c = [c[0] + (150 - c[0]) * g, c[1] + (172 - c[1]) * g, c[2] + (196 - c[2]) * g];
          }
          if (patroon === "ader") {
            const s = Math.sin(2 * Math.PI * (ak * u + al * v) + 7 * golfA(u, v));
            const a = Math.pow(Math.abs(s), 60) * 0.6 + Math.pow(Math.abs(Math.sin(2 * Math.PI * (u * 2 - v) + 9 * golfB(u, v))), 120) * 0.35;
            const ad = lum(hoofd) > 128 ? donker : licht;
            c = [c[0] + (ad[0] - c[0]) * a, c[1] + (ad[1] - c[1]) * a, c[2] + (ad[2] - c[2]) * a];
          }
        }
        const i = (y * px + x) * 4;
        out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
      }
    }
    const cv = document.createElement("canvas");
    cv.width = cv.height = px;
    cv.getContext("2d").putImageData(new ImageData(out, px, px), 0, 0);
    return cv;
  }

  function gemiddeld(kleur) {
    const pal = normaal(kleur);
    const s = [0, 0, 0];
    pal.forEach((x) => { s[0] += x.rgb[0] * x.a; s[1] += x.rgb[1] * x.a; s[2] += x.rgb[2] * x.a; });
    return rgbHex(s);
  }

  const staalCache = new Map();
  function staal(kleur, px = 120) {
    const key = JSON.stringify(kleur) + px;
    if (!staalCache.has(key)) staalCache.set(key, maak(kleur, px, 12).toDataURL("image/jpeg", 0.85));
    return staalCache.get(key);
  }

  self.SteenTextuur = { maak, gemiddeld, staal, helderheid: (kleur) => lum(hexRgb(gemiddeld(kleur))) / 255 };
})();
