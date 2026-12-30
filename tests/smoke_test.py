#!/usr/bin/env python3
"""
smoke_test.py – prüft die fertige Webseite automatisch in Chromium.

Aufruf (im Projektordner, nach build_html.py):
  python3 tests/smoke_test.py

Endet mit Exit-Code 0, wenn alle Prüfungen bestehen, sonst 1.
Abhängigkeiten: playwright + Chromium (siehe README).
"""
from __future__ import annotations

import base64, json
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "dist" / "IPA-Leitfaden_Pruefungsexpertinnen.html"
URL = HTML.as_uri() + "?ohne-einfuehrung"   # Einführung in Tests unterdrücken (wird separat geprüft)
TODAY = "2026-10-05T10:00:00"          # feste Uhrzeit für reproduzierbare Termine

results: list[tuple[bool, str]] = []


def check(ok: bool, text: str) -> None:
    """Hält ein Prüfergebnis fest und gibt es als OK oder FEHLER aus."""
    results.append((bool(ok), text))


def main() -> int:
    """Führt alle Prüfungen in einem Chromium aus; Rückgabewert 1, wenn eine fehlschlägt."""
    from playwright.sync_api import sync_playwright

    src = HTML.read_text(encoding="utf-8")
    ids = json.loads((ROOT / "assets" / "checklist-ids.json").read_text(encoding="utf-8"))
    active = [k for k, v in ids.items() if not v.get("entfernt")]
    page_ids = re.findall(r'data-id="(c\d+)"', src)

    check(len(page_ids) == len(set(page_ids)), "Jede Checklisten-Nummer kommt nur einmal vor")
    check(sorted(page_ids) == sorted(active), "Nummern auf der Seite = aktive Nummern in checklist-ids.json")
    check("Content-Security-Policy" in src, "Sicherheitsrichtlinie vorhanden")

    # Dokumentation des Codes: jede Funktion beschrieben, Dateiköpfe vorhanden, keine Platzhalter übrig
    import ast
    js_lines = (ROOT / "src" / "app.js").read_text(encoding="utf-8").split("\n")
    undocumented = []
    for i, line in enumerate(js_lines):
        m = re.match(r"\s*function (\w+)\(", line)
        if m:
            j = i - 1
            while j >= 0 and not js_lines[j].strip():
                j -= 1
            if j < 0 or not js_lines[j].strip().endswith("*/"):
                undocumented.append(m.group(1))
    check(not undocumented, "Dokumentation: jede Funktion in app.js hat JSDoc" + (f" (fehlt: {', '.join(undocumented)})" if undocumented else ""))
    py_missing = []
    for f in ["src/build_html.py", "src/print_pdf.py", "src/make_figures.py", "src/docx_postprocess.py", "tests/smoke_test.py"]:
        tree = ast.parse((ROOT / f).read_text(encoding="utf-8"))
        if not ast.get_docstring(tree):
            py_missing.append(f + " (Datei)")
        py_missing += [f"{f}:{n.name}" for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and not ast.get_docstring(n)]
    check(not py_missing, "Dokumentation: Python-Dateien und -Funktionen mit Docstring" + (f" (fehlt: {', '.join(py_missing)})" if py_missing else ""))
    heads = {"src/app.js": "/**", "src/styles.css": "/**", "src/template.html": "<!--"}
    check(all((ROOT / f).read_text(encoding="utf-8").lstrip().startswith(h) for f, h in heads.items()), "Dokumentation: Dateiköpfe in app.js, styles.css, template.html")
    check("{{" not in re.sub(r"<script>.*?</script>", "", src, flags=re.S) and not re.search(r"\{\{[A-Z]+\}\}", src), "Build: keine Platzhalter in der fertigen Seite übrig")
    check("<figure" not in src and "Kurzfassung für HEX und NEX" in src, "Kurzfassung: keine Grafiken, Untertitel nennt HEX und NEX")
    import zipfile
    with zipfile.ZipFile(ROOT / "content" / "Leitfaden.docx") as z:
        foreign = [n for n in z.namelist() if not (n == "[Content_Types].xml" or n.startswith(("word/", "docProps/", "_rels/")))]
    check(not foreign, "Word-Datei enthält keine fremden Dateien" + (f" ({', '.join(foreign)})" if foreign else ""))
    check(not re.search(r'(src|href)=["\']https?://', src), "Keine externen Quellen eingebunden")

    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
        browser = p.chromium.launch()
        raw_new_page = browser.new_page
        ctx = browser.new_context(viewport={"width": 1400, "height": 900}, accept_downloads=True)
        page = ctx.new_page()
        errors, external = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("request", lambda r: external.append(r.url) if not r.url.startswith(("file:", "data:", "blob:")) else None)
        page.clock.set_fixed_time(TODAY)
        page.goto(URL)
        page.wait_for_timeout(500)

        check(page.evaluate("document.fonts.check('16px \"Atkinson Hyperlegible\"')"), "Eingebettete Schrift geladen")

        # Farbkontraste nach WCAG AA (mind. 4.5:1) für die Farbvariablen
        v = page.evaluate("(()=>{const s=getComputedStyle(document.documentElement);return Object.fromEntries(['--ink','--muted','--soft','--paper','--wash','--accent','--accent-2','--accent-wash','--side-bg','--warn','--warn-wash','--done','--note-bg','--note-ink'].map(k=>[k,s.getPropertyValue(k).trim()]))})()")
        def lum(h):
            """Relative Leuchtdichte einer Farbe nach WCAG."""
            h = h.lstrip("#"); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
            c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
        def ratio(a, b):
            """Kontrastverhältnis zweier Farben nach WCAG."""
            la, lb = sorted([lum(a), lum(b)], reverse=True); return (la + 0.05) / (lb + 0.05)
        pairs = [("--ink", "--wash"), ("--muted", "--paper"), ("--soft", "--paper"), ("--soft", "--wash"), ("--soft", "--side-bg"),
                 ("--accent", "--paper"), ("--accent", "--accent-wash"), ("--paper", "--accent"), ("--paper", "--accent-2"),
                 ("--warn", "--warn-wash"), ("--done", "--paper"), ("--ink", "--note-bg"), ("--note-ink", "--note-bg")]
        low = [f"{a} auf {b}: {ratio(v[a], v[b]):.2f}" for a, b in pairs if ratio(v[a], v[b]) < 4.5]
        check(not low, "Farbkontraste mind. 4.5:1" + (f" ({'; '.join(low)})" if low else ""))

        # Häkchen setzen und nach dem Neuladen wiederfinden
        box = page.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").first
        box.check()
        page.wait_for_timeout(600)   # Browser schreibt localStorage leicht verzögert
        page.reload(); page.wait_for_timeout(300)
        check(page.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").first.is_checked(), "Häkchen bleiben nach dem Neuladen erhalten")

        # Terminrechner mit bekannten Werten
        page.fill("#pStart", "2026-10-01"); page.dispatch_event("#pStart", "change")
        page.fill("#pEnd", "2026-10-14"); page.dispatch_event("#pEnd", "change")
        dates = page.inner_text("#dates")
        check("Fr., 2.10.2026" in dates, "Erstbesuch = 2. IPA-Tag (Fr. 2.10.2026)")
        check("Mi., 7.10.2026 bis Mo., 12.10.2026" in dates, "Zweitbesuch = 5.–8. IPA-Tag")
        check("Mi., 21.10.2026" in dates, "Bewertung vF = 5 Arbeitstage nach Abgabe")
        check("Fr., 23.10.2026 und Di., 3.11.2026" in dates, "Präsentationsfenster 7–14 Arbeitstage")
        check("31.3.2027" in dates, "Abrechnungsfrist 31.3.")
        check("Durchführung läuft" in page.inner_text("#today"), "Banner «Heute dran» korrekt")

        # Rollen: Punkte anderer Rollen ausblenden, Fortschritt nur über eigene Punkte
        roles = json.loads((ROOT / "assets" / "checklist-roles.json").read_text(encoding="utf-8"))
        # Welche Punkte gelten für Rolle und Beruf? (Abschnitte und einzelne Punkte können berufsspezifisch sein)
        INF = ["inf-pe", "inf-ae"]
        # Beruf je Punkt aus der fertigen Seite («Informatik:»/«EDB:» im Word -> data-beruf)
        ITEM_BERUF = {cid: b.split() for b, cid in re.findall(r'data-beruf="([^"]+)"><label><input type="checkbox" data-id="(c\d+)"', src)}
        def applies(k, role, beruf="inf-pe"):
            """Gilt ein Checklistenpunkt für Rolle und Beruf? Ohne Wahl gilt Informatik PE. (Spiegel der Logik in app.js)"""
            bl = ITEM_BERUF.get(k)
            return role in roles.get(k, ["HEX", "NEX"]) and (bl is None or beruf in bl)
        def expected(role):
            """Erwartete Anzahl Punkte für eine Rolle beim Standardberuf (Informatik PE)."""
            return sum(1 for k in active if applies(k, role))
        check(page.locator('#roles input[value="VEX"]').count() == 0, "Rollen: nur HEX und NEX zur Wahl")
        for role in ("NEX", "HEX"):
            for r in ("HEX", "NEX"):
                if page.locator(f'#roles input[value="{r}"]').is_checked() != (r == role):
                    page.locator(f'#roles label:has(input[value="{r}"])').click()
            total = int(page.inner_text("#overallText").split(" von ")[1])
            check(total == expected(role), f"Rolle {role}: {expected(role)} eigene Punkte gezählt")
        page.locator('#roles label:has(input[value="NEX"])').click()      # HEX -> HEX+NEX
        page.locator('#roles label:has(input[value="HEX"])').click()      # -> nur NEX
        check(page.inner_text('[data-prog="schritt-4-zweitbesuch"]') == "–", "NEX: Zweitbesuch ohne Aufgaben")
        page.locator('#roles label:has(input[value="NEX"])').click()      # wieder alle

        # Sicherung: Warnung nicht schon nach wenigen Änderungen
        check("fällig" not in page.inner_text("#settingsSummary") and not page.locator("#backupBadge").is_visible(),
              "Keine Sicherungswarnung nach wenigen Änderungen")
        # Gliederung: Karte «Meine IPA», Schritt 7, Nachschlagen, Beispielverweise
        check(page.locator("#cockpit [role=tab]:visible").count() == 2 and page.locator("#termine").is_visible() and not page.locator("#zeit").is_visible(),
              "Karte «Meine IPA»: Reiter Termine und Zeiterfassung, einer sichtbar")
        page.click("#tab-zeit"); check(page.locator("#zeit").is_visible() and not page.locator("#termine").is_visible(), "Reiter wechselt zur Zeiterfassung"); page.click("#tab-termine")
        nav = page.evaluate("[...document.querySelectorAll('.nav-group')].map(g=>g.textContent)")
        check("Nachschlagen" in nav and page.locator('[data-nav="schritt-7-abrechnung-und-abschluss"] .nav-no').inner_text() == "7"
              and page.locator('[data-nav="zwischenfaelle"]').count() == 1, "Navigation: Schritt 7 im Ablauf, Zwischenfälle unter Nachschlagen")
        check(page.locator(".see-also").count() == 0 and page.locator("details.tpl").count() == 0 and page.locator("#fbBox").count() == 0,
              "Kurzfassung: keine Textvorlagen, keine Rückmeldung, keine Beispielverweise")

        # Anleitung zum Kalenderimport
        check(page.locator("#icsHelp summary").is_visible(), "Kalender: Anleitung zum Import sichtbar, sobald Termine da sind")
        page.click("#icsHelp summary")
        check("aktualisiert der Kalender bereits importierte Termine nicht" in page.inner_text("#icsHelp") and "Aus Datei hochladen" in page.inner_text("#icsHelp"),
              "Kalender: Anleitung nennt Import und Hinweis zum Neu-Importieren")
        page.click("#icsHelp summary")
        hp = browser.new_page(viewport={"width": 1280, "height": 800}); hp.goto(URL); hp.wait_for_timeout(150)
        check(not hp.locator("#icsBtn").is_visible() and not hp.locator("#icsHelp").is_visible(), "Kalender: ohne Daten weder Knopf noch Anleitung")
        hp.fill("#pStart", "2026-10-01"); hp.dispatch_event("#pStart", "change"); hp.fill("#pEnd", "2026-10-14"); hp.dispatch_event("#pEnd", "change")
        hp.fill("#pEnd", ""); hp.dispatch_event("#pEnd", "change"); hp.wait_for_timeout(100)
        check(not hp.locator("#icsBtn").is_visible() and not hp.locator("#icsHelp").is_visible(), "Kalender: Daten gelöscht, Knopf und Anleitung wieder weg")

        # Zeitfenster pro Schritt: Regel, Daten, Status (heute = Mo. 5.10.2026, IPA 1.10.–14.10.)
        check("1. oder 2. IPA-Tag" in page.inner_text("#when-schritt-3-erstbesuch"), "Zeitfenster: Regel wird angezeigt")
        check("Do., 1.10.2026 bis Fr., 2.10.2026" in page.inner_text("#when-schritt-3-erstbesuch")
              and page.inner_text("#when-schritt-3-erstbesuch .chip") == "überfällig", "Zeitfenster: Erstbesuch mit Daten, offen = überfällig")
        check("late" in page.get_attribute('[data-nav="schritt-3-erstbesuch"]', "class"), "Zeitfenster: überfälliger Schritt in der Navigation markiert")
        check(page.inner_text("#when-schritt-4-zweitbesuch .chip") == "ab Mi., 7.10.2026", "Zeitfenster: Zweitbesuch noch nicht dran")
        for b in page.locator("#schritt-3-erstbesuch .checklist li:not(.role-hidden) input").all(): b.check()
        check(page.inner_text("#when-schritt-3-erstbesuch .chip") == "erledigt"
              and "late" not in page.get_attribute('[data-nav="schritt-3-erstbesuch"]', "class"), "Zeitfenster: alles abgehakt = erledigt")

        # Kalenderdatei
        with page.expect_download() as dl:
            page.click("#icsBtn")
        ics_path = Path(tmp) / "t.ics"
        dl.value.save_as(ics_path)
        raw = ics_path.read_bytes()
        lines = raw.split(b"\r\n")
        check(raw.count(b"BEGIN:VEVENT") == 6, "Kalenderdatei enthält 6 Termine")
        check(max(len(l) for l in lines) <= 75, "Kalenderzeilen höchstens 75 Byte (RFC 5545)")
        unfolded = raw.replace(b"\r\n ", b"").decode("utf-8")
        alt = [l for l in unfolded.split("\r\n") if l.startswith("X-ALT-DESC")]
        check(len(alt) == 6 and "Segoe UI" in alt[0] and all("\\" not in l and "&#44&#59;" not in l for l in alt)
              and "&#44; " in "".join(alt), "Kalenderdatei: Beschreibung formatiert, ohne Maskierungszeichen")
        abg = unfolded.split("SUMMARY:")[3].split("END:VEVENT")[0]
        check("Abgabe" in abg and "Feiertage" not in abg and "Feiertage" in unfolded.split("SUMMARY:")[1], "Kalenderdatei: Feiertags-Hinweis nur bei berechneten Terminen")

        # Sicherung: speichern, Zustand ändern, laden
        page.click("#settingsSummary")
        with page.expect_download() as dl2:
            page.click("#exportBtn")
        backup = Path(tmp) / "b.json"
        dl2.value.save_as(backup)
        check(re.fullmatch(r"ipa-leitfaden-sicherung-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.json", dl2.value.suggested_filename) is not None,
              f"Sicherungsdatei mit Datum und Uhrzeit ({dl2.value.suggested_filename})")
        check(re.search(r"Letzte Sicherung: heute um \d{2}:\d{2} Uhr", page.inner_text("#backupState")) is not None, "Sicherungsstatus mit Uhrzeit")
        page.evaluate("localStorage.clear()"); page.reload(); page.wait_for_timeout(300)
        page.click("#settingsSummary")
        page.on("dialog", lambda d: d.accept())
        page.set_input_files("#importFile", str(backup)); page.wait_for_timeout(400)
        check(page.input_value("#pStart") == "2026-10-01", "Sicherung wiederhergestellt")
        bad = Path(tmp) / "bad.json"; bad.write_text('{"x":1}')
        page.set_input_files("#importFile", str(bad)); page.wait_for_timeout(300)
        check("keine gültige Sicherung" in page.inner_text("#importMsg"), "Ungültige Sicherung wird abgelehnt")
        evil = Path(tmp) / "evil.json"
        evil.write_text(json.dumps({"app": "ipa-leitfaden", "version": 1, "saved": "2026-10-05T10:00:00Z",
            "state": {"profiles": [{"id": "p1", "name": "<img src=x onerror=alert(1)>"}], "active": "p1",
                      "checks": {"p1": {}}, "meta": {"p1": {"start": "kaputt", "end": "2026-13-99x", "days": ["x", 9]}}}}))
        page.set_input_files("#importFile", str(evil)); page.wait_for_timeout(400)
        check(page.input_value("#pStart") == "" and page.locator("#profile option").first.inner_text().startswith("<img"),
              "Manipulierte Sicherung: ungültige Daten verworfen, Kürzel nur als Text")

        # Abschnitt drucken
        page.evaluate("window.print=()=>{}")
        page.click('#schritt-3-erstbesuch [data-print][data-mode="blank"]')
        area = page.inner_text("#printArea")
        check("Schritt 3" in area and "leere Vorlage" in area and "Notizen" in area, "Abschnittsdruck vorbereitet")
        page.evaluate("window.dispatchEvent(new Event('afterprint'))")
        check(page.evaluate("document.getElementById('printArea').innerHTML") == "", "Druckbereich danach aufgeräumt")

        # «Erledigte ausblenden»: Schalter bei jedem Schritt, seitenweit, gespeichert
        hd = browser.new_page(viewport={"width": 1440, "height": 900}); hd.goto(URL); hd.wait_for_timeout(200)
        check(hd.locator("#onlyOpen").count() == 0, "Erledigte ausblenden: nicht mehr in der Seitenleiste")
        boxes0 = hd.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input"); n0 = boxes0.count()
        for i in range(n0): boxes0.nth(i).check()
        boxes3 = hd.locator("#schritt-3-erstbesuch .checklist li:not(.role-hidden) input"); boxes3.nth(0).check()
        hd.locator("#schritt-0-vorbereitung .switch").click(); hd.wait_for_timeout(100)
        check(hd.locator("#schritt-3-erstbesuch .hide-done").is_checked() and not boxes3.nth(0).is_visible() and boxes3.nth(1).is_visible(),
              "Erledigte ausblenden: ein Schalter gilt für alle Schritte")
        check("Alles erledigt" in hd.evaluate("getComputedStyle(document.querySelector('#schritt-0-vorbereitung .checklist'),'::before').content"),
              "Erledigte ausblenden: fertiger Abschnitt zeigt «Alles erledigt»")
        hd.wait_for_timeout(600); hd.reload(); hd.wait_for_timeout(200)
        check(hd.locator("#schritt-3-erstbesuch .hide-done").is_checked(), "Erledigte ausblenden: Einstellung bleibt gespeichert")

        # Nachschlageteile starten zugeklappt und öffnen sich über die Navigation
        fresh = browser.new_page(viewport={"width": 1440, "height": 900})
        fresh.goto(URL); fresh.wait_for_timeout(300)
        check(fresh.locator("section.collapsible.is-collapsed").count() == 4, "4 Nachschlageteile starten zugeklappt")
        fresh.click('a[data-nav="abkuerzungen"]'); fresh.wait_for_timeout(200)
        check(not fresh.locator("#abkuerzungen").evaluate("e=>e.classList.contains('is-collapsed')"),
              "Klick in der Navigation klappt den Abschnitt auf")
        # Einheitliche Lesespalte, breite Tabelle darf hinausragen
        widths = fresh.evaluate("[...document.querySelectorAll('main > section.sec')].filter(e=>!e.hidden&&e.offsetParent!==null).map(e=>Math.round(e.getBoundingClientRect().width))")
        check(len(set(widths)) == 1 and widths[0] <= 880, f"Einheitliche Lesespalte ({widths[0]} px)")
        # Abstand zur Navigation: bis 1440 px zentriert, auf grossen Bildschirmen begrenzt
        gap = lambda pg: pg.evaluate("document.querySelector('#cockpit').getBoundingClientRect().left-document.querySelector('.side').getBoundingClientRect().right")
        check(abs(gap(fresh) - (1440 - 300 - 880) / 2) <= 2, "1440 px: Lesespalte zentriert")
        big = browser.new_page(viewport={"width": 2560, "height": 1200}); big.goto(URL); big.wait_for_timeout(200)
        check(gap(big) <= 180, f"2560 px: Inhalt bleibt nahe an der Navigation ({round(gap(big))} px)")
        lay = big.evaluate("(()=>{const r=document.querySelector('.layout').getBoundingClientRect();return [Math.round(r.left),Math.round(innerWidth-r.right),Math.round(r.width)]})()")
        check(abs(lay[0] - lay[1]) <= 2 and lay[2] <= 1640, f"2560 px: App-Block zentriert, höchstens 1640 px breit ({lay})")

        # Übersicht aller IPAs: erst ab zwei IPAs sichtbar, «Öffnen» wechselt
        check(not fresh.locator("#uebersicht").is_visible(), "Übersicht bei einer IPA ausgeblendet")
        fresh.on("dialog", lambda d: d.accept("IPA-B"))
        fresh.click("#addProfile"); fresh.wait_for_timeout(200)
        check(fresh.locator("#ovBody tr").count() == 2, "Übersicht zeigt beide IPAs")
        check(fresh.locator("#tab-uebersicht").is_visible(), "Reiter «Übersicht» erscheint ab zwei IPAs")
        fresh.click("#tab-uebersicht"); fresh.locator("#ovBody .ov-open").first.click(); fresh.wait_for_timeout(200)
        check(fresh.eval_on_selector("#profile", "e=>e.selectedOptions[0].textContent") != "IPA-B", "«Öffnen» wechselt die aktive IPA")

        # Stand dieser IPA drucken: nur Ausgefülltes, Auswahl offene/erledigte Punkte
        sp = browser.new_page(viewport={"width": 1440, "height": 900}); sp.clock.set_fixed_time("2026-10-05T10:00:00")
        sp.goto(URL); sp.wait_for_timeout(200); sp.evaluate("window.print=()=>{}")
        sp.click('#roles label:has(input[value="NEX"])')
        for i in range(2): sp.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").nth(i).check()
        sp.click("#settingsSummary"); sp.click("#printIpaBtn")
        check(sp.locator("#pdlg").is_visible() and "NEX" in sp.inner_text("#pdInfo"), "Druckauswahl öffnet sich und nennt die Rolle")
        sp.uncheck("#pdZ"); sp.check('#pdModeF input[value="open"]'); sp.click("#pdGo"); sp.wait_for_timeout(100)
        nex_items = sum(1 for k in active if applies(k, "NEX"))
        area = sp.inner_text("#printArea")
        check(sp.locator("#printArea .checklist li").count() == nex_items - 2 and "Zeiterfassung" not in area
              and "Termine" in area and "Rolle: NEX" in area, f"Stand-Druck: nur offene Punkte der Rolle ({nex_items - 2}), ohne Zeiterfassung")
        check("Abkürzungen" not in area and "Wer macht was" not in area, "Stand-Druck: ohne Grundlagen und Nachschlageteile")
        sp.evaluate("window.dispatchEvent(new Event('afterprint'))")

        # Alle Häkchen zurücksetzen: Warnung, Abbrechen, Rückgängig
        rs = browser.new_page(viewport={"width": 1440, "height": 900}); rs.goto(URL); rs.wait_for_timeout(200)
        for i in range(3): rs.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").nth(i).check()
        rs.click("#settingsSummary")
        check(not rs.locator("#resetAll").is_visible() and not rs.locator("#deleteProfile").is_visible() and rs.locator("#addProfile").is_visible(),
              "Zurücksetzen und Löschen liegen hinter «Weitere Aktionen»")
        rs.click("#moreActions summary")
        rs.once("dialog", lambda d: d.dismiss()); rs.click("#resetAll"); rs.wait_for_timeout(100)
        check(not rs.evaluate("document.getElementById('moreActions').open"), "«Weitere Aktionen» klappt nach dem Klick wieder zu")
        rs.click("#moreActions summary")
        check(rs.locator(".checklist input:checked").count() == 3, "Zurücksetzen: Abbrechen lässt Häkchen stehen")
        warn = []
        rs.once("dialog", lambda d: (warn.append(d.message), d.accept())); rs.click("#resetAll"); rs.wait_for_timeout(100)
        check(rs.locator(".checklist input:checked").count() == 0 and "3 Häkchen" in warn[0], "Zurücksetzen: Warnung nennt Anzahl, Häkchen entfernt")
        rs.click("#resetMsg .undo-btn"); rs.wait_for_timeout(100)
        check(rs.locator(".checklist input:checked").count() == 3, "Zurücksetzen: «Rückgängig» stellt Häkchen wieder her")

        # Aktive IPA gut sichtbar: einzige Auswahl in der Leiste oben, Farbe pro IPA
        ib = browser.new_page(viewport={"width": 1440, "height": 900}); ib.goto(URL); ib.wait_for_timeout(150)
        ib.on("dialog", lambda d: d.accept("IPA-Zwei"))
        check(ib.locator("#ipaBar #profile").is_visible() and ib.locator("select#profile").count() == 1 and ib.locator(".side #profile").count() == 0,
              "Aktive IPA: eine einzige Auswahl, in der IPA-Leiste")
        check(ib.locator("#ipaBar #overallText").is_visible() and ib.locator(".side .overall").count() == 0, "Fortschritt nur in der IPA-Leiste")
        check(ib.locator("#cockpit #roles").is_visible() and ib.locator("#tiles").count() == 0
              and ib.locator('nav .nav-ipa a[data-nav="termine"]').is_visible() and ib.locator('nav .nav-ipa a[data-nav="zeit"]').is_visible()
              and ib.locator('nav .nav-ipa a[data-open-timer]').is_visible(), "Navigation: Gruppe «Meine IPA» mit Termine, Zeiterfassung, Timer; Rolle in der Karte")
        ib.evaluate("window.scrollTo(0, 6000)"); ib.wait_for_timeout(100)
        check(abs(ib.evaluate("document.getElementById('ipaBar').getBoundingClientRect().top")) < 2, "IPA-Leiste bleibt beim Scrollen oben")
        c1 = ib.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ipa-color').trim()")
        ib.click("#addProfile"); ib.wait_for_timeout(100)
        c2 = ib.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ipa-color').trim()")
        check(c1 and c2 and c1 != c2 and "IPA-Zwei" in ib.locator("#profile option:checked").inner_text(), "Jede IPA hat eine eigene Farbe")
        first = ib.locator("#profile option").first.get_attribute("value")
        ib.select_option("#profile", first); ib.wait_for_timeout(100)
        check(ib.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ipa-color').trim()") == c1, "Wechsel über die Leiste wechselt Farbe und IPA")

        # Schnellzugriff aus der IPA-Leiste und Sprungziele unterhalb der Leiste
        qz = browser.new_page(viewport={"width": 1440, "height": 900}); qz.goto(URL); qz.wait_for_timeout(150)
        qz.evaluate("window.scrollTo(0, 9000)"); qz.click('.bar-btn[data-goto-tab="zeit"]'); qz.wait_for_timeout(2000)
        bar_bottom = qz.evaluate("document.getElementById('ipaBar').getBoundingClientRect().bottom")
        check(qz.locator("#zeit").is_visible() and qz.evaluate("document.activeElement.id") == "tH"
              and qz.evaluate("document.getElementById('cockpit').getBoundingClientRect().top") >= bar_bottom - 1,
              "«Zeit erfassen» in der Leiste öffnet die Zeiterfassung, Titel nicht verdeckt")
        qz.click('.bar-btn[data-goto-tab="termine"]'); qz.wait_for_timeout(1200)
        check(qz.locator("#termine").is_visible() and qz.evaluate("document.activeElement.id") == "pStart", "«Termine» in der Leiste öffnet die Termine")
        qz.click('a[data-nav="schritt-4-zweitbesuch"]'); qz.wait_for_timeout(1200)
        bar_bottom = qz.evaluate("document.getElementById('ipaBar').getBoundingClientRect().bottom")
        check(qz.evaluate("document.querySelector('#schritt-4-zweitbesuch h2').getBoundingClientRect().top") >= bar_bottom - 1,
              "Sprung über die Navigation: Überschrift nicht von der Leiste verdeckt")

        # Navigation «Meine IPA»: öffnet den Reiter, markiert ihn, Übersicht ab zwei IPAs
        nv = browser.new_page(viewport={"width": 1440, "height": 900}); nv.goto(URL); nv.wait_for_timeout(150)
        nv.evaluate("window.scrollTo(0, 9000)"); nv.click('nav a[data-nav="zeit"]'); nv.wait_for_timeout(1500)
        check(nv.locator("#zeit").is_visible() and nv.evaluate("document.querySelector('nav a[data-nav=\"zeit\"]').classList.contains('active')"),
              "Navigation «Zeiterfassung» öffnet den Reiter und ist markiert")
        check(not nv.locator('nav a[data-nav="uebersicht"]').is_visible(), "Navigation: «Übersicht aller IPAs» erst ab zwei IPAs")

        # Löschen einer IPA mit Warnung und «Rückgängig»
        dl = browser.new_page(viewport={"width": 1440, "height": 900}); dl.clock.set_fixed_time(TODAY); dl.goto(URL); dl.wait_for_timeout(150)
        dl.on("dialog", lambda d: d.accept("IPA-Weg") if d.type == "prompt" else d.accept())
        dl.click("#addProfile"); dl.wait_for_timeout(100)
        dl.fill("#pStart", "2026-10-01"); dl.dispatch_event("#pStart", "change")
        dl.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").first.check()
        dl.click("#moreActions summary"); dl.click("#deleteProfile"); dl.wait_for_timeout(100)
        st = dl.evaluate("JSON.parse(localStorage.getItem('ipa-leitfaden-v1'))")
        check(dl.locator("#profile option").count() == 1 and "gelöscht" in dl.inner_text("#resetMsg")
              and not any(p["name"] == "IPA-Weg" for p in st["profiles"]) and len(st.get("meta", {})) <= 1, "Löschen entfernt die IPA samt Terminen")
        dl.click("#resetMsg .undo-btn"); dl.wait_for_timeout(150)
        check(dl.locator("#profile option").count() == 2 and dl.input_value("#profile") != "" and "IPA-Weg" in dl.inner_text("#profile")
              and dl.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").first.is_checked() and dl.input_value("#pStart") == "2026-10-01",
              "«Rückgängig» stellt die gelöschte IPA mit Häkchen und Terminen wieder her")

        # Zeiterfassung: Rundung pro Aufgabe, Richtzeit, Spesen, Text für PkOrg
        zt = browser.new_page(viewport={"width": 1440, "height": 900})
        zt.clock.set_fixed_time("2026-10-05T10:00:00"); zt.goto(URL); zt.wait_for_timeout(200)
        zt.click('#roles label:has(input[value="HEX"])'); zt.click("#tab-zeit")
        def entry(task, h, m, note="", travel="", amt=""):
            """Erfasst einen Zeiteintrag über das Formular."""
            zt.select_option("#tTask", task); zt.fill("#tH", str(h)); zt.fill("#tM", str(m)); zt.fill("#tNote", note)
            zt.select_option("#tTravel", travel)
            if travel: zt.fill("#tAmt", str(amt))
            zt.click("#tAdd"); zt.wait_for_timeout(80)
        entry("erst", 0, 50, "Erstbesuch online", "km", 40)
        entry("erst", 0, 20, "Nachbesprechung Telefon")
        entry("val", 1, 10, "Validierungsdialog")
        summ = zt.inner_text("#tSum")
        check("1:15 Std." in summ and "über Richtzeit" in summ, "Zeiterfassung: 50 + 20 Min. = 1:15 Std., über Richtzeit Erstbesuch (1 Std.)")
        check("1:15 Std." in summ and "Validierung" in summ and "im Rahmen" in summ, "Zeiterfassung: Validierung 1:10 → 1:15 Std., im Rahmen")
        check("CHF 112.50" in summ and "CHF 28.00" in summ, "Zeiterfassung: 2:30 Std. à CHF 45 = CHF 112.50, 40 km = CHF 28.00")
        zt.reload(); zt.wait_for_timeout(200)
        check(zt.locator(".t-entries tbody tr").count() == 3, "Zeiterfassung bleibt nach dem Neuladen erhalten")
        copied = zt.evaluate("(()=>{let t='';navigator.clipboard.writeText=x=>{t=x;return Promise.resolve()};document.querySelector('#tSum .btn').click();return t})()")
        check("Erstbesuch: 1:15 Std. – 5.10. Erstbesuch online; 5.10. Nachbesprechung Telefon" in copied and "40 km Auto (CHF 28.00)" in copied,
              "Zeiterfassung: Text für PkOrg mit Kommentaren und Spesen")
        evil2 = Path(tmp) / "evil2.json"
        evil2.write_text(json.dumps({"app": "ipa-leitfaden", "version": 1, "saved": "2026-10-05T10:00:00Z",
            "state": {"profiles": [{"id": "p1", "name": "X"}], "active": "p1", "checks": {"p1": {}},
                      "time": {"p1": [{"task": "erst", "date": "2026-10-01", "min": 99999, "note": "<b>x</b>", "km": -5},
                                      {"task": "hack", "date": "2026-10-01", "min": 30}]}}}))
        zt.on("dialog", lambda d: d.accept()); zt.click("#settingsSummary")
        zt.set_input_files("#importFile", str(evil2)); zt.wait_for_timeout(300)
        check(zt.locator(".t-entries tbody tr").count() == 1 and "24:00" in zt.inner_text(".t-entries")
              and "<b>x</b>" in zt.inner_text(".t-entries"), "Zeiterfassung: manipulierte Sicherung begrenzt und nur als Text")

        # Präsentations-Timer mit gesteuerter Uhr
        tp = browser.new_page(viewport={"width": 1280, "height": 900})
        tp.clock.install(time=1_790_000_000_000)
        tp.goto(URL); tp.wait_for_timeout(200)
        tp.click('[data-open-timer]'); tp.click("#tmStart")
        tp.clock.run_for("12:10")
        check(tp.inner_text("#tmClock") in ("12:09", "12:10") and "im Rahmen" in tp.inner_text("#tmStatus"), "Timer: Präsentation nach 12 Min. im Rahmen")
        tp.clock.run_for("08:00")
        check("über 15" in tp.inner_text("#tmStatus"), "Timer: nach 15 Min. Warnung")
        tp.click("#tmNext"); tp.clock.run_for("07:00"); tp.click("#tmNext"); tp.clock.run_for("03:00")   # Demo, Pause
        tp.click("#tmNext"); tp.clock.run_for("27:00")
        check(re.fullmatch(r"noch 0[56]:\d\d bis 60 Min\.", tp.inner_text("#tmStatus")) is not None, f"Timer: Fachgespräch zeigt Restzeit bis 60 Min. ({tp.inner_text('#tmStatus')})")
        tp.clock.run_for("06:00")
        check("überschritten" in tp.inner_text("#tmStatus"), "Timer: Warnung ab 60 Min.")
        tp.click("#tmNext")
        summary = tp.input_value("#tmText")
        check("Präsentation: 20:1" in summary and "(über 15 Min.)" in summary and "Demo: 07:00 (im Rahmen)" in summary
              and "Fachgespräch: 33:00" in summary and "Themenkomplex" not in summary and "Präsentationstermin «" in summary
              and "Gesamt ohne Pause: 60:1" in summary and "(über 60 Min.)" in summary, "Timer: Ergebnis korrekt, Pause nicht mitgezählt")
        tp.evaluate("document.getElementById('timer').scrollTop=10000"); tp.wait_for_timeout(100)
        check(tp.evaluate("document.getElementById('tmClose').getBoundingClientRect().top") >= 0,
              "Timer: Zurück-Knopf bleibt beim Scrollen sichtbar")
        check(tp.locator("#tmBack").is_visible(), "Timer: Zurück-Knopf in der Endansicht")
        tp.click("#tmBack")
        check(not tp.locator("#timer").is_visible(), "Timer: Zurück zum Leitfaden")

        # Nach oben zum Start
        tt = browser.new_page(viewport={"width": 1440, "height": 900}); tt.emulate_media(reduced_motion="reduce"); tt.goto(URL); tt.wait_for_timeout(200)
        check(not tt.locator("#toTop").is_visible(), "Start-Knopf oben ausgeblendet")
        tt.evaluate("window.scrollTo(0, 6000)"); tt.wait_for_timeout(150)
        check(tt.locator("#toTop").is_visible(), "Start-Knopf erscheint beim Scrollen")
        tt.click("#toTop"); tt.wait_for_timeout(200)
        check(tt.evaluate("window.scrollY") == 0 and not tt.locator("#toTop").is_visible(), "Start-Knopf führt nach oben")
        tt.evaluate("window.scrollTo(0, 4000)"); tt.click("#homeLink"); tt.wait_for_timeout(200)
        check(tt.evaluate("window.scrollY") == 0, "Titel in der Seitenleiste führt nach oben")

        # Einführung beim ersten Öffnen
        tr = raw_new_page(viewport={"width": 1440, "height": 900}); tr.goto(HTML.as_uri()); tr.wait_for_timeout(600)
        check(tr.locator("#tour").is_visible() and "Willkommen" in tr.inner_text("#tourH"), "Einführung erscheint beim ersten Öffnen")
        for _ in range(2): tr.click("#tourNext"); tr.wait_for_timeout(120)
        check("Beruf wählen" in tr.inner_text("#tourH") and tr.evaluate("document.getElementById('berufBox').classList.contains('tour-target')"),
              "Einführung: Schritt «Beruf wählen» zeigt auf die Karte")
        tr.click("#tourNext"); tr.wait_for_timeout(120)
        check("Rolle wählen" in tr.inner_text("#tourH"), "Einführung: danach «Rolle wählen»")
        tr.click("#tourNext"); tr.wait_for_timeout(120)
        top_el = tr.evaluate("(()=>{const r=document.querySelector('#tour .pdlg').getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e&&e.closest('#tour')?'tour':(e?e.tagName:'')})()")
        check(top_el == "tour", "Einführung: Fenster liegt über dem hervorgehobenen Bereich")
        tr.click("#tourNext"); tr.wait_for_timeout(120)
        check("Drucken" in tr.inner_text("#tourH") and tr.evaluate("document.getElementById('settings').open"), "Einführung: Schritt «Drucken und sichern» öffnet den Bereich")
        tr.click("#tourNext"); tr.wait_for_timeout(120)
        check("abschliessen" in tr.inner_text("#tourH") and "schritt 7 von 7" in tr.inner_text("#tourStep").lower(), "Einführung: letzter Schritt «IPA abschliessen»")
        tr.click("#tourNext"); tr.wait_for_timeout(80)
        check(not tr.locator("#tour").is_visible(), "Einführung: sieben Schritte, dann geschlossen")
        tr.reload(); tr.wait_for_timeout(600)
        check(not tr.locator("#tour").is_visible(), "Einführung erscheint nur einmal")

        # Suche (Ctrl+K) und Abkürzungen
        se = browser.new_page(viewport={"width": 1440, "height": 900}); se.goto(URL); se.wait_for_timeout(200)
        se.keyboard.press("Control+k"); se.keyboard.type("arztzeugnis"); se.wait_for_timeout(150)
        check(se.locator("#srchList li").count() >= 2, "Suche: Ctrl+K findet Treffer")
        se.keyboard.press("Escape"); se.keyboard.press("Control+k"); se.keyboard.type("Qualifikationsverfahren"); se.wait_for_timeout(150); se.keyboard.press("Enter"); se.wait_for_timeout(300)
        check(not se.evaluate("document.getElementById('abkuerzungen').classList.contains('is-collapsed')"), "Suche: Treffer in zugeklapptem Teil klappt ihn auf")
        check(se.locator("abbr[title]").count() > 15, f"Abkürzungen markiert ({se.locator('abbr[title]').count()})")
        ab = se.locator("#schritt-3-erstbesuch .checklist abbr").first; cb = ab.locator("xpath=ancestor::li//input"); before = cb.is_checked(); ab.click()
        check(cb.is_checked() == before and len(se.evaluate("document.activeElement.title")) > 5, "Abkürzung antippen zeigt Erklärung, ohne Häkchen zu setzen")

        # IPA abschliessen, wieder öffnen, Erinnerung zum Löschen
        ar = browser.new_page(viewport={"width": 1440, "height": 900}); ar.clock.set_fixed_time("2026-10-05T10:00:00"); ar.goto(URL); ar.wait_for_timeout(200)
        ar.on("dialog", lambda d: d.accept("IPA-B"))
        ar.evaluate("window.print=()=>{}")
        ar.locator("#closeActions .btn", has_text="Abschlussstand drucken").click(); ar.wait_for_timeout(100)
        check(ar.locator("#pdlg").is_visible() and ar.inner_text("#pdlg-h") == "Abschlussstand drucken" and ar.locator("#pdModeF input").count() == 3,
              "Abschlussstand: gleiche Druckauswahl wie «Stand dieser IPA»")
        ar.click("#pdCancel")
        check(ar.locator("#closeActions .save-btn").is_visible(), "Abschluss: Knopf «Sicherung speichern» vorhanden")
        ar.click("#addProfile"); ar.wait_for_timeout(100)
        ar.locator("#closeActions .btn", has_text="IPA abschliessen").click(); ar.wait_for_timeout(150)
        check(ar.evaluate("[...document.querySelectorAll('#profile optgroup option')].map(o=>o.textContent).join()") == "IPA-B"
              and "abgeschlossen" in ar.inner_text("#todayMain"), "Abschliessen: IPA unter «Abgeschlossen», Hinweis oben")
        check(not ar.locator("#uebersicht").is_visible(), "Abschliessen: Übersicht zeigt nur offene IPAs")
        ar.locator("#closeActions .btn", has_text="Wieder öffnen").click(); ar.wait_for_timeout(100)
        check(ar.locator("#profile optgroup").count() == 0, "Abschliessen: wieder öffnen")
        ar.evaluate("""(()=>{const s=JSON.parse(localStorage.getItem('ipa-leitfaden-v1'));s.meta=s.meta||{};const pid=s.profiles[1].id;s.meta[pid]=Object.assign(s.meta[pid]||{},{closed:'2026-06-01'});localStorage.setItem('ipa-leitfaden-v1',JSON.stringify(s))})()""")
        ar.reload(); ar.wait_for_timeout(200)
        check(ar.locator("#retention").is_visible() and "seit 126 Tagen" in ar.inner_text("#retention"), "Erinnerung: alte abgeschlossene IPA löschen")
        ar.locator("#retention button").click(); ar.wait_for_timeout(150)
        check(ar.locator("#profile option").count() == 1 and not ar.locator("#retention").is_visible(), "Lokale Daten einer abgeschlossenen IPA gelöscht")

        # Dunkelmodus: folgt dem System, Kontraste nach WCAG AA
        dk = browser.new_page(viewport={"width": 1440, "height": 900}, color_scheme="dark"); dk.goto(URL); dk.wait_for_timeout(200)
        dv = dk.evaluate("(()=>{const s=getComputedStyle(document.documentElement);return Object.fromEntries(['--ink','--muted','--soft','--paper','--wash','--side-bg','--accent','--accent-fill','--accent-2','--accent-wash','--warn','--warn-wash','--done','--note-bg','--note-ink'].map(k=>[k,s.getPropertyValue(k).trim()]))})()")
        dv["weiss"] = "#FFFFFF"
        check(dk.evaluate("getComputedStyle(document.body).backgroundColor") != "rgb(247, 244, 239)", "Dunkelmodus aktiv bei dunkler Systemeinstellung")
        dpairs = [("--ink", "--wash"), ("--ink", "--paper"), ("--muted", "--paper"), ("--soft", "--paper"), ("--soft", "--wash"), ("--soft", "--side-bg"),
                  ("--accent", "--paper"), ("--accent", "--accent-wash"), ("weiss", "--accent-fill"), ("weiss", "--accent-2"),
                  ("--warn", "--warn-wash"), ("--done", "--paper"), ("--ink", "--note-bg"), ("--note-ink", "--note-bg")]
        dlow = [f"{a} auf {b}: {ratio(dv[a], dv[b]):.2f}" for a, b in dpairs if ratio(dv[a], dv[b]) < 4.5]
        check(not dlow, "Dunkelmodus: Kontraste mind. 4.5:1" + (f" ({'; '.join(dlow)})" if dlow else ""))
        sel_bg = dk.evaluate("getComputedStyle(document.querySelector('#pDays input:checked + span')).backgroundColor")
        off_bg = dk.evaluate("(()=>{const i=document.querySelector('#pDays input');i.click();const c=getComputedStyle(i.nextElementSibling).backgroundColor;i.click();return c})()")
        check(dk.locator("#pDays input:checked").count() == 5 and sel_bg != off_bg, "Dunkelmodus: gewählte Wochentage und Rollen sichtbar gefüllt")

        # Beruf pro IPA: prominent in der Karte «Meine IPA», neue IPAs werden gefragt
        bp = browser.new_page(viewport={"width": 1440, "height": 900}); bp.clock.set_fixed_time(TODAY); bp.goto(URL); bp.wait_for_timeout(200)
        check(bp.locator("#berufPick").is_visible() and "Für welchen Beruf" in bp.inner_text("#berufQ")
              and not bp.locator("#berufCurrent").is_visible() and bp.locator('.bp[aria-pressed="true"]').count() == 0,
              "Beruf: neue IPA fragt in der Karte nach dem Beruf, nichts vorausgewählt")
        check(bp.locator("#beruf").count() == 0, "Beruf: keine zweite Auswahl in der Seitenleiste")
        check(bp.locator('.bp[data-beruf="inf-ae"]').is_hidden() and bp.locator('.bp[data-beruf="mm"]').is_hidden()
              and bp.locator(".bp:visible").count() == 2, "Beruf: nur Informatik PE und EDB zur Wahl, AE und Mediamatik ausgeblendet")
        bp.click('.bp[data-beruf="inf-pe"]'); bp.wait_for_timeout(100)
        check(not bp.locator("#berufPick").is_visible() and "Plattformentwicklung" in bp.inner_text("#berufName")
              and not bp.locator("#berufNote").is_visible() and bp.locator(".beruf-hint:visible").count() == 0, "Beruf gewählt: gross angezeigt, Auswahl zugeklappt")
        bp.wait_for_timeout(500); bp.reload(); bp.wait_for_timeout(200)
        check("Plattformentwicklung" in bp.inner_text("#berufName") and not bp.locator("#berufPick").is_visible(), "Beruf bleibt nach dem Neuladen")
        bp.on("dialog", lambda d: d.accept("IPA-EDB")); bp.click("#addProfile"); bp.wait_for_timeout(100)
        check(bp.locator("#berufPick").is_visible(), "Neue IPA: Frage nach dem Beruf erscheint wieder")
        bp.click('.bp[data-beruf="edb"]'); bp.click("#tab-uebersicht"); bp.wait_for_timeout(100)
        ov = bp.inner_text("#ovBody")
        check("Informatik PE" in ov and "EDB" in ov, "Übersicht zeigt den Beruf je IPA")

        # EDB: eigene Fristen, Zeitfenster, Timer, Vorlagen, Prüfpunkte (IPA 1.10.–14.10., heute 5.10.2026)
        ed = browser.new_page(viewport={"width": 1440, "height": 900}); ed.clock.set_fixed_time(TODAY); ed.goto(URL); ed.wait_for_timeout(200)
        ed.click('.bp[data-beruf="edb"]'); ed.click('#roles label:has(input[value="HEX"])')
        ed.fill("#pStart", "2026-10-01"); ed.dispatch_event("#pStart", "change"); ed.fill("#pEnd", "2026-10-14"); ed.dispatch_event("#pEnd", "change"); ed.wait_for_timeout(100)
        check(not ed.locator("#berufNote").is_visible() and ed.locator(".beruf-hint:visible").count() == 0, "EDB: keine Hinweise «gilt für Informatik»")
        check(ed.inner_text("#schritt-4-zweitbesuch h2") == "4Schritt 4: Zwischenbesuch" or "Schritt 4: Zwischenbesuch" in ed.inner_text("#schritt-4-zweitbesuch h2"),
              "EDB: Schritt 4 heisst «Zwischenbesuch»")
        check("Zwischenbesuch" in ed.inner_text('nav a[data-nav="schritt-4-zweitbesuch"]'), "EDB: Navigation zeigt «Zwischenbesuch»")
        s3 = ed.inner_text("#schritt-3-erstbesuch")
        check("1. bis 3. IPA-Tag" in s3 and "1. oder 2. IPA-Tag, online (vor Ort" not in s3 and "EDB:" not in s3 and "Projektmethode" not in s3
              and "Grobzeitplan und Lieferobjekte" in s3, "EDB: Schritte zeigen nur EDB-Angaben, ohne Vorsatz «EDB:»")
        dates = ed.inner_text("#dates")
        check("(3. IPA-Tag)" in dates and "Zwischenbesuch" in dates and "(6.–9. IPA-Tag)" in dates and "bis Mi., 21.10.2026 (7 Tage)" in dates
              and "Mi., 21.10.2026 und Mi., 28.10.2026" in dates, "EDB: Termine nach EDB-Regeln (Erstbesuch Tag 3, Zwischenbesuch 6–9, vF 7 Tage, Präsentation 1–2 Wochen)")
        check("organisiert und moderiert" in ed.inner_text("#when-schritt-3-erstbesuch") and "1 bis 2 Wochen" in ed.inner_text("#when-schritt-6-praesentation-bewertung-feedback"),
              "EDB: Zeitfenster der Schritte nach EDB-Regeln")
        exp_edb = sum(1 for k in active if applies(k, "HEX", "edb"))
        check(int(ed.inner_text("#overallText").split(" von ")[1]) == exp_edb, f"EDB: Zählung mit EDB-Prüfpunkten, ohne Informatik-Punkte ({exp_edb})")
        ed.click('[data-open-timer]'); ed.wait_for_timeout(400)
        check([t.split("\n")[0] for t in ed.locator("#tmPhases li").all_inner_texts()] == ["Präsentation", "Pause", "Fachgespräch"], "EDB: Timer ohne Demo-Phase")
        ed.click("#tmClose"); ed.click("#tab-zeit"); ed.fill("#tH", "1"); ed.click("#tAdd"); ed.wait_for_timeout(100)
        tsum = ed.inner_text("#tSum")
        check("CHF 45" in tsum and "Pauschale" not in tsum and "bis 1:30" in tsum, "EDB: Abrechnung nach PEX-Richtlinien V2 Bern (CHF 45, Richtzeit Validierung 1,5 Std.)")
        check(ed.locator('#tTravel option[value="km"]').is_enabled() and "Halbtax 2. Kl." in ed.inner_text('#tTravel option[value="oev"]'),
              "EDB: Spesen wie Informatik (ÖV Halbtax oder Auto)")
        check("31.3.2027" in ed.inner_text("#dates") and "Folgemonat" not in ed.inner_text("#dates"), "EDB: Abrechnung bis 31. März")

        check(ITEM_BERUF.get("c153") == INF and ITEM_BERUF.get("c165") == INF and ITEM_BERUF.get("c174") == INF,
              "Zuordnung: KI-Richtlinie, KI-Tools und KI-Nutzungsprotokoll nur Informatik")

        # Schlank: immer nur Angaben des eigenen Berufs, auch ohne Wahl und mit altem Schalter im Speicher
        fl = browser.new_page(viewport={"width": 1440, "height": 900}); fl.goto(URL); fl.wait_for_timeout(700)
        fl.evaluate("localStorage.setItem('ipa-leitfaden-alleberufe','1')"); fl.reload(); fl.wait_for_timeout(200)
        def only_inf(pg):
            """Zeigt die Seite nur Informatik-Angaben (Text, Punkte, Tabellenzeilen, Navigation)?"""
            s3 = pg.inner_text("#schritt-3-erstbesuch")
            return ("1. oder 2. IPA-Tag" in s3 and "1. bis 3. IPA-Tag, rund" not in s3 and "Informatik:" not in s3 and "Lieferobjekte" not in s3
                    and pg.locator('#schritt-7-abrechnung-und-abschluss tr[data-beruf="edb"]').first.is_hidden()
                    and "Zweitbesuch" in pg.inner_text('nav a[data-nav="schritt-4-zweitbesuch"]'))
        check(only_inf(fl) and fl.locator("#showAllBerufe").count() == 0, "Ohne Wahl: nur Informatik, kein Schalter «Alle Berufe anzeigen»")
        fl.click('.bp[data-beruf="inf-pe"]'); fl.wait_for_timeout(100)
        check(only_inf(fl), "Schlank: Informatik PE zeigt keine EDB-Angaben (Text, Punkte, Tabellenzeilen)")
        pdfv = browser.new_page(viewport={"width": 1440, "height": 900}); pdfv.goto(URL + "&alle-berufe"); pdfv.wait_for_timeout(200)
        check(pdfv.locator('#schritt-3-erstbesuch p[data-beruf="edb"]').is_visible() and pdfv.locator("#schritt-3-erstbesuch .btag").first.is_visible(),
              "Für das PDF (?alle-berufe): beide Berufe mit «Informatik:»/«EDB:»")
        pdfv.close()
        fl.keyboard.press("Control+k"); fl.keyboard.type("Lieferobjekt"); fl.wait_for_timeout(200)
        check(fl.locator("#srchList li").count() == 0, "Suche findet nur Inhalte des eigenen Berufs")
        fl.keyboard.press("Escape")

        # Abgleich über GitHub: nachgebildete Schnittstelle, zwei Geräte
        store = {"sha": None, "content": None}
        def gh_api(route, req):
            """Bildet die GitHub-Schnittstelle für eine Datei nach (GET, PUT mit sha-Prüfung)."""
            H = {"access-control-allow-origin": "*", "access-control-allow-headers": "authorization,accept,content-type", "access-control-allow-methods": "GET,PUT"}
            if req.method == "OPTIONS": return route.fulfill(status=204, headers=H)
            if req.method == "GET" and req.url.endswith("/contents/ipa-leitfaden.json"):
                if store["content"] is None: return route.fulfill(status=404, body="{}", headers=H)
                return route.fulfill(status=200, content_type="application/json", headers=H, body=json.dumps({"sha": store["sha"], "size": 10, "content": base64.b64encode(store["content"].encode()).decode()}))
            if req.method == "PUT":
                b = json.loads(req.post_data)
                if (b.get("sha") or None) != store["sha"]: return route.fulfill(status=409, body="{}", headers=H)
                store["content"] = base64.b64decode(b["content"]).decode(); store["sha"] = (store["sha"] or "s") + "1"
                return route.fulfill(status=200, body="{}", content_type="application/json", headers=H)
            route.fulfill(status=404, body="{}", headers=H)
        def device():
            """Neues «Gerät»: eigener Browser-Kontext mit nachgebildetem GitHub."""
            ctx = browser.new_context(viewport={"width": 1280, "height": 900}); ctx.route("https://api.github.com/**", gh_api)
            pg = ctx.new_page(); pg.goto(URL); pg.wait_for_timeout(200); pg.locator("#settings summary").click(); return pg
        ga = device()
        check(ga.input_value("#ghRepo") == "tline09/ipa-leitfaden-daten" and ga.locator("#syncDot").is_hidden(), "Abgleich: Formular mit vorausgefülltem Repo, ohne Verbindung kein Punkt")
        ga.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").nth(0).check()
        ga.fill("#ghToken", "github_pat_" + "a" * 30); ga.click(".gh-form .save-btn"); ga.wait_for_timeout(1200)
        check(store["content"] is not None and "ok" in ga.get_attribute("#syncDot", "class") and "abgeglichen" in ga.inner_text("#ghMsg"), "Abgleich: erstes Gerät schreibt die Datei, Punkt grün")
        check("github_pat_" not in (store["content"] or ""), "Abgleich: Schlüssel steht nicht in der Datei")
        check("Gesichert über den Abgleich" in ga.inner_text("#backupState") and ga.locator("#backupBadge").is_hidden(), "Abgleich: keine Erinnerung «Sicherung fällig»")
        gb = device(); gb.fill("#ghToken", "github_pat_" + "b" * 30); gb.click(".gh-form .save-btn"); gb.wait_for_timeout(1200)
        check(gb.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").nth(0).is_checked(), "Abgleich: zweites Gerät übernimmt die Häkchen")
        gb.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").nth(1).check(); gb.wait_for_timeout(5000)
        ga.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); ga.wait_for_timeout(1200)
        check(ga.locator("#schritt-0-vorbereitung .checklist li:not(.role-hidden) input").nth(1).is_checked(), "Abgleich: Änderung kommt beim Zurückkehren aufs erste Gerät")
        ga.context.close(); gb.context.close()

        # Alte Sicherung mit «inf» wird zu Plattformentwicklung
        old = browser.new_page(viewport={"width": 1280, "height": 800}); old.goto(URL); old.wait_for_timeout(700)
        old.evaluate("""localStorage.setItem('ipa-leitfaden-v1',JSON.stringify({profiles:[{id:'p1',name:'IPA alt'}],active:'p1',checks:{p1:{}},meta:{p1:{start:'',end:'',half:'full',pres:'',days:[1,2,3,4,5],roles:[],beruf:'inf'}}}))""")
        old.reload(); old.wait_for_timeout(200)
        check("Plattformentwicklung" in old.inner_text("#berufName") and not old.locator("#berufPick").is_visible(), "Ältere Angabe «inf» wird zu Plattformentwicklung")

        # Darstellung: Knopf oben rechts, Rückkehr zur Geräteeinstellung
        LIGHT_BG = "rgb(247, 244, 239)"
        bg = lambda pg: pg.evaluate("getComputedStyle(document.body).backgroundColor")
        tb = browser.new_page(viewport={"width": 1440, "height": 900}, color_scheme="light"); tb.goto(URL); tb.wait_for_timeout(200)
        r = tb.locator(".theme-desk").bounding_box()
        check(tb.locator(".help-btn").is_visible() and tb.locator("#settings").inner_text().find("Einführung") == -1, "Hilfe oben rechts, nicht mehr bei der Sicherung")
        check(tb.locator("input[name=theme]").count() == 0 and "Darstellung" not in tb.inner_text("#settingsSummary"), "Darstellung nicht mehr in den Einstellungen")
        tb.click(".help-btn"); tb.wait_for_timeout(150)
        check(tb.locator("#tour").is_visible(), "Hilfe-Knopf öffnet die Einführung"); tb.click("#tourSkip"); tb.wait_for_timeout(100)
        check(r["x"] + r["width"] > 1440 - 60 and r["y"] < 40 and bg(tb) == LIGHT_BG, "Hell/Dunkel-Knopf oben rechts, Standard folgt dem Gerät")
        tb.click(".theme-desk"); tb.wait_for_timeout(100)
        check(bg(tb) != LIGHT_BG and "hellen" in tb.get_attribute(".theme-desk", "aria-label"), "Hell/Dunkel-Knopf schaltet auf Dunkel")
        tb.wait_for_timeout(900); tb.reload(); tb.wait_for_timeout(200)
        check(bg(tb) != LIGHT_BG, "Darstellung: Wahl bleibt nach dem Neuladen")
        tb.click(".theme-desk"); tb.wait_for_timeout(100)
        check(bg(tb) == LIGHT_BG and tb.get_attribute("html", "data-theme") is None and tb.evaluate("localStorage.getItem('ipa-leitfaden-darstellung')") == "auto",
              "Zurückschalten auf Gerätefarbe = wieder automatisch")
        tl = browser.new_page(viewport={"width": 1440, "height": 900}, color_scheme="dark"); tl.goto(URL); tl.wait_for_timeout(200)
        tl.click(".theme-desk"); tl.wait_for_timeout(100)
        check(bg(tl) == LIGHT_BG, "Hell wirkt auch bei dunklem Gerät")

        # Handy: kein seitliches Scrollen, Menü zugeklappt, Inhalt sofort sichtbar
        mobile = browser.new_page(viewport={"width": 390, "height": 844})
        mobile.goto(URL); mobile.wait_for_timeout(300)
        check(mobile.evaluate("document.documentElement.scrollWidth") <= 390, "Handy: kein seitliches Scrollen")
        check(mobile.evaluate("document.querySelector('main h1').getBoundingClientRect().top") < 250,
              "Handy: Inhalt beginnt oben, Navigation hinter dem Menüknopf")
        mobile.click("#menuBtn"); mobile.wait_for_timeout(150)
        check(mobile.locator("#addProfile").is_visible() and mobile.locator('a[data-nav="schritt-3-erstbesuch"]').is_visible(), "Handy: Menü öffnet «IPA verwalten» und Navigation")
        check(mobile.locator("main #ipaBar #profile").count() == 1 and mobile.locator("main #cockpit #roles").count() == 1, "Handy: IPA-Auswahl und Rolle im Inhalt, nicht im Menü")
        mobile.click('a[data-nav="schritt-3-erstbesuch"]'); mobile.wait_for_timeout(200)
        check(not mobile.locator("#addProfile").is_visible(), "Handy: Menü schliesst nach Klick auf einen Abschnitt")

        # Tastatur: Sprunglink zuerst
        kb = browser.new_page(); kb.goto(URL); kb.keyboard.press("Tab")
        check(kb.evaluate("document.activeElement.textContent") == "Direkt zum Inhalt", "Sprunglink ist erstes Tab-Ziel")

        # Barrierefreiheit (WCAG 2.1 AA) mit axe-core in typischen Zuständen
        AXE = ROOT / "node_modules" / "axe-core" / "axe.min.js"
        if not AXE.exists():
            print("HINWEIS  Barrierefreiheitstest übersprungen: axe-core fehlt (npm install)")
        else:
            RUN = "axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})"
            def axe(pg, label):
                """Führt axe-core (WCAG 2.1 A und AA) auf der Seite aus und meldet Verstösse."""
                pg.add_script_tag(path=str(AXE)); r = pg.evaluate(RUN)
                found = [f"{v['id']} ({len(v['nodes'])}×)" for v in r["violations"]]
                check(not found, f"Barrierefreiheit {label}" + (f": {', '.join(found)}" if found else ""))
            for cs in ("light", "dark"):
                ax = browser.new_page(viewport={"width": 1440, "height": 900}, color_scheme=cs)
                ax.clock.set_fixed_time(TODAY); ax.goto(URL); ax.wait_for_timeout(200)
                ax.on("dialog", lambda d: d.accept("IPA-B"))
                ax.click('#roles label:has(input[value="HEX"])')
                ax.fill("#pStart", "2026-10-01"); ax.dispatch_event("#pStart", "change"); ax.fill("#pEnd", "2026-10-14"); ax.dispatch_event("#pEnd", "change")
                ax.locator("#schritt-3-erstbesuch .checklist li:not(.role-hidden) input").first.check()
                for t in ax.locator(".sec-toggle:visible").all(): t.click()
                ax.click("#settingsSummary"); axe(ax, f"{cs}: Termine, Rolle, alles aufgeklappt")
                ax.click("#tab-zeit"); ax.fill("#tH", "1"); ax.click("#tAdd"); axe(ax, f"{cs}: Zeiterfassung")
                ax.click("#addProfile"); ax.click("#tab-uebersicht"); axe(ax, f"{cs}: Übersicht")
                ax.keyboard.press("Control+k"); ax.keyboard.type("arzt"); ax.wait_for_timeout(150); axe(ax, f"{cs}: Suche"); ax.keyboard.press("Escape")
                ax.click("#printIpaBtn"); axe(ax, f"{cs}: Druckauswahl"); ax.click("#pdCancel")
                ax.click("[data-open-timer]"); axe(ax, f"{cs}: Timer"); ax.click("#tmClose")
                ax.click(".help-btn"); ax.wait_for_timeout(150); axe(ax, f"{cs}: Einführung"); ax.click("#tourSkip")
            axm = browser.new_page(viewport={"width": 390, "height": 844}); axm.goto(URL); axm.wait_for_timeout(200)
            axm.click("#menuBtn"); axe(axm, "Handy mit Menü")

        check(not external, f"Keine Anfragen ins Internet ({len(external)})")
        check(not errors, f"Keine JavaScript-Fehler ({'; '.join(errors)[:120]})")
        browser.close()

    for ok, text in results:
        print(f"{'OK  ' if ok else 'FEHLER'}  {text}")
    failed = sum(not ok for ok, _ in results)
    print(f"\n{len(results) - failed} von {len(results)} Prüfungen bestanden.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
