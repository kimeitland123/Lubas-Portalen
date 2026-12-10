<?php
/* Kjører migrasjonene som mangler, med full sikkerhetskopi først. Bruk: php cli/migrer.php
   Serveren gjør det samme selv ved første API-kall etter en oppdatering. Dette er for den som har skall.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
require dirname(__DIR__) . '/bootstrap.php';
try { foreach (Migrering::kjor(true) as $l) echo $l, "\n"; echo 'Databaseversjon: ', Migrering::versjon(), "\n"; }
catch (Feil $e) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }
