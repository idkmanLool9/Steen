/* Grafmonument samenstellen: letterplaat → onderbouw → steensoort → overzicht.
 * Alles draait in de browser; ontwerpen worden alleen in de opslag van deze iPad (localStorage) bewaard. */
(function () {
  "use strict";

  const C = self.CATALOGUS;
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
  const KEY = { ontwerpen: "grafmonument.ontwerpen", huidig: "grafmonument.huidig", lijstje: "grafmonument.lijstje", stap: "grafmonument.stap" };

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
    };
  }

  let ontwerpen = store.get(KEY.ontwerpen, []);
  let ontwerp = ontwerpen.find((o) => o.id === store.get(KEY.huidig, null)) || nieuwOntwerp();
  let lijstje = Object.assign({ model: [], onderbouw: [] }, store.get(KEY.lijstje, {}));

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
    return !!(o.model || o.onderbouw || o.steen.letterplaat || o.steen.onderbouw ||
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
          <span class="stone-name">${esc(s.naam)}</span>
          <span class="stone-land">${esc(s.land)}</span>
          ${s.ook.length ? `<span class="stone-ook">ook: ${esc(s.ook.join(", "))}</span>` : ""}
          ${tags.length ? `<span class="stone-tag">${tags.join(" + ")}</span>` : ""}
        </button>`;
    }).join("");
  }

  /* Overzicht */
  function viewOverzicht() {
    const m = ontwerp.model && modelById.get(ontwerp.model);
    const o = heeftOnderbouw() && baseById.get(ontwerp.onderbouw);
    const lp = steenVoor("letterplaat"), ob = steenVoor("onderbouw");
    const g = ontwerp.gegevens;
    const fig = (stap, img, cap, leeg) => img
      ? `<figure class="ov-fig"><img src="${img}" alt=""><figcaption>${esc(cap)}</figcaption></figure>`
      : `<figure class="ov-fig"><button class="ph" data-goto="${stap}">${esc(leeg)}</button></figure>`;
    const field = (key, label, type = "text", extra = "") =>
      `<div class="field ${type === "textarea" || key === "maten" ? "full" : ""}"><label for="f-${key}">${label}</label>${type === "textarea"
        ? `<textarea id="f-${key}" data-veld="${key}" ${extra}>${esc(g[key])}</textarea>`
        : `<input id="f-${key}" data-veld="${key}" type="${type}" value="${esc(g[key])}" ${extra}>`}</div>`;
    return `
      <div class="overview">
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
            <dt>Steen letterplaat</dt><dd>${lp ? esc(lp.naam) + ` <span style="color:var(--muted);font-weight:500">· ${esc(lp.land)}</span>` : `<button class="link" data-goto="steen">kiezen</button>`}</dd>
            <dt>Onderbouw</dt><dd>${ontwerp.onderbouw === "geen" ? "Geen" : o ? "Nummer " + esc(o.id) : `<button class="link" data-goto="onderbouw">kiezen</button>`}</dd>
            ${heeftOnderbouw() ? `<dt>Steen onderbouw</dt><dd>${ob ? esc(ob.naam) + (ontwerp.steen.zelfde ? ` <span style="color:var(--muted);font-weight:500">(zelfde als letterplaat)</span>` : "") : `<button class="link" data-goto="steen">kiezen</button>`}</dd>` : ""}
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
            ${field("begraafplaats", "Begraafplaats / grafnummer", "text")}
            <div class="field"><label for="f-graf">Graf</label>
              <select id="f-graf" data-veld="graf">
                <option value="enkel" ${g.graf === "enkel" ? "selected" : ""}>Enkel graf</option>
                <option value="dubbel" ${g.graf === "dubbel" ? "selected" : ""}>Dubbel graf</option>
                <option value="anders" ${g.graf === "anders" ? "selected" : ""}>Anders (zie afspraken)</option>
              </select></div>
            ${field("tekst", "Tekst op de steen", "textarea", 'placeholder="Namen, data, spreuk, lettertype, kleur van de letters…"')}
            ${field("maten", "Maten", "text", 'placeholder="bijv. letterplaat 90 × 80 cm, onderbouw 100 × 200 cm"')}
            ${field("afspraken", "Prijs en afspraken", "textarea", 'placeholder="Prijs, levertijd, plaatsing, aanbetaling…"')}
          </div>
          <div class="ov-actions">
            <button class="btn primary" data-act="print">Afdrukken / PDF</button>
            <button class="btn" data-act="nieuw">Nieuw ontwerp</button>
          </div>
          <p class="privacy">Wordt automatisch bewaard, alleen op deze iPad. Laatst bewaard: <span id="laatst">${ontwerp.gewijzigd ? new Date(ontwerp.gewijzigd).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" }) : "nog niet"}</span>.</p>
        </section>
      </div>`;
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
      ${volgende
        ? `<button class="btn primary block sum-next" data-goto="${volgende}">Verder: ${STAP_NAAM[volgende]} →</button>`
        : `<button class="btn primary block sum-next" data-act="print">Afdrukken / PDF</button>`}
      <p class="sum-note">Automatisch bewaard op deze iPad</p>`;
    // Steen-thumb: toon de naam als letters
    const st = $("#summary .sum-item[data-goto=steen] .sum-thumb");
    if (st && lp) st.innerHTML = `<span style="font-size:20px;font-weight:700;color:var(--ink)">${esc(initialen(lp.naam))}</span>`;
  }

  function initialen(naam) {
    return naam.replace(/\(.*?\)/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  }

  /* Afdrukvel (wordt alleen bij afdrukken getoond) */
  function renderPrint() {
    const m = ontwerp.model && modelById.get(ontwerp.model);
    const o = heeftOnderbouw() && baseById.get(ontwerp.onderbouw);
    const lp = steenVoor("letterplaat"), ob = steenVoor("onderbouw");
    const g = ontwerp.gegevens;
    const rij = (k, v) => (v ? `<tr><th>${k}</th><td>${esc(v)}</td></tr>` : "");
    const grafTekst = { enkel: "Enkel graf", dubbel: "Dubbel graf", anders: "Anders (zie afspraken)" }[g.graf] || "";
    $("#print-sheet").innerHTML = `
      <div class="ps-head"><h1>Ontwerp grafmonument</h1><div>${esc(datum(ontwerp.gewijzigd || ontwerp.aangemaakt))}</div></div>
      <div class="ps-figs">
        ${m ? `<figure><img src="${m.img}" alt=""><figcaption>Letterplaat ${esc(modelLabel(m))}</figcaption></figure>` : ""}
        ${o ? `<figure><img src="${o.img}" alt="" style="max-height:80mm"><figcaption>Onderbouw ${esc(o.id)}</figcaption></figure>` : ""}
      </div>
      <table class="ps-table">
        ${rij("Naam overledene", g.overledene)}
        ${rij("Contactpersoon", g.klant)}
        ${rij("Telefoon", g.telefoon)}
        ${rij("E-mail", g.email)}
        ${rij("Begraafplaats / grafnummer", g.begraafplaats)}
        ${rij("Graf", grafTekst)}
        ${rij("Letterplaat", m ? "Model " + modelLabel(m) + " (" + serieById.get(m.serie).omschrijving.toLowerCase() + ")" : "")}
        ${rij("Steen letterplaat", lp ? lp.naam + " — " + lp.land : "")}
        ${rij("Onderbouw", ontwerp.onderbouw === "geen" ? "Geen" : o ? "Nummer " + o.id : "")}
        ${rij("Steen onderbouw", heeftOnderbouw() && ob ? ob.naam + " — " + ob.land : "")}
        ${rij("Maten", g.maten)}
      </table>
      <div class="ps-block"><h2>Tekst op de steen</h2><div class="pre">${esc(g.tekst)}</div></div>
      <div class="ps-block"><h2>Prijs en afspraken</h2><div class="pre">${esc(g.afspraken)}</div></div>
      <div class="ps-foot">Modelnummers volgens de natuursteenfolder.</div>`;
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
    const t = e.target.closest("[data-act],[data-goto],[data-step],[data-serie],[data-land],[data-doel]");
    if (!t) {
      if (e.target.id === "lightbox") { ui.lightbox = null; renderLightbox(); }
      if (e.target.id === "dialog") sluitDialog();
      return;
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
        renderPrint();
        window.print();
        break;
      case "nieuw":
        nieuw();
        break;
      case "dlg-sluit":
        sluitDialog();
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
    } else if (t.dataset.veld) {
      ontwerp.gegevens[t.dataset.veld] = t.value;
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
      bewaar();
      renderPrint();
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

  window.addEventListener("beforeprint", renderPrint);

  /* ---------- Start ---------- */
  $("#ontwerpen-count").textContent = ontwerpen.length;
  render();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // Voor tests en foutzoeken
  self.__grafmonument = { get ontwerp() { return ontwerp; }, get ontwerpen() { return ontwerpen; } };
})();
