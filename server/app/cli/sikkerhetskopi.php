<?php
/* Nattlig sikkerhetskopi, kjøres av cron. Lager en JSON-kopi av databasen og en tar.gz av fillageret i data/sikkerhetskopi,
   og beholder de 30 siste av hver. Bruk (crontab): 15 2 * * * php /sti/til/lpp-app/cli/sikkerhetskopi.php */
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
/* Kryptert kopi utenfor webhotellet (K13): databasekopien, fillageret og nøklene pakkes, krypteres og lastes opp.
   Den krypterte filen slettes fra serveren etter opplasting. Uten backup_public_key i config.php hoppes dette over. */
if (Fjernkopi::paa()) {
  try {
    $pakke = "$dir/LUBAS-$stamp.tar"; @unlink($pakke);
    $p = new PharData($pakke); $p->addFile("$dir/$navn", "database/$navn");
    if (is_file("$dir/filer-$stamp.tar.gz")) $p->addFile("$dir/filer-$stamp.tar.gz", "filer-$stamp.tar.gz");
    $nokler = Konfig::get('data_dir') . '/nokler';
    foreach (glob("$nokler/*") ?: [] as $n) if (is_file($n)) $p->addFile($n, 'nokler/' . basename($n));
    unset($p);
    $kryptert = Fjernkopi::krypter($pakke); @unlink($pakke);
    $status = Fjernkopi::lastOpp($kryptert);
    if ($status === 'lastet opp') @unlink($kryptert);
    else { $l = glob("$dir/LUBAS-*.tar.lubas") ?: []; sort($l); foreach (array_slice($l, 0, max(0, count($l) - 3)) as $gml) unlink($gml); }
    Logg::skriv('kopi.ekstern', 'kopi', basename($kryptert), ['status' => $status], null);
    echo "Kryptert kopi: $status\n";
  } catch (Throwable $e) {
    Logg::skriv('kopi.ekstern.feil', 'kopi', null, ['feil' => $e->getMessage()], null);
    fwrite(STDERR, 'Kryptert kopi feilet: ' . $e->getMessage() . "\n"); exit(2);
  }
}
