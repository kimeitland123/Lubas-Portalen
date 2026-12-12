#!/bin/bash
# Lager opplastingspakken: to mapper som lastes opp til webhotellet med WinSCP.
#   lpp-app/   → hjemmemappen på webhotellet, ved siden av www (ikke offentlig)
#   intern/    → inn i www (blir https://eitlandgruppen.no/intern/)
#   nettside/  → innholdet inn i www (bare når NETTSIDE er satt)
# Bruk: bygg/pakk.sh [utmappe]
set -e
R="$(cd "$(dirname "$0")/.." && pwd)"; UT="${1:-$R/ut/opplasting}"
python3 "$R/bygg/bygg.py"
rm -rf "$UT"; mkdir -p "$UT/lpp-app" "$UT/intern"
cp -r "$R/server/app/lib" "$R/server/app/cli" "$R/server/app/innhold" "$R/server/app/migrasjoner" "$UT/lpp-app/"
cp "$R/server/app/bootstrap.php" "$R/server/app/vert.php" "$R/server/app/schema.sql" "$R/server/app/utlosere.sql" "$R/server/app/config.example.php" "$R/server/app/portal.html" "$R/server/app/portal.csp" "$R/server/app/klient.json" "$R/server/app/app.html" "$R/server/app/app.csp" "$R/server/app/.htaccess" "$UT/lpp-app/"
# 1.25.0: mappen kunder/ med veiledning og mal. Kundefilene (<kode>.php) har passord og lages bare på serveren.
mkdir -p "$UT/lpp-app/kunder"; cp "$R/server/app/kunder/LES-MEG.md" "$R/server/app/kunder/eksempel-kunde.txt" "$UT/lpp-app/kunder/"
cp "$R/server/public/index.php" "$R/server/public/api.php" "$R/server/public/oppsett.php" "$R/server/public/robots.txt" "$R/server/public/.htaccess" "$UT/intern/"
cp -r "$R/server/public/app" "$UT/intern/"
# Verktøy som bare lastes opp når de trengs (se DRIFT.md): gjenopprett.php og nullstill-admin.php, og mappen ovelse
# (en kopi av intern som bruker lpp-app-ovelse, til øvelsen i å legge tilbake en kopi).
mkdir -p "$UT/verktoy"; cp "$R/server/public/gjenopprett.php" "$R/server/public/nullstill-admin.php" "$UT/verktoy/"
cp -r "$UT/intern" "$UT/verktoy/ovelse"; cp "$R/server/public/gjenopprett.php" "$UT/verktoy/ovelse/"
sed -i "s#/../../lpp-app'#/../../lpp-app-ovelse'#" "$UT/verktoy/ovelse/"*.php "$UT/verktoy/ovelse/app/"*.php
grep -q "lpp-app-ovelse" "$UT/verktoy/ovelse/api.php" || { echo "Øvingsmappen peker ikke til lpp-app-ovelse"; exit 1; }
cp "$R/dokumentasjon/DRIFT.md" "$UT/DRIFT.md"
cp "$R/dokumentasjon/OPPLASTING.md" "$UT/LES-MEG-FØRST-OPPLASTING.md" 2>/dev/null || true
cp "$R/dokumentasjon/RESTART.md" "$UT/LES-MEG-FØRST-RESTART.md"
cp "$R/dokumentasjon/PILOTTEST.md" "$UT/TESTLISTE-PILOT.md"
cp "$R/dokumentasjon/EPOST-OPPSETT.md" "$UT/EPOST-OPPSETT.md"
# Nettsiden eitlandgruppen.no (ligger ikke i kildekoden): NETTSIDE=/sti/til/utpakket/nettside bygg/pakk.sh
if [ -n "${NETTSIDE:-}" ]; then mkdir -p "$UT/nettside"; cp -r "$NETTSIDE"/. "$UT/nettside/"; rm -rf "$UT/nettside/intern"; fi
( cd "$UT" && find . -type f ! -name SHA256SUMS.txt -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS.txt )
( cd "$UT/.." && rm -f "$(basename "$UT").zip" && zip -qr "$(basename "$UT").zip" "$(basename "$UT")" )
echo "Pakken er klar: $UT (og $(basename "$UT").zip)"
