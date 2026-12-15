#!/bin/bash
# Egen nettside og database per kunde (1.26.0): to kunder på samme kode, med hver sin database og datamappe.
# Viser at adressen velger kunden, at ukjente adresser stoppes, at innlogging hos én kunde ikke virker hos en annen,
# og at kommandolinjen krever --kunde. Kjøres av kjor-tester.sh.
D="$(cd "$(dirname "$0")" && pwd)"; R="$D/.."; F=0; PORT=8097
ok() { if [ "$1" = 0 ]; then echo "  OK  $2"; else echo "  FEIL $2"; F=$((F+1)); fi; }
for db in lpp_kunde_a lpp_kunde_b lpp_kunde_test; do mariadb -uroot -e "DROP DATABASE IF EXISTS $db; CREATE DATABASE $db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON $db.* TO 'lpp'@'localhost';" || exit 1; done
C=/tmp/lpp-kunder-cfg; rm -rf $C /tmp/lpp-kunder-data; mkdir -p $C/kunder
export LPP_CONFIG=$C/config.php
cat > $LPP_CONFIG <<CFG
<?php return ['db_dsn'=>'mysql:host=localhost;dbname=lpp_kunde_test;charset=utf8mb4','db_user'=>'lpp','db_pass'=>'lokaltest-bare-her','base_path'=>'/','data_dir'=>'/tmp/lpp-kunder-data/test','secure_cookies'=>false,'felles_verter'=>['test.lokal']];
CFG
for k in alfa bravo; do db=lpp_kunde_a; [ $k = bravo ] && db=lpp_kunde_b
cat > $C/kunder/$k.php <<CFG
<?php return ['verter'=>['$k.lokal'],'db_dsn'=>'mysql:host=localhost;dbname=$db;charset=utf8mb4','db_user'=>'lpp','db_pass'=>'lokaltest-bare-her','data_dir'=>'/tmp/lpp-kunder-data/$k','base_url'=>'http://$k.lokal','totp_issuer'=>'LuBaS $k'];
CFG
done
CLI="$R/server/app/cli"
php $CLI/installer.php >/dev/null 2>&1; [ $? = 1 ]; ok $? "kommandolinjen stopper uten --kunde når det finnes kunder"
php $CLI/installer.php --kunde=charlie >/dev/null 2>&1; [ $? = 1 ]; ok $? "ukjent kunde stoppes"
php $CLI/installer.php --kunde=alfa >/dev/null && php $CLI/installer.php --kunde=bravo >/dev/null; ok $? "tabellene lages for hver kunde"
PA=$(php $CLI/opprett-master-admin.php --kunde=alfa eier@test.no "Eier Alfa" | sed -n 's/.*(vises bare nå): //p')
PB=$(php $CLI/opprett-master-admin.php --kunde=bravo eier@test.no "Eier Bravo" | sed -n 's/.*(vises bare nå): //p')
[ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM lpp_kunde_a.brukere")" = 1 ] && [ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM lpp_kunde_b.brukere")" = 1 ] && [ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='lpp_kunde_test'")" = 0 ]; ok $? "Driftsadministrator lages i hver kundes database, ikke i testmiljøet"
php $CLI/alle-kunder.php migrer.php >/tmp/lpp-kunder-alle.log 2>&1 && grep -q "Kunder: 2. Feilet: 0." /tmp/lpp-kunder-alle.log; ok $? "alle-kunder.php kjører migrasjonene for begge kundene"
ls /tmp/lpp-kunder-data/alfa/sikkerhetskopi/ 2>/dev/null | grep -q for-oppdatering && ls /tmp/lpp-kunder-data/bravo/sikkerhetskopi/ 2>/dev/null | grep -q for-oppdatering; S=$?
[ $S = 0 ] || [ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM lpp_kunde_a.skjemaversjon")" -gt 0 ]; ok $? "hver kunde har sin egen databaseversjon"
php $CLI/alle-kunder.php rm-rf.php >/dev/null 2>&1; [ $? = 1 ]; ok $? "alle-kunder.php kjører bare kjente skript"
LPP_APP_DIR="$R/server/app" php -S 127.0.0.1:$PORT -t "$R/server/public" >/tmp/lpp-kunder-server.log 2>&1 & SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT; sleep 1
U="http://127.0.0.1:$PORT"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: ukjent.lokal' -X POST "$U/api.php?f=status")" = 404 ]; ok $? "ukjent adresse får «Siden finnes ikke» fra API-et"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: ukjent.lokal' "$U/")" = 404 ]; ok $? "ukjent adresse får ikke siden"
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Host: ukjent.lokal" "$U/app/")" = 404 ]; ok $? "ukjent adresse får ikke appen"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: 127.0.0.1' "$U/oppsett.php")" = 404 ]; ok $? "oppsett.php stoppes også på ukjent adresse"
LPP_FELLES=1 php $CLI/installer.php >/dev/null; ok $? "testmiljøet installeres med LPP_FELLES=1"
PT=$(LPP_FELLES=1 php $CLI/opprett-master-admin.php drift@test.no "Drift Test" | sed -n 's/.*(vises bare nå): //p')
LPP_URL=$U php "$D/kunder.php" "$PA" "$PB" "$PT"; [ $? = 0 ] || F=$((F+1))
ls /tmp/lpp-kunder-data/alfa/sikkerhetskopi/ | grep -q -- "-drift.json" && ls /tmp/lpp-kunder-data/bravo/sikkerhetskopi/ | grep -q -- "-drift.json" && ! ls /tmp/lpp-kunder-data/test/sikkerhetskopi/ 2>/dev/null | grep -q -- "-drift.json"; ok $? "«Ta kopi av alle kunder» legger kopien i hver kundes egen mappe"
ls /tmp/lpp-kunder-data/alfa/okter 2>/dev/null | grep -q . && ls /tmp/lpp-kunder-data/bravo/okter 2>/dev/null | grep -q .; ok $? "øktene ligger i hver kundes egen mappe"
# To kunder med samme database stoppes, både på nettet og på kommandolinjen.
sed -i 's/lpp_kunde_b/lpp_kunde_a/' $C/kunder/bravo.php; sleep 3
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: alfa.lokal' -X POST "$U/api.php?f=status")" = 500 ]; ok $? "to kunder med samme database stopper portalen"
php $CLI/migrer.php --kunde=alfa >/dev/null 2>&1; [ $? = 1 ]; ok $? "og kommandolinjen"
sed -i 's/lpp_kunde_a/lpp_kunde_b/; s#/tmp/lpp-kunder-data/bravo#/tmp/lpp-kunder-data/alfa/under#' $C/kunder/bravo.php; sleep 3
php $CLI/migrer.php --kunde=alfa >/dev/null 2>&1; [ $? = 1 ]; ok $? "datamappe inni en annen kundes mappe stoppes"
echo "Kunder: $F FEIL"; exit $F
