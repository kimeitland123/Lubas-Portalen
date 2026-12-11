<?php
/* Dekrypterer en kryptert LuBaS-kopi (.lubas). Kjør på din egen PC:
   php dekrypter-kopi.php LUBAS-20261211-021500.tar.lubas lubas-kopinokkel.txt
   Resultatet er en .tar.gz (fra 1.18.0) eller .tar med databasekopien (JSON), fillageret og nøklene. Bruk så cli/gjenopprett.php på serveren. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
[$_, $fil, $nf] = $argv + [null, null, null];
if (!$fil || !$nf) { fwrite(STDERR, "Bruk: php dekrypter-kopi.php <kopi.lubas> <nøkkelfil>\n"); exit(1); }
require __DIR__ . '/../lib/sikkerhet.php';
$par = Fjernkopi::lesNokkelfil((string)@file_get_contents($nf));
if ($par === null) { fwrite(STDERR, "Nøkkelfilen er ugyldig.\n"); exit(1); }
$ut = preg_replace('/\.lubas$/', '', $fil); if ($ut === $fil) $ut .= '.tar';
try { Fjernkopi::dekrypter($fil, $par, $ut); } catch (Throwable $e) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }
echo "Dekryptert til $ut\n";
