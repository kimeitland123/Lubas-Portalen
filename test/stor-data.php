<?php
/* Mye data (1.23.0): en landingsplass med omtrent ti års data. Lagring av én sak, kontrollen av loggen og sikkerhetskopiene
   skal gå innenfor en lav minnegrense, og en kopi skal kunne legges tilbake helt likt. En avkortet kopi skal stoppes før noe endres.
   Bruk: php test/stor-data.php (kjøres av test/kjor-tester.sh). Delene som måles, kjøres i egne prosesser med fast minnegrense. */
declare(strict_types=1);
require __DIR__ . '/../server/app/bootstrap.php';
const AID = 'lp-stor';
$steg = $argv[1] ?? '';

/* Delene som kjøres i egen prosess. Oppstarten hever en lav grense, så den settes tilbake her. */
if ($steg !== '') {
  ini_set('memory_limit', $argv[2] ?? '128M'); $t = microtime(true);
  if ($steg === 'endre') {
    $sm = Brukere::hentEpost('stor.sm@test.no'); $sm = Brukere::hent($sm['id']);
    $svar = Sms::endre($sm, AID, JD((string)file_get_contents($argv[3])), false);
    $ut = ['versjon' => $svar['versjon'], 'tittel' => $svar['data']->reports[count($svar['data']->reports) - 1]->title, 'saker' => count($svar['data']->reports)];
  } elseif ($steg === 'kjede') $ut = Logg::sjekkKjede();
  elseif ($steg === 'fullkopi') $ut = ['navn' => Migrering::fullKopi('stor-data')];
  elseif ($steg === 'dagkopi') $ut = ['navn' => Tjenester::taKopi(null, 'stor-data')];
  else exit(2);
  echo J($ut + ['sek' => round(microtime(true) - $t, 2), 'mb' => (int)round(memory_get_peak_usage(true) / 1048576)]);
  exit(0);
}

$feil = 0;
function sjekk(bool $ok, string $hva): void { global $feil; echo $ok ? '  OK  ' : '  FEIL ', $hva, "\n"; if (!$ok) $feil++; }
function barn(string $steg, string $grense, string ...$mer): ?object {
  $kmd = array_merge([PHP_BINARY, '-d', 'memory_limit=' . $grense, __FILE__, $steg, $grense], $mer);
  $p = proc_open($kmd, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $r); if (!$p) return null;
  $ut = stream_get_contents($r[1]); $err = stream_get_contents($r[2]); proc_close($p);
  $j = json_decode((string)$ut); if (!is_object($j)) echo '        ', trim(substr((string)$ut . $err, 0, 400)), "\n";
  return is_object($j) ? $j : null;
}

/* Plassen og en Safety Manager. */
$adm = Brukere::hentEpost('systemeier@test.no'); $adm = Brukere::hent($adm['id']);
if (!Landingsplasser::finnes(AID)) Db::q('INSERT INTO landingsplasser (id, doc, updated_at) VALUES (?,?,?)', [AID, J((object)['id' => AID, 'name' => 'Stor', 'regelverk' => ['mil']]), naa()]);
if (!Brukere::hentEpost('stor.sm@test.no')) Brukeradmin::opprett($adm, (object)['email' => 'stor.sm@test.no', 'name' => 'Stine Stor', 'role' => 'mgmt', 'airportIds' => [AID], 'funcs' => ['smgr'], 'henvisning' => 'Flyplassmanual 1.3']);

/* Omtrent ti år: 3000 saker, 300 risikovurderinger, 500 møter, 40 kontroller (10 daglige med 3650 utførelser), 10 000 innførsler i journalen. */
$reg = new stdClass(); $reg->version = 4; $reg->seq = new stdClass();
$reg->depts = [(object)['id' => 'd-1', 'name' => 'Drift', 'leader' => '', 'duties' => []]];
$reg->reports = [];
for ($i = 1; $i <= 3000; $i++) $reg->reports[] = (object)['id' => sprintf('RAP-%d-%04d', 2016 + intdiv($i, 300), $i), 'type' => 'Hendelse', 'title' => "Sak $i om glatt bane og fugl",
  'desc' => str_repeat('Beskrivelse av hendelsen. ', 8), 'status' => $i < 2950 ? 'Lukket' : 'Tiltak', 'date' => sprintf('%d-%02d-%02d', 2016 + intdiv($i, 300), 1 + $i % 12, 1 + $i % 28),
  'reporter' => 'Ola Nordmann', 'flow' => array_map(fn($k) => (object)['at' => '2020-01-01T10:00', 'by' => 'Stine Stor (Safety Manager)', 'what' => "Steg $k"], range(1, 6)),
  'capa' => [(object)['id' => "c$i", 'action' => 'Strø banen', 'owner' => 'f:smgr', 'status' => 'Verifisert', 'due' => '2020-02-01']], 'riskIds' => []];
$reg->risks = []; for ($i = 1; $i <= 300; $i++) $reg->risks[] = (object)['id' => "RA-$i", 'title' => "Risiko $i", 'status' => 'Godkjent', 'date' => '2020-01-01',
  'hazards' => [(object)['id' => "h$i", 'text' => 'Fare', 'controls' => [(object)['text' => 'Tiltak', 'owner' => 'f:smgr']]]], 'history' => array_map(fn($k) => (object)['at' => '2020', 'by' => 'Stine', 'what' => 'Revidert'], range(1, 10))];
$reg->meetings = []; for ($i = 1; $i <= 500; $i++) $reg->meetings[] = (object)['id' => "LG-$i", 'board' => 'LG', 'date' => '2020-01-01', 'status' => 'Gjennomført', 'notes' => (object)['a' => str_repeat('Referat. ', 40)], 'decisions' => []];
$reg->checks = []; for ($i = 1; $i <= 40; $i++) { $n = $i <= 10 ? 3650 : 120; $reg->checks[] = (object)['id' => "k$i", 'title' => "Kontroll $i", 'active' => true, 'intervalDays' => $i <= 10 ? 1 : 30, 'owner' => 'f:smgr',
  'records' => array_map(fn($k) => (object)['date' => date('Y-m-d', strtotime("2016-01-01 +$k days")), 'by' => 'Ola Nordmann', 'ok' => true, 'note' => ''], range(1, $n))]; }
$reg->journal = []; for ($i = 1; $i <= 10000; $i++) $reg->journal[] = (object)['id' => "j$i", 'at' => '2020-01-01T10:00', 'by' => 'Ola', 'kind' => 'Status', 'text' => 'Bane åpen'];
$reg->log = []; for ($i = 1; $i <= 1500; $i++) $reg->log[] = (object)['ts' => '2020-01-01T10:00:00', 'user' => 'Stine Stor (Safety Manager)', 'msg' => 'Lagret', 'ref' => "RAP-$i"];
$storrelse = strlen(J($reg));
Db::tx(fn() => SmsLager::skriv(AID, $reg));
$siste = $reg->reports[2999]; $order = array_map(fn($x) => $x->id, $reg->reports); unset($reg); gc_collect_cycles();
echo '  (SMS for plassen: ', round($storrelse / 1048576, 1), " MB)\n";

/* Lagre én sak, slik nettleseren sender den. */
$ny = kopi($siste); $ny->title = 'Endret etter ti år';
$fil = tempnam(sys_get_temp_dir(), 'lpp'); file_put_contents($fil, J(['v' => 1, 'keys' => ['reports' => ['t' => 'arr', 'id' => 'id', 'up' => [$ny], 'rm' => [], 'nw' => [], 'order' => $order, 'bs' => [$siste->id => $siste]]]]));
$v0 = SmsLager::versjon(AID);
$r = barn('endre', '128M', $fil); unlink($fil);
sjekk($r !== null && $r->tittel === 'Endret etter ti år' && $r->saker === 3000 && $r->versjon === $v0 + 1, 'lagring av én sak med ti års data går innenfor 128 MB' . ($r ? " ({$r->sek} s, {$r->mb} MB)" : ''));
$d = SmsLager::les(AID);
sjekk($d !== null && count($d->journal) === 10000 && count($d->checks[0]->records) === 3650 && $d->reports[2999]->title === 'Endret etter ti år' && $d->reports[0]->title === 'Sak 1 om glatt bane og fugl', 'resten av SMS-et er urørt etter lagringen');
unset($d); gc_collect_cycles();

/* Loggen med 50 000 linjer til, med riktig kjede. */
$forrige = (string)(Db::verdi('SELECT hash FROM logg WHERE hash IS NOT NULL ORDER BY nr DESC LIMIT 1') ?? '');
$det = J(['keys' => ['reports'], 'versjon' => 1, 'tekst' => str_repeat('x', 150)]);
Db::tx(function () use (&$forrige, $det) {
  for ($i = 0; $i < 50000; $i += 500) {
    $v = []; $p = [];
    for ($j = 0; $j < 500; $j++) { $rad = [naa(), 'u-stor', 'stor.sm@test.no', 'sms.patch', 'sms', AID, $det, '127.0.0.1']; $forrige = hash('sha256', $forrige . "\x1f" . implode("\x1f", $rad)); $rad[] = $forrige; array_push($p, ...$rad); $v[] = '(?,?,?,?,?,?,?,?,?)'; }
    Db::q('INSERT INTO logg (at, bruker_id, epost, handling, samling, dok_id, detalj, ip, hash) VALUES ' . implode(',', $v), $p);
  }
});
$linjer = (int)Db::verdi('SELECT COUNT(*) FROM logg WHERE hash IS NOT NULL');
$r = barn('kjede', '64M');
sjekk($r !== null && $r->ok === true && $r->linjer === $linjer, "kontrollen av loggen går gjennom $linjer linjer innenfor 64 MB" . ($r ? " ({$r->sek} s, {$r->mb} MB)" : ''));

/* Sikkerhetskopiene skrives rad for rad. */
$r = barn('dagkopi', '64M');
$sti = $r ? Tjenester::kopimappe() . '/' . $r->navn : '';
$dk = $r ? json_decode((string)file_get_contents($sti), true) : null;
sjekk(is_array($dk) && ($dk['format'] ?? '') === 'lubas-full-kopi' && count($dk['tabeller']['sms_poster']) === (int)Db::verdi('SELECT COUNT(*) FROM sms_poster') && count($dk['tabeller']['logg']) === (int)Db::verdi('SELECT COUNT(*) FROM logg') - 1
  && substr(sprintf('%o', fileperms($sti)), -3) === '600', 'daglig kopi innenfor 64 MB, full (med loggen), og bare lesbar for eieren' . ($r ? " ({$r->sek} s, {$r->mb} MB)" : ''));
if ($r) unlink($sti); unset($dk);
sjekk(!glob(Tjenester::kopimappe() . '/*.tmp'), 'ingen halve kopier ligger igjen');

$r = barn('fullkopi', '64M');
$sti = $r ? Tjenester::kopimappe() . '/' . $r->navn : '';
$fk = $r ? json_decode((string)file_get_contents($sti), true) : null;
$lik = is_array($fk) && ($fk['format'] ?? '') === 'lubas-full-kopi';
if ($lik) foreach ($fk['tabeller'] as $tab => $rader) if (J($rader) !== J(Db::rader("SELECT * FROM `$tab`"))) { $lik = false; echo "        ulik: $tab\n"; }
sjekk($lik, 'full kopi innenfor 64 MB er lik databasen, tabell for tabell' . ($r ? " ({$r->sek} s, {$r->mb} MB)" : ''));

if (!$lik) exit(1);

/* En avkortet kopi stoppes før noe tømmes. */
$kort = "$sti.kort"; file_put_contents($kort, substr((string)file_get_contents($sti), 0, (int)(filesize($sti) * 0.7)));
$poster = (int)Db::verdi('SELECT COUNT(*) FROM sms_poster'); $stoppet = false;
try { Migrering::gjenopprett($kort); } catch (Throwable $e) { $stoppet = true; }
unlink($kort);
sjekk($stoppet && (int)Db::verdi('SELECT COUNT(*) FROM sms_poster') === $poster, 'en avkortet kopi stoppes før noen tabell tømmes');

/* Kopien legges tilbake helt likt. */
$ut = Migrering::gjenopprett($sti);
$lik = true; foreach ($fk['tabeller'] as $tab => $rader) if (J($rader) !== J(Db::rader("SELECT * FROM `$tab`"))) { $lik = false; echo "        ulik etter: $tab\n"; }
sjekk($lik && count($ut) === count($fk['tabeller']), 'kopien legges tilbake helt likt (' . count($ut) . ' tabeller)');
/* En kopi i det gamle formatet (alt på én linje) leses fortsatt. */
$gml = "$sti.gml"; file_put_contents($gml, json_encode($fk, JSON_UNESCAPED_UNICODE)); $ut = Migrering::gjenopprett($gml); unlink($gml); unlink($sti);
sjekk(count($ut) === count($fk['tabeller']) && (int)Db::verdi('SELECT COUNT(*) FROM sms_poster') === $poster, 'en kopi fra før 1.23.0 legges også tilbake');

/* Oppbevaringstid for kopier (Liam 12.12.2026): andre kopier enn de daglige slettes etter 90 dager, men de tre nyeste beholdes alltid. */
$td = sys_get_temp_dir() . '/lpp-rydd-' . bin2hex(random_bytes(3)); mkdir($td);
$gml = time() - 100 * 86400;
foreach ([1, 2, 3, 4, 5] as $i) { $f = "$td/LPP-2026-01-0$i-1200-manuell.json"; touch($f, $gml + $i * 60); touch("$td/filer-2026-01-0$i-1200-manuell.tar.gz", $gml); }
touch("$td/LPP-2026-12-01-1200-for-oppdatering.json"); touch("$td/LPP-2026-01-01-1200-daglig.json", $gml);
$borte = Tjenester::ryddKopier($td); sort($borte);
$igjen = array_map('basename', glob("$td/*") ?: []);
sjekk($borte === ['LPP-2026-01-01-1200-manuell.json', 'LPP-2026-01-02-1200-manuell.json', 'LPP-2026-01-03-1200-manuell.json'] && !in_array('filer-2026-01-01-1200-manuell.tar.gz', $igjen, true)
  && in_array('LPP-2026-01-05-1200-manuell.json', $igjen, true) && in_array('LPP-2026-01-01-1200-daglig.json', $igjen, true), 'kopier eldre enn 90 dager slettes, de tre nyeste beholdes');
array_map('unlink', glob("$td/*") ?: []); rmdir($td);

/* Øvingsmiljø: ingen e-post og ingen kopi ut, selv med kopinøkkel. */
$c = Konfig::alle(); Konfig::sett($c + ['ovelse' => true, 'backup_public_key' => base64_encode(str_repeat('a', 32))]);
sjekk(!getenv('LPP_EPOST_AV') && Epost::send('mottaker@test.no', 'Test', 'Tekst') === false && !Fjernkopi::paa(), 'øvingsmiljøet sender ingen e-post og ingen kopi ut');
Konfig::sett($c);

exit($feil ? 1 : 0);
