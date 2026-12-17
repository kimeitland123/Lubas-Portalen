<?php
/* Landingsplasser, sentrale innstillinger og registrene per landingsplass (SMS, dokumentasjon, samsvar). */
declare(strict_types=1);

final class Landingsplasser {
  public static function alle(): array { $out = []; foreach (Db::rader('SELECT id, doc FROM landingsplasser ORDER BY id') as $r) $out[$r['id']] = JD($r['doc']); return $out; }
  public static function hent(string $id) { $r = Db::verdi('SELECT doc FROM landingsplasser WHERE id=?', [$id]); return $r === null ? null : JD($r); }
  public static function finnes(string $id): bool { return Db::verdi('SELECT 1 FROM landingsplasser WHERE id=?', [$id]) !== null; }
  /* Det brukeren får se av landingsplassregisteret: Driftsadministrator ser alle (navn, ICAO, profil), andre bare sine egne. */
  public static function synlige(array $u): array {
    $alle = self::alle(); if ($u['rolle'] === 'admin') return $alle;
    /* Top-administrator (1.115.0) ser kundens egne plasser, så brukere kan gis tilgang til dem. */
    if ($u['rolle'] === 'topadm') return array_filter($alle, fn($a) => ($u['kunde'] ?? '') !== '' && self::kunde($a) === $u['kunde']);
    if (!in_array($u['rolle'], ['mgmt', 'user', 'reader'], true)) return [];
    return array_filter($alle, fn($id) => Tilgang::har($u, (string)$id), ARRAY_FILTER_USE_KEY);
  }
  /* Kunden plassen hører til (K8). Plasser fra før kundene ble innført, hører til standardkunden. */
  public static function kunde($a): string { $k = (string)felt($a, 'kunde', ''); return $k !== '' ? $k : Kunder::standard(); }
  /* Gjennomgang 13.12.2026: plassen hører til samme kunde som en av plassene brukeren har tilgang til. Brukes når en plass skal velges blant andre enn brukerens egne
     (sikkerhetsmeldinger til andre landingsplasser), så navn og meldinger ikke går på tvers av kunder. */
  public static function kunderFor(array $u, ?array $alle = null): array {
    $o = []; foreach ((array)($u['airportIds'] ?? []) as $egen) { $e = $alle !== null ? ($alle[$egen] ?? null) : self::hent((string)$egen); if ($e) $o[self::kunde($e)] = true; }
    return $o;
  }
  public static function sammeKunde(array $u, string $aid): bool { $a = self::hent($aid); return $a !== null && isset(self::kunderFor($u)[self::kunde($a)]); }
  /* Regelverksprofil: «Militær landingsplass», «EASA-sertifisert» eller begge. Minst én. Erstatter feltet type i v.19. */
  /* Fra 1.3.0: regelverk er en liste (mil, easa, bsl). mil og easa skrives fortsatt, så eldre versjoner leser det samme.
     En plass med bare BSL får mil = false og easa = false, og ingen type. Da viser eldre versjoner den uten innhold, aldri som militær. */
  public const REGELVERK = ['mil', 'easa', 'bsl'];
  public static function regelverk($a): array {
    $r = felt($a, 'regelverk');
    if (is_array($r)) { $r = array_values(array_filter(self::REGELVERK, fn($x) => in_array($x, $r, true))); if ($r) return $r; }
    $mil = (bool)felt($a, 'mil', false); $easa = (bool)felt($a, 'easa', false);
    if (!$mil && !$easa && property_exists($a, 'type')) { $t = (string)felt($a, 'type', ''); if ($t === 'Nasjonal') return ['bsl']; $mil = $t !== 'Sivil'; $easa = $t === 'Sivil' || $t === 'Kombinert'; }
    return array_keys(array_filter(['mil' => $mil, 'easa' => $easa]));
  }
  public static function profil($a): array {
    $r = self::regelverk($a);
    return ['mil' => in_array('mil', $r, true), 'easa' => in_array('easa', $r, true), 'bsl' => in_array('bsl', $r, true)];
  }
  public static function rens($o, ?object $gammel): object {
    if (!er_obj($o)) feil('invalid', 'Ugyldig landingsplass.');
    $id = (string)felt($o, 'id', ''); if (!preg_match('/^[A-Za-z0-9_.:-]{1,60}$/', $id)) feil('invalid', 'Ugyldig id for landingsplassen.');
    $navn = trim((string)felt($o, 'name', '')); if ($navn === '' || mb_strlen($navn) > 120) feil('invalid', 'Landingsplassen må ha et navn (høyst 120 tegn).');
    $o->name = $navn; $o->icao = strtoupper(substr(preg_replace('/[^A-Za-z]/', '', (string)felt($o, 'icao', '')), 0, 4));
    $p = self::profil($o); $o->mil = $p['mil']; $o->easa = $p['easa']; unset($o->type);
    if (!$p['mil'] && !$p['easa'] && !$p['bsl']) feil('invalid', 'Kryss av for minst ett regelverk.');
    if ($p['bsl'] && $p['easa']) feil('invalid', 'En plass kan ikke være både EASA-sertifisert og ha nasjonal godkjenning (BSL). BSL E 1-2, E 3-2 og A 1-9 gjelder ikke EASA-sertifiserte plasser.');
    if ($p['bsl'] && !Sentralt::bslPaa() && !($gammel && self::profil($gammel)['bsl'])) feil('invalid', 'Nasjonal godkjenning (BSL) er ikke slått på. Driftsadministrator slår det på under Sikkerhetskopi og lagring.');
    $o->regelverk = array_keys(array_filter($p));
    self::hvilende($o, $gammel, $p);
    self::rensProfil($o, $p);
    if ($p['bsl']) self::rensBsl($o); else foreach (self::BSL_FELT as $k) if ($k !== 'plasstype') unset($o->$k);
    /* Plasstype gjelder alle regelverk (K16): flyplass eller helikopterplass. EASA-sertifisert plass er alltid flyplass. */
    if (!$p['bsl']) $o->plasstype = $p['easa'] ? 'fly' : (in_array(felt($o, 'plasstype'), ['fly', 'heli'], true) ? $o->plasstype : 'fly');
    /* Kunden plassen hører til (K8). */
    $k = (string)felt($o, 'kunde', felt($gammel, 'kunde', '')); if ($k === '') $k = Kunder::standard();
    if (!Kunder::finnes($k)) feil('invalid', 'Velg en kunde som finnes.');
    $o->kunde = $k;
    if ($o->easa) {
      $o->certNo = mb_substr(trim((string)felt($o, 'certNo', '')), 0, 60);
      /* 1.94.0: sertifikatet (ADR.OR.B.005, B.030 og B.035). Datoer sjekkes her, ikke bare i nettleseren. */
      $dt = fn($k) => is_string(felt($o, $k)) && preg_match('/^\d{4}-\d{2}-\d{2}$/', felt($o, $k)) ? felt($o, $k) : '';
      $o->certIssued = $dt('certIssued'); $o->certTerms = mb_substr(trim((string)felt($o, 'certTerms', '')), 0, 1000);
      $o->certStatus = in_array(felt($o, 'certStatus'), ['gyldig', 'overgitt', 'tilbakekalt'], true) ? $o->certStatus : 'gyldig';
      $o->certEnd = $o->certStatus === 'gyldig' ? '' : $dt('certEnd'); $o->certReturned = $o->certStatus === 'gyldig' ? '' : $dt('certReturned');
      if ($o->certStatus !== 'gyldig' && $o->certEnd === '') feil('invalid', 'Skriv datoen sertifikatet ble overgitt eller tilbakekalt.');
      foreach (['certIssued', 'certEnd', 'certReturned'] as $k) if ($o->$k !== '' && $o->$k > idag()) feil('invalid', 'Datoene for sertifikatet kan ikke være frem i tid.');
      if ($o->certReturned !== '' && $o->certReturned < $o->certEnd) feil('invalid', 'Sertifikatet kan ikke være returnert før det ble overgitt eller tilbakekalt.');
      $o->lessComplex = (bool)felt($o, 'lessComplex', false); $o->lessComplexRef = mb_substr(trim((string)felt($o, 'lessComplexRef', '')), 0, 300);
      if ($o->lessComplex && $o->lessComplexRef === '') feil('invalid', 'Før opp hvor avklaringen med Luftfartstilsynet om mindre kompleks organisasjon er dokumentert.');
      /* EASA krysset av på en eksisterende landingsplass: EASA-innholdet kommer som forslag (Safety Manager velger). */
      if (!felt($o, 'easaFrom')) $o->easaFrom = idag();
      if (!property_exists($o, 'easaAuto')) $o->easaAuto = !$gammel || (bool)felt($gammel, 'easa', false);
    }
    return $o;
  }
  /* 1.99.1 (pilottest 14.12.2026): felt som bare gjelder ett regelverk, ble fjernet når regelverket ble tatt bort, og var borte om det ble krysset av igjen.
     Nå tas de vare på under «hvilende» og kommer tilbake når regelverket krysses av igjen, hvis lagringen ikke sender egne verdier. Ingen data slettes.
     Bare serveren skriver «hvilende». Verdier fra nettleseren brukes ikke. */
  public const HVILENDE = ['bsl' => self::BSL_FELT, 'easa' => self::EASA_PROFIL, 'mil' => ['sivilFlyplass']];
  private static function hvilende(object $o, ?object $gammel, array $p): void {
    unset($o->hvilende);
    $hv = $gammel && er_obj(felt($gammel, 'hvilende')) ? (array)$gammel->hvilende : [];
    $pg = $gammel ? self::profil($gammel) : ['mil' => false, 'easa' => false, 'bsl' => false];
    $har = fn($x, string $k) => $x && property_exists($x, $k) && $x->$k !== null && $x->$k !== '';
    foreach (self::HVILENDE as $r => $felt) {
      if ($pg[$r] && !$p[$r]) { foreach ($felt as $k) if ($har($gammel, $k)) $hv[$k] = $gammel->$k; }
      elseif ($p[$r]) foreach ($felt as $k) if (array_key_exists($k, $hv)) { if (!$har($o, $k)) $o->$k = $hv[$k]; unset($hv[$k]); }
    }
    /* Brannkategorien lagres ikke på BSL-plasser (regnes ut fra flytypene). Plasstypen blir «fly» på EASA-plasser. */
    if ($p['bsl'] && !$pg['bsl'] && $har($gammel, 'rffKategori')) $hv['rffKategori'] = $gammel->rffKategori;
    elseif (!$p['bsl'] && array_key_exists('rffKategori', $hv)) { if (!$har($o, 'rffKategori')) $o->rffKategori = $hv['rffKategori']; unset($hv['rffKategori']); }
    if ($p['easa'] && !$pg['easa'] && $gammel && felt($gammel, 'plasstype') === 'heli') $hv['plasstype'] = 'heli';
    elseif (!$p['easa'] && array_key_exists('plasstype', $hv)) { if (!$har($o, 'plasstype')) $o->plasstype = $hv['plasstype']; unset($hv['plasstype']); }
    if ($hv) $o->hvilende = (object)$hv;
  }
  /* Felles plassprofil med ICAO-begreper (fra 1.4.0), for alle plasser. Tomme felt fjernes ikke fra plasser som har dem; de settes til tomt. */
  public const EASA_PROFIL = ['lavsikt', 'vinterbane', 'ams', 'heliPaaFlyplass'];
  public const INNFLYGING = ['ikke-instrument', 'ikke-presisjon', 'cat1', 'cat2', 'cat3'];
  private static function rensProfil(object $o, array $p): void {
    $valg = fn($k, array $lov, string $std) => in_array(felt($o, $k), $lov, true) ? felt($o, $k) : $std;
    $b = $p['bsl'];
    $o->plasstype = $valg('plasstype', ['heli', 'fly'], $b ? 'heli' : '');
    $o->ifr = $valg('ifr', ['VFR', 'IFR'], $b ? 'VFR' : '');
    $o->fatoTlof = $valg('fatoTlof', ['samlet', 'skilt'], $b ? 'samlet' : '');
    $o->kodebokstav = $valg('kodebokstav', ['A', 'B', 'C', 'D', 'E', 'F'], '');
    $o->drift = $valg('drift', ['dag', 'dagnatt'], '');
    $o->rffKategori = $valg('rffKategori', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'H1', 'H2', 'H3'], ''); if ($b) unset($o->rffKategori); /* BSL: regnes ut fra flytypene */
    $d = felt($o, 'dVerdi'); $o->dVerdi = is_numeric($d) && $d > 0 && $d < 200 ? round((float)$d, 1) : null;
    $k = felt($o, 'codeNumber'); $o->codeNumber = $o->plasstype !== 'heli' && in_array((int)$k, [1, 2, 3, 4], true) ? (int)$k : null;
    $baner = felt($o, 'baner', []); if (!is_array($baner)) $baner = [];
    if (count($baner) > 12) feil('invalid', 'Høyst 12 baner.');
    $o->baner = array_values(array_filter(array_map(fn($x) => er_obj($x) && trim((string)felt($x, 'navn', '')) !== '' ? (object)['navn' => mb_substr(trim((string)felt($x, 'navn', '')), 0, 20), 'innflyging' => in_array(felt($x, 'innflyging'), self::INNFLYGING, true) ? felt($x, 'innflyging') : 'ikke-instrument'] : null, $baner)));
    if ($p['easa']) {
      foreach (self::EASA_PROFIL as $f) if (property_exists($o, $f)) $o->$f = (bool)felt($o, $f, false);
      foreach ($o->baner as $x) if (in_array($x->innflyging, ['cat2', 'cat3'], true)) $o->lavsikt = true;
    } else foreach (self::EASA_PROFIL as $f) unset($o->$f);
    if ($p['mil']) { if (property_exists($o, 'sivilFlyplass')) $o->sivilFlyplass = (bool)felt($o, 'sivilFlyplass', false); } else unset($o->sivilFlyplass);
  }
  /* Feltene for nasjonal godkjenning. Kategori og størrelse lagres ikke: de regnes ut fra flytypene. */
  public const BSL_FELT = ['godkjenning', 'lysanlegg', 'allmenn', 'ats', 'rute', 'bygning', 'flytyper', 'konsesjonTil', 'godkjenningTil'];
  private static function rensBsl(object $o): void {
    $valg = fn($k, array $lov, string $std) => in_array(felt($o, $k), $lov, true) ? felt($o, $k) : $std;
    $dato = fn($k) => is_string(felt($o, $k)) && preg_match('/^\d{4}-\d{2}-\d{2}$/', felt($o, $k)) ? felt($o, $k) : null;
    $o->godkjenning = $valg('godkjenning', ['konsesjon', 'tog'], 'konsesjon');
    $o->konsesjonTil = $dato('konsesjonTil'); $o->godkjenningTil = $o->godkjenning === 'tog' ? $dato('godkjenningTil') : null;
    $o->lysanlegg = (bool)felt($o, 'lysanlegg', false); $o->allmenn = (bool)felt($o, 'allmenn', false);
    $o->ats = (bool)felt($o, 'ats', false); $o->rute = (bool)felt($o, 'rute', false); $o->bygning = $o->plasstype === 'heli' && (bool)felt($o, 'bygning', false);
    $typer = felt($o, 'flytyper', []); if (!is_array($typer)) $typer = [];
    if (count($typer) > 50) feil('invalid', 'Høyst 50 fly- og helikoptertyper.');
    $tall = fn($t, $k, $max) => is_numeric(felt($t, $k)) && felt($t, $k) >= 0 && felt($t, $k) <= $max ? round((float)felt($t, $k), 1) : 0;
    $o->flytyper = array_values(array_map(fn($t) => er_obj($t) ? (object)['slag' => felt($t, 'slag') === 'heli' ? 'heli' : 'fly', 'navn' => mb_substr(trim((string)felt($t, 'navn', '')), 0, 60),
      'lengde' => $tall($t, 'lengde', 120), 'skrog' => $tall($t, 'skrog', 15), 'seter' => (int)$tall($t, 'seter', 1000), 'masse' => (int)$tall($t, 'masse', 700000)] : null, $typer));
    $o->flytyper = array_values(array_filter($o->flytyper));
  }
}

final class Sentralt {
  /* Driftsdata som bare serveren og Driftsadministrator bruker. Sendes ikke med «start» til alle brukere (gjennomgang 13.12.2026): mottakeren av kopien utenfor webhotellet,
     status for kopiene, nøkkelen for kopien, varselkjøringen og merket for testdata. Logoen hentes for seg. */
  const INTERNE = ['logo' => 1, 'kopinokkel' => 1, 'kopioppsett' => 1, 'kopistatus' => 1, 'varselkjoring' => 1, 'testdata' => 1];
  public static function alle(): array { $out = []; foreach (Db::rader('SELECT id, doc FROM sentralt') as $r) $out[$r['id']] = JD($r['doc']); return $out; }
  public static function hent(string $id) { $r = Db::verdi('SELECT doc FROM sentralt WHERE id=?', [$id]); return $r === null ? null : JD($r); }
  /* Bryter for nasjonal godkjenning (BSL). Av til Driftsadministrator slår den på. */
  public static function bslPaa(): bool { $d = self::hent('bsl'); return $d !== null && (bool)felt($d, 'paa', false); }
}

/* Registrene per landingsplass. Dokumentasjon og samsvar er hele registeret som JSON, med versjonsnummer.
   SMS ligger fra 1.16.0 (K18) i egne tabeller (SmsLager). Registeret som JSON i sms_register blir liggende urørt som kopi fra før 1.16.0. */
final class Register {
  const TABELL = ['sms' => 'sms_register', 'adm' => 'dokumenter', 'samsvar' => 'samsvar'];
  public static function tabell(string $mod): string { $t = self::TABELL[$mod] ?? null; if (!$t) feil('invalid', 'Ukjent modul.'); return $t; }
  public static function data(string $mod, string $aid, bool $las = false) {
    if (self::tabell($mod) === 'sms_register') return SmsLager::les($aid, $las);
    $r = Db::rad('SELECT data FROM ' . self::tabell($mod) . ' WHERE landingsplass_id=?' . ($las ? ' FOR UPDATE' : ''), [$aid]);
    return $r ? JD($r['data']) : null;
  }
  public static function versjon(string $mod, string $aid): int {
    if (self::tabell($mod) === 'sms_register') return SmsLager::versjon($aid);
    return (int)(Db::verdi('SELECT versjon FROM ' . self::tabell($mod) . ' WHERE landingsplass_id=?', [$aid]) ?? 0);
  }
  public static function lagre(string $mod, string $aid, $data): int {
    if (self::tabell($mod) === 'sms_register') return SmsLager::skriv($aid, $data);
    $t = self::tabell($mod); $v = self::versjon($mod, $aid) + 1;
    Db::q("INSERT INTO $t (landingsplass_id, data, versjon, updated_at) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE data=VALUES(data), versjon=VALUES(versjon), updated_at=VALUES(updated_at)", [$aid, J($data), $v, naa()]);
    return $v;
  }
}

/* K18 (1.16.0): SMS i egne tabeller. Dobbel lagring er avsluttet.
   - sms_plass: én rad per plass med versjon og innstillingene (alt som ikke er en liste med poster).
   - sms_poster: én rad per post (sak, risiko, kontroll, oppgave, møte, avdeling osv.), med rekkefølge, status og dato som egne kolonner.
   En liste lagres som rader når hver post har en unik id. Ellers ligger den i innstillingene, så ingenting går tapt.
   Innstillingene husker rekkefølgen på nøklene (__nokler) og hvilke lister som ligger som rader (__rader), så registeret settes sammen helt likt.
   Ved lagring skrives bare postene som er endret. */
final class SmsLager {
  /* Kolonnene status og dato for de vanligste listene (brukes til tall og søk uten å lese hele SMS-et). */
  const STATUS = ['reports' => ['status', 'date'], 'deletedReports' => ['status', 'date'], 'checks' => ['active', null], 'works' => ['status', 'from'], 'changes' => ['step', 'date'],
    'journal' => ['kind', 'at'], 'risks' => ['status', 'date'], 'tasks' => ['done', 'due'], 'meetings' => [null, 'date'], 'revs' => ['status', 'date'], 'lessons' => [null, 'date']];
  private static array $innst = [];
  /* Radene slik de ble lest med lås i denne transaksjonen: [transaksjon, rader]. Da slipper lagringen å lese alle radene en gang til. */
  private static array $lest = [];

  private static function tabell(): bool { static $f = null; if ($f === null) { try { Db::verdi('SELECT 1 FROM sms_plass LIMIT 1'); $f = true; } catch (Throwable $e) { $f = false; } } return $f; }
  public static function klar(): bool { return self::tabell(); }

  /* Kan listen lagres som rader? Hver post må være et objekt med unik id (høyst 100 tegn), og navnet på listen høyst 20 tegn. */
  private static function somRader(string $k, $liste): bool {
    if (!is_array($liste) || strlen($k) > 20 || str_starts_with($k, '__')) return false;
    $sett = [];
    foreach ($liste as $x) { $id = felt($x, 'id'); if (!er_obj($x) || !is_string($id) || $id === '' || strlen($id) > 100 || isset($sett[$id])) return false; $sett[$id] = true; }
    return true;
  }
  /* Deler registeret i innstillinger og rader: [innstillinger, [liste => [id => [pos, json, status, dato]]]]. */
  public static function del(object $reg): array {
    $inn = new stdClass(); $rader = []; $nokler = [];
    foreach (get_object_vars($reg) as $k => $v) {
      $k = (string)$k; $nokler[] = $k;
      if (!self::somRader($k, $v)) { $inn->$k = $v; continue; }
      [$stK, $datoK] = self::STATUS[$k] ?? [null, null]; $rader[$k] = [];
      foreach (array_values($v) as $i => $x) {
        $st = $stK ? felt($x, $stK) : null; $st = is_bool($st) ? ($st ? 'på' : 'av') : (is_scalar($st) ? mb_substr((string)$st, 0, 60) : null);
        $dt = $datoK ? felt($x, $datoK) : null; $dt = is_scalar($dt) ? substr((string)$dt, 0, 30) : null;
        $rader[$k][(string)$x->id] = [$i, J($x), $st, $dt];
      }
    }
    $inn->__nokler = $nokler; $inn->__rader = array_keys($rader);
    return [$inn, $rader];
  }
  /* Setter registeret sammen igjen, med nøklene i samme rekkefølge som da det ble lagret. */
  public static function settSammen(object $inn, array $rader): object {
    $ut = new stdClass(); $liste = array_flip((array)felt($inn, '__rader', []));
    foreach ((array)felt($inn, '__nokler', []) as $k) {
      if (isset($liste[$k])) { $r = $rader[$k] ?? []; usort($r, fn($a, $b) => $a[0] <=> $b[0]); $ut->$k = array_map(fn($x) => JD($x[1]), $r); }
      elseif (property_exists($inn, $k)) $ut->$k = $inn->$k;
    }
    return $ut;
  }
  private static function innRad(string $aid, bool $las): ?array { return Db::rad('SELECT innstillinger, versjon FROM sms_plass WHERE landingsplass_id=?' . ($las ? ' FOR UPDATE' : ''), [$aid]); }
  private static function rader(string $aid): array {
    $o = []; foreach (Db::rader('SELECT samling, post_id, pos, data, status, dato FROM sms_poster WHERE landingsplass_id=?', [$aid]) as $r) $o[$r['samling']][$r['post_id']] = [(int)$r['pos'], $r['data'], $r['status'], $r['dato']];
    return $o;
  }
  /* Hele SMS-et for en plass, slik nettleseren og reglene på serveren kjenner det. null når SMS ikke er tatt i bruk. */
  public static function les(string $aid, bool $las = false): ?object {
    $r = self::innRad($aid, $las); if (!$r) return null;
    $inn = JD($r['innstillinger']); if (!er_obj($inn)) return null;
    self::$innst[$aid] = $inn;
    $rader = self::rader($aid);
    if ($las && Db::pdo()->inTransaction()) self::$lest[$aid] = [Db::$txNr, $rader]; else unset(self::$lest[$aid]);
    return self::settSammen($inn, $rader);
  }
  /* Radene i tabellen nå. Inne i transaksjonen der de ble lest med lås, er de lest fra før. */
  private static function raderNaa(string $aid): array {
    $l = self::$lest[$aid] ?? null; unset(self::$lest[$aid]);
    return ($l !== null && $l[0] === Db::$txNr && Db::pdo()->inTransaction()) ? $l[1] : self::rader($aid);
  }
  public static function versjon(string $aid): int { return (int)(Db::verdi('SELECT versjon FROM sms_plass WHERE landingsplass_id=?', [$aid]) ?? 0); }
  /* Bare innstillingene (stedfortredere, matrise, roller i innstillingene osv.), uten postene. Brukes av tilgangssjekkene. */
  public static function innstillinger(string $aid): ?object {
    if (array_key_exists($aid, self::$innst)) return self::$innst[$aid];
    $v = Db::verdi('SELECT innstillinger FROM sms_plass WHERE landingsplass_id=?', [$aid]);
    $inn = $v === null ? null : JD((string)$v); return self::$innst[$aid] = er_obj($inn) ? $inn : null;
  }
  /* Én liste (for eksempel avdelingene), uten resten av SMS-et. */
  public static function samling(string $aid, string $k): array {
    $inn = self::innstillinger($aid); if (!$inn) return [];
    if (!in_array($k, (array)felt($inn, '__rader', []), true)) { $v = felt($inn, $k, []); return is_array($v) ? $v : []; }
    return array_map(fn($r) => JD($r['data']), Db::rader('SELECT data FROM sms_poster WHERE landingsplass_id=? AND samling=? ORDER BY pos', [$aid, $k]));
  }
  /* Lagrer registeret: innstillingene og bare de postene som er nye eller endret. Poster som er tatt ut av en liste, tas ut av tabellen. Kalles i en transaksjon. */
  public static function skriv(string $aid, $data): int {
    if (!er_obj($data)) $data = new stdClass();
    [$inn, $nye] = self::del($data);
    $for = self::raderNaa($aid);
    foreach ($nye as $k => $poster) foreach ($poster as $id => [$pos, $j, $st, $dt]) {
      $f = $for[$k][$id] ?? null;
      if ($f && $f[0] === $pos && $f[1] === $j && $f[2] === $st && $f[3] === $dt) continue;
      Db::q('REPLACE INTO sms_poster (landingsplass_id, samling, post_id, pos, status, dato, data, endret_at) VALUES (?,?,?,?,?,?,?,?)', [$aid, $k, (string)$id, $pos, $st, $dt, $j, naa()]);
    }
    foreach ($for as $k => $poster) foreach (array_keys($poster) as $id) if (!isset($nye[$k][$id])) Db::q('DELETE FROM sms_poster WHERE landingsplass_id=? AND samling=? AND post_id=?', [$aid, (string)$k, (string)$id]);
    $v = self::versjon($aid) + 1; $ij = J($inn);
    Db::q('INSERT INTO sms_plass (landingsplass_id, innstillinger, versjon, updated_at) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE innstillinger=VALUES(innstillinger), versjon=VALUES(versjon), updated_at=VALUES(updated_at)', [$aid, $ij, $v, naa()]);
    self::$innst[$aid] = $inn;
    return $v;
  }
  /* Flytter én plass fra registeret i sms_register til tabellene, og kontrollerer at den settes sammen helt likt. Registeret blir liggende urørt.
     Kaster en feil hvis resultatet ikke er likt, så transaksjonen rulles tilbake. */
  public static function flytt(string $aid, string $json, int $versjon): void {
    $reg = JD($json); if (!er_obj($reg)) $reg = new stdClass();
    [$inn, $nye] = self::del($reg);
    unset(self::$lest[$aid]);
    Db::q('DELETE FROM sms_poster WHERE landingsplass_id=?', [$aid]); /* bare speilet fra før 1.16.0; kilden er registeret, som beholdes */
    foreach ($nye as $k => $poster) foreach ($poster as $id => [$pos, $j, $st, $dt])
      Db::q('INSERT INTO sms_poster (landingsplass_id, samling, post_id, pos, status, dato, data, endret_at) VALUES (?,?,?,?,?,?,?,?)', [$aid, $k, (string)$id, $pos, $st, $dt, $j, naa()]);
    Db::q('REPLACE INTO sms_plass (landingsplass_id, innstillinger, versjon, updated_at) VALUES (?,?,?,?)', [$aid, J($inn), $versjon, naa()]);
    unset(self::$innst[$aid]);
    $kontroll = self::les($aid);
    if (J($kontroll ?? new stdClass()) !== J($reg)) throw new RuntimeException("SMS for $aid ble ikke likt etter flyttingen til egne tabeller.");
  }
  /* Flytter plasser som har registeret i sms_register, men ikke er flyttet ennå. Brukes av migrasjon 11 og av kontrollen hos Driftsadministrator. Gir [flyttet, i alt]. */
  public static function flyttManglende(): array {
    $n = 0; $alle = 0;
    foreach (Db::rader('SELECT r.landingsplass_id, r.data, r.versjon, p.landingsplass_id AS ferdig FROM sms_register r LEFT JOIN sms_plass p ON p.landingsplass_id = r.landingsplass_id') as $r) {
      $alle++; if ($r['ferdig'] !== null) continue;
      Db::tx(fn() => self::flytt((string)$r['landingsplass_id'], (string)$r['data'], (int)$r['versjon'])); $n++;
    }
    return [$n, $alle];
  }
}

/* Tall fra radene i sms_poster. */
final class Poster {
  public static function antall(string $aid, string $samling, ?string $status = null): int {
    return (int)Db::verdi('SELECT COUNT(*) FROM sms_poster WHERE landingsplass_id=? AND samling=?' . ($status === null ? '' : ' AND status=?'), $status === null ? [$aid, $samling] : [$aid, $samling, $status]);
  }
}

/* Kunder (K8): en kunde har avtale og databehandleravtale med Eitland Gruppen, og en eller flere landingsplasser.
   Bare Driftsadministrator oppretter og endrer kunder. Andre ser navnet på kunden til sine egne plasser. */
final class Kunder {
  public const FELT = ['orgnr' => 20, 'avtale' => 300, 'dba' => 300, 'kontakt' => 190, 'kontaktEpost' => 190, 'notat' => 1000, 'skjerming' => 300];
  private static function tabell(): bool { static $f = null; if ($f === null) { try { Db::verdi('SELECT 1 FROM kunder LIMIT 1'); $f = true; } catch (Throwable $e) { $f = false; } } return $f; }
  public static function standard(): string { return 'k1'; }
  public static function finnes(string $id): bool { if (!self::tabell()) return $id === self::standard(); return Db::verdi('SELECT 1 FROM kunder WHERE id=?', [$id]) !== null; }
  public static function alle(): array {
    if (!self::tabell()) return [];
    $o = []; foreach (Db::rader('SELECT id, navn, doc, created_at, updated_at FROM kunder ORDER BY navn') as $r) { $d = JD($r['doc']) ?: new stdClass(); $d->id = $r['id']; $d->navn = $r['navn']; $d->createdAt = $r['created_at']; $d->updatedAt = $r['updated_at']; $o[] = $d; }
    return $o;
  }
  public static function liste(array $me): array {
    $alle = self::alle(); if ($me['rolle'] === 'admin') return $alle;
    $mine = []; foreach (Landingsplasser::synlige($me) as $a) $mine[(string)felt($a, 'kunde', self::standard())] = true;
    return array_values(array_map(fn($k) => (object)['id' => $k->id, 'navn' => $k->navn], array_filter($alle, fn($k) => isset($mine[$k->id]))));
  }
  public static function lagre(array $me, $k): object {
    Tilgang::krevAdmin($me);
    if (!self::tabell()) feil('unavailable', 'Databasen er ikke oppdatert ennå.', 503);
    if (!er_obj($k)) feil('invalid', 'Ugyldig kunde.');
    $id = (string)felt($k, 'id', ''); $ny = $id === '';
    if ($ny) $id = ny_id('k'); elseif (!self::finnes($id)) feil('not_found', 'Kunden finnes ikke.', 404);
    $navn = trim((string)felt($k, 'navn', '')); if ($navn === '' || mb_strlen($navn) > 190) feil('invalid', 'Kunden må ha et navn (høyst 190 tegn).');
    $d = new stdClass(); foreach (self::FELT as $f => $max) $d->$f = mb_substr(trim((string)felt($k, $f, '')), 0, $max);
    $d->militaer = (bool)felt($k, 'militaer', false);
    /* 1.117.0 (Liam 17.12.2026): bekreftelsen om skjerming kreves ikke og vises ikke lenger. Den brøt forbudet mot graderingspåminnelser.
       En bekreftelse som allerede er lagret, blir stående når kunden lagres på nytt. Ingen data slettes. */
    if (!$ny) { $gml = JD((string)Db::verdi('SELECT doc FROM kunder WHERE id=?', [$id])); if (is_object($gml) && isset($gml->skjerming) && $d->skjerming === '') $d->skjerming = mb_substr((string)$gml->skjerming, 0, 300); }
    if ($d->kontaktEpost !== '' && !filter_var($d->kontaktEpost, FILTER_VALIDATE_EMAIL)) feil('invalid', 'Skriv en gyldig e-postadresse for kontaktpersonen.');
    if ($ny) Db::q('INSERT INTO kunder (id, navn, doc, created_at, updated_at) VALUES (?,?,?,?,?)', [$id, $navn, J($d), naa(), naa()]);
    else Db::q('UPDATE kunder SET navn=?, doc=?, updated_at=? WHERE id=?', [$navn, J($d), naa(), $id]);
    Logg::skriv($ny ? 'kunde.create' : 'kunde.update', 'kunder', $id, ['navn' => $navn], $me);
    $d->id = $id; $d->navn = $navn; return $d;
  }
}

