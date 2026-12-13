// Fasittest for regelverksprofilen: militær, EASA og begge skal gi nøyaktig samme innhold som i 1.4.0.
// Bruk: node test/profil-fasit.js           sammenligner med test/fasit/profil-1.4.0.json
//       node test/profil-fasit.js --lag     lager fasiten (etter en bevisst endring av innholdet)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const R = path.join(__dirname, '..');
const web = fs.readFileSync(path.join(R, 'kilde/web.js'), 'utf8');
const a = web.indexOf('const REGS = ') >= 0 ? web.indexOf('const REGS = ') : web.indexOf('const profileOf'), b = web.indexOf('function masterFor');
if (a < 0 || b < 0) { console.log('FEIL Fant ikke profilkoden i web.js'); process.exit(1); }
const INNHOLD = JSON.parse(fs.readFileSync(path.join(R, 'kilde/innhold.json'), 'utf8'));
const ctx = { INNHOLD, clone: x => JSON.parse(JSON.stringify(x)), out: null };
vm.createContext(ctx);
vm.runInContext(web.slice(a, b) + '\nout = { profileOf, contentFor };', ctx);
const { profileOf, contentFor } = ctx.out;
/* Plasser slik de ligger i databasen: nye felt, gamle felt (type) og blandinger. */
const PLASSER = {
  mil: { mil: true, easa: false },
  easa: { mil: false, easa: true, easaAuto: true },
  begge: { mil: true, easa: true, easaAuto: true },
  easaKode3: { mil: false, easa: true, codeNumber: 3 },
  beggeKode1: { mil: true, easa: true, codeNumber: 1 },
  easaSenere: { mil: true, easa: true, easaAuto: false },
  easaMindre: { mil: false, easa: true, lessComplex: true },
  typeMil: { type: 'Militær' }, typeSivil: { type: 'Sivil' }, typeKomb: { type: 'Kombinert' }, tom: {}
};
const res = {};
for (const [k, p] of Object.entries(PLASSER)) {
  const pr = profileOf(p);
  res[k] = { profil: { mil: pr.mil, easa: pr.easa, codeNumber: pr.codeNumber, lessComplex: pr.lessComplex, easaAuto: pr.easaAuto }, innhold: contentFor(p) };
}
const F = path.join(__dirname, 'fasit/profil-1.4.0.json');
if (process.argv.includes('--lag')) { fs.mkdirSync(path.dirname(F), { recursive: true }); fs.writeFileSync(F, JSON.stringify(res, null, 1)); console.log('Fasit lagret: ' + F); process.exit(0); }
const fasit = JSON.parse(fs.readFileSync(F, 'utf8'));
let feil = 0;
for (const k of Object.keys(fasit)) {
  const n = JSON.stringify(JSON.parse(JSON.stringify(res[k]))), f = JSON.stringify(fasit[k]);
  if (n === f) console.log(`OK   Profil «${k}» gir samme innhold som i 1.4.0`);
  else { feil++; let i = 0; while (i < n.length && n[i] === f[i]) i++; console.log(`FEIL Profil «${k}» avviker fra 1.4.0 ved tegn ${i}: …${f.slice(Math.max(0, i - 80), i + 80)}… ble …${n.slice(Math.max(0, i - 80), i + 80)}…`); }
}
/* 1.89.0: BSL E 4-2 § 6 (4). Inspeksjon to ganger i døgnet med lufttrafikktjeneste og luftrutetrafikk. BSL er ikke i fasiten. */
const ins = (p, id = 'k-b-ins') => (contentFor(Object.assign({ mil: false, easa: false, regelverk: ['bsl'] }, p)).checks || []).find(c => c.id === id) || {};
const i0 = ins({}), i1 = ins({ ats: true }), i2 = ins({ ats: true, rute: true }); const l0 = ins({ lysanlegg: true }, 'k-b-lys'), l2 = ins({ lysanlegg: true, ats: true, rute: true }, 'k-b-lys');
if (i0.intervalDays === 1 && i1.intervalDays === 1 && i2.intervalDays === 0.5 && /to ganger i døgnet/.test(i2.freq) && !('atsRuteDays' in i2) && !('atsRuteDays' in i0) && l0.intervalDays == null && l2.intervalDays === 1 && /én gang i døgnet/.test(l2.freq)) console.log('OK   BSL-plass med lufttrafikktjeneste og luftrutetrafikk inspiserer ferdselsområdet to ganger og lysanleggene én gang i døgnet (BSL E 4-2 § 6 (4), BSL E 4-3 § 6 (3))');
else { feil++; console.log('FEIL BSL E 4-2 § 6 (4): ' + JSON.stringify([i0.intervalDays, i1.intervalDays, i2.intervalDays, i2.freq, l0.intervalDays, l2.intervalDays])); }
/* 1.92.0: kontroller og sjekkpunkter med vilkår fra plassprofilen (BSL E 4-4). */
const bslC = p => contentFor(Object.assign({ mil: false, easa: false, regelverk: ['bsl'] }, p)).checks || [];
const pk = (L, id) => ((L.find(c => c.id === id) || {}).points || []).map(x => x[0]).join(',');
const liten = bslC({ plasstype: 'fly', flytyper: [{ slag: 'fly', masse: 2000, seter: 4, lengde: 9, skrog: 1.2 }] });
const storF = bslC({ plasstype: 'fly', flytyper: [{ slag: 'fly', masse: 20000, seter: 50, lengde: 27, skrog: 2.8 }] });
const storH = bslC({ plasstype: 'heli', flytyper: [{ slag: 'heli', masse: 4800, seter: 12, lengde: 16 }] });
const v = [!liten.some(c => c.id === 'k-b-utrv' || c.id === 'k-b-samb' || c.id === 'k-b-flyt'), pk(liten, 'k-b-vedl') === 'vedl,stasj', pk(liten, 'k-b-utst') === 'synlig,klarg', pk(liten, 'k-b-slm') === 'skum,vann,lager,kontr',
  storF.some(c => c.id === 'k-b-flyt') && storF.some(c => c.id === 'k-b-utrv') && storF.some(c => c.id === 'k-b-samb'), pk(storF, 'k-b-vedl') === 'vedl,antall,stasj', pk(storF, 'k-b-slm') === 'skum,vann,res,lager,kontr',
  !storH.some(c => c.id === 'k-b-flyt') && storH.some(c => c.id === 'k-b-utrv'), pk(storH, 'k-b-vedl') === 'vedl,plass,stasj', pk(storH, 'k-b-utst') === 'synlig,klarg,klargP',
  [liten, storF, storH].every(L => L.every(c => !('vilkar' in c) && (c.points || []).every(x => x.length === 2)))];
if (v.every(Boolean)) console.log('OK   BSL-plass får kontrollene og sjekkpunktene i BSL E 4-4 som gjelder liten plass, stor flyplass og stor helikopterplass');
else { feil++; console.log('FEIL BSL E 4-4 vilkår: ' + JSON.stringify(v)); }
process.exit(feil ? 1 : 0);
