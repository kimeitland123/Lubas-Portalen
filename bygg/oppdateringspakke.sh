#!/bin/bash
# Lager en versjonert oppdateringspakke for en portal som er i bruk.
#   ny/       filene i den nye versjonen (lastes opp i rekkefølgen i OPPDATERING.md)
#   tilbake/  de samme filene fra forrige versjon (veien tilbake). FORRIGE = - lager ingen tilbake/,
#             for når det er ukjent hvilken versjon som kjører. Da er veien tilbake kopien Liam laster ned først.
#   ekstra/   www/intern/.htaccess fra denne versjonen. Lastes opp bare når OPPDATERING.md sier det.
# config.php, oppsett.php og mappen data er aldri med. Data røres ikke.
# Bruk: bygg/oppdateringspakke.sh VERSJON FORRIGE   (for eksempel 1.1.0 v1.0.0, en commit, eller -)
set -e
R="$(cd "$(dirname "$0")/.." && pwd)"
VER="${1:?Oppgi versjon, for eksempel 1.1.0}"; FORRIGE="${2:?Oppgi forrige versjon (tagg eller commit)}"
NAVN="LuBaS-$VER-oppdatering"; UT="$R/ut/$NAVN"
[ -z "$(git -C "$R" status --porcelain -- kilde server bygg)" ] || { echo "Uinnsjekkede endringer. Sjekk inn først."; exit 1; }
grep -q "const VER = 'LuBaS $VER " "$R/kilde/portal.js" || { echo "VER i kilde/portal.js er ikke $VER."; exit 1; }

kopier() { # $1 = kildemappe (repo), $2 = mål
  local S="$1/server"; mkdir -p "$2/lpp-app" "$2/intern"
  cp -r "$S/app/lib" "$S/app/cli" "$2/lpp-app/"
  [ -d "$S/app/migrasjoner" ] && cp -r "$S/app/migrasjoner" "$2/lpp-app/"
  [ -d "$S/app/innhold" ] && cp -r "$S/app/innhold" "$2/lpp-app/"
  cp "$S/app/bootstrap.php" "$S/app/schema.sql" "$S/app/portal.html" "$S/app/portal.csp" "$S/app/klient.json" "$2/lpp-app/"
  # 1.26.0: adressekontroll og mappen kunder (bare veiledning og mal; kundefilene lages på serveren)
  [ -f "$S/app/vert.php" ] && cp "$S/app/vert.php" "$2/lpp-app/"
  [ -d "$S/app/kunder" ] && { mkdir -p "$2/lpp-app/kunder"; cp "$S/app/kunder/LES-MEG.md" "$S/app/kunder/eksempel-kunde.txt" "$2/lpp-app/kunder/"; }
  cp "$S/public/api.php" "$S/public/index.php" "$2/intern/"
  # LuBaS APP fra 1.11.0
  [ -f "$S/app/app.html" ] && cp "$S/app/app.html" "$S/app/app.csp" "$2/lpp-app/"
  [ -d "$S/public/app" ] && cp -r "$S/public/app" "$2/intern/"
  return 0
}

python3 "$R/bygg/bygg.py" >/dev/null
rm -rf "$UT"; mkdir -p "$UT"
kopier "$R" "$UT/ny"

mkdir -p "$UT/ekstra/intern"; cp "$R/server/public/.htaccess" "$UT/ekstra/intern/.htaccess"

if [ "$FORRIGE" != "-" ]; then
  TMP="$(mktemp -d)"; trap 'git -C "$R" worktree remove --force "$TMP/forrige" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
  git -C "$R" worktree add --detach "$TMP/forrige" "$FORRIGE" >/dev/null 2>&1
  python3 "$TMP/forrige/bygg/bygg.py" >/dev/null
  kopier "$TMP/forrige" "$UT/tilbake"
  rm -rf "$UT/tilbake/lpp-app/migrasjoner" # migrasjonene blir liggende; databasen er bare utvidet
  FORRIGE_TEKST="$FORRIGE ($(git -C "$R" rev-parse --short "$FORRIGE"))"
else
  FORRIGE_TEKST="ikke med (veien tilbake er kopien du laster ned før opplastingen)"
fi

DB=$(ls "$R/server/app/migrasjoner"/[0-9][0-9][0-9]-*.sql 2>/dev/null | sed 's#.*/##; s/-.*//' | sort | tail -1 | sed 's/^0*//')
cat > "$UT/VERSJON.txt" <<EOF
LuBaS $VER
Bygget fra commit $(git -C "$R" rev-parse --short HEAD) ($(git -C "$R" log -1 --format=%cs))
Forrige versjon (tilbake/): $FORRIGE_TEKST
Databaseversjon etter oppdateringen: ${DB:-1}
EOF
cp "$R/dokumentasjon/oppdatering/$VER/"*.md "$UT/"
cp "$R/dokumentasjon/EPOST-OPPSETT.md" "$UT/EPOST-OPPSETT.md"
cp "$R/dokumentasjon/DRIFT.md" "$UT/DRIFT.md"
cp "$R/dokumentasjon/PILOTTEST.md" "$UT/TESTLISTE-PILOT.md"
if [ -f "$UT/OPPDATERING.md" ] && ! grep -q "EPOST-OPPSETT" "$UT/OPPDATERING.md"; then
  printf '\n## Sett opp e-post\n\nEr e-post ikke satt opp ennå, følger du `EPOST-OPPSETT.md` i denne pakken når oppdateringen virker. Det avsluttes med en testmelding.\n' >> "$UT/OPPDATERING.md"
fi
( cd "$UT" && find . -type f ! -name SHA256SUMS.txt -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS.txt )
( cd "$UT/.." && rm -f "$NAVN.zip" && zip -qr "$NAVN.zip" "$NAVN" )
echo "Pakken er klar: $UT.zip"
