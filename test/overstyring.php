<?php
/* Bevisst overstyring (1.105.0, område 3, 4 og 6 fra 1.108.0, område 5, 7 og 8 fra 1.109.0, utstyr fra 1.110.0). Sjekker at reglene stopper uten begrunnelse og at ingenting da lagres, at overstyringen lagres med logg og oppgave,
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
sjekk(nektes(fn() => Overstyring::liste($adm, $aid)), 'Driftsadministrator har ikke innsyn i plassens overstyringer');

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

echo "== Saker: lukking (område 4)\n";
$fra = $rader();
$sak = fn(string $id, array $mer = []) => array_merge(['id' => $id, 'title' => 'Sak ' . $id, 'status' => 'Til lukking', 'capa' => [['id' => $id . '-c', 'action' => 'Tiltak ' . $id, 'status' => 'Fullført']], 'cause' => '', 'causeGroups' => [], 'evaluation' => ''], $mer);
$medSak = function (array $ny) use ($reg) { $l = array_values(array_filter((array)kopi($reg()->reports), fn($r) => !in_array($r->id, array_column($ny, 'id'), true))); foreach ($ny as $r) $l[] = json_decode(json_encode($r)); return $l; };
$hent = fn(string $id) => current(array_filter((array)$reg()->reports, fn($r) => $r->id === $id));
Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-2'), $sak('S-3'), $sak('S-5', ['source' => 'Tilsyn fra myndigheten']), $sak('S-6', ['type' => 'Forbedringsforslag', 'status' => 'Til lukking']),
  $sak('S-7', ['cause' => 'Manglende merking', 'causeGroups' => ['prosedyre'], 'evaluation' => 'Virket.', 'capa' => [['id' => 'S-7-c', 'action' => 'Merk', 'status' => 'Verifisert', 'ov' => ['why' => 'Gjort og kontrollert av Safety Manager alene.']]]])])]), false);
sjekk($rader() === $fra + 1, 'nye saker som opprettes, gir ingen overstyring for lukking (bare fire øyne for tiltaket som er verifisert)');
$fra = $rader();
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-2', ['status' => 'Lukket'])])]), false)) === 'krever_overstyring', 'lukking uten årsak, verifiserte tiltak og effekt: stoppes');
sjekk($hent('S-2')->status === 'Til lukking' && $rader() === $fra, 'saken er ikke lukket, og ingenting er lagret');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-2', ['status' => 'Lukket', 'closeOv' => ['why' => 'Lukkes nå. Nytt tiltak følges opp i S-9.']])])]), false)) === 'ok', 'med begrunnelse: saken lukkes');
$r2 = $hent('S-2'); $ov = Db::rad('SELECT * FROM overstyring WHERE id=?', [(string)felt($r2->closeOv, 'ovId')]);
sjekk($r2->status === 'Lukket' && $r2->closeOv->by === 'Sara Overstyring' && count($r2->closeOv->missing) === 3, 'lukkingen og overstyringen stemples på saken, med det som manglet');
sjekk($ov && $ov['regel'] === 'sak.lukking' && $ov['henvisning'] === 'ADR.OR.D.005(b)(5)' && str_contains($ov['hva'], 'Årsaken er ikke registrert'), 'overstyringen lagres med regel og henvisning (EAR)');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-3', ['status' => 'Lukket', 'closeOv' => ['why' => 'Gammel begrunnelse', 'by' => 'X', 'at' => '2026-01-01']])])]), false)) === 'krever_overstyring', 'et stempel fra før gjelder ikke som ny begrunnelse');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-5', ['source' => 'Tilsyn fra myndigheten', 'status' => 'Lukket', 'closeOv' => ['why' => 'Vi vil lukke den.']])])]), false)) === 'sperret', 'sak fra myndigheten uten lukkedato: sperre, også med begrunnelse');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-6', ['type' => 'Forbedringsforslag', 'status' => 'Lukket'])])]), false)) === 'ok', 'forbedringsforslag: ingen regel');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-7', ['cause' => 'Manglende merking', 'causeGroups' => ['prosedyre'], 'evaluation' => 'Virket.', 'capa' => (array)kopi($hent('S-7')->capa), 'status' => 'Lukket'])])]), false)) === 'ok' && $rader() === $fra + 1, 'ferdig behandlet sak: lukkes uten overstyring');

echo "== Saker: frist flyttet tredje gang (område 4)\n";
$fra = $rader();
$fr = fn(string $due, array $log = [], array $mer = []) => $sak('S-8', ['status' => 'Tiltak', 'capa' => [array_merge(['id' => 'S-8-c', 'action' => 'Bytt lyskilde', 'status' => 'Åpen', 'due' => $due, 'dueLog' => $log], $mer)]]);
$l1 = [['from' => idag(10), 'to' => idag(20), 'why' => 'Deler forsinket']];
Sms::endre($sm, $aid, $sett(['reports' => $medSak([$fr(idag(10))])]), false);
Sms::endre($sm, $aid, $sett(['reports' => $medSak([$fr(idag(20), $l1)])]), false);
$l2 = array_merge($l1, [['from' => idag(20), 'to' => idag(30), 'why' => 'Fortsatt forsinket']]);
Sms::endre($sm, $aid, $sett(['reports' => $medSak([$fr(idag(30), $l2, ['dueN' => 0])])]), false);
sjekk($hent('S-8')->capa[0]->dueN === 2 && $rader() === $fra, 'første og andre flytting: telles på serveren (dueN fra nettleseren gjelder ikke)');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$fr(idag(40), $l2)])]), false)) === 'krever_overstyring', 'tredje flytting uten begrunnelse i historikken: stoppes');
$l3 = array_merge($l2, [['from' => idag(30), 'to' => idag(40), 'why' => 'Leverandøren har gått konkurs. Ny bestilling er sendt.']]);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$fr(idag(40), $l3)])]), false)) === 'ok', 'tredje flytting med begrunnelse: lagres');
$c8 = $hent('S-8')->capa[0];
sjekk($c8->dueN === 3 && $c8->dueOv->n === 3 && str_contains($c8->dueOv->why, 'konkurs') && $rader() === $fra + 1, 'overstyringen stemples på tiltaket');
sjekk(Db::verdi('SELECT regel FROM overstyring WHERE id=?', [$c8->dueOv->ovId]) === 'sak.frist', 'overstyringen har regelen sak.frist');

echo "== Risiko: tiltak verifisert uten sjekket virkning (område 3)\n";
$fra = $rader();
$risk = fn(array $ctrls, string $effect = '') => [['id' => 'RA-1', 'title' => 'Ny taksebane', 'status' => 'Utkast', 'monitoring' => ['effect' => $effect], 'hazards' => [['id' => 'h1', 'hazard' => 'Inntrenging', 'controls' => $ctrls]]]];
$k = fn(string $id, string $st, array $mer = []) => array_merge(['id' => $id, 'text' => 'Tiltak ' . $id, 'status' => $st], $mer);
Sms::endre($sm, $aid, $sett(['risks' => $risk([$k('k1', 'Verifisert'), $k('k2', 'Valgt')])]), false);
sjekk($rader() === $fra, 'ny risikovurdering (for eksempel en kopi): ingen overstyring');
Sms::endre($sm, $aid, $sett(['risks' => $risk([$k('k1', 'Verifisert'), $k('k2', 'Valgt'), $k('k3', 'Implementert')])]), false);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['risks' => $risk([$k('k1', 'Verifisert'), $k('k2', 'Verifisert'), $k('k3', 'Implementert')])]), false)) === 'krever_overstyring', 'fra Valgt til Verifisert uten plan for effekt: stoppes');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['risks' => $risk([$k('k1', 'Verifisert'), $k('k2', 'Verifisert', ['ov' => ['why' => 'Kontrollert på stedet i dag.']]), $k('k3', 'Implementert')])]), false)) === 'ok', 'med begrunnelse: lagres');
$kk = $reg()->risks[0]->hazards[0]->controls[1];
sjekk(str_starts_with((string)$kk->ovId, 'OV-') && $kk->ov->by === 'Sara Overstyring' && $rader() === $fra + 1, 'overstyringen stemples på tiltaket');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['risks' => $risk([$k('k1', 'Verifisert'), $k('k2', 'Verifisert'), $k('k3', 'Verifisert')], 'Månedlig gjennomgang av hendelser')]), false)) === 'ok' && $rader() === $fra + 1, 'fra Implementert til Verifisert med plan for effekt: ingen overstyring');

echo "== Endringer: satt i drift for tidlig (område 6)\n";
/* Aksepten av risikovurderingen har egne regler (Signatur). Her settes den rett i registeret. */
$g = $reg(); $g->risks[0]->status = 'Akseptert'; Register::lagre('sms', $aid, $g);
$fra = $rader();
$en = fn(string $id, string $step, array $mer = []) => array_merge(['id' => $id, 'title' => 'Endring ' . $id, 'step' => $step, 'ormId' => 'RA-1', 'docs' => [], 'workIds' => []], $mer);
/* Godkjenningen av endringen har egne regler (Signatur, toppleder). Endringene legges rett i registeret som godkjent. */
$g = $reg(); $g->changes = $o([$en('EN-1', 'Godkjent', ['docs' => [['id' => 'dk', 'title' => 'Flyplasshåndboken', 'done' => false]]]), $en('EN-2', 'Godkjent'), $en('EN-3', 'Godkjent', ['ormId' => ''])]); $g->works = []; Register::lagre('sms', $aid, $g);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['changes' => [$en('EN-1', 'Innført', ['docs' => [['id' => 'dk', 'title' => 'Flyplasshåndboken', 'done' => false]]]), $en('EN-2', 'Godkjent'), $en('EN-3', 'Godkjent', ['ormId' => ''])]]), false)) === 'krever_overstyring', 'dokument ikke revidert: stoppes');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['changes' => [$en('EN-1', 'Innført', ['docs' => [['id' => 'dk', 'title' => 'Flyplasshåndboken', 'done' => false]], 'driftOv' => ['why' => 'Håndboken revideres neste uke. Midlertidig instruks er gitt.']]), $en('EN-2', 'Godkjent'), $en('EN-3', 'Godkjent', ['ormId' => ''])]]), false)) === 'ok', 'med begrunnelse: settes i drift');
$e1 = $reg()->changes[0];
sjekk($e1->step === 'Innført' && str_starts_with((string)$e1->driftOv->ovId, 'OV-') && str_contains($e1->driftOv->missing[0], 'Flyplasshåndboken'), 'overstyringen stemples på endringen, med det som manglet');
sjekk(Db::verdi('SELECT henvisning FROM overstyring WHERE id=?', [$e1->driftOv->ovId]) === 'ADR.OR.D.005(b)(6)(ii)', 'henvisningen er fra EAR-filen');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['changes' => [$e1, $en('EN-2', 'Innført'), $en('EN-3', 'Godkjent', ['ormId' => ''])]]), false)) === 'ok' && $rader() === $fra + 1, 'akseptert risikovurdering og tiltak gjort: ingen overstyring');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['changes' => [$e1, $reg()->changes[1], $en('EN-3', 'Innført', ['ormId' => ''])]]), false)) === 'krever_overstyring', 'ingen risikovurdering koblet: stoppes');
sjekk(Overstyring::driftFunn((object)['ormId' => 'RA-1', 'workIds' => ['W-1']], (object)['risks' => [(object)['id' => 'RA-1', 'status' => 'Til akseptanse', 'hazards' => [(object)['controls' => [(object)['status' => 'Valgt']]]]]], 'works' => [(object)['id' => 'W-1', 'status' => 'Pågår']]])
  === ['risikovurdering RA-1 er ikke akseptert (nå: Til akseptanse)', '1 valgte tiltak i RA-1 er ikke implementert', 'arbeid som ikke er ferdig: W-1'], 'risikovurdering ikke akseptert, tiltak ikke gjort og arbeid ikke ferdig gir hvert sitt funn');
Overstyring::settOppsett($sm, $aid, ['endring.drift']);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['changes' => [$e1, $reg()->changes[1], $en('EN-3', 'Innført', ['ormId' => '', 'driftOv' => ['why' => 'Haster.']])]]), false)) === 'sperret', 'regel satt som sperre: kan ikke overstyres');
Overstyring::settOppsett($sm, $aid, []);
sjekk(Overstyring::henvisning('endring.drift', ['mil']) === 'Regel i styringssystemet', 'militær plass: ingen henvisning fra annet regelverk enn forskriften');

echo "== Status: i drift med forfalt kontroll (område 5)\n";
$fra = $rader();
$ck = fn(array $records, array $mer = []) => array_merge(['id' => 'ck-insp', 'title' => 'Baneinspeksjon', 'required' => true, 'active' => true, 'intervalDays' => 1, 'records' => $records], $mer);
$g = $reg(); $g->checks = $o([$ck([['id' => 'r0', 'date' => idag(-5), 'result' => 'Utført']])]); $g->opStatus = $o(['state' => 'closed', 'reason' => 'Snø', 'since' => '2026-12-01T08:00:00', 'by' => 'Sara Overstyring']); Register::lagre('sms', $aid, $g);
$apne = fn(array $mer = []) => $sett(['opStatus' => array_merge(['state' => 'open', 'reason' => '', 'since' => naa(), 'by' => 'Sara Overstyring', 'inv' => 'Banen er sjekket', 'act' => 'Brøytet'], $mer)]);
sjekk(Overstyring::forfalteKontroller($reg()) === ['Baneinspeksjon (forfalt ' . idag(-4) . ')'], 'påkrevd kontroll som er forfalt, finnes (samme regel som i SMS)');
sjekk(kode(fn() => Sms::endre($sm, $aid, $apne(), false)) === 'krever_overstyring' && felt($reg()->opStatus, 'state') === 'closed', 'i drift med forfalt påkrevd kontroll, uten begrunnelse: stoppes, og status er uendret');
sjekk(kode(fn() => Sms::endre($sm, $aid, $apne(['ov' => ['why' => 'Inspeksjon gjort muntlig, registreres i dag.']]), false)) === 'ok', 'med begrunnelse: settes i drift');
$os = $reg()->opStatus;
sjekk($os->state === 'open' && str_starts_with((string)$os->ov->ovId, 'OV-') && $rader() === $fra + 1, 'overstyringen stemples på statusen');
sjekk(Db::verdi('SELECT henvisning FROM overstyring WHERE id=?', [$os->ov->ovId]) === 'ADR.OPS.B.015', 'henvisningen er fra EAR-filen');
Sms::endre($sm, $aid, $sett(['opStatus' => ['state' => 'limited', 'reason' => 'Arbeid', 'since' => naa() . 'x', 'by' => 'Sara Overstyring', 'ov' => ['why' => 'x', 'at' => 'y']]]), false);
sjekk(felt($reg()->opStatus, 'ov') === null, 'ny status uten åpning: ingen overstyring følger med');
Sms::endre($sm, $aid, $sett(['checks' => [$ck([['id' => 'r0', 'date' => idag(-5), 'result' => 'Utført'], ['id' => 'r1', 'date' => idag(), 'result' => 'Utført']])]]), false);
sjekk(kode(fn() => Sms::endre($sm, $aid, $apne(), false)) === 'ok' && $rader() === $fra + 1, 'kontrollen er registrert i dag: settes i drift uten overstyring');
sjekk(Overstyring::apningFunn((object)['checks' => [], 'reports' => [(object)['id' => 'RAP-1', 'source' => 'Kontroll', 'status' => 'Tiltak']]]) === ['åpent avvik fra kontroll: RAP-1'], 'åpent avvik fra en kontroll er et funn');

echo "== Myndighet: lukking før rapport (område 7)\n";
$fra = $rader();
$ferdig = ['cause' => 'Vind', 'causeGroups' => ['miljo'], 'evaluation' => 'Virket.', 'capa' => [], 'noAction' => 'Ingen tiltak trengs.', 'mottak' => ['rapportplikt' => 'ja', 'kjent' => idag() . 'T08:00']];
Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-30', $ferdig), $sak('S-31', $ferdig)])]), false);
$e = kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-30', $ferdig + ['status' => 'Lukket'])])]), false));
sjekk($e === 'krever_overstyring' && $hent('S-30')->status === 'Til lukking', 'sak med rapportplikt, ikke rapportert: lukking stoppes');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-30', $ferdig + ['status' => 'Lukket', 'closeOv' => ['why' => 'Rapporten er sendt på e-post, registreres i morgen.']])])]), false)) === 'ok', 'med begrunnelse: lukkes');
$c30 = $hent('S-30')->closeOv;
sjekk(count($c30->ovIds) === 1 && Db::verdi('SELECT regel FROM overstyring WHERE id=?', [$c30->ovId]) === 'myndighet.lukking' && $rader() === $fra + 1, 'overstyringen føres under myndighet.lukking');
Tjenester::ltRegistrer($sm, (object)['airportId' => $aid, 'reportId' => 'S-31', 'title' => 'S-31', 'authority' => 'LT']);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['reports' => $medSak([$sak('S-31', $ferdig + ['status' => 'Lukket'])])]), false)) === 'ok' && $rader() === $fra + 1, 'registrert som rapportert: lukkes uten overstyring');
sjekk(Overstyring::henvisning('myndighet.lukking', ['mil']) === 'Forskriften § 16', 'militær plass: henvisning til forskriften');

echo "== Dokumenter: kontroll etter ugyldig prosedyre (område 8)\n";
$fra = $rader();
$dok = fn(string $review, array $mer = []) => ['docs' => [array_merge(['id' => 'p1', 'title' => 'Inspeksjonsprosedyre', 'review' => $review, 'versions' => [['id' => 'v1', 'v' => '1', 'status' => 'Godkjent']]], $mer)]];
Register::lagre('adm', $aid, $o($dok(idag(-1))));
$ref = ['docRefs' => [['id' => 'p1', 'title' => 'Inspeksjonsprosedyre', 'vid' => 'v1']]];
$rec = fn(string $id, array $mer = []) => array_merge(['id' => $id, 'date' => idag(), 'by' => 'Sara Overstyring', 'result' => 'Utført'], $mer);
Sms::endre($sm, $aid, $sett(['checks' => [$ck([$rec('r0')], $ref)]]), false);
sjekk(Overstyring::dokumentFunn($aid, $reg()->checks[0]) === ['«Inspeksjonsprosedyre» er utløpt for revisjon (frist ' . idag(-1) . ')'], 'prosedyre utløpt for revisjon: funn');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['checks' => [$ck([$rec('r0'), $rec('r1')], $ref)]]), false)) === 'krever_overstyring', 'ny gjennomføring etter utløpt prosedyre, uten begrunnelse: stoppes');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['checks' => [$ck([$rec('r0'), $rec('r1', ['ov' => ['why' => 'Revisjonen er i gang. Innholdet er riktig.']])], $ref)]]), false)) === 'ok', 'med begrunnelse: registreres');
$r1 = $reg()->checks[0]->records[1];
sjekk(str_starts_with((string)$r1->ovId, 'OV-') && $r1->ov->by === 'Sara Overstyring' && $rader() === $fra + 1, 'overstyringen stemples på gjennomføringen');
$c0 = $reg()->checks[0];
Sms::endre($sm, $aid, $sett(['checks' => [$c0, $ck([], $ref + ['id' => 'ck-ny', 'title' => 'Ny kontroll'])]]), false);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['checks' => [$c0, $ck([$rec('r2', ['prior' => ['basis' => 'Papirlogg']])], $ref + ['id' => 'ck-ny', 'title' => 'Ny kontroll'])]]), false)) === 'ok' && $rader() === $fra + 1, 'utført før LuBaS: ingen overstyring');
Register::lagre('adm', $aid, $o($dok(idag(30), ['versions' => [['id' => 'v2', 'v' => '2', 'status' => 'Til godkjenning']]])));
sjekk(Overstyring::dokumentFunn($aid, $reg()->checks[0]) === ['«Inspeksjonsprosedyre» har ingen godkjent versjon'], 'prosedyre uten godkjent versjon: funn');
Register::lagre('adm', $aid, $o($dok(idag(30), ['archived' => true])));
sjekk(Overstyring::dokumentFunn($aid, $reg()->checks[0]) === ['«Inspeksjonsprosedyre» er trukket tilbake eller slettet'], 'prosedyre trukket tilbake: funn');
Register::lagre('adm', $aid, $o($dok(idag(30))));
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['checks' => [$ck(array_merge((array)kopi($reg()->checks[0]->records), [$rec('r3')]), $ref)]]), false)) === 'ok' && $rader() === $fra + 1, 'gyldig prosedyre: ingen overstyring');

echo "== Utstyr: kontroll med utstyr som er forfalt eller ute av drift (område 5, 1.110.0)\n";
$fra = $rader();
$utst = fn(array $mer = []) => array_merge(['id' => 'UT-1', 'name' => 'Friksjonsmåler', 'active' => true, 'months' => 12, 'next' => idag(-2), 'us' => false, 'recs' => []], $mer);
$c0 = $reg()->checks[0]; $eqRef = ['equip' => ['UT-1']];
$ckE = fn(array $records) => $ck($records, ['id' => 'ck-eq', 'title' => 'Friksjonsmåling'] + $eqRef);
Sms::endre($sm, $aid, $sett(['checks' => [$c0, $ckE([])], 'equipment' => [$utst()]]), false);
sjekk(Overstyring::utstyrFunn($o($ckE([])), $reg(), idag()) === ['«Friksjonsmåler» er forfalt for kontroll (frist ' . idag(-2) . ')'], 'utstyr forfalt for kontroll: funn');
sjekk(Overstyring::utstyrFunn($o($ckE([])), $reg(), idag(-3)) === [], 'kontroll gjort før fristen: ingen funn');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['checks' => [$c0, $ckE([$rec('e1')])], 'equipment' => [$utst()]]), false)) === 'krever_overstyring', 'kontroll med forfalt utstyr, uten begrunnelse: stoppes');
sjekk(count($reg()->checks[1]->records) === 0 && $rader() === $fra, 'ingenting er lagret');
sjekk(kode(fn() => Sms::endre($br, $aid, $sett(['checks' => [$c0, $ckE([$rec('e1', ['ov' => ['why' => 'Reservemåler er i bruk.']])])], 'equipment' => [$utst()]]), false)) === 'ok', 'bruker med begrunnelse: registreres');
$e1 = $reg()->checks[1]->records[0];
sjekk(Db::verdi('SELECT regel FROM overstyring WHERE id=?', [$e1->ovId]) === 'kontroll.utstyr' && $e1->ov->by === 'Bente Overstyring' && $rader() === $fra + 1, 'overstyringen føres under kontroll.utstyr og stemples på gjennomføringen');
$ckNa = $reg()->checks[1];
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['checks' => [$c0, $ckE(array_merge((array)kopi($ckNa->records), [$rec('e2')]))], 'equipment' => [$utst(['us' => true, 'next' => idag(300)])]]), false)) === 'krever_overstyring', 'utstyr ute av drift: stoppes');
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['checks' => [$c0, $ckE(array_merge((array)kopi($ckNa->records), [$rec('e2')]))], 'equipment' => [$utst(['active' => false])]]), false)) === 'ok' && $rader() === $fra + 1, 'utfaset utstyr: ingen overstyring');
$ckNa = $reg()->checks[1];
Register::lagre('adm', $aid, $o($dok(idag(-1))));
$both = fn(array $records) => $ck($records, ['id' => 'ck-eq', 'title' => 'Friksjonsmåling'] + $eqRef + $ref);
Sms::endre($sm, $aid, $sett(['checks' => [$c0, $both((array)kopi($ckNa->records))], 'equipment' => [$utst()]]), false);
sjekk(kode(fn() => Sms::endre($sm, $aid, $sett(['checks' => [$c0, $both(array_merge((array)kopi($ckNa->records), [$rec('e3', ['ov' => ['why' => 'Begge forhold er kjent.']])]))], 'equipment' => [$utst()]]), false)) === 'ok', 'prosedyre og utstyr: én begrunnelse dekker begge');
$e3 = end($reg()->checks[1]->records);
sjekk(count($e3->ovIds) === 2 && count($e3->ov->missing) === 2 && $rader() === $fra + 3, 'hver regel føres for seg');
Register::lagre('adm', $aid, $o($dok(idag(30))));
sjekk(Overstyring::henvisning('kontroll.utstyr', ['easa']) === 'AMC1 ADR.OPS.C.005' && Overstyring::henvisning('kontroll.utstyr', ['mil']) === 'Forskriften § 9', 'henvisning for EASA og militær plass');

echo $feil ? "Overstyring: $feil FEIL\n" : "Overstyring: alle tester bestått\n";
exit($feil ? 1 : 0);
