#!/bin/bash
# Tester oppsett.php (første oppsett i nettleseren) mot en tom testdatabase.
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
curl -s $U | grep -q "Opprett tabeller og Driftsadministrator"; ok $? "skjemaet vises når nøkkel finnes og databasen er tom"
# Feilsøking: feil passord og feil server gir feilkode og forklaring, uten passord eller brukernavn
# PHP (OPcache) kan bruke en mellomlagret config.php i opptil 2 sekunder etter en endring. Uten pausen kan forespørselen bruke den gamle
# filen, og da lages Driftsadministrator med feil e-post, så resten av testene feiler. Derfor «sleep 3» etter hver endring av config.php.
sed -i "s/'db_pass'=>'lokaltest-bare-her'/'db_pass'=>'galt-passord-x'/" $LPP_CONFIG; sleep 3
OUT=$(curl -s --form-string nokkel="$K" --form-string epost=a@test.no --form-string navn=A $U)
echo "$OUT" | grep -q "Feilkode 1045" && echo "$OUT" | grep -q "Feil brukernavn eller passord" && ! echo "$OUT" | grep -q "galt-passord-x" && ! echo "$OUT" | grep -q "'lpp'@"; ok $? "feil passord gir feilkode 1045 og forklaring, uten å vise passord eller bruker"
sed -i "s/'db_pass'=>'galt-passord-x'/'db_pass'=>'lokaltest-bare-her'/; s/host=localhost/host=finnes-ikke.invalid/" $LPP_CONFIG; sleep 3
curl -s --form-string nokkel="$K" --form-string epost=a@test.no --form-string navn=A $U | grep -q "Feilkode 2002"; ok $? "feil server gir feilkode 2002"
sed -i "s/host=finnes-ikke.invalid/host=localhost/" $LPP_CONFIG; sleep 3
curl -s --form-string nokkel=feil --form-string epost=a@test.no --form-string navn=A $U | grep -q "Feil oppsettnøkkel"; ok $? "feil nøkkel avvises"
OUT=$(curl -s --form-string nokkel="$K" --form-string epost=eier@test.no --form-string navn="Eier Test" $U)
echo "$OUT" | grep -q "Midlertidig passord"; ok $? "riktig nøkkel lager tabeller og Driftsadministrator"
[ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM $DB.brukere WHERE rolle='admin' AND owner=1")" = 1 ]; ok $? "Driftsadministrator finnes i databasen"
curl -s --form-string nokkel="$K" --form-string epost=b@test.no --form-string navn=B $U | grep -q "allerede gjort"; ok $? "siden sperrer seg selv etterpå"
[ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM $DB.brukere")" = 1 ]; ok $? "ingen ekstra bruker kan lages"
# Ny innlogging for Driftsadministrator (nullstill-admin.php): nøkkel, ny Driftsadministrator, nytt passord til eksisterende, én gang per nøkkel
N="http://127.0.0.1:$PORT/nullstill-admin.php"
curl -s --form-string nokkel=feil-nokkel-som-er-lang-nok --form-string epost=liam@test.no $N | grep -q "Feil oppsettnøkkel"; ok $? "nullstill: feil nøkkel avvises"
curl -s --form-string nokkel="$K" --form-string epost=liam@test.no --form-string navn="Liam Test" $N | grep -q "Ny Driftsadministrator er laget"; ok $? "nullstill: ny Driftsadministrator lages"
[ "$(mariadb -uroot -N -e "SELECT CONCAT(rolle,must_change,ISNULL(totp_secret)) FROM $DB.brukere WHERE epost='liam@test.no'")" = admin11 ]; ok $? "nullstill: må bytte passord og sette opp tofaktor"
curl -s --form-string nokkel="$K" --form-string epost=eier@test.no $N | grep -q "allerede brukt"; ok $? "nullstill: samme nøkkel virker bare én gang"
sed -i "s/'oppsett_nokkel'=>'$K'/'oppsett_nokkel'=>'$K-to'/" $LPP_CONFIG; sleep 3  # PHP mellomlagrer config.php i 2 sekunder
mariadb -uroot -e "UPDATE $DB.brukere SET totp_secret='ABC', must_change=0, locked_until=99999999999999 WHERE epost='eier@test.no'"
curl -s --form-string nokkel="$K-to" --form-string epost=eier@test.no $N  | grep -q "har fått nytt midlertidig passord"; ok $? "nullstill: eksisterende Driftsadministrator får nytt passord"
[ "$(mariadb -uroot -N -e "SELECT CONCAT(must_change,ISNULL(totp_secret),locked_until) FROM $DB.brukere WHERE epost='eier@test.no'")" = 110 ]; ok $? "nullstill: tofaktor og sperre er nullstilt"
# Legg tilbake en sikkerhetskopi (gjenopprett.php, 1.23.0): øvelsen i DRIFT.md, først på samme database, så på en tom database.
G="http://127.0.0.1:$PORT/gjenopprett.php"
KOPI=$(LPP_APP_DIR="$R/server/app" php -r 'require getenv("LPP_APP_DIR")."/bootstrap.php"; echo Tjenester::taKopi(null, "daglig");')
head -c 300 "/tmp/lpp-oppsett-data/sikkerhetskopi/$KOPI" | grep -q '"format":"lubas-full-kopi"'; ok $? "den daglige kopien er en full kopi som kan legges tilbake"
FOR_BRUKERE=$(mariadb -uroot -N -e "SELECT COUNT(*) FROM $DB.brukere"); FOR_LOGG=$(mariadb -uroot -N -e "SELECT COUNT(*) FROM $DB.logg")
mariadb -uroot -e "INSERT INTO $DB.brukere (id, epost, navn, rolle, funcs, pw_hash, must_change, created_at) VALUES ('u-etter','etter@test.no','Etter Kopi','user','[]','x',1,'2026-12-12')"
curl -s $G | grep -q "$KOPI"; ok $? "gjenopprett: siden viser kopien"
curl -s --form-string nokkel=feil-nokkel-som-er-lang-nok --form-string kopi="$KOPI" --form-string bekreft=GJENOPPRETT $G | grep -q "Feil oppsettnøkkel"; ok $? "gjenopprett: feil nøkkel avvises"
curl -s --form-string nokkel="$K-to" --form-string kopi="$KOPI" --form-string bekreft=ja $G | grep -q "Skriv GJENOPPRETT"; ok $? "gjenopprett: krever at man skriver GJENOPPRETT"
curl -s --form-string nokkel="$K-to" --form-string kopi="../config.php" --form-string bekreft=GJENOPPRETT $G | grep -q "Velg en kopi fra listen"; ok $? "gjenopprett: bare kopier fra listen kan velges"
OUT=$(curl -s --form-string nokkel="$K-to" --form-string kopi="$KOPI" --form-string bekreft=GJENOPPRETT $G)
echo "$OUT" | grep -q "Kopien er lagt tilbake"; ok $? "gjenopprett: kopien legges tilbake"
[ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM $DB.brukere")" = "$FOR_BRUKERE" ] && [ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM $DB.brukere WHERE epost='etter@test.no'")" = 0 ]; ok $? "gjenopprett: databasen er slik den var da kopien ble tatt"
[ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM $DB.logg")" -ge "$FOR_LOGG" ]; ok $? "gjenopprett: loggen har alle linjer"
ls /tmp/lpp-oppsett-data/sikkerhetskopi/ | grep -q "for-gjenoppretting.json" && echo "$OUT" | grep -q "for-gjenoppretting"; ok $? "gjenopprett: databasen fra rett før er lagret som en ny kopi"
[ ! -e /tmp/lpp-oppsett-data/vedlikehold ]; ok $? "gjenopprett: portalen er åpen igjen etterpå"
curl -s $G | grep -q "allerede brukt"; ok $? "gjenopprett: samme nøkkel virker bare én gang"
# Webhotellet er borte: ny tom database, kopien lastet opp til sikkerhetskopi-mappen.
mariadb -uroot -e "DROP DATABASE IF EXISTS ${DB}_ny; CREATE DATABASE ${DB}_ny CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON ${DB}_ny.* TO 'lpp'@'localhost';"
sed -i "s/dbname=$DB;/dbname=${DB}_ny;/; s/'oppsett_nokkel'=>'$K-to'/'oppsett_nokkel'=>'$K-tre'/" $LPP_CONFIG; sleep 3
curl -s --form-string nokkel="$K-tre" --form-string kopi="$KOPI" --form-string bekreft=GJENOPPRETT $G | grep -q "Kopien er lagt tilbake"; ok $? "gjenopprett: kopien legges inn i en tom database"
[ "$(mariadb -uroot -N -e "SELECT COUNT(*) FROM ${DB}_ny.brukere WHERE pw_hash<>''")" = "$FOR_BRUKERE" ]; ok $? "gjenopprett: brukerne er med, med passord, i den nye databasen"
mariadb -uroot -e "DROP DATABASE ${DB}_ny"
mariadb -uroot -e "DROP DATABASE $DB"
echo; [ $F = 0 ] && echo "Oppsett: alle tester bestått" || echo "Oppsett: $F FEIL"; exit $F
