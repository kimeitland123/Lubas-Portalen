<?php
/* 1.116.0 (beslutninger fra Liam 15.12.2026, etter gjennomgangen 14.12.2026):
   1) Ledelse uten rolle på plassen leser alt i SMS, men endrer bare det som er tildelt. Skriving krever en rolle.
   2) Ny e-post som en administrator ber om for en annen bruker, gjelder først når brukeren selv har skrevet inn koden.
   3) Brukere slettes ikke. De deaktiveres og anonymiseres.
   Hver regel testes både tillatt og nektet. Kjøres av test/kjor-tester.sh. Argument: e-post og passord for en Driftsadministrator. */
declare(strict_types=1);
require __DIR__ . '/klient.php';
[$_, $adminEpost, $adminPw] = $argv;
$patch = fn(array $keys) => ['v' => 1, 'keys' => $keys];
$set = fn($v) => ['t' => 'set', 'v' => $v];
$cfg = getenv('LPP_CONFIG') ?: '/tmp/lpp-test-config.php';
$pdo = new PDO(getenv('LPP_TEST_DSN') ?: 'mysql:host=localhost;dbname=lpp_test;charset=utf8mb4', 'lpp', 'lokaltest-bare-her', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

$adm = new Klient('drift-g'); $adm->loggInn($adminEpost, $adminPw);
$best = ['av' => 'Kari Kunde, daglig leder', 'henvisning' => 'Avtale 2026-03'];
$adm->kall('airportsPut', ['items' => [['id' => 'lp-g1', 'name' => 'Hotel', 'icao' => '', 'mil' => true, 'bestilling' => $best]]]);
$ny = function (string $epost, string $navn, string $rolle, array $funcs = []) use ($adm): Klient {
  $b = ['email' => $epost, 'name' => $navn, 'role' => $rolle, 'airportIds' => ['lp-g1']];
  if ($funcs) $b += ['funcsAt' => ['lp-g1' => $funcs], 'henvisning' => 'Landingsplassmanual 1.2'];
  $r = $adm->kall('userCreate', ['b' => $b]);
  $k = new Klient($epost); $k->loggInn($epost, $r->tempPassword); return $k;
};
$sm = $ny('sm.g@test.no', 'Silje Hotel', 'mgmt', ['smgr']);
$lps = $ny('lps.g@test.no', 'Lars Hotel', 'mgmt', ['lpsjef']);
$led = $ny('led.g@test.no', 'Leif Ledelse', 'mgmt');
$opadm = $ny('opadm.g@test.no', 'Olga Admin', 'mgmt', ['opadm']);
$bruker = $ny('bruker.g@test.no', 'Berit Hotel', 'user');

echo "== Ledelse uten rolle leser alt, men endrer bare det som er tildelt\n";
$start = ['version' => 4, 'reports' => [], 'journal' => [], 'log' => [], 'seq' => new stdClass(), 'depts' => [['id' => 'd-1', 'name' => 'Drift', 'leader' => '', 'duties' => []]]];
$keys = []; foreach ($start as $k => $v) $keys[$k] = $set($v);
T::tillatt($sm, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-g1', 'patch' => $patch($keys)], 'Safety Manager tar SMS i bruk');
$rap = ['id' => 'RAP-G-1', 'type' => 'Hendelse', 'title' => 'Fugl på banen', 'reporter' => 'Berit Hotel', 'reporterId' => $bruker->user['id'], 'createdBy' => $bruker->user['id'], 'status' => 'Mottak', 'capa' => [],
  'flow' => [['at' => '2026-12-15T07:00', 'by' => 'Berit Hotel', 'what' => 'Rapportert']]];
T::tillatt($bruker, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-g1', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$rap], 'rm' => [], 'nw' => ['RAP-G-1'], 'order' => ['RAP-G-1']]])], 'brukeren melder en sak');
$ser = fn(Klient $k) => in_array('RAP-G-1', array_map(fn($r) => $r->id, (array)($k->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-g1'])->data->reports ?? [])), true);
T::sjekk($ser($led), 'Ledelse uten rolle ser saken (leser alt)');
T::sjekk($ser($opadm), 'Administrator uten regelverksrolle ser saken');
$endre = function (Klient $k) use ($patch) {
  $v = $k->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-g1'])->data; $sak = null; foreach ($v->reports as $r) if ($r->id === 'RAP-G-1') $sak = $r;
  $base = json_decode(json_encode($sak)); $sak->title = 'Endret av ' . $k->user['name'];
  return $k->raa('modPatch', ['mod' => 'sms', 'aid' => 'lp-g1', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$sak], 'rm' => [], 'nw' => [], 'order' => ['RAP-G-1'], 'bs' => ['RAP-G-1' => $base]]])]);
};
[$h] = $endre($led); T::sjekk($h === 403, "Ledelse uten rolle kan ikke endre en sak som ikke er tildelt (HTTP $h)");
[$h] = $endre($opadm); T::sjekk($h === 403, "Administrator uten regelverksrolle kan ikke endre saken (HTTP $h)");
[$h] = $endre($lps); T::sjekk($h === 200, "landingsplassjefen endrer saken (HTTP $h)");
[$h] = $endre($sm); T::sjekk($h === 200, "Safety Manager endrer saken (HTTP $h)");
T::nektet($led, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-g1', 'patch' => $patch(['vurd' => $set([])])], 'Ledelse uten rolle endrer ikke samsvarsovervåkingen');
T::tillatt($lps, 'modPatch', ['mod' => 'samsvar', 'aid' => 'lp-g1', 'patch' => $patch(['vurd' => $set([])])], 'landingsplassjefen endrer samsvarsovervåkingen');
$idag = date('Y-m-d'); $om = date('Y-m-d', time() + 14 * 86400);
T::nektet($led, 'kulturNew', ['aid' => 'lp-g1', 'x' => ['from' => $idag, 'to' => $om]], 'Ledelse uten rolle starter ikke en måling av sikkerhetskulturen');
T::tillatt($lps, 'kulturNew', ['aid' => 'lp-g1', 'x' => ['from' => $idag, 'to' => $om]], 'landingsplassjefen starter en måling');
$oppg = ['id' => 'T-G-1', 'text' => 'Sjekk lysene', 'owner' => 'u:' . $led->user['id'], 'due' => $om, 'done' => false, 'createdBy' => $sm->user['id']];
T::tillatt($sm, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-g1', 'patch' => $patch(['tasks' => ['t' => 'arr', 'id' => 'id', 'up' => [$oppg], 'rm' => [], 'nw' => ['T-G-1'], 'order' => ['T-G-1']]])], 'Safety Manager gir en oppgave til Ledelse uten rolle');
$base = json_decode(json_encode($oppg)); $ferdig = $oppg; $ferdig['done'] = true;
T::tillatt($led, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-g1', 'patch' => $patch(['tasks' => ['t' => 'arr', 'id' => 'id', 'up' => [$ferdig], 'rm' => [], 'nw' => [], 'order' => ['T-G-1'], 'bs' => ['T-G-1' => $base]]])], 'Ledelse uten rolle fullfører oppgaven som er tildelt');

echo "== Ny e-post fra en administrator krever kode fra brukeren\n";
$cfgFor = file_get_contents($cfg);
file_put_contents($cfg, str_replace("return [", "return ['smtp_host'=>'smtp.test.invalid',", $cfgFor)); sleep(3);
$bid = $bruker->user['id'];
$r = T::tillatt($opadm, 'userIdentity', ['id' => $bid, 'name' => 'Berit Hotel', 'email' => 'tatt.over@test.no'], 'Administrator ber om ny e-post for en bruker');
T::sjekk(($r->pendingEmail ?? '') === 'tatt.over@test.no' && ($r->user->email ?? '') === 'bruker.g@test.no', 'adressen er ikke endret ennå, den venter på kode');
$k2 = new Klient('ny-adr'); $k2->status(); [$h2, $j2] = $k2->raa('login', ['email' => 'tatt.over@test.no', 'password' => $bruker->pw]);
T::sjekk($h2 !== 200 || empty($j2->ok), 'ingen kan logge inn med den nye adressen før koden er skrevet inn');
$st = $bruker->kall('start');
T::sjekk(($st->user->emailPending ?? '') === 'tatt.over@test.no', 'brukeren ser under Min profil at en ny adresse venter på kode');
$pdo->prepare("UPDATE epostbytte SET kode_hash=? WHERE ny_epost='tatt.over@test.no' AND brukt IS NULL")->execute([hash('sha256', '654321')]);
T::nektet($opadm, 'emailConfirm', ['code' => '654321'], 'Administrator kan ikke skrive inn koden for brukeren', 400);
T::sjekk(Brukere_epost($pdo, $bid) === 'bruker.g@test.no', 'adressen er fortsatt den gamle');
$r = T::tillatt($bruker, 'emailConfirm', ['code' => '654321'], 'brukeren skriver inn koden');
T::sjekk(($r->user->email ?? '') === 'tatt.over@test.no', 'nå er adressen endret');
T::tillatt($opadm, 'userIdentity', ['id' => $bid, 'name' => 'Berit H. Hotel'], 'Administrator endrer navnet direkte, uten kode');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='user.email.start' AND dok_id=" . $pdo->quote($bid))->fetchColumn() >= 1, 'forespørselen står i loggen');
file_put_contents($cfg, $cfgFor); sleep(3);
T::nektet($opadm, 'userIdentity', ['id' => $bid, 'name' => 'Berit H. Hotel', 'email' => 'enda.en@test.no'], 'uten e-post på serveren kan Administrator ikke endre e-posten', 409);
T::tillatt($adm, 'userIdentity', ['id' => $bid, 'name' => 'Berit H. Hotel', 'email' => 'bruker.g@test.no'], 'Driftsadministrator endrer e-posten direkte');

echo "== Brukere slettes ikke\n";
$antall = (int)$pdo->query('SELECT COUNT(*) FROM brukere')->fetchColumn();
T::nektet($opadm, 'userDelete', ['id' => $bid], 'Administrator kan ikke slette en bruker');
T::nektet($adm, 'userDelete', ['id' => $bid], 'Driftsadministrator kan heller ikke slette en bruker');
T::sjekk((int)$pdo->query('SELECT COUNT(*) FROM brukere')->fetchColumn() === $antall, 'brukeren finnes fortsatt');
T::tillatt($opadm, 'userUpdate', ['id' => $bid, 'b' => ['role' => 'user', 'airportIds' => ['lp-g1'], 'disabled' => true]], 'Administrator deaktiverer brukeren');
$r = T::tillatt($opadm, 'personAnonymize', ['id' => $bid, 'confirm' => 'ANONYMISER'], 'Administrator anonymiserer brukeren');
T::sjekk((string)$pdo->query('SELECT navn FROM brukere WHERE id=' . $pdo->quote($bid))->fetchColumn() === 'Tidligere ansatt', 'kontoen står igjen uten navn, så historikken henger sammen');

echo "== Militær kunde uten bekreftelse om skjerming (1.117.0)\n";
$km = T::tillatt($adm, 'kundePut', ['k' => ['navn' => 'Militær kunde (test)', 'militaer' => true]], 'Driftsadministrator lagrer en militær kunde uten bekreftelse om skjerming');
T::nektet($opadm, 'kundePut', ['k' => ['navn' => 'Militær kunde fra Administrator', 'militaer' => true]], 'Administrator oppretter ikke kunder');
$pdo->prepare('UPDATE kunder SET doc=JSON_SET(doc, \'$.skjerming\', ?) WHERE id=?')->execute(['Brev 01.12.2026', $km->id]);
T::tillatt($adm, 'kundePut', ['k' => ['id' => $km->id, 'navn' => 'Militær kunde (test)', 'militaer' => true, 'notat' => 'Endret']], 'Driftsadministrator lagrer kunden på nytt uten feltet');
$doc = json_decode((string)$pdo->query('SELECT doc FROM kunder WHERE id=' . $pdo->quote($km->id))->fetchColumn());
T::sjekk(($doc->skjerming ?? '') === 'Brev 01.12.2026' && ($doc->notat ?? '') === 'Endret', 'en bekreftelse som allerede var lagret, blir stående');

function Brukere_epost(PDO $pdo, string $id): string { return (string)$pdo->query('SELECT epost FROM brukere WHERE id=' . $pdo->quote($id))->fetchColumn(); }
exit(T::slutt());
