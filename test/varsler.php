<?php
/* Daglige varsler på e-post (1.28.0). Lager en plass med data som gir hver type varsel, og sjekker hvem som får hva,
   at hver ting bare varsles én gang, at brukeren kan slå av typer, at e-posten ikke har innhold, og at andre plasser ikke blandes inn.
   Bruk: LPP_EPOST_AV=1 php test/varsler.php (kjøres av test/kjor-tester.sh mot testdatabasen). */
declare(strict_types=1);
require __DIR__ . '/../server/app/bootstrap.php';
$feil = 0;
function sjekk(bool $ok, string $hva): void { global $feil; echo $ok ? '  OK  ' : '  FEIL ', $hva, "\n"; if (!$ok) $feil++; }
$dag = fn(string $endring) => (new DateTime(idag() . ' 12:00', new DateTimeZone('Europe/Oslo')))->modify($endring)->format('Y-m-d');
$idag = idag(); $imorgen = $dag('+1 day');

/* To plasser: Varsel (militær og BSL, med konsesjon som utløper om 20 dager) og Annen (militær, uten data). */
$aid = 'lp-varsel'; $aid2 = 'lp-annen';
foreach ([[$aid, 'Varselplass', ['mil', 'bsl'], ['konsesjonTil' => $dag('+20 days'), 'godkjenning' => 'konsesjon']], [$aid2, 'Annenplass', ['mil'], []]] as [$id, $navn, $rv, $mer])
  if (!Landingsplasser::finnes($id)) Db::q('INSERT INTO landingsplasser (id, doc, updated_at) VALUES (?,?,?)', [$id, J((object)(['id' => $id, 'name' => $navn, 'regelverk' => $rv, 'mil' => true] + $mer)), naa()]);

$adm = Brukere::hent(Brukere::hentEpost('systemeier@test.no')['id']);
$ny = function (string $e, string $navn, string $rolle, string $plass, array $funcs = []) use ($adm): array {
  if (!Brukere::hentEpost($e)) Brukeradmin::opprett($adm, (object)['email' => $e, 'name' => $navn, 'role' => $rolle, 'airportIds' => [$plass], 'funcs' => $funcs, 'henvisning' => 'Flyplassmanual 1.3']);
  return Brukere::hent(Brukere::hentEpost($e)['id']);
};
$sm = $ny('v.sm@test.no', 'Sigrid Varsel', 'mgmt', $aid, ['smgr']);
$lps = $ny('v.lps@test.no', 'Lars Varsel', 'mgmt', $aid, ['lpsjef']);
$br = $ny('v.bruker@test.no', 'Bente Varsel', 'user', $aid);
$les = $ny('v.leser@test.no', 'Leif Varsel', 'reader', $aid);
$led = $ny('v.leder@test.no', 'Liv Varsel', 'user', $aid);
$med = $ny('v.medlem@test.no', 'Mats Varsel', 'user', $aid);
$annen = $ny('v.annen@test.no', 'Anne Annen', 'mgmt', $aid2, ['smgr']);
$av = $ny('v.av@test.no', 'Arvid Av', 'user', $aid);
Db::q('UPDATE brukere SET disabled=1 WHERE id=?', [$av['id']]);
Db::q('UPDATE brukere SET varsel_sendt=NULL, varsel_logg=NULL, varsel_valg=NULL, varsel_epost=1'); /* testen kan kjøres flere ganger */

$o = fn(array $a) => json_decode(json_encode($a));
SmsLager::skriv($aid, $o([
  'depts' => [['id' => 'd-drift', 'name' => 'Drift', 'leader' => $led['id'], 'members' => [$med['id'], $br['id'], $av['id']], 'duties' => [], 'reqs' => [['id' => 'q-grunn', 'name' => 'Grunnkurs Hemmelig', 'validMonths' => 12]]]],
  'roles' => [],
  'comps' => [
    ['id' => $med['id'] . ':q-grunn', 'user' => $med['id'], 'date' => $dag('-12 months +20 days')],   /* utløper om 20 dager */
    ['id' => $br['id'] . ':q-grunn', 'user' => $br['id'], 'date' => $dag('-6 months')],                /* gyldig */
    ['id' => $av['id'] . ':q-grunn', 'user' => $av['id'], 'date' => $dag('-2 years')]],               /* deaktivert: ingen e-post */
  'tasks' => [
    ['id' => 'T-1', 'text' => 'Hemmelig oppgave som er forfalt', 'owner' => 'u:' . $br['id'], 'due' => $dag('-1 day'), 'done' => false],
    ['id' => 'T-2', 'text' => 'Hemmelig oppgave i morgen', 'owner' => 'u:' . $br['id'], 'due' => $imorgen, 'done' => false],
    ['id' => 'T-3', 'text' => 'Ferdig oppgave', 'owner' => 'u:' . $br['id'], 'due' => $dag('-3 days'), 'done' => true]],
  'matrix' => ['cells' => ['3C' => 'H']],
  'acceptCrit' => ['ref' => 'Manual 2.1', 'why' => 'Test', 'levels' => ['Høy' => [['t' => 'f', 'id' => 'smgr']]]],
  'risks' => [['id' => 'R-1', 'title' => 'Hemmelig risiko', 'status' => 'Til akseptanse', 'hazards' => [['rp' => '3', 'rs' => 'C']]]],
  'changes' => [['id' => 'E-1', 'title' => 'Hemmelig endring', 'step' => 'Til godkjenning']],
  'works' => [['id' => 'A-1', 'title' => 'Hemmelig arbeid', 'status' => 'Registrert'], ['id' => 'A-2', 'title' => 'Godkjent arbeid', 'status' => 'Godkjent']],
  'journal' => [['id' => 'J-1', 'kind' => 'Notat', 'at' => $dag('-5 years +30 days') . 'T10:00:00.000Z'], ['id' => 'J-2', 'kind' => 'Notat', 'at' => $idag . 'T10:00:00.000Z']],
]));
Register::lagre('adm', $aid, $o(['docs' => [['id' => 'doc-1', 'title' => 'Hemmelig prosedyre', 'type' => 'Prosedyre', 'dept' => '', 'readReq' => true, 'readDepts' => [], 'reads' => ['v1' => [$les['id'] => true]],
  'versions' => [['id' => 'v1', 'v' => '1', 'status' => 'Godkjent'], ['id' => 'v2', 'v' => '2', 'status' => 'Til godkjenning', 'by' => $sm['id']]]]]]));

$nye = fn(array $u) => Varslinger::nye(Brukere::hent($u['id']), $idag, $imorgen)['nye'];

echo "== Hvem får hva\n";
$x = $nye($br); sjekk($x === ['frist' => 1, 'forfalt' => 1, 'lese' => 1], 'bruker: frist i morgen, forfalt oppgave og dokument å lese (' . J($x) . ')');
$x = $nye($sm); sjekk(($x['godkjenning'] ?? 0) === 2 && ($x['plass'] ?? 0) === 1 && ($x['oppbevaring'] ?? 0) === 1 && ($x['lese'] ?? 0) === 1 && !isset($x['kompetanse']),
  'Safety Manager: risiko til aksept og arbeid, ikke egen dokumentversjon når landingsplassjef kan godkjenne; konsesjon og oppbevaring (' . J($x) . ')');
$x = $nye($lps); sjekk(($x['godkjenning'] ?? 0) === 3 && ($x['plass'] ?? 0) === 1 && ($x['oppbevaring'] ?? 0) === 1,
  'landingsplassjef: endring, arbeid og dokumentversjon; konsesjon og oppbevaring (' . J($x) . ')');
$x = $nye($les); sjekk($x === [], 'lesetilgang som har lest dokumentet, og ikke kan godkjenne: ingenting (' . J($x) . ')');
$x = $nye($led); sjekk(($x['kompetanse'] ?? 0) === 1 && !isset($x['godkjenning']), 'avdelingsleder: kompetansen til en i avdelingen utløper (' . J($x) . ')');
$x = $nye($med); sjekk(($x['kompetanse'] ?? 0) === 1, 'medlemmet: egen kompetanse utløper (' . J($x) . ')');
$x = $nye($annen); sjekk($x === [], 'Safety Manager på en annen plass får ingenting fra denne plassen (' . J($x) . ')');

echo "== Valgene\n";
$r = Varslinger::sett(Brukere::hent($br['id']), $o(['lese' => false]));
sjekk($r['mailPrefs']['lese'] === false && $r['mailPrefs']['frist'] === true, 'brukeren slår av dokumenter å lese');
sjekk(!isset($nye($br)['lese']), 'varselet om å lese kommer ikke lenger');
sjekk(Brukere::pub(Brukere::hent($br['id']))['mailPrefs']['lese'] === false, 'valget følger brukeren til nettleseren');
$r = Varslinger::sett(Brukere::hent($br['id']), $o(['frist' => false]));
sjekk((int)Db::verdi('SELECT varsel_epost FROM brukere WHERE id=?', [$br['id']]) === 0 && !isset($nye($br)['frist']), '«frist i morgen» følger den gamle bryteren (varsel_epost)');
Varslinger::sett(Brukere::hent($br['id']), $o(['frist' => true, 'lese' => true]));
foreach ([['skript' => true], ['lese' => 'ja'], 'lese'] as $galt) { try { Varslinger::sett(Brukere::hent($br['id']), is_array($galt) ? $o($galt) : $galt); sjekk(false, 'ugyldig valg avvises: ' . J($galt)); } catch (Feil $e) { sjekk(true, 'ugyldig valg avvises: ' . J($galt)); } }
try { Varslinger::sett($adm, $o(['lese' => false])); sjekk(false, 'Driftsadministrator har ingen varselvalg'); } catch (Feil $e) { sjekk(true, 'Driftsadministrator har ingen varselvalg'); }

echo "== Den daglige kjøringen\n";
Db::q('UPDATE brukere SET varsel_sendt=NULL, varsel_logg=NULL');
Varslinger::$sendt = [];
$r = Varslinger::kjor($imorgen);
$til = array_column(Varslinger::$sendt, 0);
sjekk(count(array_intersect($til, ['v.sm@test.no', 'v.lps@test.no', 'v.bruker@test.no', 'v.leder@test.no', 'v.medlem@test.no'])) === 5, 'e-post til de fem som har noe nytt (' . implode(', ', array_filter($til, fn($e) => str_starts_with($e, 'v.'))) . ')');
sjekk(!in_array('v.leser@test.no', $til, true) && !in_array('v.annen@test.no', $til, true) && !in_array('v.av@test.no', $til, true), 'ingen e-post til den uten nye varsler, annen plass eller deaktivert bruker');
sjekk(count($til) === count(array_unique($til)), 'høyst én e-post per bruker');
$alt = implode("\n", array_map(fn($m) => $m[1] . "\n" . $m[2], Varslinger::$sendt));
$lekk = array_filter(['Hemmelig', 'Grunnkurs', 'Varselplass', 'Drift', 'Sigrid', 'Bente', 'Mats', 'R-1', 'E-1', 'A-1', 'T-1', 'doc-1'], fn($s) => str_contains($alt, $s));
sjekk(!$lekk, 'e-posten har ikke innhold, navn eller landingsplass' . ($lekk ? ' (fant: ' . implode(', ', $lekk) . ')' : ''));
$b = array_values(array_filter(Varslinger::$sendt, fn($m) => $m[0] === 'v.bruker@test.no'))[0] ?? ['', '', ''];
sjekk(str_contains($b[2], 'en frist i morgen') && str_contains($b[2], 'passert fristen') && str_contains($b[2], 'lese og bekrefte') && str_contains($b[2], 'Min profil'), 'e-posten til brukeren lister typene med tall');
sjekk((int)Db::verdi("SELECT COUNT(*) FROM logg WHERE handling='varsel.daglig'") >= 1, 'kjøringen står i loggen');

$r2 = Varslinger::kjor($imorgen); sjekk($r2['sendt'] === 0 && $r2['uten'] === 0, 'samme dag kjøres ikke to ganger');
Varslinger::$sendt = [];
$r3 = Varslinger::kjor($dag('+2 days'));
$til = array_column(Varslinger::$sendt, 0);
$nyMnd = substr($dag('+1 day'), 0, 7) !== substr($idag, 0, 7); /* ny måned: oppbevaring varsles én gang i måneden */
sjekk(!array_filter($til, fn($e) => str_starts_with($e, 'v.') && !($nyMnd && in_array($e, ['v.sm@test.no', 'v.lps@test.no'], true))), 'neste dag: det som er varslet, varsles ikke på nytt (' . implode(', ', $til) . ')');
$b = array_values(array_filter(Varslinger::$sendt, fn($m) => $m[0] === 'v.bruker@test.no'))[0] ?? null;
sjekk($b === null, 'oppgaven som hadde frist i dag og ikke er forfalt ennå, gir ingen ny e-post');
$logg = JD((string)Db::verdi('SELECT varsel_logg FROM brukere WHERE id=?', [$sm['id']]));
sjekk(er_obj($logg) && count(get_object_vars($logg)) === 5, 'Safety Manager: fem ting står som varslet (' . count(get_object_vars($logg ?? new stdClass())) . ')');

/* Når en ting ikke venter lenger, tas den ut av listen. Kommer den tilbake, varsles den igjen. */
$st = SmsLager::les($aid); $st->works[0]->status = 'Godkjent'; SmsLager::skriv($aid, $st);
Db::q('UPDATE brukere SET varsel_sendt=NULL'); Varslinger::$sendt = []; Varslinger::kjor($dag('+3 days'));
$logg = JD((string)Db::verdi('SELECT varsel_logg FROM brukere WHERE id=?', [$sm['id']]));
sjekk(!property_exists($logg, "godkjenning:$aid:arbeid:A-1"), 'godkjent arbeid er tatt ut av det som er varslet');
$st = SmsLager::les($aid); $st->works[0]->status = 'Registrert'; SmsLager::skriv($aid, $st);
Db::q('UPDATE brukere SET varsel_sendt=NULL'); Varslinger::$sendt = []; Varslinger::kjor($dag('+4 days'));
sjekk(in_array('v.sm@test.no', array_column(Varslinger::$sendt, 0), true), 'arbeid som venter igjen, varsles på nytt');

/* Feiler e-posten, lagres ikke hva som er varslet. */
Db::q('UPDATE brukere SET varsel_sendt=NULL, varsel_logg=NULL, epost=? WHERE id=?', ['ugyldig-adresse', $med['id']]);
Varslinger::kjor($dag('+5 days'));
sjekk(Db::verdi('SELECT varsel_logg FROM brukere WHERE id=?', [$med['id']]) === null, 'e-post som ikke ble sendt, prøves igjen neste dag');
Db::q('UPDATE brukere SET epost=? WHERE id=?', ['v.medlem@test.no', $med['id']]);

/* Opprydding: plassene og brukerne brukes ikke av andre tester. */
Db::q('UPDATE brukere SET varsel_sendt=NULL');
echo "\n", $feil ? "$feil feil" : 'Varsler: alle tester bestått', "\n";
exit($feil ? 1 : 0);
