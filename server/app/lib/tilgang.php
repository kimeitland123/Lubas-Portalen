<?php
/* Tilgang: hvem som får lese og skrive hva. All lesing og skriving i API-et går gjennom funksjonene her.
   Reglene er de samme som i utgaven på Begrenset system (v.19: modCanEdit, UserScope, isSmUser), men sjekkes på serveren. */
declare(strict_types=1);

final class Brukere {
  /* Myndighetene bruker ikke portalen. En bruker med en rolle som ikke står her (for eksempel en eldre rolle), får ingen data. */
  /* 1.115.0 (SaaS-modellen, Liam 15.12.2026): admin er Driftsadministrator (EitlandGruppen). topadm er Top-administrator, kundens øverste administrator. */
  const ROLLER = ['admin', 'topadm', 'mgmt', 'user', 'reader'];
  /* Ledelsesfunksjoner. am og cmm er EASA-rollene ansvarlig leder (Accountable Manager) og leder for samsvarsovervåking (Compliance Monitoring Manager). Navnene følger beslutningen 11.12.2026: norsk navn først, EASA-navnet i parentes. */
  const FUNCS = ['smgr' => 'Safety Manager', 'lpsjef' => 'Landingsplassjef', 'am' => 'Ansvarlig leder (Accountable Manager)', 'cmm' => 'Leder for samsvarsovervåking (Compliance Monitoring Manager)', 'opadm' => 'Administrator', 'ops' => 'Leder for operative tjenester (Operational Services Manager)', 'mnt' => 'Leder for vedlikehold (Maintenance Manager)', 'trm' => 'Opplæringsleder (Training Manager)', 'lpt' => 'Leder for plasstjenesten', 'el' => 'Leder for elektrotjenesten', 'lbr' => 'Leder for brann og redning'];
  private static array $cache = [];

  /* $tilgang og $roller er lest på forhånd av alle(), så listen over brukere ikke gir to spørringer per bruker (gjennomgang 13.12.2026). */
  private static function fyll(?array $r, ?array $tilgang = null, ?array $roller = null): ?array {
    if (!$r) return null;
    $r['funcs'] = JD($r['funcs']) ?: []; $r['full_meny'] = JD($r['full_meny']);
    foreach (['must_change', 'disabled', 'owner'] as $k) $r[$k] = (bool)$r[$k];
    /* Kunden en Top-administrator hører til (migrasjon 18). Tom for alle andre. */
    $r['kunde'] = $r['rolle'] === 'topadm' ? (string)($r['kunde_id'] ?? '') : '';
    $r['airportIds'] = $tilgang !== null ? ($tilgang[$r['id']] ?? []) : array_column(Db::rader('SELECT landingsplass_id FROM tilgang WHERE bruker_id=? ORDER BY landingsplass_id', [$r['id']]), 'landingsplass_id');
    $r['funcsAt'] = Roller::perPlass($r, $roller !== null ? ($roller[$r['id']] ?? []) : null);
    return $r;
  }
  public static function hent(string $id): ?array { return self::fyll(Db::rad('SELECT * FROM brukere WHERE id=?', [$id])); }
  public static function hentEpost(string $e): ?array { return self::fyll(Db::rad('SELECT * FROM brukere WHERE epost=?', [mb_strtolower(trim($e))])); }
  public static function alle(): array {
    $tilgang = []; foreach (Db::rader('SELECT bruker_id, landingsplass_id FROM tilgang ORDER BY bruker_id, landingsplass_id') as $t) $tilgang[$t['bruker_id']][] = $t['landingsplass_id'];
    $roller = null; if (Roller::tabell()) { $roller = []; foreach (Db::rader('SELECT bruker_id, landingsplass_id, funksjon, fra, til FROM roller ORDER BY bruker_id, landingsplass_id, funksjon') as $t) $roller[$t['bruker_id']][] = $t; }
    $out = []; foreach (Db::rader('SELECT * FROM brukere') as $r) { $u = self::fyll($r, $tilgang, $roller); $out[$u['id']] = $u; } return $out;
  }
  public static function rensFuncs(string $rolle, $f): array { if ($rolle !== 'mgmt' || !is_array($f)) return []; return array_values(array_unique(array_filter($f, fn($x) => is_string($x) && isset(self::FUNCS[$x])))); }
  /* Det nettleseren får vite om en bruker. Aldri passord-hash eller tofaktornøkkel. */
  public static function pub(array $u): array {
    return ['id' => $u['id'], 'username' => $u['epost'], 'name' => $u['navn'], 'email' => $u['epost'], 'phone' => $u['telefon'] ?? null, 'role' => $u['rolle'], 'airportIds' => $u['airportIds'] ?? [],
      'funcs' => self::rensFuncs($u['rolle'], $u['funcs']), 'funcsAt' => (object)($u['funcsAt'] ?? []), 'full' => $u['full_meny'], 'createdAt' => $u['created_at'], 'lastLogin' => $u['last_login'], 'prevLogin' => $u['prev_login'],
      'mustChange' => (bool)$u['must_change'], 'mailNotify' => !array_key_exists('varsel_epost', $u) || (bool)$u['varsel_epost'], 'mailPrefs' => in_array($u['rolle'], ['admin', 'topadm'], true) ? null : Varslinger::valg($u), 'start' => Startside::les($u), 'disabled' => (bool)$u['disabled'], 'lockedUntil' => (int)$u['locked_until'], 'totp' => !empty($u['totp_secret']), 'owner' => (bool)$u['owner'],
      'kunde' => ($u['kunde'] ?? '') !== '' ? $u['kunde'] : null, 'kundePlasser' => Tilgang::kundePlasser($u)];
  }
  public static function settTilgang(string $uid, array $aids): void {
    Db::q('DELETE FROM tilgang WHERE bruker_id=?', [$uid]);
    foreach (array_unique($aids) as $a) Db::q('INSERT INTO tilgang (bruker_id, landingsplass_id) VALUES (?,?)', [$uid, $a]);
  }
}

/* Ledelsesroller per person og plass (LuBaS 1.5.0, K2). En rolle gjelder bare på plassen den er registrert for.
   brukere.funcs fylles fortsatt med alle plassenes roller samlet, så forrige versjon virker med databasen. */
final class Roller {
  private static ?bool $finnes = null;
  public static function tabell(): bool {
    if (self::$finnes === null) { try { Db::verdi('SELECT 1 FROM roller LIMIT 1'); self::$finnes = true; } catch (Throwable $e) { self::$finnes = false; } }
    return self::$finnes;
  }
  /* Rollene som gjelder i dag: [plass => [funksjoner]]. Bare ledelsen (mgmt) har roller. */
  /* $rader: personens rader i roller, når de er lest på forhånd (Brukere::alle). */
  public static function perPlass(array $u, ?array $rader = null): array {
    if ($u['rolle'] !== 'mgmt') return [];
    if (!self::tabell()) { $f = Brukere::rensFuncs('mgmt', $u['funcs']); $o = []; foreach ($u['airportIds'] ?? [] as $a) $o[$a] = $f; return $o; }
    $t = idag(); $o = [];
    foreach ($rader ?? Db::rader('SELECT landingsplass_id, funksjon, fra, til FROM roller WHERE bruker_id=? ORDER BY landingsplass_id, funksjon', [$u['id']]) as $r) {
      if (!in_array($r['landingsplass_id'], $u['airportIds'] ?? [], true) || !isset(Brukere::FUNCS[$r['funksjon']])) continue;
      if (($r['fra'] ?? '') !== '' && $r['fra'] > $t) continue;
      if (($r['til'] ?? '') !== '' && $r['til'] < $t) continue;
      $o[$r['landingsplass_id']][] = $r['funksjon'];
    }
    return $o;
  }
  public static function paa(?array $u, string $aid): array { if (!$u) return []; return array_values(array_unique(($u['funcsAt'] ?? self::perPlass($u))[$aid] ?? [])); }
  /* Rollene på én plass for en person, med detaljer (fra, til, henvisning). */
  public static function detaljer(string $uid, string $aid): array {
    if (!self::tabell()) return [];
    return Db::rader('SELECT funksjon, fra, til, henvisning, registrert_av, registrert_at FROM roller WHERE bruker_id=? AND landingsplass_id=? ORDER BY funksjon', [$uid, $aid]);
  }
  private static function igaar(): string { return idag(-1); }
  private static function aktiv(array $r): bool { $t = idag(); return (($r['fra'] ?? '') === '' || $r['fra'] <= $t) && (($r['til'] ?? '') === '' || $r['til'] >= $t); }
  /* Setter rollene til en person på én plass. En rolle som tas bort, får til-dato i går. Ingenting slettes, så historikken står. */
  public static function sett(string $uid, string $aid, array $funcs, ?array $me, array $info = []): void {
    if (!self::tabell()) return;
    $funcs = array_values(array_unique(array_filter($funcs, fn($x) => is_string($x) && isset(Brukere::FUNCS[$x]))));
    $rader = []; foreach (Db::rader('SELECT funksjon, fra, til FROM roller WHERE bruker_id=? AND landingsplass_id=?', [$uid, $aid]) as $r) $rader[$r['funksjon']] = $r;
    $henv = mb_substr(trim((string)($info['henvisning'] ?? '')), 0, 300);
    foreach ($rader as $f => $r) if (self::aktiv($r) && !in_array($f, $funcs, true)) Db::q('UPDATE roller SET til=? WHERE bruker_id=? AND landingsplass_id=? AND funksjon=?', [self::igaar(), $uid, $aid, $f]);
    foreach ($funcs as $f) {
      if (isset($rader[$f]) && self::aktiv($rader[$f])) { if ($henv !== '') Db::q('UPDATE roller SET henvisning=? WHERE bruker_id=? AND landingsplass_id=? AND funksjon=?', [$henv, $uid, $aid, $f]); continue; }
      if (isset($rader[$f])) Db::q('UPDATE roller SET fra=?, til=NULL, henvisning=?, registrert_av=?, registrert_at=? WHERE bruker_id=? AND landingsplass_id=? AND funksjon=?', [idag(), $henv !== '' ? $henv : null, $me['id'] ?? null, naa(), $uid, $aid, $f]);
      else Db::q('INSERT INTO roller (bruker_id, landingsplass_id, funksjon, fra, henvisning, registrert_av, registrert_at) VALUES (?,?,?,?,?,?,?)', [$uid, $aid, $f, idag(), $henv !== '' ? $henv : null, $me['id'] ?? null, naa()]);
    }
  }
  /* Avslutter roller på plasser personen ikke lenger har tilgang til, og fyller brukere.funcs med de aktive rollene samlet. */
  public static function rydd(string $uid): void {
    if (!self::tabell()) return;
    $aids = array_column(Db::rader('SELECT landingsplass_id FROM tilgang WHERE bruker_id=?', [$uid]), 'landingsplass_id');
    $alle = [];
    foreach (Db::rader('SELECT landingsplass_id, funksjon, fra, til FROM roller WHERE bruker_id=?', [$uid]) as $r) {
      if (!self::aktiv($r)) continue;
      if (!in_array($r['landingsplass_id'], $aids, true)) { Db::q('UPDATE roller SET til=? WHERE bruker_id=? AND landingsplass_id=? AND funksjon=?', [self::igaar(), $uid, $r['landingsplass_id'], $r['funksjon']]); continue; }
      $alle[$r['funksjon']] = true;
    }
    $alle = array_keys($alle); sort($alle); Db::q('UPDATE brukere SET funcs=? WHERE id=?', [J($alle), $uid]);
  }
}

final class Tilgang {
  public static function har(array $u, string $aid): bool { return in_array($aid, $u['airportIds'] ?? [], true); }
  public static function hasFull(?array $u): bool { if (!$u || !$u['full_meny']) return false; $f = $u['full_meny']; return felt($f, 'on') !== false && i_periode($f); }
  public static function isMgmt(?array $u): bool { return $u && ($u['rolle'] === 'mgmt' || count(Brukere::rensFuncs($u['rolle'], $u['funcs'])) > 0); }
  /* Ledelsen på én plass: tilgangen «ledelse» og tilgang til plassen. Rollene (Safety Manager osv.) sjekkes med Roller::paa. */
  public static function isMgmtAt(?array $u, string $aid): bool { return $u && $u['rolle'] === 'mgmt' && self::har($u, $aid); }
  /* 1.116.0 (Liam 15.12.2026): Ledelse skriver i SMS ut fra en rolle på plassen. Ledelse uten rolle leser alt, men endrer bare det som er tildelt.
     Administrator er en fullmakt og gir ikke skriverett i SMS alene. */
  public static function lederrolleAt(?array $u, string $aid): bool { return self::isMgmtAt($u, $aid) && (bool)array_diff(Roller::paa($u, $aid), ['opadm']); }
  /* Stedfortreder for en ledelsesfunksjon står i SMS-registeret (deputies, deputiesP). */
  public static function stedfortreder(string $uid, string $func, $reg): bool {
    if (!$reg) return false; $d = felt(felt($reg, 'deputies'), $func); return $d === $uid && i_periode(felt(felt($reg, 'deputiesP'), $func));
  }
  public static function smAt(?array $u, string $aid, $reg = false): bool {
    if (!$u || !in_array($u['rolle'], ['mgmt', 'user'], true) || !self::har($u, $aid)) return false;
    if (in_array('smgr', Roller::paa($u, $aid), true)) return true;
    if ($reg === false) $reg = SmsLager::innstillinger($aid); /* K18: bare innstillingene, ikke hele SMS-et */
    return self::stedfortreder($u['id'], 'smgr', $reg);
  }
  public static function isSmUser(?array $u): bool { if (!$u) return false; foreach ($u['airportIds'] as $a) if (self::smAt($u, $a)) return true; return false; }
  /* K10 og rollemodellen (Liam 14.12.2026, LuBaS 1.111.0): Administrator er en fullmakt på plassen, ikke en rolle i SMS. Administrator styrer brukere,
     avdelinger, fagområder, roller og stedfortredere. Safety Manager har bare SMS-oppgavene, med mindre personen også er Administrator.
     Migrasjon 017 ga alle som var Safety Manager, fullmakten, så ingen mistet noe ved overgangen. Administrator ser ikke fortrolige felt. */
  public static function adminAt(?array $u, string $aid): bool { return $u && $u['rolle'] === 'mgmt' && self::har($u, $aid) && in_array('opadm', Roller::paa($u, $aid), true); }
  public static function isUserAdmin(?array $u): bool { if (!$u) return false; foreach ($u['airportIds'] as $a) if (self::adminAt($u, $a)) return true; return false; }
  public static function lederAt(?array $u, string $aid, $reg = false): bool {
    if (!$u || !self::har($u, $aid)) return false; $depts = $reg === false ? SmsLager::samling($aid, 'depts') : (array)felt($reg, 'depts', []); if (!$depts) return false; $t = idag(); /* K18: bare avdelingene */
    foreach ($depts as $d) {
      if (felt($d, 'mgmt')) continue;
      if (felt($d, 'leader') === $u['id']) return true;
      if (felt($d, 'deputy') === $u['id'] && ((string)felt($d, 'deputyFrom', '') === '' || felt($d, 'deputyFrom') <= $t) && ((string)felt($d, 'deputyTo', '') === '' || felt($d, 'deputyTo') >= $t)) return true;
    }
    return false;
  }
  public static function isLeader(?array $u): bool { if (!$u) return false; foreach ($u['airportIds'] as $a) if (self::lederAt($u, $a)) return true; return false; }
  public static function orgAll(?array $u): bool { return $u && ($u['rolle'] === 'admin' || self::isMgmt($u) || self::hasFull($u)); }

  /* Lese data fra en landingsplass (SMS, dokumentasjon, filer). Driftsadministrator har ikke innsyn i innholdet (UI-punkt 1). */
  public static function kanLese(array $u, string $aid): bool { return (in_array($u['rolle'], ['mgmt', 'user', 'reader'], true) && self::har($u, $aid)); }
  public static function krevLese(array $u, string $aid): void { if (!self::kanLese($u, $aid)) nekt('Du har ikke tilgang til denne landingsplassen.'); if (!Landingsplasser::finnes($aid)) feil('not_found', 'Landingsplassen finnes ikke.', 404); }
  /* Skrive i SMS og dokumentasjonen. Driftsadministrator endrer ikke SMS-dataene (firøyneprinsippet). Lesetilgang skriver ikke. */
  public static function kanSkrive(array $u, string $aid): bool { return in_array($u['rolle'], ['mgmt', 'user'], true) && self::har($u, $aid); }
  public static function krevSkrive(array $u, string $aid): void { if ($u['rolle'] === 'reader') nekt('Du har bare lesetilgang.'); if (!self::kanSkrive($u, $aid)) nekt('Du har ikke tilgang til å endre data på denne landingsplassen.'); if (!Landingsplasser::finnes($aid)) feil('not_found', 'Landingsplassen finnes ikke.', 404); }
  /* Top-administrator (1.115.0): kundens øverste administrator. Administrerer brukere og roller på alle landingsplassene til kunden sin,
     men har ikke tilgang til innholdet (SMS, dokumentasjon, samsvar). Får aldri noe fra andre kunder. */
  public static function topAt(?array $u, string $aid): bool {
    if (!$u || $u['rolle'] !== 'topadm' || ($u['kunde'] ?? '') === '') return false;
    $a = Landingsplasser::hent($aid); return $a !== null && Landingsplasser::kunde($a) === $u['kunde'];
  }
  public static function kundePlasser(array $u): array {
    if ($u['rolle'] !== 'topadm' || ($u['kunde'] ?? '') === '') return [];
    $o = []; foreach (Landingsplasser::alle() as $id => $a) if (Landingsplasser::kunde($a) === $u['kunde']) $o[] = (string)$id;
    return $o;
  }
  public static function topPaaAlle(array $me, array $ids): bool { if (!$ids) return false; foreach ($ids as $a) if (!self::topAt($me, (string)$a)) return false; return true; }
  public static function krevAdmin(array $u): void { if ($u['rolle'] !== 'admin') nekt('Bare Driftsadministrator kan gjøre dette.'); }

  /* Brukeradministrasjon (v.19 UserScope). */
  public static function innenfor(array $me, array $ids): bool { if (!$ids) return false; foreach ($ids as $a) if (!self::har($me, $a)) return false; return true; }
  /* Administrator administrerer brukere bare på plasser der vedkommende selv er Administrator (K2). */
  public static function smPaaAlle(array $me, array $ids): bool { if (!$ids) return false; foreach ($ids as $a) if (!self::adminAt($me, $a)) return false; return true; }
  public static function administrerbar(array $me, array $t): bool {
    if ($me['rolle'] === 'admin') return true;
    if (!in_array($t['rolle'], ['mgmt', 'user', 'reader'], true)) return false;
    if ($me['rolle'] === 'topadm') return self::topPaaAlle($me, $t['airportIds']);
    return self::isUserAdmin($me) && self::smPaaAlle($me, $t['airportIds']);
  }
  /* Rollemodellen (1.111.0): bare Driftsadministrator og Administrator oppretter brukere. Før kunne også ledelsen, Full SMS-meny og avdelingsledere det. */
  public static function kanOpprette(array $me): bool { return $me['rolle'] === 'admin' || ($me['rolle'] === 'topadm' && ($me['kunde'] ?? '') !== '') || self::isUserAdmin($me); }
  public static function roller(array $me): array { return $me['rolle'] === 'admin' ? Brukere::ROLLER : (self::kanOpprette($me) ? ['mgmt', 'user', 'reader'] : []); }
  public static function sjekkTildeling(array $me, string $rolle, array $aids): void {
    if (!self::kanOpprette($me)) nekt('Du har ikke tilgang til brukeradministrasjon.');
    if (!in_array($rolle, self::roller($me), true)) nekt('Du kan ikke tildele denne tilgangen.');
    if ($me['rolle'] === 'admin') return;
    if ($me['rolle'] === 'topadm') { if (!self::topPaaAlle($me, $aids)) nekt('Velg minst én landingsplass. Du kan bare gi tilgang til landingsplassene til kunden din.'); return; }
    if (!self::innenfor($me, $aids)) nekt('Velg minst én landingsplass. Du kan bare gi tilgang til dine egne landingsplasser.');
  }
}
