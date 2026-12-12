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
foreach (['kjerne', 'totp', 'innlogging', 'tilgang', 'fletting', 'data', 'sms', 'dokumenter', 'signatur', 'rollekombinasjoner', 'brukeradmin', 'oppstart', 'sikkerhet', 'tjenester', 'varsler', 'api', 'oppsett', 'migrering'] as $f) require __DIR__ . "/lib/$f.php";
$cfg = getenv('LPP_CONFIG') ?: __DIR__ . '/config.php';
if (!is_file($cfg)) { http_response_code(500); exit('Oppsettet mangler: kopier config.example.php til config.php og fyll inn.'); }
Konfig::sett(require $cfg);
