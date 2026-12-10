<?php
/* Tilgang: hvem som får lese og skrive hva. All lesing og skriving i API-et går gjennom funksjonene her.
   Reglene er de samme som i utgaven på Begrenset system (v.19: modCanEdit, UserScope, isSmUser), men sjekkes på serveren.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);

final class Brukere {
  /* MLFM har ikke tilgang til portalen (fase 2). Eldre brukere med rollen mlfm beholdes i databasen, men slipper ikke inn til data. */
  const ROLLER = ['admin', 'mgmt', 'user', 'reader'];
  /* Ledelsesfunksjoner. am og cmm er EASA-rollene accountable manager og compliance monitoring manager. */
  const FUNCS = ['smgr' => 'Safety Manager', 'lpsjef' => 'Landingsplassjef', 'opsjef' => 'Landingsplassoperativ sjef', 'am' => 'Accountable manager', 'cmm' => 'Compliance monitoring manager'];
  private static array $cache = [];

  private static function fyll(?array $r): ?array {
    if (!$r) return null;
    $r['funcs'] = JD($r['funcs']) ?: []; $r['full_meny'] = JD($r['full_meny']);
    foreach (['must_change', 'disabled', 'owner'] as $k) $r[$k] = (bool)$r[$k];
    $r['airportIds'] = array_column(Db::rader('SELECT landingsplass_id FROM tilgang WHERE bruker_id=? ORDER BY landingsplass_id', [$r['id']]), 'landingsplass_id');
    return $r;
  }
  public static function hent(string $id): ?array { return self::fyll(Db::rad('SELECT * FROM brukere WHERE id=?', [$id])); }
  public static function hentEpost(string $e): ?array { return self::fyll(Db::rad('SELECT * FROM brukere WHERE epost=?', [mb_strtolower(trim($e))])); }
  public static function alle(): array { $out = []; foreach (Db::rader('SELECT * FROM brukere') as $r) { $u = self::fyll($r); $out[$u['id']] = $u; } return $out; }
  public static function rensFuncs(string $rolle, $f): array { if ($rolle !== 'mgmt' || !is_array($f)) return []; return array_values(array_unique(array_filter($f, fn($x) => is_string($x) && isset(self::FUNCS[$x])))); }
  /* Det nettleseren får vite om en bruker. Aldri passord-hash eller tofaktornøkkel. */
  public static function pub(array $u): array {
    return ['id' => $u['id'], 'username' => $u['epost'], 'name' => $u['navn'], 'email' => $u['epost'], 'role' => $u['rolle'], 'airportIds' => $u['airportIds'] ?? [],
      'funcs' => self::rensFuncs($u['rolle'], $u['funcs']), 'full' => $u['full_meny'], 'createdAt' => $u['created_at'], 'lastLogin' => $u['last_login'], 'prevLogin' => $u['prev_login'],
      'mustChange' => (bool)$u['must_change'], 'disabled' => (bool)$u['disabled'], 'lockedUntil' => (int)$u['locked_until'], 'totp' => !empty($u['totp_secret']), 'owner' => (bool)$u['owner']];
  }
  public static function settTilgang(string $uid, array $aids): void {
    Db::q('DELETE FROM tilgang WHERE bruker_id=?', [$uid]);
    foreach (array_unique($aids) as $a) Db::q('INSERT INTO tilgang (bruker_id, landingsplass_id) VALUES (?,?)', [$uid, $a]);
  }
}

final class Tilgang {
  public static function har(array $u, string $aid): bool { return in_array($aid, $u['airportIds'] ?? [], true); }
  public static function hasFull(?array $u): bool { if (!$u || !$u['full_meny']) return false; $f = $u['full_meny']; return felt($f, 'on') !== false && i_periode($f); }
  public static function isMgmt(?array $u): bool { return $u && ($u['rolle'] === 'mgmt' || count(Brukere::rensFuncs($u['rolle'], $u['funcs'])) > 0); }
  /* Stedfortreder for en ledelsesfunksjon står i SMS-registeret (deputies, deputiesP). */
  public static function stedfortreder(string $uid, string $func, $reg): bool {
    if (!$reg) return false; $d = felt(felt($reg, 'deputies'), $func); return $d === $uid && i_periode(felt(felt($reg, 'deputiesP'), $func));
  }
  public static function smAt(?array $u, string $aid, $reg = false): bool {
    if (!$u || $u['rolle'] === 'admin' || $u['rolle'] === 'mlfm' || $u['rolle'] === 'reader' || !self::har($u, $aid)) return false;
    if (in_array('smgr', Brukere::rensFuncs($u['rolle'], $u['funcs']), true)) return true;
    if ($reg === false) $reg = Register::data('sms', $aid);
    return self::stedfortreder($u['id'], 'smgr', $reg);
  }
  public static function isSmUser(?array $u): bool { if (!$u) return false; foreach ($u['airportIds'] as $a) if (self::smAt($u, $a)) return true; return false; }
  public static function lederAt(?array $u, string $aid, $reg = false): bool {
    if (!$u || !self::har($u, $aid)) return false; if ($reg === false) $reg = Register::data('sms', $aid); if (!$reg) return false; $t = idag();
    foreach ((array)felt($reg, 'depts', []) as $d) {
      if (felt($d, 'mgmt')) continue;
      if (felt($d, 'leader') === $u['id']) return true;
      if (felt($d, 'deputy') === $u['id'] && ((string)felt($d, 'deputyFrom', '') === '' || felt($d, 'deputyFrom') <= $t) && ((string)felt($d, 'deputyTo', '') === '' || felt($d, 'deputyTo') >= $t)) return true;
    }
    return false;
  }
  public static function isLeader(?array $u): bool { if (!$u) return false; foreach ($u['airportIds'] as $a) if (self::lederAt($u, $a)) return true; return false; }
  public static function orgAll(?array $u): bool { return $u && ($u['rolle'] === 'admin' || self::isMgmt($u) || self::hasFull($u)); }

  /* Lese data fra en landingsplass (SMS, dokumentasjon, filer). Master Admin har ikke innsyn i innholdet (UI-punkt 1). */
  public static function kanLese(array $u, string $aid): bool { return (in_array($u['rolle'], ['mgmt', 'user', 'reader'], true) && self::har($u, $aid)); }
  public static function krevLese(array $u, string $aid): void { if (!self::kanLese($u, $aid)) nekt('Du har ikke tilgang til denne landingsplassen.'); if (!Landingsplasser::finnes($aid)) feil('not_found', 'Landingsplassen finnes ikke.', 404); }
  /* Skrive i SMS og dokumentasjonen. Master Admin endrer ikke SMS-dataene (firøyneprinsippet). Lesetilgang og MLFM skriver ikke. */
  public static function kanSkrive(array $u, string $aid): bool { return in_array($u['rolle'], ['mgmt', 'user'], true) && self::har($u, $aid); }
  public static function krevSkrive(array $u, string $aid): void { if (in_array($u['rolle'], ['reader', 'mlfm'], true)) nekt('Du har bare lesetilgang.'); if (!self::kanSkrive($u, $aid)) nekt('Du har ikke tilgang til å endre data på denne landingsplassen.'); if (!Landingsplasser::finnes($aid)) feil('not_found', 'Landingsplassen finnes ikke.', 404); }
  public static function krevAdmin(array $u): void { if ($u['rolle'] !== 'admin') nekt('Bare Master Admin kan gjøre dette.'); }

  /* Brukeradministrasjon (v.19 UserScope). */
  public static function innenfor(array $me, array $ids): bool { if (!$ids) return false; foreach ($ids as $a) if (!self::har($me, $a)) return false; return true; }
  public static function administrerbar(array $me, array $t): bool { return $me['rolle'] === 'admin' || (self::isSmUser($me) && $t['rolle'] !== 'admin' && $t['rolle'] !== 'mlfm' && self::innenfor($me, $t['airportIds'])); }
  public static function kanOpprette(array $me): bool { return $me['rolle'] === 'admin' || self::isSmUser($me) || self::orgAll($me) || self::isLeader($me); }
  public static function roller(array $me): array { return $me['rolle'] === 'admin' ? Brukere::ROLLER : (self::isSmUser($me) || self::orgAll($me) ? ['mgmt', 'user', 'reader'] : ['user']); }
  public static function sjekkTildeling(array $me, string $rolle, array $aids): void {
    if (!self::kanOpprette($me)) nekt('Du har ikke tilgang til brukeradministrasjon.');
    if (!in_array($rolle, self::roller($me), true)) nekt('Du kan ikke tildele denne tilgangen.');
    if ($me['rolle'] !== 'admin' && !self::innenfor($me, $aids)) nekt('Velg minst én landingsplass. Du kan bare gi tilgang til dine egne landingsplasser.');
  }
}
