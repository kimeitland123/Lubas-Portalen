<?php
/* Signaturer i SMS (K1 og K4). Serveren bestemmer hvem som kan akseptere restrisiko, godkjenne og lukke,
   og setter navn og tid selv. Det brukeren skriver i disse feltene, brukes ikke. */
declare(strict_types=1);

final class Signatur {
  const NIVA = ['A' => 'Akseptabel', 'T' => 'Tolerabel', 'H' => 'Høy', 'I' => 'Intolerabel'];
  const RANG = ['Akseptabel' => 1, 'Tolerabel' => 2, 'Høy' => 3, 'Intolerabel' => 4];
  const BESLUTNING = ['Akseptert', 'Avvist', 'Stanset'];
  /* Felt på risikovurderingen som bare serveren setter, og som ikke kan endres etter aksept. */
  const LAAST = ['by', 'byId', 'date', 'at', 'approveBy', 'approveById', 'approveDate', 'decision', 'qaBy', 'qaDate', 'level'];

  /* Nivået restrisikoen har etter matrisen: det høyeste blant farene. */
  public static function restniva($risk, $reg): ?string {
    $celler = felt(felt($reg, 'matrix'), 'cells'); $hoyest = null;
    foreach ((array)felt($risk, 'hazards', []) as $h) {
      if (!er_obj($h)) continue;
      $k = (string)felt($h, 'rp', '') . (string)felt($h, 'rs', '');
      $n = self::NIVA[(string)felt($celler, $k, '')] ?? 'Tolerabel';
      if ($hoyest === null || self::RANG[$n] > self::RANG[$hoyest]) $hoyest = $n;
    }
    return $hoyest;
  }

  /* Nivåene som er i bruk i matrisen til plassen. */
  public static function nivaer($reg): array {
    $o = []; foreach ((array)felt(felt($reg, 'matrix'), 'cells', []) as $c) if (isset(self::NIVA[(string)$c])) $o[self::NIVA[(string)$c]] = true;
    $n = array_keys($o); usort($n, fn($a, $b) => self::RANG[$a] <=> self::RANG[$b]); return $n;
  }

  /* Akseptkriteriene er lagt inn når det står en henvisning og alle nivåene i matrisen har minst én som kan akseptere. */
  public static function kriterierMangler($reg): ?string {
    $k = felt($reg, 'acceptCrit');
    if (!er_obj($k) || trim((string)felt($k, 'ref', '')) === '') return 'Akseptkriteriene er ikke lagt inn. Ledelsen legger dem inn under Risiko → Matrise, med henvisning til manualen.';
    if (trim((string)felt($k, 'why', '')) === '') return 'Akseptkriteriene mangler begrunnelse for matrisen og nivåene.';
    foreach (self::nivaer($reg) as $n) if (!count((array)felt(felt($k, 'levels'), $n, []))) return "Akseptkriteriene mangler hvem som aksepterer nivået «{$n}».";
    return null;
  }

  private static function iPeriode($p): bool { $t = idag(); return !er_obj($p) || (((string)felt($p, 'from', '') === '' || felt($p, 'from') <= $t) && ((string)felt($p, 'to', '') === '' || felt($p, 'to') >= $t)); }

  /* Passer brukeren én av oppføringene? f = funksjon (også stedfortreder i perioden), u = navngitt person, d = rolle i Avdelinger og roller. */
  private static function treff(array $u, string $aid, $reg, $e): bool {
    if (!er_obj($e)) return false; $t = (string)felt($e, 't', ''); $id = (string)felt($e, 'id', felt($e, 'k', ''));
    if ($t === 'f') return in_array($id, Roller::paa($u, $aid), true) || (felt(felt($reg, 'deputies'), $id) === $u['id'] && self::iPeriode(felt(felt($reg, 'deputiesP'), $id)));
    if ($t === 'u') return $id === $u['id'];
    if ($t === 'd') { foreach ((array)felt($reg, 'depts', []) as $d) foreach ((array)felt($d, 'duties', []) as $du) if (felt($du, 'id') === $id && in_array($u['id'], (array)felt($du, 'holders', []), true)) return true; }
    return false;
  }

  /* Kan brukeren akseptere nivået? Den som kan akseptere et høyere nivå, kan også akseptere et lavere. */
  public static function kanAkseptere(array $u, string $aid, $reg, string $niva): bool {
    $lv = felt(felt($reg, 'acceptCrit'), 'levels');
    foreach (self::RANG as $n => $r) if ($r >= (self::RANG[$niva] ?? 9)) foreach ((array)felt($lv, $n, []) as $e) if (self::treff($u, $aid, $reg, $e)) return true;
    return false;
  }

  private static function etterId($liste): array { $o = []; foreach ((array)$liste as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $o[$x->id] = $x; return $o; }

  /* Går gjennom endringen før den lagres. $reg er registeret etter endringen, $gammel før. */
  public static function sjekk(array $u, string $aid, $gammel, $reg, bool $ledelse, bool $leder): void {
    $navn = $u['navn']; $dag = idag(); $na = naa();

    /* Akseptkriteriene: hvem som la dem inn, settes av serveren. */
    $kn = felt($reg, 'acceptCrit'); $kg = felt($gammel, 'acceptCrit');
    if (er_obj($kn) && J(self::utenSign($kn)) !== J(self::utenSign($kg))) { $kn->setBy = $navn; $kn->setAt = $na; }
    elseif (er_obj($kn) && er_obj($kg)) { $kn->setBy = felt($kg, 'setBy'); $kn->setAt = felt($kg, 'setAt'); }

    /* Risikovurderinger */
    $for = self::etterId(felt($gammel, 'risks', []));
    foreach ((array)felt($reg, 'risks', []) as $k) {
      if (!er_obj($k)) continue; $g = $for[(string)felt($k, 'id')] ?? null;
      $st = (string)felt($k, 'status', ''); $gst = $g ? (string)felt($g, 'status', '') : '';
      if ($st === 'Til akseptanse' && $gst !== 'Til akseptanse' && ($m = self::kriterierMangler($gammel))) feil('criteria', $m, 409);
      if ($st === 'Til akseptanse' && $gst !== 'Til akseptanse') $k->qa = (object)['by' => $navn, 'byId' => $u['id'], 'date' => $dag];
      elseif ($g && $st === $gst && er_obj(felt($g, 'qa'))) $k->qa = $g->qa;
      if (in_array($st, self::BESLUTNING, true) && $st !== $gst) {
        if ($m = self::kriterierMangler($gammel)) feil('criteria', $m, 409);
        $niva = self::restniva($k, $reg); if ($niva === null) feil('invalid', 'Risikovurderingen har ingen farer å akseptere.');
        if (!self::kanAkseptere($u, $aid, $gammel, $niva)) nekt("Restrisiko «{$niva}» kan bare aksepteres av dem akseptkriteriene peker ut (" . (string)felt(felt($gammel, 'acceptCrit'), 'ref', '') . ').');
        $a = er_obj(felt($k, 'acceptance')) ? $k->acceptance : new stdClass();
        $q = er_obj(felt($k, 'qa')) ? $k->qa : new stdClass();
        foreach (['by' => $navn, 'byId' => $u['id'], 'date' => $dag, 'at' => $na, 'approveBy' => $navn, 'approveById' => $u['id'], 'approveDate' => $dag, 'decision' => $st, 'level' => $niva,
          'qaBy' => (string)felt($q, 'by', ''), 'qaDate' => (string)felt($q, 'date', ''), 'criteriaRef' => (string)felt(felt($gammel, 'acceptCrit'), 'ref', '')] as $f => $v) $a->$f = $v;
        $k->acceptance = $a;
      } elseif ($g && $st === $gst && er_obj(felt($g, 'acceptance'))) {
        /* En beslutning som er tatt, kan ikke skrives om. Det som står fra før, settes tilbake. */
        $a = er_obj(felt($k, 'acceptance')) ? $k->acceptance : new stdClass();
        foreach (array_merge(self::LAAST, ['comment', 'criteriaRef']) as $f) if (property_exists($g->acceptance, $f)) $a->$f = $g->acceptance->$f;
        $k->acceptance = $a;
      }
    }

    /* Saker: lukking */
    $for = self::etterId(felt($gammel, 'reports', []));
    foreach ((array)felt($reg, 'reports', []) as $r) {
      if (!er_obj($r)) continue; $g = $for[(string)felt($r, 'id')] ?? null;
      $st = (string)felt($r, 'status', ''); $gst = $g ? (string)felt($g, 'status', '') : '';
      /* Mottak (1.30.0, Liam 12.12.2026): klassifiseringen går parallelt med tiltak. Bare Safety Manager eller stedfortreder klassifiserer.
         Navn og tid settes her, og klassifiseringen kan ikke skrives om etterpå. Saker som står i steget «Mottak» (meldt med 1.25.0–1.29.0),
         tas bare ut av det av Safety Manager eller stedfortreder. */
      $sm = self::treff($u, $aid, $reg, (object)['t' => 'f', 'id' => 'smgr']);
      if ($g && $gst === 'Mottak' && $st !== 'Mottak' && !$sm) nekt('Bare Safety Manager eller stedfortreder tar imot og klassifiserer saken.');
      if ($g && er_obj(felt($g, 'mottak'))) $r->mottak = $g->mottak;
      elseif (er_obj(felt($r, 'mottak'))) { if ($sm) { $r->mottak->by = $navn; $r->mottak->byId = $u['id']; $r->mottak->at = $na; } else unset($r->mottak); }
      if ($st === 'Lukket' && $gst !== 'Lukket') {
        if (!$ledelse && !$leder && felt($r, 'takenBy') !== $u['id']) nekt('Bare ledelsen, avdelingsleder eller den som har tatt saken, kan lukke den.');
        /* 1.24.0: høy restrisiko lukkes bare av øverste leder (landingsplassjef, flyplassjef eller ansvarlig leder). */
        if (self::hoyRest($r, $reg) && !self::toppleder($u, $aid, $reg)) nekt('Saken har høy restrisiko og kan bare lukkes av landingsplassjef, flyplassjef eller ansvarlig leder.');
        $r->closedBy = $navn; $r->closedById = $u['id']; $r->closedAt = $dag;
      } elseif ($g && $st === 'Lukket' && $gst === 'Lukket') { foreach (['closedBy', 'closedById', 'closedAt', 'decision'] as $f) if (property_exists($g, $f)) $r->$f = $g->$f; }
    }

    /* Endringer: godkjenning (K1, 1.24.0). Bare øverste leder godkjenner. Navn og tid settes her og kan ikke skrives om. */
    $for = self::etterId(felt($gammel, 'changes', []));
    foreach ((array)felt($reg, 'changes', []) as $c) {
      if (!er_obj($c)) continue; $g = $for[(string)felt($c, 'id')] ?? null;
      $st = (string)felt($c, 'step', 'Registrert'); $gst = $g ? (string)felt($g, 'step', 'Registrert') : '';
      if ($st === 'Godkjent' && $gst !== 'Godkjent') {
        if (!self::toppleder($u, $aid, $reg)) nekt('Endringen kan bare godkjennes av landingsplassjef, flyplassjef eller ansvarlig leder.');
        $c->approvedBy = $navn; $c->approvedById = $u['id']; $c->approvedAt = $na;
      } elseif ($g) { foreach (['approvedBy', 'approvedById', 'approvedAt'] as $f) { if (property_exists($g, $f)) $c->$f = $g->$f; else unset($c->$f); } }
    }

    /* Revisjoner (K3): revisor velges blant brukerne på plassen og har ikke direkte ansvar for det som revideres
       (BSL A 1-1 pkt. 4.6, AMC1 ADR.OR.D.005(c), FOR-2025-11-25-2328). */
    $for = self::etterId(felt($gammel, 'revs', []));
    foreach ((array)felt($reg, 'revs', []) as $v) {
      if (!er_obj($v)) continue; $g = $for[(string)felt($v, 'id')] ?? null;
      $dir = 'Sikkerhetsdirektiv fra myndigheten';
      if ($g && ((string)felt($g, 'type', '') === $dir) !== ((string)felt($v, 'type', '') === $dir)) feil('invalid', 'En revisjon kan ikke gjøres om til sikkerhetsdirektiv, eller omvendt.');
      $hvem = array_values(array_filter(array_merge([(string)felt($v, 'lead', '')], (array)felt($v, 'team', [])), fn($x) => is_string($x) && $x !== ''));
      $gHvem = $g ? array_values(array_filter(array_merge([(string)felt($g, 'lead', '')], (array)felt($g, 'team', [])), fn($x) => is_string($x) && $x !== '')) : null;
      if ($g && $hvem === $gHvem && J(felt($v, 'target')) === J(felt($g, 'target'))) continue;
      if ((string)felt($v, 'lead', '') === '' && (string)felt($v, 'status', '') === 'Planlagt') feil('invalid', 'Velg revisjonsleder blant brukerne på landingsplassen.');
      foreach ($hvem as $id) { $p = Brukere::hent($id); if (!$p || $p['disabled'] || !Tilgang::har($p, $aid)) feil('invalid', 'Revisor må være en aktiv bruker på landingsplassen.'); }
      $t = felt($v, 'target'); $kind = (string)felt($t, 'kind', 'sms'); $tid = (string)felt($t, 'id', '');
      /* 1.36.0: et sikkerhetsdirektiv fra myndigheten er ikke en revisjon. Den som følger det opp, kan være Safety Manager. */
      if ((string)felt($v, 'type', '') === $dir) continue;
      foreach ($hvem as $id) {
        $p = Brukere::hent($id); $navn = $p ? $p['navn'] : 'Revisor';
        if ($kind === 'dept') foreach ((array)felt($reg, 'depts', []) as $d) if (felt($d, 'id') === $tid && (felt($d, 'leader') === $id || felt($d, 'deputy') === $id))
          feil('revisor', "{$navn} leder avdelingen som revideres, og kan ikke være revisor der. Revisor skal ikke ha direkte ansvar for det som revideres.", 409);
        if ($kind === 'sms' && $p && in_array('smgr', Roller::paa($p, $aid), true))
          feil('revisor', "{$navn} er Safety Manager og kan ikke revidere hele SMS-et. Revisor skal ikke ha direkte ansvar for det som revideres.", 409);
      }
    }

    /* Arbeid på landingsplassen: godkjenning */
    $for = self::etterId(felt($gammel, 'works', []));
    foreach ((array)felt($reg, 'works', []) as $w) {
      if (!er_obj($w)) continue; $g = $for[(string)felt($w, 'id')] ?? null;
      $st = (string)felt($w, 'status', ''); $gst = $g ? (string)felt($g, 'status', '') : '';
      if (in_array($st, ['Godkjent', 'Avvist'], true) && $st !== $gst && $gst !== 'Pågår' && $gst !== 'Ferdig') {
        if (!$ledelse && !$leder) nekt('Bare ledelsen og avdelingsledere kan godkjenne arbeid.');
        $w->approvedBy = $navn; $w->approvedById = $u['id']; $w->approvedAt = $na;
      } elseif ($g && property_exists($g, 'approvedBy')) { foreach (['approvedBy', 'approvedById', 'approvedAt'] as $f) if (property_exists($g, $f)) $w->$f = $g->$f; }
    }
  }

  /* Øverste leder: landingsplassjef (også flyplassjef på BSL-plass) eller ansvarlig leder, også som stedfortreder i perioden. */
  public static function toppleder(array $u, string $aid, $reg): bool {
    foreach (['lpsjef', 'am'] as $f) if (self::treff($u, $aid, $reg, (object)['t' => 'f', 'id' => $f])) return true;
    return false;
  }
  /* Restrisikoen i saken er høy etter matrisen (Høy eller Intolerabel), som isHigh i SMS-siden. */
  public static function hoyRest($r, $reg): bool {
    $res = felt($r, 'res'); if (!er_obj($res)) return false;
    $k = (string)felt($res, 'p', '') . (string)felt($res, 's', ''); if ($k === '') return false;
    return in_array((string)felt(felt(felt($reg, 'matrix'), 'cells'), $k, ''), ['H', 'I'], true);
  }

  private static function utenSign($k) { if (!er_obj($k)) return null; $c = kopi($k); unset($c->setBy, $c->setAt); return $c; }
}
