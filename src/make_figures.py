#!/usr/bin/env python3
"""
make_figures.py – zeichnet die drei Grafiken des Leitfadens neu.

  assets/figures/mindmap.svg        «Auf einen Blick»: 8 Schritte, 3 begleitende Themen
  assets/figures/zeitstrahl.svg     Termine und wer wann arbeitet (VEX, HEX, NEX)
  assets/figures/praesentation.svg  Die 60 Minuten des Präsentationstermins

Die SVGs verwenden Farbvariablen der Webseite (mit hellen Ersatzwerten). Auf der
Webseite werden sie direkt eingebettet und passen sich so dem Dunkelmodus an.
Für das Word-Dokument rendert das Skript sie als PNG und ersetzt die Bilder in
content/Leitfaden.docx (gleiche Reihenfolge, Grösse und Bildunterschrift).

Aufruf (nur nötig, wenn sich Inhalte der Grafiken ändern):
  python3 src/make_figures.py
Danach wie immer ./build.sh ausführen.
"""
from __future__ import annotations

import re
import shutil
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "figures"
DOCX = ROOT / "content" / "Leitfaden.docx"
W = 880

# Klassen mit Farbvariablen der Webseite; die zweiten Werte gelten im Word/PNG (hell)
STYLE = """<style>
.fg-bg{fill:var(--fig-bg,#FFFFFF)}
.fg-t{fill:var(--ink,#1E2A33)}
.fg-s{fill:var(--muted,#56636D)}
.fg-acc{fill:var(--accent,#11767B)}
.fg-band{fill:var(--fig-band,#EFECE6);stroke:var(--fig-edge,#B9B2A6)}
.fg-line{fill:none;stroke:var(--fig-edge,#B9B2A6);stroke-width:1.25}
.fg-dash{fill:none;stroke:var(--fig-edge,#B9B2A6);stroke-width:1.25;stroke-dasharray:4 4}
.fg-arrow{fill:var(--fig-edge,#B9B2A6)}
.fg-dia{fill:var(--fig-bg,#FFFFFF);stroke:var(--fig-edge,#B9B2A6);stroke-width:1.5}
.fg-main{fill:var(--accent-fill,#11767B);stroke:var(--accent-fill,#11767B);stroke-width:1.5}
.fg-hex{fill:var(--fig-hex,#E3F2F1);stroke:var(--fig-hex-edge,#11767B)}
.fg-nex{fill:var(--fig-nex,#F1F7F6);stroke:var(--fig-nex-edge,#7FB3AE)}
.fg-new{fill:var(--fig-bg,#FFFFFF);stroke:var(--fig-nex-edge,#7FB3AE);stroke-dasharray:4 3}
.fg-vex{fill:var(--fig-vex,#F4F1EC);stroke:var(--fig-vex-edge,#C9C1B4)}
.fg-box{fill:var(--fig-bg,#FFFFFF);stroke:var(--fig-edge,#B9B2A6)}
.fg-num{fill:var(--fig-hex,#E3F2F1);stroke:var(--fig-hex-edge,#11767B)}
</style>"""


def svg(h: int, title: str, body: str) -> str:
    """Hülle einer Grafik: Abmessungen, Titel für Screenreader, Farbklassen."""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {h}" '
            f'font-family="Atkinson Hyperlegible, Arial, sans-serif" font-size="13">'
            f"<title>{title}</title>{STYLE}"
            f'<rect class="fg-bg" width="{W}" height="{h}"/>{body}</svg>')


def text(x, y, s, cls="fg-t", size=None, weight=None, anchor=None):
    """Ein Text-Element mit Farbklasse und optionaler Grösse, Stärke und Ausrichtung."""
    a = f' font-size="{size}"' if size else ""
    a += f' font-weight="{weight}"' if weight else ""
    a += f' text-anchor="{anchor}"' if anchor else ""
    return f'<text class="{cls}" x="{x}" y="{y}"{a}>{s}</text>'


# ---------------------------------------------------------------- Mindmap
def mindmap() -> str:
    """Grafik «Auf einen Blick»: 8 Schritte links und rechts, 3 begleitende Themen unten."""
    b = [text(24, 30, "Acht Schritte von der Vorbereitung bis zum Abschluss", size=16, weight=700),
         text(24, 49, "drei Themen begleiten alle Schritte", "fg-s", 11.5)]
    steps = [
        ("Vorbereitung", "EHB-Kurs, Infoveranstaltung", "PkOrg-Profil, IPA auswählen"),
        ("Validierung", "HKB a–c plus Fachrichtung, 70–90 Std.", "Kriterien A13–A22 prüfen"),
        ("Kontakt und Termine", "Vorstellen, History führen", "Besuchstermine vereinbaren"),
        ("Erstbesuch", "spätestens am 2. IPA-Tag", "Aufgabe, Kriterien, Zeitplan"),
        ("Zweitbesuch", "IPA-Tag 5–7, online mit vF", "Zeitplan, Journal, Produkt"),
        ("Dokumentation lesen", "bis 9 Std., mit der NEX abstimmen", "Fragen fürs Fachgespräch"),
        ("Präsentation und Note", "höchstens 60 Minuten", "Teil C bewerten, Note geheim"),
        ("Abrechnung und Abschluss", "CHF 45.– pro Std., bis 31.3./15.7.", "IPA abschliessen"),
    ]
    cx0, cx1, cy = 335, 545, 245
    ys = [70, 160, 250, 340]
    for i, (name, l1, l2) in enumerate(steps):
        left = i < 4
        x = 24 if left else 586
        y = ys[i % 4]
        mid = y + 37
        if left:
            b.append(f'<path class="fg-line" d="M{cx0} {cy}C{cx0-22} {cy} {294+22} {mid} {294} {mid}"/>')
        else:
            b.append(f'<path class="fg-line" d="M{cx1} {cy}C{cx1+22} {cy} {586-22} {mid} {586} {mid}"/>')
        b.append(f'<rect class="fg-box" x="{x}" y="{y}" width="270" height="74" rx="12"/>')
        b.append(f'<circle class="fg-num" cx="{x+24}" cy="{y+24}" r="12"/>')
        b.append(text(x + 24, y + 28.5, str(i), "fg-acc", 12, 700, "middle"))
        b.append(text(x + 44, y + 29, name, weight=700))
        b.append(text(x + 16, y + 49, l1, "fg-s", 11.5))
        b.append(text(x + 16, y + 65, l2, "fg-s", 11.5))
    # Zentrum
    b.append(f'<rect class="fg-hex" x="{cx0}" y="200" width="{cx1-cx0}" height="90" rx="14" stroke-width="1.5"/>')
    b.append(text(440, 232, "IPA Informatiker:in", size=15, weight=700, anchor="middle"))
    b.append(text(440, 252, "Leitfaden für Expert:innen", "fg-s", 12, anchor="middle"))
    b.append(text(440, 271, "Kanton Bern · BiVo 2021", "fg-s", 11, anchor="middle"))
    # Begleitende Themen
    b.append(f'<path class="fg-dash" d="M440 290V438"/>')
    b.append(f'<path class="fg-line" d="M159 438H721M159 438V450M440 438V450M721 438V450"/>')
    b.append(text(448, 404, "begleiten alle Schritte", "fg-s", 11.5))
    themes = [("Kriterien A, B, C", "A 50 % · B 20 % · C 30 %"),
              ("Fachgrundlage", "HKB d, e, f · Leistungsziele K4/K5"),
              ("Zwischenfälle", "sofort der HEX melden · Arztzeugnis")]
    for (name, l1), x in zip(themes, (24, 305, 586)):
        b.append(f'<rect class="fg-band" x="{x}" y="450" width="270" height="62" rx="12"/>')
        b.append(text(x + 135, 474, name, weight=700, anchor="middle"))
        b.append(text(x + 135, 494, l1, "fg-s", 11.5, anchor="middle"))
    return svg(530, "Acht Schritte von der Vorbereitung bis zum Abschluss", "".join(b))


# ---------------------------------------------------------------- Zeitstrahl
def zeitstrahl() -> str:
    """Grafik Zeitstrahl: Termine oben, Arbeitsphasen von VEX, HEX und NEX darunter."""
    X = {"V": (108, 254), "D": (262, 508), "B": (516, 702), "A": (710, 856)}
    b = [text(24, 30, "Von der Freigabe bis zur Note: Termine und wer was macht", size=16, weight=700),
         text(24, 49, "schematisch, nicht massstabsgetreu", "fg-s", 11.5)]
    for k, name, sub in (("V", "Validierung", "vor dem Start"), ("D", "Durchführung", "70–90 Std. im Betrieb"),
                         ("B", "Bewertung", "nach der Abgabe"), ("A", "Abschluss", "Note, Abrechnung")):
        x0, x1 = X[k]
        b.append(f'<rect class="fg-band" x="{x0}" y="62" width="{x1-x0}" height="48" rx="10"/>')
        b.append(text((x0 + x1) / 2, 82, name, weight=700, anchor="middle"))
        b.append(text((x0 + x1) / 2, 100, sub, "fg-s", 11.5, anchor="middle"))
    ax, ra, rb = 146, 180, 230
    b.append(text(24, ax + 4, "Termine", "fg-s", 11.5, 700))
    b.append(f'<path class="fg-line" d="M108 {ax}H852"/><path class="fg-arrow" d="M852 {ax-5}l8 5l-8 5z"/>')
    ms = [(258, ra, "Freigabe", "durch die VEX", False), (310, rb, "Erstbesuch", "bis IPA-Tag 2", False),
          (400, ra, "Zweitbesuch", "IPA-Tag 5–7, online", False), (512, rb, "Abgabe", "13:00 bzw. 18:00 Uhr", True),
          (600, ra, "Bewertung vF", "innert 5 Arbeitstagen", False), (760, rb, "Präsentation", "8–16 Tage nach Abgabe", False)]
    for x, y, *_ in ms:
        b.append(f'<path class="fg-line" d="M{x} {ax+9}V{y-14}"/>')
    for x, y, n, s, main in ms:
        b.append(f'<path class="{"fg-main" if main else "fg-dia"}" d="M{x} {ax-9}l9 9l-9 9l-9 -9z"/>')
        b.append(text(x, y, n, weight=700, anchor="middle"))
        b.append(text(x, y + 16, s, "fg-s", 11.5, anchor="middle"))
    lanes = [("VEX", "Validexpert:in", {"V": ("prüft formell,", "gibt frei", "vex"), "A": ("Abrechnung", "", "vex")}),
             ("HEX", "Hauptexpert:in", {"V": ("prüft fachlich", "", "hex"), "D": ("Kontakt, Erst- und", "Zweitbesuch", "hex"),
                                        "B": ("liest, bewertet, Fragen", "vorbereiten (bis 9 Std.)", "hex"),
                                        "A": ("leitet Präsentation,", "Note, Abrechnung", "hex")}),
             ("NEX", "Nebenexpert:in", {"D": ("nur als neue NEX:", "Erstbesuch", "new"),
                                        "B": ("liest, bewertet mit,", "Fragen vorbereiten", "nex"),
                                        "A": ("Fachgespräch, Note,", "Abrechnung", "nex")})]
    y0 = 284
    b.append(f'<path class="fg-line" d="M24 {y0-14}H856"/>')
    b.append(text(24, y0 + 2, "Wer arbeitet wann", "fg-s", 11.5, 700))
    y = y0 + 14
    for code, name, cells in lanes:
        b.append(text(24, y + 24, code, weight=700))
        b.append(text(24, y + 40, name, "fg-s", 11))
        for k, (x0, x1) in X.items():
            cx = (x0 + x1) / 2
            if k in cells:
                l1, l2, st = cells[k]
                b.append(f'<rect class="fg-{st}" x="{x0}" y="{y}" width="{x1-x0}" height="50" rx="9"/>')
                if l2:
                    b.append(text(cx, y + 21, l1, size=12, anchor="middle") + text(cx, y + 37, l2, size=12, anchor="middle"))
                else:
                    b.append(text(cx, y + 29, l1, size=12, anchor="middle"))
            else:
                b.append(text(cx, y + 29, "–", "fg-s", 12, anchor="middle"))
        y += 58
    return svg(486, "Von der Freigabe bis zur Note: Termine und wer was macht", "".join(b))


# ---------------------------------------------------------------- 60 Minuten
def praesentation() -> str:
    """Grafik der 60 Minuten des Präsentationstermins."""
    b = [text(24, 32, "Höchstens 60 Minuten, die Hälfte davon Fachgespräch", size=16, weight=700)]
    segs = [(24, 273, "Präsentation", "15–20 Min., ohne Fragen", "Hochdeutsch"),
            (305, 135, "Demo", "5–10 Min.", "Mundart ok"),
            (448, 408, "Fachgespräch", "6 Themenkomplexe × ca. 5 Min.", "Mundart ok, vF schweigt, Reihenfolge vF → NEX → HEX")]
    for x, w, n, l1, l2 in segs:
        b.append(f'<rect class="fg-band" x="{x}" y="56" width="{w}" height="72" rx="10"/>')
        b.append(text(x + 16, 80, n, weight=700))
        b.append(text(x + 16, 98, l1, "fg-s", 11.5))
        b.append(text(x + 16, 114, l2, "fg-s", 11.5))
    b.append(text(24, 156, "Breite der Felder entspricht ungefähr der Dauer. Eine kurze Pause vor dem Fachgespräch zählt nicht zu den 60 Minuten.", "fg-s", 11.5))
    return svg(176, "Höchstens 60 Minuten, die Hälfte davon Fachgespräch", "".join(b))


FIGURES = {  # Dateiname -> (Funktion, Bild im Word, neue Bildunterschrift)
    "mindmap.svg": (mindmap, "image1.png", "Mindmap · 8 Schritte, 3 begleitende Themen"),
    "zeitstrahl.svg": (zeitstrahl, "image2.png", "Zeitstrahl einer IPA · 6 Termine und die Aufgaben von VEX, HEX und NEX"),
    "praesentation.svg": (praesentation, "image3.png", "Präsentationstermin · 3 Teile, max. 60 Minuten"),
}


def render_png(svg_text: str, png: Path) -> tuple[int, int]:
    """Rendert eine SVG-Grafik mit Chromium als PNG (für Word); gibt Breite und Höhe zurück."""
    from playwright.sync_api import sync_playwright
    fonts = (ROOT / "assets" / "fonts.css").read_text(encoding="utf-8")
    html = f"<!doctype html><meta charset='utf-8'><style>{fonts} body{{margin:0}} svg{{display:block;width:{W}px}}</style>{svg_text}"
    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp) / "f.html"; f.write_text(html, encoding="utf-8")
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": W, "height": 800}, device_scale_factor=2)
        pg.goto(f.as_uri()); pg.wait_for_timeout(300)
        box = pg.locator("svg").bounding_box(); pg.locator("svg").screenshot(path=str(png)); b.close()
    return int(box["width"]), int(box["height"])


def replace_in_docx(images: dict) -> None:
    """Ersetzt image1..3.png, passt Seitenverhältnis und Bildunterschriften an."""
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "out.docx"
        with zipfile.ZipFile(DOCX) as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
            rels = zin.read("word/_rels/document.xml.rels").decode()
            xml = zin.read("word/document.xml").decode()
            for media, (png, ratio, caption) in images.items():
                rid = re.search(r'Id="([^"]+)"[^>]*Target="media/' + re.escape(media) + '"', rels) \
                    or re.search(r'Target="media/' + re.escape(media) + r'"[^>]*Id="([^"]+)"', rels)
                rid = rid.group(1)
                i = xml.index(f'r:embed="{rid}"'); a = xml.rfind("<w:drawing>", 0, i); e = xml.index("</w:drawing>", i)
                d = xml[a:e]
                cx = int(re.search(r'<wp:extent cx="(\d+)"', d).group(1)); cy = round(cx * ratio)
                d2 = re.sub(r'(<wp:extent cx="\d+" cy=")\d+', lambda m: m.group(1) + str(cy), d)
                d2 = re.sub(r'(<a:ext cx="\d+" cy=")\d+', lambda m: m.group(1) + str(cy), d2)
                old_caption = re.search(r'descr="([^"]*)"', d2).group(1)
                d2 = d2.replace(f'descr="{old_caption}"', f'descr="{caption}"')
                xml = xml[:a] + d2 + xml[e:]
                xml = xml.replace(f">{old_caption}<", f">{caption}<")
            for item in zin.infolist():
                data = zin.read(item.filename)
                if item.filename == "word/document.xml":
                    data = xml.encode()
                name = item.filename.rsplit("/", 1)[-1]
                if item.filename.startswith("word/media/") and name in images:
                    data = images[name][0].read_bytes()
                zout.writestr(item, data)
        shutil.copy(out, DOCX)


def main() -> None:
    """Zeichnet alle Grafiken, schreibt die SVGs und ersetzt die Bilder im Word-Dokument."""
    OUT.mkdir(parents=True, exist_ok=True)
    images = {}
    with tempfile.TemporaryDirectory() as tmp:
        for fname, (fn, media, caption) in FIGURES.items():
            s = fn()
            (OUT / fname).write_text(s, encoding="utf-8")
            png = Path(tmp) / media
            w, h = render_png(s, png)
            images[media] = (png, h / w, caption)
            print(f"OK  assets/figures/{fname}  ({w}×{h})")
        replace_in_docx(images)
    print("OK  Bilder in content/Leitfaden.docx ersetzt")


if __name__ == "__main__":
    main()
