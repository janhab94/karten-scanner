# Prüfprotokoll vor jeder Veröffentlichung

Jede neue Version durchläuft alle Punkte. Fällt einer durch oder fehlt Prüfmaterial, wird **nicht veröffentlicht**: Ursache allgemein beheben und das ganze Protokoll wiederholen, mit 100 anderen neuen Karten.

Lag der Fehler nur im Prüfprogramm und bleibt die App unverändert, genügt es, den betroffenen Schritt zu wiederholen.

`NEU=<Liste> node tools/pruefen.mjs <Materialordner>` prüft alles nacheinander und endet mit „FREIGABE“ oder „NICHT VERÖFFENTLICHEN“. Einzelne Schritte: Namen mit Komma anhängen.

| Bereich | Schritt | Bestanden, wenn … |
|---|---|---|
| Grundlagen | `version` | die Nummer höher ist als die veröffentlichte (sonst behalten Geräte die alten Dateien) |
| | `programm` | keine Programmdatei einen Schreibfehler hat |
| | `privat` | keine Schlüssel, privaten Adressen, Fotos oder Sammlungsdaten ins öffentliche Repository geraten |
| | `start` | alle Ansichten ohne Fehler aufgehen und die App auch ohne Netz mit derselben Sammlung startet |
| Erkennung | `regeln`, `schaeden`, `katalog` | alle automatischen Tests bestehen |
| | `aufnahmen1`, `aufnahmen2` | 4.000 frühere Testkarten: **0 falsch**, höchstens 1 % weniger gezählt als beim besten Stand |
| | `neueKarten` | 100 noch nie benutzte Karten: **0 falsch**, mindestens 84 gezählt |
| Scanner | `scanner` | im Film des Kartenständers alle Karten stimmen und zwei gleiche hintereinander zweimal zählen |
| | `glanz`, `testmodus`, `lernen` | Reverse und Normal stimmen, der Testmodus nichts in die Sammlung schreibt, Korrekturen gelernt und vergessen werden |
| | `ausschnitt` | bei absichtlich schlecht eingestelltem Ausschnitt die App von selbst nachstellt und danach auch zwei gleiche Karten hintereinander zählt |
| Startseite | `startseite` | Fächer, Wert, offene Karten und Knöpfe funktionieren, hell und dunkel, auf kleinem und großem Handy, Tablet und quer; nichts ragt über den Rand |
| Sammlung | `sammlung`, `doppelte`, `preise` | Löschen, Rückgängig, Stückzahlen, Summen, Bildschirmbreite und der tägliche Preisabruf stimmen |
| Sicherung | `sicherung1` bis `3` | Sichern, Zurückholen, zwei Geräte, Abbruch, beschädigte Dateien und voller Speicher ohne Kartenverlust gehen |

Von Hand dazu: Bei Änderungen am Aussehen die Ansichten hell und dunkel ansehen, die README anpassen, bekannte Schwächen ehrlich nennen.

Nach dem Hochladen: `node tools/pruefen.mjs online` muss „completed, success“ melden. Taucht danach ein schwerer Fehler auf, die letzte gute Version mit einer **neuen, höheren** Nummer wieder veröffentlichen.

**Was das Protokoll nicht kann:** Es läuft am Computer mit nachgestellten Aufnahmen. Kamera, Tempo, Wärme und Speicher auf einem echten iPhone prüft es nicht.

Der Materialordner (nachgestellter Kartenständer, Filme, Aufnahmen, eine Beispielsammlung) enthält private Fotos und liegt deshalb nicht im Repository.
