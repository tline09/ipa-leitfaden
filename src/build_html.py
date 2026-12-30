#!/usr/bin/env python3
"""
build_html.py – erzeugt die Webseite des IPA-Leitfadens aus der Word-Quelle.

Ablauf
  1. content/Leitfaden.docx  --(pandoc)-->  HTML-Fragment + Bilder
  2. Fragment aufbereiten: Abschnitte, Checklisten, Tabellen, Bilder (base64)
  3. Checklistenpunkte mit festen Nummern versehen (assets/checklist-ids.json)
  4. Alles in src/template.html einsetzen  -->  dist/IPA-Leitfaden_Pruefungsexpertinnen.html

Aufruf (im Projektordner):
  python3 src/build_html.py

Abhängigkeiten: Python 3.9+, pandoc (2.x oder 3.x). Keine Python-Pakete nötig.
"""
from __future__ import annotations

import base64
import difflib
import hashlib
import html as htmllib
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

# ---------------------------------------------------------------------------
# Konfiguration
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parent.parent
SOURCE_DOCX = ROOT / "content" / "Leitfaden.docx"
TEMPLATE = ROOT / "src" / "template.html"
STYLES = ROOT / "src" / "styles.css"
SCRIPT = ROOT / "src" / "app.js"
FONTS_CSS = ROOT / "assets" / "fonts.css"
ID_MAP = ROOT / "assets" / "checklist-ids.json"
ROLE_MAP = ROOT / "assets" / "checklist-roles.json"
FEEDBACK_MAP = ROOT / "assets" / "validation-feedback.json"
BERUF_ITEMS = ROOT / "assets" / "checklist-berufe.json"
ROLES = ("VEX", "HEX", "NEX")
LEGACY_IDS = ROOT / "assets" / "legacy-ids-v1.2.json"
CHANGELOG = ROOT / "CHANGELOG.md"
OUTPUT = ROOT / "dist" / "IPA-Leitfaden_Pruefungsexpertinnen.html"

# Ähnlichkeit (0..1), ab der ein umformulierter Checklistenpunkt seine
# bisherige Nummer behält. Siehe docs/WARTUNG.md, Abschnitt «Feste Nummern».
SIMILARITY_KEEP_ID = 0.75

# Gruppierung der Abschnitte in der Navigation. Die Schlüssel sind die
# Abschnitts-IDs, die aus den Überschriften (Heading 2) im Word entstehen.
NAV_GROUPS = {
    "Überblick": ["so-laeuft-eine-ipa"],
    "Ablauf": ["schritt-0-vorbereitung", "schritt-1-validierung", "schritt-2-kontakt-und-termine",
               "schritt-3-erstbesuch", "schritt-4-zweitbesuch",
               "schritt-5-dokumentation-lesen-und-vorbereiten",
               "schritt-6-praesentation-bewertung-feedback", "schritt-7-abrechnung-und-abschluss"],
    "Nachschlagen": ["bewertung-und-kriterien", "zwischenfaelle", "dokumente", "abkuerzungen"],
}

# Nachschlageteile: starten zugeklappt und lassen sich per Klick öffnen.
# Die Browsersuche (Ctrl+F) findet ihren Inhalt trotzdem und klappt sie auf.
COLLAPSED = {"bewertung-und-kriterien", "zwischenfaelle", "dokumente", "abkuerzungen"}

# Berufsspezifische Inhalte. Absätze, Aufzählungen, Tabellenzeilen und Checklistenpunkte,
# die im Word mit fettem «Informatik:» oder «EDB:» beginnen, gelten nur für diesen Beruf
# (data-beruf). Die Webseite zeigt nur die Angaben für den Beruf der aktiven IPA; der
# Vorsatz selbst erscheint nur, wenn alle Berufe sichtbar sind (PDF, «Alle Berufe anzeigen»).
# Ganze Abschnitte lassen sich weiterhin mit BERUF_SECTIONS einem Beruf zuordnen;
# BERUF_PARTIAL zeigt bei gemischten Abschnitten einen Hinweis. Siehe docs/WARTUNG.md, «Berufe».
INF = "inf-pe inf-ae"   # beide Fachrichtungen Informatiker:in EFZ
BERUF_PREFIX = {"Informatik": INF, "EDB": "edb"}
PREFIX_RE = re.compile(r"^\s*<strong>(Informatik|EDB):\s*</strong>\s*")
BERUF_SECTIONS: dict = {}
BERUF_PARTIAL: dict = {}

# Abschnitt «Inhalt» aus dem Word wird auf der Webseite durch die
# Seitennavigation ersetzt; sein erster Absatz wird zum Einleitungssatz.
TOC_SECTION_TITLE = "Inhalt"

# Abschnitt mit dem Abkürzungsverzeichnis (Quelle für die Erklärungen beim Darüberfahren)
ABBR_SECTION = "abkuerzungen"


# ---------------------------------------------------------------------------
# Hilfsfunktionen
# ---------------------------------------------------------------------------
def slug(text: str) -> str:
    """Überschrift -> stabile Abschnitts-ID (ohne Umlaute, nur a-z0-9-)."""
    t = text.lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        t = t.replace(a, b)
    t = re.sub(r"[^a-z0-9]+", "-", t)
    return t.strip("-")


def plain(fragment: str) -> str:
    """HTML-Fragment -> normalisierter Klartext."""
    text = htmllib.unescape(re.sub(r"<[^>]+>", "", fragment))
    return re.sub(r"\s+", " ", text).strip()


def legacy_id(section_id: str, text: str) -> str:
    """Kennung, wie sie bis Version 1.2 aus dem Text berechnet wurde."""
    return section_id[:12] + "-" + hashlib.sha1(text.encode()).hexdigest()[:10]


def run_pandoc(docx: Path, media_dir: Path) -> str:
    """Wandelt das Word-Dokument mit pandoc in HTML um und legt die Bilder in media_dir ab."""
    try:
        res = subprocess.run(
            ["pandoc", str(docx), "-t", "html5", "--wrap=none",
             f"--extract-media={media_dir}"],
            check=True, capture_output=True, text=True)
    except FileNotFoundError:
        sys.exit("Fehler: pandoc ist nicht installiert (https://pandoc.org/installing.html).")
    return res.stdout


def changelog_html() -> str:
    """Liest CHANGELOG.md und erzeugt die Liste für den Versionsblock."""
    if not CHANGELOG.exists():
        return ""
    items, current = [], None
    for line in CHANGELOG.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^## \[(.+?)\]", line)
        if m:
            current = [m.group(1), []]
            items.append(current)
        elif current and line.startswith("- "):
            current[1].append(line[2:].strip())
    lis = "".join(
        f"<li>{htmllib.escape(v)}: {htmllib.escape(' · '.join(points))}</li>"
        for v, points in items if v.lower() != "unveröffentlicht")
    return f"<ul>{lis}</ul>"


def read_version() -> tuple[str, str]:
    """Version und Datum der neusten Version aus CHANGELOG.md."""
    months = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli",
              "August", "September", "Oktober", "November", "Dezember"]
    for line in CHANGELOG.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^## \[(\d+\.\d+(?:\.\d+)?)\] – (\d{4})-(\d{2})-(\d{2})", line)
        if m:
            v, y, mo, d = m.groups()
            return v, f"{int(d)}. {months[int(mo) - 1]} {y}"
    sys.exit("Fehler: Keine Version in CHANGELOG.md gefunden (Format: ## [1.3] – 2026-10-05).")


# ---------------------------------------------------------------------------
# Feste Nummern für Checklistenpunkte
# ---------------------------------------------------------------------------
class IdRegistry:
    """
    Vergibt jedem Checklistenpunkt eine feste Nummer (c001, c002, ...).

    - Gleicher Text      -> gleiche Nummer.
    - Leicht geänderter Text im selben Abschnitt -> bisherige Nummer
      (Ähnlichkeit >= SIMILARITY_KEEP_ID). Wird im Bericht gemeldet.
    - Neuer Punkt        -> nächste freie Nummer.
    - Gelöschter Punkt   -> Nummer wird nie wieder vergeben.
    """

    def __init__(self, path: Path):
        """Lädt die festen Nummern aus assets/checklist-ids.json."""
        self.path = path
        self.map = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        self.by_text = {(v["abschnitt"], v["text"]): k for k, v in self.map.items()}
        self.used: set[str] = set()
        self.report: list[str] = []

    def _next_free(self) -> str:
        """Nächste freie Nummer (c001, c002 …); entfernte Nummern werden nie neu vergeben."""
        n = max([int(k[1:]) for k in self.map] + [0]) + 1
        return f"c{n:03d}"

    def get(self, section: str, text: str) -> str:
        """Nummer eines Checklistenpunkts: bestehend, wenn Abschnitt und Text übereinstimmen, sonst neu."""
        key = (section, text)
        if key in self.by_text and self.by_text[key] not in self.used:
            cid = self.by_text[key]
        else:
            # Bestes ungenutztes Gegenstück im selben Abschnitt suchen
            best, score = None, 0.0
            for k, v in self.map.items():
                if k in self.used or v["abschnitt"] != section:
                    continue
                r = difflib.SequenceMatcher(None, v["text"], text).ratio()
                if r > score:
                    best, score = k, r
            if best and score >= SIMILARITY_KEEP_ID:
                cid = best
                self.report.append(f"  geändert  {cid} ({score:.0%} ähnlich): {text[:70]}")
            else:
                cid = self._next_free()
                self.report.append(f"  neu       {cid}: {text[:70]}")
            self.map[cid] = {"abschnitt": section, "text": text}
        self.map[cid]["text"] = text
        self.used.add(cid)
        return cid

    def save(self) -> None:
        """Schreibt die Nummern zurück und meldet neue, geänderte und entfernte Punkte."""
        for k in sorted(set(self.map) - self.used):
            self.report.append(f"  entfernt  {k}: {self.map[k]['text'][:70]} (Nummer bleibt reserviert)")
            self.map[k]["entfernt"] = True
        self.path.write_text(json.dumps(dict(sorted(self.map.items())), indent=1, ensure_ascii=False),
                             encoding="utf-8")


# ---------------------------------------------------------------------------
# Aufbereitung des pandoc-HTML
# ---------------------------------------------------------------------------
# Grafiken, die auf der Webseite als SVG eingebettet werden (folgen dem Dunkelmodus).
# Schlüssel = Anfang der Bildunterschrift im Word; erzeugt mit src/make_figures.py.
INLINE_FIGURES = {"Mindmap": "mindmap.svg", "Zeitstrahl einer IPA": "zeitstrahl.svg",
                  "Präsentationstermin": "praesentation.svg"}


def embed_images(src: str, media_dir: Path) -> str:
    """<img> aus pandoc -> <figure>: bekannte Grafiken als SVG, sonst PNG als data:-URI."""
    def figure(m: re.Match) -> str:
        """Ersetzt ein Bild durch eine Grafik: bekannte Grafiken als SVG (Dunkelmodus), sonst PNG als data:-URI."""
        alt = m.group(2)
        for prefix, fname in INLINE_FIGURES.items():
            f = ROOT / "assets" / "figures" / fname
            if alt.startswith(prefix) and f.exists():
                svg = f.read_text(encoding="utf-8").replace(
                    "<svg ", f'<svg role="img" aria-label="{htmllib.escape(alt, quote=True)}" ', 1)
                return f"<figure>{svg}<figcaption>{alt}</figcaption></figure>"
        path = Path(m.group(1))
        if not path.is_absolute():
            path = media_dir / path
        data = base64.b64encode(path.read_bytes()).decode()
        alt = m.group(2)
        return (f'<figure><img src="data:image/png;base64,{data}" alt="{alt}"/>'
                f"<figcaption>{alt}</figcaption></figure>")

    # Nur Bilder ersetzen, die noch nicht eingebettet sind (src beginnt nicht mit «data:»)
    src = re.sub(r'<p><img src="(?!data:)([^"]+)"[^>]*alt="([^"]*)"[^>]*/></p>', figure, src)
    src = re.sub(r'<img src="(?!data:)([^"]+)"[^>]*alt="([^"]*)"[^>]*/>', figure, src)
    # Im Word steht unter jedem Bild nochmals die Bildunterschrift als Absatz -> entfernen
    src = re.sub(r"(<figcaption>[^<]*</figcaption></figure>)\s*<p>[^<]*</p>", r"\1", src)
    return src


def load_roles() -> dict:
    """Rollen je Checklistenpunkt; Einträge mit «_» am Anfang sind Kommentare."""
    if not ROLE_MAP.exists():
        return {}
    data = json.loads(ROLE_MAP.read_text(encoding="utf-8"))
    return {k: v for k, v in data.items() if not k.startswith("_")}


ROLE_TABLE: dict = {}
FEEDBACK_TABLE: dict = {}
BERUF_ITEM_TABLE: dict = {}


def load_feedback() -> dict:
    """Textbausteine für die Rückmeldung zur Validierung; «_»-Einträge sind Kommentare."""
    if not FEEDBACK_MAP.exists():
        return {}
    data = json.loads(FEEDBACK_MAP.read_text(encoding="utf-8"))
    return {k: v for k, v in data.items() if not k.startswith("_")}


def read_abbreviations(sections) -> dict:
    """Abkürzung -> Bedeutung aus der Tabelle im Abschnitt «Abkürzungen».
    Kombinierte Einträge («HK, HKB») werden aufgeteilt, Bereiche («K1–K6») weggelassen."""
    body = next((b for sid, _, b in sections if sid == ABBR_SECTION), "")
    result = {}
    for k, v in re.findall(r"<tr[^>]*>\s*<td[^>]*>(.*?)</td>\s*<td[^>]*>(.*?)</td>", body, flags=re.S):
        keys, meaning = plain(k), plain(v)
        if "–" in keys or "&" in keys:
            continue
        parts = [x.strip() for x in keys.split(",")]
        means = [x.strip() for x in meaning.split(",", len(parts) - 1)] if len(parts) > 1 else [meaning]
        if len(parts) > 1 and len(means) != len(parts):
            means = [meaning] * len(parts)
        for key, m in zip(parts, means):
            if key:
                result[key] = m
    return result


ABBR_SKIP_TAGS = {"b", "abbr", "a", "h2", "h3", "button", "script", "style", "figcaption", "th", "svg"}  # svg: Grafiken unverändert lassen


def mark_abbreviations(body: str, abbrs: dict) -> str:
    """Markiert das erste Vorkommen jeder Abkürzung im Abschnitt mit <abbr>.
    Nur in Textknoten, nie in Attributen, Überschriften, Links oder Tabellenköpfen."""
    if not abbrs:
        return body
    pattern = re.compile(r"(?<![\w\-])(" + "|".join(sorted(map(re.escape, abbrs), key=len, reverse=True)) + r")(?![\w\-])")
    seen, out, skip = set(), [], 0
    for token in re.split(r"(<[^>]+>)", body):
        if token.startswith("<"):
            m = re.match(r"<(/?)(\w+)", token)
            if m and m.group(2).lower() in ABBR_SKIP_TAGS and not token.endswith("/>"):
                skip += -1 if m.group(1) else 1
            out.append(token)
            continue
        if skip > 0 or not token.strip():
            out.append(token)
            continue
        def repl(m):
            """Setzt die Erklärung einer Abkürzung als <abbr> ein, nur beim ersten Vorkommen im Abschnitt."""
            key = m.group(1)
            if key in seen:
                return key
            seen.add(key)
            return f'<abbr title="{htmllib.escape(abbrs[key], quote=True)}" tabindex="0">{key}</abbr>'
        out.append(pattern.sub(repl, token))
    return "".join(out)


def convert_section(sid: str, body: str, ids: IdRegistry) -> str:
    """Baut einen Abschnitt zusammen: Zwischentitel, Checklisten mit festen Nummern, Rollen, Berufen und Textbausteinen."""
    # Fett gesetzte Einzelzeilen sind im Word Zwischentitel -> <h3>
    body = re.sub(r"<p><strong>([^<]{1,80})</strong></p>", r"<h3>\1</h3>", body)

    # Aufeinanderfolgende «☐ …»-Absätze -> eine Checkliste
    def checklist(m: re.Match) -> str:
        """Macht aus einer Word-Kontrollkästchenliste eine Checkliste mit Nummer, Rollen und Beruf."""
        items = re.findall(r"<p>☐\s*(.*?)</p>", m.group(0), flags=re.S)
        lis = []
        for item in items:
            cid = ids.get(sid, plain(item))
            roles = ROLE_TABLE.get(cid, list(ROLES))
            unknown = set(roles) - set(ROLES)
            if unknown:
                sys.exit(f"Fehler: Unbekannte Rolle {unknown} bei {cid} in assets/checklist-roles.json")
            bi = BERUF_ITEM_TABLE.get(cid)
            pm = PREFIX_RE.match(item)
            if pm:   # «Informatik:» bzw. «EDB:» am Anfang bestimmt den Beruf
                bi = BERUF_PREFIX[pm.group(1)].split()
                item = f'<b class="btag">{pm.group(1)}:</b> ' + item[pm.end():]
            bi_attr = f' data-beruf="{" ".join(bi)}"' if bi else ""
            fb = FEEDBACK_TABLE.get(cid)
            fb_attr = f' data-fb="{htmllib.escape(fb, quote=True)}"' if fb else ""
            lis.append(f'<li data-roles="{" ".join(roles)}"{bi_attr}{fb_attr}><label><input type="checkbox" data-id="{cid}">'
                       f'<span>{item}</span></label></li>')
        return '<ul class="checklist">' + "".join(lis) + "</ul>"

    body = re.sub(r"(?:<p>☐.*?</p>\s*)+", checklist, body, flags=re.S)

    # Absätze, Aufzählungspunkte und Tabellenzeilen mit «Informatik:» bzw. «EDB:» -> data-beruf
    def tag_beruf(m: re.Match) -> str:
        """Kennzeichnet ein Element mit Berufsvorsatz und setzt den Vorsatz als ausblendbare Marke."""
        return (f'<{m.group(1)} data-beruf="{BERUF_PREFIX[m.group(3)]}">{m.group(2)}'
                f'<b class="btag">{m.group(3)}:</b> ')
    body = re.sub(r"<(p|li|tr)(?: class=\"[^\"]*\")?>(\s*(?:<td>|<p>)?\s*)<strong>(Informatik|EDB):\s*</strong>\s*", tag_beruf, body)

    # Tabellen: Spaltenbreiten von pandoc entfernen, für Scrollen auf dem Handy umhüllen
    body = re.sub(r"<colgroup>.*?</colgroup>", "", body, flags=re.S)
    # Tabellen mit 5 oder mehr Spalten erhalten die Klasse «wide» (Mindestbreite pro Spalte)
    def wrap(m: re.Match) -> str:
        """Umschliesst jede Tabelle mit einem scrollbaren Rahmen; breite Tabellen (ab 5 Spalten) dürfen über die Lesespalte hinausragen."""
        head = re.search(r"<tr[^>]*>(.*?)</tr>", m.group(0), flags=re.S)
        cols = len(re.findall(r"<t[hd][ >]", head.group(1))) if head else 0
        if cols >= 5:   # breite Tabelle: darf über die Lesespalte hinausragen
            return '<div class="table-wrap wide-wrap"><table class="wide">' + m.group(0)[m.group(0).index(">") + 1:]
        return '<div class="table-wrap"><table>' + m.group(0)[m.group(0).index(">") + 1:]
    body = re.sub(r"<table[^>]*>.*?</table>", wrap, body, flags=re.S)
    body = body.replace("</table>", "</table></div>")
    body = re.sub(r' class="(odd|even|header)"', "", body)
    return body


def main() -> None:
    """Führt alle Schritte aus: Word lesen, Abschnitte bauen, Vorlage füllen, HTML schreiben."""
    for f in (SOURCE_DOCX, TEMPLATE, STYLES, SCRIPT, FONTS_CSS, CHANGELOG):
        if not f.exists():
            sys.exit(f"Fehler: Datei fehlt: {f.relative_to(ROOT)}")

    version, stand = read_version()
    with tempfile.TemporaryDirectory() as tmp:
        media = Path(tmp)
        src = run_pandoc(SOURCE_DOCX, media)
        src = embed_images(src, media)

    # Titel und Stand-Zeile stehen in der Vorlage, nicht im Inhalt
    src = re.sub(r"<h1[^>]*>.*?</h1>\s*<p>Stand.*?</p>", "", src, flags=re.S)

    parts = re.split(r"(<h2[^>]*>.*?</h2>)", src)
    sections = []
    for i in range(1, len(parts), 2):
        title = plain(parts[i])
        sections.append((slug(title), title, parts[i + 1]))

    intro = ""
    if any(t == TOC_SECTION_TITLE for _, t, _ in sections):
        toc_body = next(b for _, t, b in sections if t == TOC_SECTION_TITLE)
        m = re.search(r"<p>(.*?)</p>", toc_body)
        intro = m.group(1) if m else ""
        sections = [s for s in sections if s[1] != TOC_SECTION_TITLE]

    known = {s[0] for s in sections}
    for k in (COLLAPSED | set(BERUF_SECTIONS) | set(BERUF_PARTIAL)) - known:
        sys.exit(f"Fehler: Abschnitt «{k}» aus COLLAPSED fehlt im Word.")
    for group, keys in NAV_GROUPS.items():
        for k in keys:
            if k not in known:
                sys.exit(f"Fehler: Abschnitt «{k}» aus NAV_GROUPS fehlt im Word "
                         f"(Überschrift umbenannt?). Vorhanden: {sorted(known)}")
    unassigned = known - {k for keys in NAV_GROUPS.values() for k in keys}
    if unassigned:
        print(f"Warnung: Abschnitte ohne Navigationsgruppe: {sorted(unassigned)}")

    abbrs = read_abbreviations(sections)
    ids = IdRegistry(ID_MAP)
    ROLE_TABLE.update(load_roles())
    FEEDBACK_TABLE.update(load_feedback())
    if BERUF_ITEMS.exists():
        BERUF_ITEM_TABLE.update({k: v for k, v in json.loads(BERUF_ITEMS.read_text(encoding='utf-8')).items() if not k.startswith('_')})
    titles, body_html = {}, ""
    for sid, title, body in sections:
        titles[sid] = title
        content = convert_section(sid, body, ids)
        if sid != ABBR_SECTION:
            content = mark_abbreviations(content, abbrs)
        step = re.match(r"Schritt (\d):\s*(.*)", title)
        head = (f'<h2><span class="stepno" aria-hidden="true">{step.group(1)}</span>'
                f'<span class="sec-title">Schritt {step.group(1)}: {step.group(2)}</span></h2>') if step \
            else f'<h2><span class="sec-title">{title}</span></h2>'
        if sid in COLLAPSED:
            head = (f'<h2><button type="button" class="sec-toggle" aria-expanded="false" aria-controls="{sid}-body">'
                    f'<span class="sec-title">{title}</span><span class="sec-toggle-hint">Zum Nachschlagen · aufklappen</span>'
                    f"</button></h2>")
        tools = ""
        if 'class="checklist"' in content:
            tools = (f'<div class="sec-tools"><span class="sec-count" data-for="{sid}"></span>'
                     f'<button type="button" class="link-btn" data-reset="{sid}">Häkchen im Abschnitt zurücksetzen</button>'
                     f'<span class="print-pair">Abschnitt drucken: '
                     f'<button type="button" class="link-btn" data-print="{sid}" data-mode="blank">leer</button> '
                     f'<button type="button" class="link-btn" data-print="{sid}" data-mode="checked">mit Häkchen</button>'
                     f"</span></div>")
        cls = "sec step" if step else "sec"
        battr = (f' data-beruf="{BERUF_SECTIONS[sid]}"' if sid in BERUF_SECTIONS else "") + \
                (f' data-beruf-teil="{BERUF_PARTIAL[sid]}"' if sid in BERUF_PARTIAL else "")
        if sid in COLLAPSED:
            body_html += (f'<section id="{sid}" class="sec collapsible is-collapsed"{battr}>{head}'
                          f'<div class="sec-body" id="{sid}-body" hidden="until-found">{tools}{content}</div></section>\n')
        else:
            body_html += f'<section id="{sid}" class="{cls}"{battr}>{head}{tools}{content}</section>\n'

    nav = ""
    for group, keys in NAV_GROUPS.items():
        nav += f'<p class="nav-group">{group}</p><ol class="nav-list">'
        for k in keys:
            st = re.match(r"Schritt (\d):\s*(.*)", titles[k])
            label = f'<span class="nav-no">{st.group(1)}</span>{st.group(2)}' if st else titles[k]
            nav += (f'<li><a href="#{k}" data-nav="{k}"><span class="nav-label">{label}</span>'
                    f'<span class="nav-prog" data-prog="{k}"></span></a></li>')
        nav += "</ol>"
    print_toc = "<ol>" + "".join(f"<li>{titles[k]}</li>" for keys in NAV_GROUPS.values() for k in keys) + "</ol>"

    # Alte Kennungen (bis 1.2) -> feste Nummern, damit gespeicherte Häkchen erhalten bleiben
    legacy = json.loads(LEGACY_IDS.read_text(encoding="utf-8")) if LEGACY_IDS.exists() else {}

    # Gerüst, Gestaltung und Logik zusammenfügen; danach die übrigen Platzhalter ersetzen
    out = TEMPLATE.read_text(encoding="utf-8")
    for key, f in (("{{STYLES}}", STYLES), ("{{SCRIPT}}", SCRIPT)):
        if key not in out:
            sys.exit(f"Fehler: Platzhalter {key} fehlt in src/template.html")
        out = out.replace(key, f.read_text(encoding="utf-8"))
    replacements = {
        "{{FONTS}}": FONTS_CSS.read_text(encoding="utf-8"),
        "{{MIGRATE}}": json.dumps(legacy, ensure_ascii=False),
        "{{CHANGELOG}}": changelog_html(),
        "{{VERSION}}": version,
        "{{STAND}}": stand,
        "{{NAV}}": nav,
        "{{INTRO}}": intro,
        "{{PRINTTOC}}": print_toc,
        "{{BODY}}": body_html,   # zuletzt: enthält Nutzertext
    }
    for key, value in replacements.items():
        if key not in out:
            sys.exit(f"Fehler: Platzhalter {key} fehlt in src/template.html")
        out = out.replace(key, value)

    ids.save()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(out, encoding="utf-8")

    n = out.count('class="checklist"')
    items = len(re.findall(r'data-id="c\d+"', out))
    print(f"OK  {OUTPUT.relative_to(ROOT)}  ·  Version {version}  ·  {len(sections)} Abschnitte, "
          f"{n} Checklisten, {items} Punkte  ·  {len(out) // 1024} KB")
    if ids.report:
        print("Änderungen an Checklistenpunkten:")
        print("\n".join(ids.report))


if __name__ == "__main__":
    main()
