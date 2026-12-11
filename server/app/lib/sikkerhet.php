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
  public static function send(string $til, string $emne, string $tekst): bool {
    if (!filter_var($til, FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/', $til . $emne)) return false;
    if (getenv('LPP_EPOST_AV')) return true;
    $fra = self::avsender(); $navn = (string)Konfig::get('smtp_from_name', 'LuBaS');
    $emneK = '=?UTF-8?B?' . base64_encode($emne) . '?=';
    $hode = ['From' => '=?UTF-8?B?' . base64_encode($navn) . "?= <$fra>", 'To' => "<$til>", 'Subject' => $emneK, 'Date' => date('r'),
      'Message-ID' => '<' . bin2hex(random_bytes(12)) . '@' . substr(strrchr($fra, '@'), 1) . '>', 'MIME-Version' => '1.0',
      'Content-Type' => 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding' => 'base64', 'Auto-Submitted' => 'auto-generated'];
    $kropp = rtrim(chunk_split(base64_encode($tekst), 76, "\r\n"));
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
  public static function paa(): bool { return trim((string)Konfig::get('backup_public_key', '')) !== ''; }
  public static function krypter(string $fil): string {
    if (!function_exists('sodium_crypto_box_seal')) throw new RuntimeException('PHP mangler libsodium. Spør Domeneshop.');
    $pk = base64_decode((string)Konfig::get('backup_public_key'), true);
    if ($pk === false || strlen($pk) !== SODIUM_CRYPTO_BOX_PUBLICKEYBYTES) throw new RuntimeException('backup_public_key i config.php er ugyldig.');
    /* Filen deles i biter på 1 MB. Hver bit forsegles for seg: [4 byte lengde][forseglet bit]. */
    $inn = fopen($fil, 'rb'); $ut = fopen("$fil.lubas", 'wb'); fwrite($ut, "LUBASKOPI1\n");
    while (!feof($inn)) { $b = fread($inn, 1048576); if ($b === '' || $b === false) break; $c = sodium_crypto_box_seal($b, $pk); fwrite($ut, pack('N', strlen($c)) . $c); }
    fclose($inn); fclose($ut);
    return "$fil.lubas";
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
    $svar = curl_exec($ch); $kode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch); fclose($fh);
    if ($kode < 200 || $kode >= 300) throw new RuntimeException("Opplastingen feilet ($kode): " . substr((string)$svar, 0, 200));
    return 'lastet opp';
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
