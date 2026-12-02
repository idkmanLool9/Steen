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
  const browser = await chromium.launch();
  const errors = [];

  // ---- iPad liggend ----
  const ipad = devices["iPad Pro 11 landscape"] || devices["iPad (gen 7) landscape"];
  const ctx = await browser.newContext({ ...ipad });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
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
  await page.selectOption("#f-graf", "dubbel");
  await page.waitForTimeout(500);
  await shot(page, "6-overzicht");
  assert.strictEqual(await page.locator(".step.done").count(), 3);

  // afdrukweergave
  await page.emulateMedia({ media: "print" });
  await shot(page, "7-afdruk");
  assert.ok((await page.textContent("#print-sheet")).includes("Jan de Vries"));
  assert.ok((await page.textContent("#print-sheet")).includes("Indian Black"));
  await page.emulateMedia({ media: "screen" });

  // bewaard na herladen
  await page.reload();
  await page.waitForSelector(".overview");
  assert.strictEqual(await page.inputValue("#f-overledene"), "J. de Vries");
  assert.strictEqual(await page.inputValue("#f-graf"), "dubbel");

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
    return (await c.keys()).length >= 230;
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
