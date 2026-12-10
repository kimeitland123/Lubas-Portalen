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
  /* Rapporttyper MLFM får se fra dokumentasjonen. */
  const RAPPORTTYPER = ['Sikkerhetsrapport', 'Ledelsens gjennomgang', 'Årsrapport til MLFM', 'SMS-rapport'];
  private static function mlfmRapportRefs(string $aid): array {
    $d = Register::data('adm', $aid); $refs = [];
    foreach ((array)felt($d, 'docs', []) as $x) if (in_array(felt($x, 'type'), self::RAPPORTTYPER, true) && !felt($x, 'archived')) foreach ((array)felt($x, 'versions', []) as $v) { $r = felt(felt($v, 'file'), 'ref'); if ($r) $refs[] = $r; }
    return $refs;
  }
  public static function hentFil(array $me, string $aid, string $ref): array {
    $ok = Tilgang::kanLese($me, $aid) || ($me['rolle'] === 'mlfm' && in_array($ref, self::mlfmRapportRefs($aid), true));
    if (!$ok) nekt('Du har ikke tilgang til denne filen.');
    $r = Db::rad('SELECT * FROM filer WHERE ref=? AND landingsplass_id=?', [$ref, $aid]); if (!$r) feil('not_found', 'Filen finnes ikke.', 404);
    $sti = self::filmappe($aid) . '/' . fs_navn($ref); if (!is_file($sti)) feil('not_found', 'Filen mangler i fillageret.', 404);
    return ['sti' => $sti, 'navn' => $r['navn'], 'type' => $r['type']];
  }

  /* ---------- Myndighet: MLFM (svar i portalen) og Luftfartstilsynet (registrert med referanse) ---------- */
  private static function sak(array $r): array { $d = (array)JD($r['data']); $d['html'] = $r['html'] ? true : false; return $d; }
  public static function mlfmListe(array $me, ?string $aid): array {
    $rader = Db::rader('SELECT * FROM mlfm_saker ORDER BY sendt_at DESC');
    $out = [];
    foreach ($rader as $r) {
      $lp = $r['landingsplass_id'];
      if ($aid && $lp !== $aid) continue;
      $ok = $me['rolle'] === 'admin' || ($me['rolle'] === 'mlfm' && $r['myndighet'] === 'MLFM') || Tilgang::kanLese($me, $lp);
      if ($ok) $out[] = self::sak($r);
    }
    return $out;
  }
  public static function mlfmHtml(array $me, string $id): string {
    $r = Db::rad('SELECT * FROM mlfm_saker WHERE id=?', [$id]); if (!$r) feil('not_found', 'Oversendelsen finnes ikke.', 404);
    if (!($me['rolle'] === 'admin' || ($me['rolle'] === 'mlfm' && $r['myndighet'] === 'MLFM') || Tilgang::kanLese($me, $r['landingsplass_id']))) nekt();
    return (string)$r['html'];
  }
  public static function mlfmSend(array $me, $x): array {
    $aid = (string)felt($x, 'airportId', '');
    if (!Tilgang::smAt($me, $aid)) nekt('Bare Safety Manager sender saker til myndigheten.');
    $myn = felt($x, 'authority') === 'LT' ? 'LT' : 'MLFM';
    $a = Landingsplasser::hent($aid); $p = Landingsplasser::profil($a);
    if ($myn === 'LT' && !$p['easa']) feil('invalid', 'Landingsplassen er ikke EASA-sertifisert.');
    if ($myn === 'MLFM' && !$p['mil']) feil('invalid', 'Landingsplassen er ikke merket som militær landingsplass.');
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
      $myndighet = $myn === 'MLFM' && in_array($me['rolle'], ['admin', 'mlfm'], true);
      if (!$myndighet) {
        if (!Tilgang::kanSkrive($me, $r['landingsplass_id'])) nekt('Oversendelsen gjelder ikke din landingsplass.');
        $st = felt($patch, 'status');
        if ($myn === 'MLFM' && $st && $st !== 'besvart') nekt('Bare MLFM endrer status.');
        if ($myn === 'LT' && !Tilgang::smAt($me, $r['landingsplass_id'])) nekt('Bare Safety Manager oppdaterer rapporter til Luftfartstilsynet.');
      }
      foreach (['status', 'updatedAt', 'ltRef', 'ltDate', 'ltDue', 'note'] as $k) if (er_obj($patch) && property_exists($patch, $k)) $d->$k = is_scalar($patch->$k) ? (string)$patch->$k : null;
      if (er_obj($entry)) { $e = (object)['at' => naa(), 'by' => $me['navn'], 'what' => mb_substr((string)felt($entry, 'what', ''), 0, 200), 'text' => mb_substr((string)felt($entry, 'text', ''), 0, 5000)]; $d->log = array_merge((array)felt($d, 'log', []), [$e]); }
      Db::q('UPDATE mlfm_saker SET data=? WHERE id=?', [J($d), $id]);
      Logg::skriv($myn === 'LT' ? 'lt.set' : 'mlfm.set', 'mlfm', $id, ['status' => felt($patch, 'status')], $me);
    });
  }
  /* MLFM ser tilsyn og åpne avvik fra MLFM, og nøkkeltall, uten å få landingsplassenes registre. */
  public static function mlfmOversikt(array $me): array {
    if (!in_array($me['rolle'], ['admin', 'mlfm'], true)) nekt();
    $out = [];
    foreach (Landingsplasser::alle() as $id => $a) {
      if (felt($a, 'archived') || !Landingsplasser::profil($a)['mil']) continue; $d = Register::data('sms', (string)$id); if (!$d) continue;
      $revs = array_values(array_filter((array)felt($d, 'revs', []), fn($v) => felt($v, 'type') === 'Tilsyn fra MLFM'));
      $avvik = array_values(array_map(fn($r) => (object)['id' => felt($r, 'id'), 'title' => felt($r, 'title'), 'status' => felt($r, 'status')], array_filter((array)felt($d, 'reports', []), fn($r) => felt($r, 'source') === 'Tilsyn fra militær luftfartsmyndighet' && felt($r, 'status') !== 'Lukket')));
      $revs = array_map(fn($v) => (object)['id' => felt($v, 'id'), 'date' => felt($v, 'date'), 'title' => felt($v, 'title'), 'scope' => felt($v, 'scope'), 'status' => felt($v, 'status'), 'findings' => array_fill(0, count((array)felt($v, 'findings', [])), 1)], $revs);
      $out[] = ['aid' => (string)$id, 'revs' => $revs, 'avvik' => $avvik];
    }
    return $out;
  }
  public static function sammenligning(array $me): array {
    if (!in_array($me['rolle'], ['admin', 'mlfm'], true)) nekt();
    $t = idag(); $f30 = idag(-30); $out = [];
    foreach (Landingsplasser::alle() as $id => $a) {
      if (felt($a, 'archived')) continue; if ($me['rolle'] === 'mlfm' && !Landingsplasser::profil($a)['mil']) continue;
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
  public static function mlfmRapporter(array $me): array {
    if (!in_array($me['rolle'], ['admin', 'mlfm'], true)) nekt();
    $out = [];
    foreach (Landingsplasser::alle() as $id => $a) {
      if (felt($a, 'archived')) continue; if ($me['rolle'] === 'mlfm' && !Landingsplasser::profil($a)['mil']) continue;
      foreach ((array)felt(Register::data('adm', (string)$id), 'docs', []) as $x) {
        if (!in_array(felt($x, 'type'), self::RAPPORTTYPER, true) || felt($x, 'archived')) continue;
        $vs = (array)felt($x, 'versions', []); $v = $vs ? end($vs) : null;
        $out[] = ['aid' => (string)$id, 'airport' => felt($a, 'name'), 'id' => felt($x, 'id'), 'title' => felt($x, 'title'), 'type' => felt($x, 'type') === 'SMS-rapport' ? 'Sikkerhetsrapport' : felt($x, 'type'), 'date' => (string)felt($v, 'date', ''), 'by' => (string)felt($v, 'byName', ''), 'ref' => (string)felt(felt($v, 'file'), 'ref', ''), 'name' => (string)felt(felt($v, 'file'), 'name', '')];
      }
    }
    usort($out, fn($p, $q) => strcmp($q['date'], $p['date']));
    return $out;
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
      'merknad' => 'Laget av Landingsplassportalen, som er utviklet med KI (Claude). Den som tar ut informasjon, vurderer selv om den sammen med annet blir skjermingsverdig.',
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
