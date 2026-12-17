/* 1.117.0: ansvarlig i de sentrale kontrollene er koblet til en rolle fra dag 1, og tallet i menyen er rødt bare når noe er over frist.
   Kjøres mot forhåndsvisningen uten data (tre plasser: EASA, militær og BSL), med portalens egen kode.
   Bruk: python3 bygg/bygg.py && python3 bygg/forhandsvisning.py --demo --tom && NODE_PATH="$(npm root -g)" node test/ansvar-og-varsel.js */
'use strict';
const { chromium } = require('playwright'); const path = require('path');
const FIL = 'file://' + path.resolve(__dirname, '..', 'ut', 'demo-tom.html');
let feil = 0; const ok = (b, t) => { console.log((b ? '  OK   ' : '  FEIL ') + t); if (!b) feil++; };
async function sms(p, plass) {
  await p.goto(FIL); await p.waitForTimeout(800);
  await p.evaluate(() => sessionStorage.clear()); await p.reload(); await p.waitForTimeout(800);
  await p.evaluate(() => { sessionStorage.setItem('lubas-forh-app', '0'); window.LUBAS_FORH.as('u-sm'); }); await p.waitForTimeout(1500);
  await p.getByText(plass).first().click(); await p.waitForTimeout(2500);
  for (const fr of p.frames()) { try { if (await fr.evaluate(() => typeof S !== 'undefined' && !!S && typeof onbItems === 'function')) return fr; } catch (e) { /* annen ramme */ } }
  throw new Error('Fant ikke SMS for ' + plass);
}
const badge = p => p.evaluate(() => [...document.querySelectorAll('.nav-badge')].map(x => ({ rolig: x.classList.contains('is-calm'), tekst: x.getAttribute('aria-label') })));
(async () => {
  /* Som nettlesertesten: Chrome på maskinen (GitHub), ellers Chromium fra Playwright. */
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: process.env.CHROME_CHANNEL || 'chrome' }).catch(() => chromium.launch()); const p = await b.newPage({ viewport: { width: 1500, height: 900 } });
  try {
    for (const plass of ['Kystnes lufthavn', 'Fjellheim', 'Nordvik helikopterplass']) {
      const f = await sms(p, plass);
      const r = await f.evaluate(() => {
        const fritekst = (S.checks || []).filter(c => c.source === 'sentral' && c.owner && !isRef(c.owner)).map(c => c.owner);
        onbItems().forEach(i => { i.x.onb = { state: 'on', from: today(), reason: '', by: 'Test', at: today() }; i.x.active = true; });
        const roller = (S.checks || []).filter(c => c.active && String(c.owner || '').startsWith('r:')).length;
        return { fritekst: [...new Set(fritekst)], ufri: unlinked().length, roller, over: badgeOver(notesUnread()) };
      });
      ok(r.fritekst.length === 0, `${plass}: ingen sentral kontroll har ansvarlig som fritekst ` + JSON.stringify(r.fritekst));
      ok(r.ufri === 0, `${plass}: oppstarten gir ingen advarsel om ansvarsfelt i fritekst (${r.ufri})`);
      if (plass !== 'Fjellheim') ok(r.roller > 0, `${plass}: ansvarlig er koblet til en rolle på plassen (${r.roller} kontroller)`);
      ok(!r.over, `${plass}: ingenting er over frist på dag 1`);
      const nb = await badge(p);
      ok(nb.length === 0 || nb.every(x => x.rolig && !/over frist/.test(x.tekst)), `${plass}: tallet i menyen er nøytralt når ingenting er over frist ` + JSON.stringify(nb));
      if (plass === 'Fjellheim') {
        const o = await f.evaluate(() => { S.reports.push({ id: 'RAP-TEST', title: 'Test', status: 'Tiltak', date: addDays(today(), -20), jc: {},
          capa: [{ id: 'c1', action: 'Rett feilen', owner: 'u:' + U.id, due: addDays(today(), -2), status: 'Åpen' }] }); save('Test'); pushBadge(); return badgeOver(notesUnread()); });
        await p.waitForTimeout(800); const nb2 = await badge(p);
        ok(o && nb2.length === 1 && !nb2[0].rolig && /over frist/.test(nb2[0].tekst), 'Fjellheim: tallet blir rødt når et tiltak er over frist ' + JSON.stringify(nb2));
      }
    }
    const t = await (await sms(p, 'Kystnes lufthavn')).evaluate(() => {
      const st = { roles: [{ id: 'x-ops', title: 'Leder for operative tjenester (Operational Services Manager)' }], depts: [{ id: 'd1', duties: [{ id: 'x-el', title: 'Leder elektrotjeneste' }] }] };
      return [ownerRefOf('Leder for operative tjenester', st), ownerRefOf('Operational Services Manager', st), ownerRefOf('c-el', st), ownerRefOf('Ukjent rolle', st), ownerRefOf('', st)];
    });
    ok(JSON.stringify(t) === JSON.stringify(['r:x-ops', 'r:x-ops', 'r:x-el', '', '']), 'Teksten kobles til rolle ved navn, engelsk navn og elektrotjenesten. Ukjent tekst står urørt ' + JSON.stringify(t));
  } catch (e) { feil++; console.log('  FEIL ' + e.message); }
  await b.close(); console.log(feil ? `${feil} feil` : 'Alle sjekker OK'); process.exit(feil ? 1 : 0);
})();
