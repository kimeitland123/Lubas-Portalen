<?php
/* Tilgang i dokumentasjonen (1.19.0). Samme regler som skjermbildet (Ads i kilde/portal.js), nå håndhevet på serveren.
   - Safety Manager (også som stedfortreder) og Full SMS-meny endrer alle dokumenter.
   - Avdelingsleder (eller stedfortreder) lager og endrer dokumenter i egen avdeling.
   - Landingsplassjef eller Safety Manager godkjenner eller avviser versjoner (flyplasshåndbok, AIP, SOF, sikkerhetspolicy og beredskapsplan: landingsplassjef).
     Flyplasshåndboken på EASA-plass: ansvarlig leder, når plassen har en (1.50.0, ADR.OR.E.005(j)(1)).
     Den som lastet opp en versjon, godkjenner den ikke selv når noen andre kan.
   - Alle andre kan lese og registrere at de selv har lest gjeldende versjon.
   - Versjoner som ikke er godkjent (til godkjenning, avvist, erstattet), og filene i dem, sendes bare til dem som kan endre eller godkjenne dokumentet. */
declare(strict_types=1);

final class Dokumenttilgang {
  const LPS_TYPER = ['Flyplasshåndbok', 'AIP', 'Standing Orders Flying (SOF)', 'Sikkerhetspolicy', 'Beredskapsplan'];
  /* Feltene en godkjenner kan endre uten å kunne endre dokumentet: versjonsstatus, revisjonsdato og «Prosedyren innfører». */
  const GODKJENNER_FELT = ['versions', 'review', 'updatedAt', 'intro', 'reads'];
  public static ?string $nektet = null;

  /** Konteksten for én bruker på én plass. Avdelinger og stedfortredere leses fra SMS-innstillingene (K18). */
  private static function ktx(array $u, string $aid): array {
    $reg = SmsLager::innstillinger($aid); $depts = SmsLager::samling($aid, 'depts'); $uid = (string)$u['id'];
    $harF = function (string $f) use ($u, $aid, $reg, $uid): bool { return in_array($f, Roller::paa($u, $aid), true) || Tilgang::stedfortreder($uid, $f, $reg); };
    $leder = [];
    foreach ($depts as $d) if (er_obj($d) && $uid !== '' && (felt($d, 'leader') === $uid || felt($d, 'deputy') === $uid)) $leder[] = (string)felt($d, 'id');
    return ['u' => $u, 'aid' => $aid, 'uid' => $uid, 'reg' => $reg, 'harF' => $harF, 'leder' => $leder,
      'manager' => Tilgang::hasFull($u) || $harF('smgr'), 'skriv' => Tilgang::kanSkrive($u, $aid), 'stab' => null];
  }
  /** De andre på plassen med en gitt funksjon (eller som er stedfortreder for den), som i S.staff i skjermbildet. */
  private static function innehavere(array &$k, array $funksjoner, bool $utenMeg): array {
    if ($k['stab'] === null) {
      $k['stab'] = [];
      foreach (Brukere::alle() as $b) if (!$b['disabled'] && in_array($b['rolle'], ['mgmt', 'user', 'reader'], true) && in_array($k['aid'], $b['airportIds'] ?? [], true)) $k['stab'][$b['id']] = Roller::paa($b, $k['aid']);
    }
    $ut = [];
    foreach ($k['stab'] as $id => $f) if (array_intersect($f, $funksjoner)) $ut[$id] = true;
    foreach ($funksjoner as $f) { $d = felt(felt($k['reg'], 'deputies'), $f); if (is_string($d) && $d !== '') $ut[$d] = true; }
    if ($utenMeg) unset($ut[$k['uid']]);
    return array_keys($ut);
  }
  private static function godkjennerF(array &$k, $doc): array {
    /* 1.50.0: flyplasshåndboken på EASA-plass signeres av ansvarlig leder (ADR.OR.E.005(j)(1)), når plassen har en. */
    if ((string)felt($doc, 'type', '') === 'Flyplasshåndbok' && self::easa($k) && self::innehavere($k, ['am'], false)) return ['am'];
    if (in_array((string)felt($doc, 'type', ''), self::LPS_TYPER, true)) return self::innehavere($k, ['lpsjef'], false) ? ['lpsjef'] : ['smgr'];
    return ['lpsjef', 'smgr'];
  }
  private static function easa(array &$k): bool {
    if (!array_key_exists('easa', $k)) { $a = Landingsplasser::hent($k['aid']); $k['easa'] = $a ? Landingsplasser::profil($a)['easa'] : false; }
    return $k['easa'];
  }
  /* 1.50.0: en endring i flyplasshåndboken på EASA-plass som krever forhåndsgodkjenning, gjelder ikke før myndigheten har godkjent den (ADR.OR.E.005(e)(1)).
     Unntak: endringer av hensyn til sikkerheten, når godkjenning er søkt (f). */
  private static function myndighetOk($v): bool {
    if ((string)felt($v, 'auth', '') !== 'forhand' || felt($v, 'urgent') === true) return true;
    return preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)felt($v, 'authAppr', '')) === 1;
  }
  public static function kanEndre(array $k, $doc): bool {
    if (!$k['skriv']) return false;
    $dept = (string)felt($doc, 'dept', '');
    return $k['manager'] || ($dept !== '' && in_array($dept, $k['leder'], true));
  }
  public static function kanGodkjenneRaa(array &$k, $doc): bool {
    if (!$k['skriv'] || $k['uid'] === '') return false;
    foreach (self::godkjennerF($k, $doc) as $f) if (($k['harF'])($f)) return true;
    return false;
  }
  private static function andreGodkjennere(array &$k, $doc): bool { return (bool)self::innehavere($k, self::godkjennerF($k, $doc), true); }
  public static function godkjent($v): bool { $s = felt($v, 'status'); return er_obj($v) && ($s === null || $s === '' || $s === 'Godkjent'); }

  /** Til de daglige varslene (1.28.0), med samme regler som skjermbildet:
      - godkjenn: dokumenter der siste versjon venter på brukerens godkjenning. Den som lastet opp versjonen, får ikke varsel når andre kan godkjenne.
      - les: dokumenter med «lest og forstått» der brukeren er blant leserne og ikke har bekreftet gjeldende versjon.
      Gir nøkler på formen dokument:versjon. */
  public static function tilVarsel(array $u, string $aid, $data): array {
    $ut = ['godkjenn' => [], 'les' => []];
    if (!er_obj($data)) return $ut;
    $k = self::ktx($u, $aid); $uid = $k['uid'];
    $depts = SmsLager::samling($aid, 'depts');
    $iAvd = function (string $did) use ($depts, $uid): bool {
      foreach ($depts as $d) if (er_obj($d) && felt($d, 'id') === $did)
        return in_array($uid, (array)felt($d, 'members', []), true) || felt($d, 'leader') === $uid || felt($d, 'deputy') === $uid || Skrivetilgang::innehaver($d, $uid);
      return false;
    };
    foreach ((array)felt($data, 'docs', []) as $d) {
      if (!er_obj($d) || felt($d, 'archived')) continue;
      $vs = array_values(array_filter((array)felt($d, 'versions', []), 'er_obj')); $siste = $vs ? $vs[count($vs) - 1] : null;
      if ($siste && felt($siste, 'status') === 'Til godkjenning' && self::kanGodkjenneRaa($k, $d) && !(felt($siste, 'by') === $uid && self::andreGodkjennere($k, $d)))
        $ut['godkjenn'][] = felt($d, 'id') . ':' . felt($siste, 'id');
      if (!felt($d, 'readReq') || !in_array($u['rolle'], ['mgmt', 'user', 'reader'], true)) continue;
      $gj = array_values(array_filter($vs, [self::class, 'godkjent'])); $cur = $gj ? $gj[count($gj) - 1] : null; if (!$cur) continue;
      $avd = array_filter((array)felt($d, 'readDepts', []), 'is_string');
      if ($avd && !array_filter($avd, $iAvd)) continue;
      if (felt(felt(felt($d, 'reads'), (string)felt($cur, 'id')), $uid)) continue;
      $ut['les'][] = felt($d, 'id') . ':' . felt($cur, 'id');
    }
    return $ut;
  }

  /* ---------- Lesing ---------- */
  /** Det brukeren får se. Ikke-godkjente versjoner tas ut for dem som verken kan endre eller godkjenne dokumentet. */
  public static function filtrer(array $u, string $aid, $data) {
    if (!er_obj($data) || !is_array(felt($data, 'docs'))) return $data;
    $k = self::ktx($u, $aid); $ut = clone $data; $ut->docs = [];
    foreach ($data->docs as $d) { $v = self::visDok($k, $d); if ($v !== null) $ut->docs[] = $v; }
    return $ut;
  }
  private static function visDok(array &$k, $d) {
    if (!er_obj($d)) return $d;
    if (self::kanEndre($k, $d) || self::kanGodkjenneRaa($k, $d)) return $d;
    $v = array_values(array_filter((array)felt($d, 'versions', []), [self::class, 'godkjent']));
    if (!$v) return null;
    $c = kopi($d); $c->versions = $v;
    if (er_obj(felt($c, 'reads'))) { $ok = array_map(fn($x) => (string)felt($x, 'id'), $v); foreach (array_keys(get_object_vars($c->reads)) as $vid) if (!in_array((string)$vid, $ok, true)) unset($c->reads->$vid); }
    return $c;
  }
  /** En fil som bare finnes i versjoner brukeren ikke får se, sendes ikke. Filer som ikke hører til dokumentasjonen, berøres ikke. */
  public static function filSkjult(array $u, string $aid, string $ref): bool {
    $data = Register::data('adm', $aid); if (!er_obj($data)) return false;
    $k = null; $funnet = false;
    foreach ((array)felt($data, 'docs', []) as $d) foreach ((array)felt($d, 'versions', []) as $v) {
      if ((string)felt(felt($v, 'file'), 'ref', '') !== $ref) continue;
      $funnet = true; $k ??= self::ktx($u, $aid);
      if (self::godkjent($v) || self::kanEndre($k, $d) || self::kanGodkjenneRaa($k, $d)) return false;
    }
    return $funnet;
  }

  /* ---------- Skriving ---------- */
  private static function kanon($v) {
    if (er_obj($v)) { $a = get_object_vars($v); ksort($a); return array_map([self::class, 'kanon'], $a) + ['__obj' => 1]; }
    if (is_array($v)) return array_map([self::class, 'kanon'], $v);
    return $v;
  }
  private static function lik($a, $b): bool { return J(self::kanon($a)) === J(self::kanon($b)); }
  private static function uten($d, array $felt) { $c = kopi($d); foreach ($felt as $f) unset($c->$f); return $c; }
  private static function stopp(string $id, string $hva): never {
    self::$nektet = $id;
    nekt("Du kan ikke $hva ($id). Be Safety Manager eller lederen for avdelingen om hjelp.");
  }
  /** «Lest og forstått»: bare egne avkrysninger, og bare på godkjente versjoner. Gir lesingene som skal lagres. */
  private static function lesninger(array $k, $gml, $ny, string $id) {
    $g = er_obj(felt($gml, 'reads')) ? kopi($gml->reads) : new stdClass(); $n = felt($ny, 'reads');
    $godkjente = array_map(fn($x) => (string)felt($x, 'id'), array_filter((array)felt($gml, 'versions', []), [self::class, 'godkjent']));
    $ut = kopi($g);
    $vids = array_unique(array_merge(array_keys(get_object_vars($g)), er_obj($n) ? array_keys(get_object_vars($n)) : []));
    foreach ($vids as $vid) {
      $vg = er_obj(felt($g, (string)$vid)) ? get_object_vars($g->$vid) : []; $vn = er_obj(felt($n, (string)$vid)) ? get_object_vars($n->$vid) : null;
      if ($vn === null) { if ($vg && in_array((string)$vid, $godkjente, true) && er_obj($n)) self::stopp($id, 'fjerne lesinger'); continue; }
      foreach (array_unique(array_merge(array_keys($vg), array_keys($vn))) as $uid) {
        $a = $vg[$uid] ?? null; $b = $vn[$uid] ?? null;
        if ($a === $b) continue;
        if ((string)$uid !== $k['uid'] || $b === null || !in_array((string)$vid, $godkjente, true)) self::stopp($id, 'endre andres «lest og forstått»');
        if (!er_obj(felt($ut, (string)$vid))) $ut->$vid = new stdClass();
        $ut->$vid->$uid = $b;
      }
    }
    return $ut;
  }
  /** Versjonene i en ny eller endret versjonsliste. Gamle versjoner endres ikke, utenom lovlige statusskifter. */
  private static function versjoner(array &$k, $gml, $ny, string $id, bool $endre): void {
    $gv = []; foreach ((array)felt($gml, 'versions', []) as $v) $gv[(string)felt($v, 'id')] = $v;
    $nyListe = (array)felt($ny, 'versions', []); $sett = [];
    foreach ($nyListe as $v) {
      $vid = (string)felt($v, 'id', ''); if ($vid === '' || isset($sett[$vid])) self::stopp($id, 'lagre en versjon uten id');
      $sett[$vid] = true;
      if (!isset($gv[$vid])) {
        if (!$endre) self::stopp($id, 'laste opp versjoner i dokumenter som ikke er dine');
        $s = felt($v, 'status');
        if ($s === 'Til godkjenning') continue;
        if ($s === 'Godkjent' && !self::myndighetOk($v)) self::stopp($id, 'ta i bruk en endring i flyplasshåndboken før myndigheten har godkjent den');
        if ($s === 'Godkjent' && felt(felt($v, 'approved'), 'self') === true && felt(felt($v, 'approved'), 'by') === $k['uid'] && self::kanGodkjenneRaa($k, $ny) && !self::andreGodkjennere($k, $ny)) continue;
        self::stopp($id, 'laste opp en versjon som allerede er godkjent');
      }
      $o = $gv[$vid]; if (self::lik($o, $v)) continue;
      $fra = felt($o, 'status'); $til = felt($v, 'status');
      if ($fra === 'Til godkjenning' && $til === 'Erstattet' && $endre && self::lik(self::uten($o, ['status']), self::uten($v, ['status']))) continue;
      if ($fra === 'Til godkjenning' && in_array($til, ['Godkjent', 'Avvist'], true)) {
        if (!self::kanGodkjenneRaa($k, $gml)) self::stopp($id, 'godkjenne eller avvise versjoner');
        if (felt($o, 'by') === $k['uid'] && self::andreGodkjennere($k, $gml)) self::stopp($id, 'godkjenne din egen versjon når andre kan godkjenne den');
        $stempel = $til === 'Godkjent' ? 'approved' : 'rejected';
        if (felt(felt($v, $stempel), 'by') !== $k['uid']) self::stopp($id, 'godkjenne i en annens navn');
        if ($til === 'Godkjent' && !self::myndighetOk($v)) self::stopp($id, 'ta i bruk en endring i flyplasshåndboken før myndigheten har godkjent den');
        if (self::lik(self::uten($o, ['status', 'approved', 'rejected', 'review', 'authAppr']), self::uten($v, ['status', 'approved', 'rejected', 'review', 'authAppr']))) continue;
      }
      self::stopp($id, 'endre en versjon som er lastet opp');
    }
    foreach ($gv as $vid => $_) if (!isset($sett[$vid])) self::stopp($id, 'slette versjoner');
  }
  /** Kalles i transaksjonen etter fletting. Gir dataene som skal lagres. Brytes en regel, lagres ingenting. */
  public static function sjekk(array $u, string $aid, $gammel, $ny) {
    $k = self::ktx($u, $aid);
    $g = []; foreach ((array)felt($gammel, 'docs', []) as $d) if (er_obj($d)) $g[(string)felt($d, 'id')] = $d;
    $nyListe = []; $sett = [];
    foreach ((array)felt($ny, 'docs', []) as $d) {
      if (!er_obj($d)) self::stopp('?', 'lagre et dokument uten innhold');
      $id = (string)felt($d, 'id', ''); if ($id === '' || isset($sett[$id])) self::stopp($id ?: '?', 'lagre et dokument uten id');
      $sett[$id] = true;
      if (!isset($g[$id])) {
        if (!self::kanEndre($k, $d)) self::stopp($id, 'lage dokumenter utenfor din avdeling');
        $tom = kopi($d); $tom->versions = []; $tom->reads = new stdClass();
        self::versjoner($k, $tom, $d, $id, true);
        if (er_obj(felt($d, 'reads')) && get_object_vars($d->reads)) self::stopp($id, 'lage et dokument med lesinger');
        $nyListe[] = $d; continue;
      }
      $o = $g[$id];
      if (self::lik($o, $d)) { $nyListe[] = $o; continue; }
      $endre = self::kanEndre($k, $o);
      if ($endre) {
        if (!self::kanEndre($k, $d)) self::stopp($id, 'flytte dokumentet til en avdeling du ikke leder');
        self::versjoner($k, $o, $d, $id, true);
        $d->reads = self::lesninger($k, $o, $d, $id);
        $nyListe[] = $d; continue;
      }
      /* Den som ikke kan endre dokumentet, fikk det uten ikke-godkjente versjoner. */
      $sett2 = self::kanGodkjenneRaa($k, $o);
      if ($sett2) {
        if (!self::lik(self::uten($o, self::GODKJENNER_FELT), self::uten($d, self::GODKJENNER_FELT))) self::stopp($id, 'endre dokumenter som ikke er dine');
        self::versjoner($k, $o, $d, $id, false);
        $d->reads = self::lesninger($k, $o, $d, $id);
        $nyListe[] = $d; continue;
      }
      $vist = self::visDok($k, $o);
      if ($vist === null || !self::lik(self::uten($vist, ['reads']), self::uten($d, ['reads']))) self::stopp($id, 'endre dokumenter som ikke er dine');
      $c = kopi($o); $c->reads = self::lesninger($k, $o, $d, $id);
      $nyListe[] = $c;
    }
    foreach ($g as $id => $o) if (!isset($sett[$id])) {
      /* Et dokument brukeren ikke får se, sendes ikke og kan derfor mangle i det som kommer tilbake. Det beholdes. */
      if (self::visDok($k, $o) === null) { $nyListe[] = $o; continue; }
      if (!self::kanEndre($k, $o)) self::stopp($id, 'slette dokumenter som ikke er dine');
    }
    $ut = kopi($ny); $ut->docs = $nyListe;
    foreach (get_object_vars($gammel ?? new stdClass()) as $nokkel => $verdi) if ($nokkel !== 'docs' && !self::lik($verdi, felt($ny, $nokkel)) && !$k['manager']) self::stopp($nokkel, 'endre innstillingene for dokumentasjonen');
    foreach (get_object_vars($ny ?? new stdClass()) as $nokkel => $verdi) if ($nokkel !== 'docs' && !property_exists($gammel ?? new stdClass(), $nokkel) && !$k['manager']) self::stopp($nokkel, 'endre innstillingene for dokumentasjonen');
    return $ut;
  }
}
