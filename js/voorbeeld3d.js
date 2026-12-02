/* 3D-voorbeeld van het hele graf in de gekozen steen, met de tekst op de letterplaat.
 * Wordt pas geladen als het overzicht open gaat (import() vanuit app.js).
 *
 *   const v = maakVoorbeeld();      v.el in de pagina zetten
 *   v.zet(spec)                     opnieuw opbouwen (zie app.js: spec3d())
 *   v.kijk("schuin"|"voor"|"boven") camerastand
 *   v.foto()                        JPEG (dataURL) van wat nu in beeld is, voor het afdrukvel
 *
 * Eenheden: centimeters. x = breedte (rechts is rechts voor wie aan het voeteneind staat),
 * y = omhoog, z = lengte van het graf: 0 bij het hoofdeinde, +z naar het voeteneind.
 *
 * Echt gepolijst graniet: de kristallen zitten onder een spiegelglad oppervlak. Daarom een
 * "clearcoat" (scherpe spiegeling, ± 4 % zoals glas) over een matte, gekleurde onderlaag.
 * Randen zijn licht afgeschuind, letters zijn ingehakt (V-groef) en verguld/verzilverd
 * (metaal) of geverfd, gezandstraalde delen zijn mat en lichter.
 * Spiegelingen komen uit een echte fotostudio (vendor/studio.hdr, Poly Haven, CC0).
 */
import {
  Box3, CanvasTexture, DirectionalLight, EquirectangularReflectionMapping, ExtrudeGeometry, Group, HDRLoader,
  LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping,
  OrbitControls, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, RoomEnvironment, Scene,
  ShadowMaterial, Shape, ShapeGeometry, Path, SRGBColorSpace, Sphere, Vector3, WebGLRenderer,
} from "../vendor/three.min.js";

const TEGEL = 40; // een steentextuur beslaat 40 × 40 cm
const RAND = 0.35; // afgeschuinde rand in cm
const OMGEVING = new URL("../vendor/studio.hdr", import.meta.url).href;
const GLANS = 0.05; // ruwheid van de gepolijste laag (0 = spiegel)

const GRIND = { p: "korrel", k: 0.9, c: [["#c9c4ba", 0.34], ["#aaa499", 0.3], ["#ddd9d1", 0.2], ["#8b857a", 0.16]] };

export const LETTERKLEUREN = {
  goud: { kleur: "#e2b75a", metaal: true, ruw: 0.3 },
  zilver: { kleur: "#d9dbde", metaal: true, ruw: 0.3 },
  brons: { kleur: "#b4804a", metaal: true, ruw: 0.4 },
  wit: { kleur: "#eeece6", ruw: 0.6 },
  zwart: { kleur: "#141312", ruw: 0.55 },
  zand: null, // gezandstraald: geen verf, wel een matte, lichtere letter
};
export const LETTERTYPES = {
  klassiek: 'Baskerville, "Times New Roman", Georgia, "Liberation Serif", serif',
  modern: '"Avenir Next", Avenir, "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif',
  sierlijk: '"Snell Roundhand", "Apple Chancery", "URW Chancery L", "Z003", cursive',
};

const plaatjes = new Map();
function laadPlaatje(src) {
  if (!plaatjes.has(src)) {
    plaatjes.set(src, new Promise((ok, fout) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = fout;
      im.src = src;
    }));
  }
  return plaatjes.get(src);
}

function doek(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function maakVoorbeeld() {
  const el = document.createElement("div");
  el.className = "v3d-doek";
  const texCache = new Map(), matCache = new Map(), detailCache = new Map();
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  // "Neutral" laat de kleuren van de steen zoveel mogelijk zoals ze zijn
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  el.appendChild(renderer.domElement);
  const aniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new Scene();
  scene.background = achtergrond();
  // licht en spiegelingen: eerst een eenvoudige studio, daarna de echte (foto) zodra die geladen is
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  // de studio zo gedraaid dat de lichte wand achter de kijker zit: zachte spiegeling op de steen
  scene.environmentRotation.y = Math.PI;
  new HDRLoader().load(OMGEVING, (t) => {
    t.mapping = EquirectangularReflectionMapping;
    const oud = scene.environment;
    scene.environment = pmrem.fromEquirectangular(t).texture;
    scene.environmentIntensity = 1;
    oud.dispose();
    t.dispose();
    teken();
  }, undefined, () => { /* zonder internet en niet in de cache: de eenvoudige studio blijft */ });

  // één lamp voor de schaduw (van linksvoor, schuin boven)
  const zon = new DirectionalLight("#ffffff", 1.1);
  zon.castShadow = true;
  zon.shadow.mapSize.set(2048, 2048);
  zon.shadow.bias = -0.0003;
  zon.shadow.normalBias = 0.5;
  zon.shadow.radius = 5;
  zon.shadow.camera.near = 10;
  zon.shadow.camera.far = 2000;
  scene.add(zon, zon.target);

  const camera = new PerspectiveCamera(34, 1, 5, 6000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 60;
  controls.maxDistance = 1200;

  // vloer: onzichtbaar, alleen de schaduw is te zien (zoals in een fotostudio met een egale achtergrond)
  const vloer = new Mesh(new PlaneGeometry(6000, 6000), new ShadowMaterial({ opacity: 0.2 }));
  vloer.rotation.x = -Math.PI / 2;
  vloer.receiveShadow = true;
  scene.add(vloer);

  let graf = new Group();
  scene.add(graf);
  let maat = { breed: 100, lang: 200, hoog: 100, plaatMidden: new Vector3(0, 60, 10), plaatB: 80, plaatH: 70, doos: new Box3() };
  let eerste = true;
  let bouwNr = 0;

  /* ---------- tekenen op verzoek ---------- */
  let gepland = false;
  function teken() {
    if (gepland) return;
    gepland = true;
    requestAnimationFrame(() => {
      gepland = false;
      const bezig = controls.update();
      renderer.render(scene, camera);
      if (bezig) teken();
    });
  }
  controls.addEventListener("change", teken);

  function maatVanDoek() {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    teken();
  }
  new ResizeObserver(maatVanDoek).observe(el);

  /* ---------- camera ---------- */
  function afstandVoor(b, h) {
    const vfov = (camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (camera.aspect || 1.4));
    return Math.max(h / 2 / Math.tan(vfov / 2), b / 2 / Math.tan(hfov / 2));
  }
  function kijk(stand) {
    zetCamera(stand);
    controls.update();
    teken();
  }
  function zetCamera(stand) {
    const { breed, lang, plaatMidden, plaatB, plaatH } = maat;
    if (stand === "voor") {
      const d = afstandVoor(plaatB * 1.25, plaatH * 1.35);
      controls.target.copy(plaatMidden);
      camera.position.set(plaatMidden.x, plaatMidden.y + d * 0.06, plaatMidden.z + d);
    } else if (stand === "boven") {
      const d = afstandVoor(breed * 1.3, lang * 1.4);
      controls.target.set(0, 0, lang / 2);
      camera.position.set(0, d, lang / 2 + d * 0.02);
    } else {
      // schuin van voren: het hele monument (bol eromheen) moet in beeld passen
      const bol = maat.doos.getBoundingSphere(new Sphere());
      const vfov = (camera.fov * Math.PI) / 180;
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (camera.aspect || 1.4));
      const d = (bol.radius / Math.sin(Math.min(vfov, hfov) / 2)) * 0.88;
      controls.target.copy(bol.center).setY(bol.center.y * 0.75);
      const dir = new Vector3(0.62, 0.5, 0.95).normalize();
      camera.position.copy(controls.target).addScaledVector(dir, d);
    }
  }

  /* ---------- opbouw ---------- */
  async function zet(spec) {
    const nr = ++bouwNr;
    let front = null;
    if (spec.plaat) {
      try {
        const im = await laadPlaatje(spec.plaat.img);
        if (nr !== bouwNr) return;
        front = voorkant(spec, im);
      } catch (e) {
        front = null;
      }
    }
    if (nr !== bouwNr) return;
    const nieuw = bouw(spec, front);
    scene.remove(graf);
    weg(graf);
    graf = nieuw;
    scene.add(graf);
    // lamp en schaduw meeschalen met het graf
    const r = Math.max(maat.breed, maat.lang, maat.hoog) * 0.75 + 60;
    const sc = zon.shadow.camera;
    sc.left = sc.bottom = -r;
    sc.right = sc.top = r;
    sc.updateProjectionMatrix();
    zon.target.position.set(0, 0, maat.lang * 0.45);
    zon.position.set(-r * 0.8, r * 1.7, maat.lang * 0.45 + r * 1.2);
    if (eerste) {
      eerste = false;
      kijk("schuin");
    }
    teken();
  }

  function bouw(spec, front) {
    const g = new Group();
    const m = spec.maten;
    const lpMat = steenMateriaal(spec.steenPlaat);
    const obMat = steenMateriaal(spec.steenOnder || spec.steenPlaat);
    const sokkelMat = spec.onderbouw ? obMat : lpMat;

    // onderbouw (bovenaanzicht → banden en dekplaten)
    let lang = m.L, breed = m.B;
    if (spec.onderbouw) {
      const ob = spec.onderbouw;
      const fx = (u) => ((u - 500) / 1000) * m.B;
      const fz = (v) => (v / ob.lengte) * m.L;
      const vormen = ob.vormen.map((vm) => vormNaarShape(vm, (p) => [fx(p[0]), -fz(p[1])]));
      if (vormen.length) {
        const geo = extrudeer(vormen, m.obH);
        geo.rotateX(-Math.PI / 2);
        g.add(stuk(geo, obMat));
      }
      // grind in de open vlakken (de gaten in de tekening), iets lager dan de bovenkant van de steen
      const gaten = [];
      ob.vormen.forEach((vm) => vm.gaten.forEach((gat) => gaten.push(vormNaarShape({ rand: gat, gaten: [] }, (p) => [fx(p[0]), -fz(p[1])]))));
      if (gaten.length) {
        const gg = new ShapeGeometry(gaten, 1);
        gg.rotateX(-Math.PI / 2);
        const grind = new Mesh(gg, grindMateriaal());
        grind.position.y = Math.max(0.5, m.obH - 3);
        grind.receiveShadow = true;
        g.add(grind);
      }
    }

    // sokkel
    const sokkel = doos(m.sokkelB, m.sokkelH, m.sokkelD, sokkelMat);
    sokkel.position.set(0, 0, m.sokkelD / 2);
    g.add(sokkel);

    // letterplaat: voorkant met tekening en letters, de rest gewoon steen
    let hoog = m.sokkelH;
    if (spec.plaat) {
      const p = spec.plaat;
      const vormen = p.vormen.map((vm) => vormNaarShape(vm, (q) => [q[0] * p.kx, q[1] * p.ky]));
      const geo = extrudeer(vormen, m.dikte);
      let mat = lpMat;
      if (front) {
        voorEnAchter(geo);
        mat = [voorMateriaal(front), lpMat];
      }
      const mesh = stuk(geo, mat);
      mesh.position.set(0, m.sokkelH, m.sokkelD / 2 - m.dikte / 2);
      g.add(mesh);
      hoog = m.sokkelH + m.plaatH;
      maat.plaatMidden = new Vector3(0, m.sokkelH + m.plaatH / 2, m.sokkelD / 2);
      maat.plaatB = m.plaatB;
      maat.plaatH = m.plaatH;
    } else {
      maat.plaatMidden = new Vector3(0, m.sokkelH + 30, m.sokkelD / 2);
      maat.plaatB = m.sokkelB;
      maat.plaatH = 60;
    }
    if (!spec.onderbouw) lang = Math.max(m.sokkelD, 60);
    maat.breed = Math.max(breed, m.sokkelB);
    maat.lang = lang;
    maat.hoog = Math.max(hoog, m.obH || 0);
    maat.doos = new Box3().setFromObject(g);
    g.add(contactSchaduw(maat.doos));
    return g;
  }

  /* Zachte donkere vlek direct onder het monument: zo staat het echt op de grond. */
  function contactSchaduw(box) {
    const marge = 30;
    const bx = box.max.x - box.min.x + 2 * marge, bz = box.max.z - box.min.z + 2 * marge;
    const s = Math.min(3, 512 / Math.max(bx, bz)); // pixels per cm
    const cw = Math.ceil(bx * s), ch = Math.ceil(bz * s);
    const cv = doek(cw, ch);
    const ctx = cv.getContext("2d");
    const vlak = (blur, alfa) => {
      ctx.save();
      ctx.globalAlpha = alfa;
      ctx.shadowColor = "#000";
      ctx.shadowBlur = blur * s;
      ctx.shadowOffsetX = 10000;
      ctx.fillRect(marge * s - 10000, marge * s, (bx - 2 * marge) * s, (bz - 2 * marge) * s);
      ctx.restore();
    };
    vlak(14, 0.55);
    vlak(3, 0.6);
    const tex = new CanvasTexture(cv);
    const mesh = new Mesh(new PlaneGeometry(bx, bz), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((box.min.x + box.max.x) / 2, 0.05, (box.min.z + box.max.z) / 2);
    mesh.renderOrder = -1;
    return mesh;
  }

  /* De voorkant van de letterplaat als drie plaatjes:
   *  kleur  — steen, gezandstraalde delen uit de tekening, letters
   *  eig    — R = gepolijst (1) of niet (0), G = ruwheid, B = metaal (verguld/verzilverd)
   *  nrm    — normal map: ingehakte letters en lijnen (V-groef) */
  function voorkant(spec, im) {
    const p = spec.plaat;
    let minX = Infinity, maxX = -Infinity, maxY = 0;
    p.vormen.forEach((vm) => vm.rand.forEach(([u, v]) => {
      minX = Math.min(minX, u * p.kx);
      maxX = Math.max(maxX, u * p.kx);
      maxY = Math.max(maxY, v * p.ky);
    }));
    const w = maxX - minX, h = maxY;
    const pc = Math.min(2048 / w, 2048 / h); // pixels per cm
    const cw = Math.max(2, Math.round(w * pc)), ch = Math.max(2, Math.round(h * pc));
    const n = cw * ch;

    // steen
    const cv = doek(cw, ch);
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    const steen = SteenTextuur.maak(spec.steenPlaat, 512, TEGEL);
    const pat = ctx.createPattern(steen, "repeat");
    if (pat.setTransform) pat.setTransform(new DOMMatrix().scale((pc * TEGEL) / 512));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, cw, ch);
    const kleur = ctx.getImageData(0, 0, cw, ch);

    // maskers: lijnen en vlakken uit de tekening, en de letters
    const mc = doek(cw, ch);
    const mctx = mc.getContext("2d", { willReadFrequently: true });
    const ax = p.schaal * p.kx * pc, ay = p.schaal * p.ky * pc;
    const bx = (-p.midden * p.schaal * p.kx - minX) * pc;
    const by = (maxY - p.basis * p.schaal * p.ky) * pc;
    mctx.drawImage(detailMasker(im), bx, by, im.naturalWidth * ax, im.naturalHeight * ay);
    const D = alfa(mctx, cw, ch);
    let L = null;
    if (p.tekstvak && spec.tekst && spec.tekst.regels.some((r) => r.trim())) {
      const [tx, ty, tw, th] = p.tekstvak;
      mctx.clearRect(0, 0, cw, ch);
      if (tekstMasker(mctx, spec, { x: (tx * p.kx - minX) * pc, y: (maxY - ty * p.ky) * pc, w: tw * p.kx * pc, h: th * p.ky * pc, pc })) {
        L = alfa(mctx, cw, ch);
      }
    }

    // samenvoegen
    const donker = SteenTextuur.helderheid(spec.steenPlaat) < 0.4;
    const lt = spec.tekst ? LETTERKLEUREN[spec.tekst.kleur] : null;
    const lk = lt ? rgb(lt.kleur) : null;
    // gezandstraald/gefrijnd: op donkere steen lichtgrijs, op lichte steen iets donkerder
    const dDoel = donker ? [222, 220, 216] : [70, 67, 63], dMix = donker ? 0.45 : 0.22;
    const zDoel = donker ? [226, 224, 220] : [96, 92, 88], zMix = donker ? 0.5 : 0.28;
    const k = kleur.data;
    const eig = new ImageData(cw, ch), e = eig.data;
    for (let i = 0, o = 0; i < n; i++, o += 4) {
      let r = k[o], gg = k[o + 1], b = k[o + 2];
      const d = D[i], l = L ? L[i] : 0;
      let cc = 1, ruw = 0.5, met = 0;
      if (d > 0) {
        const f = d * dMix;
        r += (dDoel[0] - r) * f;
        gg += (dDoel[1] - gg) * f;
        b += (dDoel[2] - b) * f;
        cc -= d;
        ruw += (0.85 - ruw) * d;
      }
      if (l > 0) {
        if (lk) {
          r += (lk[0] - r) * l;
          gg += (lk[1] - gg) * l;
          b += (lk[2] - b) * l;
          ruw += (lt.ruw - ruw) * l;
          if (lt.metaal) met = l;
        } else {
          const f = l * zMix;
          r += (zDoel[0] - r) * f;
          gg += (zDoel[1] - gg) * f;
          b += (zDoel[2] - b) * f;
          ruw += (0.88 - ruw) * l;
        }
        cc *= 1 - l;
      }
      k[o] = r;
      k[o + 1] = gg;
      k[o + 2] = b;
      e[o] = Math.max(0, cc) * 255;
      e[o + 1] = ruw * 255;
      e[o + 2] = met * 255;
      e[o + 3] = 255;
    }

    // reliëf: letters en lijnen liggen dieper (V-groef)
    const H = new Float32Array(n);
    const rL = Math.max(1, Math.round(0.16 * pc)), rD = Math.max(1, Math.round(0.12 * pc));
    const vD = vervaag(D, cw, ch, rD);
    for (let i = 0; i < n; i++) H[i] = -0.6 * vD[i];
    if (L) {
      const vL = vervaag(L, cw, ch, rL);
      for (let i = 0; i < n; i++) H[i] -= vL[i];
    }
    const nrm = new ImageData(cw, ch), nd = nrm.data;
    const sterk = 2.2 * rL;
    for (let y = 0, i = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++, i++) {
        const dx = (H[x < cw - 1 ? i + 1 : i] - H[x > 0 ? i - 1 : i]) * 0.5;
        const dy = (H[y < ch - 1 ? i + cw : i] - H[y > 0 ? i - cw : i]) * 0.5;
        // canvas: y omlaag, textuur: v omhoog
        let nx = -dx * sterk, ny = dy * sterk;
        const len = Math.sqrt(nx * nx + ny * ny + 1);
        nx /= len;
        ny /= len;
        const o = i * 4;
        nd[o] = (nx * 0.5 + 0.5) * 255;
        nd[o + 1] = (ny * 0.5 + 0.5) * 255;
        nd[o + 2] = (0.5 / len + 0.5) * 255;
        nd[o + 3] = 255;
        // licht en schaduw in de groef (licht van linksboven), zoals je een ingehakte letter ziet
        const diep = Math.max(D[i], L ? L[i] : 0);
        if (diep > 0) {
          const f = Math.min(1.6, Math.max(0.45, 1 + 1.3 * (nx * -0.55 + ny * 0.83))) - 1;
          const m = 1 + f * diep;
          k[o] *= m;
          k[o + 1] *= m;
          k[o + 2] *= m;
        }
      }
    }
    ctx.putImageData(kleur, 0, 0);

    const maps = {};
    for (const [naam, beeld] of [["kleur", cv], ["eig", eig], ["nrm", nrm]]) {
      let bron = beeld;
      if (beeld instanceof ImageData) {
        bron = doek(cw, ch);
        bron.getContext("2d").putImageData(beeld, 0, 0);
      }
      const t = new CanvasTexture(bron);
      if (naam === "kleur") t.colorSpace = SRGBColorSpace;
      t.anisotropy = aniso;
      t.minFilter = LinearMipmapLinearFilter;
      // uv's van de voorkant zijn in cm (x, y): omrekenen naar het plaatje
      t.repeat.set(1 / w, 1 / h);
      t.offset.set(-minX / w, 0);
      maps[naam] = t;
    }
    return maps;
  }

  /* Tekening omzetten in een masker met alleen de lijnen en vlakken (alfa = sterkte). */
  function detailMasker(im) {
    const key = im.src;
    if (detailCache.has(key)) return detailCache.get(key);
    const w = im.naturalWidth, h = im.naturalHeight;
    const cv = doek(w, h);
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(im, 0, 0);
    const d = ctx.getImageData(0, 0, w, h);
    const a = d.data;
    // referentie: de gewone grijze vulling van de tekening
    const hist = new Uint32Array(256);
    for (let i = 0; i < a.length; i += 4) {
      const l = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) | 0;
      if (l > 165 && l < 236) hist[l]++;
    }
    let tot = 0, ref = 198;
    const helft = hist.reduce((s, x) => s + x, 0) / 2;
    for (let l = 0; l < 256; l++) {
      tot += hist[l];
      if (tot >= helft) { ref = l; break; }
    }
    for (let i = 0; i < a.length; i += 4) {
      const l = a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11;
      // ruis in de vulling negeren; alleen duidelijk donkerdere lijnen en vlakken tonen
      const f = l >= 236 ? 0 : Math.max(0, Math.min(1, (ref - 8 - l) / (ref - 60)));
      a[i] = a[i + 1] = a[i + 2] = 255;
      a[i + 3] = Math.round(255 * Math.pow(f, 0.8));
    }
    ctx.putImageData(d, 0, 0);
    detailCache.set(key, cv);
    return cv;
  }

  /* Letters wit op een leeg doek tekenen (het masker). Geeft false als er niets te tekenen is. */
  function tekstMasker(ctx, spec, vak) {
    const t = spec.tekst;
    const regels = t.regels.map((r) => r.trimEnd());
    while (regels.length && !regels[regels.length - 1].trim()) regels.pop();
    while (regels.length && !regels[0].trim()) regels.shift();
    if (!regels.length) return false;
    const font = LETTERTYPES[t.type] || LETTERTYPES.klassiek;
    const lh = t.type === "sierlijk" ? 1.35 : 1.28;
    // grootte: alles moet in het vak passen, en letters niet hoger dan ± 7 cm
    let size = Math.min(vak.h / (regels.length * lh), 7 * vak.pc);
    ctx.font = `${size}px ${font}`;
    const breedste = Math.max(...regels.map((r) => ctx.measureText(r).width), 1);
    if (breedste > vak.w) size *= vak.w / breedste;
    size = Math.max(size, 6);
    ctx.font = `${size}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    const blok = regels.length * size * lh;
    const y0 = vak.y + (vak.h - blok) / 2 + (size * lh) / 2;
    regels.forEach((r, i) => ctx.fillText(r, vak.x + vak.w / 2, y0 + i * size * lh));
    return true;
  }

  /* ---------- materialen en vormen ---------- */
  function steenTextuur(kleur, px = 512) {
    const key = JSON.stringify(kleur) + px;
    if (!texCache.has(key)) {
      const t = new CanvasTexture(SteenTextuur.maak(kleur, px, TEGEL));
      t.wrapS = t.wrapT = RepeatWrapping;
      t.repeat.set(1 / TEGEL, 1 / TEGEL);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = aniso;
      texCache.set(key, t);
    }
    return texCache.get(key);
  }
  // gepolijst: matte gekleurde onderlaag + spiegelgladde toplaag
  function steenMateriaal(kleur) {
    const key = JSON.stringify(kleur);
    if (!matCache.has(key)) {
      matCache.set(key, new MeshPhysicalMaterial({
        map: steenTextuur(kleur), roughness: 0.5, metalness: 0, specularIntensity: 0.3,
        clearcoat: 1, clearcoatRoughness: GLANS,
      }));
    }
    return matCache.get(key);
  }
  function grindMateriaal() {
    if (!matCache.has("grind")) {
      matCache.set("grind", new MeshStandardMaterial({ map: steenTextuur(GRIND), roughness: 0.95, metalness: 0 }));
    }
    return matCache.get("grind");
  }
  function voorMateriaal(f) {
    return new MeshPhysicalMaterial({
      map: f.kleur, roughnessMap: f.eig, metalnessMap: f.eig, clearcoatMap: f.eig, normalMap: f.nrm,
      roughness: 1, metalness: 1, specularIntensity: 0.3, clearcoat: 1, clearcoatRoughness: GLANS,
    });
  }

  function doos(b, h, d, mat) {
    // balk als extrusie van een rechthoek: dan zijn de uv's in cm, net als bij de rest
    const s = new Shape();
    s.moveTo(-b / 2, 0);
    s.lineTo(b / 2, 0);
    s.lineTo(b / 2, -d);
    s.lineTo(-b / 2, -d);
    s.closePath();
    const geo = extrudeer(s, h);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -d / 2);
    return stuk(geo, mat);
  }

  function stuk(geo, mat) {
    const mesh = new Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  function weg(obj) {
    const gedeeld = new Set(matCache.values());
    obj.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach((m) => {
        if (gedeeld.has(m)) return;
        ["map", "roughnessMap", "normalMap"].forEach((k) => m[k] && m[k].dispose());
        m.dispose();
      });
    });
  }

  /* Foto (JPEG) voor het afdrukvel: van wat nu in beeld is, of met stand vanuit een vaste stand.
   * b × h: maat van de foto in pixels (de verhouding bepaalt de uitsnede). De camera blijft waar hij was. */
  function foto(stand, b, h) {
    const terug = { pos: camera.position.clone(), doel: controls.target.clone() };
    if (b && h) {
      renderer.setPixelRatio(1);
      renderer.setSize(b, h, false);
      camera.aspect = b / h;
      camera.updateProjectionMatrix();
    }
    if (stand) zetCamera(stand);
    controls.update();
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL("image/jpeg", 0.9);
    camera.position.copy(terug.pos);
    controls.target.copy(terug.doel);
    if (b && h) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      maatVanDoek();
    }
    controls.update();
    renderer.render(scene, camera);
    return url;
  }

  return { el, zet, kijk, foto, teken, scene, renderer };
}

/* Extrusie met licht afgeschuinde randen; de buitenmaat blijft gelijk. Voorkant op z = diepte. */
function extrudeer(vormen, diepte) {
  const r = Math.min(RAND, diepte / 4);
  const geo = new ExtrudeGeometry(vormen, {
    depth: Math.max(0.01, diepte - 2 * r), curveSegments: 1,
    bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelOffset: -r, bevelSegments: 2,
  });
  geo.translate(0, 0, r);
  return geo;
}

/* De deksels van een extrusie zitten samen in groep 0 (eerst achter, dan voor).
 * Splitsen: voorkant materiaal 0, achterkant en zijkanten materiaal 1. */
function voorEnAchter(geo) {
  const groepen = [];
  geo.groups.forEach((g) => {
    if (g.materialIndex === 0) {
      const half = g.count / 2;
      groepen.push({ start: g.start, count: half, materialIndex: 1 }, { start: g.start + half, count: half, materialIndex: 0 });
    } else groepen.push({ start: g.start, count: g.count, materialIndex: 1 });
  });
  geo.groups = groepen;
}

function vormNaarShape(vm, f) {
  const s = new Shape(vm.rand.map((p) => {
    const [x, y] = f(p);
    return { x, y };
  }));
  vm.gaten.forEach((gat) => {
    s.holes.push(new Path(gat.map((p) => {
      const [x, y] = f(p);
      return { x, y };
    })));
  });
  return s;
}

/* Egale lichtgrijze studio-achtergrond, iets lichter in het midden (zoals de foto's in de folder). */
function achtergrond() {
  const c = doek(512, 512);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(256, 210, 20, 256, 230, 420);
  g.addColorStop(0, "#f3f2ef");
  g.addColorStop(1, "#cfcdc8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function alfa(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255;
  return out;
}

/* Twee keer een kastvervaging (horizontaal + verticaal): bijna een gaussische vervaging. */
function vervaag(src, w, h, r) {
  let a = src;
  const tmp = new Float32Array(w * h);
  for (let keer = 0; keer < 2; keer++) {
    const uit = new Float32Array(w * h);
    const k = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) {
      const rij = y * w;
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[rij + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[rij + x] = s * k;
        s += a[rij + Math.min(w - 1, x + r + 1)] - a[rij + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        uit[y * w + x] = s * k;
        s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    a = uit;
  }
  return a;
}

function rgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
