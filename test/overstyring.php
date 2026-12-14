<?php
/* Bevisst overstyring (1.105.0). Sjekker at reglene stopper uten begrunnelse og at ingenting da lagres, at overstyringen lagres med logg og oppgave,
   at stemplene settes på serveren, at en regel kan gjøres om til sperre, tilgangen til rapporten og vurderingen.
   Bruk: php test/overstyring.php (kjøres av test/kjor-tester.sh mot testdatabasen). */
declare(strict_types=1);
require __DIR__ . '/../server/app/bootstrap.php';
$feil = 0;
function sjekk(bool $ok, string $hva): void { global $feil; echo $ok ? '  OK  ' : '  FEIL ', $hva, "\n"; if (!$ok) $feil++; }
function kode(callable $f): string { try { $f(); return 'ok'; } catch (Feil $e) { return $e->kode; } }
function nektes(callable $f): bool { try { $f(); return false; } catch (Feil $e) { return $e->http === 403; } }

$aid = 'lp-ov-easa'; $mil = 'lp-ov-mil';
foreach ([[$aid, 'Overstyring EASA', ['easa'], ['easa' => true, 'mil' => false]], [$mil, 'Overstyring militær', ['mil'], ['mil' => true]]] as [$id, $navn, $rv, $mer])
  if (!Landingsplasser::finnes($id)) Db::q('INSERT INTO landingsplasser (id, doc, updated_at) VALUES (?,?,?)', [$id, J((object)(['id' => $id, 'name' => $navn, 'regelverk' => $rv] + $mer)), naa()]);
Db::q('DELETE FROM overstyring WHERE landingsplass_id IN (?,?)', [$aid, $mil]);
Db::q('DELETE FROM overstyring_oppsett WHERE landingsplass_id IN (?,?)', [$aid, $mil]);

$adm = Brukere::hent(Brukere::hentEpost('systemeier@test.no')['id']);
$ny = function (string $e, string $navn, string $rolle, array $plasser, array $funcs = []) use ($adm): array {
  if (!Brukere::hentEpost($e)) Brukeradmin::opprett($adm, (object)['email' => $e, 'name' => $navn, 'role' => $rolle, 'airportIds' => $plasser, 'funcs' => $funcs, 'henvisning' => 'Håndbok 1.3']);
  return Brukere::hent(Brukere::hentEpost($e)['id']);
};
$sm = $ny('ov.sm@test.no', 'Sara Overstyring', 'mgmt', [$aid], ['smgr']);
$am = $ny('ov.am@test.no', 'Arne Overstyring', 'mgmt', [$aid], ['am']);
$br = $ny('ov.bruker@test.no', 'Bente Overstyring', 'user', [$aid]);
$les = $ny('ov.leser@test.no', 'Leif Overstyring', 'reader', [$aid]);
$milU = $ny('ov.mil@test.no', 'Mari Overstyring', 'user', [$mil]);
$o = fn($a) => json_decode(json_encode($a));
$sett = fn(array $keys) => $o(['v' => 1, 'keys' => array_map(fn($v) => ['t' => 'set', 'v' => $v], $keys)]);
$reg = fn() => Register::data('sms', $aid, true);
$rader = fn() => (int)Db::verdi('SELECT COUNT(*) FROM overstyring WHERE landingsplass_id=?', [$aid]);
$oppg = fn() => array_values(array_filter((array)felt(Register::data('sms', $aid, true), 'tasks', []), fn($t) => felt(felt($t, 'src'), 'ov')));

/* Registeret første gang: en rolle som krever brøytekurs (gyldig 12 måneder), og avdelingen der rollen gis. */
$roller = [['id' => 'r-broyt', 'title' => 'Brøyteleder', 'reqs' => [['id' => 'q-broyt', 'name' => 'Brøytekurs', 'validMonths' => 12], ['id' => 'q-valg', 'name' => 'Valgfritt kurs', 'required' => false]]]];
$avd = fn(array $holders, $exc = null) => [['id' => 'd-drift', 'name' => 'Drift', 'leader' => $sm['id'], 'members' => [$br['id']],
  'duties' => [array_filter(['id' => 'r-broyt', 'title' => 'Brøyteleder', 'holders' => $holders, 'exc' => $exc], fn($v) => $v !== null)]]];
Db::q('DELETE FROM sms_register WHERE landingsplass_id=?', [$aid]);
foreach (['sms_plass', 'sms_poster'] as $t) Db::q("DELETE FROM $t WHERE landingsplass_id=?", [$aid]);
Sms::endre($sm, $aid, $sett(['roles' => $roller, 'depts' => $avd([]), 'comps' => [], 'tasks' => [], 'reports' => [['id' => 'S-1', 'title' => 'Sak', 'status' => 'Tiltak', 'capa' => [['id' => 'c1', 'action' => 'Merk kjørefeltet', 'status' => 'Åpen'], ['id' => 'c2', 'action' => 'Ny skilting', 'status' => 'Åpen']]]]]), false);

echo "== Rolle uten kompetanse (område 1)\n";
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['depts' => $avd([$br['id']])]), false)) === 'krever_overstyring', 'rolle gitt uten kompetanse og uten begrunnelse: stoppes (409)');
sjekk(felt($reg()->depts[0]->duties[0], 'holders') === [] && $rader() === 0, 'ingenting lagres når handlingen stoppes');
$kort = [$br['id'] => ['why' => '   ', 'until' => idag(30)]];
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['depts' => $avd([$br['id']], $kort)]), false)) === 'krever_overstyring', 'begrunnelse med bare mellomrom: stoppes');
$gml = [$br['id'] => ['why' => 'Ingen andre med kurs denne helgen, går sammen med erfaren brøyter.', 'until' => idag(-1)]];
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['depts' => $avd([$br['id']], $gml)]), false)) === 'krever_overstyring', 'unntak som allerede er utløpt: stoppes');
$god = [$br['id'] => ['why' => 'Ingen andre med kurs denne helgen, går sammen med erfaren brøyter.', 'until' => idag(30), 'by' => 'Falskt navn']];
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['depts' => $avd([$br['id']], $god)]), false)) === 'ok', 'med begrunnelse og sluttdato: lagres');
$e = $reg()->depts[0]->duties[0]->exc->{$br['id']};
sjekk($e->by === 'Sara Overstyring' && $e->byId === $sm['id'] && str_starts_with((string)$e->ovId, 'OV-') && $e->missing === ['Brøytekurs (mangler)'], 'serveren stempler hvem, når og hva som mangler (navnet fra nettleseren gjelder ikke)');
$r = Db::rad('SELECT * FROM overstyring WHERE id=?', [$e->ovId]);
sjekk($r && $r['regel'] === 'kompetanse.rolle' && $r['bruker_id'] === $sm['id'] && $r['henvisning'] === 'ADR.OR.D.017' && str_contains($r['hva'], 'Bente Overstyring'), 'overstyringen lagres med regel, hvem, hva og henvisning for profilen');
$t = $oppg();
sjekk(count($t) === 1 && $t[0]->owner === 'f:am' && $t[0]->due === idag(7) && str_contains($t[0]->text, 'Ingen andre med kurs'), 'Safety Manager overstyrte: oppgaven går til Accountable Manager (EASA), frist 7 dager');
sjekk((int)Db::verdi("SELECT COUNT(*) FROM logg WHERE handling='overstyring.kompetanse.rolle' AND dok_id=?", [$aid]) >= 1, 'overstyringen føres i loggen');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['depts' => $avd([$br['id']], $god), 'tasks' => (array)felt($reg(), 'tasks', [])]), false)) === 'ok' && $rader() === 1, 'samme unntak lagret på nytt: ingen ny overstyring');

/* Gyldig kurs: ingen overstyring. Utløpt kurs: overstyring. */
$comps = [['id' => $am['id'] . ':q-broyt', 'user' => $am['id'], 'req' => 'q-broyt', 'date' => idag(-30)]];
Sms::endre($sm, $aid, $sett(['comps' => $comps]), false);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['depts' => $avd([$br['id'], $am['id']], $god)]), false)) === 'ok' && $rader() === 1, 'person med gyldig kurs: ingen overstyring');
$comps[] = ['id' => $sm['id'] . ':q-broyt', 'user' => $sm['id'], 'req' => 'q-broyt', 'date' => idag(-400)];
Sms::endre($sm, $aid, $sett(['comps' => $comps]), false);
sjekk(Overstyring::kompetanseMangler($reg(), $aid, $sm['id'], 'r-broyt') === ['Brøytekurs (utløpt)'], 'kurs eldre enn gyldigheten (12 måneder) er utløpt');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['depts' => $avd([$br['id'], $am['id'], $sm['id']], $god)]), false)) === 'krever_overstyring', 'utløpt kurs: krever begrunnelse');
$comps[1]['due'] = idag(10); $comps[1]['date'] = '';
Sms::endre($sm, $aid, $sett(['comps' => $comps]), false);
sjekk(Overstyring::kompetanseMangler($reg(), $aid, $sm['id'], 'r-broyt') === [], 'oppfølging med frist som ikke er passert (1.102.0): ikke en mangel');

echo "== Samme person fullfører og verifiserer (område 2)\n";
$saker = function (array $endr) use ($reg) { $r = kopi($reg()->reports); foreach ($r[0]->capa as $c) if (isset($endr[$c->id])) foreach ($endr[$c->id] as $k => $v) $c->$k = $v; return $r; };
Sms::endre($sm, $aid, $sett(['reports' => $saker(['c1' => ['status' => 'Fullført', 'doneById' => $am['id']]])]), false);
sjekk($reg()->reports[0]->capa[0]->doneById === $sm['id'], 'hvem som fullførte, stemples på serveren (ikke fra nettleseren)');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $saker(['c1' => ['status' => 'Verifisert']])]), false)) === 'krever_overstyring', 'verifiserer eget tiltak uten begrunnelse: stoppes');
sjekk($reg()->reports[0]->capa[0]->status === 'Fullført', 'tiltaket er fortsatt Fullført');
$why = ['why' => 'Liten plass, ingen andre i ledelsen er på jobb før neste måned.'];
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $saker(['c1' => ['status' => 'Verifisert', 'ov' => $why]])]), false)) === 'ok', 'med begrunnelse: lagres');
$c = $reg()->reports[0]->capa[0];
sjekk($c->verById === $sm['id'] && str_starts_with((string)$c->ovId, 'OV-') && $c->ov->by === 'Sara Overstyring', 'verifiseringen og overstyringen stemples');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $saker(['c2' => ['status' => 'Verifisert']])]), false)) === 'krever_overstyring', 'rett fra Åpen til Verifisert av samme person: krever begrunnelse');
$rp = $saker(['c2' => ['status' => 'Fullført']]); /* andre enn Safety Manager endrer saker med arr, ikke set */
Sms::endre($am, $aid, $o(['v' => 1, 'keys' => ['reports' => ['t' => 'arr', 'id' => 'id', 'up' => $rp, 'rm' => [], 'nw' => [], 'order' => ['S-1']]]]), false);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $saker(['c2' => ['status' => 'Verifisert']])]), false)) === 'ok' && $reg()->reports[0]->capa[1]->doneById === $am['id'], 'en annen fullførte: verifiseres uten overstyring');
sjekk($rader() === 2, 'to overstyringer så langt');

echo "== Sperre\n";
sjekk(nektes(fn() => Overstyring::settOppsett($br, $aid, ['fireoyne.tiltak'])), 'bruker kan ikke gjøre en regel om til sperre');
sjekk(kode(fn() => Overstyring::settOppsett($sm, $aid, ['finnes-ikke'])) === 'invalid', 'ukjent regel avvises');
Overstyring::settOppsett($sm, $aid, ['fireoyne.tiltak']);
Sms::endre($sm, $aid, $sett(['reports' => $saker(['c2' => ['status' => 'Åpen']])]), false);
Sms::endre($sm, $aid, $sett(['reports' => $saker(['c2' => ['status' => 'Fullført']])]), false);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $saker(['c2' => ['status' => 'Verifisert', 'ov' => $why]])]), false)) === 'sperret', 'regel satt som sperre: kan ikke overstyres, selv med begrunnelse');
Overstyring::settOppsett($sm, $aid, []);

echo "== Rapporten og tilgang\n";
$l = Overstyring::liste($sm, $aid);
sjekk(count($l['rader']) === 2 && $l['alle'] && $l['styrer'] && count($l['regler']) === count(Overstyring::REGLER), 'Safety Manager ser alle overstyringene og reglene');
sjekk(count(Overstyring::liste($les, $aid)['rader']) === 2 && !Overstyring::liste($les, $aid)['kanVurdere'], 'lesetilgang ser rapporten, men kan ikke vurdere');
sjekk(count(Overstyring::liste($br, $aid)['rader']) === 0 && !Overstyring::liste($br, $aid)['alle'], 'bruker ser bare sine egne');
sjekk(nektes(fn() => Overstyring::liste($milU, $aid)), 'bruker på en annen plass får ingenting');
sjekk(nektes(fn() => Overstyring::liste($adm, $aid)), 'Master Admin har ikke innsyn i plassens overstyringer');

echo "== Vurdering\n";
$id = $l['rader'][0]['id'];
sjekk(nektes(fn() => Overstyring::vurder($sm, $aid, $id, 'godtatt', '')), 'ingen vurderer sin egen overstyring');
sjekk(nektes(fn() => Overstyring::vurder($br, $aid, $id, 'godtatt', '')), 'bruker kan ikke vurdere');
sjekk(kode(fn() => Overstyring::vurder($am, $aid, $id, 'oppfolging', '')) === 'invalid', 'Følg opp krever en merknad');
Overstyring::vurder($am, $aid, $id, 'godtatt', 'Greit, kurset er bestilt.');
$v = array_column(Overstyring::liste($sm, $aid)['rader'], null, 'id')[$id]['vurdering'];
sjekk($v['utfall'] === 'godtatt' && $v['av'] === 'Arne Overstyring', 'vurderingen lagres med navn');
$ferdig = array_filter($oppg(), fn($t) => $t->src->ov === $id);
sjekk(count($ferdig) === 1 && reset($ferdig)->done === true, 'oppgaven i SMS settes som utført');
sjekk(kode(fn() => Overstyring::vurder($am, $aid, $id, 'godtatt', '')) === 'conflict', 'en vurdert overstyring vurderes ikke på nytt');

echo "== Eksport, innsyn og anonymisering\n";
sjekk(count(Overstyring::eksport($aid)['rader']) === 2, 'eksporten av plassen har overstyringene');
sjekk(count(Overstyring::mine($sm['id'])) === 2, 'innsyn: egne overstyringer er med');
sjekk(Overstyring::anonymiser($sm['id'], 'Slettet bruker') === 2 && Db::verdi('SELECT COUNT(*) FROM overstyring WHERE bruker_navn=?', ['Sara Overstyring']) == 0, 'anonymisering bytter navnet, begrunnelsen står');

echo $feil ? "Overstyring: $feil FEIL\n" : "Overstyring: alle tester bestått\n";
exit($feil ? 1 : 0);
