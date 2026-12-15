#!/bin/bash
# Tester driftspakken (bygg/driftspakke.sh): kundenes portaler i lpp-app-drift, adskilt fra testmiljøet.
# Bygger pakken, legger den i en tom hjemmemappe og setter opp én kunde med oppsett.php, slik NY-KUNDE.md beskriver.
D="$(cd "$(dirname "$0")" && pwd)"; R="$D/.."; F=0; DB=lpp_drift_k1; PORT=8095; H=/tmp/lpp-drift-hjem; UT=/tmp/lpp-drift-ut
# kjor-tester.sh setter LPP_CONFIG for testmiljøet. Driftspakken skal bruke sin egen config.php, slik den gjør på webhotellet.
unset LPP_CONFIG LPP_APP_DIR LPP_FELLES
ok() { if [ "$1" = 0 ]; then echo "  OK  $2"; else echo "  FEIL $2"; F=$((F+1)); fi; }
bash "$R/bygg/driftspakke.sh" "$UT" >/dev/null; ok $? "driftspakken bygges"
! grep -rq "/lpp-app'" "$UT/drift" "$UT/verktoy"; ok $? "ingen side i drift peker til testmiljøets lpp-app"
! grep -qi "intern\|heli" "$UT/drift/.htaccess"; ok $? "drift/.htaccess har ingen snarveier til testmiljøet"
[ ! -e "$UT/lpp-app-drift/config.php" ] && ! ls "$UT/lpp-app-drift/kunder/"*.php >/dev/null 2>&1; ok $? "pakken har ingen config.php og ingen kundefiler"
mariadb -uroot -e "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER IF NOT EXISTS 'lppk1'@'localhost' IDENTIFIED BY 'lokaltest-k1'; GRANT ALL ON $DB.* TO 'lppk1'@'localhost';"
rm -rf "$H"; mkdir -p "$H/www"; cp -r "$UT/lpp-app-drift" "$H/"; cp -r "$UT/drift" "$H/www/"
K="fire-tilfeldige-ord-her-2026"; A="$H/lpp-app-drift"
sed "s/'secure_cookies' => true/'secure_cookies' => false/" "$A/config.example.php" > "$A/config.php"
cat > "$A/kunder/kunde1.php" <<CFG
<?php return ['verter'=>['k1.test'],'db_dsn'=>'mysql:host=localhost;dbname=$DB;charset=utf8mb4','db_user'=>'lppk1','db_pass'=>'lokaltest-k1','data_dir'=>__DIR__ . '/../data-kunder/kunde1','totp_issuer'=>'LuBaS K1','oppsett_nokkel'=>'$K'];
CFG
php -S 127.0.0.1:$PORT -t "$H/www/drift" >/tmp/lpp-drift.log 2>&1 & SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT; sleep 1
U="http://127.0.0.1:$PORT"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: k1.test' $U/)" = 200 ]; ok $? "kundens adresse åpner portalen"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: eitlandgruppen.no' $U/)" = 404 ]; ok $? "eitlandgruppen.no åpner ikke driftsinstallasjonen"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: ukjent.test' $U/api.php)" = 404 ]; ok $? "ukjent adresse får ikke api.php"
curl -s -H 'Host: k1.test' --form-string nokkel="$K" --form-string epost=drift@test.no --form-string navn="Drift Test" $U/oppsett.php | grep -q "Midlertidig passord"; ok $? "oppsett.php på kundens adresse lager tabeller og Driftsadministrator"
[ "$(mariadb -uroot -N -e "SELECT CONCAT(rolle,owner) FROM $DB.brukere")" = admin1 ]; ok $? "Driftsadministrator ligger i kundens egen database"
[ -f "$A/data-kunder/kunde1/.htaccess" ] && [ ! -e "$A/data" ]; ok $? "kundens data ligger i kundens egen mappe"
curl -s -H 'Host: k1.test' --form-string nokkel="$K" --form-string epost=b@test.no --form-string navn=B $U/oppsett.php | grep -q "allerede gjort"; ok $? "oppsett.php sperrer seg selv etterpå"
( cd "$A" && php cli/migrer.php 2>&1 | grep -q "Velg kunde" ); ok $? "kommandolinjen krever --kunde"
( cd "$A" && php cli/alle-kunder.php migrer.php | grep -q "Feilet: 0" ); ok $? "alle-kunder.php oppdaterer kunden"
sed "s/dbname=$DB/dbname=$DB/; s/k1.test/k2.test/; s#kunde1'#kunde2'#" "$A/kunder/kunde1.php" > "$A/kunder/kunde2.php"
( cd "$A" && php cli/migrer.php --kunde=kunde2 2>&1 | grep -q "samme database" ); ok $? "to kunder kan ikke dele database"
rm -f "$A/kunder/kunde2.php"
rm -rf "$H" "$UT" "$UT.zip"; mariadb -uroot -e "DROP DATABASE $DB"
echo "Driftspakke: $F feil."; exit $F
