# Stadion

Kalorien- und Nährwerttracker als Web-App fürs iPhone. Kein Konto, kein Server: Alle Einträge bleiben im Speicher des Geräts.

- Tagebuch mit frei benennbaren Mahlzeiten, Vorlagen und Schnelleintrag
- Barcode-Scan (Kamera, Foto oder Nummer) mit Produktdaten von [Open Food Facts](https://world.openfoodfacts.org)
- Rund 7.000 Lebensmittel und Gerichte mit Vitaminen und Mineralstoffen, eigene Lebensmittel, jeder Wert änderbar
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
| `foods.js` | Häufige Grundlebensmittel mit einfachen Namen, stehen in der Suche oben |
| `data/bls-4.json` | Bundeslebensmittelschlüssel, je 100 g |
| `sw.js` | Offline-Betrieb; bei Änderungen unter `data/`, `vendor/` oder `icons/` den Dateinamen ändern oder die Nummer in `CACHE` erhöhen |

## Quellen

Produktdaten: Open Food Facts (ODbL). Lebensmittel und Gerichte: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0, Karlsruhe, DOI 10.25826/Data20251217-134202-0, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Verwendet ist ein Auszug mit 20 Nährwerten, gerundet, ohne tiefgekühlte Dubletten und mit ergänzten Portionsgrößen, umgewandelt aus [waistline-bls](https://github.com/mafeu/waistline-bls). Grundlebensmittel: USDA National Nutrient Database, Release 28 (gemeinfrei), Kohlenhydrate ohne Ballaststoffe. Referenzwerte: DGE/ÖGE 2024, Obergrenzen EFSA 2024. Barcode-Leser: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT). Schrift: Barlow (OFL).

Die Angaben ersetzen keine ärztliche Beratung.
