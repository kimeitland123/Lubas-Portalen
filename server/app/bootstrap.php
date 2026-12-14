<?php
/* LuBaS-portalen, nettversjon: oppstart for public/index.php, public/api.php og cli/. */
declare(strict_types=1);
define('LPP_APP', __DIR__);
date_default_timezone_set('UTC');
ini_set('display_errors', '0');
mb_internal_encoding('UTF-8');
/* 1.23.0: litt mer minne når webhotellet gir mindre enn 256 MB, for plasser med mange års data. Webhotellet kan nekte; da gjelder grensen der. */
(static function (): void {
  $g = trim((string)ini_get('memory_limit')); if ($g === '' || $g === '-1') return;
  $b = (int)$g; $e = strtoupper(substr($g, -1)); $b *= $e === 'G' ? 1073741824 : ($e === 'M' ? 1048576 : ($e === 'K' ? 1024 : 1));
  if ($b > 0 && $b < 268435456) @ini_set('memory_limit', '256M');
})();
setlocale(LC_COLLATE, 'nb_NO.UTF-8', 'nb_NO.utf8', 'no_NO.UTF-8', 'C.UTF-8');
foreach (['kjerne', 'totp', 'innlogging', 'tilgang', 'fletting', 'data', 'sms', 'dokumenter', 'signatur', 'rollekombinasjoner', 'brukeradmin', 'oppstart', 'sikkerhet', 'tjenester', 'kultur', 'varsler', 'api', 'oppsett', 'migrering', 'kundeoppsett', 'kundedrift', 'veiledning', 'opplaering', 'overstyring'] as $f) require __DIR__ . "/lib/$f.php";
$cfg = getenv('LPP_CONFIG') ?: __DIR__ . '/config.php';
if (!is_file($cfg)) { http_response_code(500); exit('Oppsettet mangler: kopier config.example.php til config.php og fyll inn.'); }
/* 1.26.0: egen database og datamappe per kunde. Kunden velges her, før databasen åpnes (lib/kunder.php). */
(static function (string $cfg): void {
  $cli = PHP_SAPI === 'cli';
  try {
    if ($cli) { global $argv; $a = is_array($argv ?? null) ? $argv : []; $c = Kundeoppsett::velg(require $cfg, $cfg, true, $a); $argv = $a; $_SERVER['argv'] = $a; $GLOBALS['argc'] = count($a); }
    else { $ingen = []; $c = Kundeoppsett::velg(require $cfg, $cfg, false, $ingen); }
    Konfig::sett($c);
  } catch (Feil $e) {
    http_response_code($e->http); header('Content-Type: text/plain; charset=utf-8'); header('X-Robots-Tag: noindex, nofollow'); exit($e->getMessage());
  } catch (RuntimeException $e) {
    if ($cli) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }
    error_log('LuBaS kunder: ' . $e->getMessage());
    http_response_code(500); header('Content-Type: text/plain; charset=utf-8'); exit('Oppsettet for kunder har en feil. Se loggen på serveren.');
  }
})($cfg);
