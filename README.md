# Karten-Scanner (Testseite)

Erkennt Pokémon-Karten mit der Handykamera direkt im Browser. Kamerabilder und Ergebnisse bleiben auf dem Gerät.

**Benutzen:** Seite in Safari öffnen, *Kamera starten*, Karte in den Rahmen legen. Für Vollbild: *Teilen → Zum Home-Bildschirm*.

**Veröffentlichen:** Repository öffentlich anlegen, dann *Settings → Pages → Deploy from a branch → main → / (root)*. Es gibt keinen Bauschritt.

| Datei | Aufgabe |
|---|---|
| `app.js` | Kamera, Ablauf, Oberfläche |
| `worker.js`, `lib/ocr.js` | Texterkennung im Hintergrund |
| `lib/vision.js` | Kartenkanten finden, entzerren |
| `lib/text.js`, `lib/matcher.js`, `lib/engine.js` | Text auswerten, Karte zuordnen, Massenscan |
| `sw.js` | Offline-Speicher, mehrere Rechenkerne. **Bei jeder Änderung `VERSION` erhöhen**, bei neuen Modellen auch `BIG` |
| `tools/export-catalog.py` | Kartenkatalog neu erzeugen |

Tests: `npm test`. Lokal starten: beliebiger Webserver auf `localhost` (die Kamera braucht HTTPS oder localhost).

**Grenzen:** Holo und Reverse Holo werden nicht unterschieden. Energien aus Trainer-Kits und alte Promos ohne Gesamtzahl landen in der Prüfung.

**Herkunft:** Kartendaten [TCGdex](https://github.com/tcgdex/cards-database) (MIT), Texterkennung PP-OCRv6 über [RapidOCR](https://github.com/RapidAI/RapidOCR) (Apache 2.0), [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT). Kein offizielles Angebot von Pokémon, Nintendo oder Creatures.
