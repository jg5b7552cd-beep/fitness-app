# Stadion

Kalorien- und Nährwerttracker als Web-App fürs iPhone. Kein Konto, kein Server: Alle Einträge bleiben im Speicher des Geräts.

- Tagebuch mit frei benennbaren Mahlzeiten, Vorlagen und Schnelleintrag
- Barcode-Scan (Kamera, Foto oder Nummer) mit Produktdaten von [Open Food Facts](https://world.openfoodfacts.org)
- 179 Grundlebensmittel, eigene Lebensmittel, jeder Wert änderbar
- Tagesziele aus Körperdaten und Phase (Masse, Halten, Diät), alles überschreibbar
- Zielbereiche für Makros und 12 Mikronährstoffe, pro Tag oder im 7-Tage-Schnitt
- Gewichtsverlauf, Zeitplan zum Zielgewicht, tatsächlicher Verbrauch aus Einträgen und Gewicht
- Sicherung als Datei, funktioniert offline

## Auf dem iPhone installieren

Seite in Safari öffnen, auf Teilen tippen, dann „Zum Home-Bildschirm“.

## Aufbau

Reines HTML, CSS und JavaScript ohne Build-Schritt. Zum Testen reicht ein lokaler Webserver, z. B. `python3 -m http.server`.

| Datei | Inhalt |
| --- | --- |
| `app.js` | Oberfläche und Aktionen |
| `core.js` | Berechnungen, Produktsuche, Speicher (IndexedDB) |
| `scan.js` | Barcode-Leser |
| `foods.js` | Grundlebensmittel je 100 g |
| `sw.js` | Offline-Betrieb; bei Änderungen unter `vendor/` oder `icons/` die Nummer in `CACHE` erhöhen |

## Quellen

Produktdaten: Open Food Facts (ODbL). Grundlebensmittel: USDA National Nutrient Database, Release 28 (gemeinfrei), Kohlenhydrate ohne Ballaststoffe. Referenzwerte: DGE/ÖGE 2024, Obergrenzen EFSA 2024. Barcode-Leser: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT). Schrift: Barlow (OFL).

Die Angaben ersetzen keine ärztliche Beratung.
