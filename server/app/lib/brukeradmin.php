<?php
/* Brukeradministrasjon på serveren. Samme regler som i utgaven på Begrenset system (FolderAuth.admin*, UserScope):
   Master Admin administrerer alle. Safety Manager administrerer brukere på egne landingsplasser. Ledelsen, Full SMS-meny og avdelingsledere
   kan opprette brukere, men ikke endre tilgang, deaktivere eller slette. Ingen egenregistrering.
   Nye brukere får et midlertidig passord som vises én gang for den som oppretter dem, og setter opp tofaktor ved første innlogging. */
declare(strict_types=1);

final class Brukeradmin {
  private static function epost(string $e): string {
    $e = mb_strtolower(trim($e));
    if (!filter_var($e, FILTER_VALIDATE_EMAIL) || mb_strlen($e) > 190) feil('invalid', 'Skriv en gyldig e-postadresse. Den brukes til innlogging.');
    return $e;
  }
  private static function aids($rolle, $liste): array {
    if (!in_array($rolle, ['mgmt', 'user', 'reader'], true)) return [];
    $out = []; foreach ((array)$liste as $a) { if (!is_string($a) || !Landingsplasser::finnes($a)) feil('invalid', 'Ukjent landingsplass.'); $out[] = $a; }
    return array_values(array_unique($out));
  }
  private static function maal(array $me, string $id): array {
    $t = Brukere::hent($id); if (!$t) feil('not_found', 'Brukeren finnes ikke.', 404);
    if (!Tilgang::administrerbar($me, $t)) nekt('Du kan bare administrere brukere på dine egne landingsplasser.');
    return $t;
  }
  private static function aktiveAdmin(): int { return (int)Db::verdi("SELECT COUNT(*) FROM brukere WHERE rolle='admin' AND disabled=0"); }

  /* Ledelsesroller per plass (K2): [plass => [funksjoner]] etter endringen.
     funcsAt = {plass: [...]} setter rollene per plass. funcsAirport = plass setter funcs på den ene plassen.
     Uten noen av dem gjelder funcs alle plassene der den som endrer, kan sette roller (som før 1.5.0).
     Bare Master Admin og Safety Manager på plassen kan endre rollene der. */
  private static function rolleplan(array $me, string $rolle, $b, array $aids, ?array $t): array {
    $for = $t ? ($t['funcsAt'] ?? []) : [];
    $kan = fn($a) => $me['rolle'] === 'admin' || Tilgang::adminAt($me, $a);
    $plan = [];
    foreach ($aids as $a) $plan[$a] = $rolle === 'mgmt' ? array_values($for[$a] ?? []) : [];
    if ($rolle !== 'mgmt') return $plan;
    $fa = felt($b, 'funcsAt'); $fp = felt($b, 'funcsAirport');
    if (er_obj($fa)) { foreach (get_object_vars($fa) as $a => $f) { if (!isset($plan[$a])) feil('invalid', 'Roller kan bare gis på landingsplasser personen har tilgang til.'); $plan[$a] = Brukere::rensFuncs('mgmt', $f); } }
    elseif (is_string($fp) && $fp !== '') { if (isset($plan[$fp])) $plan[$fp] = Brukere::rensFuncs('mgmt', felt($b, 'funcs', [])); }
    elseif (is_array(felt($b, 'funcs'))) { $f = Brukere::rensFuncs('mgmt', felt($b, 'funcs', [])); foreach ($aids as $a) if ($kan($a)) $plan[$a] = $f; }
    $ny = false;
    foreach ($plan as $a => $f) {
      $g = array_values($for[$a] ?? []); sort($g); $n = $f; sort($n);
      if ($g !== $n && !$kan($a)) nekt('Bare Master Admin, Safety Manager og administratoren for operatøren kan endre ledelsesrollene på plassen.');
      if (in_array('opadm', $g, true) !== in_array('opadm', $n, true) && $me['rolle'] !== 'admin') nekt('Bare Master Admin utpeker administratoren for operatøren.');
      if (array_diff($n, $g)) $ny = true;
    }
    /* K10: en rolle registreres med henvisning til dokumentet der den er utpekt (manual, utnevnelse eller bestilling). */
    if ($ny && trim((string)felt($b, 'henvisning', '')) === '') feil('invalid', 'Skriv hvilket dokument rollen er utpekt i, for eksempel «Flyplassmanual kap. 1.3».');
    return $plan;
  }
  private static function lagreRoller(string $id, array $plan, array $me, $b): void {
    $info = ['henvisning' => (string)felt($b, 'henvisning', '')];
    foreach ($plan as $a => $f) Roller::sett($id, $a, $f, $me, $info);
    Roller::rydd($id);
  }
  private static function samlet(array $plan): array { $o = []; foreach ($plan as $f) foreach ($f as $x) $o[$x] = true; $o = array_keys($o); sort($o); return $o; }

  public static function liste(array $me): array {
    if (!Tilgang::kanOpprette($me) && $me['rolle'] !== 'admin') nekt('Du har ikke tilgang til brukeradministrasjon.');
    $seAlle = $me['rolle'] === 'admin' || Tilgang::isUserAdmin($me) || Tilgang::orgAll($me) || Tilgang::isLeader($me);
    $vis = array_values(array_filter(Brukere::alle(), fn($x) => $x['id'] === $me['id'] || Tilgang::administrerbar($me, $x) || ($seAlle && in_array($x['rolle'], ['mgmt', 'user', 'reader'], true) && array_intersect($x['airportIds'], $me['airportIds']))));
    usort($vis, fn($a, $b) => strcoll($a['navn'], $b['navn']));
    $ids = array_column($vis, 'id');
    return ['users' => array_map([Brukere::class, 'pub'], $vis), 'authMode' => 'local', 'minLength' => Innlogging::MIN,
      'audit' => Logg::liste(100, $me['rolle'] === 'admin' ? null : $ids)];
  }

  public static function opprett(array $me, $b): array {
    $epost = self::epost((string)felt($b, 'email', felt($b, 'username', '')));
    $rolle = (string)felt($b, 'role', ''); if (!in_array($rolle, Brukere::ROLLER, true)) feil('invalid', 'Ugyldig rolle.');
    $aids = self::aids($rolle, felt($b, 'airportIds', []));
    Tilgang::sjekkTildeling($me, $rolle, $aids);
    $plan = self::rolleplan($me, $rolle, $b, $aids, null); $funcs = self::samlet($plan);
    if (Brukere::hentEpost($epost)) feil('exists', 'E-postadressen er allerede i bruk.', 409);
    $navn = trim((string)felt($b, 'name', '')) ?: $epost; if (mb_strlen($navn) > 190) feil('invalid', 'Navnet er for langt.');
    $id = ny_id('u');
    Rollekombinasjoner::sjekkFuncs($me, ['id' => $id], $plan);
    $pw = Innlogging::midlertidig();
    Db::tx(function () use ($id, $epost, $navn, $rolle, $funcs, $pw, $me, $aids, $plan, $b) {
      Db::q('INSERT INTO brukere (id, epost, navn, rolle, funcs, pw_hash, must_change, created_at, created_by) VALUES (?,?,?,?,?,?,1,?,?)', [$id, $epost, $navn, $rolle, J($funcs), Innlogging::hash($pw), naa(), $me['id']]);
      Brukere::settTilgang($id, $aids);
      self::lagreRoller($id, $plan, $me, $b);
    });
    Logg::skriv('user.create', 'users', $id, ['epost' => $epost, 'role' => $rolle, 'airportIds' => $aids, 'funcsAt' => $plan, 'henvisning' => (string)felt($b, 'henvisning', '')], $me);
    /* K14 (1.9.0): med e-post satt opp får brukeren en engangslenke (48 timer) i stedet for et midlertidig passord som må gis videre. */
    $u = Brukere::hent($id); if (Invitasjon::lag($u, $me)) return ['user' => Brukere::pub($u), 'invited' => $u['epost']];
    return ['user' => Brukere::pub($u), 'tempPassword' => $pw];
  }

  public static function endre(array $me, string $id, $b): array {
    $t = self::maal($me, $id);
    /* Full SMS-meny settes av Safety Manager, uten å røre resten av brukeren. */
    if (property_exists($b, 'full') && !property_exists($b, 'role')) {
      if ($me['rolle'] !== 'admin' && !Tilgang::isSmUser($me)) nekt('Bare Safety Manager gir full SMS-meny.');
      $f = er_obj($b->full) && felt($b->full, 'on') ? (object)['on' => true, 'from' => (string)felt($b->full, 'from', ''), 'to' => (string)felt($b->full, 'to', '')] : null;
      Db::q('UPDATE brukere SET full_meny=? WHERE id=?', [$f ? J($f) : null, $id]);
      Logg::skriv('user.update', 'users', $id, ['full' => $f], $me);
      return ['user' => Brukere::pub(Brukere::hent($id))];
    }
    $rolle = (string)felt($b, 'role', ''); if (!in_array($rolle, Brukere::ROLLER, true)) feil('invalid', 'Ugyldig rolle.');
    $aids = self::aids($rolle, felt($b, 'airportIds', []));
    $av = felt($b, 'disabled'); $deaktiver = $av === true && !$t['disabled'];
    if ($me['rolle'] !== 'admin' && $id === $me['id']) { $s1 = $aids; sort($s1); $s2 = $t['airportIds']; sort($s2); if ($rolle !== $t['rolle'] || $s1 !== $s2 || $av === true) feil('self', 'Du kan ikke endre din egen tilgang eller dine landingsplasser. Kontakt Master Admin.', 403); }
    Tilgang::sjekkTildeling($me, $rolle, $aids);
    if ($t['rolle'] === 'admin' && !$t['disabled'] && ($rolle !== 'admin' || $deaktiver) && self::aktiveAdmin() <= 1) feil('last_admin', 'Kan ikke fjerne eller deaktivere den siste Master Admin.', 409);
    if ($deaktiver && $id === $me['id']) feil('self', 'Du kan ikke deaktivere deg selv.', 403);
    $plan = self::rolleplan($me, $rolle, $b, $aids, $t); $funcs = self::samlet($plan);
    Rollekombinasjoner::sjekkFuncs($me, $t, $plan);
    Db::tx(function () use ($id, $rolle, $funcs, $av, $aids, $plan, $me, $b) {
      Db::q('UPDATE brukere SET rolle=?, funcs=?' . (is_bool($av) ? ', disabled=' . ($av ? 1 : 0) : '') . ' WHERE id=?', [$rolle, J($funcs), $id]);
      Brukere::settTilgang($id, $aids);
      self::lagreRoller($id, $plan, $me, $b);
    });
    Logg::skriv('user.update', 'users', $id, ['epost' => $t['epost'], 'role' => $rolle, 'airportIds' => $aids, 'funcsAt' => $plan, 'disabled' => $av, 'henvisning' => (string)felt($b, 'henvisning', '')], $me);
    return ['user' => Brukere::pub(Brukere::hent($id))];
  }

  public static function nyttPassord(array $me, string $id): array {
    self::maal($me, $id); if ($id === $me['id']) feil('self', 'Bruk «Bytt passord» for å endre ditt eget passord.', 403);
    $pw = Innlogging::midlertidig();
    Db::q('UPDATE brukere SET pw_hash=?, must_change=1, failed=0, locked_until=0 WHERE id=?', [Innlogging::hash($pw), $id]);
    Logg::skriv('password.reset', 'users', $id, null, $me);
    $u = Brukere::hent($id); if ($u && Invitasjon::lag($u, $me)) return ['invited' => $u['epost']];
    return ['tempPassword' => $pw];
  }
  /* Tapt autentiseringsapp: Master Admin eller Safety Manager nullstiller. Brukeren setter opp tofaktor på nytt ved neste innlogging. */
  public static function nullstillTofaktor(array $me, string $id): array {
    self::maal($me, $id); if ($id === $me['id']) feil('self', 'Be en annen Master Admin eller Safety Manager nullstille tofaktor for deg.', 403);
    Db::q('UPDATE brukere SET totp_secret=NULL, totp_last=0 WHERE id=?', [$id]);
    Logg::skriv('totp.reset', 'users', $id, null, $me);
    return ['ok' => true];
  }
  public static function slett(array $me, string $id): array {
    $t = self::maal($me, $id);
    if ($id === $me['id']) feil('self', 'Du kan ikke slette deg selv.', 403);
    if ($t['rolle'] === 'admin' && !$t['disabled'] && self::aktiveAdmin() <= 1) feil('last_admin', 'Kan ikke slette den siste Master Admin.', 409);
    Db::tx(function () use ($id) { Db::q('DELETE FROM tilgang WHERE bruker_id=?', [$id]); Roller::rydd($id); Db::q('DELETE FROM brukere WHERE id=?', [$id]); });
    Logg::skriv('user.delete', 'users', $id, ['epost' => $t['epost']], $me);
    return ['ok' => true];
  }

  /* Ansatte per landingsplass, slik portalen og SMS trenger dem (navn, funksjoner). Bare for landingsplassene brukeren ser. */
  public static function stab(array $me): array {
    $staff = []; $contacts = []; $admins = 0;
    foreach (Brukere::alle() as $u) {
      if ($u['rolle'] === 'admin' && !$u['disabled']) $admins++;
      if ($u['disabled'] || !in_array($u['rolle'], ['mgmt', 'user', 'reader'], true)) continue;
      foreach ($u['airportIds'] as $a) {
        if ($me['rolle'] !== 'admin' && !Tilgang::har($me, $a)) continue;
        $funcs = Roller::paa($u, $a);
        $staff[$a][] = ['id' => $u['id'], 'name' => $u['navn'], 'username' => $u['epost'], 'role' => $u['rolle'], 'funcs' => $funcs, 'full' => Tilgang::hasFull($u)];
        if (in_array('smgr', $funcs, true)) $contacts[$a][] = $u['navn'];
      }
    }
    return ['staff' => (object)$staff, 'contacts' => (object)$contacts, 'admins' => $me['rolle'] === 'admin' ? $admins : null];
  }
}
