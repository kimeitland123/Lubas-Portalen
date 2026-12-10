<?php
/* Første oppsett: tabeller, utløsere, datamappe og første Master Admin. Brukes av cli/installer.php, cli/opprett-master-admin.php og public/oppsett.php.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);

final class Oppsett {
  /* Oppretter tabellene (trygt å kjøre flere ganger). Gir linjer med hva som ble gjort. */
  public static function tabeller(): array {
    $ut = [];
    $sql = preg_replace('/^--.*$/m', '', (string)file_get_contents(LPP_APP . '/schema.sql'));
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $s) Db::pdo()->exec($s);
    $ut[] = 'Tabellene er på plass.';
    $ok = true;
    foreach (array_filter(array_map('trim', explode('-- ;;', (string)file_get_contents(LPP_APP . '/utlosere.sql')))) as $s) {
      $s = trim(preg_replace('/^--.*$/m', '', $s)); if ($s === '') continue;
      try { Db::pdo()->exec($s); } catch (Throwable $e) { $ok = false; }
    }
    $ut[] = $ok ? 'Utløserne som sperrer endring av journal og logg er på plass.' : 'Utløserne kunne ikke lages (databasebrukeren mangler trolig TRIGGER-rettighet). PHP-laget sperrer likevel endring av journal og logg.';
    Db::q('INSERT IGNORE INTO skjemaversjon (versjon, laget) VALUES (1, ?)', [naa()]);
    /* Ny database: migrasjonene kjøres uten sikkerhetskopi, for det er ingen data å ta vare på. Finnes det brukere, tas kopien først. */
    foreach (Migrering::kjor(self::harBrukere()) as $l) $ut[] = $l;
    foreach (['', '/okter', '/filer', '/sikkerhetskopi'] as $d) { $p = Konfig::get('data_dir') . $d; if (!is_dir($p)) mkdir($p, 0700, true); }
    file_put_contents(Konfig::get('data_dir') . '/.htaccess', "Require all denied\n");
    $ut[] = 'Datamappen er klar.';
    return $ut;
  }
  public static function harBrukere(): bool { try { return (int)Db::verdi('SELECT COUNT(*) FROM brukere') > 0; } catch (Throwable $e) { return false; } }
  /* Første (eller ekstra) Master Admin. Gir det midlertidige passordet, som vises én gang. */
  public static function masterAdmin(string $epost, string $navn, string $via): string {
    $epost = mb_strtolower(trim($epost));
    if (!filter_var($epost, FILTER_VALIDATE_EMAIL)) feil('invalid', 'Ugyldig e-postadresse.');
    if (Brukere::hentEpost($epost)) feil('exists', 'E-postadressen finnes allerede.');
    $pw = Innlogging::midlertidig(); $id = ny_id('u'); $forste = !self::harBrukere();
    Db::q('INSERT INTO brukere (id, epost, navn, rolle, funcs, pw_hash, must_change, owner, created_at) VALUES (?,?,?,?,?,?,1,?,?)', [$id, $epost, mb_substr(trim($navn), 0, 190) ?: $epost, 'admin', '[]', Innlogging::hash($pw), $forste ? 1 : 0, naa()]);
    Logg::skriv('user.bootstrap', 'users', $id, ['epost' => $epost, 'via' => $via], ['id' => null, 'epost' => $via]);
    return $pw;
  }
  public static function laasefil(): string { return Konfig::get('data_dir') . '/oppsett-ferdig'; }
}
