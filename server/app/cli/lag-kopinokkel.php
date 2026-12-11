<?php
/* Lager et nøkkelpar for kryptert sikkerhetskopi. Kjør på din egen PC, ikke på webhotellet: php lag-kopinokkel.php
   Den offentlige nøkkelen settes inn som backup_public_key i config.php. Nøkkelparet lagres i en fil som bare du skal ha.
   Uten den filen kan kopiene ikke leses. Ta vare på den på to steder, for eksempel minnepinne og passordhvelv. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
if (!function_exists('sodium_crypto_box_keypair')) { fwrite(STDERR, "PHP mangler libsodium.\n"); exit(1); }
$fil = $argv[1] ?? 'lubas-kopinokkel.txt';
if (file_exists($fil)) { fwrite(STDERR, "$fil finnes allerede. Velg et annet navn.\n"); exit(1); }
$par = sodium_crypto_box_keypair();
file_put_contents($fil, base64_encode($par) . "\n"); @chmod($fil, 0600);
echo "Nøkkelparet er lagret i $fil. Ta vare på filen. Ikke legg den på webhotellet.\n\n";
echo "Sett denne linjen inn i config.php:\n  'backup_public_key' => '" . base64_encode(sodium_crypto_box_publickey($par)) . "',\n";
