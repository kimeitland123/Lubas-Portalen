#!/bin/bash
# Lager driftspakken: kundenes portaler, adskilt fra testmiljøet. Samme kode og versjon som opplastingspakken.
#   lpp-app-drift/  → hjemmemappen på webhotellet, ved siden av www og lpp-app (ikke offentlig)
#   drift/          → inn i www. Kundenes adresser (for eksempel k1.eitlandgruppen.no) peker hit.
#   verktoy/        → gjenopprett.php og nullstill-admin.php for drift. Lastes bare opp når de trengs.
# Testmiljøet (www/intern og lpp-app) berøres ikke. En ny versjon lastes først opp til testmiljøet, og til drift når den er klarert.
# Bruk: bygg/driftspakke.sh [utmappe]   Se dokumentasjon/NY-KUNDE.md.
set -e
R="$(cd "$(dirname "$0")/.." && pwd)"; UT="${1:-$R/ut/drift}"; TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
bash "$R/bygg/pakk.sh" "$TMP/opplasting" >/dev/null
rm -rf "$UT"; mkdir -p "$UT/verktoy"
cp -r "$TMP/opplasting/lpp-app" "$UT/lpp-app-drift"
cp "$R/bygg/drift/config.example.php" "$UT/lpp-app-drift/config.example.php"
cp -r "$TMP/opplasting/intern" "$UT/drift"
cp "$R/server/public/gjenopprett.php" "$R/server/public/nullstill-admin.php" "$UT/verktoy/"
# Alle sidene peker til lpp-app-drift, aldri til testmiljøets lpp-app.
sed -i "s#/lpp-app'#/lpp-app-drift'#" "$UT/drift/"*.php "$UT/drift/app/"*.php "$UT/verktoy/"*.php
for f in "$UT/drift/"*.php "$UT/drift/app/"*.php "$UT/verktoy/"*.php; do
  grep -q "lpp-app-drift'" "$f" || { echo "$f peker ikke til lpp-app-drift"; exit 1; }
done
# Snarveiene til testmiljøet hører ikke hjemme i drift.
sed -i '/lubas\\.eitlandgruppen\\.no/,+1d; /heli\\.eitlandgruppen\\.no/,+1d; /heli\/?\$/d; /^  # .*[Tt]estmiljøet\|heli/d' "$UT/drift/.htaccess"
grep -q "RewriteRule ^ - \[F\]" "$UT/drift/.htaccess" || { echo "drift/.htaccess mangler sperren for andre filer"; exit 1; }
! grep -qi "eitlandgruppen.no/intern\|heli" "$UT/drift/.htaccess" || { echo "drift/.htaccess har fortsatt snarveier til testmiljøet"; exit 1; }
cp "$R/dokumentasjon/NY-KUNDE.md" "$UT/LES-MEG-FØRST-NY-KUNDE.md"
cp "$R/dokumentasjon/DRIFT.md" "$R/dokumentasjon/EPOST-OPPSETT.md" "$UT/"
( cd "$UT" && find . -type f ! -name SHA256SUMS.txt -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS.txt )
( cd "$UT/.." && rm -f "$(basename "$UT").zip" && zip -qr "$(basename "$UT").zip" "$(basename "$UT")" )
echo "Driftspakken er klar: $UT (og $(basename "$UT").zip)"
