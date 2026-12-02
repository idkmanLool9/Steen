# Grafmonument samenstellen

Een app voor de iPad. Samen met de familie kies je in vier stappen een grafmonument uit de natuursteenfolder:

1. **Letterplaat**: 174 modellen (series 1000 tot en met 5000). Je kunt filteren per serie of zoeken op nummer, modellen met een ster op een lijstje zetten en ze groot bekijken. Onder "Voorbeelden" staan de 3D-weergaven uit de folder.
2. **Onderbouw**: de 48 ontwerpen voor een enkel graf, of "geen onderbouw".
3. **Steensoort**: de 72 steensoorten uit de folder. Je zoekt op naam, land of andere benaming. De onderbouw kan in dezelfde steen of in een andere.
4. **Overzicht**: gegevens van de familie, de tekst op de steen, maten en prijs/afspraken. Van hieruit druk je af of bewaar je als PDF.

Elk ontwerp wordt automatisch bewaard, **alleen op de iPad zelf**. Er gaat niets naar internet. Onder "Ontwerpen" open je eerdere ontwerpen weer of verwijder je ze. Als je in Safari de websitegegevens wist, ben je de ontwerpen kwijt.

## Op de iPad zetten

De app bestaat uit gewone webbestanden. Hij moet één keer via een webadres (https) bereikbaar zijn, bijvoorbeeld met GitHub Pages:

1. Op GitHub: **Settings → Pages → Build and deployment → Deploy from a branch**. Kies de branch met deze bestanden en de map `/ (root)`.
2. Open het adres dat GitHub geeft (`https://<gebruiker>.github.io/<repo>/`) in **Safari** op de iPad.
3. Tik op **Deel** (vierkantje met pijl) en kies **Zet op beginscherm**.

Open de app daarna één keer met internet. Hij zet dan alle plaatjes op de iPad en werkt vanaf dat moment ook zonder internet.

**Afdrukken of PDF maken:** kies in het overzicht **Afdrukken / PDF**. In het afdrukscherm van de iPad kun je via Deel ook als PDF bewaren of mailen.

## Aanpassen

- **Modellen, onderbouwen en steensoorten** staan in `js/data.js`. Dat is gewone tekst. Een steensoort toevoegen is één regel extra bij `"stenen"`.
- **Na elke wijziging** verhoog je `VERSIE` in `sw.js`. Dan haalt de iPad de nieuwe versie op zodra hij internet heeft.
- **De plaatjes** zijn uit de gescande folder geknipt met de scripts in `tools/` (zie hieronder).

## Wat opviel in de folder

- **Dubbele nummers:** 3023 en 5006 staan elk twee keer in de folder, bij verschillende modellen. In de app heten ze "3023 (1)", "3023 (2)", "5006 (1)" en "5006 (2)".
- **Dubbel graf:** het hoofdstuk "Onderbouw – dubbel graf" bevat geen ontwerpen. Daarom kun je in de app alleen onderbouwen voor een enkel graf kiezen. Bij het overzicht kun je wel "Dubbel graf" aangeven.
- **Orion en Orion Donker** hebben in de folder precies dezelfde andere benamingen (Vizag Blue, Bahama Blue). Dat is overgenomen zoals het er staat.
- **Prijzen:** er staan geen prijzen in de folder. Die vul je zelf in bij "Prijs en afspraken".

## Voor ontwikkelaars

```
python3 -m http.server 8765 --bind 127.0.0.1        # app lokaal starten
node tests/smoke.cjs http://127.0.0.1:8765/         # test in een nagebootste iPad (Playwright)
```

De test loopt alle stappen door in een liggende en een staande iPad. Hij controleert ook de afdrukweergave, het bewaren na herladen, de lijst met ontwerpen en of de app offline werkt.

Plaatjes opnieuw maken uit de PDF (Python met `opencv-python-headless`, `numpy` en `Pillow`):

```
pdfimages -j Natuursteen_folder.pdf pages/p              # pagina-scans (300 dpi)
python3 tools/crop_scans.py pages uit                    # modellen en onderbouwen uitknippen
python3 tools/crop_renders.py pages uit                  # 3D-voorbeelden uitknippen
python3 tools/finish_images.py uit img                   # ruis weg, WebP maken
```
