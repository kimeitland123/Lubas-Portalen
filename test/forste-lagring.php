<?php
/* 1.114.0 (gjennomgang 14.12.2026): to hull i tilgangen på serveren.
   1) Første lagring av SMS på en ny plass hoppet over alle sjekkene. En vanlig bruker som åpnet SMS først, kunne gjøre seg til stedfortreder for Safety Manager.
   2) En bruker kunne gi seg selv samme navn som en annen bruker under Min profil, og få innsyn i saker som bare er merket med navnet.
   Kjøres av test/kjor-tester.sh. Argument: e-post og passord for en Driftsadministrator. 
   1.114.0: rettet og med i test/kjor-tester.sh. */
declare(strict_types=1);
require __DIR__ . '/klient.php';
[$_, $adminEpost, $adminPw] = $argv;
$patch = fn(array $keys) => ['v' => 1, 'keys' => $keys];
$set = fn($v) => ['t' => 'set', 'v' => $v];

$adm = new Klient('admin-fl'); $adm->loggInn($adminEpost, $adminPw);
$best = ['av' => 'Kari Kunde, daglig leder', 'henvisning' => 'Avtale 2026-01'];
$adm->kall('airportsPut', ['items' => [['id' => 'lp-fl', 'name' => 'Foxtrot', 'icao' => '', 'mil' => true, 'bestilling' => $best], ['id' => 'lp-fl2', 'name' => 'Golf', 'icao' => '', 'mil' => true, 'bestilling' => $best]]]);
$ny = function (string $epost, string $navn, string $rolle, array $aids, array $funcsAt = []) use ($adm): Klient {
  $b = ['email' => $epost, 'name' => $navn, 'role' => $rolle, 'airportIds' => $aids];
  if ($funcsAt) $b += ['funcsAt' => $funcsAt, 'henvisning' => 'Landingsplassmanual 1.2'];
  $r = $adm->kall('userCreate', ['b' => $b]);
  $k = new Klient($epost); $k->loggInn($epost, $r->tempPassword); return $k;
};

echo "== Første lagring av SMS på en ny plass\n";
$bruker = $ny('bruker.fl@test.no', 'Frida Bruker', 'user', ['lp-fl']);
$les = $ny('les.fl@test.no', 'Lars Leser', 'reader', ['lp-fl']);
$sm = $ny('sm.fl@test.no', 'Siv Sikker', 'mgmt', ['lp-fl'], ['lp-fl' => ['smgr']]);
$uid = $bruker->user['id'];
$forsok = ['version' => 4, 'reports' => [], 'journal' => [], 'log' => [], 'seq' => new stdClass(), 'deputies' => ['smgr' => $uid], 'seeAll' => [$uid],
  'depts' => [['id' => 'd-1', 'name' => 'Drift', 'leader' => $uid, 'duties' => []]]];
$keys = []; foreach ($forsok as $k => $v) $keys[$k] = $set($v);
T::nektet($les, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-fl', 'patch' => $patch($keys)], 'lesetilgang tar ikke SMS i bruk');
T::nektet($bruker, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-fl', 'patch' => $patch($keys)], 'vanlig bruker tar ikke SMS i bruk (og kan ikke gjøre seg til stedfortreder)');
[$h, $j] = $bruker->raa('modGet', ['mod' => 'sms', 'aid' => 'lp-fl']);
T::sjekk($h === 200 && (empty($j->r->data) || !count(get_object_vars($j->r->data))), 'SMS er fortsatt ikke tatt i bruk etter forsøket');
$keys['deputies'] = $set(new stdClass()); $keys['seeAll'] = $set([]); $keys['depts'] = $set([['id' => 'd-1', 'name' => 'Drift', 'leader' => '', 'duties' => []]]);
T::tillatt($sm, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-fl', 'patch' => $patch($keys)], 'Safety Manager tar SMS i bruk');
$s = $bruker->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-fl'])->data;
T::sjekk(!isset($s->deputies->smgr) && !in_array($uid, (array)($s->seeAll ?? []), true), 'brukeren er ikke stedfortreder og ser ikke alle saker');
/* Inn i innboksen på en plass uten SMS: registeret får bare innboksen, og første lagring etterpå er ikke lenger «ny». */
$smG = $ny('sm.fl2@test.no', 'Geir Golf', 'mgmt', ['lp-fl2'], ['lp-fl2' => ['smgr']]);
$brukerG = $ny('bruker.fl2@test.no', 'Gunn Bruker', 'user', ['lp-fl2']);
$keysG = $keys; $keysG['deputies'] = $set(['smgr' => $brukerG->user['id']]);
T::nektet($brukerG, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-fl2', 'patch' => $patch($keysG)], 'vanlig bruker tar ikke SMS i bruk på Golf heller');
$adminKl = $ny('adm.fl2@test.no', 'Anne Administrator', 'mgmt', ['lp-fl2'], ['lp-fl2' => ['opadm']]);
$keysG['deputies'] = $set(new stdClass());
T::tillatt($adminKl, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-fl2', 'patch' => $patch($keysG)], 'administratoren for operatøren tar SMS i bruk');

echo "== Navn under Min profil\n";
$sak = ['id' => 'RAP-FL-1', 'type' => 'Hendelse', 'title' => 'Eldre sak uten id på den som meldte', 'reporter' => 'Siv Sikker', 'status' => 'Tiltak', 'capa' => [], 'flow' => []];
T::tillatt($sm, 'modPatch', ['mod' => 'sms', 'aid' => 'lp-fl', 'patch' => $patch(['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$sak], 'rm' => [], 'nw' => ['RAP-FL-1'], 'order' => ['RAP-FL-1']]])], 'Safety Manager fører en sak med bare navn');
$ser = fn(Klient $k) => in_array('RAP-FL-1', array_map(fn($r) => $r->id, (array)($k->kall('modGet', ['mod' => 'sms', 'aid' => 'lp-fl'])->data->reports ?? [])), true);
T::sjekk(!$ser($bruker), 'brukeren ser ikke saken');
T::nektet($bruker, 'profileSet', ['name' => 'Siv Sikker', 'phone' => ''], 'brukeren kan ikke ta navnet til en annen bruker', 400);
T::nektet($bruker, 'profileSet', ['name' => '  siv   SIKKER ', 'phone' => ''], 'heller ikke med andre mellomrom og store bokstaver', 400);
T::sjekk(!$ser($bruker), 'brukeren ser fortsatt ikke saken');
T::tillatt($bruker, 'profileSet', ['name' => 'Frida B. Bruker', 'phone' => ''], 'brukeren endrer sitt eget navn til et ledig navn');
T::tillatt($bruker, 'profileSet', ['name' => 'Frida B. Bruker', 'phone' => '+47 900 00 000'], 'brukeren lagrer profilen med samme navn som før');
T::nektet($adminKl, 'userIdentity', ['id' => $brukerG->user['id'], 'name' => 'Geir Golf'], 'Administrator kan ikke gi en bruker navnet til en annen', 400);
T::tillatt($adminKl, 'userIdentity', ['id' => $brukerG->user['id'], 'name' => 'Gunn B. Bruker'], 'Administrator gir en bruker et ledig navn');

exit(T::slutt());
