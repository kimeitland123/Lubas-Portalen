// Nettlesertest av nettversjonen mot lokal server: innlogging med tofaktor, Driftsadministrator, Safety Manager, bruker, lesetilgang, og at ingenting vises uten innlogging.
// Bruk: LPP_URL=http://127.0.0.1:8099 node test/nett.js <admin-epost> <midlertidig-passord>
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const crypto = require('crypto');
const URL0 = (process.env.LPP_URL || 'http://127.0.0.1:8099') + '/';
/* Med node:http, ikke fetch: fetch i Node 22.23 og 24.22 krasjer på et komprimert svar som avsluttes ved at forbindelsen lukkes (PHPs innebygde webserver). */
const hent = (url, headers = {}) => new Promise((ok2, nei) => { require('http').get(url, { headers }, r => { const deler = []; r.on('data', d => deler.push(d)); r.on('end', () => ok2({ status: r.statusCode, h: r.headers, tekst: Buffer.concat(deler).toString('utf8') })); }).on('error', nei); });
const [ADMIN, TEMP] = process.argv.slice(2);
const OUT = require('path').join(__dirname, 'skjermbilder') + '/'; require('fs').mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEIL ') + m); if (!c) fails++; };
const smsFrame = async p => { for (let t = 0; t < 60; t++) { for (const f of p.frames()) { if (f === p.mainFrame()) continue; try { if (await f.evaluate(() => typeof S !== 'undefined' && Array.isArray(S.checks))) return f; } catch { /* lastes */ } } await p.waitForTimeout(250); } return null; };
const b32 = s => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of s.replace(/[\s=]/g, '').toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, '0'); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
const totp = (secret, off = 0) => { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + off)); const h = crypto.createHmac('sha1', b32(secret)).update(c).digest(); const o = h[h.length - 1] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
// Kundens bestilling (K8) fylles ut når skjemaet ber om den.
const best = async p => { if (await p.$('#apBestAv')) { await p.fill('#apBestAv', 'Kari Kunde, daglig leder'); await p.fill('#apBestRef', 'Avtale 2026-01'); } };
const NEWPW = 'Lange-ord-paa-rullebanen-2026';
(async () => {
  const b = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: process.env.CHROME_CHANNEL || 'chrome' }), args: ['--disable-background-networking', '--disable-component-update'] });
  const origin = new URL(URL0).origin; const secrets = {};
  async function page(name) {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } }); const p = await ctx.newPage(); p.reqs = []; p.errs = [];
    ctx.on('request', r => { if (!r.url().startsWith(origin) && !/^(data|blob|about):/.test(r.url())) p.reqs.push(r.url()); });
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource: the server responded with a status of 40[13]/.test(m.text())) p.errs.push(m.text().slice(0, 200)); });
    p.label = name; return p;
  }
  // Første innlogging: passord, tofaktor-oppsett, nytt passord.
  async function first(p, email, temp) {
    await p.goto(URL0); await p.waitForSelector('form[data-submit="webLogin"]');
    await p.fill('#gUser', email); await p.fill('#gPw', temp); await p.click('button[type=submit]');
    await p.waitForSelector('form[data-submit="webTotp"]');
    const secret = (await p.textContent('b.select-all')).trim(); secrets[email] = secret;
    ok(await p.isVisible('img[alt^="QR-kode"]'), `${p.label}: QR-kode for tofaktor vises`);
    await p.fill('#gCode', '000000'); await p.click('button[type=submit]'); await p.waitForTimeout(500);
    ok((await p.textContent('#main')).includes('Feil kode'), `${p.label}: feil kode avvises`);
    await p.fill('#gCode', totp(secret)); await p.click('button[type=submit]');
    await p.waitForSelector('form[data-submit="gateChange"]');
    await p.fill('#gCur', temp); await p.fill('#gPw1', NEWPW); await p.fill('#gPw2', NEWPW); await p.click('button[type=submit]');
    await p.waitForFunction(() => S.storage === 'server' && !S.loading, null, { timeout: 15000 }).catch(async e => { await p.screenshot({ path: OUT + 'n-feil.png' }); console.log('SIDE:', (await p.textContent('#main')).slice(0, 400), 'FEIL:', p.errs, await p.evaluate(() => [S.storage, S.loading, !!AUTHUSER])); throw e; }); await p.waitForTimeout(1500);
  }

  // 1 Driftsadministrator
  const a = await page('Driftsadministrator');
  await a.goto(URL0); await a.waitForSelector('form[data-submit="webLogin"]');
  const t0 = await a.textContent('#main');
  ok(!/kunstig intelligens|Laget med KI|kvalitetssikre|ugradert|skjermingsverdig/i.test(t0), 'Innloggingen har ingen slik merking og ingen påminnelse om gradering');
  ok(!t0.includes('fellesmappe') && !t0.includes('Fellesmappe'), 'Ingen fellesmappe på innloggingen');
  await a.fill('#gUser', ADMIN); await a.fill('#gPw', 'feil-passord-123'); await a.click('button[type=submit]'); await a.waitForTimeout(600);
  ok((await a.textContent('#main')).includes('Feil e-post eller passord') || (await a.textContent('#main')).includes('Feil'), 'Feil passord avvises');
  await first(a, ADMIN, TEMP);
  ok(await a.evaluate(() => S.role.canAdmin && S.storage === 'server'), 'Driftsadministrator er inne, lagring på serveren');
  ok(!/Laget med KI|kunstig intelligens/i.test(await a.textContent('.rail')) && (await a.textContent('.rail')).includes('Om portalen'), 'Ingen slik merking i menyen, lenken heter «Om portalen»');
  // Landingsplasser
  for (const [n, i] of [['Testplass Nord', 'ZZTN'], ['Testplass Sør', 'ZZTS']]) {
    await a.evaluate(() => { location.hash = 'flyplasser'; }); await a.waitForTimeout(700);
    await a.click('[data-act="apNew"]'); await a.waitForTimeout(400); await a.fill('#apName', n); await a.fill('#apIcao', i);
    await best(a); await a.click('[data-act="apSave"]'); await a.waitForTimeout(1500);
  }
  const aps = await a.evaluate(() => Object.values(S.data.airports).map(x => [x.id, x.name, x.mil]));
  ok(aps.length === 2 && aps.every(x => x[2] === true), 'To landingsplasser lagret med militær profil ' + JSON.stringify(aps.map(x => x[1])));
  const nord = aps.find(x => x[1] === 'Testplass Nord')[0], sor = aps.find(x => x[1] === 'Testplass Sør')[0];
  // Brukere via portalens egen brukeradministrasjon
  const mk = (email, name, role, aids, funcs) => a.evaluate(async ([email, name, role, aids, funcs]) => { const j = await UserSvc.create({ username: email, name, role, airportIds: aids, funcs, henvisning: funcs.length ? "Flyplassmanual 1.3" : "" }); return j.tempPassword; }, [email, name, role, aids, funcs]);
  const pw = {};
  pw.sm = await mk('sm@test.no', 'Sara Safety', 'mgmt', [nord], ['smgr', 'opadm']); // rollemodellen 1.111.0: Safety Manager fra før har fullmakten Administrator (migrasjon 17)
  pw.user = await mk('bruker@test.no', 'Bjørn Bruker', 'user', [nord], []);
  pw.reader = await mk('les@test.no', 'Lise Les', 'reader', [nord], []);
  pw.sor = await mk('sor@test.no', 'Sindre Sør', 'user', [sor], []);
  ok(Object.values(pw).every(x => typeof x === 'string' && x.length >= 12), 'Fire brukere opprettet med midlertidig passord');
  await a.evaluate(() => { S.ui.users.list = null; location.hash = 'brukere'; }); await a.waitForTimeout(2000);
  ok((await a.textContent('#main')).includes('sm@test.no'), 'Brukerlisten viser e-post');
  await a.screenshot({ path: OUT + 'n-admin-brukere.png' });
  await a.evaluate(() => { location.hash = 'innstillinger'; }); await a.waitForTimeout(800);
  await a.click('[data-act="backupNow"]'); await a.waitForTimeout(1500);
  ok((await a.textContent('#main')).includes('er lagret'), 'Sikkerhetskopi tatt på serveren');
  // 1.18.0: kopi utenfor webhotellet i tre steg. Skjermbildene brukes i dokumentasjon/KOPI-UTENFOR.md.
  const BILDER = require('path').join(__dirname, '..', 'dokumentasjon', 'bilder') + '/';
  await a.waitForSelector('#copyCard input[type=email]'); await a.locator('#copyCard').scrollIntoViewIfNeeded();
  await a.locator('#copyCard').screenshot({ path: BILDER + 'kopi-1-start.png' });
  await a.fill('#copyCard input[type=email]', 'kopi@ekstern.test'); await a.fill('#copyCard input[type=password]', NEWPW);
  await a.click('[data-act="copyMail"]'); await a.waitForTimeout(900);
  ok((await a.textContent('#copyCard')).includes('E-postadressen er lagret'), 'Driftsadministrator velger e-postadresse for kopien');
  await a.fill('#copyCard input[type=password]', NEWPW);
  const [dl] = await Promise.all([a.waitForEvent('download'), a.click('[data-act="copyKey"]')]); await a.waitForTimeout(900);
  ok(/^lubas-kopinokkel-\d{8}\.txt$/.test(dl.suggestedFilename()) && (await a.textContent('#copyCard')).includes('Lagre filen på PC-en'), 'Kopinøkkelen lastes ned som fil, med beskjed om å ta vare på den');
  await a.locator('#copyCard').screenshot({ path: BILDER + 'kopi-2-nokkel.png' });
  await a.click('[data-act="copyNow"]'); await a.waitForFunction(() => /Kopien er|ble ikke sendt|feilet/.test(document.querySelector('#copyCard').innerText), null, { timeout: 30000 });
  ok((await a.textContent('#copyCard')).includes('Kopien er sendt på e-post'), 'Send kopi nå: kopien er sendt');
  await a.locator('#copyCard').screenshot({ path: BILDER + 'kopi-3-sendt.png' });
  // Tekster på nett: ingen slik merking og ingen påminnelse om gradering
  const guides = await a.evaluate(async () => { const v = await Store.veiledning(); Veiledning.sett(v); return v.guider.map(g => Veiledning.html(g.id, { utskrift: true })); });
  ok(guides.length === 9, 'Driftsadministrator får alle ni veiledningene fra serveren');
  ok(guides.every(g => !/kunstig intelligens|Laget med KI|fellesmapp|lukket nett|lukkede nett|LPP-data/i.test(g)), 'Ingen av veiledningene har slik merking eller omtaler fellesmappe eller lukket nett');
  ok(guides.every(g => !/ugradert|gradert informasjon|skjermingsverdig/i.test(g)), 'Veiledningene har ingen påminnelse om gradering');
  await a.click('[data-act="helpOpen"]'); await a.waitForSelector('#helpSok', { timeout: 15000 });
  await a.fill('#helpSok', 'tofaktor'); await a.waitForTimeout(300);
  ok(/treff/.test(await a.textContent('#helpTreff')) && await a.locator('#helpTreff [data-act="veilGaTil"]').count() > 0, 'Søket i veiledningene gir treff med lenke til kapitlet');
  await a.locator('#helpTreff [data-act="veilGaTil"]').first().click(); await a.waitForTimeout(300);
  ok(await a.locator('#helpBody .veil-fokus').count() === 1 && await a.isHidden('#helpTreff'), 'Treffet åpner kapitlet i veiledningen');
  ok(await a.locator('#helpBody [data-act="veilVideo"]').count() === 0, 'Uten videofiler vises ingen videoknapp');
  await a.keyboard.press('Escape'); await a.waitForTimeout(200);
  const seen = [];
  for (const r of ['hub', 'flyplasser', 'brukere', 'logg', 'tilbakemeldinger', 'innstillinger', 'om', 'sammenligning', 'smsdata']) { await a.evaluate(x => { location.hash = x; }, r); await a.waitForTimeout(900); const t = await a.evaluate(() => document.querySelector('#main').innerText + document.querySelector('#rail').innerText); if (/fellesmapp|lukket nett|LPP-data|kunstig intelligens|Laget med KI|kvalitetssikres av dokumenteier|skjermingsverdig|ugradert informasjon/i.test(t)) seen.push(r); }
  ok(seen.length === 0, 'Ingen sider for Driftsadministrator har slik merking eller omtaler fellesmappe eller lukket nett ' + JSON.stringify(seen));
  ok(!/ugradert|skjermingsverdig/i.test(await a.evaluate(() => { location.hash = 'om'; return new Promise(r => setTimeout(() => r(document.querySelector('#main').textContent), 800)); })), 'Om-siden har ingen påminnelse om gradering');
  await a.evaluate(() => { location.hash = 'smsinnst'; }); await a.waitForTimeout(3000);
  ok(a.frames().length > 1, 'Driftsadministrator åpner sentrale SMS-innstillinger');

  // 2 Safety Manager på Nord
  const sm = await page('Safety Manager');
  await first(sm, 'sm@test.no', pw.sm);
  const smAps = await sm.evaluate(() => Object.keys(S.data.airports));
  ok(smAps.length === 1 && smAps[0] === nord, 'Safety Manager får bare sin egen landingsplass fra serveren');
  ok(await sm.evaluate(() => S.view === 'sms'), 'Safety Manager lander i SMS');
  await sm.waitForTimeout(2500);
  const fr = sm.frames().find(x => x !== sm.mainFrame());
  ok(!!fr, 'SMS åpner i rammen');
  await sm.screenshot({ path: OUT + 'n-sm-sms.png' });
  // Tilgjengelighet (D5): axe-core med reglene for WCAG 2.2 AA på portalen og i SMS-rammen. Hoppes over hvis axe-core ikke er installert.
  let axeSrc = null; try { axeSrc = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { console.log('MERK axe-core mangler, tilgjengelighetstesten hoppes over'); }
  if (axeSrc) for (const [navn, f] of [['portalen', sm.mainFrame()], ['SMS-rammen', fr]]) {
    const v = await f.evaluate(async src => { if (!window.axe) (0, eval)(src); const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }); return r.violations.map(x => x.id + ': ' + x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')); }, axeSrc);
    ok(v.length === 0, `Ingen WCAG-feil i ${navn} (axe-core) ` + JSON.stringify(v));
  }
  // Skriver til SMS via broen og leser tilbake
  const saved = await sm.evaluate(async aid => { const r = await Store.smsPatch(aid, { v: 1, keys: { site: { t: 'set', v: 'Testplass Nord' } } }); const d = await Store.smsGet(aid); return d && d.site; }, nord);
  ok(saved === 'Testplass Nord', 'Safety Manager lagrer i SMS på serveren');
  ok(await fr.evaluate(() => chStText('Sendt til MLFM') === 'Sendt til myndigheten' && chSent('Sendt til myndigheten') && chStText('') === 'Utkast'), 'Eldre status «Sendt til MLFM» leses som «Sendt til myndigheten»');
  ok(await sm.evaluate(() => !/Gradering|BEGRENSET|UGRADERT/.test(document.body.innerText)), 'Ingen gradering på sidene');
  ok(await fr.evaluate(() => !!document.querySelector('#startTilpass') && startCfg().length >= 4), 'Startsiden har «Tilpass startsiden» og brukerens valg');
  // Menyen på smal skjerm: sidemeny ned til 768 px, deretter en kort rad øverst med sidene som chips
  for (const [w, top] of [[1000, false], [800, false], [700, true], [390, true]]) {
    await sm.setViewportSize({ width: w, height: 900 }); await sm.evaluate(() => { renderRail(); }); await sm.waitForTimeout(300);
    const m = await sm.evaluate(() => { const r = document.querySelector('#rail').getBoundingClientRect(); const p = document.querySelector('.nav-pages'); return { w: r.width, h: r.height, pages: !!p && p.offsetParent !== null, chips: !!document.querySelector('.mob-sub') && document.querySelector('.mob-sub').offsetParent !== null }; });
    ok(top ? (m.h <= 80 && !m.pages && !m.chips) : (m.w < 400 && m.pages), `Menyen ved ${w} px: ${top ? 'én linje øverst (1.10.0)' : 'sidemeny'} ` + JSON.stringify(m));
    if (top) { await sm.click('.mob-menu'); await sm.waitForTimeout(200);
      const o = await sm.evaluate(() => { const v = s => [...document.querySelectorAll(s)].some(x => x.offsetParent !== null); return { pages: v('.nav-pages'), chips: v('.mob-sub') }; });
      ok(o.pages || o.chips, `Menyen ved ${w} px åpnes med menyknappen ` + JSON.stringify(o)); await sm.click('.mob-menu'); }
  }
  await sm.setViewportSize({ width: 1360, height: 900 }); await sm.screenshot({ path: OUT + 'n-sm-sms.png' });
  const rg = await sm.evaluate(() => { renderRail(); const p = document.querySelector('.nav-pages'); if (!p) return {}; const t = [...p.children].map(e => e.textContent.trim()); const d = t.indexOf('Daglig'), s = t.indexOf('Styring'); return { d, s, dag: t.slice(d + 1, s), sty: t.slice(s + 1) }; });
  ok(rg.d === 0 && rg.s > 1 && rg.sty.includes('Dokumentasjon') && !rg.sty.some(x => /Kalender|Journal/.test(x)), 'Sidemenyen i portalen er delt i Daglig og Styring ' + JSON.stringify(rg));
  const other = await sm.evaluate(async aid => { try { await Store.smsGet(aid); return 'fikk data'; } catch (e) { return e.code; } }, sor);
  ok(other === 'forbidden', 'Safety Manager får ikke lese SMS på en annen landingsplass (' + other + ')');
  // Sporbarhet (Liam 11.12.2026): hele kjeden fare → risikovurdering → sak → tiltak → verifisering → lukking → ny plassering i matrisen.
  const kj = await fr.evaluate(async () => {
    const k = {id:nextId('RA'), status:'Utkast', acceptance:null, reportIds:[], opNec:false, opNecText:'', monitoring:{verify:'', effect:'', pia:'', piaDate:'', piaResult:''}, revisions:[], createdBy:U.id || '',
      title:'Glatt oppstillingsplass', operation:'Vinterdrift', unit:S.site, trigger:'Hendelse/rapport', changeCat:'', srmType:'Sikkerhet', discipline:'Operasjoner', ormLevel:'2', timeframe:'Planlagt', reviewDate:addDays(today(), 180), areas:[], owner:'', ownerOk:false, sqep:[], desc:{},
      hazards:[{phase:'Hele aktiviteten', hazard:'Is på oppstillingsplassen', cause:'Underkjøling', consequence:'Fall og skade på luftfartøy', affected:'', existing:'', np:4, ns:'C', controls:[], rp:2, rs:'C', alarp:''}]};
    S.risks.push(k);
    const r = {id:nextId('RAP'), date:today(), time:'', title:'Fall på glatt apron', type:'Farlig forhold/avvik', area:'', location:'Apron', desc:'Is', immediate:'Strødd', severity:'C', anonymous:false, source:'Intern',
      status:'Tiltak', dept:'', reporter:MY_NAME, reporterId:U.id || '', createdBy:U.id || '', jc:{cls:'', note:'', q:{}}, capa:[{id:uid(), action:'Strø oftere ved underkjøling', owner:'f:smgr', due:addDays(today(), 7), status:'Fullført', doneAt:today()}],
      riskIds:[], inv:{}, feedback:{}, flow:[{at:lppStamp(), by:ME(), what:'Registrert'}]};
    S.reports.push(r); link(r.id, k.id); save('Test: sporbarhet', r.id); await saveChain; return {k:k.id, r:r.id};
  });
  const flyt = async (rid, steg, fyll) => { await fr.evaluate(id => showReport(id), rid); await fr.waitForTimeout(300); if (fyll) await fyll(); await fr.click(`#modalBody [data-flow="${steg}"]`); await fr.waitForTimeout(400); return fr.evaluate(id => S.reports.find(x => x.id === id).status, rid); };
  let kst = await flyt(kj.r, 'toEval', async () => { await fr.fill('#modalBody #f-cause', 'Manglende strøing ved underkjøling'); await fr.check('#modalBody input[name="cg"][value="prosedyre"]'); });
  ok(kst === 'Evaluering', 'Kjeden: saken med fullført tiltak sendes til evaluering (' + kst + ')');
  kst = await flyt(kj.r, 'toClose', async () => { await fr.selectOption('#modalBody #f-resP', '1'); await fr.selectOption('#modalBody #f-resS', 'C'); });
  ok(kst === 'Evaluering', 'Kjeden: saken kan ikke sendes til lukking før tiltaket er verifisert');
  kst = await flyt(kj.r, 'toClose', async () => { await fr.check('#modalBody input[name="verify"]'); await fr.fill('#modalBody #f-verifyWhy', 'Liten plass, ingen andre kan verifisere i dag.'); /* 1.105.0: eget tiltak verifiseres med begrunnelse */ await fr.fill('#modalBody #f-evaluation', 'Ingen nye fall'); await fr.selectOption('#modalBody #f-resP', '1'); await fr.selectOption('#modalBody #f-resS', 'C'); });
  ok(kst === 'Til lukking', 'Kjeden: verifisert tiltak og restrisiko sender saken til lukking (' + kst + ')');
  kst = await flyt(kj.r, 'close');
  ok(kst === 'Lukket', 'Kjeden: saken lukkes (' + kst + ')');
  await fr.evaluate(() => closeModal()); await fr.evaluate(async () => { await saveChain; });
  const spor = await sm.evaluate(async ([aid, k, r]) => { const d = await Store.smsGet(aid); const R = d.risks.find(x => x.id === k), S2 = d.reports.find(x => x.id === r); return { reportIds: R.reportIds, move: !!R.movePend, from: R.movePend && R.movePend.from, riskIds: S2.riskIds, ver: S2.capa.every(c => c.status === 'Verifisert'), status: S2.status }; }, [nord, kj.k, kj.r]);
  ok(spor.reportIds.includes(kj.r) && spor.riskIds.includes(kj.k) && spor.ver && spor.status === 'Lukket', 'Kjeden: serveren har koblingen begge veier, verifisert tiltak og lukket sak ' + JSON.stringify(spor));
  ok(spor.move && spor.from === kj.r, 'Kjeden: risikovurderingen får forslag om ny plassering etter de verifiserte tiltakene');
  const risikoTekst = await fr.evaluate(k => { showRisk(k); const t = document.querySelector('#modalBody').innerText; closeModal(); return t; }, kj.k);
  ok(/Sporbarhet/.test(risikoTekst) && risikoTekst.includes(kj.r), 'Kjeden: risikovurderingen viser saken under Sporbarhet');
  ok(await fr.evaluate(k => myTasks().some(t => t.id === 'rmove:' + k), kj.k), 'Kjeden: Safety Manager får oppgaven «Risiko: bekreft ny plassering»');

  // Kompetanse når en bruker opprettes (1.102.0): det personen har fra før registreres med grunnlag, resten får oppfølging (gult), ikke «Mangler».
  await fr.evaluate(async () => { S.depts.push({id:'d-komp', name:'Kurs', members:[], duties:[], reqs:[{id:'kp-t1', name:'Testkurs 1', validMonths:24}, {id:'kp-t2', name:'Testkurs 2', validMonths:12}]}); save('Test: avdeling med krav'); await saveChain; });
  await mk('komp@test.no', 'Kim Kompetanse', 'user', [nord], []);
  const kid = await sm.evaluate(async aid => { await refreshStaff(); return ((S.staff[aid] || []).find(x => x.name === 'Kim Kompetanse') || {}).id; }, nord);
  const komp = await sm.evaluate(async ([aid, uid]) => { await UserOrg.load(true); const o = { dept: 'd-komp', roles: [], comp: { 'kp-t1': { date: '2026-01-05' } }, basis: '' };
    const reqs = UserOrg.reqsFrom(UserOrg.depts[aid], UserOrg.roles[aid], o).map(x => x.q.id), html = UserOrg.compBlock(aid, o), utenGrunnlag = UserOrg.compProblems({ [aid]: o });
    o.basis = 'Kursbevis sett, kopi i personalmappen'; const medGrunnlag = UserOrg.compProblems({ [aid]: o }); await UserOrg.apply(uid, { [aid]: o });
    const d = await Store.smsGet(aid), c1 = d.comps.find(x => x.id === uid + ':kp-t1'), c2 = d.comps.find(x => x.id === uid + ':kp-t2');
    return { reqs, felt: /Testkurs 1/.test(html) && /Grunnlag/.test(html), utenGrunnlag, medGrunnlag, c1: c1 && c1.prior && c1.prior.byId === ME().id && c1.prior.basis, c2: c2 && !c2.date && c2.due === lppDay(30),
      journal: (d.journal || []).some(j => j.kind === 'opprettelse' && /Testkurs 1/.test(j.text) && /Kursbevis sett/.test(j.text)) }; }, [nord, kid]);
  ok(komp.reqs.join() === 'kp-t1,kp-t2' && komp.felt, 'Ny bruker: kompetansekravene i avdelingen vises i skjemaet ' + JSON.stringify(komp.reqs));
  ok(/grunnlaget/.test(komp.utenGrunnlag) && komp.medGrunnlag === '', 'Ny bruker: dato uten grunnlag stoppes før brukeren opprettes');
  ok(komp.c1 === 'Kursbevis sett, kopi i personalmappen' && komp.journal, 'Ny bruker: kompetansen fra før er lagret med grunnlag, stemplet av serveren og ført i journalen');
  ok(komp.c2, 'Ny bruker: krav uten dato får oppfølging om 30 dager');
  const kst2 = await fr.evaluate(async uid => { await new Promise(r => setTimeout(r, 300)); const d = await BR.load(); S = JSON.parse(JSON.stringify(d)); ensureDepts(S); BASE = JSON.parse(JSON.stringify(d)); NEEDS0 = compNeeds(S.depts, S.roles);
    const q1 = reqById('kp-t1'), q2 = reqById('kp-t2'); return [compStatus(compOf(uid, 'kp-t1'), q1)[1], compStatus(compOf(uid, 'kp-t2'), q2)[1]]; }, kid).catch(e => String(e));
  ok(Array.isArray(kst2) && kst2[0] === 'ok' && kst2[1] === 'warn', 'Ny bruker: ingenting er rødt dag 1 (gyldig og oppfølging) ' + JSON.stringify(kst2));
  const nyRolle = await fr.evaluate(async uid => { const d = S.depts.find(x => x.id === 'd-komp'); d.reqs.push({id:'kp-t3', name:'Testkurs 3'}); save('Test: nytt krav'); await saveChain;
    const fr0 = compOf(uid, 'kp-t3'); const nyttKrav = !!fr0 && fr0.due === addDays(today(), 30); const ny = (CTX.people || [])[0]; if (!ny) return 'ingen personer'; d.members = [...(d.members || []), ny.id]; save('Test: ny i avdelingen'); await saveChain;
    const c = compOf(ny.id, 'kp-t3'); return { nyttKrav, ny: !!c && c.due === addDays(today(), 30) && compStatus(c, reqById('kp-t3'))[1] === 'warn' }; }, kid);
  ok(nyRolle.nyttKrav && nyRolle.ny, 'Nytt krav i avdelingen eller ny i avdelingen i SMS: krav som mangler, får oppfølging (gult) ' + JSON.stringify(nyRolle));
  const fp = await fr.evaluate(async () => { const c = {id:'k-test-for', title:'Testkontroll før LuBaS', service:'', ref:'', intervalDays:30, freq:'Hver måned', source:'lokal', active:true, records:[]}; S.checks.push(c); save('Test: ny kontroll'); await saveChain;
    const ny = checkStatus(c); if (ny.tone === 'crit' || !/^Første innen/.test(ny.label)) return 'ny kontroll er rød: ' + JSON.stringify(ny);
    c.records.push({id:uid(), date:addDays(today(), -3), by:MY_NAME, result:'Utført', note:'Utført før LuBaS. Grunnlag: Protokoll', prior:{basis:'Protokoll i tidligere system'}, due:'', onTime:null}); save('Test: før LuBaS'); await saveChain;
    const d = await BR.load(), r = d.checks.find(x => x.id === c.id).records[0]; return r.prior && r.prior.byId === U.id && checkStatus(c).tone !== 'crit' ? 'ok' : JSON.stringify(r); });
  ok(fp === 'ok', 'Kontroll: ny kontroll er ikke rød dag 1, og sist utført før LuBaS lagres, stemples på serveren og gir neste frist ' + fp);

  // 3 Bruker på Sør ser ikke Nord
  const us = await page('Bruker Sør');
  await first(us, 'sor@test.no', pw.sor);
  ok(JSON.stringify(await us.evaluate(() => Object.keys(S.data.airports))) === JSON.stringify([sor]), 'Bruker på Sør ser bare Sør');
  const staffKeys = await us.evaluate(() => Object.keys(S.staff || {}));
  ok(!staffKeys.includes(nord), 'Bruker på Sør får ikke personene på Nord');

  // 4 Lesetilgang kan ikke skrive
  const rd = await page('Lesetilgang');
  await first(rd, 'les@test.no', pw.reader);
  const w = await rd.evaluate(async aid => { try { await Store.smsPatch(aid, { v: 1, keys: { site: { t: 'set', v: 'x' } } }); return 'lagret'; } catch (e) { return e.code; } }, nord);
  ok(w === 'forbidden', 'Lesetilgang kan ikke lagre (' + w + ')');

  // 5 Driftsadministrator uten innsyn i innhold (UI-punkt 1), og roller etter plasstype (UI-punkt 3)
  await a.evaluate(() => { S.ui.compare.at = 0; location.hash = 'hub'; renderAll(); }); await a.waitForTimeout(2500);
  const hubTxt = await a.textContent('#main');
  ok(!(await a.$('#main [data-act="hubOpen"]')) && !/Åpne SMS/.test(hubTxt), 'Driftsadministrator har ikke «Åpne SMS» på kortene');
  ok(!/Sara Safety/.test(hubTxt) && /I bruk|Under oppsett/.test(hubTxt) && /Åpne saker/.test(hubTxt), 'Kortene viser status og antall, ikke navn ' + hubTxt.slice(0, 600));
  const ib = await a.$('#main .info-btn');
  ok(!!ib, 'Kortene har (i)-forklaring');
  await ib.click();
  ok(await a.evaluate(() => { const b = document.querySelector('#main .info-btn'); return b.getAttribute('aria-expanded') === 'true' && !document.getElementById(b.getAttribute('aria-controls')).hidden; }), '(i) åpner forklaringen ved klikk');
  await a.keyboard.press('Escape');
  ok(await a.evaluate(() => { const b = document.querySelector('#main .info-btn'); return b.getAttribute('aria-expanded') === 'false' && document.getElementById(b.getAttribute('aria-controls')).hidden && document.activeElement === b; }), 'Esc lukker forklaringen og gir fokus tilbake');
  await a.screenshot({ path: OUT + 'n-admin-kort.png' });
  const admSms = await a.evaluate(async aid => { try { await Store.smsGet(aid); return 'fikk data'; } catch (e) { return e.code; } }, nord);
  ok(admSms === 'forbidden', 'Driftsadministrator får ikke lese SMS (' + admSms + ')');
  ok(await a.evaluate(() => { location.hash = 'sms'; return new Promise(r => setTimeout(() => r(S.view !== 'sms'), 600)); }), 'Driftsadministrator kommer ikke inn i SMS via adressen');
  const roller = await a.evaluate(() => [keyFuncs({ mil: true, easa: false }), keyFuncs({ mil: false, easa: true }), keyFuncs({ mil: true, easa: true })].map(l => l.map(x => x[2]).join(',')));
  ok(roller[0] === 'SM,Landingsplassjef' && roller[1] === 'SM,AM,CMM' && roller[2] === 'SM,Landingsplassjef,AM,CMM', 'Rollene på kortene følger plasstypen ' + JSON.stringify(roller));

  // 5b Top-administrator (1.115.0, SaaS-modellen): kundens øverste administrator. Brukere på alle kundens plasser, uten innholdet.
  await a.evaluate(() => { location.hash = 'brukere'; S.ui.users.list = null; renderMain(); }); await a.waitForTimeout(1500);
  await a.click('[data-act="userNew"]'); await a.waitForTimeout(300);
  await a.fill('#nuUser', 'top@test.no'); await a.fill('#nuName', 'Tina Toppadmin');
  await a.check('input[name="nuRole"][value="topadm"]'); await a.waitForTimeout(400);
  ok(await a.isVisible('select[data-change="userNewKunde"]') && !(await a.$('[data-act="userNewAirport"]')), 'Driftsadministrator velger kunde, ikke landingsplasser, for en Top-administrator');
  await a.selectOption('select[data-change="userNewKunde"]', 'k1'); await a.fill('#henv-ny', 'Kundens bestilling 2026-02');
  await a.click('[data-act="userCreate"]'); await a.waitForTimeout(1500);
  const topPw = await a.evaluate(() => S.ui.users.secret && S.ui.users.secret.pw);
  ok(!!topPw, 'Driftsadministrator oppretter en Top-administrator for kunden');
  await a.click('[data-act="userSecretClose"]').catch(() => {});
  const tp = await page('Top-administrator');
  await first(tp, 'top@test.no', topPw);
  ok(await tp.evaluate(() => S.view === 'brukere' && AUTHUSER.role === 'topadm'), 'Top-administrator lander på Brukere og organisasjon');
  ok(JSON.stringify(await tp.evaluate(() => Object.keys(S.data.airports).sort())) === JSON.stringify([nord, sor].sort()), 'Top-administrator får kundens plasser fra serveren');
  await tp.waitForTimeout(1500);
  const tpRail = await tp.textContent('#rail'), tpMain = await tp.evaluate(() => { const t = document.querySelector('#main table.tbl'); return t ? t.textContent : ''; });
  ok(!(await tp.$('#rail [data-act="hubOpen"]')) && !(await tp.$('#rail a[href="#hub"]')) && !tpRail.includes('Min oversikt'), 'Menyen har ingen inngang til SMS eller landingsplassene');
  ok(tpMain.includes('sm@test.no') && tpMain.includes('sor@test.no') && !tpMain.includes(ADMIN), 'Brukerlisten har kundens brukere, ikke Driftsadministrator');
  ok(!(await tp.$('[data-act="usersTab"]')), 'Ingen faner for avdelinger og innstillinger i SMS');
  ok(await tp.evaluate(() => { location.hash = 'sms'; return new Promise(r => setTimeout(() => r(S.view === 'brukere'), 700)); }), 'Top-administrator kommer ikke inn i SMS via adressen');
  const tpSms = await tp.evaluate(async aid => { try { await Store.smsGet(aid); return 'fikk data'; } catch (e) { return e.code; } }, nord);
  ok(tpSms === 'forbidden', 'Top-administrator får ikke lese SMS (' + tpSms + ')');
  await tp.click('[data-act="userNew"]'); await tp.waitForTimeout(300);
  ok(!(await tp.$('input[name="nuRole"][value="topadm"]')) && !(await tp.$('input[name="nuRole"][value="admin"]')), 'Top-administrator kan ikke gi tilgangsnivåene Driftsadministrator og Top-administrator');
  await tp.fill('#nuUser', 'top.ny@test.no'); await tp.fill('#nuName', 'Nils Nyansatt');
  await tp.click(`[data-act="userNewAirport"][data-a="${sor}"]`); await tp.waitForTimeout(200);
  await tp.click('[data-act="userCreate"]'); await tp.waitForTimeout(1500);
  ok(await tp.evaluate(() => !!(S.ui.users.secret && S.ui.users.secret.pw) && S.ui.users.list.some(x => x.username === 'top.ny@test.no')), 'Top-administrator oppretter en bruker på en av kundens plasser');
  await tp.screenshot({ path: OUT + 'n-top-administrator.png' });
  ok(tp.errs.length === 0, 'Ingen feil i nettleseren for Top-administrator ' + JSON.stringify(tp.errs));
  await tp.close();

  // 6 Nullstill tofaktor og utlogging
  await a.evaluate(() => { location.hash = 'brukere'; S.ui.users.list = null; renderMain(); }); await a.waitForTimeout(1500);
  const sorId = await a.evaluate(() => (S.ui.users.list || []).find(x => x.username === 'sor@test.no').id);
  await a.click(`[data-act="userResetTotp"][data-id="${sorId}"]`); await a.waitForTimeout(1000);
  ok((await a.textContent('#toasts')).includes('Tofaktor er nullstilt'), 'Driftsadministrator nullstiller tofaktor');
  await us.reload(); await us.waitForTimeout(1500);
  ok(await us.evaluate(() => S.storage === 'server' && !!AUTHUSER), 'Bruker er fortsatt innlogget etter ny innlasting (økten lever)');
  await us.evaluate(() => Actions.logout()); await us.waitForTimeout(1500);
  ok(await us.isVisible('form[data-submit="webLogin"]'), 'Logg ut gir innloggingen');
  await us.fill('#gUser', 'sor@test.no'); await us.fill('#gPw', NEWPW); await us.click('button[type=submit]'); await us.waitForTimeout(800);
  ok(await us.isVisible('img[alt^="QR-kode"]'), 'Etter nullstilling settes tofaktor opp på nytt');

  // 6b EASA: plass med bare EASA (Delta) og plass med begge (Echo), lagt inn i skjemaet
  async function newAp(name, icao, mil, easa, code, less) {
    await a.evaluate(() => { location.hash = 'flyplasser'; }); await a.waitForTimeout(700);
    await a.click('[data-act="apNew"]'); await a.waitForTimeout(400); await a.fill('#apName', name); await a.fill('#apIcao', icao);
    if (!mil) await a.uncheck('input[data-bind="ui.airports.draft.mil"]');
    if (easa) { await a.check('input[data-bind="ui.airports.draft.easa"]'); await a.waitForTimeout(300); await a.fill('#apCert', 'NO.ADR.' + icao); await a.selectOption('#apCode', String(code));
      if (less) { await a.check('input[data-bind="ui.airports.draft.lessComplex"]'); await a.waitForTimeout(300); } }
    await best(a); await a.click('[data-act="apSave"]'); await a.waitForTimeout(1500);
    return a.evaluate(n => Object.values(S.data.airports).find(x => x.name === n), name);
  }
  const none = await newAp('Testplass Ingen', 'ZZTX', false, false);
  ok(!none, 'Landingsplass uten regelverk avvises');
  await a.click('[data-act="apCancel"]').catch(() => {});
  const lessFail = await newAp('Testplass Feil', 'ZZTF', false, true, 3, true);
  ok(!lessFail, '«Mindre kompleks» uten dokumentert avklaring avvises');
  await a.click('[data-act="apCancel"]').catch(() => {});
  const delta = await newAp('Testplass Delta', 'ZZTD', false, true, 3);
  ok(delta && delta.easa && !delta.mil && delta.codeNumber === 3 && delta.certNo === 'NO.ADR.ZZTD', 'EASA-plass lagret med kodetall og sertifikatnummer');
  // Sertifikatet (1.94.0, ADR.OR.B.005, B.030 og B.035)
  const cert = await a.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), a0 = Object.values(S.data.airports).find(x => x.name === 'Testplass Delta'), o = {};
    o.mangler = plassMangler(a0).includes('dato sertifikatet ble utstedt') && plassMangler(a0).includes('vilkår og rettigheter i sertifikatet');
    const b = { ...a0, certStatus: 'tilbakekalt', certEnd: lppDay(-2) }; o.frist = plassFrister(b).some(x => x.kind === 'Sertifikat' && x.tone === 'crit' && /ADR\.OR\.B\.035\(b\)/.test(x.ref));
    o.returnert = !plassFrister({ ...b, certReturned: lppDay(-1) }).some(x => x.kind === 'Sertifikat');
    return o; });
  await a.evaluate(() => { location.hash = 'flyplasser'; }); await a.waitForTimeout(600);
  await a.click(`[data-act="apEdit"][data-id="${delta.id}"]`); await a.waitForTimeout(400);
  const kanRedigere = !!(await a.$('#apCertTerms'));
  if (kanRedigere) { await a.fill('#apCertFra', '2020-05-01'); await a.fill('#apCertTerms', 'Drift dag og natt, kode 3C'); await best(a); await a.click('[data-act="apSave"]'); await a.waitForTimeout(1500); }
  const d2 = await a.evaluate(n => Object.values(S.data.airports).find(x => x.name === n), 'Testplass Delta');
  ok(cert.mangler && cert.frist && cert.returnert && kanRedigere && d2.certIssued === '2020-05-01' && d2.certTerms === 'Drift dag og natt, kode 3C' && d2.certStatus === 'gyldig', 'EASA-plass (1.94.0): sertifikatets dato, vilkår og rettigheter, og frist for å returnere et sertifikat som er overgitt eller tilbakekalt ' + JSON.stringify(cert) + ' ' + kanRedigere);
  const echo = await newAp('Testplass Echo', 'ZZTE', true, true, 2);
  ok(echo && echo.easa && echo.mil, 'Plass med begge regelverk lagret');
  ok((await a.textContent('#main')).includes('Militær landingsplass · EASA-sertifisert'), 'Registeret viser profilen');
  pw.dsm = await mk('dsm@test.no', 'Dina Delta', 'mgmt', [delta.id], ['smgr']);
  pw.esm = await mk('esm@test.no', 'Erik Echo', 'mgmt', [echo.id], ['smgr']);
  pw.dam = await mk('dam@test.no', 'Dag Ansvarlig', 'mgmt', [delta.id], ['am']);
  pw.dops = await mk('dops@test.no', 'Ola Operativ', 'mgmt', [delta.id], ['ops']); // rollemodellen 1.112.0
  pw.dtrm = await mk('dtrm@test.no', 'Tina Opplæring', 'mgmt', [delta.id], ['trm']);
  ok(!!pw.dam, 'Ansvarlig leder kan opprettes på EASA-plass');

  const es = await page('Safety Manager Echo'); await first(es, 'esm@test.no', pw.esm); await es.waitForTimeout(2500);
  const ef = await smsFrame(es);
  const echoSms = ef ? await ef.evaluate(() => { const c = id => S.checks.find(x => x.id === id) || {}; return { pt2: c('k-pt2').intervalDays, ref: c('k-el1').ref, ins7: !!S.checks.find(x => x.id === 'k-e-ins7'), lps: !!S.roles.find(r => r.id === 'c-lps'), am: !!S.roles.find(r => r.id === 'c-am'), scale: S.matrix.scale, insx: checkStatus(c('k-e-insx')).label }; }) : {};
  ok(echoSms.pt2 === 1, 'Begge regelverk: EASA-hyppigheten etter kodetall 2 gjelder (k-pt2 = 1 døgn)');
  ok(/^AMC1 ADR\.OPS\.C\.015/.test(echoSms.ref || '') && !/·/.test(echoSms.ref || ''), 'Punkt som også var militært, har bare EASA-henvisningen: ' + echoSms.ref);
  ok(echoSms.ins7 && echoSms.lps && echoSms.am && echoSms.scale === 'ICAO', 'Begge regelverk: EASA-punkter, landingsplassjef og ICAO-matrisen');
  ok(echoSms.insx === 'Ved behov', 'Hendelsesstyrt kontroll vises «Ved behov»');
  ok(await es.isVisible('a[href="#samsvar"]'), 'Samsvarsovervåking i menyen på plass med EASA');

  const ds = await page('Safety Manager Delta'); await first(ds, 'dsm@test.no', pw.dsm); await ds.waitForTimeout(2500);
  const df = await smsFrame(ds);
  // Rollemodellen (1.111.0): menyen følger rollen, og Safety Manager uten fullmakten Administrator har ikke brukeradministrasjonen.
  const smMeny = df ? await df.evaluate(() => Object.keys(VIEWS)) : [];
  ok(smMeny.includes('journal') && smMeny.includes('sikring') && smMeny.includes('revisjoner'), 'Rollemodellen: Safety Manager ser hele SMS ' + JSON.stringify(smMeny));
  const opps = df ? await df.evaluate(() => { const t = viewLocalSettings('sms'), l = viewLocalSettings(); return { sm: /Eskalering/.test(t) && /Grenser for indikatorene/.test(t) && !/Last opp kart|Fagområder<\/h2>/.test(t), lubas: !/Grenser for indikatorene|Eskalering/.test(l) }; }) : {};
  ok(smMeny.includes('oppsett') && opps.sm && opps.lubas, 'Rollemodellen: Safety Manager har SMS-oppsett (frister, eskalering, indikatorer), Administrator har oppsettet av LuBaS ' + JSON.stringify(opps));
  ok(!(await ds.isVisible('a[href="#brukere"]')), 'Rollemodellen: Safety Manager uten Administrator har ikke Brukere i menyen');
  const amSide = await page('Ansvarlig leder Delta'); await first(amSide, 'dam@test.no', pw.dam); await amSide.waitForTimeout(2500);
  const dlf = await smsFrame(amSide), amMeny = dlf ? await dlf.evaluate(() => Object.keys(VIEWS)) : [];
  ok(['oversikt', 'bilde', 'risiko', 'endringer', 'komiteer'].every(k => amMeny.includes(k)) && !amMeny.includes('journal') && !amMeny.includes('sikring'), 'Rollemodellen: ansvarlig leder ser sidene for sine oppgaver ' + JSON.stringify(amMeny));
  await amSide.close();
  // Rollemodellen (1.112.0): leder for operative tjenester og opplæringsleder får menyen for sine oppgaver.
  const opsSide = await page('Operativ leder Delta'); await first(opsSide, 'dops@test.no', pw.dops); await opsSide.waitForTimeout(2500);
  const opsF = await smsFrame(opsSide), opsMeny = opsF ? await opsF.evaluate(() => Object.keys(VIEWS)) : [];
  ok(['oversikt', 'rapporter', 'risiko', 'sikring', 'arbeid', 'journal'].every(k => opsMeny.includes(k)) && !opsMeny.includes('revisjoner') && !opsMeny.includes('oppsett'), 'Rollemodellen: leder for operative tjenester ser sidene for driften ' + JSON.stringify(opsMeny));
  await opsSide.close();
  const trmSide = await page('Opplæringsleder Delta'); await first(trmSide, 'dtrm@test.no', pw.dtrm); await trmSide.waitForTimeout(2500);
  const trmF = await smsFrame(trmSide), trmMeny = trmF ? await trmF.evaluate(() => Object.keys(VIEWS)) : [];
  ok(trmMeny.includes('organisasjon') && !trmMeny.includes('risiko') && !trmMeny.includes('journal'), 'Rollemodellen: opplæringsleder ser organisasjon og kompetanse ' + JSON.stringify(trmMeny));
  await trmSide.close();
  const dSms = df ? await df.evaluate(() => { const c = id => S.checks.find(x => x.id === id) || {}; return { pt2: c('k-pt2').intervalDays, ref: c('k-pt2').ref, lps: !!S.roles.find(r => r.id === 'c-lps'), am: !!S.roles.find(r => r.id === 'c-am'), alle: !!S.roles.find(r => r.id === 'c-e-alle'), scale: S.matrix.scale, mil: S.checks.filter(x => (x.regelverk || []).length === 1 && x.regelverk[0] === 'mil').length, wha: checkStatus(c('k-e-wha')).label }; }) : {};
  ok(dSms.pt2 === 0.5 && /^AMC1 ADR\.OPS\.B\.015/.test(dSms.ref || ''), 'Bare EASA: EASA-varianten med hyppighet etter kodetall 3 (0,5 døgn)');
  ok(!dSms.lps && dSms.am && dSms.alle && dSms.mil === 0, 'Bare EASA: ingen militære roller eller kontroller, EASA-rollene er med');
  ok(dSms.scale === 'ICAO', 'Bare EASA: ICAO-matrisen');
  // Bare EASA: ingen militære tekster i Rapporter, Saker og Risiko
  const dTxt = df ? await df.evaluate(() => { const out = {}; UI.prTab = 'aars'; out.rap = viewProducts(); out.prTab = UI.prTab; out.saker = viewReports(); out.risk = viewRisks(); out.chain = chainTxt(); out.ops = statusBar(); return out; }) : {};
  ok(dTxt.prTab === 'rapporter' && !/MLFM|BL 391/.test(dTxt.rap || 'MLFM'), 'Bare EASA: Rapporter har ikke MLFM-fanene eller årsrapporten til MLFM');
  ok(/Risikovurdering/.test(dTxt.risk || '') && !/Luftforsvaret|ORM/.test(dTxt.risk || 'ORM'), 'Bare EASA: Risiko sier risikovurdering, ikke ORM');
  ok(dTxt.chain === 'til Luftfartstilsynet' && /til Luftfartstilsynet/.test(dTxt.saker || '') && !/kommandolinjen|AATMP/.test(dTxt.saker || 'AATMP'), 'Bare EASA: betydelige saker rapporteres til Luftfartstilsynet');
  ok(/Landingsplassen: I drift/.test(dTxt.ops || ''), 'Statuslinjen sier «I drift»');
  const civ = df ? await df.evaluate(() => new Promise(r => { document.body.insertAdjacentHTML('beforeend', '<div id="civT">+ Ny ORM · ORM-analyser</div><textarea id="civA">ORM</textarea>'); setTimeout(() => { const o = [document.getElementById('civT').textContent, document.getElementById('civA').value, document.body.innerText.includes('ORM')]; document.getElementById('civT').remove(); document.getElementById('civA').remove(); r(o); }, 200); })) : [];
  ok(civ[0] === '+ Ny risikovurdering · Risikovurderinger' && civ[1] === 'ORM' && civ[2] === false, 'Bare EASA: ORM vises som risikovurdering, skjemafelt røres ikke');
  const eCiv = ef ? await ef.evaluate(() => civStr('+ Ny ORM')) : '';
  ok(eCiv === '+ Ny risikovurdering', 'Plass med begge: eldre ORM-tekst vises som risikovurdering');
  // 1.4.0: sentralt innhold fra før (Luftforsvarets bestemmelser) blir lokalt på plassen. Ingenting slettes.
  const mig = ef ? await ef.evaluate(() => { const st = JSON.parse(JSON.stringify(S));
    const lps = st.roles.find(r => r.id === 'c-lps'); if (lps) lps.reqs.push({id:'lps1', name:'Grunnkurs landingsplassdrift', ref:'Gammel henvisning', source:'sentral', required:true, validMonths:null});
    st.roles.push({id:'c-lpos', key:'lpos', title:'Landingsplassoperativ sjef (LPOS)', ref:'Gammel henvisning', source:'sentral', dept:'d-led', reqs:[{id:'lpos1', name:'Grunnkurs', source:'sentral'}], duties:['Leder daglig drift'], boards:[]});
    st.checks.push({id:'k-br1', service:'Brann og redning', title:'Påkledningsdrill', intervalDays:30, freq:'Minst månedlig', ref:'Gammel henvisning', source:'sentral', owner:'', docWhere:'', debrief:true, records:[]});
    st.boards.push({code:'LPF', name:'Landingsplassforum', freqMonths:6, chair:'Landingsplassjef', source:'sentral', ref:'Gammel henvisning', topics:[], mandate:[], invitees:[]});
    st.hazLib.push({id:'hl5', title:'Brann ved tanking', cause:'', consequence:'', controls:[], ref:'Gammel henvisning', source:'sentral'});
    st.matrix = {scale:'LF', cells:PRESETS.LF(), source:'sentral'};
    applyMaster(st, CTX.master); ensureDepts(st);
    const f = (k, id, key = 'id') => st[k].find(x => x[key] === id) || {};
    return { lpos: f('roles', 'c-lpos'), lpsReq: ((f('roles', 'c-lps').reqs || []).find(q => q.id === 'lps1') || {}), br1: f('checks', 'k-br1'), lpf: f('boards', 'LPF', 'code'), hl5: f('hazLib', 'hl5'), mx: st.matrix, tag: srcTag(f('checks', 'k-br1')) }; }) : {};
  ok(mig.lpos && !mig.lpos.id, 'Migrering 1.13.0: den sentrale rollen LPOS er tatt helt ut og blir ikke lokal');
  ok(mig.lpsReq.source === 'lokal' && mig.br1.source === 'lokal' && mig.lpf.source === 'lokal' && mig.hl5.source === 'lokal', 'Migrering 1.4.0: krav, kontroll, møteforum og fare blir lokale, ingenting slettes');
  ok(mig.mx && mig.mx.scale === 'LF' && mig.mx.source === 'lokal' && /fra før 1\.4\.0/.test(mig.tag || ''), 'Migrering 1.4.0: matrisen fra før beholdes som lokal, og lokalt innhold er merket');
  // Oppstartsveiviser på ny plass (Delta)
  const onb = df ? await df.evaluate(() => new Promise(r => { const o = {on:onbOn(S), pend:onbPending().length, all:onbItems().length, reqAct:S.checks.filter(c => c.required && c.active).length, crit:S.checks.filter(c => c.active && checkStatus(c).tone === 'crit').length};
    onbForm(); const b = document.getElementById('onbForm'); document.getElementById('onbAllReq').click();
    const items = onbItems(), opt = items.findIndex(i => !i.req); if (opt >= 0) b.querySelector(`[name="v${opt}"]`).value = 'off';
    b.requestSubmit(); o.blocked = opt >= 0 && !items[opt].x.onb;
    if (opt >= 0) b.querySelector(`[name="r${opt}"]`).value = 'Gjelder ikke denne plassen';
    const reqI = items.findIndex((i, n) => i.kind === 'check' && n !== opt && ckDays(i.x) != null); if (reqI >= 0) b.querySelector(`[name="v${reqI}"]`).value = 'on'; if (reqI >= 0) b.querySelector(`[name="d${reqI}"]`).value = addDays(today(), 10);
    b.requestSubmit();
    setTimeout(() => { const now = onbItems(), key = i => i.kind + ':' + (i.x.id || i.x.code), find = i => (now.find(x => key(x) === key(i)) || {x:{}}).x; const rc = reqI >= 0 ? find(items[reqI]) : null, ox = opt >= 0 ? find(items[opt]) : {onb:{state:'off', reason:'Gjelder ikke denne plassen'}}; o.dbg = JSON.stringify({j:(S.journal || []).slice(0, 3)}); o.after = {pend:onbPending().length, off:ox.onb && ox.onb.state, reason:(ox.onb || {}).reason, start:rc ? checkStatus(rc).label : 'Starter', jr:(S.journal || []).some(j => j.kind === 'oppstart' && /Begrunnelse: Gjelder ikke/.test(j.text))}; r(o); }, 1500); })) : {};
  ok(onb.on && onb.pend === onb.all && onb.reqAct === 0 && onb.crit === 0, 'Ny plass: alt er «Ikke aktivert», ingen frister og ingen avvik');
  ok(onb.blocked, 'Oppstart: bortvalg uten begrunnelse stoppes');
  ok(onb.after && onb.after.off === 'off' && onb.after.reason === 'Gjelder ikke denne plassen' && onb.after.jr, 'Oppstart: bortvalg med begrunnelse lagres og står i journalen');
  ok(onb.after && /^Starter /.test(onb.after.start), 'Oppstart: fristen regnes fra startdatoen');
  // Pilottest 14.12.2026: en ny kontroll som tas i bruk mens oppstarten pågår, blir stående i bruk etter ny lasting
  const onbNy = df ? await df.evaluate(() => new Promise(r => { const lag = (tittel, paa) => { checkForm(); const fm = document.getElementById('ckForm');
      fm.querySelector('#f-title').value = tittel; fm.querySelector('#f-intervalDays').value = '1'; fm.querySelector('[name="active"]').checked = paa;
      for (const el of fm.querySelectorAll('[required]')) if (!el.value) { if (el.tagName === 'SELECT') el.value = [...el.options].map(x => x.value).find(Boolean) || ''; else el.value = el.type === 'number' ? '1' : 'Lokal prosedyre'; }
      fm.requestSubmit(); };
    lag('Lokal kontroll i bruk', true); lag('Lokal kontroll ikke valgt', false);
    setTimeout(() => { const kopi = ensureDepts(JSON.parse(JSON.stringify(S))), f = t => kopi.checks.find(c => c.title === t) || {};
      r({on:onbOn(S), paa:f('Lokal kontroll i bruk'), av:f('Lokal kontroll ikke valgt'), jr:(S.journal || []).some(j => j.kind === 'oppstart' && /Tatt i bruk fra .*Lokal kontroll i bruk/.test(j.text))});
      S.checks = S.checks.filter(c => !/^Lokal kontroll /.test(c.title)); }, 400); })) : {};
  ok(onbNy.on && onbNy.paa.active === true && onbNy.paa.onb && onbNy.paa.onb.state === 'on' && onbNy.jr, 'Oppstart: en ny kontroll som krysses av for «I bruk», blir stående i bruk etter ny lasting, og valget står i journalen');
  ok(onbNy.av && onbNy.av.active === false && !onbNy.av.onb, 'Oppstart: en ny kontroll uten avkrysning venter på valg i oppstarten');
  // Bytte av regelverk (Liam 14.12.2026): ny oppstartsrunde. Kontroller fra det gamle regelverket settes til ikke i bruk, det som fortsatt gjelder, står i bruk.
  const regB = df ? await df.evaluate(() => { const k = JSON.parse(JSON.stringify(S)), naa = [...CTX.profile.regs].sort().join(',');
    k.onboard = {startedAt:'2026-01-01', doneAt:'2026-01-02', doneBy:'Test'}; k.regelverk = naa === 'easa' ? 'mil' : 'easa';
    k.checks.push({id:'k-gml-1', title:'Gammel kontroll', source:'lokal', fra:'sentral', active:true, onb:{state:'on', from:'2026-01-01'}, records:[{date:'2026-01-05', result:'Utført'}], intervalDays:30});
    k.checks.push({id:'k-egen-1', title:'Egen kontroll', source:'lokal', active:true, records:[], intervalDays:30});
    const j0 = (k.journal || []).length; ensureDepts(k); const f = id => k.checks.find(c => c.id === id) || {};
    const r = {grunn:k.onboard.grunn, fra:k.onboard.fra, til:k.onboard.til, forrige:!!(k.onboard.forrige && k.onboard.forrige.doneAt), regelverk:k.regelverk === naa, gml:[f('k-gml-1').active, !!f('k-gml-1').onb, f('k-gml-1').fraRegelverk, (f('k-gml-1').records || []).length],
      egen:[f('k-egen-1').active, f('k-egen-1').onb && f('k-egen-1').onb.state], jr:(k.journal || []).length === j0 + 1 && /Regelverket er endret fra .* til .*Ny oppstartsrunde/.test(k.journal[0].text) };
    const j1 = k.journal.length; ensureDepts(k); r.engang = k.journal.length === j1 && k.onboard.grunn === 'regelverk';
    const ny = JSON.parse(JSON.stringify(S)); delete ny.regelverk; ensureDepts(ny); r.forste = ny.regelverk === naa && !(ny.onboard && ny.onboard.grunn === 'regelverk'); return r; }) : {};
  ok(regB.grunn === 'regelverk' && regB.regelverk && regB.forrige && regB.jr && regB.engang, 'Bytte av regelverk: ny oppstartsrunde med regelverket fra før i journalen, én gang ' + JSON.stringify(regB));
  ok(regB.gml && regB.gml[0] === false && !regB.gml[1] && !!regB.gml[2] && regB.gml[3] === 1 && regB.egen[0] === true && regB.egen[1] === 'on', 'Bytte av regelverk: kontroller fra det gamle regelverket er ikke i bruk og venter på valg, registreringene står, og det som fortsatt gjelder, er i bruk');
  ok(regB.forste, 'Bytte av regelverk: første gang lagres bare regelverket, uten ny runde');
  // Endringer og arbeid på EASA-plass (ADR.OR.B.040 og ADR.OPS.B.070)
  const chg = df ? await df.evaluate(() => { const c = {id:'END-T', step:'Risikovurdert', easaCat:'forhand', status:'Utkast'}; const o = {};
    o.f = chNext(c); c.parties = 'Lufttrafikktjenesten'; c.compliance = 'CS-ADR-DSN vurdert'; o.aff = chNext(c); c.affected = 'Vilkår 3 i sertifikatet'; o.ok = chNext(c);
    c.step = 'Godkjent'; o.pre = chNext(c); c.status = 'Sendt til myndigheten'; o.preSent = chNext(c); c.status = 'Godkjent'; o.preOk = chNext(c);
    c.easaCat = 'melding'; c.status = 'Sendt til myndigheten'; o.mel = chNext(c);
    const w = {id:'ARB-T', title:'Test', status:'Godkjent', impact:'none', movement:true}; S.works = S.works || []; S.works.push(w); const t0 = window.toast; let msg = ''; window.toast = m => { msg = m; }; try { workStep(w, 'Pågår'); } finally { window.toast = t0; } o.work = {st:w.status, msg}; S.works = S.works.filter(x => x.id !== 'ARB-T'); closeModal && closeModal();
    return o; }) : {};
  ok(chg.f && !chg.f.ok && /ADR\.OR\.B\.040 \(f\)/.test(chg.f.text) && chg.ok.ok, 'EASA: berørte parter og samsvar kreves før godkjenning');
  ok(chg.aff && !chg.aff.ok && /AMC1 ADR\.OR\.B\.040/.test(chg.aff.text), 'EASA (1.41.0): ved forhåndsgodkjenning kreves det som berøres i sertifikat og håndbok');
  const g1 = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)); const o = {};
    const c = {id:nextId('END'), title:'Ny lavsiktsprosedyre', desc:'Test', step:'Registrert', status:'Utkast', easaCat:'melding', owner:'', kinds:{}, flow:[], docs:[], workIds:[]}; (S.changes = S.changes || []).push(c);
    chForm(c); await vent(500); const f = document.getElementById('chEdit'); o.liste = !!f && f.querySelectorAll('[name^="gm1:"]').length === 10; const ow = f.elements.owner; if (ow && !ow.value) ow.value = [...(ow.options || [])].map(x => x.value).find(Boolean) || ''; o.eier = !!(ow && ow.value);
    const t0 = window.toast; let msg = ''; window.toast = m => { msg = m; };
    try { f.querySelector('[name="gm1:lvp"]').checked = true; f.querySelector('button.btn-primary').click(); await vent(200); } finally { window.toast = t0; }
    o.stopp = /forhåndsgodkjenning/.test(msg) && c.easaCat === 'melding';
    f.querySelector('[name="easaCat"]').value = 'forhand'; f.querySelector('[name="affected"]').value = 'Kapittel 4 i flyplasshåndboken'; f.querySelector('button.btn-primary').click(); await vent(500);
    o.lagret = c.easaCat === 'forhand' && !!(c.gm1 || {}).lvp && c.affected === 'Kapittel 4 i flyplasshåndboken';
    o.knapp = !!document.querySelector('#modal [data-chapp]'); if (!o.knapp) { closeModal(); S.changes = S.changes.filter(x => x.id !== c.id); return o; } document.querySelector('#modal [data-chapp]').click(); await vent(300);
    const p = document.getElementById('lppPrint'); o.utskrift = !!p && /Søknad om forhåndsgodkjenning/.test(p.textContent) && /Lavsiktsprosedyrer/.test(p.textContent) && /\(d\) Sikkerhetsvurdering/.test(p.textContent);
    closeModal(); S.changes = S.changes.filter(x => x.id !== c.id); await save('test'); return o; }) : {};
  ok(g1.liste && g1.stopp && g1.lagret && g1.knapp && g1.utskrift, 'EASA (1.41.0): listen i GM1 tvinger forhåndsgodkjenning, og søknadsgrunnlaget skrives ut etter AMC1 ' + JSON.stringify(g1));
  ok(chg.pre && !chg.pre.to && /forhåndsgodkjenning/.test(chg.pre.text) && !chg.preSent.to && chg.preOk.to === 'Innført', 'EASA: endring med forhåndsgodkjenning innføres først etter godkjenning');
  ok(chg.mel && chg.mel.to === 'Innført', 'EASA: endring som bare meldes, kan innføres når den er meldt');
  ok(chg.work && chg.work.st === 'Godkjent' && /ADR\.OPS\.B\.070/.test(chg.work.msg), 'EASA: arbeid på bevegelsesområdet starter ikke uten sikkerhetsvurdering og arbeidstillatelse');
  // Stenging og gjenåpning av banen (1.42.0, ADR.OPS.B.100 og AMC1 (b)(5))
  const b100 = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = JSON.parse(JSON.stringify(S.opStatus || {state:'open'}));
    S.opStatus = {state:'closed', reason:'FOD på banen', since:new Date().toISOString(), by:'Test'};
    statusForm({state:'open'}); await vent(300); const f = document.getElementById('opForm'); o.sjekker = f.querySelectorAll('[name^="or:"]').length;
    f.querySelector('#f-opInv').value = 'Banen inspisert'; f.querySelector('#f-opAct').value = 'FOD fjernet';
    const t0 = window.toast; let msg = ''; window.toast = m => { msg = m; };
    try { f.querySelector('button.btn-primary').click(); await vent(200); } finally { window.toast = t0; }
    o.stopp = /Kryss av for alle tiltakene/.test(msg) && S.opStatus.state === 'closed';
    f.querySelectorAll('[name^="or:"]').forEach(x => { x.checked = true; }); f.querySelector('button.btn-primary').click(); await vent(500);
    o.apen = S.opStatus.state === 'open' && Object.keys(S.opStatus.checks || {}).length === 6 && /Bekreftet: /.test((S.journal || [])[0].text);
    S.opStatus = før; await save('test'); return o; }) : {};
  ok(b100.sjekker === 6 && b100.stopp && b100.apen, 'EASA (1.42.0): banen tas ikke i bruk igjen før tiltakene i AMC1 ADR.OPS.B.100(b)(5) er krysset av ' + JSON.stringify(b100));
  // Snøplan (1.44.0, ADR.OPS.B.035 og AMC1/AMC2): punktene krysses av, og gjennomgang før sesongen gir oppgave
  const snw = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.snowPlan;
    UI.sikTab = 'vinter'; LPP_go('sikring'); await vent(400); const f = document.getElementById('snowForm'); o.punkter = f ? f.querySelectorAll('[name^="ok:"]').length : 0;
    f.querySelector('[name="ok:a"]').checked = true; f.querySelector('[name="ref:a"]').value = '3.1'; f.querySelector('#f-snowNext').value = addDays(today(), 10); f.querySelector('button.btn-primary').click(); await vent(600);
    o.lagret = !!S.snowPlan && S.snowPlan.items.a.ok && S.snowPlan.items.a.ref === '3.1'; o.oppg = myTasks().some(t => t.id === 'snow-rev');
    o.vist = /1 av 17 punkter dekket/.test(document.getElementById('view').textContent);
    const g = document.getElementById('snowForm'); g.querySelector('[name="mat:KFOR"]').checked = true; g.querySelector('[name="mat:SAND"]').checked = true; g.querySelector('button.btn-primary').click(); await vent(600);
    o.mat = S.snowPlan.mat.join() === 'KFOR,SAND' && myTasks().some(t => t.id === 'snow-mat' && /KFOR, SAND/.test(t.text));
    const h = document.getElementById('snowForm'); h.querySelector('#f-snowMatAip').value = today(); h.querySelector('button.btn-primary').click(); await vent(600);
    o.aip = !myTasks().some(t => t.id === 'snow-mat');
    const k = document.getElementById('snowForm'); k.querySelector('[name="mat:UREA"]').checked = true; k.querySelector('button.btn-primary').click(); await vent(600);
    o.endret = !S.snowPlan.matAip && myTasks().some(t => t.id === 'snow-mat');
    S.snowPlan = før; if (før === undefined) delete S.snowPlan; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(snw.punkter === 17 && snw.lagret && snw.oppg && snw.vist && snw.mat && snw.aip && snw.endret, 'EASA (1.44.0, 1.79.0): snøplanen har punktene fra ADR.OPS.B.035(a), AMC1 og AMC2, materialene med forkortelser til AIP, og gjennomgang før sesongen gir oppgave ' + JSON.stringify(snw));
  // Lavsiktsprosedyrer (1.45.0, ADR.OPS.B.045)
  const lvt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.lvp;
    UI.sikTab = 'lvp'; LPP_go('sikring'); await vent(400); const f = document.getElementById('lvpForm');
    f.querySelector('[name="op:app"]').checked = true; f.querySelector('#f-lvpInit').value = 'RVR under 550 m'; f.querySelector('button.btn-primary').click(); await vent(600);
    o.lagret = !!S.lvp && S.lvp.ops.app && S.lvp.init === 'RVR under 550 m'; o.oppg = myTasks().some(t => t.id === 'lvp-appr');
    statusForm({state:'limited'}); await vent(300); o.status = !!document.querySelector('#opForm [name="lv:lvp"]'); closeModal();
    S.lvp = før; if (før === undefined) delete S.lvp; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(lvt.lagret && lvt.oppg && lvt.status, 'EASA (1.45.0): lavsiktsprosedyrer med kriterier, oppgave om godkjenning, og spørsmål om informasjon til lufttrafikktjenesten og AIS ved statusendring ' + JSON.stringify(lvt));
  // Organisasjoner på plassen og sikkerhetsprogrammer (1.46.0, ADR.OR.D.025 og D.027)
  const akt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = {a:S.actors, p:S.progReview};
    UI.orgTab = 'akt'; LPP_go('organisasjon'); await vent(400); document.querySelector('[data-actnew]').click(); await vent(300);
    document.getElementById('f-actN').value = 'Bakkeservice AS'; document.getElementById('f-actK').value = 'gh'; document.getElementById('f-actA').value = addDays(today(), 5);
    document.querySelector('#actForm button.btn-primary').click(); await vent(600);
    const x = actAll().find(y => y.name === 'Bakkeservice AS'), txt = document.getElementById('view').textContent;
    o.lagret = !!x; o.mangler = /Sikkerhetsprosedyrene er ikke bekreftet/.test(txt) && /Ikke med i en sikkerhetskomité/.test(txt);
    o.oppg = myTasks().some(t => t.id === 'act-aud:' + (x && x.id)) && myTasks().some(t => t.id === 'prog-rev');
    S.actors = før.a; S.progReview = før.p; if (før.a === undefined) delete S.actors; if (før.p === undefined) delete S.progReview; await save('test'); UI.orgTab = 'oversikt'; return o; }) : {};
  ok(akt.lagret && akt.mangler && akt.oppg, 'EASA (1.46.0): organisasjoner på plassen med mangler, oppgave om revisjon og årlig vurdering av sikkerhetsprogrammene ' + JSON.stringify(akt));
  // Kjøretøy og vedlikehold (1.49.0, ADR.OPS.C.007)
  const vht = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'kjoretoy'; LPP_go('sikring'); await vent(400); document.querySelector('[data-vehnew]').click(); await vent(300);
      document.getElementById('f-vhName').value = 'Brannbil T'; document.getElementById('f-vhKind').value = 'rffs'; document.getElementById('f-vrDate').value = today();
      document.querySelector('#vehForm button.btn-primary').click(); await vent(300); o.krav = msg.some(m => /hvem som utførte/.test(m)) && !vehAll().some(v => v.name === 'Brannbil T');
      document.getElementById('f-vrItems').value = 'Bremser og lys'; document.getElementById('f-vrWho').value = 'Verksted AS';
      document.querySelector('#vehForm button.btn-primary').click(); await vent(600);
      let x = vehAll().find(v => v.name === 'Brannbil T'); o.lagret = !!x && x.recs.length === 1 && x.recs[0].who === 'Verksted AS';
      vehicleForm(x.id); await vent(300); document.getElementById('f-vhUs').checked = true; document.getElementById('f-vhUs').dispatchEvent(new Event('change'));
      document.querySelector('#vehForm button.btn-primary').click(); await vent(600); x = vehAll().find(v => v.name === 'Brannbil T');
      o.ute = !!x && x.us && x.recs.length === 1 && /Ute av drift/.test(document.getElementById('view').textContent);
      o.oppg = myTasks().some(t => t.id === 'veh-us:' + x.id) && (!isEasa() || myTasks().some(t => t.id === 'veh-rffs:' + x.id));
    } finally { window.toast = t0; }
    /* Kjøretøy med vedlikeholdsregistreringer kan ikke slettes (serveren). Testkjøretøyet fases ut. */
    const y = vehAll().find(v => v.name === 'Brannbil T'); if (y) { y.active = false; y.us = false; await save('test'); } UI.sikTab = 'kontroller'; return o; }) : {};
  ok(vht.krav && vht.lagret && vht.ute && vht.oppg, 'Kjøretøy (1.49.0): vedlikeholdsregistrering med hvem og hva, ute av drift med oppgave om merking og om beredskapsnivået ' + JSON.stringify(vht));
  // Kjøretøytillatelse (1.52.0, ADR.OPS.B.026)
  const vat = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m); const ny = async (navn, fyll) => { document.querySelector('[data-vehnew]').click(); await vent(300); document.getElementById('f-vhName').value = navn; fyll(id => document.getElementById('f-' + id)); document.querySelector('#vehForm button.btn-primary').click(); await vent(600); };
    try {
      UI.sikTab = 'kjoretoy'; LPP_go('sikring'); await vent(400);
      await ny('Feiebil A', f => { f('vaIssued').value = today(); f('vaAreas').value = 'Rullebane 07/25'; f('vaMan').checked = true; f('vaMark').checked = true; f('vaMk').value = 'col'; f('vaLt').value = 'yellow'; f('vaCs').value = 'Feie 1'; });
      o.radio = msg.some(m => /har radio på manøvreringsområdet/.test(m)) && !vehAll().some(v => v.name === 'Feiebil A'); closeModal(); await vent(200);
      await ny('Feiebil A', f => { f('vaIssued').value = today(); f('vaAreas').value = 'Rullebane 07/25'; f('vaMan').checked = true; f('vaMark').checked = true; f('vaMk').value = 'col'; f('vaLt').value = 'yellow'; f('vaRadio').checked = true; f('vaCs').value = 'Feie 1'; });
      const a = vehAll().find(v => v.name === 'Feiebil A'); o.gitt = !!a && vehAuthOk(a) && a.auth.cs === 'Feie 1';
      o.samordne = !!a && myTasks().some(t => t.id === 'veh-cs:' + a.id);
      await ny('Feiebil B', f => { f('vaIssued').value = today(); f('vaAreas').value = 'Oppstillingsplass'; f('vaMark').checked = true; f('vaMk').value = 'col'; f('vaLt').value = 'yellow'; f('vaRadio').checked = true; f('vaCs').value = ' feie  1 '; });
      o.likt = msg.some(m => /Kallesignalet er i bruk/.test(m)) && !vehAll().some(v => v.name === 'Feiebil B'); closeModal(); await vent(200);
      vehicleForm(a.id); await vent(300); document.getElementById('f-vaState').value = 'susp'; document.querySelector('#vehForm button.btn-primary').click(); await vent(300);
      o.grunn = msg.some(m => /hvorfor tillatelsen er suspendert/.test(m)); document.getElementById('f-vaWhy').value = 'Kjørt uten klarering'; document.querySelector('#vehForm button.btn-primary').click(); await vent(600);
      o.susp = vehAuthState(vehAll().find(v => v.name === 'Feiebil A'))[1] === 'Suspendert' && /Suspendert/.test(document.getElementById('view').textContent);
      await ny('Brannbil L', f => { f('vhKind').value = 'rffs'; f('vaIssued').value = today(); f('vaAreas').value = 'Hele plassen'; f('vaMan').checked = true; f('vaMark').checked = true; f('vaMk').value = 'col'; f('vaLt').value = 'yellow'; f('vaRadio').checked = true; f('vaCs').value = 'Brann L'; });
      o.blatt = msg.some(m => /blått blinkende lys/.test(m)) && !vehAll().some(v => v.name === 'Brannbil L'); closeModal(); await vent(200);
      await ny('Trapp T', f => { f('vaIssued').value = today(); f('vaAreas').value = 'Rullebane'; f('vaMan').checked = true; f('vaMark').checked = true; f('vaMk').value = 'apron'; f('vaLt').value = 'apron'; f('vaRadio').checked = true; f('vaCs').value = 'Trapp T'; });
      o.unntak = msg.some(m => /Unntaket gjelder bare/.test(m)) && !vehAll().some(v => v.name === 'Trapp T'); closeModal(); await vent(200);
      o.lagretLys = !!a && (vehAll().find(v => v.name === 'Feiebil A').auth || {}).lt === 'yellow';
      const y = vehAll().find(v => v.name === 'Feiebil A'); if (y) { y.active = false; await save('test'); }
    } finally { window.toast = t0; }
    UI.sikTab = 'kontroller'; return o; }) : {};
  ok(vat.radio && vat.gitt && vat.samordne && vat.likt && vat.grunn && vat.susp && vat.blatt && vat.unntak && vat.lagretLys, 'EASA (1.52.0, 1.70.0): kjøretøytillatelse med vilkår, merking og lys, områder, kallesignal som ikke kan forveksles, samordning og suspensjon ' + JSON.stringify(vat));
  // Stengte baner og taksebaner (1.53.0, ADR.OPS.B.071)
  const b71 = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.opStatus, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      statusForm({state:'limited'}); await vent(300); const f = document.getElementById('opForm');
      f.querySelector('#f-opReason').value = 'Taksebane B stengt'; f.querySelector('#f-opPart').checked = true; f.querySelector('#f-opPart').dispatchEvent(new Event('change'));
      o.vist = document.getElementById('opB071L').style.display !== 'none';
      f.querySelector('button.btn-primary').click(); await vent(300); o.stopp = msg.some(m => /Bekreft merking og lys/.test(m));
      f.querySelector('[name="cb:cmark"]').checked = true; f.querySelector('[name="cb:clights"]').checked = true; f.querySelector('button.btn-primary').click(); await vent(600);
      o.lagret = !!(S.opStatus && S.opStatus.checks && S.opStatus.checks.cmark && S.opStatus.checks.clights && !S.opStatus.checks.cusl);
      statusForm({state:'limited'}); await vent(300); const g = document.getElementById('opForm'), c = k => { g.querySelector(`[name="cb:${k}"]`).checked = true; };
      g.querySelector('#f-opReason').value = 'Taksebane C stengt for godt'; g.querySelector('#f-opPart').checked = true; g.querySelector('#f-opPart').dispatchEvent(new Event('change'));
      c('cderog'); c('clights'); msg.length = 0; g.querySelector('button.btn-primary').click(); await vent(300); o.unntakKreverPerm = msg.some(m => /Stengt-merking er lagt ut/.test(m));
      c('cperm'); msg.length = 0; g.querySelector('button.btn-primary').click(); await vent(300); o.fjernes = msg.some(m => /fysisk fjernet/.test(m));
      c('cremove'); g.querySelector('button.btn-primary').click(); await vent(600);
      o.perm = !!(S.opStatus.checks.cperm && S.opStatus.checks.cremove && S.opStatus.checks.cderog && !S.opStatus.checks.cmark);
    } finally { window.toast = t0; }
    S.opStatus = før; if (før === undefined) delete S.opStatus; await save('test'); render(); return o; }) : {};
  ok(b71.vist && b71.stopp && b71.lagret && b71.unntakKreverPerm && b71.fjernes && b71.perm, 'EASA (1.53.0, 1.80.0): stengt bane eller taksebane krever bekreftet merking og lys, og permanent stenging krever at merkene er fjernet ' + JSON.stringify(b71));
  // Rapporter om baneforhold (1.54.0, ADR.OPS.A.060 og A.065)
  const rct = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'baneforhold'; LPP_go('sikring'); await vent(400); document.querySelector('[data-rcrnew]').click(); await vent(300);
      const s = (id, val) => { document.getElementById('f-' + id).value = val; };
      o.ingenFriksjon = !document.querySelector('#rcrForm [name*="fri" i]');
      s('rcRwy', '07'); [0, 1, 2].forEach(i => { s('rcC' + i, '3'); s('rcV' + i, '100'); s('rcS' + i, i === 1 ? 'SLIPPERY WET' : 'SLUSH'); s('rcD' + i, '6'); });
      document.getElementById('f-rcAts').checked = true; document.querySelector('#rcrForm button.btn-primary').click(); await vent(300);
      o.ais = msg.some(m => /sendes også til AIS/.test(m));
      document.getElementById('f-rcAis').checked = true; document.querySelector('#rcrForm button.btn-primary').click(); await vent(300);
      o.notam = msg.some(m => /SLIPPERY WET\. Send NOTAM/.test(m)) && !rcrAll().length;
      document.getElementById('f-rcNotam').checked = true; document.querySelector('#rcrForm button.btn-primary').click(); await vent(600);
      const x = rcrAll()[0]; o.lagret = !!x && x.thirds.length === 3 && x.thirds[1].desc === 'SLIPPERY WET' && /RWY 07 3\/3\/3/.test(rcrStr(x));
      o.vist = /Siste rapport: forurenset/.test(document.getElementById('view').textContent);
    } finally { window.toast = t0; }
    UI.sikTab = 'kontroller'; return o; }) : {};
  ok(rct.ingenFriksjon && rct.ais && rct.notam && rct.lagret && rct.vist, 'EASA (1.54.0): rapport om baneforhold per tredjedel, sendt til AIS når banen er forurenset, NOTAM ved SLIPPERY WET ' + JSON.stringify(rct));
  // Viltlogg og analyse per art (1.61.0, GM1 og GM4 ADR.OPS.B.020)
  const vlt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'vilt'; LPP_go('sikring'); await vent(400); document.querySelector('[data-wildlog]').click(); await vent(300);
      const s = (id, val) => { document.getElementById('f-' + id).value = val; }, n0 = wildLog().length;
      s('wlSp', 'Testmåke'); s('wlN', '0'); s('wlLoc', 'Sørenden'); document.querySelector('#wildLogForm button.btn-primary').click(); await vent(300);
      o.antall = !document.getElementById('wildLogForm').checkValidity() && wildLog().length === n0;
      s('wlN', '25'); s('wlAt', today() + 'T07:15'); document.querySelector('#wildLogForm button.btn-primary').click(); await vent(600);
      const x = wildLog().find(y => y.species === 'Testmåke'); o.lagret = !!x && x.count === 25 && x.act === 'scare' && x.res === 'gone';
      S.reports.push({id:'RAP-VLT', area:'wild', icao:'BIRD', species:'testmåke', date:today(), status:'Tiltak', title:'Test'});
      const sp = wildSpecies().find(y => y.name === 'Testmåke'); o.analyse = !!sp && sp.n >= 1 && sp.cnt >= 25 && sp.strikes === 1 && sp.bands[1] >= 1;
      S.reports = S.reports.filter(r => r.id !== 'RAP-VLT'); render(); await vent(300);
      o.vist = /Testmåke/.test(document.getElementById('wildSpecies').textContent) && /Viltlogg/.test(document.getElementById('view').textContent);
      reportForm({__new:true, area:'wild', title:'Kollisjon med fugl eller vilt'}); await vent(300);
      o.artFelt = document.querySelector('#rForm .r-wild').style.display !== 'none'; document.getElementById('f-area').value = 'other'; document.getElementById('f-area').dispatchEvent(new Event('change'));
      o.artSkjult = document.querySelector('#rForm .r-wild').style.display === 'none'; closeModal();
      /* 1.99.1 (Liam 14.12.2026): påkrevd i nye meldinger er tittel, fagområde, dato, beskrivelse og alvorlighet. Dato og klokkeslett er fylt ut. Eldre saker uten alvorlighet kan endres. */
      reportForm({__new:true}); await vent(300); const rf = document.getElementById('rForm');
      o.pakrevd = ['f-title', 'f-area', 'f-date', 'f-desc', 'f-severity'].filter(id => { const el = document.getElementById(id); return el && el.required; });
      o.valgfritt = ['f-time', 'f-location', 'f-immediate', 'rPhoto'].filter(id => { const el = document.getElementById(id); return el && el.required; });
      o.tomAlv = document.getElementById('f-severity').value === ''; o.datoFylt = document.getElementById('f-date').value === today() && !!document.getElementById('f-time').value; closeModal();
      const gml = {id:'RAP-GML-1', title:'Eldre sak', desc:'Uten alvorlighet', area:'other', date:today(), status:'Tiltak', type:'Hendelse', reporter:MY_NAME, reporterId:U.id, createdBy:U.id, capa:[], flow:[]}; S.reports.push(gml);
      await vent(400); reportForm(gml); await vent(300); const sv = [...document.querySelectorAll('#rForm [name="severity"]')].pop(); o.gammelValgfri = !!sv && !sv.required && sv.value === ''; closeModal(); S.reports = S.reports.filter(r => r.id !== 'RAP-GML-1');
    } finally { window.toast = t0; }
    UI.sikTab = 'kontroller'; return o; }) : {};
  ok(vlt.antall && vlt.lagret && vlt.analyse && vlt.vist && vlt.artFelt && vlt.artSkjult, 'EASA (1.61.0): viltlogg med art, antall, sted, tiltak og resultat, og analyse per art med kollisjoner ' + JSON.stringify(vlt));
  ok(JSON.stringify(vlt.pakrevd) === JSON.stringify(['f-title', 'f-area', 'f-date', 'f-desc', 'f-severity']) && !vlt.valgfritt.length && vlt.tomAlv && vlt.datoFylt, 'Meld fra (1.99.1): tittel, fagområde, dato, beskrivelse og alvorlighet er påkrevd, alvorligheten må velges, og dato og klokkeslett er fylt ut ' + JSON.stringify([vlt.pakrevd, vlt.valgfritt]));
  ok(vlt.gammelValgfri, 'Meld fra (1.99.1): en eldre sak uten alvorlighet kan endres uten at alvorlighet kreves eller fylles inn');
  // Vurdering av viltfaren og rapport til myndigheten (1.93.0, ADR.OPS.B.020(a) og (c), AMC1 (b) og (c), GM1)
  const vva = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      o.oppg = myTasks().some(t => t.id === 'wild-ass'); UI.sikTab = 'vilt'; LPP_go('sikring'); await vent(400);
      document.querySelector('[data-wildass]').click(); await vent(300); const f = document.getElementById('wildAssForm');
      o.forfylt = /Testmåke/.test(f.textContent); f.elements.waComp.value = 'Viltkontrollør med kurs'; f.elements.waConc.value = 'Måker ved sørenden er største fare.';
      const tom = [...f.querySelectorAll('input[name^="wn"]')].find(x => x.type !== 'hidden'); tom.value = 'Testgås'; const i = tom.name.slice(2);
      f.querySelectorAll('select[name^="wp"]').forEach(x => { if (f.elements['wn' + x.name.slice(2)].value) x.value = '1'; }); f.querySelectorAll('select[name^="ws"]').forEach(x => { if (f.elements['wn' + x.name.slice(2)].value) x.value = 'E'; });
      f.elements['wp' + i].value = '5'; f.elements['ws' + i].value = 'A'; f.dispatchEvent(new Event('change')); document.getElementById('f-waProb').checked = true;
      f.querySelector('button.btn-primary').click(); await vent(300); o.tiltak = msg.some(m => /Skriv tiltak for Testgås/.test(m)) && !wildAss().length;
      f.elements['wt' + i].value = 'Skremming og jakt'; f.querySelector('button.btn-primary').click(); await vent(600);
      const x = wildAss()[0]; o.lagret = !!x && x.species.some(y => y.name === 'Testgås' && y.lvl === 'Intolerabel' && y.act) && x.problem && /Viltproblem/.test(document.getElementById('wildAssPanel').textContent);
      o.varsel = myTasks().some(t => t.id === 'wild-notify') && !myTasks().some(t => t.id === 'wild-ass');
      document.querySelector('[data-wildsent]').click(); await vent(300); document.getElementById('f-wsType').value = 'varsel'; document.getElementById('f-wsRcpt').value = 'Myndigheten'; document.getElementById('f-wsWhat').value = 'Varsel om måker'; document.querySelector('#wildSentForm button.btn-primary').click(); await vent(600);
      o.sendt = wildSent().some(y => y.type === 'varsel') && !myTasks().some(t => t.id === 'wild-notify') && /Rapportert til myndigheten/.test(document.getElementById('view').textContent);
    } finally { window.toast = t0; }
    UI.sikTab = 'kontroller'; return o; }) : {}; /* Vurderinger og rapporter kan ikke slettes, så testdataene blir liggende. */
  ok(vva.oppg && vva.forfylt && vva.tiltak && vva.lagret && vva.varsel && vva.sendt, 'EASA (1.93.0): vurdering av viltfaren per art med risikomatrisen, tiltak for høy risiko, varsel til myndigheten ved viltproblem ' + JSON.stringify(vva));
  // Sporbarhet fra fare til krav (1.96.0, ADR.OR.D.005(b)(3)–(5))
  const sporb = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, p0 = window.printHtml, ut = [];
    try {
      UI.riskTab = 'spor'; LPP_go('risiko'); await vent(800); const R = traceRows(), panel = document.getElementById('tracePanel');
      o.rader = !!panel && R.length === allHaz(activeSRM()).length && panel.querySelectorAll('tbody tr').length === Math.max(1, R.length);
      o.mangler = R.every(r => Array.isArray(r.gaps)) && R.filter(r => r.gaps.length).every(r => r.gaps.every(g => typeof g === 'string' && g));
      o.krav = !!TRACE_ALL && !!TRACE_ALL.map;
      const cb = document.getElementById('traceGaps'); cb.checked = true; cb.dispatchEvent(new Event('change', {bubbles:true})); await vent(300);
      o.filter = document.getElementById('tracePanel').querySelectorAll('tbody tr').length === Math.max(1, R.filter(r => r.gaps.length).length) || R.filter(r => r.gaps.length).length === 0; UI.traceGaps = false;
      const csv = traceCsv().split('\r\n'); o.csv = /^\ufeffFare;Beskrivelse;Risikovurdering/.test(csv[0]) && csv.length === R.length + 1;
      window.printHtml = (t, h) => ut.push([t, h]); await printTrace(); o.utskrift = ut.length === 1 && ut[0][0] === 'Sporbarhetsrapport' && /komplett kjede/.test(ut[0][1]) && !/KI|AI-/.test(ut[0][1]);
    } finally { window.printHtml = p0; }
    UI.riskTab = 'srm'; return o; }) : {};
  ok(sporb.rader && sporb.mangler && sporb.krav && sporb.filter && sporb.csv && sporb.utskrift, 'Sporbarhet (1.96.0): kjeden per fare med mangler, filter, eksport og sporbarhetsrapport ' + JSON.stringify(sporb));
  // Arbeidslisten og hurtigsøket (1.97.0)
  const arbl = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {};
    S.tasks = S.tasks || []; const t1 = {id:'twl1', text:'Arbeidsliste over frist', owner:'u:' + U.id, due:addDays(today(), -3), done:false}, t2 = {id:'twl2', text:'Arbeidsliste neste uke', owner:'u:' + U.id, due:addDays(today(), 4), done:false};
    S.tasks.push(t1, t2); UI.wlCat = ''; LPP_go('oversikt'); await vent(600);
    const it = workItems(waitingForMe(), myTasks(), [], myTasks().map(() => ''));
    o.grupper = it.some(x => x.key === 'task:twl1' && x.grp === 0) && it.some(x => x.key === 'task:twl2' && x.grp === 1) && it.every((x, i) => !i || it[i - 1].grp <= x.grp);
    const v = document.getElementById('gjorNa'); o.vist = !!v && /Over frist \(/.test(v.textContent) && /Neste 7 dager \(/.test(v.textContent) && v.querySelector('[data-wlcat=""]') !== null;
    const kat = [...v.querySelectorAll('[data-wlcat]')].map(b => b.dataset.wlcat).find(k => k && k !== 'annet') || 'annet', btn = v.querySelector(`[data-wlcat="${kat}"]`); btn.click(); await vent(300);
    o.filter = [...document.querySelectorAll('#wlList .row')].length === workItems(waitingForMe(), myTasks(), notesUnread().filter(x => !/^(step|task):/.test(x.key)), myTasks().map(() => '')).filter(x => x.cat === kat).length && document.querySelector(`[data-wlcat="${kat}"]`).getAttribute('aria-pressed') === 'true';
    UI.wlCat = ''; const csv = workListCsv().split('\r\n'); o.csv = /^\ufeffPrioritet;Frist;Område;Hva/.test(csv[0]) && csv.some(l => /^Over frist;.*Arbeidsliste over frist/.test(l));
    const feilK = [...document.querySelectorAll('#gjorNa button.btn')].filter(b => !b.hasAttribute('data-wlcat')).map(b => b.textContent.trim()).filter(t => !/^(Merk|Eksporter|Meld|Bekreft|Registrer|Vurder|Gi|Lukk|Godkjenn|Åpne|Les|Send|Planlegg|Start|Fullfør|Utfør|Kvitter|Opprett|Flytt|Fjern)/.test(t));
    o.knapper = !feilK.length; if (feilK.length) o.feilK = feilK;
    const h = allHaz()[0]; const ord = String((h && h.hazard) || '').split(/\s+/).filter(w => w.length > 2);
    o.sokOrd = !h || ord.length < 2 || searchAll(ord.slice(0, 2).reverse().join(' ')).some(x => x.open === 'risk:' + h.k.id);
    o.sokNr = searchAll(S.risks[0] ? S.risks[0].id : 'xx').length === 0 || searchAll(S.risks[0].id)[0].code.toLowerCase().startsWith(S.risks[0].id.toLowerCase());
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'k', ctrlKey:true, bubbles:true})); await vent(200);
    const q = document.getElementById('qSearch'); o.apnet = !!q && !document.getElementById('modal').hidden;
    if (q) { q.value = 'Arbeidsliste over'; q.dispatchEvent(new Event('input', {bubbles:true})); await vent(100);
      o.treff = [...document.querySelectorAll('#qSearchOut .row')].some(r => /Arbeidsliste over frist/.test(r.textContent));
      q.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowDown', bubbles:true})); o.pil = document.activeElement && document.activeElement.matches('#qSearchOut .row'); }
    closeModal(); o.knapp = /data-qsearch/.test(viewMine());
    S.tasks = S.tasks.filter(x => !['twl1', 'twl2'].includes(x.id)); UI.gq = ''; return o; }) : {};
  ok(arbl.grupper && arbl.vist && arbl.filter && arbl.csv && arbl.knapper && arbl.sokOrd && arbl.sokNr && arbl.apnet && arbl.treff && arbl.pil && arbl.knapp, 'Arbeidsliste og hurtigsøk (1.97.0): prioritet etter frist, filter per område, eksport, Ctrl+K og søk på flere ord ' + JSON.stringify(arbl));
  // Flere oppgaver samtidig i arbeidslisten (1.98.0)
  const bulk = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {};
    S.tasks = S.tasks || []; const t1 = {id:'tbk1', text:'Samlet oppgave én', owner:'u:' + U.id, due:addDays(today(), -2), done:false}, t2 = {id:'tbk2', text:'Samlet oppgave to', owner:'u:' + U.id, due:addDays(today(), 3), done:false};
    S.tasks.push(t1, t2); UI.wlCat = ''; UI.wlSel = []; LPP_go('oversikt'); await vent(500);
    const kryss = id => { const c = document.querySelector(`[data-wlsel="task:${id}"]`); if (!c) return false; c.checked = true; c.dispatchEvent(new Event('change', {bubbles:true})); return true; };
    o.avkrysning = kryss('tbk1'); await vent(150); o.avkrysning = o.avkrysning && kryss('tbk2'); await vent(150);
    o.linje = /2 valgt/.test((document.getElementById('wlBulk') || {}).textContent || '') && !!document.getElementById('wlDone') && !!document.getElementById('wlMove');
    document.getElementById('wlMove').click(); await vent(200);
    const ny = addDays(today(), 21); document.getElementById('f-wlDue').value = ny;
    document.getElementById('wlMoveF').requestSubmit(); await vent(200); o.kreverGrunn = !document.getElementById('modal').hidden && t1.due !== ny;
    document.getElementById('f-wlWhy').value = 'Venter på leveranse'; document.getElementById('wlMoveF').requestSubmit(); await vent(300);
    const a1 = S.tasks.find(x => x.id === 'tbk1'), a2 = S.tasks.find(x => x.id === 'tbk2');
    o.flyttet = a1.due === ny && a2.due === ny && a1.dueLog.length === 1 && a1.dueLog[0].from === addDays(today(), -2) && a1.dueLog[0].why === 'Venter på leveranse' && document.getElementById('modal').hidden;
    o.logg = S.log.slice(0, 5).some(l => /Frist flyttet .*Samlet oppgave én.*Venter på leveranse/.test(l.msg));
    o.tomt = (UI.wlSel || []).length === 0;
    kryss('tbk1'); await vent(150); kryss('tbk2'); await vent(150);
    const knapp = document.getElementById('wlDone'); knapp.click(); o.bekreft = !a1.done; knapp.click(); await vent(300);
    o.fullfort = a1.done && a2.done && !myTasks().some(t => /^task:tbk/.test(t.id));
    S.tasks = S.tasks.filter(x => !['tbk1', 'tbk2'].includes(x.id)); await save('test'); return o; }) : {};
  ok(bulk.avkrysning && bulk.linje && bulk.kreverGrunn && bulk.flyttet && bulk.logg && bulk.tomt && bulk.bekreft && bulk.fullfort, 'Flere oppgaver samtidig (1.98.0): velg, flytt frist med begrunnelse og gammel frist tatt vare på, meld fullført med bekreftelse ' + JSON.stringify(bulk));
  // Kjøretillatelser for førere (1.63.0, ADR.OPS.B.024)
  const dvt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.drvAuth, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.orgTab = 'kompetanse'; LPP_go('organisasjon'); await vent(400); o.panel = !!document.getElementById('drvPanel');
      document.querySelector('[data-drvnew]').click(); await vent(300);
      const p = (CTX.people || [])[0]; document.getElementById('f-dvU').value = p.id; document.getElementById('f-dvA').value = 'Oppstillingsplass'; document.getElementById('f-dvMan').checked = true;
      document.querySelector('#drvForm button.btn-primary').click(); await vent(300);
      o.vilkar = msg.some(m => /Alle vilkårene må være oppfylt/.test(m)) && !drvAll().length;
      ['dvTask', 'dvLic', 'dvEmpTr'].forEach(k => { document.getElementById('f-' + k).checked = true; }); document.querySelector('#drvForm button.btn-primary').click(); await vent(600);
      const x = drvAll()[0]; o.lagret = !!x && x.user === p.id && x.state === 'ok' && x.man;
      o.vilkarSjekk = drvCheck(x).some(t => /språkferdighet/.test(t)) && myTasks().some(t => t.id === 'drv-cond:' + x.id);
      const y = {...x, viol:[{id:'a', date:today(), action:'warn'}, {id:'b', date:today(), action:'warn'}]}; o.gjentatt = drvRepeat(y) && !drvRepeat({...y, viol:[...y.viol, {id:'c', date:today(), action:'train'}]});
      drvForm(x.id); await vent(300); document.getElementById('f-dvS').value = 'susp'; document.querySelector('#drvForm button.btn-primary').click(); await vent(300);
      o.grunn = msg.some(m => /hvorfor tillatelsen er suspendert/.test(m)); closeModal();
    } finally { window.toast = t0; }
    S.drvAuth = før || []; await save('test'); UI.orgTab = 'oversikt'; return o; }) : {};
  ok(dvt.panel && dvt.vilkar && dvt.lagret && dvt.vilkarSjekk && dvt.gjentatt && dvt.grunn, 'EASA (1.63.0): kjøretillatelse med områder og vilkår, opplæring og språk fra kompetansen, gjentatte brudd og suspensjon ' + JSON.stringify(dvt));
  // Vaktskifte (1.65.0, ADR.OPS.B.003)
  const hot = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      LPP_go('journal'); await vent(400); document.querySelector('[data-honew]').click(); await vent(300);
      const s = (id, val) => { document.getElementById('f-' + id).value = val; };
      o.status = /Status: /.test(document.getElementById('hoForm').textContent);
      s('hoF', 'Plasstjenesten'); s('hoIn', 'Testperson Påkommende'); s('hoRwy', '07'); s('hoW', 'Lysvedlikehold TWY B ikke ferdig');
      document.querySelector('#hoForm button.btn-primary').click(); await vent(300);
      o.gjennomgang = msg.some(m => /hvordan overleveringen ble gjennomgått/.test(m));
      document.getElementById('f-hoTalk').checked = true; document.querySelector('#hoForm button.btn-primary').click(); await vent(600);
      const j = (S.journal || []).find(x => x.kind === 'vaktskifte' && x.ho && x.ho.in === 'Testperson Påkommende');
      o.lagret = !!j && j.ho.rwy === '07' && Array.isArray(j.ho.now) && /Bane i bruk 07/.test(j.text) && /Lysvedlikehold/.test(j.text);
      o.vist = /Vaktskifte/.test(document.getElementById('view').textContent);
    } finally { window.toast = t0; }
    return o; }) : {};
  ok(hot.status && hot.gjennomgang && hot.lagret && hot.vist, 'EASA (1.65.0): vaktskifte med status nå, bane i bruk og arbeid som ikke er ferdig, ført i journalen ' + JSON.stringify(hot));
  // NOTAM (1.66.0, ADR.OPS.A.057)
  const ntt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'notam'; LPP_go('sikring'); await vent(400); document.querySelector('[data-notamnew]').click(); await vent(300);
      const s = (id, val) => { document.getElementById('f-' + id).value = val; }, n0 = notamAll().length, btn = () => document.querySelector('#notamForm button.btn-primary').click();
      s('ntSub', 'b6'); s('ntT', 'TEST RWY 07 ALS U/S'); s('ntTo', ''); btn(); await vent(300);
      o.slutt = msg.some(m => /anslått tidspunkt/.test(m)) && notamAll().length === n0;
      s('ntTo', addDays(today(), 5)); btn(); await vent(600);
      const x = notamAll().find(y => y.text === 'TEST RWY 07 ALS U/S'); o.lagret = !!x && x.subj === 'b6' && !x.no;
      notamForm(x.id); await vent(300); s('ntNo', 'A9999/26'); s('ntI', today()); btn(); await vent(600);
      o.gjennomga = myTasks().some(t => t.id === 'notam-rev:' + x.id);
      notamForm(x.id); await vent(300); s('ntR', today()); btn(); await vent(300); o.informer = msg.some(m => /personellet og organisasjonene er informert/.test(m)); closeModal(); await vent(200);
      notamForm(x.id); await vent(300); s('ntR', today()); document.getElementById('f-ntInf').checked = true; btn(); await vent(600);
      o.ferdig = !myTasks().some(t => t.id === 'notam-rev:' + x.id);
      notamForm(); await vent(300); s('ntP', x.id); document.getElementById('f-ntP').dispatchEvent(new Event('change')); s('ntA', 'canc'); s('ntT', 'TEST CANCEL'); btn(); await vent(600);
      o.kansellert = notamEnded(x) && notamAll().some(y => y.prevId === x.id && y.act === 'canc' && y.subj === x.subj);
    } finally { window.toast = t0; }
    UI.sikTab = 'kontroller'; return o; }) : {};
  ok(ntt.slutt && ntt.lagret && ntt.gjennomga && ntt.informer && ntt.ferdig && ntt.kansellert, 'EASA (1.66.0): NOTAM-register med anslått slutt, nummer, gjennomgang og informasjon, og kansellering ' + JSON.stringify(ntt));
  // Flybevegelser (1.69.0, AMC2 ADR.OR.D.035)
  const mvt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.movements, fo = S.overload, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'bevegelser'; LPP_go('sikring'); await vent(400); document.querySelector('[data-movnew]').click(); await vent(300);
      const s = (id, val) => { document.getElementById('f-' + id).value = val; }, m = movMonths(1)[0], btn = () => document.querySelector('#movForm button.btn-primary').click();
      s('mvM', m); s('mvAc', 'b738'); s('mvN', '200'); s('mvP', '15000'); btn(); await vent(600);
      const x = movAll().find(y => y.month === m && y.ac === 'B738'); o.lagret = !!x && x.n === 200 && x.pax === 15000 && movYear() >= 200;
      movForm(); await vent(300); s('mvM', m); s('mvAc', 'B738'); s('mvN', '5'); btn(); await vent(300);
      o.dobbel = msg.some(t => /finnes allerede en registrering/.test(t)); closeModal(); await vent(200);
      o.vist = /bevegelser siste 12 hele måneder/.test(document.getElementById('view').textContent);
      S.overload = {on:true, moves:100000}; S.overloadOps = S.overloadOps || []; o.overlast = movYear() > 0 && ovlShare() !== null && ovlShare() === Math.round(ovlYear().reduce((t, y) => t + (+y.count || 1), 0) / movYear() * 1000) / 10;
    } finally { window.toast = t0; }
    S.movements = før || []; S.overload = fo; if (fo === undefined) delete S.overload; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(mvt.lagret && mvt.dobbel && mvt.vist && mvt.overlast, 'EASA (1.69.0): flybevegelser per måned og flytype, uten dobbeltregistrering, brukt i rater og overlast ' + JSON.stringify(mvt));
  // Lysstatus (1.71.0, ADR.OPS.C.015)
  const lyt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.lightCfg, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'lys'; LPP_go('sikring'); await vent(400); document.querySelector('[data-lightcfg]').click(); await vent(300);
      const f = document.getElementById('lightCfgForm'); f.querySelector('[name="rn:0"]').value = '07/25'; f.querySelector('[name="ro:0:cat1"]').checked = true;
      f.querySelector('[name="re:0:edge"]').value = '40'; f.querySelector('[name="re:0:end"]').value = '8'; f.querySelector('button.btn-primary').click(); await vent(600);
      const rw = lightCfg().rwys[0]; o.oppsett = !!rw && rw.ops.includes('cat1') && rw.els.length === 2 && lightReq(rw, 'edge') === 85;
      const edge = rw.els.find(e => e.type === 'edge');
      document.querySelector('[data-lightchk]').click(); await vent(300); const g = document.getElementById('lightChkForm'); g.querySelector(`[name="us:${edge.id}"]`).value = '8'; g.querySelector('button.btn-primary').click(); await vent(600);
      o.avvik = msg.some(m => /oppfyller ikke kravet: Kantlys rullebane: 80 % virker, kravet er 85 %/.test(m)) && myTasks().some(t => /^light-fail:/.test(t.id));
      document.querySelector('[data-lightchk]').click(); await vent(300); const h = document.getElementById('lightChkForm'); h.querySelector(`[name="us:${edge.id}"]`).value = '2'; h.querySelector(`[name="adj:${edge.id}"]`).checked = true; h.querySelector('button.btn-primary').click(); await vent(600);
      o.nabo = lightFails(lightLast(rw.id)).some(t => /ved siden av hverandre/.test(t));
      document.querySelector('[data-lightchk]').click(); await vent(300); document.querySelector('#lightChkForm button.btn-primary').click(); await vent(600);
      o.ok = !myTasks().some(t => /^light-fail:/.test(t.id)) && /Oppfyller kravet/.test(document.getElementById('view').textContent);
    } finally { window.toast = t0; }
    S.lightCfg = før; if (før === undefined) delete S.lightCfg; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(lyt.oppsett && lyt.avvik && lyt.nabo && lyt.ok, 'EASA (1.71.0): lysstatus per bane med krav etter operasjonene, avvik, lys ved siden av hverandre og oppgave ' + JSON.stringify(lyt));
  // Drivstoffkvalitet (1.72.0, ADR.OPS.B.055)
  const fut = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.actors, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.orgTab = 'akt'; LPP_go('organisasjon'); await vent(400); document.querySelector('[data-actnew]').click(); await vent(300);
      const s = (id, val) => { document.getElementById('f-' + id).value = val; }, btn = () => document.querySelector('#actForm button.btn-primary').click();
      o.skjult = document.getElementById('actFuel').hidden; s('actN', 'Testdrivstoff AS'); s('actK', 'fuel'); document.getElementById('f-actK').dispatchEvent(new Event('change'));
      o.vist = !document.getElementById('actFuel').hidden; btn(); await vent(600);
      const x = actAll().find(y => y.name === 'Testdrivstoff AS'); o.oppg = !!x && myTasks().some(t => t.id === 'act-fuel:' + x.id);
      actorForm(x); await vent(300); document.querySelectorAll('#actForm [name^="fu:"]').forEach(i => { i.checked = true; }); s('actFd', today()); btn(); await vent(300);
      o.hvordan = msg.some(m => /hvordan drivstoffkvaliteten er verifisert/.test(m)); s('actFh', 'audit'); btn(); await vent(600);
      o.ferdig = !myTasks().some(t => t.id === 'act-fuel:' + x.id) && x.fuel && x.fuel.how === 'audit';
    } finally { window.toast = t0; }
    S.actors = før || []; await save('test'); UI.orgTab = 'oversikt'; return o; }) : {};
  ok(fut.skjult && fut.vist && fut.oppg && fut.hvordan && fut.ferdig, 'EASA (1.72.0): drivstoffkvaliteten verifiseres for drivstoffleverandører, med oppgave til det er gjort ' + JSON.stringify(fut));
  // Hot spots (1.73.0, ADR.OPS.B.095)
  const hst = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.hotspots, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'hotspot'; LPP_go('sikring'); await vent(400); document.querySelector('[data-hsnew]').click(); await vent(300);
      const s = (id, val) => { document.getElementById('f-' + id).value = val; }, btn = () => document.querySelector('#hsForm button.btn-primary').click();
      s('hsP', 'Kryssing ved taksebane B'); s('hsD', 'Tidligere inntrenginger'); document.querySelector('#hsForm [name="hm:vis"]').checked = true; btn(); await vent(600);
      const x = hsAll().find(y => y.place === 'Kryssing ved taksebane B'); o.lagret = !!x && x.meas.includes('vis') && /^HS\d+$/.test(x.code); o.oppg = !!x && myTasks().some(t => t.id === 'hs-aip:' + x.id);
      hsForm(x.id); await vent(300); s('hsA', today()); btn(); await vent(600);
      o.aip = x.meas.includes('aip') && !myTasks().some(t => t.id === 'hs-aip:' + x.id);
      hsForm(); await vent(300); s('hsC', x.code); s('hsP', 'Annet'); s('hsD', 'Annet'); btn(); await vent(300); o.kode = msg.some(m => /Koden er i bruk/.test(m)); closeModal();
    } finally { window.toast = t0; }
    S.hotspots = før || []; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(hst.lagret && hst.oppg && hst.aip && hst.kode, 'EASA (1.73.0): hot spots med tiltak, oppgave til faren er fjernet eller sendt til AIS, og unik kode ' + JSON.stringify(hst));
  // Fly som overskrider plassens egenskaper (1.74.0, ADR.OPS.B.090)
  const b90 = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {};
    LPP_go('endringer'); await vent(400); chForm(null, {title:'Test B090'}); await vent(400);
    const ov = document.querySelector('#chEdit [name="gm1:over"]'); o.skjult = document.getElementById('chB090').hidden; ov.checked = true; ov.dispatchEvent(new Event('change'));
    o.vist = !document.getElementById('chB090').hidden && document.querySelectorAll('#chB090 [name^="b090:"]').length === 18; closeModal();
    const c = {easaCat:'forhand', gm1:{over:true}, parties:'x', compliance:'y', affected:'z', b090:{}};
    o.stopp = !chEasaOk(c) && b090Miss(c).length === 18; c.b090 = Object.fromEntries(B090_CHR.map(([k]) => [k, true])); o.ok = chEasaOk(c);
    return o; }) : {};
  ok(b90.skjult && b90.vist && b90.stopp && b90.ok, 'EASA (1.74.0): endring for fly som overskrider plassens egenskaper krever vurdering av alle 18 egenskapene ' + JSON.stringify(b90));
  // Omgivelser (1.75.0, ADR.OPS.B.075)
  const sgt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'omgivelser'; LPP_go('sikring'); await vent(400); document.querySelector('[data-sgnew]').click(); await vent(300);
      const s = (id, val) => { document.getElementById('f-' + id).value = val; }, btn = () => document.querySelector('#sgForm button.btn-primary').click();
      s('sgP', 'Testkran nord'); document.getElementById('f-sgPen').checked = true; btn(); await vent(600);
      const x = sgAll().find(y => y.place === 'Testkran nord'); o.oppg = !!x && myTasks().some(t => t.id === 'sg-auth:' + x.id) && myTasks().some(t => t.id === 'sg-meas:' + x.id);
      sgForm(x.id); await vent(300); s('sgX', today()); btn(); await vent(300); o.tiltak = msg.some(m => /Beskriv tiltaket/.test(m));
      s('sgM', 'Hinderlys og NOTAM'); btn(); await vent(300); o.myndighet = msg.some(m => /når myndigheten ble varslet/.test(m));
      s('sgA', today()); btn(); await vent(600); o.lukket = !sgOpen(x) && !myTasks().some(t => /^sg-/.test(t.id) && t.ref === x.id);
    } finally { window.toast = t0; }
    UI.sikTab = 'kontroller'; return o; }) : {};
  ok(sgt.oppg && sgt.tiltak && sgt.myndighet && sgt.lukket, 'EASA (1.75.0): hindre og aktivitet i omgivelsene med varsling av myndigheten og tiltak før lukking ' + JSON.stringify(sgt));
  // Responstidsprøver (1.78.0, AMC5 ADR.OPS.B.010(a)(2))
  const rtt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.rffs, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      S.rffs = Object.assign({}, før || {}, {cat:'5', prov:'5', rtMonths:6}); UI.sikTab = 'rffs'; LPP_go('sikring'); await vent(400);
      o.oppg = myTasks().some(t => t.id === 'rffs-rt') || rtAll().length > 0;
      const reg = async (sec, next, foam) => { document.querySelector('[data-rtnew]').click(); await vent(300); const s = (id, val) => { document.getElementById('f-' + id).value = val; };
        s('rtTo', 'Bane 25, terskel 07'); s('rtSec', String(sec)); s('rtNext', next); document.getElementById('f-rtFoam').checked = foam; document.querySelector('#rtForm button.btn-primary').click(); await vent(600); };
      await reg(200, '90', false);
      o.avvik = msg.some(m => /over tre minutter/.test(m) && /halvparten av raten/.test(m) && /mer enn ett minutt/.test(m)) && myTasks().some(t => /^rffs-rtf:/.test(t.id));
      await reg(150, '', true);
      o.overMal = !myTasks().some(t => /^rffs-rtf:/.test(t.id)) && /Innenfor kravet, over målet/.test(document.getElementById('rtPanel').textContent);
      o.ikkeForfalt = !myTasks().some(t => t.id === 'rffs-rt');
      o.lagret = rtSorted()[0].sec === 150 && rtSorted()[0].next === '' && rtSorted()[0].foam === true;
    } finally { window.toast = t0; }
    S.rffs = før; if (før === undefined) delete S.rffs; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(rtt.oppg && rtt.avvik && rtt.overMal && rtt.ikkeForfalt && rtt.lagret, 'EASA (1.78.0): responstidsprøver med krav på tre minutter, mål på to, skum og neste kjøretøy, og hyppighet satt lokalt ' + JSON.stringify(rtt));
  // Sjekkpunkter for inspeksjonene på EASA-plass (1.85.0, ADR.OPS.B.015 med AMC1, GM1, GM2, GM4 og GM5)
  const ept = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      const c = S.checks.find(x => x.id === 'k-pt2'), w = S.checks.find(x => x.id === 'k-e-ins7'); o.punkter = !!c && ckPoints(c).length === 8 && !!w && ckPoints(w).length === 9;
      recordForm(c); await vent(300); o.ingenForrige = !document.getElementById('rcPrev');
      document.querySelectorAll('#rcPts select').forEach(x => { x.value = 'ok'; }); document.querySelector('#rcPts select[name="pt:dekke"]').value = 'avvik';
      document.querySelector('#rcForm button.btn-primary').click(); await vent(800); closeModal(); await vent(200);
      recordForm(c); await vent(300); const p = document.getElementById('rcPrev'); o.forrige = !!p && /Skader på dekket/.test(p.textContent);
      closeModal();
    } finally { window.toast = t0; }
    return o; }) : {};
  ok(ept.punkter && ept.ingenForrige && ept.forrige, 'EASA (1.85.0): sjekkpunkter for daglig og ukentlig inspeksjon etter AMC1 og GM1 ADR.OPS.B.015, og avvikene fra forrige gjennomføring vises ' + JSON.stringify(ept));
  // Prosedyrer for slep av fly og kontroll av fotgjengere (1.55.0, ADR.OPS.B.028 og B.033)
  const prt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.procChecks;
    UI.sikTab = 'prosedyrer'; LPP_go('sikring'); await vent(400);
    o.oppg = ['b028', 'b033', 'b030', 'd007', 'b011', 'b005', 'b020', 'b016', 'b027', 'b031', 'b003', 'a057', 'a005', 'a015', 'd027', 'd035', 'b036', 'c005', 'c010', 'c015', 'b040', 'b075', 'b100', 'b045', 'b010', 'b029'].every(k => myTasks().some(t => t.id === 'proc-new:' + k)) && document.querySelectorAll('[data-procform="b030"] [name^="ok:"]').length === 8;
    const f = document.querySelector('[data-procform="b028"]'); o.punkter = f.querySelectorAll('[name^="ok:"]').length === 11;
    f.querySelector('[name="ok:a"]').checked = true; f.querySelector('[name="ref:a"]').value = 'E 8.1'; f.querySelector('button.btn-primary').click(); await vent(600);
    const p = (S.procChecks || {}).b028 || {}; o.lagret = !!(p.items && p.items.a.ok && p.items.a.ref === 'E 8.1');
    o.mangler = myTasks().some(t => t.id === 'proc-miss:b028' && /mangler 10 av 11/.test(t.text));
    const g = document.querySelector('[data-procform="b036"]'); g.querySelector('[name="ok:na"]').checked = true; g.querySelector('button.btn-primary').click(); await vent(600);
    o.ikkeAktuelt = !myTasks().some(t => /^proc-(new|miss):b036$/.test(t.id)) && /Gjelder ikke plassen/.test(document.querySelector('[data-procform="b036"]').textContent);
    S.procChecks = før; if (før === undefined) delete S.procChecks; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(prt.oppg && prt.punkter && prt.lagret && prt.mangler && prt.ikkeAktuelt, 'EASA (1.55.0–1.95.0): prosedyrene for slep av fly, kontroll av fotgjengere, SMGCS, luftfartsdata, fjerning av havarert fly, beredskapsplanen, viltprogrammet, FOD-programmet, kjøring, kommunikasjon, overlevering, NOTAM, flyplassdata, rapportering til AIS, sikkerhetsprogrammene, registrene, vinterbaner, vedlikeholdet, nattoperasjoner, vern av omgivelsene stenging av rullebanen , lavsiktsprosedyrene og brann og redning kontrolleres mot regelverket ' + JSON.stringify(prt));
  // Nye utgaver av sertifiseringsspesifikasjonene (1.57.0, ADR.OR.B.050)
  const cst = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.csReviews, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      LPP_go('endringer'); await vent(400); document.querySelector('[data-csnew]').click(); await vent(300);
      document.getElementById('f-csIssue').value = 'CS-ADR-DSN utgave 7'; document.querySelector('#csForm button.btn-primary').click(); await vent(600);
      const x = csAll().find(y => y.issue === 'CS-ADR-DSN utgave 7'); o.reg = !!x; o.oppg = !!x && myTasks().some(t => t.id === 'cs-rev:' + x.id);
      csForm(x.id); await vent(300); document.getElementById('f-csRev').value = today(); document.getElementById('f-csOut').value = 'change'; document.querySelector('#csForm button.btn-primary').click(); await vent(300);
      o.krav = msg.some(m => /hvilke spesifikasjoner som gjelder/.test(m));
      document.getElementById('f-csApp').value = 'CS ADR-DSN.D.260'; document.querySelector('#csForm button.btn-primary').click(); await vent(600);
      o.vurdert = x.outcome === 'change' && !myTasks().some(t => t.id === 'cs-rev:' + x.id);
      csForm(x.id); await vent(300); document.getElementById('csMkChg').click(); await vent(800);
      o.endring = (document.querySelector('#chEdit [name="title"]') || {}).value === 'Tilpasning til CS-ADR-DSN utgave 7'; closeModal();
    } finally { window.toast = t0; }
    S.csReviews = før; if (før === undefined) delete S.csReviews; await save('test'); return o; }) : {};
  ok(cst.reg && cst.oppg && cst.krav && cst.vurdert && cst.endring, 'EASA (1.57.0): ny utgave av sertifiseringsspesifikasjonene gir gjennomgang og kan starte en endring ' + JSON.stringify(cst));
  // Brann og redning (1.48.0, ADR.OPS.B.010)
  const rft = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = {p:S.rffs, r:S.rffsRed}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'rffs'; LPP_go('sikring'); await vent(400); let f = document.getElementById('rffsForm'); o.fane = !!f;
      f.querySelector('#f-rffsCat').value = '7'; f.querySelector('#f-rffsProv').value = '5'; f.querySelector('button.btn-primary').click(); await vent(300);
      o.avvist = !(S.rffs && S.rffs.cat === '7') && msg.some(m => /én kategori lavere/.test(m));
      f = document.getElementById('rffsForm'); f.querySelector('#f-rffsCat').value = '7'; f.querySelector('#f-rffsProv').value = '6'; f.querySelector('#f-rffsNone').value = '22–06 alle dager'; f.querySelector('button.btn-primary').click(); await vent(600);
      o.lagret = !!S.rffs && S.rffs.cat === '7' && S.rffs.prov === '6'; o.aip = myTasks().some(t => t.id === 'rffs-none');
      document.querySelector('[data-rffsnew]').click(); await vent(300);
      o.niva = [...document.querySelectorAll('#f-rrLevel option')].map(x => x.value).filter(Boolean).join(',') === '1,2,3,4,5';
      document.getElementById('f-rrLevel').value = '5'; document.getElementById('f-rrCause').value = 'staff'; document.querySelector('#rffsRedForm button.btn-primary').click(); await vent(600);
      const x = (S.rffsRed || []).find(y => y.level === 5 && y.cause === 'staff'); o.reg = !!x;
      o.varsle = !!x && myTasks().some(t => t.id === 'rffs-ntf:' + x.id); o.vist = /Redusert nå: kategori 5/.test(document.getElementById('view').textContent);
      if (x) { x.notified = today(); x.restored = today(); }
      o.ferdig = !!x && !myTasks().some(t => String(t.id).startsWith('rffs-on:') || String(t.id).startsWith('rffs-ntf:'));
    } finally { window.toast = t0; }
    S.rffs = før.p; S.rffsRed = før.r; if (før.p === undefined) delete S.rffs; if (før.r === undefined) delete S.rffsRed; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(rft.fane && rft.avvist && rft.lagret && rft.aip && rft.niva && rft.reg && rft.varsle && rft.vist && rft.ferdig, 'EASA (1.48.0): beredskapsnivå for brann og redning, perioder uten brann og redning til AIP, og logg over redusert nivå med varsling ' + JSON.stringify(rft));
  // Flyplasshåndboken på EASA-plass (1.50.0, ADR.OR.E.005)
  const fht = await ds.evaluate(async () => { await Ads.load(S.airportId, true); const d = {type:'Flyplasshåndbok'};
    return {am:Ads.approverF(d), navn:Ads.approverName(d), sm:Ads.canApproveRaw(d), ann:Ads.approverF({type:'Prosedyre'}), vent:adsAuthWait({auth:'forhand'}) && !adsAuthWait({auth:'forhand', urgent:true}) && !adsAuthWait({auth:'varsel'}) && !adsAuthWait({auth:'forhand', authAppr:'2026-12-01'}), tekst:/forhåndsgodkjenning, sendt til myndigheten/.test(adsAuthTxt({auth:'forhand', authSent:'2026-12-01'}))}; });
  ok(fht.am === 'am' && fht.navn === 'Ansvarlig leder' && fht.sm === false && fht.ann === 'any' && fht.vent && fht.tekst, 'EASA (1.50.0): flyplasshåndboken signeres av ansvarlig leder, og en endring som krever forhåndsgodkjenning venter på myndigheten ' + JSON.stringify(fht));
  // Overlastoperasjoner (1.51.0, ADR.OPS.C.011)
  const ovt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = {p:S.overload, l:S.overloadOps}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'overlast'; LPP_go('sikring'); await vent(400); const f = document.getElementById('ovlForm');
      f.querySelector('[name="on"]').checked = true; f.querySelector('#f-ovlPcn').value = '40/F/B/X/T'; f.querySelector('#f-ovlPave').value = 'flex'; f.querySelector('#f-ovlMoves').value = '20'; f.querySelector('button.btn-primary').click(); await vent(600);
      o.lagret = !!S.overload && S.overload.on && S.overload.pave === 'flex' && S.overload.moves === 20;
      document.querySelector('[data-ovlnew]').click(); await vent(300);
      document.getElementById('f-ooAc').value = 'B737-800'; document.getElementById('f-ooAcn').value = '43'; document.getElementById('f-ooAcn').dispatchEvent(new Event('input'));
      o.vist = /7,5 % over PCN\. Innenfor grensen på 10 %/.test(document.getElementById('ooPct').textContent);
      document.querySelector('#ovlOpForm button.btn-primary').click(); await vent(300); o.sjekk = msg.some(m => /Bekreft begge punktene/.test(m)) && !(S.overloadOps || []).length;
      document.querySelectorAll('#ovlOpForm [name^="ck:"]').forEach(c => { c.checked = true; }); document.getElementById('f-ooAcn').value = '48';
      document.querySelector('#ovlOpForm button.btn-primary').click(); await vent(300); o.analyse = msg.some(m => /detaljert analyse/.test(m)) && !(S.overloadOps || []).length;
      document.getElementById('f-ooAcn').value = '43'; document.getElementById('f-ooCount').value = '2'; document.querySelector('#ovlOpForm button.btn-primary').click(); await vent(600);
      const x = (S.overloadOps || [])[0]; o.reg = !!x && x.pct === 7.5 && x.count === 2;
      o.andel = myTasks().some(t => t.id === 'ovl-share');
    } finally { window.toast = t0; }
    S.overload = før.p; S.overloadOps = før.l; if (før.p === undefined) delete S.overload; if (før.l === undefined) delete S.overloadOps; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(ovt.lagret && ovt.vist && ovt.sjekk && ovt.analyse && ovt.reg && ovt.andel, 'EASA (1.51.0): kriterier for overlast med grense etter type dekke, kontroll av dekket og andel av bevegelsene ' + JSON.stringify(ovt));
  // Midlertidig kjøretillatelse (1.47.0, ADR.OPS.B.024(d))
  const tdt = df ? await df.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), før = S.tempDrive;
    UI.orgTab = 'akt'; LPP_go('organisasjon'); await vent(400); const f = document.getElementById('tdForm'); if (!f) return {skjema:false};
    f.querySelector('#f-tdN').value = 'Ola Entreprenør'; f.querySelector('#f-tdA').value = 'Taksebane B'; f.querySelector('#f-tdT').value = addDays(today(), 3); f.querySelector('#f-tdE').value = 'Plasstjenesten';
    f.querySelector('button.btn-primary').click(); await vent(600);
    const x = (S.tempDrive || []).find(y => y.name === 'Ola Entreprenør'), o = {skjema:true, lagret:!!x && x.escort === 'Plasstjenesten', gyldig:!!x && tdActive(x), vist:/Ola Entreprenør/.test(document.getElementById('view').textContent)};
    S.tempDrive = før; if (før === undefined) delete S.tempDrive; await save('test'); UI.orgTab = 'oversikt'; return o; }) : {};
  ok(tdt.skjema && tdt.lagret && tdt.gyldig && tdt.vist, 'Midlertidig kjøretillatelse med periode, områder og følge (ADR.OPS.B.024(d)) ' + JSON.stringify(tdt));
  const f5 = df ? await df.evaluate(() => { const o = {}; S.modsOff = ['arbeid']; renderNav(); o.off = !VIEWS.arbeid; o.grp = /Daglig/.test($('#nav').textContent) && /Styring/.test($('#nav').textContent); S.modsOff = []; renderNav(); o.on = !!VIEWS.arbeid; o.gjor = /id="gjorNa"/.test(viewMine()) && /Venter på deg/.test(viewMine()) && /Meld fra/.test(viewMine()) && !/<h2>Varsler/.test(viewMine()); return o; }) : {};
  ok(f5.off && f5.on && f5.grp, 'Moduler kan slås av og på, og menyen er delt i Daglig og Styring');
  ok(f5.gjor, 'Min oversikt har «Venter på deg» og «Meld fra»');
  const eTxt = ef ? await ef.evaluate(() => { UI.prTab = 'rapporter'; const v = viewProducts(); return { chain: chainTxt(), tabs: v.includes('Endringsrapport til myndigheten') && !/BL 391|MLFM|ORM|LÅG/.test(v) }; }) : {};
  ok(eTxt.chain === 'til militær luftfartsmyndighet og Luftfartstilsynet' && eTxt.tabs, 'Begge regelverk: rapportene til myndigheten er med, uten BL-malene');
  const dTypes = await ds.evaluate(() => adsTypes());
  ok(dTypes.length && !dTypes.includes('Standing Orders Flying (SOF)') && !dTypes.includes('Årsrapport til MLFM'), 'Bare EASA: ingen militære dokumenttyper');
  ok(dSms.wha === 'Hyppighet settes lokalt', 'Kontroll uten sentral hyppighet ber om lokal hyppighet');
  // Lokal hyppighet: bare strengere
  const loc = df ? await df.evaluate(async () => { const c = S.checks.find(x => x.id === 'k-e-ins7'); c.localDays = 3; c.active = true; await save('test'); const st = checkStatus(c); return st.due === addDays(today(), 3) && /^Første innen/.test(st.label) && st.tone !== 'crit' ? 'ok' : JSON.stringify(st); }) : '';
  ok(loc === 'ok', 'Lokal hyppighet lagres og brukes, og første frist regnes fra dagen kontrollen tas i bruk (1.102.0) ' + loc);
  await ds.evaluate(() => { location.hash = 'samsvar'; }); await ds.waitForTimeout(2000);
  const dKr = await ds.textContent('#main');
  ok(dKr.includes('Kravregister (131 punkter)') && !dKr.includes('ADR.OR.F.015') && !dKr.includes('ADR.OPS.B.036') && dKr.includes('ADR.OPS.B.040'), 'Samsvarsovervåking viser kravregisteret, uten lavsikt, vinterbane og forplasstjeneste når plassen ikke har dem');
  await ds.selectOption('select[data-change="samSt"][data-id="ADR.OR.D.005"]', 'delvis'); await ds.waitForTimeout(1200);
  const v = await ds.evaluate(async aid => (await Store.modGet('samsvar', aid)).vurd, delta.id);
  ok(Array.isArray(v) && v.some(x => x.id === 'ADR.OR.D.005' && x.status === 'delvis'), 'Vurdering av kravpunkt lagres på serveren');
  // 1.24.0: funn føres i revisjonene i SMS. En sak koblet til et kravpunkt vises som funn i samsvarsovervåkingen.
  await ds.evaluate(() => { location.hash = 'sms'; }); await ds.waitForTimeout(1500);
  const dfR = await smsFrame(ds);
  ok(!!dfR && await dfR.evaluate(async () => { S.reports.push({ id: 'RAP-2026-077', title: 'Mangler revisjonsplan', status: 'Tiltak', type: 'Farlig forhold/avvik', krav: 'ADR.OR.D.005', fraSamsvar: true, date: '2026-12-10' }); await save('test'); return true; }), 'Sak koblet til kravpunkt lagres i SMS');
  await ds.evaluate(() => { location.hash = 'samsvar'; }); await ds.waitForTimeout(2000);
  await ds.click('[data-act="samTab"][data-v="funn"]'); await ds.waitForTimeout(500);
  const fTxt = await ds.textContent('#main');
  ok(fTxt.includes('Mangler revisjonsplan') && fTxt.includes('ikke rapportert til ansvarlig leder') && !!(await ds.$('[data-act="samRevGo"]')) && !(await ds.$('[data-act="samFunnNew"]')), 'Funn fra SMS vises med kravpunkt og varsler om rapport til ansvarlig leder');
  await ds.click('[data-act="samRevAm"]'); await ds.waitForTimeout(1200);
  ok(!(await ds.textContent('#main')).includes('ikke rapportert til ansvarlig leder'), 'Funnet markeres som rapportert til ansvarlig leder');
  await ds.click('[data-act="samTab"][data-v="lt"]'); await ds.click('[data-act="samLtNew"]'); await ds.fill('#slT', 'Fugletreff'); await ds.fill('#slH', '2026-12-10T08:00'); await ds.fill('#slL', 'LT-2026-1'); await ds.click('[data-act="samLtSave"]'); await ds.waitForTimeout(1500);
  ok((await ds.textContent('#main')).includes('LT-2026-1'), 'Rapport til Luftfartstilsynet registreres');
  await ds.screenshot({ path: OUT + 'n-samsvar.png', fullPage: false });
  const admLt = await a.evaluate(async () => (await Store.b.ltList()).length);
  ok(admLt === 0, 'Driftsadministrator ser ikke rapportene til Luftfartstilsynet');
  // Avvik fra krav på EASA-plass
  await ds.click('[data-act="samTab"][data-v="avvik"]'); await ds.click('[data-act="samAvvikNew"]'); await ds.waitForTimeout(300);
  const avTyper = await ds.$$eval('#avK option', o => o.map(x => x.textContent));
  ok(avTyper.some(t => /DAAD/.test(t)) && !avTyper.some(t => /Særbestemmelse|BSL/.test(t)), 'Avvikstypene følger regelverket (EASA): ' + avTyper.length);
  await ds.fill('#avT', 'Sikkerhetsområde kortere enn CS'); await ds.selectOption('#avKr', ['ADR.OR.D.005']); await ds.dispatchEvent('#avKr', 'change');
  await ds.click('[data-act="samAvvikSave"]'); await ds.waitForTimeout(500);
  ok((await ds.textContent('body')).includes('Før opp sikkerhetsvurderingen'), 'Avvik krever sikkerhetsvurdering');
  await ds.fill('#avR', 'Risikovurdering 2026-3'); await ds.selectOption('#avS', 'Godkjent'); await ds.click('[data-act="samAvvikSave"]'); await ds.waitForTimeout(500);
  ok((await ds.textContent('body')).includes('referanse og dato for vedtaket'), 'Godkjent avvik krever vedtak');
  await ds.fill('#avV', 'LT 26/1234'); await ds.fill('#avVd', '2026-12-01'); await ds.fill('#avTo', '2027-06-30'); await ds.click('[data-act="samAvvikSave"]'); await ds.waitForTimeout(1500);
  const av = await ds.evaluate(async aid => (await Store.modGet('samsvar', aid)).avvik, delta.id);
  ok(Array.isArray(av) && av[0] && av[0].reg === 'easa' && av[0].krav[0] === 'ADR.OR.D.005' && av[0].to === '2027-06-30', 'Avvik fra krav lagres på serveren');
  await ds.click('[data-act="samTab"][data-v="krav"]'); await ds.waitForTimeout(300);
  ok((await ds.textContent('#main')).includes('Avvik godkjent til 2027-06-30'), 'Kravet med godkjent avvik viser avviket');
  // Samsvarsovervåking på militær plass: det militære kravregisteret
  await sm.evaluate(() => { location.hash = 'sms'; renderRail(); });
  ok(await sm.evaluate(() => !!document.querySelector('a[href="#samsvar"]')), 'Samsvarsovervåking også på militær plass');
  // Rollemodellen (1.111.0): Administrator oppretter avdelinger under Brukere og organisasjon → Avdelinger og roller.
  await sm.evaluate(() => { S.ui.users.tab = 'avd'; go('brukere'); }); await sm.waitForTimeout(2500);
  let orgF = null; for (let t = 0; t < 20 && !orgF; t++) { for (const f of sm.frames()) { try { if (await f.evaluate(() => typeof CTX !== 'undefined' && !!CTX.orgMode && typeof S !== 'undefined' && !!S)) orgF = f; } catch { /* lastes */ } } if (!orgF) await sm.waitForTimeout(500); }
  const nyAvd = orgF ? await orgF.evaluate(() => ({ knapp: !!document.querySelector('[data-new="dept"]'), tekst: /Administrator oppretter/.test(document.body.innerText) })) : {};
  ok(nyAvd.knapp && nyAvd.tekst, 'Rollemodellen: Administrator har knappen «Opprett avdeling» ' + JSON.stringify(nyAvd));
  await sm.evaluate(() => { S.ui.users.tab = 'brukere'; });
  await sm.evaluate(() => { location.hash = 'samsvar'; }); await sm.waitForTimeout(1500);
  const smT = await sm.textContent('#main');
  ok(/Kravregister \(24 punkter\)/.test(smT) && smT.includes('Forskriften § 6') && !/BR-bestemmelsen|Landingsplassbestemmelsen|ADR\.OR\.D\.005/.test(smT) && !!(await sm.$('[data-v="roller"][data-act="samTab"]')) && !!(await sm.$('[data-v="lt"][data-act="samTab"]')), 'Militær plass: kravregisteret fra forskriften (24 punkter), rollekombinasjoner og Til myndigheten');
  await sm.click('[data-act="samTab"][data-v="avvik"]'); await sm.click('[data-act="samAvvikNew"]'); await sm.waitForTimeout(300);
  const milTyper = await sm.$$eval('#avK option', o => o.map(x => x.textContent));
  ok(milTyper.some(t => /Dispensasjon/.test(t)) && milTyper.some(t => /Særbestemmelse/.test(t)) && !milTyper.some(t => /DAAD/.test(t)), 'Militær plass: dispensasjon og særbestemmelse (forskriften § 18 og § 19)');
  await sm.click('[data-act="samFormCancel"]');
  // Mottak parallelt med tiltak (1.30.0): Safety Manager klassifiserer saken, og rapportplikten fører til loggen «Til myndigheten».
  await sm.evaluate(() => { location.hash = 'sms'; }); await sm.waitForTimeout(1500);
  const mf = await smsFrame(sm);
  const mt = mf ? await mf.evaluate(async () => {
    const r = {id:nextId('RAP'), date:today(), time:'08:00', title:'Fugl på rullebanen', type:'Hendelse', area:'', location:'', desc:'Test', severity:'C', status:'Tiltak', dept:'', reporter:'Test', reporterId:'', createdBy:U.id, jc:{cls:'', note:'', q:{}}, capa:[], riskIds:[], inv:{}, feedback:{}, flow:[{at:lppStamp(), by:ME(), what:'Meldt'}]};
    S.reports.push(r); await save('test'); showReport(r.id);
    const b = document.getElementById('modalBody'), wait = waitingForMe().some(x => x.id === r.id);
    b.querySelector('#f-mtSev').value = 'B'; b.querySelector('#f-mtRep').value = 'ja'; b.querySelector('#f-mtInv').value = 'ja';
    b.querySelector('[data-flow="mottak"]').click(); await new Promise(res => setTimeout(res, 1500));
    const x = S.reports.find(y => y.id === r.id);
    return { id: r.id, wait, ferdig: !waitingForMe().some(y => y.id === r.id && !canTiltak(y)), st: x.status, sev: x.severity, rep: (x.mottak || {}).rapportplikt, sig: x.significant, btn: !!document.querySelector('[data-authnew]') };
  }) : {};
  ok(mt.wait && mt.st === 'Tiltak' && mt.sev === 'B' && mt.rep === 'ja' && mt.sig && mt.ferdig, 'Mottak: saken er til tiltak, Safety Manager får den i «Venter på deg» og klassifiserer den');
  ok(mt.btn, 'Mottak: rapportplikt gir knappen «Registrer rapport til myndigheten»');
  if (mt.btn) { await mf.evaluate(() => document.querySelector('[data-authnew]').click()); await sm.waitForTimeout(2500); }
  const ltF = await sm.evaluate(() => ({ h: location.hash, rid: (document.getElementById('slR') || {}).value, k: [...document.querySelectorAll('#slK option')].map(o => o.textContent) }));
  ok(ltF.h === '#samsvar' && ltF.rid === mt.id && ltF.k.some(t => /forskriften § 16/.test(t)), 'Til myndigheten: skjemaet åpnes med saken og typene for militær luftfartsmyndighet');
  if (ltF.rid) { await sm.fill('#slD', '2026-12-12'); await sm.click('[data-act="samLtSave"]'); await sm.waitForTimeout(1500); }
  ok((await sm.textContent('#main')).includes('Fugl på rullebanen'), 'Til myndigheten: rapporten står i loggen');
  // Sporing, søk og sikkerhetsmål (1.30.0)
  await sm.evaluate(() => { location.hash = 'sms'; }); await sm.waitForTimeout(1500);
  const sf = await smsFrame(sm);
  const p3 = sf ? await sf.evaluate(async () => {
    const k = S.risks[0]; showRisk(k.id); await new Promise(r => setTimeout(r, 1500));
    const spor = document.getElementById('sporing'), sporTxt = spor ? spor.textContent : ''; closeModal();
    const sok = searchAll('Fugl på rullebanen').map(x => x.sub), sokK = searchAll('§ 6').some(x => /Kravpunkt/.test(x.sub));
    S.indCustom = [...(S.indCustom || []), {id:'ci1', n:'Hendelser siste 30 dager', days:30, max:0, y:0, types:[], areas:[], sev:[], on:true}];
    S.goals = [{id:'g1', text:'Ingen hendelser', inds:['c:ci1'], owner:'', year:'2026'}]; await save('test');
    const st = goalStatus(S.goals[0], indicators()), task = goalTasks().find(t => t.id === 'goal-miss:g1');
    if (st.tone === 'crit') goalSakNew(S.goals[0]); await new Promise(r => setTimeout(r, 800));
    const sak = S.reports.find(r => r.goalId === 'g1');
    return { spor: /Farer/.test(sporTxt) && /Verifisering og effekt/.test(sporTxt) && /Krav i samsvarsovervåkingen/.test(sporTxt), sok: sok.length > 0, sokK, tone: st.tone, task: !!task, sak: sak ? sak.status : '', etter: goalTasks().some(t => t.id === 'goal-miss:g1') };
  }) : {};
  ok(p3.spor, 'Sporing per fare: farer, tiltak, verifisering og krav på risikovurderingen');
  // Barrierer (bow-tie, 1.32.0): plassering og status over tid, uten nye påkrevde felt
  const btw = sf ? await sf.evaluate(async () => {
    const k = S.risks[0], h = k.hazards[0];
    h.controls = [...(h.controls || []), {id:'bt1', text:'Fuglekontroll før landing', owner:'', eff:'Høy', cost:'Lav', status:'Valgt', side:'pre'}, {id:'bt2', text:'Brannberedskap', owner:'', eff:'Middels', cost:'Middels', status:'Implementert', side:'mit'}];
    await save('test'); showRisk(k.id); await new Promise(r => setTimeout(r, 600));
    const sel = document.querySelector('[data-cstat="0:bt1"]'); sel.value = 'Implementert'; sel.dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 600));
    const c = S.risks[0].hazards[0].controls.find(x => x.id === 'bt1'), bow = (document.getElementById('bowtie') || {}).textContent || '';
    const gapsFor = barrierGaps(S.risks[0].hazards[0]); closeModal();
    UI.riskTab = 'barr'; LPP_go('risiko'); await new Promise(r => setTimeout(r, 500)); const tab = document.getElementById('view').textContent;
    UI.riskTab = 'srm'; return { hist: (c.hist || []).map(x => x.st), bow: /Forebyggende|Fuglekontroll før landing/.test(bow) && bow.includes('Brannberedskap') && bow.includes('Årsak') && bow.includes('Konsekvens'), gaps: gapsFor, tab: tab.includes('Alle barrierer') && tab.includes('Fuglekontroll før landing'), skjema: typeof ctrlRowHTML === 'function' && ctrlRowHTML({id:'x', text:'', status:'Valgt'}, 0).includes('data-cf="side"') };
  }) : {};
  ok(btw.bow && btw.skjema, 'Bow-tie: årsak, forebyggende og begrensende barrierer og konsekvens vises på risikovurderingen');
  ok(JSON.stringify(btw.hist) === '["Implementert"]' && Array.isArray(btw.gaps) && btw.gaps.length === 0, 'Bow-tie: statusendring lagres med dato, og en fare med virksomme barrierer på begge sider har ingen svakhet ' + JSON.stringify(btw));
  ok(btw.tab, 'Bow-tie: fanen Barrierer viser alle barrierene');
  // Leverandører (1.35.0, ADR.OR.D.010): register, mangler vises, oppgave når evalueringen nærmer seg, søk
  const lev = sf ? await sf.evaluate(async () => {
    const vent = ms => new Promise(r => setTimeout(r, ms));
    UI.orgTab = 'lev'; LPP_go('organisasjon'); await vent(400);
    document.querySelector('[data-supnew]').click(); await vent(300);
    document.getElementById('f-supN').value = 'Lysservice AS'; document.getElementById('f-supS').value = 'Vedlikehold av lysanlegg';
    document.getElementById('f-supE').value = today(); document.querySelector('#supForm button.btn-primary').click(); await vent(800);
    const x = supAll().find(y => y.name === 'Lysservice AS'), txt = document.getElementById('view').textContent;
    const oppg = myTasks().some(t => t.id === 'sup-eval:' + (x && x.id)), sok = searchAll('Lysservice').some(r => r.open === 'supplier:' + (x && x.id));
    return { lagret: !!x, mangler: /Mangler skriftlig avtale/.test(txt) && /Ingen revisjon før avtalen/.test(txt), oppg, sok };
  }) : {};
  ok(lev.lagret && lev.mangler && lev.oppg && lev.sok, 'Leverandører: registrert, mangler vises, oppgave om evaluering og treff i søket ' + JSON.stringify(lev));
  const fm = sf ? await sf.evaluate(async () => { S.meetings = S.meetings || []; let m = S.meetings.find(x => x.status === 'Planlagt'); if (!m) { m = {id:nextId('MØT'), board:((S.boards || [])[0] || {}).code || 'LG', date:today(), status:'Planlagt', actions:[], goals:[], decisions:[], riskIds:[]}; S.meetings.push(m); }
    regForm(m); await new Promise(r => setTimeout(r, 400)); const ut = { nyttMal: !!document.querySelector('#modal [data-rowadd="goal"]'), logg: FULL_VIEWS.stanag[0] }; closeModal(); return ut; }) : {};
  ok(fm.nyttMal === false && fm.logg === 'Endringslogg', 'Forenkling: nye møter får ikke «Legg til mål», og loggen heter Endringslogg ' + JSON.stringify(fm));
  // Sikkerhetsdirektiv fra myndigheten (1.36.0, ADR.OR.C.025): hvert pålagt tiltak blir sak
  const sd = sf ? await sf.evaluate(async () => {
    const vent = ms => new Promise(r => setTimeout(r, ms));
    const v = {id:nextId('REV'), def:'', name:'SD-2026-01 Fuglerisiko', type:DIR_TYPE, target:{kind:'sms', id:''}, date:today(), lead:U.id, team:[], status:'Planlagt', findings:[], summary:''};
    S.revs.push(v); await save('test'); showRev(v.id); await vent(400);
    const lbl = (document.querySelector('#f-fKind option[value="Avvik"]') || {}).textContent || '';
    document.getElementById('f-fText').value = 'Innfør daglig fugletelling'; document.querySelector('#rfForm button.btn-primary').click(); await vent(800);
    const f = S.revs.find(x => x.id === v.id).findings[0], r = f && S.reports.find(x => x.id === f.reportId); closeModal();
    return { lbl, sak: !!r, kilde: r && r.source, desc: r && r.desc, typer: AUDIT_TYPES.includes(DIR_TYPE) };
  }) : {};
  ok(sd.typer && /Pålagt tiltak/.test(sd.lbl) && sd.sak && sd.kilde === 'Sikkerhetsdirektiv fra myndigheten' && /sikkerhetsdirektiv/.test(sd.desc || ''), 'Sikkerhetsdirektiv: pålagt tiltak blir sak med kilde og henvisning ' + JSON.stringify(sd));
  // Språkferdighet (1.38.0, ADR.OPS.B.029): nivået styrer ny vurdering, ekspertnivå uten utløp, under operativt nivå oppfyller ikke
  const spr = sf ? await sf.evaluate(async () => {
    const vent = ms => new Promise(r => setTimeout(r, ms)), q = {lang:true, required:true, validMonths:48};
    const fun = { op: compExp(q, {date:'2026-01-10', level:4}) === '2030-01-10', utv: compExp(q, {date:'2026-01-10', level:5}) === '2032-01-10',
      eks: compExp(q, {date:'2026-01-10', level:6}) === '' && compStatus({date:'2026-01-10', level:6}, q)[1] === 'ok', under: compStatus({date:'2026-01-10', level:3}, q)[0] === 'Under operativt nivå' };
    const pid = ((CTX.people || []).find(p => canComp(p.id)) || {}).id; if (!pid) return { ...fun, form: 'ingen person' };
    const t = {id:'kp-lang-test', name:'Språkferdighet (test)', ref:'ADR.OPS.B.029', lang:true, required:true, validMonths:48, source:'lokal'};
    S.depts = [...(S.depts || []), {id:'tmp-lang-d', name:'Testavdeling', members:[pid], duties:[], reqs:[t]}];
    compForm(pid); await vent(300); const f = document.getElementById('kForm');
    f.elements['d:kp-lang-test'].value = '2026-02-01'; f.elements['l:kp-lang-test'].value = '5'; f.elements['l:kp-lang-test'].dispatchEvent(new Event('change', {bubbles:true}));
    const ut = f.elements['e:kp-lang-test'].value; f.elements['i:kp-lang-test'].value = 'Språksenteret'; f.querySelector('button.btn-primary').click(); await vent(800);
    const c = compOf(pid, 'kp-lang-test'), lagret = !!c && c.level === 5 && c.exp === '2032-02-01' && c.lang === 'Engelsk' && c.issuer === 'Språksenteret';
    compForm(pid); await vent(300); const f2 = document.getElementById('kForm'); f2.elements['d:kp-lang-test'].value = '2026-03-01'; f2.elements['d:kp-lang-test'].dispatchEvent(new Event('change', {bubbles:true})); f2.querySelector('button.btn-primary').click(); await vent(1500);
    const hist = (S.compsHist || []).some(h => h.id === pid + ':kp-lang-test' && h.date === '2026-02-01' && h.removed === false);
    compForm(pid); await vent(300); const vist = /Tidligere registreringer \(1\)/.test(document.getElementById('kForm').textContent); closeModal();
    S.depts = S.depts.filter(x => x.id !== 'tmp-lang-d'); S.comps = S.comps.filter(x => x.id !== pid + ':kp-lang-test'); await save('test');
    return { ...fun, ut, lagret, hist, vist };
  }) : {};
  ok(spr.op && spr.utv && spr.eks && spr.under && spr.ut === '2032-02-01' && spr.lagret && spr.hist && spr.vist, 'Språkferdighet (og kompetansehistorikk 1.40.0): utløp etter nivå (4 og 6 år), ekspert uten utløp, under operativt nivå er mangel, og sertifikatet lagres ' + JSON.stringify(spr));
  // Avvik fra tilsyn (1.39.0, ADR.OR.C.020): frist avtalt med myndigheten gir oppgave og varsel
  const tf = sf ? await sf.evaluate(async () => {
    const vent = ms => new Promise(r => setTimeout(r, ms)), id = nextId('RAP');
    S.reports.push({id, type:'Farlig forhold/avvik', title:'Tilsynsavvik test', desc:'Funn fra tilsyn', area:'other', date:today(), time:'10:00', location:'', immediate:'', severity:'', anonymous:false, significant:false, source:AUTH_SRC, status:'Tiltak', dept:'', reporter:MY_NAME, reporterId:U.id || '', createdBy:U.id || '', jc:{cls:'', note:'', q:{}}, capa:[], riskIds:[], inv:{}, feedback:{}, flow:[{at:lppStamp(), by:ME(), what:'Avvik fra tilsyn'}]}); await save('test');
    const utenFrist = myTasks().some(t => t.id === 'auth-due:' + id);
    showReport(id); await vent(400); const f = document.getElementById('mlaForm');
    f.querySelector('#f-mlaDue').value = addDays(today(), -1); f.querySelector('#f-mlaPlan').value = today(); f.querySelector('button.btn-primary').click(); await vent(600);
    const r = S.reports.find(x => x.id === id), passert = /Fristen hos myndigheten er passert/.test(document.getElementById('modal').textContent), vis = myTasks().some(t => t.id === 'auth-show:' + id);
    closeModal(); return { utenFrist, lagret: !!r.mlaDue && r.mlaPlan === today(), passert, vis };
  }) : {};
  ok(tf.utenFrist && tf.lagret && tf.passert && tf.vis, 'Avvik fra tilsyn: frist avtalt med myndigheten, tiltaksplan og oppgave før fristen ' + JSON.stringify(tf));
  // FOD-funn og kollisjoner med fugl og vilt (1.43.0, ADR.OPS.B.016 og B.020)
  const fodt = sf ? await sf.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {};
    UI.sikTab = 'fod'; LPP_go('sikring'); await vent(400); document.querySelector('[data-fodnew]').click(); await vent(300);
    const f = document.getElementById('fodForm'); f.querySelector('#f-fodCat').value = 'part'; f.querySelector('#f-fodCat').dispatchEvent(new Event('change'));
    f.querySelector('#f-fodWhere').value = 'Rullebane 07, 300 m'; f.querySelector('#f-fodDesc').value = 'Tanklokk'; f.querySelector('button.btn-primary').click(); await vent(800);
    const x = (S.fod || []).find(y => y.desc === 'Tanklokk'); o.lagret = !!x && x.area === 'rwy' && x.by;
    o.oppg = myTasks().some(t => t.id === 'fod-part:' + (x && x.id)); o.vist = /Tanklokk/.test(document.getElementById('view').textContent) && /Per type/.test(document.getElementById('view').textContent);
    const id = nextId('RAP'); S.reports.push({id, type:'Hendelse', title:'Fuglekollisjon test', desc:'', area:'wild', icao:'BIRD', date:today(), time:'10:00', status:'Tiltak', capa:[], flow:[], riskIds:[], inv:{}, feedback:{}, jc:{cls:'', note:'', q:{}}});
    UI.sikTab = 'vilt'; LPP_go('sikring'); await vent(400); o.vilt = /Fuglekollisjon test/.test(document.getElementById('view').textContent) && !!document.querySelector('[data-wildnew]');
    S.reports = S.reports.filter(r => r.id !== id); S.fod = S.fod.filter(y => y !== x); await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(fodt.lagret && fodt.oppg && fodt.vist && fodt.vilt, 'FOD-funn registreres med oversikt og oppgave for deler fra fly, og kollisjoner med fugl og vilt vises per måned ' + JSON.stringify(fodt));
  // Gjentaksopplæring (1.47.0, ADR.OR.D.017(f)(1)): de siste tre kalendermånedene før utløpet gir nytt intervall fra utløpsdatoen
  const d17 = sf ? await sf.evaluate(() => { const q = {id:'kp-rec', ref:'ADR.OR.D.017(f)(1)', validMonths:24}, old = {date:'2025-06-15', exp:'2027-06-15'};
    return { innen: recExp(q, old, '2027-04-01', 24), før: recExp(q, old, '2027-03-31', 24), etter: recExp(q, old, '2027-07-01', 24), annen: recExp({id:'x', ref:'Lokalt', validMonths:24}, old, '2027-05-01', 24) }; }) : {};
  ok(d17.innen === '2029-06-15' && d17.før === '2029-03-31' && d17.etter === '2029-07-01' && d17.annen === '2029-05-01', 'Gjentaksopplæring: nytt intervall fra utløpsdatoen når den tas de siste tre kalendermånedene (ADR.OR.D.017(f)(1)) ' + JSON.stringify(d17));
  // Måling av sikkerhetskultur (1.33.0): ledelsen starter, alle svarer anonymt fra Min oversikt
  const kul = sf ? await sf.evaluate(async () => {
    const vent = ms => new Promise(r => setTimeout(r, ms));
    LPP_go('bilde'); loadKultur(true); await vent(1200);
    const start = !!document.querySelector('[data-kultur-ny]'); document.querySelector('[data-kultur-ny]').click(); await vent(300);
    document.querySelector('#kuNy button.btn-primary').click(); await vent(1500);
    LPP_go('oversikt'); await vent(500); const knapp = document.querySelector('#view [data-kultur-svar]'); if (!knapp) return { start, knapp: false };
    knapp.click(); await vent(300);
    document.querySelector('#kuForm input[name="rap1"][value="4"]').checked = true; document.querySelector('#kuForm input[name="led1"][value="5"]').checked = true;
    document.querySelector('#kuForm button.btn-primary').click(); await vent(1500); loadKultur(true); await vent(1000);
    const m = kulturOpen(); LPP_go('bilde'); await vent(400);
    return { start, knapp: true, svart: !!(m && m.answered), n: m && m.n, panel: /Sikkerhetskultur/.test(document.getElementById('view').textContent), igjen: !!document.querySelector('#view [data-kultur-svar]') };
  }) : {};
  ok(kul.start && kul.knapp && kul.svart && kul.n === 1 && kul.panel && !kul.igjen, 'Sikkerhetskultur: ledelsen starter måling, svaret sendes fra Min oversikt og kan ikke sendes to ganger ' + JSON.stringify(kul));
  ok(p3.sok && p3.sokK, 'Søket finner saker og kravpunkter');
  ok(p3.tone === 'crit' && p3.task && p3.sak === 'Tiltak' && !p3.etter, 'Sikkerhetsmål som ikke nås, gir oppgave og sak (' + p3.tone + ')');
  await sm.evaluate(() => { location.hash = 'samsvar'; }); await sm.waitForTimeout(1500);
  // Sporbarhet (1.21.0): bevis per krav, åpne beviset, revisjonsrapport
  await sm.click('[data-act="samTab"][data-v="krav"]'); await sm.waitForTimeout(800);
  await sm.click('[data-act="bevisPick"][data-id="mil:p4"]'); await sm.waitForTimeout(1200);
  await sm.click('[data-act="bevisT"][data-v="risk"]'); await sm.waitForTimeout(200);
  await sm.click(`[data-act="bevisAdd"][data-id="${kj.k}"]`); await sm.waitForTimeout(1500);
  const bv = await sm.evaluate(async aid => ((await Store.modGet('samsvar', aid)).vurd || []).find(x => x.id === 'mil:p4'), nord);
  ok(bv && Array.isArray(bv.bevis) && bv.bevis.length === 1 && bv.bevis[0].t === 'risk' && bv.bevis[0].id === kj.k && Object.keys(bv.bevis[0]).length === 2, 'Bevis: kravet kobles til risikovurderingen, og bare type og nummer lagres ' + JSON.stringify(bv && bv.bevis));
  ok((await sm.textContent('#modal-root')).includes('Koblet'), 'Bevis: vinduet viser at beviset er koblet');
  await sm.click('#modal-root [data-act="closeModal"].btn-primary'); await sm.waitForTimeout(200);
  ok((await sm.textContent('#main')).includes('Risikovurdering: ' + kj.k), 'Bevis: kravet viser beviset med navn');
  const rapp = await sm.evaluate(() => samRapportHtml());
  ok(/Revisjonsrapport: samsvarsovervåking/.test(rapp) && rapp.includes('Risikovurdering: ' + kj.k) && rapp.includes('Åpne saker i SMS') && rapp.includes('kravregister (24 punkter)') && !/\bKI\b|kunstig intelligens/i.test(rapp.replace(/<[^>]+>/g, ' ')), 'Revisjonsrapport: alle krav, bevis, åpne saker og ingen KI-merking');
  await sm.click(`[data-act="bevisOpen"][data-t="risk"][data-id="${kj.k}"]`); await sm.waitForTimeout(3000);
  const fr2 = sm.frames().find(x => x !== sm.mainFrame());
  const apnet = fr2 ? await fr2.evaluate(() => (document.querySelector('#modal:not([hidden]) #modalPanel') || {}).textContent || '') : '';
  ok(await sm.evaluate(() => S.view === 'sms') && apnet.includes(kj.k), 'Bevis: lenken åpner risikovurderingen i SMS ' + JSON.stringify([await sm.evaluate(() => S.view), !!fr2, apnet.slice(0, 80)]));
  await fr2.evaluate(() => { const c = document.querySelector('[data-close]'); c && c.click(); });
  // Tilsynsmappe (1.31.0): ett klikk i samsvarsovervåkingen gir hele mappen fra SMS
  await sm.evaluate(() => { location.hash = 'samsvar'; }); await sm.waitForTimeout(1500);
  // Forenklinger (1.37.0, godkjent av Liam): én knapp for revisjonsrapporten, fanen heter Revisjonsprogram
  const forenk = await sm.evaluate(() => ({ rapp: document.querySelectorAll('#main [data-act="samRapport"], #main [data-act="samRapportLast"]').length, knapp: /Lag revisjonsrapport/.test(document.getElementById('main').textContent), fane: /Revisjonsprogram/.test(document.getElementById('main').textContent) }));
  ok(forenk.knapp && forenk.fane && forenk.rapp === 2, 'Forenkling: revisjonsrapporten har én knapp med to valg, og fanen heter Revisjonsprogram ' + JSON.stringify(forenk));
  await sm.click('[data-act="samMappe"]'); await sm.waitForTimeout(4000);
  const mf3 = await smsFrame(sm);
  const mappe = mf3 ? await mf3.evaluate(async () => { for (let i = 0; i < 40 && !/Kravregister med bevis/.test((document.getElementById('lppPrint') || {}).textContent || ''); i++) await new Promise(r => setTimeout(r, 250)); return { txt: (document.getElementById('lppPrint') || {}).textContent || '', kort: !!document.getElementById('prMappe') }; }) : { txt: '' };
  ok(['1. Sikkerhetspolicy', '2. Organisasjon og roller', '3. Kompetanse', '4. Fareregister', '5. Sikkerhetsmål', '6. Siste ledelsens gjennomgang', '7. Åpne funn og avvik fra krav', '8. Kravregister med bevis', '9. Gjeldende dokumenter'].every(x => mappe.txt.includes(x)) && mappe.txt.includes('Risikovurdering: ' + kj.k) && mappe.txt.includes(kj.k + '/H1') && mappe.kort, 'Tilsynsmappe: alle delene, kravregisteret med bevis og fareregisteret ' + JSON.stringify(mappe.txt.slice(0, 160)));
  ok(!/\bKI\b|kunstig intelligens|gradert/i.test(mappe.txt), 'Tilsynsmappe: ingen KI-merking eller graderingspåminnelser');
  // Sammenligning mellom egne plasser (1.34.0): vises bare med to eller flere plasser, beste verdi uthevet
  const cmp = await sm.evaluate(() => { const r1 = { samsvar: 90, vurdert: 20, kravAvvik: 1, funn: 0, svakeBarrierer: 2, kultur: { snitt: 3.8, aar: '2026', n: 9 }, hist: { '2026-10': { tid: 20 }, '2026-11': { tid: 30 }, '2026-12': { tid: 25 } } };
    const r2 = { samsvar: 70, vurdert: 18, kravAvvik: 3, funn: 2, svakeBarrierer: 0, kultur: null, hist: {} };
    const en = compareOwn([{ a: { id: 'x1', name: 'Plass En' }, r: r1 }]), to = compareOwn([{ a: { id: 'x1', name: 'Plass En' }, r: r1 }, { a: { id: 'x2', name: 'Plass To' }, r: r2 }]);
    return { en, to }; });
  ok(cmp.en === '' && cmp.to.includes('Sammenlign plassene') && cmp.to.includes('<span class="font-semibold text-ok">90 %</span>') && cmp.to.includes('3.8') && /[▁▂▃▄▅▆▇█]{3}/.test(cmp.to), 'Sammenligning: bare med flere plasser, beste verdi uthevet og trend');

  // 6c Nasjonal godkjenning (BSL), bak bryteren til Driftsadministrator
  await a.evaluate(() => { location.hash = 'flyplasser'; }); await a.waitForTimeout(500); await a.click('[data-act="apNew"]'); await a.waitForTimeout(300);
  ok(!(await a.$('input[data-bind="ui.airports.draft.bsl"]')), 'BSL vises ikke før Driftsadministrator har slått det på');
  await a.click('[data-act="apCancel"]');
  await a.evaluate(() => { location.hash = 'innstillinger'; }); await a.waitForTimeout(600); await a.click('[data-act="bslToggle"]'); await a.waitForTimeout(800);
  ok(await a.evaluate(() => bslOn()), 'Driftsadministrator slår på BSL');
  await a.evaluate(() => { location.hash = 'flyplasser'; }); await a.waitForTimeout(500); await a.click('[data-act="apNew"]'); await a.waitForTimeout(300);
  await a.fill('#apName', 'Testplass Foxtrot'); await a.fill('#apIcao', 'ZZTH'); await a.uncheck('input[data-bind="ui.airports.draft.mil"]');
  await a.check('input[data-bind="ui.airports.draft.bsl"]'); await a.waitForTimeout(300);
  ok(await a.isDisabled('input[data-bind="ui.airports.draft.easa"]'), 'EASA kan ikke krysses av sammen med BSL');
  await a.selectOption('#apGodk', 'tog'); await a.waitForTimeout(200);
  const konsTil = await a.evaluate(() => lppDay(200)); await a.fill('#apKonsTil', konsTil);
  await a.click('[data-act="apBaneAdd"]'); await a.waitForTimeout(200); await a.fill('input[data-bind="ui.airports.draft.baner.0.navn"]', 'FATO 1'); await a.selectOption('select[data-bind="ui.airports.draft.baner.0.innflyging"]', 'ikke-presisjon'); await a.waitForTimeout(200);
  await a.selectOption('#apDrift', 'dag'); await a.waitForTimeout(200);
  await a.click('[data-act="apTypeAdd"]'); await a.waitForTimeout(200);
  await a.fill('input[data-bind="ui.airports.draft.flytyper.0.navn"]', 'AW169'); await a.fill('input[data-bind="ui.airports.draft.flytyper.0.lengde"]', '16'); await a.dispatchEvent('input[data-bind="ui.airports.draft.flytyper.0.lengde"]', 'change');
  await a.fill('input[data-bind="ui.airports.draft.flytyper.0.seter"]', '12'); await a.dispatchEvent('input[data-bind="ui.airports.draft.flytyper.0.seter"]', 'change'); await a.waitForTimeout(300);
  const bt = await a.textContent('#main');
  ok(bt.includes('H2') && bt.includes('Stor helikopterplass') && bt.includes('BSL E 3-6'), 'Kategori, størrelse og utformingsforskrift regnes ut fra flytypene');
  await a.screenshot({ path: OUT + 'n-bsl-skjema.png', fullPage: true });
  await best(a); await a.click('[data-act="apSave"]'); await a.waitForTimeout(1500);
  const fox = await a.evaluate(() => Object.values(S.data.airports).find(x => x.name === 'Testplass Foxtrot'));
  ok(fox && fox.regelverk.join() === 'bsl' && fox.godkjenning === 'tog' && fox.flytyper.length === 1 && !fox.mil && !fox.easa && fox.konsesjonTil === konsTil && fox.baner.length === 1 && fox.baner[0].innflyging === 'ikke-presisjon' && fox.drift === 'dag' && fox.plasstype === 'heli', 'BSL-plass lagret med feltene, plassprofilen og utløpsdatoen ' + JSON.stringify(fox && { k: fox.konsesjonTil, b: fox.baner, d: fox.drift }));
  ok((await a.textContent('#main')).includes('Nasjonal godkjenning (BSL)'), 'Registeret viser BSL-profilen');
  pw.fsm = await mk('fsm@test.no', 'Frida Foxtrot', 'mgmt', [fox.id], ['smgr']);
  const fs = await page('Safety Manager Foxtrot'); await first(fs, 'fsm@test.no', pw.fsm); await fs.waitForTimeout(2500);
  const ff = await smsFrame(fs);
  const fSms = ff ? await ff.evaluate(() => { const c = id => S.checks.find(x => x.id === id) || {}; const r = id => S.roles.find(x => x.id === id) || {};
    return { fps: !!r('c-fpsjef').id, lbr: r('c-lbr').ref, lps: !!r('c-lps').id, am: r('c-am').title, cmm: !!r('c-cmm').id, br11: c('k-br11').intervalDays, kat: !!c('k-b-kat').id, ins7: !!c('k-e-ins7').id, pt1: !!c('k-pt1').id, scale: S.matrix.scale, easaRef: JSON.stringify(S.checks.concat(S.roles)).includes('ADR.') }; }) : {};
  ok(fSms.fps && /BSL E 4-4/.test(fSms.lbr || '') && fSms.am === 'Ansvarlig leder' && !fSms.lps && !fSms.cmm, 'BSL-plass: flyplassjef, ansvarlig leder og leder brann og redning etter BSL E 4-4 ' + JSON.stringify(fSms));
  ok(fSms.br11 === 182 && fSms.kat && !fSms.ins7 && !fSms.pt1 && fSms.scale === 'ICAO' && !fSms.easaRef, 'BSL-plass: havariplanøvelse hvert halvår, ingen militære eller EASA-punkter, ICAO-matrise');
  const fKal = ff ? await ff.evaluate(() => calItems().filter(x => x.kind === 'Konsesjon').length) : 0;
  ok(fKal === 1, 'Kalenderen viser fristen for fornyet konsesjon');
  await fs.evaluate(() => { location.hash = 'samsvar'; }); await fs.waitForTimeout(1500);
  const fT = await fs.textContent('#main');
  ok(fT.includes('BSL E 4-4 § 11 (2)') && !fT.includes('BSL E 4-4 § 11 (1)') && !fT.includes('BSL E 4-3 § 4') && !fT.includes('Venter på kildetekst') && fT.includes('BSL E 1-1') && !fT.includes('ADR.'), 'BSL-kravregisteret følger plassens egenskaper (TOG, stor helikopterplass, uten lysanlegg)');
  ok(fT.includes('Søk om fornyet konsesjon') && fT.includes('BSL E 1-1 § 14 (3)') && fT.includes('mangler utløpsdato for teknisk/operativ godkjenning'), 'BSL-plass: frist for fornyet konsesjon og varsel om manglende utløpsdato');
  await fs.screenshot({ path: OUT + 'n-bsl-samsvar.png', fullPage: false });
  // Lysstatus på BSL-plass (1.81.0, BSL E 4-3 vedlegg 1)
  await fs.evaluate(() => { location.hash = 'sms'; }); await fs.waitForTimeout(1500); const ff2 = await smsFrame(fs);
  const fLys = ff2 ? await ff2.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'lys'; LPP_go('sikring'); await vent(400); o.fane = !!document.querySelector('[data-lightcfg]') && !!document.querySelector('[data-tab="sikTab:lys"]') && !document.querySelector('[data-tab="sikTab:lvp"]');
      document.querySelector('[data-lightcfg]').click(); await vent(300); const f = document.getElementById('lightCfgForm');
      o.ops = !f.querySelector('[name="ro:0:cat1"]') && !!f.querySelector('[name="ro:0:big"]') && /BSL E 4-3 vedlegg 1 nr\. 1/.test(f.textContent) && !/ADR\./.test(f.textContent);
      f.querySelector('[name="rn:0"]').value = '18/36'; f.querySelector('[name="ro:0:big"]').checked = true; f.querySelector('[name="re:0:edge"]').value = '40'; f.querySelector('button.btn-primary').click(); await vent(600);
      const rw = lightCfg().rwys[0], edge = rw.els.find(e => e.type === 'edge'); o.krav = lightReq(rw, 'edge') === 85;
      document.querySelector('[data-lightchk]').click(); await vent(300); const g = document.getElementById('lightChkForm'); g.querySelector(`[name="us:${edge.id}"]`).value = '8'; g.querySelector('button.btn-primary').click(); await vent(600);
      const t = myTasks().find(x => /^light-fail:/.test(x.id)); o.avvik = !!t && /vedlegg 1/.test(t.text) && /§ 8 \(1\)/.test(t.text) && !/ADR\./.test(t.text);
      o.tekst = !/ADR\./.test(document.getElementById('view').textContent);
    } finally { window.toast = t0; }
    UI.sikTab = 'kontroller'; return o; }) : {};
  // Omgivelser på BSL-plass (1.82.0, BSL E 4-2 § 11, BSL E 4-1 § 8, BSL E 4-3 § 6 (4))
  const fOmg = ff2 ? await ff2.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'omgivelser'; LPP_go('sikring'); await vent(400); document.querySelector('[data-sgnew]').click(); await vent(300);
      const s = (id, val) => { document.getElementById('f-' + id).value = val; }, btn = () => document.querySelector('#sgForm button.btn-primary').click();
      o.typer = /BSL E 4-2 § 11/.test(document.getElementById('f-sgK').textContent) && /BSL E 4-1 § 8/.test(document.getElementById('f-sgK').textContent) && !/ADR\.|AMC/.test(document.getElementById('sgForm').textContent);
      s('sgP', 'Trær ved terskel 36'); document.getElementById('f-sgPen').checked = true; btn(); await vent(600);
      const x = sgAll().find(y => y.place === 'Trær ved terskel 36'); o.oppg = !!x && myTasks().some(t => t.id === 'sg-auth:' + x.id && /skal fjernes \(BSL E 4-2 § 11 \(2\)\)/.test(t.text));
      sgForm(x.id); await vent(300); s('sgM', 'Trærne er hogd'); s('sgX', today()); msg.length = 0; btn(); await vent(300); o.stopp = msg.some(m => /Kryss av for at hinderet er fjernet/.test(m));
      document.getElementById('f-sgRem').checked = true; btn(); await vent(600);
      const y = sgAll().find(z => z.id === x.id); o.lukket = !!y.closed && y.removed === true && !myTasks().some(t => t.id === 'sg-auth:' + x.id);
    } finally { window.toast = t0; }
    UI.sikTab = 'kontroller'; return o; }) : {};
  ok(fOmg.typer && fOmg.oppg && fOmg.stopp && fOmg.lukket, 'BSL-plass (1.82.0): omgivelser med hinderfrihet, merking av hinder og lys i omgivelsene, og lukking når hinderet er fjernet ' + JSON.stringify(fOmg));
  // Brann og redning på BSL-plass (1.83.0, BSL E 4-4)
  const fBr = ff2 ? await ff2.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [], før = S.rffs;
    window.toast = m => msg.push(m);
    try {
      UI.sikTab = 'rffs'; LPP_go('sikring'); await vent(400); const view = () => document.getElementById('view').textContent;
      o.kategori = /Kategori H2/.test(view()) && /Stor helikopterplass/.test(view()) && !/ADR\.|AMC/.test(view());
      const f = document.getElementById('rffsBslForm'); o.utvalg = !!f.querySelector('[name="st:p9-4"]') && !f.querySelector('[name="st:p9-3"]') && !f.querySelector('[name="st:p6-3"]');
      o.oppg = myTasks().some(t => t.id === 'rffs-bsl');
      f.querySelectorAll('select[name^="st:"]').forEach(x => { x.value = 'ok'; }); f.querySelector('[name="st:p13"]').value = 'no'; f.querySelector('#f-rffsRt').value = '12'; f.querySelector('button.btn-primary').click(); await vent(600);
      o.lagret = S.rffs.items.p13.st === 'no' && S.rffs.rtMonths === 12 && !myTasks().some(t => t.id === 'rffs-bsl') && myTasks().some(t => t.id === 'rffs-bsl-no');
      const reg = async (kind, sec, next, foam) => { document.querySelector('[data-rtnew]').click(); await vent(300); const s = (id, val) => { document.getElementById('f-' + id).value = val; };
        s('rtKind', kind); document.getElementById('f-rtKind').dispatchEvent(new Event('change')); s('rtTo', 'FATO 1'); s('rtSec', String(sec)); if (kind === 'ferd') { s('rtNext', next); document.getElementById('f-rtFoam').checked = foam; }
        document.querySelector('#rtForm button.btn-primary').click(); await vent(600); };
      await reg('ferd', 130, '70', false);
      o.avvik = msg.some(m => /over 120 sekunder \(BSL E 4-4 § 11 \(2\)\)/.test(m) && /50 % av tømmekapasiteten/.test(m) && /60 sekunder etter at slokkingen startet/.test(m)) && myTasks().some(t => /^rffs-rtf:/.test(t.id));
      await reg('apron', 75, '', false); o.oppstilling = msg.some(m => /over 60 sekunder \(BSL E 4-4 § 11 \(4\)\)/.test(m));
      await reg('ferd', 100, '', true); o.ok = !myTasks().some(t => /^rffs-rtf:/.test(t.id)) && /Innenfor kravet/.test(document.getElementById('rtPanel').textContent) && !/ADR\.|AMC/.test(document.getElementById('rtPanel').textContent);
    } finally { window.toast = t0; }
    S.rffs = før; if (før === undefined) delete S.rffs; await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(fBr.kategori && fBr.utvalg && fBr.oppg && fBr.lagret && fBr.avvik && fBr.oppstilling && fBr.ok, 'BSL-plass (1.83.0): brann og redning med kategori fra profilen, kravene i BSL E 4-4 for stor helikopterplass og prøver av innsatstiden etter § 11 ' + JSON.stringify(fBr));
  // Brann og redning på BSL-plass (1.92.0, BSL E 4-4 § 8 (3), § 9, § 10 (4)–(6), § 12, § 13, § 15 og § 16 (4))
  const fBr2 = ff2 ? await ff2.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, c = id => S.checks.find(x => x.id === id);
    o.kontroller = ['k-b-slm', 'k-b-utrv', 'k-b-samb', 'k-b-vern'].every(id => c(id) && ckPoints(c(id)).length >= 3) && !c('k-b-flyt') && ckPoints(c('k-b-vedl')).map(x => x[0]).join() === 'vedl,plass,stasj';
    const vm = rffsVehMin(); o.tabell = !!vm && vm.heli && vm.n === 1 && !myTasks().some(t => t.id === 'rffs-bsl-veh');
    UI.sikTab = 'rffs'; LPP_go('sikring'); await vent(400); const el = document.getElementById('rffsVehMin'); o.panel = !!el && /tabell 3/.test(el.textContent) && /Minst 1: 1 hurtigutrykningsbil/.test(el.textContent);
    UI.sikTab = 'kontroller'; return o; }) : {};
  ok(fBr2.kontroller && fBr2.tabell && fBr2.panel, 'BSL-plass (1.92.0): kontroller for slokkemidler, utrykningsveier, samband og verneutstyr, og minste antall utrykningskjøretøyer etter tabell 3 ' + JSON.stringify(fBr2));
  // Kjøretøy og forankring på BSL-plass (1.91.0, BSL E 4-1 § 6 (7) og (8))
  const fKj = ff2 ? await ff2.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [], ats0 = CTX.bsl.ats;
    window.toast = m => msg.push(m);
    const ny = async (navn, fyll) => { document.querySelector('[data-vehnew]').click(); await vent(300); const f = id => document.getElementById('f-' + id); f('vhName').value = navn;
      f('vaIssued').value = today(); f('vaAreas').value = 'Hele manøvreringsområdet'; f('vaMan').checked = true; f('vaMark').checked = true; f('vaMk').value = 'col'; f('vaLt').value = 'yellow'; fyll(f); document.querySelector('#vehForm button.btn-primary').click(); await vent(600); };
    try {
      const c = S.checks.find(x => x.id === 'k-b-fort'); o.fort = !!c && ckPoints(c).length === 2 && c.intervalDays == null;
      CTX.bsl.ats = true; UI.sikTab = 'kjoretoy'; LPP_go('sikring'); await vent(400);
      await ny('Feiebil BSL', () => {}); o.lykt = msg.some(m => /batteridrevet lykt/.test(m) && /§ 6 \(8\) b/.test(m)) && !vehAll().some(v => v.name === 'Feiebil BSL');
      msg.length = 0; await ny('Feiebil BSL', f => { f('vaLamp').checked = true; }); o.radio = msg.some(m => /toveis forbindelse/.test(m)) && !vehAll().some(v => v.name === 'Feiebil BSL');
      msg.length = 0; await ny('Feiebil BSL', f => { f('vaLamp').checked = true; f('vaNoRadio').checked = true; });
      const x = vehAll().find(v => v.name === 'Feiebil BSL'); o.avtalt = !!x && x.auth.lamp === true && x.auth.noRadio === true && vehAuthOk(x) && !msg.some(m => /ADR\./.test(m));
      x.auth.lamp = false; o.oppg = myTasks().some(t => t.id === 'veh-lamp:' + x.id); x.auth.lamp = true;
      CTX.bsl.ats = false; render(); await vent(300); msg.length = 0; await ny('Traktor BSL', f => { f('vaLamp').checked = true; o.ingenAts = !f('vaNoRadio'); });
      o.utenRadio = vehAll().some(v => v.name === 'Traktor BSL' && vehAuthOk(v));
    } finally { window.toast = t0; CTX.bsl.ats = ats0; }
    vehAll().filter(v => /BSL$/.test(v.name)).forEach(v => { v.active = false; }); await save('test'); UI.sikTab = 'kontroller'; return o; }) : {};
  ok(fKj.fort && fKj.lykt && fKj.radio && fKj.avtalt && fKj.oppg && fKj.ingenAts && fKj.utenRadio, 'BSL-plass (1.91.0): kontroll av forankring, og kjøretøytillatelse med lykt og radio eller annen avtale med lufttrafikktjenesten ' + JSON.stringify(fKj));
  // Fugl og vilt på BSL-plass (1.90.0, BSL E 4-1 § 10)
  const fVilt = ff2 ? await ff2.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, ats0 = CTX.bsl.ats;
    try {
      CTX.bsl.ats = true; UI.sikTab = 'vilt'; LPP_go('sikring'); await vent(400); const view = () => document.getElementById('view').textContent;
      o.tekst = /BSL E 4-1 § 10 \(1\)/.test(view()) && /samarbeid med lufttrafikktjenesten/.test(view()) && !!document.getElementById('wildSentPanel') && !/ADR\.|AMC/.test(view());
      document.querySelector('[data-wildlog]').click(); await vent(300); const s = (id, val) => { document.getElementById('f-' + id).value = val; };
      s('wlSp', 'Testkråke'); s('wlN', '3'); s('wlLoc', 'Nordenden'); document.getElementById('f-wlAts').checked = true; document.querySelector('#wildLogForm button.btn-primary').click(); await vent(600);
      const x = wildLog().find(y => y.species === 'Testkråke'); o.ats = !!x && x.atsInf === true && /Lufttrafikktjenesten underrettet/.test(view());
      const csv = wildCsv(); o.csv = /Lufttrafikktjenesten underrettet/.test(csv.split('\r\n')[0]) && /Observasjon;[^\n]*Testkråke;3;Nordenden;[^\n]*;Ja;/.test(csv);
      document.querySelector('[data-wildsent]').click(); await vent(300); s('wsFrom', today()); s('wsTo', addDays(today(), -1)); document.querySelector('#wildSentForm button.btn-primary').click(); await vent(300);
      o.periode = wildSent().length === 0; s('wsTo', today()); s('wsRcpt', 'Testmottaker'); document.querySelector('#wildSentForm button.btn-primary').click(); await vent(600);
      const y = wildSent()[0]; o.sendt = !!y && y.rcpt === 'Testmottaker' && y.nObs >= 1 && /Testmottaker/.test(document.getElementById('wildSentPanel').textContent);
      CTX.bsl.ats = false; render(); await vent(300); document.querySelector('[data-wildlog]').click(); await vent(300); o.utenAts = !document.getElementById('f-wlAts') && !/Lufttrafikktjenesten underrettet/.test(wildCsv().split('\r\n')[0]); closeModal();
    } finally { CTX.bsl.ats = ats0; }
    UI.sikTab = 'kontroller'; return o; }) : {}; /* Viltloggen og oversendelsene kan ikke slettes, så testdataene blir liggende. */
  ok(fVilt.tekst && fVilt.ats && fVilt.csv && fVilt.periode && fVilt.sendt && fVilt.utenAts, 'BSL-plass (1.90.0): fugl og vilt med underretning av lufttrafikktjenesten, eksport av viltdata og oversendelse for stor flyplass ' + JSON.stringify(fVilt));
  // Sjekkpunkter i kontroller (1.84.0): BSL E 4-2 § 6–§ 13 for inspeksjonen av ferdselsområdet
  const fPt = ff2 ? await ff2.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      const c = S.checks.find(x => x.id === 'k-b-ins'); o.punkter = ckPoints(c).length === 10 && ckPoints(S.checks.find(x => x.id === 'k-b-insv')).length === 9 && ckPoints(S.checks.find(x => x.id === 'k-b-lys')).length === 5 && ckPoints(S.checks.find(x => x.id === 'k-b-lyst')).length === 4;
      checkForm(c); await vent(300); document.getElementById('f-localPts').value = 'Bremseklosser på plattform A'; document.querySelector('#ckForm button.btn-primary').click(); await vent(600);
      const c2 = S.checks.find(x => x.id === 'k-b-ins'); o.egne = (c2.localPts || []).length === 1 && ckPoints(c2).length === 11;
      const n0 = S.reports.length, r0 = c2.records.length; recordForm(c2); await vent(300);
      document.querySelector('#rcForm button.btn-primary').click(); await vent(300); o.kreverAlle = c2.records.length === r0;
      document.querySelectorAll('#rcPts select').forEach(x => { x.value = 'ok'; }); const f = document.querySelector('#rcPts select[name="pt:fod"]'); f.value = 'avvik'; f.dispatchEvent(new Event('change'));
      o.settAvvik = document.getElementById('f-result').value === 'Avvik';
      document.querySelector('#rcForm button.btn-primary').click(); await vent(800);
      const rec = c2.records[c2.records.length - 1]; o.lagret = !!rec && rec.result === 'Avvik' && rec.pts.fod === 'avvik' && /Avvik på: Ferdselsområdet er fritt for løse gjenstander/.test(rec.note);
      o.sak = S.reports.length === n0 + 1 && /løse gjenstander/.test(S.reports[S.reports.length - 1].desc);
      closeModal();
    } finally { window.toast = t0; }
    return o; }) : {};
  ok(fPt.punkter && fPt.egne && fPt.kreverAlle && fPt.settAvvik && fPt.lagret && fPt.sak, 'Kontroller (1.84.0, 1.87.0, 1.88.0): sjekkpunkter fra BSL E 4-2 og E 4-3 for inspeksjon, vedlikehold og lysanlegg, og egne punkter, avvik på et punkt gir avvik og sak ' + JSON.stringify(fPt));
  // Stengt bane og ubrukbare områder på BSL-plass (1.86.0, BSL E 4-2 § 17–§ 19)
  const fSt = ff2 ? await ff2.evaluate(async () => { const vent = ms => new Promise(r => setTimeout(r, ms)), o = {}, før = S.opStatus, t0 = window.toast, msg = [];
    window.toast = m => msg.push(m);
    try {
      statusForm({state:'limited'}); await vent(300); const f = document.getElementById('opForm'), c = k => { f.querySelector(`[name="cb:${k}"]`).checked = true; };
      o.vist = !!document.getElementById('opB071') && /BSL E 4-2 § 17/.test(document.getElementById('opB071').textContent) && !/ADR\./.test(f.textContent);
      f.querySelector('#f-opReason').value = 'FATO 1 stengt'; f.querySelector('#f-opPart').checked = true; f.querySelector('#f-opPart').dispatchEvent(new Event('change'));
      f.querySelector('button.btn-primary').click(); await vent(300); o.stopp = msg.some(m => /Kryss er lagt ut/.test(m));
      c('bx'); c('bl'); c('bperm'); msg.length = 0; f.querySelector('button.btn-primary').click(); await vent(300); o.perm = msg.some(m => /fjernet eller skjult/.test(m));
      c('brem'); f.querySelector('button.btn-primary').click(); await vent(600);
      o.lagret = !!(S.opStatus && S.opStatus.checks && S.opStatus.checks.bx && S.opStatus.checks.brem && !S.opStatus.checks.bu);
    } finally { window.toast = t0; }
    S.opStatus = før; if (før === undefined) delete S.opStatus; await save('test'); render(); return o; }) : {};
  ok(fSt.vist && fSt.stopp && fSt.perm && fSt.lagret, 'BSL-plass (1.86.0): stengt bane krever kryss og lys av, og permanent stenging krever at merkingen er fjernet (BSL E 4-2 § 17–§ 19) ' + JSON.stringify(fSt));
  ok(fLys.fane && fLys.ops && fLys.krav && fLys.avvik && fLys.tekst, 'BSL-plass (1.81.0): lysstatus med kravene i BSL E 4-3 vedlegg 1, uten EASA-henvisninger ' + JSON.stringify(fLys));
  // Min kalender: en bruker med to plasser
  pw.kal = await mk('kal@test.no', 'Kari Kalender', 'mgmt', [fox.id, echo.id], ['smgr']);
  const kp = await page('Kari Kalender'); await first(kp, 'kal@test.no', pw.kal); await kp.waitForTimeout(1500);
  ok(!!(await kp.$('a[href="#kalender"]')), 'Min kalender står i menyen for den som har flere plasser');
  await kp.evaluate(() => { location.hash = 'kalender'; }); await kp.waitForTimeout(1500);
  const kT = await kp.textContent('#main');
  ok(kT.includes('Min kalender') && !kT.includes('kunne ikke hentes'), 'Min kalender vises og henter fra serveren');
  await kp.evaluate(k => { MinKal.mnd = mndFor(k, 6).slice(0, 7); renderMain(); }, konsTil); await kp.waitForTimeout(1500);
  ok((await kp.textContent('#main')).includes('Søk om fornyet konsesjon'), 'Min kalender viser fristen for konsesjonen til Safety Manager');
  ok(!(await a.$('a[href="#kalender"]')), 'Driftsadministrator har ingen Min kalender');
  for (const p of [es, ds, fs, kp]) { ok(p.errs.length === 0, `${p.label}: ingen feil i konsollen ${JSON.stringify(p.errs)}`); }

  // 6b D9: komprimering, og tid til «Meld fra» på mobil med begrenset nett (4 Mbit/s, 100 ms)
  const gz = await hent(URL0, { 'Accept-Encoding': 'gzip' });
  ok(/gzip/.test(gz.h['content-encoding'] || ''), 'Siden sendes komprimert (' + (gz.h['content-encoding'] || 'ingen') + ')');
  const etag = gz.h.etag;
  ok(!!etag && (await hent(URL0, { 'If-None-Match': etag })).status === 304, 'Siden mellomlagres med ETag (304 når den ikke er endret)');
  await es.setViewportSize({ width: 390, height: 844 });
  const cdp = await es.context().newCDPSession(es);
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 100, downloadThroughput: 4e6 / 8, uploadThroughput: 1e6 / 8 });
  const tM = Date.now(); await es.goto(URL0);
  let meldMs = null;
  for (let t = 0; t < 300 && meldMs === null; t++) { for (const f of es.frames()) { if (f === es.mainFrame()) continue; try { if (await f.$('button[data-new="report"]')) { meldMs = Date.now() - tM; break; } } catch { /* lastes */ } } if (meldMs === null) await es.waitForTimeout(100); }
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  if (meldMs === null) console.log('  SIDE:', es.url(), es.frames().length, (await es.textContent('#main').catch(() => '')).slice(0, 300));
  console.log(`  Tid til «Meld fra» på mobil (4 Mbit/s, 100 ms, uten mellomlager): ${meldMs === null ? 'kom ikke' : (meldMs / 1000).toFixed(1) + ' s'}`);
  ok(meldMs !== null && meldMs < 15000, '«Meld fra» er klar på mobil innen 15 sekunder med begrenset nett');
  await es.setViewportSize({ width: 1360, height: 900 });

  // LuBaS APP (1.11.0): samme innlogging som portalen, startside, Meld fra, og meldinger som venter på nett
  const ap = await es.context().newPage(); ap.errs = []; ap.on('pageerror', e => ap.errs.push(e.message));
  await ap.setViewportSize({ width: 390, height: 844 });
  const csp = (await hent(URL0 + 'app/')).h['content-security-policy'] || '';
  ok(/script-src 'sha256-/.test(csp) && /connect-src 'self'/.test(csp), 'Appen har egen sikkerhetsregel med skript-hash');
  await ap.goto(URL0 + 'app/'); await ap.waitForSelector('.foot .big', { timeout: 15000 });
  const st = await ap.textContent('#main');
  ok(st.includes('Venter på deg') && st.includes('Tilpass startsiden'), 'Appen: startsiden har «Venter på deg» og «Tilpass startsiden»');
  // 1.99.0: «Venter på deg» i appen er samme liste som arbeidslisten i portalen (samme nøkler, områder og grupper) for samme bruker og plass.
  const efW = await smsFrame(es);
  if (efW) await efW.evaluate(async () => { (S.tasks = S.tasks || []).push({ id: 'T-APP1', text: 'Sjekk vindpølsen', owner: 'u:' + U.id, due: addDays(today(), 3), done: false }, { id: 'T-APP2', text: 'Rydd lageret', owner: 'u:' + U.id, due: addDays(today(), -2), done: false });
    const r = S.reports.find(x => x.status !== 'Lukket'); if (r) (r.capa = r.capa || []).push({ id: 'c-app1', action: 'Bytt lyspære', owner: 'u:' + U.id, status: 'Åpen', due: addDays(today(), 20) });
    save('test'); await new Promise(ok => setTimeout(ok, 1500)); });
  const pW = efW ? await efW.evaluate(() => { let tk = myTasks(); if (lpsOnly()) tk = tk.filter(a => LPS_KINDS.test(a.kind)); const ns = notesUnread().filter(x => !/^(step|task):/.test(x.key));
    return { aid: CTX.airportId, items: workItems(waitingForMe(), tk, ns, tk.map(() => '')).map(i => [i.key, i.cat, i.grp]) }; }) : null;
  const aW = await ap.evaluate(aid => { if (aid && S.airports[aid] && S.aid !== aid) { S.aid = aid; } return { aid: S.aid }; }, pW && pW.aid);
  if (pW && aW.aid === pW.aid) {
    await ap.evaluate(() => lastPlass()); await ap.waitForFunction(() => !!S.sms && Array.isArray(S.docs), null, { timeout: 15000 }).catch(() => {});
    const appW = await ap.evaluate(() => arbeid(S.sms, S.docs).items.map(i => [i.key, i.cat, i.grp]));
    const BARE_PORTAL = /^(mod:|goal-miss|drill-due|fm:|dref:|sup|auth|fod|snow|lvp|rffs|wild|veh|ovl|rcr|notam|light|hs-|sg-|proc|cs-|drv|act-|prog-)/;
    const pk = pW.items.filter(i => !BARE_PORTAL.test(i[0])).map(i => i.join('|')).sort(), ak = appW.map(i => i.join('|')).sort();
    ok(ak.length >= 2 && ['task:T-APP1', 'task:T-APP2'].every(k => ak.some(x => x.startsWith(k + '|'))) && JSON.stringify(pk) === JSON.stringify(ak), `Appen (1.99.0): «Venter på deg» har samme oppgaver, områder og grupper som arbeidslisten i portalen (${ak.length} av ${pW.items.length}; ${[...new Set(pW.items.map(i => String(i[0]).split(/[:-]/)[0]))].join(',')})` + (JSON.stringify(pk) === JSON.stringify(ak) ? '' : ' portal ' + JSON.stringify(pk.filter(x => !ak.includes(x)).slice(0, 5)) + ' app ' + JSON.stringify(ak.filter(x => !pk.includes(x)).slice(0, 5))));
  } else ok(false, 'Appen (1.99.0): portalen og appen er på samme plass ' + JSON.stringify([pW && pW.aid, aW.aid]));
  // 1.106.0: appen henter nye data når den kommer fram på skjermen igjen. En oppgave lagt inn i portalen vises uten at appen lastes på nytt.
  if (efW) {
    await ap.evaluate(() => { S.view = 'start'; render(); });
    await efW.evaluate(async () => { S.tasks.push({ id: 'T-APP3', text: 'Tøm sandkassene', owner: 'u:' + U.id, due: addDays(today(), 4), done: false }); save('test'); await new Promise(ok => setTimeout(ok, 1500)); });
    await ap.evaluate(() => oppdater());
    await efW.evaluate(async () => { S.tasks.push({ id: 'T-APP4', text: 'Kost rullebanelysene', owner: 'u:' + U.id, due: addDays(today(), 5), done: false }); save('test'); await new Promise(ok => setTimeout(ok, 1500)); });
    await ap.click('.top .oppd');
    ok(await ap.waitForFunction(() => document.querySelector('#main').textContent.includes('Kost rullebanelysene'), null, { timeout: 10000 }).then(() => true).catch(() => false), 'Appen (1.106.0): knappen «Oppdater» henter en ny oppgave fra portalen');
    ok(await ap.waitForFunction(() => document.querySelector('#main').textContent.includes('Tøm sandkassene'), null, { timeout: 10000 }).then(() => true).catch(() => false), 'Appen (1.106.0): en oppgave lagt inn i portalen vises når appen kommer fram igjen, uten ny innlasting');
  }
  ok(await ap.evaluate(() => ['start', 'inspeksjon', 'kalender', 'dok', 'mer'].every(v => !!document.querySelector(`.tab[data-go="${v}"]`))), 'Appen (1.99.0): fanene Inspeksjon og Dokumenter vises også på flyplass');
  ok(await ap.evaluate(() => !!document.querySelector('.top .chip') && !!document.querySelector('nav.tabs')), 'Appen: status for plassen og menyen nederst vises');
  await ap.click('.foot .big'); await ap.waitForSelector('#mfDesc');
  await ap.fill('#mfDesc', 'Is etter underkjølt regn'); await ap.fill('#mfLoc', 'Apron, gate 2'); await ap.waitForTimeout(600);
  // 1.99.1 (Liam 14.12.2026): appen krever det samme som portalen: tittel, fagområde, dato, beskrivelse og alvorlighet
  await ap.click('#mfSend'); await ap.waitForTimeout(500);
  const stoppet = await ap.evaluate(() => ({ her: !!document.getElementById('mf'), melding: (document.getElementById('toast') || {}).textContent || '', dato: document.querySelector('#mf [name="date"]').value === today(), tid: !!document.querySelector('#mf [name="time"]').value }));
  ok(stoppet.her && /tittel/.test(stoppet.melding) && /fagområde/.test(stoppet.melding) && /alvorlighet/.test(stoppet.melding) && stoppet.dato && stoppet.tid, 'Appen (1.99.1): uten tittel, fagområde og alvorlighet sendes ikke meldingen, og dato og klokkeslett er fylt ut ' + JSON.stringify(stoppet));
  await ap.fill('#mfTitle', 'Glatt på apron ved gate 2'); await ap.selectOption('#mfArea', 'apron'); await ap.selectOption('#mfSev', 'C'); await ap.waitForTimeout(600);
  const tilAvd = await ap.textContent('#mfTo');
  ok(await ap.evaluate(() => !!Utkast.get()), 'Appen: utkastet lagres mens brukeren skriver');
  await ap.click('#mfSend'); await ap.waitForSelector('.ok-big', { timeout: 15000 });
  const sendtTxt = await ap.textContent('.ok-big'), rapId = (sendtTxt.match(/RAP-\d{4}-\d{3}/) || [''])[0];
  ok(!!rapId && sendtTxt.includes('Meldingen er sendt'), 'Appen: meldingen er sendt (' + rapId + ')');
  const lagret = await ap.evaluate(async id => { const g = await Api.call('modGet', { mod: 'sms', aid: S.aid }); const r = (g.data.reports || []).find(x => x.id === id), d = (g.data.depts || []).find(x => (x.areas || []).includes('apron')); return r && [r.title, r.reporterId === S.user.id, r.status, r.location, r.area, r.severity, r.dept === (d ? d.id : ''), r.desc]; }, rapId);
  ok(lagret && lagret[0] === 'Glatt på apron ved gate 2' && lagret[1] && lagret[2] === 'Tiltak' && lagret[3] === 'Apron, gate 2', 'Appen: saken ligger i SMS med rapportør og status ' + JSON.stringify(lagret));
  ok(lagret && lagret[4] === 'apron' && lagret[5] === 'C' && lagret[6] && lagret[7] === 'Is etter underkjølt regn' && /Saken går til/.test(tilAvd), 'Appen (1.99.1): fagområde og alvorlighet lagres, og saken går til avdelingen som har fagområdet, som i portalen (' + tilAvd + ')');
  ok(await ap.evaluate(() => !Utkast.get()), 'Appen: utkastet er borte når meldingen er sendt');
  // Uten nett: lagres på telefonen og sendes når nettet er tilbake
  await ap.click('[data-go="start"]'); await ap.click('.foot .big'); await ap.waitForSelector('#mfDesc'); await ap.fill('#mfTitle', 'Lys ute på TWY B'); await ap.fill('#mfDesc', 'Kantlys ute'); await ap.selectOption('#mfArea', 'light'); await ap.selectOption('#mfSev', 'D');
  await ap.context().setOffline(true); await ap.click('#mfSend'); await ap.waitForSelector('.ok-big', { timeout: 15000 });
  ok((await ap.textContent('.ok-big')).includes('Lagret på telefonen'), 'Appen: uten nett lagres meldingen på telefonen');
  await ap.context().setOffline(false); await ap.evaluate(() => window.dispatchEvent(new Event('online')));
  await ap.waitForFunction(() => S.ko === 0, null, { timeout: 15000 }).catch(() => {});
  const ute = await ap.evaluate(async () => { const g = await Api.call('modGet', { mod: 'sms', aid: S.aid }); return (g.data.reports || []).filter(r => r.title === 'Lys ute på TWY B').length; });
  ok(ute === 1, 'Appen: meldingen som ventet, er sendt én gang når nettet er tilbake');
  await ap.click('[data-go="start"]'); await ap.click('[data-act="tilpass"]'); await ap.waitForSelector('#stLagre');
  await ap.click('#stL li:nth-child(2) [data-mv="-1"]'); await ap.click('#stLagre'); await ap.waitForTimeout(800);
  ok(await ap.evaluate(() => Array.isArray(S.user.start) && S.user.start[0].id === 'kalender'), 'Appen: startsiden tilpasses og lagres');
  await ap.click('[data-go="mer"]'); await ap.click('button[data-go="hjelp"]'); await ap.waitForSelector('#hjSok', { timeout: 15000 });
  ok(await ap.evaluate(() => !!document.querySelector('#hjBody [data-kap="app-start"]')), 'Appen: veiledningen for appen åpnes under Mer');
  await ap.fill('#hjSok', 'meld fra'); await ap.waitForTimeout(300);
  ok(await ap.locator('#hjTreff [data-act="veilGaTil"]').count() > 0 && await ap.isHidden('#hjBody'), 'Appen: søket i veiledningen gir treff');
  await ap.locator('#hjTreff [data-act="veilGaTil"]').first().click(); await ap.waitForTimeout(300);
  ok(await ap.isVisible('#hjBody') && await ap.isHidden('#hjTreff'), 'Appen: treffet åpner kapitlet');
  await ap.screenshot({ path: OUT + 'n-app-start.png' });
  // Heli-utgaven (1.12.0): plassen vises som helikopterplass i appen
  await ap.evaluate(() => { S.airports[S.aid].plasstype = 'heli'; S.view = 'start'; render(); });
  ok(await ap.evaluate(() => !!document.querySelector('.heli-tag') && !!document.querySelector('#heliStatus') && !!document.querySelector('[data-go="inspeksjon"].tab')), 'Heli: statuskort, Heli-merke og fanen Inspeksjon vises');
  await ap.click('[data-act="vaktStart"]'); await ap.waitForSelector('[data-act="vaktSlutt"]', { timeout: 15000 });
  const hv = await ap.evaluate(async () => { const g = await Api.call('modGet', { mod: 'sms', aid: S.aid }); return [g.data.heliVakt && g.data.heliVakt.uid === S.user.id, (g.data.journal || [])[0] && g.data.journal[0].kind]; });
  ok(hv[0] && hv[1] === 'vakt', 'Heli: vakten er startet og står i journalen ' + JSON.stringify(hv));
  await ap.click('#heliStatus ~ .tiles [data-act="status"]'); await ap.waitForSelector('#opF');
  await ap.check('#opF input[value="limited"]'); await ap.fill('#opRe', 'Sektor nord stengt for kran'); await ap.click('#opF [type=submit]'); await ap.waitForSelector('#opF', { state: 'detached' });
  const hs = await ap.evaluate(async () => { const g = await Api.call('modGet', { mod: 'sms', aid: S.aid }); return [g.data.opStatus.state, g.data.opStatus.reason]; });
  ok(hs[0] === 'limited' && hs[1] === 'Sektor nord stengt for kran', 'Heli: status er satt fra appen ' + JSON.stringify(hs));
  await ap.click('.tiles [data-go="sektorer"]'); await ap.click('[data-sek=""]'); await ap.waitForSelector('#skF');
  await ap.fill('#skN', 'Nord'); await ap.fill('#skFr', '330'); await ap.fill('#skTi', '30'); await ap.uncheck('#skO'); await ap.fill('#skR', 'Kran'); await ap.click('#skF [type=submit]'); await ap.waitForSelector('#skF', { state: 'detached' });
  const hk = await ap.evaluate(async () => { const g = await Api.call('modGet', { mod: 'sms', aid: S.aid }); const x = (g.data.heliSektorer || [])[0]; return x && [x.name, x.from, x.to, x.open, x.reason]; });
  ok(hk && hk.join('|') === 'Nord|330|30|false|Kran', 'Heli: sektoren er lagret ' + JSON.stringify(hk));
  ok(await ap.evaluate(() => document.querySelectorAll('svg.kompass path').length === 1), 'Heli: kompasset viser sektoren');
  await ap.evaluate(async () => { if (!kontroller().length) await lagreSms(d => { const c = (d.checks || []).find(x => !x.debrief) || (d.checks || [])[0]; if (!c) return false; c.active = true; }); });
  await ap.click('.tab[data-go="inspeksjon"]');
  const regKn = await ap.$('[data-reg]');
  if (regKn) { const ckId = await regKn.getAttribute('data-reg'); await regKn.click(); await ap.waitForSelector('#rgF'); if (await ap.$('#rgDb')) await ap.fill('#rgDb', 'Debrief fra appen'); await ap.fill('#rgN', 'Alt i orden'); await ap.click('#rgF [type=submit]'); await ap.waitForSelector('#rgF', { state: 'detached' });
    const hr = await ap.evaluate(async id => { const g = await Api.call('modGet', { mod: 'sms', aid: S.aid }); const c = (g.data.checks || []).find(x => x.id === id); const r = c && (c.records || []).slice(-1)[0]; return r && [r.note, r.result, r.by]; }, ckId);
    ok(hr && hr[0] === 'Alt i orden' && hr[1] === 'Utført', 'Heli: inspeksjonen er registrert ' + JSON.stringify(hr)); }
  else ok(false, 'Heli: plassen har kontroller å registrere');
  await ap.goto(URL0 + 'app/'); await ap.waitForSelector('.foot .big'); await ap.waitForFunction(() => !!S.sms, null, { timeout: 15000 }); await ap.evaluate(() => { S.airports[S.aid].plasstype = 'heli'; S.view = 'forflyging'; render(); });
  const hff = await ap.textContent('#main');
  ok(hff.includes('LuBaS gir aldri klarering. Fartøysjefen avgjør.') && hff.includes('Nord') && hff.includes('I drift med restriksjoner'), 'Heli: «Før flyging» viser status, sektorer og at LuBaS ikke gir klarering');
  await ap.evaluate(() => { S.view = 'mer'; render(); }); await ap.click('[data-act="natt"]');
  ok(await ap.evaluate(() => document.documentElement.classList.contains('natt') && localStorage.getItem('lubas-natt') === '1'), 'Heli: nattmodus slås på og huskes');
  await ap.evaluate(() => { S.view = 'start'; render(); }); await ap.screenshot({ path: OUT + 'n-app-heli-natt.png' });
  await ap.click('[data-go="mer"].me'); await ap.click('[data-act="natt"]');
  await ap.evaluate(() => { S.view = 'start'; render(); }); await ap.click('[data-act="vaktSlutt"]'); await ap.waitForSelector('[data-act="vaktStart"]', { timeout: 15000 });
  await ap.screenshot({ path: OUT + 'n-app-heli.png' });
  // Min profil (1.15.0) i appen og i portalen
  await ap.evaluate(() => { S.view = 'mer'; render(); }); await ap.click('[data-act="profil"]'); await ap.waitForSelector('#pfF');
  await ap.fill('#pfT', '+47 911 22 333'); await ap.click('#pfF [type=submit]'); await ap.waitForSelector('#pfF', { state: 'detached' });
  ok(await ap.evaluate(() => S.user.phone === '+47 911 22 333' && document.querySelector('#main').textContent.includes('+47 911 22 333')), 'Min profil: telefon lagres fra appen');
  // 1.107.0: Logg ut spør før utkast og meldinger som ikke er sendt, slettes fra telefonen. Gamle utkast ryddes bort.
  await ap.evaluate(() => { localStorage.setItem('lubas-app-utkast-' + S.aid + '-' + S.user.id, JSON.stringify({ desc: 'Utkast fra testen', at: Date.now() })); localStorage.setItem('lubas-app-utkast-gammel-x', JSON.stringify({ desc: 'Gammelt', at: Date.now() - 20 * 864e5 })); Utkast.rydd(); });
  ok(await ap.evaluate(() => localStorage.getItem('lubas-app-utkast-gammel-x') === null && !!Utkast.get()), 'Appen (1.107.0): utkast eldre enn 14 dager ryddes bort, nye står');
  await ap.evaluate(() => { S.view = 'mer'; render(); }); await ap.click('#main [data-act="logout"]'); await ap.waitForSelector('#luSlett', { timeout: 10000 });
  const luTxt = await ap.textContent('.sheet');
  ok(luTxt.includes('utkast som ikke er sendt') && luTxt.includes('slettes det fra telefonen'), 'Appen (1.107.0): Logg ut spør før et utkast slettes fra telefonen');
  await ap.click('.sheet [data-lukk]');
  ok(await ap.evaluate(() => !!S.user && !!Utkast.get() && !document.querySelector('.sheet')), 'Appen (1.107.0): Avbryt beholder innloggingen og utkastet');
  ok(await ap.evaluate(() => { const u = S.user.id; localStorage.setItem('lubas-app-utkast-annen-plass-' + u, JSON.stringify({ desc: 'x', at: Date.now() })); localStorage.setItem('lubas-app-utkast-' + S.aid + '-annen-bruker', JSON.stringify({ desc: 'y', at: Date.now() }));
    Utkast.slettAlle(u); const igjen = Utkast.nokler(''); localStorage.removeItem('lubas-app-utkast-' + S.aid + '-annen-bruker'); return igjen.length === 1 && igjen[0].endsWith('-annen-bruker'); }), 'Appen (1.107.0): utlogging sletter bare brukerens egne utkast, på alle plasser');
  ok(ap.errs.length === 0, 'Appen: ingen feil i konsollen ' + JSON.stringify(ap.errs));
  await ap.close();

  await es.evaluate(() => Actions.profileOpen()); await es.waitForSelector('#pfName');
  await es.fill('#pfName', 'Erik Echo Endret'); await es.click('[data-act="profileSave"]'); await es.waitForFunction(() => AUTHUSER.name === 'Erik Echo Endret', null, { timeout: 10000 }).catch(() => {});
  const pfv = await es.evaluate(() => [AUTHUSER.name, AUTHUSER.phone, (document.querySelector('[role=alert]') || {}).textContent, (document.querySelector('#toast,.toast') || {}).textContent]);
  ok(pfv[0] === 'Erik Echo Endret' && pfv[3] === 'Profilen er lagret.', 'Min profil: navnet endres i portalen ' + JSON.stringify(pfv));
  ok(await es.evaluate(() => !!document.querySelector('#pfEmail') && !!document.querySelector('[data-act="emailStart"]')), 'Min profil: e-post kan endres med kode');
  await es.evaluate(() => { S.ui.modal = null; renderModal(); });
  const dm = await page('Uinnlogget');
  await dm.goto(URL0 + 'app/'); await dm.waitForSelector('#lg');
  ok(!(await dm.$('#main')) && (await dm.textContent('#app')).includes('Logg inn i LuBaS'), 'Appen uten innlogging viser bare innloggingen');
  await dm.goto(URL0); await dm.waitForSelector('#gUser');
  ok(!(await dm.$('[data-act="demoStart"]')) && !(await dm.$('#gDemo')), 'Ingen demoknapp på innloggingssiden');
  const rå = (await hent(URL0)).tekst;
  ok(!rå.includes('id="lpp-innhold"') && !rå.includes('id="lpp-sms-src"') && !rå.includes('<template id="help-') && !rå.includes('Fjellheim') && !rå.includes('ADR.OPS.B.030') && !rå.includes('Trekkperiode, vegetasjon'), 'Siden uten innlogging har ikke innhold, SMS eller veiledninger');
  ok(await dm.evaluate(() => INNHOLD === null && !document.getElementById('lpp-sms-src') && typeof Demo === 'undefined'), 'Nettleseren har ikke innholdet før innlogging');
  const kl = await dm.evaluate(async () => { try { await Api.call('klient'); return 'fikk data'; } catch (e) { return String(e.code || e.message); } });
  ok(kl !== 'fikk data', 'Serveren gir ikke ut innholdet uten innlogging (' + kl + ')');
  ok(await a.evaluate(() => !!INNHOLD && INNHOLD.kravregister.length > 0 && SmsHost.src().length > 100000), 'Innholdet er hentet etter innlogging');
  dm.errs = dm.errs.filter(x => !/401|Du er ikke logget inn/.test(x));

  for (const p of [a, sm, us, rd, dm]) { ok(p.reqs.length === 0, `${p.label}: ingen forespørsler til andre maskiner ${JSON.stringify(p.reqs)}`); ok(p.errs.length === 0, `${p.label}: ingen feil i konsollen ${JSON.stringify(p.errs)}`); }
  await b.close(); console.log(fails ? `\n${fails} FEIL` : '\nAlle nettlesertester bestått'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('KRASJ', e.stack); process.exit(1); });
