<?php
/* Innlogging: e-post og passord, så tofaktor (TOTP) for alle roller. Ingen data gis før tofaktor er fullført.
   Økten ligger i PHP-økten (filer i data_dir/okter, utenfor den offentlige mappen). Informasjonskapselen er Secure, HttpOnly og SameSite=Strict. */
declare(strict_types=1);

final class Okt {
  private static ?array $bruker = null; private static bool $lastet = false;
  public static function start(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $dir = Konfig::get('data_dir') . '/okter'; if (!is_dir($dir)) @mkdir($dir, 0700, true);
    session_save_path($dir);
    session_name('lpp_okt');
    session_set_cookie_params(['lifetime' => 0, 'path' => Konfig::get('base_path', '/') ?: '/', 'secure' => (bool)Konfig::get('secure_cookies', true), 'httponly' => true, 'samesite' => 'Strict']);
    ini_set('session.use_strict_mode', '1'); ini_set('session.use_only_cookies', '1'); ini_set('session.gc_maxlifetime', (string)(Konfig::get('max_hours', 12) * 3600));
    session_start();
    $t = time();
    if (!empty($_SESSION['uid'])) {
      $idle = (int)Konfig::get('idle_minutes', 60) * 60; $max = (int)Konfig::get('max_hours', 12) * 3600;
      if ($t - (int)($_SESSION['sist'] ?? 0) > $idle || $t - (int)($_SESSION['t0'] ?? 0) > $max) { self::avslutt(); session_start(); }
    }
    $_SESSION['sist'] = $t;
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
  }
  public static function csrf(): string { return (string)$_SESSION['csrf']; }
  public static function sjekkCsrf(): void {
    $h = $_SERVER['HTTP_X_LPP_CSRF'] ?? '';
    if (!is_string($h) || !hash_equals(self::csrf(), $h)) feil('csrf', 'Økten er utløpt. Last siden på nytt.', 403);
  }
  public static function stadium(): string { return (string)($_SESSION['stadium'] ?? ''); }
  public static function sett(string $uid, string $stadium): void {
    if (($_SESSION['uid'] ?? null) !== $uid) { session_regenerate_id(true); $_SESSION['t0'] = time(); }
    $_SESSION['uid'] = $uid; $_SESSION['stadium'] = $stadium; self::$lastet = false;
  }
  public static function fullfort(string $uid): void { session_regenerate_id(true); $_SESSION['uid'] = $uid; $_SESSION['stadium'] = 'ok'; $_SESSION['csrf'] = bin2hex(random_bytes(32)); self::$lastet = false; }
  public static function avslutt(): void { $_SESSION = []; if (session_status() === PHP_SESSION_ACTIVE) { session_regenerate_id(true); session_destroy(); } self::$bruker = null; self::$lastet = true; }
  public static function uid(): ?string { return $_SESSION['uid'] ?? null; }
  /* Innlogget og ferdig med tofaktor: brukerraden (fersk fra databasen, så endret rolle eller deaktivering slår inn straks). */
  public static function bruker(): ?array {
    if (self::$lastet) return self::$bruker;
    self::$lastet = true; self::$bruker = null;
    if (session_status() !== PHP_SESSION_ACTIVE || self::stadium() !== 'ok' || empty($_SESSION['uid'])) return null;
    $u = Brukere::hent((string)$_SESSION['uid']);
    if (!$u || $u['disabled']) { self::avslutt(); return null; }
    return self::$bruker = $u;
  }
  public static function krev(): array { $u = self::bruker(); if (!$u) feil('auth', 'Du er ikke logget inn.', 401); return $u; }
  public static function nullstillCache(): void { self::$lastet = false; }
}

final class Innlogging {
  const MIN = 12, MAXFEIL = 5, LASMIN = 15, IP_MAKS = 30;

  public static function problem(string $pw, string $epost = ''): ?string {
    if (mb_strlen($pw) < self::MIN) return 'Passordet må ha minst ' . self::MIN . ' tegn. En setning med flere ord er både sikker og lett å huske.';
    if (mb_strlen($pw) > 200) return 'Passordet er for langt.';
    $lok = strtolower(explode('@', $epost)[0] ?? '');
    if ($lok !== '' && strlen($lok) >= 3 && str_contains(mb_strtolower($pw), $lok)) return 'Passordet kan ikke inneholde e-postadressen.';
    if (preg_match('/^(.)\1+$/u', $pw)) return 'Passordet kan ikke bestå av ett og samme tegn.';
    return null;
  }
  private static function norm(string $pw): string { return class_exists('Normalizer') ? (Normalizer::normalize($pw, Normalizer::FORM_KC) ?: $pw) : $pw; }
  public static function hash(string $pw): string { return password_hash(self::norm($pw), PASSWORD_DEFAULT); }
  public static function riktig(string $pw, string $hash): bool { return password_verify(self::norm($pw), $hash); }
  public static function midlertidig(): string { $A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; $s = ''; for ($i = 0; $i < 12; $i++) { $s .= $A[random_int(0, strlen($A) - 1)]; if ($i % 4 === 3 && $i < 11) $s .= '-'; } return $s; }

  private static function ip(): string { return substr((string)($_SERVER['REMOTE_ADDR'] ?? 'ukjent'), 0, 64); }
  /* Brems gjetting fra samme IP: høyst IP_MAKS feil per 15 minutter. */
  private static function ipSperret(): bool { $r = Db::rad('SELECT antall, fra FROM forsok WHERE ip=?', [self::ip()]); return $r && (int)$r['antall'] >= self::IP_MAKS && ms() - (int)$r['fra'] < self::LASMIN * 60000; }
  private static function ipFeil(): void {
    $r = Db::rad('SELECT antall, fra FROM forsok WHERE ip=?', [self::ip()]);
    if (!$r || ms() - (int)$r['fra'] > self::LASMIN * 60000) Db::q('REPLACE INTO forsok (ip, antall, fra) VALUES (?,?,?)', [self::ip(), 1, ms()]);
    else Db::q('UPDATE forsok SET antall=antall+1 WHERE ip=?', [self::ip()]);
  }
  /* K14 (1.9.0): bremsing i stedet for full låsing. Fra femte feil må brukeren vente, først 30 sekunder, så dobbelt så lenge for hver feil, høyst 15 minutter.
     Telleren nullstilles først ved riktig innlogging. */
  /* Feil passord utenfor innloggingen (Min profil) teller likt og kan sperre kontoen en stund. */
  public static function feilForsok(array $u): void { self::brukerFeil($u); }
  private static function brukerFeil(array $u): void {
    $f = (int)$u['failed'] + 1;
    $vent = $f >= self::MAXFEIL ? min(self::LASMIN * 60, 30 * (2 ** min(10, $f - self::MAXFEIL))) : 0;
    Db::q('UPDATE brukere SET failed=?, locked_until=? WHERE id=?', [$f, $vent ? ms() + $vent * 1000 : 0, $u['id']]);
  }
  private static function ventTekst(array $u): string { $s = (int)ceil(((int)$u['locked_until'] - ms()) / 1000); return 'For mange feil forsøk. Vent ' . ($s > 90 ? ceil($s / 60) . ' minutter' : $s . ' sekunder') . ' og prøv igjen.'; }
  const DUMMY = '$2y$10$vTXHpzz9gtbq8ahPokC/j.K8CUoJ4PY62wwfQs05xAVSEpVNzNlSi'; /* hindrer at svartiden avslører om e-posten finnes */
  const GENERELL = 'Feil e-post eller passord.';

  /* Steg 1: e-post og passord. Neste steg er alltid tofaktor (oppsett første gang). */
  public static function passord(string $epost, string $pw): array {
    $epost = mb_strtolower(trim($epost));
    if (self::ipSperret()) feil('locked', 'For mange feil forsøk fra denne maskinen. Vent 15 minutter og prøv igjen.', 429);
    $u = Brukere::hentEpost($epost);
    if (!$u) { password_verify($pw, self::DUMMY); self::ipFeil(); Logg::skriv('login.failed', 'users', null, ['epost' => $epost], ['id' => null, 'epost' => $epost]); feil('login', self::GENERELL, 401); }
    if ((int)$u['locked_until'] > ms()) feil('locked', self::ventTekst($u), 429);
    if (!self::riktig($pw, $u['pw_hash']) || $u['disabled']) {
      if (!$u['disabled']) self::brukerFeil($u);
      self::ipFeil(); Logg::skriv('login.failed', 'users', $u['id'], ['epost' => $epost], $u);
      feil('login', self::GENERELL, 401);
    }
    if (password_needs_rehash($u['pw_hash'], PASSWORD_DEFAULT)) Db::q('UPDATE brukere SET pw_hash=? WHERE id=?', [self::hash($pw), $u['id']]);
    Db::q('UPDATE brukere SET failed=0 WHERE id=?', [$u['id']]);
    $stadium = $u['totp_secret'] ? 'totp' : 'totp_oppsett';
    Okt::sett($u['id'], $stadium);
    if ($stadium === 'totp_oppsett') $_SESSION['ny_totp'] = Totp::nyNokkel();
    Logg::skriv('login.password', 'users', $u['id'], null, $u);
    return self::status();
  }

  /* Steg 2: tofaktor. Første gang bekreftes den nye nøkkelen med en kode fra appen. */
  public static function tofaktor(string $kode): array {
    $st = Okt::stadium(); $uid = Okt::uid();
    if (!$uid || !in_array($st, ['totp', 'totp_oppsett'], true)) feil('auth', 'Logg inn med e-post og passord først.', 401);
    $u = Brukere::hent($uid); if (!$u || $u['disabled']) { Okt::avslutt(); feil('auth', 'Logg inn på nytt.', 401); }
    if ((int)$u['locked_until'] > ms()) feil('locked', self::ventTekst($u), 429);
    $nokkel = $st === 'totp_oppsett' ? (string)($_SESSION['ny_totp'] ?? '') : self::totpNokkel($u);
    $steg = $nokkel ? Totp::sjekk($nokkel, $kode, (int)$u['totp_last']) : null;
    if ($steg === null) { self::brukerFeil($u); self::ipFeil(); Logg::skriv('login.totp_failed', 'users', $u['id'], null, $u); feil('totp', 'Feil kode. Bruk den sekssifrede koden som vises i autentiseringsappen nå.', 401); }
    if ($st === 'totp_oppsett') { Db::q('UPDATE brukere SET totp_secret=?, totp_last=? WHERE id=?', [Krypto::lag($nokkel), $steg, $u['id']]); unset($_SESSION['ny_totp']); Logg::skriv('totp.setup', 'users', $u['id'], null, $u); }
    elseif (!Krypto::kryptert((string)$u['totp_secret'])) Db::q('UPDATE brukere SET totp_secret=?, totp_last=? WHERE id=?', [Krypto::lag($nokkel), $steg, $u['id']]); /* eldre nøkkel uten kryptering */
    else Db::q('UPDATE brukere SET totp_last=? WHERE id=?', [$steg, $u['id']]);
    Db::q('UPDATE brukere SET failed=0, locked_until=0, prev_login=last_login, last_login=? WHERE id=?', [naa(), $u['id']]);
    if ($u['must_change']) { Okt::sett($u['id'], 'bytt'); Logg::skriv('login.totp', 'users', $u['id'], null, $u); return self::status(); }
    Okt::fullfort($u['id']);
    Logg::skriv('login', null, null, ['method' => 'passord+totp'], $u);
    return self::status();
  }

  /* Tofaktornøkkelen ligger kryptert i databasen (1.15.0). Eldre nøkler uten kryptering leses som før. */
  private static function totpNokkel(array $u): string { return (string)(Krypto::les((string)$u['totp_secret']) ?? ''); }

  /* Bytte passord: påkrevd etter midlertidig passord (stadium «bytt»), ellers når som helst for innlogget bruker. */
  public static function byttPassord(string $naa, string $p1, string $p2): array {
    $st = Okt::stadium(); $uid = Okt::uid();
    if (!$uid || !in_array($st, ['bytt', 'ok'], true)) feil('auth', 'Du er ikke logget inn.', 401);
    $u = Brukere::hent($uid); if (!$u || $u['disabled']) { Okt::avslutt(); feil('auth', 'Logg inn på nytt.', 401); }
    if ((int)$u['locked_until'] > ms()) feil('locked', self::ventTekst($u), 429);
    if (!self::riktig($naa, $u['pw_hash'])) { self::brukerFeil($u); feil('invalid', 'Nåværende passord er feil. Det er passordet du logget inn med nå.'); }
    if ($p1 !== $p2) feil('invalid', 'De to nye passordene er ikke like.');
    if ($p = self::problem($p1, $u['epost'])) feil('invalid', $p);
    if (self::riktig($p1, $u['pw_hash'])) feil('invalid', 'Velg et annet passord enn det du har nå.');
    Db::q('UPDATE brukere SET pw_hash=?, must_change=0, pw_changed=?, failed=0 WHERE id=?', [self::hash($p1), naa(), $u['id']]);
    Logg::skriv('password.change', 'users', $u['id'], null, $u);
    Okt::fullfort($u['id']);
    return self::status();
  }

  /* Hva nettleseren får vite før og etter innlogging. Ingen data om landingsplasser her. */
  public static function status(): array {
    $st = Okt::stadium(); $out = ['csrf' => Okt::csrf(), 'stage' => $st ?: 'ute'];
    if ($st === 'totp_oppsett' && Okt::uid()) {
      $u = Brukere::hent((string)Okt::uid()); $k = (string)($_SESSION['ny_totp'] ?? '');
      if ($u && $k) $out['setup'] = ['secret' => trim(chunk_split($k, 4, ' ')), 'uri' => Totp::uri($k, $u['epost'], (string)Konfig::get('totp_issuer', 'LuBaS-portalen'))];
    }
    if (in_array($st, ['bytt', 'ok'], true)) { $u = Okt::uid() ? Brukere::hent((string)Okt::uid()) : null; if ($u) $out['user'] = Brukere::pub($u); }
    if ($st === 'ok' && !Okt::bruker()) $out = ['csrf' => Okt::csrf(), 'stage' => 'ute'];
    return $out;
  }
  public static function loggUt(): array { if (Okt::bruker()) Logg::skriv('logout'); Okt::avslutt(); Okt::start(); return ['csrf' => Okt::csrf(), 'stage' => 'ute']; }
}
