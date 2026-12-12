<?php
/* Daglige varsler på e-post (K15, utvidet i 1.26.0). Kjøres av cron én gang om dagen, for eksempel kl. 16:
   0 16 * * * php /sti/til/lpp-app/cli/fristvarsel.php
   Hver bruker får høyst én e-post: frister i morgen, frister som er passert, kompetanse, godkjenning, dokumenter å lese,
   og for ledelsen konsesjon og oppbevaringstid. E-posten har ikke innhold fra sakene. Brukeren velger typene under Min profil. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
require dirname(__DIR__) . '/bootstrap.php';
$r = Fristvarsel::kjor($argv[1] ?? null);
echo "Fristvarsel for {$r['dag']}: {$r['sendt']} sendt, {$r['uten']} uten nye varsler, {$r['feilet']} feilet.\n";
