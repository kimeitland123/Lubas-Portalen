<?php
/* Tofaktor med autentiseringsapp: TOTP etter RFC 6238 (HMAC-SHA1, 30 sekunder, 6 siffer), med base32-nøkkel etter RFC 4648.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);

final class Totp {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  public static function nyNokkel(): string { $b = random_bytes(20); return self::b32($b); }
  public static function b32(string $bin): string {
    $bits = ''; foreach (str_split($bin) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    $out = ''; foreach (str_split($bits, 5) as $chunk) $out .= self::A[bindec(str_pad($chunk, 5, '0'))];
    return $out;
  }
  public static function ub32(string $s): string {
    $s = strtoupper(preg_replace('/[\s=-]/', '', $s)); $bits = '';
    foreach (str_split($s) as $c) { $i = strpos(self::A, $c); if ($i === false) throw new InvalidArgumentException('Ugyldig base32'); $bits .= str_pad(decbin($i), 5, '0', STR_PAD_LEFT); }
    $out = ''; foreach (str_split($bits, 8) as $byte) if (strlen($byte) === 8) $out .= chr(bindec($byte));
    return $out;
  }
  /* HOTP (RFC 4226) for teller $t. */
  public static function kode(string $nokkel, int $t): string {
    $h = hash_hmac('sha1', pack('J', $t), self::ub32($nokkel), true);
    $o = ord($h[19]) & 0x0f;
    $n = ((ord($h[$o]) & 0x7f) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
    return str_pad((string)($n % 1000000), 6, '0', STR_PAD_LEFT);
  }
  public static function steg(?int $tid = null): int { return intdiv($tid ?? time(), 30); }
  /* Godtar koden for forrige, nåværende og neste tidssteg, men aldri et steg som er brukt før ($sist). Returnerer steget, eller null. */
  public static function sjekk(string $nokkel, string $kode, int $sist, ?int $tid = null): ?int {
    $kode = preg_replace('/\s/', '', $kode);
    if (!preg_match('/^\d{6}$/', $kode)) return null;
    $n = self::steg($tid);
    foreach ([$n - 1, $n, $n + 1] as $t) if ($t > $sist && hash_equals(self::kode($nokkel, $t), $kode)) return $t;
    return null;
  }
  public static function uri(string $nokkel, string $konto, string $utsteder): string {
    return 'otpauth://totp/' . rawurlencode($utsteder . ':' . $konto) . '?secret=' . $nokkel . '&issuer=' . rawurlencode($utsteder) . '&algorithm=SHA1&digits=6&period=30';
  }
}
