<?php
/* Oppstartsskjema (Excel): malen, kontrollen uten lagring og opprettingen. Kjøres av test/kjor-tester.sh mot testdatabasen.
   Argument: e-post og midlertidig passord for en Driftsadministrator. Valgfritt tredje argument: sti der en utfylt fil lagres for kontroll i Excel/LibreOffice. */
declare(strict_types=1);
require __DIR__ . '/klient.php';
require_once __DIR__ . '/../server/app/lib/oppstart.php';
[$_, $adminEpost, $adminPw] = $argv; $lagre = $argv[3] ?? '';
$pdo = new PDO(getenv('LPP_TEST_DSN') ?: 'mysql:host=localhost;dbname=lpp_test;charset=utf8mb4', 'lpp', 'lokaltest-bare-her', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$adm = new Klient('admin-oppstart'); $adm->loggInn($adminEpost, $adminPw);

echo "== Malen\n";
$mal = $adm->kall('oppstartMal');
T::sjekk($mal->navn === 'LuBaS-oppstartsskjema.xlsx', 'malen har filnavn .xlsx');
$bok = Xlsx::les(base64_decode($mal->data));
T::sjekk(array_keys($bok) === ['Veiledning', 'Landingsplass', 'Personer', 'Roller', 'Avdelinger'], 'malen har arkene Veiledning, Landingsplass, Personer, Roller og Avdelinger');
T::sjekk(($bok['Landingsplass'][2][0] ?? '') === 'Navn på landingsplassen' && ($bok['Roller'][3][0] ?? '') === 'Safety Manager', 'feltene og rollene står i malen');
T::sjekk(($bok['Avdelinger'][2][0] ?? '') === 'Landingsplassledelse', 'Landingsplassledelse står først i arket Avdelinger');
$alt = json_encode($bok, JSON_UNESCAPED_UNICODE);
T::sjekk(!preg_match('/\bKI\b|kunstig intelligens|gradert/i', $alt), 'ingen KI-merking eller graderingspåminnelse i malen');
$hode = $pdo->query("SELECT COUNT(*) FROM logg WHERE handling='oppstart.mal'")->fetchColumn();
T::sjekk((int)$hode >= 1, 'nedlasting av malen står i loggen');

/* En kunde å legge plassen på, og en bruker som finnes fra før på en annen plass. */
$kunde = $adm->kall('kundePut', ['k' => ['navn' => 'Testkunde Nord', 'militaer' => true, 'skjerming' => 'Brev 01.12.2026']]);
$adm->kall('airportsPut', ['items' => [['id' => 'lp-gammel', 'name' => 'Gammel plass', 'icao' => 'ENGA', 'mil' => true, 'kunde' => $kunde->id, 'bestilling' => ['av' => 'Kari', 'henvisning' => 'Avtale 1']]]]);
$finnes = $adm->kall('userCreate', ['b' => ['email' => 'per.finnes@test.no', 'name' => 'Per Finnes', 'role' => 'user', 'airportIds' => ['lp-gammel']]]);

/* Fyller ut en bok med samme oppsett som malen. */
$fyll = function (array $plass, array $personer, array $roller, array $avd = []) use ($bok): string {
  $ark = [];
  $ark[] = ['navn' => 'Veiledning', 'rader' => [['Veiledning']]];
  $r = [['Felt', 'Svar', 'Forklaring']]; foreach ($bok['Landingsplass'] as $nr => $c) if ($nr > 1) $r[] = [$c[0], $plass[$c[0]] ?? '', ''];
  $ark[] = ['navn' => 'Landingsplass', 'rader' => $r];
  $ark[] = ['navn' => 'Personer', 'rader' => array_merge([['Navn', 'E-post', 'Telefon', 'Tilgang', 'Avdeling']], $personer)];
  $r = [['Rolle', 'E-post', 'Stedfortreder (e-post)', 'Merknad']]; foreach ($bok['Roller'] as $nr => $c) if ($nr > 1) $r[] = [$c[0], $roller[$c[0]][0] ?? '', $roller[$c[0]][1] ?? ''];
  $ark[] = ['navn' => 'Roller', 'rader' => $r];
  $r = [['Avdeling', 'Brukes', 'Leder (e-post)', 'Stedfortreder for leder (e-post)', 'Merknad']]; foreach ($bok['Avdelinger'] as $nr => $c) if ($nr > 1) $r[] = [$c[0], $avd[$c[0]][0] ?? ($c[1] ?? 'Ja'), $avd[$c[0]][1] ?? '', $avd[$c[0]][2] ?? ''];
  $ark[] = ['navn' => 'Avdelinger', 'rader' => $r];
  return base64_encode(Xlsx::lag($ark));
};
$plass = ['Navn på landingsplassen' => 'Testvik flystasjon', 'ICAO-kode' => 'enzz', 'Regelverk' => 'Militær landingsplass', 'Plasstype' => 'Flyplass', 'Kodetall' => '3', 'Kodebokstav' => 'C',
  'Kunde' => 'Testkunde Nord', 'Bestilt av' => 'Kari Nordmann, sjef', 'Henvisning til bestillingen' => 'E-post 10.12.2026', 'Dokument der rollene er utpekt' => 'Flyplassmanual kap. 1.3'];
$personer = [
  ['Lise Landingsplassjef', 'lise.lps@test.no', '+47 900 00 001', 'Ledelse', 'Landingsplassledelse'],
  ['Sigurd Safety', 'sigurd.sm@test.no', '900 00 002', 'Ledelse', ''],
  ['Ola Operativ', 'ola.op@test.no', '', 'Bruker', 'Operativ avdeling'],
  ['Tina Teknisk', 'tina.tek@test.no', '', 'Bruker', 'Teknisk avdeling'],
  ['Lars Lesetilgang', 'lars.les@test.no', '', 'Lesetilgang', 'Teknisk avdeling'],
  ['Per Finnes', 'PER.FINNES@test.no', '', 'Bruker', 'Operativ avdeling'],
];
$roller = ['Landingsplassjef' => ['lise.lps@test.no', 'ola.op@test.no'], 'Safety Manager' => ['sigurd.sm@test.no', '']];
$avd = ['Operativ avdeling' => ['Ja', 'ola.op@test.no', 'per.finnes@test.no'], 'Teknisk avdeling' => ['Ja', 'tina.tek@test.no', ''], 'Drivstoff' => ['Nei', '', '']];

echo "== Kontroll uten lagring\n";
$godt = $fyll($plass, $personer, $roller, $avd);
if ($lagre !== '') file_put_contents($lagre, base64_decode($godt));
$plasserFor = (int)$pdo->query('SELECT COUNT(*) FROM landingsplasser')->fetchColumn(); $brukereFor = (int)$pdo->query('SELECT COUNT(*) FROM brukere')->fetchColumn();
$k = $adm->kall('oppstartSjekk', ['fil' => $godt]);
T::sjekk($k->ok === true && !$k->feil, 'et riktig utfylt skjema har ingen feil' . ($k->feil ? ': ' . implode(' | ', $k->feil) : ''));
T::sjekk(!property_exists($k, 'plan'), 'nettleseren får ikke planen med id-er');
T::sjekk($k->oversikt->plass->icao === 'ENZZ' && $k->oversikt->plass->regelverk === 'Militær landingsplass' && $k->oversikt->plass->kunde === 'Testkunde Nord', 'oversikten viser plassen, regelverket og kunden');
T::sjekk(count($k->oversikt->personer) === 6 && count(array_filter($k->oversikt->personer, fn($p) => $p->finnes)) === 1, 'oversikten viser seks personer, én finnes fra før');
$ola = array_values(array_filter($k->oversikt->personer, fn($p) => $p->epost === 'ola.op@test.no'))[0];
T::sjekk($ola->tilgang === 'Bruker', 'stedfortreder for en rolle beholder tilgangen fra skjemaet');
T::sjekk((int)$pdo->query('SELECT COUNT(*) FROM landingsplasser')->fetchColumn() === $plasserFor && (int)$pdo->query('SELECT COUNT(*) FROM brukere')->fetchColumn() === $brukereFor, 'kontrollen lagrer ingenting');

$feilAv = function (array $p, array $pe, array $ro, array $av = []) use ($adm, $fyll) { return $adm->kall('oppstartSjekk', ['fil' => $fyll($p, $pe, $ro, $av)]); };
$har = fn($k, string $t) => (bool)array_filter($k->feil, fn($f) => str_contains($f, $t));
$k = $feilAv(['Regelverk' => 'Sivil'] + $plass, $personer, $roller);
T::sjekk(!$k->ok && $har($k, 'regelverket «Sivil» finnes ikke'), 'ukjent regelverk stoppes');
$k = $feilAv($plass, $personer, ['Landingsplassjef' => ['lise.lps@test.no', '']]);
T::sjekk(!$k->ok && $har($k, 'skriv e-posten til Safety Manager'), 'Safety Manager må være ført opp');
$k = $feilAv($plass, array_merge($personer, [['Dobbel', 'lise.lps@test.no', '', 'Bruker', '']]), $roller);
T::sjekk(!$k->ok && $har($k, 'står allerede på rad'), 'samme e-post to ganger stoppes');
$k = $feilAv($plass, $personer, ['Landingsplassjef' => ['ukjent@test.no', '']] + $roller);
T::sjekk(!$k->ok && $har($k, 'ukjent@test.no står ikke i arket'), 'en rolle må peke på en person i arket Personer');
$k = $feilAv($plass, $personer, ['Safety Manager' => ['lise.lps@test.no', '']] + $roller);
T::sjekk(!$k->ok && $har($k, 'FOR-2025-11-25-2328 § 6'), 'militær plass: Safety Manager kan ikke også være landingsplassjef (forskriften § 6)');
$k = $feilAv($plass, $personer, $roller + ['Ansvarlig leder (Accountable Manager)' => ['lise.lps@test.no', '']]);
T::sjekk(!$k->ok && $har($k, 'gjelder bare EASA'), 'Accountable Manager stoppes på plass uten EASA');
$k = $feilAv(['ICAO-kode' => 'ENGA'] + $plass, $personer, $roller);
T::sjekk(!$k->ok && $har($k, 'ICAO-koden ENGA er allerede brukt'), 'ICAO-kode som er i bruk, stoppes');
$k = $feilAv(['Kunde' => 'Finnes ikke AS'] + $plass, $personer, $roller);
T::sjekk(!$k->ok && $har($k, 'kunden «Finnes ikke AS» finnes ikke'), 'ukjent kunde stoppes');
$bslPaa = (bool)(json_decode((string)$pdo->query("SELECT doc FROM sentralt WHERE id='bsl'")->fetchColumn())->paa ?? false);
$adm->kall('bslSet', ['on' => false]);
$k = $feilAv(['Regelverk' => 'Nasjonal godkjenning (BSL)'] + $plass, $personer, $roller);
T::sjekk(!$k->ok && $har($k, 'BSL) er ikke slått på'), 'BSL stoppes når BSL ikke er slått på');
$adm->kall('bslSet', ['on' => true]);
$k = $feilAv(['Regelverk' => 'Militær og nasjonal godkjenning (BSL)', 'Plasstype' => ''] + $plass, $personer, $roller);
T::sjekk($k->ok && $k->oversikt->plass->plasstype === 'Helikopterplass', 'militær og BSL går når BSL er slått på (plasstype helikopterplass når feltet er tomt)');
$adm->kall('bslSet', ['on' => $bslPaa]);
$k = $feilAv(['Regelverk' => 'EASA-sertifisert', 'Plasstype' => 'Helikopterplass'] + $plass, $personer, $roller);
T::sjekk(!$k->ok && $har($k, 'alltid flyplass'), 'EASA-sertifisert helikopterplass stoppes');
$k = $feilAv(['Regelverk' => 'Militær og EASA-sertifisert'] + $plass, $personer, $roller);
T::sjekk($k->ok && (bool)array_filter($k->varsler, fn($v) => str_contains($v, 'Accountable Manager')), 'militær og EASA: varsel når Accountable Manager mangler');
$k = $feilAv($plass, $personer, $roller, ['Drivstoff' => ['Nei', 'tina.tek@test.no', '']]);
T::sjekk($k->ok && (bool)array_filter($k->varsler, fn($v) => str_contains($v, 'Drivstoff')), 'leder for en avdeling som ikke brukes, gir varsel');
[$h, $j] = $adm->raa('oppstartSjekk', ['fil' => base64_encode('ikke en excel-fil')]);
T::sjekk($h === 400 && str_contains((string)$j->message, '.xlsx'), 'en fil som ikke er Excel, avvises med forklaring');
/* En ZIP-bombe (stor fil som pakkes til lite) avvises før den pakkes ut. */
$stor = str_repeat('A', 30000000); $z = gzdeflate($stor); $crc = crc32($stor); $nl = strlen('xl/workbook.xml');
$bombe = pack('VvvvvvVVVvv', 0x04034b50, 20, 0, 8, 0, 0x21, $crc, strlen($z), strlen($stor), $nl, 0) . 'xl/workbook.xml' . $z;
$bombe .= pack('VvvvvvvVVVvvvvvVV', 0x02014b50, 20, 20, 0, 8, 0, 0x21, $crc, strlen($z), strlen($stor), $nl, 0, 0, 0, 0, 0, 0) . 'xl/workbook.xml';
$bombe .= pack('VvvvvVVv', 0x06054b50, 0, 0, 1, 1, 46 + $nl, 30 + $nl + strlen($z), 0);
[$h, $j] = $adm->raa('oppstartSjekk', ['fil' => base64_encode($bombe)]);
T::sjekk($h === 400 && str_contains((string)$j->message, 'for stor'), 'en ZIP-bombe avvises');

echo "== Bare Driftsadministrator\n";
$lise0 = $adm->kall('userCreate', ['b' => ['email' => 'mgmt.annen@test.no', 'name' => 'Annen Leder', 'role' => 'mgmt', 'airportIds' => ['lp-gammel'], 'funcsAt' => ['lp-gammel' => ['smgr']], 'henvisning' => 'Manual']]);
$pwM = $lise0->tempPassword; $sm = new Klient('sm-annen'); $sm->loggInn('mgmt.annen@test.no', $pwM);
T::nektet($sm, 'oppstartMal', null, 'Safety Manager kan ikke laste ned malen');
T::nektet($sm, 'oppstartSjekk', ['fil' => $godt], 'Safety Manager kan ikke kontrollere skjemaet');
T::nektet($sm, 'oppstartOpprett', ['fil' => $godt], 'Safety Manager kan ikke opprette fra skjemaet');

echo "== Oppretting\n";
$r = $adm->kall('oppstartOpprett', ['fil' => $godt]);
$aid = $r->aid;
T::sjekk(is_string($aid) && $r->name === 'Testvik flystasjon', 'landingsplassen er opprettet');
T::sjekk(count($r->nye) === 5 && $r->tilgang === 1, 'fem nye personer, én fikk bare tilgang');
T::sjekk(!array_filter($r->nye, fn($x) => !$x->pw), 'uten e-post på serveren får nye personer et midlertidig passord som vises én gang');
$a = json_decode((string)$pdo->query('SELECT doc FROM landingsplasser WHERE id=' . $pdo->quote($aid))->fetchColumn());
T::sjekk($a->regelverk === ['mil'] && $a->mil === true && $a->easa === false && $a->icao === 'ENZZ' && $a->codeNumber === 3 && $a->kodebokstav === 'C', 'plassen har riktig regelverk, ICAO, kodetall og kodebokstav');
T::sjekk($a->kunde === $kunde->id && ($a->bestillinger[0]->av ?? '') === 'Kari Nordmann, sjef', 'plassen er lagt på kunden med bestillingen');
$uid = fn($e) => (string)$pdo->query('SELECT id FROM brukere WHERE epost=' . $pdo->quote($e))->fetchColumn();
$dep = array_values(array_filter($a->oppstart->avdelinger, fn($d) => $d->id === 'd-drift'))[0];
T::sjekk($dep->leder === $uid('ola.op@test.no') && $dep->nestleder === $uid('per.finnes@test.no') && in_array($uid('per.finnes@test.no'), $dep->medlemmer, true), 'Operativ avdeling får leder, stedfortreder og medlemmer');
T::sjekk((array_values(array_filter($a->oppstart->avdelinger, fn($d) => $d->id === 'd-flo'))[0]->brukes ?? true) === false, 'Drivstoff er merket at den ikke brukes');
T::sjekk(($a->oppstart->stedfortredere->lpsjef ?? '') === $uid('ola.op@test.no'), 'stedfortreder for landingsplassjef er lagret');
$rol = $pdo->query('SELECT bruker_id, funksjon, henvisning FROM roller WHERE landingsplass_id=' . $pdo->quote($aid) . ' ORDER BY funksjon')->fetchAll(PDO::FETCH_ASSOC);
T::sjekk(count($rol) === 2 && $rol[0]['funksjon'] === 'lpsjef' && $rol[0]['bruker_id'] === $uid('lise.lps@test.no') && $rol[1]['bruker_id'] === $uid('sigurd.sm@test.no') && $rol[1]['henvisning'] === 'Flyplassmanual kap. 1.3', 'rollene er registrert på plassen med henvisning');
$b = $pdo->query("SELECT epost, rolle, telefon, must_change FROM brukere WHERE epost IN ('lise.lps@test.no','lars.les@test.no')")->fetchAll(PDO::FETCH_ASSOC);
$b = array_column($b, null, 'epost');
T::sjekk($b['lise.lps@test.no']['rolle'] === 'mgmt' && $b['lise.lps@test.no']['telefon'] === '+47 900 00 001' && $b['lars.les@test.no']['rolle'] === 'reader' && (int)$b['lars.les@test.no']['must_change'] === 1, 'tilgang og telefon er lagret, nye må bytte passord');
$til = $pdo->query('SELECT landingsplass_id FROM tilgang WHERE bruker_id=' . $pdo->quote($uid('per.finnes@test.no')) . ' ORDER BY landingsplass_id')->fetchAll(PDO::FETCH_COLUMN);
T::sjekk($til === [$aid, 'lp-gammel'] || $til === ['lp-gammel', $aid], 'en person som finnes fra før, beholder den gamle plassen og får den nye');
T::sjekk((int)$pdo->query("SELECT COUNT(*) FROM logg WHERE handling='airport.oppstart' AND dok_id=" . $pdo->quote($aid))->fetchColumn() === 1, 'opprettingen står i loggen');
[$h, $j] = $adm->raa('oppstartOpprett', ['fil' => $godt]);
T::sjekk($h === 409 && str_contains((string)$j->message, 'Testvik flystasjon'), 'samme skjema to ganger lager ikke en plass til');

echo "== Safety Manager på den nye plassen\n";
$sig = array_values(array_filter($r->nye, fn($x) => $x->username === 'sigurd.sm@test.no'))[0];
$smNy = new Klient('sm-ny'); $smNy->loggInn('sigurd.sm@test.no', $sig->pw);
$st = $smNy->kall('start');
T::sjekk(array_keys((array)$st->airports) === [$aid], 'Safety Manager ser bare den nye plassen');
T::sjekk(isset($st->airports->$aid->oppstart->avdelinger), 'portalen får avdelingene fra skjemaet til oppstarten av SMS');
T::nektet($smNy, 'modGet', ['mod' => 'sms', 'aid' => 'lp-gammel'], 'Safety Manager får ikke data fra en annen plass');

exit(T::slutt());
