<?php
/* LuBaS-portalen: legg tilbake en sikkerhetskopi, for webhotell uten skall (1.23.0). Samme som cli/gjenopprett.php.
   Ligger ikke i opplastingspakken. Lastes opp til www/intern bare når den trengs, og slettes etterpå (se dokumentasjon/DRIFT.md).
   Virker bare når config.php har en oppsettnøkkel (minst 20 tegn). Hver nøkkel kan brukes én gang.
   Velger en full kopi i lpp-app/data/sikkerhetskopi. Tar en ny kopi av databasen først. Kopien kontrolleres helt før noe endres.
   Mens den legges tilbake, svarer portalen «oppdateres», så ingen skriver samtidig. */
declare(strict_types=1);
require (getenv('LPP_APP_DIR') ?: __DIR__ . '/../../lpp-app') . '/bootstrap.php';
header('Content-Type: text/html; charset=utf-8'); header('Cache-Control: no-store'); header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer'); header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
$side = function (string $innhold) { echo '<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Legg tilbake sikkerhetskopi – LuBaS-portalen</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;line-height:1.5;color:#0b1626}input,select{display:block;width:100%;padding:8px;margin:4px 0 12px;font:inherit;box-sizing:border-box}button{padding:10px 16px;font:inherit;background:#0b1626;color:#fff;border:0;border-radius:6px;cursor:pointer}.feil{background:#fde8e8;padding:10px;border-radius:6px}.ok{background:#e6f6ee;padding:10px;border-radius:6px}.obs{background:#fff4e0;padding:10px;border-radius:6px}li{margin:2px 0}</style></head><body><h1>Legg tilbake sikkerhetskopi</h1>' . $innhold . '</body></html>'; exit; };
$nokkel = (string)Konfig::get('oppsett_nokkel', '');
if (strlen($nokkel) < 20) $side('<p class="feil">Siden er sperret. Legg inn <b>oppsett_nokkel</b> i config.php (minst 20 tegn) for å bruke den.</p>');
$laas = Konfig::get('data_dir') . '/gjenopprett-brukt.txt';
$brukt = is_file($laas) ? array_filter(array_map('trim', file($laas) ?: [])) : [];
if (in_array(hash('sha256', $nokkel), $brukt, true)) $side('<p class="ok">Denne nøkkelen er allerede brukt. Slett <b>gjenopprett.php</b> fra webhotellet, og tøm oppsettnøkkelen i config.php.</p>');

/* Fulle kopier i sikkerhetskopi-mappen, nyeste først. Bare filnavn herfra kan velges. */
$dir = Tjenester::kopimappe();
$kopier = [];
foreach (glob("$dir/LPP-*.json") ?: [] as $f) {
  $navn = basename($f); if (!preg_match('/^LPP-[A-Za-z0-9._-]+\.json$/', $navn)) continue;
  $fh = @fopen($f, 'r'); $start = $fh ? (string)fread($fh, 400) : ''; if ($fh) fclose($fh);
  if (!str_contains($start, '"format":"lubas-full-kopi"')) continue;
  $kopier[$navn] = ['tid' => (int)filemtime($f), 'mb' => round(filesize($f) / 1048576, 1)];
}
uasort($kopier, fn($a, $b) => $b['tid'] <=> $a['tid']);
if (!$kopier) $side('<p class="feil">Fant ingen full kopi i <b>lpp-app/data/sikkerhetskopi</b>. Last opp kopien dit med WinSCP, og last siden på nytt.</p>');

$melding = '';
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
  try {
    if (!hash_equals($nokkel, (string)($_POST['nokkel'] ?? ''))) { sleep(2); throw new Feil('invalid', 'Feil oppsettnøkkel. Den skal være nøyaktig som i config.php.'); }
    $valgt = (string)($_POST['kopi'] ?? '');
    if (!isset($kopier[$valgt])) throw new Feil('invalid', 'Velg en kopi fra listen.');
    if (trim((string)($_POST['bekreft'] ?? '')) !== 'GJENOPPRETT') throw new Feil('invalid', 'Skriv GJENOPPRETT med store bokstaver for å bekrefte.');
    @set_time_limit(300); ignore_user_abort(true);
    /* Nøkkelen merkes som brukt før noe endres, så siden ikke kan kjøres to ganger med samme nøkkel. */
    file_put_contents($laas, hash('sha256', $nokkel) . "\n", FILE_APPEND | LOCK_EX); @chmod($laas, 0600);
    $finnes = Oppsett::harBrukere();
    if (!$finnes) Oppsett::tabeller(); /* ny database: tabellene lages først */
    file_put_contents(Migrering::flagg(), naa() . "\n");
    try { $ny = $finnes ? Migrering::fullKopi('for-gjenoppretting') : null; $linjer = Migrering::gjenopprett("$dir/$valgt"); }
    finally { @unlink(Migrering::flagg()); }
    Logg::skriv('backup.gjenopprett', null, $valgt, ['ny_kopi_forst' => $ny, 'via' => 'gjenopprett.php'], ['id' => null, 'epost' => 'gjenopprett.php']);
    $side('<p class="ok"><b>Kopien er lagt tilbake:</b> ' . $h($valgt) . '</p>'
      . ($ny ? '<p>Databasen slik den var rett før, ligger i kopien <b>' . $h($ny) . '</b>. Den kan legges tilbake på samme måte med en ny nøkkel.</p>' : '')
      . '<ul>' . implode('', array_map(fn($l) => '<li>' . $h($l) . '</li>', $linjer)) . '</ul>'
      . '<p class="obs"><b>Gjør nå:</b> Slett <b>gjenopprett.php</b> fra www/intern, og tøm oppsettnøkkelen i config.php. Logg så inn i portalen og kontroller etter sjekklisten i DRIFT.md.</p>');
  } catch (Feil $e) { $melding = '<p class="feil">' . $h($e->getMessage()) . '</p>'; }
  catch (Throwable $e) {
    error_log('LPP gjenopprett: ' . $e->getMessage());
    $melding = '<p class="feil"><b>Gjenopprettingen stoppet.</b> ' . $h(mb_substr($e->getMessage(), 0, 300)) . '</p><p>Kopien kontrolleres før noe endres. Stoppet den i kontrollen, er ingenting endret. Lag en ny nøkkel i config.php og prøv en annen kopi.</p>';
  }
}
$valg = ''; foreach ($kopier as $navn => $k) $valg .= '<option value="' . $h($navn) . '">' . $h($navn) . ' (' . $h(str_replace('.', ',', (string)$k['mb'])) . ' MB)</option>';
$side($melding . '<p class="obs">Alt som er registrert etter at kopien ble tatt, blir borte fra portalen. Databasen slik den er nå, lagres først som en ny kopi. Journalen og loggen beholder alle linjer.</p>
<form method="post" autocomplete="off">
<label>Oppsettnøkkel (fra config.php)<input name="nokkel" type="password" required></label>
<label>Kopi som skal legges tilbake (nyeste øverst)<select name="kopi" required>' . $valg . '</select></label>
<label>Skriv GJENOPPRETT for å bekrefte<input name="bekreft" required></label>
<button type="submit">Legg tilbake kopien</button></form>');
