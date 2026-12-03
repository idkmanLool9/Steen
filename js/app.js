/* Grafmonument samenstellen: letterplaat → onderbouw → steensoort → overzicht.
 * Alles draait in de browser; ontwerpen worden alleen in de opslag van deze iPad (localStorage) bewaard. */
(function () {
  "use strict";

  const C = self.CATALOGUS;
  const VORMEN = self.VORMEN || { modellen: {}, onderbouw: {} };
  const KLEUREN = self.STEENKLEUREN || {};
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const modelById = new Map(C.modellen.map((m) => [m.id, m]));
  const baseById = new Map(C.onderbouw.map((o) => [o.id, o]));
  const steenById = new Map(C.stenen.map((s) => [s.id, s]));
  const serieById = new Map(C.series.map((s) => [s.id, s]));
  const stenen = [...C.stenen].sort((a, b) => a.naam.localeCompare(b.naam, "nl"));
  const landen = Object.entries(C.stenen.reduce((acc, s) => ((acc[s.land] = (acc[s.land] || 0) + 1), acc), {}))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "nl"))
    .map(([land]) => land);

  const STAPPEN = ["letterplaat", "onderbouw", "steen", "overzicht"];
  const STAP_NAAM = { letterplaat: "Letterplaat", onderbouw: "Onderbouw", steen: "Steensoort", overzicht: "Overzicht" };
  const KEY = { ontwerpen: "grafmonument.ontwerpen", huidig: "grafmonument.huidig", lijstje: "grafmonument.lijstje", stap: "grafmonument.stap", bedrijf: "grafmonument.bedrijf" };

  const ICON = {
    star: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>',
    zoom: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
  };

  /* ---------- Opslag ---------- */
  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v ? JSON.parse(v) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        toast("Bewaren op deze iPad lukt niet (" + e.name + ").");
      }
    },
  };

  function nieuwOntwerp() {
    return {
      id: "o" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      aangemaakt: new Date().toISOString(),
      gewijzigd: null,
      model: null,
      onderbouw: null, // "1".."48" of "geen"
      steen: { letterplaat: null, onderbouw: null, zelfde: true },
      gegevens: { klant: "", telefoon: "", email: "", overledene: "", begraafplaats: "", graf: "enkel", tekst: "", maten: "", afspraken: "" },
      maten: {}, // alleen maten die met de hand zijn aangepast; de rest volgt uit de tekening (zie maten())
      letters: { kleur: "goud", type: "klassiek" },
      versiering: {
        symbool: null, symboolPlek: "boven", symboolMaat: 12,
        foto: null, fotoMaat: "9x12", fotoPlek: "links", fotoZw: false,
        vaas: "", lantaarn: "", accMateriaal: "brons",
        schuif: {}, // zelf versleept op de steen: { tekst|symbool|symbool2|foto: [dx, dy] } in cm
      },
    };
  }

  // Ontwerpen van een eerdere versie van de app missen nieuwere velden.
  function aanvullen(o) {
    const leeg = nieuwOntwerp();
    o.gegevens = Object.assign({}, leeg.gegevens, o.gegevens);
    o.steen = Object.assign({}, leeg.steen, o.steen);
    o.maten = Object.assign({}, o.maten);
    o.letters = Object.assign({}, leeg.letters, o.letters);
    o.versiering = Object.assign({}, leeg.versiering, o.versiering);
    // de foto staat in een hoek: links- of rechtsboven (vroeger ook boven of naast de tekst)
    if (o.versiering.fotoPlek !== "rechts") o.versiering.fotoPlek = "links";
    o.versiering.schuif = Object.assign({}, o.versiering.schuif);
    return o;
  }

  let ontwerpen = store.get(KEY.ontwerpen, []).map(aanvullen);
  let ontwerp = ontwerpen.find((o) => o.id === store.get(KEY.huidig, null)) || nieuwOntwerp();
  let lijstje = Object.assign({ model: [], onderbouw: [] }, store.get(KEY.lijstje, {}));

  /* Eigen bedrijfsgegevens voor op de afdruk. Standaard die van het klooster; aanpassen kan op de iPad zelf. */
  const BEDRIJF_VELDEN = [
    ["naam", "Bedrijfsnaam", "text", true], ["adres", "Straat en huisnummer"], ["plaats", "Postcode en plaats"],
    ["telefoon", "Telefoon", "tel"], ["email", "E-mail", "email"],
    ["website", "Website", "url"], ["kvk", "KvK-nummer"], ["btw", "Btw-nummer"], ["iban", "IBAN"],
  ];
  const STANDAARD_BEDRIJF = {
    naam: "Syrisch-Orthodoxe Kerk van Antiochië", adres: "Glanerbrugstraat 33", plaats: "7585 PK Glane",
    telefoon: "+31 6 39326795", email: "monastery@morephrem.com", website: "www.morephrem.com",
    kvk: "58679561", btw: "", iban: "", logo: "img/logo.jpg",
  };
  const bedrijf = Object.assign({}, STANDAARD_BEDRIJF, store.get(KEY.bedrijf, {}));
  delete bedrijf.geldig; // uit een eerdere versie (offertenummers)
  delete bedrijf.teller;
  const heeftBedrijf = () => !!(bedrijf.naam.trim() || bedrijf.logo);

  const ui = {
    stap: STAPPEN.includes(store.get(KEY.stap, "")) ? store.get(KEY.stap, "") : "letterplaat",
    serie: "alle",
    zoek: "",
    alleenLijstje: { model: false, onderbouw: false },
    steenDoel: "letterplaat",
    steenZoek: "",
    land: "alle",
    lightbox: null, // { soort, ids, index }
  };

  function heeftInhoud(o) {
    return !!(o.model || o.onderbouw || o.steen.letterplaat || o.steen.onderbouw || o.versiering.symbool || o.versiering.foto ||
      Object.entries(o.gegevens).some(([k, v]) => k !== "graf" && String(v).trim()));
  }

  function bewaar() {
    ontwerp.gewijzigd = new Date().toISOString();
    const i = ontwerpen.findIndex((o) => o.id === ontwerp.id);
    if (heeftInhoud(ontwerp)) {
      if (i >= 0) ontwerpen[i] = ontwerp;
      else ontwerpen.unshift(ontwerp);
    } else if (i >= 0) {
      ontwerpen.splice(i, 1);
    }
    store.set(KEY.ontwerpen, ontwerpen);
    store.set(KEY.huidig, ontwerp.id);
    $("#ontwerpen-count").textContent = ontwerpen.length;
  }

  /* ---------- Afgeleide gegevens ---------- */
  function steenVoor(deel, o = ontwerp) {
    const id = deel === "onderbouw" && o.steen.zelfde ? o.steen.letterplaat : o.steen[deel];
    return id ? steenById.get(id) : null;
  }
  const modelLabel = (m) => m.label || m.id;
  const heeftOnderbouw = (o = ontwerp) => o.onderbouw && o.onderbouw !== "geen";

  function stapKlaar(stap) {
    if (stap === "letterplaat") return !!ontwerp.model;
    if (stap === "onderbouw") return !!ontwerp.onderbouw;
    if (stap === "steen") return !!steenVoor("letterplaat") && (!heeftOnderbouw() || !!steenVoor("onderbouw"));
    return false;
  }

  function titelVan(o) {
    const g = o.gegevens;
    return g.overledene.trim() || g.klant.trim() || "Ontwerp zonder naam";
  }

  function datum(iso) {
    try {
      return new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
    } catch (e) {
      return iso;
    }
  }

  /* ---------- Maten ---------- */
  const MAATVELDEN = [
    ["graflengte", "Lengte"], ["grafbreedte", "Breedte"],
    ["plaatBreedte", "Breedte"], ["plaatHoogte", "Hoogte"], ["plaatDikte", "Dikte"],
    ["sokkelHoogte", "Hoogte"], ["sokkelDiepte", "Diepte"],
    ["onderbouwHoogte", "Hoogte"],
  ];
  const GRAFMAAT = { enkel: [200, 100], dubbel: [200, 200], anders: [200, 100] };
  const rond = (x) => Math.round(x);

  function plaatVorm(o = ontwerp) {
    return (o.model && VORMEN.modellen[o.model]) || null;
  }
  function onderbouwVorm(o = ontwerp) {
    return (heeftOnderbouw(o) && VORMEN.onderbouw[o.onderbouw]) || null;
  }
  // breedte en hoogte van de letterplaat in de eenheden van de tekening (1000 = breedte sokkel)
  function plaatOmvang(vm) {
    let a = Infinity, b = -Infinity, h = 0;
    vm.vormen.forEach((v) => v.rand.forEach(([x, y]) => { a = Math.min(a, x); b = Math.max(b, x); h = Math.max(h, y); }));
    return { b: b - a, h };
  }

  /* Alle maten in cm: wat met de hand is ingevuld, anders afgeleid uit de tekeningen in de folder.
   * Uitgangspunt: de sokkel is zo breed als het graf; de letterplaat heeft de verhoudingen van de tekening. */
  function maten(o = ontwerp) {
    const eigen = o.maten || {};
    const auto = {}, w = {};
    const zet = (k, v) => {
      auto[k] = v;
      const e = +eigen[k];
      w[k] = eigen[k] != null && eigen[k] !== "" && e > 0 ? e : v;
    };
    const [L, B] = GRAFMAAT[o.gegevens.graf] || GRAFMAAT.enkel;
    zet("graflengte", L);
    zet("grafbreedte", B);
    const pv = plaatVorm(o), ob = onderbouwVorm(o);
    const f = w.grafbreedte / 100;
    if (pv) {
      const om = plaatOmvang(pv);
      zet("plaatBreedte", rond(om.b * 0.1 * f));
      zet("plaatHoogte", rond(om.h * 0.1 * Math.sqrt(f)));
    } else {
      zet("plaatBreedte", rond(0.8 * w.grafbreedte));
      zet("plaatHoogte", 70);
    }
    zet("plaatDikte", 8);
    zet("onderbouwHoogte", ob ? 12 : 0);
    const sokkelTekening = pv ? Math.min(20, Math.max(8, rond(pv.sokkel.hoogte * 0.1))) : 10;
    zet("sokkelHoogte", ob ? Math.max(sokkelTekening, w.onderbouwHoogte + 3) : sokkelTekening);
    zet("sokkelDiepte", ob ? Math.max(12, rond((ob.balk / ob.lengte) * w.graflengte)) : 25);
    w.sokkelBreedte = w.grafbreedte;
    w.totaal = w.sokkelHoogte + (pv ? w.plaatHoogte : 0);
    return { auto, w, eigen };
  }

  function kleurVan(steen) {
    return (steen && KLEUREN[steen.id]) || { p: "korrel", k: 0.5, c: [["#8d8a85", 0.5], ["#b3afa8", 0.3], ["#45433f", 0.2]] };
  }

  /* Alles wat het 3D-voorbeeld nodig heeft. */
  function spec3d() {
    const { w } = maten();
    const pv = plaatVorm(), ob = onderbouwVorm();
    const m = ontwerp.model && modelById.get(ontwerp.model);
    let plaat = null;
    if (pv && m) {
      const om = plaatOmvang(pv);
      plaat = Object.assign({}, pv, { img: m.img, kx: w.plaatBreedte / om.b, ky: w.plaatHoogte / om.h });
    }
    return {
      plaat,
      onderbouw: ob,
      maten: {
        L: w.graflengte, B: w.grafbreedte, plaatB: w.plaatBreedte, plaatH: w.plaatHoogte, dikte: w.plaatDikte,
        sokkelH: w.sokkelHoogte, sokkelD: w.sokkelDiepte, sokkelB: w.sokkelBreedte, obH: w.onderbouwHoogte,
      },
      steenPlaat: kleurVan(steenVoor("letterplaat")),
      steenOnder: kleurVan(steenVoor("onderbouw") || steenVoor("letterplaat")),
      tekst: { regels: ontwerp.gegevens.tekst.split("\n"), kleur: ontwerp.letters.kleur, type: ontwerp.letters.type },
      versiering: versieringSpec(),
    };
  }
  function versieringSpec(o = ontwerp) {
    const v = o.versiering;
    const [fotoB, fotoH] = (FOTO_MAAT[v.fotoMaat] ? v.fotoMaat : "9x12").split("x").map(Number);
    return {
      symbool: v.symbool, symboolPlek: v.symboolPlek, symboolMaat: +v.symboolMaat || 12,
      foto: v.foto, fotoB, fotoH, fotoPlek: v.fotoPlek, fotoZw: !!v.fotoZw,
      vaas: v.vaas, lantaarn: v.lantaarn, accMateriaal: v.accMateriaal,
      schuif: Object.assign({}, v.schuif),
    };
  }

  /* Maatschets: vooraanzicht en bovenaanzicht met maatlijnen (SVG, ook scherp op papier). */
  function maatlijn(x1, y1, x2, y2, tekst, kant) {
    // kant: "boven" | "onder" | "links" | "rechts" — waar de tekst staat
    const t = 5;
    const hor = Math.abs(y2 - y1) < Math.abs(x2 - x1);
    const tick = (x, y) => `<line x1="${x - t}" y1="${y + t}" x2="${x + t}" y2="${y - t}"/>`;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    let tx = mx, ty = my, anchor = "middle", rot = "";
    if (hor) ty = kant === "onder" ? my + 15 : my - 6;
    else {
      tx = kant === "links" ? mx - 7 : mx + 7;
      ty = my;
      rot = ` transform="rotate(-90 ${tx} ${ty})"`;
      ty = my;
      tx = kant === "links" ? mx - 6 : mx + 15;
    }
    return `<g class="ml"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>${tick(x1, y1)}${tick(x2, y2)}
      <text x="${tx}" y="${ty}" text-anchor="${anchor}"${hor ? "" : ` transform="rotate(-90 ${tx} ${ty})"`}>${tekst}</text></g>`;
  }
  const pad = (punten, f) => "M" + punten.map((p) => f(p).map((v) => v.toFixed(1)).join(",")).join("L") + "Z";

  function schetsVoor() {
    const { w } = maten();
    const pv = plaatVorm();
    const lp = steenVoor("letterplaat"), ob = steenVoor("onderbouw");
    const kLp = SteenTextuur.gemiddeld(kleurVan(lp));
    const kSok = SteenTextuur.gemiddeld(kleurVan(onderbouwVorm() ? ob || lp : lp));
    const W = 360, H = 300, marge = 46;
    const breed = Math.max(w.sokkelBreedte, w.plaatBreedte), hoog = w.totaal || w.sokkelHoogte;
    const s = Math.min((W - 2 * marge) / breed, (H - 2 * marge) / hoog);
    const ox = W / 2, oy = H - marge + 6;
    const X = (x) => ox + x * s, Y = (y) => oy - y * s;
    let plaat = "", maatl = "";
    if (pv) {
      const om = plaatOmvang(pv);
      const kx = w.plaatBreedte / om.b, ky = w.plaatHoogte / om.h;
      const f = ([u, v]) => [X(u * kx), Y(w.sokkelHoogte + v * ky)];
      const d = pv.vormen.map((vm) => pad(vm.rand, f) + vm.gaten.map((g) => pad(g, f)).join("")).join("");
      plaat = `<path d="${d}" fill="${kLp}" fill-rule="evenodd" class="vorm"/>`;
      let a = Infinity, b = -Infinity;
      pv.vormen.forEach((vm) => vm.rand.forEach(([u]) => { a = Math.min(a, u * kx); b = Math.max(b, u * kx); }));
      const top = Y(w.totaal);
      maatl += maatlijn(X(a), top - 14, X(b), top - 14, w.plaatBreedte, "boven");
      maatl += maatlijn(X(breed / 2) + 16, Y(w.sokkelHoogte), X(breed / 2) + 16, top, w.plaatHoogte, "rechts");
      maatl += maatlijn(X(-breed / 2) - 16, Y(0), X(-breed / 2) - 16, top, w.totaal, "links");
    }
    const sokkel = `<rect x="${X(-w.sokkelBreedte / 2)}" y="${Y(w.sokkelHoogte)}" width="${w.sokkelBreedte * s}" height="${w.sokkelHoogte * s}" fill="${kSok}" class="vorm"/>`;
    maatl += maatlijn(X(breed / 2) + 16, Y(0), X(breed / 2) + 16, Y(w.sokkelHoogte), w.sokkelHoogte, "rechts");
    maatl += maatlijn(X(-w.sokkelBreedte / 2), Y(0) + 14, X(w.sokkelBreedte / 2), Y(0) + 14, w.sokkelBreedte, "onder");
    return `<svg class="schets-svg" viewBox="0 0 ${W} ${H + 8}" role="img" aria-label="Vooraanzicht met maten">
      <line x1="10" x2="${W - 10}" y1="${Y(0)}" y2="${Y(0)}" class="maaiveld"/>
      ${sokkel}${plaat}${maatl}</svg>`;
  }

  function schetsBoven() {
    const { w } = maten();
    const ob = onderbouwVorm();
    const lp = steenVoor("letterplaat");
    const kOb = SteenTextuur.gemiddeld(kleurVan(steenVoor("onderbouw") || lp));
    const kLp = SteenTextuur.gemiddeld(kleurVan(lp));
    const W = 300, H = 380, marge = 42;
    const L = w.graflengte, B = w.grafbreedte;
    const s = Math.min((W - 2 * marge) / B, (H - 2 * marge) / L);
    const ox = W / 2, oy = marge;
    const X = (x) => ox + x * s, Z = (z) => oy + z * s;
    let inhoud = `<rect x="${X(-B / 2)}" y="${Z(0)}" width="${B * s}" height="${L * s}" class="grafmaat"/>`;
    if (ob) {
      const f = ([u, v]) => [X(((u - 500) / 1000) * B), Z((v / ob.lengte) * L)];
      const balk = (ob.balk / ob.lengte) * L;
      inhoud += `<rect x="${X(-B / 2)}" y="${Z(balk)}" width="${B * s}" height="${(L - balk) * s}" class="grind"/>`;
      inhoud += `<path d="${ob.vormen.map((vm) => pad(vm.rand, f) + vm.gaten.map((g) => pad(g, f)).join("")).join("")}" fill="${kOb}" fill-rule="evenodd" class="vorm"/>`;
    }
    const sokKleur = ob ? kOb : kLp;
    inhoud += `<rect x="${X(-w.sokkelBreedte / 2)}" y="${Z(0)}" width="${w.sokkelBreedte * s}" height="${w.sokkelDiepte * s}" fill="${sokKleur}" class="vorm"/>`;
    if (plaatVorm()) {
      const z0 = w.sokkelDiepte / 2 - w.plaatDikte / 2;
      inhoud += `<rect x="${X(-w.plaatBreedte / 2)}" y="${Z(z0)}" width="${w.plaatBreedte * s}" height="${Math.max(1.5, w.plaatDikte * s)}" fill="${kLp}" class="vorm plaat"/>`;
    }
    inhoud += maatlijn(X(-B / 2), Z(0) - 14, X(B / 2), Z(0) - 14, B, "boven");
    inhoud += maatlijn(X(B / 2) + 16, Z(0), X(B / 2) + 16, Z(L), L, "rechts");
    inhoud += maatlijn(X(-B / 2) - 16, Z(0), X(-B / 2) - 16, Z(w.sokkelDiepte), w.sokkelDiepte, "links");
    return `<svg class="schets-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bovenaanzicht met maten">${inhoud}
      <text x="${X(0)}" y="${Z(L) + 18}" text-anchor="middle" class="label">voeteneind</text></svg>`;
  }

  /* Zijaanzicht (van rechts): hoofdeinde links, voeteneind rechts. */
  function schetsZij() {
    const { w } = maten();
    const pv = plaatVorm(), ob = onderbouwVorm();
    const lp = steenVoor("letterplaat");
    const kLp = SteenTextuur.gemiddeld(kleurVan(lp));
    const kOb = SteenTextuur.gemiddeld(kleurVan(steenVoor("onderbouw") || lp));
    const W = 360, H = 300, marge = 54;
    const lang = ob ? w.graflengte : Math.max(w.sokkelDiepte, 30);
    const hoog = Math.max(w.totaal, w.onderbouwHoogte, 10);
    const s = Math.min((W - 2 * marge) / lang, (H - 2 * marge) / hoog);
    const ox = (W - lang * s) / 2, oy = H - marge + 6;
    const Z = (z) => ox + z * s, Y = (y) => oy - y * s;
    const blok = (z0, z1, h0, h1, kleur) => `<rect x="${Z(z0)}" y="${Y(h1)}" width="${(z1 - z0) * s}" height="${Math.max(1, (h1 - h0) * s)}" fill="${kleur}" class="vorm"/>`;
    let inhoud = "", maatl = "";
    // links: sokkelhoogte (binnen) en totale hoogte (buiten); rechts: onderbouw; boven: dikte; onder: diepte en lengte
    if (ob) {
      inhoud += blok(w.sokkelDiepte, w.graflengte, 0, w.onderbouwHoogte, kOb);
      maatl += maatlijn(Z(w.graflengte) + 14, Y(0), Z(w.graflengte) + 14, Y(w.onderbouwHoogte), w.onderbouwHoogte, "rechts");
      maatl += maatlijn(Z(0), Y(0) + 34, Z(w.graflengte), Y(0) + 34, w.graflengte, "onder");
    }
    inhoud += blok(0, w.sokkelDiepte, 0, w.sokkelHoogte, ob ? kOb : kLp);
    maatl += maatlijn(Z(0) - 14, Y(0), Z(0) - 14, Y(w.sokkelHoogte), w.sokkelHoogte, "links");
    if (pv) {
      const z0 = w.sokkelDiepte / 2 - w.plaatDikte / 2;
      inhoud += blok(z0, z0 + w.plaatDikte, w.sokkelHoogte, w.totaal, kLp);
      const top = Y(w.totaal);
      maatl += maatlijn(Z(z0), top - 14, Z(z0 + w.plaatDikte), top - 14, w.plaatDikte, "boven");
      maatl += maatlijn(Z(0) - 34, Y(0), Z(0) - 34, top, w.totaal, "links");
    }
    maatl += maatlijn(Z(0), Y(0) + 14, Z(w.sokkelDiepte), Y(0) + 14, w.sokkelDiepte, "onder");
    return `<svg class="schets-svg" viewBox="0 0 ${W} ${H + (ob ? 30 : 8)}" role="img" aria-label="Zijaanzicht met maten">
      <line x1="10" x2="${W - 10}" y1="${Y(0)}" y2="${Y(0)}" class="maaiveld"/>
      ${inhoud}${maatl}
      ${ob ? `<text x="${Z(0)}" y="${Y(0) + 64}" class="label">hoofdeinde</text>
      <text x="${Z(w.graflengte)}" y="${Y(0) + 64}" text-anchor="end" class="label">voeteneind</text>` : ""}</svg>`;
  }

  /* ---------- 3D-voorbeeld ---------- */
  let v3d = null, v3dLaden = null, laatsteFoto = null, laatsteVoor = null;
  function toon3d() {
    const plek = $("#v3d-plek");
    if (!plek) return;
    if (!plaatVorm() && !onderbouwVorm()) {
      plek.innerHTML = `<div class="v3d-leeg">Kies een letterplaat om het voorbeeld te zien.</div>`;
      return;
    }
    if (!v3dLaden) {
      v3dLaden = import(new URL("js/voorbeeld3d.js", document.baseURI).href)
        .then((mod) => {
          v3d = mod.maakVoorbeeld();
          // gedraaid of gezoomd: de foto op het afdrukvel straks ook zo
          ["pointerup", "wheel"].forEach((n) => v3d.el.addEventListener(n, () => renderPrint(), { passive: true }));
          // tekst, symbool of foto op de steen versleept
          v3d.bijSchuif = (schuif) => {
            ontwerp.versiering.schuif = schuif;
            versieringVeranderd();
          };
          return v3d;
        })
        .catch((e) => {
          console.warn("3D niet beschikbaar", e);
          return null;
        });
    }
    v3dLaden.then((v) => {
      const plekNu = $("#v3d-plek");
      if (!plekNu) return;
      if (!v) {
        plekNu.innerHTML = `<div class="v3d-leeg">Het 3D-voorbeeld werkt niet op dit apparaat. De maatschets hieronder klopt wel.</div>`;
        return;
      }
      if (v.el.parentNode !== plekNu) {
        plekNu.innerHTML = "";
        plekNu.appendChild(v.el);
      }
      v.zet(spec3d());
    });
  }
  let v3dTimer;
  function ververs3d(direct) {
    clearTimeout(v3dTimer);
    const doe = () => {
      if (v3d && $("#v3d-plek")) v3d.zet(spec3d(), !direct);
      const sv = $("#schets-voor"), sb = $("#schets-boven"), sz = $("#schets-zij");
      if (sz) sz.innerHTML = schetsZij();
      if (sv) sv.innerHTML = schetsVoor();
      if (sb) sb.innerHTML = schetsBoven();
    };
    if (direct) doe();
    else v3dTimer = setTimeout(doe, 250);
  }
  function foto3d() {
    if (v3d && v3d.el.isConnected) {
      try {
        // verhoudingen zoals op het afdrukvel (groot 3 : 2, voorkant vierkant)
        laatsteFoto = v3d.foto(null, 1500, 1000);
        laatsteVoor = plaatVorm() ? v3d.foto("voor", 1000, 1000) : null;
      } catch (e) {
        /* geen foto, dan alleen de schets */
      }
    }
    return laatsteFoto;
  }

  /* ---------- Weergave ---------- */
  function render() {
    document.querySelectorAll(".step").forEach((b) => {
      const s = b.dataset.step;
      b.classList.toggle("active", s === ui.stap);
      b.classList.toggle("done", stapKlaar(s));
      b.setAttribute("aria-current", s === ui.stap ? "step" : "false");
    });
    const view = $("#view");
    if (ui.stap === "letterplaat") view.innerHTML = viewLetterplaat();
    else if (ui.stap === "onderbouw") view.innerHTML = viewOnderbouw();
    else if (ui.stap === "steen") view.innerHTML = viewSteen();
    else view.innerHTML = viewOverzicht();
    renderSummary();
    renderPrint();
    if (ui.stap === "overzicht") toon3d();
    if (ui.stap === "steen") vulStalen();
  }

  /* Staaltjes van de steensoorten: een paar per beeldje maken, zodat de iPad niet hapert. */
  function vulStalen() {
    const leeg = [...document.querySelectorAll("[data-staal]:not(.klaar)")];
    const stap = () => {
      const t0 = performance.now();
      while (leeg.length && performance.now() - t0 < 12) {
        const el = leeg.shift();
        if (!el.isConnected) continue;
        el.style.backgroundImage = `url(${SteenTextuur.staal(kleurVan(steenById.get(el.dataset.staal)))})`;
        el.classList.add("klaar");
      }
      if (leeg.length) requestAnimationFrame(stap);
    };
    requestAnimationFrame(stap);
  }

  function gaNaar(stap) {
    ui.stap = stap;
    store.set(KEY.stap, stap);
    render();
    window.scrollTo(0, 0);
  }

  /* Letterplaat */
  function modelItems() {
    let items = C.modellen;
    if (ui.serie !== "alle") items = items.filter((m) => m.serie === ui.serie);
    if (ui.alleenLijstje.model) items = items.filter((m) => lijstje.model.includes(m.id));
    if (ui.zoek) items = items.filter((m) => m.id.startsWith(ui.zoek));
    return items;
  }

  function viewLetterplaat() {
    const chips = [`<button class="chip ${ui.serie === "alle" ? "on" : ""}" data-serie="alle" aria-pressed="${ui.serie === "alle"}">Alle</button>`]
      .concat(C.series.map((s) => `<button class="chip ${ui.serie === s.id ? "on" : ""}" data-serie="${s.id}" aria-pressed="${ui.serie === s.id}">${s.id}</button>`))
      .join("");
    return `
      <div class="toolbar">
        <div class="chips" role="group" aria-label="Serie">${chips}</div>
        <div class="toolbar-right">
          <input class="search" id="zoek-model" type="search" inputmode="numeric" pattern="[0-9]*" autocomplete="off"
            placeholder="Nummer…" value="${esc(ui.zoek)}" aria-label="Zoek op modelnummer">
          <button class="btn ghost ${ui.alleenLijstje.model ? "on" : ""}" data-act="toon-lijstje" data-soort="model" aria-pressed="${ui.alleenLijstje.model}">
            ${ICON.star} Lijstje <span class="badge">${lijstje.model.length}</span></button>
          <button class="btn ghost" data-act="voorbeelden">Voorbeelden</button>
        </div>
      </div>
      <p class="hint" id="model-hint">${modelHint()}</p>
      <div class="grid models" id="model-grid">${modelGrid()}</div>`;
  }

  function modelHint() {
    const n = modelItems().length;
    const s = serieById.get(ui.serie);
    const wat = s ? `<b>${esc(s.naam)}</b> · ${esc(s.omschrijving)} · ` : "";
    const lijst = ui.alleenLijstje.model ? "alleen modellen op het lijstje · " : "";
    return `${wat}${lijst}${n} ${n === 1 ? "model" : "modellen"}. Tik op een model om het te kiezen, op ${ICON.star.replace('class="icon"', 'class="icon" style="width:15px;height:15px;vertical-align:-2px"')} om het op het lijstje te zetten.`;
  }

  function modelGrid() {
    const items = modelItems();
    if (!items.length) {
      return `<div class="empty">${ui.alleenLijstje.model && !lijstje.model.length
        ? "Het lijstje is nog leeg. Tik op de ster bij een model om het te bewaren."
        : "Geen modellen gevonden."}</div>`;
    }
    return items.map((m) => tile("model", m.id, m.img, modelLabel(m), ontwerp.model === m.id, lijstje.model.includes(m.id))).join("");
  }

  function tile(soort, id, img, label, gekozen, fav) {
    return `
      <div class="tile ${gekozen ? "selected" : ""}" data-soort="${soort}" data-id="${esc(id)}">
        <button class="tile-main" data-act="kies" aria-pressed="${gekozen}" aria-label="${soort === "model" ? "Model" : "Onderbouw"} ${esc(label)}">
          <span class="tile-img"><img src="${img}" alt="" decoding="async"></span>
          <span class="tile-label">${esc(label)}</span>
        </button>
        <button class="tile-fav ${fav ? "on" : ""}" data-act="fav" aria-pressed="${fav}" aria-label="Op lijstje">${ICON.star}</button>
        <button class="tile-zoom" data-act="zoom" aria-label="Groot bekijken">${ICON.zoom}</button>
      </div>`;
  }

  /* Onderbouw */
  function baseItems() {
    let items = C.onderbouw;
    if (ui.alleenLijstje.onderbouw) items = items.filter((o) => lijstje.onderbouw.includes(o.id));
    return items;
  }

  function viewOnderbouw() {
    const items = baseItems();
    const geen = ontwerp.onderbouw === "geen";
    const tiles = items.map((o) => tile("onderbouw", o.id, o.img, o.id, ontwerp.onderbouw === o.id, lijstje.onderbouw.includes(o.id))).join("");
    return `
      <div class="toolbar">
        <h1 class="view-title">Onderbouw · enkel graf</h1>
        <div class="toolbar-right">
          <button class="btn ghost ${ui.alleenLijstje.onderbouw ? "on" : ""}" data-act="toon-lijstje" data-soort="onderbouw" aria-pressed="${ui.alleenLijstje.onderbouw}">
            ${ICON.star} Lijstje <span class="badge">${lijstje.onderbouw.length}</span></button>
        </div>
      </div>
      <p class="hint">48 ontwerpen, van bovenaf gezien (letterplaat aan de bovenkant). Voor een dubbel graf staan nog geen ontwerpen in de folder; noteer die wens bij het overzicht.</p>
      <div class="grid bases">
        <div class="tile none ${geen ? "selected" : ""}" data-soort="onderbouw" data-id="geen">
          <button class="tile-main" data-act="kies" aria-pressed="${geen}">
            <span class="tile-img">Geen onderbouw<br>(alleen letterplaat)</span>
            <span class="tile-label">Geen</span>
          </button>
        </div>
        ${tiles || `<div class="empty">Het lijstje is nog leeg. Tik op de ster bij een onderbouw om hem te bewaren.</div>`}
      </div>`;
  }

  /* Steensoort */
  function steenItems() {
    const q = ui.steenZoek.trim().toLowerCase();
    return stenen.filter((s) => {
      if (ui.land !== "alle" && s.land !== ui.land) return false;
      if (!q) return true;
      return [s.naam, s.land, ...s.ook].some((t) => t.toLowerCase().includes(q));
    });
  }

  function viewSteen() {
    const metOnderbouw = heeftOnderbouw();
    if (!metOnderbouw || ontwerp.steen.zelfde) ui.steenDoel = "letterplaat";
    const lp = steenVoor("letterplaat"), ob = steenVoor("onderbouw");
    const seg = metOnderbouw && !ontwerp.steen.zelfde
      ? `<div class="seg" role="group" aria-label="Steen kiezen voor">
          <button data-doel="letterplaat" class="${ui.steenDoel === "letterplaat" ? "on" : ""}" aria-pressed="${ui.steenDoel === "letterplaat"}">Letterplaat<small>${lp ? esc(lp.naam) : "nog kiezen"}</small></button>
          <button data-doel="onderbouw" class="${ui.steenDoel === "onderbouw" ? "on" : ""}" aria-pressed="${ui.steenDoel === "onderbouw"}">Onderbouw<small>${ob ? esc(ob.naam) : "nog kiezen"}</small></button>
        </div>`
      : `<h1 class="view-title">${metOnderbouw ? "Steensoort voor letterplaat en onderbouw" : "Steensoort"}</h1>`;
    const zelfde = metOnderbouw
      ? `<label class="check"><input type="checkbox" id="zelfde" ${ontwerp.steen.zelfde ? "checked" : ""}> Onderbouw in dezelfde steen</label>`
      : "";
    const chips = ["alle", ...landen].map((l) =>
      `<button class="chip ${ui.land === l ? "on" : ""}" data-land="${esc(l)}" aria-pressed="${ui.land === l}">${l === "alle" ? "Alle landen" : esc(l)}</button>`).join("");
    return `
      <div class="toolbar">
        ${seg}
        ${zelfde}
        <div class="toolbar-right">
          <input class="search wide" id="zoek-steen" type="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
            placeholder="Zoek steen of land…" value="${esc(ui.steenZoek)}" aria-label="Zoek steensoort">
        </div>
      </div>
      <div class="chips" role="group" aria-label="Land van herkomst" style="margin-bottom:12px">${chips}</div>
      <div class="grid stones" id="steen-grid">${steenGrid()}</div>`;
  }

  function steenGrid() {
    const items = steenItems();
    if (!items.length) return `<div class="empty">Geen steensoort gevonden.</div>`;
    const doelId = ontwerp.steen[ui.steenDoel];
    const lpId = ontwerp.steen.letterplaat;
    const obId = heeftOnderbouw() ? (ontwerp.steen.zelfde ? lpId : ontwerp.steen.onderbouw) : null;
    return items.map((s) => {
      const tags = [];
      if (s.id === lpId) tags.push("letterplaat");
      if (s.id === obId) tags.push("onderbouw");
      return `
        <button class="stone ${s.id === doelId ? "selected" : ""}" data-act="kies-steen" data-id="${s.id}" aria-pressed="${s.id === doelId}">
          <span class="stone-staal" data-staal="${s.id}" style="background-color:${SteenTextuur.gemiddeld(kleurVan(s))}"></span>
          <span class="stone-name">${esc(s.naam)}</span>
          <span class="stone-land">${esc(s.land)}</span>
          ${s.ook.length ? `<span class="stone-ook">ook: ${esc(s.ook.join(", "))}</span>` : ""}
          ${tags.length ? `<span class="stone-tag">${tags.join(" + ")}</span>` : ""}
        </button>`;
    }).join("");
  }

  /* Overzicht */
  const LETTERKLEUR_NAAM = { goud: "Goud", zilver: "Zilver", wit: "Wit", zwart: "Zwart", brons: "Brons", zand: "Gezandstraald (geen kleur)" };
  const LETTERTYPE_NAAM = { klassiek: "Klassiek (met schreef)", modern: "Modern (strak)", sierlijk: "Sierlijk (schrijfletter)" };
  const SYMBOOL_PLEK = { boven: "Boven de tekst", onder: "Onder de tekst", links: "Links van de tekst", rechts: "Rechts van de tekst", beide: "Links én rechts" };
  const SYMBOOL_MAAT = { 8: "Klein · 8 cm", 12: "Middel · 12 cm", 16: "Groot · 16 cm", 22: "Heel groot · 22 cm" };
  const FOTO_MAAT = { "7x9": "7 × 9 cm", "9x12": "9 × 12 cm", "11x15": "11 × 15 cm", "13x18": "13 × 18 cm" };
  const FOTO_PLEK = { links: "Linksboven", rechts: "Rechtsboven" };
  const ACC_PLEK = { "": "Geen", links: "Links", midden: "In het midden", rechts: "Rechts" };
  const ACC_MATERIAAL = { brons: "Brons", rvs: "RVS", zwart: "Zwart gecoat", steen: "Zelfde steen" };
  const opties = (namen, gekozen) => Object.entries(namen).map(([k, n]) => `<option value="${k}" ${k === String(gekozen) ? "selected" : ""}>${n}</option>`).join("");

  /* Versiering: symbool en foto op de letterplaat, vaas en lantaarn op het graf */
  function viewVersiering() {
    const v = ontwerp.versiering;
    const keuze = (key, namen, label, uit) => `<div class="field"><label for="f-${key}">${label}</label>
      <select id="f-${key}" data-vers="${key}" ${uit ? "disabled" : ""}>${opties(namen, v[key])}</select></div>`;
    const knop = (id, inhoud, naam, kort) => `<button class="sym ${(v.symbool || "") === id ? "on" : ""}" data-symbool="${id}" aria-pressed="${(v.symbool || "") === id}" aria-label="${esc(naam)}">${inhoud}<span>${esc(kort || naam)}</span></button>`;
    return `
      <section class="ov-card ov-vers full">
        <h2>Versiering <span class="sub">symbool, foto, vaas en lantaarn</span></h2>
        <div class="vers">
          <div class="vers-deel vers-sym">
            <h3>Symbool <small>ingehakt, in de kleur van de letters</small></h3>
            <div class="sym-grid" role="group" aria-label="Symbool">
              ${knop("", `<span class="sym-geen" aria-hidden="true">—</span>`, "Geen")}
              ${Symbolen.lijst.map((s) => knop(s.id, Symbolen.svg(s.id), s.naam, s.kort)).join("")}
            </div>
            <div class="vers-rij">
              ${keuze("symboolPlek", SYMBOOL_PLEK, "Plaats", !v.symbool)}
              ${keuze("symboolMaat", SYMBOOL_MAAT, "Grootte", !v.symbool)}
            </div>
          </div>
          <div class="vers-deel vers-foto">
            <h3>Fotomedaillon</h3>
            <div class="foto-kies">
              <div class="foto-ovaal ${v.fotoZw ? "zw" : ""}">${v.foto ? `<img src="${v.foto}" alt="">` : `<span>Geen foto</span>`}</div>
              <div class="foto-knoppen">
                <label class="btn ${v.foto ? "" : "primary"}">${v.foto ? "Andere foto" : "Foto kiezen"}<input type="file" accept="image/*" id="foto-invoer" class="onzichtbaar"></label>
                ${v.foto ? `<button class="btn" data-act="foto-weg">Weghalen</button>` : ""}
              </div>
            </div>
            <div class="vers-onder">
              ${keuze("fotoMaat", FOTO_MAAT, "Formaat", !v.foto)}
              ${keuze("fotoPlek", FOTO_PLEK, "Plaats", !v.foto)}
            </div>
            <label class="check"><input type="checkbox" data-vers="fotoZw" ${v.fotoZw ? "checked" : ""} ${v.foto ? "" : "disabled"}> Zwart-wit</label>
          </div>
          <div class="vers-deel vers-acc">
            <h3>Op het graf</h3>
            ${keuze("vaas", ACC_PLEK, "Vaas")}
            ${keuze("lantaarn", ACC_PLEK, "Lantaarn")}
            ${keuze("accMateriaal", ACC_MATERIAAL, "Materiaal vaas en lantaarn", !v.vaas && !v.lantaarn)}
          </div>
        </div>
      </section>`;
  }
  // tekst voor het afdrukvel en de samenvatting
  function versieringRegels(o = ontwerp) {
    const v = o.versiering;
    const r = [];
    if (v.symbool) r.push(["Symbool", `<span class="ps-sym">${Symbolen.svg(v.symbool)}</span>` + esc(Symbolen.naam(v.symbool)) + ` <span class="ps-sub">${esc(SYMBOOL_PLEK[v.symboolPlek].toLowerCase())} · ${+v.symboolMaat || 12} cm hoog</span>`]);
    if (v.foto) r.push(["Fotomedaillon", esc(FOTO_MAAT[v.fotoMaat] || FOTO_MAAT["9x12"]) + ` <span class="ps-sub">${esc((FOTO_PLEK[v.fotoPlek] || FOTO_PLEK.links).toLowerCase())}${v.fotoZw ? " · zwart-wit" : ""}</span>`]);
    const mat = esc(ACC_MATERIAAL[v.accMateriaal] || "").replace(/ \(.*\)$/, "");
    if (v.vaas && v.lantaarn) r.push(["Vaas en lantaarn", mat + ` <span class="ps-sub">vaas ${esc(ACC_PLEK[v.vaas].toLowerCase())} · lantaarn ${esc(ACC_PLEK[v.lantaarn].toLowerCase())}</span>`]);
    else if (v.vaas) r.push(["Vaas", mat + ` <span class="ps-sub">${esc(ACC_PLEK[v.vaas].toLowerCase())}</span>`]);
    else if (v.lantaarn) r.push(["Lantaarn", mat + ` <span class="ps-sub">${esc(ACC_PLEK[v.lantaarn].toLowerCase())}</span>`]);
    return r;
  }

  /* Foto van de iPad (fotobibliotheek of camera) verkleinen: past ruim in de opslag. */
  function leesFoto(bestand, max, soort = "image/jpeg") {
    return new Promise((ok, fout) => {
      const url = URL.createObjectURL(bestand);
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(im.naturalWidth * k));
        c.height = Math.max(1, Math.round(im.naturalHeight * k));
        const x = c.getContext("2d");
        if (soort === "image/jpeg") {
          x.fillStyle = "#fff";
          x.fillRect(0, 0, c.width, c.height);
        }
        x.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        ok(c.toDataURL(soort, 0.86));
      };
      im.onerror = () => {
        URL.revokeObjectURL(url);
        fout(new Error("geen afbeelding"));
      };
      im.src = url;
    });
  }
  // na een andere keuze: alleen de versiering opnieuw tekenen (het 3D-voorbeeld blijft staan)
  function versieringVeranderd() {
    bewaar();
    const kaart = $(".ov-vers");
    if (kaart) {
      const y = $("#view").scrollTop;
      kaart.outerHTML = viewVersiering();
      $("#view").scrollTop = y;
    }
    const terug = $("#schuif-terug");
    if (terug) terug.hidden = !Object.keys(ontwerp.versiering.schuif).length;
    ververs3d(true);
    renderPrint();
  }

  function viewOverzicht() {
    const m = ontwerp.model && modelById.get(ontwerp.model);
    const o = heeftOnderbouw() && baseById.get(ontwerp.onderbouw);
    const lp = steenVoor("letterplaat"), ob = steenVoor("onderbouw");
    const g = ontwerp.gegevens;
    const fig = (stap, img, cap, leeg) => img
      ? `<figure class="ov-fig"><img src="${img}" alt=""><figcaption>${esc(cap)}</figcaption></figure>`
      : `<figure class="ov-fig"><button class="ph" data-goto="${stap}">${esc(leeg)}</button></figure>`;
    const field = (key, label, type = "text", extra = "", vol = false) =>
      `<div class="field ${type === "textarea" || vol ? "full" : ""}"><label for="f-${key}">${label}</label>${type === "textarea"
        ? `<textarea id="f-${key}" data-veld="${key}" ${extra}>${esc(g[key])}</textarea>`
        : `<input id="f-${key}" data-veld="${key}" type="${type}" value="${esc(g[key])}" ${extra}>`}</div>`;
    return `
      <div class="overview">
        <section class="ov-card ov-3d full">
          <div class="v3d-kop">
            <h2>Voorbeeld in kleur</h2>
            <div class="seg klein" role="group" aria-label="Bekijken vanaf">
              <button data-kijk="schuin">Schuin</button><button data-kijk="voor">Voorkant</button><button data-kijk="boven">Bovenaf</button>
            </div>
          </div>
          <div id="v3d-plek" class="v3d-plek"><div class="v3d-leeg">Voorbeeld laden…</div></div>
          <div class="v3d-noot">
            <p>Tekst, symbool en foto verplaats je door ze op de steen te slepen. Draaien met één vinger, schuiven en zoomen met twee vingers (muis: rechterknop schuift). Kleur en tekening zijn een indicatie: echte steen verschilt per blok.</p>
            <button class="btn klein" id="schuif-terug" data-act="schuif-terug" ${Object.keys(ontwerp.versiering.schuif).length ? "" : "hidden"}>Alles terug op zijn plaats</button>
          </div>
          <div class="v3d-tekst">
            ${field("tekst", "Tekst op de steen", "textarea", 'placeholder="Bijvoorbeeld:&#10;Hier rust&#10;Jan de Vries&#10;1940 – 2026"')}
            <div class="letters">
              <div class="field"><label for="f-letterkleur">Kleur van de letters</label>
                <select id="f-letterkleur" data-letter="kleur">${opties(LETTERKLEUR_NAAM, ontwerp.letters.kleur)}</select></div>
              <div class="field"><label for="f-lettertype">Lettertype</label>
                <select id="f-lettertype" data-letter="type">${opties(LETTERTYPE_NAAM, ontwerp.letters.type)}</select></div>
            </div>
          </div>
        </section>

        ${viewVersiering()}

        <section class="ov-card ov-maten full">
          <h2>Maten <span class="sub">in centimeters</span></h2>
          <div class="maten">
            <div class="schetsen">
              <figure><div id="schets-voor">${schetsVoor()}</div><figcaption>Vooraanzicht</figcaption></figure>
              <figure><div id="schets-zij">${schetsZij()}</div><figcaption>Zijaanzicht</figcaption></figure>
              <figure><div id="schets-boven">${schetsBoven()}</div><figcaption>Bovenaanzicht (grafmaat)</figcaption></figure>
            </div>
            <div class="maatvelden" id="maatvelden">${maatVelden()}</div>
          </div>
        </section>

        <section class="ov-card">
          <h2>Het ontwerp</h2>
          <div class="ov-figs">
            ${fig("letterplaat", m && m.img, m ? "Letterplaat " + modelLabel(m) : "", "Nog geen letterplaat gekozen")}
            ${ontwerp.onderbouw === "geen"
              ? `<figure class="ov-fig"><button class="ph" data-goto="onderbouw">Geen onderbouw</button></figure>`
              : fig("onderbouw", o && o.img, o ? "Onderbouw " + o.id : "", "Nog geen onderbouw gekozen")}
          </div>
          <dl class="ov-list">
            <dt>Letterplaat</dt><dd>${m ? "Model " + esc(modelLabel(m)) + ` <span style="color:var(--muted);font-weight:500">(${esc(serieById.get(m.serie).omschrijving.toLowerCase())})</span>` : `<button class="link" data-goto="letterplaat">kiezen</button>`}</dd>
            <dt>Steen letterplaat</dt><dd>${lp ? steenBolletje(lp) + esc(lp.naam) + ` <span style="color:var(--muted);font-weight:500">· ${esc(lp.land)}</span>` : `<button class="link" data-goto="steen">kiezen</button>`}</dd>
            <dt>Onderbouw</dt><dd>${ontwerp.onderbouw === "geen" ? "Geen" : o ? "Nummer " + esc(o.id) : `<button class="link" data-goto="onderbouw">kiezen</button>`}</dd>
            ${heeftOnderbouw() ? `<dt>Steen onderbouw</dt><dd>${ob ? steenBolletje(ob) + esc(ob.naam) + (ontwerp.steen.zelfde ? ` <span style="color:var(--muted);font-weight:500">(zelfde als letterplaat)</span>` : "") : `<button class="link" data-goto="steen">kiezen</button>`}</dd>` : ""}
          </dl>
          ${m && m.let_op ? `<p class="privacy">Let op: ${esc(m.let_op)}</p>` : ""}
        </section>
        <section class="ov-card ov-form">
          <h2>Gegevens en afspraken</h2>
          <div class="fields">
            ${field("overledene", "Naam overledene", "text", 'autocapitalize="words"')}
            ${field("klant", "Contactpersoon", "text", 'autocapitalize="words"')}
            ${field("telefoon", "Telefoon", "tel")}
            ${field("email", "E-mail", "email", 'autocapitalize="off"')}
            ${field("begraafplaats", "Begraafplaats / grafnummer", "text", "", true)}
            ${field("maten", "Opmerking bij de maten", "text", 'placeholder="bijv. maat opgemeten op de begraafplaats"', true)}
            ${field("afspraken", "Prijs en afspraken", "textarea", 'placeholder="Prijs, levertijd, plaatsing, aanbetaling…"')}
          </div>
          <div class="ov-actions">
            <button class="btn primary" data-act="print">Afdrukken / PDF</button>
            <button class="btn" data-act="nieuw">Nieuw ontwerp</button>
          </div>
          <p class="bedrijf-regel"><button class="link" data-act="bedrijf">${heeftBedrijf() ? "Bedrijfsgegevens op de afdruk" : "Logo en bedrijfsgegevens op de afdruk"}</button></p>
          <p class="privacy">Wordt automatisch bewaard, alleen op deze iPad. Laatst bewaard: <span id="laatst">${ontwerp.gewijzigd ? new Date(ontwerp.gewijzigd).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" }) : "nog niet"}</span>.</p>
        </section>
      </div>`;
  }

  function maatVelden() {
    const { w, auto, eigen } = maten();
    const g = ontwerp.gegevens;
    const ob = onderbouwVorm();
    const veld = (k, label) => {
      const aangepast = eigen[k] != null && eigen[k] !== "" && +eigen[k] > 0 && +eigen[k] !== auto[k];
      return `<label class="maat ${aangepast ? "eigen" : ""}"><span>${label}</span>
        <input type="number" inputmode="decimal" min="1" max="1000" step="1" data-maat="${k}" value="${w[k]}" aria-label="${label}">
        <small>${aangepast ? `standaard ${auto[k]}` : ""}</small></label>`;
    };
    const lab = Object.fromEntries(MAATVELDEN);
    return `
      <fieldset class="graf"><legend>Graf</legend>
        <label class="maat"><span>Soort</span>
          <select id="f-graf" data-veld="graf">
            <option value="enkel" ${g.graf === "enkel" ? "selected" : ""}>Enkel graf</option>
            <option value="dubbel" ${g.graf === "dubbel" ? "selected" : ""}>Dubbel graf</option>
            <option value="anders" ${g.graf === "anders" ? "selected" : ""}>Andere maat</option>
          </select></label>
        ${veld("graflengte", lab.graflengte)}${veld("grafbreedte", lab.grafbreedte)}
      </fieldset>
      <fieldset><legend>Letterplaat</legend>
        ${veld("plaatBreedte", "Breedte")}${veld("plaatHoogte", "Hoogte")}${veld("plaatDikte", "Dikte")}
      </fieldset>
      <fieldset><legend>Sokkel <small>(zo breed als het graf)</small></legend>
        ${veld("sokkelHoogte", "Hoogte")}${veld("sokkelDiepte", "Diepte")}
      </fieldset>
      ${ob ? `<fieldset><legend>Onderbouw</legend>${veld("onderbouwHoogte", "Hoogte")}</fieldset>` : ""}
      <p class="totaal">Totale hoogte boven de grond: <b>${w.totaal} cm</b></p>
      ${Object.keys(eigen).length ? `<button class="btn" data-act="maten-standaard">Standaardmaten terug</button>` : ""}
      <p class="privacy">De standaardmaten volgen uit de tekening in de folder en de grafmaat. Pas ze aan na het opmeten.</p>`;
  }

  function steenBolletje(s) {
    return `<span class="bolletje" style="background:${SteenTextuur.gemiddeld(kleurVan(s))}"></span>`;
  }

  /* Samenvatting rechts / onderin */
  function renderSummary() {
    const m = ontwerp.model && modelById.get(ontwerp.model);
    const o = heeftOnderbouw() && baseById.get(ontwerp.onderbouw);
    const lp = steenVoor("letterplaat"), ob = steenVoor("onderbouw");
    const thumb = (img) => `<span class="sum-thumb">${img ? `<img src="${img}" alt="">` : "+"}</span>`;
    const item = (stap, img, titel, sub) => `
      <button class="sum-item ${ui.stap === stap ? "active" : ""}" data-goto="${stap}">
        ${thumb(img)}
        <span class="sum-text"><small>${STAP_NAAM[stap]}</small>${titel}${sub ? `<span>${sub}</span>` : ""}</span>
      </button>`;
    const idx = STAPPEN.indexOf(ui.stap);
    const volgende = STAPPEN[idx + 1];
    const steenTekst = lp
      ? esc(lp.naam) + (heeftOnderbouw() && ob && ob.id !== lp.id ? " / " + esc(ob.naam) : "")
      : "";
    $("#summary").innerHTML = `
      <h2>Keuze</h2>
      ${item("letterplaat", m && m.img, m ? `<b>Model ${esc(modelLabel(m))}</b>` : `<b class="todo">Nog kiezen</b>`, m ? esc(serieById.get(m.serie).omschrijving) : "")}
      ${item("onderbouw", o && o.img, ontwerp.onderbouw === "geen" ? "<b>Geen</b>" : o ? `<b>Nummer ${esc(o.id)}</b>` : `<b class="todo">Nog kiezen</b>`, "")}
      ${item("steen", null, steenTekst ? `<b>${steenTekst}</b>` : `<b class="todo">Nog kiezen</b>`, lp ? esc(lp.land) + (heeftOnderbouw() && ob && ob.id !== lp.id ? " / " + esc(ob.land) : "") : "")}
      ${grafItem()}
      ${volgende
        ? `<button class="btn primary block sum-next" data-goto="${volgende}">Verder: ${STAP_NAAM[volgende]} →</button>`
        : `<button class="btn primary block sum-next" data-act="print">Afdrukken / PDF</button>`}
      <p class="sum-note">Automatisch bewaard op deze iPad</p>`;
    // Steen-thumb: staaltje van de gekozen steen (bij twee stenen: half om half)
    const st = $("#summary .sum-item[data-goto=steen] .sum-thumb");
    if (st && lp) {
      const tweede = heeftOnderbouw() && ob && ob.id !== lp.id ? ob : null;
      st.innerHTML = `<span class="sum-staal" style="background-image:url(${SteenTextuur.staal(kleurVan(lp))})"></span>` +
        (tweede ? `<span class="sum-staal half" style="background-image:url(${SteenTextuur.staal(kleurVan(tweede))})"></span>` : "");
    }
  }

  /* Grafmaat: kaartje in de keuzebalk en het venster om hem te kiezen */
  const GRAF_NAAM = { enkel: "Enkel graf", dubbel: "Dubbel graf", anders: "Andere maat" };
  function grafIcoon(L, B, px = 84) {
    // bovenaanzicht van het graf op schaal, hoofdeinde boven
    const s = (px - 14) / Math.max(L, B, 1);
    const w = B * s, h = L * s, x = (px - w) / 2, y = (px - h) / 2;
    return `<svg class="graf-icoon" viewBox="0 0 ${px} ${px}" width="${px}" height="${px}" aria-hidden="true">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" class="gi-graf"/>
      <rect x="${x + w * 0.08}" y="${y + 2}" width="${w * 0.84}" height="${Math.max(3, h * 0.08)}" rx="1" class="gi-steen"/></svg>`;
  }
  function grafItem() {
    const { w } = maten();
    return `
      <button class="sum-item sum-graf" data-act="grafmaat">
        <span class="sum-thumb">${grafIcoon(w.graflengte, w.grafbreedte)}</span>
        <span class="sum-text"><small>Grafmaat</small><b>${GRAF_NAAM[ontwerp.gegevens.graf] || GRAF_NAAM.enkel}</b><span>${w.graflengte} × ${w.grafbreedte} cm</span></span>
      </button>`;
  }
  function openGrafmaat() {
    const { w, auto, eigen } = maten();
    const g = ontwerp.gegevens.graf || "enkel";
    const optie = (k) => {
      const [L, B] = GRAFMAAT[k];
      return `<button class="graf-optie ${g === k ? "gekozen" : ""}" data-graf="${k}" aria-pressed="${g === k}">
        ${grafIcoon(k === "anders" ? w.graflengte : L, k === "anders" ? w.grafbreedte : B, 72)}
        <b>${GRAF_NAAM[k]}</b><span>${k === "anders" ? "zelf invullen" : L + " × " + B + " cm"}</span></button>`;
    };
    const veld = (k, label) => {
      const aangepast = eigen[k] != null && eigen[k] !== "" && +eigen[k] > 0 && +eigen[k] !== auto[k];
      return `<label class="maat ${aangepast ? "eigen" : ""}"><span>${label} (cm)</span>
        <input type="number" inputmode="decimal" min="1" max="1000" step="1" data-maat="${k}" value="${w[k]}">
        <small>${aangepast ? `standaard ${auto[k]}` : ""}</small></label>`;
    };
    const dlg = $("#dialog");
    dlg.innerHTML = `
      <div class="dlg dlg-graf" role="dialog" aria-modal="true" aria-label="Grafmaat">
        <header><h2>Grafmaat</h2><button class="btn primary" data-act="dlg-sluit">Klaar</button></header>
        <div class="graf-opties">${optie("enkel")}${optie("dubbel")}${optie("anders")}</div>
        <div class="graf-velden">${veld("graflengte", "Lengte")}${veld("grafbreedte", "Breedte")}</div>
        <p class="privacy">Letterplaat, sokkel en onderbouw passen zich aan de grafmaat aan. Vraag de precieze maat zo nodig op bij de begraafplaats.</p>
      </div>`;
    dlg.hidden = false;
  }
  function kiesGraf(k) {
    const { w } = maten(); // maat van vóór de keuze
    ontwerp.gegevens.graf = k;
    if (k === "anders") {
      // de huidige maat blijft staan als eigen maat; die vul je daarna in
      ontwerp.maten.graflengte = w.graflengte;
      ontwerp.maten.grafbreedte = w.grafbreedte;
    } else {
      delete ontwerp.maten.graflengte;
      delete ontwerp.maten.grafbreedte;
    }
    bewaar();
    openGrafmaat();
    grafVeranderd();
    if (k === "anders") {
      const inp = $('#dialog [data-maat="graflengte"]');
      if (inp) inp.select();
    }
  }
  // alles wat van de grafmaat afhangt opnieuw tekenen
  function grafVeranderd() {
    renderSummary();
    const mv = $("#maatvelden");
    if (mv) mv.innerHTML = maatVelden();
    ververs3d(true);
    renderPrint();
  }

  /* Afdrukvel (wordt alleen bij afdrukken getoond): blad 1 het ontwerp, blad 2 de werktekening.
   * Eigen bladen zonder paginamarge: dan zet de browser er geen adres, datum of paginanummer bij. */
  // het afdrukvel is pas nodig bij afdrukken: niet bij elke letter opnieuw opbouwen (dat maakt typen traag)
  // Na een wijziging (of draaien van het voorbeeld) wordt het vel even later klaargezet, mét nieuwe foto's
  // van het voorbeeld. Bij afdrukken is het dan al klaar en zijn de plaatjes al geladen.
  let printTimer, printHtml = "";
  function renderPrint() {
    clearTimeout(printTimer);
    printTimer = setTimeout(() => {
      foto3d();
      renderPrintNu();
    }, 2500);
  }
  // wachten tot de plaatjes op het vel geladen zijn
  function printKlaar() {
    const imgs = [...document.querySelectorAll("#print-sheet img")];
    const een = (im) => (im.complete && im.naturalWidth ? Promise.resolve() : im.decode ? im.decode().catch(() => {}) : new Promise((ok) => { im.onload = im.onerror = ok; }));
    return Promise.race([Promise.all(imgs.map(een)), new Promise((ok) => setTimeout(ok, 3000))]);
  }
  function renderPrintNu() {
    clearTimeout(printTimer);
    const m = ontwerp.model && modelById.get(ontwerp.model);
    const o = heeftOnderbouw() && baseById.get(ontwerp.onderbouw);
    const lp = steenVoor("letterplaat"), ob = steenVoor("onderbouw");
    const tweeStenen = heeftOnderbouw() && ob && lp && ob.id !== lp.id;
    const g = ontwerp.gegevens;
    const { w } = maten();
    const x = " × ";
    const rij = (k, v) => (v ? `<tr><th>${k}</th><td>${v}</td></tr>` : "");
    const staal = (st) => (st ? `<span class="ps-staal" style="background-image:url(${SteenTextuur.staal(kleurVan(st))})"></span>` : "");
    const grafTekst = (GRAF_NAAM[g.graf] || GRAF_NAAM.enkel) + " · " + w.graflengte + x + w.grafbreedte + " cm";
    const dag = esc(datum(ontwerp.gewijzigd || ontwerp.aangemaakt));
    const kop = (titel, onder) => `
      <header class="ps-kop"><div><h1>${titel}</h1>${onder ? `<p>${onder}</p>` : ""}</div><div class="ps-datum">${dag}</div></header>`;
    const b = bedrijf;
    const regel = (...delen) => delen.filter((x) => x && String(x).trim()).map(esc).join(" · ");
    const briefhoofd = heeftBedrijf() ? `
      <div class="ps-bedrijf">
        ${b.logo ? `<img class="ps-logo" src="${b.logo}" alt="">` : "<span></span>"}
        <div class="ps-afzender">
          ${b.naam ? `<b>${esc(b.naam)}</b>` : ""}
          ${regel(b.adres, b.plaats) ? `<span>${regel(b.adres, b.plaats)}</span>` : ""}
          ${regel(b.telefoon, b.email) ? `<span>${regel(b.telefoon, b.email)}</span>` : ""}
          ${b.website ? `<span>${esc(b.website)}</span>` : ""}
        </div>
      </div>` : "";
    const voetLinks = heeftBedrijf()
      ? regel(b.naam, b.kvk && "KvK " + b.kvk, b.btw && "btw " + b.btw, b.iban && "IBAN " + b.iban)
      : (g.overledene ? esc(g.overledene) + " · " : "") + "Ontwerp grafmonument";
    const voet = (nr) => `<footer class="ps-voet"><span>${voetLinks}</span><span>Blad ${nr} van 2</span></footer>`;
    const onderdelen = [m ? "Model " + esc(modelLabel(m)) : null, ontwerp.onderbouw === "geen" ? "geen onderbouw" : o ? "onderbouw " + esc(o.id) : null, esc(grafTekst)].filter(Boolean).join(" · ");
    const fotos = laatsteFoto && (m || o)
      ? `<div class="ps-fotos ${laatsteVoor ? "twee" : ""}">
          <figure><img src="${laatsteFoto}" alt=""></figure>
          ${laatsteVoor ? `<figure><img src="${laatsteVoor}" alt=""></figure>` : ""}
        </div>
        <p class="ps-noot">Voorbeeld in kleur. Natuursteen verschilt per blok: kleur en tekening zijn een indicatie.</p>`
      : "";
    const blad1 = `
      <section class="ps-blad ${briefhoofd ? "met-bedrijf" : ""}">
        ${briefhoofd}
        ${kop("Ontwerp grafmonument", g.overledene ? "Voor " + esc(g.overledene) : "")}
        ${fotos}
        <div class="ps-twee">
          <table class="ps-table">
            <caption>Gegevens</caption>
            ${rij("Naam overledene", esc(g.overledene))}
            ${rij("Contactpersoon", esc(g.klant))}
            ${rij("Telefoon", esc(g.telefoon))}
            ${rij("E-mail", esc(g.email))}
            ${rij("Begraafplaats / grafnummer", esc(g.begraafplaats))}
            ${rij("Grafmaat", esc(grafTekst))}
          </table>
          <table class="ps-table">
            <caption>Keuze</caption>
            ${rij("Letterplaat", m ? "Model " + esc(modelLabel(m)) + ` <span class="ps-sub">${esc(serieById.get(m.serie).omschrijving.toLowerCase())}</span>` : "")}
            ${rij(tweeStenen ? "Steen letterplaat" : "Steen", lp ? staal(lp) + esc(lp.naam) + ` <span class="ps-sub">${esc(lp.land)}</span>` : "")}
            ${rij("Onderbouw", ontwerp.onderbouw === "geen" ? "Geen" : o ? "Nummer " + esc(o.id) : "")}
            ${rij("Steen onderbouw", tweeStenen ? staal(ob) + esc(ob.naam) + ` <span class="ps-sub">${esc(ob.land)}</span>` : "")}
            ${rij("Letters", esc(LETTERKLEUR_NAAM[ontwerp.letters.kleur] + " · " + LETTERTYPE_NAAM[ontwerp.letters.type].toLowerCase()))}
            ${versieringRegels().map(([k, v]) => rij(k, v)).join("")}
            ${rij("Totale hoogte", m ? w.totaal + " cm boven de grond" : "")}
          </table>
        </div>
        <div class="ps-block"><h2>Tekst op de steen</h2><div class="pre">${esc(g.tekst)}</div></div>
        <div class="ps-block"><h2>Prijs en afspraken</h2><div class="pre">${esc(g.afspraken)}</div></div>
        <div class="ps-akkoord">
          <div><span>Naam</span></div><div><span>Datum</span></div><div><span>Handtekening voor akkoord</span></div>
        </div>
        ${voet(1)}
      </section>`;
    const blad2 = `
      <section class="ps-blad">
        ${kop("Werktekening", onderdelen)}
        <div class="ps-tekeningen">
          <figure class="ps-schets">${schetsVoor()}<figcaption>Vooraanzicht</figcaption></figure>
          <figure class="ps-schets">${schetsZij()}<figcaption>Zijaanzicht</figcaption></figure>
          <figure class="ps-schets">${schetsBoven()}<figcaption>Bovenaanzicht</figcaption></figure>
          <div class="ps-matenblok">
            <table class="ps-table ps-maten">
              <caption>Maten in cm</caption>
              ${rij("Grafmaat", w.graflengte + x + w.grafbreedte + ` <span class="ps-sub">lengte × breedte</span>`)}
              ${rij("Letterplaat", m ? w.plaatBreedte + x + w.plaatHoogte + x + w.plaatDikte + ` <span class="ps-sub">breedte × hoogte × dikte</span>` : "")}
              ${rij("Sokkel", w.sokkelBreedte + x + w.sokkelDiepte + x + w.sokkelHoogte + ` <span class="ps-sub">breedte × diepte × hoogte</span>`)}
              ${rij("Onderbouw", o ? w.graflengte + x + w.grafbreedte + x + w.onderbouwHoogte + ` <span class="ps-sub">lengte × breedte × hoogte</span>` : "")}
              ${rij("Totale hoogte", m ? w.totaal + ` <span class="ps-sub">boven de grond</span>` : "")}
            </table>
            ${g.maten ? `<div class="ps-block"><h2>Opmerking bij de maten</h2><div class="pre">${esc(g.maten)}</div></div>` : ""}
            <div class="ps-folder">
              ${m ? `<figure><img src="${m.img}" alt=""><figcaption>Letterplaat ${esc(modelLabel(m))}</figcaption></figure>` : ""}
              ${o ? `<figure><img src="${o.img}" alt="" class="ps-ob"><figcaption>Onderbouw ${esc(o.id)}</figcaption></figure>` : ""}
            </div>
          </div>
        </div>
        <p class="ps-noot">Niet op schaal. Standaardmaten volgen uit de tekening in de natuursteenfolder en de grafmaat; de definitieve maten na opmeten op de begraafplaats.</p>
        ${voet(2)}
      </section>`;
    // alleen vervangen als er iets anders is: dan blijven de plaatjes geladen (anders kunnen ze leeg op de PDF komen)
    const html = blad1 + blad2;
    if (html !== printHtml) {
      printHtml = html;
      $("#print-sheet").innerHTML = html;
    }
  }

  /* ---------- Groot bekijken ---------- */
  function openLightbox(soort, ids, id) {
    ui.lightbox = { soort, ids, index: Math.max(0, ids.indexOf(id)) };
    renderLightbox();
  }

  function renderLightbox() {
    const lb = $("#lightbox");
    const st = ui.lightbox;
    if (!st) {
      lb.hidden = true;
      lb.innerHTML = "";
      return;
    }
    const id = st.ids[st.index];
    let img, titel, sub = "", note = "", acties = "";
    if (st.soort === "voorbeeld") {
      const v = C.voorbeelden.find((x) => x.id === id);
      img = v.img;
      titel = "Voorbeeld " + (st.index + 1);
      sub = "3D-weergave uit de folder (pagina " + v.pagina + ")";
    } else if (st.soort === "model") {
      const m = modelById.get(id);
      const s = serieById.get(m.serie);
      img = m.img;
      titel = "Model " + modelLabel(m);
      sub = s.naam + " · " + s.omschrijving + " · folder pagina " + m.pagina;
      note = m.let_op || "";
      const gekozen = ontwerp.model === id, fav = lijstje.model.includes(id);
      acties = `<button class="btn ${fav ? "on" : ""}" data-act="lb-fav" aria-pressed="${fav}">${ICON.star} ${fav ? "Op lijstje" : "Op lijstje zetten"}</button>
        <button class="btn primary" data-act="lb-kies">${gekozen ? "✓ Gekozen" : "Kies dit model"}</button>`;
    } else {
      const o = baseById.get(id);
      img = o.img;
      titel = "Onderbouw " + o.id;
      sub = "Enkel graf · folder pagina " + o.pagina;
      const gekozen = ontwerp.onderbouw === id, fav = lijstje.onderbouw.includes(id);
      acties = `<button class="btn ${fav ? "on" : ""}" data-act="lb-fav" aria-pressed="${fav}">${ICON.star} ${fav ? "Op lijstje" : "Op lijstje zetten"}</button>
        <button class="btn primary" data-act="lb-kies">${gekozen ? "✓ Gekozen" : "Kies deze onderbouw"}</button>`;
    }
    lb.innerHTML = `
      <div class="lb" role="dialog" aria-modal="true" aria-label="${esc(titel)}">
        <button class="lb-close" data-act="lb-sluit" aria-label="Sluiten">×</button>
        <div class="lb-stage ${st.soort === "voorbeeld" ? "wide" : ""}">
          <img src="${img}" alt="${esc(titel)}">
          ${st.ids.length > 1 ? `<button class="lb-nav lb-prev" data-act="lb-vorige" aria-label="Vorige">‹</button>
          <button class="lb-nav lb-next" data-act="lb-volgende" aria-label="Volgende">›</button>` : ""}
        </div>
        <div class="lb-bar">
          <div><div class="lb-title">${esc(titel)}</div><div class="lb-sub">${esc(sub)}</div></div>
          <span class="spacer"></span>
          <span class="lb-count">${st.index + 1} / ${st.ids.length}</span>
          ${acties}
          ${note ? `<div class="lb-note">${esc(note)}</div>` : ""}
        </div>
      </div>`;
    lb.hidden = false;
  }

  function lightboxStap(d) {
    const st = ui.lightbox;
    if (!st) return;
    st.index = (st.index + d + st.ids.length) % st.ids.length;
    renderLightbox();
  }

  /* ---------- Ontwerpen-lijst ---------- */
  function openOntwerpen() {
    const dlg = $("#dialog");
    const rows = ontwerpen.map((o) => {
      const m = o.model && modelById.get(o.model);
      const lp = steenVoor("letterplaat", o);
      const delen = [m ? "Model " + modelLabel(m) : null, o.onderbouw === "geen" ? "geen onderbouw" : o.onderbouw ? "onderbouw " + o.onderbouw : null, lp ? lp.naam : null].filter(Boolean);
      return `
        <li class="${o.id === ontwerp.id ? "current" : ""}" data-id="${o.id}">
          <span class="sum-thumb">${m ? `<img src="${m.img}" alt="">` : "+"}</span>
          <span class="meta"><b>${esc(titelVan(o))}</b><span>${esc(datum(o.gewijzigd || o.aangemaakt))}${delen.length ? " · " + esc(delen.join(" · ")) : ""}</span></span>
          <span class="row-actions">
            ${o.id === ontwerp.id ? `<button class="btn" data-act="dlg-sluit">Open</button>` : `<button class="btn" data-act="ontwerp-open">Openen</button>`}
            <button class="btn danger" data-act="ontwerp-weg">Verwijderen</button>
          </span>
        </li>`;
    }).join("");
    dlg.innerHTML = `
      <div class="dlg" role="dialog" aria-modal="true" aria-label="Ontwerpen">
        <header><h2>Ontwerpen op deze iPad</h2><button class="btn" data-act="dlg-sluit">Sluiten</button></header>
        ${rows ? `<ul>${rows}</ul>` : `<p class="empty">Nog geen ontwerpen bewaard.</p>`}
        <p class="privacy">Ontwerpen worden automatisch bewaard, alleen op deze iPad (in Safari). Ze verdwijnen als je de websitegegevens van Safari wist.</p>
      </div>`;
    dlg.hidden = false;
  }

  /* ---------- Bedrijfsgegevens ---------- */
  function openBedrijf() {
    const veld = ([k, label, type = "text", vol]) => `<div class="field ${vol ? "full" : ""}"><label for="b-${k}">${label}</label>
      <input id="b-${k}" type="${type}" data-bedrijf="${k}" value="${esc(bedrijf[k])}" ${type === "email" || type === "url" ? 'autocapitalize="off"' : ""}></div>`;
    const dlg = $("#dialog");
    dlg.innerHTML = `
      <div class="dlg dlg-bedrijf" role="dialog" aria-modal="true" aria-label="Bedrijfsgegevens">
        <header><h2>Bedrijfsgegevens</h2><button class="btn primary" data-act="dlg-sluit">Klaar</button></header>
        <p class="privacy dlg-uitleg">Deze gegevens staan boven- en onderaan op elke afdruk. Wijzigingen worden alleen op deze iPad bewaard.</p>
        <div class="bedrijf-logo">
          <div class="logo-vak">${bedrijf.logo ? `<img src="${bedrijf.logo}" alt="Logo">` : `<span>Geen logo</span>`}</div>
          <div class="foto-knoppen">
            <label class="btn">${bedrijf.logo ? "Ander logo" : "Logo kiezen"}<input type="file" accept="image/*" id="logo-invoer" class="onzichtbaar"></label>
            ${bedrijf.logo ? `<button class="btn" data-act="logo-weg">Weghalen</button>` : ""}
          </div>
        </div>
        <div class="fields">${BEDRIJF_VELDEN.map(veld).join("")}</div>
        <div class="dlg-voet"><button class="link" data-act="bedrijf-standaard">Standaardgegevens en -logo terugzetten</button></div>
      </div>`;
    dlg.hidden = false;
  }
  let bedrijfTimer;
  function bewaarBedrijf(direct) {
    clearTimeout(bedrijfTimer);
    const doe = () => {
      store.set(KEY.bedrijf, bedrijf);
      renderPrint();
    };
    if (direct) doe();
    else bedrijfTimer = setTimeout(doe, 300);
  }

  function sluitDialog() {
    const dlg = $("#dialog");
    dlg.hidden = true;
    dlg.innerHTML = "";
  }

  function start(o, stap) {
    ontwerp = o;
    store.set(KEY.huidig, ontwerp.id);
    ui.steenDoel = "letterplaat";
    gaNaar(stap);
  }

  function nieuw() {
    const hadInhoud = heeftInhoud(ontwerp);
    start(nieuwOntwerp(), "letterplaat");
    if (hadInhoud) toast("Vorig ontwerp is bewaard onder ‘Ontwerpen’.");
  }

  /* ---------- Melding ---------- */
  let toastTimer;
  function toast(tekst) {
    const t = $("#toast");
    t.textContent = tekst;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- Acties ---------- */
  function kies(soort, id) {
    // Tikken kiest altijd (nooit per ongeluk ontkiezen tijdens het gesprek).
    if (soort === "model") ontwerp.model = id;
    else ontwerp.onderbouw = id;
    bewaar();
  }

  function toggleFav(soort, id) {
    const l = lijstje[soort];
    const i = l.indexOf(id);
    if (i >= 0) l.splice(i, 1);
    else l.push(id);
    store.set(KEY.lijstje, lijstje);
  }

  function huidigeIds(soort) {
    return soort === "model" ? modelItems().map((m) => m.id) : baseItems().map((o) => o.id);
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act],[data-goto],[data-step],[data-serie],[data-land],[data-doel],[data-kijk],[data-graf],[data-symbool]");
    if (!t) {
      if (e.target.id === "lightbox") { ui.lightbox = null; renderLightbox(); }
      if (e.target.id === "dialog") sluitDialog();
      return;
    }
    if (t.dataset.kijk) {
      if (v3d) v3d.kijk(t.dataset.kijk);
      renderPrint();
      return;
    }
    if (t.dataset.graf) return kiesGraf(t.dataset.graf);
    if (t.hasAttribute("data-symbool")) {
      ontwerp.versiering.symbool = t.dataset.symbool || null;
      return versieringVeranderd();
    }
    if (t.dataset.step) return gaNaar(t.dataset.step);
    if (t.dataset.goto) {
      sluitDialog();
      return gaNaar(t.dataset.goto);
    }
    if (t.dataset.serie) {
      ui.serie = t.dataset.serie;
      return render();
    }
    if (t.dataset.land) {
      ui.land = t.dataset.land;
      return render();
    }
    if (t.dataset.doel) {
      ui.steenDoel = t.dataset.doel;
      return render();
    }

    const tileEl = t.closest(".tile");
    const soort = tileEl && tileEl.dataset.soort;
    const id = tileEl && tileEl.dataset.id;
    switch (t.dataset.act) {
      case "kies":
        kies(soort, id);
        render();
        break;
      case "fav":
        toggleFav(soort, id);
        render();
        break;
      case "zoom":
        openLightbox(soort, huidigeIds(soort), id);
        break;
      case "toon-lijstje":
        ui.alleenLijstje[t.dataset.soort] = !ui.alleenLijstje[t.dataset.soort];
        render();
        break;
      case "voorbeelden":
        openLightbox("voorbeeld", C.voorbeelden.map((v) => v.id), C.voorbeelden[0].id);
        break;
      case "kies-steen": {
        const sid = t.dataset.id;
        const deel = ui.steenDoel;
        ontwerp.steen[deel] = sid;
        bewaar();
        render();
        if (deel === "letterplaat" && ontwerp.steen.letterplaat && heeftOnderbouw() && !ontwerp.steen.zelfde && !ontwerp.steen.onderbouw) {
          ui.steenDoel = "onderbouw";
          render();
          toast("Kies nu de steen voor de onderbouw.");
        }
        break;
      }
      case "lb-sluit":
        ui.lightbox = null;
        renderLightbox();
        break;
      case "lb-vorige":
        lightboxStap(-1);
        break;
      case "lb-volgende":
        lightboxStap(1);
        break;
      case "lb-fav": {
        const st = ui.lightbox;
        toggleFav(st.soort, st.ids[st.index]);
        renderLightbox();
        render();
        break;
      }
      case "lb-kies": {
        const st = ui.lightbox;
        const lid = st.ids[st.index];
        kies(st.soort, lid);
        ui.lightbox = null;
        renderLightbox();
        render();
        break;
      }
      case "print":
        foto3d();
        renderPrintNu();
        printKlaar().then(() => window.print());
        break;
      case "bedrijf":
        openBedrijf();
        break;
      case "bedrijf-standaard":
        Object.assign(bedrijf, STANDAARD_BEDRIJF);
        bewaarBedrijf(true);
        openBedrijf();
        toast("Standaardgegevens en logo staan er weer.");
        break;
      case "logo-weg":
        bedrijf.logo = null;
        bewaarBedrijf(true);
        openBedrijf();
        break;
      case "maten-standaard":
        ontwerp.maten = {};
        bewaar();
        grafVeranderd();
        break;
      case "nieuw":
        nieuw();
        break;
      case "dlg-sluit":
        sluitDialog();
        break;
      case "grafmaat":
        openGrafmaat();
        break;
      case "foto-weg":
        ontwerp.versiering.foto = null;
        delete ontwerp.versiering.schuif.foto;
        versieringVeranderd();
        break;
      case "schuif-terug":
        ontwerp.versiering.schuif = {};
        versieringVeranderd();
        break;
      case "ontwerp-open": {
        const oid = t.closest("li").dataset.id;
        const o = ontwerpen.find((x) => x.id === oid);
        sluitDialog();
        if (o) start(o, "overzicht");
        break;
      }
      case "ontwerp-weg": {
        if (!t.classList.contains("confirm")) {
          t.classList.add("confirm");
          t.textContent = "Echt verwijderen?";
          setTimeout(() => {
            if (t.isConnected) {
              t.classList.remove("confirm");
              t.textContent = "Verwijderen";
            }
          }, 3500);
          break;
        }
        const oid = t.closest("li").dataset.id;
        ontwerpen = ontwerpen.filter((x) => x.id !== oid);
        store.set(KEY.ontwerpen, ontwerpen);
        $("#ontwerpen-count").textContent = ontwerpen.length;
        if (oid === ontwerp.id) {
          ontwerp = nieuwOntwerp();
          store.set(KEY.huidig, ontwerp.id);
          render();
        }
        openOntwerpen();
        toast("Ontwerp verwijderd.");
        break;
      }
    }
  });

  $("#btn-nieuw").addEventListener("click", nieuw);
  $("#btn-ontwerpen").addEventListener("click", openOntwerpen);
  $("#btn-bedrijf").addEventListener("click", openBedrijf);

  let veldTimer;
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "zoek-model") {
      ui.zoek = t.value.replace(/\D/g, "");
      $("#model-grid").innerHTML = modelGrid();
      $("#model-hint").innerHTML = modelHint();
    } else if (t.id === "zoek-steen") {
      ui.steenZoek = t.value;
      $("#steen-grid").innerHTML = steenGrid();
      vulStalen();
    } else if (t.dataset.maat) {
      const k = t.dataset.maat;
      const v = parseFloat(String(t.value).replace(",", "."));
      if (t.value === "" || !(v > 0)) delete ontwerp.maten[k];
      else ontwerp.maten[k] = Math.min(1000, Math.round(v * 10) / 10);
      // andere maten die hiervan afhangen bijwerken, zonder het veld onder de vinger te vervangen
      const { w, auto, eigen } = maten();
      document.querySelectorAll("[data-maat]").forEach((inp) => {
        const kk = inp.dataset.maat;
        const aangepast = eigen[kk] != null && +eigen[kk] !== auto[kk];
        inp.closest(".maat").classList.toggle("eigen", aangepast);
        inp.closest(".maat").querySelector("small").textContent = aangepast ? "standaard " + auto[kk] : "";
        if (inp !== t) inp.value = w[kk];
      });
      const tot = $(".totaal b");
      if (tot) tot.textContent = w.totaal + " cm";
      if (k === "graflengte" || k === "grafbreedte") {
        const kaart = $("#summary .sum-graf");
        if (kaart) kaart.outerHTML = grafItem();
        const a = $('#dialog .graf-optie[data-graf="anders"] svg');
        if (a) a.outerHTML = grafIcoon(w.graflengte, w.grafbreedte, 72);
      }
      clearTimeout(veldTimer);
      veldTimer = setTimeout(() => {
        bewaar();
        renderPrint();
      }, 300);
      ververs3d();
    } else if (t.dataset.bedrijf) {
      bedrijf[t.dataset.bedrijf] = t.value;
      bewaarBedrijf();
    } else if (t.dataset.veld) {
      ontwerp.gegevens[t.dataset.veld] = t.value;
      if (t.dataset.veld === "tekst") ververs3d();
      clearTimeout(veldTimer);
      veldTimer = setTimeout(() => {
        bewaar();
        const l = $("#laatst");
        if (l) l.textContent = new Date(ontwerp.gewijzigd).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
        renderPrint();
      }, 300);
    }
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "zelfde") {
      ontwerp.steen.zelfde = t.checked;
      if (t.checked) ontwerp.steen.onderbouw = null;
      ui.steenDoel = t.checked ? "letterplaat" : "onderbouw";
      bewaar();
      render();
    } else if (t.dataset.veld === "graf") {
      ontwerp.gegevens.graf = t.value;
      // grafmaat volgt de soort graf, tenzij met de hand ingevuld
      bewaar();
      grafVeranderd();
    } else if (t.id === "logo-invoer") {
      const bestand = t.files && t.files[0];
      if (!bestand) return;
      leesFoto(bestand, 600, "image/png")
        .then((url) => {
          bedrijf.logo = url;
          bewaarBedrijf(true);
          openBedrijf();
        })
        .catch(() => toast("Dit logo kan niet worden geopend."));
    } else if (t.id === "foto-invoer") {
      const bestand = t.files && t.files[0];
      if (!bestand) return;
      leesFoto(bestand, 640)
        .then((url) => {
          ontwerp.versiering.foto = url;
          versieringVeranderd();
        })
        .catch(() => toast("Deze foto kan niet worden geopend."));
    } else if (t.dataset.vers) {
      const k = t.dataset.vers;
      ontwerp.versiering[k] = t.type === "checkbox" ? t.checked : k === "symboolMaat" ? +t.value : t.value;
      // een andere plaats gekozen: dan geldt die weer, niet het eigen verslepen
      if (k === "fotoPlek") delete ontwerp.versiering.schuif.foto;
      if (k === "symboolPlek") ["symbool", "symbool2"].forEach((n) => delete ontwerp.versiering.schuif[n]);
      versieringVeranderd();
    } else if (t.dataset.letter) {
      ontwerp.letters[t.dataset.letter] = t.value;
      bewaar();
      ververs3d(true);
      renderPrint();
    } else if (t.dataset.maat) {
      // getal netjes neerzetten als het veld wordt verlaten
      const { w } = maten();
      t.value = w[t.dataset.maat];
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.id === "zoek-model") {
      const items = modelItems();
      if (items.length === 1) {
        kies("model", items[0].id);
        render();
        e.target.blur();
      }
      return;
    }
    if (ui.lightbox) {
      if (e.key === "Escape") { ui.lightbox = null; renderLightbox(); }
      if (e.key === "ArrowLeft") lightboxStap(-1);
      if (e.key === "ArrowRight") lightboxStap(1);
    } else if (e.key === "Escape") {
      sluitDialog();
    }
  });

  // Vegen in de grote weergave
  let veegX = null;
  const lbEl = $("#lightbox");
  lbEl.addEventListener("pointerdown", (e) => { veegX = e.clientX; });
  lbEl.addEventListener("pointerup", (e) => {
    if (veegX == null) return;
    const dx = e.clientX - veegX;
    veegX = null;
    if (Math.abs(dx) > 60) lightboxStap(dx < 0 ? 1 : -1);
  });

  // lang indrukken: geen menu (kopiëren, bewaren…) en geen selectie, behalve in invulvelden
  const invulveld = (t) => t && t.closest && t.closest("input, textarea");
  document.addEventListener("contextmenu", (e) => { if (!invulveld(e.target)) e.preventDefault(); });
  document.addEventListener("selectstart", (e) => { if (!invulveld(e.target)) e.preventDefault(); });

  window.addEventListener("beforeprint", () => {
    foto3d();
    renderPrintNu();
  });

  /* ---------- Start ---------- */
  $("#ontwerpen-count").textContent = ontwerpen.length;
  render();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // Voor tests en foutzoeken
  self.__grafmonument = { get ontwerp() { return ontwerp; }, get ontwerpen() { return ontwerpen; }, get voorbeeld() { return v3d; } };
})();
