<?php
/* Testklient for API-et: én informasjonskapsel per bruker, CSRF-nøkkel, innlogging med tofaktor (koden regnes ut fra nøkkelen i testen). */
declare(strict_types=1);
require_once __DIR__ . '/../server/app/lib/kjerne.php';
require_once __DIR__ . '/../server/app/lib/totp.php';

final class Klient {
  public string $navn; private string $jar; private string $csrf = ''; public ?string $nokkel = null; public string $pw = ''; public string $epost = ''; public ?array $user = null;
  public ?string $vert = null; /* 1.26.0: adressen (Host) klienten later som den kommer til, for test av egen nettside per kunde. */
  public static array $steg = [];
  public function __construct(string $navn) { $this->navn = $navn; $this->jar = tempnam(sys_get_temp_dir(), 'lppjar'); }
  public static function url(): string { return getenv('LPP_URL') ?: 'http://127.0.0.1:8099'; }
  public function raa(string $f, $a = null, bool $medCsrf = true, ?array $fil = null): array {
    $ch = curl_init(self::url() . '/api.php' . ($fil ? '?f=' . $f : ''));
    $h = $medCsrf ? ['X-LPP-CSRF: ' . $this->csrf] : [];
    if ($this->vert !== null) $h[] = 'Host: ' . $this->vert;
    if ($fil) { $body = $fil; } else { $h[] = 'Content-Type: application/json'; $body = json_encode(['f' => $f, 'a' => $a ?? new stdClass()], JSON_UNESCAPED_UNICODE); }
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => $h, CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $this->jar, CURLOPT_COOKIEFILE => $this->jar, CURLOPT_HEADER => false]);
    $svar = (string)curl_exec($ch); $kode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    $j = json_decode($svar, false);
    if (is_object($j) && isset($j->r) && is_object($j->r) && isset($j->r->csrf)) $this->csrf = $j->r->csrf;
    return [$kode, $j, $svar];
  }
  public function csrf(): string { return $this->csrf; }
  public function jar(): string { return $this->jar; }
  public function kall(string $f, $a = null) { [$k, $j, $s] = $this->raa($f, $a); if (!$j || empty($j->ok)) throw new RuntimeException("{$this->navn} $f: HTTP $k " . substr($s, 0, 300)); return $j->r; }
  public function status(): void { $this->raa('status', null, false); }
  /* Neste ubrukte tidssteg, slik at flere innlogginger i samme test ikke gjenbruker en kode.
     Starter på gjeldende steg, ikke forrige: et steg bakover kan bli for gammelt hvis tiden passerer et 30-sekundersskille før serveren sjekker koden. */
  public static function kode(string $nokkel): string { $nokkel = str_replace(' ', '', $nokkel); $s = Totp::steg(); $n = max($s, (self::$steg[$nokkel] ?? 0) + 1);
    if ($n > $s + 1) { sleep(31); $s = Totp::steg(); $n = max($s, (self::$steg[$nokkel] ?? 0) + 1); } self::$steg[$nokkel] = $n; return Totp::kode($nokkel, $n); }
  public function loggInn(string $epost, string $pw, ?string $nyttPw = null): void {
    $this->status(); $this->epost = $epost;
    $r = $this->kall('login', ['email' => $epost, 'password' => $pw]);
    if ($r->stage === 'totp_oppsett') $this->nokkel = str_replace(' ', '', $r->setup->secret);
    $r = $this->kall('totp', ['code' => self::kode((string)$this->nokkel)]);
    if ($r->stage === 'bytt') { $r = $this->kall('changePassword', ['current' => $pw, 'pw1' => $nyttPw ?? ($pw . '-nytt-passord'), 'pw2' => $nyttPw ?? ($pw . '-nytt-passord')]); $pw = $nyttPw ?? ($pw . '-nytt-passord'); }
    if ($r->stage !== 'ok') throw new RuntimeException("{$this->navn}: ikke innlogget ({$r->stage})");
    $this->pw = $pw; $this->user = (array)$r->user;
  }
}

final class T {
  public static int $ok = 0; public static array $feil = [];
  public static function sjekk(bool $b, string $hva): void { if ($b) { self::$ok++; echo "  OK  $hva\n"; } else { self::$feil[] = $hva; echo "  FEIL $hva\n"; } }
  public static function nektet(Klient $k, string $f, $a, string $hva, int $kode = 403): void { [$h, $j] = $k->raa($f, $a); self::sjekk($h === $kode && $j && empty($j->ok), "$hva (HTTP $h" . ($j && isset($j->message) ? ': ' . $j->message : '') . ')'); }
  public static function tillatt(Klient $k, string $f, $a, string $hva) { [$h, $j, $s] = $k->raa($f, $a); self::sjekk($h === 200 && $j && !empty($j->ok), "$hva" . ($h !== 200 ? " (HTTP $h " . substr($s, 0, 200) . ')' : '')); return $j->r ?? null; }
  public static function slutt(): int { echo "\n" . self::$ok . ' OK, ' . count(self::$feil) . " feil\n"; foreach (self::$feil as $f) echo "  - $f\n"; return self::$feil ? 1 : 0; }
}
