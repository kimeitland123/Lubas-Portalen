<?php
/* SMS-registeret på serveren: hvem som får endre hvilke deler, fortrolige felt (anonym rapportør og rettferdig kultur),
   journalen som ikke kan endres, og visningen hver bruker får. */
declare(strict_types=1);

final class Sms {
  /* Innstillinger for landingsplassen. Endres bare av ledelsen (Safety Manager, landingsplassjef, ansvarlig leder og CMM) og de med Full SMS-meny. */
  const INNSTILLINGER = ['matrix', 'authority', 'atmLocal', 'frist', 'esk', 'indLocal', 'indCustom', 'deputies', 'deputiesP', 'seeAll', 'deptStd', 'map',
    'roles', 'boards', 'hazLib', 'audits', 'auditUse', 'rnames', 'docTypesLocal', 'notifyDrills', 'ind', 'atm', 'site', 'version', 'annual', 'acceptCrit', 'smAccept', 'smHandovers'];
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
    $v = kopi($reg); $sm = Tilgang::smAt($u, $aid, $reg); $f = self::fortrolig($aid);
    if (!$f) return $v;
    foreach (self::SAKER as $k) {
      if (!is_array(felt($v, $k))) continue;
      foreach ($v->$k as $r) {
        if (!er_obj($r) || !isset($f[(string)felt($r, 'id')])) continue; $x = $f[(string)$r->id];
        $rp = $x['rapportor']; $egen = er_obj($rp) && (felt($rp, 'reporterId') === $u['id'] || felt($rp, 'createdBy') === $u['id']);
        if ($sm && er_obj($x['jc'])) $r->jc = $x['jc'];
        if (er_obj($rp) && ($sm || $egen)) foreach (['reporter', 'reporterId', 'createdBy'] as $k2) if (property_exists($rp, $k2)) $r->$k2 = $rp->$k2;
      }
    }
    return $v;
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
      $resultat = Fletting::bruk($ny ? new stdClass() : $gammel, $patch);

      /* Journalen: innførsler kan ikke endres eller fjernes. */
      $forJ = []; foreach ((array)felt($gammel, 'journal', []) as $j) if (er_obj($j) && is_string(felt($j, 'id'))) $forJ[$j->id] = J($j);
      $etterJ = []; foreach ((array)felt($resultat, 'journal', []) as $j) if (er_obj($j) && is_string(felt($j, 'id'))) $etterJ[$j->id] = $j;
      foreach ($forJ as $id => $tekst) if (!isset($etterJ[$id]) || J($etterJ[$id]) !== $tekst) feil('journal', 'Innførsler i journalen kan ikke endres eller slettes i ettertid.', 409);
      foreach ($etterJ as $id => $j) if (!isset($forJ[$id])) Db::q('INSERT IGNORE INTO journal (landingsplass_id, post_id, data, lagret_at, lagret_av) VALUES (?,?,?,?,?)', [$aid, $id, J($j), naa(), $u['id']]);

      /* Rollekombinasjoner (EASA): stoppes før noe lagres. */
      if (!$admin) Rollekombinasjoner::sjekkRegister($u, $aid, $gammel, $resultat);
      /* Aksept, godkjenning og lukking: rollen sjekkes, og navn og tid settes her (K1, K4). */
      if (!$admin && !$ny) Signatur::sjekk($u, $aid, $gammel, $resultat, $ledelse, $leder);

      /* Fortrolige felt fra sakene brukeren sendte. */
      foreach ($saker as $id => $r) {
        $rad = $f[$id] ?? ['rapportor' => null, 'jc' => null]; $endret = false;
        if ($sm && property_exists($r, 'jc') && er_obj($r->jc)) { $rad['jc'] = $r->jc; $endret = true; }
        if (felt($r, 'anonymous') && (string)felt($r, 'reporter', '') !== '') {
          $rp = $rad['rapportor']; $eier = er_obj($rp) ? (string)felt($rp, 'reporterId', felt($rp, 'createdBy', '')) : '';
          if (!er_obj($rp) || $sm || $eier === $u['id']) { $rad['rapportor'] = (object)['reporter' => (string)$r->reporter, 'reporterId' => (string)felt($r, 'reporterId', ''), 'createdBy' => (string)felt($r, 'createdBy', '')]; $endret = true; }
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
