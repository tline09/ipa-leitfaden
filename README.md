# IPA-Leitfaden für Prüfungsexpert:innen

> [!WARNING]
> **Inoffizielle Arbeitshilfe – Entwurf.**
> Dieser Leitfaden ist **kein Dokument von ICT-Berufsbildung Bern** und wurde **noch nicht mit der Chefexpertin abgestimmt**. Er fasst Vorgaben aus offiziellen Dokumenten zusammen, kann aber Fehler enthalten oder veraltet sein.
> **Massgebend sind immer die aktuellen Dokumente in PkOrg und die Weisungen der Chefexpert:innen.**

Kurze Arbeitshilfe für HEX und NEX der IPA im Kanton Bern, QV 2027: Informatiker:in EFZ Plattformentwicklung und Entwickler:in digitales Business EFZ. Acht Schritte zum Abhaken, Fristen, Zeiterfassung und Timer: als interaktive Webseite, als PDF und als Word-Datei.

**Version:** 2.0 · **Stand:** 14. Dezember 2026 · **Status:** Entwurf · Änderungen: [CHANGELOG.md](CHANGELOG.md)

---

## Herunterladen

Die fertigen Dateien stehen unter **[Releases](../../releases)** (bzw. als Artefakt «ipa-leitfaden-dist» bei jedem Lauf unter **Actions**):

| Datei | Zweck |
| --- | --- |
| `IPA-Leitfaden_Pruefungsexpertinnen.html` | Interaktive Webseite: Checklisten abhaken, Termine berechnen, einzelne Abschnitte drucken. Läuft offline per Doppelklick. |
| `Leitfaden_Pruefungsexpertinnen_IPA_ICT-Berufe_Bern.pdf` | Gesamter Leitfaden als PDF (A4) |
| `Leitfaden_Pruefungsexpertinnen_IPA_ICT-Berufe_Bern.docx` | Word-Fassung mit anklickbaren Kontrollkästchen |
| `SHA256SUMS` | Prüfsummen, um die Echtheit der Dateien zu prüfen |

Die Bedienung der Webseite ist in [docs/ANLEITUNG.md](docs/ANLEITUNG.md) beschrieben. Kurz:

1. HTML-Datei per Doppelklick öffnen.
2. Oben links eine IPA anlegen. **Nur Kürzel verwenden, keine Namen.**
3. Unter «Termine dieser IPA» die Daten eintragen; die Seite rechnet alle Fristen aus.
4. Regelmässig «Sicherung speichern». Die Häkchen liegen nur in diesem Browser.

## Funktionen der Webseite

- Acht Schritte mit kurzen Checklisten, mehrere IPAs parallel
- Beruf (Informatik PE oder EDB) und Rolle (HEX oder NEX) pro IPA: Es erscheinen nur die eigenen Punkte und Fristen
- Terminrechner mit «Heute dran», Zeitfenster pro Schritt und Kalenderdatei (.ics)
- Zeiterfassung mit Richtzeiten, Spesen und Text für PkOrg
- Präsentations-Timer für den 60-Minuten-Termin
- Suche (Ctrl+K), Abkürzungen, Dunkelmodus, Druck, Sicherung als Datei
- Funktioniert offline; lädt und sendet nichts, ausser du verbindest den Abgleich ([Sicherheit und Datenschutz](docs/SICHERHEIT_DATENSCHUTZ.md))
- Abgleich zwischen Geräten (freiwillig): mit eigenem GitHub-Schlüssel über das private Repo `ipa-leitfaden-daten`
- Online: https://tline09.github.io/ipa-leitfaden/

Ausgeblendet, aber im Code vorhanden: Applikationsentwicklung, Mediamatik, Textvorlagen, Rückmeldung zur Validierung ([WARTUNG.md](docs/WARTUNG.md)).

## Entwicklung

### Voraussetzungen

| Werkzeug | Version | Wofür |
| --- | --- | --- |
| Python | 3.9 oder neuer | Build-Skripte |
| [pandoc](https://pandoc.org/installing.html) | 2.x oder 3.x | Word → HTML |
| playwright + Chromium | aktuell | PDF-Druck und Tests: `pip install playwright && python3 -m playwright install chromium` |
| Node.js + npm | 18 oder neuer | optional, für den Barrierefreiheitstest: `npm ci` (installiert axe-core) |

### Bauen und testen

```bash
./build.sh
```

Erzeugt Webseite, PDF und Word in `dist/`, führt 178 automatische Prüfungen aus, darunter einen Barrierefreiheitstest nach WCAG 2.1 AA, und schreibt Prüfsummen in `dist/SHA256SUMS`. `dist/` ist nicht im Repository; die Dateien entstehen beim Build.

Bei jedem Push und Pull Request baut und testet GitHub Actions automatisch ([.github/workflows/build.yml](.github/workflows/build.yml)). Ein Tag `vX.Y` erstellt einen Release mit den fertigen Dateien.

### Projektstruktur

```
├── content/Leitfaden.docx       QUELLE aller Inhalte
├── src/
│   ├── build_html.py            Word → Webseite
│   ├── template.html            HTML-Gerüst mit Platzhaltern
│   ├── styles.css               Gestaltung (Farben, Layout, Dunkelmodus)
│   ├── app.js                   Logik (Speichern, Termine, Zeiterfassung, Druck, Timer …)
│   ├── print_pdf.py             Webseite → PDF
│   ├── docx_postprocess.py      Optional: exportierte Word-Datei nachbearbeiten
│   └── make_figures.py          Grafiken zeichnen (SVG für die Webseite, PNG für Word)
├── assets/                      Schrift, Grafiken (figures/), feste Nummern, Rollen und Textbausteine
├── tests/smoke_test.py          Automatische Prüfungen
├── docs/                        Anleitung, Architektur, Wartung, Sicherheit
├── build.sh                     Build + Tests + Prüfsummen
├── package.json                 axe-core für den Barrierefreiheitstest (npm ci)
└── CHANGELOG.md                 Änderungen; liefert Version und Stand
```

### Dokumentation

| Dokument | Inhalt |
| --- | --- |
| [docs/ANLEITUNG.md](docs/ANLEITUNG.md) | Bedienung für Expert:innen |
| [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md) | Aufbau, Datenmodell, Terminberechnung, Entscheide |
| [docs/WARTUNG.md](docs/WARTUNG.md) | Inhalte ändern, neue Version herausgeben, Fehlerbehebung |
| [docs/SICHERHEIT_DATENSCHUTZ.md](docs/SICHERHEIT_DATENSCHUTZ.md) | Daten, Schutzmassnahmen, Restrisiken |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Mitarbeit, Regeln für Issues und Pull Requests |
| [SECURITY.md](SECURITY.md) | Sicherheitslücken melden |

## Mitarbeit

Korrekturen sind willkommen, bitte immer mit Quelle (Dokument, Version, Seite). **Keine Personendaten** in Issues, Pull Requests oder Commits. Details: [CONTRIBUTING.md](CONTRIBUTING.md).

## Lizenz

Code unter MIT-Lizenz; an den Inhalten des Leitfadens wird keine Lizenz erteilt; Schrift unter SIL Open Font License. Details: [LICENSE](LICENSE).
