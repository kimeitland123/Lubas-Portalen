<?php
/* Nattlig sikkerhetskopi, kjøres av cron. Lager en JSON-kopi av databasen og en tar.gz av fillageret i data/sikkerhetskopi,
   og beholder de 30 siste av hver. Bruk (crontab): 15 2 * * * php /sti/til/lpp-app/cli/sikkerhetskopi.php
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
require dirname(__DIR__) . '/bootstrap.php';
$navn = Tjenester::taKopi(null, 'natt');
$dir = Tjenester::kopimappe(); $stamp = substr($navn, 4, 15);
$filer = Konfig::get('data_dir') . '/filer';
if (is_dir($filer) && class_exists('PharData') && (glob("$filer/*/*") ?: [])) {
  $tar = "$dir/filer-$stamp.tar"; @unlink($tar); @unlink("$tar.gz");
  $p = new PharData($tar); $p->buildFromDirectory($filer); $p->compress(Phar::GZ); unset($p); @unlink($tar);
}
foreach (['LPP-*-natt.json', 'filer-*.tar.gz'] as $m) { $l = glob("$dir/$m") ?: []; sort($l); foreach (array_slice($l, 0, max(0, count($l) - 30)) as $gml) unlink($gml); }
echo "Sikkerhetskopi: $navn\n";
