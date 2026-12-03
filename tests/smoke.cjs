/* Rooktest: doorloopt de hele app in een nagebootste iPad (liggend en staand) en controleert offline werking.
 *
 * Gebruik:  python3 -m http.server 8765 --bind 127.0.0.1   (in de map van de app)
 *           node tests/smoke.cjs [http://127.0.0.1:8765/] [map-voor-screenshots]
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { chromium, devices } = require("playwright");

const URL = process.argv[2] || "http://127.0.0.1:8765/";
const SHOTS = process.argv[3] || null;
const ROOT = path.join(__dirname, "..");

async function shot(page, name) {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + ".png") });
}

function checkData() {
  global.self = global;
  require(path.join(ROOT, "js/data.js"));
  const C = global.CATALOGUS;
  assert.strictEqual(C.modellen.length, 174, "aantal modellen");
  assert.strictEqual(C.onderbouw.length, 48, "aantal onderbouwen");
  assert.strictEqual(C.stenen.length, 72, "aantal steensoorten");
  for (const list of [C.modellen, C.onderbouw, C.stenen]) {
    assert.strictEqual(new Set(list.map((x) => x.id)).size, list.length, "unieke ids");
  }
  for (const x of [...C.modellen, ...C.onderbouw, ...C.voorbeelden]) {
    assert.ok(fs.existsSync(path.join(ROOT, x.img)), "plaatje ontbreekt: " + x.img);
  }
  const series = new Set(C.series.map((s) => s.id));
  for (const m of C.modellen) assert.ok(series.has(m.serie), "onbekende serie " + m.serie);
  console.log("data ok");
}

async function main() {
  checkData();
  // WebGL voor het 3D-voorbeeld (zonder grafische kaart: softwarematig)
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const errors = [];
  // meldingen van de software-GPU zelf zijn geen fouten van de app
  const gpuRuis = (t) => /GPU stall|GL_|WebGL|swiftshader|ReadPixels/i.test(t);

  // ---- iPad liggend ----
  const ipad = devices["iPad Pro 11 landscape"] || devices["iPad (gen 7) landscape"];
  const ctx = await browser.newContext({ ...ipad });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !gpuRuis(m.text()) && errors.push(m.text()));
  await page.goto(URL);
  await page.waitForSelector(".tile");
  assert.strictEqual(await page.locator("#model-grid .tile").count(), 174);
  await shot(page, "1-letterplaat-liggend");

  // filter op serie en zoek op nummer
  await page.click('.chip[data-serie="3000"]');
  assert.strictEqual(await page.locator("#model-grid .tile").count(), 24);
  await page.click('.chip[data-serie="alle"]');
  await page.fill("#zoek-model", "250");
  assert.strictEqual(await page.locator("#model-grid .tile").count(), 9); // 2501-2509
  await page.fill("#zoek-model", "2517");
  await page.press("#zoek-model", "Enter");
  assert.strictEqual(await page.evaluate(() => self.__grafmonument.ontwerp.model), "2517");
  await page.fill("#zoek-model", "");

  // lijstje
  await page.click('.tile[data-id="1001"] [data-act=fav]');
  await page.click('.tile[data-id="3501"] [data-act=fav]');
  await page.click('[data-act=toon-lijstje][data-soort=model]');
  assert.strictEqual(await page.locator("#model-grid .tile").count(), 2);

  // groot bekijken + kiezen vanuit de grote weergave
  await page.click('.tile[data-id="3501"] [data-act=zoom]');
  await page.waitForSelector(".lb");
  await page.waitForTimeout(300);
  await shot(page, "2-groot-bekijken");
  await page.click("[data-act=lb-kies]");
  assert.ok(await page.locator("#lightbox").isHidden());
  assert.strictEqual(await page.evaluate(() => self.__grafmonument.ontwerp.model), "3501");
  await page.click('[data-act=toon-lijstje][data-soort=model]');

  // voorbeelden
  await page.click("[data-act=voorbeelden]");
  await page.waitForSelector(".lb-stage.wide img");
  await page.click("[data-act=lb-volgende]");
  assert.match(await page.textContent(".lb-count"), /^2 \/ 8$/);
  await page.waitForTimeout(300);
  await shot(page, "3-voorbeelden");
  await page.keyboard.press("Escape");

  // onderbouw
  await page.click(".sum-next");
  await page.waitForSelector(".grid.bases");
  assert.strictEqual(await page.locator(".grid.bases .tile").count(), 49); // 48 + "geen"
  await page.click('.tile[data-id="12"] [data-act=kies]');
  await shot(page, "4-onderbouw");

  // steensoort: verschillende steen voor onderbouw
  await page.click(".sum-next");
  await page.waitForSelector("#steen-grid");
  await page.fill("#zoek-steen", "regal");
  assert.strictEqual(await page.locator("#steen-grid .stone").count(), 1); // Indian Impala Dark (ook: Regal Black)
  await page.fill("#zoek-steen", "");
  await page.click('.chip[data-land="Noorwegen"]');
  assert.strictEqual(await page.locator("#steen-grid .stone").count(), 5); // Brown Antique, Brown Pearl, 3x Labrador
  await page.click('.chip[data-land="alle"]');
  await page.click("#zelfde");
  await page.click('[data-doel="letterplaat"]');
  await page.click('.stone[data-id="imperial-red-nh-red"]');
  await page.click('[data-doel="onderbouw"]');
  await page.click('.stone[data-id="indian-black"]');
  await shot(page, "5-steensoort");
  const o = await page.evaluate(() => self.__grafmonument.ontwerp);
  assert.deepStrictEqual(o.steen, { letterplaat: "imperial-red-nh-red", onderbouw: "indian-black", zelfde: false });

  // overzicht + gegevens
  await page.click(".sum-next");
  await page.waitForSelector(".overview");
  await page.fill("#f-overledene", "J. de Vries");
  await page.fill("#f-klant", "Familie de Vries");
  await page.fill("#f-tekst", "Hier rust\nJan de Vries\n1940 – 2026");

  // 3D-voorbeeld: er komt een tekening en de knoppen voor het standpunt werken
  await page.waitForSelector("#v3d-plek canvas", { timeout: 20000 });
  await page.click('[data-kijk="voor"]');
  await page.click('[data-kijk="schuin"]');
  await page.selectOption("#f-letterkleur", "zilver");
  await page.selectOption("#f-lettertype", "modern");
  assert.deepStrictEqual(await page.evaluate(() => self.__grafmonument.ontwerp.letters), { kleur: "zilver", type: "modern" });

  // versiering: symbool en foto op de steen, vaas en lantaarn op het graf
  const foto = path.join(ROOT, global.CATALOGUS.voorbeelden[0].img);
  assert.strictEqual(await page.locator(".sym-grid .sym").count(), 20, "19 symbolen + geen");
  assert.ok(await page.locator("#f-symboolPlek").isDisabled(), "plaats pas te kiezen met een symbool");
  await page.click('[data-symbool="duif"]');
  assert.ok(await page.locator('[data-symbool="duif"]').evaluate((e) => e.classList.contains("on")));
  await page.selectOption("#f-symboolPlek", "beide");
  await page.selectOption("#f-symboolMaat", "16");
  await page.setInputFiles("#foto-invoer", foto);
  await page.waitForSelector(".foto-ovaal img");
  await page.selectOption("#f-fotoPlek", "links");
  await page.selectOption("#f-vaas", "links");
  await page.selectOption("#f-lantaarn", "rechts");
  await page.selectOption("#f-accMateriaal", "rvs");
  const vs = await page.evaluate(() => self.__grafmonument.ontwerp.versiering);
  assert.strictEqual(vs.symbool, "duif");
  assert.strictEqual(vs.symboolPlek, "beide");
  assert.strictEqual(vs.symboolMaat, 16);
  assert.match(vs.foto, /^data:image\/jpeg;base64,/, "foto verkleind als JPEG bewaard");

  // tekst/symbool/foto zelf verslepen op de steen (vooraanzicht, midden van de plaat)
  assert.ok(!(await page.locator("#schuif-terug").isVisible()), "terugknop pas na verslepen");
  await page.click('[data-kijk="voor"]');
  await page.waitForTimeout(1500);
  const doek = await page.locator("#v3d-plek canvas").boundingBox();
  const mx = doek.x + doek.width / 2, my = doek.y + doek.height / 2 + 20;
  await page.mouse.move(mx, my);
  await page.mouse.down();
  await page.mouse.move(mx + 60, my + 40, { steps: 8 });
  await page.mouse.up();
  const sch = await page.evaluate(() => self.__grafmonument.ontwerp.versiering.schuif);
  assert.strictEqual(Object.keys(sch).length, 1, "één ding versleept: " + JSON.stringify(sch));
  const [sdx, sdy] = Object.values(sch)[0];
  assert.ok(sdx > 2 && sdy > 2, "naar rechtsonder versleept");
  assert.ok(await page.locator("#schuif-terug").isVisible());
  await page.click("#schuif-terug");
  assert.deepStrictEqual(await page.evaluate(() => self.__grafmonument.ontwerp.versiering.schuif), {});
  await page.click('[data-kijk="schuin"]');
  assert.ok(vs.foto.length < 200000, "foto past ruim in de opslag");
  assert.deepStrictEqual([vs.fotoPlek, vs.vaas, vs.lantaarn, vs.accMateriaal], ["links", "links", "rechts", "rvs"]);
  // vaas (draaivorm) en lantaarn (met kaars) staan in het 3D-voorbeeld
  await page.waitForFunction(() => {
    const tel = {};
    self.__grafmonument.voorbeeld.scene.traverse((x) => { if (x.geometry) tel[x.geometry.type] = (tel[x.geometry.type] || 0) + 1; });
    return tel.LatheGeometry === 1 && tel.ConeGeometry === 1;
  }, null, { timeout: 15000 });
  await page.locator(".ov-vers").scrollIntoViewIfNeeded();
  await shot(page, "6d-versiering");

  // bedrijfsgegevens: standaard die van het klooster, met logo; aanpassen en terugzetten kan
  await page.click("#btn-bedrijf");
  await page.waitForSelector(".dlg-bedrijf");
  assert.strictEqual(await page.inputValue("#b-naam"), "Syrisch-Orthodoxe Kerk van Antiochië");
  assert.strictEqual(await page.inputValue("#b-kvk"), "58679561");
  assert.strictEqual(await page.getAttribute(".logo-vak img", "src"), "img/logo.jpg");
  await shot(page, "6e-bedrijf");
  await page.fill("#b-naam", "Ander bedrijf");
  await page.setInputFiles("#logo-invoer", foto);
  await page.waitForFunction(() => /^data:image\/png/.test(document.querySelector(".logo-vak img").src));
  assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("grafmonument.bedrijf")).naam), "Ander bedrijf");
  await page.click(".dlg-bedrijf [data-act=bedrijf-standaard]");
  assert.strictEqual(await page.inputValue("#b-naam"), "Syrisch-Orthodoxe Kerk van Antiochië");
  assert.strictEqual(await page.getAttribute(".logo-vak img", "src"), "img/logo.jpg");
  await page.click(".dlg-bedrijf [data-act=dlg-sluit]");

  // maten: standaard bij een dubbel graf, en zelf aanpassen
  await page.selectOption("#f-graf", "dubbel");
  await page.waitForSelector('[data-maat="grafbreedte"]');
  assert.strictEqual(await page.inputValue('[data-maat="grafbreedte"]'), "200");
  assert.strictEqual(await page.locator("#schets-voor svg").count(), 1);
  assert.strictEqual(await page.locator("#schets-boven svg").count(), 1);
  const hoogte = () => page.textContent(".totaal b").then((t) => parseInt(t, 10));
  const voor = await hoogte();
  const plaatH = parseInt(await page.inputValue('[data-maat="plaatHoogte"]'), 10);
  await page.fill('[data-maat="plaatHoogte"]', String(plaatH + 10));
  assert.strictEqual(await hoogte(), voor + 10, "totale hoogte loopt mee");
  assert.ok(await page.locator('[data-maat="plaatHoogte"]').evaluate((e) => e.closest(".maat").classList.contains("eigen")));
  await page.waitForTimeout(600);
  await shot(page, "6-overzicht");
  await page.locator(".ov-maten").scrollIntoViewIfNeeded();
  await shot(page, "6b-maten");
  assert.strictEqual(await page.locator(".step.done").count(), 3);

  // afdrukweergave (emulateMedia stuurt geen beforeprint: zelf sturen, zoals Safari doet)
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  await shot(page, "7-afdruk");
  assert.ok((await page.textContent("#print-sheet")).includes("Jan de Vries"));
  assert.ok((await page.textContent("#print-sheet")).includes("Indian Black"));
  assert.ok((await page.textContent("#print-sheet")).includes("200 × 200 cm"), "grafmaat op de afdruk");
  assert.strictEqual(await page.locator("#print-sheet .ps-blad").count(), 2, "twee bladen: ontwerp en werktekening");
  assert.strictEqual(await page.locator("#print-sheet .ps-fotos img").count(), 2, "3D-foto's op de afdruk (schuin en voorkant)");
  assert.strictEqual(await page.locator("#print-sheet .ps-schets svg").count(), 3, "voor-, zij- en bovenaanzicht");
  assert.ok((await page.textContent("#print-sheet")).includes("Blad 2 van 2"));
  // bedrijfsgegevens en versiering op de afdruk, geen offertenummer
  const blad = await page.textContent("#print-sheet");
  for (const t of ["Ontwerp grafmonument", "Syrisch-Orthodoxe Kerk van Antiochië", "Glanerbrugstraat 33", "KvK 58679561", "Duif", "Fotomedaillon", "Vaas en lantaarn"]) {
    assert.ok(blad.includes(t), "op de afdruk: " + t);
  }
  for (const t of ["Offerte", "Geldig tot", "btw", "IBAN"]) assert.ok(!blad.includes(t), "niet op de afdruk: " + t);
  assert.strictEqual(await page.getAttribute("#print-sheet .ps-logo", "src"), "img/logo.jpg", "logo op de afdruk");
  await page.emulateMedia({ media: "screen" });

  // bewaard na herladen
  await page.reload();
  await page.waitForSelector(".overview");
  assert.strictEqual(await page.inputValue("#f-overledene"), "J. de Vries");
  assert.strictEqual(await page.inputValue("#f-graf"), "dubbel");
  assert.strictEqual(await page.inputValue('[data-maat="plaatHoogte"]'), String(plaatH + 10), "eigen maat bewaard");
  assert.strictEqual(await page.evaluate(() => self.__grafmonument.ontwerp.versiering.symbool), "duif", "versiering bewaard");

  await page.click("[data-act=maten-standaard]");
  assert.strictEqual(await page.inputValue('[data-maat="plaatHoogte"]'), String(plaatH));

  // grafmaat kiezen via het kaartje in de keuzebalk
  assert.match(await page.textContent("#summary .sum-graf"), /Dubbel graf.*200 × 200 cm/s);
  await page.click("#summary .sum-graf");
  await page.waitForSelector(".dlg-graf");
  await page.click('.dlg-graf [data-graf="anders"]');
  await page.fill('#dialog [data-maat="graflengte"]', "250");
  assert.match(await page.textContent("#summary .sum-graf"), /Andere maat.*250 × 200 cm/s);
  await shot(page, "6c-grafmaat");
  await page.click(".dlg-graf [data-act=dlg-sluit]");
  assert.ok(await page.locator("#dialog").isHidden());
  assert.strictEqual(await page.inputValue('#maatvelden [data-maat="graflengte"]'), "250");
  assert.strictEqual(await page.inputValue("#f-graf"), "anders");
  await page.click("#summary .sum-graf");
  await page.click('.dlg-graf [data-graf="dubbel"]');
  await page.click(".dlg-graf [data-act=dlg-sluit]");
  assert.strictEqual(await page.inputValue('#maatvelden [data-maat="graflengte"]'), "200");

  // nieuw ontwerp; oud staat in de lijst en is weer te openen
  await page.click("#btn-nieuw");
  await page.waitForSelector("#model-grid");
  assert.strictEqual(await page.evaluate(() => self.__grafmonument.ontwerp.model), null);
  await page.click('.tile[data-id="1501"] [data-act=kies]');
  await page.click("#btn-ontwerpen");
  assert.strictEqual(await page.locator(".dlg li").count(), 2);
  await shot(page, "8-ontwerpen");
  await page.click('.dlg li:not(.current) [data-act=ontwerp-open]');
  await page.waitForSelector(".overview");
  assert.strictEqual(await page.inputValue("#f-overledene"), "J. de Vries");

  // verwijderen vraagt eerst bevestiging
  await page.click("#btn-ontwerpen");
  const weg = page.locator(".dlg li:not(.current) [data-act=ontwerp-weg]");
  await weg.click();
  assert.strictEqual(await page.locator(".dlg li").count(), 2);
  await weg.click();
  assert.strictEqual(await page.locator(".dlg li").count(), 1);
  await page.click(".dlg [data-act=dlg-sluit] >> nth=0");

  // offline: service worker heeft alles in de cache
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => {
    const keys = await caches.keys();
    if (!keys.length) return false;
    const c = await caches.open(keys[0]);
    return (await c.keys()).length >= 236;
  }, null, { timeout: 30000 });
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector(".overview");
  await page.click('.step[data-step="letterplaat"]');
  await page.waitForFunction(() => [...document.querySelectorAll("#model-grid img")].slice(0, 12).every((i) => i.complete && i.naturalWidth > 0));
  await ctx.setOffline(false);
  console.log("liggend + offline ok");
  await ctx.close();

  // ---- iPad staand ----
  const staand = devices["iPad Pro 11"] || devices["iPad (gen 7)"];
  const ctx2 = await browser.newContext({ ...staand });
  const p2 = await ctx2.newPage();
  p2.on("pageerror", (e) => errors.push(String(e)));
  await p2.goto(URL);
  await p2.waitForSelector(".tile");
  await p2.click('.tile[data-id="2005"] [data-act=kies]');
  await shot(p2, "9-letterplaat-staand");
  const bar = await p2.locator("#summary").boundingBox();
  const vp = p2.viewportSize();
  assert.ok(bar.y + bar.height <= vp.height + 1 && bar.y > vp.height / 2, "keuzebalk staat onderin");
  await p2.click(".sum-next");
  await p2.click(".sum-next");
  await p2.click(".sum-next");
  await p2.waitForSelector(".overview");
  await p2.waitForSelector("#v3d-plek canvas", { timeout: 20000 });
  await p2.waitForTimeout(400);
  await shot(p2, "10-overzicht-staand");
  await ctx2.close();

  await browser.close();
  assert.deepStrictEqual(errors, [], "geen fouten in de console");
  console.log("alles ok");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
