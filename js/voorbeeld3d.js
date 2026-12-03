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
  Box3, CanvasTexture, ConeGeometry, CylinderGeometry, DirectionalLight, EquirectangularReflectionMapping, ExtrudeGeometry,
  Group, HDRLoader, LatheGeometry, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, NeutralToneMapping, OrbitControls, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  RepeatWrapping, RoomEnvironment, Scene, ShadowMaterial, Shape, ShapeGeometry, Path, SphereGeometry, SRGBColorSpace,
  Sphere, Vector2, Vector3, WebGLRenderer,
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

// de foto voor het medaillon (een dataURL): alleen de laatste bewaren
let fotoCache = { src: null, p: null };
function laadFoto(src) {
  if (fotoCache.src !== src) {
    fotoCache = { src, p: new Promise((ok, fout) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = fout;
      im.src = src;
    }) };
  }
  return fotoCache.p;
}

// vaas en lantaarn
const ACCESSOIRE = {
  brons: { color: "#6f5232", metalness: 1, roughness: 0.42 },
  rvs: { color: "#c4c7ca", metalness: 1, roughness: 0.2 },
  zwart: { color: "#1c1c1c", metalness: 0.25, roughness: 0.42 },
};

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
  // verschuiven: rechtermuisknop, of op de iPad met twee vingers (tegelijk knijpen = zoomen)
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.panSpeed = 0.8;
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
  let laatst = null, voorMat = null, bijSchuif = null;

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
  controls.addEventListener("change", () => {
    // niet zo ver verschuiven dat het graf uit beeld raakt
    const d = maat.doos;
    if (!d.isEmpty()) {
      const m = 40;
      const t = controls.target, oud = t.clone();
      t.x = Math.min(d.max.x + m, Math.max(d.min.x - m, t.x));
      t.y = Math.min(d.max.y + m, Math.max(0, t.y));
      t.z = Math.min(d.max.z + m, Math.max(d.min.z - m, t.z));
      camera.position.add(t.clone().sub(oud));
    }
    teken();
  });

  function maatVanDoek() {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    teken();
  }
  new ResizeObserver(maatVanDoek).observe(el);

  /* ---------- tekst, symbool en foto verslepen op de steen ---------- */
  // punt op het vlak van de voorkant onder de vinger/muis, in cm van de linkerbovenhoek van de plaat
  function opVoorkant(e) {
    if (!laatst || !voorMat) return null;
    const r = renderer.domElement.getBoundingClientRect();
    const ndc = new Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0.5);
    const dir = ndc.unproject(camera).sub(camera.position).normalize();
    if (camera.position.z <= maat.voorZ + 1 || dir.z >= -1e-4) return null; // achterkant of evenwijdig
    const t = (maat.voorZ - camera.position.z) / dir.z;
    const p = camera.position.clone().addScaledVector(dir, t);
    return { x: p.x - laatst.front.minX, y: laatst.front.maxY - (p.y - maat.voorY) };
  }
  function raak(p) {
    if (!p) return null;
    const ruim = 1.5; // cm extra, makkelijker te pakken
    const schuif = laatst.spec.versiering.schuif || {};
    // bovenste eerst (foto ligt erop)
    return laatst.front.vakken.slice().reverse().find((v) => {
      const [dx, dy] = klem(v, schuif[v.naam] || [0, 0]);
      return p.x > v.x + dx - ruim && p.x < v.x + dx + v.b + ruim && p.y > v.y + dy - ruim && p.y < v.y + dy + v.h + ruim;
    }) || null;
  }
  let sleep = null;
  el.addEventListener("pointerdown", (e) => {
    if (sleep) {
      // tweede vinger tijdens het slepen: niet ook nog draaien
      e.stopPropagation();
      return;
    }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!laatst || !laatst.spec.versiering) return;
    const p = opVoorkant(e), vak = raak(p);
    if (!vak) return;
    e.stopPropagation();
    e.preventDefault();
    const schuif = Object.assign({}, laatst.spec.versiering.schuif);
    sleep = { id: e.pointerId, p, vak, schuif, s0: klem(vak, schuif[vak.naam] || [0, 0]), bewogen: false };
    el.classList.add("sleept");
  }, true);
  window.addEventListener("pointermove", (e) => {
    if (!sleep) {
      if (e.pointerType === "mouse" && e.buttons === 0 && e.target === renderer.domElement) {
        renderer.domElement.style.cursor = raak(opVoorkant(e)) ? "move" : "";
      }
      return;
    }
    if (e.pointerId !== sleep.id) return;
    const p = opVoorkant(e);
    if (!p) return;
    const nieuw = klem(sleep.vak, [sleep.s0[0] + p.x - sleep.p.x, sleep.s0[1] + p.y - sleep.p.y]);
    if (!sleep.bewogen && Math.hypot(nieuw[0] - sleep.s0[0], nieuw[1] - sleep.s0[1]) < 0.5) return;
    sleep.bewogen = true;
    sleep.schuif[sleep.vak.naam] = nieuw.map((n) => Math.round(n * 10) / 10);
    sleepTeken();
  });
  const los = (e) => {
    if (!sleep || e.pointerId !== sleep.id) return;
    const s = sleep;
    sleep = null;
    el.classList.remove("sleept");
    if (s.bewogen && bijSchuif) bijSchuif(s.schuif);
  };
  window.addEventListener("pointerup", los);
  window.addEventListener("pointercancel", los);
  // tijdens het slepen: alleen de voorkant opnieuw, in lagere resolutie (snel genoeg voor de iPad)
  let sleepBezig = false;
  function sleepTeken() {
    if (sleepBezig) return;
    sleepBezig = true;
    requestAnimationFrame(() => {
      sleepBezig = false;
      if (!sleep || !laatst || !voorMat) return;
      const spec = Object.assign({}, laatst.spec, { versiering: Object.assign({}, laatst.spec.versiering, { schuif: sleep.schuif }) });
      const f = voorkant(spec, laatst.im, laatst.fotoIm, 768);
      const oud = [voorMat.map, voorMat.roughnessMap, voorMat.normalMap];
      voorMat.map = f.kleur;
      voorMat.roughnessMap = voorMat.metalnessMap = voorMat.clearcoatMap = f.eig;
      voorMat.normalMap = f.nrm;
      voorMat.needsUpdate = true;
      oud.forEach((t) => t && t !== laatst.front.kleur && t !== laatst.front.eig && t !== laatst.front.nrm && t.dispose());
      teken();
    });
  }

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
  // snel: eerst in lagere resolutie (tijdens het typen), even later scherp
  let scherpTimer = null;
  async function zet(spec, snel) {
    const nr = ++bouwNr;
    clearTimeout(scherpTimer);
    if (snel) scherpTimer = setTimeout(() => nr === bouwNr && zet(spec), 1200);
    let front = null;
    laatst = null;
    if (spec.plaat) {
      try {
        const im = await laadPlaatje(spec.plaat.img);
        const v = spec.versiering;
        const fotoIm = v && v.foto ? await laadFoto(v.foto).catch(() => null) : null;
        if (nr !== bouwNr) return;
        front = voorkant(spec, im, fotoIm, snel ? 1024 : 2048);
        laatst = { spec, im, fotoIm, front };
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
    voorMat = null;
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
      if (front) {
        voorMat = mat[0];
        maat.voorZ = m.sokkelD / 2 + m.dikte / 2;
        maat.voorY = m.sokkelH;
      }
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
    accessoires(g, spec, lpMat);
    maat.breed = Math.max(breed, m.sokkelB);
    maat.lang = lang;
    maat.hoog = Math.max(hoog, m.obH || 0);
    maat.doos = new Box3().setFromObject(g);
    g.add(contactSchaduw(maat.doos));
    return g;
  }

  /* Vaas en lantaarn: voor de steen op het graf, links, rechts of in het midden. */
  function accessoires(g, spec, steenMat) {
    const v = spec.versiering || {};
    const m = spec.maten;
    const lijst = [];
    if (v.vaas) lijst.push(["vaas", v.vaas]);
    if (v.lantaarn) lijst.push(["lantaarn", v.lantaarn]);
    if (!lijst.length) return;
    const mat = v.accMateriaal === "steen" ? steenMat : accMateriaal(v.accMateriaal);
    const plaatB = spec.plaat ? m.plaatB : m.sokkelB * 0.8;
    const zij = Math.max(0, Math.min(m.B / 2 - 10, Math.max(18, plaatB / 2 - 8)));
    const z = m.sokkelD + 11;
    const xs = { links: -zij, midden: 0, rechts: zij };
    const samen = lijst.length === 2 && lijst[0][1] === lijst[1][1];
    lijst.forEach(([soort, plek], i) => {
      let x = xs[plek] || 0;
      // allebei op dezelfde plek: naast elkaar, naar het midden toe
      if (samen) x += plek === "midden" ? (i ? 9 : -9) : (plek === "links" ? 1 : -1) * (i ? 17 : 0);
      const obj = soort === "vaas" ? maakVaas(mat) : maakLantaarn(mat);
      obj.position.set(x, hoogteOp(spec, x, z), z);
      g.add(obj);
    });
  }
  // hoogte van wat er op plek (x, z) ligt: sokkel, onderbouw, grind of de grond
  function hoogteOp(spec, x, z) {
    const m = spec.maten, ob = spec.onderbouw;
    if (z < m.sokkelD && Math.abs(x) < m.sokkelB / 2) return m.sokkelH;
    if (!ob) return 0;
    const u = (x / m.B) * 1000 + 500, w = (z / m.L) * ob.lengte;
    let h = 0;
    ob.vormen.forEach((vm) => {
      if (binnen(vm.rand, u, w)) h = vm.gaten.some((gat) => binnen(gat, u, w)) ? Math.max(0.5, m.obH - 3) : m.obH;
    });
    return h;
  }
  function accMateriaal(soort) {
    const key = "acc-" + soort;
    if (!matCache.has(key)) {
      const a = ACCESSOIRE[soort] || ACCESSOIRE.brons;
      matCache.set(key, new MeshPhysicalMaterial(Object.assign({ clearcoat: soort === "zwart" ? 0.5 : 0, clearcoatRoughness: 0.25 }, a)));
    }
    return matCache.get(key);
  }
  function vast(key, maak) {
    if (!matCache.has(key)) matCache.set(key, maak());
    return matCache.get(key);
  }
  // klassieke grafvaas (± 24 cm hoog): voet, smalle hals, kelk
  function maakVaas(mat) {
    const profiel = [[0, 0], [5.4, 0], [5.7, 0.5], [5.4, 1.3], [3.4, 2.2], [2.6, 3.6], [2.6, 5.5], [3.4, 8], [4.6, 11.5],
      [5.5, 15.5], [6, 19.5], [6.4, 22.4], [6.8, 23.2], [6.5, 23.7], [6, 23.2], [5.6, 21], [5.1, 16], [4, 11], [0, 10.5]];
    const geo = new LatheGeometry(profiel.map(([r, y]) => new Vector2(r, y)), 48);
    cmUv(geo, 40, 24);
    const g = new Group();
    g.add(stuk(geo, mat));
    return g;
  }
  // grafmonument-lantaarn (± 32 cm hoog) met glas en een kaars
  function maakLantaarn(mat) {
    const g = new Group();
    const B = 13;
    g.add(doos(B, 1.4, B, mat));
    const kap = doos(B, 1.2, B, mat);
    kap.position.y = 23;
    g.add(kap);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const st = doos(1.2, 21.6, 1.2, mat);
      st.position.set(sx * (B / 2 - 0.8), 1.4, sz * (B / 2 - 0.8));
      g.add(st);
    }
    const dakGeo = new ConeGeometry(B * 0.74, 6.5, 4, 1);
    cmUv(dakGeo, 40, 7);
    const dak = stuk(dakGeo, mat);
    dak.rotation.y = Math.PI / 4;
    dak.position.y = 24.2 + 3.25;
    g.add(dak);
    const knop = stuk(new SphereGeometry(1.1, 20, 12), mat);
    knop.position.y = 24.2 + 6.5 + 0.5;
    g.add(knop);
    const glas = new Mesh(new CylinderGeometry(1, 1, 1, 4, 1, true), vast("glas", () => new MeshPhysicalMaterial({
      color: "#ffffff", metalness: 0, roughness: 0.05, transparent: true, opacity: 0.16, clearcoat: 1, depthWrite: false, side: 2,
    })));
    glas.scale.set((B - 1.6) / Math.SQRT2, 21.6, (B - 1.6) / Math.SQRT2);
    glas.rotation.y = Math.PI / 4;
    glas.position.y = 1.4 + 10.8;
    g.add(glas);
    const kaars = stuk(new CylinderGeometry(2.4, 2.4, 8, 28), vast("was", () => new MeshStandardMaterial({ color: "#efe9dc", roughness: 0.55 })));
    kaars.position.y = 1.4 + 4;
    g.add(kaars);
    const vlam = new Mesh(new SphereGeometry(0.6, 16, 10), vast("vlam", () => new MeshBasicMaterial({ color: "#ffcf73" })));
    vlam.scale.set(1, 2, 1);
    vlam.position.y = 1.4 + 8 + 1.4;
    g.add(vlam);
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
   *  kleur  — steen, gezandstraalde delen uit de tekening, letters, symbool en foto
   *  eig    — R = gepolijst (1) of niet (0), G = ruwheid, B = metaal (verguld/verzilverd)
   *  nrm    — normal map: ingehakte letters en lijnen (V-groef), opliggend fotomedaillon */
  function voorkant(spec, im, fotoIm, max = 2048) {
    const b = voorBasis(spec, im, max);
    const { p, cw, ch, pc, w, h, minX, maxY, n } = b;
    const vakken = [];
    // letters en symbool (L), fotomedaillon: foto (F), rand (R), alles samen (M) — alleen in het gebied Q
    let el = null;
    if (p.tekstvak) {
      const [tx, ty, tw, th] = p.tekstvak;
      const vak = { x: (tx * p.kx - minX) * pc, y: (maxY - ty * p.ky) * pc, w: tw * p.kx * pc, h: th * p.ky * pc, pc };
      const mctx = werkDoek(8, 8);
      const ind = indeling(mctx, spec, vak);
      // zelf versleept: verschuiving (cm) bovenop de automatische plaats, binnen de steen
      const schuif = (spec.versiering && spec.versiering.schuif) || {};
      const leg = (naam, x, y, bb, hh) => {
        const auto = { naam, x: x / pc, y: y / pc, b: bb / pc, h: hh / pc, W: w, H: h };
        const [dx, dy] = klem(auto, schuif[naam] || [0, 0]);
        vakken.push(auto);
        return [dx * pc, dy * pc];
      };
      const dozen = [];
      if (ind.tekst) {
        const t = ind.tekst;
        const [dx, dy] = leg("tekst", t.cx - t.bw / 2, t.cy - t.bh / 2, t.bw, t.bh);
        t.cx += dx;
        t.cy += dy;
        const ruim = t.size * 0.6; // letters kunnen iets buiten de gemeten maat komen
        dozen.push([t.cx - t.bw / 2 - ruim, t.cy - t.bh / 2 - ruim, t.bw + 2 * ruim, t.bh + 2 * ruim]);
      }
      ind.items.forEach((it) => {
        const [dx, dy] = leg(it.naam, it.x, it.y, it.b, it.h);
        it.x += dx;
        it.y += dy;
        if (it.soort === "symbool" || fotoIm) dozen.push([it.x - 2, it.y - 2, it.b + 4, it.h + 4]);
      });
      if (dozen.length) {
        // gebied Q: alle dozen samen, plus ruimte voor vervaging en schaduw
        const marge = 2 * Math.max(b.rL, b.rS) + Math.max(b.sx, b.sy) + 4;
        const x0 = Math.max(0, Math.floor(Math.min(...dozen.map((d) => d[0])) - marge));
        const y0 = Math.max(0, Math.floor(Math.min(...dozen.map((d) => d[1])) - marge));
        const x1 = Math.min(cw, Math.ceil(Math.max(...dozen.map((d) => d[0] + d[2])) + marge));
        const y1 = Math.min(ch, Math.ceil(Math.max(...dozen.map((d) => d[1] + d[3])) + marge));
        if (x1 > x0 && y1 > y0) el = maskers(ind, fotoIm, { x0, y0, qw: x1 - x0, qh: y1 - y0 });
      }
    }
    const kleur = new ImageData(new Uint8ClampedArray(b.kleur), cw, ch);
    const eig = new ImageData(new Uint8ClampedArray(b.eig), cw, ch);
    const nrm = new ImageData(new Uint8ClampedArray(b.nrm), cw, ch);
    if (el) meng(b, spec, el, kleur.data, eig.data, nrm.data);

    const maps = {};
    for (const [naam, beeld] of [["kleur", kleur], ["eig", eig], ["nrm", nrm]]) {
      const bron = doek(cw, ch);
      bron.getContext("2d").putImageData(beeld, 0, 0);
      const t = new CanvasTexture(bron);
      if (naam === "kleur") t.colorSpace = SRGBColorSpace;
      t.anisotropy = aniso;
      t.minFilter = LinearMipmapLinearFilter;
      // uv's van de voorkant zijn in cm (x, y): omrekenen naar het plaatje
      t.repeat.set(1 / w, 1 / h);
      t.offset.set(-minX / w, 0);
      maps[naam] = t;
    }
    maps.vakken = vakken;
    maps.minX = minX;
    maps.maxY = maxY;
    return maps;
  }

  // één herbruikbaar werkdoek voor maskers (niet steeds een nieuw canvas maken)
  let werk = null;
  function werkDoek(bw, bh) {
    if (!werk) werk = doek(bw, bh);
    if (werk.width < bw || werk.height < bh) {
      werk.width = Math.max(werk.width, bw);
      werk.height = Math.max(werk.height, bh);
    }
    const ctx = werk.getContext("2d", { willReadFrequently: true });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, werk.width, werk.height);
    return ctx;
  }

  // maskers van letters, symbool en foto, alleen voor het gebied q (lokale pixels)
  function maskers(ind, fotoIm, q) {
    const { x0, y0, qw, qh } = q;
    const qn = qw * qh;
    const ctx = werkDoek(qw, qh);
    const schoon = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, qw, qh);
      ctx.setTransform(1, 0, 0, 1, -x0, -y0);
      ctx.fillStyle = "#fff";
    };
    const el = Object.assign({ L: null, M: null, F: null, R: null, fotoPix: null }, q);
    schoon();
    let iets = false;
    if (ind.tekst) {
      tekstTeken(ctx, ind.tekst);
      iets = true;
    }
    ind.items.forEach((it) => {
      if (it.soort !== "symbool") return;
      Symbolen.teken(ctx, it.id, it.x, it.y, it.b, it.h, it.spiegel);
      iets = true;
    });
    if (iets) el.L = alfa(ctx, qw, qh);
    const fi = fotoIm && ind.items.find((it) => it.soort === "foto");
    if (fi) {
      const ovaal = (inset) => {
        schoon();
        ctx.beginPath();
        ctx.ellipse(fi.x + fi.b / 2, fi.y + fi.h / 2, fi.b / 2 - inset, fi.h / 2 - inset, 0, 0, Math.PI * 2);
        ctx.fill();
        return alfa(ctx, qw, qh);
      };
      const rand = Math.max(1.5, Math.min(fi.b, fi.h) * 0.055);
      el.M = ovaal(0);
      el.F = ovaal(rand);
      el.R = new Float32Array(qn);
      for (let i = 0; i < qn; i++) el.R[i] = Math.max(0, el.M[i] - el.F[i]);
      // foto passend in het ovaal (vullend, gezicht zit meestal iets boven het midden)
      const ib = fi.b - 2 * rand, ih = fi.h - 2 * rand;
      const fw = fotoIm.naturalWidth, fh = fotoIm.naturalHeight;
      const f = Math.max(ib / fw, ih / fh);
      schoon();
      ctx.drawImage(fotoIm, fi.x + fi.b / 2 - (fw * f) / 2, fi.y + rand + (ih - fh * f) * 0.4, fw * f, fh * f);
      el.fotoPix = ctx.getImageData(0, 0, qw, qh).data;
    }
    return el;
  }

  /* Steen met de tekening uit de folder, zonder letters: bewaard, want die verandert niet als je typt.
   * Geeft ook de kant-en-klare kleur, eig en nrm zonder letters. */
  const basisCache = new Map();
  function voorBasis(spec, im, max) {
    const p = spec.plaat;
    const key = [im.src, p.kx, p.ky, p.schaal, p.midden, p.basis, JSON.stringify(spec.steenPlaat), max].join("|");
    if (basisCache.has(key)) return basisCache.get(key);
    let minX = Infinity, maxX = -Infinity, maxY = 0;
    p.vormen.forEach((vm) => vm.rand.forEach(([u, v]) => {
      minX = Math.min(minX, u * p.kx);
      maxX = Math.max(maxX, u * p.kx);
      maxY = Math.max(maxY, v * p.ky);
    }));
    const w = maxX - minX, h = maxY;
    const pc = Math.min(max / w, max / h); // pixels per cm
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
    const steenPix = ctx.getImageData(0, 0, cw, ch).data;

    // lijnen en vlakken uit de tekening
    ctx.clearRect(0, 0, cw, ch);
    const ax = p.schaal * p.kx * pc, ay = p.schaal * p.ky * pc;
    const bx = (-p.midden * p.schaal * p.kx - minX) * pc;
    const by = (maxY - p.basis * p.schaal * p.ky) * pc;
    ctx.drawImage(detailMasker(im), bx, by, im.naturalWidth * ax, im.naturalHeight * ay);
    const D = alfa(ctx, cw, ch);
    cv.width = cv.height = 1; // geheugen vrij

    const rD = Math.max(1, Math.round(0.12 * pc));
    const b = {
      p, minX, maxY, w, h, pc, cw, ch, n, steen: steenPix, D, vD: vervaag(D, cw, ch, rD), rD,
      rL: Math.max(1, Math.round(0.16 * pc)), rR: Math.max(1, Math.round(0.12 * pc)), rS: Math.max(1, Math.round(0.35 * pc)),
      sx: Math.round(0.25 * pc), sy: Math.round(0.4 * pc),
      donker: SteenTextuur.helderheid(spec.steenPlaat) < 0.4,
    };
    b.kleur = new Uint8ClampedArray(n * 4);
    b.eig = new Uint8ClampedArray(n * 4);
    b.nrm = new Uint8ClampedArray(n * 4);
    meng(b, spec, { x0: 0, y0: 0, qw: cw, qh: ch, L: null, M: null, alles: true }, b.kleur, b.eig, b.nrm);
    basisCache.set(key, b);
    while (basisCache.size > 3) basisCache.delete(basisCache.keys().next().value);
    return b;
  }

  /* Kleur, eigenschappen en normal map uitrekenen voor het gebied el (x0, y0, qw × qh), met de
   * maskers van el (lokaal). Schrijft in k, e en nd (hele plaat).
   *  kleur  — steen, gezandstraalde delen uit de tekening, letters, symbool en foto
   *  eig    — R = gepolijst (1) of niet (0), G = ruwheid, B = metaal (verguld/verzilverd)
   *  nrm    — normal map: ingehakte letters en lijnen (V-groef), opliggend fotomedaillon */
  function meng(b, spec, el, k, e, nd) {
    const { cw, ch, D, vD, steen } = b;
    const { x0, y0, qw, qh, L, M, F, R, fotoPix } = el;
    const qn = qw * qh;
    const lt = spec.tekst ? LETTERKLEUREN[spec.tekst.kleur] : null;
    const lk = lt ? rgb(lt.kleur) : null;
    // gezandstraald/gefrijnd: op donkere steen lichtgrijs, op lichte steen iets donkerder
    const dDoel = b.donker ? [222, 220, 216] : [70, 67, 63], dMix = b.donker ? 0.45 : 0.22;
    const zDoel = b.donker ? [226, 224, 220] : [96, 92, 88], zMix = b.donker ? 0.5 : 0.28;
    const v = spec.versiering || {};
    // rand van het medaillon: zelfde metaal als de letters, anders zilver
    const randType = lt && lt.metaal ? lt : LETTERKLEUREN.zilver;
    const rk = rgb(randType.kleur);
    const { sx, sy } = b;
    const S = M ? vervaag(M, qw, qh, b.rS) : null;
    // de buitenste rij pixels van het gebied blijft zoals de basis (daar is de normal map niet volledig te rekenen),
    // behalve aan de rand van de plaat
    const bx0 = x0 > 0 ? 1 : 0, by0 = y0 > 0 ? 1 : 0;
    const bx1 = x0 + qw < cw ? qw - 1 : qw, by1 = y0 + qh < ch ? qh - 1 : qh;

    // reliëf: letters en lijnen liggen dieper (V-groef); medaillon ligt op de steen, met een bolle rand
    // He: alleen het deel van letters, symbool en medaillon (0 = daar verandert niets t.o.v. de basis)
    const He = new Float32Array(qn);
    if (L) {
      const vL = vervaag(L, qw, qh, b.rL);
      for (let i = 0; i < qn; i++) He[i] -= vL[i];
    }
    if (M) {
      const vM = vervaag(M, qw, qh, b.rD), vR = vervaag(R, qw, qh, b.rR);
      for (let i = 0; i < qn; i++) He[i] += 0.5 * vM[i] + 0.8 * vR[i];
    }
    const H = new Float32Array(qn);
    for (let y = 0, i = 0; y < qh; y++) {
      const g = (y0 + y) * cw + x0;
      for (let x = 0; x < qw; x++, i++) H[i] = He[i] - 0.6 * vD[g + x];
    }
    const niets = (j) => He[j] > -1e-4 && He[j] < 1e-4;
    const sterk = 2.2 * b.rL;

    for (let y = by0; y < by1; y++) {
      for (let x = bx0; x < bx1; x++) {
        const i = y * qw + x; // lokaal
        const sch = M && x >= sx && y >= sy ? S[i - sy * qw - sx] * (1 - M[i]) * 0.5 : 0;
        // geen letter, medaillon of schaduw in de buurt: dan klopt de basis al
        if (!el.alles && sch === 0 && (!M || M[i] === 0) && (!L || L[i] === 0) && niets(i) &&
          niets(x < qw - 1 ? i + 1 : i) && niets(x > 0 ? i - 1 : i) && niets(y < qh - 1 ? i + qw : i) && niets(y > 0 ? i - qw : i)) continue;
        const gi = (y0 + y) * cw + x0 + x; // hele plaat
        const o = gi * 4;
        let r = steen[o], gg = steen[o + 1], bl = steen[o + 2];
        const d = D[gi], l = L ? L[i] : 0;
        let cc = 1, ruw = 0.5, met = 0;
        if (d > 0) {
          const f = d * dMix;
          r += (dDoel[0] - r) * f;
          gg += (dDoel[1] - gg) * f;
          bl += (dDoel[2] - bl) * f;
          cc -= d;
          ruw += (0.85 - ruw) * d;
        }
        if (l > 0) {
          if (lk) {
            r += (lk[0] - r) * l;
            gg += (lk[1] - gg) * l;
            bl += (lk[2] - bl) * l;
            ruw += (lt.ruw - ruw) * l;
            if (lt.metaal) met = l;
          } else {
            const f = l * zMix;
            r += (zDoel[0] - r) * f;
            gg += (zDoel[1] - gg) * f;
            bl += (zDoel[2] - bl) * f;
            ruw += (0.88 - ruw) * l;
          }
          cc *= 1 - l;
        }
        let rr = 0;
        if (M) {
          // schaduw van het opliggende medaillon (licht van linksboven)
          r *= 1 - sch;
          gg *= 1 - sch;
          bl *= 1 - sch;
          const f = F[i];
          rr = R[i];
          if (f > 0) {
            // porselein: de foto, glanzend
            let fr = fotoPix[i * 4], fg = fotoPix[i * 4 + 1], fb = fotoPix[i * 4 + 2];
            if (v.fotoZw) fr = fg = fb = fr * 0.3 + fg * 0.59 + fb * 0.11;
            r += (fr - r) * f;
            gg += (fg - gg) * f;
            bl += (fb - bl) * f;
            ruw += (0.3 - ruw) * f;
            cc += (1 - cc) * f;
            met *= 1 - f;
          }
          if (rr > 0) {
            r += (rk[0] - r) * rr;
            gg += (rk[1] - gg) * rr;
            bl += (rk[2] - bl) * rr;
            ruw += (randType.ruw - ruw) * rr;
            met = Math.max(met, rr);
            cc *= 1 - rr;
          }
        }
        e[o] = Math.max(0, cc) * 255;
        e[o + 1] = ruw * 255;
        e[o + 2] = met * 255;
        e[o + 3] = 255;

        // normal map
        const dx = (H[x < qw - 1 ? i + 1 : i] - H[x > 0 ? i - 1 : i]) * 0.5;
        const dy = (H[y < qh - 1 ? i + qw : i] - H[y > 0 ? i - qw : i]) * 0.5;
        // canvas: y omlaag, textuur: v omhoog
        let nx = -dx * sterk, ny = dy * sterk;
        const len = Math.sqrt(nx * nx + ny * ny + 1);
        nx /= len;
        ny /= len;
        nd[o] = (nx * 0.5 + 0.5) * 255;
        nd[o + 1] = (ny * 0.5 + 0.5) * 255;
        nd[o + 2] = (0.5 / len + 0.5) * 255;
        nd[o + 3] = 255;
        // licht en schaduw in de groef (licht van linksboven), zoals je een ingehakte letter ziet
        const diep = Math.max(d, l, rr);
        if (diep > 0) {
          const f = Math.min(1.6, Math.max(0.45, 1 + 1.3 * (nx * -0.55 + ny * 0.83))) - 1;
          const m = 1 + f * diep;
          r *= m;
          gg *= m;
          bl *= m;
        }
        k[o] = r;
        k[o + 1] = gg;
        k[o + 2] = bl;
        k[o + 3] = 255;
      }
    }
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

  /* Tekstvak indelen. Alles in pixels. Geeft { tekst, items }: tekst met cx, cy, size (of null),
   * items (symbool, foto) met x, y, b, h.
   * De foto staat in de hoek linksboven of rechtsboven; tekst en symbool staan samen in het midden
   * en schuiven alleen opzij of omlaag als ze de foto zouden raken. */
  function indeling(ctx, spec, vak) {
    const v = spec.versiering || {};
    if (!v.foto) return stroom(ctx, spec, vak);
    const pc = vak.pc, gat = 2.5 * pc;
    let b = v.fotoB * pc, h = v.fotoH * pc;
    const k = Math.min(1, (0.3 * vak.w) / b, (0.5 * vak.h) / h);
    b *= k;
    h *= k;
    const foto = { soort: "foto", naam: "foto", b, h, x: v.fotoPlek === "rechts" ? vak.x + vak.w - b : vak.x, y: vak.y };
    const raakt = (r) => r.x < foto.x + b + gat && r.x + r.b > foto.x - gat && r.y < foto.y + h + gat && r.y + r.h > foto.y - gat;
    const delen = (ind) => {
      const r = ind.items.map((it) => ({ x: it.x, y: it.y, b: it.b, h: it.h }));
      const t = ind.tekst;
      if (t) r.push({ x: t.cx - t.bw / 2, y: t.cy - t.bh / 2, b: t.bw, h: t.bh });
      return r;
    };
    const maat = (ind) => (ind.tekst ? ind.tekst.size : ind.items.reduce((s, it) => s + it.h, 0));
    // eerst het hele vak; raakt dat de foto, dan smaller (aan beide kanten, blijft in het midden), lager of opzij
    let beste = stroom(ctx, spec, vak);
    if (delen(beste).some(raakt)) {
      beste = null;
      // [vak, voorkeur]: liefst in het midden van de steen; alleen opzij als de letters dan duidelijk groter worden
      const rechts = v.fotoPlek === "rechts";
      const opties = [
        [Object.assign({}, vak, { x: vak.x + b + gat, w: vak.w - 2 * (b + gat) }), 1],
        [Object.assign({}, vak, { y: vak.y + h + gat, h: vak.h - h - gat }), 1],
        [Object.assign({}, vak, { x: rechts ? vak.x : vak.x + b + gat, w: vak.w - b - gat }), 0.85],
      ];
      let score = 0;
      opties.forEach(([vk, voorkeur]) => {
        if (vk.w < 4 * pc || vk.h < 4 * pc) return;
        const ind = stroom(ctx, spec, vk);
        if (maat(ind) * voorkeur > score) {
          score = maat(ind) * voorkeur;
          beste = ind;
        }
      });
      if (!beste) beste = stroom(ctx, spec, vak);
    }
    beste.items.push(foto);
    return beste;
  }

  // tekst en symbool samen netjes in het midden van het vak
  function stroom(ctx, spec, vak) {
    const v = spec.versiering || {};
    const pc = vak.pc;
    let gat = 3 * pc;
    const plek = { boven: [], onder: [], links: [], rechts: [] };
    if (v.symbool && self.Symbolen) {
      const h = (v.symboolMaat || 12) * pc;
      const sym = { soort: "symbool", naam: "symbool", id: v.symbool, h, b: h * Symbolen.verhouding(v.symbool) };
      if (v.symboolPlek === "beide") {
        plek.links.push(Object.assign({}, sym, { spiegel: true }));
        plek.rechts.push(Object.assign({}, sym, { naam: "symbool2" }));
      } else (plek[v.symboolPlek] || plek.boven).push(sym);
    }
    const alle = [...plek.links, ...plek.boven, ...plek.onder, ...plek.rechts];
    const rij = (l) => ({ b: l.reduce((t, it) => t + it.b, 0) + gat * Math.max(0, l.length - 1), h: Math.max(0, ...l.map((it) => it.h)) });
    const kolom = (l) => ({ b: Math.max(0, ...l.map((it) => it.b)), h: l.reduce((t, it) => t + it.h, 0) + gat * Math.max(0, l.length - 1) });
    const schaal = (k) => {
      if (k >= 1) return;
      alle.forEach((it) => { it.b *= k; it.h *= k; });
      gat *= k;
    };
    const legRij = (l, cx, cy) => {
      let x = cx - rij(l).b / 2;
      l.forEach((it) => { it.x = x; it.y = cy - it.h / 2; x += it.b + gat; });
    };
    const legKolom = (l, cx, cy) => {
      let y = cy - kolom(l).h / 2;
      l.forEach((it) => { it.x = cx - it.b / 2; it.y = y; y += it.h + gat; });
    };
    const tekst = tekstRegels(spec);
    if (!tekst) {
      // alleen versiering: op een rij in het midden
      if (alle.length) {
        const r = rij(alle);
        schaal(Math.min(vak.w / r.b, vak.h / r.h));
        legRij(alle, vak.x + vak.w / 2, vak.y + vak.h / 2);
      }
      return { tekst: null, items: alle };
    }
    // versiering mag samen niet meer dan ongeveer de helft van het vak innemen
    let B = rij(plek.boven), O = rij(plek.onder), Li = kolom(plek.links), Re = kolom(plek.rechts);
    let k = 1;
    if (B.h + O.h > 0) k = Math.min(k, (0.55 * vak.h) / (B.h + O.h));
    if (Li.b + Re.b > 0) k = Math.min(k, (0.5 * vak.w) / (Li.b + Re.b));
    [B, O].forEach((r) => { if (r.b) k = Math.min(k, vak.w / r.b); });
    [Li, Re].forEach((c) => { if (c.h) k = Math.min(k, (0.9 * vak.h) / c.h); });
    schaal(k);
    B = rij(plek.boven); O = rij(plek.onder); Li = kolom(plek.links); Re = kolom(plek.rechts);
    const tw = vak.w - (Li.b ? Li.b + gat : 0) - (Re.b ? Re.b + gat : 0);
    const th = vak.h - (B.h ? B.h + gat : 0) - (O.h ? O.h + gat : 0);
    pasTekst(ctx, tekst, tw, th, pc);
    // alles samen in het midden van het vak
    const midH = Math.max(tekst.bh, Li.h, Re.h);
    const totH = (B.h ? B.h + gat : 0) + midH + (O.h ? O.h + gat : 0);
    const cx = vak.x + vak.w / 2;
    let y = vak.y + (vak.h - totH) / 2;
    if (B.h) {
      legRij(plek.boven, cx, y + B.h / 2);
      y += B.h + gat;
    }
    const my = y + midH / 2;
    let x = cx - ((Li.b ? Li.b + gat : 0) + tekst.bw + (Re.b ? Re.b + gat : 0)) / 2;
    if (Li.b) {
      legKolom(plek.links, x + Li.b / 2, my);
      x += Li.b + gat;
    }
    tekst.cx = x + tekst.bw / 2;
    tekst.cy = my;
    x += tekst.bw + gat;
    if (Re.b) legKolom(plek.rechts, x + Re.b / 2, my);
    if (O.h) legRij(plek.onder, cx, y + midH + gat + O.h / 2);
    return { tekst, items: alle };
  }

  // de regels tekst (lege regels boven en onder weg); null als er geen tekst is
  function tekstRegels(spec) {
    const t = spec.tekst;
    if (!t) return null;
    const regels = t.regels.map((r) => r.trimEnd());
    while (regels.length && !regels[regels.length - 1].trim()) regels.pop();
    while (regels.length && !regels[0].trim()) regels.shift();
    if (!regels.length) return null;
    return { regels, font: LETTERTYPES[t.type] || LETTERTYPES.klassiek, lh: t.type === "sierlijk" ? 1.35 : 1.28 };
  }
  // grootte: alles moet in b × h passen, en letters niet hoger dan ± 7 cm
  function pasTekst(ctx, t, b, h, pc) {
    let size = Math.min(h / (t.regels.length * t.lh), 7 * pc);
    ctx.font = `${size}px ${t.font}`;
    const breedste = Math.max(...t.regels.map((r) => ctx.measureText(r).width), 1);
    if (breedste > b) size *= b / breedste;
    size = Math.max(size, 6);
    ctx.font = `${size}px ${t.font}`;
    t.size = size;
    t.bw = Math.min(b, Math.max(...t.regels.map((r) => ctx.measureText(r).width), 1));
    t.bh = t.regels.length * size * t.lh;
  }
  // letters wit tekenen (het masker)
  function tekstTeken(ctx, t) {
    ctx.font = `${t.size}px ${t.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const y0 = t.cy - t.bh / 2 + (t.size * t.lh) / 2;
    t.regels.forEach((r, i) => ctx.fillText(r, t.cx, y0 + i * t.size * t.lh));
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

  return { el, zet, kijk, foto, teken, scene, renderer, set bijSchuif(f) { bijSchuif = f; } };
}

// verschuiving zo beperken dat het vak (cm, met W × H van de plaat) op de plaat blijft
function klem(v, [dx, dy]) {
  return [
    Math.min(v.W - v.b - v.x, Math.max(-v.x, dx)),
    Math.min(v.H - v.h - v.y, Math.max(-v.y, dy)),
  ];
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

// uv's van three.js-vormen (0..1) omrekenen naar ongeveer centimeters, zoals de steentextuur verwacht
function cmUv(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
}

// ligt punt (x, y) binnen de veelhoek? (straal naar rechts, tel de snijpunten)
function binnen(veelhoek, x, y) {
  let in_ = false;
  for (let i = 0, j = veelhoek.length - 1; i < veelhoek.length; j = i++) {
    const [xi, yi] = veelhoek[i], [xj, yj] = veelhoek[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) in_ = !in_;
  }
  return in_;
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
