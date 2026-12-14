<?php
/* LuBaS-portalen: API-inngangen. All logikk ligger i lpp-app utenfor den offentlige mappen. */
declare(strict_types=1);
/* Stien til programmappen utenfor den offentlige mappen. Endres her hvis mappen ligger et annet sted. */
require (getenv('LPP_APP_DIR') ?: __DIR__ . '/../../lpp-app') . '/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Robots-Tag: noindex, nofollow');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");

function svar(int $kode, array $data): never { http_response_code($kode); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
try {
  if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') svar(405, ['ok' => false, 'code' => 'method', 'message' => 'Bare POST.']);
  /* Oppdatering uten tap av data: kjører nye migrasjoner (med sikkerhetskopi først), eller svarer 503 mens de går. */
  Migrering::sikre();
  Okt::start();
  $f = (string)($_GET['f'] ?? '');
  /* Komprimering (D9) bare for programteksten (klient), som er lik for alle og ikke har nøkler. Andre svar komprimeres ikke. */
  if ($f === 'klient' && extension_loaded('zlib') && !ini_get('zlib.output_compression')) { header('Vary: Accept-Encoding'); ob_start('ob_gzhandler'); }
  /* «status» gir CSRF-nøkkelen og er åpen. Alt annet krever nøkkelen i hodet X-LPP-CSRF. */
  if ($f !== '') Okt::sjekkCsrf();
  /* Opplasting av fil (skjema med feltene aid og fil). */
  if ($f === 'filePut') {
    $me = Okt::krev();
    if (!isset($_FILES['fil'])) feil('invalid', 'Ingen fil.');
    svar(200, ['ok' => true, 'r' => Tjenester::lagreFil($me, (string)($_POST['aid'] ?? ''), $_FILES['fil'])]);
  }
  $raa = file_get_contents('php://input', false, null, 0, 40 * 1024 * 1024 + 1);
  if (strlen((string)$raa) > 40 * 1024 * 1024) feil('invalid', 'Forespørselen er for stor.', 413);
  $inn = $raa === '' ? new stdClass() : json_decode((string)$raa, false, 512, JSON_THROW_ON_ERROR);
  $f = (string)felt($inn, 'f', $f); $a = felt($inn, 'a', new stdClass());
  if ($f !== 'status') Okt::sjekkCsrf();
  /* Nedlasting av fil: svaret er selve filen. */
  if ($f === 'fileGet') {
    $me = Okt::krev(); $x = Tjenester::hentFil($me, (string)felt($a, 'aid', ''), (string)felt($a, 'ref', ''));
    Logg::skriv('file.get', 'filer', (string)felt($a, 'ref', ''), null, $me);
    header('Content-Type: application/octet-stream'); header('X-LPP-Type: ' . rawurlencode($x['type'])); header('X-LPP-Name: ' . rawurlencode($x['navn']));
    header('Content-Length: ' . filesize($x['sti'])); readfile($x['sti']); exit;
  }
  /* 1.100.0: opplæringsvideo til et kapittel i veiledningen. Bare etter innlogging, og bare for kapitler i veiledningene brukeren får. */
  if ($f === 'veiledningVideo') {
    $me = Okt::krev(); $sti = Veiledning::video($me, (string)felt($a, 'id', ''));
    header('Content-Type: video/mp4'); header('Content-Length: ' . filesize($sti)); readfile($sti); exit;
  }
  svar(200, ['ok' => true, 'r' => Api::kjor($f, $a)]);
} catch (Feil $e) {
  svar($e->http, ['ok' => false, 'code' => $e->kode, 'message' => $e->getMessage()]);
} catch (JsonException $e) {
  svar(400, ['ok' => false, 'code' => 'invalid', 'message' => 'Ugyldig forespørsel.']);
} catch (Throwable $e) {
  error_log('LPP: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
  svar(500, ['ok' => false, 'code' => 'unavailable', 'message' => 'Serveren fikk en feil. Prøv igjen.']);
}
