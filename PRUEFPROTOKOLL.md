# Prüfprotokoll vor jeder Veröffentlichung

Geprüft wird, was sich geändert hat. Es gibt drei Protokolle, die Versionsnummer bestimmt, welches gilt:

| Protokoll | Wann | Was läuft |
|---|---|---|
| **Klein** | 9.2.1: ein Fehler | die Basis und die Schritte zu den geänderten Teilen |
| **Mittel** | 9.3: gesammelte Verbesserungen | wie klein, dazu einmal durch Startseite, Sammlung und Scanner; bei Änderungen an der Erkennung auch 100 neue Karten |
| **Groß** | 10.0: großer Umbau | alle Schritte |

Die Basis läuft immer: `version`, `programm`, `privat`, `start`, `regeln` (zusammen unter einer Minute).

| Geändert | Dazu geprüft |
|---|---|
| Aussehen | `startseite`, `suche`, `sammlung`, `scanner` |
| Sammlung, Preise | `startseite`, `suche`, `sammlung`, `handgriffe`, `zustand`, `doppelte`, `preise`, `sicherung1` bis `3` |
| Scan-Ablauf | `scanner`, `stapel`, `ausschnitt`, `verrutscht`, `rand`, `glanz`, `testmodus` |
| Erkennung | `katalog`, `aufnahmen1`, `aufnahmen2`, `scanner`, `lernen` |
| Schäden | `schaeden`, `sammlung` |

Die genaue Zuordnung steht in `tools/umfang.mjs`. Das Programm liest die geänderten Dateien selbst aus. Ist eine Datei dort nicht zugeordnet, läuft alles.

Fällt ein Schritt durch oder fehlt Prüfmaterial, wird **nicht veröffentlicht**: Ursache allgemein beheben und das Protokoll dieser Version wiederholen. Gehören neue Karten dazu, dann mit 100 anderen. Lag der Fehler nur im Prüfprogramm und bleibt die App unverändert, genügt der betroffene Schritt.

`node tools/pruefen.mjs <Materialordner>` wählt die Schritte und endet mit „FREIGABE“ oder „NICHT VERÖFFENTLICHEN“. Sind neue Karten nötig, `NEU=<Liste>` voranstellen. `alles` anhängen erzwingt das volle Protokoll, Namen mit Komma prüfen einzelne Schritte.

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
| Schwieriger Stapel | `stapel` | eine hängen gebliebene Karte einmal zählt, zwei gleiche zweimal und schnell gelegte Karten nicht verloren gehen (höchstens eine davon darf zur Prüfung kommen) |
| App verlassen | `rueckkehr` | Kamera und Texterkennung nach einer Unterbrechung von selbst weiterlaufen oder ein Knopf zum Neustart da ist |
| Handgriffe | `handgriffe` | Scan-Zeit, Ausführung ändern und Rückgängig genau das richtige Exemplar treffen |
| | `zustand` | erst ein eingetragener Zustand den Wert senkt, Zeichen und Filter stimmen und „Nur eine davon“ genau ein Exemplar trifft, und mehrere gewählte Karten zusammen umgestellt und zurückgenommen werden |
| | `analyse` | Die Live-Ansicht zeigt am Notebook dieselbe Karte wie das iPhone, ausgeschaltet wird nichts gesendet |
| | `glanz`, `testmodus`, `lernen` | Reverse und Normal stimmen, der Testmodus nichts in die Sammlung schreibt, Korrekturen gelernt und vergessen werden |
| | `ausschnitt` | bei absichtlich schlecht eingestelltem Ausschnitt die App von selbst nachstellt und danach auch zwei gleiche Karten hintereinander zählt |
| | `verrutscht` | nach einem verrutschten Handy die Karte von selbst wiedergefunden wird und weiter richtig zählt |
| | `rand` | das Kamerabild immer das ganze Fenster füllt und der Rahmen sichtbar bleibt, egal wie weit der Ausschnitt verschoben ist |
| Startseite | `startseite` | Fächer, Wert, offene Karten und Knöpfe funktionieren, hell und dunkel, auf kleinem und großem Handy, Tablet und quer; nichts ragt über den Rand |
| Suche | `suche` | Name, Nummer, Set und Tippfehler finden die richtigen Karten mit Bild und Preis, auch ohne Internet; die Sammlung bleibt dabei unverändert |
| Sammlung | `sammlung`, `doppelte`, `preise` | Löschen, Rückgängig, Stückzahlen, Summen, Bildschirmbreite und der tägliche Preisabruf stimmen |
| Sicherung | `sicherung1` bis `3` | Sichern, Zurückholen, zwei Geräte, Abbruch, beschädigte Dateien und voller Speicher ohne Kartenverlust gehen |

Von Hand dazu: Bei Änderungen am Aussehen die Ansichten hell und dunkel ansehen, die README anpassen, bekannte Schwächen ehrlich nennen.

Nach dem Hochladen: `node tools/pruefen.mjs online` muss „completed, success“ melden. Taucht danach ein schwerer Fehler auf, die letzte gute Version mit einer **neuen, höheren** Nummer wieder veröffentlichen.

**Was das Protokoll nicht kann:** Es läuft am Computer mit nachgestellten Aufnahmen. Kamera, Tempo, Wärme und Speicher auf einem echten iPhone prüft es nicht.

Der Materialordner (nachgestellter Kartenständer, Filme, Aufnahmen, eine Beispielsammlung) enthält private Fotos und liegt deshalb nicht im Repository.
