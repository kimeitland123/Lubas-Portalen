<?php
/* E-post dagen før en frist (K15). Kjøres av cron én gang om dagen, for eksempel kl. 16:
   0 16 * * * php /sti/til/lpp-app/cli/fristvarsel.php
   E-posten har ikke innhold fra saken. Brukere som har slått det av, får ingenting. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
require dirname(__DIR__) . '/bootstrap.php';
$r = Fristvarsel::kjor($argv[1] ?? null);
echo "Fristvarsel for {$r['dag']}: {$r['sendt']} sendt.\n";
