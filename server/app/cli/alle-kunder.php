<?php
/* Kjører et skript i cli/ for hver kunde etter tur (1.25.0). Bruk: php cli/alle-kunder.php <skript> [argumenter]
   For eksempel: php cli/alle-kunder.php migrer.php   eller   php cli/alle-kunder.php sikkerhetskopi.php
   Hver kunde kjøres i sin egen PHP-prosess, så ingen database eller mappe kan blandes. Feiler én kunde, fortsetter de andre.
   Til slutt vises resultatet per kunde, og koden er 1 hvis minst én feilet. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
$skript = (string)($argv[1] ?? '');
$tillatt = ['migrer.php', 'sikkerhetskopi.php', 'installer.php', 'fristvarsel.php'];
if (!in_array($skript, $tillatt, true)) { fwrite(STDERR, 'Velg skript: ' . implode(', ', $tillatt) . "\n"); exit(1); }
putenv('LPP_FELLES=1');
require dirname(__DIR__) . '/bootstrap.php';
$cfg = getenv('LPP_CONFIG') ?: dirname(__DIR__) . '/config.php';
$koder = Kundeoppsett::koder($cfg, require $cfg);
if (!$koder) { fwrite(STDERR, "Det finnes ingen kunder i mappen kunder/.\n"); exit(1); }
$feil = 0;
foreach ($koder as $kode) {
  echo "== $kode\n";
  $kmd = array_merge([PHP_BINARY, __DIR__ . '/' . $skript, '--kunde=' . $kode], array_slice($argv, 2));
  $env = getenv(); unset($env['LPP_FELLES']);
  $p = proc_open($kmd, [0 => ['pipe', 'r'], 1 => STDOUT, 2 => STDERR], $pipes, null, $env);
  if (!is_resource($p)) { echo "   FEIL: kunne ikke starte\n"; $feil++; continue; }
  fclose($pipes[0]);
  $rc = proc_close($p);
  echo $rc === 0 ? "   OK\n" : "   FEIL (kode $rc)\n";
  if ($rc !== 0) $feil++;
}
echo "\nKunder: " . count($koder) . ". Feilet: $feil.\n";
exit($feil ? 1 : 0);
