<?php
/* Tilgangstester direkte mot PHP-laget, rolle for rolle, utenom brukerflaten.
   Kjøres av test/kjor-tester.sh mot en tom testdatabase. Argument: e-post og midlertidig passord for første Driftsadministrator. */
declare(strict_types=1);
require __DIR__ . '/klient.php';
[$_, $adminEpost, $adminPw] = $argv;
$pdo = new PDO(getenv('LPP_TEST_DSN') ?: 'mysql:host=localhost;dbname=lpp_test;charset=utf8mb4', 'lpp', 'lokaltest-bare-her', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$o = fn(array $a) => json_decode(json_encode($a));
$patch = fn(array $keys) => ['v' => 1, 'keys' => $keys];
/* K18 (1.16.0): SMS-et slik det ligger lagret i sms_plass og sms_poster, satt sammen som på serveren. */
$smsRaa = function (string $aid) use ($pdo) {
  $inn = json_decode((string)$pdo->query('SELECT innstillinger FROM sms_plass WHERE landingsplass_id=' . $pdo->quote($aid))->fetchColumn()); $ut = new stdClass();
  foreach ($inn->__nokler as $k) {
    if (in_array($k, $inn->__rader, true)) { $q = $pdo->prepare('SELECT data FROM sms_poster WHERE landingsplass_id=? AND samling=? ORDER BY pos'); $q->execute([$aid, $k]); $ut->$k = array_map(fn($d) => json_decode($d), $q->fetchAll(PDO::FETCH_COLUMN)); }
    else $ut->$k = $inn->$k;
  }
  return $ut;
};

echo "== Uten innlogging\n";
$anon = new Klient('anonym'); $anon->status();
T::nektet($anon, 'start', null, 'start uten innlogging', 401);
T::nektet($anon, 'modGet', ['mod' => 'sms', 'aid' => 'lp-a'], 'SMS uten innlogging', 401);
[$h] = $anon->raa('start', null, false); T::sjekk($h === 403, 'kall uten CSRF-nøkkel stoppes');
T::nektet($anon, 'login', ['email' => $adminEpost, 'password' => 'feil-passord-123'], 'feil passord', 401);
T::nektet($anon, 'login', ['email' => 'finnes.ikke@test.no', 'password' => 'feil-passord-123'], 'ukjent e-post gir samme svar', 401);
$halv = new Klient('halv'); $halv->status(); $r = $halv->kall('login', ['email' => $adminEpost, 'password' => $adminPw]);
T::sjekk($r->stage === 'totp_oppsett' && isset($r->setup->secret), 'riktig passord gir tofaktoroppsett, ikke data');
T::nektet($halv, 'start', null, 'ingen data før tofaktor', 401);
T::nektet($halv, 'totp', ['code' => '000000'], 'feil tofaktorkode', 401);

echo "== Driftsadministrator\n";
$adm = new Klient('admin'); $adm->loggInn($adminEpost, $adminPw);
T::sjekk($adm->user['role'] === 'admin', 'Driftsadministrator er logget inn med tofaktor og nytt passord');
/* 1.15.0: tofaktornøkkelen ligger kryptert i databasen. En eldre nøkkel uten kryptering virker og krypteres ved neste innlogging. */
$lagret = (string)$pdo->query("SELECT totp_secret FROM brukere WHERE epost=" . $pdo->quote($adminEpost))->fetchColumn();
T::sjekk(preg_match('/^enc[12]:/', $lagret) === 1 && !str_contains($lagret, (string)$adm->nokkel), 'tofaktornøkkelen er lagret kryptert');
$pdo->prepare('UPDATE brukere SET totp_secret=? WHERE epost=?')->execute([(string)$adm->nokkel, $adminEpost]);
$adm2 = new Klient('admin-eldre-nokkel'); $adm2->nokkel = $adm->nokkel; $adm2->loggInn($adminEpost, $adm->pw);
$lagret = (string)$pdo->query("SELECT totp_secret FROM brukere WHERE epost=" . $pdo->quote($adminEpost))->fetchColumn();
T::sjekk(($adm2->user['role'] ?? '') === 'admin' && preg_match('/^enc[12]:/', $lagret) === 1, 'eldre ukryptert nøkkel virker og krypteres ved innlogging');
$best = ['av' => 'Kari Kunde, daglig leder', 'henvisning' => 'Avtale 2026-01'];
$lp = fn($id, $navn, $x) => array_merge(['id' => $id, 'name' => $navn, 'icao' => '', 'bestilling' => $best], $x);
T::tillatt($adm, 'airportsPut', ['items' => [$lp('lp-a', 'Alfa', ['mil' => true]), $lp('lp-b', 'Bravo', ['easa' => true, 'codeNumber' => 3, 'certNo' => 'NO.ADR.999']), $lp('lp-c', 'Charlie', ['mil' => true, 'easa' => true, 'codeNumber' => 2])]], 'oppretter tre landingsplasser');
T::nektet($adm, 'airportsPut', ['items' => [$lp('lp-x', 'Uten profil', [])]], 'landingsplass uten regelverk avvises', 400);
T::nektet($adm, 'airportsPut', ['items' => [['id' => 'lp-z', 'name' => 'Uten bestilling', 'icao' => '', 'mil' => true]]], 'ny landingsplass uten kundens bestilling avvises', 400);
T::nektet($adm, 'airportsPut', ['items' => [$lp('lp-y', 'Mindre kompleks uten avklaring', ['easa' => true, 'lessComplex' => true])]], 'mindre kompleks krever avklaring', 400);
$ny = function ($epost, $navn, $rolle, $aids, $funcs = []) use ($adm) { return $adm->kall('userCreate', ['b' => ['email' => $epost, 'name' => $navn, 'role' => $rolle, 'airportIds' => $aids, 'funcs' => $funcs, 'henvisning' => 'Flyplassmanual 1.3']]); };
$pw = [];
foreach ([['sm.a@test.no', 'Sara Alfa', 'mgmt', ['lp-a'], ['smgr', 'opadm']], ['bruker.a@test.no', 'Bjørn Alfa', 'user', ['lp-a']], ['leser.a@test.no', 'Lise Alfa', 'reader', ['lp-a']],
  ['gammel.rolle@test.no', 'Mona Gammel', 'reader', ['lp-a']], ['sm.b@test.no', 'Siv Bravo', 'mgmt', ['lp-b'], ['smgr', 'opadm']], ['am.b@test.no', 'Arne Bravo', 'mgmt', ['lp-b'], ['am']]] as $rad) { [$e, $n, $r, $a, $f] = array_pad($rad, 5, []); $x = $ny($e, $n, $r, $a, $f); $pw[$e] = $x->tempPassword; }
T::sjekk(count($pw) === 6, 'Driftsadministrator oppretter seks brukere med midlertidig passord');
T::nektet($adm, 'userCreate', ['b' => ['email' => 'sm.a@test.no', 'name' => 'x', 'role' => 'user', 'airportIds' => ['lp-a']]], 'samme e-post to ganger', 409);
T::nektet($adm, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'set', 'v' => []]])], 'Driftsadministrator endrer ikke SMS (firøyneprinsippet)');

$k = []; foreach ($pw as $e => $p) { $k[$e] = new Klient($e); $k[$e]->loggInn($e, $p); }
[$smA, $uA, $rA, $ml, $smB, $amB] = array_values($k);

echo "== Veiledningene (1.100.0): rollen gir veiledningene, plassprofilen gir kapitlene\n";
$vg = fn($r) => array_map(fn($g) => $g->id, $r->guider);
$vAdm = T::tillatt($adm, 'veiledning', null, 'Driftsadministrator henter veiledningene');
T::sjekk($vAdm && $vg($vAdm) === ['bruker', 'bruker-en', 'app', 'leder', 'sm', 'ledelse', 'les', 'oppstart', 'admin'] && $vAdm->standard === 'admin', 'Driftsadministrator får alle veiledningene og åpner sin egen');
$vU = T::tillatt($uA, 'veiledning', null, 'bruker henter veiledningene');
T::sjekk($vU && $vg($vU) === ['bruker', 'bruker-en', 'app'] && $vU->standard === 'bruker', 'bruker får bare bruker, engelsk og appen');
T::sjekk($vU && $vU->profiler === ['mil'], 'bruker på militær plass får bare militære kapitler');
$kapAlle = fn($r) => array_merge(...array_map(fn($g) => $g->kapitler, $r->guider));
T::sjekk($vU && !array_filter($kapAlle($vU), fn($c) => $c->profil && !in_array('mil', $c->profil, true)), 'ingen kapitler bare for EASA eller BSL hos bruker på militær plass');
$vR = T::tillatt($rA, 'veiledning', null, 'lesetilgang henter veiledningene');
T::sjekk($vR && $vg($vR) === ['app', 'les'] && $vR->standard === 'les', 'lesetilgang får sin egen veiledning og appen');
$vS = T::tillatt($smA, 'veiledning', null, 'Safety Manager henter veiledningene');
T::sjekk($vS && $vg($vS) === ['bruker', 'bruker-en', 'app', 'leder', 'sm', 'les', 'oppstart'] && $vS->standard === 'sm', 'Safety Manager på militær plass: ikke ansvarlig leder og CMM, ikke Driftsadministrator');
$vA = T::tillatt($amB, 'veiledning', null, 'ansvarlig leder henter veiledningene');
T::sjekk($vA && in_array('ledelse', $vg($vA), true) && $vA->standard === 'ledelse' && !in_array('admin', $vg($vA), true), 'ansvarlig leder på EASA-plass får sin egen veiledning');
$vSB = T::tillatt($smB, 'veiledning', null, 'Safety Manager på EASA-plass henter veiledningene');
T::sjekk($vSB && in_array('ledelse', $vg($vSB), true) && $vSB->profiler === ['easa'], 'Safety Manager på EASA-plass får også veiledningen for ansvarlig leder og CMM');
$admKap = $vAdm->guider[array_search('admin', $vg($vAdm))]->kapitler[0]->id;
$egenKap = array_values(array_diff(array_map(fn($c) => $c->id, $vAdm->guider[array_search('admin', $vg($vAdm))]->kapitler), array_map(fn($c) => $c->id, $kapAlle($vU))));
T::nektet($uA, 'veiledningVideo', ['id' => $egenKap[0] ?? 'finnes-ikke'], 'bruker får ikke video til et kapittel i Driftsadministrator-veiledningen');
T::nektet($uA, 'veiledningVideo', ['id' => '../config'], 'ugyldig kapittel-id avvises', 400);
$brKap = $vU->guider[0]->kapitler[0]->id;
T::nektet($uA, 'veiledningVideo', ['id' => $brKap], 'kapittel uten video gir 404', 404);
$vm = __DIR__ . '/../server/app/video'; $nyMappe = !is_dir($vm); if ($nyMappe) mkdir($vm);
file_put_contents("$vm/$brKap.mp4", 'testvideo');
$vU2 = T::tillatt($uA, 'veiledning', null, 'veiledningen hentes på nytt med video');
T::sjekk($vU2 && $vU2->guider[0]->kapitler[0]->video === true, 'kapitlet viser at det har video når filen finnes');
[$hv, , $sv] = $uA->raa('veiledningVideo', ['id' => $brKap]);
T::sjekk($hv === 200 && $sv === 'testvideo', 'bruker henter videoen til et kapittel i sin veiledning');
T::nektet($anon, 'veiledningVideo', ['id' => $brKap], 'video uten innlogging', 401);
T::nektet($anon, 'veiledning', null, 'veiledning uten innlogging', 401);
unlink("$vm/$brKap.mp4"); if ($nyMappe) rmdir($vm);
/* Myndighetene bruker ikke portalen. En bruker med en eldre rolle som ikke finnes lenger, beholdes, men får ingen data. */
T::nektet($adm, 'userCreate', ['b' => ['email' => 'ny.myndighet@test.no', 'name' => 'Ny', 'role' => 'mlfm', 'airportIds' => []]], 'en rolle som ikke finnes, kan ikke opprettes', 400);
$pdo->prepare("UPDATE brukere SET rolle='mlfm' WHERE epost=?")->execute(['gammel.rolle@test.no']);

echo "== Roller per landingsplass (K2)\n";
T::nektet($adm, 'userUpdate', ['id' => $smA->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-a'], 'funcsAt' => ['lp-a' => ['smgr', 'lpsjef']]]], 'ny rolle uten henvisning til dokument avvises', 400);
T::tillatt($adm, 'userUpdate', ['id' => $smA->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-a', 'lp-c'], 'funcsAt' => ['lp-a' => ['smgr', 'opadm'], 'lp-c' => ['lpsjef']], 'henvisning' => 'Flyplassmanual 1.3']], 'Sara får tilgang til Charlie med en annen rolle der');
$su = $smA->kall('start')->user; T::sjekk((array)$su->funcsAt->{'lp-a'} === ['opadm', 'smgr'] && (array)$su->funcsAt->{'lp-c'} === ['lpsjef'], 'rollene gjelder per landingsplass');
$r = $pdo->query("SELECT henvisning FROM roller WHERE landingsplass_id='lp-c' AND funksjon='lpsjef' AND til IS NULL")->fetchColumn(); T::sjekk($r === 'Flyplassmanual 1.3', 'rollen lagres med henvisning til dokumentet');
T::nektet($smA, 'userUpdate', ['id' => $uA->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-a'], 'funcsAt' => ['lp-c' => ['smgr']]]], 'roller gis ikke på en plass personen ikke har tilgang til', 400);
T::nektet($smA, 'userUpdate', ['id' => $uA->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-a', 'lp-c'], 'funcsAt' => ['lp-c' => ['smgr']]]], 'Safety Manager på Alfa deler ikke ut tilgang eller roller på Charlie');
T::tillatt($adm, 'userUpdate', ['id' => $smA->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-a'], 'funcsAt' => ['lp-a' => ['smgr', 'opadm']]]], 'Sara mister tilgangen til Charlie');
$r = $pdo->query("SELECT COUNT(*) FROM roller WHERE landingsplass_id='lp-c' AND til IS NULL")->fetchColumn(); T::sjekk((int)$r === 0, 'rollen på Charlie avsluttes, men historikken beholdes');
$r = $pdo->query("SELECT COUNT(*) FROM roller WHERE landingsplass_id='lp-c'")->fetchColumn(); T::sjekk((int)$r === 1, 'den avsluttede rollen står fortsatt i historikken');

echo "== Administrator for operatøren (K10)\n";
/* Rollemodellen (1.111.0): Safety Manager uten fullmakten Administrator har bare SMS-oppgavene. */
$sm2 = T::tillatt($adm, 'userCreate', ['b' => ['email' => 'sm2.a@test.no', 'name' => 'Stein Alfa', 'role' => 'mgmt', 'airportIds' => ['lp-a'], 'funcsAt' => ['lp-a' => ['smgr']], 'henvisning' => 'Utnevnelse 2026']], 'Driftsadministrator registrerer en Safety Manager uten fullmakten Administrator');
$smA2 = new Klient('sm2.a'); $smA2->loggInn('sm2.a@test.no', $sm2->tempPassword);
T::nektet($smA2, 'userUpdate', ['id' => $uA->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-a'], 'funcsAt' => ['lp-a' => ['opadm']], 'henvisning' => 'Avtale']], 'Safety Manager uten Administrator kan ikke utpeke administrator');
T::nektet($smA2, 'userCreate', ['b' => ['email' => 'y.a@test.no', 'name' => 'Y', 'role' => 'user', 'airportIds' => ['lp-a']]], 'Safety Manager uten Administrator oppretter ikke brukere');
T::nektet($smA2, 'usersList', [], 'Safety Manager uten Administrator ser ikke brukeradministrasjonen');
T::tillatt($adm, 'userUpdate', ['id' => $sm2->user->id, 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-a'], 'funcsAt' => ['lp-a' => []], 'disabled' => true]], 'Driftsadministrator deaktiverer testbrukeren igjen');
$x = T::tillatt($adm, 'userCreate', ['b' => ['email' => 'adm.c@test.no', 'name' => 'Ola Operatør', 'role' => 'mgmt', 'airportIds' => ['lp-c'], 'funcsAt' => ['lp-c' => ['opadm']], 'henvisning' => 'Bestilling 2026-01']], 'Driftsadministrator oppretter administrator for operatøren på Charlie');
$opC = new Klient('adm.c'); $opC->loggInn('adm.c@test.no', $x->tempPassword);
$y = T::tillatt($opC, 'userCreate', ['b' => ['email' => 'sm.c@test.no', 'name' => 'Siri Charlie', 'role' => 'mgmt', 'airportIds' => ['lp-c'], 'funcsAt' => ['lp-c' => ['smgr']], 'henvisning' => 'Flyplassmanual 1.3']], 'administratoren registrerer Safety Manager med henvisning');
T::sjekk(isset($y->user) && (array)$y->user->funcsAt->{'lp-c'} === ['smgr'], 'Safety Manager på Charlie er registrert');
T::nektet($opC, 'userCreate', ['b' => ['email' => 'x.a@test.no', 'name' => 'X', 'role' => 'user', 'airportIds' => ['lp-a']]], 'administratoren lager ikke brukere på andre plasser');
T::nektet($opC, 'modGet', ['mod' => 'sms', 'aid' => 'lp-a'], 'administratoren leser ikke SMS på andre plasser');
echo "== Administrator gis videre, og det er alltid minst én (1.26.0)\n";
$siri = $y->user->id; $opCid = $x->user->id;
$oppd = fn(array $f) => ['role' => 'mgmt', 'airportIds' => ['lp-c'], 'funcsAt' => ['lp-c' => $f], 'henvisning' => 'Utnevnelse 2026-12'];
$z = T::tillatt($opC, 'userUpdate', ['id' => $siri, 'b' => $oppd(['smgr', 'opadm'])], 'administratoren gir funksjonen Administrator til en annen');
T::sjekk(isset($z->user) && in_array('opadm', (array)$z->user->funcsAt->{'lp-c'}, true), 'Siri er administrator på Charlie');
T::tillatt($opC, 'userUpdate', ['id' => $siri, 'b' => $oppd(['smgr'])], 'administratoren tar funksjonen bort igjen når en annen er igjen');
T::nektet($opC, 'userUpdate', ['id' => $opCid, 'b' => $oppd([])], 'den siste administratoren kan ikke ta bort sin egen funksjon', 409);
T::tillatt($adm, 'userUpdate', ['id' => $opCid, 'b' => $oppd([])], 'Driftsadministrator kan ta bort den siste administratoren (sluttet eller syk)');
T::tillatt($adm, 'userUpdate', ['id' => $opCid, 'b' => $oppd(['opadm'])], 'Driftsadministrator gir funksjonen tilbake');
T::nektet($opC, 'userUpdate', ['id' => $adm->user['id'] ?? 'x', 'b' => ['role' => 'reader', 'airportIds' => ['lp-c']]], 'administratoren kan ikke endre Driftsadministrator');

echo "== Hver landingsplass ser bare egne data\n";
$s = $uA->kall('start'); T::sjekk(array_keys((array)$s->airports) === ['lp-a'], 'bruker på Alfa ser bare Alfa i registeret');
$s = $ml->kall('start'); T::sjekk(array_keys((array)$s->airports) === [], 'bruker med eldre rolle ser ingen landingsplasser');
$s = $adm->kall('start'); T::sjekk(array_keys((array)$s->airports) === ['lp-a', 'lp-b', 'lp-c'], 'Driftsadministrator ser landingsplassregisteret');
T::nektet($uA, 'modGet', ['mod' => 'sms', 'aid' => 'lp-b'], 'bruker på Alfa leser ikke SMS på Bravo');
T::nektet($uA, 'modGet', ['mod' => 'adm', 'aid' => 'lp-b'], 'bruker på Alfa leser ikke dokumentasjonen på Bravo');
T::nektet($ml, 'modGet', ['mod' => 'sms', 'aid' => 'lp-a'], 'bruker med eldre rolle leser ikke SMS-registeret');
T::nektet($adm, 'modGet', ['mod' => 'sms', 'aid' => 'lp-a'], 'Driftsadministrator leser ikke SMS (ingen innsyn i innhold)');
T::nektet($adm, 'modGet', ['mod' => 'adm', 'aid' => 'lp-a'], 'Driftsadministrator leser ikke dokumentasjonen');
T::nektet($adm, 'modVersion', ['mod' => 'sms', 'aid' => 'lp-a'], 'Driftsadministrator følger ikke med på SMS');
T::nektet($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['x' => ['t' => 'set', 'v' => 1]])], 'Safety Manager på Bravo skriver ikke på Alfa');
T::nektet($uA, 'modGet', ['mod' => 'sms', 'aid' => 'finnes-ikke'], 'ukjent landingsplass');

echo "== SMS på Alfa\n";
$start = ['version' => 4, 'reports' => [], 'journal' => [], 'log' => [], 'seq' => new stdClass(), 'matrix' => ['scale' => 'LF'], 'depts' => [['id' => 'd-1', 'name' => 'Drift', 'leader' => '', 'duties' => []]]];
$keys = []; foreach ($start as $kk => $vv) $keys[$kk] = ['t' => 'set', 'v' => $vv];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch($keys)], 'Safety Manager tar SMS i bruk');
T::nektet($rA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['tasks' => ['t' => 'set', 'v' => []]])], 'lesetilgang skriver ikke');
T::nektet($ml, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['tasks' => ['t' => 'set', 'v' => []]])], 'bruker med eldre rolle skriver ikke');
$rap = ['id' => 'RAP-2026-001', 'type' => 'Hendelse', 'title' => 'Test', 'anonymous' => true, 'reporter' => 'Bjørn Alfa', 'reporterId' => $uA->user['id'], 'createdBy' => $uA->user['id'], 'status' => 'Tiltak',
  'jc' => ['cls' => 'Uaktsomhet/forsett', 'note' => 'forsøk', 'q' => new stdClass()], 'flow' => [['at' => '2026-12-10T10:00', 'by' => 'Bjørn Alfa (Landingsplassbruker)', 'what' => 'Rapportert']], 'capa' => []];
$r = T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$rap], 'rm' => [], 'nw' => ['RAP-2026-001'], 'order' => ['RAP-2026-001']],
  'log' => ['t' => 'log', 'add' => [['ts' => '2026-12-10T10:00:00', 'user' => 'Bjørn Alfa (Landingsplassbruker)', 'msg' => 'Rapport sendt', 'ref' => 'RAP-2026-001']]],
  'matrix' => ['t' => 'set', 'v' => ['scale' => 'ICAO']]])], 'bruker sender anonym rapport');
$raa = $smsRaa('lp-a');
T::sjekk(!str_contains(json_encode($raa, JSON_UNESCAPED_UNICODE), 'Bjørn'), 'navnet på anonym rapportør ligger ikke i SMS-registeret');
$fr = (string)$pdo->query("SELECT rapportor FROM sms_fortrolig WHERE sak_id='RAP-2026-001'")->fetchColumn(); T::sjekk(str_starts_with($fr, 'enc') && !str_contains($fr, 'Bjørn'), 'navnet i den anonyme meldingen er kryptert i databasen');
T::sjekk($raa->reports[0]->jc->cls === '', 'vanlig bruker kan ikke sette rettferdig kultur');
T::sjekk($raa->matrix->scale === 'LF', 'vanlig bruker kan ikke endre risikomatrisen (ignorert)');
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['suppliers' => ['t' => 'set', 'v' => [['id' => 'LEV-x', 'name' => 'Falsk leverandør']]]])], 'bruker sender endring i leverandørregisteret');
T::sjekk(!property_exists($smsRaa('lp-a'), 'suppliers'), 'vanlig bruker kan ikke endre leverandørregisteret (ignorert)');
T::sjekk($r->data->reports[0]->reporter === 'Bjørn Alfa', 'rapportøren ser sitt eget navn på egen anonym sak');
$v = $rA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data;
T::sjekk($v->reports[0]->reporter === '' && $v->reports[0]->reporterId === '' && $v->reports[0]->flow[0]->by === 'Konfidensiell rapportør' && $v->log[0]->user === 'Konfidensiell rapportør', 'lesetilgang ser ikke hvem som rapporterte');
$v = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data;
T::sjekk($v->reports[0]->reporter === 'Bjørn Alfa', 'Safety Manager ser anonym rapportør');
$sak = $v->reports[0]; $base = json_decode(json_encode($sak)); $sak->jc = ['cls' => 'Ærlig feil', 'note' => 'vurdert', 'q' => ['q1' => 'nei']];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$sak], 'rm' => [], 'nw' => [], 'order' => ['RAP-2026-001'], 'bs' => ['RAP-2026-001' => $base]]])], 'Safety Manager vurderer rettferdig kultur');
T::sjekk($smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->reports[0]->jc->cls === 'Ærlig feil', 'Safety Manager ser vurderingen');
T::sjekk($uA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->reports[0]->jc->cls === '', 'rapportøren ser ikke vurderingen');
T::sjekk(!str_contains(json_encode($smsRaa('lp-a'), JSON_UNESCAPED_UNICODE), 'Ærlig feil'), 'vurderingen ligger ikke i SMS-tabellene');
$v = $uA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data; $s2 = $v->reports[0]; $b2 = json_decode(json_encode($s2)); $s2->title = 'Endret tittel';
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$s2], 'rm' => [], 'nw' => [], 'order' => ['RAP-2026-001'], 'bs' => ['RAP-2026-001' => $b2]]])], 'rapportøren endrer egen sak');
T::sjekk($smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->reports[0]->jc->cls === 'Ærlig feil', 'vurderingen beholdes når andre endrer saken');
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['RAP-2026-001'], 'nw' => [], 'order' => []]])], 'bruker forsøker å slette sak (godtas, men ignoreres)');
T::sjekk(count($smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->reports) === 1, 'saken er ikke slettet');

echo "== Aksept, godkjenning og lukking (K1, K4)\n";
$arr = fn(array $x, $base = null) => ['t' => 'arr', 'id' => 'id', 'up' => [$x], 'rm' => [], 'nw' => $base ? [] : [$x['id']], 'order' => [$x['id']], 'bs' => $base ? [$x['id'] => $base] : new stdClass()];
$set = fn($v) => ['t' => 'set', 'v' => $v];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['matrix' => $set(['scale' => 'LF', 'cells' => ['1A' => 'A', '2B' => 'T', '3C' => 'H', '5E' => 'I']])])], 'Safety Manager setter matrisen');
$ri = ['id' => 'RV-1', 'title' => 'Snørydding', 'status' => 'Til akseptanse', 'hazards' => [['rp' => 3, 'rs' => 'C']]];
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['risks' => $arr($ri)])], 'risikovurdering kan ikke sendes til akseptanse før akseptkriteriene er lagt inn', 409);
$ak = array_merge($ri, ['status' => 'Akseptert']);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['risks' => $arr($ak)])], 'ingen aksept før akseptkriteriene er lagt inn', 409);
$krit = ['ref' => 'Flyplassmanual 2.4.3', 'why' => 'Fastsatt av ledelsen i manualen', 'levels' => ['Intolerabel' => [['t' => 'f', 'id' => 'lpsjef']], 'Høy' => [['t' => 'f', 'id' => 'smgr']], 'Tolerabel' => [['t' => 'u', 'id' => $uA->user['id']]], 'Akseptabel' => [['t' => 'u', 'id' => $uA->user['id']]]]];
$r = T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['acceptCrit' => $set($krit)])], 'bruker sender akseptkriterier (godtas ikke)');
T::sjekk(!isset($r->data->acceptCrit), 'akseptkriteriene settes bare av ledelsen');
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['acceptCrit' => $set($krit)])], 'Safety Manager legger inn akseptkriteriene med henvisning');
T::sjekk(($r->data->acceptCrit->setBy ?? '') === 'Sara Alfa', 'serveren fører hvem som la inn kriteriene');
$r = T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['risks' => $arr($ri)])], 'bruker legger fram en risikovurdering til akseptanse');
$ri2 = json_decode(json_encode($r->data->risks[0]), true);
T::sjekk(($ri2['qa']['by'] ?? '') === 'Bjørn Alfa', 'serveren fører hvem som sendte til akseptanse');
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['risks' => $arr(array_merge($ri2, ['status' => 'Akseptert']), $ri2)])], 'bruker kan ikke akseptere restrisiko «Høy»');
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['risks' => $arr(array_merge($ri2, ['status' => 'Akseptert', 'acceptance' => ['by' => 'Noen Andre', 'date' => '2020-01-01', 'comment' => 'OK']]), $ri2)])], 'Safety Manager aksepterer restrisiko «Høy»');
$a = $r->data->risks[0]->acceptance ?? null;
T::sjekk($a && $a->by === 'Sara Alfa' && $a->date !== '2020-01-01' && $a->level === 'Høy' && $a->criteriaRef === 'Flyplassmanual 2.4.3', 'serveren setter navn, dato, nivå og henvisning, ikke det som ble sendt');
$ri3 = json_decode(json_encode($r->data->risks[0]), true);
$r = T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['risks' => $arr(array_merge($ri3, ['acceptance' => array_merge($ri3['acceptance'], ['by' => 'Falsk Navn', 'informed' => '2026-12-11', 'informedHow' => 'Brief'])]), $ri3)])], 'bruker registrerer at deltakerne er informert');
$a = $r->data->risks[0]->acceptance ?? null;
T::sjekk($a && $a->by === 'Sara Alfa' && $a->informedHow === 'Brief', 'aksepten kan ikke skrives om etterpå, men informasjonen lagres');
$sk = ['id' => 'RAP-2026-090', 'title' => 'Test', 'status' => 'Tiltak', 'type' => 'Hendelse'];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => $arr($sk)])], 'bruker melder en sak');
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => $arr(array_merge($sk, ['status' => 'Lukket', 'closedBy' => 'Meg']), $sk)])], 'bruker kan ikke lukke en sak');
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => $arr(array_merge($sk, ['status' => 'Lukket', 'closedBy' => 'Noen Andre', 'closeOv' => ['why' => 'Testsak. Lukkes uten årsak (1.108.0: bevisst overstyring).']]), $sk)])], 'Safety Manager lukker saken');
$l = array_values(array_filter($r->data->reports, fn($x) => $x->id === 'RAP-2026-090'))[0] ?? null;
T::sjekk($l && $l->closedBy === 'Sara Alfa' && $l->closedAt === (new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('Y-m-d'), 'serveren setter hvem som lukket og når');

/* 1.24.0: høy restrisiko lukkes og endringer godkjennes bare av øverste leder (her ansvarlig leder på EASA-plassen). */
T::tillatt($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['matrix' => $set(['scale' => 'LF', 'cells' => ['1A' => 'A', '3C' => 'H', '5E' => 'I']])])], 'Safety Manager på Bravo setter matrisen');
$hs = ['id' => 'RAP-2026-091', 'title' => 'Høy rest', 'status' => 'Tiltak', 'type' => 'Hendelse', 'res' => ['p' => 3, 's' => 'C']];
T::tillatt($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['reports' => $arr($hs)])], 'Safety Manager melder en sak med høy restrisiko');
T::nektet($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['reports' => $arr(array_merge($hs, ['status' => 'Lukket']), $hs)])], 'Safety Manager kan ikke lukke en sak med høy restrisiko');
$r = T::tillatt($amB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['reports' => $arr(array_merge($hs, ['status' => 'Lukket', 'closeOv' => ['why' => 'Testsak.']]), $hs)])], 'ansvarlig leder lukker saken med høy restrisiko');
$l = array_values(array_filter($r->data->reports, fn($x) => $x->id === 'RAP-2026-091'))[0] ?? null;
T::sjekk($l && $l->closedBy === 'Arne Bravo', 'serveren fører ansvarlig leder som den som lukket');
$en = ['id' => 'END-1', 'title' => 'Ny taksebane', 'step' => 'Til godkjenning'];
T::tillatt($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['changes' => $arr($en)])], 'Safety Manager legger fram en endring');
T::nektet($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['changes' => $arr(array_merge($en, ['step' => 'Godkjent']), $en)])], 'Safety Manager kan ikke godkjenne endringen');
$r = T::tillatt($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['changes' => $arr(array_merge($en, ['approvedBy' => 'Falsk']), $en)])], 'Safety Manager forsøker å skrive inn godkjenning');
T::sjekk(!isset($r->data->changes[0]->approvedBy), 'godkjenning kan ikke skrives inn uten at øverste leder godkjenner');
$r = T::tillatt($amB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['changes' => $arr(array_merge($en, ['step' => 'Godkjent']), $en)])], 'ansvarlig leder godkjenner endringen');
T::sjekk(($r->data->changes[0]->approvedBy ?? '') === 'Arne Bravo', 'serveren fører hvem som godkjente endringen');

echo "== Mottak parallelt med tiltak (1.30.0)\n";
$mt = ['id' => 'RAP-2026-095', 'title' => 'Mottakstest', 'status' => 'Tiltak', 'type' => 'Hendelse', 'severity' => 'C', 'createdBy' => $uA->user['id'], 'reporterId' => $uA->user['id']];
$r = T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => $arr($mt)])], 'bruker melder en sak');
$m0 = json_decode(json_encode(array_values(array_filter($r->data->reports, fn($x) => $x->id === 'RAP-2026-095'))[0] ?? null), true);
T::sjekk(($m0['status'] ?? '') === 'Tiltak', 'saken går rett til tiltak');
$r = T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => $arr(array_merge($m0, ['mottak' => ['sev' => 'E', 'rapportplikt' => 'nei']]), $m0)])], 'bruker sender klassifisering (godtas ikke)');
$m0b = array_values(array_filter($r->data->reports, fn($x) => $x->id === 'RAP-2026-095'))[0] ?? null;
T::sjekk($m0b && !isset($m0b->mottak), 'bare Safety Manager eller stedfortreder klassifiserer saken');
$gm = array_merge($m0, ['id' => 'RAP-2026-096', 'status' => 'Mottak']);
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => $arr($gm)])], 'sak i steget Mottak fra 1.25.0');
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => $arr(array_merge($gm, ['status' => 'Tiltak']), $gm)])], 'bruker kan ikke ta en sak fra 1.25.0 ut av mottaket');
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => $arr(array_merge($m0, ['mottak' => ['by' => 'Falsk', 'sev' => 'B', 'rapportplikt' => 'ja', 'kjent' => '2026-12-12T08:00', 'granskning' => 'ja']]), $m0)])], 'Safety Manager klassifiserer saken mens den er til tiltak');
$m1 = array_values(array_filter($r->data->reports, fn($x) => $x->id === 'RAP-2026-095'))[0] ?? null;
T::sjekk($m1 && $m1->status === 'Tiltak' && $m1->mottak->by === 'Sara Alfa' && $m1->mottak->rapportplikt === 'ja', 'serveren fører hvem som klassifiserte saken');
$m1a = json_decode(json_encode($m1), true);
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => $arr(array_merge($m1a, ['mottak' => array_merge($m1a['mottak'], ['by' => 'Noen Andre', 'rapportplikt' => 'nei'])]), $m1a)])], 'mottaket forsøkes skrevet om etterpå');
$m2 = array_values(array_filter($r->data->reports, fn($x) => $x->id === 'RAP-2026-095'))[0] ?? null;
T::sjekk($m2 && $m2->mottak->by === 'Sara Alfa' && $m2->mottak->rapportplikt === 'ja', 'mottaket kan ikke skrives om etterpå');

echo "== Sikkerhetsmål (1.30.0)\n";
$mal = ['id' => 'g1', 'text' => 'Ingen rullebaneinntrengninger', 'inds' => ['alv']];
$r = T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['goals' => $set([$mal])])], 'bruker sender sikkerhetsmål (godtas ikke)');
T::sjekk(empty($r->data->goals), 'sikkerhetsmål settes bare av ledelsen');
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['goals' => $set([$mal])])], 'Safety Manager setter sikkerhetsmål');
T::sjekk(($r->data->goals[0]->text ?? '') === 'Ingen rullebaneinntrengninger', 'sikkerhetsmålet er lagret');

echo "== Revisor og rollekombinasjoner (K3)\n";
$rv = ['id' => 'REV-1', 'name' => 'Intern revisjon', 'date' => '2027-01-10', 'status' => 'Planlagt', 'target' => ['kind' => 'sms', 'id' => ''], 'lead' => $smA->user['id'], 'team' => []];
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['revs' => $arr($rv)])], 'Safety Manager kan ikke revidere hele SMS-et', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['revs' => $arr(array_merge($rv, ['lead' => $smB->user['id']]))])], 'revisor må være bruker på plassen', 400);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['revs' => $arr(array_merge($rv, ['lead' => '']))])], 'revisjon uten revisor (fritekst) avvises', 400);
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['revs' => $arr(array_merge($rv, ['lead' => $uA->user['id']]))])], 'bruker uten ansvar for området kan være revisor');
/* 1.36.0: sikkerhetsdirektiv fra myndigheten er ikke en revisjon. Safety Manager kan følge det opp, men en revisjon kan ikke gjøres om til direktiv. */
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['revs' => $arr(array_merge($rv, ['lead' => $uA->user['id'], 'type' => 'Sikkerhetsdirektiv fra myndigheten']), array_merge($rv, ['lead' => $uA->user['id']]))])], 'en revisjon kan ikke gjøres om til sikkerhetsdirektiv for å slippe kravet til uavhengig revisor', 400);
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['revs' => $arr(['id' => 'REV-SD', 'name' => 'SD-2026-01', 'type' => 'Sikkerhetsdirektiv fra myndigheten', 'date' => '2026-12-12', 'status' => 'Planlagt', 'target' => ['kind' => 'sms', 'id' => ''], 'lead' => $smA->user['id'], 'team' => []])])], 'Safety Manager følger opp et sikkerhetsdirektiv fra myndigheten');

echo "== Kompetansehistorikk (1.40.0)\n";
$k1 = ['id' => 'u1:kp-drv', 'user' => 'u1', 'req' => 'kp-drv', 'date' => '2026-01-10', 'exp' => '', 'by' => 'Sara', 'at' => '2026-01-10'];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['comps' => $arr($k1)])], 'kompetanse registreres');
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['comps' => $arr(array_merge($k1, ['date' => '2026-11-01', 'at' => '2026-11-01']), $k1)])], 'kompetanse fornyes');
$kh = $r->data->compsHist ?? [];
T::sjekk(count($kh) === 1 && $kh[0]->date === '2026-01-10' && $kh[0]->removed === false && $kh[0]->replacedBy === $smA->user['id'], 'den gamle registreringen er arkivert på serveren');
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['comps' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['u1:kp-drv'], 'nw' => [], 'order' => []]])], 'kompetanse fjernes');
T::sjekk(count($r->data->compsHist ?? []) === 2 && ($r->data->compsHist[1]->removed ?? false) === true, 'fjernet registrering er arkivert');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['compsHist' => $set([])])], 'historikken kan ikke slettes, heller ikke av Safety Manager', 409);

echo "== Status fra før LuBaS (1.102.0)\n";
$uid = $uA->user['id']; $kU = ['id' => $uid . ':kp-x', 'user' => $uid, 'req' => 'kp-x', 'date' => '2026-03-01', 'exp' => '', 'due' => '', 'by' => 'Bruker', 'at' => '2026-12-14'];
$r = T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['comps' => $arr($kU)])], 'vanlig bruker sender kompetanse på seg selv (godtas ikke)');
T::sjekk(!array_filter((array)($r->data->comps ?? []), fn($c) => $c->id === $kU['id']), 'kompetanse fra en vanlig bruker lagres ikke');
$kP = array_merge($kU, ['id' => $uid . ':kp-y', 'req' => 'kp-y', 'exp' => '2027-03-01', 'via' => 'opprettelse', 'prior' => ['basis' => 'Kursbevis sett, kopi i personalmappen', 'by' => 'Falsk', 'at' => '2020-01-01']]);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['comps' => $arr(array_merge($kP, ['prior' => ['basis' => ' ']]))])], 'kompetanse fra før uten grunnlag avvises', 400);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['comps' => $arr(array_merge($kP, ['date' => '2099-01-01']))])], 'dato tatt frem i tid avvises', 400);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['comps' => $arr(array_merge($kP, ['exp' => '2026-01-01']))])], 'utløp før dato tatt avvises', 400);
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['comps' => $arr($kP)])], 'Safety Manager registrerer kompetanse fra før med grunnlag');
$kr = array_values(array_filter((array)$r->data->comps, fn($c) => $c->id === $kP['id']))[0] ?? null;
T::sjekk($kr && $kr->prior->byId === $smA->user['id'] && $kr->prior->by !== 'Falsk' && $kr->prior->at !== '2020-01-01' && $kr->prior->date === '2026-03-01', 'serveren stempler hvem og når');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM journal WHERE landingsplass_id='lp-a' AND post_id LIKE 'jF-%' AND data LIKE '%Kursbevis sett%'")->fetchColumn() === 1, 'registreringen er ført i journalen, som ikke kan endres');
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['comps' => $arr(array_merge($kr ? json_decode(json_encode($kr), true) : $kP, ['date' => '2026-06-01']), $kr ? json_decode(json_encode($kr), true) : $kP)])], 'kompetansen fornyes senere');
$kr2 = array_values(array_filter((array)$r->data->comps, fn($c) => $c->id === $kP['id']))[0] ?? null;
T::sjekk($kr2 && !isset($kr2->prior) && array_filter((array)$r->data->compsHist, fn($h) => $h->id === $kP['id'] && isset($h->prior)), 'grunnlaget følger den gamle registreringen til historikken');
$ck = ['id' => 'CK-PRIOR', 'title' => 'Friksjonsmåling', 'active' => true, 'intervalDays' => 30, 'records' => [['id' => 'R-P1', 'date' => '2026-12-01', 'by' => 'X', 'result' => 'Utført', 'note' => 'Før LuBaS', 'prior' => ['basis' => 'Protokoll i tidligere system'], 'onTime' => true]]];
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['checks' => $arr($ck)])], 'vanlig bruker kan ikke registrere sist utført før LuBaS', 403);
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['checks' => $arr($ck)])], 'Safety Manager registrerer sist utført før LuBaS');
$cr = array_values(array_filter((array)$r->data->checks, fn($c) => $c->id === 'CK-PRIOR'))[0]->records[0] ?? null;
T::sjekk($cr && $cr->prior->byId === $smA->user['id'] && $cr->onTime === null, 'gjennomføringen er stemplet og teller ikke i indikatoren');
$ck2 = json_decode(json_encode(array_values(array_filter((array)$r->data->checks, fn($c) => $c->id === 'CK-PRIOR'))[0]), true); $ck2b = $ck2; $ck2['records'][0]['prior']['basis'] = 'Endret';
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['checks' => $arr($ck2, $ck2b)])], 'grunnlaget kan ikke endres', 409);
$mt = ['id' => 'LG-P1', 'board' => 'LG', 'date' => '2026-10-01', 'status' => 'Gjennomført', 'prior' => ['basis' => 'Referat i arkivet'], 'parts' => [], 'present' => [], 'actions' => [], 'goals' => [], 'decisions' => [], 'riskIds' => []];
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['meetings' => $arr($mt)])], 'vanlig bruker kan ikke registrere møte fra før LuBaS', 403);
$r = T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['meetings' => $arr($mt)])], 'Safety Manager registrerer sist gjennomført møte før LuBaS');
$mr = array_values(array_filter((array)$r->data->meetings, fn($m) => $m->id === 'LG-P1'))[0] ?? null;
T::sjekk($mr && $mr->prior->byId === $smA->user['id'] && $mr->status === 'Gjennomført', 'møtet er stemplet');

echo "== Kjøretøy og vedlikehold (1.49.0)\n";
$vr1 = ['rid' => 'VR-1', 'date' => '2026-12-01', 'out' => '2026-12-02', 'type' => 'prev', 'items' => 'Bremser', 'who' => 'Verksted AS', 'by' => 'Sara', 'at' => '2026-12-02'];
$vh = ['id' => 'VEH-T1', 'name' => 'Brannbil 1', 'kind' => 'rffs', 'org' => '', 'prog' => 'VP-1', 'daily' => true, 'active' => true, 'next' => '2027-06-01', 'us' => false, 'usSince' => '', 'usNote' => '', 'placard' => false, 'recs' => [$vr1], 'by' => 'Sara', 'createdBy' => $smA->user['id'], 'at' => '2026-12-02'];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['vehicles' => $arr($vh)])], 'Safety Manager registrerer kjøretøy med vedlikehold');
$vr2 = ['rid' => 'VR-2', 'date' => '2026-12-12', 'out' => '', 'type' => 'corr', 'items' => 'Lekkasje', 'who' => 'Bjørn', 'by' => 'Bjørn', 'at' => '2026-12-12'];
$vhU = array_merge($vh, ['us' => true, 'usSince' => '2026-12-12', 'usNote' => 'Lekkasje', 'placard' => true, 'recs' => [$vr1, $vr2]]);
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['vehicles' => $arr($vhU, $vh)])], 'bruker melder kjøretøyet ute av drift og registrerer vedlikehold');
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['vehicles' => $arr(array_merge($vhU, ['prog' => 'Annet']), $vhU)])], 'bruker endrer ikke vedlikeholdsprogrammet til et kjøretøy andre har registrert');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['vehicles' => $arr(array_merge($vhU, ['recs' => [array_merge($vr1, ['items' => 'Endret']), $vr2]]), $vhU)])], 'vedlikeholdsregistreringer kan ikke endres, heller ikke av Safety Manager', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['vehicles' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['VEH-T1'], 'nw' => [], 'order' => []]])], 'kjøretøy med vedlikeholdsregistreringer kan ikke slettes', 409);

echo "== Utstyr med frist for kontroll (1.110.0)\n";
$er1 = ['rid' => 'ER-1', 'date' => '2026-12-01', 'result' => 'ok', 'note' => '', 'who' => 'Sara', 'by' => 'Sara', 'at' => '2026-12-01'];
$eq = ['id' => 'UT-T1', 'name' => 'Brannslukker A', 'kind' => 'Slokkeutstyr', 'place' => 'Plattform', 'serial' => 'BS-1', 'owner' => '', 'months' => 12, 'active' => true, 'next' => '2027-12-01', 'us' => false, 'usSince' => '', 'usNote' => '', 'recs' => [$er1], 'by' => 'Sara', 'createdBy' => $smA->user['id'], 'at' => '2026-12-01'];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['equipment' => $arr($eq)])], 'Safety Manager registrerer utstyr med kontroll');
$er2 = ['rid' => 'ER-2', 'date' => '2026-12-12', 'result' => 'avvik', 'note' => 'Lav trykk', 'who' => 'Bjørn', 'by' => 'Bjørn', 'at' => '2026-12-12'];
$eqU = array_merge($eq, ['us' => true, 'usSince' => '2026-12-12', 'usNote' => 'Lav trykk', 'recs' => [$er1, $er2], 'editBy' => 'Bjørn', 'editAt' => '2026-12-12']);
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['equipment' => $arr($eqU, $eq)])], 'bruker registrerer kontroll med avvik og melder utstyret ute av drift');
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['equipment' => $arr(array_merge($eqU, ['months' => 24]), $eqU)])], 'bruker endrer ikke hyppigheten for utstyr andre har registrert');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['equipment' => $arr(array_merge($eqU, ['recs' => [array_merge($er1, ['result' => 'avvik']), $er2]]), $eqU)])], 'kontrollregistreringer for utstyr kan ikke endres, heller ikke av Safety Manager', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['equipment' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['UT-T1'], 'nw' => [], 'order' => []]])], 'utstyr med kontrollregistreringer kan ikke slettes', 409);
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['equipment' => $arr(array_merge($eqU, ['active' => false]), $eqU)])], 'Safety Manager faser ut utstyret');

echo "== Rapporter om baneforhold (1.54.0)\n";
$rc = ['id' => 'RCR-T1', 'at' => '2026-12-12T06:10', 'rwy' => '07', 'width' => '', 'thirds' => [['code' => 5, 'cov' => 100, 'depth' => 3, 'desc' => 'WET SNOW']], 'remarks' => '', 'ats' => true, 'ais' => true, 'notam' => false, 'by' => 'Bjørn', 'createdBy' => $uA->user['id'], 'saved' => naa()];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['rcr' => $arr($rc)])], 'bruker registrerer en rapport om baneforhold');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['rcr' => $arr(array_merge($rc, ['rwy' => '25']), $rc)])], 'en sendt rapport kan ikke endres, heller ikke av Safety Manager', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['rcr' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['RCR-T1'], 'nw' => [], 'order' => []]])], 'en sendt rapport kan ikke slettes', 409);

echo "== Viltlogg (1.61.0)\n";
$vl = ['id' => 'VL-T1', 'at' => '2026-12-12T07:30', 'species' => 'Måke', 'count' => 40, 'loc' => 'Sørenden', 'act' => 'scare', 'actTxt' => 'Pyroteknikk', 'res' => 'gone', 'note' => '', 'by' => 'Bjørn', 'createdBy' => $uA->user['id'], 'saved' => naa()];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildLog' => $arr($vl)])], 'bruker registrerer en observasjon i viltloggen');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildLog' => $arr(array_merge($vl, ['count' => 4]), $vl)])], 'en innførsel i viltloggen kan ikke endres, heller ikke av Safety Manager', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildLog' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['VL-T1'], 'nw' => [], 'order' => []]])], 'en innførsel i viltloggen kan ikke slettes', 409);
T::nektet($rA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildLog' => $arr(array_merge($vl, ['id' => 'VL-T2']))])], 'lesetilgang registrerer ikke i viltloggen');

echo "== Oversendt viltdata (1.90.0)\n";
$vs = ['id' => 'VS-T1', 'date' => '2026-12-12', 'from' => '2026-01-01', 'to' => '2026-12-12', 'rcpt' => 'Mottaker', 'what' => 'Observasjoner og kollisjoner', 'nObs' => 1, 'nCol' => 0, 'note' => '', 'by' => 'Bjørn', 'createdBy' => $uA->user['id'], 'saved' => naa()];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildSent' => $arr($vs)])], 'bruker registrerer en oversendelse av viltdata');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildSent' => $arr(array_merge($vs, ['rcpt' => 'Annen']), $vs)])], 'en oversendelse av viltdata kan ikke endres, heller ikke av Safety Manager', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildSent' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['VS-T1'], 'nw' => [], 'order' => []]])], 'en oversendelse av viltdata kan ikke slettes', 409);

echo "== Vurdering av viltfaren (1.93.0)\n";
$va = ['id' => 'VV-T1', 'date' => '2026-12-12', 'next' => '2027-12-12', 'by' => 'Bjørn', 'comp' => 'Viltkontrollør', 'area' => 'Plassen', 'species' => [['name' => 'Måke', 'obs' => 3, 'strikes' => 1, 'p' => 3, 's' => 'C', 'lvl' => 'Tolerabel', 'act' => '']], 'conc' => 'Måker', 'problem' => false, 'createdBy' => $smA->user['id'], 'saved' => naa()];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildAssess' => $arr($va)])], 'Safety Manager registrerer en vurdering av viltfaren');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildAssess' => $arr(array_merge($va, ['conc' => 'Endret']), $va)])], 'en vurdering av viltfaren kan ikke endres', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildAssess' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['VV-T1'], 'nw' => [], 'order' => []]])], 'en vurdering av viltfaren kan ikke slettes', 409);

echo "== Kjøretillatelser (1.63.0)\n";
$kb = ['id' => 'KB-T1', 'date' => '2026-12-11', 'sev' => 'minor', 'desc' => 'Kjørte uten klarering', 'action' => 'warn', 'rep' => '', 'repeatOk' => false, 'by' => 'Siri', 'at' => '2026-12-12'];
$kt = ['id' => 'KT-T1', 'user' => $uA->user['id'], 'name' => 'Bjørn', 'emp' => '', 'areas' => 'Oppstillingsplass', 'man' => false, 'task' => true, 'lic' => true, 'empTr' => true, 'issued' => '2026-12-01', 'state' => 'ok', 'why' => '', 'viol' => [$kb], 'by' => 'Siri', 'at' => '2026-12-12'];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['drvAuth' => $arr($kt)])], 'bruker sender en kjøretillatelse');
T::sjekk(!property_exists($smsRaa('lp-a'), 'drvAuth'), 'vanlig bruker kan ikke gi kjøretillatelser (ignorert)');
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['drvAuth' => $arr($kt)])], 'Safety Manager registrerer en kjøretillatelse med et brudd');
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['drvAuth' => $arr(array_merge($kt, ['state' => 'susp', 'why' => 'Gjentatte brudd']), $kt)])], 'Safety Manager suspenderer tillatelsen');
$kt2 = array_merge($kt, ['state' => 'susp', 'why' => 'Gjentatte brudd']);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['drvAuth' => $arr(array_merge($kt2, ['viol' => [array_merge($kb, ['sev' => 'serious'])]]), $kt2)])], 'et registrert brudd kan ikke endres', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['drvAuth' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['KT-T1'], 'nw' => [], 'order' => []]])], 'en tillatelse med brudd kan ikke slettes', 409);

echo "== NOTAM (1.66.0)\n";
$nt = ['id' => 'NOT-T1', 'sent' => '2026-12-12', 'act' => 'new', 'prevId' => '', 'subj' => 'b6', 'text' => 'RWY 07 ALS U/S', 'dur' => 'short', 'from' => '2026-12-12', 'to' => '2026-12-20', 'est' => true, 'lang' => 'en', 'prevNo' => '', 'no' => '', 'issued' => '', 'notIssued' => false, 'reviewed' => '', 'informed' => false, 'aip' => '', 'by' => 'Bjørn', 'createdBy' => $uA->user['id'], 'at' => '2026-12-12'];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['notams' => $arr($nt)])], 'bruker registrerer en NOTAM');
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['notams' => $arr(array_merge($nt, ['no' => 'A1234/26', 'issued' => '2026-12-12']), $nt)])], 'bruker registrerer nummeret når NOTAM-en er utstedt');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['notams' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['NOT-T1'], 'nw' => [], 'order' => []]])], 'en registrert NOTAM kan ikke slettes, heller ikke av Safety Manager', 409);

echo "== Flybevegelser (1.69.0)\n";
$mv = ['id' => 'MOV-T1', 'month' => '2026-11', 'ac' => 'DH8D', 'kind' => 'cat', 'n' => 120, 'pax' => 6000, 'by' => 'Siri', 'at' => '2026-12-12'];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['movements' => $arr($mv)])], 'bruker sender flybevegelser');
T::sjekk(!property_exists($smsRaa('lp-a'), 'movements'), 'vanlig bruker kan ikke registrere flybevegelser (ignorert)');
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['movements' => $arr($mv)])], 'Safety Manager registrerer flybevegelser');
T::sjekk(($smsRaa('lp-a')->movements[0]->n ?? 0) === 120, 'flybevegelsene er lagret');

echo "== Lysstatus (1.71.0)\n";
$lk = ['id' => 'LK-T1', 'at' => '2026-12-12T18:00', 'rwy' => 'RW-1', 'rows' => [['el' => 'LE-1', 'us' => 3, 'adj' => false, 'bar' => false]], 'note' => '', 'by' => 'Bjørn', 'createdBy' => $uA->user['id'], 'saved' => naa()];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['lightCfg' => ['t' => 'set', 'v' => ['rwys' => []]]])], 'bruker sender oppsett av lyselementer');
T::sjekk(!property_exists($smsRaa('lp-a'), 'lightCfg'), 'vanlig bruker kan ikke sette opp lyselementer (ignorert)');
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['lightChk' => $arr($lk)])], 'bruker registrerer en lyskontroll');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['lightChk' => $arr(array_merge($lk, ['rows' => [['el' => 'LE-1', 'us' => 0, 'adj' => false, 'bar' => false]]]), $lk)])], 'en registrert lyskontroll kan ikke endres', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['lightChk' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['LK-T1'], 'nw' => [], 'order' => []]])], 'en registrert lyskontroll kan ikke slettes', 409);

echo "== Hot spots (1.73.0)\n";
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['hotspots' => $arr(['id' => 'HS-T1', 'code' => 'HS1', 'place' => 'B', 'desc' => 'x', 'since' => '2026-12-01', 'meas' => [], 'aip' => '', 'removed' => '', 'riskId' => ''])])], 'bruker sender et hot spot');
T::sjekk(!property_exists($smsRaa('lp-a'), 'hotspots'), 'vanlig bruker kan ikke registrere hot spots (ignorert)');

echo "== Omgivelser (1.75.0)\n";
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['safeguard' => $arr(['id' => 'OMG-T1', 'found' => '2026-12-12', 'kind' => 'obst', 'place' => 'Kran', 'desc' => '', 'pen' => true, 'surf' => '', 'auth' => '', 'meas' => '', 'rep' => '', 'closed' => '', 'by' => 'Bjørn', 'createdBy' => $uA->user['id'], 'at' => '2026-12-12'])])], 'bruker registrerer et hinder');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['safeguard' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['OMG-T1'], 'nw' => [], 'order' => []]])], 'en registrering om omgivelsene kan ikke slettes', 409);

echo "== Responstidsprøver (1.78.0)\n";
$rt = ['id' => 'RT-T1', 'at' => '2026-12-12', 'to' => 'Bane 25', 'sec' => 140, 'next' => '', 'foam' => true, 'cond' => '', 'note' => '', 'by' => 'Bjørn', 'createdBy' => $uA->user['id'], 'saved' => naa()];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['rffsTime' => $arr($rt)])], 'bruker registrerer en responstidsprøve');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['rffsTime' => $arr(array_merge($rt, ['sec' => 100]), $rt)])], 'en registrert responstidsprøve kan ikke endres', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['rffsTime' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['RT-T1'], 'nw' => [], 'order' => []]])], 'en registrert responstidsprøve kan ikke slettes', 409);

echo "== Journal\n";
$j1 = ['id' => 'j1', 'at' => '2026-12-10T10:00:00Z', 'by' => 'Bjørn Alfa', 'kind' => 'post', 'text' => 'Vaktskifte', 'ref' => ''];
T::tillatt($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['journal' => ['t' => 'arr', 'id' => 'id', 'up' => [$j1], 'rm' => [], 'nw' => ['j1'], 'order' => ['j1']]])], 'ny post i journalen');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM journal WHERE post_id='j1'")->fetchColumn() === 1, 'posten er lagret i journaltabellen');
$j1['text'] = 'Endret i ettertid';
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['journal' => ['t' => 'arr', 'id' => 'id', 'up' => [$j1], 'rm' => [], 'nw' => [], 'order' => ['j1']]])], 'endring av journalpost stoppes', 409);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['journal' => ['t' => 'arr', 'id' => 'id', 'up' => [], 'rm' => ['j1'], 'nw' => [], 'order' => []]])], 'sletting av journalpost stoppes, også for Safety Manager', 409);
try { $pdo->exec("UPDATE journal SET data='x'"); T::sjekk(false, 'databasen stopper endring i journalen'); } catch (PDOException $e) { T::sjekk(true, 'databasen stopper endring i journalen'); }
try { $pdo->exec("DELETE FROM logg"); T::sjekk(false, 'databasen stopper sletting i loggen'); } catch (PDOException $e) { T::sjekk(true, 'databasen stopper sletting i loggen'); }

echo "== Låste registre: kopi med samme id (gjennomgang 13.12.2026)\n";
/* En låst post kunne skjules bak en kopi med samme id: [endret post, opprinnelig post] i én liste. Serveren teller nå hver id. */
$sd = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data;
foreach (['wildLog' => 'species', 'rcr' => 'rwy', 'rffsTime' => 'to', 'lightChk' => 'note', 'wildSent' => 'rcpt'] as $liste => $felt) {
  $orig = $sd->$liste[0]; $fals = clone $orig; $fals->$felt = 'Forfalsket';
  T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch([$liste => ['t' => 'set', 'v' => array_merge([$fals, $orig], array_slice($sd->$liste, 1))]])], "$liste: en endret kopi foran den låste posten stoppes", 409);
  T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch([$liste => ['t' => 'set', 'v' => array_merge($sd->$liste, [$fals])]])], "$liste: en endret kopi bak den låste posten stoppes", 409);
}
$vOrig = $sd->vehicles[0]; $vFals = json_decode(json_encode($vOrig)); $vFals->recs[0]->items = 'Forfalsket';
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['vehicles' => ['t' => 'set', 'v' => [$vFals, $vOrig]]])], 'kjøretøy: et kjøretøy med endrede registreringer ved siden av det opprinnelige stoppes', 409);
$dOrig = $sd->drvAuth[0]; $dFals = json_decode(json_encode($dOrig)); $dFals->viol[0]->sev = 'serious';
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['drvAuth' => ['t' => 'set', 'v' => [$dFals, $dOrig]]])], 'kjøretillatelser: en kopi med endret brudd stoppes', 409);
$vlNy = ['id' => 'VL-T9', 'at' => '2026-12-13T08:00', 'species' => 'Kråke', 'count' => 2, 'loc' => '', 'act' => 'none', 'actTxt' => '', 'res' => '', 'note' => '', 'by' => 'Sara Alfa', 'createdBy' => $smA->user['id'], 'saved' => naa()];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['wildLog' => ['t' => 'set', 'v' => array_merge($sd->wildLog, [$vlNy])]])], 'en ny innførsel med egen id kan fortsatt legges til');
T::sjekk(count($smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->wildLog) === count($sd->wildLog) + 1, 'viltloggen har den nye innførselen og ingen kopier');

echo "== Brukeradministrasjon\n";
T::tillatt($smA, 'userCreate', ['b' => ['email' => 'ny.a@test.no', 'name' => 'Ny Alfa', 'role' => 'user', 'airportIds' => ['lp-a']]], 'Safety Manager oppretter bruker på egen landingsplass');
T::nektet($smA, 'userCreate', ['b' => ['email' => 'ny.b@test.no', 'name' => 'Ny Bravo', 'role' => 'user', 'airportIds' => ['lp-b']]], 'Safety Manager oppretter ikke bruker på annen landingsplass');
T::nektet($smA, 'userCreate', ['b' => ['email' => 'adm2@test.no', 'name' => 'Adm', 'role' => 'admin', 'airportIds' => []]], 'Safety Manager lager ikke Driftsadministrator');
T::nektet($uA, 'userCreate', ['b' => ['email' => 'x@test.no', 'name' => 'X', 'role' => 'user', 'airportIds' => ['lp-a']]], 'vanlig bruker lager ikke brukere');
T::nektet($uA, 'userUpdate', ['id' => $uA->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-a'], 'funcs' => ['smgr']]], 'bruker gir seg ikke selv mer tilgang');
T::nektet($smA, 'userUpdate', ['id' => $smB->user['id'], 'b' => ['role' => 'user', 'airportIds' => ['lp-b']]], 'Safety Manager endrer ikke brukere på andre landingsplasser');
T::nektet($rA, 'usersList', null, 'lesetilgang ser ikke brukeradministrasjonen');
$liste = $smA->kall('usersList'); T::sjekk(!array_filter($liste->users, fn($u) => $u->email === 'sm.b@test.no'), 'Safety Manager på Alfa ser ikke brukerne på Bravo');
T::sjekk(!str_contains(json_encode($liste), 'pw_hash') && !str_contains(json_encode($liste), 'totp_secret'), 'brukerlisten har ikke passord-hash eller tofaktornøkkel');
T::tillatt($smA, 'userResetTotp', ['id' => $uA->user['id']], 'Safety Manager nullstiller tofaktor for bruker');
T::nektet($adm, 'userDelete', ['id' => $adm->user['id']], 'Driftsadministrator sletter ikke seg selv');
T::nektet($adm, 'userUpdate', ['id' => $adm->user['id'], 'b' => ['role' => 'admin', 'airportIds' => [], 'disabled' => true]], 'siste Driftsadministrator kan ikke deaktiveres', 409);

echo "== Åpne oppgaver når en bruker deaktiveres\n";
$opp = ['id' => 'T-1', 'text' => 'Hemmelig oppgave', 'owner' => 'u:' . $uA->user['id'], 'done' => false];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['tasks' => ['t' => 'arr', 'id' => 'id', 'up' => [$opp], 'rm' => [], 'nw' => ['T-1'], 'order' => ['T-1']]])], 'Safety Manager gir bruker en oppgave');
$g = T::tillatt($adm, 'userOpenWork', ['id' => $uA->user['id']], 'Driftsadministrator ser åpne oppgaver før deaktivering');
T::sjekk(count($g) === 1 && $g[0]->count === 1 && $g[0]->items === ['Oppgaver: 1'], 'Driftsadministrator får bare antall per type');
T::sjekk(!str_contains(json_encode($g, JSON_UNESCAPED_UNICODE), 'Hemmelig'), 'Driftsadministrator får ikke teksten i oppgaven');
T::nektet($smB, 'userOpenWork', ['id' => $uA->user['id']], 'Safety Manager på Bravo ser ikke oppgavene på Alfa');
T::nektet($adm, 'userMoveWork', ['id' => $uA->user['id'], 'aid' => 'lp-a', 'to' => 'u:' . $smB->user['id']], 'ny eier må ha tilgang til landingsplassen', 400);
$r = T::tillatt($adm, 'userMoveWork', ['id' => $uA->user['id'], 'aid' => 'lp-a', 'to' => 'u:' . $smA->user['id']], 'Driftsadministrator flytter oppgavene');
T::sjekk(!isset($r->data), 'flyttingen sender ikke SMS-dataene tilbake');
$d = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data;
$t1 = current(array_filter((array)($d->tasks ?? []), fn($t) => ($t->id ?? '') === 'T-1')) ?: null; /* 1.108.0: lukkingen over gir også en oppgave om overstyringen */
T::sjekk(($t1->owner ?? '') === 'u:' . $smA->user['id'] && ($t1->text ?? '') === 'Hemmelig oppgave', 'oppgaven har ny eier, og ingenting ble slettet');
T::sjekk(count($adm->kall('userOpenWork', ['id' => $uA->user['id']])) === 0, 'brukeren har ingen åpne oppgaver igjen');
T::nektet($adm, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'adminOp' => true, 'patch' => $patch(['tasks' => ['t' => 'arr', 'id' => 'id', 'up' => [$opp], 'rm' => [], 'nw' => [], 'order' => ['T-1']]])], 'Driftsadministrator skriver ikke i SMS, heller ikke med adminOp');

echo "== Filer\n";
$tmp = tempnam(sys_get_temp_dir(), 'lppf'); file_put_contents($tmp, "Prosedyre for test\n");
[$h, $j] = $uA->raa('filePut', null, true, ['aid' => 'lp-a', 'fil' => new CURLFile($tmp, 'text/plain', 'prosedyre.txt')]);
T::sjekk($h === 200 && $j->ok, 'bruker laster opp fil på egen landingsplass'); $ref = $j->r->ref ?? '';
[$h] = $rA->raa('fileGet', ['aid' => 'lp-a', 'ref' => $ref]); T::sjekk($h === 200, 'lesetilgang henter filen');
T::nektet($smB, 'fileGet', ['aid' => 'lp-a', 'ref' => $ref], 'Safety Manager på Bravo henter ikke filen');
T::nektet($ml, 'fileGet', ['aid' => 'lp-a', 'ref' => $ref], 'bruker med eldre rolle henter ikke dokumenter');
T::nektet($adm, 'fileGet', ['aid' => 'lp-a', 'ref' => $ref], 'Driftsadministrator henter ikke dokumenter');
[$h] = $rA->raa('filePut', null, true, ['aid' => 'lp-a', 'fil' => new CURLFile($tmp, 'text/plain', 'x.txt')]); T::sjekk($h === 403, 'lesetilgang laster ikke opp');
T::nektet($uA, 'fileGet', ['aid' => 'lp-a', 'ref' => '../../config.php'], 'stiangrep mot fillageret', 404);

echo "== Myndighet\n";
$pdo->prepare("INSERT INTO mlfm_saker (id, landingsplass_id, myndighet, data, sendt_at) VALUES ('gml-1', 'lp-a', 'MLFM', '{\"id\":\"gml-1\"}', '2026-12-01T10:00:00.000Z')")->execute();
foreach (['mlfmList', 'mlfmAdd', 'mlfmSet', 'mlfmOverview', 'mlfmReports', 'mlfmHtml'] as $f) T::nektet($smA, $f, null, "$f er fjernet", 404);
T::nektet($uA, 'ltAdd', ['x' => ['airportId' => 'lp-a', 'authority' => 'LT', 'reportId' => 'RAP-2026-001', 'title' => 'Test']], 'vanlig bruker registrerer ikke saker til myndigheten');
T::nektet($smA, 'ltAdd', ['x' => ['airportId' => 'lp-a', 'authority' => 'LT', 'reportId' => 'R', 'title' => 'Test']], 'militær plass uten EASA registrerer ikke til Luftfartstilsynet', 400);
$lt = T::tillatt($smB, 'ltAdd', ['x' => ['airportId' => 'lp-b', 'authority' => 'LT', 'reportId' => 'RAP-2026-002', 'title' => 'Hendelse', 'note' => 'Meldt i Altinn']], 'Safety Manager på EASA-plass registrerer rapport til Luftfartstilsynet');
T::sjekk(count($smB->kall('ltList', ['aid' => ''])) === 1, 'Bravo ser egen sak');
T::sjekk(count($smA->kall('ltList', ['aid' => ''])) === 0, 'Alfa ser ikke saken på Bravo, og eldre saker til MLFM vises ikke');
T::sjekk(count($adm->kall('ltList', ['aid' => ''])) === 0, 'Driftsadministrator ser ikke sakene');
T::tillatt($smB, 'ltSet', ['id' => $lt->id, 'patch' => ['status' => 'lukket'], 'entry' => ['what' => 'Lukket']], 'Safety Manager lukker saken');
T::nektet($smA, 'ltSet', ['id' => $lt->id, 'patch' => ['status' => 'lukket']], 'Alfa endrer ikke saken på Bravo');
T::nektet($smA, 'ltSet', ['id' => 'gml-1', 'patch' => ['status' => 'lukket']], 'eldre sak til MLFM kan ikke endres', 404);
/* 1.25.0: én logg «Til myndigheten». Militær plass registrerer til militær luftfartsmyndighet. Eldre saker til MLFM vises fortsatt ikke. */
T::nektet($smB, 'ltAdd', ['x' => ['airportId' => 'lp-b', 'authority' => 'MIL', 'title' => 'Test']], 'EASA-plass uten militær profil registrerer ikke til militær luftfartsmyndighet', 400);
T::nektet($smA, 'ltAdd', ['x' => ['airportId' => 'lp-a', 'authority' => 'XYZ', 'title' => 'Test']], 'ukjent myndighet avvises', 400);
$mil = T::tillatt($smA, 'ltAdd', ['x' => ['airportId' => 'lp-a', 'authority' => 'MIL', 'reportId' => 'RAP-2026-001', 'title' => 'Varsel om fugl', 'kind' => 'Varsel om forhold som gir risiko for luftfartøy (forskriften § 16)']], 'Safety Manager på militær plass registrerer rapport til militær luftfartsmyndighet');
$la = $smA->kall('ltList', ['aid' => 'lp-a']);
T::sjekk(count($la) === 1 && $la[0]->authority === 'MIL' && $la[0]->sentBy === 'Sara Alfa', 'Alfa ser bare sin egen rapport, med myndighet og hvem som registrerte');
T::sjekk(count($smB->kall('ltList', ['aid' => ''])) === 1, 'Bravo ser ikke rapporten på Alfa');
T::tillatt($smA, 'ltSet', ['id' => $mil->id, 'patch' => ['ltRef' => 'MLM 26/12'], 'entry' => ['what' => 'Referanse ført']], 'Safety Manager fører referansen');
T::sjekk($pdo->query("SELECT COUNT(*) FROM mlfm_saker WHERE id='gml-1'")->fetchColumn() == 1, 'eldre sak til MLFM blir liggende i databasen');
echo "== Måling av sikkerhetskultur (1.33.0)\n";
$idag = (new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('Y-m-d'); $om = (new DateTime('+14 days', new DateTimeZone('Europe/Oslo')))->format('Y-m-d');
T::nektet($uA, 'kulturNew', ['aid' => 'lp-a', 'x' => ['from' => $idag, 'to' => $om]], 'vanlig bruker starter ikke en måling');
T::nektet($smB, 'kulturNew', ['aid' => 'lp-a', 'x' => ['from' => $idag, 'to' => $om]], 'ledelsen på Bravo starter ikke måling på Alfa');
T::nektet($smA, 'kulturNew', ['aid' => 'lp-a', 'x' => ['from' => $om, 'to' => $idag]], 'sluttdato før startdato avvises', 400);
$ku = T::tillatt($smA, 'kulturNew', ['aid' => 'lp-a', 'x' => ['from' => $idag, 'to' => $om]], 'Safety Manager starter en måling på Alfa');
T::nektet($smA, 'kulturNew', ['aid' => 'lp-a', 'x' => ['from' => $idag, 'to' => $om]], 'bare én åpen måling om gangen', 400);
T::nektet($smB, 'kulturList', ['aid' => 'lp-a'], 'Bravo ser ikke målingene på Alfa');
T::nektet($smB, 'kulturAnswer', ['id' => $ku->id, 'svar' => ['rap1' => 5]], 'Bravo kan ikke svare på målingen på Alfa');
T::nektet($adm, 'kulturAnswer', ['id' => $ku->id, 'svar' => ['rap1' => 5]], 'Driftsadministrator svarer ikke');
T::nektet($uA, 'kulturAnswer', ['id' => $ku->id, 'svar' => ['rap1' => 9]], 'svar utenfor skalaen avvises', 400);
T::nektet($uA, 'kulturAnswer', ['id' => $ku->id, 'svar' => ['ukjent' => 3]], 'ukjent påstand avvises', 400);
T::tillatt($uA, 'kulturAnswer', ['id' => $ku->id, 'svar' => ['rap1' => 4, 'rk1' => 2, 'led1' => 5]], 'bruker svarer');
T::tillatt($rA, 'kulturAnswer', ['id' => $ku->id, 'svar' => ['rap1' => 5]], 'lesetilgang svarer');
T::nektet($uA, 'kulturAnswer', ['id' => $ku->id, 'svar' => ['rap1' => 1]], 'samme bruker kan ikke svare to ganger', 409);
$sv = $pdo->query("SELECT * FROM kultur_svart WHERE maaling_id=" . $pdo->quote($ku->id))->fetchAll(PDO::FETCH_ASSOC);
$sm = $pdo->query("SELECT * FROM kultur_sum WHERE maaling_id=" . $pdo->quote($ku->id))->fetchAll(PDO::FETCH_ASSOC);
T::sjekk(count($sv) === 2 && array_keys($sv[0]) === ['maaling_id', 'bruker_id'], 'hvem som har svart lagres uten svarene');
T::sjekk(count($sm) === 4 && !array_diff(array_keys($sm[0]), ['maaling_id', 'sporsmal', 'verdi', 'antall']) && (int)$pdo->query("SELECT antall FROM kultur_sum WHERE maaling_id=" . $pdo->quote($ku->id) . " AND sporsmal='rap1' AND verdi=5")->fetchColumn() === 1, 'svarene lagres bare som summer per påstand og verdi');
$logg = (string)$pdo->query("SELECT GROUP_CONCAT(COALESCE(detalj,'')) FROM logg WHERE handling LIKE 'kultur%'")->fetchColumn();
T::sjekk(!str_contains($logg, 'rap1') && !str_contains($logg, 'led1'), 'loggen inneholder ikke svarene');
$lu = $uA->kall('kulturList', ['aid' => 'lp-a']); $ls = $smA->kall('kulturList', ['aid' => 'lp-a']);
T::sjekk($lu->items[0]->answered === true && !isset($lu->items[0]->n) && $lu->items[0]->result === null && $ls->items[0]->n === 2 && $ls->canManage === true && $lu->canManage === false, 'mens målingen pågår: brukeren ser at hen har svart, bare ledelsen ser antallet, ingen ser resultatet');
T::nektet($uA, 'kulturClose', ['id' => $ku->id], 'vanlig bruker lukker ikke målingen');
T::tillatt($smA, 'kulturClose', ['id' => $ku->id], 'Safety Manager lukker målingen');
$l2 = $uA->kall('kulturList', ['aid' => 'lp-a']);
T::sjekk($l2->items[0]->closed === true && $l2->items[0]->tooFew === true && $l2->items[0]->result === null, 'under fem svar: resultatet vises ikke');
T::nektet($rA, 'kulturAnswer', ['id' => $ku->id, 'svar' => ['rap2' => 3]], 'lukket måling tar ikke imot svar', 400);
$pdo->prepare('INSERT INTO kultur_maaling (id, landingsplass_id, data, fra, til, lukket_at, antall, laget_at) VALUES (?,?,?,?,?,?,?,?)')->execute(['ku-test5', 'lp-a', '{"title":"Måling 2025"}', '2025-03-01', '2025-03-21', null, 5, '2025-03-01T00:00:00.000Z']);
$pdo->prepare('INSERT INTO kultur_sum (maaling_id, sporsmal, verdi, antall) VALUES (?,?,?,?),(?,?,?,?)')->execute(['ku-test5', 'rap1', 4, 3, 'ku-test5', 'rap1', 2, 2]);
$l3 = $rA->kall('kulturList', ['aid' => 'lp-a']); $m5 = array_values(array_filter($l3->items, fn($m) => $m->id === 'ku-test5'))[0] ?? null;
T::sjekk($m5 && $m5->closed && $m5->n === 5 && (array)$m5->result->rap1 == ['4' => 3, '2' => 2], 'lukket måling med fem svar: summene vises for alle på plassen');
$c = T::tillatt($rA, 'compare', null, 'lesetilgang ser status for egne plasser');
T::sjekk(array_column(json_decode(json_encode($c), true), 'aid') === ['lp-a'], 'lesetilgang ser bare Alfa, ingen tall fra andre plasser');
$c = T::tillatt($smA, 'compare', null, 'Safety Manager ser status og tall for egne plasser (D7)');
T::sjekk(array_column(json_decode(json_encode($c), true), 'aid') === ['lp-a'] && isset($c[0]->status), 'Safety Manager ser bare Alfa, med status');
T::sjekk(property_exists($c[0], 'samsvar') && $c[0]->funn === 0 && $c[0]->svakeBarrierer === 0 && $c[0]->kultur && $c[0]->kultur->snitt == 3.2 && $c[0]->kultur->aar === '2025' && property_exists($c[0], 'hist'), 'sammenligningen for ledelsen har samsvar, funn, barrierer og sikkerhetskultur (bare egne plasser) ' . json_encode($c[0]));
$c = T::tillatt($adm, 'compare', null, 'Driftsadministrator ser sammenligningen');
T::sjekk(!property_exists($c[0], 'samsvar') && !property_exists($c[0], 'kultur') && !property_exists($c[0], 'hist'), 'Driftsadministrator får ikke samsvar, sikkerhetskultur eller indikatortrend i sammenligningen');
T::sjekk(count($c) === 3 && !preg_match('/Bjørn|Sara|RAP-2026|Test/u', json_encode($c, JSON_UNESCAPED_UNICODE)), 'sammenligningen har bare tall, ingen navn eller saker');

echo "== Logo\n";
$png = function (int $b, int $h): string { if (function_exists('imagecreatetruecolor')) { $im = imagecreatetruecolor($b, $h); ob_start(); imagepng($im); return (string)ob_get_clean(); }
  return base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='); };
$anonL = new Klient('anonym-logo'); $anonL->status();
$l0 = T::tillatt($anonL, 'logo', null, 'logoen kan hentes uten innlogging (for innloggingssiden)');
T::sjekk($l0 && $l0->lys === null, 'uten egen logo brukes LuBaS-logoen');
T::nektet($smA, 'logoPut', ['variant' => 'lys', 'data' => base64_encode($png(10, 10))], 'Safety Manager kan ikke bytte logoen');
T::nektet($anonL, 'logoPut', ['variant' => 'lys', 'data' => base64_encode($png(10, 10))], 'logoen kan ikke byttes uten innlogging', 401);
T::nektet($adm, 'logoPut', ['variant' => 'lys', 'data' => base64_encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')], 'SVG avvises', 400);
T::nektet($adm, 'logoPut', ['variant' => 'lys', 'data' => base64_encode("\x89PNG\r\n\x1a\n" . str_repeat('x', 520000))], 'for stor fil avvises', 400);
T::nektet($adm, 'logoPut', ['variant' => 'lys', 'data' => base64_encode("\x89PNG\r\n\x1a\n" . 'ikke et bilde')], 'fil som bare later som den er PNG, avvises', 400);
T::nektet($adm, 'metaPut', ['items' => [['id' => 'logo', 'lys' => 'data:image/svg+xml;base64,AAAA']]], 'logoen kan ikke legges inn utenom kontrollen', 400);
if (function_exists('imagecreatetruecolor')) {
  T::nektet($adm, 'logoPut', ['variant' => 'lys', 'data' => base64_encode($png(2100, 10))], 'for stort bilde (over 2000 px) avvises', 400);
  $l1 = T::tillatt($adm, 'logoPut', ['variant' => 'lys', 'data' => 'data:image/png;base64,' . base64_encode($png(40, 20))], 'Driftsadministrator bytter logoen');
  T::sjekk($l1 && str_starts_with((string)$l1->lys, 'data:image/png;base64,'), 'logoen lagres som PNG');
  T::sjekk($anonL->kall('logo')->lys === $l1->lys, 'den nye logoen vises på innloggingen');
  T::sjekk(!isset($smA->kall('start')->meta->logo), 'logoen sendes ikke med i start');
  $l2 = T::tillatt($adm, 'logoReset', null, 'Driftsadministrator går tilbake til LuBaS-logoen');
  T::sjekk($l2 && $l2->lys === null && $anonL->kall('logo')->lys === null, 'LuBaS-logoen er tilbake');
  $lg = $adm->kall('logList', ['limit' => 50]); T::sjekk(count(array_filter($lg, fn($l) => in_array($l->action, ['logo.put', 'logo.reset'], true))) >= 2, 'byttet og tilbakestillingen er logget');
} else {
  [$h, $j] = $adm->raa('logoPut', ['variant' => 'lys', 'data' => base64_encode($png(1, 1))]); T::sjekk($h === 503, 'uten GD sier serveren fra og lagrer ingenting');
}

echo "== Rollekombinasjoner (EASA)\n";
T::nektet($adm, 'userUpdate', ['id' => $amB->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-b'], 'funcs' => ['am', 'smgr'], 'henvisning' => 'Utnevnelse 2026']], 'accountable manager og Safety Manager stoppes på plass som ikke er mindre kompleks', 409);
T::tillatt($adm, 'userUpdate', ['id' => $smB->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-b'], 'funcs' => ['smgr', 'cmm', 'opadm'], 'henvisning' => 'Utnevnelse 2026']], 'compliance monitoring manager og Safety Manager godtas (vilkår)');
T::tillatt($adm, 'airportsPut', ['items' => [$lp('lp-b', 'Bravo', ['easa' => true, 'codeNumber' => 3, 'certNo' => 'NO.ADR.999', 'lessComplex' => true, 'lessComplexRef' => 'Brev fra Luftfartstilsynet 1.12.2026'])]], 'Driftsadministrator merker Bravo som mindre kompleks');
echo "== Sertifikatet på EASA-plass (1.94.0)\n";
$bc = ['easa' => true, 'codeNumber' => 3, 'certNo' => 'NO.ADR.999', 'lessComplex' => true, 'lessComplexRef' => 'Brev fra Luftfartstilsynet 1.12.2026', 'certIssued' => '2020-05-01', 'certTerms' => 'Drift dag og natt, kode 3C'];
T::nektet($adm, 'airportsPut', ['items' => [$lp('lp-b', 'Bravo', array_merge($bc, ['certStatus' => 'overgitt']))]], 'overgitt sertifikat uten dato stoppes på serveren', 400);
T::nektet($adm, 'airportsPut', ['items' => [$lp('lp-b', 'Bravo', array_merge($bc, ['certIssued' => '2999-01-01']))]], 'utstedelsesdato frem i tid stoppes på serveren', 400);
T::tillatt($adm, 'airportsPut', ['items' => [$lp('lp-b', 'Bravo', $bc)]], 'Driftsadministrator registrerer dato, vilkår og rettigheter for sertifikatet');
T::tillatt($adm, 'userUpdate', ['id' => $amB->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-b'], 'funcs' => ['am', 'smgr'], 'henvisning' => 'Utnevnelse 2026']], 'samme kombinasjon godtas på mindre kompleks plass');
$reg = ['depts' => [['id' => 'd-ops', 'name' => 'Drift', 'duties' => [['id' => 'c-ops', 'title' => 'Utpekt leder for operative tjenester', 'holders' => [$smB->user['id']]]]]]];
$kb = []; foreach ($reg as $kk => $vv) $kb[$kk] = ['t' => 'set', 'v' => $vv];
T::tillatt($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['version' => ['t' => 'set', 'v' => 4]])], 'SMS tas i bruk på Bravo');
T::nektet($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch($kb)], 'compliance monitoring manager som utpekt leder for drift stoppes', 409);

echo "== Innlogging\n";
$x = new Klient('gjett'); $x->status();
for ($i = 0; $i < 5; $i++) $x->raa('login', ['email' => 'bruker.a@test.no', 'password' => 'feil-passord-' . $i]);
T::nektet($x, 'login', ['email' => 'bruker.a@test.no', 'password' => $uA->pw], 'kontoen låses etter fem feil', 429);
$pdo->exec("UPDATE brukere SET locked_until=0 WHERE epost='bruker.a@test.no'");
[$h, $j] = $x->raa('login', ['email' => 'bruker.a@test.no', 'password' => 'feil-igjen']);
$lU = (int)$pdo->query("SELECT locked_until FROM brukere WHERE epost='bruker.a@test.no'")->fetchColumn() - (int)(microtime(true) * 1000);
T::sjekk($h === 401 && $lU > 50000 && $lU < 70000, 'ventetiden dobles ved hver ny feil (60 s etter seks feil)');
[$h, $j] = $x->raa('login', ['email' => 'bruker.a@test.no', 'password' => $uA->pw]);
T::sjekk($h === 429 && str_contains((string)($j->message ?? ''), 'Vent'), 'svaret sier hvor lenge brukeren må vente');
$pdo->exec("UPDATE brukere SET locked_until=0, failed=0 WHERE epost='bruker.a@test.no'");

echo "== Invitasjon på e-post\n";
$inv = $ny('invitert@test.no', 'Ida Invitert', 'user', ['lp-a']);
T::sjekk(isset($inv->tempPassword) && !isset($inv->invited), 'uten SMTP får ny bruker midlertidig passord, som før');
$tok = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
$pdo->prepare('INSERT INTO invitasjoner (token_hash, bruker_id, utloper, laget, laget_av) VALUES (?,?,?,?,NULL)')->execute([hash('sha256', $tok), $inv->user->id, (int)(microtime(true) * 1000) + 3600000, gmdate('Y-m-d\TH:i:s\Z')]);
$iv = new Klient('invitert'); $iv->status();
$r = $iv->kall('inviteCheck', ['token' => $tok]);
T::sjekk(($r->email ?? '') === 'invitert@test.no', 'invitasjonslenken viser e-postadressen');
T::nektet($iv, 'inviteCheck', ['token' => $tok . 'x'], 'feil lenke avvises', 400);
T::nektet($iv, 'inviteAccept', ['token' => $tok, 'pw1' => 'Lange-ord-paa-taksebanen-1', 'pw2' => 'noe-annet-helt-annet-22'], 'ulike passord avvises', 400);
$r = $iv->kall('inviteAccept', ['token' => $tok, 'pw1' => 'Lange-ord-paa-taksebanen-1', 'pw2' => 'Lange-ord-paa-taksebanen-1']);
T::sjekk(($r->stage ?? '') === 'totp_oppsett', 'brukeren lager eget passord og går rett til tofaktoroppsett');
T::nektet($iv, 'start', null, 'ingen data før tofaktor', 401);
$ig = new Klient("igjen"); $ig->status(); T::nektet($ig, 'inviteAccept', ['token' => $tok, 'pw1' => 'Lange-ord-paa-taksebanen-2', 'pw2' => 'Lange-ord-paa-taksebanen-2'], 'lenken kan bare brukes én gang', 400);
$gml = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
$pdo->prepare('INSERT INTO invitasjoner (token_hash, bruker_id, utloper, laget, laget_av) VALUES (?,?,?,?,NULL)')->execute([hash('sha256', $gml), $inv->user->id, (int)(microtime(true) * 1000) - 1000, gmdate('Y-m-d\TH:i:s\Z')]);
T::nektet($iv, 'inviteCheck', ['token' => $gml], 'utløpt lenke avvises', 400);
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM invitasjoner WHERE token_hash='" . hash('sha256', $tok) . "'")->fetchColumn() === 1 && (int)$pdo->query("SELECT COUNT(*) FROM invitasjoner WHERE token_hash='$tok'")->fetchColumn() === 0, 'databasen har bare hashen av lenken');

echo "== E-post og logg\n";
$r = T::tillatt($adm, 'mailTest', null, 'Driftsadministrator sender testmelding');
T::nektet($k['sm.a@test.no'], 'mailTest', null, 'Safety Manager kan ikke sende testmelding');
$r = $adm->kall('logVerify');
T::sjekk($r->ok === true && $r->linjer > 10, "loggkjeden er hel ({$r->linjer} linjer)");
T::nektet($k['sm.a@test.no'], 'logVerify', null, 'Safety Manager kan ikke sjekke loggkjeden');
$rad = $pdo->query('SELECT nr, detalj FROM logg WHERE hash IS NOT NULL ORDER BY nr LIMIT 1 OFFSET 3')->fetch(PDO::FETCH_ASSOC);
try { $pdo->prepare('UPDATE logg SET detalj=? WHERE nr=?')->execute(['{}', $rad['nr']]); $stopp = false; } catch (PDOException $e) { $stopp = true; }
T::sjekk($stopp, 'databasen stopper endring i loggen');
/* Som en som har full tilgang til databasen: fjerner sperren og endrer en linje. */
$pdo->exec('DROP TRIGGER IF EXISTS logg_ingen_endring');
$pdo->prepare('UPDATE logg SET detalj=? WHERE nr=?')->execute(['{"endret":true}', $rad['nr']]);
$r = $adm->kall('logVerify');
T::sjekk($r->ok === false && (int)$r->brudd->nr === (int)$rad['nr'], 'en endret logglinje oppdages (linje ' . $rad['nr'] . ')');
$pdo->prepare('UPDATE logg SET detalj=? WHERE nr=?')->execute([$rad['detalj'], $rad['nr']]);
$pdo->exec("CREATE TRIGGER logg_ingen_endring BEFORE UPDATE ON logg FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Loggen kan ikke endres'");
T::sjekk($adm->kall('logVerify')->ok === true, 'loggkjeden er hel igjen når linjen er satt tilbake');

echo "== Fristvarsel og startsiden (1.10.0)\n";
$sa = $k['sm.a@test.no'];
$r = T::tillatt($sa, 'mailNotifySet', ['on' => false], 'brukeren slår av e-post før frist');
T::sjekk($r->mailNotify === false && (int)$pdo->query("SELECT varsel_epost FROM brukere WHERE epost='sm.a@test.no'")->fetchColumn() === 0, 'valget er lagret');
T::tillatt($sa, 'mailNotifySet', ['on' => true], 'brukeren slår på e-post før frist igjen');
/* 1.28.0: valg per type varsel. */
$r = T::tillatt($sa, 'mailPrefsSet', ['prefs' => ['kompetanse' => false, 'godkjenning' => true]], 'brukeren slår av varsel om kompetanse');
T::sjekk($r->mailPrefs->kompetanse === false && $r->mailPrefs->godkjenning === true && $r->mailPrefs->frist === true, 'valgene er lagret, de andre er uendret');
T::sjekk($sa->kall('status')->user->mailPrefs->kompetanse === false, 'valgene følger brukeren ved neste innlasting');
T::nektet($sa, 'mailPrefsSet', ['prefs' => ['ukjent' => true]], 'ukjent type varsel avvises', 400);
T::nektet($sa, 'mailPrefsSet', ['prefs' => ['lese' => 1]], 'valg som ikke er av eller på, avvises', 400);
T::nektet($adm, 'mailPrefsSet', ['prefs' => ['lese' => false]], 'Driftsadministrator har ingen varselvalg', 400);
T::tillatt($sa, 'mailPrefsSet', ['prefs' => ['kompetanse' => true]], 'brukeren slår på varsel om kompetanse igjen');
$ut = []; exec('LPP_EPOST_AV=1 php ' . escapeshellarg(dirname(__DIR__) . '/server/app/cli/fristvarsel.php') . ' 2>&1', $ut, $kode);
T::sjekk($kode === 0 && str_contains(implode("\n", $ut), 'Fristvarsel for'), 'fristvarselet kjører fra cron (' . trim(implode(' ', $ut)) . ')');
$r = T::tillatt($sa, 'startSet', ['start' => [['id' => 'kalender', 'on' => true], ['id' => 'vaer', 'on' => false], ['id' => 'ledelse', 'on' => true]]], 'brukeren lagrer startsiden');
T::sjekk(count($r->start) === 3 && $r->start[0]->id === 'kalender' && $r->start[1]->on === false, 'rekkefølge og valg er lagret');
$st = $sa->kall('status'); T::sjekk(isset($st->user->start) && $st->user->start[0]->id === 'kalender', 'startsiden følger brukeren ved neste innlasting');
T::nektet($sa, 'startSet', ['start' => [['id' => 'skript', 'on' => true]]], 'ukjent felt på startsiden avvises', 400);
T::nektet($sa, 'startSet', ['start' => [['id' => 'vaer', 'on' => true], ['id' => 'vaer', 'on' => false]]], 'samme felt to ganger avvises', 400);
T::nektet($sa, 'startSet', ['start' => 'vaer'], 'feil format avvises', 400);
$y = new Klient('gjenbruk'); $y->status(); $y->kall('login', ['email' => 'leser.a@test.no', 'password' => $rA->pw]);
$n = (string)$rA->nokkel; $brukt = Totp::kode($n, Klient::$steg[$n]);
[$h] = $y->raa('totp', ['code' => $brukt]); T::sjekk($h === 401, 'en tofaktorkode som er brukt, godtas ikke på nytt');
T::tillatt($uA, 'logout', null, 'logger ut');
T::nektet($uA, 'start', null, 'ingen data etter utlogging', 401);
$pdo->exec("UPDATE brukere SET disabled=1 WHERE epost='leser.a@test.no'");
T::nektet($rA, 'start', null, 'deaktivert bruker mister tilgangen straks', 401);
$logg = $adm->kall('logList', ['limit' => 500]); T::sjekk(count(array_filter($logg, fn($l) => $l->action === 'sms.patch')) >= 3, 'endringer i SMS er logget med hvem');
T::nektet($smA, 'logList', null, 'bare Driftsadministrator ser hele loggen');
$vl = array_values(array_filter($adm->kall('logList', ['limit' => 500]), fn($l) => $l->action === 'varsel.epost'));
T::sjekk(count($vl) >= 1 && !str_contains(json_encode($vl, JSON_UNESCAPED_UNICODE), 'Test'), 'Safety Manager varsles på e-post om ny sak, uten innholdet');
$md = T::tillatt($smA, 'myData', null, 'brukeren laster ned sine egne data');
T::sjekk($md && $md->bruker->id === $smA->user['id'] && !preg_match('/pw_hash|totp_secret|"secret"/i', json_encode($md)), 'egne data er med, passord og tofaktornøkkel er ikke med');
echo "== Vær (METAR og TAF)\n";
$adm->kall('airportsPut', ['items' => [array_merge((array)$adm->kall('start')->airports->{'lp-a'}, ['icao' => 'ENZZ'])]]);
$wx = T::tillatt($smA, 'weather', ['aid' => 'lp-a'], 'Safety Manager på Alfa henter været');
T::sjekk($wx && $wx->icao === 'ENZZ' && count($wx->metar) === 2 && str_starts_with($wx->taf[0], 'TAF ENZZ'), 'METAR og TAF kommer fra tjenesten');
T::nektet($smA, 'weather', ['aid' => 'lp-b'], 'været for en annen landingsplass gis ikke');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM ekstern_cache WHERE nokkel='ENZZ'")->fetchColumn() === 2, 'svarene mellomlagres');

echo "== Regelverkssett og nasjonal godkjenning (BSL)\n";
$st = $adm->kall('start')->airports;
T::sjekk($st->{'lp-a'}->regelverk === ['mil'] && $st->{'lp-b'}->regelverk === ['easa'] && $st->{'lp-c'}->regelverk === ['mil', 'easa'] && $st->{'lp-c'}->mil === true && $st->{'lp-c'}->easa === true && !isset($st->{'lp-c'}->type), 'regelverk lagres som liste, og mil og easa skrives som før');
T::nektet($adm, 'airportsPut', ['items' => [$lp('lp-d', 'Delta', ['regelverk' => ['bsl']])]], 'BSL avvises før Driftsadministrator har slått det på', 400);
T::nektet($adm, 'metaPut', ['items' => [['id' => 'bsl', 'paa' => true]]], 'bryteren kan ikke settes utenom', 400);
T::nektet($smA, 'bslSet', ['on' => true], 'Safety Manager slår ikke på BSL');
T::tillatt($adm, 'bslSet', ['on' => true], 'Driftsadministrator slår på BSL');
T::nektet($adm, 'airportsPut', ['items' => [$lp('lp-x', 'BSL og EASA', ['regelverk' => ['easa', 'bsl']])]], 'BSL og EASA på samme plass avvises', 400);
T::tillatt($adm, 'airportsPut', ['items' => [$lp('lp-d', 'Delta', ['regelverk' => ['bsl'], 'mil' => false, 'easa' => false, 'plasstype' => 'heli', 'godkjenning' => 'tog', 'ifr' => 'VFR', 'fatoTlof' => 'samlet', 'dVerdi' => 16.7, 'lysanlegg' => true, 'konsesjonTil' => '2027-06-30', 'godkjenningTil' => 'snart', 'drift' => 'natt', 'baner' => [['navn' => 'FATO 1', 'innflyging' => 'cat2'], ['navn' => '', 'innflyging' => 'cat1'], ['navn' => 'FATO 2', 'innflyging' => 'x']], 'lavsikt' => true,
  'flytyper' => [['slag' => 'heli', 'navn' => 'AW169', 'lengde' => 14.65, 'seter' => 10], ['slag' => 'x', 'navn' => '<b>Feil</b>', 'lengde' => 'mye', 'seter' => -3]], 'type' => 'Militær']),
  $lp('lp-e', 'Echo', ['regelverk' => ['mil', 'bsl'], 'plasstype' => 'fly', 'godkjenning' => 'konsesjon'])]], 'Driftsadministrator oppretter BSL-plass og militær plass med BSL');
$d = $adm->kall('start')->airports->{'lp-d'};
T::sjekk($d->regelverk === ['bsl'] && $d->mil === false && $d->easa === false && !isset($d->type), 'BSL-plass lagres uten mil, easa og type, så eldre versjoner ikke viser den som militær');
T::sjekk(count($d->flytyper) === 2 && $d->flytyper[1]->slag === 'fly' && $d->flytyper[1]->lengde == 0 && $d->flytyper[1]->seter == 0 && $d->flytyper[1]->navn === '<b>Feil</b>' && $d->flytyper[0]->lengde == 14.7 && !isset($d->rffKategori), 'flytypene renses, og kategorien lagres ikke (regnes ut)');
T::sjekk($d->konsesjonTil === '2027-06-30' && $d->godkjenningTil === null && $d->drift === '' && count($d->baner) === 2 && $d->baner[1]->innflyging === 'ikke-instrument' && !isset($d->lavsikt), 'plassprofilen renses: dato, drift, baner, og EASA-felt bare på EASA-plass');
T::nektet($adm, 'bslSet', ['on' => false], 'BSL kan ikke slås av når en plass har BSL', 400);
$smD = new Klient('smD'); $smD->loggInn('sm.d@test.no', $ny('sm.d@test.no', 'Dina Delta', 'mgmt', ['lp-d'], ['smgr', 'opadm'])->tempPassword);
T::tillatt($smD, 'ltAdd', ['x' => ['airportId' => 'lp-d', 'authority' => 'LT', 'reportId' => 'R-1', 'title' => 'Hendelse']], 'Safety Manager på BSL-plass registrerer rapport til Luftfartstilsynet');
T::nektet($smD, 'modGet', ['mod' => 'sms', 'aid' => 'lp-a'], 'Safety Manager på BSL-plass leser ikke SMS på Alfa');
echo "== Samsvarsovervåking for alle regelverk\n";
T::tillatt($smA, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-a', 'patch' => $patch(['avvik' => ['t' => 'set', 'v' => [['id' => 'avvik-1', 'reg' => 'mil', 'type' => 'Dispensasjon', 'krav' => ['mil:c-lbr'], 'status' => 'Utkast', 'risk' => 'ORM-1', 'title' => 'Test']]]])], 'Safety Manager på militær plass registrerer avvik fra krav');
$uA2 = new Klient('uA2'); $uA2->loggInn('bruker2.a@test.no', $ny('bruker2.a@test.no', 'Bent Alfa', 'user', ['lp-a'])->tempPassword);
T::nektet($uA2, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-a', 'patch' => $patch(['vurd' => ['t' => 'set', 'v' => []]])], 'vanlig bruker endrer ikke samsvarsovervåkingen');
echo "== Bevis i samsvarsovervåkingen (1.21.0)\n";
$bev = fn($b) => $patch(['vurd' => ['t' => 'set', 'v' => [['id' => 'mil:p4', 'status' => 'ok', 'bevis' => $b]]]]);
T::tillatt($smA, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-a', 'patch' => $bev([['t' => 'doc', 'id' => 'doc-abc123'], ['t' => 'risk', 'id' => 'ORM-1']])], 'Safety Manager kobler dokument og risikovurdering til et krav');
T::nektet($smA, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-a', 'patch' => $bev([['t' => 'fil', 'id' => 'x']])], 'ukjent type bevis avvises', 400);
T::nektet($smA, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-a', 'patch' => $bev([['t' => 'doc', 'id' => 'doc-1', 'title' => 'Hemmelig utkast']])], 'bevis kan ikke bære titler (bare type og nummer)', 400);
T::nektet($smA, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-a', 'patch' => $bev([['t' => 'doc', 'id' => '<script>']])], 'bevis med ugyldig nummer avvises', 400);
T::nektet($smA, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-a', 'patch' => $bev(array_fill(0, 51, ['t' => 'doc', 'id' => 'doc-1']))], 'høyst 50 bevis per krav', 400);
$sv = $smA->kall('modGet', ['mod' => 'samsvar', 'aid' => 'lp-a'])->data;
T::sjekk(($sv->vurd[0]->bevis[1]->id ?? '') === 'ORM-1' && !empty($sv->avvik), 'beviset er lagret, og avvikene fra krav er urørt');

echo "== Tilgang på serveren: lesing (1.17.0)\n";
$ider = fn($k, $aid = 'lp-a') => array_map(fn($r) => $r->id, $k->kall('modGet', ['mod' => 'sms', 'aid' => $aid])->data->reports ?? []);
$alle = $ider($smA);
$uAx = new Klient('uA-igjen'); $uAx->nokkel = $uA->nokkel; $uAx->loggInn($uA->epost, $uA->pw); $uA = $uAx;
T::sjekk(in_array('RAP-2026-001', $alle, true), 'Safety Manager ser alle saker');
$rA2 = new Klient('rA2'); $rA2->loggInn('leser2.a@test.no', $ny('leser2.a@test.no', 'Lise Alfa', 'reader', ['lp-a'])->tempPassword);
T::sjekk($ider($rA2) === $alle, 'lesetilgang ser alle saker');
T::sjekk(in_array('RAP-2026-001', $ider($uA), true), 'brukeren ser sin egen sak');
$v2 = $uA2->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data;
T::sjekk(!in_array('RAP-2026-001', array_map(fn($r) => $r->id, $v2->reports ?? []), true), 'en annen bruker får ikke saken fra serveren');
T::sjekk(!array_filter((array)($v2->log ?? []), fn($l) => ($l->ref ?? '') === 'RAP-2026-001'), 'saksloggen har ikke linjer om saken');
$nyRap = ['id' => 'RAP-2026-050', 'type' => 'Hendelse', 'title' => 'Bents sak', 'status' => 'Tiltak', 'date' => idag(), 'reporter' => 'Bent Alfa', 'reporterId' => $uA2->user['id'], 'createdBy' => $uA2->user['id'], 'flow' => [], 'capa' => []];
T::tillatt($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$nyRap], 'rm' => [], 'nw' => ['RAP-2026-050'], 'order' => array_merge(array_map(fn($r) => $r->id, $v2->reports ?? []), ['RAP-2026-050'])]])], 'brukeren melder en ny sak');
$etter = $ider($smA);
T::sjekk(count($etter) === count($alle) + 1 && !array_diff($alle, $etter), 'sakene brukeren ikke ser, er urørt når hen lagrer');
T::sjekk(!in_array('RAP-2026-050', $ider($uA), true), 'Bents sak vises ikke for en annen bruker');
$vs = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data; $sk = null; foreach ($vs->reports as $r) if ($r->id === 'RAP-2026-001') $sk = $r;
$bk = json_decode(json_encode($sk)); $sk->capa = [['id' => 'c-k1', 'action' => 'Sjekk lyset', 'owner' => 'u:' . $uA2->user['id'], 'status' => 'Åpen', 'due' => idag(7)]];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$sk], 'rm' => [], 'nw' => [], 'order' => array_map(fn($r) => $r->id, $vs->reports), 'bs' => ['RAP-2026-001' => $bk]]])], 'Safety Manager gir Bent et tiltak');
T::sjekk(in_array('RAP-2026-001', $ider($uA2), true), 'brukeren ser saken der hen har et tiltak');

echo "== Tilgang på serveren: skriving (1.17.0)\n";
$vs = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data; $bent = null; foreach ($vs->reports as $r) if ($r->id === 'RAP-2026-050') $bent = $r;
$fb = json_decode(json_encode($bent)); $fb->title = 'Endret av en annen';
T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$fb], 'rm' => [], 'nw' => [], 'order' => [], 'bs' => ['RAP-2026-050' => $bent]]])], 'en bruker kan ikke endre en annens sak');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='sms.nektet'")->fetchColumn() > 0, 'forsøket står i loggen');
$eb = json_decode(json_encode($bent)); $eb->title = 'Bent retter sin egen sak';
T::tillatt($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$eb], 'rm' => [], 'nw' => [], 'order' => [], 'bs' => ['RAP-2026-050' => $bent]]])], 'brukeren endrer sin egen sak');
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['checks' => ['t' => 'arr', 'id' => 'id', 'up' => [['id' => 'K-T1', 'title' => 'Inspeksjon av lys', 'active' => true, 'freq' => 'Daglig', 'records' => []]], 'rm' => [], 'nw' => ['K-T1'], 'order' => ['K-T1']]])], 'Safety Manager legger inn en kontroll');
$vs = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data; $k0 = null; foreach ($vs->checks ?? [] as $c) if ($c->id === 'K-T1') $k0 = $c;
if ($k0) {
  $kr = json_decode(json_encode($k0)); $kr->records = array_merge((array)($k0->records ?? []), [['id' => 'rk1', 'date' => idag(), 'by' => 'Bent Alfa', 'result' => 'Utført', 'note' => '', 'debrief' => '', 'due' => '', 'onTime' => true]]);
  T::tillatt($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['checks' => ['t' => 'arr', 'id' => 'id', 'up' => [$kr], 'rm' => [], 'nw' => [], 'order' => [], 'bs' => [$k0->id => $k0]]])], 'brukeren registrerer en gjennomført kontroll');
  $vs2 = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data; $k1 = null; foreach ($vs2->checks as $c) if ($c->id === $k0->id) $k1 = $c;
  $kf = json_decode(json_encode($k1)); $kf->title = 'Ny tittel'; $kf->freq = 'Aldri';
  T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['checks' => ['t' => 'arr', 'id' => 'id', 'up' => [$kf], 'rm' => [], 'nw' => [], 'order' => [], 'bs' => [$k1->id => $k1]]])], 'brukeren kan ikke endre selve kontrollen');
} else T::sjekk(false, 'Alfa har kontroller å teste med');
T::tillatt($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['tasks' => ['t' => 'arr', 'id' => 'id', 'up' => [['id' => 'T-50', 'text' => 'Bents oppgave', 'owner' => 'u:' . $uA2->user['id'], 'due' => idag(3), 'done' => false]], 'rm' => [], 'nw' => ['T-50'], 'order' => ['T-50']]])], 'brukeren lager en ny oppgave');
T::sjekk((bool)array_filter($smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->tasks ?? [], fn($t) => $t->id === 'T-50'), 'den nye oppgaven er lagret');
T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['tasks' => ['t' => 'arr', 'id' => 'id', 'up' => [['id' => 'T-1', 'text' => 'Kalibrer vindmåler', 'owner' => 'u:annen', 'done' => true]], 'rm' => [], 'nw' => [], 'order' => []]])], 'brukeren kan ikke endre en annens oppgave');
T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['msgReads' => ['t' => 'arr', 'id' => 'id', 'up' => [['id' => 'L-1|u-noen-andre', 'at' => idag()]], 'rm' => [], 'nw' => ['L-1|u-noen-andre'], 'order' => ['L-1|u-noen-andre']]])], 'brukeren kan ikke bekrefte lest for en annen');
T::tillatt($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['msgReads' => ['t' => 'arr', 'id' => 'id', 'up' => [['id' => 'L-1|' . $uA2->user['id'], 'at' => idag()]], 'rm' => [], 'nw' => ['L-1|' . $uA2->user['id']], 'order' => ['L-1|' . $uA2->user['id']]]])], 'brukeren bekrefter at hen selv har lest');
T::nektet($smB, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-a', 'patch' => $patch(['vurd' => ['t' => 'set', 'v' => []]])], 'Safety Manager på Bravo endrer ikke samsvar på Alfa');

echo "== Status, vakt og sektorer på serveren (1.99.0, LuBaS APP)\n";
$dSet = fn($k, $v) => $patch([$k => ['t' => 'set', 'v' => $v]]);
$smsK = fn($k, $aid) => ($aid === 'lp-d' ? $smD : $smA)->kall('modGet', ['mod' => 'sms', 'aid' => $aid])->data->$k ?? null;
T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dSet('opStatus', ['state' => 'closed', 'reason' => 'Test', 'since' => date('c'), 'by' => 'Bent Alfa', 'src' => null])], 'vanlig bruker kan ikke stenge plassen ved å gå utenom appen');
T::sjekk(($smsK('opStatus', 'lp-a')->state ?? 'open') !== 'closed', 'statusen er uendret');
T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dSet('heliVakt', ['uid' => $uA2->user['id'], 'name' => 'Bent Alfa', 'since' => date('c')])], 'vakt finnes bare på helikopterplass');
T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dSet('heliSektorer', [['id' => 's1', 'name' => 'Nord', 'from' => 330, 'to' => 30, 'open' => true]])], 'vanlig bruker endrer ikke sektorene');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='sms.nektet' AND detalj LIKE '%opStatus%'")->fetchColumn() > 0, 'forsøket på å endre status står i loggen');
$stArb = ['state' => 'limited', 'reason' => 'Arbeid: Maling', 'since' => date('c'), 'by' => 'SM', 'src' => ['kind' => 'work', 'id' => 'ARB-T1']];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => ['v' => 1, 'keys' => ['opStatus' => ['t' => 'set', 'v' => $stArb],
  'works' => ['t' => 'arr', 'id' => 'id', 'up' => [['id' => 'ARB-T1', 'title' => 'Maling', 'status' => 'Pågår', 'impact' => 'limited', 'createdBy' => $uA2->user['id']]], 'rm' => [], 'nw' => ['ARB-T1'], 'order' => ['ARB-T1']]]]], 'Safety Manager setter restriksjoner for et arbeid Bent har registrert');
$w0 = null; foreach ($smsK('works', 'lp-a') ?? [] as $w) if ($w->id === 'ARB-T1') $w0 = $w;
if ($w0) {
  $w1 = json_decode(json_encode($w0)); $w1->status = 'Ferdig'; $w1->insp = ['note' => 'Ryddet', 'ok' => true, 'by' => 'Bent Alfa', 'at' => date('c')];
  $apen = ['state' => 'open', 'reason' => '', 'since' => date('c'), 'by' => 'Bent Alfa', 'src' => null, 'inv' => 'Inspeksjon etter arbeid ARB-T1: Ryddet', 'act' => 'Arbeidet er avsluttet'];
  $wk = fn($w) => ['t' => 'arr', 'id' => 'id', 'up' => [$w], 'rm' => [], 'nw' => [], 'order' => ['ARB-T1'], 'bs' => ['ARB-T1' => $w0]];
  T::nektet($uA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => ['v' => 1, 'keys' => ['opStatus' => ['t' => 'set', 'v' => $apen]]]], 'en annen bruker kan ikke sette plassen i drift');
  T::tillatt($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => ['v' => 1, 'keys' => ['works' => $wk($w1), 'opStatus' => ['t' => 'set', 'v' => $apen]]]], 'den som har arbeidet, setter plassen i drift når arbeidet er ferdig og klart til bruk');
  T::sjekk(($smsK('opStatus', 'lp-a')->state ?? '') === 'open', 'plassen er i drift igjen');
} else T::sjekk(false, 'arbeidet er lagret');

T::tillatt($smD, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('version', 4)], 'SMS tas i bruk på helikopterplassen Delta');
$uD = new Klient('uD'); $uD->loggInn('bruker.d@test.no', $ny('bruker.d@test.no', 'Dag Delta', 'user', ['lp-d'])->tempPassword);
$uD2 = new Klient('uD2'); $uD2->loggInn('bruker2.d@test.no', $ny('bruker2.d@test.no', 'Dora Delta', 'user', ['lp-d'])->tempPassword);
$stD = ['state' => 'closed', 'reason' => 'Snø på FATO', 'since' => date('c'), 'by' => 'Dag Delta', 'src' => null];
T::nektet($uD, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('opStatus', $stD)], 'heli: uten vakten kan en bruker ikke endre status');
T::nektet($uD, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('heliVakt', ['uid' => $uD2->user['id'], 'name' => 'Dora Delta', 'since' => date('c')])], 'heli: en bruker kan ikke sette en annen på vakt');
T::tillatt($uD, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('heliVakt', ['uid' => $uD->user['id'], 'name' => 'Dag Delta', 'since' => date('c')])], 'heli: brukeren starter vakten');
T::tillatt($uD, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('opStatus', $stD)], 'heli: den som har vakten, endrer status');
T::sjekk(($smsK('opStatus', 'lp-d')->state ?? '') === 'closed', 'heli: statusen er lagret');
T::nektet($uD2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('heliVakt', ['uid' => '', 'name' => '', 'since' => ''])], 'heli: en annen kan ikke avslutte vakten');
T::nektet($uD2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('opStatus', ['state' => 'open', 'reason' => '', 'since' => date('c'), 'by' => 'Dora Delta', 'src' => null])], 'heli: den som ikke har vakten, åpner ikke plassen');
T::tillatt($uD2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('heliVakt', ['uid' => $uD2->user['id'], 'name' => 'Dora Delta', 'since' => date('c')])], 'heli: en annen bruker tar over vakten');
T::nektet($uD, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('opStatus', ['state' => 'open', 'reason' => '', 'since' => date('c'), 'by' => 'Dag Delta', 'src' => null])], 'heli: den som har gitt fra seg vakten, endrer ikke status');
T::nektet($uD, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('heliSektorer', [['id' => 's1', 'name' => 'Nord', 'from' => 330, 'to' => 30, 'open' => true]])], 'heli: vanlig bruker endrer ikke sektorene');
T::tillatt($smD, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('heliSektorer', [['id' => 's1', 'name' => 'Nord', 'from' => 330, 'to' => 30, 'open' => false, 'reason' => 'Kran']])], 'heli: Safety Manager endrer sektorene');
T::tillatt($uD2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-d', 'patch' => $dSet('heliVakt', ['uid' => '', 'name' => '', 'since' => ''])], 'heli: brukeren avslutter sin egen vakt');

echo "== Min kalender\n";
$kx = $ny('kal@test.no', 'Kari Kalender', 'user', ['lp-a', 'lp-b']); $kal = new Klient('kal@test.no'); $kal->loggInn('kal@test.no', $kx->tempPassword);
$kid = $kal->user['id'];
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['tasks' => ['t' => 'set', 'v' => [['id' => 'T-1', 'text' => 'Kalibrer vindmåler', 'owner' => 'u:' . $kid, 'due' => idag(2), 'done' => false], ['id' => 'T-2', 'text' => 'Ikke min', 'owner' => 'u:annen', 'due' => idag(2), 'done' => false], ['id' => 'T-3', 'text' => 'Ferdig', 'owner' => 'u:' . $kid, 'due' => idag(2), 'done' => true]]]])], 'oppgaver på Alfa');
T::tillatt($smB, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-b', 'patch' => $patch(['tasks' => ['t' => 'set', 'v' => [['id' => 'T-9', 'text' => 'Bravo-oppgave', 'owner' => 'u:' . $kid, 'due' => idag(3), 'done' => false]]]])], 'oppgave på Bravo');
$fra = idag(-40); $til = idag(40);
$mk = T::tillatt($kal, 'myCalendar', ['from' => $fra, 'to' => $til], 'brukeren henter sin kalender');
$tekster = array_map(fn($x) => $x->text, (array)$mk);
T::sjekk(in_array('Kalibrer vindmåler', $tekster, true) && in_array('Bravo-oppgave', $tekster, true) && !in_array('Ikke min', $tekster, true) && !in_array('Ferdig', $tekster, true), 'kalenderen samler egne åpne frister fra begge plassene');
$mu = T::tillatt($smA, 'myCalendar', ['from' => $fra, 'to' => $til], 'Safety Manager på Alfa henter sin kalender');
T::sjekk(!array_filter((array)$mu, fn($x) => $x->aid !== 'lp-a'), 'Safety Manager på Alfa får ingenting fra andre plasser');
T::sjekk((array)T::tillatt($adm, 'myCalendar', ['from' => $fra, 'to' => $til], 'Driftsadministrator kaller kalenderen') === [], 'Driftsadministrator får ingen frister fra plassene');
T::nektet($kal, 'myCalendar', ['from' => 'i går', 'to' => $til], 'ugyldig periode avvises', 400);
T::sjekk(!array_filter((array)$mk, fn($x) => isset($x->desc) || isset($x->by)), 'kalenderen sender ikke saksinnhold eller navn');

echo "== K19: eksport og sletting av landingsplass\n";
T::nektet($smB, 'airportExport', ['aid' => 'lp-a'], 'Safety Manager på en annen plass kan ikke eksportere plassen');
T::nektet($smA, 'airportExport', ['aid' => 'lp-c'], 'landingsplassjef uten Safety Manager-rollen kan ikke eksportere plassen');
$ex = T::tillatt($opC, 'airportExport', ['aid' => 'lp-c'], 'administratoren for operatøren eksporterer plassen');
T::sjekk($ex && isset($ex->landingsplass) && property_exists($ex, 'sms') && property_exists($ex, 'adm') && property_exists($ex, 'samsvar') && is_array($ex->luftfartstilsynet), 'eksporten har plassen, SMS, dokumenter, samsvar og rapporter');
$dc = $pdo->query("SELECT doc FROM landingsplasser WHERE id='lp-c'")->fetchColumn(); $dc = json_decode($dc);
T::sjekk(isset($dc->eksportert->at) && $dc->eksportert->av === 'Ola Operatør', 'serveren fører hvem som eksporterte');
$dc->archived = '2026-12-11T12:00:00.000Z'; unset($dc->eksportert); $dc->bestilling = $best;
T::tillatt($adm, 'airportsPut', ['items' => [$dc]], 'Driftsadministrator arkiverer Charlie');
$dc2 = json_decode($pdo->query("SELECT doc FROM landingsplasser WHERE id='lp-c'")->fetchColumn());
T::sjekk(isset($dc2->eksportert->at), 'eksportmerket kan ikke fjernes fra nettleseren');
T::nektet($adm, 'airportsDel', ['ids' => ['lp-c']], 'sletting uten kundens bekreftelse avvises', 400);
$dc2->slettBekreftet = ['ref' => 'E-post fra kunden 11.12.2026']; $dc2->bestilling = $best;
T::tillatt($adm, 'airportsPut', ['items' => [$dc2]], 'Driftsadministrator fører kundens bekreftelse');
$dc3 = json_decode($pdo->query("SELECT doc FROM landingsplasser WHERE id='lp-c'")->fetchColumn());
T::sjekk(($dc3->slettBekreftet->av ?? '') !== '' && isset($dc3->slettBekreftet->at), 'serveren fører hvem som førte bekreftelsen');
$dc3->archived = null; $dc3->bestilling = $best; T::tillatt($adm, 'airportsPut', ['items' => [$dc3]], 'Charlie gjenopprettes');

echo "== Min profil (1.15.0)\n";
$r = T::tillatt($amB, 'profileSet', ['name' => '  Arne   B. Bravo ', 'phone' => '+47 900 00 000'], 'brukeren endrer eget navn og telefon');
T::sjekk(($r->user->name ?? '') === 'Arne B. Bravo' && ($r->user->phone ?? '') === '+47 900 00 000', 'navn og telefon er lagret og vises');
T::nektet($amB, 'profileSet', ['name' => '', 'phone' => ''], 'tomt navn avvises', 400);
T::nektet($amB, 'profileSet', ['name' => 'Arne', 'phone' => 'ring meg'], 'telefon uten sifre avvises', 400);
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='user.profile'")->fetchColumn() >= 1, 'endringen står i loggen');
T::nektet($amB, 'emailStart', ['password' => 'x', 'email' => 'ny@test.no'], 'uten e-post på serveren må Driftsadministrator endre adressen', 409);
$cfg = getenv('LPP_CONFIG') ?: '/tmp/lpp-test-config.php'; $cfgFor = file_get_contents($cfg);
file_put_contents($cfg, str_replace("return [", "return ['smtp_host'=>'smtp.test.invalid',", $cfgFor)); sleep(3);
T::nektet($amB, 'emailStart', ['password' => 'feil-passord-her', 'email' => 'arne.ny@test.no'], 'feil passord avvises', 400);
T::nektet($amB, 'emailStart', ['password' => $amB->pw, 'email' => 'sm.b@test.no'], 'adresse som brukes av en annen, avvises', 400);
$r = T::tillatt($amB, 'emailStart', ['password' => $amB->pw, 'email' => 'Arne.Ny@test.no'], 'brukeren ber om kode til ny adresse');
T::sjekk(($r->sent ?? '') === 'arne.ny@test.no', 'koden sendes til den nye adressen');
T::sjekk(strlen((string)$pdo->query("SELECT kode_hash FROM epostbytte WHERE ny_epost='arne.ny@test.no'")->fetchColumn()) === 64, 'bare hash av koden er lagret');
$pdo->prepare("UPDATE epostbytte SET kode_hash=? WHERE ny_epost='arne.ny@test.no' AND brukt IS NULL")->execute([hash('sha256', '123456')]);
T::nektet($amB, 'emailConfirm', ['code' => '000000'], 'feil kode avvises', 400);
$r = T::tillatt($amB, 'emailConfirm', ['code' => '123 456'], 'riktig kode bytter adressen');
T::sjekk(($r->user->email ?? '') === 'arne.ny@test.no', 'ny e-post er lagret');
T::nektet($amB, 'emailConfirm', ['code' => '123456'], 'koden kan bare brukes én gang', 400);
file_put_contents($cfg, $cfgFor); sleep(3);
$nyK = new Klient('arne-ny'); $nyK->status(); $lg = $nyK->kall('login', ['email' => 'arne.ny@test.no', 'password' => $amB->pw]);
T::sjekk(in_array($lg->stage ?? '', ['totp', 'ok'], true), 'brukeren logger inn med den nye adressen');
T::nektet($rA, 'userIdentity', ['id' => $amB->user['id'], 'name' => 'X', 'email' => 'x@test.no'], 'bruker med lesetilgang kan ikke endre andres navn og e-post');
T::nektet($smA, 'userIdentity', ['id' => $amB->user['id'], 'name' => 'X', 'email' => 'x@test.no'], 'Safety Manager på Alfa kan ikke endre bruker på Bravo');
/* 1.116.0: ny e-post fra en administrator på plassen krever kode til den nye adressen. Uten e-post på serveren endrer bare Driftsadministrator adressen. */
T::nektet($smB, 'userIdentity', ['id' => $amB->user['id'], 'name' => 'Arne Bravo', 'email' => 'am.b@test.no'], 'uten e-post på serveren kan ikke Administrator på Bravo endre e-posten', 409);
$r = T::tillatt($adm, 'userIdentity', ['id' => $amB->user['id'], 'name' => 'Arne Bravo', 'email' => 'am.b@test.no'], 'Driftsadministrator endrer navn og e-post direkte');
T::sjekk(($r->user->email ?? '') === 'am.b@test.no' && ($r->user->name ?? '') === 'Arne Bravo', 'navn og e-post er endret');
T::nektet($adm, 'userIdentity', ['id' => $amB->user['id'], 'name' => 'Arne', 'email' => 'sm.a@test.no'], 'Driftsadministrator kan ikke gi en adresse som er i bruk', 400);
$li = $pdo->query("SELECT detalj FROM logg WHERE handling='user.identity' ORDER BY nr DESC LIMIT 1")->fetchColumn();
T::sjekk(is_string($li) && str_contains($li, 'arne.ny@test.no') && str_contains($li, 'am.b@test.no'), 'loggen har gammel og ny adresse');

echo "== Tilgang i dokumentasjonen (1.19.0)\n";
$docs = fn($k) => $k->kall('modGet', ['mod' => 'adm', 'aid' => 'lp-a'])->data->docs ?? [];
$dok = function ($k, string $id) use ($docs) { foreach ($docs($k) as $d) if ($d->id === $id) return $d; return null; };
$lagreDok = fn($k, $d, string $hva, bool $ok = true, array $rm = []) => $ok
  ? T::tillatt($k, 'modPatch', ['mod' => 'adm', 'aid' => 'lp-a', 'patch' => $patch(['docs' => ['t' => 'arr', 'id' => 'id', 'up' => $d ? [$d] : [], 'rm' => $rm, 'nw' => [], 'order' => array_values(array_diff(array_merge(array_map(fn($x) => $x->id, $docs($k)), $d ? [$d->id] : []), $rm))]])], $hva)
  : T::nektet($k, 'modPatch', ['mod' => 'adm', 'aid' => 'lp-a', 'patch' => $patch(['docs' => ['t' => 'arr', 'id' => 'id', 'up' => $d ? [$d] : [], 'rm' => $rm, 'nw' => [], 'order' => array_values(array_diff(array_merge(array_map(fn($x) => $x->id, $docs($k)), $d ? [$d->id] : []), $rm))]])], $hva);
$o2 = fn($x) => json_decode(json_encode($x));
$smId = $smA->user['id']; $bentId = $uA2->user['id']; $bjId = $uA->user['id'];
$vD = fn(string $id, string $v, array $x = []) => array_merge(['id' => $id, 'v' => $v, 'date' => idag(), 'note' => '', 'by' => $smId, 'byName' => 'Sara Alfa', 'text' => "Tekst $v"], $x);
$d1 = $o2(['id' => 'doc-t1', 'title' => 'Prosedyre for lys', 'type' => 'Prosedyre', 'dept' => 'd-1', 'owner' => 'dept', 'review' => idag(300), 'readReq' => true, 'readDepts' => [], 'reads' => new stdClass(),
  'versions' => [$vD('v-t1', '1.0', ['status' => 'Godkjent', 'approved' => ['by' => $smId, 'byName' => 'Sara Alfa', 'at' => naa(), 'self' => true]])]]);
$lagreDok($smA, $d1, 'Safety Manager lager og godkjenner et dokument (ingen andre kan godkjenne)');
$d2 = $o2(['id' => 'doc-t2', 'title' => 'Bents instruks', 'type' => 'Instruks', 'dept' => 'd-1', 'owner' => 'dept', 'review' => '', 'readReq' => false, 'readDepts' => [], 'reads' => new stdClass(),
  'versions' => [$vD('v-t2', '1.0', ['by' => $bentId, 'byName' => 'Bent Alfa', 'status' => 'Til godkjenning'])]]);
$lagreDok($uA2, $d2, 'en bruker som ikke leder avdelingen, kan ikke lage dokument i den', false);
$vs = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data; $dep = null; foreach ($vs->depts as $x) if ($x->id === 'd-1') $dep = $x;
$dep2 = $o2($dep); $dep2->leader = $bentId;
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['depts' => ['t' => 'arr', 'id' => 'id', 'up' => [$dep2], 'rm' => [], 'nw' => [], 'order' => array_map(fn($x) => $x->id, $vs->depts), 'bs' => ['d-1' => $dep]]])], 'Safety Manager gjør Bent til leder for Drift');
echo "== Avdelinger: Administrator styrer, avdelingslederen endrer bare sin egen (rollemodellen 1.111.0)\n";
$dP = fn(array $up, array $nw = []) => $patch(['depts' => ['t' => 'arr', 'id' => 'id', 'up' => $up, 'rm' => [], 'nw' => $nw, 'order' => array_merge(array_map(fn($x) => $x->id, (array)$smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->depts), $nw)]]);
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dP([['id' => 'd-2', 'name' => 'Brann og redning', 'leader' => '', 'deputy' => '', 'members' => [], 'areas' => [], 'duties' => []]], ['d-2'])], 'Administrator oppretter en avdeling');
$dAvd = fn($id) => array_values(array_filter((array)$smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->depts, fn($x) => $x->id === $id))[0];
$x2 = $o2($dAvd('d-2')); $x2->leader = $bentId;
T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dP([$x2])], 'avdelingslederen gjør seg ikke til leder for en annen avdeling');
$x1 = $o2($dAvd('d-1')); $x1->name = 'Drift og vedlikehold';
T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dP([$x1])], 'avdelingslederen endrer ikke navnet på sin egen avdeling');
$x1 = $o2($dAvd('d-1')); $x1->areas = ['lys'];
T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dP([$x1])], 'avdelingslederen endrer ikke fagområdene');
T::nektet($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dP([['id' => 'd-3', 'name' => 'Egen', 'leader' => $bentId, 'members' => [], 'areas' => [], 'duties' => []]], ['d-3'])], 'avdelingslederen oppretter ikke avdelinger');
$x1 = $o2($dAvd('d-1')); $x1->members = array_values(array_unique(array_merge((array)($x1->members ?? []), [$uA->user['id']])));
T::tillatt($uA2, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dP([$x1])], 'avdelingslederen legger til et medlem i sin egen avdeling');
T::sjekk(in_array($uA->user['id'], (array)$dAvd('d-1')->members, true), 'medlemmet er lagret');
$x2 = $o2($dAvd('d-2')); $x2->name = 'Brann, redning og beredskap';
$uA->raa('modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $dP([$x2])]);
T::sjekk($dAvd('d-2')->name === 'Brann og redning', 'en vanlig bruker endrer ikke avdelinger');
$fb = $o2($d2); $fb->id = 'doc-t3'; $fb->versions[0]->id = 'v-t3'; $fb->versions[0]->status = 'Godkjent';
$lagreDok($uA2, $fb, 'avdelingslederen kan ikke laste opp en versjon som allerede er godkjent', false);
unset($fb->versions[0]->status);
$lagreDok($uA2, $fb, 'en versjon uten status regnes som godkjent og avvises også', false);
$fd = $o2($d2); $fd->id = 'doc-t4'; $fd->dept = '';
$lagreDok($uA2, $fd, 'avdelingslederen kan ikke lage dokument for hele plassen', false);
$lagreDok($uA2, $d2, 'avdelingslederen lager et dokument i sin avdeling, til godkjenning');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='adm.nektet'")->fetchColumn() >= 3, 'forsøkene står i loggen');
/* Lesing: utkast sendes bare til dem som kan endre eller godkjenne. */
T::sjekk($dok($uA, 'doc-t2') === null && $dok($uA, 'doc-t1') !== null, 'en vanlig bruker får ikke utkastet fra serveren, bare det godkjente dokumentet');
T::sjekk($dok($rA2, 'doc-t2') === null, 'lesetilgang får heller ikke utkastet');
T::sjekk($dok($smA, 'doc-t2') !== null && $dok($uA2, 'doc-t2') !== null, 'Safety Manager og avdelingslederen ser utkastet');
$tmp = tempnam(sys_get_temp_dir(), 'lppf'); file_put_contents($tmp, "Utkast\n");
[, $j] = $uA2->raa('filePut', null, true, ['aid' => 'lp-a', 'fil' => new CURLFile($tmp, 'text/plain', 'utkast.txt')]); $fref = $j->r->ref ?? ''; @unlink($tmp);
$d2b = $dok($uA2, 'doc-t2'); $d2c = $o2($d2b); $nv = $o2($vD('v-t2b', '1.1', ['by' => $bentId, 'byName' => 'Bent Alfa', 'status' => 'Til godkjenning', 'file' => ['ref' => $fref, 'name' => 'utkast.txt']])); unset($nv->text);
$d2c->versions[0]->status = 'Erstattet'; $d2c->versions[] = $nv;
$lagreDok($uA2, $d2c, 'avdelingslederen laster opp en ny versjon med fil');
[$h] = $uA->raa('fileGet', ['aid' => 'lp-a', 'ref' => $fref]); T::sjekk($h === 403, 'en vanlig bruker får ikke filen i utkastet');
[$h] = $smA->raa('fileGet', ['aid' => 'lp-a', 'ref' => $fref]); T::sjekk($h === 200, 'Safety Manager henter filen i utkastet');
/* Godkjenning */
$g = $o2($dok($uA2, 'doc-t2')); $g->versions[1]->status = 'Godkjent'; $g->versions[1]->approved = ['by' => $bentId, 'byName' => 'Bent Alfa', 'at' => naa()];
$lagreDok($uA2, $g, 'avdelingslederen kan ikke godkjenne', false);
$g = $o2($dok($smA, 'doc-t2')); $g->versions[1]->status = 'Godkjent'; $g->versions[1]->approved = ['by' => $bjId, 'byName' => 'Bjørn Alfa', 'at' => naa()];
$lagreDok($smA, $g, 'Safety Manager kan ikke godkjenne i en annens navn', false);
$g->versions[1]->approved = ['by' => $smId, 'byName' => 'Sara Alfa', 'at' => naa()]; $g->updatedAt = naa();
$lagreDok($smA, $g, 'Safety Manager godkjenner versjonen');
$bj = $dok($uA, 'doc-t2');
T::sjekk($bj && count($bj->versions) === 1 && $bj->versions[0]->id === 'v-t2b', 'nå ser vanlige brukere dokumentet, bare med den godkjente versjonen');
[$h] = $uA->raa('fileGet', ['aid' => 'lp-a', 'ref' => $fref]); T::sjekk($h === 200, 'og filen kan hentes');
/* En vanlig bruker: bare «lest og forstått» for seg selv. */
$l = $o2($dok($uA, 'doc-t1')); $l->reads = ['v-t1' => [$bjId => idag()]];
$lagreDok($uA, $l, 'brukeren registrerer at hen har lest dokumentet');
T::sjekk(($dok($smA, 'doc-t1')->reads->{'v-t1'}->{$bjId} ?? '') === idag(), 'lesingen er lagret');
$l2 = $o2($dok($uA, 'doc-t1')); $l2->reads->{'v-t1'}->{$bentId} = idag();
$lagreDok($uA, $l2, 'brukeren kan ikke registrere lesing for en annen', false);
$l3 = $o2($dok($uA, 'doc-t1')); $l3->title = 'Endret av Bjørn';
$lagreDok($uA, $l3, 'brukeren kan ikke endre dokumentet', false);
$lagreDok($uA, null, 'brukeren kan ikke slette dokumentet', false, ['doc-t1']);
$l4 = $o2($dok($uA, 'doc-t2')); $l4->reads = ['v-t2b' => [$bjId => idag()]];
$lagreDok($uA, $l4, 'brukeren lagrer lesing på et dokument med eldre versjoner hen ikke ser');
T::sjekk(count($dok($smA, 'doc-t2')->versions) === 2, 'de eldre versjonene er ikke borte');
/* Avdelingslederen endrer egne dokumenter, men ikke utenfor avdelingen. */
$e = $o2($dok($uA2, 'doc-t1')); $e->title = 'Prosedyre for lys og merking';
$lagreDok($uA2, $e, 'avdelingslederen endrer et dokument i sin avdeling');
$e2 = $o2($dok($uA2, 'doc-t1')); $e2->dept = '';
$lagreDok($uA2, $e2, 'avdelingslederen kan ikke flytte dokumentet ut av avdelingen', false);
$e3 = $o2($dok($uA2, 'doc-t1')); $e3->versions[0]->text = 'Omskrevet i ettertid';
$lagreDok($uA2, $e3, 'en godkjent versjon kan ikke skrives om', false);
$e4 = $o2($dok($uA2, 'doc-t2')); $e4->versions = [$e4->versions[1]];
$lagreDok($uA2, $e4, 'avdelingslederen kan ikke slette eldre versjoner', false);
T::sjekk(count($docs($smA)) === 2, 'begge dokumentene er der');

echo "== Flyplasshåndboken på EASA-plass (1.50.0)\n";
$docsB = fn($k) => $k->kall('modGet', ['mod' => 'adm', 'aid' => 'lp-b'])->data->docs ?? [];
$dokB = function ($k, string $id) use ($docsB) { foreach ($docsB($k) as $d) if ($d->id === $id) return $d; return null; };
$lagreB = fn($k, $d, string $hva, bool $ok = true) => $ok
  ? T::tillatt($k, 'modPatch', ['mod' => 'adm', 'aid' => 'lp-b', 'patch' => $patch(['docs' => ['t' => 'arr', 'id' => 'id', 'up' => [$d], 'rm' => [], 'nw' => [], 'order' => array_values(array_unique(array_merge(array_map(fn($x) => $x->id, $docsB($k)), [$d->id])))]])], $hva)
  : T::nektet($k, 'modPatch', ['mod' => 'adm', 'aid' => 'lp-b', 'patch' => $patch(['docs' => ['t' => 'arr', 'id' => 'id', 'up' => [$d], 'rm' => [], 'nw' => [], 'order' => array_values(array_unique(array_merge(array_map(fn($x) => $x->id, $docsB($k)), [$d->id])))]])], $hva);
$smBid = $smB->user['id']; $amBid = $amB->user['id'];
$fh = $o2(['id' => 'doc-fh', 'title' => 'Flyplasshåndbok', 'type' => 'Flyplasshåndbok', 'dept' => '', 'owner' => 'smgr', 'review' => idag(300), 'readReq' => true, 'readDepts' => [], 'reads' => new stdClass(),
  'versions' => [['id' => 'v-fh1', 'v' => '1.0', 'date' => idag(), 'note' => '', 'by' => $smBid, 'byName' => 'Safety Bravo', 'text' => 'Håndbok 1.0', 'status' => 'Godkjent', 'approved' => ['by' => $smBid, 'byName' => 'Safety Bravo', 'at' => naa(), 'self' => true]]]]);
$lagreB($smB, $fh, 'Safety Manager kan ikke godkjenne flyplasshåndboken selv når plassen har ansvarlig leder (ADR.OR.E.005(j)(1))', false);
$fh->versions[0]->status = 'Til godkjenning'; unset($fh->versions[0]->approved);
$lagreB($smB, $fh, 'Safety Manager sender flyplasshåndboken til godkjenning');
$g = $o2($dokB($smB, 'doc-fh')); $g->versions[0]->status = 'Godkjent'; $g->versions[0]->approved = ['by' => $smBid, 'byName' => 'Safety Bravo', 'at' => naa()];
$lagreB($smB, $g, 'Safety Manager godkjenner ikke flyplasshåndboken', false);
$g = $o2($dokB($amB, 'doc-fh')); $g->versions[0]->status = 'Godkjent'; $g->versions[0]->approved = ['by' => $amBid, 'byName' => 'Arne Bravo', 'at' => naa()];
$lagreB($amB, $g, 'ansvarlig leder signerer flyplasshåndboken');
$n = $o2($dokB($smB, 'doc-fh')); $n->versions[] = $o2(['id' => 'v-fh2', 'v' => '1.1', 'date' => idag(), 'note' => 'Ny taksebane', 'by' => $smBid, 'byName' => 'Safety Bravo', 'text' => 'Håndbok 1.1', 'status' => 'Til godkjenning', 'auth' => 'forhand', 'authSent' => idag(), 'urgent' => false]);
$lagreB($smB, $n, 'Safety Manager sender en endring som krever forhåndsgodkjenning');
$g = $o2($dokB($amB, 'doc-fh')); $g->versions[1]->status = 'Godkjent'; $g->versions[1]->approved = ['by' => $amBid, 'byName' => 'Arne Bravo', 'at' => naa()];
$lagreB($amB, $g, 'endringen kan ikke tas i bruk før myndigheten har godkjent den (ADR.OR.E.005(e)(1))', false);
$g->versions[1]->authAppr = idag();
$lagreB($amB, $g, 'ansvarlig leder tar endringen i bruk med datoen myndigheten godkjente den');
T::sjekk(($dokB($smB, 'doc-fh')->versions[1]->authAppr ?? '') === idag(), 'datoen for myndighetens godkjenning er lagret på versjonen');

echo "== Kopi utenfor webhotellet (1.18.0)\n";
require_once __DIR__ . '/../server/app/lib/sikkerhet.php';
$kdir = (getenv('LPP_DATA_DIR') ?: '/tmp/lpp-data') . '/sikkerhetskopi';
T::nektet($smA, 'copyStatus', null, 'Safety Manager ser ikke kopistatusen');
T::nektet($smA, 'copyKey', ['password' => $smA->pw], 'Safety Manager kan ikke lage kopinøkkel');
T::nektet($adm, 'copyNow', null, 'kopi kan ikke sendes før nøkkelen er laget', 409);
T::nektet($adm, 'copyMail', ['email' => 'kopi@ekstern.test', 'password' => 'feil-passord-123'], 'e-postadressen krever riktig passord', 400);
T::nektet($adm, 'copyMail', ['email' => 'ikke-en-adresse', 'password' => $adm->pw], 'ugyldig e-postadresse avvises', 400);
$st = T::tillatt($adm, 'copyMail', ['email' => 'Kopi@Ekstern.test', 'password' => $adm->pw], 'Driftsadministrator velger e-postadresse for kopien');
T::sjekk(($st->epost ?? '') === 'kopi@ekstern.test' && !$st->paa, 'adressen er lagret, nøkkelen mangler ennå');
T::nektet($adm, 'copyKey', ['password' => 'feil-passord-123'], 'kopinøkkelen krever riktig passord', 400);
$kn = T::tillatt($adm, 'copyKey', ['password' => $adm->pw], 'Driftsadministrator lager kopinøkkel');
$par = Fjernkopi::lesNokkelfil((string)($kn->fil ?? ''));
T::sjekk($par !== null && str_starts_with((string)$kn->navn, 'lubas-kopinokkel-') && $kn->status->paa, 'nøkkelfilen lastes ned og kopien er slått på');
$lagretN = (string)$pdo->query("SELECT doc FROM sentralt WHERE id='kopinokkel'")->fetchColumn();
T::sjekk($par !== null && str_contains($lagretN, base64_encode(sodium_crypto_box_publickey($par))) && !str_contains($lagretN, base64_encode(sodium_crypto_box_secretkey($par))), 'serveren har bare den offentlige delen av nøkkelen');
T::nektet($adm, 'metaPut', ['items' => [['id' => 'kopinokkel', 'pub' => 'x']]], 'nøkkelen kan ikke byttes utenom knappen', 400);
T::nektet($adm, 'metaPut', ['items' => [['id' => 'kopioppsett', 'epost' => 'annen@ekstern.test']]], 'adressen kan ikke byttes utenom passord', 400);
$cs = T::tillatt($adm, 'copyNow', null, 'Driftsadministrator sender kopi nå');
$siste = $cs->siste ?? null;
T::sjekk($siste && $siste->ok && $siste->status === 'sendt på e-post' && $siste->anker->nr > 0, 'kopien er laget og sendt på e-post med loggens anker');
T::sjekk(!glob("$kdir/LUBAS-*.tar") && !glob("$kdir/LUBAS-*.tar.gz") && !glob("$kdir/LPP-*-ekstern*.json"), 'ingen ukrypterte mellomfiler er igjen på serveren');
$kf = glob("$kdir/LUBAS-*.lubas") ?: []; sort($kf); $kf = end($kf);
$ut = sys_get_temp_dir() . '/lubas-kopi-test.tar.gz'; @unlink($ut);
try { Fjernkopi::dekrypter((string)$kf, (string)$par, $ut); $dek = true; } catch (Throwable $e) { $dek = false; }
T::sjekk($dek && is_file($ut), 'kopien åpnes med nøkkelfilen');
$annen = sodium_crypto_box_keypair(); try { Fjernkopi::dekrypter((string)$kf, $annen, $ut . '.x'); $feilN = false; } catch (Throwable $e) { $feilN = true; } @unlink($ut . '.x');
T::sjekk($feilN, 'kopien kan ikke åpnes med en annen nøkkel');
$db = null; $ank = null;
if ($dek) { $ph = new PharData($ut); foreach (new RecursiveIteratorIterator($ph) as $f) { $n = str_replace('\\', '/', (string)$f->getPathname());
  if (str_contains($n, '/database/')) $db = json_decode((string)file_get_contents($f->getPathname()), true); if (str_ends_with($n, 'logganker.json')) $ank = json_decode((string)file_get_contents($f->getPathname()), true); } }
T::sjekk(is_array($db) && ($db['format'] ?? '') === 'lubas-full-kopi' && isset($db['tabeller']['brukere'][0]['pw_hash'], $db['tabeller']['logg'], $db['tabeller']['sms_poster']), 'kopien har hele databasen, også passord-hasher og loggen');
T::sjekk(is_array($ank) && $ank['nr'] === $siste->anker->nr && $ank['hash'] === $siste->anker->hash, 'kopien har samme anker som e-posten');
@unlink($ut);
$ak = T::tillatt($adm, 'logAnchor', ['nr' => $siste->anker->nr, 'hash' => $siste->anker->hash], 'Driftsadministrator kontrollerer kontrollsummen fra e-posten');
T::sjekk($ak && $ak->funnet && $ak->lik && $ak->kjede->ok, 'kontrollsummen stemmer og loggen er hel');
$ak = T::tillatt($adm, 'logAnchor', ['nr' => $siste->anker->nr, 'hash' => str_repeat('0', 64)], 'feil kontrollsum');
T::sjekk($ak && !$ak->lik, 'feil kontrollsum oppdages');
T::nektet($smA, 'logAnchor', ['nr' => 1, 'hash' => str_repeat('0', 64)], 'Safety Manager kan ikke kontrollere ankeret');
/* Ingen cron: kopien lages selv første gang noen bruker portalen et nytt døgn, og bare én gang. */
$pdo->exec("UPDATE sentralt SET doc=JSON_SET(doc, '$.at', '2000-01-01T00:00:00.000Z') WHERE id='kopistatus'");
$smA->kall('start'); $ny = json_decode((string)$pdo->query("SELECT doc FROM sentralt WHERE id='kopistatus'")->fetchColumn());
T::sjekk(substr((string)($ny->at ?? ''), 0, 10) === gmdate('Y-m-d') && $ny->ok, 'kopien lages selv første gang portalen brukes et nytt døgn');
$n1 = (int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='kopi.ekstern'")->fetchColumn(); $smA->kall('start');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='kopi.ekstern'")->fetchColumn() === $n1, 'samme døgn lages ingen ny kopi');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling IN ('kopi.nokkel','kopi.epost','kopi.ekstern','kopi.manuell')")->fetchColumn() >= 4, 'nøkkel, adresse og kopi står i loggen');

echo "== Kunder holdes fra hverandre (gjennomgang 13.12.2026)\n";
$k2 = T::tillatt($adm, 'kundePut', ['k' => ['navn' => 'Kunde To AS']], 'Driftsadministrator oppretter en kunde til');
T::tillatt($adm, 'airportsPut', ['items' => [$lp('lp-k2', 'Kilo To', ['mil' => true, 'kunde' => $k2->id ?? ''])]], 'Driftsadministrator oppretter en plass hos den andre kunden');
$navn = array_column((array)$smA->kall('airportNames'), 'id');
T::sjekk(in_array('lp-b', $navn, true) && !in_array('lp-k2', $navn, true), 'ledelsen ser bare navn på plasser hos samme kunde');
T::sjekk(in_array('lp-k2', array_column((array)$adm->kall('airportNames'), 'id'), true), 'Driftsadministrator ser alle plassene');
T::nektet($smA, 'smsInbox', ['from' => 'lp-a', 'to' => 'lp-k2', 'msg' => ['title' => 'Til en annen kunde', 'text' => 'x']], 'sikkerhetsmelding til en annen kundes plass stoppes', 404);
T::tillatt($smA, 'smsInbox', ['from' => 'lp-a', 'to' => 'lp-b', 'msg' => ['title' => 'Til samme kunde', 'text' => 'x']], 'sikkerhetsmelding til en plass hos samme kunde virker');

echo "== Driftsdata sendes ikke til alle (gjennomgang 13.12.2026)\n";
$pdo->prepare('INSERT INTO sentralt (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc)')->execute(['kopioppsett', json_encode(['id' => 'kopioppsett', 'epost' => 'eier@test.no']), naa()]);
$meta = (array)$uA->kall('start')->meta;
T::sjekk(!array_intersect(array_keys($meta), ['kopioppsett', 'kopistatus', 'kopinokkel', 'varselkjoring', 'testdata', 'logo']), 'startdataene har ikke kopioppsett, kopistatus, kopinøkkel, varselkjøring eller testdatamerket');
T::sjekk(!str_contains(json_encode($meta), 'eier@test.no'), 'mottakeren av kopien utenfor webhotellet sendes ikke til brukerne');

echo "== Tilbakemeldinger (gjennomgang 13.12.2026)\n";
$fb = T::tillatt($uA, 'fbAdd', ['x' => ['kind' => 'Forslag', 'text' => 'Knappen virker ikke', 'page' => 'sms', 'airportId' => 'lp-a', 'to' => 'sm']], 'bruker sender et forslag');
T::nektet($smA, 'fbSet', ['id' => $fb->id, 'patch' => ['airportId' => 'lp-b']], 'Safety Manager flytter ikke forslaget til en annen plass');
T::nektet($smA, 'fbSet', ['id' => $fb->id, 'patch' => ['text' => 'Endret melding']], 'Safety Manager endrer ikke meldingen');
T::nektet($smB, 'fbSet', ['id' => $fb->id, 'patch' => ['status' => 'behandlet']], 'Safety Manager på Bravo behandler ikke forslag fra Alfa');
T::tillatt($smA, 'fbSet', ['id' => $fb->id, 'patch' => ['status' => 'behandlet', 'doneAt' => naa(), 'doneBy' => 'noen.annen@test.no', 'answer' => 'Rettet']], 'Safety Manager behandler forslaget');
$fbx = array_values(array_filter((array)$smA->kall('fbList'), fn($x) => $x->id === $fb->id))[0] ?? null;
T::sjekk($fbx && $fbx->doneBy === $smA->epost && $fbx->text === 'Knappen virker ikke' && $fbx->airportId === 'lp-a', 'serveren fører hvem som behandlet, og meldingen og plassen står');

echo "== Filtype ved nedlasting (gjennomgang 13.12.2026)\n";
$tmp = tempnam(sys_get_temp_dir(), 'lpp'); file_put_contents($tmp, '<script>alert(1)</script>');
[, $j] = $uA->raa('filePut', null, true, ['aid' => 'lp-a', 'fil' => new CURLFile($tmp, 'text/html', 'side.html')]); @unlink($tmp); $href = $j->r->ref ?? '';
$hode = []; $ch = curl_init(Klient::url() . '/api.php');
curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-LPP-CSRF: ' . $uA->csrf()], CURLOPT_COOKIEFILE => $uA->jar(), CURLOPT_POSTFIELDS => json_encode(['f' => 'fileGet', 'a' => ['aid' => 'lp-a', 'ref' => $href]]),
  CURLOPT_HEADERFUNCTION => function ($c, $l) use (&$hode) { $p = explode(':', $l, 2); if (count($p) === 2) $hode[strtolower(trim($p[0]))] = trim($p[1]); return strlen($l); }]);
$innhold = (string)curl_exec($ch); $kode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
T::sjekk($kode === 200 && rawurldecode($hode['x-lpp-type'] ?? '') === 'application/octet-stream' && $innhold === '<script>alert(1)</script>', 'en HTML-fil lastes ned som vanlig fil, ikke som nettside, og innholdet er uendret');
T::sjekk((string)$pdo->query('SELECT type FROM filer WHERE ref=' . $pdo->quote($href))->fetchColumn() === 'text/html', 'typen som er lagret, endres ikke');

echo "== Personvern: innsyn og anonymisering (1.22.0)\n";
$for90 = array_values(array_filter($smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->reports, fn($x) => $x->id === 'RAP-2026-090'))[0];
$uA2->raa('modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [['id' => 'RAP-2026-090', 'title' => 'Test', 'anonymous' => true, 'reporter' => 'Bent Alfa', 'reporterId' => $uA2->user['id'], 'createdBy' => $uA2->user['id']]], 'rm' => [], 'nw' => ['RAP-2026-090'], 'order' => array_map(fn($x) => $x->id, $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->reports)]])]);
$etter90 = array_values(array_filter($smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->reports, fn($x) => $x->id === 'RAP-2026-090'))[0];
T::sjekk(($etter90->reporter ?? '') === ($for90->reporter ?? '') && ($etter90->reporterId ?? '') !== $uA2->user['id'] && (int)$pdo->query("SELECT COUNT(*) FROM sms_fortrolig WHERE sak_id='RAP-2026-090'")->fetchColumn() === 0, 'en bruker kan ikke gjøre seg selv til rapportør på andres sak');
$pP = $adm->kall('userCreate', ['b' => ['email' => 'petter.p@test.no', 'name' => 'Petter Personvern', 'role' => 'user', 'airportIds' => ['lp-a'], 'funcs' => []]]); $uP = new Klient('uP'); $uP->loggInn('petter.p@test.no', $pP->tempPassword); $pid = $uP->user['id'];
$ord = array_map(fn($x) => $x->id, $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->reports);
$rapP = ['id' => 'RAP-2026-301', 'type' => 'Hendelse', 'title' => 'Glatt forplass', 'anonymous' => true, 'reporter' => 'Petter Personvern', 'reporterId' => $pid, 'createdBy' => $pid, 'status' => 'Ny',
  'flow' => [['at' => '2026-12-11T10:00', 'by' => 'Petter Personvern (Landingsplassbruker)', 'what' => 'Rapportert']], 'capa' => []];
$rapQ = ['id' => 'RAP-2026-302', 'type' => 'Observasjon', 'title' => 'Lys ute', 'anonymous' => false, 'reporter' => 'Petter Personvern', 'reporterId' => $pid, 'createdBy' => $pid, 'status' => 'Ny', 'desc' => 'Sett av Petter Personvern ved terskel 07. Kontakt petter.p@test.no.',
  'flow' => [['at' => '2026-12-11T10:05', 'by' => 'Petter Personvern (Landingsplassbruker)', 'what' => 'Rapportert']], 'capa' => []];
T::tillatt($uP, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$rapP, $rapQ], 'rm' => [], 'nw' => ['RAP-2026-301', 'RAP-2026-302'], 'order' => array_merge($ord, ['RAP-2026-301', 'RAP-2026-302'])]])], 'Petter melder en anonym og en vanlig sak');
$md = $uP->kall('myData'); $mine = array_map(fn($x) => $x->title, $md->omtalt->{'lp-a'}->sms->reports ?? []);
T::sjekk(in_array('Glatt forplass', $mine, true) && in_array('Lys ute', $mine, true) && count($mine) === 2, '«Last ned mine data» har sakene der brukeren er nevnt, også egen anonym sak');
$pd = $smA->kall('personData', ['id' => $pid]); $om = $pd->omtalt->{'lp-a'}->sms->reports ?? [];
T::sjekk(count($om) === 2 && !isset($pd->logg) && !str_contains(json_encode($pd), 'pw_hash') && !str_contains(json_encode($pd), 'totp_secret'), 'Safety Manager henter alt om én person: sakene på plassen, uten logg, passord og tofaktor');
$pa = $adm->kall('personData', ['id' => $pid]);
T::sjekk(isset($pa->logg) && count($pa->logg) > 0 && !isset($pa->omtalt) && !str_contains(json_encode($pa, JSON_UNESCAPED_UNICODE), 'Glatt forplass'), 'Driftsadministrator får konto, tilgang og logg, men ikke innhold fra plassen');
T::nektet($uA2, 'personData', ['id' => $pid], 'vanlig bruker henter ikke opplysninger om andre');
T::nektet($smB, 'personData', ['id' => $pid], 'Safety Manager på Bravo henter ikke opplysninger om brukere på Alfa');
T::nektet($smA, 'personAnonymize', ['id' => $pid, 'confirm' => 'ANONYMISER'], 'aktiv bruker anonymiseres ikke', 409);
T::tillatt($smA, 'userUpdate', ['id' => $pid, 'b' => ['role' => 'user', 'airportIds' => ['lp-a'], 'disabled' => true]], 'Safety Manager deaktiverer Petter');
T::nektet($smA, 'personAnonymize', ['id' => $pid, 'confirm' => 'ja'], 'anonymisering krever bekreftelsen ANONYMISER', 400);
T::nektet($smB, 'personAnonymize', ['id' => $pid, 'confirm' => 'ANONYMISER'], 'Safety Manager på Bravo anonymiserer ikke brukere på Alfa');
$an = T::tillatt($smA, 'personAnonymize', ['id' => $pid, 'confirm' => 'ANONYMISER'], 'Safety Manager anonymiserer Petter');
T::sjekk(($an->endret ?? 0) >= 4 && is_file('/tmp/lpp-data/sikkerhetskopi/' . ($an->kopi ?? 'x')), 'navnet er byttet ut flere steder, og det er tatt sikkerhetskopi først');
$v = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data; $byId = []; foreach ($v->reports as $x) $byId[$x->title] = $x;
T::sjekk(count($v->reports) === count($ord) + 2 && $byId['Glatt forplass']->reporter === 'Tidligere ansatt' && $byId['Lys ute']->reporter === 'Tidligere ansatt' && $byId['Lys ute']->flow[0]->by === 'Tidligere ansatt (Landingsplassbruker)', 'sakene blir liggende, med «Tidligere ansatt» også i den anonyme saken og i saksgangen');
T::sjekk($byId['Lys ute']->desc === 'Sett av Tidligere ansatt ved terskel 07. Kontakt Tidligere ansatt.' && array_values(array_filter($v->reports, fn($x) => $x->id === 'RAP-2026-001'))[0]->reporter === 'Bjørn Alfa', 'fullt navn og e-post i fritekst er byttet ut, andre personer er urørt');
$raaA = json_encode($smsRaa('lp-a'), JSON_UNESCAPED_UNICODE) . json_encode($pdo->query("SELECT epost, navn, telefon, totp_secret, disabled FROM brukere WHERE id=" . $pdo->quote($pid))->fetch(PDO::FETCH_ASSOC));
T::sjekk(!str_contains($raaA, 'Petter') && !str_contains($raaA, 'petter.p@'), 'navnet og e-posten finnes ikke lenger i SMS eller på kontoen');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM tilgang WHERE bruker_id=" . $pdo->quote($pid))->fetchColumn() === 0, 'den anonymiserte kontoen har ingen tilgang');
T::nektet($smA, 'personAnonymize', ['id' => $pid, 'confirm' => 'ANONYMISER'], 'samme bruker anonymiseres ikke to ganger');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='personvern.anonymiser'")->fetchColumn() === 1 && (int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='personvern.innsyn'")->fetchColumn() === 2, 'innsyn og anonymisering står i loggen');

echo "== Lesetilgang som leder, og roller etter profil (pilottest 14.12.2026)\n";
$nyB = fn($e, $n, $r) => $adm->kall('userCreate', ['b' => ['email' => $e, 'name' => $n, 'role' => $r, 'airportIds' => ['lp-a']]])->user->id;
$lesP = $nyB('leser.pilot@test.no', 'Leif Pilot', 'reader'); $brP = $nyB('bruker.pilot@test.no', 'Bea Pilot', 'user');
$avd = fn($leder, $st = '') => $patch(['depts' => ['t' => 'arr', 'id' => 'id', 'up' => [['id' => 'd-pilot', 'name' => 'Pilotavdeling', 'leader' => $leder, 'deputy' => $st, 'members' => [], 'areas' => [], 'duties' => []]], 'rm' => [], 'nw' => ['d-pilot'], 'order' => array_merge(array_map(fn($d) => $d->id, (array)($smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->depts ?? [])), ['d-pilot'])]]);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $avd($lesP)], 'lesetilgang kan ikke bli avdelingsleder ved å gå utenom portalen', 400);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $avd('', $lesP)], 'lesetilgang kan ikke bli stedfortreder i en avdeling', 400);
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['deputies' => ['t' => 'set', 'v' => ['smgr' => $lesP]]])], 'lesetilgang kan ikke bli stedfortreder for Safety Manager', 400);
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $avd($brP)], 'en vanlig bruker kan bli avdelingsleder');
$pdo->prepare("UPDATE brukere SET rolle='reader' WHERE id=?")->execute([$brP]);
$dA = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data; $dp = array_values(array_filter((array)$dA->depts, fn($d) => $d->id === 'd-pilot'))[0]; $dp->name = 'Pilotavdeling endret';
T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['depts' => ['t' => 'arr', 'id' => 'id', 'up' => [$dp], 'rm' => [], 'nw' => [], 'order' => array_map(fn($d) => $d->id, (array)$dA->depts)]])], 'en leder som fikk lesetilgang senere, stopper ikke annen lagring (ingen data går tapt)');
T::nektet($adm, 'userCreate', ['b' => ['email' => 'am.mil@test.no', 'name' => 'Am Mil', 'role' => 'mgmt', 'airportIds' => ['lp-a'], 'funcs' => ['am'], 'henvisning' => 'Test']], 'militær plass: ansvarlig leder kan ikke gis', 400);
T::nektet($adm, 'userCreate', ['b' => ['email' => 'cmm.mil@test.no', 'name' => 'Cmm Mil', 'role' => 'mgmt', 'airportIds' => ['lp-a'], 'funcs' => ['cmm'], 'henvisning' => 'Test']], 'militær plass: leder for samsvarsovervåking kan ikke gis', 400);
T::nektet($adm, 'userCreate', ['b' => ['email' => 'cmm.bsl@test.no', 'name' => 'Cmm Bsl', 'role' => 'mgmt', 'airportIds' => ['lp-d'], 'funcs' => ['cmm'], 'henvisning' => 'Test']], 'BSL-plass: leder for samsvarsovervåking kan ikke gis', 400);
T::tillatt($adm, 'userCreate', ['b' => ['email' => 'am.bsl@test.no', 'name' => 'Am Bsl', 'role' => 'mgmt', 'airportIds' => ['lp-d'], 'funcs' => ['am'], 'henvisning' => 'Test']], 'BSL-plass: ansvarlig leder kan gis');
T::tillatt($adm, 'userCreate', ['b' => ['email' => 'cmm.c@test.no', 'name' => 'Cmm Charlie', 'role' => 'mgmt', 'airportIds' => ['lp-c'], 'funcs' => ['cmm'], 'henvisning' => 'Test']], 'militær og EASA: leder for samsvarsovervåking kan gis');

echo "== Full SMS-meny og «Se alle saker» fases ut (rollemodellen steg 2)\n";
$uAid = $uA->user['id'];
T::nektet($smA, 'userUpdate', ['id' => $uAid, 'b' => ['full' => ['on' => true]]], 'Full SMS-meny gis ikke på nytt', 400);
$pdo->prepare("UPDATE brukere SET full_meny=? WHERE id=?")->execute([json_encode(['on' => true, 'from' => '', 'to' => '2099-01-31']), $uAid]);
T::nektet($smA, 'userUpdate', ['id' => $uAid, 'b' => ['full' => ['on' => true, 'from' => '', 'to' => '2099-06-30']]], 'Full SMS-meny kan ikke forlenges', 400);
T::nektet($smA, 'userUpdate', ['id' => $uAid, 'b' => ['full' => ['on' => true, 'from' => '', 'to' => '']]], 'Full SMS-meny kan ikke gjøres uten sluttdato', 400);
T::tillatt($smA, 'userUpdate', ['id' => $uAid, 'b' => ['full' => ['on' => true, 'from' => '', 'to' => '2099-01-15']]], 'Full SMS-meny kan kortes ned');
T::tillatt($smA, 'userUpdate', ['id' => $uAid, 'b' => ['full' => ['on' => false]]], 'Administrator tar bort Full SMS-meny');
T::sjekk($pdo->query("SELECT full_meny FROM brukere WHERE id=" . $pdo->quote($uAid))->fetchColumn() === null, 'Full SMS-meny er borte, brukeren står');
T::nektet($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['seeAll' => ['t' => 'set', 'v' => [$uAid]]])], '«Se alle saker» gis ikke på nytt', 400);

echo "== Regelverksrollene følger profilen (rollemodellen 14.12.2026)\n";
$rolle = fn(string $e, string $aid, array $f) => ['b' => ['email' => $e, 'name' => 'Rolle ' . $aid, 'role' => 'mgmt', 'airportIds' => [$aid], 'funcs' => $f, 'henvisning' => 'Test']];
foreach (['ops' => 'operative tjenester', 'mnt' => 'vedlikehold', 'trm' => 'opplæringsleder'] as $f => $navn) {
  T::nektet($adm, 'userCreate', $rolle("$f.mil@test.no", 'lp-a', [$f]), "militær plass: $navn kan ikke gis", 400);
  T::nektet($adm, 'userCreate', $rolle("$f.bsl@test.no", 'lp-d', [$f]), "BSL-plass: $navn kan ikke gis", 400);
}
T::tillatt($adm, 'userCreate', $rolle('ops.b@test.no', 'lp-b', ['ops']), 'EASA: leder for operative tjenester kan gis');
T::tillatt($adm, 'userCreate', $rolle('mnt.b@test.no', 'lp-b', ['mnt']), 'EASA: leder for vedlikehold kan gis som egen rolle');
foreach (['lpt' => 'plasstjenesten', 'el' => 'elektrotjenesten', 'lbr' => 'brann og redning'] as $f => $navn) {
  T::nektet($adm, 'userCreate', $rolle("$f.mil@test.no", 'lp-a', [$f]), "bare militær: leder for $navn kan ikke gis", 400);
  T::tillatt($adm, 'userCreate', $rolle("$f.bsl@test.no", 'lp-d', [$f]), "BSL-plass: leder for $navn kan gis");
  T::tillatt($adm, 'userCreate', $rolle("$f.easa@test.no", 'lp-b', [$f]), "EASA: leder for $navn kan velges som plassens egen rolle");
}

echo "== Bytte av regelverk tar vare på feltene i plassprofilen (pilottest 14.12.2026)\n";
$hent = fn($id) => $adm->kall('start')->airports->{$id};
$send = function ($a, array $reg, array $ekstra = []) use ($adm, $best) { $a = json_decode(json_encode($a)); $a->regelverk = $reg; unset($a->mil, $a->easa); foreach ($ekstra as $k => $v) $a->$k = $v; $a->bestilling = $best;
  return T::tillatt($adm, 'airportsPut', ['items' => [$a]], 'regelverk ' . implode(' og ', $reg) . ' lagret'); };
$d0 = $hent('lp-d');
$send($d0, ['easa']); $dE = $hent('lp-d');
T::sjekk(!isset($dE->flytyper) && !isset($dE->godkjenning) && isset($dE->hvilende->flytyper) && ($dE->hvilende->plasstype ?? '') === 'heli' && $dE->plasstype === 'fly', 'BSL tatt bort: feltene for BSL og helikopterplass er tatt vare på, ikke slettet');
/* Portalen fyller inn plasstypen fra før når EASA tas bort. Her sendes den ikke, så serveren henter den. */
$tilM = json_decode(json_encode($dE)); unset($tilM->plasstype);
$send($tilM, ['mil'], ['hvilende' => ['flytyper' => [], 'plasstype' => 'fly']]); $dM = $hent('lp-d');
T::sjekk(isset($dM->hvilende->flytyper) && json_encode($dM->hvilende->flytyper) === json_encode($d0->flytyper), 'verdier for «hvilende» fra nettleseren brukes ikke');
T::sjekk($dM->plasstype === 'heli', 'EASA tatt bort: helikopterplass kommer tilbake');
$uten = json_decode(json_encode($dM)); foreach (['flytyper', 'godkjenning', 'konsesjonTil', 'godkjenningTil', 'lysanlegg'] as $k) unset($uten->$k);
$send($uten, ['bsl']); $dB = $hent('lp-d');
T::sjekk($dB->godkjenning === $d0->godkjenning && $dB->konsesjonTil === $d0->konsesjonTil && $dB->lysanlegg === $d0->lysanlegg && json_encode($dB->flytyper) === json_encode($d0->flytyper) && $dB->plasstype === 'heli' && !isset($dB->hvilende->flytyper, $dB->hvilende->godkjenning), 'BSL krysset av igjen: feltene kommer tilbake (BSL, EASA og militær i alle rekkefølger)');
$send($dB, ['mil', 'bsl'], ['lysanlegg' => !$d0->lysanlegg]); $dMB = $hent('lp-d');
T::sjekk($dMB->lysanlegg === !$d0->lysanlegg, 'verdien som sendes ved lagring, gjelder foran den som var tatt vare på');
$send($dMB, ['bsl'], ['lysanlegg' => $d0->lysanlegg]);

echo "== Fase 3: egne tabeller og testdata\n";
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM sms_poster WHERE landingsplass_id='lp-a' AND samling='reports'")->fetchColumn() > 0, 'sakene på Alfa har egne rader i sms_poster');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM sms_register")->fetchColumn() === 0 && (int)$pdo->query("SELECT COUNT(*) FROM sms_plass")->fetchColumn() > 0, 'K18: SMS lagres bare i egne tabeller, ikke i registeret som JSON');
$fr = $pdo->query("SELECT CONCAT(landingsplass_id, samling, post_id, endret_at) FROM sms_poster ORDER BY 1")->fetchAll(PDO::FETCH_COLUMN);
$rb = T::tillatt($adm, 'postsRebuild', null, 'Driftsadministrator kontrollerer tabellene');
T::sjekk($rb && $rb->flyttet === 0 && $pdo->query("SELECT CONCAT(landingsplass_id, samling, post_id, endret_at) FROM sms_poster ORDER BY 1")->fetchAll(PDO::FETCH_COLUMN) === $fr, 'kontrollen endrer ingenting når alt er flyttet');
T::nektet($smA, 'postsRebuild', null, 'Safety Manager kan ikke kjøre kontrollen');
$fr = $pdo->query("SELECT post_id, endret_at FROM sms_poster WHERE landingsplass_id='lp-a' AND samling<>'reports'")->fetchAll(PDO::FETCH_KEY_PAIR);
$v = $smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data; $s3 = $v->reports[0]; $b3 = json_decode(json_encode($s3)); $s3->title = 'Tittel endret for K18';
usleep(5000); T::tillatt($smA, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-a', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$s3], 'rm' => [], 'nw' => [], 'order' => array_map(fn($r) => $r->id, $v->reports), 'bs' => [$s3->id => $b3]]])], 'Safety Manager endrer én sak');
T::sjekk(count($fr) > 0 && $pdo->query("SELECT post_id, endret_at FROM sms_poster WHERE landingsplass_id='lp-a' AND samling<>'reports'")->fetchAll(PDO::FETCH_KEY_PAIR) === $fr, 'bare den endrede posten skrives, de andre radene er urørt');
T::sjekk($smA->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-a'])->data->reports[0]->title === 'Tittel endret for K18', 'endringen leses tilbake fra tabellene');
T::nektet($smA, 'testdataDelete', ['confirm' => 'SLETT TESTDATA'], 'Safety Manager kan ikke slette testdata');
$ts = T::tillatt($adm, 'testdataStatus', null, 'Driftsadministrator ser om testdata kan slettes');
T::sjekk($ts && $ts->open && $ts->airports >= 3, 'testdataene kan slettes etter oppdateringen');
T::nektet($adm, 'testdataDelete', ['confirm' => 'ja'], 'sletting krever bekreftelse', 400);
T::nektet($adm, 'metaPut', ['items' => [['id' => 'testdata', 'kanSlettes' => true]]], 'merket kan ikke settes utenom', 400);
$brFor = (int)$pdo->query("SELECT COUNT(*) FROM brukere")->fetchColumn();
$sl = T::tillatt($adm, 'testdataDelete', ['confirm' => 'SLETT TESTDATA'], 'Driftsadministrator sletter testdataene');
T::sjekk($sl && is_file(getenv('LPP_DATA_DIR') ? getenv('LPP_DATA_DIR') . '/sikkerhetskopi/' . $sl->kopi : '/tmp/lpp-data/sikkerhetskopi/' . $sl->kopi), 'sikkerhetskopi er tatt før slettingen');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM landingsplasser")->fetchColumn() === 0 && (int)$pdo->query("SELECT COUNT(*) FROM sms_plass")->fetchColumn() === 0 && (int)$pdo->query("SELECT COUNT(*) FROM sms_poster")->fetchColumn() === 0, 'landingsplassene og SMS-dataene er slettet');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM brukere")->fetchColumn() === $brFor && (int)$pdo->query("SELECT COUNT(*) FROM logg")->fetchColumn() > 0, 'brukerne og loggen er beholdt');
T::nektet($adm, 'testdataDelete', ['confirm' => 'SLETT TESTDATA'], 'testdata kan bare slettes én gang');
exit(T::slutt());
