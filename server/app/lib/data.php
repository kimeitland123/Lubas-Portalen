<?php
/* Landingsplasser, sentrale innstillinger og registrene per landingsplass (SMS, dokumentasjon, samsvar). */
declare(strict_types=1);

final class Landingsplasser {
  public static function alle(): array { $out = []; foreach (Db::rader('SELECT id, doc FROM landingsplasser ORDER BY id') as $r) $out[$r['id']] = JD($r['doc']); return $out; }
  public static function hent(string $id) { $r = Db::verdi('SELECT doc FROM landingsplasser WHERE id=?', [$id]); return $r === null ? null : JD($r); }
  public static function finnes(string $id): bool { return Db::verdi('SELECT 1 FROM landingsplasser WHERE id=?', [$id]) !== null; }
  /* Det brukeren får se av landingsplassregisteret: Master Admin ser alle (navn, ICAO, profil), andre bare sine egne. */
  public static function synlige(array $u): array {
    $alle = self::alle(); if ($u['rolle'] === 'admin') return $alle;
    if (!in_array($u['rolle'], ['mgmt', 'user', 'reader'], true)) return [];
    return array_filter($alle, fn($id) => Tilgang::har($u, (string)$id), ARRAY_FILTER_USE_KEY);
  }
  /* Regelverksprofil: «Militær landingsplass», «EASA-sertifisert» eller begge. Minst én. Erstatter feltet type i v.19. */
  /* Fra 1.3.0: regelverk er en liste (mil, easa, bsl). mil og easa skrives fortsatt, så eldre versjoner leser det samme.
     En plass med bare BSL får mil = false og easa = false, og ingen type. Da viser eldre versjoner den uten innhold, aldri som militær. */
  public const REGELVERK = ['mil', 'easa', 'bsl'];
  public static function regelverk($a): array {
    $r = felt($a, 'regelverk');
    if (is_array($r)) { $r = array_values(array_filter(self::REGELVERK, fn($x) => in_array($x, $r, true))); if ($r) return $r; }
    $mil = (bool)felt($a, 'mil', false); $easa = (bool)felt($a, 'easa', false);
    if (!$mil && !$easa && property_exists($a, 'type')) { $t = (string)felt($a, 'type', ''); if ($t === 'Nasjonal') return ['bsl']; $mil = $t !== 'Sivil'; $easa = $t === 'Sivil' || $t === 'Kombinert'; }
    return array_keys(array_filter(['mil' => $mil, 'easa' => $easa]));
  }
  public static function profil($a): array {
    $r = self::regelverk($a);
    return ['mil' => in_array('mil', $r, true), 'easa' => in_array('easa', $r, true), 'bsl' => in_array('bsl', $r, true)];
  }
  public static function rens($o, ?object $gammel): object {
    if (!er_obj($o)) feil('invalid', 'Ugyldig landingsplass.');
    $id = (string)felt($o, 'id', ''); if (!preg_match('/^[A-Za-z0-9_.:-]{1,60}$/', $id)) feil('invalid', 'Ugyldig id for landingsplassen.');
    $navn = trim((string)felt($o, 'name', '')); if ($navn === '' || mb_strlen($navn) > 120) feil('invalid', 'Landingsplassen må ha et navn (høyst 120 tegn).');
    $o->name = $navn; $o->icao = strtoupper(substr(preg_replace('/[^A-Za-z]/', '', (string)felt($o, 'icao', '')), 0, 4));
    $p = self::profil($o); $o->mil = $p['mil']; $o->easa = $p['easa']; unset($o->type);
    if (!$p['mil'] && !$p['easa'] && !$p['bsl']) feil('invalid', 'Kryss av for minst ett regelverk.');
    if ($p['bsl'] && $p['easa']) feil('invalid', 'En plass kan ikke være både EASA-sertifisert og ha nasjonal godkjenning (BSL). BSL E 1-2, E 3-2 og A 1-9 gjelder ikke EASA-sertifiserte plasser.');
    if ($p['bsl'] && !Sentralt::bslPaa() && !($gammel && self::profil($gammel)['bsl'])) feil('invalid', 'Nasjonal godkjenning (BSL) er ikke slått på. Master Admin slår det på under Sikkerhetskopi og lagring.');
    $o->regelverk = array_keys(array_filter($p));
    self::rensProfil($o, $p);
    if ($p['bsl']) self::rensBsl($o); else foreach (self::BSL_FELT as $k) if ($k !== 'plasstype') unset($o->$k);
    /* Plasstype gjelder alle regelverk (K16): flyplass eller helikopterplass. EASA-sertifisert plass er alltid flyplass. */
    if (!$p['bsl']) $o->plasstype = $p['easa'] ? 'fly' : (in_array(felt($o, 'plasstype'), ['fly', 'heli'], true) ? $o->plasstype : 'fly');
    /* Kunden plassen hører til (K8). */
    $k = (string)felt($o, 'kunde', felt($gammel, 'kunde', '')); if ($k === '') $k = Kunder::standard();
    if (!Kunder::finnes($k)) feil('invalid', 'Velg en kunde som finnes.');
    $o->kunde = $k;
    if ($o->easa) {
      $o->certNo = mb_substr(trim((string)felt($o, 'certNo', '')), 0, 60);
      $o->lessComplex = (bool)felt($o, 'lessComplex', false); $o->lessComplexRef = mb_substr(trim((string)felt($o, 'lessComplexRef', '')), 0, 300);
      if ($o->lessComplex && $o->lessComplexRef === '') feil('invalid', 'Før opp hvor avklaringen med Luftfartstilsynet om mindre kompleks organisasjon er dokumentert.');
      /* EASA krysset av på en eksisterende landingsplass: EASA-innholdet kommer som forslag (Safety Manager velger). */
      if (!felt($o, 'easaFrom')) $o->easaFrom = idag();
      if (!property_exists($o, 'easaAuto')) $o->easaAuto = !$gammel || (bool)felt($gammel, 'easa', false);
    }
    return $o;
  }
  /* Felles plassprofil med ICAO-begreper (fra 1.4.0), for alle plasser. Tomme felt fjernes ikke fra plasser som har dem; de settes til tomt. */
  public const EASA_PROFIL = ['lavsikt', 'vinterbane', 'ams', 'heliPaaFlyplass'];
  public const INNFLYGING = ['ikke-instrument', 'ikke-presisjon', 'cat1', 'cat2', 'cat3'];
  private static function rensProfil(object $o, array $p): void {
    $valg = fn($k, array $lov, string $std) => in_array(felt($o, $k), $lov, true) ? felt($o, $k) : $std;
    $b = $p['bsl'];
    $o->plasstype = $valg('plasstype', ['heli', 'fly'], $b ? 'heli' : '');
    $o->ifr = $valg('ifr', ['VFR', 'IFR'], $b ? 'VFR' : '');
    $o->fatoTlof = $valg('fatoTlof', ['samlet', 'skilt'], $b ? 'samlet' : '');
    $o->kodebokstav = $valg('kodebokstav', ['A', 'B', 'C', 'D', 'E', 'F'], '');
    $o->drift = $valg('drift', ['dag', 'dagnatt'], '');
    $o->rffKategori = $valg('rffKategori', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'H1', 'H2', 'H3'], ''); if ($b) unset($o->rffKategori); /* BSL: regnes ut fra flytypene */
    $d = felt($o, 'dVerdi'); $o->dVerdi = is_numeric($d) && $d > 0 && $d < 200 ? round((float)$d, 1) : null;
    $k = felt($o, 'codeNumber'); $o->codeNumber = $o->plasstype !== 'heli' && in_array((int)$k, [1, 2, 3, 4], true) ? (int)$k : null;
    $baner = felt($o, 'baner', []); if (!is_array($baner)) $baner = [];
    if (count($baner) > 12) feil('invalid', 'Høyst 12 baner.');
    $o->baner = array_values(array_filter(array_map(fn($x) => er_obj($x) && trim((string)felt($x, 'navn', '')) !== '' ? (object)['navn' => mb_substr(trim((string)felt($x, 'navn', '')), 0, 20), 'innflyging' => in_array(felt($x, 'innflyging'), self::INNFLYGING, true) ? felt($x, 'innflyging') : 'ikke-instrument'] : null, $baner)));
    if ($p['easa']) {
      foreach (self::EASA_PROFIL as $f) if (property_exists($o, $f)) $o->$f = (bool)felt($o, $f, false);
      foreach ($o->baner as $x) if (in_array($x->innflyging, ['cat2', 'cat3'], true)) $o->lavsikt = true;
    } else foreach (self::EASA_PROFIL as $f) unset($o->$f);
    if ($p['mil']) { if (property_exists($o, 'sivilFlyplass')) $o->sivilFlyplass = (bool)felt($o, 'sivilFlyplass', false); } else unset($o->sivilFlyplass);
  }
  /* Feltene for nasjonal godkjenning. Kategori og størrelse lagres ikke: de regnes ut fra flytypene. */
  public const BSL_FELT = ['godkjenning', 'lysanlegg', 'allmenn', 'ats', 'rute', 'bygning', 'flytyper', 'konsesjonTil', 'godkjenningTil'];
  private static function rensBsl(object $o): void {
    $valg = fn($k, array $lov, string $std) => in_array(felt($o, $k), $lov, true) ? felt($o, $k) : $std;
    $dato = fn($k) => is_string(felt($o, $k)) && preg_match('/^\d{4}-\d{2}-\d{2}$/', felt($o, $k)) ? felt($o, $k) : null;
    $o->godkjenning = $valg('godkjenning', ['konsesjon', 'tog'], 'konsesjon');
    $o->konsesjonTil = $dato('konsesjonTil'); $o->godkjenningTil = $o->godkjenning === 'tog' ? $dato('godkjenningTil') : null;
    $o->lysanlegg = (bool)felt($o, 'lysanlegg', false); $o->allmenn = (bool)felt($o, 'allmenn', false);
    $o->ats = (bool)felt($o, 'ats', false); $o->rute = (bool)felt($o, 'rute', false); $o->bygning = $o->plasstype === 'heli' && (bool)felt($o, 'bygning', false);
    $typer = felt($o, 'flytyper', []); if (!is_array($typer)) $typer = [];
    if (count($typer) > 50) feil('invalid', 'Høyst 50 fly- og helikoptertyper.');
    $tall = fn($t, $k, $max) => is_numeric(felt($t, $k)) && felt($t, $k) >= 0 && felt($t, $k) <= $max ? round((float)felt($t, $k), 1) : 0;
    $o->flytyper = array_values(array_map(fn($t) => er_obj($t) ? (object)['slag' => felt($t, 'slag') === 'heli' ? 'heli' : 'fly', 'navn' => mb_substr(trim((string)felt($t, 'navn', '')), 0, 60),
      'lengde' => $tall($t, 'lengde', 120), 'skrog' => $tall($t, 'skrog', 15), 'seter' => (int)$tall($t, 'seter', 1000), 'masse' => (int)$tall($t, 'masse', 700000)] : null, $typer));
    $o->flytyper = array_values(array_filter($o->flytyper));
  }
}

final class Sentralt {
  public static function alle(): array { $out = []; foreach (Db::rader('SELECT id, doc FROM sentralt') as $r) $out[$r['id']] = JD($r['doc']); return $out; }
  public static function hent(string $id) { $r = Db::verdi('SELECT doc FROM sentralt WHERE id=?', [$id]); return $r === null ? null : JD($r); }
  /* Bryter for nasjonal godkjenning (BSL). Av til Master Admin slår den på. */
  public static function bslPaa(): bool { $d = self::hent('bsl'); return $d !== null && (bool)felt($d, 'paa', false); }
}

/* Registrene per landingsplass. Hver modul har sin tabell; data er hele registeret som JSON, med versjonsnummer. */
final class Register {
  const TABELL = ['sms' => 'sms_register', 'adm' => 'dokumenter', 'samsvar' => 'samsvar'];
  public static function tabell(string $mod): string { $t = self::TABELL[$mod] ?? null; if (!$t) feil('invalid', 'Ukjent modul.'); return $t; }
  public static function data(string $mod, string $aid, bool $las = false) {
    $r = Db::rad('SELECT data FROM ' . self::tabell($mod) . ' WHERE landingsplass_id=?' . ($las ? ' FOR UPDATE' : ''), [$aid]);
    return $r ? JD($r['data']) : null;
  }
  public static function versjon(string $mod, string $aid): int { return (int)(Db::verdi('SELECT versjon FROM ' . self::tabell($mod) . ' WHERE landingsplass_id=?', [$aid]) ?? 0); }
  public static function lagre(string $mod, string $aid, $data): int {
    $t = self::tabell($mod); $v = self::versjon($mod, $aid) + 1;
    Db::q("INSERT INTO $t (landingsplass_id, data, versjon, updated_at) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE data=VALUES(data), versjon=VALUES(versjon), updated_at=VALUES(updated_at)", [$aid, J($data), $v, naa()]);
    if ($mod === 'sms') Poster::speil($aid, $data);
    return $v;
  }
}

/* Fase 3: saker, kontroller, arbeid, endringer og journal har én rad hver i sms_poster, med status og dato som egne kolonner.
   Registeret som JSON er fortsatt det som leses, så forrige kodeversjon virker med databasen (migrasjoner/LES-MEG.md).
   Radene speiles hver gang registeret lagres. Finnes ikke tabellen ennå (før migrasjon 3), hoppes speilingen over. */
final class Poster {
  const SAMLINGER = ['reports' => ['status', 'date'], 'checks' => ['active', null], 'works' => ['status', 'from'], 'changes' => ['step', 'date'], 'journal' => ['kind', 'at']];
  public static function speil(string $aid, $data): void {
    if (!er_obj($data)) return;
    try {
      foreach (self::SAMLINGER as $k => [$stK, $datoK]) {
        $liste = felt($data, $k, null); if (!is_array($liste)) continue;
        $for = []; foreach (Db::rader('SELECT post_id, pos, data FROM sms_poster WHERE landingsplass_id=? AND samling=?', [$aid, $k]) as $r) $for[$r['post_id']] = [(int)$r['pos'], $r['data']];
        $sett = [];
        foreach (array_values($liste) as $i => $x) {
          if (!er_obj($x)) continue; $id = felt($x, 'id'); if (!is_string($id) || $id === '' || strlen($id) > 100 || isset($sett[$id])) continue; $sett[$id] = true;
          $j = J($x); if (isset($for[$id]) && $for[$id][0] === $i && $for[$id][1] === $j) continue;
          $st = felt($x, $stK); $st = is_bool($st) ? ($st ? 'på' : 'av') : (is_scalar($st) ? mb_substr((string)$st, 0, 60) : null);
          $dt = $datoK ? felt($x, $datoK) : null; $dt = is_scalar($dt) ? substr((string)$dt, 0, 30) : null;
          Db::q('REPLACE INTO sms_poster (landingsplass_id, samling, post_id, pos, status, dato, data, endret_at) VALUES (?,?,?,?,?,?,?,?)', [$aid, $k, $id, $i, $st, $dt, $j, naa()]);
        }
        foreach (array_keys($for) as $id) if (!isset($sett[$id])) Db::q('DELETE FROM sms_poster WHERE landingsplass_id=? AND samling=? AND post_id=?', [$aid, $k, (string)$id]);
      }
    } catch (PDOException $e) { if (!str_contains($e->getMessage(), 'sms_poster')) throw $e; }
  }
  /* Bygger radene på nytt fra registeret for alle landingsplasser (Master Admin, etter oppdateringen). */
  public static function byggAlle(): int { $n = 0; foreach (Db::rader('SELECT landingsplass_id, data FROM sms_register') as $r) { self::speil($r['landingsplass_id'], JD($r['data'])); $n++; } return $n; }
  public static function antall(string $aid, string $samling, ?string $status = null): int {
    return (int)Db::verdi('SELECT COUNT(*) FROM sms_poster WHERE landingsplass_id=? AND samling=?' . ($status === null ? '' : ' AND status=?'), $status === null ? [$aid, $samling] : [$aid, $samling, $status]);
  }
}

/* Kunder (K8): en kunde har avtale og databehandleravtale med Eitland Gruppen, og en eller flere landingsplasser.
   Bare Master Admin oppretter og endrer kunder. Andre ser navnet på kunden til sine egne plasser. */
final class Kunder {
  public const FELT = ['orgnr' => 20, 'avtale' => 300, 'dba' => 300, 'kontakt' => 190, 'kontaktEpost' => 190, 'notat' => 1000, 'skjerming' => 300];
  private static function tabell(): bool { static $f = null; if ($f === null) { try { Db::verdi('SELECT 1 FROM kunder LIMIT 1'); $f = true; } catch (Throwable $e) { $f = false; } } return $f; }
  public static function standard(): string { return 'k1'; }
  public static function finnes(string $id): bool { if (!self::tabell()) return $id === self::standard(); return Db::verdi('SELECT 1 FROM kunder WHERE id=?', [$id]) !== null; }
  public static function alle(): array {
    if (!self::tabell()) return [];
    $o = []; foreach (Db::rader('SELECT id, navn, doc, created_at, updated_at FROM kunder ORDER BY navn') as $r) { $d = JD($r['doc']) ?: new stdClass(); $d->id = $r['id']; $d->navn = $r['navn']; $d->createdAt = $r['created_at']; $d->updatedAt = $r['updated_at']; $o[] = $d; }
    return $o;
  }
  public static function liste(array $me): array {
    $alle = self::alle(); if ($me['rolle'] === 'admin') return $alle;
    $mine = []; foreach (Landingsplasser::synlige($me) as $a) $mine[(string)felt($a, 'kunde', self::standard())] = true;
    return array_values(array_map(fn($k) => (object)['id' => $k->id, 'navn' => $k->navn], array_filter($alle, fn($k) => isset($mine[$k->id]))));
  }
  public static function lagre(array $me, $k): object {
    Tilgang::krevAdmin($me);
    if (!self::tabell()) feil('unavailable', 'Databasen er ikke oppdatert ennå.', 503);
    if (!er_obj($k)) feil('invalid', 'Ugyldig kunde.');
    $id = (string)felt($k, 'id', ''); $ny = $id === '';
    if ($ny) $id = ny_id('k'); elseif (!self::finnes($id)) feil('not_found', 'Kunden finnes ikke.', 404);
    $navn = trim((string)felt($k, 'navn', '')); if ($navn === '' || mb_strlen($navn) > 190) feil('invalid', 'Kunden må ha et navn (høyst 190 tegn).');
    $d = new stdClass(); foreach (self::FELT as $f => $max) $d->$f = mb_substr(trim((string)felt($k, $f, '')), 0, $max);
    $d->militaer = (bool)felt($k, 'militaer', false);
    /* K17: en militær kunde bekrefter skriftlig at den selv vurderer skjerming etter § 7 i sikkerhetsloven. */
    if ($d->militaer && $d->skjerming === '') feil('invalid', 'En militær kunde må ha skriftlig bekreftelse på at den selv vurderer skjerming. Skriv dato og henvisning til bekreftelsen.');
    if ($d->kontaktEpost !== '' && !filter_var($d->kontaktEpost, FILTER_VALIDATE_EMAIL)) feil('invalid', 'Skriv en gyldig e-postadresse for kontaktpersonen.');
    if ($ny) Db::q('INSERT INTO kunder (id, navn, doc, created_at, updated_at) VALUES (?,?,?,?,?)', [$id, $navn, J($d), naa(), naa()]);
    else Db::q('UPDATE kunder SET navn=?, doc=?, updated_at=? WHERE id=?', [$navn, J($d), naa(), $id]);
    Logg::skriv($ny ? 'kunde.create' : 'kunde.update', 'kunder', $id, ['navn' => $navn], $me);
    $d->id = $id; $d->navn = $navn; return $d;
  }
}

