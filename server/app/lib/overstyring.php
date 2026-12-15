<?php
/* Bevisst overstyring (1.105.0, Liam 14.12.2026). LuBaS sier fra når noen gjør noe de ikke kan eller bør. Personen kan likevel gå videre,
   men bare med en begrunnelse. Portalen stopper aldri selv, i tråd med regelen for fullmakter.
   - Reglene sjekkes her på serveren. Uten gyldig begrunnelse lagres ingenting (409 krever_overstyring).
   - Hver overstyring lagres i tabellen overstyring og i loggen med kjede, og Safety Manager får en oppgave med frist på 7 dager.
     Er det Safety Manager selv som overstyrer, går oppgaven til landingsplassjefen (EASA: Accountable Manager).
   - Safety Manager kan gjøre en regel om til sperre for egen plass. Reglene kan ikke slås av.
   - Sperrer som aldri kan overstyres (tilgang, journal, kvitteringer, det som er sendt til myndigheten, aksept av risiko over eget mandat,
     lukking av sak fra myndigheten før lukkedato, pålogging) er ikke regler her. De ligger der de hører hjemme og har ingen vei rundt.
   All tilgang avgjøres her. Nettleseren får bare overstyringer fra plasser brukeren har tilgang til. */
declare(strict_types=1);

final class Overstyring {
  const MIN = 1; /* Liam 14.12.2026: det må stå noe, men ingen minste lengde. */
  const MAKS = 2000;
  const FRIST_DAGER = 7;
  const UTFALL = ['godtatt' => 'Godtatt', 'oppfolging' => 'Følges opp'];
  /* Område i planen (1–8), tittel og henvisning per profil. Henvisningene er de samme som for kompetanse og opplæring i LuBaS ellers. */
  const REGLER = [
    'kompetanse.rolle' => ['omrade' => 1, 'tittel' => 'Rolle gitt uten kompetansen rollen krever',
      'henvisning' => ['easa' => 'ADR.OR.D.017', 'bsl' => 'BSL A 1-1 § 4 d)', 'mil' => 'Forskriften § 6']],
    'kompetanse.vakt' => ['omrade' => 1, 'tittel' => 'Vakt startet uten bestått opplæring som kreves for vakten',
      'henvisning' => ['easa' => 'ADR.OR.D.017', 'bsl' => 'BSL A 1-1 § 4 d)', 'mil' => 'Forskriften § 6']],
    'fireoyne.tiltak' => ['omrade' => 2, 'tittel' => 'Samme person fullførte og verifiserte tiltaket',
      'henvisning' => []],
    /* 1.108.0: område 3, 4 og 6. EASA-henvisningene er kontrollert mot EAR-filen. BSL-henvisningen er fra kravregisteret (bsl:a19-p5-2d). */
    'risiko.tiltak' => ['omrade' => 3, 'tittel' => 'Tiltak i risikovurdering satt som verifisert uten at virkningen er sjekket',
      'henvisning' => ['easa' => 'ADR.OR.D.005(b)(5)', 'bsl' => 'FOR-2003-08-21-1068 § 5 (2) d']],
    'sak.lukking' => ['omrade' => 4, 'tittel' => 'Sak lukket uten årsak, verifiserte tiltak eller vurdert effekt',
      'henvisning' => ['easa' => 'ADR.OR.D.005(b)(5)', 'bsl' => 'FOR-2003-08-21-1068 § 5 (2) d']],
    'sak.frist' => ['omrade' => 4, 'tittel' => 'Frist for tiltak i sak flyttet for tredje gang',
      'henvisning' => []],
    'endring.drift' => ['omrade' => 6, 'tittel' => 'Endring satt i drift før risikovurderingen er akseptert eller tiltakene er gjort',
      'henvisning' => ['easa' => 'ADR.OR.D.005(b)(6)(ii)']],
    /* 1.109.0: område 5, 7 og 8. EASA fra EAR-filen, BSL fra kravregisteret, militær fra forskriften (FOR-2025-11-25-2328). */
    'status.apning' => ['omrade' => 5, 'tittel' => 'Plassen satt i drift med forfalt påkrevd kontroll eller åpent avvik fra kontroll',
      'henvisning' => ['easa' => 'ADR.OPS.B.015', 'bsl' => 'BSL E 4-1 § 4 (5) og § 6 (10)', 'mil' => 'Forskriften § 17']],
    'myndighet.lukking' => ['omrade' => 7, 'tittel' => 'Sak med rapportplikt lukket før den er registrert som rapportert til myndigheten',
      'henvisning' => ['easa' => 'ADR.OR.C.030', 'bsl' => '(EU) 376/2014', 'mil' => 'Forskriften § 16']],
    'dokument.bruk' => ['omrade' => 8, 'tittel' => 'Kontroll registrert etter prosedyre som er utløpt for revisjon eller ikke godkjent',
      'henvisning' => ['easa' => 'ADR.OR.E.005(g)(1)']],
    /* 1.110.0: område 5, utstyr med frist for kontroll. EASA fra EAR-filen (AMC1 ADR.OPS.C.005(a)(1) og (2)(ii)), militær fra forskriften (§ 9 vedlikehold).
       Kravregisteret for BSL har ingen generell regel om kontroll av utstyr, så henvisningen er regelen i styringssystemet. */
    'kontroll.utstyr' => ['omrade' => 5, 'tittel' => 'Kontroll registrert med utstyr som er forfalt for kontroll eller ute av drift',
      'henvisning' => ['easa' => 'AMC1 ADR.OPS.C.005', 'mil' => 'Forskriften § 9']],
  ];
  /* Saker fra myndigheten. De lukkes først når lukkedatoen fra myndigheten er registrert (sperre, ikke regel). */
  const MYNDIGHET_KILDER = ['Tilsyn fra militær luftfartsmyndighet', 'Tilsyn fra myndigheten'];
  const FRIST_GANG = 3;

  /* ---------- Oppsett: regler som er gjort om til sperre ---------- */

  public static function sperrer(string $aid): array {
    $r = Db::rad('SELECT data FROM overstyring_oppsett WHERE landingsplass_id=?', [$aid]);
    $d = $r ? JD($r['data']) : null;
    return array_values(array_intersect(array_keys(self::REGLER), array_map('strval', (array)felt($d, 'sperrer', []))));
  }
  public static function settOppsett(array $me, string $aid, $sperrer): array {
    Tilgang::krevLese($me, $aid);
    if (!self::styrer($me, $aid)) nekt('Bare Safety Manager endrer oppsettet for overstyring.');
    if (!is_array($sperrer)) feil('invalid', 'Ugyldig liste over sperrer.');
    $ny = [];
    foreach ($sperrer as $s) { if (!is_string($s) || !isset(self::REGLER[$s])) feil('invalid', 'Ukjent regel.'); $ny[$s] = true; }
    $ny = array_keys($ny); sort($ny);
    $for = self::sperrer($aid);
    Db::q('REPLACE INTO overstyring_oppsett (landingsplass_id, data, endret_at) VALUES (?,?,?)', [$aid, J(['sperrer' => $ny]), naa()]);
    if ($for !== $ny) Logg::skriv('overstyring.oppsett', 'overstyring', $aid, ['sperrer' => $ny, 'for' => $for], $me);
    return self::liste($me, $aid);
  }

  /* ---------- Tilgang ---------- */

  private static function styrer(array $u, string $aid): bool { return Tilgang::kanSkrive($u, $aid) && (Tilgang::smAt($u, $aid) || Tilgang::hasFull($u)); }
  private static function ledelse(array $u, string $aid): bool { return Tilgang::kanLese($u, $aid) && (Tilgang::smAt($u, $aid) || Tilgang::isMgmtAt($u, $aid) || Tilgang::hasFull($u)); }
  /* Lesetilgang ser rapporten, men kan ikke overstyre (de kan ikke gjøre handlingene uansett). */
  /* 1.116.0: å vurdere krever en rolle på plassen. Ledelse uten rolle ser overstyringene, men vurderer dem ikke. */
  private static function vurderer(array $u, string $aid): bool { return Tilgang::kanLese($u, $aid) && (Tilgang::smAt($u, $aid) || Tilgang::lederrolleAt($u, $aid) || Tilgang::hasFull($u)); }
  private static function serAlle(array $u, string $aid): bool { return self::ledelse($u, $aid) || (Tilgang::kanLese($u, $aid) && !Tilgang::kanSkrive($u, $aid)); }

  /* ---------- Sjekk og registrering ---------- */

  /** Begrunnelsen, kontrollert. Mangler den eller er for kort, stopper handlingen med 409 og en liste over hva som mangler. */
  public static function begrunnelse($tekst, string $regel, array $funn): string {
    $t = is_string($tekst) ? trim(preg_replace('/\s+/u', ' ', $tekst)) : '';
    if (mb_strlen($t) >= self::MIN) return mb_substr($t, 0, self::MAKS);
    $r = self::REGLER[$regel] ?? ['tittel' => $regel];
    feil('krever_overstyring', $r['tittel'] . ': ' . implode('; ', array_slice($funn, 0, 8)) . '. Skriv en begrunnelse for å fortsette likevel.', 409);
  }

  /** Stopper hvis regelen er gjort om til sperre på plassen. */
  public static function sjekkSperre(string $aid, string $regel, array $funn): void {
    if (in_array($regel, self::sperrer($aid), true))
      feil('sperret', self::REGLER[$regel]['tittel'] . ': ' . implode('; ', array_slice($funn, 0, 8)) . '. Safety Manager har satt dette som sperre på plassen.', 409);
  }

  private static function profiler(string $aid): array { $a = Landingsplasser::hent($aid); return $a ? array_keys(array_filter(Landingsplasser::profil($a))) : []; }
  public static function henvisning(string $regel, array $profiler): string {
    $h = self::REGLER[$regel]['henvisning'] ?? []; $ut = [];
    foreach (['easa', 'bsl', 'mil'] as $p) if (in_array($p, $profiler, true) && isset($h[$p])) $ut[] = $h[$p];
    return $ut ? implode(', ', array_unique($ut)) : 'Regel i styringssystemet';
  }

  /** Funksjonen som får oppgaven: Safety Manager, eller landingsplassjefen (EASA: Accountable Manager) når Safety Manager selv overstyrer. */
  private static function mottaker(array $u, string $aid): string {
    if (!in_array('smgr', Roller::paa($u, $aid), true)) return 'f:smgr';
    return in_array('easa', self::profiler($aid), true) ? 'f:am' : 'f:lpsjef';
  }

  /** Lagrer overstyringen, fører den i loggen og legger en oppgave i SMS. Med $reg legges oppgaven i registeret som er i ferd med å lagres
   *  (samme transaksjon). Uten $reg oppdateres SMS-registeret her. Returnerer id-en. */
  public static function registrer(array $u, string $aid, string $regel, string $objekt, string $hva, string $begrunnelse, ?object $reg = null): string {
    if (!isset(self::REGLER[$regel])) feil('invalid', 'Ukjent regel.');
    $id = ny_id('OV'); $tid = naa(); $mottaker = self::mottaker($u, $aid);
    $hva = mb_substr(trim($hva), 0, 500); $objekt = mb_substr($objekt, 0, 120);
    Db::q('INSERT INTO overstyring (id, landingsplass_id, bruker_id, bruker_navn, regel, objekt, hva, begrunnelse, henvisning, mottaker, laget_at, dato) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [$id, $aid, $u['id'], $u['navn'], $regel, $objekt, $hva, $begrunnelse, self::henvisning($regel, self::profiler($aid)), $mottaker, $tid, idag()]);
    Logg::skriv('overstyring.' . $regel, 'overstyring', $aid, ['id' => $id, 'objekt' => $objekt, 'hva' => $hva, 'begrunnelse' => $begrunnelse], $u);
    $t = (object)['id' => 't' . substr(ny_id('o'), 2), 'text' => 'Vurder bevisst overstyring: ' . $u['navn'] . ' – ' . $hva . ' Begrunnelse: ' . $begrunnelse,
      'owner' => $mottaker, 'due' => idag(self::FRIST_DAGER), 'done' => false, 'createdAt' => idag(), 'createdBy' => $u['navn'],
      'src' => (object)['title' => 'Bevisst overstyring', 'ov' => $id]];
    if ($reg !== null) { $l = (array)felt($reg, 'tasks', []); $l[] = $t; $reg->tasks = $l; return $id; }
    $gml = Register::data('sms', $aid, true); if (!er_obj($gml)) $gml = new stdClass();
    $p = (object)['v' => 1, 'keys' => (object)['tasks' => (object)['t' => 'arr', 'id' => 'id', 'up' => [$t], 'rm' => [], 'nw' => [$t->id],
      'order' => array_merge(array_map(fn($x) => (string)felt($x, 'id', ''), (array)felt($gml, 'tasks', [])), [$t->id])]]];
    Register::lagre('sms', $aid, Fletting::bruk($gml, $p));
    return $id;
  }

  /* ---------- Reglene i SMS ---------- */

  /** Kalles fra Sms::endre før registeret lagres. Sjekker overgangene mellom $gammel og $resultat. */
  public static function sjekkSms(array $u, string $aid, $gammel, object $resultat): void {
    self::rolleUtenKompetanse($u, $aid, $gammel, $resultat);
    self::fireOyne($u, $aid, $gammel, $resultat);
    self::risikoTiltak($u, $aid, $gammel, $resultat);
    self::sakLukking($u, $aid, $gammel, $resultat);
    self::sakFrist($u, $aid, $gammel, $resultat);
    self::endringDrift($u, $aid, $gammel, $resultat);
    self::statusApning($u, $aid, $gammel, $resultat);
    self::dokumentBruk($u, $aid, $gammel, $resultat);
  }

  /** Liste over objekter med id, slått opp på id. */
  private static function etterId($liste): array {
    $ut = []; foreach ((array)$liste as $x) if (er_obj($x) && is_string(felt($x, 'id')) && felt($x, 'id') !== '') $ut[$x->id] = $x; return $ut;
  }
  private static function tekst($v): string { return is_string($v) ? trim($v) : ''; }
  /** Stempelet fra forrige versjon gjelder. Det nettleseren sender, gjelder ikke. */
  private static function behold(object $ny, $gml, string $felt): void {
    if (er_obj($gml) && property_exists($gml, $felt)) $ny->$felt = $gml->$felt; else unset($ny->$felt);
  }
  /** Begrunnelsen som nettleseren sender i et felt ({why}). */
  private static function why($o): string { return er_obj($o) && !property_exists($o, 'at') ? self::tekst(felt($o, 'why')) : ''; }
  private static function stor(string $t): string { return mb_strtoupper(mb_substr($t, 0, 1)) . mb_substr($t, 1); }

  /** Område 3: tiltak i en risikovurdering settes som verifisert uten at det er registrert som implementert, eller uten plan for å kontrollere effekten. */
  private static function risikoTiltak(array $u, string $aid, $gammel, object $resultat): void {
    $for = self::etterId(felt($gammel, 'risks', []));
    foreach ((array)felt($resultat, 'risks', []) as $k) {
      if (!er_obj($k) || !is_string(felt($k, 'id'))) continue;
      $gk = $for[$k->id] ?? null; $gml = [];
      if ($gk) foreach ((array)felt($gk, 'hazards', []) as $h) foreach ((array)felt($h, 'controls', []) as $c) if (er_obj($c) && is_string(felt($c, 'id'))) $gml[$c->id] = $c;
      foreach ((array)felt($k, 'hazards', []) as $h) foreach ((array)felt($h, 'controls', []) as $c) {
        if (!er_obj($c) || !is_string(felt($c, 'id'))) continue;
        $f = $gml[$c->id] ?? null; $st = (string)felt($c, 'status', ''); $stFor = (string)felt($f, 'status', '');
        $why = self::why(felt($c, 'ov'));
        foreach (['ov', 'ovId'] as $x) self::behold($c, $f, $x);
        /* En ny risikovurdering (for eksempel en kopi) har ingen overgang å sjekke. */
        if (!$gk || $st !== 'Verifisert' || $stFor === 'Verifisert') continue;
        $grunner = [];
        if ($stFor !== 'Implementert') $grunner[] = 'tiltaket er ikke registrert som implementert' . ($stFor !== '' ? ' (nå: ' . $stFor . ')' : '');
        if (self::tekst(felt(felt($k, 'monitoring'), 'effect')) === '') $grunner[] = 'risikovurderingen har ingen plan for å kontrollere effekten (trinn 5)';
        if (!$grunner) continue;
        $navn = '«' . mb_substr((string)felt($c, 'text', ''), 0, 120) . '» i ' . $k->id;
        $funn = array_map(fn($x) => $navn . ': ' . $x, $grunner);
        self::sjekkSperre($aid, 'risiko.tiltak', $funn);
        $why = self::begrunnelse($why, 'risiko.tiltak', $funn);
        $id = self::registrer($u, $aid, 'risiko.tiltak', 'kontroll:' . $k->id . '|' . $c->id, 'Satte tiltaket ' . $navn . ' som verifisert. ' . self::stor(implode('; ', $grunner)) . '.', $why, $resultat);
        $c->ovId = $id; $c->ov = (object)['why' => $why, 'by' => $u['navn'], 'at' => naa(), 'regel' => 'risiko.tiltak'];
      }
    }
  }

  /** Funnene for å lukke en sak: årsak, tiltak og effekt. Samme regler som i SMS. */
  public static function lukkeFunn($r): array {
    $funn = [];
    if (self::tekst(felt($r, 'cause')) === '' || !count(array_filter((array)felt($r, 'causeGroups', []), 'is_string'))) $funn[] = 'årsaken er ikke registrert';
    $nv = 0; foreach ((array)felt($r, 'capa', []) as $c) if (er_obj($c) && felt($c, 'status') !== 'Verifisert') $nv++;
    if ($nv) $funn[] = $nv . ' tiltak er ikke verifisert';
    if (self::tekst(felt($r, 'evaluation')) === '') $funn[] = 'effekten av tiltakene er ikke vurdert';
    return $funn;
  }

  /** Område 4: en sak lukkes uten årsak, med tiltak som ikke er verifisert, eller uten at effekten er vurdert.
   *  Sak fra myndigheten uten lukkedato fra myndigheten er en sperre. Den kan ikke overstyres. */
  private static function sakLukking(array $u, string $aid, $gammel, object $resultat): void {
    $for = self::etterId(felt($gammel, 'reports', []));
    foreach ((array)felt($resultat, 'reports', []) as $r) {
      if (!er_obj($r) || !is_string(felt($r, 'id'))) continue;
      $f = $for[$r->id] ?? null; $why = self::why(felt($r, 'closeOv'));
      self::behold($r, $f, 'closeOv');
      if (!$f || felt($r, 'status') !== 'Lukket' || felt($f, 'status') === 'Lukket' || felt($r, 'type') === 'Forbedringsforslag') continue;
      if (in_array(felt($r, 'source'), self::MYNDIGHET_KILDER, true) && self::tekst(felt($r, 'mlaClosed')) === '')
        feil('sperret', 'Avvik fra tilsyn lukkes av myndigheten. Registrer lukkedato fra myndigheten først.', 409);
      /* Område 4 (årsak, tiltak, effekt) og område 7 (rapportplikt). Én begrunnelse dekker begge, men hver regel føres for seg. */
      $regler = array_filter(['sak.lukking' => self::lukkeFunn($r), 'myndighet.lukking' => self::rapportFunn($aid, $r)]);
      if (!$regler) { unset($r->closeOv); continue; }
      $alle = [];
      foreach ($regler as $regel => $grunner) { $funn = array_map(fn($x) => 'Sak ' . $r->id . ': ' . $x, $grunner); self::sjekkSperre($aid, $regel, $funn); $alle = array_merge($alle, $funn); }
      $why = self::begrunnelse($why, array_key_first($regler), $alle);
      $ider = [];
      foreach ($regler as $regel => $grunner) $ider[] = self::registrer($u, $aid, $regel, 'sak:' . $r->id,
        'Lukket saken ' . $r->id . ' «' . mb_substr((string)felt($r, 'title', ''), 0, 120) . '». ' . self::stor(implode('; ', $grunner)) . '.', $why, $resultat);
      $r->closeOv = (object)['why' => $why, 'by' => $u['navn'], 'at' => naa(), 'ovId' => $ider[0], 'ovIds' => $ider, 'missing' => $alle];
    }
  }

  /** Område 7: saken har rapportplikt til myndigheten, men ingen rapport er registrert for den. */
  public static function rapportFunn(string $aid, $r): array {
    if (felt(felt($r, 'mottak'), 'rapportplikt') !== 'ja') return [];
    foreach (Db::rader("SELECT data FROM mlfm_saker WHERE landingsplass_id=? AND myndighet IN ('LT','MIL')", [$aid]) as $x)
      if ((string)felt(JD($x['data']), 'reportId', '') === (string)felt($r, 'id', '')) return [];
    return ['saken har rapportplikt, men er ikke registrert som rapportert til myndigheten'];
  }

  /** Påkrevde kontroller i bruk som har forfalt. Samme regler som checkStatus i SMS. */
  public static function forfalteKontroller($reg): array {
    $t = idag(); $ut = [];
    foreach ((array)felt($reg, 'checks', []) as $c) {
      if (!er_obj($c) || !felt($c, 'required') || felt($c, 'active') === false || felt($c, 'eventDriven')) continue;
      $lok = (float)felt($c, 'localDays', 0); $iv0 = felt($c, 'intervalDays');
      $dager = $lok > 0 ? $lok : ($iv0 === null || $iv0 === '' ? null : (float)$iv0);
      if ($dager === null) continue;
      $iv = max(1, (int)round($dager)); $sist = '';
      foreach ((array)felt($c, 'records', []) as $x) { $d = self::dato(felt($x, 'date')); if ($d > $sist) $sist = $d; }
      $onb = felt($c, 'onb'); $fra = felt($onb, 'state') === 'on' ? self::dato(felt($onb, 'from')) : '';
      if ($sist !== '') $frist = self::pluss($sist, $iv);
      elseif ($fra !== '') $frist = self::pluss($fra, $iv);
      elseif (self::dato(felt($c, 'activeAt')) !== '') $frist = self::pluss(self::dato(felt($c, 'activeAt')), $iv);
      else { $ut[] = (string)felt($c, 'title', felt($c, 'id', '')) . ' (ikke registrert)'; continue; }
      if ($frist < $t) $ut[] = (string)felt($c, 'title', felt($c, 'id', '')) . ' (forfalt ' . $frist . ')';
    }
    return $ut;
  }
  private static function pluss(string $dato, int $dager): string {
    $d = new DateTime($dato . ' 12:00', new DateTimeZone('Europe/Oslo')); $d->modify('+' . $dager . ' days'); return $d->format('Y-m-d');
  }

  /** Område 5: plassen settes i drift igjen mens en påkrevd kontroll er forfalt, eller et avvik fra en kontroll er åpent. */
  public static function apningFunn($reg): array {
    $funn = array_map(fn($x) => 'påkrevd kontroll ' . $x, self::forfalteKontroller($reg));
    $apne = [];
    foreach ((array)felt($reg, 'reports', []) as $r) if (er_obj($r) && felt($r, 'source') === 'Kontroll' && felt($r, 'status') !== 'Lukket') $apne[] = (string)felt($r, 'id', '');
    if ($apne) $funn[] = 'åpent avvik fra kontroll: ' . implode(', ', array_slice($apne, 0, 10));
    return $funn;
  }
  private static function statusApning(array $u, string $aid, $gammel, object $resultat): void {
    $ny = felt($resultat, 'opStatus'); $for = felt($gammel, 'opStatus');
    if (!er_obj($ny)) return;
    $why = self::why(felt($ny, 'ov'));
    $uendret = er_obj($for) && (string)felt($ny, 'since', '') === (string)felt($for, 'since', '') && felt($ny, 'state') === felt($for, 'state');
    if ($uendret) { self::behold($ny, $for, 'ov'); return; }
    unset($ny->ov);
    $fraState = er_obj($for) ? (string)felt($for, 'state', 'open') : 'open';
    if (felt($ny, 'state') !== 'open' || $fraState === 'open') return;
    $grunner = self::apningFunn($resultat);
    if (!$grunner) return;
    self::sjekkSperre($aid, 'status.apning', $grunner);
    $why = self::begrunnelse($why, 'status.apning', $grunner);
    $id = self::registrer($u, $aid, 'status.apning', 'status:' . naa(), 'Satte landingsplassen i drift. ' . self::stor(implode('; ', $grunner)) . '.', $why, $resultat);
    $ny->ov = (object)['why' => $why, 'by' => $u['navn'], 'at' => naa(), 'ovId' => $id, 'missing' => $grunner];
  }

  /** Område 8: prosedyrene en kontroll er innført av (docRefs), sett mot dokumentasjonen. Uten dokumentasjon på plassen sjekkes ingenting. */
  public static function dokumentFunn(string $aid, $c, $adm = false): array {
    $refs = array_values(array_filter((array)felt($c, 'docRefs', []), fn($x) => er_obj($x) && is_string(felt($x, 'id'))));
    if (!$refs) return [];
    if ($adm === false) $adm = Register::data('adm', $aid);
    if (!er_obj($adm)) return [];
    $docs = self::etterId(felt($adm, 'docs', [])); $t = idag(); $ut = [];
    foreach ($refs as $ref) {
      $d = $docs[$ref->id] ?? null; $navn = '«' . (string)felt($d ?? $ref, 'title', $ref->id) . '»';
      if (!$d || felt($d, 'archived')) { $ut[] = $navn . ' er trukket tilbake eller slettet'; continue; }
      $godkjent = false; foreach ((array)felt($d, 'versions', []) as $v) if (Dokumenttilgang::godkjent($v)) $godkjent = true;
      if (!$godkjent) { $ut[] = $navn . ' har ingen godkjent versjon'; continue; }
      $rev = self::dato(felt($d, 'review'));
      if ($rev !== '' && $rev < $t) $ut[] = $navn . ' er utløpt for revisjon (frist ' . $rev . ')';
    }
    return $ut;
  }
  /** Område 5 (1.110.0): utstyret en kontroll bruker (equip), som er ute av drift eller forfalt for kontroll på datoen kontrollen er gjort. Utfaset utstyr telles ikke. */
  public static function utstyrFunn($c, $reg, string $dato): array {
    $ider = array_values(array_filter((array)felt($c, 'equip', []), 'is_string'));
    if (!$ider) return [];
    $alle = self::etterId(felt($reg, 'equipment', [])); $ut = [];
    if ($dato === '') $dato = idag();
    foreach ($ider as $id) {
      $q = $alle[$id] ?? null;
      if (!er_obj($q) || felt($q, 'active') === false) continue;
      $navn = '«' . (string)felt($q, 'name', $id) . '»'; $neste = self::dato(felt($q, 'next'));
      if (felt($q, 'us') === true) $ut[] = $navn . ' er ute av drift';
      elseif ($neste !== '' && $neste < $dato) $ut[] = $navn . ' er forfalt for kontroll (frist ' . $neste . ')';
    }
    return $ut;
  }
  /** Område 8 (prosedyren) og område 5 (utstyret) for en ny registrering av en kontroll. Én begrunnelse dekker begge, men hver regel føres for seg. */
  private static function dokumentBruk(array $u, string $aid, $gammel, object $resultat): void {
    $for = self::etterId(felt($gammel, 'checks', [])); $adm = false;
    foreach ((array)felt($resultat, 'checks', []) as $c) {
      if (!er_obj($c) || !is_string(felt($c, 'id'))) continue;
      $gc = $for[$c->id] ?? null; $gml = self::etterId(felt($gc, 'records', []));
      foreach ((array)felt($c, 'records', []) as $x) {
        if (!er_obj($x) || !is_string(felt($x, 'id'))) continue;
        $why = self::why(felt($x, 'ov')); $f = $gml[$x->id] ?? null;
        foreach (['ov', 'ovId', 'ovIds'] as $k) self::behold($x, $f, $k);
        /* Utført før LuBaS (prior) er ikke en ny gjennomføring etter prosedyren. */
        if ($f || !$gc || felt($x, 'prior') !== null) continue;
        $navn = (string)felt($c, 'title', $c->id); $dato = self::dato(felt($x, 'date'));
        if ($adm === false && felt($c, 'docRefs') !== null) $adm = Register::data('adm', $aid);
        $regler = array_filter([
          'dokument.bruk' => array_map(fn($g) => 'prosedyren ' . $g, self::dokumentFunn($aid, $c, $adm === false ? null : $adm)),
          'kontroll.utstyr' => array_map(fn($g) => 'utstyret ' . $g, self::utstyrFunn($c, $resultat, $dato)),
        ]);
        if (!$regler) continue;
        $alle = [];
        foreach ($regler as $regel => $grunner) { $funn = array_map(fn($g) => $navn . ': ' . $g, $grunner); self::sjekkSperre($aid, $regel, $funn); $alle = array_merge($alle, $funn); }
        $why = self::begrunnelse($why, array_key_first($regler), $alle);
        $ider = [];
        foreach ($regler as $regel => $grunner) $ider[] = self::registrer($u, $aid, $regel, 'kontroll:' . $c->id . '|' . $x->id,
          'Registrerte ' . $navn . ' ' . $dato . '. ' . self::stor(implode('; ', $grunner)) . '.', $why, $resultat);
        $x->ovId = $ider[0];
        if (count($ider) > 1) $x->ovIds = $ider;
        $x->ov = (object)['why' => $why, 'by' => $u['navn'], 'at' => naa(), 'missing' => $alle];
      }
    }
  }

  /** Hvor mange ganger fristen er flyttet. Serveren teller (dueN). Eldre tiltak telles fra historikken. */
  public static function fristFlyttet($c): int {
    if (is_int(felt($c, 'dueN'))) return (int)felt($c, 'dueN');
    $n = 0; foreach ((array)felt($c, 'dueLog', []) as $x) if (er_obj($x) && self::tekst(felt($x, 'from')) !== '') $n++; return $n;
  }

  /** Område 4: fristen for et tiltak i en sak flyttes for tredje gang (eller mer). Begrunnelsen er den som står for flyttingen i historikken. */
  private static function sakFrist(array $u, string $aid, $gammel, object $resultat): void {
    $for = [];
    foreach ((array)felt($gammel, 'reports', []) as $r) foreach ((array)felt($r, 'capa', []) as $c) if (er_obj($c) && is_string(felt($c, 'id'))) $for[(string)felt($r, 'id', '') . '|' . $c->id] = $c;
    foreach ((array)felt($resultat, 'reports', []) as $r) foreach ((array)felt($r, 'capa', []) as $c) {
      if (!er_obj($c) || !is_string(felt($c, 'id'))) continue;
      $f = $for[(string)felt($r, 'id', '') . '|' . $c->id] ?? null;
      foreach (['dueN', 'dueOv'] as $x) self::behold($c, $f, $x);
      if (!$f) continue;
      $fra = self::dato(felt($f, 'due')); $til = self::dato(felt($c, 'due'));
      if ($fra === '' || $til === $fra) continue;
      $n = self::fristFlyttet($f) + 1; $c->dueN = $n;
      if ($n < self::FRIST_GANG) continue;
      $funn = ['«' . mb_substr((string)felt($c, 'action', ''), 0, 120) . '» i sak ' . (string)felt($r, 'id', '') . ': fristen flyttes for ' . $n . '. gang (fra ' . $fra . ' til ' . ($til !== '' ? $til : 'ingen frist') . ')'];
      self::sjekkSperre($aid, 'sak.frist', $funn);
      $log = (array)felt($c, 'dueLog', []); $siste = $log ? end($log) : null;
      $why = self::begrunnelse(er_obj($siste) && self::dato(felt($siste, 'to')) === $til ? felt($siste, 'why') : '', 'sak.frist', $funn);
      $id = self::registrer($u, $aid, 'sak.frist', 'tiltak:' . (string)felt($r, 'id', '') . '|' . $c->id, 'Flyttet fristen for ' . $funn[0] . '.', $why, $resultat);
      $c->dueOv = (object)['why' => $why, 'by' => $u['navn'], 'at' => naa(), 'ovId' => $id, 'n' => $n];
    }
  }

  /** Funnene for å sette en endring i drift: risikovurderingen, tiltakene i den, dokumenter og arbeid. Samme regler som i SMS. */
  public static function driftFunn($ch, object $reg): array {
    $funn = []; $ormId = self::tekst(felt($ch, 'ormId'));
    $orm = $ormId !== '' ? (self::etterId(felt($reg, 'risks', []))[$ormId] ?? null) : null;
    if (!$orm) $funn[] = 'ingen risikovurdering er koblet til endringen';
    else {
      if (felt($orm, 'status') !== 'Akseptert') $funn[] = 'risikovurdering ' . $ormId . ' er ikke akseptert (nå: ' . (string)felt($orm, 'status', 'Utkast') . ')';
      $n = 0; foreach ((array)felt($orm, 'hazards', []) as $h) foreach ((array)felt($h, 'controls', []) as $c) if (er_obj($c) && felt($c, 'status') === 'Valgt') $n++;
      if ($n) $funn[] = $n . ' valgte tiltak i ' . $ormId . ' er ikke implementert';
    }
    $docs = []; foreach ((array)felt($ch, 'docs', []) as $d) if (er_obj($d) && !felt($d, 'done')) $docs[] = (string)felt($d, 'title', felt($d, 'id', ''));
    if ($docs) $funn[] = 'ikke revidert: ' . implode(', ', $docs);
    $arb = self::etterId(felt($reg, 'works', [])); $ap = [];
    foreach ((array)felt($ch, 'workIds', []) as $w) { $x = is_string($w) ? ($arb[$w] ?? null) : null; if ($x && !in_array(felt($x, 'status'), ['Ferdig', 'Avvist'], true)) $ap[] = $w; }
    if ($ap) $funn[] = 'arbeid som ikke er ferdig: ' . implode(', ', $ap);
    return $funn;
  }

  /** Område 6 (og 3): en endring settes i drift før risikovurderingen er akseptert eller tiltakene er gjort.
   *  Godkjenningen fra myndigheten (ADR.OR.B.040 (c)) er en sperre i flyten for endringer, ikke en regel her. */
  private static function endringDrift(array $u, string $aid, $gammel, object $resultat): void {
    $for = self::etterId(felt($gammel, 'changes', []));
    foreach ((array)felt($resultat, 'changes', []) as $ch) {
      if (!er_obj($ch) || !is_string(felt($ch, 'id'))) continue;
      $f = $for[$ch->id] ?? null; $why = self::why(felt($ch, 'driftOv'));
      self::behold($ch, $f, 'driftOv');
      if (!$f || felt($ch, 'step') !== 'Innført' || felt($f, 'step') === 'Innført') continue;
      $grunner = self::driftFunn($ch, $resultat);
      if (!$grunner) { unset($ch->driftOv); continue; }
      $funn = array_map(fn($x) => 'Endring ' . $ch->id . ': ' . $x, $grunner);
      self::sjekkSperre($aid, 'endring.drift', $funn);
      $why = self::begrunnelse($why, 'endring.drift', $funn);
      $id = self::registrer($u, $aid, 'endring.drift', 'endring:' . $ch->id,
        'Satte endringen ' . $ch->id . ' «' . mb_substr((string)felt($ch, 'title', ''), 0, 120) . '» i drift. ' . self::stor(implode('; ', $grunner)) . '.', $why, $resultat);
      $ch->driftOv = (object)['why' => $why, 'by' => $u['navn'], 'at' => naa(), 'ovId' => $id, 'missing' => $funn];
    }
  }

  private static function tilSek(string $dato, int $mnd): string {
    $d = new DateTime($dato . ' 12:00', new DateTimeZone('Europe/Oslo')); $d->modify(sprintf('%+d months', $mnd)); return $d->format('Y-m-d');
  }
  private static function dato($v): string { return is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}/', $v) ? substr($v, 0, 10) : ''; }

  /** Kravene til en rolle som personen ikke oppfyller (samme regler som kompetanseoversikten i SMS): [tekst, …]. */
  public static function kompetanseMangler($reg, string $aid, string $pid, string $rolle, ?array $opl = null): array {
    $r = null; foreach ((array)felt($reg, 'roles', []) as $x) if (er_obj($x) && felt($x, 'id') === $rolle) { $r = $x; break; }
    if (!$r) return [];
    $comps = []; foreach ((array)felt($reg, 'comps', []) as $c) if (er_obj($c) && is_string(felt($c, 'id'))) $comps[$c->id] = $c;
    if ($opl === null) { $b = Brukere::hent($pid); $opl = $b ? Opplaering::kravFor($b, $aid, (array)felt($reg, 'depts', [])) : []; }
    $t = idag(); $ut = [];
    foreach ((array)felt($r, 'reqs', []) as $q) {
      if (!er_obj($q) || felt($q, 'required') === false) continue;
      $qid = (string)felt($q, 'id', ''); $navn = (string)(felt($q, 'name') ?? felt($q, 'title') ?? $qid);
      $c = $comps[$pid . ':' . $qid] ?? null; $dato = self::dato(felt($c, 'date')); $exp = self::dato(felt($c, 'exp')); $niva = (int)felt($c, 'level', 0);
      $o = $opl[$qid] ?? null;
      if ($o && !empty($o['fullfort']) && $o['dato'] && ($dato === '' || $dato < $o['dato'])) { $dato = $o['dato']; $exp = (string)($o['utloper'] ?? ''); $niva = 0; }
      $lang = felt($q, 'lang') === true || $qid === 'kp-lang';
      if ($dato === '') { $due = self::dato(felt($c, 'due')); if ($due !== '' && $due >= $t) continue; $ut[] = $navn . ($due !== '' ? ' (oppfølging forfalt)' : ' (mangler)'); continue; }
      if ($lang && $niva === 3) { $ut[] = $navn . ' (under operativt nivå)'; continue; }
      if ($exp === '') {
        if ($lang && in_array($niva, [4, 5], true)) $exp = self::tilSek($dato, $niva === 4 ? 48 : 72);
        elseif ((int)felt($q, 'validMonths', 0) > 0) $exp = self::tilSek($dato, (int)felt($q, 'validMonths'));
      }
      if ($exp !== '' && $exp < $t) $ut[] = $navn . ' (utløpt)';
    }
    return $ut;
  }

  /** Fullmakt (rolle i en avdeling) gitt til noen som mangler kompetansen. Begrunnelsen står i unntaket (exc) for personen. */
  private static function rolleUtenKompetanse(array $u, string $aid, $gammel, object $resultat): void {
    $for = [];
    foreach ((array)felt($gammel, 'depts', []) as $d) foreach ((array)felt($d, 'duties', []) as $x) if (er_obj($x)) {
      $k = (string)felt($d, 'id', '') . '|' . (string)felt($x, 'id', '');
      $for[$k] = ['h' => array_map('strval', (array)felt($x, 'holders', [])), 'e' => felt($x, 'exc')];
    }
    foreach ((array)felt($resultat, 'depts', []) as $d) foreach ((array)felt($d, 'duties', []) as $x) {
      if (!er_obj($x)) continue;
      $k = (string)felt($d, 'id', '') . '|' . (string)felt($x, 'id', ''); $f = $for[$k] ?? ['h' => [], 'e' => null];
      foreach (array_map('strval', (array)felt($x, 'holders', [])) as $pid) {
        $e = felt(felt($x, 'exc'), $pid); $eFor = felt($f['e'], $pid);
        $ny = !in_array($pid, $f['h'], true); $nyttUnntak = er_obj($e) && (!er_obj($eFor) || (string)felt($e, 'why', '') !== (string)felt($eFor, 'why', '') || (string)felt($e, 'until', '') !== (string)felt($eFor, 'until', ''));
        if (!$ny && !$nyttUnntak) continue;
        $mangler = self::kompetanseMangler($resultat, $aid, $pid, (string)felt($x, 'id', ''));
        if (!$mangler) continue;
        self::sjekkSperre($aid, 'kompetanse.rolle', $mangler);
        if (!er_obj($e) || self::dato(felt($e, 'until')) < idag()) self::begrunnelse('', 'kompetanse.rolle', $mangler);
        $why = self::begrunnelse(felt($e, 'why'), 'kompetanse.rolle', $mangler);
        $b = Brukere::hent($pid); $navn = $b ? $b['navn'] : $pid;
        $id = self::registrer($u, $aid, 'kompetanse.rolle', 'rolle:' . $k . '|' . $pid,
          'Rollen ' . (string)felt($x, 'title', felt($x, 'id', '')) . ' gitt til ' . $navn . ' til ' . self::dato(felt($e, 'until')) . '. Mangler: ' . implode(', ', $mangler) . '.', $why, $resultat);
        $e->why = $why; $e->ovId = $id; $e->byId = $u['id']; $e->by = $u['navn']; $e->at = naa(); $e->missing = $mangler;
      }
    }
  }

  /** Samme person fullfører og verifiserer et tiltak i en sak. Serveren stempler hvem som fullførte og verifiserte. */
  private static function fireOyne(array $u, string $aid, $gammel, object $resultat): void {
    $for = [];
    foreach ((array)felt($gammel, 'reports', []) as $r) foreach ((array)felt($r, 'capa', []) as $c) if (er_obj($c) && is_string(felt($c, 'id'))) $for[(string)felt($r, 'id', '') . '|' . $c->id] = $c;
    foreach ((array)felt($resultat, 'reports', []) as $r) foreach ((array)felt($r, 'capa', []) as $c) {
      if (!er_obj($c) || !is_string(felt($c, 'id'))) continue;
      $f = $for[(string)felt($r, 'id', '') . '|' . $c->id] ?? null; $st = (string)felt($c, 'status', ''); $stFor = (string)felt($f, 'status', '');
      /* Stemplene settes bare her. Det nettleseren sender, gjelder ikke. */
      foreach (['doneById', 'verById', 'verAt', 'ovId'] as $k) { if ($f && property_exists($f, $k)) $c->$k = $f->$k; else unset($c->$k); }
      if ($st === $stFor) continue;
      if ($st === 'Fullført') { $c->doneById = $u['id']; unset($c->verById, $c->verAt); continue; }
      if ($st !== 'Verifisert') { unset($c->doneById, $c->verById, $c->verAt); continue; }
      $utforer = $stFor === 'Fullført' ? (string)felt($c, 'doneById', '') : $u['id'];
      if ($stFor !== 'Fullført') $c->doneById = $u['id'];
      $c->verById = $u['id']; $c->verAt = naa();
      if ($utforer !== $u['id']) { unset($c->ov); continue; }
      $funn = ['«' . mb_substr((string)felt($c, 'action', ''), 0, 120) . '» i sak ' . (string)felt($r, 'id', '')];
      self::sjekkSperre($aid, 'fireoyne.tiltak', $funn);
      $why = self::begrunnelse(felt(felt($c, 'ov'), 'why'), 'fireoyne.tiltak', $funn);
      $c->ovId = self::registrer($u, $aid, 'fireoyne.tiltak', 'tiltak:' . (string)felt($r, 'id', '') . '|' . $c->id,
        'Fullførte og verifiserte selv tiltaket ' . $funn[0] . '.', $why, $resultat);
      $c->ov = (object)['why' => $why, 'by' => $u['navn'], 'at' => naa()];
    }
  }

  /* ---------- Rapporten ---------- */

  private static function rad(array $r): array {
    return ['id' => $r['id'], 'dato' => $r['dato'], 'at' => $r['laget_at'], 'bruker' => $r['bruker_id'], 'navn' => $r['bruker_navn'], 'regel' => $r['regel'],
      'tittel' => self::REGLER[$r['regel']]['tittel'] ?? $r['regel'], 'omrade' => self::REGLER[$r['regel']]['omrade'] ?? null, 'objekt' => $r['objekt'], 'hva' => $r['hva'],
      'begrunnelse' => $r['begrunnelse'], 'henvisning' => $r['henvisning'], 'mottaker' => $r['mottaker'],
      'vurdering' => $r['vurdering'] ? ['utfall' => $r['vurdering'], 'tekst' => self::UTFALL[$r['vurdering']] ?? $r['vurdering'], 'merknad' => $r['merknad'], 'av' => $r['vurdert_navn'], 'at' => $r['vurdert_at']] : null];
  }

  /** Overstyringene på plassen. Ledelsen og lesetilgang ser alle. Andre ser sine egne. */
  public static function liste(array $me, string $aid): array {
    Tilgang::krevLese($me, $aid);
    $alle = self::serAlle($me, $aid);
    $rader = $alle ? Db::rader('SELECT * FROM overstyring WHERE landingsplass_id=? ORDER BY laget_at DESC, nr DESC LIMIT 2000', [$aid])
      : Db::rader('SELECT * FROM overstyring WHERE landingsplass_id=? AND bruker_id=? ORDER BY laget_at DESC, nr DESC LIMIT 2000', [$aid, $me['id']]);
    $regler = []; $pr = self::profiler($aid);
    foreach (self::REGLER as $id => $r) $regler[] = ['id' => $id, 'omrade' => $r['omrade'], 'tittel' => $r['tittel'], 'henvisning' => self::henvisning($id, $pr)];
    return ['rader' => array_map([self::class, 'rad'], $rader), 'regler' => $regler, 'sperrer' => self::sperrer($aid), 'alle' => $alle,
      'styrer' => self::styrer($me, $aid), 'kanVurdere' => self::vurderer($me, $aid) && Tilgang::kanSkrive($me, $aid)];
  }

  /** Vurderingen av en overstyring. Ledelsen vurderer, men ikke sine egne. Oppgaven i SMS settes som utført. */
  public static function vurder(array $me, string $aid, string $id, string $utfall, string $merknad): array {
    Tilgang::krevSkrive($me, $aid);
    if (!self::vurderer($me, $aid)) nekt('Bare ledelsen med en rolle på plassen vurderer overstyringer.');
    if (!isset(self::UTFALL[$utfall])) feil('invalid', 'Velg Godta eller Følg opp.');
    $merknad = trim($merknad); if (mb_strlen($merknad) > self::MAKS) feil('invalid', 'Merknaden er for lang.');
    if ($utfall === 'oppfolging' && mb_strlen($merknad) < 5) feil('invalid', 'Skriv hva som skal følges opp.');
    Db::tx(function () use ($me, $aid, $id, $utfall, $merknad) {
      $r = Db::rad('SELECT * FROM overstyring WHERE id=? AND landingsplass_id=? FOR UPDATE', [$id, $aid]);
      if (!$r) feil('not_found', 'Overstyringen finnes ikke.', 404);
      if ($r['bruker_id'] === $me['id']) nekt('Du kan ikke vurdere din egen overstyring.');
      if ($r['vurdering']) feil('conflict', 'Overstyringen er allerede vurdert.', 409);
      Db::q('UPDATE overstyring SET vurdering=?, merknad=?, vurdert_av=?, vurdert_navn=?, vurdert_at=? WHERE id=?', [$utfall, $merknad, $me['id'], $me['navn'], naa(), $id]);
      Logg::skriv('overstyring.vurdert', 'overstyring', $aid, ['id' => $id, 'utfall' => $utfall, 'merknad' => $merknad], $me);
      $reg = Register::data('sms', $aid, true);
      if (er_obj($reg)) {
        $up = [];
        foreach ((array)felt($reg, 'tasks', []) as $t) if (er_obj($t) && felt(felt($t, 'src'), 'ov') === $id && !felt($t, 'done')) {
          $t = kopi($t); $t->done = true; $t->doneAt = idag(); $t->doneBy = $me['navn']; $t->doneNote = self::UTFALL[$utfall] . ($merknad !== '' ? ': ' . $merknad : ''); $up[] = $t;
        }
        if ($up) Register::lagre('sms', $aid, Fletting::bruk($reg, (object)['v' => 1, 'keys' => (object)['tasks' => (object)['t' => 'arr', 'id' => 'id', 'up' => $up, 'rm' => [], 'nw' => [],
          'order' => array_map(fn($x) => (string)felt($x, 'id', ''), (array)felt($reg, 'tasks', []))]]]));
      }
    });
    return self::liste($me, $aid);
  }

  /* ---------- Eksport, innsyn og anonymisering ---------- */

  public static function eksport(string $aid): array {
    return ['rader' => array_map([self::class, 'rad'], Db::rader('SELECT * FROM overstyring WHERE landingsplass_id=? ORDER BY nr', [$aid])), 'sperrer' => self::sperrer($aid)];
  }
  public static function mine(string $uid): array {
    return array_map([self::class, 'rad'], Db::rader('SELECT * FROM overstyring WHERE bruker_id=? ORDER BY nr', [$uid]));
  }
  /** Navnet byttes. Begrunnelsen står, fordi den er en del av styringssystemet. */
  public static function anonymiser(string $uid, string $erstatt): int {
    $n = Db::q('UPDATE overstyring SET bruker_navn=? WHERE bruker_id=?', [$erstatt, $uid])->rowCount();
    return $n + Db::q('UPDATE overstyring SET vurdert_navn=? WHERE vurdert_av=?', [$erstatt, $uid])->rowCount();
  }
}
