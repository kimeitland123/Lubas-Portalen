<?php
/* Oppretter tabellene i databasen (trygt å kjøre flere ganger). Bruk: php cli/installer.php
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
require dirname(__DIR__) . '/bootstrap.php';
foreach (Oppsett::tabeller() as $l) echo $l, "\n";
