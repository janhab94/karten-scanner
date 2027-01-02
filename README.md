# Foliant (Testseite)

Erkennt Pokémon-Karten mit der Handykamera direkt im Browser. Kamerabilder und Ergebnisse bleiben auf dem Gerät.

**Benutzen:** Seite in Safari öffnen, *Kamera starten*, Karte in den Rahmen legen. Für Vollbild: *Teilen → Zum Home-Bildschirm*.

**Veröffentlichen:** Repository öffentlich anlegen, dann *Settings → Pages → Deploy from a branch → main → / (root)*. Es gibt keinen Bauschritt.

| Datei | Aufgabe |
|---|---|
| `app.js` | Kamera, Ablauf, Oberfläche |
| `worker.js`, `lib/ocr.js` | Texterkennung im Hintergrund |
| `lib/vision.js` | Kartenkanten finden, entzerren |
| `lib/text.js`, `lib/matcher.js`, `lib/engine.js` | Text auswerten, Karte zuordnen, Massenscan |
| `lib/condition.js`, `check-worker.js` | Zustand aus Fotos schätzen |
| `lib/damage.js`, `data/damage.onnx`, `damage-check.js`, `damage-worker.js` | Mögliche Schäden am Kartenrand schon beim Scannen finden, siehe „Schäden beim Scannen“ |
| `sw.js` | Offline-Speicher, mehrere Rechenkerne. Liest die Nummer aus `version.js`; bei neuen Modellen zusätzlich `BIG` erhöhen |
| `version.js` | **Versionsnummer, bei jeder Änderung erhöhen.** Steht in den Einstellungen und im Protokoll |
| `lib/looks.js`, `data/looks.bin` | Bildvergleich der ganzen Karte mit rund 29.000 Katalogbildern (je 96 Zahlen). `tools/build-looks.py` bereitet die Vorschaubilder von TCGdex auf, `tools/train-looks.py` lernt danach an 174.000 künstlichen Aufnahmen (dunkel, schief, unscharf, spiegelnd, ein Drittel abgeschnitten oder verdeckt), welche Zahlen Karten wirklich unterscheiden |
| `tools/extra-looks.py` | Ergänzt 740 Karten ohne TCGdex-Bild (Galerien, McDonald's, neue Basis-Energien) aus der Pokémon-TCG-Datenbank |
| `lib/symbol.js`, `data/symbol.bin` | Kleines neuronales Netz für das Symbol der Basis-Energien, trainiert mit `tools/train-symbol.py` |
| `lib/unstamp.js` | Passt das Katalogbild an das Exemplar an: rechnet den Stempel „Edition 1“ heraus und nimmt Nummer und Jahr von Energien ohne Nummer. |
| `lib/variant-signs.js` | Deutsche Namen und Merkmale aller Ausführungen: woran man sie erkennt und was das Bild nicht zeigt. |
| `lib/learned.js` | Lernt auf dem Gerät aus Bestätigungen und Korrekturen: Verwechselte Karten werden beim nächsten Mal nachgefragt, bis sie zweimal bestätigt sind. Karten ohne Katalogbild bekommen das Aussehen ihrer sicher gelesenen oder bestätigten Aufnahmen als Vergleichsbild, ohne Zutun |
| `lib/words.js`, `data/words.bin` | Attacken, Fähigkeiten und Kartentext als Merkmal. Ab dem zweiten Bild, also nur bei noch unklaren Karten, liest die App auch die Mitte der Karte und vergleicht die Wörter mit rund 38.000 Karten (Deutsch, Englisch, Japanisch). Gebaut mit `tools/build-words.mjs` aus der offenen Datenbank von TCGdex |
| `lib/tongue.js`, `lib/tongue-data.js` | Sprache der Karte aus Name, Aufdrucken („KP“, „BASIS“), Sprachkürzel und typischen Buchstabenfolgen im Kartentext. Reicht das nicht, nimmt die App die Sprache der übrigen Sammlung an und zeigt „(angenommen)“. Ändert nie, welche Karte erkannt wird. An 1.878 Aufnahmen (Deutsch, Englisch, Japanisch), die nicht zum Einstellen dienten: 1.714 gelesen, 0 falsch, 164 angenommen, davon 26 falsch. Gelernt mit `tools/build-tongue.mjs` |
| `lib/edgenet.js`, `data/edge.onnx`, `data/side.onnx` | Findet die genaue Kartenlage mit zwei kleinen neuronalen Netzen: erst grob an der ganzen Karte, dann jede Kante einzeln und vergrößert. Weil alle Karten 63 × 88 mm groß sind, prüft die App jedes Ergebnis an dieser Form. Nur dann gilt die Lage als sicher |
| `lib/setsign.js`, `data/setsign.onnx`, `data/signs.json` | Liest das Set-Symbol, unterschieden werden 186 Sets. Läuft nur bei sicherer Kartenlage. Hilft vor allem bei Nachdrucken mit gleichem Bild und Text |
| `tools/netze/` | Training der Netze: `lade.py` holt Kartenbilder, `lerne_*.py` trainiert, `onnx_*.py` speichert |
| `lib/fusion.js` | Gemeinsames Urteil aus Bild, Name, Nummer, Gesamtzahl, Setkürzel, KP, Jahr, Sprache, Kartentext und Set-Symbol. Gewichte an 240 nachgestellten Karten im Kartenständer gelernt, geprüft an 2.000 weiteren (1.764 gezählt, 236 zur Prüfung, 0 falsch). Mit Kartentext, an 999 wieder anderen Karten: 930 gezählt, 69 zur Prüfung, 0 falsch. Mit Kartenlage und Set-Symbol, an 1.000 weiteren neuen Karten: 938 gezählt, 62 zur Prüfung, 0 falsch. An 2.000 weiteren neuen Karten (Normal, Holo, Reverse, Full Art, 40 % in Folie, gut die Hälfte teils verdeckt) mit Version 8.4: 1.843 gezählt, 156 zur Prüfung, 1 falsch; der Fehler ist in 8.5 behoben. Mit Version 8.5 an 2.000 wieder anderen: 1.849 gezählt, 150 zur Prüfung, 1 falsch (abgeschnitten aufgenommen, aufgedrucktes Jahr passte nicht zur gezählten Karte); in 8.6 behoben. Gezählt wird nur, wenn mehrere unabhängige Merkmale klar für dieselbe Karte sprechen |
| `lib/pictures.js` | Kleine Bilder der Scans in der Datenbank des Browsers statt in localStorage. Dort ist nur für wenige Megabyte Platz, den braucht die Sammlung |
| `tools/export-catalog.py` | Kartenkatalog neu erzeugen |

Tests: `npm test`. Lokal starten: beliebiger Webserver auf `localhost` (die Kamera braucht HTTPS oder localhost).

**Grenzen:** Normal und Reverse Holo unterscheidet die Kamera nur bei Sets ab 2020; bei älteren bleibt es meist offen. Energien aus Trainer-Kits und alte Promos ohne Gesamtzahl landen in der Prüfung.

**Herkunft:** Kartendaten [TCGdex](https://github.com/tcgdex/cards-database) (MIT), Texterkennung PP-OCRv6 über [RapidOCR](https://github.com/RapidAI/RapidOCR) (Apache 2.0), [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT). Kein offizielles Angebot von Pokémon, Nintendo oder Creatures.

## Sammlung

Jeder sicher erkannte Scan legt ein Exemplar in die Sammlung. Regeln in `lib/collection.js`, Kartendaten und Preise in `lib/cards.js`, Oberfläche in `collection-view.js`.

- Kartendaten und Cardmarket-Preise kommen von [TCGdex](https://tcgdex.dev) und werden jeden Tag beim ersten Öffnen der App von selbst neu geladen, danach höchstens alle 12 Stunden. Ist die App geschlossen, lädt sie nichts. Es werden nur Karten-IDs angefragt, die Sammlung selbst wird nicht mitgeschickt.
- Die Übersicht zeigt gleiche Karten einmal mit Anzahl (`together`). Gleich heißt: dieselbe Karte in derselben Ausführung. Normal, Holo und Reverse sind eigene Kacheln; nach Name oder Nummer sortiert stehen sie nebeneinander, nach Neueste oder Wert jede an ihrem Platz. Sprachen und Zustände teilen sich eine Kachel und stehen einzeln in der Kartenansicht. Auch Kartenansicht und Startseite trennen nach Ausführung.
- Normal und Reverse Holo teilen sich bei Cardmarket oft ein Produkt; der Reverse-Preis steht dann in den Feldern mit `-holo`. Fehlt ein Preis, bleibt er leer.
- Der Wertverlauf besteht nur aus Tagesständen, die auf dem Gerät gespeichert wurden. Der Verlauf der Sammlung rechnet mit den heutigen Karten; vor ihrem ersten gespeicherten Preis zählt dieser.
- „Gestiegen“ und „Gefallen“ (`moveOf`): 7-Tage-Durchschnitt von Cardmarket gegenüber 30 Tagen, mindestens 15 % und 0,50 €, ab 1 € je Karte, und der Preistrend zeigt in dieselbe Richtung. Bei offener Ausführung gibt es keinen Hinweis.
- „Glanz anlernen“ sammelt Vergleichsbilder nur im Arbeitsspeicher und teilt sie in Paketen zu höchstens 20. Mit eingeschalteten Fehlerberichten gehen sie von selbst in den privaten Speicherort.
- Den Stempel „Edition 1“ (Grundset, Dschungel, Fossil, Team Rocket, Gym, Neo) sucht `lib/stamp.js` an seiner festen Stelle. Zählt nur, wenn auch der Schriftbogen passt; „ohne Stempel“ nur, wenn die Karte gut auf ihrem Katalogbild liegt.
- Bei rund 4000 Karten von 2013 bis 2019 nennt TCGdex pauschal nur „Normal“. Dann ergeben sich die Ausführungen aus den Preisfeldern von TCGplayer.
- Ob eine Karte Reverse Holo ist, misst `lib/shine.js` am aufgedruckten Muster im Textfeld (Vergleich mit dem Originalbild, dafür ist Internet nötig). Ab Karmesin & Purpur zählt vor allem die Form des Zahnrads (`lib/wheel.js`, gelernt aus 19 Aufnahmen echter Karten). Schatten und Spiegelungen werden herausgerechnet. „Vergangenheit“-Karten tragen ein anderes Muster und bleiben offen. Kein Muster zählt nur bei Pokémon und Trainern ab Karmesin & Purpur als Beleg für Normal oder Holo. Ball- und Kosmos-Muster werden nicht unterschieden.
- Die Ausführung wird nur eingetragen, wenn danach oder nach den Angaben des Nutzers genau eine übrig bleibt. Sonst ist sie „offen“ und zählt mit dem niedrigsten möglichen Preis.

## Sicherung auf GitHub

- `sammlung.json` enthält die Karten, `verlauf/<Monat>.json` die Tagespreise für den Wertverlauf (`keepPrices`, höchstens alle sechs Stunden). Beides kommt auf einem neuen Gerät nach dem Verbinden von selbst zurück.
- Ein leeres Gerät überschreibt nie eine volle Sicherung, auch dann nicht, wenn nur der Speicher der Sammlung verloren ging und die Verbindung noch besteht (`lost`). Absichtlich gelöscht wird dagegen übertragen; der Stand davor bleibt im Verlauf.
- Haben zwei Geräte verschiedene Stände, legt die App sie von selbst zusammen (`merge`): Auf beiden Seiten zählen nur die Änderungen seit dem letzten gemeinsamen Stand, auch an verschiedenen Angaben derselben Karte. Ist dieser Stand unbekannt oder ist eine Seite leer, entscheidet der Nutzer.
- Eine beschädigte Datei auf GitHub wird nicht ungefragt ersetzt; ältere Stände lassen sich trotzdem zurückholen.
- Ist der Gerätespeicher voll, weichen zuerst die Bilder der Scan-Liste.

## Schutz

Nach dem Cardmarket-Preistrend je Karte empfiehlt die App „Kein Schutz“, „Sleeve“ (ab 1 €), „Sleeve + Toploader“ (ab 10 €) oder „Premium-Schutz“ (ab 100 €). Holo und Reverse Holo bekommen unabhängig vom Preis mindestens ein Sleeve (abschaltbar). Die Grenzen sind einstellbar. Ist die Ausführung noch offen, gilt der niedrigste mögliche Preis mit dem Zusatz „evtl. mehr“. Der Schutz richtet sich nach dem vollen Preis, auch bei Karten mit Spuren.

**Wert nach Zustand:** Cardmarket gibt Preise nicht getrennt nach Zustand heraus. Hat der Nutzer einen Zustand eingetragen, schätzt die App den Wert als Anteil vom Preistrend (EX 80 %, GD 60 %, LP 45 %, PL 30 %, PO 15 %, einstellbar) und zeigt ihn mit „ca.“. Ein Verdacht der Kamera ändert den Wert nicht. In der Sammlung steht bei einem Verdacht ein gelbes „?“, bei eingetragenen Spuren das Kürzel; der Filter „Beschädigt“ zeigt beide.

## Kartenständer

- Einstellungen → „Ausschnitt verschieben“: Das Kamerabild lässt sich ziehen und vergrößern, bis das Fach im Rahmen liegt. Ausschnitt und Größe werden gemerkt.
- „Automatisch ausrichten“ liest den Namen der eingelegten Karte im ganzen Kamerabild und passt die Lage an ihrem Katalogbild an (`lib/locate.js`). Ist die Karte nicht sicher erkannt, wird nichts verstellt. Der Rahmen darf dabei über den Rand des Kamerabilds hinausragen. „Kartenständer“ wird mit eingeschaltet.
- Im Stapel schaut oft die Nummer der Karte darunter hervor. Endet über der gelesenen Nummer schon eine Karte, wird weiter oben nach deren Nummer gesucht.
- Bleibt eine Karte beim ersten Blick unklar, ihr Bild ist aber erkannt, wird ihre genaue Lage am Katalogbild bestimmt und nur sie gelesen. Das hilft, wenn sie schief auf dem Stapel liegt.
- Nach dem Erkennen rückt `Looks.refine` die Lage am Katalogbild zurecht, damit Umriss, Bild und Ausführung nur die oberste Karte betreffen.
- Wird eine Karte weitergeschoben, bevor sie fertig gelesen ist, wird sie nachgetragen oder zur Prüfung vorgelegt, sofern ihr Name schon lesbar war.
- Schalter „Kartenständer“: Rutscht eine Karte über die vorherige, unterscheidet sich das Bild kurz stark (über 0,68). Dann zählt auch ein gleiches Exemplar neu. Bei dunklen Karten oder weitem Ausschnitt ist der Ausschlag kleiner. Ab 0,62 zählt er deshalb auch, wenn das Bild danach wieder aussieht wie vorher; eine nur verrutschte Karte bliebe verändert. Gemessen an 150 Karten mit weitem Ausschnitt (0,85): Nachrutschen von oben über 0,68 bei 91 %, Verrutschen um 2 mm nie.
- Ist der Ausschnitt schlecht eingestellt, ändert ein Kartenwechsel das Bild nur wenig. Nach jeder Bewegung liest die App deshalb einmal nach. Fällt der Wechsel zweimal erst so auf, bittet sie darum, neu auszurichten: Zwei gleiche Karten hintereinander zählen sonst nur einmal.
- Lagen zwei sicher erkannte Karten hintereinander gleich weit neben dem Rahmen, rückt der Ausschnitt einmal von selbst nach (`lib/framing.js`). Eine einzelne schiefe Karte ändert nichts.
- Den Fokus stellt das iPhone selbst, Safari gibt ihn nicht frei (gemeldete Nahgrenze: 20 cm). Wird das Bild gerade noch schärfer, wartet die App bis zu 0,8 Sekunden mit der Aufnahme.

## Bedienung

Fünf Bereiche: Start, Suchen, Scannen, Sammlung, Mehr (Einstellungen). Suchen (`search-view.js`, Treffer in `lib/find.js`) zeigt jede Karte des Katalogs mit ihrem Cardmarket-Preis, auch wenn man sie nicht besitzt; Preise nicht gesammelter Karten bleiben nur bis zum Schließen der App im Speicher. Fällt die erste Bildquelle aus, liefert `spare` in `lib/cards.js` dieselbe Karte aus der zweiten. Die Leiste liegt am unteren Rand und berücksichtigt den Home-Balken; quer sitzt sie links. Die Startseite (`home-view.js`) zeigt die fünf neuesten Karten als Fächer, den Gesamtwert mit der Veränderung zum letzten Tag davor, offene Prüfungen, Karten im Plus (Durchschnitt der letzten 7 Tage gegen 30 Tage, Regel `MOVE`) und die neuesten Karten. Testmodus, Lampenfoto, Anlernen und Fehlerberichte stehen in den Einstellungen unter „Erweitert“.

Beim Scannen: Über dem Bild steht, wie viele Karten im jetzigen Stapel durch sind (`lib/pile.js`): alle Scans seit der letzten Pause von über zwei Minuten, auch unsichere. Antippen beginnt einen neuen Stapel. Rechts daneben öffnet „n prüfen“ die unsicheren Karten; im Testmodus steht dort der Umschalter Sammlung/Test. Die Schutzempfehlung erscheint erst, wenn die Ausführung geprüft ist. Der Bildrand wird grün, wenn eine Karte erkannt ist, und orange bei einem Hinweis. Direkt unter dem Kamerabild steht die letzte Karte mit ✓ und ✗, darunter „Karten prüfen“ und Licht, Ausrichten, Jetzt scannen. „Karten prüfen“ zeigt Scan und Originalbild nebeneinander (rechts wischen = richtig, links = falsch), nicht erkannte Karten zuerst mit Vorschlägen.

Set, Sortierung und Filter liegen in der Sammlung hinter „Filter“. Über „Auswählen“ lassen sich mehrere Karten löschen. „Sammlung leeren“ steht in den Einstellungen und leert auch die Scan-Liste. Beides lässt sich kurz danach zurücknehmen, ein gesicherter Stand bleibt im Verlauf auf GitHub.

*Einstellungen → Aussehen*: Dunkel, Hell oder Automatisch wie das Handy (Standard). Alle Schriftgrößen hängen an `--u` und folgen der Textgröße des iPhones, begrenzt auf 15 bis 23 px. Die Farben stehen als Variablen oben in `style.css`, `showLook` in `index.html` setzt sie vor dem ersten Bild.

## Fehlerberichte

Schalter „Fehlerberichte senden“ in den Einstellungen, von Haus aus aus. `lib/reports.js` legt je Start der Seite einen Ordner `diagnose/<Zeit UTC>/` im selben **privaten** Speicherort wie die Sicherung an: `protokoll.txt` (mit Verlauf und Programmfehlern), Bilder unklarer Karten, Testbilder und Anlernbilder. Gesendet wird in Scanpausen, spätestens alle zwei Minuten, und beim Verlassen der Seite. Die Sammlung hat Vorrang. Alte Ordner werden nicht von selbst gelöscht.

## Dauerbetrieb

- Die Scan-Liste zeigt die letzten 40 Karten, ältere auf Knopfdruck. Unveränderte Zeilen bleiben beim nächsten Scan stehen.
- Liegt eine gezählte Karte still, sucht die App ihre Kanten nur noch etwa einmal je Sekunde. Passiert fünf Sekunden nichts, zeichnet sie die Vorschau zehnmal statt dreißigmal je Sekunde. Den Kartenwechsel prüft sie weiter alle 70 ms.
- Nach einem Neustart der Kamera zählt die erste Sekunde nicht (`pause` in `lib/engine.js`): Schwarze Bilder am Anfang ließen die liegende Karte sonst als entfernt gelten, sie zählte dann doppelt.
- Stürzt die Texterkennung ab, antwortet sie 12 Sekunden nicht oder schlägt das Lesen dreimal hintereinander fehl, startet die App sie neu und trägt das Gelernte wieder ein.
- `warp`, `compare` und `#project` rechnen in derselben Reihenfolge wie die einfache Fassung, damit jedes Bit gleich bleibt. Beim Umbauen darauf achten.

## Testmodus

Umschalter „Test“ im Kamerabild oder in den Einstellungen. Scans landen in einer eigenen Liste (`testergebnisse`), nie in der Sammlung und damit auch nicht auf GitHub. Beim Zurückschalten bleibt der Test erhalten, bis „Neuen Test beginnen“ getippt wird. Das Protokoll enthält zusätzlich Zusammenfassung, Einstellungen, alle Kandidaten mit Punkten und einen zeitlichen Verlauf (`lib/testlog.js`). Dazu kommen Blätter mit je neun Kamerabildern. Die Bilder gehen beim Neuladen verloren.

## Verdeckter Name

Spiegelt die Lampe auf dem Namen, genügt sein Anfang (ab drei Buchstaben). Dafür müssen Nummer, Gesamtzahl und Set-Kürzel dieselbe Karte nennen, zwei Aufnahmen übereinstimmen und im Set darf keine andere Karte so beginnen, außer die KP unterscheiden beide.

## Licht

`lib/light.js` misst die hellsten 5 % im Rahmen. Unter 110 geht im Modus „Auto“ die Taschenlampe an (gute Fotos: 160 bis 235, dunkler Ständer: 109). Sie geht aus, wenn sie zu stark spiegelt oder 45 Sekunden nichts passiert. Die Werte stehen im Protokoll und sind mit echter Lampe noch nicht geprüft. Im Kartenständer kommt das Licht auch schon unter 150 dazu, wenn die Kartennummer nach drei Aufnahmen nicht lesbar war; die Karte bekommt dann weitere Aufnahmen.

Ist keine Nummer lesbar, liest `closer` in `lib/ocr.js` eine untere Ecke doppelt so groß und mit angehobenem Kontrast. Jede weitere Aufnahme nimmt eine andere Ecke oder Aufbereitung.

Ein weißer Kartenständer ist heller als die Karte, die Kamera nimmt sie dann zu dunkel auf. `meter` misst Karte und Umgebung getrennt (beides steht im Protokoll). Gibt das Handy die Belichtungskorrektur frei, richtet `exposureFor` sie nach der Karte. Nachträgliches Aufhellen vor dem Lesen hat an 38 echten Fotos nichts gebracht und ist deshalb nicht eingebaut.

**Zweites Foto mit Lampe (Versuch, seit 9.6 abgeschaltet):** Der Schalter liegt in den Einstellungen unter „Erweitert“. Im Kartenständer nimmt die App jede Karte ohne und mit Lampe auf. `glitter` in `lib/shine.js` zieht beide Bilder voneinander ab: Der Druck fällt weg, feines Glitzern bleibt. Bisher wird nur gemessen und mitgeschrieben, Grenzwerte folgen aus echten Karten.

## Sicherung auf GitHub

`lib/cloud.js` kopiert die Sammlung freiwillig in einen eigenen, privaten Speicherort (`sammlung.json`, eine Karte je Zeile). Jede Übertragung ist ein Commit mit den geänderten Karten.

- Gespeichert wird zuerst auf dem Gerät, übertragen danach gesammelt. Ohne Internet wird es nachgeholt.
- Öffentliche Speicherorte und Schlüssel, die für alles gelten, lehnt die App ab. Der Schlüssel liegt im Speicher des Browsers und steht weder in der Sicherungsdatei noch im Protokoll.
- Wurde nur auf GitHub etwas geändert, übernimmt die App diesen Stand. Wurde beides geändert, entscheidet der Nutzer; der andere Stand bleibt im Verlauf.
- Der Verlauf ist nicht revisionssicher: Wer den Speicherort besitzt, kann ihn ändern oder löschen.

## Schäden beim Scannen

Nach dem Zählen legt ein eigener Hintergrundprozess das Kamerabild genau auf das Originalbild von TCGdex, gleicht Schatten und Farbstich aus und lässt ein kleines Netz (0,8 MB) nach Stellen suchen, die nicht zum Druck gehören. Er wartet, solange eine Karte gelesen wird.

- Gemeldet werden **weiße Stellen und Schmutz am Rand und an den Ecken**, als Hinweis „Mögliche Schäden“ mit markiertem Bild. Den Zustand trägt nur der Nutzer ein, die App schlägt eine Stufe vor. Ecken, Kanten und Flecken werden einzeln bewertet, der schwächste Bereich entscheidet.
- **Findet die App nichts, sagt sie nichts.** Das heißt nicht, dass die Karte fehlerfrei ist: Leichte Spuren übersieht sie oft, die Rückseite sieht sie nie.
- **Nicht gemeldet** werden Knicke, Kratzer und alles im Inneren der Karte (Spiegelungen, Stempel und andere Schrift sehen dort ähnlich aus) sowie weiße Kanten auf silbernen und weißen Rändern. Dafür gibt es „Zustand prüfen“.
- Ohne Internet oder ohne Originalbild gibt es keinen Hinweis.
- Das Bild mit den Markierungen bleibt auf dem Gerät und wird gelöscht, wenn die Karte aus der Sammlung verschwindet.
- Gemessen an echten Fotos: kein Hinweis auf 52 Fotos neuer Karten, die beim Einstellen nicht benutzt wurden. Von acht klar beschädigten alten Karten bekamen drei sicher einen passenden Hinweis. Nachgemalte Schäden fand die App je nach Art nur in 12 bis 36 % der Fälle: Die Grenzen sind bewusst streng, lieber fehlt ein Hinweis, als dass eine gute Karte schlecht dasteht.

## Zustand prüfen

`lib/condition.js` misst ein Foto der Vorderseite und eins der Rückseite. Die Fotos bleiben auf dem Gerät und werden nicht gespeichert.

- Die Vorderseite wird mit dem Originalbild von TCGdex zur Deckung gebracht, die Rückseite mit einem groben Muster der internationalen Rückseite.
- Gemessen werden weiße Kanten und Ecken, abgerissene Farbe, dunkle und helle Flecken und die Zentrierung.
- Das Ergebnis ist immer eine Spanne aus zwei Cardmarket-Stufen. Die Grenzen in `grade` sind an wenigen echten Karten eingestellt und nicht amtlich.
- Knicke sucht `lib/creases.js` freiwillig mit zwei weiteren Fotos, einmal mit Licht von links und einmal von rechts. Gedrucktes ist auf beiden gleich, ein Knick wirft verschiedene Schatten. Eingestellt an einer Karte mit und einer ohne Knick; gemeldet werden Linien ab 8 mm, nicht auf dunklen Farben und nicht ganz am Rand.
- **Nicht erkannt** werden feine Kratzer und kleine Druckstellen. Auf silbernen Rändern und Karten mit Bild bis zum Rand sind weiße Kanten vorn nicht messbar. Japanische Rückseiten gehen nicht. Auf der Rückseite werden Flecken nur in glatten Bereichen gesucht.

## Alte und japanische Karten

- **Alte Karten ohne lesbare Nummer** zählt die App nur, wenn Name und Bild in zwei Aufnahmen passen. Englische Nachdrucke mit demselben Bild (Base Set 2, Legendary Collection) scheiden aus, wenn die Karte deutsch ist. Bei englischen Karten bleibt die Frage offen und die Karte kommt zur Prüfung.
- **Japanische Karten** erkennt die App an Name, Nummer und Set-Angabe. Pokémon zeigt sie mit deutschem Namen, z. B. „Flegmon (ヤドン)“. Trainerkarten behalten den japanischen Namen.
- Einige japanische Sets kennt die Datenbank nur mit chinesischen Namen. Den japanischen leitet die App dann aus anderen Karten ab, Bild und Preis fehlen dort.
- Japanische Karten **ohne aufgedruckte Kartennummer** (etwa bis 2000) kommen zur Prüfung. Einige japanische Sets fehlen in der Datenbank oder haben dort kein Bild.
- Pokéball- und Meisterball-Muster auf japanischen Karten kann die App noch nicht unterscheiden.
- **Nachdrucke aus den Jubiläumssets 2021 und 2026** tragen teils die alte Nummer. Das Copyright-Jahr trennt sie vom Original. Ist es bei einer betroffenen englischen oder französischen Karte nicht lesbar, kommt sie zur Prüfung.
- **Quer bedruckte Karten** (TURBO, LEGENDE, V-UNION) erkennt die App nur am Bild.
- Nicht im Katalog: Karten aus dem Handyspiel Pokémon Pocket sowie einige rein indonesische und thailändische Sets.

## Scan-Zeit, Prüfcode, Preise und Töne

- **Scan-Zeit:** Jedes Exemplar behält Datum und Uhrzeit seines Scans (`scans` in der Sammlung, z. B. `ms1c0abc-7S48`). Von Karten vor 9.6 ist nur der letzte Scan bekannt, von Hand erhöhte Stückzahlen haben keinen Zeitpunkt.
- **Prüfcode:** Vier Zeichen, berechnet aus Karte und Zeitpunkt. Er zeigt, ob beides noch zusammengehört, und verhindert, dass derselbe Scan nach dem Zusammenführen zweier Geräte doppelt zählt. Gegen absichtliches Ändern schützt er nicht, denn die Rechnung ist öffentlich.
- **Preis-Ausreißer:** Weicht der Preistrend um mehr als das Fünffache in dieselbe Richtung von den Durchschnitten aus 7 und 30 Tagen ab, zählt der nähere Durchschnitt (`plausible` in `lib/collection.js`). Die Karte nennt dann beide Werte.
- **Töne:** `lib/tones.js` erzeugt für jede Schutzstufe und jede Meldung einen eigenen Ton in derselben Klangfarbe. Der Wertton kommt nach der Meldung zum Scan, sobald Ausführung und Preis feststehen. Günstige Karten klingen bewusst nur kurz und neutral.

## Veröffentlichen

Vor jeder Veröffentlichung läuft das [Prüfprotokoll](PRUEFPROTOKOLL.md) in der Größe, die zur Version passt. Nur mit „FREIGABE“ geht eine Version online.

## Versionen

- Wünsche werden gesammelt und zusammen als eine Version eingebaut. Die Nummer gilt erst, wenn das Prüfprotokoll bestanden ist; fällt es durch, wird dieselbe Nummer weiter benutzt.
- 10.0: großer Umbau. 9.3: gesammelte Verbesserungen. 9.2.1: ein dringender Fehler, geht sofort raus.
- Nach jedem Update zeigt die App kurz, was neu ist (ab 9.3).
