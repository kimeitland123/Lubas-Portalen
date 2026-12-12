<?php
/* LuBaS-portalen, nettversjon: felles hjelpere (database, JSON, feil, logg). */
declare(strict_types=1);

final class Feil extends Exception {
  public string $kode; public int $http;
  public function __construct(string $kode, string $melding, int $http = 400) { parent::__construct($melding); $this->kode = $kode; $this->http = $http; }
}
function feil(string $kode, string $melding, int $http = 400): never { throw new Feil($kode, $melding, $http); }
function nekt(string $melding = 'Du har ikke tilgang til dette.'): never { throw new Feil('forbidden', $melding, 403); }

/* JSON. Objekter leses som stdClass (ikke assosiative lister), slik at {} forblir {} og [] forblir []. */
function J($v): string { return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR); }
function JD(?string $s) { if ($s === null || $s === '') return null; return json_decode($s, false, 512, JSON_THROW_ON_ERROR); }
function kopi($v) { return $v === null ? null : json_decode(J($v), false); }
function er_obj($v): bool { return $v instanceof stdClass; }
function er_liste($v): bool { return is_array($v); }
function felt($o, string $k, $std = null) { return ($o instanceof stdClass && property_exists($o, $k)) ? $o->$k : $std; }

function naa(): string { return gmdate('Y-m-d\TH:i:s') . '.' . sprintf('%03d', ((int)(microtime(true) * 1000)) % 1000) . 'Z'; }
function ms(): int { return (int)floor(microtime(true) * 1000); }
function idag(int $dager = 0): string { $d = new DateTime('now', new DateTimeZone('Europe/Oslo')); if ($dager) $d->modify(($dager > 0 ? '+' : '') . $dager . ' days'); return $d->format('Y-m-d'); }
function ny_id(string $p): string { return $p . '-' . base_convert((string)ms(), 10, 36) . substr(bin2hex(random_bytes(4)), 0, 5); }
function fs_navn(string $s): string { return preg_replace('/[^\w.-]/', '_', $s); }
function i_periode($p): bool { if (!$p) return true; $t = idag(); $fra = (string)felt($p, 'from', ''); $til = (string)felt($p, 'to', ''); return ($fra === '' || $fra <= $t) && ($til === '' || $til >= $t); }

final class Db {
  private static ?PDO $pdo = null;
  public static function pdo(): PDO {
    if (!self::$pdo) {
      $c = Konfig::alle();
      self::$pdo = new PDO($c['db_dsn'], $c['db_user'], $c['db_pass'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);
      self::$pdo->exec("SET NAMES utf8mb4");
    }
    return self::$pdo;
  }
  /** 1.27.0: lukker forbindelsen, slik at neste kall åpner databasen i oppsettet som gjelder da (Kundedrift). */
  public static function nullstill(): void { self::$pdo = null; }
  public static function q(string $sql, array $p = []): PDOStatement { $s = self::pdo()->prepare($sql); $s->execute($p); return $s; }
  public static function rad(string $sql, array $p = []): ?array { $r = self::q($sql, $p)->fetch(); return $r === false ? null : $r; }
  public static function rader(string $sql, array $p = []): array { return self::q($sql, $p)->fetchAll(); }
  public static function verdi(string $sql, array $p = []) { $r = self::q($sql, $p)->fetchColumn(); return $r === false ? null : $r; }
  /* Kjører $fn i én transaksjon. Feil ruller tilbake. */
  /* 1.23.0: går gjennom radene én og én uten å holde hele tabellen i minnet (logg og journal vokser i mange år).
     Ingen andre spørringer på forbindelsen før gjennomgangen er ferdig, så $fn skal bare bruke raden (for eksempel skrive den til fil). */
  public static function hverRad(string $sql, callable $fn, array $p = []): int {
    $pdo = self::pdo(); $attr = defined('Pdo\\Mysql::ATTR_USE_BUFFERED_QUERY') ? constant('Pdo\\Mysql::ATTR_USE_BUFFERED_QUERY') : PDO::MYSQL_ATTR_USE_BUFFERED_QUERY;
    $for = $pdo->getAttribute($attr); $pdo->setAttribute($attr, false); $n = 0;
    try { $s = $pdo->prepare($sql); $s->execute($p); try { while (($r = $s->fetch()) !== false) { $fn($r); $n++; } } finally { $s->closeCursor(); } }
    finally { $pdo->setAttribute($attr, $for); }
    return $n;
  }
  /* 1.23.0: skriver en JSON-fil tabell for tabell, én rad per linje, uten å holde databasen i minnet. $hode er feltene først i filen.
     Med $inni ligger tabellene i et eget objekt med det navnet, ellers ved siden av feltene i $hode. Filen er vanlig JSON og leses som før.
     Gir antall rader per tabell. Filen skrives først under et midlertidig navn med tilgang bare for eieren, og får navnet $sti først når den er hel.
     Feiler noe, slettes den midlertidige filen, og en eldre fil med samme navn blir stående. */
  public static function tilJsonFil(string $sti, array $hode, array $tabeller, ?string $inni = null): array {
    $fl = JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR;
    $tmp = $sti . '.' . bin2hex(random_bytes(4)) . '.tmp';
    $h = @fopen($tmp, 'x'); if (!$h) throw new RuntimeException('Kunne ikke skrive kopien.');
    chmod($tmp, 0600); $antall = [];
    $skriv = function (string $t) use ($h): void { if (fwrite($h, $t) !== strlen($t)) throw new RuntimeException('Kunne ikke skrive kopien (er disken full?).'); };
    try {
      $start = json_encode((object)$hode, $fl); $skriv(substr($start, 0, -1) . ($hode ? ',' : '') . ($inni !== null ? json_encode($inni, $fl) . ':{' : '') . "\n");
      $forst = true;
      foreach ($tabeller as $navn => $sql) {
        $skriv(($forst ? '' : ",\n") . json_encode((string)$navn, $fl) . ":[\n"); $forst = false; $i = 0;
        $antall[$navn] = self::hverRad($sql, function (array $r) use ($skriv, $fl, &$i): void { $skriv(($i++ ? ",\n" : '') . json_encode($r, $fl)); });
        $skriv("\n]");
      }
      $skriv(($inni !== null ? "\n}" : '') . "\n}\n");
      $ok = fclose($h); $h = null;
      if (!$ok || !rename($tmp, $sti)) throw new RuntimeException('Kunne ikke skrive kopien.');
    } catch (Throwable $e) { if ($h) fclose($h); @unlink($tmp); throw $e; }
    return $antall;
  }
  /* Teller transaksjonene, så mellomlagring som bare gjelder inne i én transaksjon kan kjenne den igjen (SmsLager). */
  public static int $txNr = 0;
  public static function tx(callable $fn) {
    $pdo = self::pdo(); if ($pdo->inTransaction()) return $fn();
    $pdo->beginTransaction(); self::$txNr++;
    try { $r = $fn(); $pdo->commit(); return $r; } catch (Throwable $e) { $pdo->rollBack(); throw $e; }
  }
}

final class Konfig {
  private static ?array $c = null;
  public static function sett(array $c): void { self::$c = $c; }
  public static function alle(): array { if (self::$c === null) throw new RuntimeException('Oppsettet (config.php) er ikke lest.'); return self::$c; }
  public static function get(string $k, $std = null) { return self::alle()[$k] ?? $std; }
}

/* Hendelseslogg: bare innsetting. Loggen skal aldri stoppe arbeidet, unntatt når den er det eneste som registreres. */
final class Logg {
  public static function skriv(string $handling, ?string $samling = null, ?string $dok = null, $detalj = null, ?array $bruker = null): void {
    $u = $bruker ?? Okt::bruker();
    try {
      $rad = [naa(), $u['id'] ?? null, $u['epost'] ?? null, $handling, $samling, $dok, $detalj === null ? null : J($detalj), $_SERVER['REMOTE_ADDR'] ?? 'cli'];
      /* K13 (1.9.0): hver linje får en hash av seg selv og linjen før. En endret eller slettet linje bryter kjeden. Lås så to linjer ikke får samme forgjenger. */
      $las = (int)Db::verdi("SELECT GET_LOCK('lpp_logg', 5)") === 1;
      try {
        $har = self::harHash();
        if ($har) { $forrige = (string)(Db::verdi('SELECT hash FROM logg WHERE hash IS NOT NULL ORDER BY nr DESC LIMIT 1') ?? ''); $rad[] = self::hashAv($forrige, $rad); }
        Db::q('INSERT INTO logg (at, bruker_id, epost, handling, samling, dok_id, detalj, ip' . ($har ? ', hash' : '') . ') VALUES (?,?,?,?,?,?,?,?' . ($har ? ',?' : '') . ')', $rad);
      } finally { if ($las) Db::verdi("SELECT RELEASE_LOCK('lpp_logg')"); }
    } catch (Throwable $e) { error_log('LPP logg: ' . $e->getMessage()); }
  }
  private static ?bool $hash = null;
  public static function nullstill(): void { self::$hash = null; }
  private static function harHash(): bool {
    if (self::$hash === null) { try { Db::verdi('SELECT hash FROM logg LIMIT 0'); self::$hash = true; } catch (Throwable $e) { self::$hash = false; } }
    return self::$hash;
  }
  private static function hashAv(string $forrige, array $r): string { return hash('sha256', $forrige . "\x1f" . implode("\x1f", array_map(fn($x) => (string)$x, array_slice($r, 0, 8)))); }
  /* Går gjennom hele kjeden. Linjer fra før 1.9.0 har ingen hash og hoppes over. */
  public static function sjekkKjede(): array {
    $forrige = ''; $n = 0; $brudd = null; $start = null; $fra = 0;
    /* 1.23.0: 5000 linjer om gangen, så hele loggen aldri ligger i minnet. */
    do {
      $rader = Db::rader('SELECT nr, at, bruker_id, epost, handling, samling, dok_id, detalj, ip, hash FROM logg WHERE hash IS NOT NULL AND nr > ? ORDER BY nr LIMIT 5000', [$fra]);
      foreach ($rader as $r) {
        $start ??= $r['at']; $fra = (int)$r['nr'];
        $v = self::hashAv($forrige, [$r['at'], $r['bruker_id'], $r['epost'], $r['handling'], $r['samling'], $r['dok_id'], $r['detalj'], $r['ip']]);
        if (!hash_equals($v, (string)$r['hash'])) { $brudd = ['nr' => (int)$r['nr'], 'at' => $r['at']]; break 2; }
        $forrige = (string)$r['hash']; $n++;
      }
    } while (count($rader) === 5000);
    return ['ok' => $brudd === null, 'linjer' => $n, 'fra' => $start, 'brudd' => $brudd];
  }
  /* Anker for kopien utenfor webhotellet (1.18.0): siste linje med hash. Sendes på e-post hver natt, så loggen kan kontrolleres mot noe som ikke ligger på webhotellet. */
  public static function anker(): array {
    $r = Db::rad('SELECT nr, at, hash FROM logg WHERE hash IS NOT NULL ORDER BY nr DESC LIMIT 1');
    return ['nr' => $r ? (int)$r['nr'] : 0, 'at' => $r['at'] ?? null, 'hash' => $r['hash'] ?? null, 'laget' => naa()];
  }
  /* Kontrollerer et anker fra e-posten: linjen finnes fortsatt med samme hash, og kjeden er hel. */
  public static function sjekkAnker(int $nr, string $hash): array {
    $h = Db::verdi('SELECT hash FROM logg WHERE nr=?', [$nr]);
    $lik = is_string($h) && preg_match('/^[0-9a-f]{64}$/', strtolower(trim($hash))) === 1 && hash_equals($h, strtolower(trim($hash)));
    return ['funnet' => $h !== null, 'lik' => $lik, 'kjede' => self::sjekkKjede()];
  }
  public static function liste(int $grense, ?array $bareBrukere = null): array {
    $rows = Db::rader('SELECT at, bruker_id, epost, handling, samling, dok_id, detalj FROM logg ORDER BY nr DESC LIMIT ' . max(1, min(2000, $grense * ($bareBrukere === null ? 1 : 4))));
    $out = [];
    foreach ($rows as $r) {
      if ($bareBrukere !== null && !in_array($r['bruker_id'], $bareBrukere, true) && !in_array($r['dok_id'], $bareBrukere, true)) continue;
      $out[] = ['at' => $r['at'], 'userId' => $r['bruker_id'], 'userEmail' => $r['epost'], 'action' => $r['handling'], 'coll' => $r['samling'], 'docId' => $r['dok_id'], 'detail' => JD($r['detalj'])];
      if (count($out) >= $grense) break;
    }
    return $out;
  }
}

/* Kryptering av navnet i anonyme meldinger (grunnlaget 4, fase 4) og av tofaktornøklene (1.15.0). Nøkkelen ligger i datamappen utenfor nettstedet (nokler/anonym.key)
   og lages første gang. Uten nøkkelen kan navnene ikke leses, så mappen nokler må tas vare på sammen med sikkerhetskopiene.
   Eldre rader uten kryptering leses som før og krypteres neste gang saken lagres. */
final class Krypto {
  private static ?string $k = null;
  private static function nokkel(): string {
    if (self::$k !== null) return self::$k;
    $d = Konfig::get('data_dir') . '/nokler'; $f = $d . '/anonym.key';
    if (!is_file($f)) { if (!is_dir($d)) mkdir($d, 0700, true); $ny = random_bytes(32); if (@file_put_contents($f, base64_encode($ny), LOCK_EX) === false) throw new RuntimeException('Kan ikke lage krypteringsnøkkel.'); @chmod($f, 0600); }
    $k = base64_decode(trim((string)file_get_contents($f)), true); if ($k === false || strlen($k) !== 32) throw new RuntimeException('Krypteringsnøkkelen er ødelagt.');
    return self::$k = $k;
  }
  public static function lag(?string $tekst): ?string {
    if ($tekst === null) return null; $k = self::nokkel();
    if (function_exists('sodium_crypto_secretbox')) { $n = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES); return 'enc1:' . base64_encode($n . sodium_crypto_secretbox($tekst, $n, $k)); }
    $iv = random_bytes(12); $tag = ''; $c = openssl_encrypt($tekst, 'aes-256-gcm', $k, OPENSSL_RAW_DATA, $iv, $tag); return 'enc2:' . base64_encode($iv . $tag . $c);
  }
  public static function kryptert(string $s): bool { return str_starts_with($s, 'enc1:') || str_starts_with($s, 'enc2:'); }
  public static function les(?string $s): ?string {
    if ($s === null || $s === '') return $s;
    if (str_starts_with($s, 'enc1:')) { $b = base64_decode(substr($s, 5), true); $n = substr($b, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES); $r = sodium_crypto_secretbox_open(substr($b, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), $n, self::nokkel()); return $r === false ? null : $r; }
    if (str_starts_with($s, 'enc2:')) { $b = base64_decode(substr($s, 5), true); $r = openssl_decrypt(substr($b, 28), 'aes-256-gcm', self::nokkel(), OPENSSL_RAW_DATA, substr($b, 0, 12), substr($b, 12, 16)); return $r === false ? null : $r; }
    return $s;
  }
}
