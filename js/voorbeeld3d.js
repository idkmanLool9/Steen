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
 */
import {
  BufferAttribute, CanvasTexture, Color, DirectionalLight, ExtrudeGeometry, Fog, Group,
  HemisphereLight, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, NeutralToneMapping, OrbitControls, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, RoomEnvironment, Scene, Shape, ShapeGeometry,
  Path, SRGBColorSpace, Vector3, WebGLRenderer, Box3, Sphere,
} from "../vendor/three.min.js";

const TEGEL = 40; // een steentextuur beslaat 40 × 40 cm

const GRAS = { p: "korrel", k: 0.7, c: [["#6f8752", 0.38], ["#5f7646", 0.3], ["#83995f", 0.2], ["#4f6439", 0.12]] };
const GRIND = { p: "korrel", k: 0.9, c: [["#c9c4ba", 0.34], ["#aaa499", 0.3], ["#ddd9d1", 0.2], ["#8b857a", 0.16]] };

export const LETTERKLEUREN = {
  goud: { kleur: "#c39a3a", rand: "#7d5d18" },
  zilver: { kleur: "#c9ccd0", rand: "#7d8186" },
  wit: { kleur: "#f3f1ea", rand: "#b9b6ad" },
  zwart: { kleur: "#1c1b1a", rand: "#000000" },
  brons: { kleur: "#9b6b3c", rand: "#5d3d1e" },
  zand: null, // gezandstraald: lichter of donkerder dan de steen zelf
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

export function maakVoorbeeld() {
  const el = document.createElement("div");
  el.className = "v3d-doek";
  const texCache = new Map(), matCache = new Map(), detailCache = new Map();
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  // "Neutral" laat de kleuren van de steen zoveel mogelijk zoals ze zijn
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  el.appendChild(renderer.domElement);

  const scene = new Scene();
  const lucht = new Color("#e8ebe6");
  scene.background = lucht;
  scene.fog = new Fog(lucht, 700, 1600);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  scene.add(new HemisphereLight("#ffffff", "#6b7a58", 0.35));
  const zon = new DirectionalLight("#fff6ea", 1.7);
  zon.castShadow = true;
  zon.shadow.mapSize.set(2048, 2048);
  zon.shadow.bias = -0.0004;
  zon.shadow.normalBias = 0.6;
  zon.shadow.radius = 3;
  const sc = zon.shadow.camera;
  sc.left = sc.bottom = -260;
  sc.right = sc.top = 260;
  sc.near = 10;
  sc.far = 1200;
  scene.add(zon, zon.target);

  const camera = new PerspectiveCamera(34, 1, 5, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 60;
  controls.maxDistance = 1200;

  // grond
  const grasTex = steenTextuur(GRAS, 256);
  const grond = new Mesh(new PlaneGeometry(4000, 4000), new MeshStandardMaterial({ map: grasTex, roughness: 1, metalness: 0, envMapIntensity: 0.3 }));
  grond.rotation.x = -Math.PI / 2;
  grond.receiveShadow = true;
  // uv in cm, zodat de tegel 40 cm blijft
  schaalUv(grond.geometry, 4000);
  scene.add(grond);

  let graf = new Group();
  scene.add(graf);
  let maat = { breed: 100, lang: 200, hoog: 100, plaatMidden: new Vector3(0, 60, 10), plaatB: 80, plaatH: 70 };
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
      const bol = new Box3().setFromObject(graf).getBoundingSphere(new Sphere());
      const vfov = (camera.fov * Math.PI) / 180;
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (camera.aspect || 1.4));
      const d = (bol.radius / Math.sin(Math.min(vfov, hfov) / 2)) * 0.88;
      controls.target.copy(bol.center).setY(bol.center.y * 0.75);
      const dir = new Vector3(0.62, 0.5, 0.95).normalize();
      camera.position.copy(controls.target).addScaledVector(dir, d);
    }
    controls.update();
    teken();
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
    // zon en schaduw meeschalen met het graf
    zon.position.set(-maat.breed * 1.2 - 120, 320, maat.lang * 0.5 + 260);
    zon.target.position.set(0, 0, maat.lang * 0.45);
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
        const geo = new ExtrudeGeometry(vormen, { depth: m.obH, bevelEnabled: false, curveSegments: 1 });
        geo.rotateX(-Math.PI / 2);
        const mesh = new Mesh(geo, obMat);
        mesh.castShadow = mesh.receiveShadow = true;
        g.add(mesh);
      }
      // grind in de open vlakken (de gaten in de tekening), iets lager dan de bovenkant van de steen
      const gaten = [];
      ob.vormen.forEach((vm) => vm.gaten.forEach((gat) => gaten.push(vormNaarShape({ rand: gat, gaten: [] }, (p) => [fx(p[0]), -fz(p[1])]))));
      if (gaten.length) {
        const gg = new ShapeGeometry(gaten, 1);
        gg.rotateX(-Math.PI / 2);
        const grind = new Mesh(gg, steenMateriaal(GRIND, 0.95));
        grind.position.y = Math.max(0.5, m.obH - 3);
        grind.receiveShadow = true;
        g.add(grind);
      }
    }

    // sokkel
    const sokkel = doos(m.sokkelB, m.sokkelH, m.sokkelD, sokkelMat);
    sokkel.position.set(0, 0, m.sokkelD / 2);
    g.add(sokkel);

    // letterplaat
    let hoog = m.sokkelH;
    if (spec.plaat) {
      const p = spec.plaat;
      const vormen = p.vormen.map((vm) => vormNaarShape(vm, (q) => [q[0] * p.kx, q[1] * p.ky]));
      const geo = new ExtrudeGeometry(vormen, { depth: m.dikte, bevelEnabled: false, curveSegments: 1 });
      const z0 = m.sokkelD / 2 - m.dikte / 2;
      const mesh = new Mesh(geo, lpMat);
      mesh.position.set(0, m.sokkelH, z0);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      if (front) {
        const fg = new ShapeGeometry(vormen, 1);
        const pos = fg.attributes.position, uv = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
          uv[2 * i] = (pos.getX(i) - front.x0) / front.w;
          uv[2 * i + 1] = (pos.getY(i) - front.y0) / front.h;
        }
        fg.setAttribute("uv", new BufferAttribute(uv, 2));
        const mat = new MeshStandardMaterial({
          map: front.tex, roughness: 0.24, metalness: 0, envMapIntensity: 0.55,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        });
        const fm = new Mesh(fg, mat);
        fm.position.set(0, m.sokkelH, z0 + m.dikte + 0.02);
        fm.receiveShadow = true;
        g.add(fm);
      }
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
    return g;
  }

  /* De voorkant van de letterplaat: steen + lijnen uit de tekening + tekst. */
  function voorkant(spec, im) {
    const p = spec.plaat, m = spec.maten;
    let minX = Infinity, maxX = -Infinity, maxY = 0;
    p.vormen.forEach((vm) => vm.rand.forEach(([u, v]) => {
      minX = Math.min(minX, u * p.kx);
      maxX = Math.max(maxX, u * p.kx);
      maxY = Math.max(maxY, v * p.ky);
    }));
    const w = maxX - minX, h = maxY;
    const lang = 1024;
    const pc = w >= h ? lang / w : lang / h; // pixels per cm
    const cw = Math.round(w * pc), ch = Math.round(h * pc);
    const cv = document.createElement("canvas");
    cv.width = cw;
    cv.height = ch;
    const ctx = cv.getContext("2d");
    // steen
    const steen = SteenTextuur.maak(spec.steenPlaat, 512, TEGEL);
    const pat = ctx.createPattern(steen, "repeat");
    if (pat.setTransform) pat.setTransform(new DOMMatrix().scale((pc * TEGEL) / 512));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, cw, ch);
    // lijnen en reliëf uit de tekening
    const donkereSteen = SteenTextuur.helderheid(spec.steenPlaat) < 0.4;
    const ax = p.schaal * p.kx * pc, ay = p.schaal * p.ky * pc;
    const bx = (-p.midden * p.schaal * p.kx - minX) * pc;
    const by = (maxY - p.basis * p.schaal * p.ky) * pc;
    ctx.drawImage(detail(im, donkereSteen), bx, by, im.naturalWidth * ax, im.naturalHeight * ay);
    // tekst
    if (p.tekstvak && spec.tekst && spec.tekst.regels.some((r) => r.trim())) {
      const [tx, ty, tw, th] = p.tekstvak;
      tekst(ctx, spec, {
        x: (tx * p.kx - minX) * pc,
        y: (maxY - ty * p.ky) * pc,
        w: tw * p.kx * pc,
        h: th * p.ky * pc,
        pc,
      }, donkereSteen);
    }
    const tex = new CanvasTexture(cv);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.minFilter = LinearMipmapLinearFilter;
    return { tex, x0: minX, y0: 0, w, h, canvas: cv };
  }

  /* Tekening omzetten in een laag die alleen de lijnen en vlakken toont (licht op donkere steen, donker op lichte). */
  function detail(im, donkereSteen) {
    const key = im.src + donkereSteen;
    if (detailCache.has(key)) return detailCache.get(key);
    const w = im.naturalWidth, h = im.naturalHeight;
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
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
    const kleur = donkereSteen ? 235 : 20;
    const sterkte = donkereSteen ? 0.55 : 0.7;
    for (let i = 0; i < a.length; i += 4) {
      const l = a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11;
      // ruis in de vulling negeren; alleen duidelijk donkerdere lijnen en vlakken tonen
      const f = l >= 236 ? 0 : Math.max(0, Math.min(1, (ref - 8 - l) / (ref - 60)));
      a[i] = a[i + 1] = a[i + 2] = kleur;
      a[i + 3] = Math.round(255 * Math.pow(f, 0.8) * sterkte);
    }
    ctx.putImageData(d, 0, 0);
    detailCache.set(key, cv);
    return cv;
  }

  function tekst(ctx, spec, vak, donkereSteen) {
    const t = spec.tekst;
    const regels = t.regels.map((r) => r.trimEnd());
    while (regels.length && !regels[regels.length - 1].trim()) regels.pop();
    while (regels.length && !regels[0].trim()) regels.shift();
    if (!regels.length) return;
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
    const blok = regels.length * size * lh;
    const y0 = vak.y + (vak.h - blok) / 2 + (size * lh) / 2;
    const cx = vak.x + vak.w / 2;
    const lk = LETTERKLEUREN[t.kleur];
    regels.forEach((r, i) => {
      const y = y0 + i * size * lh;
      if (!lk) {
        // gezandstraald: geen verf, wel een matte, lichtere (of donkerdere) letter
        ctx.fillStyle = donkereSteen ? "rgba(235,232,226,.42)" : "rgba(40,36,32,.28)";
        ctx.fillText(r, cx, y);
        return;
      }
      // ingehakte letter: dun donker randje erboven, dan de kleur
      ctx.fillStyle = "rgba(0,0,0,.35)";
      ctx.fillText(r, cx, y - size * 0.025);
      ctx.fillStyle = lk.kleur;
      ctx.fillText(r, cx, y);
      if (t.kleur === "goud" || t.kleur === "zilver" || t.kleur === "brons") {
        // een beetje glans
        const grad = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
        grad.addColorStop(0, "rgba(255,255,255,.35)");
        grad.addColorStop(0.5, "rgba(255,255,255,0)");
        grad.addColorStop(1, "rgba(0,0,0,.18)");
        ctx.fillStyle = grad;
        ctx.fillText(r, cx, y);
      }
    });
  }

  /* ---------- materialen en vormen ---------- */
  function steenTextuur(kleur, px = 512) {
    const key = JSON.stringify(kleur) + px;
    if (!texCache.has(key)) {
      const t = new CanvasTexture(SteenTextuur.maak(kleur, px, TEGEL));
      t.wrapS = t.wrapT = RepeatWrapping;
      t.repeat.set(1 / TEGEL, 1 / TEGEL);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      texCache.set(key, t);
    }
    return texCache.get(key);
  }
  function steenMateriaal(kleur, ruw = 0.26) {
    const key = JSON.stringify(kleur) + ruw;
    if (!matCache.has(key)) {
      matCache.set(key, new MeshStandardMaterial({ map: steenTextuur(kleur), roughness: ruw, metalness: 0, envMapIntensity: 0.55 }));
    }
    return matCache.get(key);
  }

  function doos(b, h, d, mat) {
    // balk als extrusie van een rechthoek: dan zijn de uv's in cm, net als bij de rest
    const s = new Shape();
    s.moveTo(-b / 2, 0);
    s.lineTo(b / 2, 0);
    s.lineTo(b / 2, -d);
    s.lineTo(-b / 2, -d);
    s.closePath();
    const geo = new ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -d / 2);
    const mesh = new Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  function weg(obj) {
    obj.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.map && !isGedeeld(o.material)) {
        o.material.map.dispose();
        o.material.dispose();
      }
    });
  }
  function isGedeeld(mat) {
    for (const m of matCache.values()) if (m === mat) return true;
    return false;
  }

  function foto() {
    controls.update();
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/jpeg", 0.9);
  }

  return { el, zet, kijk, foto, teken };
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

function schaalUv(geo, cm) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * cm, uv.getY(i) * cm);
  uv.needsUpdate = true;
}

