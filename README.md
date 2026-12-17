# Notenprofi

Von der Note zum Klang - eine Hilfe um Noten zu lesen und zu verstehen.
Eine browserbasierte Übungshilfe für Cello im Bassschlüssel. Ziel ist, eine einzelne Stimme aus einem Foto oder PDF lokal zu lesen und hörbar zu machen.

[Gerätetest öffnen](https://cordialit.github.io/notenprofi/)

## Entwicklungsstand vom 17.12.2026

GitHub Pages veröffentlicht main aus dem Stammverzeichnis. index.html prüft Browserfunktionen und spielt auf Wunsch einen 440-Hz-Ton. isolation.js setzt für lokale Seiten und Worker im Projektpfad COOP und COEP. Beim ersten Besuch kann die Seite einmal neu laden. In Chrome auf macOS wechselten Seitenisolierung und gemeinsamer Speicher von Nein auf Ja. Der Test lädt keine Erkennungsmodelle.

## Entscheidung für den Prototyp

Zuerst die gewünschte Seite und Notenzeile wählen. PDF.js rastert nur diese Seite. Einen Worker für homr mit ONNX Runtime Web starten, das Ergebnis als MusicXML übernehmen und den Worker danach beenden. Verovio für Darstellung und Zeitmarken erproben. Bei mehreren Stimmen eine Vorschau anbieten und die Auswahl bestätigen lassen. Die Referenzimplementierung [SheetScan](https://github.com/dsalex1/sheetscan) verwendet Pyodide und für ältere Safari-Versionen einen zweiten Worker. Vor einer Übernahme auf dem iPad mit den tatsächlichen Modellen testen.

## Lokale Tests

Die Erkennung lief separat in [SheetScan](https://dsalex1.github.io/sheetscan/). Persönliche Dateien bleiben außerhalb des öffentlichen Repositorys. Für Tests nur freigegebene Beispiele verwenden. Vor jedem Commit die Dateiliste prüfen.

1. Ordner private anlegen und die fünfseitige Ausgabe can-can-cello.pdf lokal ins Projekt legen.
2. Unter macOS mit `osascript -l JavaScript tests/split.js "$PWD"` die Seiten 4 und 5 einzeln in private ablegen. Vorhandene gleichnamige Testausgaben werden ersetzt.
3. Twinkle Twinkle Little Star (8notes, eine Seite, G-Dur) einlesen und unkomprimiertes MusicXML unter private speichern.
4. Mit `python3 tests/check.py private/*.musicxml` einen einzelnen Export prüfen. Die Referenz verwendet internationale Tonbuchstaben. Verglichen werden Reihenfolge, Tonhöhe und Dauer, keine Artikulation oder absolute Einsatzzeit.

Twinkle ergab 12 Takte, F-Schlüssel auf Linie 4 und 42 von 42 passenden Cellonoten. Der Export nannte die erste Stimme „Voice“ und die zweite „Piano“. Die Klaviernoten wurden nicht bewertet. Eine automatische Auswahl anhand des Instrumentennamens wäre unzuverlässig.

## Vor einer Integration

- [SheetScan](https://github.com/dsalex1/sheetscan) steht unter AGPL-3.0. Bei Übernahme die Quelltextbereitstellung und Lizenzhinweise einplanen.
- [homr](https://github.com/liebharc/homr) nennt AGPL-3.0 mit Zusatzfreigabe für den homr-Unterordner und CC BY-SA 4.0 für aktuelle Gewichte. [Lizenz-FAQ](https://github.com/liebharc/homr/blob/main/LICENSE_FAQ.md) und genaue Version der eingebetteten Modelle prüfen. Kommerzielle Verwendung der Trainingsdaten ist ungeklärt.
- [PDF.js](https://github.com/mozilla/pdf.js) Apache-2.0, [ONNX Runtime](https://github.com/microsoft/onnxruntime) MIT. Bei [Verovio](https://github.com/rism-digital/verovio) LGPL/GPL je Bestandteil prüfen. Keine Fremdmodelle oder Bibliotheken im Gerätetest enthalten.
- Safari auf dem iPad, echtes Kamerafoto, Laufzeiten und Speicherdruck noch prüfen. Für jeden Lauf Gerät, Betriebssystem, Seite, Kalt- oder Warmstart, Zeit bis zum Ergebnis und Fehler festhalten.

## Can-Can · Testprotokoll vom 17.12.2026

Beim Komplettscan der fünf Seiten in Chrome entstand ein Export mit 68 Takten für Voice und 34 für Piano. Die Soloseiten wiederholen die Cellostimme aus der Partitur. Chrome meldete hohe Last. Vor dem Scan deshalb die Seiten 4–5 oder die Partitur 1–3 wählen.

Beim Vergleich beider Hälften nach Tonhöhe und Notentyp wichen Takte 9 und 11 ab. In Takt 43 fehlt bei F4 die Erhöhung, Takt 45 beginnt mit D6 statt Fis4 aus Takt 11. Die Übereinstimmung der übrigen Takte ist kein unabhängiger Nachweis ihrer Richtigkeit. Im Prototyp Schlüsselwechsel und ungewöhnliche Sprünge zur Kontrolle markieren. Die Einzelseiten wurden separat extrahiert, eine unabhängige Wiederholung des Scans steht aus.
