#!/usr/bin/env python3
"""
docx_postprocess.py – macht eine exportierte Word-Datei druckfreundlich.

Nur nötig, wenn content/Leitfaden.docx neu aus einem anderen Werkzeug
exportiert wurde (z. B. aus Claude Docs). Wer direkt in Word arbeitet,
braucht das Skript nicht.

Was es tut
  - «☐ Text»-Absätze  -> echte, anklickbare Word-Kontrollkästchen
  - Überschriften und Zwischentitel bleiben mit dem nächsten Absatz zusammen
  - Absätze direkt vor einer Tabelle bleiben bei der Tabelle
  - Tabellenzeilen werden nicht über zwei Seiten getrennt
  - Englisches Datum «Oct 5, 2026» -> «5. Oktober 2026»

Aufruf:
  python3 src/docx_postprocess.py EINGABE.docx [AUSGABE.docx]
  (ohne AUSGABE wird content/Leitfaden.docx überschrieben)

Die Checklistenpunkte erkennt build_html.py am Zeichen ☐, das im
Kontrollkästchen steht. Darum funktioniert der Build mit und ohne Nachbearbeitung.
"""
from __future__ import annotations

import re
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

CHECKBOX = (
    '<w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="0"/>'
    '<w14:checkedState w14:val="2612" w14:font="MS Gothic"/>'
    '<w14:uncheckedState w14:val="2610" w14:font="MS Gothic"/></w14:checkbox></w:sdtPr>'
    '<w:sdtContent><w:r><w:rPr><w:rFonts w:ascii="MS Gothic" w:eastAsia="MS Gothic" '
    'w:hAnsi="MS Gothic" w:hint="eastAsia"/></w:rPr><w:t>☐</w:t></w:r></w:sdtContent></w:sdt>'
)
MONTHS = {"Jan": "Januar", "Feb": "Februar", "Mar": "März", "Apr": "April", "May": "Mai",
          "Jun": "Juni", "Jul": "Juli", "Aug": "August", "Sep": "September", "Oct": "Oktober",
          "Nov": "November", "Dec": "Dezember"}


def process(xml: str) -> tuple[str, dict]:
    """Bereinigt document.xml einer exportierten Word-Datei.

    Schritte: englische Datumsangaben eindeutschen, «☐ …»-Absätze in anklickbare Kontrollkästchen
    umwandeln, fette Zwischentitel und Absätze vor Tabellen mit dem Folgenden zusammenhalten.
    Gibt das bereinigte XML und eine Statistik der Änderungen zurück.
    """
    stats = {"kontrollkaestchen": 0, "zusammenhalten": 0}
    if "xmlns:w14=" not in xml:
        xml = xml.replace(
            "<w:document xmlns:w=",
            '<w:document xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
            'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" mc:Ignorable="w14" xmlns:w=', 1)

    xml = re.sub(r">(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}), (\d{4})<",
                 lambda m: f">{int(m.group(2))}. {MONTHS[m.group(1)]} {m.group(3)}<", xml)

    def checkbox(m: re.Match) -> str:
        """Ersetzt ein Textzeichen ☐ durch ein anklickbares Word-Kontrollkästchen."""
        p = m.group(0)
        if '<w:t xml:space="preserve">☐ ' not in p or "<w14:checkbox>" in p:
            return p
        stats["kontrollkaestchen"] += 1
        p = re.sub(r"<w:numPr>.*?</w:numPr>", "", p)
        p = p.replace("</w:pPr>", '<w:ind w:left="567" w:hanging="425"/></w:pPr>', 1)
        return p.replace('<w:r><w:t xml:space="preserve">☐ ', CHECKBOX + '<w:r><w:t xml:space="preserve">\u00a0', 1)

    xml = re.sub(r"<w:p>.*?</w:p>", checkbox, xml, flags=re.S)

    # Überschriften mit dem Folgeabsatz zusammenhalten
    xml = re.sub(r'(<w:pStyle w:val="Heading\d"/>)(?!<w:keepNext/>)', r"\1<w:keepNext/>", xml)

    # Kurze, ganz fett gesetzte Absätze = Zwischentitel -> zusammenhalten
    def keep_label(m: re.Match) -> str:
        """Hält eine fette Zwischenüberschrift auf derselben Seite wie den folgenden Inhalt."""
        p = m.group(0)
        if not re.match(r"<w:p><w:pPr\s*/?>(</w:pPr>)?", p) or "<w:keepNext/>" in p:
            return p
        runs = re.findall(r"<w:r>(.*?)</w:r>", p)
        text = "".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", p))
        if runs and all("<w:b/>" in r for r in runs) and len(text) < 70:
            stats["zusammenhalten"] += 1
            return re.sub(r"<w:pPr\s*/>|<w:pPr></w:pPr>", "<w:pPr><w:keepNext/></w:pPr>", p, count=1)
        return p

    xml = re.sub(r"<w:p>.*?</w:p>", keep_label, xml, flags=re.S)

    # Absatz direkt vor einer Tabelle bei der Tabelle halten
    def before_table(m: re.Match) -> str:
        """Hält den Absatz vor einer Tabelle auf derselben Seite wie die Tabelle."""
        p = m.group(1)
        if "<w:keepNext/>" not in p:
            p2 = re.sub(r"<w:pPr\s*/>|<w:pPr></w:pPr>", "<w:pPr><w:keepNext/></w:pPr>", p, count=1)
            if p2 == p:
                p2 = re.sub(r'(<w:pStyle w:val="[^"]+"/>)', r"\1<w:keepNext/>", p, count=1)
            if p2 != p:
                stats["zusammenhalten"] += 1
            p = p2
        return p + m.group(2)

    xml = re.sub(r"(<w:p>(?:(?!<w:p>).)*?</w:p>)(<w:tbl>)", before_table, xml, flags=re.S)

    # Tabellenzeilen nicht trennen
    xml = re.sub(r"<w:tr>(?!<w:trPr>)", "<w:tr><w:trPr><w:cantSplit/></w:trPr>", xml)
    xml = re.sub(r"<w:tr><w:trPr>(?!<w:cantSplit/>)", "<w:tr><w:trPr><w:cantSplit/>", xml)
    return xml, stats


def main() -> None:
    """Liest die Word-Datei, bereinigt sie und schreibt sie zurück."""
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "content" / "Leitfaden.docx"
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "out.docx"
        with zipfile.ZipFile(src) as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
            for item in zin.infolist():
                data = zin.read(item.filename)
                if item.filename == "word/document.xml":
                    xml, stats = process(data.decode("utf-8"))
                    data = xml.encode("utf-8")
                zout.writestr(item, data)
        shutil.copy(out, dst)
    print(f"OK  {dst}  ·  {stats['kontrollkaestchen']} Kontrollkästchen, "
          f"{stats['zusammenhalten']} Absätze zusammengehalten")


if __name__ == "__main__":
    main()
