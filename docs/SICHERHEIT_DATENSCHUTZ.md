# Sicherheit und Datenschutz

## Zusammenfassung

- Die Webseite **lädt nichts aus dem Internet und sendet nichts**, solange der Abgleich nicht verbunden ist. Das ist technisch erzwungen, nicht nur versprochen.
- **Abgleich (freiwillig):** Wer einen eigenen GitHub-Schlüssel einträgt, gleicht die Daten mit einer JSON-Datei im eigenen privaten Repo ab (Standard `tline09/ipa-leitfaden-daten`). Die Seite verbindet sich dann nur mit `api.github.com`. Der Schlüssel bleibt im Browser (localStorage, Schlüssel `ipa-leitfaden-gh`), steht nie in der Datei oder in einer Sicherung und sollte nur dieses eine Repo mit «Contents: Read and write» dürfen. Auch dort gilt: nur Kürzel, keine Namen.
- Alle Eingaben bleiben **lokal im Browser** des Geräts.
- Gespeichert werden nur **IPA-Kürzel, Häkchen und Termine**, keine Personendaten, sofern die Kürzel neutral gewählt werden.

## Welche Daten verarbeitet die Webseite?

| Daten | Wo gespeichert | Personenbezug |
| --- | --- | --- |
| IPA-Kürzel, z. B. «IPA 2027-A» | `localStorage` im Browser | Keiner, solange keine Namen verwendet werden |
| Häkchen (Nummer des Punkts) | `localStorage` | Keiner |
| IPA-Daten (Start, Abgabe, Präsentation, Wochentage) | `localStorage` | Gering; erst zusammen mit Namen identifizierend |
| Zeiteinträge (Datum, Aufgabe, Dauer, Spesen, Kommentar) | `localStorage` | Keiner, solange Kommentare keine Namen enthalten |
| Zeitpunkt der letzten Sicherung | `localStorage` | Keiner |

Die Seite hat bewusst **keine freien Notizfelder**. Dort würden erfahrungsgemäss Namen, Beobachtungen oder Bewertungen zu Kandidat:innen landen. Solche Angaben gehören in PkOrg, nicht in eine lokale Datei.

### Verhaltensregel für Nutzer:innen

> Als IPA-Kürzel nur neutrale Bezeichnungen verwenden. Keine Namen, Geburtsdaten, Firmennamen oder anderen Angaben, die eine Kandidat:in identifizieren.

Diese Regel steht auch direkt auf der Webseite beim Anlegen einer IPA.

## Technische Schutzmassnahmen

### Content Security Policy

Die Webseite enthält im Kopf:

```html
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; img-src data: blob:; font-src data:;
               style-src 'unsafe-inline'; script-src 'unsafe-inline';
               base-uri 'none'; form-action 'none'">
```

| Regel | Wirkung |
| --- | --- |
| `default-src 'none'` | Grundsätzlich wird nichts geladen und keine Verbindung aufgebaut (auch kein WebSocket) |
| `connect-src https://api.github.com` | Einzige erlaubte Verbindung: GitHub, nur für den freiwilligen Abgleich |
| `img-src data: blob:` / `font-src data:` | Bilder und Schrift nur aus der Datei selbst |
| `style-src` / `script-src 'unsafe-inline'` | Nur die in der Datei enthaltenen Stile und Skripte |
| `form-action 'none'` | Formulare können nirgendwohin gesendet werden |
| `base-uri 'none'` | Relative Adressen können nicht umgeleitet werden |

Der automatische Test «Keine Anfragen ins Internet» prüft bei jedem Build, dass die Seite tatsächlich keine einzige Anfrage nach aussen stellt.

### Keine externen Abhängigkeiten

- Schrift, Bilder, Stile und Skripte sind in die Datei eingebettet.
- Insbesondere wird **Google Fonts nicht verwendet**: Das Nachladen von Schriften bei Google überträgt die IP-Adresse an Dritte, was in der Schweiz und der EU datenschutzrechtlich heikel ist.
- Es gibt kein Tracking, keine Statistik und keine Cookies.

### Umgang mit Eingaben

- Alle Texte aus Eingaben und Sicherungsdateien werden als reiner Text eingesetzt (`textContent` bzw. Escaping), nie als HTML. Eingeschleuster Code wird nicht ausgeführt.
- IPA-Kürzel werden auf 40 Zeichen begrenzt.
- **Sicherungsdateien werden beim Laden geprüft:** falscher Dateityp wird abgelehnt; ungültige Datumswerte und Wochentage werden verworfen. Der automatische Test «Manipulierte Sicherung» prüft das mit einer präparierten Datei.

### Speicherung

- `localStorage` ist an Browser, Gerät und Speicherort der Datei gebunden. Andere Webseiten können nicht darauf zugreifen.
- **Grenze bei lokal geöffneten Dateien:** Je nach Browser teilen sich alle lokal geöffneten HTML-Dateien (`file://`) denselben Speicherbereich; Chrome und Edge handhaben das so. Eine andere lokale HTML-Datei auf demselben Gerät könnte die Einträge dieser Seite deshalb theoretisch lesen. Weil nur Kürzel, Häkchen, Termine und Zeiten gespeichert werden und keine Personendaten, ist das Risiko gering. Wer es vermeiden will, öffnet keine unbekannten HTML-Dateien im selben Browser oder nutzt ein eigenes Browserprofil für den Leitfaden.
- Ist das Speichern im Browser blockiert (z. B. durch strenge Einstellungen), funktioniert die Seite weiter und zeigt einen Hinweis, dass die Häkchen beim Schliessen verloren gehen.

## Restrisiken und Empfehlungen

| Risiko | Empfehlung |
| --- | --- |
| Gemeinsam genutzter Computer: andere Personen sehen Kürzel und Häkchen | Eigenes Benutzerkonto verwenden; nur neutrale Kürzel |
| Sicherungsdateien (`.json`) enthalten Kürzel, Häkchen und Termine im Klartext | Wie andere Arbeitsdokumente ablegen (persönliches Laufwerk, nicht öffentlich teilen) |
| Alte Prüfungsdaten bleiben im Browser liegen | Abgeschlossene IPAs nach Gebrauch löschen; die Seite erinnert nach 90 Tagen (Datensparsamkeit) |
| Verlust der Daten (Browserdaten gelöscht, Datei verschoben) | Regelmässig sichern; die Seite erinnert bei Anlass (25 Änderungen oder mehrere Tage ohne Sicherung) |
| Veränderte oder veraltete Kopie der Webseite im Umlauf | Nur Dateien aus der offiziellen Ablage verwenden; Prüfsummen vergleichen (siehe unten); Version unten auf der Seite beachten |

## Echtheit der Dateien prüfen

Der Build erzeugt `dist/SHA256SUMS` mit den SHA-256-Prüfsummen aller ausgelieferten Dateien. Wer die Dateien erhält, kann prüfen, ob sie unverändert sind:

```bash
# macOS / Linux, im Ordner mit den Dateien
sha256sum -c SHA256SUMS

# Windows (PowerShell), Prüfsumme anzeigen und mit SHA256SUMS vergleichen
Get-FileHash .\IPA-Leitfaden_Pruefungsexpertinnen.html -Algorithm SHA256
```

Die Prüfsummen sind nur aussagekräftig, wenn `SHA256SUMS` aus einer vertrauenswürdigen Quelle stammt, z. B. aus der offiziellen Ablage und nicht als Anhang derselben Mail.

## Verweise

- Schrift: Atkinson Hyperlegible, SIL Open Font License 1.1, siehe `assets/OFL-Atkinson-Hyperlegible.txt`
- Barrierefreiheit: Sprunglink «Direkt zum Inhalt», sichtbarer Tastaturfokus, Klickflächen ≥ 44 px bei der Terminplanung, reduzierte Bewegung wird respektiert (`prefers-reduced-motion`)
