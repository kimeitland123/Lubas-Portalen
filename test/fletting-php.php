<?php
/* Hjelper for test/fletting.js: leser [[remote, patch], …] som JSON og skriver resultatene fra PHP-flettingen. */
declare(strict_types=1);
require __DIR__ . '/../server/app/lib/kjerne.php'; require __DIR__ . '/../server/app/lib/fletting.php';
$inn = json_decode(stream_get_contents(STDIN), false); $ut = [];
/* 1.23.0: flettingen med delte lister (som SMS bruker) skal gi nøyaktig det samme, og ikke endre det lagrede registeret. */
foreach ($inn as [$remote, $patch]) {
  try {
    $r = Fletting::bruk($remote, $patch);
    $for = J($remote); $r2 = Fletting::bruk($remote, kopi($patch), true);
    if (J($r2) !== J($r)) $r = ['feil' => 'Fletting med delte lister ga et annet resultat.'];
    elseif (J($remote) !== $for) $r = ['feil' => 'Fletting med delte lister endret det lagrede registeret.'];
    $ut[] = $r;
  } catch (Throwable $e) { $ut[] = ['feil' => $e->getMessage()]; }
}
echo J($ut);
