<?php
/* LuBaS 1.9.0: e-post via SMTP (D6), invitasjon med engangslenke (K14), og kryptert kopi utenfor webhotellet (K13).
   Ingen passord står i koden. SMTP-passordet og nøklene står bare i config.php på serveren. */
declare(strict_types=1);

/* E-post via SMTP med STARTTLS og innlogging (D6). Uten smtp_host i config.php brukes PHP sin mail(), som før.
   Avsenderen er kontoen i config.php. SPF, DKIM og DMARC settes i DNS hos Domeneshop (se OPPDATERING.md for 1.9.0). */
final class Epost {
  public static function smtp(): bool { return trim((string)Konfig::get('smtp_host', '')) !== ''; }
  public static function avsender(): string {
    $f = trim((string)Konfig::get('smtp_from', ''));
    if ($f !== '' && filter_var($f, FILTER_VALIDATE_EMAIL)) return $f;
    $host = preg_replace('/[^a-z0-9.-]/i', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost')) ?: 'localhost';
    return 'noreply@' . preg_replace('/^www\./', '', explode(':', $host)[0]);
  }
  /* Sender én e-post. Gir true når serveren tok imot den. Kaster aldri: feilen logges, og arbeidet fortsetter. */
  /* $vedlegg: ['navn' => filnavn, 'fil' => sti]. Brukes bare for den krypterte kopien (1.18.0). */
  public static function send(string $til, string $emne, string $tekst, ?array $vedlegg = null): bool {
    if (!filter_var($til, FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/', $til . $emne)) return false;
    if (getenv('LPP_EPOST_AV')) return true;
    /* Øvingsmiljø (1.23.0, øvelsen i DRIFT.md): dataene er ekte, så ingen e-post sendes til brukerne derfra. */
    if (Konfig::get('ovelse')) { error_log('LPP e-post: ikke sendt (øvingsmiljø)'); return false; }
    $fra = self::avsender(); $navn = (string)Konfig::get('smtp_from_name', 'LuBaS');
    $emneK = '=?UTF-8?B?' . base64_encode($emne) . '?=';
    $hode = ['From' => '=?UTF-8?B?' . base64_encode($navn) . "?= <$fra>", 'To' => "<$til>", 'Subject' => $emneK, 'Date' => date('r'),
      'Message-ID' => '<' . bin2hex(random_bytes(12)) . '@' . substr(strrchr($fra, '@'), 1) . '>', 'MIME-Version' => '1.0',
      'Content-Type' => 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding' => 'base64', 'Auto-Submitted' => 'auto-generated'];
    $kropp = rtrim(chunk_split(base64_encode($tekst), 76, "\r\n"));
    if ($vedlegg !== null) {
      $navnV = preg_replace('/[^A-Za-z0-9._-]/', '', (string)$vedlegg['navn']) ?: 'vedlegg.bin';
      $grense = 'lubas-' . bin2hex(random_bytes(12));
      $hode['Content-Type'] = "multipart/mixed; boundary=\"$grense\""; unset($hode['Content-Transfer-Encoding']);
      $kropp = "--$grense\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n$kropp\r\n"
        . "--$grense\r\nContent-Type: application/octet-stream; name=\"$navnV\"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"$navnV\"\r\n\r\n"
        . rtrim(chunk_split(base64_encode((string)file_get_contents((string)$vedlegg['fil'])), 76, "\r\n")) . "\r\n--$grense--";
    }
    if (!self::smtp()) {
      $h = ''; foreach ($hode as $k => $v) if (!in_array($k, ['To', 'Subject'], true)) $h .= "$k: $v\r\n";
      return @mail($til, $emneK, $kropp, rtrim($h));
    }
    try { self::smtpSend($fra, $til, $hode, $kropp); return true; }
    catch (Throwable $e) { error_log('LPP e-post: ' . $e->getMessage()); return false; }
  }
  private static function smtpSend(string $fra, string $til, array $hode, string $kropp): void {
    $host = (string)Konfig::get('smtp_host'); $port = (int)Konfig::get('smtp_port', 587);
    $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'peer_name' => $host]]);
    $s = @stream_socket_client(($port === 465 ? 'ssl://' : 'tcp://') . "$host:$port", $en, $es, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$s) throw new RuntimeException("Fikk ikke kontakt med e-postserveren ($es)");
    stream_set_timeout($s, 20);
    $les = function () use ($s): string { $r = ''; while (($l = fgets($s, 1024)) !== false) { $r .= $l; if (strlen($l) < 4 || $l[3] === ' ') break; } return $r; };
    $kmd = function (?string $c, array $ok) use ($s, $les): string { if ($c !== null) fwrite($s, $c . "\r\n"); $r = $les(); if (!in_array((int)substr($r, 0, 3), $ok, true)) throw new RuntimeException('SMTP svarte: ' . trim(substr($r, 0, 200))); return $r; };
    $kmd(null, [220]);
    $meg = preg_replace('/[^a-z0-9.-]/i', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost')) ?: 'localhost';
    $kmd("EHLO $meg", [250]);
    if ($port !== 465) {
      $kmd('STARTTLS', [220]);
      if (!stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) throw new RuntimeException('STARTTLS feilet');
      $kmd("EHLO $meg", [250]);
    }
    $bruker = (string)Konfig::get('smtp_user', $fra);
    $kmd('AUTH LOGIN', [334]); $kmd(base64_encode($bruker), [334]); $kmd(base64_encode((string)Konfig::get('smtp_pass', '')), [235]);
    $kmd("MAIL FROM:<$fra>", [250]); $kmd("RCPT TO:<$til>", [250, 251]); $kmd('DATA', [354]);
    $h = ''; foreach ($hode as $k => $v) $h .= "$k: $v\r\n";
    $data = preg_replace('/^\./m', '..', $h . "\r\n" . $kropp);
    $kmd($data . "\r\n.", [250]);
    try { $kmd('QUIT', [221]); } catch (Throwable $e) { /* svaret på QUIT spiller ingen rolle */ }
    fclose($s);
  }
  /* Master Admin sender en testmelding til seg selv. */
  public static function test(array $me): array {
    Tilgang::krevAdmin($me);
    $ok = self::send($me['epost'], 'LuBaS: testmelding', "Dette er en testmelding fra LuBaS.\n\nKommer den fram, er e-posten satt opp riktig.\n\nDenne e-posten kan ikke besvares.");
    Logg::skriv('epost.test', 'varsel', null, ['ok' => $ok, 'smtp' => self::smtp()], $me);
    if (!$ok) feil('unavailable', self::smtp() ? 'E-posten ble ikke sendt. Sjekk smtp_host, smtp_port, smtp_user og smtp_pass i config.php.' : 'E-posten ble ikke sendt. SMTP er ikke satt opp i config.php.', 503);
    return ['ok' => true, 'smtp' => self::smtp(), 'til' => $me['epost']];
  }
}

/* Invitasjon med engangslenke (K14). Lenken virker i 48 timer og bare én gang. Databasen har bare hashen av lenken.
   Mottakeren lager sitt eget passord og setter opp tofaktor. Uten e-post brukes midlertidig passord, som før. */
final class Invitasjon {
  const TIMER = 48;
  public static function lag(array $u, ?array $av): ?string {
    if (!Epost::smtp()) return null;
    $t = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    Db::q('UPDATE invitasjoner SET brukt=? WHERE bruker_id=? AND brukt IS NULL', [ms(), $u['id']]);
    Db::q('INSERT INTO invitasjoner (token_hash, bruker_id, utloper, laget, laget_av) VALUES (?,?,?,?,?)', [hash('sha256', $t), $u['id'], ms() + self::TIMER * 3600000, naa(), $av['id'] ?? null]);
    $lenke = self::adresse() . '/?invitasjon=' . $t;
    $tekst = "Hei {$u['navn']}\n\nDu er invitert til LuBaS.\n\nÅpne lenken under, lag ditt eget passord og sett opp tofaktor med en autentiseringsapp på telefonen.\n\n$lenke\n\nLenken virker i " . self::TIMER . " timer og bare én gang. Har den gått ut, ber du den som inviterte deg om en ny.\n\nDenne e-posten kan ikke besvares.";
    $ok = Epost::send($u['epost'], 'LuBaS: invitasjon', $tekst);
    Logg::skriv('invitasjon', 'users', $u['id'], ['sendt' => $ok], $av);
    return $ok ? 'sendt' : null;
  }
  public static function adresse(): string {
    $a = rtrim((string)Konfig::get('base_url', ''), '/');
    if ($a !== '') return $a;
    $host = preg_replace('/[^a-z0-9.:-]/i', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost'));
    return 'https://' . $host . rtrim((string)Konfig::get('base_path', ''), '/');
  }
  private static function finn(string $t): ?array {
    if (!preg_match('/^[A-Za-z0-9_-]{40,60}$/', $t)) return null;
    $r = Db::rad('SELECT * FROM invitasjoner WHERE token_hash=?', [hash('sha256', $t)]);
    if (!$r || $r['brukt'] !== null || (int)$r['utloper'] < ms()) return null;
    return $r;
  }
  public static function sjekk(string $t): array {
    $r = self::finn($t); if (!$r) feil('invalid', 'Lenken er brukt eller har gått ut. Be den som inviterte deg om en ny.', 400);
    $u = Brukere::hent($r['bruker_id']); if (!$u || $u['disabled']) feil('invalid', 'Lenken er ikke gyldig.', 400);
    return ['email' => $u['epost'], 'name' => $u['navn']];
  }
  public static function godta(string $t, string $p1, string $p2): array {
    return Db::tx(function () use ($t, $p1, $p2) {
      $r = self::finn($t); if (!$r) feil('invalid', 'Lenken er brukt eller har gått ut. Be den som inviterte deg om en ny.', 400);
      $u = Brukere::hent($r['bruker_id']); if (!$u || $u['disabled']) feil('invalid', 'Lenken er ikke gyldig.', 400);
      if ($p1 !== $p2) feil('invalid', 'De to passordene er ikke like.');
      if ($p = Innlogging::problem($p1, $u['epost'])) feil('invalid', $p);
      $n = Db::q('UPDATE invitasjoner SET brukt=? WHERE token_hash=? AND brukt IS NULL', [ms(), $r['token_hash']]);
      if ($n instanceof PDOStatement && $n->rowCount() !== 1) feil('invalid', 'Lenken er allerede brukt.', 400);
      Db::q('UPDATE brukere SET pw_hash=?, must_change=0, pw_changed=?, failed=0, locked_until=0 WHERE id=?', [Innlogging::hash($p1), naa(), $u['id']]);
      Logg::skriv('invitasjon.brukt', 'users', $u['id'], null, $u);
      Okt::sett($u['id'], $u['totp_secret'] ? 'totp' : 'totp_oppsett');
      if (!$u['totp_secret']) $_SESSION['ny_totp'] = Totp::nyNokkel();
      return Innlogging::status();
    });
  }
}

/* Kryptert kopi utenfor webhotellet (K13). Kopien krypteres med en offentlig nøkkel (libsodium, «sealed box»).
   Den private nøkkelen ligger bare hos eieren, ikke på webhotellet. Serveren kan altså lage kopien, men ikke lese den.
   Kopien lastes opp til en S3-kompatibel lagring utenfor webhotellet når offsite_* står i config.php. */
final class Fjernkopi {
  /* Den offentlige nøkkelen står i config.php, eller er laget med knappen «Lag kopinøkkel» i portalen (1.18.0). config.php går foran. */
  public static function offentlig(): string {
    $k = trim((string)Konfig::get('backup_public_key', '')); if ($k !== '') return $k;
    $d = Sentralt::hent('kopinokkel'); return $d !== null ? (string)felt($d, 'pub', '') : '';
  }
  public static function paa(): bool { return !Konfig::get('ovelse') && self::offentlig() !== ''; }
  public static function krypter(string $fil): string {
    if (!function_exists('sodium_crypto_box_seal')) throw new RuntimeException('PHP mangler libsodium. Spør Domeneshop.');
    $pk = base64_decode(self::offentlig(), true);
    if ($pk === false || strlen($pk) !== SODIUM_CRYPTO_BOX_PUBLICKEYBYTES) throw new RuntimeException('Kopinøkkelen er ugyldig. Lag en ny under Sikkerhetskopi og lagring.');
    /* Filen deles i biter på 1 MB. Hver bit forsegles for seg: [4 byte lengde][forseglet bit]. */
    $inn = fopen($fil, 'rb'); $ut = fopen("$fil.lubas", 'wb'); fwrite($ut, "LUBASKOPI1\n");
    while (!feof($inn)) { $b = fread($inn, 1048576); if ($b === '' || $b === false) break; $c = sodium_crypto_box_seal($b, $pk); fwrite($ut, pack('N', strlen($c)) . $c); }
    fclose($inn); fclose($ut);
    return "$fil.lubas";
  }
  /* Leser nøkkelfilen: første linje er nøkkelen. Resten er forklaring. */
  public static function lesNokkelfil(string $innhold): ?string {
    $par = base64_decode(trim((string)strtok($innhold, "\n")), true);
    return ($par !== false && strlen($par) === SODIUM_CRYPTO_BOX_KEYPAIRBYTES) ? $par : null;
  }
  public static function dekrypter(string $fil, string $nokkelpar, string $ut): void {
    $inn = fopen($fil, 'rb'); if (fgets($inn) !== "LUBASKOPI1\n") throw new RuntimeException('Filen er ikke en kryptert LuBaS-kopi.');
    $o = fopen($ut, 'wb');
    while (($h = fread($inn, 4)) !== '' && $h !== false && strlen($h) === 4) { $n = unpack('N', $h)[1]; $b = sodium_crypto_box_seal_open(fread($inn, $n), $nokkelpar); if ($b === false) throw new RuntimeException('Feil nøkkel, eller filen er skadet.'); fwrite($o, $b); }
    fclose($inn); fclose($o);
  }
  /* Opplasting med AWS Signature V4. Virker mot S3 og S3-kompatible tjenester. */
  public static function lastOpp(string $fil): string {
    $ep = rtrim((string)Konfig::get('offsite_endpoint', ''), '/'); $bucket = (string)Konfig::get('offsite_bucket', '');
    $region = (string)Konfig::get('offsite_region', 'us-east-1'); $ak = (string)Konfig::get('offsite_key', ''); $sk = (string)Konfig::get('offsite_secret', '');
    if ($ep === '' || $bucket === '' || $ak === '' || $sk === '') return 'ikke satt opp';
    $navn = basename($fil); $host = parse_url($ep, PHP_URL_HOST); $sti = '/' . rawurlencode($bucket) . '/' . rawurlencode($navn);
    $hashK = hash_file('sha256', $fil); $t = gmdate('Ymd\THis\Z'); $d = substr($t, 0, 8);
    $kan = "PUT\n$sti\n\nhost:$host\nx-amz-content-sha256:$hashK\nx-amz-date:$t\n\nhost;x-amz-content-sha256;x-amz-date\n$hashK";
    $omf = "$d/$region/s3/aws4_request"; $str = "AWS4-HMAC-SHA256\n$t\n$omf\n" . hash('sha256', $kan);
    $k = hash_hmac('sha256', 'aws4_request', hash_hmac('sha256', 's3', hash_hmac('sha256', $region, hash_hmac('sha256', $d, 'AWS4' . $sk, true), true), true), true);
    $sig = hash_hmac('sha256', $str, $k);
    $ch = curl_init($ep . $sti); $fh = fopen($fil, 'rb');
    curl_setopt_array($ch, [CURLOPT_PUT => true, CURLOPT_INFILE => $fh, CURLOPT_INFILESIZE => filesize($fil), CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 600,
      CURLOPT_HTTPHEADER => ["x-amz-date: $t", "x-amz-content-sha256: $hashK", "Authorization: AWS4-HMAC-SHA256 Credential=$ak/$omf, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=$sig"]]);
    $svar = curl_exec($ch); $kode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); unset($ch); fclose($fh);
    if ($kode < 200 || $kode >= 300) throw new RuntimeException("Opplastingen feilet ($kode): " . substr((string)$svar, 0, 200));
    return 'lastet opp';
  }
}

/* Kopien utenfor webhotellet (1.18.0). Lages én gang i døgnet: første gang noen bruker portalen, eller av cli/sikkerhetskopi.php hvis cron er satt opp.
   Pakken har hele databasen (alle tabeller og kolonner, også passord-hasher, tofaktornøkler og loggen), fillageret, nøklene og loggens anker.
   Den pakkes, krypteres med den offentlige nøkkelen og sendes som vedlegg på e-post til adressen Master Admin har valgt.
   Er offsite_* satt i config.php, lastes den også opp dit. Ukrypterte mellomfiler slettes. De tre siste krypterte kopiene beholdes på serveren.
   Serveren kan lage kopien, men ikke lese den: den private nøkkelen finnes bare i nøkkelfilen hos eieren. */
final class Nattkopi {
  const BEHOLD = 3;
  public static function mottaker(): string {
    $d = Sentralt::hent('kopioppsett'); $e = $d !== null ? trim((string)felt($d, 'epost', '')) : '';
    if ($e === '') $e = trim((string)Konfig::get('kopi_varsel_epost', ''));
    return filter_var($e, FILTER_VALIDATE_EMAIL) ? $e : '';
  }
  private static function maksEpost(): int { return max(1, (int)Konfig::get('kopi_epost_maks_mb', 15)) * 1048576; }
  /* Kalles når noen åpner portalen. Gjør ingenting hvis dagens kopi er laget, eller hvis et forsøk feilet for under seks timer siden. */
  public static function hvisTid(): void {
    if (!Fjernkopi::paa()) return;
    $s = Sentralt::hent('kopistatus'); $sist = $s !== null ? (string)felt($s, 'at', '') : '';
    if ($sist !== '') {
      if (felt($s, 'ok') && substr($sist, 0, 10) === gmdate('Y-m-d')) return;
      if (!felt($s, 'ok') && strtotime($sist) > time() - 6 * 3600) return;
    }
    $las = fopen(Tjenester::kopimappe() . '/.nattkopi.las', 'c'); if (!$las || !flock($las, LOCK_EX | LOCK_NB)) return;
    try { self::kjor(); } finally { flock($las, LOCK_UN); fclose($las); }
  }
  public static function kjor(): array {
    $dir = Tjenester::kopimappe(); $stamp = gmdate('Ymd-His'); $mellom = [];
    try {
      $full = Migrering::fullKopi('ekstern'); $mellom[] = "$dir/$full";
      $filer = "$dir/filer-" . substr($full, 4, -5) . '.tar.gz'; if (is_file($filer)) $mellom[] = $filer;
      $anker = Logg::anker();
      $pakke = "$dir/LUBAS-$stamp.tar"; @unlink($pakke); @unlink("$pakke.gz"); $mellom[] = $pakke; $mellom[] = "$pakke.gz";
      $p = new PharData($pakke); $p->addFile("$dir/$full", "database/$full");
      if (is_file($filer)) $p->addFile($filer, basename($filer));
      foreach (glob(Konfig::get('data_dir') . '/nokler/*') ?: [] as $n) if (is_file($n)) $p->addFile($n, 'nokler/' . basename($n));
      $p->addFromString('logganker.json', J($anker)); $p->addFromString('LES-MEG.txt', self::lesMeg());
      $p->compress(Phar::GZ); unset($p);
      $kryptert = Fjernkopi::krypter("$pakke.gz");
      foreach ($mellom as $m) @unlink($m); $mellom = [];
      $storrelse = (int)filesize($kryptert);
      $lev = [];
      $s3 = Fjernkopi::lastOpp($kryptert); if ($s3 === 'lastet opp') $lev[] = 'lastet opp';
      $til = self::mottaker(); $epost = 'ingen adresse';
      if ($til !== '') {
        if ($storrelse > self::maksEpost()) $epost = 'for stor';
        else $epost = Epost::send($til, 'LuBaS: kopi og kontrollsum for loggen', self::tekst($anker, true), ['navn' => basename($kryptert), 'fil' => $kryptert]) ? 'sendt' : 'feilet';
        if ($epost === 'sendt') $lev[] = 'sendt på e-post';
      }
      $l = glob("$dir/LUBAS-*.lubas") ?: []; sort($l); foreach (array_slice($l, 0, max(0, count($l) - self::BEHOLD)) as $gml) unlink($gml);
      $ok = $lev !== [];
      $ut = ['ok' => $ok, 'at' => naa(), 'fil' => basename($kryptert), 'status' => $ok ? implode(' og ', $lev) : 'ikke sendt ut', 'epost' => $epost, 'storrelse' => $storrelse, 'anker' => $anker];
      if (!$ok) $ut['feil'] = $til === '' ? 'Ingen e-postadresse for kopien er valgt.' : ($epost === 'for stor' ? 'Kopien er for stor for e-post (' . round($storrelse / 1048576, 1) . ' MB).' : 'E-posten med kopien ble ikke sendt.');
      self::lagre($ut); Logg::skriv($ok ? 'kopi.ekstern' : 'kopi.ekstern.feil', 'kopi', basename($kryptert), ['status' => $ut['status'], 'epost' => $epost, 'anker' => $anker['nr']], null);
      if (!$ok && $til !== '') self::varsleFeil($til, $ut['feil'] . ($epost === 'for stor' ? ' Den ligger kryptert på serveren. Sett opp lagring utenfor webhotellet, se KOPI-UTENFOR.md.' : ''), $anker);
      return $ut;
    } catch (Throwable $e) {
      foreach ($mellom as $m) @unlink($m);
      $ut = ['ok' => false, 'at' => naa(), 'feil' => mb_substr($e->getMessage(), 0, 300)];
      self::lagre($ut); Logg::skriv('kopi.ekstern.feil', 'kopi', null, ['feil' => $ut['feil']], null);
      $til = self::mottaker(); if ($til !== '') self::varsleFeil($til, $ut['feil'], null);
      return $ut;
    }
  }
  private static function lagre(array $s): void { Db::q('INSERT INTO sentralt (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', ['kopistatus', J($s), naa()]); }
  private static function tekst(?array $a, bool $vedlegg): string {
    $t = $vedlegg ? "Vedlagt er dagens krypterte kopi av LuBaS. Den kan bare åpnes med kopinøkkelen (nøkkelfilen) du lagret da du laget nøkkelen.\n\nDu trenger ikke gjøre noe med e-posten. La den ligge i innboksen.\n\n" : '';
    if ($a !== null && $a['nr'] > 0) $t .= "Kontrollsum for loggen:\nLinje: {$a['nr']}\nKontrollsum: {$a['hash']}\nTid (UTC): {$a['at']}\n\nVil du kontrollere at loggen ikke er endret i ettertid, skriver du linjen og kontrollsummen inn under «Kopi utenfor webhotellet» hos Master Admin.\n\n";
    return $t . "Denne e-posten kan ikke besvares.";
  }
  private static function varsleFeil(string $til, string $feil, ?array $a): void {
    try { Epost::send($til, 'LuBaS: kopien utenfor webhotellet feilet', "Dagens kopi utenfor webhotellet ble ikke sendt.\n\nÅrsak: $feil\n\nPortalen prøver igjen om seks timer, neste gang noen bruker den.\n\n" . self::tekst($a, false)); }
    catch (Throwable $e) { error_log('LPP kopivarsel: ' . $e->getMessage()); }
  }
  private static function lesMeg(): string {
    return "Kopi av LuBaS\n\ndatabase/: hele databasen som JSON. Legges tilbake med cli/gjenopprett.php.\nfiler-*.tar.gz: opplastede filer.\nnokler/: nøklene fra data-mappen.\nlogganker.json: siste linje i loggen med kontrollsum.\n\nSe dokumentasjon/KOPI-UTENFOR.md.\n";
  }
  public static function status(array $me): array {
    Tilgang::krevAdmin($me); $n = Sentralt::hent('kopinokkel');
    return ['paa' => Fjernkopi::paa(), 'iConfig' => trim((string)Konfig::get('backup_public_key', '')) !== '', 'nokkelLaget' => $n !== null ? felt($n, 'laget') : null,
      'epost' => self::mottaker(), 'ekstern' => trim((string)Konfig::get('offsite_endpoint', '')) !== '', 'smtp' => Epost::smtp() || (bool)getenv('LPP_EPOST_AV'), 'siste' => Sentralt::hent('kopistatus')];
  }
  private static function passord(array $me, string $pw): void {
    if ((int)$me['locked_until'] > ms()) feil('locked', 'For mange feil forsøk. Vent litt og prøv igjen.', 429);
    if (!Innlogging::riktig($pw, $me['pw_hash'])) { Innlogging::feilForsok($me); Logg::skriv('kopi.passordfeil', 'kopi', null, null, $me); feil('invalid', 'Passordet er feil.'); }
  }
  /* Master Admin velger hvor kopien skal sendes. Krever passord, så en overtatt økt ikke kan sende kopiene et annet sted. */
  public static function settEpost(array $me, string $pw, string $epost): array {
    Tilgang::krevAdmin($me); self::passord($me, $pw);
    $e = mb_strtolower(trim($epost));
    if (!filter_var($e, FILTER_VALIDATE_EMAIL) || mb_strlen($e) > 190) feil('invalid', 'Skriv en gyldig e-postadresse.');
    $gml = self::mottaker();
    Db::q('INSERT INTO sentralt (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', ['kopioppsett', J(['id' => 'kopioppsett', 'epost' => $e, 'av' => $me['id'], 'at' => naa()]), naa()]);
    Logg::skriv('kopi.epost', 'kopi', null, ['fra' => $gml, 'til' => $e], $me);
    if ($gml !== '' && $gml !== $e) Epost::send($gml, 'LuBaS: kopien sendes til en ny adresse', "Kopien av LuBaS sendes fra nå til $e.\n\nVar ikke dette deg, ta kontakt med systemeier med en gang.\n\nDenne e-posten kan ikke besvares.");
    return self::status($me);
  }
  /* Lager nøkkelparet på serveren og gir det til Master Admin én gang, som en fil. Serveren lagrer bare den offentlige delen.
     Den private delen skrives aldri til disk eller database på webhotellet. */
  public static function lagNokkel(array $me, string $pw): array {
    Tilgang::krevAdmin($me); self::passord($me, $pw);
    if (trim((string)Konfig::get('backup_public_key', '')) !== '') feil('invalid', 'Kopinøkkelen står i config.php og kan ikke byttes her.', 409);
    if (!function_exists('sodium_crypto_box_keypair')) feil('unavailable', 'PHP mangler libsodium. Spør Domeneshop.', 503);
    $par = sodium_crypto_box_keypair(); $pub = base64_encode(sodium_crypto_box_publickey($par)); $hadde = Sentralt::hent('kopinokkel') !== null;
    Db::q('INSERT INTO sentralt (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', ['kopinokkel', J(['id' => 'kopinokkel', 'pub' => $pub, 'laget' => naa(), 'av' => $me['id']]), naa()]);
    Logg::skriv('kopi.nokkel', 'kopi', null, ['ny' => $hadde, 'fingeravtrykk' => substr(hash('sha256', $pub), 0, 16)], $me);
    $fil = base64_encode($par) . "\n\n# Kopinøkkel for LuBaS, laget " . gmdate('d.m.Y H:i') . " UTC.\n# Med denne filen kan de krypterte kopiene åpnes. Uten den kan ingen åpne dem, heller ikke vi.\n# Ta vare på filen to steder, for eksempel på PC-en og på en minnepinne. Ikke send den på e-post og ikke legg den på webhotellet.\n";
    sodium_memzero($par);
    return ['fil' => $fil, 'navn' => 'lubas-kopinokkel-' . gmdate('Ymd') . '.txt', 'status' => self::status($me)];
  }
  /* «Send kopi nå»: lager og sender kopien med en gang, for å se at alt virker. */
  public static function sendNaa(array $me): array {
    Tilgang::krevAdmin($me);
    if (!Fjernkopi::paa()) feil('invalid', 'Lag kopinøkkelen først.', 409);
    if (self::mottaker() === '' && trim((string)Konfig::get('offsite_endpoint', '')) === '') feil('invalid', 'Velg en e-postadresse for kopien først.', 409);
    $las = fopen(Tjenester::kopimappe() . '/.nattkopi.las', 'c'); if (!$las || !flock($las, LOCK_EX | LOCK_NB)) feil('busy', 'En kopi lages akkurat nå. Prøv igjen om litt.', 409);
    try { $r = self::kjor(); } finally { flock($las, LOCK_UN); fclose($las); }
    Logg::skriv('kopi.manuell', 'kopi', null, ['ok' => $r['ok']], $me);
    return self::status($me);
  }
}

/* Fristvarsel (K15): én e-post dagen før en frist, uten innhold fra saken. Brukeren kan slå det av selv.
   Kjøres av cli/fristvarsel.php én gang om dagen. Fristene hentes med samme regler som Min kalender. */
final class Fristvarsel {
  public static function sett(array $me, bool $paa): array {
    try { Db::q('UPDATE brukere SET varsel_epost=? WHERE id=?', [$paa ? 1 : 0, $me['id']]); }
    catch (Throwable $e) { feil('unavailable', 'Databasen er ikke oppdatert ennå.', 503); }
    Logg::skriv($paa ? 'varsel.paa' : 'varsel.av', 'users', $me['id'], null, $me);
    return ['mailNotify' => $paa];
  }
  public static function kjor(?string $dag = null): array {
    $imorgen = $dag ?? gmdate('Y-m-d', time() + 86400); $idag = gmdate('Y-m-d');
    $sendt = 0; $hoppet = 0;
    foreach (Db::rader("SELECT id FROM brukere WHERE disabled=0 AND rolle<>'admin' AND varsel_epost=1 AND (varsel_sendt IS NULL OR varsel_sendt<>?)", [$idag]) as $r) {
      $u = Brukere::hent($r['id']); if (!$u) continue;
      try { $n = count(Kalender::mine($u, $imorgen, $imorgen)); } catch (Throwable $e) { $n = 0; }
      if (!$n) { $hoppet++; continue; }
      $lenke = rtrim((string)Konfig::get('base_url', ''), '/');
      $tekst = "Hei\n\nDu har " . ($n === 1 ? 'en frist' : "$n frister") . " i LuBaS i morgen.\n\nLogg inn for å se hva det gjelder" . ($lenke !== '' ? ":\n$lenke" : '.') . "\n\nE-posten sier ikke noe om innholdet. Du kan slå av disse e-postene nederst i menyen i LuBaS.\n\nDenne e-posten kan ikke besvares.";
      if (Epost::send($u['epost'], 'LuBaS: frist i morgen', $tekst)) { Db::q('UPDATE brukere SET varsel_sendt=? WHERE id=?', [$idag, $u['id']]); $sendt++; }
    }
    Logg::skriv('varsel.frist', 'varsel', null, ['dag' => $imorgen, 'sendt' => $sendt], null);
    return ['dag' => $imorgen, 'sendt' => $sendt, 'uten' => $hoppet];
  }
}


/* Startsiden (Liam 11.12.2026): brukerens valg av felt og rekkefølge. Bare kjente felt godtas. Status og «Venter på deg» vises alltid og kan ikke velges bort. */
final class Startside {
  public const FELT = ['vaer', 'kalender', 'meldinger', 'inspeksjon', 'ledelse'];
  public static function rens(array $liste): array {
    $ut = []; $sett = [];
    foreach ($liste as $x) {
      $id = felt($x, 'id', ''); if (!is_string($id) || !in_array($id, self::FELT, true)) feil('invalid', 'Ukjent felt på startsiden.');
      if (isset($sett[$id])) feil('invalid', 'Samme felt to ganger på startsiden.');
      $sett[$id] = true; $ut[] = ['id' => $id, 'on' => (bool)felt($x, 'on', false)];
    }
    return $ut;
  }
  public static function les(array $u): ?array {
    if (empty($u['startoppsett'])) return null;
    $v = json_decode((string)$u['startoppsett'], true); return is_array($v) ? $v : null;
  }
  public static function sett(array $me, array $liste): array {
    $ren = self::rens($liste);
    try { Db::q('UPDATE brukere SET startoppsett=? WHERE id=?', [json_encode($ren), $me['id']]); }
    catch (Throwable $e) { feil('unavailable', 'Databasen er ikke oppdatert ennå.', 503); }
    return ['start' => $ren];
  }
}
