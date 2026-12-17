#!/usr/bin/env node
/* Lager demodata.json for kundedemoen: tre oppdiktede plasser i god drift, laget med portalens egen kode i dagens versjon.
   Bruk: python3 bygg/forhandsvisning.py --demo --tom  &&  node bygg/forhandsvisning/lag-demodata.js  &&  python3 bygg/forhandsvisning.py --demo
   Krever Playwright. Skriptet åpner demoen uten data, logger inn som Safety Manager og fyller inn per plass:
   1. Oppsett: akseptkriterier, avdelinger med ledere, roller, oppstart fullført, kontroller og møter i rute, prosedyrer,
      varslingsøvelse, kompetanse registrert, brann og redning, fugl og vilt.
   2. Innhold: to lukkede saker, én sak med tiltak, ett forbedringsforslag, en akseptert risikovurdering, neste møte, planlagt arbeid.
   3. Ansvarlige: kontroller og tiltak får en person eller rolle som finnes.
   Datoene lagres relativt til «dato». Demoen flytter dem til dagens dato når den åpnes. Kjør skriptet på nytt ved ny versjon av portalen. */
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const R = path.resolve(__dirname, '..', '..'), TOM = path.join(R, 'ut', 'demo-tom.html'), UT = path.join(__dirname, 'demodata.json');
const PLASSER = ['Kystnes lufthavn', 'Fjellheim', 'Nordvik helikopterplass'];
const STEG = {
oppsett: `(() => {
  const d = n => addDays(today(), n), at = n => d(n) + 'T08:00:00.000Z', by = MY_NAME || 'Kari Fjell', pr = CTX.profile || {};
  const ppl = (CTX.people || []).map(p => p.id), has = id => ppl.includes(id);
  // 1. Akseptkriterier
  const top = pr.mil ? 'lpsjef' : 'am';
  const lv = {}; levelsNow().forEach(t => { lv[t] = t === 'Akseptabel' ? [{t:'f', id:'smgr'}] : [{t:'f', id:top}]; });
  S.acceptCrit = {ref:'Sikkerhetshåndboken kapittel 3.2', why:'Nivåene følger matrisen. Høyere risiko aksepteres av øverste leder.', levels:lv, by, at:at(-120)};
  if (pr.bsl) S.smAccept = {ref:'Luftfartstilsynets brev 2026/1234', date:d(-150), by, at:at(-150)};
  // 2. Avdelinger: ledere og medlemmer
  const L = {'d-drift':'u-pt', 'd-plass':'u-pt', 'd-br':'u-brl', 'd-fbel':'u-el', 'd-fbdrift':'u-ins', 'd-ts':'u-el', 'd-vakt':'u-ins', 'd-lts':'u-ins', 'd-fs':'u-el', 'd-flo':'u-pt'};
  (S.depts || []).forEach(x => { if (x.mgmt) return; const l = L[x.id] || 'u-pt'; if (has(l)) { x.leader = l; x.members = [...new Set([...(x.members || []), l, ...(has('u-br') && ['d-drift','d-plass','d-br'].includes(x.id) ? ['u-br'] : [])])]; } });
  // Roller i avdelingene: kjernerollene og rollene som ellers står uten innehaver
  const R = {lpt:'u-pt', el:'u-el', lbr:'u-brl', broy:'u-pt', wild:'u-ins', ppers:'u-ins', brp:'u-brl', utr:'u-brl', dar:'u-pt', ops:'u-pt', mnt:'u-el', trm:'u-ins'};
  (S.roles || []).forEach(r => { if (holdersOf(r.id).length || r.id === 'c-e-alle' || r.auto) return;
    const who = R[r.key] || (/vinter/i.test(r.title) ? 'u-pt' : /vilt/i.test(r.title) ? 'u-ins' : /inspeksjon/i.test(r.title) ? 'u-ins' : /brann|utrykning/i.test(r.title) ? 'u-brl' : /elektro|vedlikehold/i.test(r.title) ? 'u-el' : /opplæring|training/i.test(r.title) ? 'u-ins' : 'u-pt');
    if (!has(who) || r.id === (typeof AIRSIDE_ROLE !== 'undefined' && AIRSIDE_ROLE.id)) return;
    const DD = {broy:'d-plass', wild:'d-plass', ppers:'d-plass', brp:'d-br', ops:'d-drift', mnt:'d-fbel', trm:'d-drift', dar:'d-drift'};
    let dep = (S.depts || []).find(x => (x.duties || []).some(u => u.id === r.id)) || deptById(r.dept || DD[r.key] || '') || (S.depts || []).find(x => x.leader === who) || (S.depts || []).find(x => !x.mgmt);
    if (!r.dept && !dep.mgmt) r.dept = dep.id;
    dep.duties = dep.duties || []; let u = dep.duties.find(x => x.id === r.id); if (!u) { u = {id:r.id, title:r.title, holders:[]}; dep.duties.push(u); } if (!u.holders.includes(who)) u.holders.push(who); });
  (S.depts || []).filter(x => x.id === 'd-drift' || x.id === 'd-plass').forEach(x => { x.airside = true; });
  // 3. Oppstart: alt tatt i bruk for fire måneder siden
  onbItems().forEach(i => { i.x.onb = {state:'on', from:d(-120), reason:'', by, at:at(-120)}; i.x.active = true; });
  S.onboard = Object.assign(S.onboard || {}, {startedAt:d(-125), doneAt:d(-118), doneBy:by});
  // 4a. Ansvarlig koblet til rolle, og hyppighet satt lokalt der regelverket ikke fastsetter den
  const refOf = v => { if (!v) return v; if (isRef(v) && (v[0] !== 'r' || holdersOf(v.slice(2)).length)) return v; const t = String(v).replace(/^r:/, '').toLowerCase();
    const r = (S.roles || []).find(r => r.id === t || String(r.title || '').toLowerCase().startsWith(t)); if (!r) return 'f:smgr';
    return holdersOf(r.id).length ? 'r:' + r.id : 'u:' + (R[r.key] || (/brann/i.test(r.title) ? 'u-brl' : /vedlikehold|elektro/i.test(r.title) ? 'u-el' : 'u-pt')); };
  (S.checks || []).filter(c => c.active).forEach(c => { c.owner = refOf(c.owner); if (ckDays(c) == null && !c.eventDriven) c.localDays = 30; });
  (S.boards || []).forEach(b => { if ((b.active || b.required || b.source !== 'sentral') && bdMonths(b) == null) b.localMonths = 12; });
  // 4. Kontroller: utført i rute
  (S.checks || []).filter(c => c.active).forEach(c => { c.records = c.records || []; const days = ckDays(c);
    if (!c.owner && !c.dept) c.dept = ((S.depts || []).find(x => !x.mgmt && x.leader) || {}).id;
    if (days == null) return; const iv = Math.max(1, Math.round(days));
    const dates = days < 1 ? Array(Math.round(1 / days)).fill(d(0)).concat(Array(Math.round(1 / days)).fill(d(-1))) : [d(-Math.floor(iv / 3)), d(-Math.floor(iv / 3) - iv)].filter(x => x >= d(-120));
    dates.forEach(x => c.records.push({id:uid(), date:x, by:'Ola Bakke', result:'Utført', note:'', due:'', onTime:true}));
    if (!c.records.length) c.records.push({id:uid(), date:d(-Math.floor(iv / 3)), by:'Ola Bakke', result:'Utført', note:'', due:'', onTime:true}); });
  // 5. Møteforum: siste møte gjennomført
  activeBoards().forEach(b => { const m = +b.freqMonths || 0; if (!m) return; const dd = d(-Math.max(14, Math.floor(m * 30 / 3)));
    S.meetings.push({id:nextId(b.code), board:b.code, date:dd, status:'Gjennomført', parts:[], present:[], attendees:'Kari Fjell, Jon Nes, Ola Bakke', notes:{}, decisions:['Gjennomgått status for plassen. Ingen nye tiltak.'], actions:[], goals:[], riskIds:[], mr:null}); });
  // 6. Prosedyrer etter AMC
  if (typeof PROC_DEFS !== 'undefined') { S.procChecks = S.procChecks || {}; PROC_DEFS.forEach(x => { const it = {}; x.items.forEach(([k]) => { if (k !== 'na') it[k] = {ok:true, where:'Flyplasshåndboken del E'}; });
    if (x.key === 'b045') { Object.keys(it).forEach(k => delete it[k]); it.na = {ok:true, where:''}; }
    S.procChecks[x.key] = {at:at(-110), by, doc:'Flyplasshåndboken del E', items:it, reviewed:d(-110), next:d(250)}; }); }
  // 7. Varslingsøvelse forrige måned, alle svarte
  const tg = drillTargets(), acks = {}; tg.forEach(t => t.users.forEach(u => { acks[u] = at(-19); }));
  S.notifyDrills = [{id:'VO-' + uid(), at:at(-20), by, until:d(-13), targets:tg, acks, closed:true}];
  // 8. Kompetanse registrert
  S.comps = S.comps || []; (CTX.people || []).forEach(p => personStatus(p).list.forEach(x => { const k = p.id + ':' + x.q.id; if (S.comps.find(c => c.id === k && c.date)) return;
    const rec = {id:k, user:p.id, req:x.q.id, date:d(-200), exp:'', by, via:'registrert', at:d(-118), prior:{basis:'Kursbevis sett, kopi i personalmappen'}};
    if (isLang(x.q)) rec.level = 5; const c = S.comps.find(c => c.id === k); if (c) Object.assign(c, rec); else S.comps.push(rec); }));
  // 9. Brann og redning, fugl og vilt
  const items = {}; if (typeof rffsBslItems === 'function' && isBsl()) rffsBslItems().forEach(([k]) => { items[k] = {st:'ok', note:''}; });
  S.rffs = Object.assign({}, S.rffs || {}, {cat:isEasa() ? '6' : (S.rffs || {}).cat || '', prov:isEasa() ? '6' : '', res:'', planned:'', plannedPub:'', noRffs:'', noRffsAip:'', rtMonths:0, items, by, at:d(-110)});
  S.wildAssess = [{id:'VV-' + uid(), date:d(-60), next:d(305), by, comp:'Ornitolog fra fylkeskommunen', area:'Plassen og 13 km rundt', species:[], conc:'Lav viltfare. Måker om høsten. Skremming ved behov.', problem:false, createdBy:U.id || '', saved:at(-60)}];
  save('Demodata: plassen i drift'); render();
  return 'ok';
})()`,
innhold: `(() => {
  const d = n => addDays(today(), n), ts = n => d(n) + 'T08:15', by = MY_NAME || 'Kari Fjell', pr = CTX.profile || {}, heli = !pr.easa && !pr.mil;
  const plass = heli ? 'plattformen' : 'TWY A', bane = heli ? 'FATO' : 'rullebane 04';
  const rep = (o) => Object.assign({type:'Hendelse', time:'07:40', location:'', immediate:'', anonymous:false, significant:false, source:'Operativt personell', reporterId:'', createdBy:'', jc:{cls:'', note:'', q:{}}, capa:[], riskIds:[], inv:{}, feedback:{}, flow:[]}, o);
  const r1 = rep({id:nextId('RAP'), area:'wild', date:d(-41), severity:'C', reporter:'Eva Lund', title:'Måker ved ' + bane, desc:'Flokk med måker ved ' + bane + ' under landing. Ingen treff.', status:'Lukket', dept:'d-plass',
    cause:'Matavfall fra fiskemottaket ved gjerdet.', evaluation:'Tiltaket virker. Ingen nye observasjoner på fire uker', res:{p:2, s:'C'},
    capa:[{id:uid(), action:'Avtal tømming av avfallscontainer med fiskemottaket', owner:'u:u-ins', due:d(-30), status:'Verifisert', doneBy:'Nina Holm', doneAt:d(-32), verifiedBy:by, verifiedAt:d(-20)}],
    feedback:{date:d(-38), text:'Takk for meldingen. Vi har avtalt tømming av avfallet med fiskemottaket.'},
    flow:[{at:ts(-41), by:'Eva Lund', what:'Rapportert'}, {at:ts(-40), by, what:'Mottatt', status:'Tiltak'}, {at:ts(-32), by:'Nina Holm', what:'Tiltak utført', status:'Evaluering'}, {at:ts(-20), by, what:'Evaluert og lukket', status:'Lukket'}]});
  const r2 = rep({id:nextId('RAP'), area:'light', date:d(-26), severity:'D', reporter:'Ola Bakke', title:'Løs lampe i kantlys', desc:'Kantlys ved ' + plass + ' løst i fundamentet.', status:'Lukket', dept:'d-fbel',
    cause:'Fundament skadet av brøyteutstyr.', evaluation:'Lampen er festet og kontrollert. Brøytelaget er orientert', res:{p:2, s:'D'},
    capa:[{id:uid(), action:'Fest lampen og kontroller fundamentet', owner:'u:u-el', due:d(-24), status:'Verifisert', doneBy:'Siri Moen', doneAt:d(-25), verifiedBy:by, verifiedAt:d(-18)}],
    feedback:{date:d(-25), text:'Takk. Lampen er festet.'},
    flow:[{at:ts(-26), by:'Ola Bakke', what:'Rapportert'}, {at:ts(-26), by, what:'Mottatt', status:'Tiltak'}, {at:ts(-25), by:'Siri Moen', what:'Tiltak utført', status:'Evaluering'}, {at:ts(-18), by, what:'Evaluert og lukket', status:'Lukket'}]});
  const r3 = rep({id:nextId('RAP'), area:'surf', date:d(-3), severity:'C', reporter:'Eva Lund', title:'Glatt parti på ' + plass, desc:'Glatt parti etter underkjølt regn. Kjøretøy fikk skrens ved lav fart.', status:'Tiltak', dept:'d-plass',
    capa:[{id:uid(), action:'Strø og mål friksjon på ' + plass + ' ved underkjølt regn', owner:'u:u-pt', due:d(7), status:'Åpen'}],
    feedback:{date:d(-2), text:'Takk. Plasstjenesten følger opp.'},
    flow:[{at:ts(-3), by:'Eva Lund', what:'Rapportert'}, {at:ts(-2), by, what:'Mottatt. Tiltak til Plasstjenesten', status:'Tiltak'}]});
  const r4 = rep({id:nextId('RAP'), type:'Forbedringsforslag', area:'', date:d(-1), severity:'', reporter:'Lars Berg', title:'Egen parkering for brøytekjøretøy', desc:'Egen parkering for brøytekjøretøy ved garasjen, så de ikke står i veien for utrykningskjøretøy.', status:'Evaluering', dept:'',
    feedback:{date:d(0), text:'Takk for forslaget. Vi ser på det.'},
    flow:[{at:ts(-1), by:'Lars Berg', what:'Forbedringsforslag sendt til Safety Manager', status:'Evaluering'}]});
  S.reports.push(r1, r2, r3, r4);
  // Risikovurdering, akseptert
  const top = pr.mil ? 'Per Heim' : 'Jon Nes';
  (S.risks = S.risks || []).push({id:nextId('RA'), title:heli ? 'Landing i mørke med snø på plattformen' : 'Brøyting under pågående flyging', operation:'Vinterdrift', unit:'', trigger:'Planlagt aktivitet', changeCat:'', srmType:'', discipline:'Operasjoner', ormLevel:'2', timeframe:'Planlagt',
    reviewDate:d(170), areas:['surf'], owner:'u:u-sm', ownerOk:true, sqep:[], desc:{}, status:'Akseptert', acceptance:{by:top, at:d(-50), level:'Tolerabel', informed:true}, informed:true,
    hazards:[{id:uid(), main:'', hazard:heli ? 'Snø og is på plattformen ved landing' : 'Brøytekjøretøy på rullebanen under flyging', cause:'Mangelfull koordinering', consequence:heli ? 'Helikopteret sklir ved landing' : 'Kollisjon mellom fly og kjøretøy', affected:'Brøytelag og flygere', phase:'Landing', m5:'', hfacs:'', existing:'Radiokontakt',
      np:3, ns:'B', rp:2, rs:'C', alarp:'', controls:[{id:uid(), text:heli ? 'Brøyting og strøing før hver landing i vintersesongen' : 'Brøyting bare etter klarering, kvittert på radio', owner:'u:u-pt', eff:'Høy', cost:'Lav', status:'Verifisert', due:''}]}],
    reportIds:[], opNec:false, opNecText:'', monitoring:{verify:'Kontrollert ved brøyting', effect:'Ingen hendelser', pia:'', piaDate:'', piaResult:''},
    revisions:[{v:1, date:d(-60), by:by + ' (Safety Manager)', note:'Opprettet'}, {v:2, date:d(-50), by:top, note:'Akseptert'}], createdBy:'', qa:{date:d(-55)}});
  // Neste møte og en sikkerhetsmelding
  const b = activeBoards().find(x => !x.mr && +x.freqMonths && +x.freqMonths <= 6) || activeBoards()[0];
  if (b) S.meetings.push({id:nextId(b.code), board:b.code, date:d(9), status:'Planlagt', auto:false, parts:['u-sm', 'u-pt', 'u-el', 'u-brl'], present:[], notes:{}, decisions:[], actions:[], goals:[], riskIds:[], mr:null});
  (S.lessons = S.lessons || []).push({id:nextId('SM'), date:d(-12), title:'Lukk containere ved plassen', lesson:'Åpne containere har gitt FOD to ganger. Lukk og lås alle containere etter bruk.', srcKind:'Rapport', srcRef:'', by, methods:[], sentTo:[], depts:[]});
  // Planlagt arbeid uten følger for trafikken
  (S.works = S.works || []).push({id:nextId('ARB'), status:'Registrert', title:'Graving for fiberkabel utenfor gjerdet', from:d(5) + 'T08:00', to:d(6) + 'T15:00', place:'Grøntområdet nord for ' + plass, pos:{x:0.62, y:0.14}, impact:'none', by:'Entreprenør', contact:'Ola Bakke', desc:'Gravemaskin utenfor manøvreringsområdet. Ingen kryssing av ' + plass + '.', capa:[], createdBy:'', createdAt:d(-2) + 'T08:00:00.000Z', reporter:'Ola Bakke'});
  S.opStatus = {state:'normal', reason:'', since:d(-30) + 'T06:00:00.000Z', by};
  save('Demodata: saker og planer'); render(); return 'ok';
})()`,
ansvarlige: `(() => { const R = {lpt:'u-pt', el:'u-el', lbr:'u-brl', broy:'u-pt', wild:'u-ins', ppers:'u-ins', brp:'u-brl', utr:'u-brl', dar:'u-pt', ops:'u-pt', mnt:'u-el', trm:'u-ins'};
  const refOf = v => { if (!v) return v; if (isRef(v) && !ownerProblem(v)) return v; const t = String(v).replace(/^[rf]:/, '').toLowerCase();
    const r = (S.roles || []).find(r => r.id === t || r.key === t || String(r.title || '').toLowerCase().startsWith(t)); if (r && holdersOf(r.id).length) return 'r:' + r.id;
    const k = r ? r.key : t, tt = r ? r.title : t; return 'u:' + (R[k] || (/brann|redning/i.test(tt) ? 'u-brl' : /vedlikehold|elektro/i.test(tt) ? 'u-el' : 'u-pt')); };
  let n = 0; (S.checks || []).filter(c => c.active).forEach(c => { const o = refOf(c.owner); if (o !== c.owner) { c.owner = o; n++; } });
  (S.risks || []).forEach(k => (k.hazards || []).forEach(h => (h.controls || []).forEach(c => { c.owner = refOf(c.owner); })));
  save('Demodata: ansvarlige'); render(); return n; })()`};
(async () => {
  if (!fs.existsSync(TOM)) throw new Error('Mangler ' + TOM + '. Kjør først: python3 bygg/forhandsvisning.py --demo --tom');
  const b = await chromium.launch(); let state = null;
  async function kjor(plass, kode) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const feil = []; p.on('pageerror', e => feil.push(e.message));
    await p.goto('file://' + TOM); await p.waitForTimeout(800);
    if (state) { await p.evaluate(s => sessionStorage.setItem('lubas-forh-199', s), state); await p.reload(); await p.waitForTimeout(800); }
    await p.evaluate(() => { sessionStorage.setItem('lubas-forh-app', '0'); window.LUBAS_FORH.as('u-sm'); }); await p.waitForTimeout(1500);
    await p.getByText(plass).first().click(); await p.waitForTimeout(2500);
    let f = null; for (const fr of p.frames()) { try { if (await fr.evaluate(() => typeof S !== 'undefined' && !!S)) f = fr; } catch (e) { /* annen ramme */ } }
    if (!f) throw new Error('Fant ikke SMS for ' + plass);
    const r = await f.evaluate(kode); await p.waitForTimeout(1200);
    state = await p.evaluate(() => sessionStorage.getItem('lubas-forh-199')); await p.close();
    if (feil.length) throw new Error(plass + ': ' + feil.join('; ')); return r;
  }
  for (const pl of PLASSER) for (const s of ['oppsett', 'innhold', 'ansvarlige']) console.log(pl, s, await kjor(pl, STEG[s]));
  const sjekk = `(() => ({oppgaver: myTasks().map(t => t.text), mangler: healthCheck().map(h => h.what + ': ' + h.why), roller: rolesInUse().map(r => [r.title, roleStatus(r).label]).filter(x => x[1] !== 'Oppfylt')}))()`;
  let ok = true; for (const pl of PLASSER) { const r = await kjor(pl, sjekk); console.log(pl, JSON.stringify(r)); if (r.oppgaver.length || r.mangler.length || r.roller.length) ok = false; }
  await b.close();
  const D = JSON.parse(state), t = JSON.stringify({ dato: new Date().toISOString().slice(0, 10), mods: D.mods, ver: D.ver });
  for (const ord of ['Luftforsvar', 'Landingsplassbestemmelse']) if (t.includes(ord)) throw new Error('Demodataene inneholder ' + ord);
  if (!ok) throw new Error('Demodataene har åpne oppgaver eller mangler for Safety Manager. Se listen over.');
  fs.writeFileSync(UT, t); console.log(UT, t.length, 'tegn');
})().catch(e => { console.error(e.message || e); process.exit(1); });
