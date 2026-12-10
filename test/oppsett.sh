#!/bin/bash
# Tester oppsett.php (første oppsett i nettleseren) mot en tom testdatabase. Laget med KI (Claude).
D="$(cd "$(dirname "$0")" && pwd)"; R="$D/.."; F=0; DB=lpp_oppsett; PORT=8098
ok() { if [ "$1" = 0 ]; then echo "  OK  $2"; else echo "  FEIL $2"; F=$((F+1)); fi; }
mariadb -uroot -e "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON $DB.* TO 'lpp'@'localhost';"
rm -rf /tmp/lpp-oppsett-data; export LPP_CONFIG=/tmp/lpp-oppsett-config.php
K="fire-tilfeldige-ord-her-2026"
cat > $LPP_CONFIG <<CFG
<?php return ['db_dsn'=>'mysql:host=localhost;dbname=$DB;charset=utf8mb4','db_user'=>'lpp','db_pass'=>'lokaltest-bare-her','base_path'=>'/','data_dir'=>'/tmp/lpp-oppsett-data','secure_cookies'=>false,'oppsett_nokkel'=>'$K'];
CFG
LPP_APP_DIR="$R/server/app" php -S 127.0.0.1:$PORT -t "$R/server/public" >/tmp/lpp-oppsett.log 2>&1 & SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT; sleep 1
U="http://127.0.0.1:$PORT/oppsett.php"
curl -s $U | grep -q "Opprett tabeller og Master Admin"; ok $? "skjemaet vises når nøkkel finnes og databasen er tom"
# Feilsøking: feil passord og feil server gir feilkode og forklaring, uten passord eller brukernavn
sed -i "s/'db_pass'=>'lokaltest-bare-her'/'db_pass'=>'galt-passord-x'/" $LPP_CONFIG
OUT=$(curl -s --form-string nokkel="$K" --form-string epost=a@test.no --form-string navn=A $U)
echo "$OUT" | grep -q "Feilkode 1045" && echo "$OUT" | grep -q "Feil brukernavn eller passord" && ! echo "$OUT" | grep -q "galt-passord-x" && ! echo "$OUT" | grep -q "'lpp'@"; ok $? "feil passord gir feilkode 1045 og forklaring, uten å vise passord eller bruker"
sed -i "s/'db_pass'=>'galt-passord-x'/'db_pass'=>'lokaltest-bare-her'/; s/host=localhost/host=finnes-ikke.invalid/" $LPP_CONFIG
curl -s --form-string nokkel="$K" --form-string epost=a@test.no --form-string navn=A $U | grep -q "Feilkode 2002"; ok $? "feil server gir feilkode 2002"
sed -i "s/host=finnes-ikke.invalid/host=localhost/" $LPP_CONFIG
curl -s --form-string nokkel=feil --form-string epost=a@test.no --form-string navn=A $U | grep -q "Feil oppsettnøkkel"; ok $? "feil nøkkel avvises"
OUT=$(curl -s --form-string nokkel="$K" --form-string epost=eier@test.no --form-string navn="Eier Test" $U)
echo "$OUT" | grep -q "Midlertidig passord"; ok $? "riktig nøkkel lager tabeller og Master Admin"
[ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM $DB.brukere WHERE rolle='admin' AND owner=1")" = 1 ]; ok $? "Master Admin finnes i databasen"
curl -s --form-string nokkel="$K" --form-string epost=b@test.no --form-string navn=B $U | grep -q "allerede gjort"; ok $? "siden sperrer seg selv etterpå"
[ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM $DB.brukere")" = 1 ]; ok $? "ingen ekstra bruker kan lages"
mariadb -uroot -e "DROP DATABASE $DB"
echo; [ $F = 0 ] && echo "Oppsett: alle tester bestått" || echo "Oppsett: $F FEIL"; exit $F
