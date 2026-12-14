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
  ];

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
      'styrer' => self::styrer($me, $aid), 'kanVurdere' => self::ledelse($me, $aid) && Tilgang::kanSkrive($me, $aid)];
  }

  /** Vurderingen av en overstyring. Ledelsen vurderer, men ikke sine egne. Oppgaven i SMS settes som utført. */
  public static function vurder(array $me, string $aid, string $id, string $utfall, string $merknad): array {
    Tilgang::krevSkrive($me, $aid);
    if (!self::ledelse($me, $aid)) nekt('Bare ledelsen vurderer overstyringer.');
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
