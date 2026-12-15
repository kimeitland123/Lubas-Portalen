<?php
/* Drift av kunder (1.29.0): Driftsadministrator i testmiljøet ser versjon, kopier og feil for hver kunde, og kan oppdatere og ta kopi av alle.
   Siden viser bare driftsdata. Ingen saker, dokumenter, brukere eller andre kundedata hentes eller vises (Liam 12.12.2026:
   Driftsadministrator har ikke tilgang til kundens saker).
   Hver kunde behandles for seg: oppsettet byttes til kundens, databasen åpnes på nytt, og alt settes tilbake etterpå, også ved feil.
   Feiler én kunde, fortsetter de andre. */
declare(strict_types=1);

final class Kundedrift {
  /** Bare Driftsadministrator, og bare i testmiljøet (adressene i felles_verter). Kundenes egne adresser har ikke siden. */
  private static function krev(array $me): void {
    Tilgang::krevAdmin($me);
    if ((string)Konfig::get('kunde', '') !== '') nekt('Drift av kunder finnes bare i testmiljøet til EitlandGruppen.');
  }
  private static function alle(): array {
    $cfg = Kundeoppsett::cfgFil(); if ($cfg === '') return [];
    return Kundeoppsett::les(Kundeoppsett::mappe($cfg), Kundeoppsett::felles());
  }

  /** Kjører $fn med kundens oppsett og database. Setter alltid tilbake testmiljøets oppsett. */
  private static function medKunde(array $kunde, callable $fn) {
    $for = Konfig::alle();
    Konfig::sett(Kundeoppsett::oppsett(Kundeoppsett::felles(), $kunde)); Db::nullstill(); Logg::nullstill();
    try { return $fn(); }
    finally { Db::nullstill(); Logg::nullstill(); Konfig::sett($for); }
  }

  private static function sisteKopi(): ?array {
    $d = Konfig::get('data_dir') . '/sikkerhetskopi';
    $f = glob($d . '/LPP-*.json') ?: []; if (!$f) return null;
    usort($f, fn($a, $b) => filemtime($b) <=> filemtime($a));
    return ['navn' => basename($f[0]), 'tid' => gmdate('Y-m-d\TH:i:s\Z', (int)filemtime($f[0]))];
  }
  private static function feiltekst(Throwable $e): string {
    if ($e instanceof Feil) return $e->getMessage();
    error_log('LuBaS kundedrift: ' . $e->getMessage());
    return $e instanceof PDOException ? 'Kunne ikke åpne databasen. Sjekk kundens oppsettfil.' : 'Uventet feil. Se loggen på serveren.';
  }

  /** Oversikten: én linje per kunde med kode, adresser, versjon, siste kopi og om oppdatering pågår. */
  public static function status(array $me): array {
    if ($me['rolle'] !== 'admin' || (string)Konfig::get('kunde', '') !== '') return ['aktiv' => false];
    $ut = []; $nyeste = Migrering::nyeste();
    foreach (self::alle() as $kode => $k) {
      $ut[] = self::medKunde($k, function () use ($kode, $k, $nyeste) {
        $r = ['kode' => $kode, 'verter' => $k['verter'], 'versjon' => null, 'nyeste' => $nyeste, 'kopi' => null, 'vedlikehold' => is_file(Migrering::flagg()), 'feil' => null];
        try { $r['versjon'] = Migrering::versjon(); }
        catch (Throwable $e) { $r['feil'] = ($e instanceof PDOException && (int)($e->errorInfo[1] ?? 0) === 1146) ? 'Databasen er tom. Kjør installer.php for kunden.' : self::feiltekst($e); }
        $r['kopi'] = self::sisteKopi();
        return $r;
      });
    }
    return ['aktiv' => true, 'kunder' => $ut];
  }

  /** Kjører migrasjonene som mangler, for hver kunde etter tur, med full kopi først (som før hver oppdatering). */
  public static function oppdaterAlle(array $me): array {
    self::krev($me); @set_time_limit(600);
    $ut = [];
    foreach (self::alle() as $kode => $k) {
      $ut[] = self::medKunde($k, function () use ($kode) {
        try { return ['kode' => $kode, 'ok' => true, 'linjer' => Migrering::kjor(true)]; }
        catch (Throwable $e) { return ['kode' => $kode, 'ok' => false, 'linjer' => [self::feiltekst($e)]]; }
      });
    }
    Logg::skriv('drift.oppdater', null, null, array_map(fn($r) => ['kode' => $r['kode'], 'ok' => $r['ok']], $ut), $me);
    return ['resultat' => $ut] + self::status($me);
  }

  /** Tar en full sikkerhetskopi for hver kunde, i kundens egen mappe. */
  public static function kopiAlle(array $me): array {
    self::krev($me); @set_time_limit(600);
    $ut = [];
    foreach (self::alle() as $kode => $k) {
      $ut[] = self::medKunde($k, function () use ($kode) {
        try { return ['kode' => $kode, 'ok' => true, 'linjer' => ['Kopi: ' . Tjenester::taKopi(null, 'drift')]]; }
        catch (Throwable $e) { return ['kode' => $kode, 'ok' => false, 'linjer' => [self::feiltekst($e)]]; }
      });
    }
    Logg::skriv('drift.kopi', null, null, array_map(fn($r) => ['kode' => $r['kode'], 'ok' => $r['ok']], $ut), $me);
    return ['resultat' => $ut] + self::status($me);
  }
}
