# Mitarbeit

Danke für jede Verbesserung. Bitte beachten:

## Inhaltliche Fehler

Ein Issue mit der Vorlage «Inhaltlicher Fehler» eröffnen. Bitte immer die **Quelle** angeben (Dokument, Version, Seite), auf die sich die Korrektur stützt. Ohne Quelle wird nichts geändert, denn massgebend sind die offiziellen Dokumente.

**Keine Personendaten** in Issues, Pull Requests oder Commits: keine Namen von Kandidat:innen, Betrieben oder vF, keine Auszüge aus IPA-Berichten oder Bewertungen.

## Änderungen einreichen

1. Inhalte nur in `content/Leitfaden.docx` ändern (Regeln: [docs/WARTUNG.md](docs/WARTUNG.md)).
2. `CHANGELOG.md` unter «Unveröffentlicht» ergänzen.
3. Einmalig `npm ci` (für den Barrierefreiheitstest), dann `./build.sh` lokal ausführen; alle Prüfungen müssen bestehen.
4. `assets/checklist-ids.json` mit committen, falls sie sich geändert hat.
5. Pull Request mit der Vorlage eröffnen.

## Neue Version

Nur die Person, die das Repository pflegt, erstellt Versionen: Version in `CHANGELOG.md` setzen, Tag `vX.Y` pushen. GitHub Actions baut dann die Dateien und hängt sie an den Release.

## Code-Konventionen

Der Code soll ohne Rückfragen wartbar sein. Darum gilt:

| Bereich | Regel |
| --- | --- |
| JavaScript (`src/app.js`) | Jede benannte Funktion hat einen JSDoc-Kommentar: Zweck in einem Satz, dazu `@param` und `@returns`, wo es sie gibt. Nebenwirkungen nennen (speichert, zeichnet neu). Bereiche mit `// ---------- Titel ----------` trennen. Keine Bibliotheken, keine globalen Namen. |
| Sicherheit | Text aus Eingaben nie per `innerHTML` einsetzen, sondern `textContent` oder `esc()`. Keine Anfragen ins Internet (CSP). |
| CSS (`src/styles.css`) | Farben nur als Variablen; neue Variablen auch in beiden Dunkelmodus-Blöcken. Hinweise nur über die vier einheitlichen Arten. Sichtbarkeit über `hidden`. |
| HTML (`src/template.html`) | Bereiche mit Kommentar überschreiben. Kennungen (`id`) nur zusammen mit `app.js` und Tests ändern. Platzhalter in Kommentaren ohne geschweifte Klammern schreiben (der Build ersetzt sie sonst auch dort). |
| Python | Jede Datei und jede Funktion mit Docstring, Typangaben bei Parametern und Rückgabe. |
| Texte | Deutsch (Schweiz): «ss» statt «ß», Anführungszeichen «…», du-Form in der Oberfläche, Sie-Form in Vorlagen an Betriebe. |
| Berufe | Berufsabhängiges nur an den vorgesehenen Stellen: `BERUFE`, `RULES`, `PH_INF`/`PH_EDB`/`PH_MED`, `MED_TPL` in `app.js`; `BERUF_SECTIONS`, `BERUF_PARTIAL` im Build; `assets/checklist-berufe.json`. |
| Tests | Jede neue Funktion bekommt mindestens eine Prüfung in `tests/smoke_test.py`. Der Test «Dokumentation» schlägt fehl, wenn eine Funktion ohne Beschreibung dazukommt. |

