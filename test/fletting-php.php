<?php
/* Hjelper for test/fletting.js: leser [[remote, patch], …] som JSON og skriver resultatene fra PHP-flettingen. */
declare(strict_types=1);
require __DIR__ . '/../server/app/lib/kjerne.php'; require __DIR__ . '/../server/app/lib/fletting.php';
$inn = json_decode(stream_get_contents(STDIN), false); $ut = [];
foreach ($inn as [$remote, $patch]) { try { $ut[] = Fletting::bruk($remote, $patch); } catch (Throwable $e) { $ut[] = ['feil' => $e->getMessage()]; } }
echo J($ut);
