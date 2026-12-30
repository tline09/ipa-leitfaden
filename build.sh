#!/usr/bin/env bash
# build.sh – erzeugt Webseite und PDF und testet beides.
# Aufruf im Projektordner:  ./build.sh
set -euo pipefail
cd "$(dirname "$0")"
python3 src/build_html.py
python3 src/print_pdf.py
cp content/Leitfaden.docx dist/Leitfaden_Pruefungsexpertinnen_IPA_ICT-Berufe_Bern.docx
python3 tests/smoke_test.py
# Prüfsummen für die Weitergabe (Echtheit prüfbar mit: sha256sum -c SHA256SUMS)
(cd dist && sha256sum IPA-Leitfaden_Pruefungsexpertinnen.html Leitfaden_Pruefungsexpertinnen_IPA_ICT-Berufe_Bern.pdf Leitfaden_Pruefungsexpertinnen_IPA_ICT-Berufe_Bern.docx > SHA256SUMS)
echo "OK  dist/SHA256SUMS"
