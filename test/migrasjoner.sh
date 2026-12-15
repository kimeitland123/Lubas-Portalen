#!/bin/bash
# Tester oppdatering uten tap av data (prosjektgrunnlaget 7a): migrasjoner med versjon, sikkerhetskopi først,
# vedlikeholdssvar, stopp når kopien feiler, og vei tilbake.
D="$(cd "$(dirname "$0")" && pwd)"; R="$D/.."; F=0; DB=lpp_migr; PORT=8097; APP="$R/server/app"
ok() { if [ "$1" = 0 ]; then echo "  OK  $2"; else echo "  FEIL $2"; F=$((F+1)); fi; }
q() { mariadb -uroot -N $DB -e "$1"; }

# 1 Bare tillegg: ingen migrasjon kan slette data eller fjerne noe.
BAD=$(for f in "$APP"/migrasjoner/[0-9][0-9][0-9]-*.sql; do sed 's/--.*$//' "$f" | grep -i -n -E '\b(DROP|DELETE|TRUNCATE|RENAME)\b' | sed "s|^|$(basename "$f"): |"; done)
[ -z "$BAD" ]; ok $? "migrasjonene sletter ikke og fjerner ikke noe ${BAD}"
ls "$APP"/migrasjoner/[0-9][0-9][0-9]-*.sql | xargs -n1 basename | cut -c1-3 | sort | uniq -d | grep -q . ; [ $? != 0 ]; ok $? "ingen migrasjonsnummer brukes to ganger"

# 2 En database slik den var i versjon 1 (LPP nettversjon 1.0), med data.
mariadb -uroot -e "CREATE USER IF NOT EXISTS 'lpp'@'localhost' IDENTIFIED BY 'lokaltest-bare-her'; DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON $DB.* TO 'lpp'@'localhost';"
mariadb -uroot $DB < "$APP/schema.sql"; q "INSERT INTO skjemaversjon (versjon, laget) VALUES (1, '2026-12-10T12:00:00.000Z')"
rm -rf /tmp/lpp-migr-data; export LPP_CONFIG=/tmp/lpp-migr-config.php
cat > $LPP_CONFIG <<CFG
<?php return ['db_dsn'=>'mysql:host=localhost;dbname=$DB;charset=utf8mb4','db_user'=>'lpp','db_pass'=>'lokaltest-bare-her','base_path'=>'/','data_dir'=>'/tmp/lpp-migr-data','secure_cookies'=>false];
CFG
php "$APP/cli/opprett-master-admin.php" eier@test.no "Eier Test" >/dev/null
q "INSERT INTO landingsplasser (id, doc, updated_at) VALUES ('lp-x', '{\"name\":\"Testplass\"}', '2026-12-10T12:00:00.000Z')"
mkdir -p /tmp/lpp-migr-data/filer/lp-x && echo "dokument" > /tmp/lpp-migr-data/filer/lp-x/f1.txt
q "UPDATE brukere SET totp_secret='JBSWY3DPEHPK3PXP'"
# Rollemodellen (1.111.0): en Safety Manager fra før skal få fullmakten Administrator, en bruker uten ledelsesrolle skal ikke.
q "INSERT INTO brukere (id, epost, navn, rolle, funcs, pw_hash, must_change, created_at) VALUES ('zz-sm', 'sm.x@test.no', 'Sara X', 'mgmt', '[\"smgr\"]', 'x', 0, '2026-12-10T12:00:00.000Z'), ('zz-lps', 'lps.x@test.no', 'Lars X', 'mgmt', '[\"lpsjef\"]', 'x', 0, '2026-12-10T12:00:00.000Z')"
q "INSERT INTO tilgang (bruker_id, landingsplass_id) VALUES ('zz-sm', 'lp-x'), ('zz-lps', 'lp-x')"
# K18: SMS som JSON i sms_register, med lister med og uten id, tom liste, nestede objekter og norske tegn.
SMS='{"version":4,"site":"Testplass Ø","matrix":{"cells":{"1A":"T"},"tom":{}},"reports":[{"id":"RAP-2","title":"Andre","status":"Åpen","date":"2026-12-02","flow":[{"by":"Å","at":"x"}]},{"id":"RAP-1","title":"Første","status":"Lukket","date":"2026-12-01","n":1.5}],"risks":[],"log":[{"ts":"1","msg":"uten id"}],"depts":[{"id":"d1","name":"Operativ avdeling","leader":"u-x"}],"deputies":{"smgr":""},"seq":{"RAP":2}}'
q "INSERT INTO sms_register (landingsplass_id, data, versjon, updated_at) VALUES ('lp-x', '$SMS', 7, '2026-12-10T12:00:00.000Z')"
FOR_SMS=$(q "SELECT MD5(data) FROM sms_register WHERE landingsplass_id='lp-x'")
FOR_B=$(q "SELECT COUNT(*) FROM brukere"); FOR_L=$(q "SELECT COUNT(*) FROM landingsplasser"); FOR_H=$(q "SELECT pw_hash FROM brukere LIMIT 1")
LPP_APP_DIR="$APP" php -S 127.0.0.1:$PORT -t "$R/server/public" >/tmp/lpp-migr.log 2>&1 & SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT; sleep 1
U="http://127.0.0.1:$PORT/api.php"
st() { curl -s -o /tmp/lpp-migr-svar -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data '{"f":"status"}' $U; }

# 3 Kopien feiler: ingenting kjøres, og ingenting endres.
mkdir -p /tmp/lpp-migr-data; rm -rf /tmp/lpp-migr-data/sikkerhetskopi; touch /tmp/lpp-migr-data/sikkerhetskopi
KODE=$(st); [ "$KODE" = 503 ] && grep -q "sikkerhetskopien feilet" /tmp/lpp-migr-svar && [ "$(q 'SELECT MAX(versjon) FROM skjemaversjon')" = 1 ]; ok $? "feiler sikkerhetskopien, stopper oppdateringen uten å endre noe ($KODE)"
rm -f /tmp/lpp-migr-data/sikkerhetskopi /tmp/lpp-migr-data/vedlikehold

# 4 Første kall etter oppdateringen: kopi først, så migrasjonene, og alle data er der.
KODE=$(st); ok $([ "$KODE" = 200 ]; echo $?) "første kall etter oppdateringen går gjennom ($KODE)"
[ "$(q 'SELECT MAX(versjon) FROM skjemaversjon')" = "$(ls "$APP"/migrasjoner/[0-9][0-9][0-9]-*.sql | xargs -n1 basename | cut -c1-3 | sort -n | tail -1 | sed 's/^0*//')" ]; ok $? "alle migrasjonene er kjørt"
KOPI=$(q "SELECT kopi FROM skjemaversjon WHERE versjon=2"); [ -n "$KOPI" ] && [ -f "/tmp/lpp-migr-data/sikkerhetskopi/$KOPI" ]; ok $? "sikkerhetskopien før oppdateringen finnes ($KOPI)"
ls /tmp/lpp-migr-data/sikkerhetskopi/filer-*-for-oppdatering.tar.gz >/dev/null 2>&1; ok $? "filene er med i kopien"
php -r '$d=json_decode(file_get_contents($argv[1]),true); exit(isset($d["tabeller"]["brukere"][0]["pw_hash"], $d["tabeller"]["landingsplasser"][0]) ? 0 : 1);' "/tmp/lpp-migr-data/sikkerhetskopi/$KOPI"; ok $? "kopien har alle tabeller og kolonner"
[ "$(q 'SELECT COUNT(*) FROM brukere')" = "$FOR_B" ] && [ "$(q 'SELECT COUNT(*) FROM landingsplasser')" = "$FOR_L" ] && [ "$(q 'SELECT pw_hash FROM brukere LIMIT 1')" = "$FOR_H" ] && [ -f /tmp/lpp-migr-data/filer/lp-x/f1.txt ]; ok $? "ingen data er borte etter oppdateringen"
LPP_APP_DIR="$APP" php -r 'require getenv("LPP_APP_DIR") . "/bootstrap.php"; $f = SmsLager::les("lp-x"); $r = JD((string)Db::verdi("SELECT data FROM sms_register WHERE landingsplass_id=?", ["lp-x"])); exit(J($f) === J($r) && SmsLager::versjon("lp-x") === 7 ? 0 : 1);'; ok $? "K18: SMS settes sammen helt likt fra de nye tabellene, med samme versjon"
[ "$(q "SELECT MD5(data) FROM sms_register WHERE landingsplass_id='lp-x'")" = "$FOR_SMS" ]; ok $? "K18: registeret som JSON er urørt etter flyttingen"
[ "$(q "SELECT GROUP_CONCAT(post_id ORDER BY pos) FROM sms_poster WHERE landingsplass_id='lp-x' AND samling='reports'")" = "RAP-2,RAP-1" ] && [ "$(q "SELECT COUNT(*) FROM sms_poster WHERE landingsplass_id='lp-x' AND samling='log'")" = 0 ]; ok $? "K18: saker har egne rader i riktig rekkefølge, lister uten id ligger i innstillingene"
T=$(q "SELECT totp_secret FROM brukere LIMIT 1"); case "$T" in enc1:*|enc2:*) ! echo "$T" | grep -q JBSWY3DPEHPK3PXP;; *) false;; esac; ok $? "migrasjon 9 krypterer tofaktornøkkelen som fantes"
q "SELECT COUNT(*) FROM epostbytte" >/dev/null && q "SELECT telefon FROM brukere LIMIT 1" >/dev/null; ok $? "migrasjon 10 legger til telefon og epostbytte"
q "SELECT COUNT(*) FROM logg WHERE handling='migrering'" | grep -qv '^0$'; ok $? "migrasjonen står i loggen"
[ "$(q "SELECT COUNT(*) FROM roller WHERE bruker_id='zz-sm' AND landingsplass_id='lp-x' AND funksjon='opadm' AND til IS NULL")" = 1 ] && [ "$(q "SELECT COUNT(*) FROM roller WHERE bruker_id='zz-sm' AND funksjon='smgr'")" = 1 ]; ok $? "migrasjon 17: Safety Manager beholder rollen og får fullmakten Administrator"
[ "$(q "SELECT COUNT(*) FROM roller WHERE bruker_id='zz-lps' AND funksjon='opadm'")" = 0 ]; ok $? "migrasjon 17: landingsplassjefen får ikke fullmakten Administrator"
q "SELECT funcs FROM brukere WHERE id='zz-sm'" | grep -q opadm; ok $? "migrasjon 17: brukere.funcs er oppdatert, så forrige versjon ser det samme"
q "SELECT kunde_id FROM brukere LIMIT 1" >/dev/null && [ "$(q "SELECT COUNT(*) FROM brukere WHERE kunde_id IS NOT NULL")" = 0 ] && [ "$(q "SELECT COUNT(*) FROM brukere")" = "$FOR_B" ]; ok $? "migrasjon 18: kolonnen kunde_id er lagt til, tom for alle, og ingen brukere er borte"
st >/dev/null; [ "$(q 'SELECT COUNT(*) FROM skjemaversjon')" = "$(( $(ls "$APP"/migrasjoner/[0-9][0-9][0-9]-*.sql | wc -l) + 1 ))" ]; ok $? "migrasjonene kjøres bare én gang"

# 5 Mens en migrasjon går: API-et svarer 503 «maintenance».
echo x > /tmp/lpp-migr-data/vedlikehold
KODE=$(st); [ "$KODE" = 503 ] && grep -q '"maintenance"' /tmp/lpp-migr-svar; ok $? "under oppdatering svarer API-et «Portalen oppdateres» ($KODE)"
rm -f /tmp/lpp-migr-data/vedlikehold

# 6 Vei tilbake: kopien legges tilbake, og forrige kodeversjon virker med den nye databasen.
q "UPDATE brukere SET navn='Endret etterpå'"
php "$APP/cli/gjenopprett.php" "/tmp/lpp-migr-data/sikkerhetskopi/$KOPI" >/tmp/lpp-gjenopprett.log 2>&1; N=$(q "SELECT navn FROM brukere LIMIT 1"); [ "$N" = "Eier Test" ]; ok $? "gjenoppretting legger dataene fra før oppdateringen tilbake ($N)"
[ "$(q 'SELECT COUNT(*) FROM logg')" -ge 1 ]; ok $? "loggen er ikke tømt ved gjenoppretting"

# 7 Ny installasjon: alle migrasjonene kjøres uten kopi.
mariadb -uroot -e "DROP DATABASE $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"; rm -rf /tmp/lpp-migr-data
php "$APP/cli/installer.php" >/dev/null; [ "$(q 'SELECT COUNT(*) FROM skjemaversjon')" -ge 2 ] && [ -z "$(ls /tmp/lpp-migr-data/sikkerhetskopi 2>/dev/null)" ]; ok $? "ny installasjon kjører alle migrasjonene"
[ -n "${BEHOLD:-}" ] || mariadb -uroot -e "DROP DATABASE $DB"
echo; [ $F = 0 ] && echo "Migrasjoner: alle tester bestått" || echo "Migrasjoner: $F FEIL"; exit $F
