<?php
/* Migrasjoner med versjon (prosjektgrunnlaget 7a): nummererte SQL-filer i migrasjoner/, kjørt én gang og i rekkefølge.
   Før første fil tas en full sikkerhetskopi av databasen og filene. Feiler kopien, kjøres ingenting.
   Mens migrasjonen går, står vedlikeholdsflagget, og API-et svarer 503 «Oppdateres, prøv igjen om litt». */
declare(strict_types=1);

final class Migrering {
  /* Filene i migrasjoner/, som versjon => sti. */
  public static function filer(): array {
    $o = [];
    foreach (glob(LPP_APP . '/migrasjoner/[0-9][0-9][0-9]-*.sql') ?: [] as $f) $o[(int)substr(basename($f), 0, 3)] = $f;
    ksort($o); return $o;
  }
  public static function nyeste(): int { $f = self::filer(); return $f ? max(array_keys($f)) : 1; }
  private static function huske(): string { return Konfig::get('data_dir') . '/skjemaversjon.txt'; }
  public static function flagg(): string { return Konfig::get('data_dir') . '/vedlikehold'; }
  public static function kjort(): array { return array_map('intval', array_column(Db::rader('SELECT versjon FROM skjemaversjon'), 'versjon')); }
  public static function versjon(): int { $k = self::kjort(); return $k ? max($k) : 0; }

  /* Kalles før hvert API-kall. Rask når alt er kjørt: leser bare en liten fil. */
  public static function sikre(): void {
    if (is_file(self::flagg())) self::vedlikehold();
    $husk = @file_get_contents(self::huske());
    if ($husk !== false && (int)$husk >= self::nyeste()) return;
    try { $kjort = self::kjort(); }
    catch (PDOException $e) { if ((int)($e->errorInfo[1] ?? 0) === 1146) return; throw $e; } /* Ikke installert ennå: oppsett.php lager tabellene. */
    $mangler = array_diff(array_keys(self::filer()), $kjort);
    if (!$mangler) { @file_put_contents(self::huske(), (string)self::nyeste()); return; }
    self::kjor(true);
  }
  private static function vedlikehold(): never {
    /* Et flagg eldre enn 15 minutter er etter en avbrutt kjøring. Det fjernes, og neste kall prøver på nytt. */
    if (time() - (int)@filemtime(self::flagg()) > 900) { @unlink(self::flagg()); }
    header('Retry-After: 10');
    feil('maintenance', 'Portalen oppdateres. Prøv igjen om litt. Det du holdt på med, sendes på nytt.', 503);
  }

  /* Kjører migrasjonene som mangler. $kopi = false bare ved første oppsett (tom database). Gir linjer med hva som ble gjort. */
  public static function kjor(bool $kopi = true): array {
    $dir = Konfig::get('data_dir'); if (!is_dir($dir)) mkdir($dir, 0700, true);
    $l = fopen("$dir/.migrering", 'c');
    if (!$l || !flock($l, LOCK_EX | LOCK_NB)) self::vedlikehold();
    $ut = [];
    try {
      $mangler = array_diff_key(self::filer(), array_flip(self::kjort()));
      if (!$mangler) { @file_put_contents(self::huske(), (string)self::nyeste()); return ['Databasen er oppdatert (versjon ' . self::versjon() . ').']; }
      file_put_contents(self::flagg(), naa() . "\n");
      $navn = null;
      if ($kopi) {
        try { $navn = self::fullKopi(); }
        catch (Throwable $e) { error_log('LPP migrering: kopi feilet: ' . $e->getMessage()); @unlink(self::flagg()); feil('unavailable', 'Oppdateringen av databasen stoppet fordi sikkerhetskopien feilet. Ingenting er endret.', 503); }
        $ut[] = "Sikkerhetskopi før oppdatering: $navn";
      }
      foreach ($mangler as $v => $fil) {
        $t0 = microtime(true);
        $sql = preg_replace('/^--.*$/m', '', (string)file_get_contents($fil));
        foreach (array_filter(array_map('trim', explode(';', $sql))) as $s) {
          /* Kjøres en fil på nytt etter et avbrudd, er det som alt finnes, i orden: kolonne (1060), indeks (1061) eller tabell (1050). */
          try { Db::pdo()->exec($s); } catch (PDOException $e) { if (!in_array((int)($e->errorInfo[1] ?? 0), [1050, 1060, 1061], true)) throw $e; }
        }
        /* Flytting av data som ikke kan uttrykkes i SQL på både MySQL og MariaDB, ligger i en PHP-fil med samme navn. */
        $php = substr($fil, 0, -4) . '.php'; if (is_file($php)) (static function (string $f) { require $f; })($php);
        $ms = (int)round((microtime(true) - $t0) * 1000);
        $kol = array_column(Db::rader('SHOW COLUMNS FROM skjemaversjon'), 'Field');
        if (in_array('navn', $kol, true)) Db::q('INSERT IGNORE INTO skjemaversjon (versjon, laget, navn, kopi, ms) VALUES (?,?,?,?,?)', [$v, naa(), basename($fil, '.sql'), $navn, $ms]);
        else Db::q('INSERT IGNORE INTO skjemaversjon (versjon, laget) VALUES (?,?)', [$v, naa()]);
        Logg::skriv('migrering', null, (string)$v, ['fil' => basename($fil), 'kopi' => $navn, 'ms' => $ms], null);
        $ut[] = 'Migrasjon ' . basename($fil) . ' er kjørt.';
      }
      @file_put_contents(self::huske(), (string)self::nyeste());
      return $ut;
    } catch (Feil $e) { throw $e; }
    catch (Throwable $e) {
      error_log('LPP migrering: ' . $e->getMessage());
      feil('unavailable', 'Oppdateringen av databasen stoppet. Sikkerhetskopien fra før oppdateringen ligger i sikkerhetskopi-mappen.', 503);
    } finally {
      @unlink(self::flagg()); flock($l, LOCK_UN); fclose($l);
    }
  }

  /* Full kopi av alle tabeller (alle kolonner) og en tar.gz av fillageret. Ligger i data/sikkerhetskopi, utenfor den offentlige mappen.
     Inneholder passord-hasher og tofaktornøkler, så den kan legge alt tilbake. Gir filnavnet. */
  public static function fullKopi(string $merke = 'for-oppdatering'): string {
    $dir = Tjenester::kopimappe(); $stamp = (new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('Y-m-d-His');
    /* Navnet er aldri i bruk fra før, så en kopi kan ikke skrive over en annen. */
    for ($i = 1, $navn = "LPP-$stamp-$merke.json"; file_exists("$dir/$navn"); $i++) $navn = "LPP-$stamp-$merke-$i.json";
    $t = [];
    foreach (Db::rader('SHOW TABLES') as $r) { $tab = (string)array_values($r)[0]; $t[$tab] = Db::rader("SELECT * FROM `$tab`"); }
    $data = json_encode(['format' => 'lubas-full-kopi', 'versjon' => 1, 'laget' => naa(), 'skjemaversjon' => self::versjon(), 'tabeller' => $t], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    $sti = "$dir/$navn";
    if (@file_put_contents($sti, $data) !== strlen($data)) throw new RuntimeException('Kunne ikke skrive kopien.');
    chmod($sti, 0600);
    $filer = Konfig::get('data_dir') . '/filer';
    if (is_dir($filer) && (glob("$filer/*/*") ?: [])) {
      if (!class_exists('PharData')) throw new RuntimeException('PharData mangler, så filene kan ikke kopieres.');
      $tar = "$dir/filer-" . substr($navn, 4, -5) . '.tar'; @unlink($tar); @unlink("$tar.gz");
      $p = new PharData($tar); $p->buildFromDirectory($filer); $p->compress(Phar::GZ); unset($p); @unlink($tar);
    }
    return $navn;
  }

  /* Legger en full kopi tilbake (bare fra kommandolinjen). Tømmer tabellene som finnes i kopien og fyller dem på nytt, i én transaksjon per tabell. */
  public static function gjenopprett(string $sti): array {
    $d = json_decode((string)file_get_contents($sti), true, 512, JSON_THROW_ON_ERROR);
    if (($d['format'] ?? '') !== 'lubas-full-kopi') throw new RuntimeException('Filen er ikke en full kopi fra LuBaS.');
    $ut = []; $finnes = array_map(fn($r) => (string)array_values($r)[0], Db::rader('SHOW TABLES'));
    Db::pdo()->exec('SET FOREIGN_KEY_CHECKS=0');
    foreach ($d['tabeller'] as $tab => $rader) {
      if (!in_array($tab, $finnes, true)) { $ut[] = "Hoppet over $tab (finnes ikke)."; continue; }
      $kol = array_column(Db::rader("SHOW COLUMNS FROM `$tab`"), 'Field');
      /* Logg og journal kan ikke endres eller slettes (utløserne). Der legges bare radene som mangler, tilbake. */
      $vern = in_array($tab, ['logg', 'journal'], true);
      if (!$vern) Db::pdo()->exec("DELETE FROM `$tab`");
      foreach ($rader as $r) {
        $r = array_intersect_key($r, array_flip($kol)); if (!$r) continue;
        $k = array_keys($r);
        Db::q(($vern ? 'INSERT IGNORE' : 'INSERT') . " INTO `$tab` (`" . implode('`,`', $k) . '`) VALUES (' . implode(',', array_fill(0, count($k), '?')) . ')', array_values($r));
      }
      $ut[] = "$tab: " . count($rader) . ' rader.';
    }
    Db::pdo()->exec('SET FOREIGN_KEY_CHECKS=1');
    @unlink(self::huske());
    return $ut;
  }
}
