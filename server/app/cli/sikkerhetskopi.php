<?php
/* Nattlig sikkerhetskopi, kjøres av cron. Lager en JSON-kopi av databasen og en tar.gz av fillageret i data/sikkerhetskopi,
   og beholder de 30 siste av hver. Bruk (crontab): 15 2 * * * php /sti/til/lpp-app/cli/sikkerhetskopi.php
   Med backup_public_key i config.php lages også den krypterte kopien utenfor webhotellet (Nattkopi, 1.18.0). Se dokumentasjon/KOPI-UTENFOR.md. */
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
if (Fjernkopi::paa()) {
  $r = Nattkopi::kjor();
  if (!$r['ok']) { fwrite(STDERR, 'Kryptert kopi feilet: ' . $r['feil'] . "\n"); exit(2); }
  echo "Kryptert kopi: {$r['status']} ({$r['fil']}). Loggens anker: linje {$r['anker']['nr']}.\n";
}
