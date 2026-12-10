<?php
/* Landingsplassportalen: første oppsett i nettleseren, for webhotell uten skall.
   Virker bare når config.php har en oppsettnøkkel (minst 20 tegn), databasen ikke har brukere, og oppsettet ikke er gjort før.
   Lager tabellene og første Master Admin, viser det midlertidige passordet én gang, og sperrer seg selv. Slett filen etterpå.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);
require (getenv('LPP_APP_DIR') ?: __DIR__ . '/../../lpp-app') . '/bootstrap.php';
header('Content-Type: text/html; charset=utf-8'); header('Cache-Control: no-store'); header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer'); header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
$side = function (string $innhold) { echo '<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Oppsett – Landingsplassportalen</title><style>body{font-family:system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 16px;line-height:1.5;color:#0b1626}input{display:block;width:100%;padding:8px;margin:4px 0 12px;font:inherit;box-sizing:border-box}button{padding:10px 16px;font:inherit;background:#0b1626;color:#fff;border:0;border-radius:6px;cursor:pointer}.feil{background:#fde8e8;padding:10px;border-radius:6px}.ok{background:#e6f6ee;padding:10px;border-radius:6px}code{font-size:1.2em;letter-spacing:.05em}small{color:#555}</style></head><body><h1>Oppsett av Landingsplassportalen</h1>' . $innhold . '<p><small>Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk.</small></p></body></html>'; exit; };
$nokkel = (string)Konfig::get('oppsett_nokkel', '');
if (is_file(Oppsett::laasefil()) || Oppsett::harBrukere()) $side('<p class="ok">Oppsettet er allerede gjort. Slett filen <b>oppsett.php</b> fra webhotellet, og fjern oppsettnøkkelen fra config.php.</p>');
if (strlen($nokkel) < 20) $side('<p class="feil">Oppsettet er sperret. Legg inn <b>oppsett_nokkel</b> i config.php (minst 20 tegn) for å bruke denne siden.</p>');
/* Feilsøking: viser feilkoden og en kort forklaring. Viser aldri passord, brukernavn eller servernavn fra feilmeldingen. */
$forklar = function (Throwable $e, string $trinn) use ($h): string {
  $kode = 0; $tilstand = '';
  if ($e instanceof PDOException) {
    $tilstand = (string)($e->errorInfo[0] ?? $e->getCode());
    $kode = (int)($e->errorInfo[1] ?? 0);
    if (!$kode && preg_match('/\[(\d{4})\]/', $e->getMessage(), $m)) $kode = (int)$m[1];
  }
  $hva = [
    1045 => 'Feil brukernavn eller passord til databasen. Sjekk db_user og db_pass i config.php. Har du nettopp byttet passord i kontrollpanelet, vent 10–20 minutter og prøv igjen. Domeneshop bruker så lang tid på å ta i bruk nytt passord. Står det tegnene \' eller \\ i passordet, må passordet byttes til et uten disse tegnene, eller skrives med \\ foran.',
    1044 => 'Brukeren har ikke tilgang til databasen. Sjekk at dbname i db_dsn er riktig, og at brukeren hører til databasen i kontrollpanelet.',
    1049 => 'Databasen finnes ikke. Sjekk dbname i db_dsn.',
    2002 => 'Fant ikke databaseserveren. Sjekk host i db_dsn. Den skal være nøyaktig som i kontrollpanelet under Webhotell → Databaser.',
    2005 => 'Ukjent databaseserver. Sjekk stavingen av host i db_dsn.',
    2006 => 'Databaseserveren brøt forbindelsen. Prøv igjen om litt.',
    1040 => 'Databaseserveren har for mange tilkoblinger akkurat nå. Prøv igjen om litt.',
    1142 => 'Databasebrukeren mangler rettighet til å lage tabeller.',
    1071 => 'Databasen godtar ikke lengden på en nøkkel. Send feilkoden til den som lager portalen.',
  ];
  $sted = ['kobling' => 'Kobling til databasen', 'tabeller' => 'Oppretting av tabeller og datamappe', 'admin' => 'Oppretting av Master Admin'][$trinn] ?? $trinn;
  if ($e instanceof PDOException) {
    $tekst = $hva[$kode] ?? ($trinn === 'kobling' ? 'Kunne ikke koble til databasen. Sjekk db_dsn, db_user og db_pass i config.php.' : 'Databasen godtok ikke en kommando. Send feilkoden til den som lager portalen.');
    $kodeTekst = 'Feilkode ' . ($kode ?: '–') . ($tilstand !== '' ? ' (SQLSTATE ' . $tilstand . ')' : '');
  } else {
    $tekst = $e instanceof ValueError || $e instanceof TypeError ? 'config.php har feil format. Sjekk at db_dsn, db_user og db_pass står i enkle anførselstegn.' : 'Feil utenfor databasen, for eksempel at datamappen ikke kan lages. Sjekk at mappen lpp-app ligger ved siden av www, og at PHP kan skrive i den.';
    $kodeTekst = 'Feiltype ' . get_class($e);
  }
  return '<p class="feil"><b>Oppsettet stoppet.</b><br>Trinn: ' . $h($sted) . '<br>' . $h($kodeTekst) . '<br>' . $h($tekst) . '</p>';
};
$melding = '';
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
  try {
    if (!hash_equals($nokkel, (string)($_POST['nokkel'] ?? ''))) { sleep(2); throw new Feil('invalid', 'Feil oppsettnøkkel.'); }
    $trinn = 'kobling';
    Db::pdo();
    $trinn = 'tabeller';
    $linjer = Oppsett::tabeller();
    $trinn = 'admin';
    if (Oppsett::harBrukere()) throw new Feil('exists', 'Det finnes allerede brukere.');
    $pw = Oppsett::masterAdmin((string)($_POST['epost'] ?? ''), (string)($_POST['navn'] ?? ''), 'oppsett.php');
    file_put_contents(Oppsett::laasefil(), naa() . "\n");
    $side('<p class="ok">' . implode('<br>', array_map($h, $linjer)) . '</p><p>Master Admin er opprettet: <b>' . $h(mb_strtolower(trim((string)$_POST['epost']))) . '</b></p><p>Midlertidig passord (vises bare nå):<br><code>' . $h($pw) . '</code></p><p>Skriv det ned eller kopier det nå. Gå så til portalen og logg inn. Du setter opp tofaktor og lager ditt eget passord første gang.</p><p><b>Slett oppsett.php fra webhotellet nå</b>, og fjern oppsettnøkkelen fra config.php. Siden er uansett sperret fra nå av.</p>');
  } catch (Feil $e) { $melding = '<p class="feil">' . $h($e->getMessage()) . '</p>'; }
  catch (Throwable $e) { error_log('LPP oppsett: ' . $e->getMessage()); $melding = $forklar($e, $trinn ?? 'kobling'); }
}
$side($melding . '<p>Siden lager tabellene i databasen og første Master Admin. Den kan brukes én gang.</p><form method="post" autocomplete="off">
<label>Oppsettnøkkel (fra config.php)<input name="nokkel" type="password" required></label>
<label>Din e-post (blir innloggingen din)<input name="epost" type="email" required></label>
<label>Navnet ditt<input name="navn" required></label>
<button type="submit">Opprett tabeller og Master Admin</button></form>');
