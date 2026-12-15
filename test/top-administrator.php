<?php
/* 1.115.0 (SaaS-modellen, godkjent av Liam 15.12.2026): tilgangsnivået Top-administrator.
   Top-administrator er kundens øverste administrator. Administrerer brukere og roller på alle kundens plasser,
   ser ikke innholdet (SMS, dokumentasjon, samsvar) og får aldri noe fra andre kunder. Bare Driftsadministrator gir tilgangsnivået.
   Hver regel testes både tillatt og nektet. Kjøres av test/kjor-tester.sh. Argument: e-post og passord for en Driftsadministrator. */
declare(strict_types=1);
require __DIR__ . '/klient.php';
[$_, $adminEpost, $adminPw] = $argv;

$adm = new Klient('drift-ta'); $adm->loggInn($adminEpost, $adminPw);
$ka = $adm->kall('kundePut', ['k' => ['navn' => 'Kunde Alfa (test)']])->id;
$kb = $adm->kall('kundePut', ['k' => ['navn' => 'Kunde Bravo (test)']])->id;
$best = ['av' => 'Kari Kunde, daglig leder', 'henvisning' => 'Avtale 2026-02'];
$adm->kall('airportsPut', ['items' => [
  ['id' => 'lp-ta1', 'name' => 'Alfa nord', 'icao' => '', 'mil' => true, 'kunde' => $ka, 'bestilling' => $best],
  ['id' => 'lp-ta2', 'name' => 'Alfa sør', 'icao' => '', 'mil' => true, 'kunde' => $ka, 'bestilling' => $best],
  ['id' => 'lp-tb', 'name' => 'Bravo', 'icao' => '', 'mil' => true, 'kunde' => $kb, 'bestilling' => $best]]]);
$henv = 'Landingsplassmanual 1.2';
$lag = function (Klient $av, array $b) { return $av->kall('userCreate', ['b' => $b]); };
$inn = function (string $epost, $r): Klient { $k = new Klient($epost); $k->loggInn($epost, $r->tempPassword); return $k; };
$plasser = fn(Klient $k) => array_keys(get_object_vars($k->kall('start')->airports));
$brukere = fn(Klient $k) => array_map(fn($u) => $u->username, $k->kall('usersList')->users);

echo "== Bare Driftsadministrator gir tilgangsnivået Top-administrator\n";
T::nektet($adm, 'userCreate', ['b' => ['email' => 'top.uten@test.no', 'name' => 'Tom Utenkunde', 'role' => 'topadm']], 'Top-administrator må ha en kunde', 400);
T::nektet($adm, 'userCreate', ['b' => ['email' => 'top.feil@test.no', 'name' => 'Tom Feilkunde', 'role' => 'topadm', 'kunde' => 'finnes-ikke']], 'kunden må finnes', 400);
$rTop = $adm->raa('userCreate', ['b' => ['email' => 'top.a@test.no', 'name' => 'Tone Top', 'role' => 'topadm', 'kunde' => $ka, 'henvisning' => 'Bestilling 2026-02']]);
T::sjekk($rTop[0] === 200 && !empty($rTop[1]->ok) && $rTop[1]->r->user->role === 'topadm' && $rTop[1]->r->user->kunde === $ka, 'Driftsadministrator oppretter en Top-administrator for kunde Alfa');
$top = $inn('top.a@test.no', $rTop[1]->r);
$admB = $inn('adm.b@test.no', $lag($adm, ['email' => 'adm.b@test.no', 'name' => 'Bjørn Bravo', 'role' => 'mgmt', 'airportIds' => ['lp-tb'], 'funcsAt' => ['lp-tb' => ['opadm']], 'henvisning' => $henv]));
$admA = $inn('adm.a1@test.no', $lag($adm, ['email' => 'adm.a1@test.no', 'name' => 'Aud Alfa', 'role' => 'mgmt', 'airportIds' => ['lp-ta1'], 'funcsAt' => ['lp-ta1' => ['opadm']], 'henvisning' => $henv]));
T::nektet($admA, 'userCreate', ['b' => ['email' => 'top.x@test.no', 'name' => 'Tor X', 'role' => 'topadm', 'kunde' => $ka]], 'Administrator på en plass kan ikke gi tilgangsnivået Top-administrator');
T::nektet($top, 'userCreate', ['b' => ['email' => 'top.y@test.no', 'name' => 'Tor Y', 'role' => 'topadm', 'kunde' => $ka]], 'Top-administrator kan ikke lage en ny Top-administrator');
T::nektet($top, 'userCreate', ['b' => ['email' => 'drift.y@test.no', 'name' => 'Dag Y', 'role' => 'admin']], 'Top-administrator kan ikke lage en Driftsadministrator');

echo "== Top-administrator ser bare kundens plasser og brukere\n";
$p = $plasser($top); sort($p);
T::sjekk($p === ['lp-ta1', 'lp-ta2'], 'ser Alfa nord og Alfa sør, ikke Bravo (' . implode(',', $p) . ')');
$pAdmA = $plasser($admA);
T::sjekk($pAdmA === ['lp-ta1'], 'Administrator på Alfa nord ser fortsatt bare sin egen plass');
$u = $brukere($top);
T::sjekk(in_array('adm.a1@test.no', $u, true) && in_array('top.a@test.no', $u, true), 'brukerlisten har brukerne på kundens plasser og seg selv');
T::sjekk(!in_array('adm.b@test.no', $u, true) && !in_array($adminEpost, $u, true), 'brukerlisten har ingen brukere hos en annen kunde og ingen Driftsadministrator');
$stab = $top->kall('staff');
T::sjekk(isset($stab->staff->{'lp-ta1'}) && !isset($stab->staff->{'lp-tb'}) && $stab->admins === null, 'ansattlisten gjelder bare kundens plasser');

echo "== Top-administrator oppretter og endrer brukere på kundens plasser\n";
$rNy = $top->raa('userCreate', ['b' => ['email' => 'bruker.ta@test.no', 'name' => 'Berit Begge', 'role' => 'user', 'airportIds' => ['lp-ta1', 'lp-ta2']]]);
T::sjekk($rNy[0] === 200 && !empty($rNy[1]->ok), 'oppretter en bruker på begge Alfa-plassene');
$nyId = $rNy[1]->r->user->id;
T::nektet($top, 'userCreate', ['b' => ['email' => 'bruker.tb@test.no', 'name' => 'Bror Bravo', 'role' => 'user', 'airportIds' => ['lp-tb']]], 'oppretter ikke bruker på en plass hos en annen kunde');
T::nektet($top, 'userCreate', ['b' => ['email' => 'bruker.tab@test.no', 'name' => 'Blanda Begge', 'role' => 'user', 'airportIds' => ['lp-ta1', 'lp-tb']]], 'heller ikke når én av plassene er hos en annen kunde');
T::tillatt($top, 'userCreate', ['b' => ['email' => 'adm.a2@test.no', 'name' => 'Arne Alfa', 'role' => 'mgmt', 'airportIds' => ['lp-ta2'], 'funcsAt' => ['lp-ta2' => ['opadm', 'smgr']], 'henvisning' => $henv]], 'gir funksjonen Administrator og Safety Manager på Alfa sør, med henvisning');
T::nektet($top, 'userCreate', ['b' => ['email' => 'adm.a3@test.no', 'name' => 'Asle Alfa', 'role' => 'mgmt', 'airportIds' => ['lp-ta2'], 'funcsAt' => ['lp-ta2' => ['smgr']]]], 'en rolle krever henvisning, også for Top-administrator', 400);
T::tillatt($top, 'userUpdate', ['id' => $nyId, 'b' => ['role' => 'reader', 'airportIds' => ['lp-ta1']]], 'endrer tilgangen til brukeren');
T::tillatt($top, 'userResetPw', ['id' => $nyId], 'nullstiller passordet til en bruker hos kunden');
T::tillatt($top, 'userResetTotp', ['id' => $nyId], 'nullstiller tofaktor for en bruker hos kunden');
T::nektet($top, 'userUpdate', ['id' => $admB->user['id'], 'b' => ['role' => 'user', 'airportIds' => ['lp-tb']]], 'endrer ikke en bruker hos en annen kunde');
T::nektet($top, 'userResetPw', ['id' => $admB->user['id']], 'nullstiller ikke passord for en bruker hos en annen kunde');
T::nektet($top, 'userResetTotp', ['id' => $admB->user['id']], 'nullstiller ikke tofaktor for en bruker hos en annen kunde');
T::nektet($top, 'userDelete', ['id' => $admB->user['id']], 'sletter ikke en bruker hos en annen kunde');
T::nektet($top, 'userUpdate', ['id' => $top->user['id'], 'b' => ['role' => 'mgmt', 'airportIds' => ['lp-ta1']]], 'endrer ikke sin egen tilgang');
T::nektet($admA, 'userUpdate', ['id' => $top->user['id'], 'b' => ['role' => 'user', 'airportIds' => ['lp-ta1']]], 'Administrator på en plass kan ikke endre Top-administratoren');
T::nektet($admA, 'userResetPw', ['id' => $top->user['id']], 'Administrator på en plass kan ikke nullstille passordet til Top-administratoren');
T::nektet($admB, 'userUpdate', ['id' => $nyId, 'b' => ['role' => 'user', 'airportIds' => ['lp-tb']]], 'Administrator hos en annen kunde kan ikke ta over brukeren');

echo "== Top-administrator ser ikke innholdet\n";
T::nektet($top, 'modGet', ['mod' => 'sms', 'aid' => 'lp-ta1'], 'leser ikke SMS på kundens plass');
T::nektet($top, 'modGet', ['mod' => 'adm', 'aid' => 'lp-ta1'], 'leser ikke dokumentasjonen');
T::nektet($top, 'modGet', ['mod' => 'samsvar', 'aid' => 'lp-ta1'], 'leser ikke samsvarsovervåkingen');
T::nektet($top, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-ta1', 'patch' => ['v' => 1, 'keys' => ['depts' => ['t' => 'set', 'v' => []]]]], 'endrer ikke SMS');
T::nektet($top, 'airportExport', ['aid' => 'lp-ta1'], 'eksporterer ikke landingsplassen med innholdet');
$inns = $top->raa('personData', ['id' => $nyId]);
T::sjekk($inns[0] === 200 && !empty($inns[1]->ok) && !isset($inns[1]->r->omtalt) && !isset($inns[1]->r->logg), 'innsyn for en person gir opplysningene om personen, men ingen poster fra SMS og ingen logg');
T::tillatt($admA, 'modGet', ['mod' => 'sms', 'aid' => 'lp-ta1'], 'Administrator på plassen leser fortsatt SMS der');

echo "== Top-administrator gjør ikke det Driftsadministrator gjør\n";
T::nektet($top, 'airportsPut', ['items' => [['id' => 'lp-ta3', 'name' => 'Alfa vest', 'icao' => '', 'mil' => true, 'kunde' => $ka, 'bestilling' => $best]]], 'oppretter ikke landingsplasser');
T::nektet($top, 'kundePut', ['k' => ['id' => $ka, 'navn' => 'Nytt navn']], 'endrer ikke kunden');
$kl = $top->kall('kunder');
T::sjekk(count($kl) === 1 && $kl[0]->id === $ka, 'kundelisten har bare egen kunde');

echo "== Endringene står i loggen med hvem og henvisning\n";
$logg = $adm->kall('usersList')->audit;
$funnet = false; foreach ($logg as $l) if (($l->action ?? $l->handling ?? '') === 'user.create' && str_contains(json_encode($l), 'top.a@test.no') && str_contains(json_encode($l), 'Bestilling 2026-02')) $funnet = true;
T::sjekk($funnet, 'opprettelsen av Top-administratoren står i loggen med henvisning');
$funnet = false; foreach ($logg as $l) if (str_contains(json_encode($l), 'adm.a2@test.no') && str_contains(json_encode($l), $top->user['id'])) $funnet = true;
T::sjekk($funnet, 'brukeren Top-administratoren opprettet, står i loggen med Top-administratoren som utfører');

echo "== Driftsadministrator flytter Top-administratoren til en annen kunde\n";
T::tillatt($adm, 'userUpdate', ['id' => $top->user['id'], 'b' => ['role' => 'topadm', 'kunde' => $kb, 'henvisning' => 'Ny avtale']], 'Driftsadministrator endrer kunden');
$p = $plasser($top);
T::sjekk($p === ['lp-tb'], 'Top-administratoren ser nå bare Bravo (' . implode(',', $p) . ')');
T::nektet($top, 'userResetPw', ['id' => $nyId], 'og kan ikke lenger administrere brukere hos Alfa');

exit(T::slutt());
