<?php
/* LuBaS APP (1.11.0): mobilappen. Selve appen (HTML og skript) ligger i lpp-app/app.html, utenfor den offentlige mappen.
   Siden inneholder ingen data. Data hentes fra ../api.php etter innlogging med passord og tofaktor, som i portalen. */
declare(strict_types=1);
$app = getenv('LPP_APP_DIR') ?: __DIR__ . '/../../../lpp-app';
if (is_file($app . '/vert.php')) (require $app . '/vert.php')($app); /* 1.25.0: bare kjente adresser */
$html = @file_get_contents($app . '/app.html');
$csp = trim((string)@file_get_contents($app . '/app.csp'));
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-cache');
header('Permissions-Policy: camera=(), microphone=(), geolocation=(self), payment=()');
header('Cross-Origin-Opener-Policy: same-origin');
if ($html === false || $csp === '') { http_response_code(503); header('Content-Type: text/plain; charset=utf-8'); exit('Appen er ikke installert ennå.'); }
header('Content-Type: text/html; charset=utf-8');
header('Content-Security-Policy: ' . $csp);
$etag = '"' . substr(hash('sha256', $html . $csp), 0, 32) . '"';
header('ETag: ' . $etag); header('Vary: Accept-Encoding');
if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) { http_response_code(304); exit; }
if (extension_loaded('zlib') && !ini_get('zlib.output_compression')) ob_start('ob_gzhandler');
echo $html;
