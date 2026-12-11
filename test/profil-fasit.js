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
process.exit(feil ? 1 : 0);
