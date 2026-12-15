<?php
/* Opplæring i styringssystemet (1.103.0). Sjekker hvem som får hvilke moduler, at riktige svar aldri sendes ut, at bare riktige svar gir kvittering,
   at kvitteringene ikke kan endres uten at kjeden brytes, fornyelse og ny versjon, koblingen til kompetansekravene og tilgangen til oversikten.
   Bruk: php test/opplaering.php (kjøres av test/kjor-tester.sh mot testdatabasen). */
declare(strict_types=1);
require __DIR__ . '/../server/app/bootstrap.php';
$feil = 0;
function sjekk(bool $ok, string $hva): void { global $feil; echo $ok ? '  OK  ' : '  FEIL ', $hva, "\n"; if (!$ok) $feil++; }
function nektes(callable $f): bool { try { $f(); return false; } catch (Feil $e) { return $e->http === 403; } }
function ugyldig(callable $f): bool { try { $f(); return false; } catch (Feil $e) { return $e->http === 400; } }

/* To plasser: EASA og militær. */
$easa = 'lp-opl-easa'; $mil = 'lp-opl-mil';
foreach ([[$easa, 'Opplæring EASA', ['easa'], ['easa' => true, 'mil' => false]], [$mil, 'Opplæring militær', ['mil'], ['mil' => true]]] as [$id, $navn, $rv, $mer])
  if (!Landingsplasser::finnes($id)) Db::q('INSERT INTO landingsplasser (id, doc, updated_at) VALUES (?,?,?)', [$id, J((object)(['id' => $id, 'name' => $navn, 'regelverk' => $rv] + $mer)), naa()]);
Db::q('DELETE FROM opplaering_kvittering WHERE landingsplass_id IN (?,?)', [$easa, $mil]);
Db::q('DELETE FROM opplaering_oppsett WHERE landingsplass_id IN (?,?)', [$easa, $mil]);
Db::q('DELETE FROM opplaering_lokal WHERE landingsplass_id IN (?,?)', [$easa, $mil]);

$adm = Brukere::hent(Brukere::hentEpost('systemeier@test.no')['id']);
$ny = function (string $e, string $navn, string $rolle, array $plasser, array $funcs = []) use ($adm): array {
  if (!Brukere::hentEpost($e)) Brukeradmin::opprett($adm, (object)['email' => $e, 'name' => $navn, 'role' => $rolle, 'airportIds' => $plasser, 'funcs' => $funcs, 'henvisning' => 'Håndbok 1.3']);
  return Brukere::hent(Brukere::hentEpost($e)['id']);
};
$sm = $ny('o.sm@test.no', 'Siri Opplæring', 'mgmt', [$easa], ['smgr']);
$br = $ny('o.bruker@test.no', 'Bjørn Opplæring', 'user', [$easa]);
$led = $ny('o.leder@test.no', 'Lene Opplæring', 'user', [$easa]);
$med = $ny('o.medlem@test.no', 'Mons Opplæring', 'user', [$easa]);
$les = $ny('o.leser@test.no', 'Lise Opplæring', 'reader', [$easa]);
$milU = $ny('o.mil@test.no', 'Mia Militær', 'user', [$mil]);
$o = fn(array $a) => json_decode(json_encode($a));
SmsLager::skriv($easa, $o(['depts' => [['id' => 'd-drift', 'name' => 'Drift', 'leader' => $led['id'], 'members' => [$med['id']], 'duties' => [['id' => 'd-vakt', 'title' => 'Vakt helipad', 'holders' => [$med['id']]]]]], 'roles' => []]));

echo "== Katalogen og hvem som får hva\n";
$kat = Opplaering::katalog();
sjekk(count($kat) >= 5 && isset($kat['sms-grunnlag'], $kat['meld-fra']), 'katalogen lastes (' . count($kat) . ' moduler)');
$ids = fn(array $u, string $aid) => array_keys(Opplaering::moduler($u, $aid));
sjekk(in_array('meld-fra', $ids($br, $easa), true) && !in_array('saksflyt', $ids($br, $easa), true) && !in_array('lesetilgang', $ids($br, $easa), true), 'bruker: grunnlag og meld fra, ikke saksflyt eller lesetilgang');
sjekk(in_array('lesetilgang', $ids($les, $easa), true) && !in_array('meld-fra', $ids($les, $easa), true), 'lesetilgang: egen modul, ikke meld fra');
sjekk(in_array('saksflyt', $ids($sm, $easa), true) && in_array('risiko', $ids($sm, $easa), true), 'Safety Manager: saksflyt og risiko');
sjekk(in_array('avdelingsleder', $ids($led, $easa), true) && !in_array('avdelingsleder', $ids($med, $easa), true), 'avdelingsleder: egen modul, medlemmet ikke');

$mine = Opplaering::mine($br, $easa);
sjekk(!str_contains(J($mine), '"riktig"'), 'riktige svar sendes aldri til nettleseren');
sjekk($mine['intervall'] === 24 && $mine['easa'] === true, 'EASA: fornyelse hvert 24. måned som standard (ADR.OR.D.017(f)(1))');
sjekk(Opplaering::mine($milU, $mil)['intervall'] === 0, 'militær: ingen fornyelse før plassen setter den');
$mm = array_column($mine['moduler'], null, 'id');
sjekk($mm['meld-fra']['status']['kode'] === 'mangler' && $mm['meld-fra']['status']['tone'] === 'warn', 'ikke fullført er gul (oppgave), ikke rød');
sjekk(str_contains($mm['sms-grunnlag']['henvisning'], 'ADR.OR.D.005') && !str_contains($mm['sms-grunnlag']['henvisning'], 'FOR-2025'), 'henvisning bare for plassens profil (EASA)');
$mmM = array_column(Opplaering::mine($milU, $mil)['moduler'], null, 'id');
sjekk(str_contains($mmM['sms-grunnlag']['henvisning'], 'FOR-2025-11-25-2328') && !str_contains($mmM['sms-grunnlag']['henvisning'], 'ADR'), 'henvisning bare for plassens profil (militær)');

echo "== Tilgang\n";
sjekk(nektes(fn() => Opplaering::mine($br, $mil)), 'bruker får ikke opplæringen på en annen plass');
sjekk(nektes(fn() => Opplaering::mine($adm, $easa)), 'Driftsadministrator har ikke innsyn i plassens opplæring');
sjekk(nektes(fn() => Opplaering::oversikt($br, $easa)), 'vanlig bruker ser ikke oversikten');
sjekk(nektes(fn() => Opplaering::oversikt($les, $easa)), 'lesetilgang ser ikke oversikten');
sjekk(nektes(fn() => Opplaering::fullfor($br, $easa, 'saksflyt', $o(['q1' => 0]), 'portal')), 'bruker kan ikke fullføre en modul som ikke gjelder for henne');
sjekk(ugyldig(fn() => Opplaering::fullfor($br, $easa, 'meld-fra', $o(['q1' => 1]), 'portal')), 'alle spørsmålene må besvares');
sjekk(ugyldig(fn() => Opplaering::fullfor($br, $easa, 'meld-fra', $o(['q1' => 1]), 'fax')), 'ukjent kanal avvises');
sjekk(nektes(fn() => Opplaering::settOppsett($br, $easa, 12, [])), 'bruker endrer ikke oppsettet');
/* Rollemodellen 14.12.2026: opplæringslederen (Training Manager) styrer opplæringen sammen med Safety Manager. */
$trm = $ny('o.trm@test.no', 'Tora Opplæring', 'mgmt', [$easa], ['trm']);
sjekk(Opplaering::settOppsett($trm, $easa, 24, [])['intervall'] === 24, 'opplæringslederen endrer oppsettet for opplæringen');
/* Rollemodellen 14.12.2026: rollen som funksjon på plassen gir oppgavene til rollen. De utpekte lederne ser alle saker, tjenestelederne ikke. */
$opsU = $ny('o.ops@test.no', 'Olav Opplæring', 'mgmt', [$easa], ['ops']); $lbrU = $ny('o.lbr@test.no', 'Liv Opplæring', 'mgmt', [$easa], ['lbr']); $regE = SmsLager::les($easa);
sjekk(Innsyn::serAlt($opsU, $easa, $regE) && Innsyn::meg('r:c-ops', $opsU, $easa, $regE) && !Innsyn::meg('r:c-mnt', $opsU, $easa, $regE), 'leder for operative tjenester ser alle saker og har oppgavene til rollen, ikke til vedlikehold');
sjekk(!Innsyn::serAlt($lbrU, $easa, $regE) && Innsyn::meg('r:c-lbr', $lbrU, $easa, $regE), 'leder for brann og redning har sine oppgaver, men ser ikke alle saker');
sjekk(!Innsyn::serAlt($trm, $easa, $regE) && Innsyn::meg('r:c-trm', $trm, $easa, $regE), 'opplæringslederen har sine oppgaver, men ser ikke alle saker');
sjekk(ugyldig(fn() => Opplaering::settOppsett($sm, $easa, 36, [])), 'EASA: intervallet kan ikke være over 24 måneder');

echo "== Fullføring og kvittering\n";
$svar = function (string $modul, bool $riktig) use ($kat, $o) { $s = []; foreach ($kat[$modul]['sporsmal'] as $q) $s[$q['id']] = $riktig ? $q['riktig'] : ($q['riktig'] + 1) % count($q['valg']); return $o($s); };
$r = Opplaering::fullfor($br, $easa, 'meld-fra', $svar('meld-fra', false), 'app');
sjekk($r['bestatt'] === false && count($r['feil']) === count($kat['meld-fra']['sporsmal']) && !isset($r['riktig']), 'feil svar: ikke bestått, viser hvilke spørsmål, ikke fasiten');
sjekk((int)Db::verdi('SELECT COUNT(*) FROM opplaering_kvittering WHERE bruker_id=?', [$br['id']]) === 0, 'feil svar gir ingen kvittering');
$r = Opplaering::fullfor($br, $easa, 'meld-fra', $svar('meld-fra', true), 'app');
sjekk($r['bestatt'] === true && is_string($r['kvittering']), 'riktige svar gir kvittering');
$kv = Opplaering::kvittering($br, $r['kvittering']);
sjekk($kv['navn'] === 'Bjørn Opplæring' && $kv['kanal'] === 'app' && $kv['forsok'] >= 1 && $kv['kjede'] === true, 'kvitteringen viser navn, kanal, ett mislykket forsøk og hel kjede');
sjekk(Opplaering::kvittering($sm, $r['kvittering'])['id'] === $r['kvittering'], 'Safety Manager ser kvitteringen');
sjekk(nektes(fn() => Opplaering::kvittering($med, $r['kvittering'])), 'en kollega ser ikke kvitteringen');
sjekk(nektes(fn() => Opplaering::kvittering($milU, $r['kvittering'])), 'en bruker på en annen plass ser ikke kvitteringen');
$mm = array_column(Opplaering::mine($br, $easa)['moduler'], null, 'id');
sjekk($mm['meld-fra']['status']['kode'] === 'ok' && $mm['meld-fra']['status']['utloper'] === (new DateTime(idag()))->modify('+24 months')->format('Y-m-d'), 'fullført, utløper om 24 måneder');

echo "== Koblingen til kompetansekravene\n";
$k = (array)Opplaering::mine($br, $easa)['krav'];
sjekk(isset($k['kp-sms']) && $k['kp-sms']['fullfort'] === false && $k['kp-sms']['ferdige'] === 1, 'kp-sms er ikke oppfylt før alle modulene er fullført');
foreach (['sms-grunnlag', 'oppgaver'] as $m) Opplaering::fullfor($br, $easa, $m, $svar($m, true), 'portal');
$k = (array)Opplaering::mine($br, $easa)['krav'];
sjekk($k['kp-sms']['fullfort'] === true && $k['kp-sms']['dato'] === idag() && $k['kp-sms']['utloper'] !== null, 'kp-sms er oppfylt når alle modulene som er koblet til kravet, er fullført');
Opplaering::settOppsett($sm, $easa, 24, [], ['q-lokal']);
$k = (array)Opplaering::mine($br, $easa)['krav'];
sjekk(isset($k['q-lokal']) && $k['q-lokal']['fullfort'] === false, 'et lokalt krav i oppsettet krever hele opplæringen (også appen)');

echo "== Oversikten\n";
$ov = Opplaering::oversikt($sm, $easa);
$navn = array_column($ov['personer'], 'navn');
sjekk(in_array('Bjørn Opplæring', $navn, true) && in_array('Lise Opplæring', $navn, true) && !in_array('Mia Militær', $navn, true), 'Safety Manager ser alle på plassen, ingen fra andre plasser');
sjekk($ov['kjede']['ok'] === true && $ov['kjede']['antall'] === 3, 'kjeden er hel (3 kvitteringer)');
$ovL = Opplaering::oversikt($led, $easa);
sjekk(array_column($ovL['personer'], 'navn') === ['Lene Opplæring', 'Mons Opplæring'] && $ovL['kjede'] === null, 'avdelingslederen ser bare egen avdeling (seg selv og medlemmet)');
sjekk(nektes(fn() => Opplaering::historikk($med, $easa, $br['id'])), 'en kollega ser ikke historikken til andre');
sjekk(count(Opplaering::historikk($sm, $easa, $br['id'])) === 3, 'Safety Manager ser historikken');

echo "== Fornyelse og ny versjon\n";
$m = $kat['meld-fra'];
$st = Opplaering::status($m, [['id' => 'a', 'versjon' => 1, 'dato' => '2024-01-10']], 24);
sjekk($st['kode'] === 'ok' && $st['utloper'] === '2026-01-10' || $st['kode'] === 'utlopt', 'utløp 24 måneder etter');
sjekk(Opplaering::status($m, [['id' => 'a', 'versjon' => 1, 'dato' => '2020-01-10']], 24)['tone'] === 'crit', 'utløpt er rød');
$st = Opplaering::status($m, [['id' => 'a', 'versjon' => 1, 'dato' => '2024-01-10'], ['id' => 'b', 'versjon' => 1, 'dato' => '2025-11-20']], 24);
sjekk($st['utloper'] === '2028-01-10', 'fornyelse de siste tre kalendermånedene gir nytt intervall fra utløpsdatoen (' . $st['utloper'] . ')');
$st = Opplaering::status($m, [['id' => 'a', 'versjon' => 1, 'dato' => '2024-01-10'], ['id' => 'b', 'versjon' => 1, 'dato' => '2025-09-20']], 24);
sjekk($st['utloper'] === '2027-09-20', 'fornyelse før vinduet regnes fra datoen (' . $st['utloper'] . ')');
$m2 = $m; $m2['versjon'] = 2; $m2['kreverVersjon'] = 2;
sjekk(Opplaering::status($m2, [['id' => 'a', 'versjon' => 1, 'dato' => idag()]], 0)['kode'] === 'ny', 'ny versjon som krever ny gjennomgang: må tas på nytt');
$m2['kreverVersjon'] = 1;
sjekk(Opplaering::status($m2, [['id' => 'a', 'versjon' => 1, 'dato' => idag()]], 0)['kode'] === 'ok', 'ny versjon uten krav: eldre kvittering gjelder');

echo "== Lokale opplæringer (for eksempel vaktfunksjon på helipad)\n";
$lok = $o(['tittel' => 'Vaktfunksjon på helipad', 'innhold' => 'Slik overtar du vakten.', 'gjelder' => ['duty:d-vakt'], 'krav' => ['q-vakt'],
  'sporsmal' => [['tekst' => 'Hva sjekker du først?', 'valg' => ['Vindpølsen', 'Kaffen'], 'riktig' => 0], ['tekst' => 'Hvem varsler du?', 'valg' => ['Ingen', 'Vaktleder'], 'riktig' => 1]]]);
sjekk(nektes(fn() => Opplaering::lagreLokal($br, $easa, $lok)), 'bruker lager ikke lokale opplæringer');
sjekk(ugyldig(fn() => Opplaering::lagreLokal($sm, $easa, $o(['tittel' => 'Uten spørsmål', 'gjelder' => ['alle'], 'sporsmal' => []]))), 'en lokal opplæring må ha kontrollspørsmål');
sjekk(ugyldig(fn() => Opplaering::lagreLokal($sm, $easa, $o(['tittel' => 'X', 'gjelder' => ['alle'], 'videoRef' => 'finnes-ikke', 'sporsmal' => [['tekst' => 'Q', 'valg' => ['a', 'b'], 'riktig' => 0]]]))), 'videoen må finnes på plassen');
$l = Opplaering::lagreLokal($sm, $easa, $lok);
sjekk(str_starts_with($l['id'], 'lok-') && $l['versjon'] === 1, 'Safety Manager lager en lokal opplæring');
sjekk(in_array($l['id'], $ids($med, $easa), true) && !in_array($l['id'], $ids($br, $easa), true), 'den gjelder bare for de som har rollen i SMS');
sjekk(!str_contains(J(Opplaering::mine($med, $easa)), '"riktig"') && Opplaering::lokaleRediger($sm, $easa)[0]['sporsmal'][1]['riktig'] === 1, 'riktige svar bare til Safety Manager som redigerer');
sjekk(nektes(fn() => Opplaering::lokaleRediger($med, $easa)), 'andre får ikke de riktige svarene');
$r = Opplaering::fullfor($med, $easa, $l['id'], $o(['q1' => 0, 'q2' => 1]), 'app');
$k = (array)Opplaering::mine($med, $easa)['krav'];
sjekk($r['bestatt'] && $k['q-vakt']['fullfort'] === true, 'bestått lokal opplæring oppfyller det lokale kravet (q-vakt)');
$l2 = Opplaering::lagreLokal($sm, $easa, (object)(['id' => $l['id'], 'kreverNy' => true, 'innhold' => 'Ny prosedyre for overtakelse.'] + (array)$lok));
$mm = array_column(Opplaering::mine($med, $easa)['moduler'], null, 'id');
sjekk($l2['versjon'] === 2 && $mm[$l['id']]['status']['kode'] === 'ny', 'endret innhold med krav om ny gjennomgang: må tas på nytt');
Opplaering::lagreLokal($sm, $easa, (object)(['id' => $l['id'], 'arkivert' => true, 'innhold' => 'Ny prosedyre for overtakelse.'] + (array)$lok));
sjekk(!in_array($l['id'], $ids($med, $easa), true) && Opplaering::kvittering($med, $r['kvittering'])['tittel'] === 'Vaktfunksjon på helipad', 'arkivert: gjelder ikke lenger, men kvitteringen står');

echo "== Vakten (advarsel, ikke stopp)\n";
$v = Opplaering::lagreLokal($sm, $easa, $o(['tittel' => 'Vaktinstruks', 'gjelder' => ['duty:d-vakt'], 'vakt' => true, 'sporsmal' => [['tekst' => 'Q', 'valg' => ['a', 'b'], 'riktig' => 1]]]));
sjekk(Opplaering::vakt($med, $easa, false)['mangler'] === ['Vaktinstruks'], 'vakten: opplæringen som mangler, vises');
sjekk(Opplaering::vakt($br, $easa, false)['mangler'] === [], 'vakten: ingen advarsel for den som ikke har rollen');
$for = count((array)felt(Register::data('sms', $easa), 'tasks', []));
$stopp = false; try { Opplaering::vakt($med, $easa, true); } catch (Feil $e) { $stopp = $e->kode === 'krever_overstyring' && $e->http === 409; }
sjekk($stopp && count((array)felt(Register::data('sms', $easa), 'tasks', [])) === $for, 'start likevel uten begrunnelse: stoppes, ingenting lagres (1.105.0)');
$r = Opplaering::vakt($med, $easa, true, 'Eneste tilgjengelige vakt i natt, instruks gitt muntlig.');
$tasks = (array)felt(Register::data('sms', $easa), 'tasks', []); $siste = end($tasks);
sjekk(!empty($r['logget']) && count($tasks) === $for + 1 && $siste->owner === 'f:smgr' && str_contains($siste->text, 'Mons Opplæring') && !empty($r['overstyring']), 'start likevel med begrunnelse: logges som overstyring, og Safety Manager får en oppgave');
Opplaering::fullfor($med, $easa, $v['id'], $o(['q1' => 1]), 'app');
sjekk(Opplaering::vakt($med, $easa, false)['mangler'] === [], 'bestått: ingen advarsel');
sjekk(nektes(fn() => Opplaering::vakt($les, $easa, false)), 'lesetilgang kan ikke starte vakten');

echo "== Kjeden, eksport, innsyn og anonymisering\n";
$e = Opplaering::eksport($easa);
sjekk(count($e['kvitteringer']) === 5 && $e['kvitteringer'][1]['forrigeHash'] === $e['kvitteringer'][0]['hash'], 'eksporten har kvitteringene med kjeden');
sjekk(count(Opplaering::mineKvitteringer($br['id'])) === 3, 'innsyn: mine kvitteringer');
Opplaering::anonymiser($br['id'], 'Tidligere ansatt');
sjekk(Opplaering::sjekkKjede($easa)['ok'] === true && Db::verdi('SELECT COUNT(*) FROM opplaering_kvittering WHERE bruker_navn=?', ['Tidligere ansatt']) == 3, 'anonymisering bytter navnet, og kjeden holder');
Db::q('UPDATE opplaering_kvittering SET dato=? WHERE bruker_id=? ORDER BY nr LIMIT 1', ['2020-01-01', $br['id']]);
sjekk(Opplaering::sjekkKjede($easa)['ok'] === false, 'endret dato i databasen bryter kjeden');

echo $feil ? "\nOpplæring: $feil FEIL\n" : "\nOpplæring: alle tester bestått\n";
exit($feil ? 1 : 0);
