#!/bin/bash
# Kjører testene for nettversjonen mot en tom lokal testdatabase (MariaDB/MySQL) og PHPs innebygde webserver.
# Krever: php (8.2+) med pdo_mysql og curl, mariadb-klient, node. Bruk: test/kjor-tester.sh
set -u
D="$(cd "$(dirname "$0")" && pwd)"; R="$D/.."; RC=0
DB="${LPP_TEST_DB:-lpp_test}"
# Testoppsett (bare for lokal test; databasebrukeren lpp finnes bare i testdatabasen på denne maskinen).
export LPP_CONFIG=/tmp/lpp-test-config.php
cat > $LPP_CONFIG <<CFG
<?php return ['db_dsn'=>'mysql:host=localhost;dbname=$DB;charset=utf8mb4','db_user'=>'lpp','db_pass'=>'lokaltest-bare-her','base_path'=>'/','data_dir'=>'/tmp/lpp-data','totp_issuer'=>'LPP test','secure_cookies'=>false,'idle_minutes'=>60,'max_hours'=>12,'allow_clear'=>true,'max_upload'=>5242880];
CFG
mariadb -uroot -e "CREATE USER IF NOT EXISTS 'lpp'@'localhost' IDENTIFIED BY 'lokaltest-bare-her'; GRANT ALL ON $DB.* TO 'lpp'@'localhost';" || exit 1; PORT="${LPP_PORT:-8099}"; export LPP_URL="http://127.0.0.1:$PORT"
mariadb -uroot -e "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" || exit 1
rm -rf /tmp/lpp-data
php "$R/server/app/cli/installer.php" >/dev/null || exit 1
OUT=$(php "$R/server/app/cli/opprett-master-admin.php" systemeier@test.no "Systemeier Test") || exit 1
PW=$(echo "$OUT" | sed -n 's/.*(vises bare nå): //p')
# Et lite oppsett som svarer som api.met.no (METAR og TAF), så testene ikke går ut på nettet.
mkdir -p /tmp/lpp-met && printf 'ENZZ 110650Z 27010KT 9999 FEW020 M02/M05 Q1012=\nENZZ 110720Z 27012KT 9999 SCT020 M02/M05 Q1012=\n' > /tmp/lpp-met/metar.txt && printf 'TAF ENZZ 110500Z 1106/1115 27012KT 9999 SCT020=\n' > /tmp/lpp-met/taf.txt
php -S 127.0.0.1:8096 -t /tmp/lpp-met >/dev/null 2>&1 & MET=$!
LPP_EPOST_AV=1 LPP_MET_URL=http://127.0.0.1:8096 LPP_APP_DIR="$R/server/app" php -S 127.0.0.1:$PORT -t "$R/server/public" >/tmp/lpp-php-server.log 2>&1 & SRV=$!
trap 'kill $SRV $MET 2>/dev/null' EXIT; sleep 1
echo "== 1 Fletting: PHP mot JavaScript (samme resultat)"; node "$D/fletting.js" "$R" || RC=1
echo; echo "== 1b Regelverksprofil: samme innhold som 1.4.0 for militær, EASA og begge"; node "$D/profil-fasit.js" || RC=1
# 1.113.0: veiledningene (innhold/veiledninger.json) lages av byggeskriptet og ligger ikke i git. Uten dem stoppet tilgangstesten midtveis
# på en fersk kopi av koden, og bare de første testene ble kjørt. Byggeskriptet kjøres derfor først når filen mangler.
[ -f "$R/server/app/innhold/veiledninger.json" ] || python3 "$R/bygg/bygg.py" >/dev/null || RC=1
echo; echo "== 2 Tilgang direkte mot PHP-laget"; php "$D/tilgang.php" systemeier@test.no "$PW" || RC=1
echo; echo "== 2a Første lagring av SMS og navn under Min profil (1.114.0)"; OUT3=$(php "$R/server/app/cli/opprett-master-admin.php" forste@test.no "Første Lagring") || exit 1; PW3=$(echo "$OUT3" | sed -n 's/.*(vises bare nå): //p')
LPP_EPOST_AV=1 php "$D/forste-lagring.php" forste@test.no "$PW3" || RC=1
echo; echo "== 2a2 Top-administrator (1.115.0)"; OUT4=$(php "$R/server/app/cli/opprett-master-admin.php" drift.top@test.no "Drift Top") || exit 1; PW4=$(echo "$OUT4" | sed -n 's/.*(vises bare nå): //p')
LPP_EPOST_AV=1 php "$D/top-administrator.php" drift.top@test.no "$PW4" || RC=1
echo; echo "== 2a3 Ledelse uten rolle, e-post med kode og ingen sletting (1.116.0)"; OUT5=$(php "$R/server/app/cli/opprett-master-admin.php" drift.g@test.no "Drift Gjennomgang") || exit 1; PW5=$(echo "$OUT5" | sed -n 's/.*(vises bare nå): //p')
LPP_EPOST_AV=1 php "$D/gjennomgang-1116.php" drift.g@test.no "$PW5" || RC=1
echo; echo "== 2b Oppstartsskjema (Excel)"
OUT2=$(php "$R/server/app/cli/opprett-master-admin.php" oppstart@test.no "Oppstart Test") || exit 1; PW2=$(echo "$OUT2" | sed -n 's/.*(vises bare nå): //p')
php "$D/oppstart.php" oppstart@test.no "$PW2" "${LPP_OPPSTART_FIL:-}" || RC=1
echo; echo "== 2c Mye data: ti år på én plass, store logger og kopier"; php "$D/stor-data.php" || RC=1
echo; echo "== 2d Daglige varsler på e-post"; LPP_EPOST_AV=1 php "$D/varsler.php" || RC=1
echo; echo "== 2e Opplæring i styringssystemet"; LPP_EPOST_AV=1 php "$D/opplaering.php" || RC=1
echo; echo "== 2f Bevisst overstyring"; LPP_EPOST_AV=1 php "$D/overstyring.php" || RC=1
if [ -n "${LPP_NETTLESER:-}" ]; then
  echo; echo "== 3 Nettleser: hele portalen mot serveren"
  python3 "$R/bygg/bygg.py" >/dev/null || RC=1
  mariadb -uroot -e "DROP DATABASE $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" && rm -rf /tmp/lpp-data && php "$R/server/app/cli/installer.php" >/dev/null
  OUT=$(php "$R/server/app/cli/opprett-master-admin.php" systemeier@test.no "Systemeier Test"); PW=$(echo "$OUT" | sed -n 's/.*(vises bare nå): //p')
  NODE_PATH="$(npm root -g)" node "$D/nett.js" systemeier@test.no "$PW" || RC=1
  echo; echo "== 3b Ansvarlig koblet til rolle og rødt tall bare ved over frist (1.117.0)"
  python3 "$R/bygg/forhandsvisning.py" --demo --tom >/dev/null && NODE_PATH="$(npm root -g)" node "$D/ansvar-og-varsel.js" || RC=1
fi
echo; echo "== 4 Første oppsett i nettleseren"; bash "$D/oppsett.sh" || RC=1
echo; echo "== 5 Oppdatering uten tap av data (migrasjoner)"; bash "$D/migrasjoner.sh" || RC=1
echo; echo "== 5b Driftspakken: kundenes portaler adskilt fra testmiljøet"; bash "$D/driftspakke.sh" || RC=1
echo; echo "== 6 Egen nettside og database per kunde"; bash "$D/kunder.sh" || RC=1
# Varsler fra PHP i portalens kode (for eksempel funksjoner som tas bort i neste PHP-versjon) skal ikke forekomme.
# Varsler fra oppstarten av PHP selv («in Unknown on line 0», som JIT på testmaskinen i GitHub) gjelder ikke koden.
if grep -E "PHP (Deprecated|Warning|Notice)" /tmp/lpp-php-server.log 2>/dev/null | grep -v "in Unknown on line 0" >/tmp/lpp-php-varsler.log; then echo "  FEIL PHP ga varsler:"; sort /tmp/lpp-php-varsler.log | uniq -c | head -5; RC=1; else echo "  OK  ingen varsler fra PHP på serveren"; fi
ls /tmp/lpp-data/sikkerhetskopi/ 2>/dev/null | grep -q daglig && echo "  OK  daglig kopi tatt ved første innlogging" || { echo "  FEIL daglig kopi mangler"; RC=1; }
exit $RC
