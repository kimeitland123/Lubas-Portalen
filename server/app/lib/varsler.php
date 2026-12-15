<?php
/* Daglige varsler på e-post (1.28.0, Liam 12.12.2026). Bygger videre på fristvarselet (K15) og grunnlaget 6.9.
   - E-posten sier bare hvor mange ting som er nye. Den sier aldri hva saken gjelder, og har verken navn eller landingsplass.
   - Hver bruker får høyst én e-post om dagen. Den sendes fra den daglige jobben som før (cli/fristvarsel.php). Ingen ny cron-jobb.
   - Hver ting varsles én gang. Det som er varslet, står i brukere.varsel_logg (nøkkel => dato). Nøkler for ting som ikke venter lenger, fjernes.
   - Brukeren velger typene selv (brukere.varsel_valg). «Frist i morgen» følger den gamle bryteren varsel_epost, så forrige versjon virker likt.
   - Feiler e-posten, lagres ikke hva som er varslet. Da kommer det samme med neste dag.
   Typene og hvem som får dem:
   - frist: egne frister i morgen (samme regler som Min kalender).
   - forfalt: egne tiltak, oppgaver og kontroller som har passert fristen (siste 365 dager).
   - kompetanse: egen kompetanse som utløper innen 30 dager eller har utløpt, og det samme for personer i avdelinger brukeren leder.
   - godkjenning: risikovurderinger til aksept (etter akseptkriteriene), endringer til godkjenning (øverste leder), arbeid som er registrert
     (Safety Manager og landingsplassjef) og dokumentversjoner til godkjenning (samme regler som dokumentasjonen, med firøyneprinsippet).
   - lese: dokumenter med «lest og forstått» som brukeren ikke har bekreftet.
   - plass: konsesjon eller godkjenning for BSL-plassen som utløper innen 90 og 30 dager (landingsplassjef og Safety Manager).
   - oppbevaring: poster som når oppbevaringstiden på fem år innen 90 dager (ADR.OR.D.035, godkjent 12.12.2026). Én gang i måneden per plass,
     til landingsplassjef, Safety Manager og ansvarlig leder. Ingenting slettes. Sletting bygges eventuelt som egen funksjon. */
declare(strict_types=1);

final class Varslinger {
  const TYPER = [
    'frist' => 'Frister i morgen',
    'forfalt' => 'Tiltak, oppgaver og kontroller som har passert fristen',
    'kompetanse' => 'Kompetanse som utløper innen 30 dager eller har utløpt',
    'godkjenning' => 'Noe venter på din godkjenning',
    'lese' => 'Dokumenter du skal lese og bekrefte',
    'plass' => 'Konsesjon eller godkjenning for landingsplassen utløper',
    'oppbevaring' => 'Poster når oppbevaringstiden på fem år',
  ];
  /* Listene i SMS som har oppbevaringstid på fem år etter at posten ble laget eller sist endret. Risikovurderinger og kompetanse har egne regler. */
  const OPPBEVARING = ['reports', 'tasks', 'meetings', 'revs', 'checks', 'changes', 'journal', 'lessons', 'works'];
  const OPPBEVARING_AAR = 5;
  /* Teksten per type i e-posten. Bare tall, aldri innhold. */
  private const LINJE = [
    'frist' => ['en frist i morgen', '%d frister i morgen'],
    'forfalt' => ['ett tiltak, en oppgave eller en kontroll har passert fristen', '%d tiltak, oppgaver eller kontroller har passert fristen'],
    'kompetanse' => ['én kompetanse utløper snart eller har utløpt', '%d kompetanser utløper snart eller har utløpt'],
    'godkjenning' => ['én ting venter på din godkjenning', '%d ting venter på din godkjenning'],
    'lese' => ['ett dokument du skal lese og bekrefte', '%d dokumenter du skal lese og bekrefte'],
    'plass' => ['konsesjon eller godkjenning for en landingsplass utløper snart', 'konsesjon eller godkjenning utløper snart (%d varsler)'],
    'oppbevaring' => ['poster på en landingsplass når oppbevaringstiden på fem år innen 90 dager', 'poster på %d landingsplasser når oppbevaringstiden på fem år innen 90 dager'],
  ];
  /** E-postene som er sendt i denne kjøringen (til testene). */
  public static array $sendt = [];
  /** SMS og dokumentasjon per plass, lest én gang per kjøring. */
  private static array $plasser = [];

  /* ---------- Valgene ---------- */

  /** Brukerens valg. Alle typer er på til brukeren slår dem av. */
  public static function valg(array $u): array {
    $lagret = JD($u['varsel_valg'] ?? null); $ut = [];
    foreach (array_keys(self::TYPER) as $t) $ut[$t] = $t === 'frist' ? (!array_key_exists('varsel_epost', $u) || (bool)$u['varsel_epost']) : felt($lagret, $t, true) !== false;
    return $ut;
  }
  /** Lagrer valgene. Bare kjente typer og sann/usann godtas. */
  public static function sett(array $me, $valg): array {
    if ($me['rolle'] === 'admin') feil('invalid', 'Driftsadministrator får ikke disse varslene.');
    if (!er_obj($valg)) feil('invalid', 'Ugyldige valg for varsler.');
    $ny = self::valg($me);
    foreach (get_object_vars($valg) as $t => $v) {
      if (!isset(self::TYPER[$t]) || !is_bool($v)) feil('invalid', 'Ugyldig valg for varsler: ' . mb_substr((string)$t, 0, 40));
      $ny[$t] = $v;
    }
    $resten = array_diff_key($ny, ['frist' => 1]);
    try { Db::q('UPDATE brukere SET varsel_epost=?, varsel_valg=? WHERE id=?', [$ny['frist'] ? 1 : 0, J($resten), $me['id']]); }
    catch (Throwable $e) { feil('unavailable', 'Databasen er ikke oppdatert ennå.', 503); }
    Logg::skriv('varsel.valg', 'users', $me['id'], ['valg' => $ny], $me);
    return ['mailPrefs' => $ny, 'mailNotify' => $ny['frist']];
  }

  /* ---------- Hva som venter ---------- */

  private static function dagPlus(string $d, string $endring): string { $x = new DateTime($d . ' 12:00', new DateTimeZone('Europe/Oslo')); $x->modify($endring); return $x->format('Y-m-d'); }
  private static function dato($v): string { $d = substr((string)$v, 0, 10); return preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) ? $d : ''; }

  private static function plass(string $aid): ?array {
    if (!array_key_exists($aid, self::$plasser)) {
      $a = Landingsplasser::hent($aid); $st = $a && !felt($a, 'archived') ? Register::data('sms', $aid) : null;
      $aktive = er_obj($st) ? array_column(Db::rader("SELECT t.bruker_id FROM tilgang t JOIN brukere b ON b.id=t.bruker_id WHERE t.landingsplass_id=? AND b.disabled=0 AND b.rolle IN ('mgmt','user','reader')", [$aid]), 'bruker_id') : [];
      self::$plasser[$aid] = er_obj($st) ? ['a' => $a, 'st' => $st, 'docs' => Register::data('adm', $aid), 'aktive' => array_fill_keys($aktive, true)] : null;
    }
    return self::$plasser[$aid];
  }
  /* Funksjonen på plassen, også som stedfortreder i perioden. */
  private static function harF(array $u, string $aid, object $st, string $f): bool { return in_array($f, Roller::paa($u, $aid), true) || Tilgang::stedfortreder((string)$u['id'], $f, $st); }
  private static function iAvdeling(object $d, string $uid): bool {
    return in_array($uid, (array)felt($d, 'members', []), true) || felt($d, 'leader') === $uid || felt($d, 'deputy') === $uid || Skrivetilgang::innehaver($d, $uid);
  }
  private static function stedfortrederAktiv(object $d, string $idag): bool {
    return (string)felt($d, 'deputy', '') !== '' && ((string)felt($d, 'deputyFrom', '') === '' || felt($d, 'deputyFrom') <= $idag) && ((string)felt($d, 'deputyTo', '') === '' || felt($d, 'deputyTo') >= $idag);
  }

  /** Kompetansekravene for en person, som userRoles i skjermbildet: roller personen har i avdelingene, og krav til alle i en avdeling. */
  private static function krav(string $uid, object $st): array {
    $depts = array_values(array_filter((array)felt($st, 'depts', []), 'er_obj')); $ut = [];
    foreach ((array)felt($st, 'roles', []) as $r) {
      if (!er_obj($r)) continue; $rid = (string)felt($r, 'id', ''); $har = false;
      if ($rid === 'c-e-alle') $har = true;
      elseif ($rid === 'c-airside') { foreach ($depts as $d) if (felt($d, 'airside') && self::iAvdeling($d, $uid)) $har = true; }
      else foreach ($depts as $d) foreach ((array)felt($d, 'duties', []) as $p) if (er_obj($p) && felt($p, 'id') === $rid && in_array($uid, (array)felt($p, 'holders', []), true)) $har = true;
      if ($har) foreach ((array)felt($r, 'reqs', []) as $q) if (er_obj($q) && is_string(felt($q, 'id'))) $ut[$q->id] = $ut[$q->id] ?? $q;
    }
    foreach ($depts as $d) if (self::iAvdeling($d, $uid)) foreach ((array)felt($d, 'reqs', []) as $q) if (er_obj($q) && is_string(felt($q, 'id'))) $ut[$q->id] = $ut[$q->id] ?? $q;
    return $ut;
  }
  /** Kompetanse som utløper innen 30 dager eller har utløpt, for én person. Utløp regnes fra gyldigheten når det ikke er satt (som compExp). */
  private static function kompetanse(string $aid, string $uid, object $st, string $idag): array {
    $comps = []; foreach ((array)felt($st, 'comps', []) as $c) if (er_obj($c) && is_string(felt($c, 'id'))) $comps[$c->id] = $c;
    $grense = self::dagPlus($idag, '+30 days'); $ut = [];
    foreach (self::krav($uid, $st) as $qid => $q) {
      if (felt($q, 'required') === false) continue;
      $c = $comps[$uid . ':' . $qid] ?? null; if (!$c || self::dato(felt($c, 'date')) === '') continue;
      $exp = self::dato(felt($c, 'exp'));
      /* Språkferdighet (1.38.0): ekspertnivå har ingen ny vurdering, og under operativt nivå er kravet ikke oppfylt (vises i SMS). */
      if ($exp === '' && in_array((int)felt($c, 'level', 0), [3, 6], true)) continue;
      $mnd = felt($q, 'validMonths');
      if ($exp === '' && is_numeric($mnd) && (int)$mnd > 0) $exp = self::dagPlus(self::dato(felt($c, 'date')), '+' . (int)$mnd . ' months');
      if ($exp === '' || $exp > $grense) continue;
      $ut[] = "kompetanse:$aid:$uid:$qid:$exp:" . ($exp < $idag ? 'ute' : 'snart');
    }
    return $ut;
  }

  /** Det som venter på brukeren nå, som nøkler per type. «frist» er antall frister i morgen. */
  public static function finn(array $u, string $idag, string $imorgen): array {
    $ut = array_fill_keys(array_keys(self::TYPER), []); $uid = (string)$u['id'];
    if ($u['disabled'] || !in_array($u['rolle'], ['mgmt', 'user', 'reader'], true)) return $ut;
    $igaar = self::dagPlus($idag, '-1 day'); $aarSiden = self::dagPlus($idag, '-365 days');
    foreach ($u['airportIds'] ?? [] as $aid) {
      $aid = (string)$aid; if (!Tilgang::kanLese($u, $aid)) continue;
      $p = self::plass($aid); if (!$p) continue;
      $a = $p['a']; $st = $p['st']; $navn = (string)felt($a, 'name', $aid);
      $skriv = Tilgang::kanSkrive($u, $aid);

      foreach (Kalender::plass($u, $aid, $navn, $st, $imorgen, $imorgen) as $x) $ut['frist'][] = 'frist:' . $aid . ':' . md5(J($x));
      foreach (Kalender::plass($u, $aid, $navn, $st, $aarSiden, $igaar) as $x)
        if (!in_array($x['kind'], ['Møte', 'Revisjon'], true)) $ut['forfalt'][] = "forfalt:$aid:" . substr(md5($x['kind'] . '|' . $x['open'] . '|' . $x['text'] . '|' . $x['date']), 0, 16);

      /* Kompetanse: egen, og for dem i avdelinger brukeren leder (også som stedfortreder i perioden). Bare aktive brukere på plassen. */
      $personer = [$uid => true];
      foreach ((array)felt($st, 'depts', []) as $d) {
        if (!er_obj($d) || !(felt($d, 'leader') === $uid || (felt($d, 'deputy') === $uid && self::stedfortrederAktiv($d, $idag)))) continue;
        foreach (array_merge((array)felt($d, 'members', []), [felt($d, 'leader'), felt($d, 'deputy')]) as $m) if (is_string($m) && $m !== '') $personer[$m] = true;
        foreach ((array)felt($d, 'duties', []) as $pl) if (er_obj($pl)) foreach ((array)felt($pl, 'holders', []) as $m) if (is_string($m) && $m !== '') $personer[$m] = true;
      }
      foreach (array_keys(array_intersect_key($personer, $p['aktive'])) as $pid) array_push($ut['kompetanse'], ...self::kompetanse($aid, (string)$pid, $st, $idag));

      /* Godkjenning. Lesetilgang godkjenner ikke. */
      if ($skriv) {
        foreach ((array)felt($st, 'risks', []) as $k) {
          if (!er_obj($k) || felt($k, 'status') !== 'Til akseptanse') continue;
          $n = Signatur::restniva($k, $st); if ($n !== null && Signatur::kanAkseptere($u, $aid, $st, $n)) $ut['godkjenning'][] = "godkjenning:$aid:risiko:" . felt($k, 'id');
        }
        $topp = Signatur::toppleder($u, $aid, $st);
        if ($topp) foreach ((array)felt($st, 'changes', []) as $c) if (er_obj($c) && felt($c, 'step') === 'Til godkjenning') $ut['godkjenning'][] = "godkjenning:$aid:endring:" . felt($c, 'id');
        if (self::harF($u, $aid, $st, 'smgr') || self::harF($u, $aid, $st, 'lpsjef'))
          foreach ((array)felt($st, 'works', []) as $w) if (er_obj($w) && felt($w, 'status') === 'Registrert') $ut['godkjenning'][] = "godkjenning:$aid:arbeid:" . felt($w, 'id');
      }
      $dok = Dokumenttilgang::tilVarsel($u, $aid, $p['docs']);
      foreach ($dok['godkjenn'] as $x) $ut['godkjenning'][] = "godkjenning:$aid:dokument:$x";
      foreach ($dok['les'] as $x) $ut['lese'][] = "lese:$aid:$x";

      /* Ledelsen: konsesjon eller godkjenning (BSL) og oppbevaringstid. */
      $sm = self::harF($u, $aid, $st, 'smgr'); $lps = self::harF($u, $aid, $st, 'lpsjef');
      if (($sm || $lps) && Landingsplasser::profil($a)['bsl']) {
        foreach (['konsesjonTil', 'godkjenningTil'] as $f) {
          $d = self::dato(felt($a, $f)); if ($d === '') continue;
          if ($d <= self::dagPlus($idag, '+30 days')) $ut['plass'][] = "plass:$aid:$f:$d:30";
          elseif ($d <= self::dagPlus($idag, '+90 days')) $ut['plass'][] = "plass:$aid:$f:$d:90";
        }
      }
      if ($sm || $lps || self::harF($u, $aid, $st, 'am')) {
        $fra = self::dagPlus($idag, '-' . self::OPPBEVARING_AAR . ' years'); $til = self::dagPlus($idag, '+90 days -' . self::OPPBEVARING_AAR . ' years'); $n = 0;
        foreach (self::OPPBEVARING as $liste) foreach ((array)felt($st, $liste, []) as $x) {
          if (!er_obj($x)) continue; $sist = '';
          foreach (['updatedAt', 'closedAt', 'createdAt', 'date', 'at'] as $f) { $d = self::dato(felt($x, $f)); if ($d > $sist) $sist = $d; }
          if ($sist !== '' && $sist >= $fra && $sist <= $til) $n++;
        }
        if ($n) $ut['oppbevaring'][] = "oppbevaring:$aid:" . substr($idag, 0, 7);
      }
    }
    foreach ($ut as $t => $l) $ut[$t] = array_values(array_unique($l));
    return $ut;
  }

  /** Nye ting siden forrige varsel, per type, slik e-posten ville vist dem. Lagrer ingenting. */
  public static function nye(array $u, string $idag, string $imorgen): array {
    $alle = self::finn($u, $idag, $imorgen); $logg = (array)(JD($u['varsel_logg'] ?? null) ?? []); $valg = self::valg($u); $nye = [];
    foreach ($alle as $t => $nokler) {
      if (!$valg[$t]) continue;
      $n = $t === 'frist' ? count($nokler) : count(array_filter($nokler, fn($k) => !array_key_exists($k, $logg)));
      if ($n) $nye[$t] = $n;
    }
    return ['nye' => $nye, 'alle' => $alle, 'logg' => $logg];
  }

  public static function tekst(array $nye): array {
    $linjer = [];
    foreach ($nye as $t => $n) { [$en, $flere] = self::LINJE[$t]; $linjer[] = '• ' . ($n === 1 ? $en : sprintf($flere, $n)); }
    $emne = count($nye) === 1 && isset($nye['frist']) ? 'LuBaS: frist i morgen' : 'LuBaS: nye varsler';
    $lenke = rtrim((string)Konfig::get('base_url', ''), '/');
    $tekst = "Hei\n\nDette er nytt i LuBaS:\n\n" . implode("\n", $linjer) . "\n\nLogg inn for å se hva det gjelder" . ($lenke !== '' ? ":\n$lenke" : '.')
      . "\n\nE-posten sier ikke noe om innholdet. Du velger hvilke varsler du får under Min profil i LuBaS.\n\nDenne e-posten kan ikke besvares.";
    return [$emne, $tekst];
  }

  /** Uten cron: kalles når noen åpner portalen, etter at svaret er sendt. Kjører én gang om dagen fra kl. 07, når e-post er satt opp.
      Kjører cron også, får ingen to e-poster samme dag (varsel_sendt per bruker). */
  public static function hvisTid(): void {
    if (!Epost::smtp() || getenv('LPP_EPOST_AV') || Konfig::get('ovelse')) return;
    if ((int)(new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('G') < 7) return;
    $s = Sentralt::hent('varselkjoring'); if ($s !== null && felt($s, 'dag') === idag()) return;
    $dir = (string)Konfig::get('data_dir'); if (!is_dir($dir)) return;
    $las = fopen($dir . '/.varsler.las', 'c'); if (!$las || !flock($las, LOCK_EX | LOCK_NB)) return;
    try { $s = Sentralt::hent('varselkjoring'); if ($s === null || felt($s, 'dag') !== idag()) self::kjor(); }
    finally { flock($las, LOCK_UN); fclose($las); }
  }

  /** Den daglige kjøringen. $dag er datoen for «frist i morgen» (til testene). Gir tall for loggen. */
  public static function kjor(?string $dag = null): array {
    $imorgen = $dag ?? idag(1); $idag = self::dagPlus($imorgen, '-1 day');
    self::$plasser = []; $sendt = 0; $uten = 0; $feilet = 0;
    foreach (Db::rader("SELECT id FROM brukere WHERE disabled=0 AND rolle IN ('mgmt','user','reader') AND (varsel_sendt IS NULL OR varsel_sendt<>?) ORDER BY id", [$idag]) as $r) {
      $u = Brukere::hent($r['id']); if (!$u) continue;
      try { $x = self::nye($u, $idag, $imorgen); }
      catch (Throwable $e) { error_log('LPP varsler: ' . $e->getMessage()); $feilet++; continue; }
      /* Det som fortsatt venter, beholder datoen det først ble varslet. Det som ikke venter lenger, tas ut. */
      $ny = [];
      foreach ($x['alle'] as $t => $nokler) if ($t !== 'frist') foreach ($nokler as $k) $ny[$k] = $x['logg'][$k] ?? $idag;
      if ($x['nye']) {
        [$emne, $tekst] = self::tekst($x['nye']);
        if (!Epost::send($u['epost'], $emne, $tekst)) { $feilet++; continue; }
        self::$sendt[] = [$u['epost'], $emne, $tekst]; $sendt++;
      } else $uten++;
      Db::q('UPDATE brukere SET varsel_sendt=?, varsel_logg=? WHERE id=?', [$idag, J((object)$ny), $u['id']]);
    }
    self::$plasser = [];
    Db::q('INSERT INTO sentralt (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', ['varselkjoring', J(['dag' => $idag]), naa()]);
    Logg::skriv('varsel.daglig', 'varsel', null, ['dag' => $idag, 'sendt' => $sendt, 'uten' => $uten, 'feilet' => $feilet], null);
    return ['dag' => $imorgen, 'sendt' => $sendt, 'uten' => $uten, 'feilet' => $feilet];
  }
}
