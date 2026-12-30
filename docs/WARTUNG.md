# Wartung

Diese Anleitung beschreibt, wie der Leitfaden aktuell gehalten wird. Sie richtet sich an die Person, die den Leitfaden pflegt.

## Wann aktualisieren?

Mindestens einmal pro IPA-Runde, vor dem Start der Validierungen:

- [ ] In PkOrg prüfen, ob es neue Versionen der Grundlagendokumente gibt (Liste im Abschnitt «Dokumente und Widersprüche»).
- [ ] Änderungen in Kriterienkatalog, Checkliste, Dokumentvorgabe sowie Abrechnungs- und Spesenrichtlinien übernehmen.
- [ ] Neue Widersprüche zwischen nationalen und kantonalen Vorgaben in die Tabelle «Wo sich die Dokumente widersprechen» eintragen.
- [ ] Bei grösseren Änderungen: Rücksprache mit der Chefexpert:in.

## Inhalte ändern

Alle Inhalte stehen in **`content/Leitfaden.docx`**. Dateien in `dist/` werden bei jedem Build überschrieben; Änderungen dort gehen verloren.

### Regeln für das Word-Dokument

Der Build erkennt die Struktur an Formatvorlagen und Zeichen. Damit die Webseite korrekt entsteht:

| Element im Word | So formatieren | Wird auf der Webseite zu |
| --- | --- | --- |
| Titel | Formatvorlage «Überschrift 1» | wird ignoriert (Titel steht in der Vorlage) |
| Abschnitt | Formatvorlage «Überschrift 2» | eigener Abschnitt mit Eintrag in der Navigation |
| Schritt im Ablauf | Überschrift 2, beginnend mit «Schritt N: » | Abschnitt mit Nummernkreis |
| Zwischentitel | eigene Zeile, **ganz fett**, max. 80 Zeichen | `<h3>` |
| Checklistenpunkt | Absatz beginnt mit Kontrollkästchen ☐ | abhakbarer Punkt |
| Tabelle | normale Word-Tabelle mit Kopfzeile | Tabelle mit seitlichem Scrollen auf dem Handy |
| Grafik | Bild mit Alternativtext | eingebettetes Bild mit Bildunterschrift = Alternativtext |

**Abschnitt «Inhalt»:** Der erste Satz unter dieser Überschrift wird zur Einleitung oben auf der Webseite. Die Liste darunter wird auf der Webseite durch die Navigation ersetzt, im Word bleibt sie bestehen.

### Neuen Abschnitt hinzufügen

1. Im Word eine neue Überschrift 2 einfügen.
2. In `src/build_html.py` die Abschnitts-ID in `NAV_GROUPS` eintragen. Die ID entsteht aus der Überschrift: Kleinbuchstaben, Umlaute ersetzt (ä → ae), alles andere durch Bindestriche. Beispiel: «Häufige Fragen» → `haeufige-fragen`.
3. Build ausführen. Fehlt die ID in `NAV_GROUPS`, erscheint eine Warnung.

### Abschnitt umbenennen

Die Abschnitts-ID ändert sich mit der Überschrift. Deshalb nach dem Umbenennen:

1. In `NAV_GROUPS` die alte ID durch die neue ersetzen.
2. In `assets/checklist-ids.json` beim Feld `abschnitt` der betroffenen Punkte die neue ID eintragen. Sonst erhalten die Punkte neue Nummern und abgehakte Punkte verlieren ihr Häkchen.
3. Falls es ein Schritt ist: Die ID auch in `src/app.js` in den Tabellen `S` (Zuordnung Schritt → Abschnitt), `PRINT_KEYS`, `WINDOWS` und `TPLS` anpassen.

### Feste Nummern: Was beim Ändern von Checklistenpunkten passiert

Der Build meldet am Ende alle Änderungen an Checklistenpunkten:

```
Änderungen an Checklistenpunkten:
  geändert  c041 (88% ähnlich): Die Kandidat:in erklärt die Aufgabe in eigenen Worten …
  neu       c111: Neuer Punkt …
  entfernt  c017: Alter Punkt … (Nummer bleibt reserviert)
```

- **geändert:** Der Text wurde angepasst, die Nummer bleibt. Häkchen bleiben erhalten. Prüfen, ob die Zuordnung stimmt.
- **neu:** Neuer Punkt, noch nicht abgehakt.
- **entfernt:** Der Punkt existiert nicht mehr. Häkchen dazu werden ignoriert.

Wurde ein Text so stark umformuliert, dass er als «neu» gilt (Ähnlichkeit unter 75 %), obwohl inhaltlich derselbe Punkt gemeint ist: In `assets/checklist-ids.json` beim alten Eintrag den neuen Text einsetzen, den falsch angelegten neuen Eintrag löschen und den Build wiederholen.

`assets/checklist-ids.json` gehört zum Projekt und muss bei jeder Änderung mitgesichert werden.

### Rollen: wer welchen Checklistenpunkt erledigt

`assets/checklist-roles.json` ordnet Checklistenpunkten Rollen zu:

```json
"c021": ["VEX"],
"c056": ["HEX"],
"c080": ["HEX", "NEX"]
```

- Fehlt eine Nummer, gilt der Punkt für **alle** Rollen (z. B. die Vorbereitung).
- Erlaubt sind nur `VEX`, `HEX`, `NEX`. Andere Werte brechen den Build mit einer Fehlermeldung ab.
- Neue Checklistenpunkte gelten automatisch für alle Rollen. Nach dem Build bei jeder Meldung «neu» prüfen, ob der Punkt einer Rolle zugeordnet werden muss, und die Nummer hier eintragen.
- Welche **Termine** eine Rolle betreffen, steht in `src/app.js` in der Tabelle `ROW_ROLES`.

### Richtzeiten und Ansätze der Zeiterfassung

Stundenansatz, Kilometerpauschale und Richtzeiten stehen in `src/app.js` im Abschnitt «Zeiterfassung und Abrechnung»:

```js
var RATE=45, KM=0.70;
{k:'erst', n:'Erstbesuch', lim:{HEX:60,NEX:60}, travel:true},   // Minuten pro Rolle
```

Ändern sich Spesenrichtlinien oder Abrechnungsanleitung, diese Werte und die Tabelle in «Schritt 7: Abrechnung und Abschluss» des Word-Dokuments gemeinsam anpassen.

### Zeitfenster pro Schritt

Die Tabelle `WINDOWS` in `src/app.js` legt pro Schritt die Regel (Text) und den Zeitraum fest, berechnet aus den IPA-Daten (`P.st` = erster IPA-Tag, `P.d2`, `P.d5`, `P.d7`, `P.en` = Abgabe, `P.p1`/`P.p2` = Präsentationsfenster, `P.pr` = fixer Präsentationstermin, `P.abr` = Abrechnungsfrist). Ändern sich Fristen in den Vorgaben, hier und im Word-Text anpassen.

### Abkürzungen

Die Erklärungen beim Darüberfahren stammen aus der Tabelle im Abschnitt «Abkürzungen» des Word-Dokuments. Neue Abkürzung: dort eine Zeile ergänzen, der Build markiert sie automatisch. Bereiche wie «K1–K6» werden bewusst nicht markiert.

### Farben

Neue Farben immer als Variable in `:root` von `src/styles.css` anlegen und im Dunkelmodus am Ende des Stylesheets ebenfalls festlegen, und zwar in beiden Blöcken (Automatisch und fest Dunkel; sie sind bis auf das Präfix identisch). Der Kontrasttest meldet zu schwache Kombinationen.

### Berufe im Word: «Informatik:» und «EDB:»

Was nur für einen Beruf gilt, beginnt im Word mit fettem **Informatik:** oder **EDB:** – als Absatz, Aufzählungspunkt, Checklistenpunkt oder als erste Zelle einer Tabellenzeile. Der Build kennzeichnet diese Elemente (`data-beruf`); die Webseite zeigt dann nur die Angaben für den Beruf der aktiven IPA, ohne den Vorsatz. Ohne Wahl gilt Informatik Plattformentwicklung. Beide Varianten mit Vorsatz erscheinen nur im PDF und mit `?alle-berufe` in der Adresse. Andere Schrittnamen je Beruf stehen in `BERUFE.<beruf>.titles` in `src/app.js` (EDB: «Zwischenbesuch» statt «Zweitbesuch»).

### Berufe: ein- und ausblenden

Seit Version 2.0 sind nur **Informatik Plattformentwicklung** (`inf-pe`) und **EDB** (`edb`) zur Wahl. Applikationsentwicklung (`inf-ae`) und Mediamatik (`mm`) sind ausgeblendet; Regeln, Timer und Vorlagen dafür stehen weiter in `src/app.js`. Die ausführlichen Inhalte aller Berufe liegen in `content/archiv/Leitfaden_v1.5_vollstaendig.docx`.

Einen Beruf wieder einschalten:

1. **`src/template.html`:** beim Knopf `.bp[data-beruf="…"]` das Attribut `hidden` entfernen.
2. **`src/app.js`:** in `BERUFE` `aktiv:true` setzen. Für Mediamatik zeigt `ref` auf einen Abschnitt; diesen gibt es in der Kurzfassung nicht mehr.
3. **Word:** die nötigen Inhalte als eigenen Abschnitt ergänzen (z. B. «Was bei Mediamatik anders ist») und in `src/build_html.py` in `NAV_GROUPS` und `BERUF_SECTIONS` eintragen.
4. **`assets/checklist-berufe.json`:** Punkte, die nur für bestimmte Berufe gelten, mit ihren Berufen eintragen.
5. `./build.sh`; die Tests prüfen Zählung und Hinweise. Tests aus Version 1.5 dafür: Git-Verlauf von `tests/smoke_test.py`.

**EDB-Abrechnung:** In Bern gelten die PEX-Richtlinien V2 (CHF 45 pro Stunde, Richtzeiten `limEdb` in `TASKS`). Die Pauschalen der Prüfungskommission 21 (Kanton Zürich) sind im Code vorhanden (`EDB_PAUSCHALE`), aber ausgeschaltet. Einschalten mit `pauschal:true` in `BERUFE.edb`, Abrechnung monatlich mit `abrMonthly:true` in `RULES.edb`.

### Zusatzfunktionen ein- und ausschalten

`FEATURES` in `src/app.js` schaltet Textvorlagen (`vorlagen`) und die Rückmeldung zur Validierung (`rueckmeldung`). Beide sind in der Kurzfassung aus. Für die Rückmeldung braucht es zusätzlich Textbausteine in `assets/validation-feedback.json` (Nummer → Satz in der Sie-Form, als Bitte an den Betrieb).

## Neue Version herausgeben

1. **Inhalte ändern** in `content/Leitfaden.docx`.
2. **Änderungsprotokoll ergänzen** in `CHANGELOG.md`: neuen Block mit Version und Datum zuoberst unter «Unveröffentlicht» einfügen.
   ```markdown
   ## [1.5] – 2027-01-05
   - Kriterienkatalog V1.4 eingearbeitet
   - Abrechnungsfrist angepasst
   ```
   Versionsschema: Nebenversion (1.4 → 1.5) für inhaltliche Anpassungen, Hauptversion (1.x → 2.0) für neue Bildungsverordnung oder grundlegenden Umbau.
3. **Bauen und testen:** `./build.sh`. Alle Prüfungen müssen «OK» zeigen.
4. **Sichtprüfung:**
   - [ ] Webseite öffnen, Navigation durchklicken, eine Checkliste abhaken, neu laden.
   - [ ] Terminrechner mit einer Test-IPA ausfüllen.
   - [ ] Einen Abschnitt leer drucken (Vorschau genügt).
   - [ ] PDF durchblättern: Keine Überschrift allein am Seitenende, Grafiken vollständig.
   - [ ] Version und Stand oben auf der Webseite und in der PDF-Fusszeile korrekt.
5. **Version veröffentlichen (GitHub):** Änderungen committen und einen Tag setzen:
   ```bash
   git add -A && git commit -m "Version 1.5"
   git tag v1.5 && git push && git push --tags
   ```
   GitHub Actions baut die Dateien, führt die Tests aus und hängt Webseite, PDF, Word und `SHA256SUMS` an den Release.
6. **Weitergeben:** die drei Dateien aus dem Release (oder aus `dist/`). Hinweis an die Nutzer:innen: neue HTML-Datei am **selben Ort mit demselben Namen** speichern, damit die Häkchen erhalten bleiben; vorher sicherheitshalber eine Sicherung speichern.

## Word-Datei aus einem anderen Werkzeug übernehmen

Wird der Leitfaden ausserhalb von Word bearbeitet und als `.docx` exportiert (z. B. aus Claude Docs), fehlen echte Kontrollkästchen und Regeln für Seitenumbrüche. Nachbearbeiten mit:

```bash
python3 src/docx_postprocess.py export.docx
```

Das Skript überschreibt `content/Leitfaden.docx`. Es wandelt «☐ Text»-Absätze in anklickbare Kontrollkästchen um, hält Überschriften und Zwischentitel mit dem folgenden Inhalt zusammen, verhindert getrennte Tabellenzeilen und übersetzt englische Datumsangaben.

## Grafiken ändern

Mindmap, Zeitstrahl und die Grafik zum Präsentationstermin werden mit `src/make_figures.py` gezeichnet. Texte und Aufbau stehen dort in den Funktionen `mindmap()`, `zeitstrahl()` und `praesentation()`.

```bash
python3 src/make_figures.py   # schreibt assets/figures/*.svg und ersetzt die Bilder im Word
./build.sh
```

Das Skript passt im Word auch das Seitenverhältnis und die Bildunterschrift an. Die Webseite bettet die SVGs direkt ein; deren Farben kommen aus Variablen (`--fig-…`), die im Hell- und im Dunkelmodus festgelegt sind.

## Schrift aktualisieren

Die Schrift ist base64-codiert in `assets/fonts.css` gespeichert. Neu erzeugen, z. B. aus dem npm-Paket `@fontsource/atkinson-hyperlegible`:

```bash
npm pack @fontsource/atkinson-hyperlegible && tar xzf fontsource-*.tgz
# Danach für latin und latin-ext die Dateien 400-normal, 700-normal und 400-italic
# als base64 in @font-face-Regeln mit dem jeweiligen unicode-range schreiben.
```

Die Lizenzdatei `assets/OFL-Atkinson-Hyperlegible.txt` muss beim Projekt bleiben.

## Fehlerbehebung

| Meldung / Problem | Ursache | Lösung |
| --- | --- | --- |
| `pandoc ist nicht installiert` | pandoc fehlt | pandoc installieren |
| `Abschnitt «…» aus NAV_GROUPS fehlt im Word` | Überschrift umbenannt oder gelöscht | `NAV_GROUPS` anpassen (siehe «Abschnitt umbenennen») |
| `Platzhalter {{…}} fehlt in src/template.html` | Vorlage beschädigt | Platzhalter wiederherstellen (Liste in ARCHITEKTUR.md) |
| Test «Barrierefreiheit …» schlägt fehl | Neue Farbe, fehlende Beschriftung o. Ä. | Meldung nennt die Regel (z. B. `color-contrast`, `label`); Details mit axe-core im Browser prüfen |
| `Barrierefreiheitstest übersprungen` | axe-core nicht installiert | `npm ci` im Projektordner |
| `Keine Version in CHANGELOG.md gefunden` | Format der Versionszeile falsch | Format `## [1.4] – 2027-01-05` (Gedankenstrich –) verwenden |
| Checklistenpunkte fehlen auf der Webseite | Absatz beginnt nicht mit ☐ | Kontrollkästchen bzw. Zeichen ☐ am Anfang einfügen |
| Test «Nummern auf der Seite = aktive Nummern» schlägt fehl | `checklist-ids.json` nicht synchron | Build erneut ausführen; Datei nicht von Hand mit falschen Einträgen ergänzen |
| Test «Keine Anfragen ins Internet» schlägt fehl | Externe Quelle in der Vorlage eingefügt | Externe Links (Skripte, Schriften, Bilder) entfernen; alles einbetten |
| `playwright` fehlt | Paket nicht installiert | `pip install playwright && python3 -m playwright install chromium` |
