<?php
/* Dekrypterer en kryptert LuBaS-kopi (.lubas). Kjør på din egen PC:
   php dekrypter-kopi.php LUBAS-20261211-021500.tar.lubas lubas-kopinokkel.txt
   Resultatet er en .tar med databasekopien (JSON), fillageret og nøklene. Bruk så cli/gjenopprett.php på serveren. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
[$_, $fil, $nf] = $argv + [null, null, null];
if (!$fil || !$nf) { fwrite(STDERR, "Bruk: php dekrypter-kopi.php <kopi.lubas> <nøkkelfil>\n"); exit(1); }
$par = base64_decode(trim((string)@file_get_contents($nf)), true);
if ($par === false || strlen($par) !== SODIUM_CRYPTO_BOX_KEYPAIRBYTES) { fwrite(STDERR, "Nøkkelfilen er ugyldig.\n"); exit(1); }
require __DIR__ . '/../lib/sikkerhet.php';
$ut = preg_replace('/\.lubas$/', '', $fil); if ($ut === $fil) $ut .= '.tar';
try { Fjernkopi::dekrypter($fil, $par, $ut); } catch (Throwable $e) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }
echo "Dekryptert til $ut\n";
