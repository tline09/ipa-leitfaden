#!/usr/bin/env python3
"""
print_pdf.py – druckt die fertige Webseite als PDF (A4) mit Seitenzahlen.

Das PDF entsteht aus der Druckansicht der Webseite (CSS @media print) und
sieht deshalb genau so aus wie «Drucken oder als PDF speichern» im Browser,
ergänzt um eine Fusszeile mit Version und Seitenzahl.

Aufruf (im Projektordner, nach build_html.py):
  python3 src/print_pdf.py

Abhängigkeiten: Python-Paket playwright + Chromium
  pip install playwright && python3 -m playwright install chromium
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "dist" / "IPA-Leitfaden_Pruefungsexpertinnen.html"
PDF = ROOT / "dist" / "Leitfaden_Pruefungsexpertinnen_IPA_ICT-Berufe_Bern.pdf"
TITLE = "Leitfaden für Prüfungsexpert:innen – IPA ICT-Berufe, Kanton Bern"


def main() -> None:
    """Druckt die Webseite mit Chromium als PDF (ohne Einführung, mit Kopf- und Fusszeile)."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        sys.exit("Fehler: playwright fehlt. Installation: pip install playwright && "
                 "python3 -m playwright install chromium")
    if not HTML.exists():
        sys.exit("Fehler: dist/…html fehlt. Zuerst python3 src/build_html.py ausführen.")

    version = re.search(r'<meta name="version" content="([^"]+)"', HTML.read_text(encoding="utf-8")).group(1)
    footer = (f'<div style="font-size:8px;width:100%;text-align:center;color:#666;font-family:Arial">'
              f'{TITLE} · Version {version} · Seite <span class="pageNumber"></span> von '
              f'<span class="totalPages"></span></div>')

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.goto(HTML.as_uri() + "?ohne-einfuehrung&alle-berufe")   # ohne Einführung, beide Berufe mit Vorsatz
        page.wait_for_timeout(500)          # Schrift und Bilder fertig laden
        page.pdf(path=str(PDF), format="A4", print_background=True,
                 display_header_footer=True, header_template="<div></div>", footer_template=footer,
                 margin={"top": "16mm", "bottom": "18mm", "left": "15mm", "right": "15mm"})
        browser.close()
    print(f"OK  {PDF.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
