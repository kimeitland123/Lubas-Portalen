<?php
/* Veiledningene (1.100.0). Teksten bygges fra kilde/veiledninger/*.html til innhold/veiledninger.json (bygg/bygg.py).
   Serveren avgjør hvilke veiledninger og kapitler hver bruker får: rollen gir veiledningene, og profilen til brukerens
   landingsplasser (militær, EASA, BSL) gir kapitlene. Nettleseren får aldri en veiledning rollen ikke har.
   Opplæringsvideo: filen lpp-app/video/<kapittel>.mp4. Kapitlet viser videoen når filen finnes. */
declare(strict_types=1);

final class Veiledning {
  /* Rekkefølgen er rekkefølgen i portalen og appen. */
  const GUIDER = [
    'bruker' => 'Veiledning for bruker',
    'bruker-en' => 'User guide (English)',
    'app' => 'Veiledning for LuBaS APP',
    'leder' => 'Veiledning for avdelingsleder',
    'sm' => 'Veiledning for Safety Manager og landingsplassjef',
    'ledelse' => 'Veiledning for ansvarlig leder og leder for samsvarsovervåking',
    'les' => 'Veiledning for lesetilgang',
    'oppstart' => 'Sett opp systemet klart til bruk',
    'admin' => 'Veiledning for Driftsadministrator',
  ];
  const PROFILER = ['mil', 'easa', 'bsl'];
  const ID = '/^[a-z0-9][a-z0-9-]{0,59}$/';

  private static ?array $alle = null;
  private static function fil(): string { return LPP_APP . '/innhold/veiledninger.json'; }
  public static function videomappe(): string { return LPP_APP . '/video'; }

  /** Alle veiledningene slik bygget lagde dem: [nøkkel => ['intro' => html, 'kapitler' => [...]]]. */
  public static function alle(): array {
    if (self::$alle !== null) return self::$alle;
    $j = @file_get_contents(self::fil());
    if ($j === false) feil('unavailable', 'Veiledningene er ikke lastet opp. Filen innhold/veiledninger.json mangler i lpp-app.', 503);
    $d = json_decode($j, true, 64, JSON_THROW_ON_ERROR);
    if (!is_array($d)) feil('unavailable', 'Filen med veiledningene er ødelagt. Last den opp på nytt.', 503);
    return self::$alle = $d;
  }

  /** Veiledningene rollen gir, i fast rekkefølge, og den som åpnes først. */
  public static function roller(array $me): array {
    if ($me['rolle'] === 'admin') return ['guider' => array_keys(self::GUIDER), 'standard' => 'admin'];
    if ($me['rolle'] === 'reader') return ['guider' => ['app', 'les'], 'standard' => 'les'];
    /* Top-administrator (1.115.0) setter opp brukere og roller på kundens plasser. Oppstartsveiledningen beskriver det. */
    if ($me['rolle'] === 'topadm') return ['guider' => ['oppstart'], 'standard' => 'oppstart'];
    $sm = Tilgang::isSmUser($me); $mgmt = Tilgang::isMgmt($me); $full = Tilgang::hasFull($me); $leder = Tilgang::isLeader($me);
    $amCmm = false; $lps = false; $sivil = false;
    foreach ($me['airportIds'] ?? [] as $aid) {
      $f = Roller::paa($me, (string)$aid);
      if (array_intersect($f, ['am', 'cmm'])) $amCmm = true;
      if (in_array('lpsjef', $f, true)) $lps = true;
      $p = self::plassprofil((string)$aid); if ($p['easa'] || $p['bsl']) $sivil = true;
    }
    $g = ['bruker', 'bruker-en', 'app'];
    if ($leder || $sm || $mgmt || $full) $g[] = 'leder';
    if ($sm || $mgmt || $full) $g[] = 'sm';
    if ($amCmm || (($sm || $lps) && $sivil)) $g[] = 'ledelse';
    if ($sm || $mgmt || Tilgang::isUserAdmin($me)) $g[] = 'les';
    if ($sm || $mgmt) $g[] = 'oppstart';
    $std = $amCmm && !$sm && !$lps ? 'ledelse' : ($sm || $mgmt || $full ? 'sm' : ($leder ? 'leder' : 'bruker'));
    return ['guider' => array_values(array_intersect(array_keys(self::GUIDER), $g)), 'standard' => $std];
  }

  private static function plassprofil(string $aid): array {
    $a = Landingsplasser::hent($aid);
    return $a ? Landingsplasser::profil($a) : ['mil' => false, 'easa' => false, 'bsl' => false];
  }

  /** Profilene kapitlene velges etter: alle profilene til brukerens plasser. Driftsadministrator og brukere uten plass får alle. */
  public static function profiler(array $me): array {
    if ($me['rolle'] === 'admin') return self::PROFILER;
    if ($me['rolle'] === 'topadm') { $p = []; foreach (Tilgang::kundePlasser($me) as $aid) foreach (self::plassprofil($aid) as $k => $paa) if ($paa) $p[$k] = true; return $p ? array_values(array_intersect(self::PROFILER, array_keys($p))) : self::PROFILER; }
    $p = [];
    foreach ($me['airportIds'] ?? [] as $aid) foreach (self::plassprofil((string)$aid) as $k => $paa) if ($paa) $p[$k] = true;
    return $p ? array_values(array_intersect(self::PROFILER, array_keys($p))) : self::PROFILER;
  }

  private static function passer(array $profil, array $mine): bool { return !$profil || (bool)array_intersect($profil, $mine); }

  /** Det nettleseren får: bare veiledningene rollen gir, og bare kapitler og avsnitt for profilene. */
  public static function hent(array $me): array {
    $alle = self::alle(); $r = self::roller($me); $mine = self::profiler($me); $videoer = self::videoer();
    $ut = [];
    foreach ($r['guider'] as $k) {
      if (!isset($alle[$k])) continue;
      $kap = [];
      foreach ($alle[$k]['kapitler'] as $c) {
        if (!self::passer($c['profil'] ?? [], $mine)) continue;
        $deler = array_values(array_filter($c['deler'], fn($d) => self::passer($d['profil'] ?? [], $mine)));
        $kap[] = ['id' => $c['id'], 'tittel' => $c['tittel'], 'profil' => $c['profil'] ?? [], 'html' => implode('', array_column($deler, 'html')), 'video' => isset($videoer[$c['id']])];
      }
      $ut[] = ['id' => $k, 'tittel' => self::GUIDER[$k], 'intro' => $alle[$k]['intro'], 'kapitler' => $kap];
    }
    return ['guider' => $ut, 'standard' => $r['standard'], 'profiler' => $mine];
  }

  /** Videoene som finnes på serveren: [kapittel => true]. */
  public static function videoer(): array {
    $o = []; $m = self::videomappe();
    if (!is_dir($m)) return $o;
    foreach (scandir($m) ?: [] as $f) if (preg_match('/^([a-z0-9][a-z0-9-]{0,59})\.mp4$/', $f, $x) && is_file("$m/$f")) $o[$x[1]] = true;
    return $o;
  }

  /** Stien til videoen for et kapittel. Bare kapitler i veiledninger brukeren får, og bare når filen finnes. */
  public static function video(array $me, string $id): string {
    if (!preg_match(self::ID, $id)) feil('invalid', 'Ugyldig kapittel.');
    $finnes = false;
    foreach (self::hent($me)['guider'] as $g) foreach ($g['kapitler'] as $c) if ($c['id'] === $id) $finnes = true;
    if (!$finnes) nekt('Du har ikke tilgang til denne videoen.');
    $sti = self::videomappe() . "/$id.mp4";
    if (!is_file($sti)) feil('not_found', 'Videoen for kapitlet er ikke lastet opp ennå.', 404);
    return $sti;
  }
}
