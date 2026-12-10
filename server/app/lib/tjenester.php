<?php
/* Landingsplassregister, sentrale innstillinger, dokumentasjon og filer, myndighetssaker (MLFM og Luftfartstilsynet), tilbakemeldinger,
   sammenligning, samsvar og sikkerhetskopi.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */
declare(strict_types=1);

final class Tjenester {
  /* ---------- Landingsplasser og sentrale innstillinger ---------- */
  public static function lagreLandingsplasser(array $me, array $liste): array {
    Tilgang::krevAdmin($me); $out = [];
    Db::tx(function () use ($me, $liste, &$out) {
      foreach ($liste as $o) {
        $gammel = Landingsplasser::hent((string)felt($o, 'id', ''));
        $a = Landingsplasser::rens(kopi($o), $gammel);
        if ($gammel) {
          $pg = Landingsplasser::profil($gammel); $pn = Landingsplasser::profil($a);
          if ($pg !== $pn) Logg::skriv('airport.profile', 'airports', $a->id, ['fra' => $pg, 'til' => $pn], $me);
          if ((bool)felt($gammel, 'lessComplex') !== (bool)felt($a, 'lessComplex') || (string)felt($gammel, 'lessComplexRef', '') !== (string)felt($a, 'lessComplexRef', '')) Logg::skriv('airport.lesscomplex', 'airports', $a->id, ['verdi' => felt($a, 'lessComplex'), 'avklaring' => felt($a, 'lessComplexRef')], $me);
        }
        $a->updatedAt = naa(); if (!felt($a, 'createdAt')) $a->createdAt = naa();
        Db::q('INSERT INTO landingsplasser (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', [$a->id, J($a), naa()]);
        $out[] = $a;
      }
    });
    Logg::skriv(count($liste) > 1 ? 'bulk_put' : 'put', 'airports', count($liste) === 1 ? (string)$out[0]->id : null, count($liste) > 1 ? ['count' => count($liste)] : null, $me);
    return $out;
  }
  public static function slettLandingsplasser(array $me, array $ids): void {
    Tilgang::krevAdmin($me);
    foreach ($ids as $id) { $a = Landingsplasser::hent((string)$id); if ($a && !felt($a, 'archived')) feil('invalid', 'Arkiver landingsplassen før den slettes for godt.'); }
    Db::tx(function () use ($ids) { foreach ($ids as $id) { Db::q('DELETE FROM landingsplasser WHERE id=?', [$id]); Db::q('DELETE FROM tilgang WHERE landingsplass_id=?', [$id]); } });
    Logg::skriv('delete', 'airports', count($ids) === 1 ? (string)$ids[0] : null, ['count' => count($ids)], $me);
  }
  /* Safety Manager tar moduler i bruk på sin landingsplass (bare feltet mods). */
  public static function moduler(array $me, string $aid, $mods): object {
    if (!($me['rolle'] === 'admin' || Tilgang::smAt($me, $aid))) nekt('Bare Master Admin og Safety Manager tar moduler i bruk.');
    return Db::tx(function () use ($me, $aid, $mods) {
      $a = Landingsplasser::hent($aid); if (!$a) feil('not_found', 'Landingsplassen finnes ikke.', 404);
      $m = er_obj(felt($a, 'mods')) ? $a->mods : new stdClass(); foreach (get_object_vars(er_obj($mods) ? $mods : new stdClass()) as $k => $v) if (preg_match('/^[a-z]{2,10}$/', $k)) $m->$k = (bool)$v;
      $a->mods = $m; $a->updatedAt = naa(); Db::q('UPDATE landingsplasser SET doc=?, updated_at=? WHERE id=?', [J($a), naa(), $aid]);
      Logg::skriv('airport.mods', 'airports', $aid, $mods, $me); return $a;
    });
  }
  public static function lagreSentralt(array $me, array $liste): void {
    Tilgang::krevAdmin($me);
    foreach ($liste as $o) {
      $id = (string)felt($o, 'id', ''); if (!preg_match('/^[a-z]{2,30}$/', $id)) feil('invalid', 'Ugyldig id.');
      Db::q('INSERT INTO sentralt (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', [$id, J($o), naa()]);
      Logg::skriv('put', 'meta', $id, null, $me);
    }
  }

  /* ---------- Moduler: dokumentasjon og samsvar (SMS har egne regler i Sms) ---------- */
  public static function hentModul(array $me, string $mod, string $aid) {
    Tilgang::krevLese($me, $aid);
    $d = Register::data($mod, $aid);
    if ($mod === 'sms') return Sms::visning($me, $aid, $d);
    return $d;
  }
  public static function endreModul(array $me, string $mod, string $aid, $patch): array {
    if ($mod === 'sms') feil('invalid', 'Bruk SMS-endring.');
    Tilgang::krevSkrive($me, $aid);
    if ($mod === 'samsvar') {
      $a = Landingsplasser::hent($aid); if (!Landingsplasser::profil($a)['easa']) feil('invalid', 'Samsvarsovervåking gjelder EASA-sertifiserte landingsplasser.');
      if (!(Tilgang::isMgmt($me) || Tilgang::hasFull($me))) nekt('Bare ledelsen (Safety Manager, accountable manager, compliance monitoring manager, LPS, LPOS) endrer samsvarsovervåkingen.');
    }
    return Db::tx(function () use ($me, $mod, $aid, $patch) {
      $gammel = Register::data($mod, $aid, true);
      $ny = Fletting::bruk($gammel, $patch);
      $v = Register::lagre($mod, $aid, $ny);
      Logg::skriv($mod . '.patch', $mod, $aid, ['keys' => array_slice(array_keys(get_object_vars($patch->keys)), 0, 20), 'versjon' => $v], $me);
      return ['data' => $ny, 'versjon' => $v];
    });
  }

  /* ---------- Filer (dokumentasjonen) ---------- */
  private static function filmappe(string $aid): string { $d = Konfig::get('data_dir') . '/filer/' . fs_navn($aid); if (!is_dir($d)) mkdir($d, 0700, true); return $d; }
  public static function lagreFil(array $me, string $aid, array $fil): array {
    Tilgang::krevSkrive($me, $aid);
    if (($fil['error'] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($fil['tmp_name'])) feil('invalid', 'Filen kom ikke fram. Prøv igjen.');
    $max = (int)Konfig::get('max_upload', 20971520); if ($fil['size'] > $max) feil('invalid', 'Filen er for stor (høyst ' . round($max / 1048576) . ' MB).');
    $navn = mb_substr(basename((string)$fil['name']), 0, 200) ?: 'fil';
    $ref = base_convert((string)ms(), 10, 36) . bin2hex(random_bytes(3)) . '-' . mb_substr(fs_navn($navn), -80);
    $mal = self::filmappe($aid) . '/' . $ref;
    if (!move_uploaded_file($fil['tmp_name'], $mal)) feil('unavailable', 'Filen kunne ikke lagres.', 500);
    chmod($mal, 0600);
    $type = mb_substr((string)($fil['type'] ?? 'application/octet-stream'), 0, 120);
    Db::q('INSERT INTO filer (ref, landingsplass_id, navn, type, storrelse, sha256, lagret_at, lagret_av) VALUES (?,?,?,?,?,?,?,?)', [$ref, $aid, $navn, $type, (int)$fil['size'], hash_file('sha256', $mal), naa(), $me['id']]);
    Logg::skriv('file.put', 'filer', $ref, ['airport' => $aid, 'name' => $navn, 'size' => (int)$fil['size']], $me);
    return ['ref' => $ref, 'name' => $navn, 'type' => $type, 'size' => (int)$fil['size']];
  }
  public static function hentFil(array $me, string $aid, string $ref): array {
    if (!Tilgang::kanLese($me, $aid)) nekt('Du har ikke tilgang til denne filen.');
    $r = Db::rad('SELECT * FROM filer WHERE ref=? AND landingsplass_id=?', [$ref, $aid]); if (!$r) feil('not_found', 'Filen finnes ikke.', 404);
    $sti = self::filmappe($aid) . '/' . fs_navn($ref); if (!is_file($sti)) feil('not_found', 'Filen mangler i fillageret.', 404);
    return ['sti' => $sti, 'navn' => $r['navn'], 'type' => $r['type']];
  }

  /* ---------- Myndighet: saker registrert som rapportert til Luftfartstilsynet (med referanse) ----------
     Tabellen heter mlfm_saker av historiske grunner. Meldinger til MLFM sendes utenfor portalen. Eldre MLFM-saker beholdes og kan leses av landingsplassen. */
  private static function sak(array $r): array { $d = (array)JD($r['data']); $d['html'] = $r['html'] ? true : false; return $d; }
  public static function mlfmListe(array $me, ?string $aid): array {
    $rader = Db::rader('SELECT * FROM mlfm_saker ORDER BY sendt_at DESC');
    $out = [];
    foreach ($rader as $r) {
      $lp = $r['landingsplass_id'];
      if ($aid && $lp !== $aid) continue;
      if (Tilgang::kanLese($me, $lp)) $out[] = self::sak($r);
    }
    return $out;
  }
  public static function mlfmSend(array $me, $x): array {
    $aid = (string)felt($x, 'airportId', '');
    if (!Tilgang::smAt($me, $aid)) nekt('Bare Safety Manager sender saker til myndigheten.');
    if (felt($x, 'authority') !== 'LT') feil('invalid', 'Meldinger til MLFM sendes utenfor portalen.');
    $myn = 'LT';
    $a = Landingsplasser::hent($aid); $p = Landingsplasser::profil($a);
    if (!$p['easa']) feil('invalid', 'Landingsplassen er ikke EASA-sertifisert.');
    $html = (string)felt($x, 'html', ''); if (strlen($html) > 5000000) feil('invalid', 'Rapporten er for stor.');
    $d = kopi($x); unset($d->html);
    $d->id = ny_id($myn === 'LT' ? 'lt' : 'mlfm'); $d->authority = $myn; $d->airport = (string)felt($a, 'name', $aid); $d->icao = (string)felt($a, 'icao', '');
    $d->sentAt = naa(); $d->sentBy = $me['navn']; $d->sentById = $me['id'];
    $d->status = $myn === 'LT' ? 'rapportert' : 'sendt';
    $d->log = [(object)['at' => naa(), 'by' => $me['navn'], 'what' => $myn === 'LT' ? 'Registrert som rapportert til Luftfartstilsynet' : 'Sendt til MLFM', 'text' => (string)felt($x, 'note', '')]];
    Db::q('INSERT INTO mlfm_saker (id, landingsplass_id, myndighet, data, html, sendt_at) VALUES (?,?,?,?,?,?)', [$d->id, $aid, $myn, J($d), $html ?: null, naa()]);
    Logg::skriv($myn === 'LT' ? 'lt.send' : 'mlfm.send', 'mlfm', $d->id, ['reportId' => felt($d, 'reportId'), 'airport' => $aid], $me);
    return (array)$d + ['html' => $html !== ''];
  }
  public static function mlfmSett(array $me, string $id, $patch, $entry): void {
    Db::tx(function () use ($me, $id, $patch, $entry) {
      $r = Db::rad('SELECT * FROM mlfm_saker WHERE id=? FOR UPDATE', [$id]); if (!$r) feil('not_found', 'Oversendelsen finnes ikke.', 404);
      $d = JD($r['data']); $myn = $r['myndighet'];
      if (!Tilgang::kanSkrive($me, $r['landingsplass_id'])) nekt('Oversendelsen gjelder ikke din landingsplass.');
      if ($myn !== 'LT') nekt('Eldre saker til MLFM kan bare leses.');
      if (!Tilgang::smAt($me, $r['landingsplass_id'])) nekt('Bare Safety Manager oppdaterer rapporter til Luftfartstilsynet.');
      foreach (['status', 'updatedAt', 'ltRef', 'ltDate', 'ltDue', 'note'] as $k) if (er_obj($patch) && property_exists($patch, $k)) $d->$k = is_scalar($patch->$k) ? (string)$patch->$k : null;
      if (er_obj($entry)) { $e = (object)['at' => naa(), 'by' => $me['navn'], 'what' => mb_substr((string)felt($entry, 'what', ''), 0, 200), 'text' => mb_substr((string)felt($entry, 'text', ''), 0, 5000)]; $d->log = array_merge((array)felt($d, 'log', []), [$e]); }
      Db::q('UPDATE mlfm_saker SET data=? WHERE id=?', [J($d), $id]);
      Logg::skriv($myn === 'LT' ? 'lt.set' : 'mlfm.set', 'mlfm', $id, ['status' => felt($patch, 'status')], $me);
    });
  }
  /* Sammenligning for Master Admin: bare anonymiserte tall per landingsplass, ingen navn eller innhold. */
  public static function sammenligning(array $me): array {
    Tilgang::krevAdmin($me);
    $t = idag(); $f30 = idag(-30); $out = [];
    foreach (Landingsplasser::alle() as $id => $a) {
      if (felt($a, 'archived')) continue;
      $s = Register::data('sms', (string)$id); $reps = (array)felt($s, 'reports', []);
      $capa = []; foreach ($reps as $r) foreach ((array)felt($r, 'capa', []) as $c) if (!in_array(felt($c, 'status'), ['Fullført', 'Verifisert'], true)) $capa[] = $c;
      $hist = er_obj(felt($s, 'indHist')) ? get_object_vars($s->indHist) : []; ksort($hist); $last = $hist ? array_key_last($hist) : null;
      $out[] = ['aid' => (string)$id, 'inUse' => er_obj($s) && count(get_object_vars($s)) > 0,
        'reports30' => count(array_filter($reps, fn($r) => felt($r, 'type') !== 'Forbedringsforslag' && (string)felt($r, 'date', '') >= $f30)),
        'open' => count(array_filter($reps, fn($r) => felt($r, 'status') !== 'Lukket')),
        'overdue' => count(array_filter($capa, fn($c) => felt($c, 'due') && felt($c, 'due') < $t)),
        'orm' => count(array_filter((array)felt($s, 'risks', []), fn($k) => felt($k, 'status') === 'Til akseptanse')),
        'meetings' => count(array_filter((array)felt($s, 'meetings', []), fn($m) => felt($m, 'status') === 'Planlagt' && (string)felt($m, 'date', '') < $t)),
        'ind' => $last ? $hist[$last] : null, 'indAt' => $last];
    }
    return $out;
  }
  /* ---------- Åpne oppgaver når en bruker deaktiveres (v.15) ----------
     Master Admin får bare antall per type, aldri teksten i sakene. Oppgavene flyttes på serveren. */
  private static function oppgaver($reg, string $uid, ?string $til): array {
    $ref = 'u:' . $uid; $antall = []; $keys = new stdClass(); $apen = fn($st) => !in_array($st, ['Fullført', 'Verifisert'], true);
    $tell = function (string $hva, int $n = 1) use (&$antall) { $antall[$hva] = ($antall[$hva] ?? 0) + $n; };
    $fiks = function (string $k, callable $fn) use ($reg, $keys) {
      $liste = array_values(array_filter((array)felt($reg, $k, []), 'er_obj')); $endret = [];
      foreach ($liste as $x) { $y = kopi($x); if ($fn($y)) $endret[] = $y; }
      if ($endret) $keys->$k = (object)['t' => 'arr', 'id' => 'id', 'up' => $endret, 'rm' => [], 'nw' => [], 'order' => array_map(fn($x) => felt($x, 'id'), $liste)];
    };
    $flytt = $til !== null;
    $fiks('reports', function ($r) use ($ref, $til, $flytt, $apen, $tell) { $c = false; foreach ((array)felt($r, 'capa', []) as $t) if (er_obj($t) && felt($t, 'owner') === $ref && $apen(felt($t, 'status'))) { $tell('Tiltak'); if ($flytt) $t->owner = $til; $c = true; } return $flytt && $c; });
    $fiks('tasks', function ($t) use ($ref, $til, $flytt, $tell) { if (felt($t, 'owner') === $ref && !felt($t, 'done')) { $tell('Oppgaver'); if ($flytt) { $t->owner = $til; return true; } } return false; });
    $fiks('checks', function ($c) use ($ref, $til, $flytt, $tell) { if (felt($c, 'active') && felt($c, 'owner') === $ref) { $tell('Kontroller'); if ($flytt) { $c->owner = $til; return true; } } return false; });
    $fiks('risks', function ($k) use ($ref, $til, $flytt, $tell) { if (felt($k, 'owner') === $ref && !in_array(felt($k, 'status'), ['Avsluttet', 'Avvist'], true)) { $tell('ORM-saker'); if ($flytt) { $k->owner = $til; return true; } } return false; });
    $fiks('meetings', function ($x) use ($ref, $til, $flytt, $tell) { $c = false; foreach (array_merge((array)felt($x, 'actions', []), (array)felt($x, 'goals', [])) as $g) if (er_obj($g) && felt($g, 'owner') === $ref && !felt($g, 'done')) { $tell('Punkter fra møter'); if ($flytt) $g->owner = $til; $c = true; } return $flytt && $c; });
    $fiks('changes', function ($c) use ($ref, $til, $flytt, $tell) { if (felt($c, 'owner') === $ref && !in_array(felt($c, 'step'), ['Evaluert', 'Avvist'], true)) { $tell('Endringer'); if ($flytt) { $c->owner = $til; return true; } } return false; });
    $fiks('depts', function ($d) use ($uid, $til, $flytt, $tell) {
      $c = false;
      if (felt($d, 'leader') === $uid) { $tell('Leder for avdeling'); if ($flytt) $d->leader = str_starts_with((string)$til, 'u:') ? substr($til, 2) : ''; $c = true; }
      if (felt($d, 'deputy') === $uid) { $tell('Stedfortreder for avdeling'); if ($flytt) $d->deputy = ''; $c = true; }
      foreach ((array)felt($d, 'duties', []) as $u) if (er_obj($u) && in_array($uid, (array)felt($u, 'holders', []), true)) { $tell('Roller i avdeling (fjernes)'); if ($flytt) $u->holders = array_values(array_filter((array)$u->holders, fn($h) => $h !== $uid)); $c = true; }
      return $flytt && $c;
    });
    return [$antall, $keys];
  }
  private static function krevOppgaver(array $me, string $aid): void { if ($me['rolle'] !== 'admin' && !Tilgang::kanSkrive($me, $aid)) nekt('Du har ikke tilgang til denne landingsplassen.'); if (!Landingsplasser::finnes($aid)) feil('not_found', 'Landingsplassen finnes ikke.', 404); }
  public static function apneOppgaver(array $me, string $uid): array {
    $t = Brukere::hent($uid); if (!$t) feil('not_found', 'Brukeren finnes ikke.', 404);
    if (!Tilgang::administrerbar($me, $t)) nekt('Du kan ikke administrere denne brukeren.');
    $out = [];
    foreach ($t['airportIds'] as $aid) {
      if ($me['rolle'] !== 'admin' && !Tilgang::kanSkrive($me, $aid)) continue;
      [$n] = self::oppgaver(Register::data('sms', $aid), $uid, null); if (!$n) continue;
      $out[] = ['aid' => $aid, 'name' => (string)felt(Landingsplasser::hent($aid), 'name', $aid), 'count' => array_sum($n), 'items' => array_map(fn($k, $v) => "$k: $v", array_keys($n), $n)];
    }
    return $out;
  }
  public static function flyttOppgaver(array $me, string $uid, string $aid, string $til): void {
    $t = Brukere::hent($uid); if (!$t) feil('not_found', 'Brukeren finnes ikke.', 404);
    if (!Tilgang::administrerbar($me, $t)) nekt('Du kan ikke administrere denne brukeren.');
    self::krevOppgaver($me, $aid);
    if (!preg_match('/^(u:[A-Za-z0-9_.:-]{1,40}|f:(smgr|opsjef|lpsjef))$/', $til) || $til === 'u:' . $uid) feil('invalid', 'Velg ny eier.');
    if (str_starts_with($til, 'u:')) { $ny = Brukere::hent(substr($til, 2)); if (!$ny || $ny['disabled'] || !Tilgang::har($ny, $aid)) feil('invalid', 'Den nye eieren har ikke tilgang til landingsplassen.'); }
    [, $keys] = self::oppgaver(Register::data('sms', $aid), $uid, $til);
    if (!get_object_vars($keys)) return;
    $patch = (object)['v' => 1, 'keys' => $keys];
    if ($me['rolle'] === 'admin') Sms::endre($me, $aid, $patch, true); else Sms::endre($me, $aid, $patch, false);
  }

  /* ---------- Tilbakemeldinger ---------- */
  private static function fbMin(object $x, array $me): bool { return (felt($x, 'to') === 'sm' && Tilgang::har($me, (string)felt($x, 'airportId', ''))) || (felt($x, 'forwardedById') && felt($x, 'forwardedById') === $me['id']); }
  public static function fbListe(array $me): array {
    if (!($me['rolle'] === 'admin' || Tilgang::isSmUser($me))) nekt('Bare Master Admin og Safety Manager ser tilbakemeldingene.');
    $out = [];
    foreach (Db::rader('SELECT data FROM tilbakemeldinger ORDER BY lagret_at DESC LIMIT 2000') as $r) { $x = JD($r['data']); if ($me['rolle'] === 'admin' || self::fbMin($x, $me)) $out[] = $x; }
    return $out;
  }
  public static function fbNy(array $me, $x): object {
    if (!er_obj($x) || strlen(J($x)) > 100000) feil('invalid', 'Ugyldig tilbakemelding.');
    $x = kopi($x); $x->id = ny_id('fb'); $x->byId = $me['id']; $x->by = $me['navn']; $x->at = naa();
    $aid = (string)felt($x, 'airportId', ''); if ($aid !== '' && !Tilgang::kanLese($me, $aid)) $x->airportId = '';
    Db::q('INSERT INTO tilbakemeldinger (id, data, lagret_at) VALUES (?,?,?)', [$x->id, J($x), naa()]);
    Logg::skriv('feedback.add', 'feedback', $x->id, ['kind' => felt($x, 'kind'), 'page' => felt($x, 'page')], $me);
    return $x;
  }
  public static function fbSett(array $me, string $id, $patch): void {
    if (!($me['rolle'] === 'admin' || Tilgang::isSmUser($me))) nekt('Bare Master Admin og Safety Manager behandler tilbakemeldinger.');
    Db::tx(function () use ($me, $id, $patch) {
      $r = Db::rad('SELECT data FROM tilbakemeldinger WHERE id=? FOR UPDATE', [$id]); if (!$r) return; $x = JD($r['data']);
      if ($me['rolle'] !== 'admin' && !self::fbMin($x, $me)) nekt('Forslaget gjelder ikke din landingsplass.');
      foreach (get_object_vars(er_obj($patch) ? $patch : new stdClass()) as $k => $v) if (!in_array($k, ['id', 'byId', 'by', 'at'], true)) $x->$k = $v;
      Db::q('UPDATE tilbakemeldinger SET data=? WHERE id=?', [J($x), $id]);
      Logg::skriv('feedback.set', 'feedback', $id, ['status' => felt($patch, 'status'), 'to' => felt($patch, 'to')], $me);
    });
  }

  /* ---------- Sikkerhetskopi ---------- */
  public static function kopimappe(): string { $d = Konfig::get('data_dir') . '/sikkerhetskopi'; if (!is_dir($d)) mkdir($d, 0700, true); return $d; }
  /* Hele databasen unntatt passord og tofaktornøkler, som én JSON-fil. Filene i fillageret kopieres av cron (se cli/sikkerhetskopi.php). */
  public static function eksport(): array {
    $t = fn($sql) => Db::rader($sql);
    return ['format' => 'lpp-web-kopi', 'versjon' => 1, 'laget' => naa(),
      'merknad' => 'Laget av LuBaS-portalen, som er utviklet med KI (Claude). Den som tar ut informasjon, vurderer selv om den sammen med annet blir skjermingsverdig.',
      'landingsplasser' => $t('SELECT * FROM landingsplasser'), 'sentralt' => $t('SELECT * FROM sentralt'), 'sms_register' => $t('SELECT * FROM sms_register'),
      'sms_fortrolig' => $t('SELECT * FROM sms_fortrolig'), 'journal' => $t('SELECT * FROM journal'), 'dokumenter' => $t('SELECT * FROM dokumenter'), 'filer' => $t('SELECT * FROM filer'),
      'mlfm_saker' => $t('SELECT * FROM mlfm_saker'), 'delte_meldinger' => $t('SELECT * FROM delte_meldinger'), 'tilbakemeldinger' => $t('SELECT * FROM tilbakemeldinger'),
      'samsvar' => $t('SELECT * FROM samsvar'), 'tilgang' => $t('SELECT * FROM tilgang'),
      'brukere' => $t('SELECT id, epost, navn, rolle, funcs, full_meny, must_change, disabled, owner, created_at, created_by, last_login FROM brukere')];
  }
  public static function taKopi(?array $me, string $merke = ''): string {
    $navn = 'LPP-' . (new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('Y-m-d-Hi') . ($merke ? '-' . fs_navn($merke) : '') . '.json';
    $sti = self::kopimappe() . '/' . $navn;
    file_put_contents($sti, J(self::eksport())); chmod($sti, 0600);
    Logg::skriv('backup', null, $navn, null, $me);
    return $navn;
  }
  /* Daglig kopi uten cron: første innlogging hver dag tar en kopi hvis det ikke finnes en fra i dag. Beholder de 30 siste. */
  public static function dagligKopi(): void {
    $dir = self::kopimappe(); $dag = (new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('Y-m-d');
    if (glob("$dir/LPP-$dag-*-daglig.json") || glob("$dir/LPP-$dag-*-natt.json")) return;
    $l = @fopen("$dir/.laas", 'c'); if (!$l || !flock($l, LOCK_EX | LOCK_NB)) return;
    try { if (!glob("$dir/LPP-$dag-*-daglig.json")) self::taKopi(null, 'daglig');
      $alle = glob("$dir/LPP-*-daglig.json") ?: []; sort($alle); foreach (array_slice($alle, 0, max(0, count($alle) - 30)) as $g) unlink($g); }
    finally { flock($l, LOCK_UN); fclose($l); }
  }
  public static function kopier(array $me): array { Tilgang::krevAdmin($me); $l = array_map('basename', glob(self::kopimappe() . '/LPP-*.json') ?: []); rsort($l); return $l; }
}
