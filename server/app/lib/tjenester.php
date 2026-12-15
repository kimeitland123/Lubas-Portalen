<?php
/* Landingsplassregister, sentrale innstillinger, dokumentasjon og filer, rapporter registrert som sendt til Luftfartstilsynet, tilbakemeldinger,
   sammenligning, samsvar og sikkerhetskopi. */
declare(strict_types=1);

final class Tjenester {
  /* ---------- Landingsplasser og sentrale innstillinger ---------- */
  public static function lagreLandingsplasser(array $me, array $liste): array {
    Tilgang::krevAdmin($me); $out = [];
    Db::tx(function () use ($me, $liste, &$out) {
      foreach ($liste as $o) {
        $gammel = Landingsplasser::hent((string)felt($o, 'id', ''));
        $best = felt($o, 'bestilling');
        $a = Landingsplasser::rens(kopi($o), $gammel);
        unset($a->bestilling);
        /* K19: eksporten føres bare av serveren. Kundens bekreftelse av sletting føres av Driftsadministrator, med hvem og når. */
        unset($a->eksportert); if ($gammel && er_obj(felt($gammel, 'eksportert'))) $a->eksportert = $gammel->eksportert;
        $sb = felt($o, 'slettBekreftet'); $gsb = $gammel ? felt($gammel, 'slettBekreftet') : null; unset($a->slettBekreftet);
        if (er_obj($sb) && trim((string)felt($sb, 'ref', '')) !== '') $a->slettBekreftet = (er_obj($gsb) && (string)felt($gsb, 'ref', '') === trim((string)$sb->ref)) ? $gsb : (object)['ref' => mb_substr(trim((string)$sb->ref), 0, 300), 'at' => naa(), 'av' => $me['navn']];
        /* Kundens bestilling (K8): ny plass, endret regelverk, endret kunde eller «mindre kompleks organisasjon» krever at det står hvem hos kunden som ba om det. */
        $a->bestillinger = $gammel ? (array)felt($gammel, 'bestillinger', []) : [];
        $hva = [];
        if (!$gammel) $hva[] = 'ny plass';
        else {
          if (Landingsplasser::profil($gammel) !== Landingsplasser::profil($a)) $hva[] = 'regelverk';
          if ((string)felt($gammel, 'kunde', Kunder::standard()) !== (string)felt($a, 'kunde')) $hva[] = 'kunde';
          if ((bool)felt($gammel, 'lessComplex') !== (bool)felt($a, 'lessComplex')) $hva[] = 'mindre kompleks organisasjon';
        }
        if ($hva) {
          $av = er_obj($best) ? mb_substr(trim((string)felt($best, 'av', '')), 0, 190) : '';
          $henv = er_obj($best) ? mb_substr(trim((string)felt($best, 'henvisning', '')), 0, 300) : '';
          if ($av === '' || $henv === '') feil('invalid', 'Skriv hvem hos kunden som ba om dette (' . implode(', ', $hva) . '), og henvis til bestillingen eller avtalen.');
          $a->bestillinger[] = (object)['hva' => $hva, 'av' => $av, 'henvisning' => $henv, 'registrert' => naa(), 'registrertAv' => $me['navn']];
        }
        if ($gammel) {
          $pg = Landingsplasser::profil($gammel); $pn = Landingsplasser::profil($a);
          if ($pg !== $pn) Logg::skriv('airport.profile', 'airports', $a->id, ['fra' => $pg, 'til' => $pn], $me);
          if ((bool)felt($gammel, 'lessComplex') !== (bool)felt($a, 'lessComplex') || (string)felt($gammel, 'lessComplexRef', '') !== (string)felt($a, 'lessComplexRef', '')) Logg::skriv('airport.lesscomplex', 'airports', $a->id, ['verdi' => felt($a, 'lessComplex'), 'avklaring' => felt($a, 'lessComplexRef')], $me);
        }
        $a->updatedAt = naa(); if (!felt($a, 'createdAt')) $a->createdAt = naa();
        Db::q('INSERT INTO landingsplasser (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', [$a->id, J($a), naa()]);
        try { Db::q('UPDATE landingsplasser SET kunde_id=? WHERE id=?', [$a->kunde, $a->id]); } catch (Throwable $e) { /* Kolonnen kommer med migrasjon 5. */ }
        if ($hva) Logg::skriv('airport.bestilling', 'airports', $a->id, end($a->bestillinger), $me);
        $out[] = $a;
      }
    });
    Logg::skriv(count($liste) > 1 ? 'bulk_put' : 'put', 'airports', count($liste) === 1 ? (string)$out[0]->id : null, count($liste) > 1 ? ['count' => count($liste)] : null, $me);
    return $out;
  }
  /* K19 (1.8.0): eksport av alt på én landingsplass før sletting. Safety Manager eller administrator for operatøren laster ned.
     Med: plassen, SMS-registeret slik brukeren ser det, dokumentregisteret, samsvar og rapporter til Luftfartstilsynet. Opplastede filer er ikke med.
     Serveren fører hvem som eksporterte og når på plassen. */
  public static function eksporterPlass(array $me, string $aid): array {
    if (!Tilgang::adminAt($me, $aid)) nekt('Bare Administrator på plassen kan eksportere landingsplassen.');
    $a = Landingsplasser::hent($aid); if (!$a) feil('not_found', 'Landingsplassen finnes ikke.', 404);
    $ut = ['laget' => naa(), 'av' => $me['navn'], 'landingsplass' => $a];
    foreach (['sms', 'adm', 'samsvar'] as $m) $ut[$m] = self::hentModul($me, $m, $aid);
    $ut['luftfartstilsynet'] = array_map(fn($r) => JD($r['data']), Db::rader("SELECT data FROM mlfm_saker WHERE landingsplass_id=? AND myndighet='LT'", [$aid]));
    $ut['sikkerhetskultur'] = Kultur::eksport($aid); /* 1.33.0: bare summer, ikke hvem som har svart */
    $ut['opplaering'] = Opplaering::eksport($aid);
    $ut['overstyring'] = Overstyring::eksport($aid); /* 1.105.0: bevisste overstyringer med begrunnelse og vurdering */ /* 1.103.0: kvitteringene for opplæringen, med kjeden */
    Db::tx(function () use ($aid, $me) {
      $r = Db::rad('SELECT doc FROM landingsplasser WHERE id=? FOR UPDATE', [$aid]); if (!$r) return;
      $d = JD($r['doc']); $d->eksportert = (object)['at' => naa(), 'av' => $me['navn'], 'avId' => $me['id']];
      Db::q('UPDATE landingsplasser SET doc=?, updated_at=? WHERE id=?', [J($d), naa(), $aid]);
    });
    Logg::skriv('export', 'airports', $aid, [], $me);
    return $ut;
  }
  public static function slettLandingsplasser(array $me, array $ids): void {
    Tilgang::krevAdmin($me);
    foreach ($ids as $id) { $a = Landingsplasser::hent((string)$id); if ($a && !felt($a, 'archived')) feil('invalid', 'Arkiver landingsplassen før den slettes for godt.'); }
    /* K19: plassen må være eksportert, og kunden må ha bekreftet slettingen (henvisning til e-post eller brev), før den slettes for godt. */
    foreach ($ids as $id) { $a = Landingsplasser::hent((string)$id); if (!$a) continue;
      if (!er_obj(felt($a, 'eksportert'))) feil('invalid', 'Landingsplassen må eksporteres av Safety Manager eller administratoren for operatøren før den slettes.');
      if (trim((string)felt(felt($a, 'slettBekreftet', new stdClass()), 'ref', '')) === '') feil('invalid', 'Før opp kundens bekreftelse av slettingen før landingsplassen slettes.'); }
    Db::tx(function () use ($ids) { foreach ($ids as $id) { Db::q('DELETE FROM landingsplasser WHERE id=?', [$id]); Db::q('DELETE FROM tilgang WHERE landingsplass_id=?', [$id]); } });
    Logg::skriv('delete', 'airports', count($ids) === 1 ? (string)$ids[0] : null, ['count' => count($ids)], $me);
  }
  /* Testdata fra testfasen (fase 3, Liam 11.12.2026): Driftsadministrator kan slette landingsplassene og alt som er registrert på dem, én gang.
     Brukerne, de sentrale innstillingene, logoen og loggen beholdes. Journalen kan ikke slettes og blir liggende, men vises ikke. Serveren tar sikkerhetskopi først. Filene på disken blir liggende.
     Valget er bare åpent så lenge migrasjon 3 har merket databasen. Velger Driftsadministrator å beholde dataene, fjernes merket. */
  const TESTDATA_TABELLER = ['sms_register', 'sms_plass', 'sms_fortrolig', 'sms_poster', 'dokumenter', 'filer', 'mlfm_saker', 'delte_meldinger', 'samsvar', 'kultur_maaling', 'kultur_svart', 'kultur_sum', 'opplaering_kvittering', 'opplaering_oppsett', 'opplaering_lokal', 'overstyring', 'overstyring_oppsett', 'tilgang', 'roller', 'landingsplasser'];
  public static function testdataStatus(array $me): array {
    Tilgang::krevAdmin($me); $m = Sentralt::hent('testdata');
    return ['open' => is_object($m) && !empty($m->kanSlettes), 'airports' => (int)Db::verdi('SELECT COUNT(*) FROM landingsplasser'), 'sms' => (int)Db::verdi('SELECT COUNT(*) FROM sms_plass')];
  }
  public static function testdataSlett(array $me, string $bekreft): array {
    Tilgang::krevAdmin($me);
    if (!self::testdataStatus($me)['open']) nekt('Testdataene kan ikke slettes her lenger.');
    if ($bekreft !== 'SLETT TESTDATA') feil('invalid', 'Skriv SLETT TESTDATA for å bekrefte.');
    $kopi = self::taKopi($me, 'for-sletting-av-testdata');
    $n = []; Db::tx(function () use (&$n) {
      foreach (self::TESTDATA_TABELLER as $t) { $n[$t] = (int)Db::verdi("SELECT COUNT(*) FROM $t"); Db::q("DELETE FROM $t"); }
      Db::q('DELETE FROM sentralt WHERE id=?', ['testdata']);
    });
    Logg::skriv('testdata.delete', null, null, ['kopi' => $kopi, 'antall' => $n], $me);
    return ['kopi' => $kopi, 'antall' => $n];
  }
  public static function testdataBehold(array $me): array {
    Tilgang::krevAdmin($me); Db::q('DELETE FROM sentralt WHERE id=?', ['testdata']); Logg::skriv('testdata.keep', null, null, null, $me); return ['ok' => true];
  }
  /* Bryter for nasjonal godkjenning (BSL). Kan ikke slås av når en plass har BSL. */
  public static function bslSett(array $me, bool $paa): array {
    Tilgang::krevAdmin($me);
    if (!$paa) foreach (Landingsplasser::alle() as $a) if (Landingsplasser::profil($a)['bsl']) feil('invalid', 'En landingsplass har nasjonal godkjenning (BSL). Fjern den først.');
    Db::q('INSERT INTO sentralt (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', ['bsl', J(['id' => 'bsl', 'paa' => $paa, 'updatedAt' => naa()]), naa()]);
    Logg::skriv('bsl.bryter', null, null, ['paa' => $paa], $me);
    return ['paa' => $paa];
  }
  /* K18 (1.16.0): kontrollerer at SMS-et på alle plassene ligger i egne tabeller, og flytter plasser som mangler (med kontroll av at alt er likt). */
  public static function posterBygg(array $me): array { Tilgang::krevAdmin($me); [$n, $alle] = SmsLager::flyttManglende(); Logg::skriv('poster.bygg', null, null, ['flyttet' => $n, 'plasser' => $alle], $me); return ['plasser' => $alle, 'flyttet' => $n]; }

  /* Safety Manager tar moduler i bruk på sin landingsplass (bare feltet mods). */
  public static function moduler(array $me, string $aid, $mods): object {
    if (!($me['rolle'] === 'admin' || Tilgang::smAt($me, $aid) || Tilgang::adminAt($me, $aid))) nekt('Bare Driftsadministrator, Safety Manager og Administrator tar moduler i bruk.');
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
      $id = (string)felt($o, 'id', ''); if (!preg_match('/^[a-z]{2,30}$/', $id)) feil('invalid', 'Ugyldig id.'); if ($id === 'logo') feil('invalid', 'Logoen byttes under Sikkerhetskopi og lagring.'); if ($id === 'testdata' || $id === 'bsl' || $id === 'kopistatus' || $id === 'kopinokkel' || $id === 'kopioppsett') feil('invalid', 'Ugyldig id.');
      Db::q('INSERT INTO sentralt (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', [$id, J($o), naa()]);
      Logg::skriv('put', 'meta', $id, null, $me);
    }
  }

  /* ---------- Logo: Driftsadministrator kan bytte LuBaS-logoen. Bare PNG, høyst 500 kB og 2000 × 2000 px. Bildet lagres på nytt med GD,
     slik at bare pikslene blir med. SVG tas ikke imot, fordi en SVG kan inneholde skript. Logoen er ikke hemmelig og vises på innloggingen. */
  const LOGO_MAKS = 512000, LOGO_PX = 2000;
  public static function logo(): array { $l = Sentralt::hent('logo'); $l = is_object($l) ? (array)$l : $l; return ['lys' => is_array($l) ? ($l['lys'] ?? null) : null, 'mork' => is_array($l) ? ($l['mork'] ?? null) : null]; }
  public static function logoLagre(array $me, string $variant, string $b64): array {
    Tilgang::krevAdmin($me);
    if (!in_array($variant, ['lys', 'mork'], true)) feil('invalid', 'Ukjent variant.');
    $b64 = preg_replace('#^data:image/png;base64,#', '', $b64);
    $bin = base64_decode($b64, true);
    if ($bin === false || $bin === '') feil('invalid', 'Filen kunne ikke leses.');
    if (strlen($bin) > self::LOGO_MAKS) feil('invalid', 'Filen er for stor. Største størrelse er 500 kB.');
    if (substr($bin, 0, 8) !== "\x89PNG\r\n\x1a\n") feil('invalid', 'Bare PNG kan brukes.');
    $info = @getimagesizefromstring($bin);
    if (!$info || ($info[2] ?? 0) !== IMAGETYPE_PNG) feil('invalid', 'Bare PNG kan brukes.');
    if ($info[0] < 1 || $info[1] < 1 || $info[0] > self::LOGO_PX || $info[1] > self::LOGO_PX) feil('invalid', 'Bildet er for stort. Største størrelse er 2000 × 2000 piksler.');
    if (!function_exists('imagecreatefromstring')) feil('unavailable', 'Serveren mangler bildestøtte (GD). Logoen kan ikke byttes.', 503);
    $im = @imagecreatefromstring($bin);
    if (!$im) feil('invalid', 'Filen kunne ikke leses som bilde.');
    imagealphablending($im, false); imagesavealpha($im, true);
    ob_start(); imagepng($im, null, 9); $ny = (string)ob_get_clean();
    if ($ny === '' || strlen($ny) > self::LOGO_MAKS * 2) feil('invalid', 'Bildet kunne ikke lagres.');
    $l = Sentralt::hent('logo'); $l = is_object($l) ? (array)$l : (is_array($l) ? $l : []);
    $l[$variant] = 'data:image/png;base64,' . base64_encode($ny); $l['by'] = $me['id'] ?? ''; $l['at'] = naa();
    Db::q('INSERT INTO sentralt (id, doc, updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc), updated_at=VALUES(updated_at)', ['logo', J($l), naa()]);
    Logg::skriv('logo.put', 'logo', $variant, ['b' => $info[0], 'h' => $info[1], 'bytes' => strlen($bin)], $me);
    return self::logo();
  }
  public static function logoTilbake(array $me): array {
    Tilgang::krevAdmin($me);
    Db::q('DELETE FROM sentralt WHERE id=?', ['logo']);
    Logg::skriv('logo.reset', 'logo', null, null, $me);
    return self::logo();
  }

  /* ---------- Moduler: dokumentasjon og samsvar (SMS har egne regler i Sms) ---------- */
  public static function hentModul(array $me, string $mod, string $aid) {
    Tilgang::krevLese($me, $aid);
    $d = Register::data($mod, $aid);
    if ($mod === 'sms') return Sms::visning($me, $aid, $d);
    if ($mod === 'adm') return Dokumenttilgang::filtrer($me, $aid, $d);
    return $d;
  }
  public static function endreModul(array $me, string $mod, string $aid, $patch): array {
    if ($mod === 'sms') feil('invalid', 'Bruk SMS-endring.');
    Tilgang::krevSkrive($me, $aid);
    if ($mod === 'samsvar') {
      if (!(Tilgang::lederrolleAt($me, $aid) || Tilgang::hasFull($me))) nekt('Bare ledelsen endrer samsvarsovervåkingen.');
    }
    Dokumenttilgang::$nektet = null;
    try {
      return Db::tx(function () use ($me, $mod, $aid, $patch) {
        $gammel = Register::data($mod, $aid, true);
        $ny = Fletting::bruk($gammel, $patch);
        if ($mod === 'samsvar') self::sjekkBevis($ny);
        /* 1.19.0: dokumentasjonen. Serveren sjekker hvem som kan endre hvert dokument (Dokumenttilgang). */
        if ($mod === 'adm') $ny = Dokumenttilgang::sjekk($me, $aid, $gammel, $ny);
        $v = Register::lagre($mod, $aid, $ny);
        Logg::skriv($mod . '.patch', $mod, $aid, ['keys' => array_slice(array_keys(get_object_vars($patch->keys)), 0, 20), 'versjon' => $v], $me);
        return ['data' => $mod === 'adm' ? Dokumenttilgang::filtrer($me, $aid, $ny) : $ny, 'versjon' => $v];
      });
    } catch (Feil $e) {
      if (Dokumenttilgang::$nektet !== null) Logg::skriv('adm.nektet', 'adm', $aid, Dokumenttilgang::$nektet, $me);
      throw $e;
    }
  }

  /* 1.21.0: bevis i samsvarsovervåkingen. Hvert krav kan peke på dokumenter og poster i SMS. Bare type og id lagres;
     navnet hentes i nettleseren fra det brukeren selv har tilgang til, så samsvar aldri bærer titler fra skjulte dokumenter eller saker. */
  const BEVIS_TYPER = ['doc', 'check', 'risk', 'meeting', 'rev'];
  private static function sjekkBevis($ny): void {
    $vurd = is_object($ny) ? ($ny->vurd ?? null) : (is_array($ny) ? ($ny['vurd'] ?? null) : null);
    if (!is_array($vurd)) return;
    foreach ($vurd as $v) {
      if (!is_object($v) || !property_exists($v, 'bevis')) continue;
      if (!is_array($v->bevis) || count($v->bevis) > 50) feil('invalid', 'Bevis har feil format, eller det er for mange (høyst 50 per krav).');
      foreach ($v->bevis as $b) {
        if (!is_object($b) || array_diff(array_keys(get_object_vars($b)), ['t', 'id'])
          || !in_array($b->t ?? null, self::BEVIS_TYPER, true)
          || !is_string($b->id ?? null) || !preg_match('/^[A-Za-z0-9._:-]{1,80}$/', $b->id)) feil('invalid', 'Bevis har feil format.');
      }
    }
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
  /* Gjennomgang 13.12.2026: typen kommer fra nettleseren som lastet opp filen. Typer som kan kjøre skript når filen åpnes i nettleseren (HTML, SVG, XML, JavaScript),
     sendes som en vanlig fil til nedlasting. Filen og typen som er lagret, endres ikke. */
  public static function trygType(string $t): string {
    $t = strtolower(trim(explode(';', $t)[0]));
    if (!preg_match('#^[a-z0-9.+-]+/[a-z0-9.+-]+$#', $t) || preg_match('#^(text/(html|xml|xsl|javascript|ecmascript)|application/(xml|javascript|x-javascript|ecmascript|x-shockwave-flash)|.+\+xml)$#', $t)) return 'application/octet-stream';
    return $t;
  }
  public static function hentFil(array $me, string $aid, string $ref): array {
    if (!Tilgang::kanLese($me, $aid)) nekt('Du har ikke tilgang til denne filen.');
    $r = Db::rad('SELECT * FROM filer WHERE ref=? AND landingsplass_id=?', [$ref, $aid]); if (!$r) feil('not_found', 'Filen finnes ikke.', 404);
    if (Dokumenttilgang::filSkjult($me, $aid, $ref)) nekt('Filen hører til en versjon som ikke er godkjent ennå.');
    $sti = self::filmappe($aid) . '/' . fs_navn($ref); if (!is_file($sti)) feil('not_found', 'Filen mangler i fillageret.', 404);
    return ['sti' => $sti, 'navn' => $r['navn'], 'type' => self::trygType((string)$r['type'])];
  }

  /* ---------- Til myndigheten: rapporter registrert som sendt (landingsplassens eget register) ----------
     1.25.0: én logg for begge myndigheter. LT = Luftfartstilsynet (EASA og BSL), MIL = militær luftfartsmyndighet (militær plass).
     Myndighetene bruker ikke portalen. Meldinger og rapporter lastes ned og sendes utenfor portalen; her registrerer
     Safety Manager hva som er sendt, med referanse. Tabellen mlfm_saker har historisk navn. Eldre rader for MLFM blir liggende, men vises ikke. */
  private static function sak(array $r): array { $d = (array)JD($r['data']); $d['html'] = (bool)$r['har_html']; return $d; }
  /* Gjennomgang 13.12.2026: bare plassene brukeren kan lese hentes fra databasen, og uten selve rapporten (html, opptil 5 MB per rad). Før ble alle rader for alle plasser lest. */
  public static function ltListe(array $me, ?string $aid): array {
    $plasser = array_values(array_filter($aid !== null ? [$aid] : (array)($me['airportIds'] ?? []), fn($a) => is_string($a) && Tilgang::kanLese($me, $a)));
    if (!$plasser) return [];
    $out = [];
    foreach (Db::rader("SELECT data, html IS NOT NULL AS har_html FROM mlfm_saker WHERE myndighet IN ('LT','MIL') AND landingsplass_id IN (" . implode(',', array_fill(0, count($plasser), '?')) . ') ORDER BY sendt_at DESC', $plasser) as $r) $out[] = self::sak($r);
    return $out;
  }
  public static function ltRegistrer(array $me, $x): array {
    $aid = (string)felt($x, 'airportId', '');
    if (!Tilgang::smAt($me, $aid)) nekt('Bare Safety Manager registrerer rapporter til myndigheten.');
    $a = Landingsplasser::hent($aid); $p = Landingsplasser::profil($a);
    $myn = (string)felt($x, 'authority', 'LT'); if (!in_array($myn, ['LT', 'MIL'], true)) feil('invalid', 'Ukjent myndighet.');
    if ($myn === 'LT' && !$p['easa'] && !$p['bsl']) feil('invalid', 'Landingsplassen har ikke Luftfartstilsynet som myndighet.');
    if ($myn === 'MIL' && !$p['mil']) feil('invalid', 'Landingsplassen har ikke militær luftfartsmyndighet som myndighet.');
    $mynNavn = $myn === 'MIL' ? 'militær luftfartsmyndighet' : 'Luftfartstilsynet';
    $html = (string)felt($x, 'html', ''); if (strlen($html) > 5000000) feil('invalid', 'Rapporten er for stor.');
    $d = kopi($x); unset($d->html);
    $d->id = ny_id('lt'); $d->authority = $myn; $d->airport = (string)felt($a, 'name', $aid); $d->icao = (string)felt($a, 'icao', '');
    $d->sentAt = naa(); $d->sentBy = $me['navn']; $d->sentById = $me['id']; $d->status = 'rapportert';
    $d->log = [(object)['at' => naa(), 'by' => $me['navn'], 'what' => 'Registrert som rapportert til ' . $mynNavn, 'text' => (string)felt($x, 'note', '')]];
    Db::q('INSERT INTO mlfm_saker (id, landingsplass_id, myndighet, data, html, sendt_at) VALUES (?,?,?,?,?,?)', [$d->id, $aid, $myn, J($d), $html ?: null, naa()]);
    Logg::skriv('lt.send', 'lt', $d->id, ['reportId' => felt($d, 'reportId'), 'airport' => $aid], $me);
    return (array)$d + ['html' => $html !== ''];
  }
  public static function ltSett(array $me, string $id, $patch, $entry): void {
    Db::tx(function () use ($me, $id, $patch, $entry) {
      $r = Db::rad("SELECT id, landingsplass_id, data FROM mlfm_saker WHERE id=? AND myndighet IN ('LT','MIL') FOR UPDATE", [$id]); if (!$r) feil('not_found', 'Rapporten finnes ikke.', 404);
      $d = JD($r['data']);
      if (!Tilgang::kanSkrive($me, $r['landingsplass_id'])) nekt('Rapporten gjelder ikke din landingsplass.');
      if (!Tilgang::smAt($me, $r['landingsplass_id'])) nekt('Bare Safety Manager oppdaterer rapporter til myndigheten.');
      foreach (['status', 'updatedAt', 'ltRef', 'ltDate', 'ltDue', 'note', 'kvittering'] as $k) if (er_obj($patch) && property_exists($patch, $k)) $d->$k = is_scalar($patch->$k) ? (string)$patch->$k : null;
      if (er_obj($entry)) { $e = (object)['at' => naa(), 'by' => $me['navn'], 'what' => mb_substr((string)felt($entry, 'what', ''), 0, 200), 'text' => mb_substr((string)felt($entry, 'text', ''), 0, 5000)]; $d->log = array_merge((array)felt($d, 'log', []), [$e]); }
      Db::q('UPDATE mlfm_saker SET data=? WHERE id=?', [J($d), $id]);
      Logg::skriv('lt.set', 'lt', $id, ['status' => felt($patch, 'status')], $me);
    });
  }
  /* Status og tall per landingsplass. Driftsadministrator: alle plasser, bare anonymiserte tall, ingen navn eller innhold.
     Andre (D7, D11): bare egne plasser, med eksakte tall og hva som venter på deg. */
  public static function sammenligning(array $me): array {
    $admin = $me['rolle'] === 'admin';
    if (!$admin && !in_array($me['rolle'], ['mgmt', 'user', 'reader'], true)) nekt();
    /* Nedre grense (fase 4, grunnlaget): tall fra 1 til 4 vises som «under 5», så enkeltsaker ikke kan kjennes igjen. Ingen fritekst. */
    $g = $admin ? fn(int $n) => $n > 0 && $n < 5 ? 'under 5' : $n : fn(int $n) => $n;
    $t = idag(); $f30 = idag(-30); $out = [];
    foreach (Landingsplasser::alle() as $id => $a) {
      if (felt($a, 'archived')) continue;
      if (!$admin && !Tilgang::kanLese($me, (string)$id)) continue;
      $s = Register::data('sms', (string)$id); $reps = (array)felt($s, 'reports', []);
      $capa = []; foreach ($reps as $r) foreach ((array)felt($r, 'capa', []) as $c) if (!in_array(felt($c, 'status'), ['Fullført', 'Verifisert'], true)) $capa[] = $c;
      $hist = er_obj(felt($s, 'indHist')) ? get_object_vars($s->indHist) : []; ksort($hist); $last = $hist ? array_key_last($hist) : null;
      $out[] = ['aid' => (string)$id, 'inUse' => er_obj($s) && count(get_object_vars($s)) > 0,
        'reports30' => $g(count(array_filter($reps, fn($r) => felt($r, 'type') !== 'Forbedringsforslag' && (string)felt($r, 'date', '') >= $f30))),
        'open' => $g(count(array_filter($reps, fn($r) => felt($r, 'status') !== 'Lukket'))),
        'overdue' => $g(count(array_filter($capa, fn($c) => felt($c, 'due') && felt($c, 'due') < $t))),
        'orm' => $g(count(array_filter((array)felt($s, 'risks', []), fn($k) => felt($k, 'status') === 'Til akseptanse'))),
        'meetings' => $g(count(array_filter((array)felt($s, 'meetings', []), fn($m) => felt($m, 'status') === 'Planlagt' && (string)felt($m, 'date', '') < $t))),
        'ind' => $last ? $hist[$last] : null, 'indAt' => $last,
        'indPrev' => count($hist) > 1 ? array_values($hist)[count($hist) - 2] : null,
        'status' => !(er_obj($s) && count(get_object_vars($s)) > 0) ? 'ikke' : (er_obj(felt($s, 'onboard')) && !felt($s->onboard, 'doneAt') ? 'oppsett' : 'i bruk'),
        'risikoHoy' => $g(count(array_filter((array)felt($s, 'risks', []), fn($k) => er_obj($k) && felt($k, 'status') !== 'Akseptert' && in_array(Signatur::restniva($k, $s), ['Høy', 'Intolerabel'], true)))),
        'venter' => $admin ? null : count(array_filter((array)felt($s, 'risks', []), fn($k) => er_obj($k) && felt($k, 'status') === 'Til akseptanse' && ($n = Signatur::restniva($k, $s)) && Signatur::kanAkseptere($me, (string)$id, $s, $n)))]
        /* 1.34.0: mer å sammenligne for ledelsen på egne plasser. Driftsadministrator får ikke disse (bare status og antall). */
        + ($admin ? [] : self::sammenligningMer((string)$id, $s, $hist));
    }
    return $out;
  }
  /* Samsvar, åpne avvik fra revisjoner, svake barrierer, sikkerhetskultur og indikatorene de siste tolv månedene. Bare tall. */
  private static function sammenligningMer(string $aid, $s, array $hist): array {
    $sam = Register::data('samsvar', $aid); $v = array_filter((array)felt($sam, 'vurd', []), 'er_obj');
    $st = array_count_values(array_map(fn($x) => (string)felt($x, 'status', ''), $v)); $vurdert = ($st['ok'] ?? 0) + ($st['delvis'] ?? 0) + ($st['avvik'] ?? 0);
    $reps = []; foreach ((array)felt($s, 'reports', []) as $r) if (er_obj($r)) $reps[(string)felt($r, 'id')] = $r;
    $funn = 0; foreach ((array)felt($s, 'revs', []) as $rv) foreach ((array)felt($rv, 'findings', []) as $f) {
      if (!er_obj($f) || (string)felt($f, 'kind', 'Avvik') !== 'Avvik') continue; $r = $reps[(string)felt($f, 'reportId', '')] ?? null;
      if (!$r || felt($r, 'status') !== 'Lukket') $funn++; }
    $svake = 0; foreach ((array)felt($s, 'risks', []) as $k) { if (!er_obj($k) || in_array(felt($k, 'status'), ['Avvist', 'Stanset', 'Avsluttet'], true)) continue;
      foreach ((array)felt($k, 'hazards', []) as $h) { $cs = array_filter((array)felt($h, 'controls', []), 'er_obj'); if (!array_filter($cs, fn($c) => (string)felt($c, 'side', '') !== '')) continue;
        $ok = fn($sd) => (bool)array_filter($cs, fn($c) => felt($c, 'side') === $sd && in_array(felt($c, 'status'), ['Implementert', 'Verifisert'], true));
        if (!$ok('pre') || !$ok('mit') || array_filter($cs, fn($c) => felt($c, 'status') === 'Ineffektiv')) $svake++; } }
    $kultur = null; $km = Db::rad('SELECT id, fra, antall FROM kultur_maaling WHERE landingsplass_id=? AND (lukket_at IS NOT NULL OR til < ?) AND antall >= ? ORDER BY fra DESC LIMIT 1', [$aid, idag(), Kultur::MIN_SVAR]);
    if ($km) { $sum = 0; $n = 0; foreach (Db::rader('SELECT verdi, antall FROM kultur_sum WHERE maaling_id=?', [$km['id']]) as $r) { $sum += (int)$r['verdi'] * (int)$r['antall']; $n += (int)$r['antall']; }
      if ($n) $kultur = ['snitt' => round($sum / $n, 1), 'aar' => substr($km['fra'], 0, 4), 'n' => (int)$km['antall']]; }
    return ['samsvar' => $vurdert ? (int)round(($st['ok'] ?? 0) / $vurdert * 100) : null, 'kravAvvik' => $st['avvik'] ?? 0, 'vurdert' => $vurdert,
      'funn' => $funn, 'svakeBarrierer' => $svake, 'kultur' => $kultur, 'hist' => array_slice($hist, -12, 12, true)];
  }
  /* ---------- Åpne oppgaver når en bruker deaktiveres (v.15) ----------
     Driftsadministrator får bare antall per type, aldri teksten i sakene. Oppgavene flyttes på serveren. */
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
    $fiks('risks', function ($k) use ($ref, $til, $flytt, $tell) { if (felt($k, 'owner') === $ref && !in_array(felt($k, 'status'), ['Avsluttet', 'Avvist'], true)) { $tell('Risikovurderinger'); if ($flytt) { $k->owner = $til; return true; } } return false; });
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
    if (!preg_match('/^(u:[A-Za-z0-9_.:-]{1,40}|f:(smgr|lpsjef))$/', $til) || $til === 'u:' . $uid) feil('invalid', 'Velg ny eier.');
    if (str_starts_with($til, 'u:')) { $ny = Brukere::hent(substr($til, 2)); if (!$ny || $ny['disabled'] || !Tilgang::har($ny, $aid)) feil('invalid', 'Den nye eieren har ikke tilgang til landingsplassen.'); }
    [, $keys] = self::oppgaver(Register::data('sms', $aid), $uid, $til);
    if (!get_object_vars($keys)) return;
    $patch = (object)['v' => 1, 'keys' => $keys];
    if ($me['rolle'] === 'admin') Sms::endre($me, $aid, $patch, true); else Sms::endre($me, $aid, $patch, false);
  }

  /* ---------- Tilbakemeldinger ---------- */
  /* Gjennomgang 13.12.2026: Safety Manager på plassen, ikke hvem som helst med tilgang til plassen som er Safety Manager et annet sted. */
  private static function fbMin(object $x, array $me): bool { return (felt($x, 'to') === 'sm' && Tilgang::smAt($me, (string)felt($x, 'airportId', ''))) || (felt($x, 'forwardedById') && felt($x, 'forwardedById') === $me['id']); }
  /* Feltene Safety Manager kan sette når et forslag behandles eller sendes videre. Meldingen, plassen og hvem som meldte, endres ikke (gjennomgang 13.12.2026).
     Hvem som behandlet eller sendte videre, settes av serveren. */
  const FB_SM = ['to', 'status', 'answer', 'doneAt', 'doneBy', 'forwardedAt', 'forwardedBy', 'forwardedById', 'forwardNote'];
  public static function fbListe(array $me): array {
    if (!($me['rolle'] === 'admin' || Tilgang::isSmUser($me))) nekt('Bare Driftsadministrator og Safety Manager ser tilbakemeldingene.');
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
    if (!($me['rolle'] === 'admin' || Tilgang::isSmUser($me))) nekt('Bare Driftsadministrator og Safety Manager behandler tilbakemeldinger.');
    Db::tx(function () use ($me, $id, $patch) {
      $r = Db::rad('SELECT data FROM tilbakemeldinger WHERE id=? FOR UPDATE', [$id]); if (!$r) return; $x = JD($r['data']);
      if ($me['rolle'] !== 'admin' && !self::fbMin($x, $me)) nekt('Forslaget gjelder ikke din landingsplass.');
      $admin = $me['rolle'] === 'admin';
      foreach (get_object_vars(er_obj($patch) ? $patch : new stdClass()) as $k => $v) {
        if (in_array($k, ['id', 'byId', 'by', 'at'], true)) continue;
        if (!$admin) {
          if (!in_array($k, self::FB_SM, true)) nekt('Safety Manager endrer bare status, svar og videresending.');
          if ($v !== null && (!is_scalar($v) || mb_strlen((string)$v) > 5000)) feil('invalid', 'Ugyldig verdi: ' . $k);
          if ($k === 'to' && !in_array($v, ['sm', 'master'], true)) feil('invalid', 'Ugyldig mottaker.');
          if ($k === 'forwardedById') $v = $me['id'];
          if ($k === 'forwardedBy') $v = $me['navn'];
          if ($k === 'doneBy') $v = $me['epost'];
        }
        $x->$k = $v;
      }
      Db::q('UPDATE tilbakemeldinger SET data=? WHERE id=?', [J($x), $id]);
      Logg::skriv('feedback.set', 'feedback', $id, ['status' => felt($patch, 'status'), 'to' => felt($patch, 'to')], $me);
    });
  }

  /* ---------- Sikkerhetskopi ---------- */
  public static function kopimappe(): string { $d = Konfig::get('data_dir') . '/sikkerhetskopi'; if (!is_dir($d)) mkdir($d, 0700, true); return $d; }
  /* Sikkerhetskopi av databasen: daglig, natt, med knappen og før sletting/anonymisering. Filene i fillageret kopieres av cron (se cli/sikkerhetskopi.php).
     1.23.0: en full kopi (alle tabeller og kolonner, også loggen), i samme format som kopien før en oppdatering, så den kan legges tilbake med
     gjenopprett.php eller cli/gjenopprett.php. Før lagret den ikke loggen eller passord-hashene, og kunne ikke legges tilbake. Skrives rad for rad. */
  public static function taKopi(?array $me, string $merke = ''): string {
    $navn = 'LPP-' . (new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('Y-m-d-Hi') . ($merke ? '-' . fs_navn($merke) : '') . '.json';
    $sti = self::kopimappe() . '/' . $navn;
    Migrering::databaseTilFil($sti);
    Logg::skriv('backup', null, $navn, null, $me);
    return $navn;
  }
  /* Daglig kopi uten cron: første innlogging hver dag tar en kopi hvis det ikke finnes en fra i dag. Beholder de 30 siste. */
  public static function dagligKopi(): void {
    $dir = self::kopimappe(); $dag = (new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('Y-m-d');
    if (glob("$dir/LPP-$dag-*-daglig.json") || glob("$dir/LPP-$dag-*-natt.json")) return;
    $l = @fopen("$dir/.laas", 'c'); if (!$l || !flock($l, LOCK_EX | LOCK_NB)) return;
    try { foreach (glob("$dir/*.tmp") ?: [] as $g) if (filemtime($g) < time() - 86400) @unlink($g); /* rester etter en kopi som ble avbrutt */
      if (!glob("$dir/LPP-$dag-*-daglig.json")) self::taKopi(null, 'daglig');
      $alle = glob("$dir/LPP-*-daglig.json") ?: []; sort($alle); foreach (array_slice($alle, 0, max(0, count($alle) - 30)) as $g) unlink($g);
      self::ryddKopier($dir); }
    finally { flock($l, LOCK_UN); fclose($l); }
  }
  /* Oppbevaringstid for sikkerhetskopier (Liam 12.12.2026): daglige 30 dager (over), andre kopier 90 dager.
     De tre nyeste av de andre kopiene beholdes alltid, uansett alder, så det alltid finnes en kopi å gå tilbake til. Filarkivet som hører til en kopi, går samme vei. */
  public static function ryddKopier(string $dir): array {
    $andre = array_values(array_filter(glob("$dir/LPP-*.json") ?: [], fn($f) => !preg_match('/-(daglig|natt)\.json$/', $f)));
    usort($andre, fn($a, $b) => filemtime($b) <=> filemtime($a));
    $borte = [];
    foreach (array_slice($andre, 3) as $f) {
      if (filemtime($f) >= time() - 90 * 86400) continue;
      $tar = "$dir/filer-" . substr(basename($f), 4, -5) . '.tar.gz';
      if (@unlink($f)) { $borte[] = basename($f); if (is_file($tar)) @unlink($tar); }
    }
    if ($borte) Logg::skriv('backup.rydd', null, null, ['slettet' => $borte, 'regel' => 'eldre enn 90 dager'], null);
    return $borte;
  }
  public static function kopier(array $me): array { Tilgang::krevAdmin($me); $l = array_map('basename', glob(self::kopimappe() . '/LPP-*.json') ?: []); rsort($l); return $l; }
}

/* Felles mønster for eksterne tjenester (grunnlaget 6.7): serveren kontakter tjenesten, ikke nettleseren. Svaret mellomlagres,
   et feilet forsøk prøves én gang til, og feil logges. Er tjenesten nede, vises siste svar med tidspunkt. */
final class Ekstern {
  public static function hent(string $tjeneste, string $nokkel, string $url, int $maksAlderSek): array {
    $r = null; try { $r = Db::rad('SELECT svar, hentet_at, forsok_at, feil FROM ekstern_cache WHERE tjeneste=? AND nokkel=?', [$tjeneste, $nokkel]); } catch (PDOException $e) { $r = null; }
    $alder = $r && $r['forsok_at'] ? time() - (int)strtotime($r['forsok_at']) : PHP_INT_MAX;
    if ($r && $alder < $maksAlderSek) return ['svar' => $r['svar'], 'hentet' => $r['hentet_at'], 'feil' => $r['feil']];
    $svar = null; $feil = null;
    for ($i = 0; $i < 2 && $svar === null; $i++) {
      $ctx = stream_context_create(['http' => ['timeout' => 6, 'ignore_errors' => true, 'header' => "User-Agent: LuBaS-portalen/1.2 (+https://eitlandgruppen.no)\r\nAccept: text/plain\r\n"]]);
      $b = @file_get_contents($url, false, $ctx); $kode = 0;
      foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+ (\d{3})#', $h, $m)) $kode = (int)$m[1];
      if ($b !== false && $kode === 200) $svar = $b; else $feil = $kode ? "HTTP $kode" : 'Ingen kontakt';
    }
    $na = naa();
    try {
      if ($svar !== null) Db::q('REPLACE INTO ekstern_cache (tjeneste, nokkel, svar, hentet_at, forsok_at, feil) VALUES (?,?,?,?,?,NULL)', [$tjeneste, $nokkel, $svar, $na, $na]);
      else { Db::q('INSERT INTO ekstern_cache (tjeneste, nokkel, svar, hentet_at, forsok_at, feil) VALUES (?,?,NULL,NULL,?,?) ON DUPLICATE KEY UPDATE forsok_at=VALUES(forsok_at), feil=VALUES(feil)', [$tjeneste, $nokkel, $na, $feil]); Logg::skriv('ekstern.feil', $tjeneste, $nokkel, ['feil' => $feil]); }
    } catch (PDOException $e) { /* før migrasjon 4 */ }
    if ($svar !== null) return ['svar' => $svar, 'hentet' => $na, 'feil' => null];
    return ['svar' => $r['svar'] ?? null, 'hentet' => $r['hentet_at'] ?? null, 'feil' => $feil];
  }
  /* METAR og TAF fra Meteorologisk institutt (api.met.no, tafmetar). Mellomlagres i 10 minutter. Tid i UTC. */
  public static function vaer(array $me, string $aid): array {
    Tilgang::krevLese($me, $aid);
    $a = Landingsplasser::hent($aid); $icao = strtoupper((string)felt($a, 'icao', ''));
    if (!preg_match('/^[A-Z]{4}$/', $icao)) return ['icao' => null, 'metar' => [], 'taf' => [], 'feil' => 'Landingsplassen mangler ICAO-kode.'];
    $base = getenv('LPP_MET_URL') ?: 'https://api.met.no/weatherapi/tafmetar/1.0';
    $m = self::hent('met-metar', $icao, $base . '/metar.txt?icao=' . $icao, 600);
    $t = self::hent('met-taf', $icao, $base . '/taf.txt?icao=' . $icao, 600);
    $linjer = fn($s, $n) => array_slice(array_values(array_filter(array_map('trim', preg_split('/=\s*\n|\n/', (string)$s)), fn($l) => $l !== '')), -$n);
    return ['icao' => $icao, 'metar' => $linjer($m['svar'], 3), 'taf' => $linjer($t['svar'], 1), 'hentet' => $m['hentet'], 'feil' => $m['feil'] ?: $t['feil'], 'kilde' => 'Meteorologisk institutt (api.met.no)'];
  }
}

/* Varsling på e-post (grunnlaget 6.9). E-posten sier bare at noe venter, aldri hva saken gjelder, og aldri navn.
   Avsender er noreply@ på domenet portalen kjører på. Hvert forsøk logges. Feil stopper ikke lagringen. */
final class Varsel {
  public static array $sendt = [];
  public static function nySak(string $aid, array $ider, string $avsenderId): void {
    if (!$ider) return;
    $a = Landingsplasser::hent($aid); $plass = (string)felt($a, 'name', 'landingsplassen');
    $til = [];
    foreach (Brukere::alle() as $u) {
      if ($u['disabled'] || $u['id'] === $avsenderId || !in_array($aid, $u['airportIds'], true)) continue;
      if (in_array('smgr', Roller::paa($u, $aid), true) && filter_var($u['epost'], FILTER_VALIDATE_EMAIL)) $til[] = $u['epost'];
    }
    if (!$til) return;
    $n = count($ider);
    $emne = 'LuBaS: ' . ($n === 1 ? 'ny sak' : "$n nye saker") . ' på ' . $plass;
    $tekst = "Det har kommet " . ($n === 1 ? 'en ny sak' : "$n nye saker") . " på $plass i LuBaS-portalen.\n\nLogg inn for å se den. Innholdet sendes ikke på e-post.\n\nDenne e-posten kan ikke besvares.";
    self::send($til, $emne, $tekst, 'ny-sak', $aid);
  }
  public static function send(array $til, string $emne, string $tekst, string $hva, ?string $aid = null): void {
    $ok = 0;
    foreach (array_unique($til) as $e) {
      self::$sendt[] = [$e, $emne];
      if (getenv('LPP_EPOST_AV')) continue;
      if (Epost::send($e, $emne, $tekst)) $ok++; /* D6 (1.9.0): SMTP når det er satt opp i config.php, ellers mail() */
    }
    Logg::skriv('varsel.epost', 'varsel', $aid, ['hva' => $hva, 'mottakere' => count(array_unique($til)), 'sendt' => $ok]);
  }
}

/* Personvern (grunnlaget 6.8, gjennomgang 1.22.0). Kunden er behandlingsansvarlig, EitlandGruppen er databehandler.
   - mineData: hver bruker laster ned det portalen har om seg selv: kontoen, tilgangen, loggen over egne handlinger, og postene på egne
     landingsplasser der brukeren er nevnt (slik brukeren selv ser dem, så fortrolige felt følger de vanlige reglene).
   - person: Driftsadministrator og Safety Manager henter alt om én person for å svare på en forespørsel om innsyn. Driftsadministrator får konto,
     tilgang og logg, men aldri innhold fra plassene. Safety Manager får kontoen og postene på plassene der hen er Safety Manager.
   - anonymiser: når en person har sluttet og er deaktivert, byttes navn og e-post ut med «Tidligere ansatt» i alle registrene.
     Sakene, tiltakene og historikken blir liggende. Journalen og loggen kan ikke endres (bevis), og beholdes etter oppbevaringstiden.
   Passord og tofaktornøkkel er aldri med i noe uttrekk. */
final class Personvern {
  const ERSTATT = 'Tidligere ansatt';
  const LISTER_ADM = ['docs'];

  public static function mineData(array $me): array {
    $u = Brukere::pub($me);
    $logg = []; foreach (Db::rader('SELECT at, handling, samling, dok_id, ip FROM logg WHERE bruker_id=? ORDER BY nr DESC LIMIT 2000', [$me['id']]) as $r) $logg[] = ['tid' => $r['at'], 'handling' => $r['handling'], 'hva' => $r['samling'], 'id' => $r['dok_id'], 'ip' => $r['ip']];
    $plasser = []; foreach ((array)($u['airportIds'] ?? []) as $a) { $x = Landingsplasser::hent($a); $plasser[] = ['id' => $a, 'navn' => (string)felt($x, 'name', '')]; }
    $omtalt = [];
    foreach ((array)($u['airportIds'] ?? []) as $a) if (Tilgang::kanLese($me, $a) && Landingsplasser::finnes($a)) $omtalt[$a] = self::omtale($me, $me, $a);
    Logg::skriv('personvern.eksport', 'brukere', $me['id'], null, $me);
    return ['format' => 'lubas-mine-data', 'laget' => naa(), 'bruker' => $u, 'landingsplasser' => $plasser, 'logg' => $logg, 'omtalt' => (object)$omtalt, 'opplaering' => Opplaering::mineKvitteringer($me['id']), 'overstyring' => Overstyring::mine($me['id']),
      'merknad' => 'Passord og tofaktornøkkel lagres bare som sikre verdier og er ikke med. «omtalt» er postene på landingsplassene dine der du er nevnt, slik du selv ser dem.'];
  }

  /* Innsyn for én person. Bare den som kan administrere personen (Driftsadministrator, eller Safety Manager på alle plassene til personen). */
  public static function person(array $me, string $id): array {
    $t = Brukere::hent($id); if (!$t) feil('not_found', 'Brukeren finnes ikke.', 404);
    if (!Tilgang::administrerbar($me, $t)) nekt('Du kan bare hente opplysninger om brukere på dine egne landingsplasser.');
    $u = Brukere::pub($t); unset($u['totp']);
    $ut = ['format' => 'lubas-innsyn', 'laget' => naa(), 'hentetAv' => $me['navn'], 'bruker' => $u, 'telefon' => $t['telefon'] ?? null,
      'landingsplasser' => array_map(fn($a) => ['id' => $a, 'navn' => (string)felt(Landingsplasser::hent($a), 'name', ''), 'roller' => Roller::paa($t, $a)], $t['airportIds'])];
    if ($me['rolle'] === 'admin') {
      $ut['logg'] = []; foreach (Db::rader('SELECT at, handling, samling, dok_id, ip FROM logg WHERE bruker_id=? ORDER BY nr DESC LIMIT 5000', [$id]) as $r) $ut['logg'][] = ['tid' => $r['at'], 'handling' => $r['handling'], 'hva' => $r['samling'], 'id' => $r['dok_id'], 'ip' => $r['ip']];
      $ut['merknad'] = 'Driftsadministrator ser ikke innholdet på landingsplassene. Safety Manager på plassen henter postene der personen er nevnt.';
    } elseif ($me['rolle'] === 'topadm') {
      /* Top-administrator ser ikke innholdet på landingsplassene (SaaS-modellen 1.115.0). */
      $ut['merknad'] = 'Top-administrator ser ikke innholdet på landingsplassene. Administrator på plassen henter postene der personen er nevnt.';
    } else {
      $om = []; foreach ($t['airportIds'] as $a) if (Tilgang::adminAt($me, $a) && Landingsplasser::finnes($a)) $om[$a] = self::omtale($me, $t, $a);
      $ut['omtalt'] = (object)$om;
      $ut['merknad'] = 'Postene der personen er nevnt, slik du ser dem. Loggen over personens handlinger hentes av Driftsadministrator.';
    }
    Logg::skriv('personvern.innsyn', 'brukere', $id, ['plasser' => count($t['airportIds'])], $me);
    return $ut;
  }

  /* Postene på én plass der personen $t er nevnt, slik $me ser dem (SMS, dokumentasjon, samsvar og journal). */
  private static function omtale(array $me, array $t, string $aid): array {
    $ut = [];
    $sms = Register::data('sms', $aid);
    if (er_obj($sms)) { $v = Sms::visning($me, $aid, $sms); foreach (get_object_vars($v) as $k => $l) if (is_array($l)) foreach ($l as $x) if (er_obj($x) && self::nevnt($x, $t)) $ut['sms'][$k][] = $x; }
    $adm = Register::data('adm', $aid);
    if (er_obj($adm)) { $v = Dokumenttilgang::filtrer($me, $aid, $adm); foreach ((array)felt($v, 'docs', []) as $d) if (self::nevnt($d, $t)) $ut['dokumenter'][] = $d; }
    $sam = Register::data('samsvar', $aid);
    if (er_obj($sam)) foreach (get_object_vars($sam) as $k => $l) if (is_array($l)) foreach ($l as $x) if (self::nevnt($x, $t)) $ut['samsvar'][$k][] = $x;
    foreach (Db::rader('SELECT post_id, data, lagret_at, lagret_av FROM journal WHERE landingsplass_id=? ORDER BY nr', [$aid]) as $r) {
      $d = JD($r['data']); if ($r['lagret_av'] === $t['id'] || self::nevnt($d, $t)) $ut['journal'][] = ['post' => $r['post_id'], 'lagret' => $r['lagret_at'], 'data' => $d];
    }
    return $ut;
  }

  /* Er personen nevnt et sted i verdien: navn, e-post, id eller referansen u:id. */
  private static function nevnt($v, array $t): bool {
    if (is_string($v)) { $n = (string)$t['navn']; $e = mb_strtolower((string)$t['epost']);
      return $v === $t['id'] || $v === 'u:' . $t['id'] || ($n !== '' && ($v === $n || str_starts_with($v, $n . ' (') || (self::fulltNavn($n) && str_contains($v, $n)))) || ($e !== '' && str_contains(mb_strtolower($v), $e)); }
    if (is_array($v) || is_object($v)) { foreach ((is_object($v) ? get_object_vars($v) : $v) as $x) if (self::nevnt($x, $t)) return true; }
    return false;
  }
  /* Fritekst vaskes bare for fullt navn (minst to ord), så et kort fornavn ikke bytter ut andre ord. */
  private static function fulltNavn(string $n): bool { return mb_strlen($n) >= 5 && str_contains(trim($n), ' '); }

  private static function vaskTekst(string $s, string $n, string $e): string {
    if ($n !== '' && ($s === $n || ($e !== '' && mb_strtolower($s) === $e))) return self::ERSTATT;
    if ($n !== '' && str_starts_with($s, $n . ' (')) return self::ERSTATT . substr($s, strlen($n));
    if ($n !== '' && self::fulltNavn($n) && str_contains($s, $n)) $s = str_replace($n, self::ERSTATT, $s);
    if ($e !== '' && stripos($s, $e) !== false) $s = str_ireplace($e, self::ERSTATT, $s);
    return $s;
  }
  private static function vask($v, string $n, string $e, int &$antall) {
    if (is_string($v)) { $ny = self::vaskTekst($v, $n, $e); if ($ny !== $v) $antall++; return $ny; }
    if (is_array($v)) { foreach ($v as $k => $x) $v[$k] = self::vask($x, $n, $e, $antall); return $v; }
    if (is_object($v)) { foreach (get_object_vars($v) as $k => $x) $v->$k = self::vask($x, $n, $e, $antall); return $v; }
    return $v;
  }

  /* Anonymiser en person som har sluttet. Brukeren må være deaktivert først. Krever bekreftelsen ANONYMISER.
     Det tas en sikkerhetskopi først. Navnet og e-posten byttes ut i SMS (også den gamle kopien fra før 1.16.0 og de fortrolige feltene),
     dokumentasjonen, samsvar, delte meldinger og tilbakemeldinger. Kontoen beholdes uten navn, e-post, telefon, passord og tofaktor,
     og mister tilgangen til alle plasser. Id-en blir stående, så historikken henger sammen. */
  public static function anonymiser(array $me, string $id, string $bekreft): array {
    $t = Brukere::hent($id); if (!$t) feil('not_found', 'Brukeren finnes ikke.', 404);
    if (!Tilgang::administrerbar($me, $t)) nekt('Du kan bare anonymisere brukere på dine egne landingsplasser.');
    if ($id === $me['id']) feil('self', 'Du kan ikke anonymisere deg selv.', 403);
    if (!empty($t['owner'])) feil('owner', 'Systemeieren kan ikke anonymiseres.', 403);
    if (!$t['disabled']) feil('active', 'Deaktiver brukeren før anonymisering.', 409);
    if ($t['navn'] === self::ERSTATT) feil('done', 'Brukeren er allerede anonymisert.', 409);
    if ($bekreft !== 'ANONYMISER') feil('invalid', 'Skriv ANONYMISER for å bekrefte.');
    $kopi = Tjenester::taKopi($me, 'for-anonymisering');
    $n = (string)$t['navn']; $e = mb_strtolower((string)$t['epost']); $antall = 0;
    Db::tx(function () use ($t, $n, $e, &$antall) {
      foreach (Landingsplasser::alle() as $aid => $_) {
        foreach (['sms', 'adm', 'samsvar'] as $mod) {
          $d = Register::data($mod, $aid, true); if (!er_obj($d)) continue;
          $for = $antall; $d = self::vask($d, $n, $e, $antall); if ($antall !== $for) Register::lagre($mod, $aid, $d);
        }
        foreach (Db::rader('SELECT sak_id, rapportor FROM sms_fortrolig WHERE landingsplass_id=? AND rapportor IS NOT NULL', [$aid]) as $r) {
          $rp = JD(Krypto::les($r['rapportor'])); $for = $antall; $rp = self::vask($rp, $n, $e, $antall);
          if ($antall !== $for) Db::q('UPDATE sms_fortrolig SET rapportor=?, updated_at=? WHERE landingsplass_id=? AND sak_id=?', [Krypto::lag(J($rp)), naa(), $aid, $r['sak_id']]);
        }
      }
      foreach ([['sms_register', 'landingsplass_id'], ['delte_meldinger', 'nr'], ['tilbakemeldinger', 'id']] as [$tab, $nok]) {
        foreach (Db::rader("SELECT $nok AS k, data FROM $tab") as $r) {
          $d = JD($r['data']); $for = $antall; $d = self::vask($d, $n, $e, $antall);
          if ($antall !== $for) Db::q("UPDATE $tab SET data=? WHERE $nok=?", [J($d), $r['k']]);
        }
      }
      $antall += Opplaering::anonymiser($t['id'], self::ERSTATT);
      $antall += Overstyring::anonymiser($t['id'], self::ERSTATT); /* 1.105.0: navnet på overstyringene */ /* 1.103.0: navnet på kvitteringene for opplæringen */
      Db::q('DELETE FROM tilgang WHERE bruker_id=?', [$t['id']]); Roller::rydd($t['id']);
      Db::q('UPDATE epostbytte SET ny_epost=?, utloper=0 WHERE bruker_id=?', [self::ERSTATT, $t['id']]);
      Db::q('UPDATE brukere SET navn=?, epost=?, telefon=NULL, totp_secret=NULL, totp_last=0, pw_hash=?, must_change=1, disabled=1, full_meny=NULL WHERE id=?',
        [self::ERSTATT, 'anonymisert-' . $t['id'] . '@lubas.invalid', password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT), $t['id']]);
    });
    Logg::skriv('personvern.anonymiser', 'brukere', $id, ['endret' => $antall, 'kopi' => $kopi], $me);
    return ['ok' => true, 'endret' => $antall, 'kopi' => $kopi];
  }
}

/* «Min kalender» (fra 1.4.0): fristene som er brukerens egne, samlet fra alle landingsplassene brukeren har tilgang til.
   Serveren leser bare plasser brukeren har tilgang til, og sender bare type, nummer, tittel, dato og plass. Driftsadministrator får ingenting fra plassene.
   Logikken følger «Bare mine» i kalenderen i SMS (calItems og whoUsers). Ikke arkiverte plasser. */
final class Kalender {
  private static function dagPlus(string $d, int $n): string { $x = new DateTime($d . ' 12:00', new DateTimeZone('Europe/Oslo')); $x->modify(($n >= 0 ? '+' : '') . $n . ' days'); return $x->format('Y-m-d'); }
  private static function stedfortrederAktiv(object $d): bool {
    $id = (string)felt($d, 'deputy', ''); if ($id === '') return false;
    $fra = (string)felt($d, 'deputyFrom', ''); $til = (string)felt($d, 'deputyTo', ''); $i = idag();
    return ($fra === '' || $fra <= $i) && ($til === '' || $til >= $i);
  }
  /* Er brukeren ansvarlig for referansen (u:, r:, f:, d:, l:)? */
  private static function min($ref, string $uid, array $funcs, object $st): bool {
    if (!is_string($ref) || strlen($ref) < 3 || $ref[1] !== ':') return false;
    $t = $ref[0]; $id = substr($ref, 2); $depts = array_values(array_filter((array)felt($st, 'depts', []), 'er_obj'));
    $dep = felt($st, 'deputies'); $depP = felt($st, 'deputiesP');
    $funcDep = function (string $f) use ($dep, $depP, $uid): bool {
      $id = (string)felt($dep, $f, ''); if ($id !== $uid) return false; $p = felt($depP, $f); $i = idag();
      return !$p || ((string)felt($p, 'from', '') <= $i && ((string)felt($p, 'to', '') === '' || (string)felt($p, 'to', '') >= $i));
    };
    if ($t === 'u') {
      if ($id === $uid) return true;
      foreach ($depts as $d) if (felt($d, 'leader') === $id && felt($d, 'deputy') === $uid && self::stedfortrederAktiv($d)) return true;
      return false;
    }
    if ($t === 'r') { foreach ($depts as $d) foreach ((array)felt($d, 'duties', []) as $u) if (er_obj($u) && felt($u, 'id') === $id && in_array($uid, (array)felt($u, 'holders', []), true)) return true; return false; }
    if ($t === 'f') return in_array($id, $funcs, true) || $funcDep($id);
    foreach ($depts as $d) {
      if ($t === 'l' && $id !== '*' && felt($d, 'id') !== $id) continue;
      if ($t === 'l' && $id === '*' && felt($d, 'mgmt')) continue;
      if ($t === 'd' && felt($d, 'id') !== $id) continue;
      if (felt($d, 'leader') === $uid || (self::stedfortrederAktiv($d) && felt($d, 'deputy') === $uid)) return true;
      if ($t === 'd') { if (in_array($uid, (array)felt($d, 'members', []), true)) return true; foreach ((array)felt($d, 'duties', []) as $u) if (er_obj($u) && in_array($uid, (array)felt($u, 'holders', []), true)) return true; }
    }
    return false;
  }
  /* Neste frist for en kontroll, som checkStatus i SMS. */
  private static function kontrollFrist(object $c): string {
    $lok = felt($c, 'localDays'); $iv = felt($c, 'intervalDays');
    $dager = is_numeric($lok) && $lok > 0 ? (float)$lok : (is_numeric($iv) ? (float)$iv : null);
    if ($dager === null || $dager < 1) return '';
    $n = max(1, (int)round($dager)); $sist = '';
    foreach ((array)felt($c, 'records', []) as $r) { $d = (string)felt($r, 'date', ''); if ($d > $sist) $sist = $d; }
    $onb = felt($c, 'onb'); $fra = er_obj($onb) && felt($onb, 'state') === 'on' ? (string)felt($onb, 'from', '') : '';
    if ($sist === '' && $fra !== '') return $fra > idag() ? $fra : self::dagPlus($fra, $n);
    if ($sist === '') return idag();
    return self::dagPlus(substr($sist, 0, 10), $n);
  }
  public static function mine(array $me, string $fra, string $til): array {
    if ($me['rolle'] === 'admin') return [];
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $fra) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $til) || $til < $fra) feil('invalid', 'Ugyldig periode.');
    $out = [];
    foreach ($me['airportIds'] ?? [] as $aid) {
      if (!Tilgang::har($me, (string)$aid)) continue;
      $a = Landingsplasser::hent((string)$aid); if (!$a || felt($a, 'archived')) continue;
      $st = Register::data('sms', (string)$aid); if (!er_obj($st)) continue;
      array_push($out, ...self::plass($me, (string)$aid, (string)felt($a, 'name', $aid), $st, $fra, $til));
    }
    usort($out, fn($x, $y) => strcmp($x['date'], $y['date']) ?: strcmp($x['site'], $y['site']));
    return array_slice($out, 0, 2000);
  }
  /* Fristene for én bruker på én plass i perioden. Brukes av Min kalender og av de daglige varslene (1.28.0), som leser hver plass én gang. */
  public static function plass(array $me, string $aid, string $navn, object $st, string $fra, string $til): array {
    $uid = $me['id']; $out = []; $funcs = Roller::paa($me, $aid);
    $add = function ($dato, string $type, string $tekst, string $apne, string $tone = '') use (&$out, $aid, $navn, $fra, $til) {
      $d = substr((string)$dato, 0, 10); if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) || $d < $fra || $d > $til) return;
      $out[] = ['date' => $d, 'kind' => $type, 'text' => mb_substr($tekst, 0, 200), 'aid' => (string)$aid, 'site' => $navn, 'open' => $apne, 'tone' => $tone !== '' ? $tone : ($d < idag() ? 'crit' : '')];
    };
    $min = fn($ref) => self::min($ref, $uid, $funcs, $st);
    foreach ((array)felt($st, 'reports', []) as $r) if (er_obj($r)) foreach ((array)felt($r, 'capa', []) as $c) if (er_obj($c) && !in_array(felt($c, 'status'), ['Fullført', 'Verifisert'], true) && $min(felt($c, 'owner'))) $add(felt($c, 'due'), 'Tiltak', felt($r, 'id') . ': ' . felt($c, 'action', ''), 'report:' . felt($r, 'id'));
    foreach ((array)felt($st, 'tasks', []) as $t) if (er_obj($t) && !felt($t, 'done') && $min(felt($t, 'owner'))) $add(felt($t, 'due'), 'Oppgave', (string)felt($t, 'text', ''), 'task:' . felt($t, 'id'));
    foreach ((array)felt($st, 'meetings', []) as $m) if (er_obj($m)) {
      if (felt($m, 'status') === 'Planlagt' && in_array($uid, (array)felt($m, 'parts', []), true)) $add(felt($m, 'date'), 'Møte', felt($m, 'board', '') . ' ' . felt($m, 'id', ''), 'meeting:' . felt($m, 'id'), 'accent');
      foreach (array_merge((array)felt($m, 'actions', []), (array)felt($m, 'goals', [])) as $g) if (er_obj($g) && !felt($g, 'done') && $min(felt($g, 'owner'))) $add(felt($g, 'due'), 'Fra møte', (string)felt($g, 'text', ''), 'meeting:' . felt($m, 'id'));
    }
    foreach ((array)felt($st, 'checks', []) as $c) if (er_obj($c) && felt($c, 'active') && ($min(felt($c, 'owner')) || ((string)felt($c, 'dept', '') !== '' && $min('l:' . felt($c, 'dept'))))) $add(self::kontrollFrist($c), felt($c, 'debrief') ? 'Øvelse' : 'Kontroll', (string)felt($c, 'title', ''), '');
    foreach ((array)felt($st, 'risks', []) as $k) if (er_obj($k) && felt($k, 'reviewDate') && !felt($k, 'temp') && !in_array(felt($k, 'status'), ['Avsluttet', 'Avvist'], true) && $min(felt($k, 'owner'))) $add(felt($k, 'reviewDate'), 'Revurdering', felt($k, 'id') . ': ' . felt($k, 'title', ''), 'risk:' . felt($k, 'id'));
    foreach ((array)felt($st, 'changes', []) as $c) if (er_obj($c) && felt($c, 'plannedDate') && !in_array(felt($c, 'step'), ['Innført', 'Evaluert', 'Avvist'], true) && $min(felt($c, 'owner'))) $add(felt($c, 'plannedDate'), 'Endring', felt($c, 'id') . ': ' . felt($c, 'title', ''), 'change:' . felt($c, 'id'));
    foreach ((array)felt($st, 'revs', []) as $v) if (er_obj($v) && felt($v, 'status') === 'Planlagt' && (felt($v, 'lead') === $uid || in_array($uid, (array)felt($v, 'team', []), true))) $add(felt($v, 'date'), 'Revisjon', felt($v, 'id') . ': ' . felt($v, 'name', ''), 'rev:' . felt($v, 'id'), 'accent');
    return $out;
  }
}
