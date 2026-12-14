<?php
/* Sammenslåtte roller. Reglene står i innhold/rollekombinasjoner.json (fra fanen «Rollekombinasjoner», godkjent av systemeier 11.12.2026).
   EASA-reglene gjelder EASA-sertifiserte plasser. Regelen fra forskriften § 6 gjelder militære plasser: Safety Manager har ikke driftsroller («drift:mil» er alle andre roller).
   BSL-plasser: sikkerhetsstyringsforskriften § 6 (4), uavhengighet fra linjen («drift:bsl», tillatt med vilkår).
   «Ikke tillatt» stoppes. «Bare mindre kompleks plass» stoppes uten merket «mindre kompleks organisasjon». «Tillatt med vilkår» lagres,
   logges og vises på siden Samsvar til den som har ansvaret bekrefter vilkåret. */
declare(strict_types=1);

final class Rollekombinasjoner {
  const FUNC_ROLLE = ['smgr' => 'c-sm', 'lpsjef' => 'c-lps', 'am' => 'c-am', 'cmm' => 'c-cmm', 'ops' => 'c-ops', 'mnt' => 'c-mnt', 'trm' => 'c-trm', 'lpt' => 'c-lpt', 'el' => 'c-el', 'lbr' => 'c-lbr'];
  private static ?array $regler = null;
  public static function regler(): array {
    if (self::$regler === null) { $f = dirname(__DIR__) . '/innhold/rollekombinasjoner.json'; self::$regler = is_file($f) ? (json_decode((string)file_get_contents($f), true)['regler'] ?? []) : []; }
    return self::$regler;
  }
  /* Rollene hver person har på landingsplassen: funksjoner på brukeren, roller i avdelingene, og stedfortreder for en funksjon (dep:…). */
  public static function rollerPerPerson(string $aid, $reg, ?array $overstyr = null): array {
    $p = [];
    foreach (Brukere::alle() as $u) {
      if ($u['disabled'] || (!Tilgang::har($u, $aid) && !($overstyr && $overstyr['id'] === $u['id']))) continue;
      $funcs = ($overstyr && $overstyr['id'] === $u['id']) ? ($overstyr['funcsAt'][$aid] ?? []) : Roller::paa($u, $aid);
      foreach ($funcs as $f) if (isset(self::FUNC_ROLLE[$f])) $p[$u['id']][self::FUNC_ROLLE[$f]] = true;
    }
    foreach ((array)felt($reg, 'depts', []) as $d) foreach ((array)felt($d, 'duties', []) as $du) foreach ((array)felt($du, 'holders', []) as $h) if (is_string($h) && is_string(felt($du, 'id'))) $p[$h][$du->id] = true;
    foreach (get_object_vars(er_obj(felt($reg, 'deputies')) ? $reg->deputies : new stdClass()) as $f => $uid) if (is_string($uid) && $uid !== '' && isset(self::FUNC_ROLLE[$f])) $p[$uid]['dep:' . self::FUNC_ROLLE[$f]] = true;
    return array_map(fn($r) => array_keys($r), $p);
  }
  /* Alle brudd på landingsplassen: [{person, regel, …}]. */
  public static function brudd(string $aid, $reg, ?array $overstyr = null): array {
    $a = Landingsplasser::hent($aid); if (!$a) return [];
    return self::bruddFor($a, self::rollerPerPerson($aid, $reg, $overstyr));
  }
  /* Bruddene for en plass (profil, mindre kompleks, allmenn) og rollene per person: [person => [roller]]. Brukes også av oppstartsskjemaet før plassen finnes. */
  public static function bruddFor(object $a, array $perPerson): array {
    $prof = Landingsplasser::profil($a); /* K3: reglene gjelder alle regelverk (EASA, militær og BSL) */
    $out = [];
    foreach ($perPerson as $uid => $roller) foreach (self::regler() as $r) {
      if ($r['regel'] === 'tillatt' || empty($prof[$r['regelverk'] ?? 'easa'])) continue;
      if (!empty($r['vilkar']) && !felt($a, $r['vilkar'])) continue; /* for eksempel «allmenn»: bare landingsplass til allmenn bruk */
      if (array_filter($r['b'], fn($x) => str_starts_with((string)$x, 'drift:'))) $r['b'] = array_values(array_diff($roller, $r['a']));
      if (array_intersect($r['a'], $roller) && array_intersect($r['b'], $roller)) {
        $stopp = $r['regel'] === 'ikke' || ($r['regel'] === 'mindre' && !felt($a, 'lessComplex'));
        $out[] = ['person' => $uid, 'regel' => $r['id'], 'type' => $r['regel'], 'stopp' => $stopp, 'tekst' => $r['tekst'], 'henvisning' => $r['henvisning'], 'roller' => array_values(array_merge(array_intersect($r['a'], $roller), array_intersect($r['b'], $roller)))];
      }
    }
    return $out;
  }
  private static function melding(array $b): string {
    $u = Brukere::hent($b['person']); $navn = $u ? $u['navn'] : 'En person';
    return $navn . ' kan ikke ha rollene ' . implode(' og ', $b['roller']) . ' samtidig' . ($b['type'] === 'mindre' ? ' (bare tillatt når landingsplassen er merket som mindre kompleks organisasjon)' : '') . '. ' . $b['tekst'] . ' (' . $b['henvisning'] . ')';
  }
  private static function nye(array $for, array $etter): array { $k = fn($b) => $b['person'] . '|' . $b['regel']; $gamle = array_map($k, $for); return array_values(array_filter($etter, fn($b) => !in_array($k($b), $gamle, true))); }
  /* Kalles før SMS-registeret lagres. Bare nye brudd stopper lagringen. */
  public static function sjekkRegister(array $u, string $aid, $gammel, $ny): void {
    $nye = self::nye(self::brudd($aid, $gammel), self::brudd($aid, $ny));
    foreach ($nye as $b) if ($b['stopp']) feil('rollekombinasjon', self::melding($b), 409);
    foreach ($nye as $b) Logg::skriv('rollekombinasjon.vilkar', 'sms', $aid, $b, $u);
  }
  /* Kalles før ledelsesfunksjonene på en bruker endres. */
  /* $plan = [plass => [funksjoner]] for personen etter endringen (K2: roller per plass). */
  public static function sjekkFuncs(array $me, array $t, array $plan): void {
    foreach ($plan as $aid => $funcs) {
      $reg = Register::data('sms', (string)$aid);
      $for = self::brudd((string)$aid, $reg); $etter = self::brudd((string)$aid, $reg, ['id' => $t['id'], 'funcsAt' => $plan]);
      $nye = self::nye($for, $etter);
      foreach ($nye as $b) if ($b['stopp']) feil('rollekombinasjon', self::melding($b), 409);
      foreach ($nye as $b) Logg::skriv('rollekombinasjon.vilkar', 'users', $t['id'], $b + ['landingsplass' => $aid], $me);
    }
  }
}
