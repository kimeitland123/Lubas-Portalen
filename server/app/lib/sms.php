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

  /* Kjøretøy (1.49.0, ADR.OPS.C.007(b)(3)): vedlikeholdsregistreringene kan ikke endres eller slettes, og et kjøretøy med registreringer kan ikke fjernes.
     Utstyr med frist for kontroll (1.110.0) følger samme regel: utstyr med kontrollregistreringer kan ikke slettes. Det fases ut i stedet. */
  private static function vedlikeholdslogg($gammel, $resultat): void {
    if (!er_obj($resultat)) return;
    foreach ([['vehicles', 'kjoretoy', 'Et kjøretøy med vedlikeholdsregistreringer kan ikke slettes.', 'Vedlikeholdsregistreringer kan ikke endres eller slettes.'],
              ['equipment', 'utstyr', 'Utstyr med kontrollregistreringer kan ikke slettes. Fas det ut i stedet.', 'Kontrollregistreringer for utstyr kan ikke endres eller slettes.']] as [$liste, $kode, $slett, $endre]) {
      $etter = []; foreach ((array)felt($resultat, $liste, []) as $v) if (er_obj($v) && is_string(felt($v, 'id'))) $etter[$v->id] = $v;
      foreach ((array)felt($gammel, $liste, []) as $v) {
        if (!er_obj($v) || !is_string(felt($v, 'id'))) continue;
        $for = []; foreach ((array)felt($v, 'recs', []) as $r) if (er_obj($r) && is_string(felt($r, 'rid'))) $for[$r->rid] = J($r);
        if (!$for) continue;
        if (!isset($etter[$v->id])) feil($kode, $slett, 409);
        $na = []; foreach ((array)felt($etter[$v->id], 'recs', []) as $r) if (er_obj($r) && is_string(felt($r, 'rid'))) $na[$r->rid] = J($r);
        foreach ($for as $rid => $t) if (!isset($na[$rid]) || $na[$rid] !== $t) feil($kode, $endre, 409);
      }
    }
  }

  /* Låste registre: [liste, id-felt, underliste eller null, bare sletting er sperret, kode, melding].
     Med underliste er det postene i underlisten som er låst (for eksempel bruddene i en kjøretillatelse), og nøkkelen er forelderens id og postens id.
     Før sikkerhetsgjennomgangen 13.12.2026 ble hver liste sjekket med id som nøkkel, slik at en ekstra post med samme id kunne skjule en endret post. Nå telles hver id,
     så en låst post verken kan endres, slettes eller få en kopi med samme id ved siden av seg. */
  const LAAST = [
    ['journal', 'id', null, false, 'journal', 'Innførsler i journalen kan ikke endres eller slettes i ettertid.'],
    /* Rapporter om baneforhold (1.54.0, ADR.OPS.A.065) */
    ['rcr', 'id', null, false, 'rcr', 'Rapporter om baneforhold kan ikke endres eller slettes. Send en ny rapport.'],
    /* Kjøretillatelser (1.63.0, AMC1 ADR.OPS.B.024(e)): registrerte brudd på kjørereglene */
    ['drvAuth', 'id', 'viol', false, 'drvAuth', 'Registrerte brudd på kjørereglene kan ikke endres eller fjernes.'],
    /* Responstidsprøver (1.78.0, AMC5 ADR.OPS.B.010(a)(2)) */
    ['rffsTime', 'id', null, false, 'rffsTime', 'Registrerte responstidsprøver kan ikke endres eller slettes. Registrer en ny prøve.'],
    /* Lyskontroller (1.71.0, ADR.OPS.C.015(g)) */
    ['lightChk', 'id', null, false, 'lightChk', 'Registrerte lyskontroller kan ikke endres eller slettes. Registrer en ny kontroll.'],
    /* Omgivelser (1.75.0, ADR.OPS.B.075): kan ikke slettes, men lukkes */
    ['safeguard', 'id', null, true, 'safeguard', 'En registrering om omgivelsene kan ikke slettes. Lukk den i stedet.'],
    /* NOTAM (1.66.0, ADR.OPS.A.057(f)): kan ikke slettes */
    ['notams', 'id', null, true, 'notams', 'En registrert NOTAM kan ikke slettes. Send en ny NOTAM som erstatter eller kansellerer den.'],
    /* Viltloggen (1.61.0, GM4 ADR.OPS.B.020) */
    ['wildLog', 'id', null, false, 'wildLog', 'Innførsler i viltloggen kan ikke endres eller slettes. Registrer en ny observasjon.'],
    /* Oversendt viltdata (1.90.0, BSL E 4-1 § 10 (1) b) */
    ['wildSent', 'id', null, false, 'wildSent', 'En registrert oversendelse av viltdata kan ikke endres eller slettes. Registrer en ny.'],
    /* Vurdering av viltfaren (1.93.0, ADR.OPS.B.020(a) og GM1) */
    ['wildAssess', 'id', null, false, 'wildAssess', 'En vurdering av viltfaren kan ikke endres eller slettes. Gjør en ny vurdering.'],
    /* Vedlikehold av kjøretøy (1.49.0, ADR.OPS.C.007(b)(3)). At kjøretøyet ikke kan fjernes, sjekkes i vedlikeholdslogg(). */
    ['vehicles', 'id', 'recs', false, 'kjoretoy', 'Vedlikeholdsregistreringer kan ikke endres eller slettes.'],
    /* Utstyr med frist for kontroll (1.110.0). At utstyret ikke kan fjernes, sjekkes i vedlikeholdslogg(). */
    ['equipment', 'id', 'recs', false, 'utstyr', 'Kontrollregistreringer for utstyr kan ikke endres eller slettes.'],
  ];
  /* Postene i en låst liste: [nøkkel => [json, …]]. En nøkkel kan forekomme flere ganger, så kopier med samme id blir synlige. */
  private static function laastePoster($reg, string $liste, string $idk, ?string $under): array {
    $ut = [];
    foreach ((array)felt($reg, $liste, []) as $x) {
      if (!er_obj($x)) continue;
      if ($under === null) { $id = felt($x, $idk); if (is_string($id)) $ut[$id][] = J($x); continue; }
      $fid = felt($x, 'id'); if ($fid !== null && !is_scalar($fid)) continue; $fid = (string)$fid;
      $barn = felt($x, $under); $bk = $under === 'recs' ? 'rid' : 'id';
      foreach (is_array($barn) ? $barn : [] as $y) if (er_obj($y) && is_string(felt($y, $bk))) $ut[$fid . '|' . $y->$bk][] = J($y);
    }
    return $ut;
  }
  public static function laaste($gammel, $resultat): void {
    if (!er_obj($resultat)) return;
    foreach (self::LAAST as [$liste, $idk, $under, $bareSletting, $kode, $melding]) {
      $for = self::laastePoster($gammel, $liste, $idk, $under); if (!$for) continue;
      $etter = self::laastePoster($resultat, $liste, $idk, $under);
      foreach ($for as $n => $gml) {
        $nye = $etter[$n] ?? [];
        /* Slettet, eller en kopi med samme id er lagt ved siden av (flere enn før). */
        if (!$nye || count($nye) > max(1, count($gml))) feil($kode, $melding, 409);
        if ($bareSletting) continue;
        $a = $gml; $b = $nye; sort($a); sort($b);
        if ($a !== $b) feil($kode, $melding, 409);
      }
    }
  }

  /* Innstillinger for landingsplassen. Endres bare av ledelsen (Safety Manager, landingsplassjef, ansvarlig leder og CMM) og de med Full SMS-meny. */
  const INNSTILLINGER = ['hotspots', 'lightCfg', 'movements', 'drvAuth', 'snowPlan', 'lvp', 'rffs', 'overload', 'procChecks', 'csReviews', 'actors', 'progReview', 'tempDrive', 'matrix', 'authority', 'atmLocal', 'frist', 'esk', 'indLocal', 'indCustom', 'deputies', 'deputiesP', 'seeAll', 'deptStd', 'map',
    'roles', 'boards', 'hazLib', 'audits', 'auditUse', 'rnames', 'docTypesLocal', 'notifyDrills', 'ind', 'atm', 'site', 'version', 'annual', 'acceptCrit', 'smAccept', 'smHandovers', 'goals', 'suppliers'];
  /* Avdelinger: Administrator. En avdelingsleder endrer bare medlemmer, særskilt ansvar og kompetansekrav i sin egen avdeling (Avdelinger::sjekk). */
  const ORG = ['depts'];
  /* Rollemodellen (1.111.0): organisasjonen styres av Administrator: lokale fagområder, stedfortredere for ledelsesrollene, innsyn og standardavdelinger. */
  const ORG_ADMIN = ['atmLocal', 'deputies', 'deputiesP', 'seeAll', 'deptStd'];
  /* Driftsadministrator (brukeradministrasjon: flytte oppgaver når en bruker slettes) får bare endre disse, og bare med enkeltposter. */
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
  /* Pilottest 14.12.2026: portalen viser ikke brukere med lesetilgang i listene over ledere og stedfortredere. Serveren stopper det samme,
     slik at ingen kan gjøre det ved å gå utenom portalen. Et valg som fantes fra før, får stå, så ingen data går tapt. */
  private static function lesetilgangSomLeder($gammel, $ny): void {
    $valg = function ($reg): array {
      $o = [];
      foreach ((array)felt($reg, 'depts', []) as $d) if (er_obj($d)) foreach (['leader' => 'leder', 'deputy' => 'stedfortreder'] as $k => $hva) { $v = felt($d, $k); if (is_string($v) && $v !== '') $o["$hva|" . felt($d, 'id', '') . "|$v"] = [$v, $hva . ' for ' . (string)felt($d, 'name', 'avdelingen')]; }
      $dep = felt($reg, 'deputies'); if (er_obj($dep)) foreach (get_object_vars($dep) as $f => $v) if (is_string($v) && $v !== '') $o["dep|$f|$v"] = [$v, 'stedfortreder for ' . (Brukere::FUNCS[$f] ?? $f)];
      return $o;
    };
    $for = $valg($gammel);
    foreach ($valg($ny) as $k => [$uid, $hva]) {
      if (isset($for[$k])) continue;
      $b = Brukere::hent($uid);
      if ($b && $b['rolle'] === 'reader') feil('invalid', $b['navn'] . ' har lesetilgang og kan ikke være ' . $hva . '. Gi personen tilgang som bruker først.', 400);
    }
  }
  private static function ingenNySeAlle($gammel, $ny): void {
    $for = array_flip(array_filter((array)felt($gammel, 'seeAll', []), 'is_string'));
    foreach ((array)felt($ny, 'seeAll', []) as $id) if (is_string($id) && !isset($for[$id])) feil('invalid', '«Se alle saker» gis ikke lenger. Gi personen en rolle i stedet.', 400);
  }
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
      $ledelse = !$admin && ($sm || Tilgang::lederrolleAt($u, $aid) || Tilgang::hasFull($u));
      $leder = !$admin && Tilgang::lederAt($u, $aid, $gammel);
      $orgAdm = !$admin && Tilgang::adminAt($u, $aid);
      /* 1.114.0 (gjennomgang 14.12.2026, godkjent av Liam): første lagring tar SMS i bruk og hopper over sjekkene under, fordi det ikke finnes noe å sammenligne med.
         Derfor bare for ledelsen på plassen og Administrator. Før kunne en vanlig bruker som lagret først, gjøre seg til stedfortreder for Safety Manager. */
      if ($ny && !$admin && !$ledelse && !$orgAdm) nekt('SMS er ikke tatt i bruk på landingsplassen ennå. Safety Manager eller Administrator tar det i bruk først.');
      $ignorert = [];
      foreach (get_object_vars($patch->keys) as $k => $op) {
        if ($admin) {
          if (!in_array($k, self::ADMIN_OP, true) || $op->t !== 'arr' || felt($op, 'rm') || felt($op, 'nw')) nekt('Driftsadministrator endrer ikke SMS-dataene på landingsplassene.');
          continue;
        }
        if ($ny) continue; /* SMS tas i bruk: hele registeret lagres første gang */
        if ((in_array($k, self::ORG_ADMIN, true) && !$orgAdm) || (in_array($k, self::INNSTILLINGER, true) && !$ledelse && !$orgAdm) || (in_array($k, self::ORG, true) && !$orgAdm && !$leder)) { unset($patch->keys->$k); $ignorert[] = $k; continue; }
        /* 1.102.0: kompetanse registreres av ledelsen og avdelingslederne (som i skjermbildet). Fra andre brukere lagres den ikke. */
        if (in_array($k, Skrivetilgang::KOMPETANSE, true) && !$ledelse && !$leder && !Skrivetilgang::fri($u, $aid, $gammel, false)) { unset($patch->keys->$k); $ignorert[] = $k; continue; }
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

      /* Låste registre (journal, baneforhold, vilt, NOTAM, lys, responstid, brudd på kjøreregler, vedlikehold): sjekkes samlet i laaste().
         Kompetansehistorikken (1.40.0, ADR.OR.D.035(d)(5) og (7)) arkiveres her på serveren og kan ikke endres eller slettes. */
      self::kompetanseHistorikk($gammel, $resultat, $u);
      self::vedlikeholdslogg($gammel, $resultat);
      self::laaste($gammel, $resultat);
      $forJ = []; foreach ((array)felt($gammel, 'journal', []) as $j) if (er_obj($j) && is_string(felt($j, 'id'))) $forJ[$j->id] = true;
      foreach ((array)felt($resultat, 'journal', []) as $j) if (er_obj($j) && is_string(felt($j, 'id')) && !isset($forJ[$j->id])) { $forJ[$j->id] = true; Db::q('INSERT IGNORE INTO journal (landingsplass_id, post_id, data, lagret_at, lagret_av) VALUES (?,?,?,?,?)', [$aid, $j->id, J($j), naa(), $u['id']]); }
      /* Rollemodellen (1.111.0): en avdelingsleder som ikke er Administrator, endrer bare sin egen avdeling. Før sjekket serveren bare at personen ledet en avdeling. */
      if (!$admin && !$ny && !$orgAdm) Avdelinger::sjekk($u, $aid, $gammel, $resultat);
      /* Rollekombinasjoner (EASA): stoppes før noe lagres. */
      if (!$admin) Rollekombinasjoner::sjekkRegister($u, $aid, $gammel, $resultat);
      /* Pilottest 14.12.2026: lesetilgang kan ikke bli leder, stedfortreder eller stedfortreder for en ledelsesfunksjon. Bare nye valg stoppes. */
      if (!$admin) self::lesetilgangSomLeder($gammel, $resultat);
      /* Rollemodellen steg 2 (Liam 14.12.2026): «Se alle saker» fases ut. Ingen nye legges til. De som står der, kan tas bort. */
      if (!$admin) self::ingenNySeAlle($gammel, $resultat);
      /* Aksept, godkjenning og lukking: rollen sjekkes, og navn og tid settes her (K1, K4). */
      if (!$admin && !$ny) Signatur::sjekk($u, $aid, $gammel, $resultat, $ledelse, $leder);
      /* Tilgang på serveren, steg 2 (1.17.0): en vanlig bruker endrer bare poster som er hens egne. */
      if (!$admin && !$ny) Skrivetilgang::sjekk($u, $aid, $gammel, $resultat, $ledelse, $f);
      /* 1.102.0: status fra før LuBaS (kompetanse, kontroller og møter): sjekkes, stemples med hvem og når, og føres i journalen. */
      if (!$admin && !$ny) Overfort::sjekk($u, $aid, $gammel, $resultat, $ledelse);
      /* 1.105.0: bevisst overstyring. Rolle uten kompetanse og tiltak fullført og verifisert av samme person krever begrunnelse. */
      if (!$admin && !$ny) Overstyring::sjekkSms($u, $aid, $gammel, $resultat);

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
    if (!Tilgang::kanSkrive($u, $fra) || !(Tilgang::lederrolleAt($u, $fra) || Tilgang::smAt($u, $fra) || Tilgang::hasFull($u))) nekt('Bare ledelsen kan sende sikkerhetsmeldinger til andre landingsplasser.');
    /* Gjennomgang 13.12.2026: mottakeren må høre til samme kunde som avsenderplassen. Ellers svarer serveren som om plassen ikke finnes. */
    if (!Landingsplasser::finnes($til) || $til === $fra || !Landingsplasser::sammeKunde(['airportIds' => [$fra]], $til)) feil('not_found', 'Mottakeren finnes ikke.', 404);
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
  /* Rollemodellen 14.12.2026: de utpekte lederne for operative tjenester og vedlikehold har ansvar for hele driften og ser alle saker. */
  const SER_ALT = ['smgr', 'lpsjef', 'am', 'cmm', 'ops', 'mnt'];
  public static function serAlt(array $u, string $aid, $reg): bool {
    if (in_array($u['rolle'], ['reader', 'admin'], true) || Tilgang::hasFull($u)) return true;
    /* 1.116.0 (Liam 15.12.2026): Ledelse uten rolle på plassen leser alle saker. Med en rolle gjelder rollens innsyn (rollemodellen 14.12.2026),
       så opplæringslederen og tjenestelederne ser fortsatt bare sine. Fortrolige felt følger fortsatt Safety Manager. */
    if (Tilgang::isMgmtAt($u, $aid) && !array_diff(Roller::paa($u, $aid), ['opadm'])) return true;
    $f = Roller::paa($u, $aid);
    foreach (self::SER_ALT as $x) if (in_array($x, $f, true) || Tilgang::stedfortreder($u['id'], $x, $reg)) return true;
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
      /* Rollemodellen 14.12.2026: den som har rollen som funksjon på plassen (eller er stedfortreder for den), har også oppgavene til rollen. */
      $f = array_search($id, Rollekombinasjoner::FUNC_ROLLE, true);
      return $f !== false && (in_array($f, Roller::paa($u, $aid), true) || Tilgang::stedfortreder($uid, $f, $reg));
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
   Lister som ikke står her (journal, saksloggen osv.), har egne regler eller er åpne for alle som kan skrive, som før.
   1.99.0: status for landingsplassen, vakten og sektorene (heli) har egne regler i drift(). */
final class Skrivetilgang {
  const KOMPETANSE = ['comps', 'compsExt'];
  const NAVN = ['reports' => 'saker', 'deletedReports' => 'slettede saker', 'checks' => 'kontroller', 'tasks' => 'oppgaver', 'works' => 'arbeid', 'risks' => 'risikovurderinger',
    'changes' => 'endringer', 'meetings' => 'møter', 'revs' => 'revisjoner', 'lessons' => 'sikkerhetsmeldinger', 'comps' => 'kompetanse', 'compsExt' => 'kompetanse', 'msgReads' => 'lest og forstått', 'vehicles' => 'kjøretøy', 'equipment' => 'utstyr'];

  /* 1.102.0: kompetansen til en person kan endres av lederen (eller stedfortrederen) for en avdeling personen er i, også når det er lederen selv.
     Før gjaldt den vanlige regelen for egne poster, og en bruker kunne legge inn kompetanse på seg selv eller andre gjennom API-et. */
  public static function kompetanseLeder($x, array $u, string $aid, $reg): bool {
    $p = er_obj($x) ? (string)felt($x, 'user', '') : ''; if ($p === '') return false;
    foreach ((array)felt($reg, 'depts', []) as $d)
      if (er_obj($d) && Innsyn::meg('l:' . felt($d, 'id'), $u, $aid, $reg) && (in_array($p, (array)felt($d, 'members', []), true) || felt($d, 'leader') === $p || felt($d, 'deputy') === $p || self::innehaver($d, $p))) return true;
    return false;
  }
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
  /* Et kjøretøy (1.49.0) og utstyr (1.110.0): alle som kan skrive, kan melde det ute av drift eller i drift og registrere vedlikehold eller kontroll. Resten endres av den som registrerte det, og ledelsen. */
  private static function bareDrift($for, $etter): bool {
    $a = kopi($for); $b = kopi($etter); foreach ([$a, $b] as $o) unset($o->recs, $o->next, $o->us, $o->usSince, $o->usNote, $o->placard, $o->editBy, $o->editAt);
    return J($a) === J($b);
  }
  public static ?array $nektet = null;
  /* 1.99.0: status for landingsplassen (opStatus), vakten (heliVakt) og sektorene (heliSektorer) sjekkes her, ikke bare i appen.
     Ledelsen (også de som har en ledelsesfunksjon eller er stedfortreder for en) endrer dem fritt. Ellers gjelder:
     - Vakten (bare helikopterplass): en bruker kan starte eller ta over vakten selv, og avslutte sin egen. Ingen kan sette en annen på vakt.
     - Status: den som har vakten på en helikopterplass, kan endre status. Den som registrerte et arbeid som stengte eller begrenset plassen,
       kan sette plassen i drift igjen når arbeidet meldes ferdig og klart til bruk (samme regel som i SMS).
     - Sektorene: bare ledelsen. */
  /* Rollemodellen 14.12.2026: lederne for operative tjenester, vedlikehold, plasstjenesten, elektrotjenesten og brann og redning
     har ansvar for driften og endrer status for plassen. */
  const LED_FUNK = ['smgr', 'lpsjef', 'am', 'cmm', 'ops', 'mnt', 'lpt', 'el', 'lbr'];
  private static function ledFunk(array $u, string $aid, $reg): bool {
    if (array_intersect(Roller::paa($u, $aid), self::LED_FUNK)) return true;
    foreach (self::LED_FUNK as $f) if (Tilgang::stedfortreder((string)$u['id'], $f, $reg)) return true;
    return false;
  }
  private static function heli(string $aid): bool { $a = Landingsplasser::hent($aid); return er_obj($a) && felt($a, 'plasstype') === 'heli'; }
  private static function vaktUid($reg): string { $v = felt($reg, 'heliVakt'); return er_obj($v) ? (string)felt($v, 'uid', '') : ''; }
  private static function driftNekt(array $u, string $aid, string $felt, string $melding): never {
    self::$nektet = ['liste' => $felt, 'post' => '', 'handling' => 'endre'];
    nekt($melding);
  }
  public static function drift(array $u, string $aid, $gammel, $ny, bool $ledelse): void {
    if ($ledelse || self::ledFunk($u, $aid, $gammel)) return;
    $uid = (string)$u['id']; $endret = fn(string $k) => J(felt($gammel, $k)) !== J(felt($ny, $k));
    if ($endret('heliSektorer')) self::driftNekt($u, $aid, 'heliSektorer', 'Bare ledelsen endrer sektorene.');
    if ($endret('heliVakt')) {
      if (!self::heli($aid)) self::driftNekt($u, $aid, 'heliVakt', 'Vakt brukes bare på helikopterplasser.');
      $etter = felt($ny, 'heliVakt'); $nyUid = er_obj($etter) ? (string)felt($etter, 'uid', '') : '';
      $start = $nyUid === $uid && is_string(felt($etter, 'since')) && felt($etter, 'since') !== '';
      $slutt = $nyUid === '' && self::vaktUid($gammel) === $uid;
      if (!$start && !$slutt) self::driftNekt($u, $aid, 'heliVakt', 'Du kan bare starte vakten selv, eller avslutte din egen vakt.');
    }
    if ($endret('opStatus')) {
      if (self::heli($aid) && $uid !== '' && self::vaktUid($gammel) === $uid) return;
      if (self::arbeidFerdig($u, $aid, $gammel, $ny)) return;
      self::driftNekt($u, $aid, 'opStatus', 'Bare ledelsen, eller den som har vakten på en helikopterplass, kan endre status for landingsplassen.');
    }
  }
  /* Arbeidet som satte status, meldes ferdig og klart til bruk av den som har det, og plassen settes i drift igjen. */
  private static function arbeidFerdig(array $u, string $aid, $gammel, $ny): bool {
    $for = felt($gammel, 'opStatus'); $etter = felt($ny, 'opStatus'); $src = er_obj($for) ? felt($for, 'src') : null;
    if (!er_obj($src) || felt($src, 'kind') !== 'work' || !is_string(felt($src, 'id'))) return false;
    if (!er_obj($etter) || felt($etter, 'state') !== 'open' || felt($etter, 'src') !== null) return false;
    $w0 = self::idMap(felt($gammel, 'works', []))[$src->id] ?? null; $w1 = self::idMap(felt($ny, 'works', []))[$src->id] ?? null;
    if (!er_obj($w0) || !er_obj($w1) || felt($w0, 'status') === 'Ferdig' || felt($w1, 'status') !== 'Ferdig') return false;
    $insp = felt($w1, 'insp');
    return er_obj($insp) && felt($insp, 'ok') === true && self::egen($w0, $u, $aid, $gammel);
  }
  public static function sjekk(array $u, string $aid, $gammel, $ny, bool $ledelse, array $fortrolig = []): void {
    self::drift($u, $aid, $gammel, $ny, $ledelse);
    if (self::fri($u, $aid, $gammel, $ledelse)) return;
    $uid = (string)$u['id'];
    foreach (self::NAVN as $k => $hva) {
      $for = self::idMap(felt($gammel, $k, [])); $etter = self::idMap(felt($ny, $k, []));
      foreach ($etter as $id => $x) {
        if (!isset($for[$id])) {
          if ($k === 'deletedReports') nekt('Bare Safety Manager sletter saker.');
          if ($k === 'msgReads' && !str_ends_with($id, '|' . $uid)) nekt('Du kan bare bekrefte at du selv har lest en melding.');
          if (($k === 'comps' && !self::kompetanseLeder($x, $u, $aid, $ny)) || $k === 'compsExt') self::stoppKompetanse($u, $aid, $k, $id);
          continue;
        }
        if (J($for[$id]) === J($x)) continue;
        $ok = match ($k) {
          'reports' => Innsyn::sak($for[$id], $u, $aid, $gammel) || self::egenKonfidensiell($fortrolig[$id] ?? null, $uid),
          'checks' => self::bareNyRegistrering($for[$id], $x) || self::egen($for[$id], $u, $aid, $gammel),
          'risks' => self::bareInformert($for[$id], $x) || self::egen($for[$id], $u, $aid, $gammel),
          'vehicles', 'equipment' => self::bareDrift($for[$id], $x) || self::egen($for[$id], $u, $aid, $gammel),
          'deletedReports', 'msgReads', 'compsExt' => false,
          'comps' => self::kompetanseLeder($for[$id], $u, $aid, $gammel) && self::kompetanseLeder($x, $u, $aid, $ny),
          default => self::egen($for[$id], $u, $aid, $gammel),
        };
        if (!$ok) self::stopp($u, $aid, $k, $id, $hva, 'endre');
      }
      foreach ($for as $id => $x) if (!isset($etter[$id]) && ($k === 'deletedReports' || $k === 'reports' || $k === 'compsExt' || ($k === 'comps' ? !self::kompetanseLeder($x, $u, $aid, $gammel) : !self::egen($x, $u, $aid, $gammel)))) self::stopp($u, $aid, $k, $id, $hva, 'fjerne');
    }
  }
  private static function stoppKompetanse(array $u, string $aid, string $k, string $id): never {
    self::$nektet = ['liste' => $k, 'post' => mb_substr($id, 0, 100), 'handling' => 'registrere'];
    nekt('Kompetanse registreres av Safety Manager eller lederen for avdelingen personen er i.');
  }
  /* Konfidensiell sak: navnet på den som meldte, ligger kryptert i sms_fortrolig. */
  private static function egenKonfidensiell(?array $f, string $uid): bool { $rp = $f['rapportor'] ?? null; return er_obj($rp) && $uid !== '' && (felt($rp, 'reporterId') === $uid || felt($rp, 'createdBy') === $uid); }
  /* Logges etter at transaksjonen er rullet tilbake (se Sms::endre), så linjen i loggen ikke forsvinner med den. */
  private static function stopp(array $u, string $aid, string $k, string $id, string $hva, string $gjor): never {
    self::$nektet = ['liste' => $k, 'post' => mb_substr($id, 0, 100), 'handling' => $gjor];
    nekt("Du kan ikke $gjor $hva som ikke er dine ($id). Be Safety Manager eller lederen for avdelingen om hjelp.");
  }
}

/* 1.102.0: status fra før LuBaS. Det som allerede er gjort når noe legges inn i LuBaS, registreres med dato og grunnlag, så det ikke vises som avvik:
   - kompetanse når en bruker opprettes (portalen) eller senere (Kompetanse i SMS): comps[].prior
   - sist utført for en kontroll uten gjennomføringer: checks[].records[].prior
   - sist gjennomført for et møteforum uten gjennomførte møter: meetings[].prior
   Serveren sjekker tilgangen og datoene, setter hvem og når (prior.by, prior.byId, prior.at) og fører en linje i journalen.
   Grunnlaget kan ikke endres senere. Endres datoen på en kompetanse, arkiveres den gamle registreringen med grunnlaget i compsHist (som før). */
final class Overfort {
  const MIN = 3; const MAKS = 500;

  public static function sjekk(array $u, string $aid, $gammel, $resultat, bool $ledelse): void {
    if (!er_obj($resultat)) return;
    $fri = Skrivetilgang::fri($u, $aid, $gammel, $ledelse);
    $nye = [];
    /* Kompetanse */
    $forK = self::idMap(felt($gammel, 'comps', []));
    foreach ((array)felt($resultat, 'comps', []) as $c) {
      if (!er_obj($c) || !is_string(felt($c, 'id'))) continue;
      $p = felt($c, 'prior'); $g = $forK[$c->id] ?? null;
      if (!er_obj($p)) continue;
      if ($g !== null && J($g) === J($c)) continue;
      $gp = $g !== null ? felt($g, 'prior') : null;
      if (er_obj($gp) && J($gp) === J($p)) {
        /* Datoen er endret etter registreringen: grunnlaget gjaldt den gamle, som er arkivert i compsHist. */
        if ((string)felt($c, 'date', '') !== (string)felt($p, 'date', '')) unset($c->prior);
        continue;
      }
      if (!$fri && !Skrivetilgang::kompetanseLeder($c, $u, $aid, $resultat)) nekt('Kompetanse registreres av Safety Manager eller lederen for avdelingen personen er i.');
      $dato = self::dato(felt($c, 'date'), 'Dato tatt');
      $exp = (string)felt($c, 'exp', '');
      if ($exp !== '' && self::dato($exp, 'Utløper', false) < $dato) feil('invalid', 'Utløpsdatoen kan ikke være før datoen kompetansen ble tatt.');
      $c->prior = self::stempel($u, self::grunnlag($p), $dato);
      $nye[] = 'Kompetanse registrert ved opprettelse for ' . self::navn((string)felt($c, 'user', '')) . ': ' . self::kravNavn($resultat, (string)felt($c, 'req', ''))
        . ', tatt ' . self::no($dato) . ($exp !== '' ? ', utløper ' . self::no($exp) : '') . '. Grunnlag: ' . $c->prior->basis;
    }
    /* Kontroller: sist utført før LuBaS */
    $forC = self::idMap(felt($gammel, 'checks', []));
    foreach ((array)felt($resultat, 'checks', []) as $c) {
      if (!er_obj($c) || !is_scalar(felt($c, 'id'))) continue;
      $gr = self::idMap(felt($forC[(string)$c->id] ?? null, 'records', []));
      foreach ((array)felt($c, 'records', []) as $r) {
        if (!er_obj($r) || !er_obj(felt($r, 'prior')) || !is_scalar(felt($r, 'id'))) continue;
        $g = $gr[(string)$r->id] ?? null;
        if ($g !== null) { if (J(felt($g, 'prior')) !== J($r->prior)) feil('invalid', 'Grunnlaget for en gjennomføring fra før LuBaS kan ikke endres.', 409); continue; }
        if (!$fri) nekt('Sist utført før LuBaS registreres av Safety Manager eller ledelsen.');
        if (count($gr)) feil('invalid', 'Kontrollen har gjennomføringer i LuBaS. Registrer nye gjennomføringer på vanlig måte.');
        $dato = self::dato(felt($r, 'date'), 'Sist utført');
        $r->prior = self::stempel($u, self::grunnlag($r->prior), $dato); $r->result = 'Utført'; $r->onTime = null; $r->due = '';
        $nye[] = 'Sist utført før LuBaS registrert for kontrollen «' . (string)felt($c, 'title', '') . '»: ' . self::no($dato) . '. Grunnlag: ' . $r->prior->basis;
      }
    }
    /* Møter: sist gjennomført før LuBaS */
    $forM = self::idMap(felt($gammel, 'meetings', []));
    foreach ((array)felt($resultat, 'meetings', []) as $m) {
      if (!er_obj($m) || !er_obj(felt($m, 'prior')) || !is_scalar(felt($m, 'id'))) continue;
      $g = $forM[(string)$m->id] ?? null;
      if ($g !== null) { if (J(felt($g, 'prior')) !== J($m->prior) || felt($g, 'date') !== felt($m, 'date')) feil('invalid', 'Et møte registrert fra før LuBaS kan ikke endres.', 409); continue; }
      if (!$fri) nekt('Sist gjennomført før LuBaS registreres av Safety Manager eller ledelsen.');
      $bd = (string)felt($m, 'board', '');
      foreach ((array)felt($gammel, 'meetings', []) as $x) if (er_obj($x) && felt($x, 'board') === $bd && felt($x, 'status') === 'Gjennomført') feil('invalid', 'Møteforumet har gjennomførte møter i LuBaS. Registrer nye møter på vanlig måte.');
      $dato = self::dato(felt($m, 'date'), 'Sist gjennomført');
      $m->prior = self::stempel($u, self::grunnlag($m->prior), $dato); $m->status = 'Gjennomført';
      $nye[] = 'Sist gjennomført før LuBaS registrert for møteforumet ' . $bd . ': ' . self::no($dato) . '. Grunnlag: ' . $m->prior->basis;
    }
    if (!$nye) return;
    /* Journalen: i registeret (vises i SMS) og i tabellen journal, som ikke kan endres. */
    $j = is_array(felt($resultat, 'journal')) ? $resultat->journal : [];
    $tid = naa(); $navn = (string)($u['navn'] ?? '');
    foreach ($nye as $tekst) {
      $e = (object)['id' => ny_id('jF'), 'at' => $tid, 'by' => $navn, 'kind' => 'opprettelse', 'text' => $tekst, 'ref' => ''];
      array_unshift($j, $e);
      Db::q('INSERT IGNORE INTO journal (landingsplass_id, post_id, data, lagret_at, lagret_av) VALUES (?,?,?,?,?)', [$aid, $e->id, J($e), $tid, $u['id']]);
    }
    $resultat->journal = $j;
  }
  private static function idMap($liste): array { $o = []; foreach (is_array($liste) ? $liste : [] as $x) if (er_obj($x) && is_scalar(felt($x, 'id'))) $o[(string)$x->id] = $x; return $o; }
  private static function grunnlag($p): string {
    $t = trim(preg_replace('/\s+/u', ' ', (string)felt($p, 'basis', '')) ?? '');
    if (mb_strlen($t) < self::MIN) feil('invalid', 'Skriv grunnlaget for registreringen, for eksempel «Kursbevis sett og kopi i personalmappen».');
    return mb_substr($t, 0, self::MAKS);
  }
  private static function dato($v, string $felt, bool $ikkeFrem = true): string {
    $v = (string)$v; $d = DateTime::createFromFormat('!Y-m-d', $v);
    if (!$d || $d->format('Y-m-d') !== $v) feil('invalid', "$felt må være en gyldig dato.");
    if ($ikkeFrem && $v > idag()) feil('invalid', "$felt kan ikke være frem i tid.");
    return $v;
  }
  private static function stempel(array $u, string $grunnlag, string $dato): object {
    return (object)['basis' => $grunnlag, 'date' => $dato, 'by' => (string)($u['navn'] ?? ''), 'byId' => (string)$u['id'], 'at' => naa()];
  }
  private static function no(string $d): string { return substr($d, 8, 2) . '.' . substr($d, 5, 2) . '.' . substr($d, 0, 4); }
  private static function navn(string $uid): string { $n = $uid !== '' ? Db::verdi('SELECT navn FROM brukere WHERE id=?', [$uid]) : null; return $n !== null ? (string)$n : $uid; }
  private static function kravNavn($reg, string $qid): string {
    foreach ([...(array)felt($reg, 'roles', []), ...(array)felt($reg, 'depts', [])] as $r) foreach ((array)felt($r, 'reqs', []) as $q) if (er_obj($q) && felt($q, 'id') === $qid) return (string)felt($q, 'name', $qid);
    return $qid;
  }
}

/* Rollemodellen (Liam 14.12.2026, LuBaS 1.111.0): Administrator styrer avdelingene. En avdelingsleder (eller stedfortreder i perioden) som ikke er Administrator,
   kan bare endre medlemmer, særskilt ansvar og kompetansekrav i avdelingen hen leder. Flyttes et medlem fra en annen avdeling til lederens avdeling,
   kan medlemmet tas ut av den andre avdelingen, slik skjermen gjør det. Alt annet stoppes før noe lagres. */
final class Avdelinger {
  const LEDER_FELT = ['members', 'duties', 'reqs'];
  private static function etterId($reg): array { $o = []; foreach ((array)felt($reg, 'depts', []) as $d) if (er_obj($d) && is_scalar(felt($d, 'id'))) $o[(string)$d->id] = $d; return $o; }
  private static function uten(object $d, array $felt): string { $x = (array)kopi($d); foreach ($felt as $f) unset($x[$f]); ksort($x); return J($x); }
  private static function stopp(string $id, string $melding): never { Skrivetilgang::$nektet = ['liste' => 'avdelinger', 'post' => mb_substr($id, 0, 100), 'handling' => 'endre']; nekt($melding); }
  public static function sjekk(array $u, string $aid, $gammel, $resultat): void {
    $for = self::etterId($gammel); $etter = self::etterId($resultat);
    if (J(felt($gammel, 'depts', [])) === J(felt($resultat, 'depts', []))) return;
    foreach (array_diff_key($etter, $for) as $id => $d) self::stopp((string)$id, 'Bare Administrator oppretter avdelinger.');
    foreach (array_diff_key($for, $etter) as $id => $d) self::stopp((string)$id, 'Bare Administrator sletter avdelinger.');
    if (array_keys($for) !== array_keys($etter)) self::stopp('', 'Bare Administrator endrer rekkefølgen på avdelingene.');
    $mine = []; foreach ($for as $id => $d) if (!felt($d, 'mgmt') && Innsyn::meg('l:' . $id, $u, $aid, $gammel)) $mine[$id] = true;
    $nyeHosMeg = []; foreach ($mine as $id => $_) foreach ((array)felt($etter[$id], 'members', []) as $m) if (is_string($m) && !in_array($m, (array)felt($for[$id], 'members', []), true)) $nyeHosMeg[$m] = true;
    foreach ($etter as $id => $d) {
      $g = $for[$id]; if (J($g) === J($d)) continue;
      if (isset($mine[$id])) { if (self::uten($g, self::LEDER_FELT) !== self::uten($d, self::LEDER_FELT)) self::stopp((string)$id, 'Som avdelingsleder kan du endre medlemmer, særskilt ansvar og kompetansekrav i din egen avdeling. Navn, leder, stedfortreder og fagområder endres av Administrator.'); continue; }
      /* En annen avdeling: bare medlemmer som er flyttet til en avdeling lederen leder, kan tas ut. */
      $gm = array_values((array)felt($g, 'members', [])); $dm = array_values((array)felt($d, 'members', []));
      $ut = array_diff($gm, $dm);
      $ok = self::uten($g, ['members']) === self::uten($d, ['members']) && !array_diff($dm, $gm) && $ut && !array_diff($ut, array_keys($nyeHosMeg));
      if (!$ok) self::stopp((string)$id, 'Du kan bare endre avdelingen du selv leder. Andre avdelinger endres av Administrator.');
    }
  }
}
