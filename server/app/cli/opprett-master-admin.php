<?php
/* Legger inn en Driftsadministrator fra skallet: php cli/opprett-master-admin.php epost@eksempel.no "Fullt navn"
   Skriver ut et midlertidig passord. Det byttes ved første innlogging, og tofaktor settes opp samtidig.
   Ellers lages første Driftsadministrator med public/oppsett.php, som sperrer seg selv etterpå. Ingen egenregistrering. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
require dirname(__DIR__) . '/bootstrap.php';
[$_, $epost, $navn] = array_pad($argv, 3, '');
try { $pw = Oppsett::masterAdmin($epost, $navn, 'skall'); }
catch (Feil $e) { fwrite(STDERR, $e->getMessage() . "\nBruk: php cli/opprett-master-admin.php epost \"Fullt navn\"\n"); exit(1); }
echo "Driftsadministrator er opprettet: " . mb_strtolower(trim($epost)) . "\nMidlertidig passord (vises bare nå): $pw\n";
