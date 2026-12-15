<?php
/* Måling av sikkerhetskultur (1.33.0, Liam 12.12.2026). Valgfri per landingsplass.
   Ledelsen starter en måling med en periode. Alle med tilgang til landingsplassen kan svare én gang.
   Svarene er anonyme: serveren lagrer bare at brukeren har svart (kultur_svart) og summer per påstand og verdi (kultur_sum).
   Enkeltsvar lagres ikke, og loggen får ikke innholdet. Resultatet vises først når målingen er lukket og minst fem har svart. */
declare(strict_types=1);

final class Kultur {
  const MIN_SVAR = 5;
  /* Påstandene. Nøklene endres aldri, så trenden kan sammenlignes fra år til år. Skala 1 (helt uenig) til 5 (helt enig). */
  const OMRADER = [
    'rap' => 'Rapportering',
    'rk' => 'Rettferdig kultur',
    'lae' => 'Læring',
    'inf' => 'Informasjon',
    'led' => 'Ledelsens engasjement',
    'prak' => 'Egen praksis',
  ];
  const SPORSMAL = [
    ['rap1', 'rap', 'Jeg melder fra om farlige forhold og hendelser, også når ingen andre ville merket det.'],
    ['rap2', 'rap', 'Det er enkelt å melde fra.'],
    ['rk1', 'rk', 'Jeg blir ikke straffet for ærlige feil som jeg melder fra om.'],
    ['rk2', 'rk', 'Det er tydelig hva som er uakseptabel atferd.'],
    ['lae1', 'lae', 'Vi lærer av hendelser, og jeg ser at tiltakene blir gjennomført.'],
    ['lae2', 'lae', 'Jeg får tilbakemelding når jeg har meldt fra.'],
    ['inf1', 'inf', 'Jeg får informasjonen jeg trenger om farer og endringer i arbeidet mitt.'],
    ['inf2', 'inf', 'Sikkerhetsmeldingene er nyttige for meg.'],
    ['led1', 'led', 'Ledelsen prioriterer sikkerhet foran tidspress og kostnader.'],
    ['led2', 'led', 'Ledelsen er synlig og følger opp sikkerhetsarbeidet.'],
    ['prak1', 'prak', 'Jeg stopper arbeidet når jeg mener det ikke er trygt.'],
    ['prak2', 'prak', 'Kollegene mine følger prosedyrene, også når det tar tid.'],
  ];

  private static function ledelse(array $u, string $aid): bool { return Tilgang::kanSkrive($u, $aid) && (Tilgang::smAt($u, $aid) || Tilgang::lederrolleAt($u, $aid) || Tilgang::hasFull($u)); }
  private static function dato($v): string { $v = (string)$v; if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) || !checkdate((int)substr($v, 5, 2), (int)substr($v, 8, 2), (int)substr($v, 0, 4))) feil('invalid', 'Ugyldig dato.'); return $v; }
  private static function apen(array $r): bool { return !$r['lukket_at'] && $r['fra'] <= idag() && $r['til'] >= idag(); }
  private static function lukket(array $r): bool { return (bool)$r['lukket_at'] || $r['til'] < idag(); }

  /* Målingene på en landingsplass, med resultat der det kan vises. */
  public static function liste(array $me, string $aid): array {
    if (!Tilgang::kanLese($me, $aid)) nekt();
    $led = self::ledelse($me, $aid); $ut = [];
    foreach (Db::rader('SELECT * FROM kultur_maaling WHERE landingsplass_id=? ORDER BY fra DESC', [$aid]) as $r) {
      $d = (array)JD($r['data']); $n = (int)$r['antall'];
      $x = ['id' => $r['id'], 'title' => (string)($d['title'] ?? ''), 'from' => $r['fra'], 'to' => $r['til'], 'closedAt' => $r['lukket_at'], 'by' => (string)($d['by'] ?? ''),
        'open' => self::apen($r), 'closed' => self::lukket($r), 'n' => $n, 'answered' => (bool)Db::verdi('SELECT 1 FROM kultur_svart WHERE maaling_id=? AND bruker_id=?', [$r['id'], $me['id']]),
        'result' => null, 'tooFew' => false];
      if ($x['closed']) {
        if ($n < self::MIN_SVAR) $x['tooFew'] = true;
        else { $res = []; foreach (Db::rader('SELECT sporsmal, verdi, antall FROM kultur_sum WHERE maaling_id=?', [$r['id']]) as $s) $res[$s['sporsmal']][(int)$s['verdi']] = (int)$s['antall']; $x['result'] = $res; }
      }
      if (!$led && !$x['closed']) unset($x['n']); /* bare ledelsen ser hvor mange som har svart mens målingen pågår */
      $ut[] = $x;
    }
    return ['items' => $ut, 'questions' => array_map(fn($q) => ['id' => $q[0], 'area' => $q[1], 'text' => $q[2]], self::SPORSMAL), 'areas' => self::OMRADER, 'min' => self::MIN_SVAR, 'canManage' => $led];
  }

  public static function ny(array $me, string $aid, $x): array {
    if (!self::ledelse($me, $aid)) nekt('Bare ledelsen starter en måling av sikkerhetskulturen.');
    $fra = self::dato(felt($x, 'from', '')); $til = self::dato(felt($x, 'to', ''));
    if ($til < $fra) feil('invalid', 'Sluttdatoen er før startdatoen.');
    if ($til < idag()) feil('invalid', 'Sluttdatoen har passert.');
    $title = trim(mb_substr((string)felt($x, 'title', ''), 0, 120)); if ($title === '') $title = 'Måling av sikkerhetskultur ' . substr($fra, 0, 4);
    return Db::tx(function () use ($me, $aid, $fra, $til, $title) {
      foreach (Db::rader('SELECT * FROM kultur_maaling WHERE landingsplass_id=? FOR UPDATE', [$aid]) as $r) if (!self::lukket($r)) feil('invalid', 'Det finnes allerede en måling som ikke er lukket.');
      $id = ny_id('ku');
      Db::q('INSERT INTO kultur_maaling (id, landingsplass_id, data, fra, til, antall, laget_at) VALUES (?,?,?,?,?,0,?)', [$id, $aid, J(['title' => $title, 'by' => $me['navn'], 'byId' => $me['id'], 'questions' => array_column(self::SPORSMAL, 0)]), $fra, $til, naa()]);
      Logg::skriv('kultur.ny', 'kultur', $id, ['airport' => $aid, 'from' => $fra, 'to' => $til], $me);
      return ['id' => $id];
    });
  }

  public static function lukk(array $me, string $id): void {
    Db::tx(function () use ($me, $id) {
      $r = Db::rad('SELECT * FROM kultur_maaling WHERE id=? FOR UPDATE', [$id]); if (!$r) feil('not_found', 'Målingen finnes ikke.', 404);
      if (!self::ledelse($me, $r['landingsplass_id'])) nekt('Bare ledelsen lukker en måling.');
      if (self::lukket($r)) return;
      Db::q('UPDATE kultur_maaling SET lukket_at=? WHERE id=?', [naa(), $id]);
      Logg::skriv('kultur.lukk', 'kultur', $id, ['antall' => (int)$r['antall']], $me);
    });
  }

  /* Et svar: bare summene øker. Hvem som svarte, lagres uten svarene. */
  public static function svar(array $me, string $id, $svar): array {
    if (!er_obj($svar)) feil('invalid', 'Svaret mangler.');
    $gyldig = array_column(self::SPORSMAL, 0); $ok = [];
    foreach (get_object_vars($svar) as $k => $v) {
      if (!in_array($k, $gyldig, true)) feil('invalid', 'Ukjent påstand.');
      if ($v === null || $v === '' || $v === 0) continue; /* «Vet ikke» lagres ikke */
      if (!is_int($v) || $v < 1 || $v > 5) feil('invalid', 'Svar fra 1 til 5.');
      $ok[$k] = $v;
    }
    if (!$ok) feil('invalid', 'Svar på minst én påstand.');
    return Db::tx(function () use ($me, $id, $ok) {
      $r = Db::rad('SELECT * FROM kultur_maaling WHERE id=? FOR UPDATE', [$id]); if (!$r) feil('not_found', 'Målingen finnes ikke.', 404);
      if (!Tilgang::kanLese($me, $r['landingsplass_id'])) nekt();
      if (!self::apen($r)) feil('invalid', 'Målingen er ikke åpen.');
      if (Db::verdi('SELECT 1 FROM kultur_svart WHERE maaling_id=? AND bruker_id=?', [$id, $me['id']])) feil('invalid', 'Du har allerede svart på denne målingen.', 409);
      Db::q('INSERT INTO kultur_svart (maaling_id, bruker_id) VALUES (?,?)', [$id, $me['id']]);
      foreach ($ok as $k => $v) Db::q('INSERT INTO kultur_sum (maaling_id, sporsmal, verdi, antall) VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE antall=antall+1', [$id, $k, $v]);
      Db::q('UPDATE kultur_maaling SET antall=antall+1 WHERE id=?', [$id]);
      return ['ok' => true];
    });
  }

  /* Til eksport av landingsplassen: målingene med summene, uten hvem som har svart. */
  public static function eksport(string $aid): array {
    $ut = [];
    foreach (Db::rader('SELECT * FROM kultur_maaling WHERE landingsplass_id=? ORDER BY fra', [$aid]) as $r) {
      $sum = []; if ((int)$r['antall'] >= self::MIN_SVAR) foreach (Db::rader('SELECT sporsmal, verdi, antall FROM kultur_sum WHERE maaling_id=?', [$r['id']]) as $s) $sum[$s['sporsmal']][(int)$s['verdi']] = (int)$s['antall'];
      $ut[] = ['id' => $r['id'], 'data' => JD($r['data']), 'from' => $r['fra'], 'to' => $r['til'], 'closedAt' => $r['lukket_at'], 'n' => (int)$r['antall'], 'result' => $sum];
    }
    return $ut;
  }
}
