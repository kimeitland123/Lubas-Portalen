<?php
/* Egen nettside og database per kunde (1.26.0). Alle kunder bruker samme kode, men hver kunde har egen adresse,
   egen database og egen datamappe (dokumentfiler, økter, sikkerhetskopier og vedlikeholdsflagg).

   Kundene står i mappen kunder/ ved siden av config.php, én fil per kunde: kunder/<kode>.php. Filen gir det som er eget for kunden
   og overstyrer config.php: db_dsn, db_user, db_pass, data_dir, verter (adressene), og gjerne base_url, base_path og e-postavsender.
   Uten filer i kunder/ virker portalen som før, med én database (testmiljøet på /intern).

   Kunden velges én gang, før databasen åpnes:
   - på nettet ut fra adressen (Host). En adresse som ikke står hos noen kunde, får «Siden finnes ikke» og ingen innlogging.
   - på kommandolinjen med --kunde=<kode>. Uten den stopper skriptet når det finnes kunder.
   Ingen kode kan bytte kunde etterpå. To kunder kan aldri ha samme database eller samme datamappe. */
declare(strict_types=1);

final class Kundeoppsett {
  /** Oppsettfilen og felles oppsett for denne kjøringen, til siden «Drift av kunder» (1.29.0). */
  private static string $cfgFil = ''; private static array $felles = [];
  public static function cfgFil(): string { return self::$cfgFil; }
  public static function felles(): array { return self::$felles; }
  public const KODE = '/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/';
  /** Felt som må stå i kundens fil, fordi de skiller kunden fra de andre. */
  private const PAAKREVD = ['db_dsn', 'db_user', 'db_pass', 'data_dir', 'verter'];

  public static function mappe(string $cfgFil): string { return dirname($cfgFil) . '/kunder'; }

  /** Leser alle kundefilene: [kode => oppsett]. Kontrollerer at hver kunde har sitt eget og at ingen deler database, datamappe eller adresse. */
  public static function les(string $mappe, array $felles): array {
    if (!is_dir($mappe)) return [];
    $alle = []; $filer = glob($mappe . '/*.php') ?: []; sort($filer);
    foreach ($filer as $f) {
      $kode = basename($f, '.php');
      if (!preg_match(self::KODE, $kode)) throw new RuntimeException("Ugyldig navn på kundefil: $kode.php. Bruk små bokstaver, tall og bindestrek (3–40 tegn).");
      $k = require $f;
      if (!is_array($k)) throw new RuntimeException("Kundefilen $kode.php gir ikke et oppsett.");
      foreach (self::PAAKREVD as $p) if (empty($k[$p])) throw new RuntimeException("Kundefilen $kode.php mangler $p.");
      $verter = [];
      foreach ((array)$k['verter'] as $v) {
        $v = self::vert((string)$v);
        if ($v === '' || !preg_match('/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/', $v)) throw new RuntimeException("Ugyldig adresse i $kode.php.");
        $verter[] = $v;
      }
      $k['verter'] = $verter; $k['kunde'] = $kode;
      $alle[$kode] = $k;
    }
    self::sjekkSkille($alle, $felles);
    return $alle;
  }

  /** Ingen deler database, datamappe eller adresse, verken med hverandre eller med testmiljøet i config.php. */
  private static function sjekkSkille(array $alle, array $felles): void {
    $sett = ['db' => [], 'dir' => [], 'vert' => []];
    $db = fn(string $dsn): string => strtolower(preg_replace('/;?charset=[^;]*/i', '', $dsn));
    $dir = fn(string $d): string => rtrim(str_replace('\\', '/', $d), '/');
    if (!empty($felles['db_dsn'])) $sett['db'][$db((string)$felles['db_dsn'])] = 'config.php';
    if (!empty($felles['data_dir'])) $sett['dir'][$dir((string)$felles['data_dir'])] = 'config.php';
    foreach ($alle as $kode => $k) {
      $d = $db((string)$k['db_dsn']);
      if (isset($sett['db'][$d])) throw new RuntimeException("Kunden $kode har samme database som {$sett['db'][$d]}. Hver kunde skal ha sin egen database.");
      $sett['db'][$d] = $kode;
      $m = $dir((string)$k['data_dir']);
      foreach ($sett['dir'] as $annen => $hvem) {
        if ($m === $annen || str_starts_with($m . '/', $annen . '/') || str_starts_with($annen . '/', $m . '/')) throw new RuntimeException("Kunden $kode har datamappe i eller rundt datamappen til $hvem. Hver kunde skal ha sin egen mappe.");
      }
      $sett['dir'][$m] = $kode;
      foreach ($k['verter'] as $v) {
        if (isset($sett['vert'][$v])) throw new RuntimeException("Adressen $v står hos både {$sett['vert'][$v]} og $kode.");
        $sett['vert'][$v] = $kode;
      }
    }
  }

  /** Adressen uten port, med små bokstaver. */
  public static function vert(string $v): string {
    $v = strtolower(trim($v));
    if (str_starts_with($v, '[')) return '';
    return rtrim((string)preg_replace('/:\d+$/', '', $v), '.');
  }

  /** Kunden som eier adressen, eller null. */
  public static function forVert(array $alle, string $vert): ?string {
    $vert = self::vert($vert);
    if ($vert === '') return null;
    foreach ($alle as $kode => $k) if (in_array($vert, $k['verter'], true)) return $kode;
    return null;
  }

  /** Henter --kunde=<kode> fra kommandolinjen og tar det bort fra $argv, så skriptene ser argumentene som før. */
  public static function fraArgv(array &$argv): ?string {
    $kode = null; $rest = [];
    foreach ($argv as $i => $a) {
      if ($i > 0 && is_string($a) && str_starts_with($a, '--kunde=')) { $kode = substr($a, 8); continue; }
      $rest[] = $a;
    }
    $argv = $rest;
    return $kode;
  }

  /** Oppsettet for kunden: config.php med kundens egne felt over. */
  public static function oppsett(array $felles, array $kunde): array {
    $c = array_replace($felles, $kunde);
    $c['base_path'] = $kunde['base_path'] ?? '/';
    $c['base_url'] = $kunde['base_url'] ?? ('https://' . $kunde['verter'][0]);
    foreach (['oppsett_nokkel', 'backup_public_key', 'offsite_bucket', 'offsite_key', 'offsite_secret', 'offsite_endpoint'] as $k) $c[$k] = $kunde[$k] ?? '';
    $c['allow_clear'] = (bool)($kunde['allow_clear'] ?? false);
    return $c;
  }

  /** Velger oppsettet for denne kjøringen. Gir oppsettet, eller stopper med en melding. */
  public static function velg(array $felles, string $cfgFil, bool $cli, array &$argv): array {
    self::$cfgFil = $cfgFil; self::$felles = $felles;
    $kode = $cli ? self::fraArgv($argv) : null;
    $alle = self::les(self::mappe($cfgFil), $felles);
    if (!$alle) {
      if ($kode !== null) throw new RuntimeException('Det finnes ingen kunder i mappen kunder/. Kjør uten --kunde.');
      $felles['kunde'] = ''; return $felles;
    }
    if ($cli) {
      if ($kode === null || $kode === '') {
        if (getenv('LPP_FELLES') === '1') { $felles['kunde'] = ''; return $felles; }
        throw new RuntimeException('Velg kunde med --kunde=<kode>. Kunder: ' . implode(', ', array_keys($alle)) . '. Bruk cli/alle-kunder.php for å kjøre for alle.');
      }
      if (!isset($alle[$kode])) throw new RuntimeException("Ukjent kunde: $kode. Kunder: " . implode(', ', array_keys($alle)) . '.');
      return self::oppsett($felles, $alle[$kode]);
    }
    $vert = (string)($_SERVER['HTTP_HOST'] ?? $_SERVER['SERVER_NAME'] ?? '');
    $kode = self::forVert($alle, $vert);
    if ($kode !== null) return self::oppsett($felles, $alle[$kode]);
    /* Testmiljøet: adressene i felles_verter bruker config.php alene. Alle andre adresser stoppes. */
    $test = array_map(fn($v) => self::vert((string)$v), (array)($felles['felles_verter'] ?? []));
    if (in_array(self::vert($vert), $test, true)) { $felles['kunde'] = ''; return $felles; }
    throw new Feil('not_found', 'Siden finnes ikke.', 404);
  }

  /** Kodene for alle kundene (for cli/alle-kunder.php). */
  public static function koder(string $cfgFil, array $felles): array { return array_keys(self::les(self::mappe($cfgFil), $felles)); }
}
