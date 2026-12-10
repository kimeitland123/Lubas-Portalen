<?php
/* Landingsplassportalen, nettversjon: oppstart for public/index.php, public/api.php og cli/.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);
define('LPP_APP', __DIR__);
date_default_timezone_set('UTC');
ini_set('display_errors', '0');
mb_internal_encoding('UTF-8');
setlocale(LC_COLLATE, 'nb_NO.UTF-8', 'nb_NO.utf8', 'no_NO.UTF-8', 'C.UTF-8');
foreach (['kjerne', 'totp', 'innlogging', 'tilgang', 'fletting', 'data', 'sms', 'rollekombinasjoner', 'brukeradmin', 'tjenester', 'api', 'oppsett', 'migrering'] as $f) require __DIR__ . "/lib/$f.php";
$cfg = getenv('LPP_CONFIG') ?: __DIR__ . '/config.php';
if (!is_file($cfg)) { http_response_code(500); exit('Oppsettet mangler: kopier config.example.php til config.php og fyll inn.'); }
Konfig::sett(require $cfg);
