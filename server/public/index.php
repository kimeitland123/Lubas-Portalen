<?php
/* Landingsplassportalen: siden. Selve portalen (HTML og skript) ligger i lpp-app/portal.html, utenfor den offentlige mappen.
   Siden inneholder ingen data. Data hentes fra api.php etter innlogging med passord og tofaktor.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);
$app = getenv('LPP_APP_DIR') ?: __DIR__ . '/../../lpp-app';
$html = @file_get_contents($app . '/portal.html');
$csp = trim((string)@file_get_contents($app . '/portal.csp'));
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');
header('Cross-Origin-Opener-Policy: same-origin');
if ($html === false || $csp === '') { http_response_code(503); header('Content-Type: text/plain; charset=utf-8'); exit('Portalen er ikke installert ennå.'); }
header('Content-Type: text/html; charset=utf-8');
header('Content-Security-Policy: ' . $csp);
echo $html;
