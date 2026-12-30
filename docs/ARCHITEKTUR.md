# Architektur

## Überblick

Der Leitfaden hat **eine Quelle** (Word) und erzeugt daraus **drei Ausgaben**. Die Webseite ist eine einzige, eigenständige HTML-Datei ohne Server, ohne Framework und ohne Abhängigkeiten zur Laufzeit.

```mermaid
flowchart LR
    W["content/Leitfaden.docx<br/>(Quelle)"] -->|pandoc| F["HTML-Fragment<br/>+ Bilder"]
    F -->|build_html.py| H["dist/…html<br/>(Webseite)"]
    T["src/template.html<br/>+ styles.css + app.js"] --> H
    A["assets/<br/>Schrift, Nummern"] --> H
    C["CHANGELOG.md<br/>Version, Stand"] --> H
    H -->|print_pdf.py<br/>Chromium| P["dist/…pdf"]
    W -->|Kopie| D["dist/…docx"]
    H -->|smoke_test.py| X["178 Prüfungen<br/>inkl. axe-core"]
    H -->|sha256sum| S["dist/SHA256SUMS"]
```

## Build-Pipeline im Detail

`src/build_html.py` arbeitet in diesen Schritten:

| # | Schritt | Details |
| --- | --- | --- |
| 1 | Word → HTML | `pandoc --extract-media` in einen temporären Ordner |
| 2 | Bilder einbetten | Kurzfassung 2.0 ohne Bilder. Falls wieder Grafiken: SVG aus `assets/figures/` (`INLINE_FIGURES`, erkannt an der Bildunterschrift); sie nutzen die Farbvariablen und folgen dem Dunkelmodus. Andere Bilder als PNG-`data:`-URI. Doppelte Bildunterschrift aus dem Word entfernen |
| 3 | Titel entfernen | H1 und Stand-Zeile kommen aus der Vorlage, nicht aus dem Word |
| 4 | Abschnitte bilden | Aufteilung an jeder Überschrift 2 (`<h2>`); ID = Überschrift ohne Umlaute (`slug()`) |
| 5 | «Inhalt» ersetzen | Der Abschnitt «Inhalt» wird durch die Seitennavigation ersetzt; sein erster Satz wird Einleitung |
| 6 | Zwischentitel | Fett gesetzte Einzelzeilen → `<h3>` |
| 7 | Checklisten | Aufeinanderfolgende Absätze mit «☐» → `<ul class="checklist">`; jeder Punkt erhält eine feste Nummer und die Rollen aus `assets/checklist-roles.json` (`data-roles`) |
| 7b | Abkürzungen | Aus der Tabelle im Abschnitt «Abkürzungen» (`read_abbreviations()`); pro Abschnitt wird das erste Vorkommen mit `<abbr title>` markiert (`mark_abbreviations()`), nur in Textknoten, nicht in Überschriften, Links und Tabellenköpfen |
| 8 | Tabellen | Spaltenbreiten entfernen, mit `.table-wrap` umhüllen (seitliches Scrollen auf dem Handy) |
| 9 | Navigation | Gruppierung gemäss `NAV_GROUPS`; Schritte mit Nummernkreis |
| 10 | Vorlage füllen | `styles.css` und `app.js` in `template.html` einsetzen (`{{STYLES}}`, `{{SCRIPT}}`), danach die übrigen Platzhalter ersetzen |
| 11 | Nummern speichern | `assets/checklist-ids.json` aktualisieren, Änderungsbericht ausgeben |

### Quelldateien und Platzhalter

| Datei | Inhalt |
| --- | --- |
| `src/template.html` | HTML-Gerüst: IPA-Leiste, Seitenleiste (IPA verwalten, Timer, Navigation), Karte «Meine IPA» mit Beruf, Rolle und Reitern, Dialoge, Platzhalter |
| `src/styles.css` | Gestaltung: Farbvariablen, Layout, Komponenten, Druck, Dunkelmodus (am Ende) |
| `src/app.js` | Logik, gegliedert in kommentierte Bereiche (`// ---------- … ----------`) |

Der Build fügt alles zu einer einzigen HTML-Datei zusammen.

### Platzhalter

| Platzhalter | Inhalt | Quelle |
| --- | --- | --- |
| `{{STYLES}}`, `{{SCRIPT}}` | Inhalt von `src/styles.css` bzw. `src/app.js` | Quelldateien |
| `{{FONTS}}` | `@font-face` mit eingebetteter Schrift | `assets/fonts.css` |
| `{{VERSION}}`, `{{STAND}}` | z. B. «1.4», «6. Oktober 2026» | erste Version in `CHANGELOG.md` |
| `{{CHANGELOG}}` | Liste für den Versionsblock | `CHANGELOG.md` |
| `{{INTRO}}` | Einleitungssatz | erster Absatz des Abschnitts «Inhalt» |
| `{{NAV}}` | Navigation mit Fortschrittsanzeigen | Abschnitte + `NAV_GROUPS` |
| `{{PRINTTOC}}` | Inhaltsverzeichnis für den Druck | Abschnitte |
| `{{BODY}}` | Alle Abschnitte | Word |
| `{{MIGRATE}}` | Alte → neue Kennungen | `assets/legacy-ids-v1.2.json` |

Fehlt ein Platzhalter, bricht der Build mit einer Fehlermeldung ab.

## Feste Nummern für Checklistenpunkte

Jeder Checklistenpunkt hat eine feste Nummer (`c001` … `c110`) im Attribut `data-id`. Häkchen werden unter dieser Nummer gespeichert, nicht unter dem Text. So bleiben sie erhalten, wenn ein Text korrigiert wird.

`assets/checklist-ids.json` ordnet jeder Nummer Abschnitt und Text zu:

```json
"c037": { "abschnitt": "schritt-3-erstbesuch", "text": "Alle stellen sich vor (HEX, NEX falls dabei, Kandidat:in, vF)" }
```

Beim Build gilt pro Punkt:

| Fall | Ergebnis |
| --- | --- |
| Gleicher Text im gleichen Abschnitt | bisherige Nummer |
| Text leicht geändert (Ähnlichkeit ≥ 75 %, gleicher Abschnitt) | bisherige Nummer, Meldung «geändert» |
| Neuer Punkt | nächste freie Nummer, Meldung «neu» |
| Punkt gelöscht | Nummer bleibt reserviert (`"entfernt": true`), Meldung «entfernt» |

Gelöschte Nummern werden nie neu vergeben. Sonst würde ein altes Häkchen plötzlich bei einem anderen Punkt erscheinen.

**Übernahme aus Version 1.2:** Bis 1.2 wurde die Kennung aus dem Text berechnet (Abschnitt + SHA-1). `assets/legacy-ids-v1.2.json` ordnet diese alten Kennungen den neuen Nummern zu. Die Webseite stellt beim Laden gespeicherte Häkchen und importierte Sicherungen automatisch um.

## Laufzeit (Webseite)

Die Logik steht in `src/app.js` (rund 1000 Zeilen, ohne Bibliotheken) und wird als ein `<script>` eingebettet. Funktionsbereiche:

| Bereich | Aufgabe | Wichtige Funktionen |
| --- | --- | --- |
| Speicher | Zustand laden/speichern, Fehler abfangen | `load()`, `save()`, `warn()` |
| Migration | Alte Kennungen umschreiben | `MIGRATE`-Tabelle beim Start |
| IPA-Profile | Anlegen, wechseln, umbenennen, löschen | `renderProfiles()`, Ereignisse auf `#addProfile` usw. |
| Checklisten | Häkchen setzen, Fortschritt berechnen | `applyChecks()`, `updateProgress()` |
| Rollen | Punkte und Termine nach Rolle filtern, Spalte der Rollenmatrix hervorheben | `applyRoles()`, `rel()`, `relRow()`, `ROW_ROLES` |
| Berufe | Beruf pro IPA (`BERUFE`, `aktiv:false` = ausgeblendet; heute aktiv: `inf-pe`, `edb`); `filterBerufe()` blendet Abschnitte anderer Berufe aus sowie Absätze, Punkte und Tabellenzeilen mit «Informatik:»/«EDB:» (Klasse `beruf-off`; beide Berufe nur mit `?alle-berufe` in der Adresse, für das PDF); Fristen je Beruf (`RULES`, `rulesFor()`), Timer-Phasen je Beruf (`PH_INF`, `PH_EDB`, `PH_MED`, `phases()`); Textvorlagen Mediamatik (`MED_TPL`); einzelne Punkte per `assets/checklist-berufe.json`; Punkte in berufsspezifischen Abschnitten zählen nur für deren Beruf; Hinweise bei gekennzeichneten Abschnitten; ein Abschnitt kann mehreren Berufen gehören (`data-beruf="inf-pe inf-ae"`); Richtzeiten und Präsentationszeiten nur, wo erfasst | `myBeruf()`, `berufOk()`, `renderBeruf()`; im Build `BERUF_SECTIONS`, `BERUF_PARTIAL` (`data-beruf`, `data-beruf-teil`) |
| Terminrechner | IPA-Tage zählen, Fristen berechnen, «Heute dran» | `computePlan()` (reine Berechnung), `nthIpaDay()`, `addWorkdays()`, `renderPlan()` (Anzeige) |
| Kalender | `.ics` nach RFC 5545 erzeugen (Zeilenfaltung, Escaping); Beschreibung zusätzlich als HTML (`X-ALT-DESC`), damit Outlook sie in einer Systemschrift statt Times anzeigt | `icsText()`, `fold()` |
| Sicherung | Export/Import als JSON, Erinnerung (ab 25 Änderungen oder 7 Tage ohne erste Sicherung bzw. 14 Tage seit der letzten) | Ereignisse auf `#exportBtn`/`#importFile`, `renderBackup()` |
| Zuklappen, Handy-Menü | Nachschlageteile öffnen/schliessen, Menü auf dem Handy | `setOpen()`, `setMenu()` |
| IPA-Leiste und Farben | Leiste oben (sticky) mit Auswahl, Beruf, Rolle, Fortschritt; Farbe pro IPA (`IPA_COLORS`, `meta[ipa].color`, CSS-Variable `--ipa-color`) | `ipaColors()`, `colorOf()`; die Auswahl in der Leiste löst den `change` der Seitenleisten-Auswahl aus |
| Karte «Meine IPA» | Beruf und Rolle; Reiter Übersicht (ab 2 offenen IPAs), Termine, Zeiterfassung; `#termine`/`#zeit`/`#uebersicht` in der Adresse öffnen den Reiter | `setTab()`, `goTab()`, `cockpitState()` |
| Übersicht | Alle offenen IPAs mit Rolle, nächstem Termin, offenen Punkten | `renderOverview()`, nutzt `computePlan()` |
| Textvorlagen | Ausgeschaltet (`FEATURES.vorlagen`). Drei Vorlagen in Schritt 2, 4 und 6 mit eingesetzten Daten; Platzhalter in [ ] | `TPLS`, `renderTemplates()` |
| Suche | Index aus Überschriften, Absätzen, Listenpunkten und Tabellenzellen; Treffer öffnen zugeklappte Teile | `buildIndex()`, `runSearch()`, `goHit()`; Ctrl/⌘+K |
| Abkürzungen | Antippen zeigt die Erklärung, ohne ein Häkchen zu setzen | Klick-Abfang auf `abbr` in Labels |
| Abschluss | IPA abschliessen, wieder öffnen, lokale Daten löschen; Erinnerung nach `KEEP_DAYS` (90) Tagen | `renderClose()`, `renderRetention()`, `deleteIpa()` |
| Einführung | 7 Schritte beim ersten Öffnen (Willkommen, IPA anlegen, Beruf, Rolle, Termine, Drucken und sichern, Abschliessen); `?ohne-einfuehrung` in der Adresse unterdrückt sie | `TOUR`, `tourStart()` |
| Zeitfenster | Regel pro Schritt; mit IPA-Daten Zeitraum und Status (erledigt, jetzt dran, überfällig, ab …) | `WINDOWS` (Regel + Von/Bis aus `computePlan()`), `renderWindows()` |
| Rückmeldung Validierung | Ausgeschaltet (`FEATURES.rueckmeldung`). Offene Punkte mit Textbaustein (`data-fb`) → Text für den Validierungsdialog | `renderFeedback()`, `fbCompose()` |
| Präsentations-Timer | Phasen, Restzeit bis 60 Min. im Fachgespräch, Gesamtzeit ohne Pause, Ergebnis | `tmRender()`, Zustand in `localStorage` (`ipa-leitfaden-timer`) |
| Zeiterfassung | Einträge pro IPA, Summe pro Aufgabe, Rundung, Richtzeit, Spesen, Text für PkOrg | `TASKS`, `RATE`, `KM`, `summary()`, `renderTimes()`, `pkText()` |
| Abschnittsdruck | Druckbereich aufbauen, nach dem Druck aufräumen | `preparePrint()`, `cleanupPrint()` |
| Navigation | Aktiven Abschnitt markieren | `IntersectionObserver` |

### Datenmodell (`localStorage`, Schlüssel `ipa-leitfaden-v1`)

```json
{
  "profiles": [ { "id": "p1", "name": "IPA 2027-A" } ],
  "active": "p1",
  "checks": { "p1": { "c001": true, "c037": true } },
  "meta": {
    "p1": { "start": "2027-01-11", "end": "2027-01-22", "half": "full", "pres": "", "days": [1, 2, 3, 4, 5], "roles": ["HEX"] }
  },
  "lastBackup": "2026-10-05T10:00:00.000Z",
  "changes": 3,
  "firstChange": "2026-10-05T09:12:00.000Z"
}
```

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `profiles` | Liste | IPAs mit interner ID und Kürzel (max. 40 Zeichen) |
| `active` | Text | ID der angezeigten IPA |
| `checks[ipa][nummer]` | `true` | Abgehakte Punkte; nicht abgehakte Punkte fehlen |
| `meta[ipa].start`, `.end`, `.pres` | `JJJJ-MM-TT` | Erster/letzter IPA-Tag, Präsentation (optional) |
| `meta[ipa].half` | `"full"`/`"half"` | Abgabe bis 18:00 bzw. 13:00 |
| `meta[ipa].days` | Liste 1–5 | IPA-Wochentage (1 = Montag) |
| `meta[ipa].roles` | Liste | Eigene Rollen in dieser IPA (`HEX`, `NEX`; `VEX` aus älteren Sicherungen wird verworfen); leer = alle |
| `meta[ipa].closed` | `JJJJ-MM-TT` | Abschlussdatum; fehlt bei offenen IPAs |
| `meta[ipa].color` | 0–7 | Farbe der IPA; wird beim ersten Anzeigen vergeben |
| `meta[ipa].beruf` | `inf-pe`, `inf-ae`, `mm`, `edb` | Beruf bzw. Fachrichtung der IPA; Standard `inf-pe`. Ältere Sicherungen mit `inf` werden als `inf-pe` gelesen (`normBeruf()`) |
| `lastBackup` | ISO-Zeit | Zeitpunkt der letzten Sicherung |
| `changes` | Zahl | Änderungen seit der letzten Sicherung |
| `firstChange` | ISO-Zeit | Erste ungesicherte Änderung (für die Erinnerung) |
| `time[ipa]` | Liste | Zeiteinträge: `date`, `task` (`val`, `erst`, `zweit`, `lesen`, `pres`), `min`, `note` (max. 120 Zeichen), `travel` (`oev`/`km`/leer), `chf`, `km` |

### Abrechnungsregeln in der Zeiterfassung

| Regel | Umsetzung |
| --- | --- |
| Ein Feld pro Aufgabe in PkOrg | Einträge werden pro Aufgabe zusammengezählt, Kommentare mit Datum aneinandergereiht |
| Auf 15 Minuten runden | Summe pro Aufgabe auf die **nächsten** 15 Minuten (kaufmännisch: 1:07 → 1:00, 1:08 → 1:15). Annahme, da die Vorgabe die Richtung nicht festlegt |
| Richtzeiten | Höchstwert der gewählten Rolle(n); ohne Rolle gilt die HEX-Spalte. NEX: keine Validierung, kein Zweitbesuch (Informatik); EDB nach `limEdb`: NEX ohne Erstbesuch, Zwischenbesuch möglich |
| Stundenansatz | CHF 45.– (`RATE`), Betrag nur zur Orientierung |
| Spesen | ÖV als Betrag (Halbtax 2. Kl.), Auto in km × CHF –.70 (`KM`) |

### Timer (`localStorage`, Schlüssel `ipa-leitfaden-timer`)

Phase, laufend ja/nein, Startzeitpunkt und aufsummierte Zeiten pro Phase. Die Zeit wird aus `Date.now()`-Differenzen berechnet, nicht aus Intervall-Ticks; dadurch bleibt sie genau, auch wenn der Browser die Seite im Hintergrund drosselt oder neu lädt. Der Timer ist nicht Teil der Sicherung.

### Weitere Einträge in `localStorage`

| Schlüssel | Inhalt | Teil der Sicherung |
| --- | --- | --- |
| `ipa-leitfaden-ansicht` | Schalter «Erledigte ausblenden» | nein (nur Ansicht) |
| `ipa-leitfaden-einfuehrung` | Einführung gesehen | nein |
| `ipa-leitfaden-reiter` | Zuletzt geöffneter Reiter der Karte «Meine IPA» | nein |
| `ipa-leitfaden-darstellung` | `auto`, `hell` oder `dunkel`; der Knopf speichert `auto`, wenn die Wahl der Geräteeinstellung entspricht | nein |

### Farben und Dunkelmodus

Alle Farben sind Variablen in `:root`. Für gefüllte Flächen mit weisser Schrift (Knöpfe, Banner, aktive Kacheln) gibt es `--accent-fill`, getrennt von `--accent` für Text und Rahmen. So kann der Dunkelmodus Text in hellem Petrol und Knöpfe in dunklem Petrol zeigen. Der Dunkelmodus steht am Ende des Stylesheets, damit er alle Regeln davor überschreibt, und zwar zweimal: unter `@media (prefers-color-scheme: dark)` mit dem Präfix `:root:not([data-theme="light"])` (Automatisch) und unter `@media screen` mit `:root[data-theme="dark"]` (fest Dunkel). Ein kleines Skript im `<head>` setzt `data-theme` schon vor dem ersten Zeichnen. Der Druck bleibt immer hell. Der automatische Test prüft die Kontraste in beiden Modi.

### Sicherungsdatei (`.json`)

```json
{ "app": "ipa-leitfaden", "version": 1, "leitfaden": "1.4", "saved": "2026-10-06T10:00:00.000Z", "state": { … } }
```

Beim Laden wird geprüft: `app` muss `ipa-leitfaden` sein, `state.profiles` eine nicht leere Liste und `state.checks` ein Objekt. Kürzel werden auf 40 Zeichen gekürzt; alle Texte werden nur als Text (`textContent`) eingesetzt, nie als HTML.

### Terminberechnung

| Termin | Regel | Umsetzung |
| --- | --- | --- |
| Erstbesuch | spätestens 2. IPA-Tag | `nthIpaDay(start, tage, 2)`; der Starttag zählt immer als Tag 1 |
| Zweitbesuch | 5.–7. IPA-Tag | `nthIpaDay(…, 5)` bis `nthIpaDay(…, 7)` |
| Abgabe | letzter IPA-Tag, 13:00/18:00 | Eingabe |
| Bewertung vF | innert 5 Arbeitstagen | `addWorkdays(abgabe, 5)`, Mo–Fr |
| Präsentation | 8–16 Tage nach Abgabe | Kalendertage; ein fixer Termin ausserhalb löst einen Hinweis aus |
| Abrechnung | 31.3. bzw. 15.7. | nächste Frist nach Präsentation bzw. Ende des Präsentationsfensters |

Feiertage und Ferien sind bewusst nicht eingebaut: Sie unterscheiden sich je nach Betrieb und Region.

### Druck

- **Ganzer Leitfaden:** CSS `@media print` blendet Seitenleiste, Knöpfe und leeren Terminbereich aus und blendet ein Inhaltsverzeichnis ein. Überschriften bleiben mit dem Folgeinhalt zusammen (`break-after: avoid`), Tabellenzeilen und Bilder werden nicht getrennt (`break-inside: avoid`), Tabellenköpfe wiederholen sich.
- **Stand einer IPA:** `prepareIpaPrint()` baut in `#printArea` nur Termine, Zeiterfassung (Kopie von `#tList`/`#tSum`) und die Checklistenpunkte der gewählten Rolle auf, gefiltert nach «alle», «nur offene» oder «nur erledigte». Grundlagen und Nachschlageteile entfallen; typisch 5–6 statt 20 Seiten.
- **Einzelner Abschnitt:** `preparePrint()` kopiert den Abschnitt in `#printArea` (ausserhalb des Layouts), setzt die Häkchen je nach Modus und umgibt ihn mit einer Tabelle. Deren `<thead>` mit IPA-Kürzel und Datum wiederholt der Browser auf jeder Druckseite. Nach dem Druck (`afterprint`) wird der Bereich geleert.
- **PDF in `dist/`:** `print_pdf.py` druckt die Webseite mit Chromium und ergänzt eine Fusszeile mit Version und Seitenzahl.

## Gestaltung

| Element | Wahl | Begründung |
| --- | --- | --- |
| Schrift | Atkinson Hyperlegible, eingebettet | Für gute Lesbarkeit entwickelt (klar unterscheidbare Zeichen, z. B. 0/O, 1/l); offline verfügbar |
| Grundton | Warmes Papierweiss `#F7F4EF`, Karten weiss mit weichem Schatten statt Linien | Freundlich und ruhig, wie ein gut gemachtes Handbuch |
| Akzentfarbe | Petrol `#11767B`, Banner mit Verlauf zu `#228175` | Ruhig und kontrastreich; Schritte und Navigation |
| Kontrast | Alle Text-/Hintergrund-Paare mind. 4.5:1 (WCAG AA) | Lesbarkeit; bei Farbänderungen neu prüfen |
| Erledigt | Grün `#2F7D4F` | Häkchen, abgeschlossene Schritte |
| Warnung | Braun-Orange `#8A4F00` auf `#FFF3DF` | Stolperfallen, Sicherungs-Erinnerung |
| Lesespalte | einheitlich max. 880 px; bis 1440 px Bildschirmbreite zentriert, darüber höchstens 140 px von der Navigation entfernt (`--col-ml`) | Ruhiges Schriftbild; Navigation und Inhalt bleiben auch auf grossen Bildschirmen beieinander |
| App-Breite | Seitenleiste und Inhalt zusammen höchstens 1640 px (`--app-max`), zentriert | Auf sehr breiten Bildschirmen (z. B. 2560 px) bleiben die Proportionen wie auf einem normalen Monitor |
| Breite Tabellen | ab 5 Spalten bis 1120 px, über die Spalte hinaus (`.wide-wrap`) | Rollenmatrix lesbar, ohne die Lesespalte zu verbreitern |
| Nachschlageteile | starten zugeklappt (`COLLAPSED` in `build_html.py`), `hidden="until-found"` | Halbiert die Scrolllänge; die Browsersuche findet den Inhalt trotzdem |
| Handy (≤ 900 px) | Seitenleiste als fixierte Kopfzeile mit Menüknopf | Inhalt beginnt sofort, Navigation auf Abruf |
| Klickflächen | mind. 44 px bei Bedienelementen der Terminplanung | WCAG 2.2, Bedienung auf dem Handy |

Alle Farben sind als CSS-Variablen in `:root` von `src/styles.css` definiert.

## Einheitliche Hinweise

Es gibt vier Arten, alle in `src/styles.css` im Block «Einheitliche Hinweise»: **Warnung** (gelb: `.note`, `.retention`), **Info** (petrol: `.info-note`, `.beruf-hint`), **Tipp** (graue Kleinschrift: `.hint`, `.role-note`) und **Werkzeugkasten** (Rahmen: `.fb-box`, `.close-box`, `.tpl`, `.ics-help`). Neue Hinweise verwenden eine dieser Klassen.

## Barrierefreiheit

Der Test `tests/smoke_test.py` führt axe-core (WCAG 2.1 A und AA) in 15 Zuständen aus: hell und dunkel jeweils mit eingetragenen Terminen und Rolle, allen aufgeklappten Teilen, Zeiterfassung, Übersicht, Suche, Druckauswahl, Timer und Einführung, dazu das Handy mit offenem Menü. Jeder Verstoss lässt den Build scheitern. Breite Tabellen, die seitlich scrollen, werden automatisch per Tastatur erreichbar (`markScrollable()`).

## Architekturentscheide

| Entscheid | Alternativen | Begründung |
| --- | --- | --- |
| Eine HTML-Datei, kein Server | Webapp mit Server, Intranet-Seite | Keine Infrastruktur nötig, per Mail weitergebbar, funktioniert offline |
| Kein Framework, kein Build-Tool für JS | React, Vue | Rund 270 Zeilen Logik; keine Abhängigkeiten, die veralten |
| `localStorage` | IndexedDB, Cookies | Einfach, synchron, Datenmenge klein (wenige KB) |
| Word als Quelle | Markdown, CMS | Fachpersonen können Inhalte ohne technische Kenntnisse pflegen |
| PDF aus der Webseite | PDF aus Word | Gleiches Erscheinungsbild wie die Webseite, zuverlässige Seitenumbrüche |
| Schrift eingebettet | Google Fonts | Keine Datenübertragung an Dritte, funktioniert offline |
| Content Security Policy | keine | Technischer Nachweis, dass die Seite nichts lädt und nichts sendet |

## Bekannte Grenzen

- Häkchen sind an Browser, Gerät und Speicherort der Datei gebunden. Abhilfe: Sicherung.
- Gleichzeitige Nutzung in mehreren Tabs: Der zuletzt gespeicherte Stand gewinnt.
- Terminrechner ohne Feiertage und Ferien.
- Der Druck (inklusive wiederholter Kopfzeilen beim Abschnittsdruck) ist in Chromium (Chrome, Edge) getestet. Andere Browser können leicht abweichen.
