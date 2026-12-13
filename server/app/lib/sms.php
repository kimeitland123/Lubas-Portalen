<?php
/* SMS-registeret på serveren: hvem som får endre hvilke deler, fortrolige felt (anonym rapportør og rettferdig kultur),
   journalen som ikke kan endres, og visningen hver bruker får. */
declare(strict_types=1);

final class Sms {
  /* Kompetanseregistreringer før og etter lagringen sammenlignes. Det som er endret eller borte, legges i compsHist med tid og hvem som endret. */
  private static function kompetanseHistorikk($gammel, $resultat, array $u): void {
    if (!er_obj($resultat)) return;
    $forH = []; foreach ((array)felt($gammel, 'compsHist', []) as $h) if (er_obj($h) && is_string(felt($h, 'hid'))) $forH[$h->hid] = J($h);
    $etterH = []; foreach ((array)felt($resultat, 'compsHist', []) as $h) if (er_obj($h) && is_string(felt($h, 'hid'))) $etterH[$h->hid] = $h;
    foreach ($forH as $hid => $tekst) if (!isset($etterH[$hid]) || J($etterH[$hid]) !== $tekst) feil('kompetanse', 'Tidligere kompetanseregistreringer kan ikke endres eller slettes.', 409);
    $hist = array_values(array_filter($etterH, fn($h) => isset($forH[$h->hid])));
    $tid = naa();
    foreach (['comps', 'compsExt'] as $liste) { /* compsExt: personer uten bruker i portalen */
      $etterK = []; foreach ((array)felt($resultat, $liste, []) as $c) if (er_obj($c) && is_string(felt($c, 'id'))) $etterK[$c->id] = J($c);
      $flyttet = []; if ($liste === 'compsExt') foreach ((array)felt($resultat, 'comps', []) as $c) if (er_obj($c)) $flyttet[(string)felt($c, 'req', '') . '|' . (string)felt($c, 'date', '')] = true;
      foreach ((array)felt($gammel, $liste, []) as $c) {
        if (!er_obj($c) || !is_string(felt($c, 'id')) || (string)felt($c, 'date', '') === '') continue;
        if (isset($etterK[$c->id]) && $etterK[$c->id] === J($c)) continue;
        /* En registrering uten bruker som er flyttet til brukeren (samme krav og dato), er ikke borte. */
        if (!isset($etterK[$c->id]) && isset($flyttet[(string)felt($c, 'req', '') . '|' . (string)felt($c, 'date', '')])) continue;
        $h = kopi($c); $h->hid = ny_id('KH'); $h->replacedAt = $tid; $h->replacedBy = (string)$u['id']; $h->removed = !isset($etterK[$c->id]);
        $hist[] = $h;
      }
    }
    if ($hist || property_exists($resultat, 'compsHist')) $resultat->compsHist = $hist;
  }

  /* Kjøretøy (1.49.0, ADR.OPS.C.007(b)(3)): vedlikeholdsregistreringene kan ikke endres eller slettes, og et kjøretøy med registreringer kan ikke fjernes. */
  private static function vedlikeholdslogg($gammel, $resultat): void {
    if (!er_obj($resultat)) return;
    $etter = []; foreach ((array)felt($resultat, 'vehicles', []) as $v) if (er_obj($v) && is_string(felt($v, 'id'))) $etter[$v->id] = $v;
    foreach ((array)felt($gammel, 'vehicles', []) as $v) {
      if (!er_obj($v) || !is_string(felt($v, 'id'))) continue;
      $for = []; foreach ((array)felt($v, 'recs', []) as $r) if (er_obj($r) && is_string(felt($r, 'rid'))) $for[$r->rid] = J($r);
      if (!$for) continue;
      if (!isset($etter[$v->id])) feil('kjoretoy', 'Et kjøretøy med vedlikeholdsregistreringer kan ikke slettes.', 409);
      $na = []; foreach ((array)felt($etter[$v->id], 'recs', []) as $r) if (er_obj($r) && is_string(felt($r, 'rid'))) $na[$r->rid] = J($r);
      foreach ($for as $rid => $t) if (!isset($na[$rid]) || $na[$rid] !== $t) feil('kjoretoy', 'Vedlikeholdsregistreringer kan ikke endres eller slettes.', 409);
    }
  }

  /* Innstillinger for landingsplassen. Endres bare av ledelsen (Safety Manager, landingsplassjef, ansvarlig leder og CMM) og de med Full SMS-meny. */
  const INNSTILLINGER = ['hotspots', 'lightCfg', 'movements', 'drvAuth', 'snowPlan', 'lvp', 'rffs', 'overload', 'procChecks', 'csReviews', 'actors', 'progReview', 'tempDrive', 'matrix', 'authority', 'atmLocal', 'frist', 'esk', 'indLocal', 'indCustom', 'deputies', 'deputiesP', 'seeAll', 'deptStd', 'map',
    'roles', 'boards', 'hazLib', 'audits', 'auditUse', 'rnames', 'docTypesLocal', 'notifyDrills', 'ind', 'atm', 'site', 'version', 'annual', 'acceptCrit', 'smAccept', 'smHandovers', 'goals', 'suppliers'];
  /* Avdelinger: ledelsen, Full SMS-meny og avdelingsledere. */
  const ORG = ['depts'];
  /* Master Admin (brukeradministrasjon: flytte oppgaver når en bruker slettes) får bare endre disse, og bare med enkeltposter. */
  const ADMIN_OP = ['reports', 'tasks', 'checks', 'risks', 'meetings', 'changes', 'depts'];
  const SAKER = ['reports', 'deletedReports'];
  const ANONYM = 'Konfidensiell rapportør';
  const JC_TOM = ['cls' => '', 'note' => '', 'q' => []];

  private static function jcTom(): object { return (object)['cls' => '', 'note' => '', 'q' => new stdClass()]; }

  /* Fortrolige felt per sak, fra tabellen sms_fortrolig. */
  private static function fortrolig(string $aid): array {
    $out = []; foreach (Db::rader('SELECT sak_id, rapportor, jc FROM sms_fortrolig WHERE landingsplass_id=?', [$aid]) as $r) $out[$r['sak_id']] = ['rapportor' => JD(Krypto::les($r['rapportor'])), 'jc' => JD($r['jc'])];
    return $out;
  }

  /* Det en bruker får se av registeret. Safety Manager får de fortrolige feltene; rapportøren ser sitt eget navn på egne anonyme saker. */
  public static function visning(array $u, string $aid, $reg) {
    if (!er_obj($reg)) return $reg;
    /* 1.23.0: bare sakene endres her, så bare de kopieres. Innsyn::filtrer bytter ut lister, men endrer ikke postene. */
    $v = clone $reg; $sm = Tilgang::smAt($u, $aid, $reg); $f = self::fortrolig($aid);
    foreach ($f ? self::SAKER : [] as $k) if (property_exists($v, $k)) $v->$k = kopi($v->$k);
    foreach ($f ? self::SAKER : [] as $k) {
      if (!is_array(felt($v, $k))) continue;
      foreach ($v->$k as $r) {
        if (!er_obj($r) || !isset($f[(string)felt($r, 'id')])) continue; $x = $f[(string)$r->id];
        $rp = $x['rapportor']; $egen = er_obj($rp) && (felt($rp, 'reporterId') === $u['id'] || felt($rp, 'createdBy') === $u['id']);
        if ($sm && er_obj($x['jc'])) $r->jc = $x['jc'];
        if (er_obj($rp) && ($sm || $egen)) foreach (['reporter', 'reporterId', 'createdBy'] as $k2) if (property_exists($rp, $k2)) $r->$k2 = $rp->$k2;
      }
    }
    return Innsyn::filtrer($u, $aid, $v);
  }

  /* Hva i en endring som gjelder saker: postene brukeren sendte (med eventuelle fortrolige felt). */
  private static function sakerIEndring($patch): array {
    $out = [];
    foreach (self::SAKER as $k) {
      $op = felt($patch->keys, $k); if (!er_obj($op)) continue;
      $liste = $op->t === 'arr' ? (array)felt($op, 'up', []) : ($op->t === 'set' && is_array(felt($op, 'v')) ? $op->v : []);
      foreach ($liste as $r) if (er_obj($r) && is_string(felt($r, 'id'))) $out[$r->id] = $r;
    }
    return $out;
  }

  private static function finnSak($reg, string $id) { foreach (self::SAKER as $k) foreach ((array)felt($reg, $k, []) as $r) if (er_obj($r) && (string)felt($r, 'id') === $id) return $r; return null; }

  private static function navnTreff($by, string $navn): bool { if (!is_string($by) || $navn === '') return false; return $by === $navn || str_starts_with($by, $navn . ' ('); }

  /* Tar ut fortrolige felt fra hele registeret før det lagres. Ingenting fortrolig ligger i sms_plass eller sms_poster. */
  private static function rens($reg, array $f): void {
    $anonym = [];
    foreach (self::SAKER as $k) {
      if (!is_array(felt($reg, $k))) continue;
      foreach ($reg->$k as $r) {
        if (!er_obj($r)) continue;
        if (property_exists($r, 'jc') || $k === 'reports') $r->jc = self::jcTom();
        if (felt($r, 'anonymous')) {
          $navn = (string)(felt($f[(string)felt($r, 'id')]['rapportor'] ?? null, 'reporter', '') ?: felt($r, 'reporter', ''));
          $anonym[(string)$r->id] = $navn;
          foreach (['reporter', 'reporterId', 'createdBy'] as $k2) if (property_exists($r, $k2)) $r->$k2 = '';
          foreach ((array)felt($r, 'flow', []) as $fl) if (er_obj($fl) && self::navnTreff(felt($fl, 'by'), $navn)) $fl->by = self::ANONYM;
        }
      }
    }
    if ($anonym && is_array(felt($reg, 'log'))) foreach ($reg->log as $l) {
      $ref = (string)felt($l, 'ref', ''); if (er_obj($l) && isset($anonym[$ref]) && self::navnTreff(felt($l, 'user'), $anonym[$ref])) $l->user = self::ANONYM;
    }
  }

  /* Lagrer en endring fra brukeren. Returnerer registeret slik brukeren skal se det. */
  public static function endre(array $u, string $aid, $patch, bool $adminOp): array {
    Fletting::gyldig($patch);
    $admin = $u['rolle'] === 'admin' && $adminOp;
    if (!$admin) Tilgang::krevSkrive($u, $aid);
    elseif (!Landingsplasser::finnes($aid)) feil('not_found', 'Landingsplassen finnes ikke.', 404);
    Skrivetilgang::$nektet = null;
    try { return self::endreTx($u, $aid, $patch, $admin); }
    catch (Feil $e) { if (Skrivetilgang::$nektet) Logg::skriv('sms.nektet', 'sms', $aid, Skrivetilgang::$nektet, $u); throw $e; }
  }
  private static function endreTx(array $u, string $aid, $patch, bool $admin): array {
    return Db::tx(function () use ($u, $aid, $patch, $admin) {
      $gammel = Register::data('sms', $aid, true);
      $ny = !er_obj($gammel) || !count(get_object_vars($gammel));
      $sm = !$admin && Tilgang::smAt($u, $aid, $gammel);
      $ledelse = !$admin && ($sm || Tilgang::isMgmtAt($u, $aid) || Tilgang::hasFull($u));
      $leder = !$admin && Tilgang::lederAt($u, $aid, $gammel);
      $ignorert = [];
      foreach (get_object_vars($patch->keys) as $k => $op) {
        if ($admin) {
          if (!in_array($k, self::ADMIN_OP, true) || $op->t !== 'arr' || felt($op, 'rm') || felt($op, 'nw')) nekt('Master Admin endrer ikke SMS-dataene på landingsplassene.');
          continue;
        }
        if ($ny) continue; /* SMS tas i bruk: hele registeret lagres første gang */
        if ((in_array($k, self::INNSTILLINGER, true) && !$ledelse) || (in_array($k, self::ORG, true) && !$ledelse && !$leder)) { unset($patch->keys->$k); $ignorert[] = $k; continue; }
        /* Bare Safety Manager sletter saker (med årsak, i SMS). */
        if (in_array($k, self::SAKER, true) && !$sm) {
          if ($op->t === 'set') { unset($patch->keys->$k); $ignorert[] = $k; continue; }
          if ($op->t === 'arr' && felt($op, 'rm')) { $op->rm = []; $ignorert[] = $k . '.rm'; }
        }
        if ($k === 'journal' && $op->t === 'set' && !$ny && count((array)felt($gammel, 'journal', [])) > 0) { /* første innførsel på en plass uten journal kommer som set */ unset($patch->keys->$k); $ignorert[] = $k; }
      }
      $saker = self::sakerIEndring($patch);
      $f = self::fortrolig($aid);
      $resultat = Fletting::bruk($ny ? new stdClass() : $gammel, $patch, true);

      /* Journalen: innførsler kan ikke endres eller fjernes. */
      $forJ = []; foreach ((array)felt($gammel, 'journal', []) as $j) if (er_obj($j) && is_string(felt($j, 'id'))) $forJ[$j->id] = J($j);
      $etterJ = []; foreach ((array)felt($resultat, 'journal', []) as $j) if (er_obj($j) && is_string(felt($j, 'id'))) $etterJ[$j->id] = $j;
      foreach ($forJ as $id => $tekst) if (!isset($etterJ[$id]) || J($etterJ[$id]) !== $tekst) feil('journal', 'Innførsler i journalen kan ikke endres eller slettes i ettertid.', 409);
      foreach ($etterJ as $id => $j) if (!isset($forJ[$id])) Db::q('INSERT IGNORE INTO journal (landingsplass_id, post_id, data, lagret_at, lagret_av) VALUES (?,?,?,?,?)', [$aid, $id, J($j), naa(), $u['id']]);

      /* Kompetansehistorikk (1.40.0, ADR.OR.D.035(d)(5) og (7)): en registrering som endres eller fjernes, arkiveres her på serveren.
         Historikken kan ikke endres eller slettes, slik at opplæring og kjøretillatelser kan dokumenteres i hele oppbevaringstiden. */
      self::kompetanseHistorikk($gammel, $resultat, $u);
      self::vedlikeholdslogg($gammel, $resultat);
      /* Rapporter om baneforhold (1.54.0, ADR.OPS.A.065): en sendt rapport kan ikke endres eller slettes. */
      $forR = []; foreach ((array)felt($gammel, 'rcr', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $forR[$x->id] = J($x);
      $etterR = []; foreach ((array)felt($resultat, 'rcr', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $etterR[$x->id] = J($x);
      foreach ($forR as $id => $t) if (!isset($etterR[$id]) || $etterR[$id] !== $t) feil('rcr', 'Rapporter om baneforhold kan ikke endres eller slettes. Send en ny rapport.', 409);
      /* Kjøretillatelser (1.63.0, AMC1 ADR.OPS.B.024(e)): et registrert brudd på kjørereglene kan ikke endres eller fjernes. */
      $forK = []; foreach ((array)felt($gammel, 'drvAuth', []) as $x) if (er_obj($x)) foreach ((array)felt($x, 'viol', []) as $v) if (er_obj($v) && is_string(felt($v, 'id'))) $forK[felt($x, 'id') . '|' . $v->id] = J($v);
      $etterK = []; foreach ((array)felt($resultat, 'drvAuth', []) as $x) if (er_obj($x)) foreach ((array)felt($x, 'viol', []) as $v) if (er_obj($v) && is_string(felt($v, 'id'))) $etterK[felt($x, 'id') . '|' . $v->id] = J($v);
      foreach ($forK as $id => $t) if (!isset($etterK[$id]) || $etterK[$id] !== $t) feil('drvAuth', 'Registrerte brudd på kjørereglene kan ikke endres eller fjernes.', 409);
      /* Responstidsprøver (1.78.0, AMC5 ADR.OPS.B.010(a)(2)): en registrert prøve kan ikke endres eller slettes. */
      $forR = []; foreach ((array)felt($gammel, 'rffsTime', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $forR[$x->id] = J($x);
      $etterR = []; foreach ((array)felt($resultat, 'rffsTime', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $etterR[$x->id] = J($x);
      foreach ($forR as $id => $t) if (!isset($etterR[$id]) || $etterR[$id] !== $t) feil('rffsTime', 'Registrerte responstidsprøver kan ikke endres eller slettes. Registrer en ny prøve.', 409);
      /* Lyskontroller (1.71.0, ADR.OPS.C.015(g)): en registrert kontroll kan ikke endres eller slettes. */
      $forL = []; foreach ((array)felt($gammel, 'lightChk', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $forL[$x->id] = J($x);
      $etterL = []; foreach ((array)felt($resultat, 'lightChk', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $etterL[$x->id] = J($x);
      foreach ($forL as $id => $t) if (!isset($etterL[$id]) || $etterL[$id] !== $t) feil('lightChk', 'Registrerte lyskontroller kan ikke endres eller slettes. Registrer en ny kontroll.', 409);
      /* Omgivelser (1.75.0, ADR.OPS.B.075): en registrering kan ikke slettes. */
      $etterO = []; foreach ((array)felt($resultat, 'safeguard', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $etterO[$x->id] = true;
      foreach ((array)felt($gammel, 'safeguard', []) as $x) if (er_obj($x) && is_string(felt($x, 'id')) && !isset($etterO[$x->id])) feil('safeguard', 'En registrering om omgivelsene kan ikke slettes. Lukk den i stedet.', 409);
      /* NOTAM (1.66.0, ADR.OPS.A.057(f)): en registrert NOTAM kan ikke slettes. */
      $etterN = []; foreach ((array)felt($resultat, 'notams', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $etterN[$x->id] = true;
      foreach ((array)felt($gammel, 'notams', []) as $x) if (er_obj($x) && is_string(felt($x, 'id')) && !isset($etterN[$x->id])) feil('notams', 'En registrert NOTAM kan ikke slettes. Send en ny NOTAM som erstatter eller kansellerer den.', 409);
      /* Viltloggen (1.61.0, GM4 ADR.OPS.B.020): en innførsel kan ikke endres eller slettes. */
      $forV = []; foreach ((array)felt($gammel, 'wildLog', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $forV[$x->id] = J($x);
      $etterV = []; foreach ((array)felt($resultat, 'wildLog', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $etterV[$x->id] = J($x);
      foreach ($forV as $id => $t) if (!isset($etterV[$id]) || $etterV[$id] !== $t) feil('wildLog', 'Innførsler i viltloggen kan ikke endres eller slettes. Registrer en ny observasjon.', 409);
      /* Oversendt viltdata (1.90.0, BSL E 4-1 § 10 (1) b): en oversendelse kan ikke endres eller slettes. */
      $forS = []; foreach ((array)felt($gammel, 'wildSent', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $forS[$x->id] = J($x);
      $etterS = []; foreach ((array)felt($resultat, 'wildSent', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $etterS[$x->id] = J($x);
      foreach ($forS as $id => $t) if (!isset($etterS[$id]) || $etterS[$id] !== $t) feil('wildSent', 'En registrert oversendelse av viltdata kan ikke endres eller slettes. Registrer en ny.', 409);
      /* Vurdering av viltfaren (1.93.0, ADR.OPS.B.020(a) og GM1): en vurdering kan ikke endres eller slettes. */
      $forA = []; foreach ((array)felt($gammel, 'wildAssess', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $forA[$x->id] = J($x);
      $etterA = []; foreach ((array)felt($resultat, 'wildAssess', []) as $x) if (er_obj($x) && is_string(felt($x, 'id'))) $etterA[$x->id] = J($x);
      foreach ($forA as $id => $t) if (!isset($etterA[$id]) || $etterA[$id] !== $t) feil('wildAssess', 'En vurdering av viltfaren kan ikke endres eller slettes. Gjør en ny vurdering.', 409);
      /* Rollekombinasjoner (EASA): stoppes før noe lagres. */
      if (!$admin) Rollekombinasjoner::sjekkRegister($u, $aid, $gammel, $resultat);
      /* Aksept, godkjenning og lukking: rollen sjekkes, og navn og tid settes her (K1, K4). */
      if (!$admin && !$ny) Signatur::sjekk($u, $aid, $gammel, $resultat, $ledelse, $leder);
      /* Tilgang på serveren, steg 2 (1.17.0): en vanlig bruker endrer bare poster som er hens egne. */
      if (!$admin && !$ny) Skrivetilgang::sjekk($u, $aid, $gammel, $resultat, $ledelse, $f);

      /* Fortrolige felt fra sakene brukeren sendte. */
      foreach ($saker as $id => $r) {
        $rad = $f[$id] ?? ['rapportor' => null, 'jc' => null]; $endret = false;
        if ($sm && property_exists($r, 'jc') && er_obj($r->jc)) { $rad['jc'] = $r->jc; $endret = true; }
        if (felt($r, 'anonymous') && (string)felt($r, 'reporter', '') !== '') {
          $rp = $rad['rapportor']; $eier = er_obj($rp) ? (string)felt($rp, 'reporterId', felt($rp, 'createdBy', '')) : '';
          /* 1.22.0: rapportøren settes bare på en sak som er anonym etter endringen, og som er ny, eller er brukerens egen
             (eller av Safety Manager). Ellers kunne en bruker gjøre seg til rapportør på andres sak og få innsyn i den. */
          $etter = self::finnSak($resultat, $id); $for = self::finnSak($gammel, $id);
          $egenFor = er_obj($for) && in_array($u['id'], [(string)felt($for, 'reporterId', ''), (string)felt($for, 'createdBy', '')], true);
          $lov = er_obj($etter) && felt($etter, 'anonymous') && (er_obj($rp) ? ($sm || $eier === $u['id']) : ($sm || !er_obj($for) || $egenFor));
          if ($lov) { $rad['rapportor'] = (object)['reporter' => (string)$r->reporter, 'reporterId' => (string)felt($r, 'reporterId', ''), 'createdBy' => (string)felt($r, 'createdBy', '')]; $endret = true; }
        }
        if ($endret) { $f[$id] = $rad; Db::q('REPLACE INTO sms_fortrolig (landingsplass_id, sak_id, rapportor, jc, updated_at) VALUES (?,?,?,?,?)', [$aid, $id, $rad['rapportor'] ? Krypto::lag(J($rad['rapportor'])) : null, $rad['jc'] ? J($rad['jc']) : null, naa()]); }
      }
      self::rens($resultat, $f);
      $v = Register::lagre('sms', $aid, $resultat);
      if (!$admin) { $forR = []; foreach ((array)felt($gammel, 'reports', []) as $r) if (er_obj($r)) $forR[(string)felt($r, 'id')] = true;
        $nye = []; foreach ((array)felt($resultat, 'reports', []) as $r) if (er_obj($r) && !isset($forR[(string)felt($r, 'id')]) && felt($r, 'type') !== 'Forbedringsforslag') $nye[] = (string)felt($r, 'id');
        if ($nye && !$ny) try { Varsel::nySak($aid, $nye, $u['id']); } catch (Throwable $e) { error_log('LPP varsel: ' . $e->getMessage()); } }
      Logg::skriv($admin ? 'sms.adminop' : 'sms.patch', 'sms', $aid, ['keys' => array_slice(array_keys(get_object_vars($patch->keys)), 0, 20), 'versjon' => $v] + ($ignorert ? ['ignorert' => $ignorert] : []), $u);
      return ['data' => self::visning($u, $aid, $resultat), 'versjon' => $v];
    });
  }

  /* Sikkerhetsmelding til en annen landingsplass: legges i innboksen der, uten at avsenderen får tilgang til landingsplassen. */
  public static function innboks(array $u, string $fra, string $til, $msg): void {
    if (!Tilgang::kanSkrive($u, $fra) || !(Tilgang::isMgmtAt($u, $fra) || Tilgang::smAt($u, $fra) || Tilgang::hasFull($u))) nekt('Bare ledelsen kan sende sikkerhetsmeldinger til andre landingsplasser.');
    if (!Landingsplasser::finnes($til) || $til === $fra) feil('not_found', 'Mottakeren finnes ikke.', 404);
    if (!er_obj($msg) || strlen(J($msg)) > 200000) feil('invalid', 'Ugyldig melding.');
    $m = kopi($msg); $m->id = 'in-' . substr(bin2hex(random_bytes(6)), 0, 10); $m->fromAid = $fra; $m->fromName = (string)felt(Landingsplasser::hent($fra), 'name', $fra);
    $m->by = $u['navn']; $m->at = (new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('Y-m-d\TH:i'); $m->status = 'Ny';
    Db::tx(function () use ($u, $fra, $til, $m) {
      $reg = Register::data('sms', $til, true); if (!er_obj($reg)) $reg = new stdClass();
      $p = (object)['v' => 1, 'keys' => (object)['inbox' => (object)['t' => 'arr', 'id' => 'id', 'up' => [$m], 'rm' => [], 'nw' => [$m->id], 'order' => [$m->id]]]];
      Register::lagre('sms', $til, Fletting::bruk($reg, $p));
      Db::q('INSERT INTO delte_meldinger (fra_lp, til_lp, data, sendt_at, sendt_av) VALUES (?,?,?,?,?)', [$fra, $til, J($m), naa(), $u['id']]);
    });
    Logg::skriv('sms.inbox', 'sms', $til, ['fra' => $fra, 'id' => $m->id, 'title' => (string)felt($m, 'title', '')], $u);
  }
}

/* Tilgang på serveren, steg 1 (1.17.0): lesing. En bruker uten innsyn i alle saker får bare sakene hen har med å gjøre.
   Reglene er de samme som i SMS-siden (calcP, reportVisible, isMyReport, canTiltak og whoUsers i sms.html), men sjekkes her,
   så sakene aldri sendes til nettleseren. */
final class Innsyn {
  /* Innsyn i alle saker: lesetilgang, Full SMS-meny, ledelsesfunksjonene (også som stedfortreder) og de Safety Manager har gitt «se alle saker». */
  public static function serAlt(array $u, string $aid, $reg): bool {
    if (in_array($u['rolle'], ['reader', 'admin'], true) || Tilgang::hasFull($u)) return true;
    $f = Roller::paa($u, $aid);
    foreach (['smgr', 'lpsjef', 'am', 'cmm'] as $x) if (in_array($x, $f, true) || Tilgang::stedfortreder($u['id'], $x, $reg)) return true;
    return in_array($u['id'], (array)felt($reg, 'seeAll', []), true);
  }
  private static function aktiv($d): bool { $t = idag(); return ((string)felt($d, 'deputyFrom', '') === '' || felt($d, 'deputyFrom') <= $t) && ((string)felt($d, 'deputyTo', '') === '' || felt($d, 'deputyTo') >= $t); }
  private static function stf($d): string { $id = (string)felt($d, 'deputy', ''); return $id !== '' && self::aktiv($d) ? $id : ''; }
  private static function leder($d, string $uid): bool { return er_obj($d) && $uid !== '' && (felt($d, 'leader') === $uid || self::stf($d) === $uid); }
  private static function avd($reg, $id) { foreach ((array)felt($reg, 'depts', []) as $d) if (er_obj($d) && felt($d, 'id') === $id) return $d; return null; }
  private static function holdere($d): array { return array_merge((array)felt($d, 'members', []), array_merge(...array_map(fn($x) => (array)felt($x, 'holders', []), array_values(array_filter((array)felt($d, 'duties', []), 'er_obj'))) ?: [[]])); }
  /* whoUsers(ref) inneholder brukeren? Referanser: u: bruker, r: rolle, f: ledelsesfunksjon, d: hele avdelingen, l: leder for avdelingen. */
  public static function meg($ref, array $u, string $aid, $reg): bool {
    $ref = (string)$ref; $uid = (string)$u['id']; if ($uid === '' || !preg_match('/^[urfld]:./', $ref)) return false;
    $t = $ref[0]; $id = $ref === 'f:opsjef' ? 'smgr' : substr($ref, 2); $depts = array_values(array_filter((array)felt($reg, 'depts', []), 'er_obj'));
    if ($t === 'u') { if ($id === $uid) return true; foreach ($depts as $d) if (felt($d, 'leader') === $id && self::stf($d) === $uid) return true; return false; }
    if ($t === 'f') return in_array($id, Roller::paa($u, $aid), true) || Tilgang::stedfortreder($uid, $id, $reg);
    if ($t === 'r') {
      if ($id === 'c-e-alle') return true;
      foreach ($depts as $d) {
        if ($id === 'c-airside') { if (felt($d, 'airside') && (felt($d, 'leader') === $uid || felt($d, 'deputy') === $uid || in_array($uid, self::holdere($d), true))) return true; continue; }
        foreach ((array)felt($d, 'duties', []) as $x) if (er_obj($x) && felt($x, 'id') === $id && in_array($uid, (array)felt($x, 'holders', []), true)) return true;
      }
      return false;
    }
    if ($t === 'd') { $d = self::avd($reg, $id); return $d !== null && (self::leder($d, $uid) || in_array($uid, self::holdere($d), true)); }
    foreach ($id === '*' ? array_filter($depts, fn($d) => !felt($d, 'mgmt')) : [self::avd($reg, $id)] as $d) if (self::leder($d, $uid)) return true;
    return false;
  }
  /* Saken er brukerens: meldt eller laget av brukeren, brukeren har tatt den, har et tiltak i den, eller leder avdelingen som har den. */
  public static function sak($r, array $u, string $aid, $reg): bool {
    $uid = (string)$u['id']; $navn = (string)($u['navn'] ?? '');
    if (felt($r, 'reporterId') === $uid || felt($r, 'createdBy') === $uid || felt($r, 'takenBy') === $uid) return true;
    if ((string)felt($r, 'reporterId', '') === '' && $navn !== '' && felt($r, 'reporter') === $navn) return true;
    foreach ((array)felt($r, 'capa', []) as $c) if (er_obj($c) && self::meg(felt($c, 'owner'), $u, $aid, $reg)) return true;
    $d = felt($r, 'dept') ? self::avd($reg, felt($r, 'dept')) : null;
    return self::leder($d, $uid);
  }
  public static function filtrer(array $u, string $aid, object $v): object {
    if (self::serAlt($u, $aid, $v)) return $v;
    $skjult = [];
    if (is_array(felt($v, 'reports'))) $v->reports = array_values(array_filter($v->reports, function ($r) use ($u, $aid, $v, &$skjult) { $ok = er_obj($r) && self::sak($r, $u, $aid, $v); if (!$ok && er_obj($r)) $skjult[(string)felt($r, 'id')] = true; return $ok; }));
    /* Slettede saker: brukeren ser bare egne (som i SMS-siden). */
    if (is_array(felt($v, 'deletedReports'))) $v->deletedReports = array_values(array_filter($v->deletedReports, function ($r) use ($u, &$skjult) {
      $uid = (string)$u['id']; $ok = er_obj($r) && (felt($r, 'reporterId') === $uid || felt($r, 'createdBy') === $uid); if (!$ok && er_obj($r)) $skjult[(string)felt($r, 'id')] = true; return $ok; }));
    /* Saksloggen: linjer om saker brukeren ikke ser, tas ut. */
    if ($skjult && is_array(felt($v, 'log'))) $v->log = array_values(array_filter($v->log, fn($l) => !(er_obj($l) && isset($skjult[(string)felt($l, 'ref', '')]))));
    return $v;
  }
}

/* Tilgang på serveren, steg 2 (1.17.0): skriving. Ledelsen (Safety Manager, landingsplassjef, ansvarlig leder, CMM, også som stedfortreder),
   ledelsestilgang og Full SMS-meny endrer som før, med sjekkene i Signatur. En vanlig bruker (også avdelingsleder) kan legge til nye poster,
   men endre eller fjerne bare poster som er hens egne. Brytes regelen, lagres ingenting, og brukeren får beskjed.
   Lister som ikke står her (status, vakt, journal, saksloggen osv.), har egne regler eller er åpne for alle som kan skrive, som før. */
final class Skrivetilgang {
  const NAVN = ['reports' => 'saker', 'deletedReports' => 'slettede saker', 'checks' => 'kontroller', 'tasks' => 'oppgaver', 'works' => 'arbeid', 'risks' => 'risikovurderinger',
    'changes' => 'endringer', 'meetings' => 'møter', 'revs' => 'revisjoner', 'lessons' => 'sikkerhetsmeldinger', 'comps' => 'kompetanse', 'compsExt' => 'kompetanse', 'msgReads' => 'lest og forstått', 'vehicles' => 'kjøretøy'];

  /* Brukeren har en plikt i avdelingen (samme regel som inDeptU i skjermbildet). */
  public static function innehaver($d, string $uid): bool {
    foreach ((array)felt($d, 'duties', []) as $p) if (er_obj($p) && in_array($uid, (array)felt($p, 'holders', []), true)) return true;
    return false;
  }
  public static function fri(array $u, string $aid, $reg, bool $ledelse): bool {
    if ($ledelse) return true;
    foreach (['smgr', 'lpsjef', 'am', 'cmm'] as $f) if (Tilgang::stedfortreder($u['id'], $f, $reg)) return true;
    return false;
  }
  /* Posten er brukerens: laget av hen, hen er ansvarlig (også via rolle eller avdeling), leder avdelingen, er med i revisjonsteamet eller har en rolle i møtet. */
  public static function egen($x, array $u, string $aid, $reg): bool {
    $uid = (string)$u['id']; $navn = (string)($u['navn'] ?? '');
    foreach (['createdBy', 'byId', 'reporterId', 'takenBy', 'lead', 'uid'] as $k) if (felt($x, $k) === $uid) return true;
    if ($navn !== '' && felt($x, 'by') === $navn && (string)felt($x, 'byId', '') === '') return true;
    foreach (['owner', 'resp'] as $k) if (Innsyn::meg(felt($x, $k), $u, $aid, $reg)) return true;
    if (in_array($uid, (array)felt($x, 'team', []), true)) return true;
    foreach ((array)felt($x, 'parts', []) as $p) if (er_obj($p) && felt($p, 'as') !== 'Deltaker' && Innsyn::meg(felt($p, 'who'), $u, $aid, $reg)) return true;
    foreach ((array)felt($reg, 'depts', []) as $d) if (er_obj($d) && felt($x, 'dept') && felt($d, 'id') === felt($x, 'dept') && Innsyn::meg('l:' . felt($d, 'id'), $u, $aid, $reg)) return true;
    /* Kompetanse: personen selv og lederen for en avdeling personen er i. */
    if (is_string(felt($x, 'user')) && felt($x, 'user') !== '') {
      if (felt($x, 'user') === $uid) return true;
      foreach ((array)felt($reg, 'depts', []) as $d) if (er_obj($d) && Innsyn::meg('l:' . felt($d, 'id'), $u, $aid, $reg) && (in_array($x->user, (array)felt($d, 'members', []), true) || felt($d, 'leader') === $x->user || felt($d, 'deputy') === $x->user || Skrivetilgang::innehaver($d, (string)$x->user))) return true;
    }
    /* Brukeren har noe å gjøre i posten: et tiltak, en oppgave fra møtet, et funn eller et steg der hen er ansvarlig. */
    foreach (get_object_vars($x) as $v) if (is_array($v)) foreach ($v as $y) {
      if (!er_obj($y)) continue;
      if (Innsyn::meg(felt($y, 'owner'), $u, $aid, $reg) || Innsyn::meg(felt($y, 'who'), $u, $aid, $reg)) return true;
      foreach (get_object_vars($y) as $w) if (is_array($w)) foreach ($w as $z) if (er_obj($z) && (Innsyn::meg(felt($z, 'owner'), $u, $aid, $reg) || Innsyn::meg(felt($z, 'who'), $u, $aid, $reg))) return true;
    }
    /* Møter: de som har en annen rolle enn deltaker i møteforumet (som canMeet i SMS-siden). */
    if (is_string(felt($x, 'board'))) foreach ((array)felt($reg, 'boards', []) as $b)
      if (er_obj($b) && felt($b, 'code') === $x->board) foreach ((array)felt($b, 'parts', []) as $p) if (er_obj($p) && felt($p, 'as') !== 'Deltaker' && Innsyn::meg(felt($p, 'who'), $u, $aid, $reg)) return true;
    return false;
  }
  private static function idMap($liste): array { $o = []; foreach (is_array($liste) ? $liste : [] as $x) if (er_obj($x) && is_scalar(felt($x, 'id'))) $o[(string)$x->id] = $x; return $o; }
  /* En kontroll: alle som kan skrive, kan registrere en gjennomføring. Da endres bare listen records, og de gamle registreringene står. */
  private static function bareNyRegistrering($for, $etter): bool {
    $a = kopi($for); $b = kopi($etter); unset($a->records, $b->records); if (J($a) !== J($b)) return false;
    $ny = self::idMap(felt($etter, 'records', [])); foreach (self::idMap(felt($for, 'records', [])) as $id => $r) if (!isset($ny[$id]) || J($ny[$id]) !== J($r)) return false;
    return true;
  }
  /* En akseptert risikovurdering: alle som kan skrive, kan registrere at deltakerne er informert (acceptance.informed og informedHow, med en linje i revisions). */
  private static function bareInformert($for, $etter): bool {
    $a = kopi($for); $b = kopi($etter);
    foreach ([$a, $b] as $o) { if (er_obj(felt($o, 'acceptance'))) unset($o->acceptance->informed, $o->acceptance->informedHow); unset($o->revisions); }
    if (J($a) !== J($b)) return false;
    $gml = array_values((array)felt($for, 'revisions', [])); $nye = array_values((array)felt($etter, 'revisions', []));
    return count($nye) >= count($gml) && J(array_slice($nye, 0, count($gml))) === J($gml);
  }
  /* Et kjøretøy (1.49.0): alle som kan skrive, kan melde det ute av drift eller i drift og registrere vedlikehold. Resten endres av den som registrerte det, og ledelsen. */
  private static function bareDrift($for, $etter): bool {
    $a = kopi($for); $b = kopi($etter); foreach ([$a, $b] as $o) unset($o->recs, $o->next, $o->us, $o->usSince, $o->usNote, $o->placard, $o->editBy, $o->editAt);
    return J($a) === J($b);
  }
  public static ?array $nektet = null;
  public static function sjekk(array $u, string $aid, $gammel, $ny, bool $ledelse, array $fortrolig = []): void {
    if (self::fri($u, $aid, $gammel, $ledelse)) return;
    $uid = (string)$u['id'];
    foreach (self::NAVN as $k => $hva) {
      $for = self::idMap(felt($gammel, $k, [])); $etter = self::idMap(felt($ny, $k, []));
      foreach ($etter as $id => $x) {
        if (!isset($for[$id])) {
          if ($k === 'deletedReports') nekt('Bare Safety Manager sletter saker.');
          if ($k === 'msgReads' && !str_ends_with($id, '|' . $uid)) nekt('Du kan bare bekrefte at du selv har lest en melding.');
          continue;
        }
        if (J($for[$id]) === J($x)) continue;
        $ok = match ($k) {
          'reports' => Innsyn::sak($for[$id], $u, $aid, $gammel) || self::egenKonfidensiell($fortrolig[$id] ?? null, $uid),
          'checks' => self::bareNyRegistrering($for[$id], $x) || self::egen($for[$id], $u, $aid, $gammel),
          'risks' => self::bareInformert($for[$id], $x) || self::egen($for[$id], $u, $aid, $gammel),
          'vehicles' => self::bareDrift($for[$id], $x) || self::egen($for[$id], $u, $aid, $gammel),
          'deletedReports', 'msgReads' => false,
          default => self::egen($for[$id], $u, $aid, $gammel),
        };
        if (!$ok) self::stopp($u, $aid, $k, $id, $hva, 'endre');
      }
      foreach ($for as $id => $x) if (!isset($etter[$id]) && ($k === 'deletedReports' || $k === 'reports' || !self::egen($x, $u, $aid, $gammel))) self::stopp($u, $aid, $k, $id, $hva, 'fjerne');
    }
  }
  /* Konfidensiell sak: navnet på den som meldte, ligger kryptert i sms_fortrolig. */
  private static function egenKonfidensiell(?array $f, string $uid): bool { $rp = $f['rapportor'] ?? null; return er_obj($rp) && $uid !== '' && (felt($rp, 'reporterId') === $uid || felt($rp, 'createdBy') === $uid); }
  /* Logges etter at transaksjonen er rullet tilbake (se Sms::endre), så linjen i loggen ikke forsvinner med den. */
  private static function stopp(array $u, string $aid, string $k, string $id, string $hva, string $gjor): never {
    self::$nektet = ['liste' => $k, 'post' => mb_substr($id, 0, 100), 'handling' => $gjor];
    nekt("Du kan ikke $gjor $hva som ikke er dine ($id). Be Safety Manager eller lederen for avdelingen om hjelp.");
  }
}
