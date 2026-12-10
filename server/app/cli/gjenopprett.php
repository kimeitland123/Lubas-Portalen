<?php
/* Vei tilbake: legger en full kopi tilbake i databasen. Bruk: php cli/gjenopprett.php data/sikkerhetskopi/LPP-...-for-oppdatering.json
   Last opp forrige kodeversjon først. Logg og journal tømmes ikke; rader som mangler, legges tilbake.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
require dirname(__DIR__) . '/bootstrap.php';
$sti = $argv[1] ?? '';
if (!is_file($sti)) { fwrite(STDERR, "Bruk: php cli/gjenopprett.php <full kopi .json>\n"); exit(1); }
echo 'Tar en ny kopi av dagens database først: ', Migrering::fullKopi('for-gjenoppretting'), "\n";
foreach (Migrering::gjenopprett($sti) as $l) echo $l, "\n";
echo "Ferdig.\n";
