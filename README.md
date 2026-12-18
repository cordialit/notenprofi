# Notenprofi

Von der Note zum Klang - eine Hilfe um Noten zu lesen und zu verstehen.
Eine browserbasierte Übungshilfe für Cello im Bassschlüssel. Ziel ist, eine einzelne Stimme aus einem Foto oder PDF lokal zu lesen und hörbar zu machen.

[Cellostudio öffnen](https://cordialit.github.io/notenprofi/) · [Gerätetest](https://cordialit.github.io/notenprofi/geraet.html)

## Version 0.2 · 18.12.2026

1. PDF oder Bild öffnen, alternativ die Kamera verwenden. Unkomprimiertes MusicXML kann die Erkennung überspringen.
2. Eine Seite wählen und bei Bedarf vom linken oberen zum rechten unteren Rand der Zeile ziehen. Schlüssel und Vorzeichen einschließen. Bei mehreren Stimmen möglichst die ganze Seite scannen.
3. Noten erkennen, mit dem Original vergleichen, Stimme wählen. Bei Fehlern den Ausschnitt ändern und erneut scannen. MusicXML exportiert alle erkannten Stimmen.
4. Eine Note antippen, um sie anzuhören und die Startposition festzulegen. Während der Wiedergabe springt der Player direkt dorthin. Pause hält die Position, Stopp setzt auf den Anfang des gewählten Bereichs zurück.
5. Für eine Schleife den ersten und letzten Takt wählen. Beide Takte gehören zum Bereich. Ein Sprung aus dem Bereich schaltet die Schleife aus. Das Tempo lässt sich von 25 bis 150 Prozent anpassen.
6. Unter Klang stehen Cello · Ensemble (Standard), Cello · Synthese und Übungston zur Auswahl. Das Ensemble lädt nur benötigte Aufnahmen von raw.githubusercontent.com. Bei einem Ladefehler springt die App auf Synthese um.
7. Metronom und Einzählen sind unabhängig schaltbar. Beim Start mit „Vorspielen“ oder „Weiter“ zählen auf Wunsch ein oder zwei Takte vor, bei Schleifen nur einmal. „Klick“ regelt die Lautstärke für beides. Im 6/8-Takt hörst du zwei große Schläge pro Takt.
8. Die Musikbibliothek bietet zwölf einstimmige Übungen. Notennamen und Griffe sind separat schaltbar. 4+ steht für die Erweiterung nach oben in der ersten Lage.

### Aufnahmen und Test

Die Aufnahmen des Cello-Ensembles stammen aus [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) (CC0). Die Synthese nutzt daraus gemessene Obertöne. Synthese und Übungston benötigen keine Audiodownloads. Es werden keine Notenblätter an den Sample-Host übertragen.

Zum Testen das Beispiel öffnen, die Takte 5 bis 8 auswählen und nach Takt 8 den Rücksprung auf Takt 5 prüfen. Auf dem Mac in Chrome getestet. Auf dem iPad sind die Audioausgabe und das Scannen von Kamerafotos mit der neuen Speicheroptimierung noch zu prüfen.

### Technik und Datenschutz

GitHub Pages veröffentlicht main aus dem Stammverzeichnis. Unter HTTPS stellt isolation.js für Seiten und Worker im Projektpfad COOP und COEP bereit. Beim ersten Besuch kann die Seite einmal neu laden. Die App hat keinen Upload-Endpunkt. PDF, Bild und Ergebnis werden im Browser verarbeitet. Die App benötigt Internet für externe Bibliotheken und Modelle. Bei Downloads erhalten die jeweiligen Anbieter Verbindungsdaten. Modelle können im Browsercache verbleiben.

- studio.js lädt PDF.js 4.10.38 und Verovio 5.6.0 von jsDelivr. Verovio setzt die ausgewählte Stimme und liefert Tonhöhen und Zeiten. Grenzen der einfachen Wiedergabe sind insbesondere Wiederholungen und Haltebögen.
- engine/ enthält für Notenprofi angepassten [SheetScan-Quellcode](https://github.com/dsalex1/sheetscan/tree/main/web/src) von dsalex1 unter [AGPL-3.0](engine/COPYING). Die Python-Quellen pipeline.py und ort_shim.py sind als Zeichenketten in omr.worker.js enthalten. Der Worker lädt homr.zip und die ONNX-Modelle von dsalex1.github.io/sheetscan sowie Pyodide und ONNX Runtime Web von jsDelivr. Modellversionen sind an den externen Dienst gekoppelt. Vor einem dauerhaften Betrieb Versionen und Prüfsummen festlegen.
- Bei fehlendem WebAssembly JSPI wird ein zweiter Worker mit gemeinsamem Speicher verwendet. Nach dem Scan werden die Worker beendet. Das iPad muss noch praktisch getestet werden.

## Live-Test 0.1 · Chrome auf macOS

- Twinkle als PDF geladen, erste Stimme im Bassschlüssel mit 42 Noten angezeigt. Start der Wiedergabe mit 95 Prozent Tempo akustisch geprüft.
- Can-Can, Seite 4 von 5, vorletzte Zeile per Maus markiert und isoliert verarbeitet. Anzeige von 25 Noten, Hervorhebung und Stopp geprüft.
- Beide Anzahlen entsprechen den Vorlagen. Kein vollständiger Tonhöhen- und Dauervergleich für diese beiden neuen Scans. Der folgende ausführliche MusicXML-Vergleich gilt für den Vorversuch.
- Noch offen sind ein echtes Kamerafoto und der Test auf iPadOS.

## Vorversuche mit SheetScan

## Lokale Tests

Die Erkennung lief separat in [SheetScan](https://dsalex1.github.io/sheetscan/). Persönliche Dateien bleiben außerhalb des öffentlichen Repositorys. Für Tests nur freigegebene Beispiele verwenden. Vor jedem Commit die Dateiliste prüfen.

1. Ordner private anlegen und die fünfseitige Ausgabe can-can-cello.pdf lokal ins Projekt legen.
2. Unter macOS mit `osascript -l JavaScript tests/split.js "$PWD"` die Seiten 4 und 5 einzeln in private ablegen. Vorhandene gleichnamige Testausgaben werden ersetzt.
3. Twinkle Twinkle Little Star (8notes, eine Seite, G-Dur) einlesen und unkomprimiertes MusicXML unter private speichern.
4. Mit `python3 tests/check.py private/*.musicxml` einen einzelnen Export prüfen. Die Referenz verwendet internationale Tonbuchstaben. Verglichen werden Reihenfolge, Tonhöhe und Dauer, keine Artikulation oder absolute Einsatzzeit.

Twinkle ergab 12 Takte, F-Schlüssel auf Linie 4 und 42 von 42 passenden Cellonoten. Der Export nannte die erste Stimme „Voice“ und die zweite „Piano“. Die Klaviernoten wurden nicht bewertet. Eine automatische Auswahl anhand des Instrumentennamens wäre unzuverlässig.

## Lizenzhinweise und offene Punkte

- [SheetScan](https://github.com/dsalex1/sheetscan) steht unter AGPL-3.0. Bei Übernahme die Quelltextbereitstellung und Lizenzhinweise einplanen.
- [homr](https://github.com/liebharc/homr) nennt AGPL-3.0 mit Zusatzfreigabe für den homr-Unterordner und CC BY-SA 4.0 für aktuelle Gewichte. [Lizenz-FAQ](https://github.com/liebharc/homr/blob/main/LICENSE_FAQ.md) und genaue Version der eingebetteten Modelle prüfen. Kommerzielle Verwendung der Trainingsdaten ist ungeklärt.
- [PDF.js](https://github.com/mozilla/pdf.js) Apache-2.0, [ONNX Runtime](https://github.com/microsoft/onnxruntime) MIT. Bei [Verovio](https://github.com/rism-digital/verovio) LGPL/GPL je Bestandteil prüfen. Keine Fremdmodelle oder Bibliotheken im Gerätetest enthalten.
- Safari auf dem iPad, echtes Kamerafoto, Laufzeiten und Speicherdruck noch prüfen. Für jeden Lauf Gerät, Betriebssystem, Seite, Kalt- oder Warmstart, Zeit bis zum Ergebnis und Fehler festhalten.

## Can-Can · Testprotokoll vom 17.12.2026

Beim Komplettscan der fünf Seiten in Chrome entstand ein Export mit 68 Takten für Voice und 34 für Piano. Die Soloseiten wiederholen die Cellostimme aus der Partitur. Chrome meldete hohe Last. Vor dem Scan deshalb die Seiten 4–5 oder die Partitur 1–3 wählen.

Beim Vergleich beider Hälften nach Tonhöhe und Notentyp wichen Takte 9 und 11 ab. In Takt 43 fehlt bei F4 die Erhöhung, Takt 45 beginnt mit D6 statt Fis4 aus Takt 11. Die Übereinstimmung der übrigen Takte ist kein unabhängiger Nachweis ihrer Richtigkeit. Im Prototyp Schlüsselwechsel und ungewöhnliche Sprünge zur Kontrolle markieren. Die Einzelseiten wurden separat extrahiert, eine unabhängige Wiederholung des Scans steht aus.
