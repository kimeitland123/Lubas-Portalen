<?php
/* Opplæring i styringssystemet (1.103.0, Liam 14.12.2026). Fullført opplæring i veiledningene og videoene, i portalen og i LuBaS APP,
   dokumenteres som kompetanse på styringssystemet.
   - Opplæringskravene (modulene) står i innhold/opplaering.json. Hver modul gjelder for bestemte roller og plassprofiler, og peker til
     et kapittel i veiledningen (og videoen til kapitlet når den finnes).
   - Etter opplæringen svarer brukeren på kontrollspørsmål (kompetansevurdering, ADR.OR.D.017(e) og AMC1). Riktige svar sendes aldri
     til nettleseren. Bare når alle svarene er riktige, lagres en kvittering.
   - Kvitteringene kan ikke endres eller slettes. De er lenket med SHA-256 per landingsplass, så en endring i databasen synes (ADR.OR.D.017(i)(1)).
   - Fornyelse: når en modul får en ny versjon som krever ny gjennomgang, og etter intervallet plassen setter (EASA: høyst 24 måneder,
     ADR.OR.D.017(f)(1)). Fornyelse de siste tre kalendermånedene før utløpet gir nytt intervall fra utløpsdatoen.
   - Ikke fullført opplæring er en oppgave (gul), ikke et avvik. Utløpt opplæring er rød.
   All tilgang avgjøres her. Nettleseren får bare egne kvitteringer, eller oversikten for plasser der brukeren er i ledelsen. */
declare(strict_types=1);

final class Opplaering {
  const KANALER = ['portal', 'app'];
  const GJELDER = ['alle', 'skriv', 'les', 'leder', 'ledelse', 'sm', 'lps', 'am', 'cmm', 'ops', 'mnt', 'trm', 'lpt', 'el', 'lbr'];
  const INTERVALL_EASA = 24;
  const MAKS_INTERVALL = 60;
  const KRAV_ID = '/^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/';
  const GENESIS = '0000000000000000000000000000000000000000000000000000000000000000';

  private static ?array $katalog = null;

  /* ---------- Katalogen ---------- */

  private static function fil(): string { return LPP_APP . '/innhold/opplaering.json'; }

  /** Alle modulene, kontrollert: [id => modul]. Feil i filen stopper med en tydelig melding. */
  public static function katalog(): array {
    if (self::$katalog !== null) return self::$katalog;
    $j = @file_get_contents(self::fil());
    if ($j === false) feil('unavailable', 'Opplæringen er ikke lastet opp. Filen innhold/opplaering.json mangler i lpp-app.', 503);
    $d = json_decode($j, true, 64, JSON_THROW_ON_ERROR);
    $ut = [];
    foreach ((array)($d['moduler'] ?? []) as $m) {
      $m = self::sjekkModul($m);
      if (isset($ut[$m['id']])) feil('unavailable', 'Opplæringsfilen har modulen ' . $m['id'] . ' to ganger.', 503);
      $ut[$m['id']] = $m;
    }
    return self::$katalog = $ut;
  }

  /** Hvem en modul gjelder for: en av GJELDER, eller (lokale opplæringer) en rolle i SMS (duty:id) eller en avdeling (dept:id). */
  private static function gyldigGjelder($g): bool { return is_string($g) && (in_array($g, self::GJELDER, true) || (bool)preg_match('/^(duty|dept):[A-Za-z0-9_-]{1,60}$/', $g)); }

  private static function sjekkModul($m): array {
    $ok = is_array($m) && is_string($m['id'] ?? null) && preg_match('/^[a-z0-9][a-z0-9-]{0,59}$/', $m['id'])
      && is_string($m['tittel'] ?? null) && is_int($m['versjon'] ?? null) && $m['versjon'] >= 1
      && is_array($m['gjelder'] ?? null) && $m['gjelder'] && !array_filter($m['gjelder'], fn($g) => !self::gyldigGjelder($g))
      && is_array($m['profil'] ?? []) && !array_diff($m['profil'] ?? [], ['mil', 'easa', 'bsl'])
      && is_array($m['sporsmal'] ?? null) && count($m['sporsmal']) >= 1;
    if (!$ok) feil('unavailable', 'Opplæringsfilen har en modul med feil form.', 503);
    $sett = [];
    foreach ($m['sporsmal'] as $q) {
      $gyldig = is_array($q) && is_string($q['id'] ?? null) && is_string($q['tekst'] ?? null) && is_array($q['valg'] ?? null)
        && count($q['valg']) >= 2 && count($q['valg']) <= 5 && is_int($q['riktig'] ?? null) && $q['riktig'] >= 0 && $q['riktig'] < count($q['valg']) && !isset($sett[$q['id']]);
      if (!$gyldig) feil('unavailable', 'Opplæringsfilen har et kontrollspørsmål med feil form i modulen ' . $m['id'] . '.', 503);
      $sett[$q['id']] = true;
    }
    $m['kreverVersjon'] = max(1, min((int)($m['kreverVersjon'] ?? 1), $m['versjon']));
    $m['profil'] = array_values($m['profil'] ?? []);
    $m['krav'] = array_values(array_filter((array)($m['krav'] ?? []), fn($k) => is_string($k) && preg_match(self::KRAV_ID, $k)));
    $m['henvisning'] = is_array($m['henvisning'] ?? null) ? array_filter($m['henvisning'], 'is_string') : [];
    $m['kapittel'] = is_string($m['kapittel'] ?? null) && preg_match('/^[a-z0-9][a-z0-9-]{0,59}$/', $m['kapittel']) ? $m['kapittel'] : null;
    return $m;
  }

  /* ---------- Hvem modulene gjelder for ---------- */

  /** Det personen er på plassen, for å velge modulene. */
  private static function hvem(array $u, string $aid, $depts): array {
    $f = Roller::paa($u, $aid); $h = ['alle' => true];
    if (Tilgang::kanSkrive($u, $aid)) $h['skriv'] = true;
    if ($u['rolle'] === 'reader') $h['les'] = true;
    if (Tilgang::smAt($u, $aid)) $h['sm'] = $h['ledelse'] = true;
    if ($u['rolle'] === 'mgmt' || Tilgang::hasFull($u)) $h['ledelse'] = true;
    foreach (['lpsjef' => 'lps', 'am' => 'am', 'cmm' => 'cmm', 'ops' => 'ops', 'mnt' => 'mnt', 'trm' => 'trm', 'lpt' => 'lpt', 'el' => 'el', 'lbr' => 'lbr'] as $k => $v) if (in_array($k, $f, true)) $h[$v] = true;
    foreach ((array)$depts as $d) {
      if (self::lederAv($d, $u['id'])) $h['leder'] = true;
      if (self::iAvdeling($d, $u['id']) && is_string(felt($d, 'id'))) $h['dept:' . $d->id] = true;
      foreach ((array)felt($d, 'duties', []) as $x) if (in_array($u['id'], (array)felt($x, 'holders', []), true) && is_string(felt($x, 'id'))) $h['duty:' . $x->id] = true;
    }
    return $h;
  }
  private static function lederAv($d, string $uid): bool {
    if (felt($d, 'mgmt')) return false;
    if (felt($d, 'leader') === $uid) return true;
    $t = idag();
    return felt($d, 'deputy') === $uid && ((string)felt($d, 'deputyFrom', '') === '' || felt($d, 'deputyFrom') <= $t) && ((string)felt($d, 'deputyTo', '') === '' || felt($d, 'deputyTo') >= $t);
  }
  private static function iAvdeling($d, string $uid): bool {
    if (in_array($uid, (array)felt($d, 'members', []), true) || felt($d, 'leader') === $uid || felt($d, 'deputy') === $uid) return true;
    foreach ((array)felt($d, 'duties', []) as $x) if (in_array($uid, (array)felt($x, 'holders', []), true)) return true;
    return false;
  }

  /** Modulene som gjelder for personen på plassen, etter rollene, plassprofilen og modulene plassen har slått av. */
  public static function moduler(array $u, string $aid, ?array $oppsett = null, $depts = null): array {
    $a = Landingsplasser::hent($aid); if (!$a) return [];
    $p = array_keys(array_filter(Landingsplasser::profil($a)));
    $o = $oppsett ?? self::oppsett($aid); $depts = $depts ?? SmsLager::samling($aid, 'depts');
    $h = self::hvem($u, $aid, $depts); $ut = [];
    foreach (self::alleModuler($aid) as $id => $m) {
      if (in_array($id, $o['av'], true)) continue;
      if ($m['profil'] && !array_intersect($m['profil'], $p)) continue;
      if (!array_intersect($m['gjelder'], array_keys($h))) continue;
      $ut[$id] = $m;
    }
    return $ut;
  }

  /* ---------- Oppsett per plass ---------- */

  /** Intervallet for fornyelse (måneder, 0 = ingen) og modulene som er slått av. EASA: 24 måneder som standard (ADR.OR.D.017(f)(1)). */
  public static function oppsett(string $aid): array {
    $r = Db::rad('SELECT data FROM opplaering_oppsett WHERE landingsplass_id=?', [$aid]);
    $d = $r ? (array)JD($r['data']) : [];
    $a = Landingsplasser::hent($aid); $easa = $a ? Landingsplasser::profil($a)['easa'] : false;
    $iv = array_key_exists('intervall', $d) ? (int)$d['intervall'] : ($easa ? self::INTERVALL_EASA : 0);
    if ($easa && ($iv <= 0 || $iv > self::INTERVALL_EASA)) $iv = self::INTERVALL_EASA;
    $av = array_values(array_filter((array)($d['av'] ?? []), 'is_string'));
    $krav = array_values(array_filter((array)($d['krav'] ?? []), fn($k) => is_string($k) && preg_match(self::KRAV_ID, $k)));
    return ['intervall' => max(0, min(self::MAKS_INTERVALL, $iv)), 'av' => $av, 'krav' => $krav, 'easa' => $easa, 'endret' => $d['endret'] ?? null, 'endretAv' => $d['endretAv'] ?? null];
  }

  /* Rollemodellen 14.12.2026: opplæringslederen (Training Manager) styrer opplæringen sammen med Safety Manager. */
  private static function trm(array $u, string $aid): bool { return $u['rolle'] === 'mgmt' && in_array('trm', Roller::paa($u, $aid), true); }
  private static function styrer(array $u, string $aid): bool { return Tilgang::kanSkrive($u, $aid) && (Tilgang::smAt($u, $aid) || self::trm($u, $aid) || Tilgang::hasFull($u)); }
  private static function ledelse(array $u, string $aid): bool { return Tilgang::kanLese($u, $aid) && (Tilgang::smAt($u, $aid) || Tilgang::isMgmtAt($u, $aid) || Tilgang::hasFull($u)); }

  public static function settOppsett(array $me, string $aid, $intervall, $av, $krav = []): array {
    Tilgang::krevLese($me, $aid);
    if (!self::styrer($me, $aid)) nekt('Bare Safety Manager og opplæringslederen endrer oppsettet for opplæringen.');
    if (!is_int($intervall) || $intervall < 0 || $intervall > self::MAKS_INTERVALL) feil('invalid', 'Intervallet er fra 0 til ' . self::MAKS_INTERVALL . ' måneder.');
    $o = self::oppsett($aid);
    if ($o['easa'] && ($intervall < 1 || $intervall > self::INTERVALL_EASA)) feil('invalid', 'På en EASA-sertifisert plass er intervallet høyst 24 måneder (ADR.OR.D.017(f)(1)).');
    if (!is_array($av)) feil('invalid', 'Ugyldig liste over moduler.');
    $kat = self::alleModuler($aid); $av = array_values(array_unique(array_filter($av, fn($x) => is_string($x) && isset($kat[$x]))));
    if (!is_array($krav) || count($krav) > 50) feil('invalid', 'Ugyldig liste over kompetansekrav.');
    foreach ($krav as $k) if (!is_string($k) || !preg_match(self::KRAV_ID, $k)) feil('invalid', 'Ugyldig kompetansekrav.');
    $krav = array_values(array_unique($krav));
    $data = ['intervall' => $intervall, 'av' => $av, 'krav' => $krav, 'endret' => naa(), 'endretAv' => $me['navn']];
    Db::q('INSERT INTO opplaering_oppsett (landingsplass_id, data, endret_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE data=VALUES(data), endret_at=VALUES(endret_at)', [$aid, J($data), naa()]);
    Logg::skriv('opplaering.oppsett', 'opplaering', $aid, ['intervall' => $intervall, 'av' => $av, 'krav' => $krav], $me);
    return self::oppsett($aid);
  }

  /* ---------- Lokale opplæringer ---------- */

  /** Lokale opplæringer på plassen: [id => modul]. Arkiverte tas bare med når $medArkiverte (kvitteringer på dem vises fortsatt). */
  public static function lokale(string $aid, bool $medArkiverte = false): array {
    $ut = [];
    foreach (Db::rader('SELECT id, data, arkivert FROM opplaering_lokal WHERE landingsplass_id=? ORDER BY laget_at', [$aid]) as $r) {
      if ($r['arkivert'] && !$medArkiverte) continue;
      $m = json_decode($r['data'], true, 64, JSON_THROW_ON_ERROR); $m['id'] = $r['id'];
      $m = self::sjekkModul($m); $m['lokal'] = true; $m['arkivert'] = (bool)$r['arkivert']; $m['videoRef'] = is_string($m['videoRef'] ?? null) ? $m['videoRef'] : '';
      $ut[$r['id']] = $m;
    }
    return $ut;
  }
  /** De sentrale modulene og plassens egne. */
  public static function alleModuler(string $aid, bool $medArkiverte = false): array { return self::katalog() + self::lokale($aid, $medArkiverte); }

  private static function tekst($x, string $k, int $maks, bool $pakrevd = true): string {
    $v = felt($x, $k, ''); if (!is_string($v)) feil('invalid', 'Ugyldig verdi: ' . $k);
    $v = trim($v); if ($pakrevd && $v === '') feil('invalid', 'Fyll ut ' . $k . '.');
    if (mb_strlen($v) > $maks) feil('invalid', 'For lang tekst: ' . $k . ' (høyst ' . $maks . ' tegn).');
    return $v;
  }

  /** De lokale opplæringene med riktige svar, til Safety Manager som redigerer dem. */
  public static function lokaleRediger(array $me, string $aid): array {
    Tilgang::krevLese($me, $aid);
    if (!self::styrer($me, $aid)) nekt('Bare Safety Manager og opplæringslederen lager og endrer lokale opplæringer.');
    $ut = []; foreach (self::lokale($aid, true) as $m) $ut[] = ['id' => $m['id'], 'tittel' => $m['tittel'], 'innhold' => (string)($m['innhold'] ?? ''), 'versjon' => $m['versjon'], 'gjelder' => $m['gjelder'], 'krav' => $m['krav'],
      'videoRef' => $m['videoRef'], 'vakt' => !empty($m['vakt']), 'arkivert' => $m['arkivert'], 'sporsmal' => array_map(fn($q) => ['id' => $q['id'], 'tekst' => $q['tekst'], 'valg' => $q['valg'], 'riktig' => $q['riktig']], $m['sporsmal'])];
    return $ut;
  }

  /** Lager eller endrer en lokal opplæring. En endring av teksten, spørsmålene eller videoen gir ny versjon. kreverNy = alle må ta den på nytt. */
  public static function lagreLokal(array $me, string $aid, $x): array {
    Tilgang::krevSkrive($me, $aid);
    if (!self::styrer($me, $aid)) nekt('Bare Safety Manager og opplæringslederen lager og endrer lokale opplæringer.');
    if (!er_obj($x)) feil('invalid', 'Opplæringen mangler.');
    $id = felt($x, 'id'); if ($id !== null && (!is_string($id) || !preg_match('/^lok-[a-z0-9]{1,30}$/', $id))) feil('invalid', 'Ugyldig opplæring.');
    $tittel = self::tekst($x, 'tittel', 120); $innhold = self::tekst($x, 'innhold', 6000, false);
    $gjelder = felt($x, 'gjelder', []); if (!is_array($gjelder) || !$gjelder || count($gjelder) > 30) feil('invalid', 'Velg hvem opplæringen gjelder for.');
    foreach ($gjelder as $g) if (!self::gyldigGjelder($g)) feil('invalid', 'Ugyldig valg av hvem opplæringen gjelder for.');
    $krav = felt($x, 'krav', []); if (!is_array($krav) || count($krav) > 20) feil('invalid', 'Ugyldig liste over kompetansekrav.');
    foreach ($krav as $k) if (!is_string($k) || !preg_match(self::KRAV_ID, $k)) feil('invalid', 'Ugyldig kompetansekrav.');
    $ref = felt($x, 'videoRef', ''); if (!is_string($ref)) feil('invalid', 'Ugyldig video.');
    if ($ref !== '' && !Db::verdi('SELECT 1 FROM filer WHERE ref=? AND landingsplass_id=?', [$ref, $aid])) feil('invalid', 'Videoen finnes ikke på landingsplassen. Last den opp på nytt.');
    $qs = felt($x, 'sporsmal', []); if (!is_array($qs) || count($qs) < 1 || count($qs) > 15) feil('invalid', 'Lag mellom 1 og 15 kontrollspørsmål.');
    $sporsmal = []; $n = 0;
    foreach ($qs as $q) {
      if (!er_obj($q)) feil('invalid', 'Ugyldig kontrollspørsmål.');
      $valg = felt($q, 'valg', []); if (!is_array($valg) || count($valg) < 2 || count($valg) > 5) feil('invalid', 'Hvert spørsmål har 2 til 5 svaralternativer.');
      $valg = array_map(function ($v) { if (!is_string($v) || trim($v) === '' || mb_strlen($v) > 200) feil('invalid', 'Fyll ut alle svaralternativene (høyst 200 tegn).'); return trim($v); }, array_values($valg));
      $riktig = felt($q, 'riktig'); if (!is_int($riktig) || $riktig < 0 || $riktig >= count($valg)) feil('invalid', 'Velg riktig svar på hvert spørsmål.');
      $sporsmal[] = ['id' => 'q' . (++$n), 'tekst' => self::tekst($q, 'tekst', 300), 'valg' => $valg, 'riktig' => $riktig];
    }
    $arkivert = (bool)felt($x, 'arkivert', false); $kreverNy = (bool)felt($x, 'kreverNy', false); $vakt = (bool)felt($x, 'vakt', false);
    return Db::tx(function () use ($me, $aid, $id, $tittel, $innhold, $gjelder, $krav, $ref, $sporsmal, $arkivert, $kreverNy, $vakt) {
      $gml = $id !== null ? Db::rad('SELECT data FROM opplaering_lokal WHERE id=? AND landingsplass_id=? FOR UPDATE', [$id, $aid]) : null;
      if ($id !== null && !$gml) feil('not_found', 'Opplæringen finnes ikke.', 404);
      $g = $gml ? json_decode($gml['data'], true) : null;
      $innholdEndret = !$g || $g['innhold'] !== $innhold || $g['tittel'] !== $tittel || J($g['sporsmal']) !== J($sporsmal) || ($g['videoRef'] ?? '') !== $ref;
      $versjon = $g ? (int)$g['versjon'] + ($innholdEndret ? 1 : 0) : 1;
      $krever = $g ? ($kreverNy && $innholdEndret ? $versjon : (int)($g['kreverVersjon'] ?? 1)) : 1;
      $d = ['tittel' => $tittel, 'innhold' => $innhold, 'versjon' => $versjon, 'kreverVersjon' => $krever, 'gjelder' => array_values(array_unique($gjelder)), 'profil' => [], 'kapittel' => null,
        'krav' => array_values(array_unique($krav)), 'henvisning' => [], 'videoRef' => $ref, 'vakt' => $vakt, 'sporsmal' => $sporsmal, 'endretAv' => $me['navn']];
      $nyId = $id ?? 'lok-' . substr(ny_id('x'), 2);
      if ($gml) Db::q('UPDATE opplaering_lokal SET data=?, arkivert=?, endret_at=? WHERE id=?', [J($d), $arkivert ? 1 : 0, naa(), $nyId]);
      else Db::q('INSERT INTO opplaering_lokal (id, landingsplass_id, data, arkivert, laget_at, endret_at) VALUES (?,?,?,?,?,?)', [$nyId, $aid, J($d), $arkivert ? 1 : 0, naa(), naa()]);
      Logg::skriv($gml ? 'opplaering.lokal.endre' : 'opplaering.lokal.ny', 'opplaering', $aid . '|' . $nyId, ['versjon' => $versjon, 'kreverVersjon' => $krever, 'arkivert' => $arkivert], $me);
      return ['id' => $nyId, 'versjon' => $versjon];
    });
  }

  /** Vakten (HeliAPP, Liam 14.12.2026): opplæringene som kreves for vakten og ikke er bestått. Advarsel, ikke stopp.
      Med $start = true startes vakten likevel: det logges, og Safety Manager får en oppgave. */
  public static function vakt(array $me, string $aid, bool $start, $begrunnelse = null): array {
    Tilgang::krevSkrive($me, $aid);
    $o = self::oppsett($aid); $kv = self::kvitteringer($aid, $me['id'])[$me['id']] ?? []; $mangler = [];
    foreach (self::moduler($me, $aid, $o) as $id => $m) if (!empty($m['vakt']) && !in_array(self::status($m, $kv[$id] ?? [], $o['intervall'])['kode'], ['ok', 'snart'], true)) $mangler[] = $m['tittel'];
    $sperret = in_array('kompetanse.vakt', Overstyring::sperrer($aid), true);
    if (!$start || !$mangler) return ['mangler' => $mangler, 'sperret' => $sperret, 'min' => Overstyring::MIN];
    /* 1.105.0: vakten kan startes likevel, men bare med begrunnelse (bevisst overstyring). Safety Manager får en oppgave. */
    Overstyring::sjekkSperre($aid, 'kompetanse.vakt', $mangler);
    $why = Overstyring::begrunnelse($begrunnelse, 'kompetanse.vakt', $mangler);
    $id = Db::tx(fn() => Overstyring::registrer($me, $aid, 'kompetanse.vakt', 'vakt:' . $me['id'] . '|' . idag(), 'Startet vakten uten bestått opplæring: ' . implode(', ', $mangler) . '.', $why));
    return ['mangler' => $mangler, 'logget' => true, 'overstyring' => $id];
  }

  /** Kravene en person oppfyller med opplæringen i LuBaS (som i kompetanseoversikten). Brukes av reglene for overstyring. */
  public static function kravFor(array $u, string $aid, $depts = null): array {
    $o = self::oppsett($aid); $kv = self::kvitteringer($aid, $u['id'])[$u['id']] ?? []; $st = [];
    $mods = self::moduler($u, $aid, $o, $depts);
    foreach ($mods as $id => $m) $st[$id] = self::status($m, $kv[$id] ?? [], $o['intervall']);
    return self::kravStatus($mods, $st, $o);
  }

  /* ---------- Status ---------- */

  private static function plussMnd(string $dato, int $n): string {
    $d = new DateTime($dato . ' 12:00', new DateTimeZone('Europe/Oslo')); $dag = (int)$d->format('d');
    $d->modify('first day of this month')->modify(sprintf('%+d months', $n));
    $d->setDate((int)$d->format('Y'), (int)$d->format('m'), min($dag, (int)$d->format('t')));
    return $d->format('Y-m-d');
  }

  /** Status for én modul ut fra personens kvitteringer (eldste først). */
  public static function status(array $m, array $kv, int $intervall): array {
    $gyldige = array_values(array_filter($kv, fn($k) => (int)$k['versjon'] >= $m['kreverVersjon']));
    if (!$gyldige) {
      if ($kv) return ['kode' => 'ny', 'tekst' => 'Ny versjon, ta opplæringen på nytt', 'tone' => 'warn', 'dato' => end($kv)['dato'], 'utloper' => null, 'kvittering' => end($kv)['id']];
      return ['kode' => 'mangler', 'tekst' => 'Ikke fullført', 'tone' => 'warn', 'dato' => null, 'utloper' => null, 'kvittering' => null];
    }
    $utl = null;
    if ($intervall > 0) {
      foreach ($gyldige as $k) {
        /* ADR.OR.D.017(f)(1): fornyelse de siste tre kalendermånedene før utløpet gir nytt intervall fra utløpsdatoen. */
        $vindu = $utl ? self::plussMnd(substr($utl, 0, 7) . '-01', -2) : null;
        $utl = ($utl && $k['dato'] >= $vindu && $k['dato'] <= $utl) ? self::plussMnd($utl, $intervall) : self::plussMnd($k['dato'], $intervall);
      }
    }
    $siste = end($gyldige);
    $s = ['kode' => 'ok', 'tekst' => 'Fullført', 'tone' => 'ok', 'dato' => $siste['dato'], 'utloper' => $utl, 'kvittering' => $siste['id']];
    if ($utl && $utl < idag()) { $s['kode'] = 'utlopt'; $s['tekst'] = 'Utløpt'; $s['tone'] = 'crit'; }
    elseif ($utl && $utl <= idag(30)) { $s['kode'] = 'snart'; $s['tekst'] = 'Fornyes snart'; $s['tone'] = 'warn'; }
    return $s;
  }

  /** Kvitteringene på plassen, gruppert: [bruker => [modul => [kvittering, …]]], eldste først. */
  private static function kvitteringer(string $aid, ?string $uid = null): array {
    $sql = 'SELECT id, bruker_id, modul, versjon, dato FROM opplaering_kvittering WHERE landingsplass_id=?' . ($uid !== null ? ' AND bruker_id=?' : '') . ' ORDER BY nr';
    $ut = []; foreach (Db::rader($sql, $uid !== null ? [$aid, $uid] : [$aid]) as $r) $ut[$r['bruker_id']][$r['modul']][] = $r;
    return $ut;
  }

  /** Kompetansekravene opplæringen er bevis for, per person: [krav => [fullført, dato, utløper, moduler, ferdige]].
      Et krav er oppfylt når alle modulene som gjelder for personen og er koblet til kravet, er fullført. Kravene i oppsettet gjelder hele opplæringen. */
  public static function kravStatus(array $moduler, array $status, array $oppsett): array {
    $per = [];
    foreach ($moduler as $id => $m) foreach (array_unique(array_merge($m['krav'], $oppsett['krav'])) as $k) $per[$k][] = $id;
    $ut = [];
    foreach ($per as $k => $ids) {
      $ferdig = array_filter($ids, fn($i) => in_array($status[$i]['kode'] ?? '', ['ok', 'snart'], true));
      $dato = null; $utl = null;
      if (count($ferdig) === count($ids)) foreach ($ids as $i) {
        if ($dato === null || $status[$i]['dato'] > $dato) $dato = $status[$i]['dato'];
        if ($status[$i]['utloper'] && ($utl === null || $status[$i]['utloper'] < $utl)) $utl = $status[$i]['utloper'];
      }
      $ut[$k] = ['fullfort' => count($ferdig) === count($ids), 'dato' => $dato, 'utloper' => $utl, 'moduler' => count($ids), 'ferdige' => count($ferdig),
        'titler' => array_values(array_map(fn($i) => $moduler[$i]['tittel'], $ids))];
    }
    return $ut;
  }

  /** Henvisningen for plassens profil (militær, EASA, BSL). */
  private static function henvisning(array $m, array $profil): string {
    $h = []; foreach ($profil as $p) if (isset($m['henvisning'][$p])) $h[] = $m['henvisning'][$p];
    return implode('; ', array_unique($h));
  }

  /** Modulen slik nettleseren får den: uten riktige svar. */
  private static function pub(array $m, array $videoer, array $profil = []): array {
    return ['id' => $m['id'], 'tittel' => $m['tittel'], 'versjon' => $m['versjon'], 'innhold' => (string)($m['innhold'] ?? ''), 'henvisning' => self::henvisning($m, $profil), 'krav' => $m['krav'],
      'kapittel' => $m['kapittel'], 'video' => ($m['kapittel'] !== null && isset($videoer[$m['kapittel']])) || !empty($m['videoRef']), 'videoRef' => (string)($m['videoRef'] ?? ''), 'lokal' => !empty($m['lokal']), 'minutter' => (int)($m['minutter'] ?? 0),
      'sporsmal' => array_map(fn($q) => ['id' => $q['id'], 'tekst' => $q['tekst'], 'valg' => array_values($q['valg'])], $m['sporsmal'])];
  }

  private static function profilAv(string $aid): array { $a = Landingsplasser::hent($aid); return $a ? array_keys(array_filter(Landingsplasser::profil($a))) : []; }
  private static function videoer(): array { return class_exists('Veiledning') ? Veiledning::videoer() : []; }

  /** Min opplæring på én plass: modulene med status, og om jeg kan se oversikten. */
  public static function mine(array $me, string $aid): array {
    Tilgang::krevLese($me, $aid);
    $o = self::oppsett($aid); $kv = self::kvitteringer($aid, $me['id'])[$me['id']] ?? []; $v = self::videoer(); $ut = []; $st = [];
    $pr = self::profilAv($aid); $mods = self::moduler($me, $aid, $o);
    foreach ($mods as $id => $m) { $st[$id] = self::status($m, $kv[$id] ?? [], $o['intervall']); $ut[] = self::pub($m, $v, $pr) + ['status' => $st[$id]]; }
    $leder = false; foreach (SmsLager::samling($aid, 'depts') as $d) if (self::lederAv($d, $me['id'])) $leder = true;
    return ['moduler' => $ut, 'krav' => (object)self::kravStatus($mods, $st, $o), 'intervall' => $o['intervall'], 'easa' => $o['easa'], 'oversikt' => self::ledelse($me, $aid) || $leder, 'styrer' => self::styrer($me, $aid)];
  }

  /** Oversikten for ledelsen (alle) og avdelingsledere (egne avdelinger). Personer med tilgang til plassen, unntatt Driftsadministrator og deaktiverte. */
  public static function oversikt(array $me, string $aid): array {
    Tilgang::krevLese($me, $aid);
    $depts = SmsLager::samling($aid, 'depts'); $led = self::ledelse($me, $aid);
    $mine = []; foreach ($depts as $d) if (self::lederAv($d, $me['id'])) $mine[] = $d;
    if (!$led && !$mine) nekt('Bare ledelsen og avdelingsledere ser opplæringen til andre.');
    $o = self::oppsett($aid); $kv = self::kvitteringer($aid); $kat = self::alleModuler($aid); $personer = [];
    foreach (Brukere::alle() as $u) {
      if ($u['rolle'] === 'admin' || $u['disabled'] || !Tilgang::har($u, $aid)) continue;
      if (!$led) { $inn = false; foreach ($mine as $d) if (self::iAvdeling($d, $u['id'])) $inn = true; if (!$inn) continue; }
      $st = []; $mods = self::moduler($u, $aid, $o, $depts);
      foreach ($mods as $id => $m) $st[$id] = self::status($m, $kv[$u['id']][$id] ?? [], $o['intervall']);
      $personer[] = ['id' => $u['id'], 'navn' => $u['navn'], 'rolle' => $u['rolle'], 'status' => (object)$st, 'krav' => (object)self::kravStatus($mods, $st, $o)];
    }
    usort($personer, fn($a, $b) => strcoll($a['navn'], $b['navn']));
    $pr = self::profilAv($aid); $mods = [];
    foreach ($kat as $id => $m) if (!$m['profil'] || array_intersect($m['profil'], $pr)) $mods[] = ['id' => $id, 'tittel' => $m['tittel'], 'versjon' => $m['versjon'], 'gjelder' => $m['gjelder'], 'krav' => $m['krav'], 'henvisning' => self::henvisning($m, $pr), 'av' => in_array($id, $o['av'], true), 'lokal' => !empty($m['lokal'])];
    return ['personer' => $personer, 'moduler' => $mods, 'oppsett' => $o, 'kjede' => $led ? self::sjekkKjede($aid) : null, 'styrer' => self::styrer($me, $aid), 'alle' => $led];
  }

  /* ---------- Fullføring og kvittering ---------- */

  private static function hashAv(array $r, string $forrige): string {
    return hash('sha256', $forrige . "\n" . J([$r['id'], $r['landingsplass_id'], $r['bruker_id'], $r['modul'], (int)$r['versjon'], $r['tittel'], $r['kanal'], (int)$r['riktige'], (int)$r['antall'], (int)$r['forsok'], $r['fullfort_at'], $r['dato']]));
  }

  /** Brukeren har sett kapitlet eller videoen og svarer på kontrollspørsmålene. Alle svar må være riktige. */
  public static function fullfor(array $me, string $aid, string $modul, $svar, string $kanal): array {
    Tilgang::krevLese($me, $aid);
    if (!in_array($kanal, self::KANALER, true)) feil('invalid', 'Ukjent kanal.');
    $mods = self::moduler($me, $aid); if (!isset($mods[$modul])) nekt('Denne opplæringen gjelder ikke for deg på landingsplassen.');
    $m = $mods[$modul];
    if (!er_obj($svar)) feil('invalid', 'Svarene mangler.');
    $feil = [];
    foreach ($m['sporsmal'] as $q) {
      $v = felt($svar, $q['id']);
      if (!is_int($v) || $v < 0 || $v >= count($q['valg'])) feil('invalid', 'Svar på alle spørsmålene.');
      if ($v !== $q['riktig']) $feil[] = $q['id'];
    }
    foreach (array_keys(get_object_vars($svar)) as $k) if (!in_array($k, array_column($m['sporsmal'], 'id'), true)) feil('invalid', 'Ukjent spørsmål.');
    $dok = $aid . '|' . $modul;
    if ($feil) {
      Logg::skriv('opplaering.ikke-bestatt', 'opplaering', $dok, ['versjon' => $m['versjon'], 'feil' => count($feil), 'antall' => count($m['sporsmal']), 'kanal' => $kanal], $me);
      return ['bestatt' => false, 'feil' => $feil, 'riktige' => count($m['sporsmal']) - count($feil), 'antall' => count($m['sporsmal'])];
    }
    return Db::tx(function () use ($me, $aid, $modul, $m, $kanal, $dok) {
      /* Låser siste kvittering på plassen, så kjeden ikke får to ledd med samme forrige. */
      $forrige = Db::rad('SELECT nr, hash, fullfort_at FROM opplaering_kvittering WHERE landingsplass_id=? ORDER BY nr DESC LIMIT 1 FOR UPDATE', [$aid]);
      $sist = Db::verdi('SELECT MAX(fullfort_at) FROM opplaering_kvittering WHERE landingsplass_id=? AND bruker_id=? AND modul=?', [$aid, $me['id'], $modul]);
      $forsok = (int)Db::verdi("SELECT COUNT(*) FROM logg WHERE bruker_id=? AND handling='opplaering.ikke-bestatt' AND dok_id=?" . ($sist ? ' AND at > ?' : ''), $sist ? [$me['id'], $dok, $sist] : [$me['id'], $dok]);
      $tid = naa();
      if ($forrige && strcmp($tid, (string)$forrige['fullfort_at']) <= 0) $tid = $forrige['fullfort_at']; /* klokken går aldri bakover i kjeden */
      $r = ['id' => ny_id('OPL'), 'landingsplass_id' => $aid, 'bruker_id' => $me['id'], 'modul' => $modul, 'versjon' => $m['versjon'], 'tittel' => $m['tittel'], 'kanal' => $kanal,
        'riktige' => count($m['sporsmal']), 'antall' => count($m['sporsmal']), 'forsok' => $forsok, 'fullfort_at' => $tid, 'dato' => idag()];
      $fh = $forrige ? (string)$forrige['hash'] : self::GENESIS; $h = self::hashAv($r, $fh);
      Db::q('INSERT INTO opplaering_kvittering (id, landingsplass_id, bruker_id, bruker_navn, modul, versjon, tittel, kanal, riktige, antall, forsok, fullfort_at, dato, forrige_hash, hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [$r['id'], $aid, $me['id'], $me['navn'], $modul, $r['versjon'], $r['tittel'], $kanal, $r['riktige'], $r['antall'], $forsok, $tid, $r['dato'], $fh, $h]);
      Logg::skriv('opplaering.fullfort', 'opplaering', $dok, ['kvittering' => $r['id'], 'versjon' => $m['versjon'], 'kanal' => $kanal], $me);
      return ['bestatt' => true, 'kvittering' => $r['id'], 'riktige' => $r['riktige'], 'antall' => $r['antall']];
    });
  }

  /** Én kvittering til visning og utskrift. Egen, eller for ledelsen og avdelingslederen til personen. */
  public static function kvittering(array $me, string $id): array {
    $r = Db::rad('SELECT * FROM opplaering_kvittering WHERE id=?', [$id]); if (!$r) feil('not_found', 'Kvitteringen finnes ikke.', 404);
    $aid = $r['landingsplass_id'];
    if (!Tilgang::kanLese($me, $aid)) nekt();
    if ($r['bruker_id'] !== $me['id'] && !self::ledelse($me, $aid)) {
      $ok = false; foreach (SmsLager::samling($aid, 'depts') as $d) if (self::lederAv($d, $me['id']) && self::iAvdeling($d, $r['bruker_id'])) $ok = true;
      if (!$ok) nekt('Du kan bare se dine egne kvitteringer.');
    }
    $kat = self::alleModuler($aid, true); $m = $kat[$r['modul']] ?? null; $a = Landingsplasser::hent($aid);
    $sporsmal = $m && (int)$m['versjon'] === (int)$r['versjon'] ? array_map(fn($q) => $q['tekst'], $m['sporsmal']) : [];
    return ['id' => $r['id'], 'landingsplass' => (string)felt($a, 'name', $aid), 'icao' => (string)felt($a, 'icao', ''), 'navn' => $r['bruker_navn'], 'modul' => $r['modul'], 'tittel' => $r['tittel'],
      'versjon' => (int)$r['versjon'], 'kanal' => $r['kanal'], 'riktige' => (int)$r['riktige'], 'antall' => (int)$r['antall'], 'forsok' => (int)$r['forsok'], 'tid' => $r['fullfort_at'], 'dato' => $r['dato'],
      'henvisning' => $m ? self::henvisning($m, self::profilAv($aid)) : '', 'sporsmal' => $sporsmal, 'hash' => $r['hash'], 'kjede' => self::sjekkKjede($aid)['ok']];
  }

  /** Personens kvitteringer på én plass (historikken i kompetanseoversikten). */
  public static function historikk(array $me, string $aid, string $uid): array {
    Tilgang::krevLese($me, $aid);
    if ($uid !== $me['id'] && !self::ledelse($me, $aid)) {
      $ok = false; foreach (SmsLager::samling($aid, 'depts') as $d) if (self::lederAv($d, $me['id']) && self::iAvdeling($d, $uid)) $ok = true;
      if (!$ok) nekt('Du kan bare se din egen opplæring.');
    }
    return array_map(fn($r) => ['id' => $r['id'], 'modul' => $r['modul'], 'tittel' => $r['tittel'], 'versjon' => (int)$r['versjon'], 'kanal' => $r['kanal'], 'dato' => $r['dato'], 'tid' => $r['fullfort_at'], 'forsok' => (int)$r['forsok']],
      Db::rader('SELECT * FROM opplaering_kvittering WHERE landingsplass_id=? AND bruker_id=? ORDER BY nr DESC', [$aid, $uid]));
  }

  /** Sjekker kjeden av kvitteringer på plassen. */
  public static function sjekkKjede(string $aid): array {
    $forrige = self::GENESIS; $n = 0;
    foreach (Db::rader('SELECT * FROM opplaering_kvittering WHERE landingsplass_id=? ORDER BY nr', [$aid]) as $r) {
      $n++;
      if ($r['forrige_hash'] !== $forrige || !hash_equals($r['hash'], self::hashAv($r, $forrige))) return ['ok' => false, 'antall' => $n, 'brudd' => $r['id']];
      $forrige = $r['hash'];
    }
    return ['ok' => true, 'antall' => $n, 'brudd' => null];
  }

  /* ---------- Eksport, innsyn og anonymisering ---------- */

  /** Til eksport av landingsplassen: alle kvitteringene og oppsettet. */
  public static function eksport(string $aid): array {
    $kv = array_map(fn($r) => ['id' => $r['id'], 'bruker' => $r['bruker_id'], 'navn' => $r['bruker_navn'], 'modul' => $r['modul'], 'versjon' => (int)$r['versjon'], 'tittel' => $r['tittel'], 'kanal' => $r['kanal'],
      'riktige' => (int)$r['riktige'], 'antall' => (int)$r['antall'], 'forsok' => (int)$r['forsok'], 'tid' => $r['fullfort_at'], 'dato' => $r['dato'], 'forrigeHash' => $r['forrige_hash'], 'hash' => $r['hash']],
      Db::rader('SELECT * FROM opplaering_kvittering WHERE landingsplass_id=? ORDER BY nr', [$aid]));
    return ['oppsett' => self::oppsett($aid), 'kvitteringer' => $kv];
  }

  /** Mine kvitteringer på alle plasser (innsyn). */
  public static function mineKvitteringer(string $uid): array {
    return array_map(fn($r) => ['landingsplass' => $r['landingsplass_id'], 'tittel' => $r['tittel'], 'versjon' => (int)$r['versjon'], 'kanal' => $r['kanal'], 'tid' => $r['fullfort_at']],
      Db::rader('SELECT * FROM opplaering_kvittering WHERE bruker_id=? ORDER BY nr', [$uid]));
  }

  /** Anonymisering: navnet byttes. Navnet er ikke med i kjeden, så kjeden holder. */
  public static function anonymiser(string $uid, string $erstatt): int {
    return Db::q('UPDATE opplaering_kvittering SET bruker_navn=? WHERE bruker_id=? AND bruker_navn<>?', [$erstatt, $uid, $erstatt])->rowCount();
  }
}
