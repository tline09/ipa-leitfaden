# Änderungsprotokoll

Alle wesentlichen Änderungen am IPA-Leitfaden. Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionierung nach dem Schema «Hauptversion.Nebenversion».

Die erste Zeile mit Version und Datum wird von `src/build_html.py` gelesen und erscheint auf der Webseite und im PDF. Jeder Punkt der Liste erscheint im aufklappbaren Versionsblock der Webseite.

## [Unveröffentlicht]

## [2.1] – 2026-12-30

### Neu
- Online auf GitHub Pages: https://tline09.github.io/ipa-leitfaden/
- Abgleich zwischen Geräten (freiwillig): eigener GitHub-Schlüssel, Daten im privaten Repo `ipa-leitfaden-daten`; pro IPA gewinnt die neuere Änderung; Statuspunkt in der IPA-Leiste (grün, gelb, rot)
- Mit verbundenem Abgleich keine Erinnerung «Sicherung fällig» mehr: das Repo ist die Sicherung
- Gehostet als claude.ai-Artifact: «Sicherung speichern» und «Kalenderdatei» laufen über das Speichern der Plattform

## [2.0] – 2026-12-14

### Geändert
- Kurzfassung für HEX und NEX: 8 Schritte mit je 3–6 Punkten, «So läuft eine IPA» und vier kurze Nachschlageteile. Lange Abschnitte, Beispiele, Grafiken und Fachgrundlagen sind weg (alte Fassung: content/archiv)
- Nur noch Informatik Plattformentwicklung und EDB zur Wahl; Applikationsentwicklung und Mediamatik ausgeblendet, lassen sich später wieder einschalten
- Rolle nur noch HEX oder NEX; Textvorlagen und Rückmeldung zur Validierung ausgeschaltet
- Informatik nach den Vorgaben QV 2027 (PEX-Richtlinien V2, Checkliste V1.4, Kriterienkatalog V1.4, Ausführungsbestimmungen 17.3.2026, KI-Richtlinien V1.2): Zweitbesuch 5.–8. IPA-Tag, Präsentation 7–14 Arbeitstage nach der Abgabe, Präsentation 10–15 Min., 6 Themenkomplexe, KI-Nutzungsprotokoll, Beobachtungsprotokoll
- EDB: Abrechnung wieder nach PEX-Richtlinien V2 Bern (CHF 45 pro Stunde, Richtzeiten, Fristen 31. März und 15. Juli); die PK21-Pauschalen (Kanton Zürich) sind ausgeschaltet
- Checklisten haben neue Nummern; Häkchen aus Version 1.5 werden nicht übernommen
- Ein Beruf, eine Ansicht: Jeder Schritt enthält die Angaben für Informatik und für EDB; die Seite zeigt nur die des gewählten Berufs. Der Abschnitt «Was bei EDB anders ist», die Hinweise «gilt für Informatik» und der Schalter «Alle Berufe anzeigen» fallen weg; bei EDB heisst Schritt 4 «Zwischenbesuch»

### Behoben
- Sprung aus der IPA-Leiste: Fehler im Skript, wenn die Rückmeldung ausgeschaltet ist

## [1.5] – 2026-10-08

### Neu
- Beruf pro IPA gross in der Karte «Meine IPA»; neue IPAs fragen aktiv danach. Zur Wahl, mit den offiziellen Bezeichnungen: Informatiker:in EFZ (Fachrichtung Plattformentwicklung oder Applikationsentwicklung), Mediamatiker:in EFZ, Entwickler:in digitales Business EFZ. Berufsspezifische Abschnitte sind gekennzeichnet; für Mediamatik und EDB folgen die Inhalte
- Neuer Abschnitt «Fachliche Grundlage Applikationsentwicklung» (Handlungskompetenzbereiche g und h aus dem Bildungsplan) mit Prüfpunkten für die Validierung
- Mindmap: «HKB a–c plus Fachrichtung» statt nur d–f
- Entwickler:in digitales Business EFZ: vier neue Abschnitte (Eckdaten und Ablauf, Bewertung und Kriterien, Fachliche Grundlage mit HKB a–e, Dokumente und Widersprüche) aus IPA-Handbuch EDB Bern 2026/27, Checkliste Validierung EDB, QV-Ablauf EDB und Bildungsverordnung
- Schlank: Die Seite zeigt nur Abschnitte für den Beruf der aktiven IPA (Inhalt, Navigation, Suche, Druck); «Alle Berufe anzeigen» unten in der Navigation zeigt bei Bedarf alles
- EDB aktualisiert nach Infoanlass (15.10.2026), Prüfungsbedingungen EDB (8.12.2026) und Entschädigungsansätze PK21 (9.12.2026): Erstbesuch online Tag 1–3 durch die Kandidat:in organisiert, Bewertung der vF innert 7 Tagen, Detaileingabe spätestens 4 Wochen vor Start, Reaktion in der Validierung innert 48 Stunden, neue Regeln zu Journal, KI und Uneinigkeit; Zeiterfassung mit EDB-Pauschalen (HEX 11 Std., NEX 4 Std., VEX ½ Std. je Beurteilung), Spesen ohne Halbtax und ohne Auto, Abrechnung monatlich
- Mediamatiker:in EFZ: vier neue Abschnitte (Eckdaten und Ablauf, Bewertung und Kriterien, Fachliche Grundlage mit HKB A–F, Dokumente und Widersprüche) aus IPA-Handbuch Mediamatik 2027, Kriterienkatalog V4.0, Bewertungsformular, Checklisten für Expert:innen und Validierung, Mustereingaben und Bildungsverordnung 2019; Mediamatik-IPAs rechnen mit eigenen Fristen (Erstbesuch Tag 1–3, kein fester Zweitbesuch, vF 7 Tage, Präsentation 1–3 Wochen nach Abgabe und spätestens 10. Juni), eigenem Timer, Richtzeiten aus den PEX-Richtlinien und Textvorlagen in der Du-Form
- Korrigiert: Einzelne Punkte in den Schritten galten fälschlich für alle Berufe (Zweitbesuch Tag 5–7, 6 Themenkomplexe, Reihenfolge der Fragen mit vF, unbeantwortete Fragen); sie gelten jetzt nur für Informatik bzw. Informatik und EDB
- EDB-IPAs rechnen mit eigenen Fristen (Erstbesuch Tag 1–3, Zwischenbesuch Tag 6–9, vF 7 Arbeitstage, Präsentation 1–2 Wochen), eigenem Timer (ohne Demo, Fachgespräch mit 4 Themenkomplexen) und eigenen Textvorlagen; Informatik-Punkte in allgemeinen Schritten zählen bei EDB nicht
- Übersicht, Banner, Druck und Timer zeigen den Beruf der IPA

### Geändert
- Mindmap neu: 8 Schritte, 3 begleitende Themen; alle Grafiken folgen auf der Webseite dem Dunkelmodus
- Lektorat der Oberflächentexte; Version auch im Browser-Tab
- Barrierefreiheit nach WCAG 2.1 AA automatisch geprüft (axe-core); Kontraste, Beschriftungen und Tastaturzugang zu breiten Tabellen korrigiert
- Code aufgeteilt in Gerüst, Gestaltung und Logik (keine sichtbare Änderung)
- Code vollständig dokumentiert: Dateiköpfe mit Architektur, Datenmodell und Inhalt; JSDoc für alle 126 Funktionen in app.js; Docstrings für alle Python-Funktionen; Kommentare in der Vorlage; tote CSS-Regeln entfernt; Konventionen in CONTRIBUTING.md; Test meldet fehlende Dokumentation

### Behoben
- Feld für Reisebetrag erscheint nur noch, wenn eine Reise gewählt ist
- Kalenderdatei: Beschreibung in Outlook in normaler Schrift; Feiertags-Hinweis nur bei berechneten Terminen
- Kalender: Anleitung zum Import unter dem Knopf; Knopf verschwindet wieder, wenn die Daten gelöscht werden
- Vereinfacht: aktive IPA nur noch in der IPA-Leiste (mit Fortschritt), Beruf und Rolle zusammen in der Karte «Meine IPA», Seitenleiste nur noch «IPA verwalten», Timer und Navigation; Hinweise auf vier einheitliche Arten reduziert
- Navigation beginnt mit der Gruppe «Meine IPA» (Übersicht ab zwei IPAs, Termine, Zeiterfassung, Präsentations-Timer) im Stil der übrigen Einträge
- Schnellknöpfe «Termine» und «Zeit erfassen» in der IPA-Leiste; Sprungziele landen unterhalb der Leiste statt darunter
- Titel «IPA ICT-Berufe, Kanton Bern»; Word und PDF heissen neu …_IPA_ICT-Berufe_Bern
- Aktive IPA gut sichtbar: Leiste oben, die beim Scrollen stehen bleibt (Kürzel, Beruf, Rolle, Fortschritt, IPA wechseln); eigene Farbe pro IPA in Leiste, Seitenleiste, Übersicht und Karte
- Zurücksetzen und Löschen liegen hinter «Weitere Aktionen»; Löschen einer IPA lässt sich 15 Sekunden lang rückgängig machen; beim Löschen werden auch die Termine entfernt

## [1.4] – 2026-10-06

### Neu
- Rollenwahl VEX, HEX, NEX: nur eigene Checklistenpunkte und Termine, eigene Spalte in der Rollenmatrix hervorgehoben
- Zeitfenster pro Schritt mit Status «erledigt», «jetzt dran», «überfällig»
- Übersicht aller IPAs mit Rolle, nächstem Termin und offenen Punkten
- Zeiterfassung pro IPA mit Richtzeiten, Spesen und fertigem Text für PkOrg
- Präsentations-Timer mit Phasen, Restzeit bis 60 Minuten und Ergebnis zum Kopieren
- Rückmeldung für den Validierungsdialog aus offenen Punkten
- «Stand dieser IPA drucken»: nur Termine, Zeit und Checklisten der eigenen Rolle, wahlweise nur offene Punkte
- Häkchen einer IPA zurücksetzen, mit Warnung und «Rückgängig»
- Knopf «↑ Start» und Titel als Home-Link zurück zum Anfang
- Zeitstrahl zeigt zusätzlich, wann VEX, HEX und NEX arbeiten
- Suche mit Ctrl+K (bzw. ⌘K) über den ganzen Leitfaden, auch in zugeklappten Teilen
- Abkürzungen erklären sich beim Darüberfahren oder Antippen
- IPA abschliessen und wieder öffnen; Erinnerung, lokale Daten nach 90 Tagen zu löschen
- Kurze Einführung beim ersten Öffnen (IPA, Beruf, Rolle, Termine, Drucken und Sichern, Abschliessen), jederzeit wieder aufrufbar
- Darstellung Hell oder Dunkel per Knopf oben rechts, standardmässig nach Gerät (Kontraste nach WCAG AA geprüft)

- Textvorlagen zum Kopieren: Vorstellung beim Betrieb (Schritt 2), Erinnerung an die Abgabe (Schritt 4), Ablauf des Präsentationstermins (Schritt 6)

### Geändert
- Gliederung mit rotem Faden: oben die Karte «Meine IPA» mit Reitern (Übersicht, Termine, Zeiterfassung), darunter der Leitfaden; Abrechnung wird «Schritt 7: Abrechnung und Abschluss»; «Grundlagen» heisst «Eckdaten und Rollen»; Zwischenfälle unter «Nachschlagen»; Verweise auf die Beispiele in Schritt 5 und 6
- Freundlichere Gestaltung im App-Stil: warmes Papierweiss, Knöpfe mit Symbolen, Kacheln (Kontraste nach WCAG AA geprüft)
- Einheitliche Lesespalte, auf grossen Bildschirmen nahe an der Navigation; breite Tabellen ragen darüber hinaus; auf sehr breiten Bildschirmen ist die ganze App zentriert
- Aufgeräumte Seitenleiste, Nachschlageteile zugeklappt, Menüknopf auf dem Handy
- «Erledigte ausblenden» als Schalter bei jedem Schritt statt in der Seitenleiste
- Sicherung zuoberst mit grünem Knopf; Dateiname und Status mit Uhrzeit; Warnung erst bei echtem Anlass
- Hinweis «inoffizieller Entwurf, noch nicht mit der Chefexpertin abgestimmt», gelb hervorgehoben

### Behoben
- Auswahlknöpfe funktionieren auch in älteren Browsern (z. B. Firefox ESR 115)
- Timer: Zurück-Knopf immer sichtbar, Uhr ohne durchgestrichene Nullen
- Word-Datei bereinigt (versehentlich enthaltene Hilfsdatei entfernt, Formatvorlagen korrigiert)
- Dunkelmodus: gewählte Wochentage und Rollen sind wieder sichtbar gefüllt

## [1.3] – 2026-10-05
- Sprache überarbeitet (Grammatik, Gross- und Kleinschreibung)
- Abschnitte einzeln drucken, leer oder mit Häkchen
- Termine als Kalenderdatei (.ics)
- Feste Nummern für Checklistenpunkte, alte Häkchen werden übernommen
- Erinnerung ans Sichern
- Sicherheitsrichtlinie: Die Seite lädt und sendet nichts
- Sprunglink «Direkt zum Inhalt»
- Sicherungsdateien werden beim Laden geprüft
- Prüfsummen für die Weitergabe

## [1.2] – 2026-10-05
- Terminrechner mit Anzeige «Heute dran»
- Sicherung als Datei speichern und laden
- Schrift eingebettet statt von Google Fonts geladen

## [1.1] – 2026-10-05
- Webseite mit abhakbaren Checklisten, mehreren IPAs und Druckansicht

## [1.0] – 2026-10-05
- Leitfaden als Dokument (Word, PDF)
