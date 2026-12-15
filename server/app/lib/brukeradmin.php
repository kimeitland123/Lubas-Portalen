<?php
/* Brukeradministrasjon på serveren. Samme regler som i utgaven på Begrenset system (FolderAuth.admin*, UserScope):
   Driftsadministrator administrerer alle. Safety Manager administrerer brukere på egne landingsplasser. Ledelsen, Full SMS-meny og avdelingsledere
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
  /* 1.115.0: kunden til en Top-administrator. Bare Driftsadministrator gir tilgangsnivået (Tilgang::roller), og kunden må finnes. */
  private static function kunde(string $rolle, $b): ?string {
    if ($rolle !== 'topadm') return null;
    $k = (string)felt($b, 'kunde', ''); if ($k === '' || !Kunder::finnes($k)) feil('invalid', 'Velg kunden Top-administratoren hører til.');
    return $k;
  }
  private static function aktiveAdmin(): int { return (int)Db::verdi("SELECT COUNT(*) FROM brukere WHERE rolle='admin' AND disabled=0"); }

  /* Ledelsesroller per plass (K2): [plass => [funksjoner]] etter endringen.
     funcsAt = {plass: [...]} setter rollene per plass. funcsAirport = plass setter funcs på den ene plassen.
     Uten noen av dem gjelder funcs alle plassene der den som endrer, kan sette roller (som før 1.5.0).
     Bare Driftsadministrator og Administrator på plassen kan endre rollene der. */
  private static function rolleplan(array $me, string $rolle, $b, array $aids, ?array $t): array {
    $for = $t ? ($t['funcsAt'] ?? []) : [];
    $kan = fn($a) => $me['rolle'] === 'admin' || Tilgang::topAt($me, (string)$a) || Tilgang::adminAt($me, $a);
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
      if ($g !== $n && !$kan($a)) nekt('Bare Driftsadministrator og Administrator på plassen kan endre ledelsesrollene.');
      /* 1.26.0 (Liam 12.12.2026): Administrator er en funksjon som gis til den som er ansvarlig for systemet, eller flere.
         Driftsadministrator og en administrator på plassen kan gi den videre, for eksempel til Landingsplassjef. */
      if (in_array('opadm', $g, true) !== in_array('opadm', $n, true) && $me['rolle'] !== 'admin' && !Tilgang::topAt($me, (string)$a) && !in_array('opadm', Roller::paa($me, $a), true)) nekt('Bare Driftsadministrator og en administrator på plassen kan gi eller ta bort funksjonen Administrator.');
      if (array_diff($n, $g)) $ny = true;
    }
    /* Pilottest 14.12.2026: profilen styrer rollene (prosjektgrunnlaget). Ansvarlig leder finnes bare på EASA- og BSL-plasser,
       leder for samsvarsovervåking bare på EASA-plasser. Portalen viser dem ikke ellers, og serveren stopper det samme. Bare nye roller stoppes. */
    foreach ($plan as $a => $f) {
      $p = Landingsplasser::profil(Landingsplasser::hent((string)$a)); $navn = (string)(felt(Landingsplasser::hent((string)$a), 'name') ?: $a);
      $nye = array_diff($f, array_values($for[$a] ?? []));
      if (in_array('cmm', $nye, true) && !$p['easa']) feil('invalid', "Leder for samsvarsovervåking (Compliance Monitoring Manager) finnes bare på EASA-sertifiserte plasser. $navn er ikke EASA-sertifisert.");
      if (in_array('am', $nye, true) && !$p['easa'] && !$p['bsl']) feil('invalid', "Ansvarlig leder finnes bare på EASA-sertifiserte plasser og plasser med nasjonal godkjenning (BSL). På $navn er landingsplassjefen øverste leder (forskriften § 6).");
      /* Rollemodellen 14.12.2026 (Liam): de utpekte lederne i ADR.OR.D.015(b) og opplæringslederen finnes bare på EASA-plasser.
         Lederne for plasstjenesten, elektrotjenesten og brann og redning er BSL-roller. På EASA-plasser kan de velges som plassens egne roller. */
      foreach (['ops', 'mnt', 'trm'] as $x) if (in_array($x, $nye, true) && !$p['easa']) feil('invalid', Brukere::FUNCS[$x] . " finnes bare på EASA-sertifiserte plasser. $navn er ikke EASA-sertifisert.");
      foreach (['lpt', 'el', 'lbr'] as $x) if (in_array($x, $nye, true) && !$p['easa'] && !$p['bsl']) feil('invalid', Brukere::FUNCS[$x] . " finnes bare på plasser med nasjonal godkjenning (BSL) og EASA-sertifiserte plasser. $navn har ingen av dem.");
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
  /* 1.26.0: plassene der brukeren er den eneste aktive administratoren. Der må det alltid være minst én.
     Bare Driftsadministrator kan ta bort den siste, for eksempel når administratoren har sluttet og ingen annen er utpekt ennå. */
  private static function sisteAdmin(array $t): array {
    $o = [];
    if ($t['disabled'] || $t['rolle'] !== 'mgmt') return $o;
    $alle = Brukere::alle();
    foreach ($t['airportIds'] as $a) {
      if (!in_array('opadm', Roller::paa($t, $a), true)) continue;
      $andre = 0;
      foreach ($alle as $u) if ($u['id'] !== $t['id'] && !$u['disabled'] && $u['rolle'] === 'mgmt' && in_array($a, $u['airportIds'], true) && in_array('opadm', Roller::paa($u, $a), true)) $andre++;
      if ($andre === 0) $o[] = $a;
    }
    return $o;
  }
  private static function sjekkSisteAdmin(array $me, array $t, ?array $plan, bool $borte): void {
    if ($me['rolle'] === 'admin') return;
    foreach (self::sisteAdmin($t) as $a) {
      if ($borte || $plan === null || !in_array('opadm', $plan[$a] ?? [], true)) feil('last_opadm', 'Det må alltid være minst én administrator på landingsplassen ' . ((string)(felt(Landingsplasser::hent($a), 'name') ?: $a)) . '. Gi funksjonen Administrator til en annen først, eller kontakt Driftsadministrator.', 409);
    }
  }
  private static function samlet(array $plan): array { $o = []; foreach ($plan as $f) foreach ($f as $x) $o[$x] = true; $o = array_keys($o); sort($o); return $o; }

  public static function liste(array $me): array {
    if (!Tilgang::kanOpprette($me) && $me['rolle'] !== 'admin') nekt('Du har ikke tilgang til brukeradministrasjon.');
    $seAlle = $me['rolle'] === 'admin' || $me['rolle'] === 'topadm' || Tilgang::isUserAdmin($me);
    /* Top-administrator ser brukerne på kundens plasser og de andre Top-administratorene hos samme kunde, aldri brukere hos andre kunder. */
    $mine = $me['rolle'] === 'topadm' ? Tilgang::kundePlasser($me) : $me['airportIds'];
    $vis = array_values(array_filter(Brukere::alle(), fn($x) => $x['id'] === $me['id'] || Tilgang::administrerbar($me, $x) || ($seAlle && in_array($x['rolle'], ['mgmt', 'user', 'reader'], true) && array_intersect($x['airportIds'], $mine))
      || ($me['rolle'] === 'topadm' && $x['rolle'] === 'topadm' && $x['kunde'] === $me['kunde'])));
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
    $kunde = self::kunde($rolle, $b);
    $plan = self::rolleplan($me, $rolle, $b, $aids, null); $funcs = self::samlet($plan);
    if (Brukere::hentEpost($epost)) feil('exists', 'E-postadressen er allerede i bruk.', 409);
    $navn = trim((string)felt($b, 'name', '')) ?: $epost; if (mb_strlen($navn) > 190) feil('invalid', 'Navnet er for langt.');
    $id = ny_id('u');
    Rollekombinasjoner::sjekkFuncs($me, ['id' => $id], $plan);
    $pw = Innlogging::midlertidig();
    Db::tx(function () use ($id, $epost, $navn, $rolle, $funcs, $pw, $me, $aids, $plan, $b, $kunde) {
      Db::q('INSERT INTO brukere (id, epost, navn, rolle, funcs, pw_hash, must_change, created_at, created_by, kunde_id) VALUES (?,?,?,?,?,?,1,?,?,?)', [$id, $epost, $navn, $rolle, J($funcs), Innlogging::hash($pw), naa(), $me['id'], $kunde]);
      Brukere::settTilgang($id, $aids);
      self::lagreRoller($id, $plan, $me, $b);
    });
    Logg::skriv('user.create', 'users', $id, ['epost' => $epost, 'role' => $rolle, 'kunde' => $kunde, 'airportIds' => $aids, 'funcsAt' => $plan, 'henvisning' => (string)felt($b, 'henvisning', '')], $me);
    /* K14 (1.9.0): med e-post satt opp får brukeren en engangslenke (48 timer) i stedet for et midlertidig passord som må gis videre. */
    $u = Brukere::hent($id); if (Invitasjon::lag($u, $me)) return ['user' => Brukere::pub($u), 'invited' => $u['epost']];
    return ['user' => Brukere::pub($u), 'tempPassword' => $pw];
  }

  public static function endre(array $me, string $id, $b): array {
    $t = self::maal($me, $id);
    /* Full SMS-meny settes av Safety Manager, uten å røre resten av brukeren. */
    if (property_exists($b, 'full') && !property_exists($b, 'role')) {
      if ($me['rolle'] !== 'admin' && !Tilgang::isUserAdmin($me)) nekt('Bare Administrator gir full SMS-meny.');
      $f = er_obj($b->full) && felt($b->full, 'on') ? (object)['on' => true, 'from' => (string)felt($b->full, 'from', ''), 'to' => (string)felt($b->full, 'to', '')] : null;
      /* Rollemodellen steg 2 (Liam 14.12.2026): Full SMS-meny fases ut. Ingen får den på nytt, og den kan ikke forlenges.
         Den som har den, beholder den til Administrator har valgt en rolle og tatt den bort. Ingen data slettes. */
      if ($f) {
        $g = $t['full_meny']; $gTil = er_obj($g) ? (string)felt($g, 'to', '') : '';
        if (!er_obj($g) || felt($g, 'on') === false) feil('invalid', 'Full SMS-meny gis ikke lenger. Gi personen en rolle i stedet.');
        if ($gTil !== '' && ($f->to === '' || $f->to > $gTil)) feil('invalid', 'Full SMS-meny kan ikke forlenges. Gi personen en rolle i stedet.');
      }
      Db::q('UPDATE brukere SET full_meny=? WHERE id=?', [$f ? J($f) : null, $id]);
      Logg::skriv('user.update', 'users', $id, ['full' => $f], $me);
      return ['user' => Brukere::pub(Brukere::hent($id))];
    }
    $rolle = (string)felt($b, 'role', ''); if (!in_array($rolle, Brukere::ROLLER, true)) feil('invalid', 'Ugyldig rolle.');
    $aids = self::aids($rolle, felt($b, 'airportIds', []));
    $av = felt($b, 'disabled'); $deaktiver = $av === true && !$t['disabled'];
    if ($me['rolle'] !== 'admin' && $id === $me['id']) { $s1 = $aids; sort($s1); $s2 = $t['airportIds']; sort($s2); if ($rolle !== $t['rolle'] || $s1 !== $s2 || $av === true) feil('self', 'Du kan ikke endre din egen tilgang eller dine landingsplasser. Kontakt Driftsadministrator.', 403); }
    Tilgang::sjekkTildeling($me, $rolle, $aids);
    $kunde = self::kunde($rolle, $b);
    if ($t['rolle'] === 'admin' && !$t['disabled'] && ($rolle !== 'admin' || $deaktiver) && self::aktiveAdmin() <= 1) feil('last_admin', 'Kan ikke fjerne eller deaktivere den siste Driftsadministrator.', 409);
    if ($deaktiver && $id === $me['id']) feil('self', 'Du kan ikke deaktivere deg selv.', 403);
    $plan = self::rolleplan($me, $rolle, $b, $aids, $t); $funcs = self::samlet($plan);
    self::sjekkSisteAdmin($me, $t, $rolle === 'mgmt' ? $plan : null, $deaktiver);
    Rollekombinasjoner::sjekkFuncs($me, $t, $plan);
    Db::tx(function () use ($id, $rolle, $funcs, $av, $aids, $plan, $me, $b, $kunde) {
      Db::q('UPDATE brukere SET rolle=?, funcs=?, kunde_id=?' . (is_bool($av) ? ', disabled=' . ($av ? 1 : 0) : '') . ' WHERE id=?', [$rolle, J($funcs), $kunde, $id]);
      Brukere::settTilgang($id, $aids);
      self::lagreRoller($id, $plan, $me, $b);
    });
    Logg::skriv('user.update', 'users', $id, ['epost' => $t['epost'], 'role' => $rolle, 'kunde' => $kunde, 'airportIds' => $aids, 'funcsAt' => $plan, 'disabled' => $av, 'henvisning' => (string)felt($b, 'henvisning', '')], $me);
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
  /* Tapt autentiseringsapp: Driftsadministrator eller Safety Manager nullstiller. Brukeren setter opp tofaktor på nytt ved neste innlogging. */
  public static function nullstillTofaktor(array $me, string $id): array {
    self::maal($me, $id); if ($id === $me['id']) feil('self', 'Be en annen Driftsadministrator eller Safety Manager nullstille tofaktor for deg.', 403);
    Db::q('UPDATE brukere SET totp_secret=NULL, totp_last=0 WHERE id=?', [$id]);
    Logg::skriv('totp.reset', 'users', $id, null, $me);
    return ['ok' => true];
  }
  /* 1.116.0 (Liam 15.12.2026): brukere slettes ikke lenger. Brukere, roller og historikk skal aldri slettes (instruksen), og opplæring skal kunne
     knyttes til personen i minst fire år (EASA ADR.OR.D.035(d)). En person som har sluttet, deaktiveres og anonymiseres når tiden er ute. */
  public static function slett(array $me, string $id): array {
    self::maal($me, $id);
    nekt('Brukere slettes ikke. Deaktiver brukeren, og anonymiser når personen har sluttet og oppbevaringstiden er ute.');
  }

  /* Ansatte per landingsplass, slik portalen og SMS trenger dem (navn, funksjoner). Bare for landingsplassene brukeren ser. */
  public static function stab(array $me): array {
    $staff = []; $contacts = []; $admins = 0;
    foreach (Brukere::alle() as $u) {
      if ($u['rolle'] === 'admin' && !$u['disabled']) $admins++;
      if ($u['disabled'] || !in_array($u['rolle'], ['mgmt', 'user', 'reader'], true)) continue;
      foreach ($u['airportIds'] as $a) {
        if ($me['rolle'] === 'topadm' ? !Tilgang::topAt($me, (string)$a) : ($me['rolle'] !== 'admin' && !Tilgang::har($me, $a))) continue;
        $funcs = Roller::paa($u, $a);
        $staff[$a][] = ['id' => $u['id'], 'name' => $u['navn'], 'username' => $u['epost'], 'role' => $u['rolle'], 'funcs' => $funcs, 'full' => Tilgang::hasFull($u)];
        if (in_array('smgr', $funcs, true)) $contacts[$a][] = $u['navn'];
      }
    }
    return ['staff' => (object)$staff, 'contacts' => (object)$contacts, 'admins' => $me['rolle'] === 'admin' ? $admins : null];
  }
}

/* Min profil (1.15.0, Liam 11.12.2026). Brukeren endrer selv navn og telefon. E-post endres med passord og en kode som sendes
   til den nye adressen. Uten e-post på serveren gjør Driftsadministrator det. Driftsadministrator og Safety Manager kan endre navn og e-post
   på brukerne de administrerer. Alt står i loggen med gammel og ny verdi. Saker og journal beholder navnet slik det var. */
final class Profil {
  const KODE_MIN = 15;
  const MAX_FORSOK = 5;
  /* 1.116.0: en kode som en administrator har bedt om for en annen bruker, gjelder i 48 timer, så brukeren rekker å logge inn. */
  const KODE_ANNEN_MIN = 2880;
  private static function navn($v): string {
    $n = trim(preg_replace('/\s+/u', ' ', (string)$v));
    if ($n === '' || mb_strlen($n) > 190) feil('invalid', 'Skriv navnet ditt. Høyst 190 tegn.');
    return $n;
  }
  private static function telefon($v): ?string {
    $t = trim((string)$v); if ($t === '') return null;
    if (!preg_match('/^\+?[0-9 ()-]{5,30}$/', $t)) feil('invalid', 'Skriv telefonnummeret med sifre, for eksempel +47 900 00 000.');
    return $t;
  }
  private static function ledig(string $e, string $uid): void {
    if (Db::verdi('SELECT COUNT(*) FROM brukere WHERE epost=? AND id<>?', [$e, $uid])) feil('invalid', 'E-postadressen brukes av en annen bruker.');
  }
  /* 1.114.0 (gjennomgang 14.12.2026, godkjent av Liam): eldre saker og poster uten id kjennes igjen på navn (Innsyn::sak, Skrivetilgang::egen).
     Et nytt navn kan derfor ikke være det samme som en annen brukers, uten hensyn til store bokstaver og mellomrom. Navn som er like fra før, får stå. */
  private static function navnLedig(string $navn, string $gammelt, string $uid): void {
    $n = fn(string $x) => mb_strtolower(trim(preg_replace('/\s+/u', ' ', $x)));
    if ($n($navn) === $n($gammelt)) return;
    foreach (Db::rader('SELECT navn FROM brukere WHERE id<>?', [$uid]) as $r) if ($n((string)$r['navn']) === $n($navn)) feil('invalid', 'En annen bruker har dette navnet. Skriv navnet med for eksempel mellomnavn eller forbokstav, så det ikke kan forveksles.');
  }
  public static function lagre(array $me, $a): array {
    $navn = self::navn(felt($a, 'name', '')); $tlf = self::telefon(felt($a, 'phone', ''));
    self::navnLedig($navn, (string)$me['navn'], (string)$me['id']);
    $for = ['navn' => $me['navn'], 'telefon' => $me['telefon'] ?? null];
    Db::q('UPDATE brukere SET navn=?, telefon=? WHERE id=?', [$navn, $tlf, $me['id']]);
    if ($for['navn'] !== $navn || $for['telefon'] !== $tlf) Logg::skriv('user.profile', 'users', $me['id'], ['fra' => $for, 'til' => ['navn' => $navn, 'telefon' => $tlf]], $me);
    return ['user' => Brukere::pub(Brukere::hent($me['id']))];
  }
  /* Steg 1: passord og ny adresse. Koden sendes til den nye adressen og gjelder i 15 minutter. */
  public static function epostStart(array $me, string $pw, string $ny): array {
    if (!Epost::smtp()) feil('nomail', 'E-post er ikke satt opp på serveren. Be Driftsadministrator endre e-postadressen din.', 409);
    if ((int)$me['locked_until'] > ms()) feil('locked', 'For mange feil forsøk. Vent litt og prøv igjen.', 429);
    if (!Innlogging::riktig($pw, $me['pw_hash'])) { Innlogging::feilForsok($me); Logg::skriv('user.email.fail', 'users', $me['id'], ['grunn' => 'passord'], $me); feil('invalid', 'Passordet er feil.'); }
    $e = mb_strtolower(trim($ny));
    if (!filter_var($e, FILTER_VALIDATE_EMAIL) || mb_strlen($e) > 190) feil('invalid', 'Skriv en gyldig e-postadresse.');
    if ($e === $me['epost']) feil('invalid', 'Det er den samme adressen som du har nå.');
    self::ledig($e, $me['id']);
    $siste = (int)Db::verdi('SELECT COUNT(*) FROM epostbytte WHERE bruker_id=? AND laget_at>?', [$me['id'], date('c', time() - 3600)]);
    if ($siste >= 5) feil('locked', 'Du har bedt om mange koder. Vent en time og prøv igjen.', 429);
    $kode = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    Db::q("UPDATE epostbytte SET brukt='erstattet' WHERE bruker_id=? AND brukt IS NULL", [$me['id']]);
    Db::q('INSERT INTO epostbytte (id, bruker_id, ny_epost, kode_hash, utloper, laget_at) VALUES (?,?,?,?,?,?)', [ny_id('eb'), $me['id'], $e, hash('sha256', $kode), ms() + self::KODE_MIN * 60000, date('c')]);
    $ok = Epost::send($e, 'Kode for ny e-postadresse i LuBaS', "Hei {$me['navn']}\n\nKoden for å bruke denne adressen i LuBaS er: $kode\n\nKoden gjelder i " . self::KODE_MIN . " minutter. Har du ikke bedt om dette, kan du se bort fra e-posten.\n");
    Logg::skriv('user.email.start', 'users', $me['id'], ['til' => $e, 'sendt' => $ok], $me);
    if (!$ok) feil('unavailable', 'E-posten med koden kunne ikke sendes. Prøv igjen senere, eller be Driftsadministrator endre adressen.', 503);
    return ['sent' => $e, 'minutes' => self::KODE_MIN];
  }
  /* Steg 2: koden fra e-posten. Den gamle adressen får beskjed om byttet. */
  public static function epostBekreft(array $me, string $kode): array {
    $r = Db::rad('SELECT * FROM epostbytte WHERE bruker_id=? AND brukt IS NULL ORDER BY laget_at DESC LIMIT 1', [$me['id']]);
    if (!$r || (int)$r['utloper'] < ms()) feil('invalid', 'Koden er utløpt. Be om en ny kode.');
    if ((int)$r['forsok'] >= self::MAX_FORSOK) feil('locked', 'For mange feil koder. Be om en ny kode.', 429);
    if (!hash_equals($r['kode_hash'], hash('sha256', preg_replace('/\D/', '', $kode)))) {
      Db::q('UPDATE epostbytte SET forsok=forsok+1 WHERE id=?', [$r['id']]); feil('invalid', 'Koden stemmer ikke.');
    }
    self::ledig($r['ny_epost'], $me['id']);
    $gammel = $me['epost'];
    Db::tx(function () use ($r, $me) { Db::q('UPDATE brukere SET epost=? WHERE id=?', [$r['ny_epost'], $me['id']]); Db::q('UPDATE epostbytte SET brukt=? WHERE id=?', [naa(), $r['id']]); });
    Logg::skriv('user.email', 'users', $me['id'], ['fra' => $gammel, 'til' => $r['ny_epost']], $me);
    Epost::send($gammel, 'E-postadressen din i LuBaS er endret', "Hei {$me['navn']}\n\nE-postadressen du logger inn med i LuBaS, er endret til {$r['ny_epost']}.\n\nHar du ikke gjort dette selv, kontakt Driftsadministrator med en gang.\n");
    return ['user' => Brukere::pub(Brukere::hent($me['id']))];
  }
  /* E-postadressen som venter på kode for brukeren, eller null. Vises under Min profil. */
  public static function venter(string $uid): ?string {
    try { $r = Db::verdi('SELECT ny_epost FROM epostbytte WHERE bruker_id=? AND brukt IS NULL AND utloper>? ORDER BY laget_at DESC LIMIT 1', [$uid, ms()]); }
    catch (Throwable $e) { return null; }
    return $r === null ? null : (string)$r;
  }
  /* Administrator, Top-administrator og Driftsadministrator: navn og e-post på en bruker de administrerer.
     1.116.0 (Liam 15.12.2026): ny e-post fra Administrator eller Top-administrator gjelder først når brukeren selv har skrevet inn koden
     som er sendt til den nye adressen, under Min profil. Ingen kan ta over en konto ved å bytte e-posten og be om nytt passord.
     Driftsadministrator (EitlandGruppen) kan fortsatt endre adressen direkte, for eksempel når e-post ikke er satt opp. */
  public static function adminEndre(array $me, string $id, $a): array {
    $t = Brukere::hent($id); if (!$t) feil('not_found', 'Brukeren finnes ikke.', 404);
    if (!Tilgang::administrerbar($me, $t)) nekt('Du kan bare endre brukere på dine egne landingsplasser.');
    $navn = self::navn(felt($a, 'name', $t['navn']));
    self::navnLedig($navn, (string)$t['navn'], (string)$t['id']);
    $e = mb_strtolower(trim((string)felt($a, 'email', $t['epost'])));
    if (!filter_var($e, FILTER_VALIDATE_EMAIL) || mb_strlen($e) > 190) feil('invalid', 'Skriv en gyldig e-postadresse. Den brukes til innlogging.');
    self::ledig($e, $id);
    if ($navn === $t['navn'] && $e === $t['epost']) return ['user' => Brukere::pub($t)];
    if ($e !== $t['epost'] && $me['rolle'] !== 'admin') {
      if (!Epost::smtp()) feil('nomail', 'E-post er ikke satt opp på serveren. Be Driftsadministrator endre e-postadressen.', 409);
      if ($navn !== $t['navn']) { Db::q('UPDATE brukere SET navn=? WHERE id=?', [$navn, $id]); Logg::skriv('user.identity', 'users', $id, ['fra' => ['navn' => $t['navn']], 'til' => ['navn' => $navn]], $me); }
      $siste = (int)Db::verdi('SELECT COUNT(*) FROM epostbytte WHERE bruker_id=? AND laget_at>?', [$id, date('c', time() - 3600)]);
      if ($siste >= 5) feil('locked', 'Det er bedt om mange koder for denne brukeren. Vent en time og prøv igjen.', 429);
      $kode = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
      Db::q("UPDATE epostbytte SET brukt='erstattet' WHERE bruker_id=? AND brukt IS NULL", [$id]);
      Db::q('INSERT INTO epostbytte (id, bruker_id, ny_epost, kode_hash, utloper, laget_at) VALUES (?,?,?,?,?,?)', [ny_id('eb'), $id, $e, hash('sha256', $kode), ms() + self::KODE_ANNEN_MIN * 60000, date('c')]);
      $ok = Epost::send($e, 'Kode for ny e-postadresse i LuBaS', "Hei $navn\n\n{$me['navn']} har bedt om at du skal logge inn i LuBaS med denne adressen. Koden er: $kode\n\nLogg inn med adressen du bruker nå ({$t['epost']}), åpne Min profil og skriv inn koden. Koden gjelder i 48 timer.\nHar du ikke ventet dette, kan du se bort fra e-posten.\n");
      Epost::send($t['epost'], 'Ny e-postadresse i LuBaS venter på deg', "Hei $navn\n\n{$me['navn']} har bedt om å endre e-postadressen du logger inn med i LuBaS, til $e. Adressen endres først når du har skrevet inn koden som er sendt dit, under Min profil.\n\nEr dette feil, kontakt administratoren for landingsplassen.\n");
      Logg::skriv('user.email.start', 'users', $id, ['til' => $e, 'sendt' => $ok, 'av' => $me['id']], $me);
      if (!$ok) feil('unavailable', 'E-posten med koden kunne ikke sendes. Prøv igjen senere.', 503);
      return ['user' => Brukere::pub(Brukere::hent($id)), 'pendingEmail' => $e];
    }
    Db::q('UPDATE brukere SET navn=?, epost=? WHERE id=?', [$navn, $e, $id]);
    Logg::skriv('user.identity', 'users', $id, ['fra' => ['navn' => $t['navn'], 'epost' => $t['epost']], 'til' => ['navn' => $navn, 'epost' => $e]], $me);
    if ($e !== $t['epost'] && Epost::smtp()) Epost::send($t['epost'], 'E-postadressen din i LuBaS er endret', "Hei $navn\n\nE-postadressen du logger inn med i LuBaS, er endret til $e av {$me['navn']}.\n\nEr dette feil, kontakt Driftsadministrator.\n");
    return ['user' => Brukere::pub(Brukere::hent($id))];
  }
}
