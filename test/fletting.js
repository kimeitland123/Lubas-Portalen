/* Sammenligner flettingen i PHP (server/app/lib/fletting.php) med flettingen i JavaScript (SmsMerge i portal.js og mergeRec i felles.js)
   på tilfeldige registre og samtidige endringer. Begge skal gi nøyaktig samme resultat, siden nettleseren og serveren må være enige.
   Laget med KI (Claude). */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const R = process.argv[2];
const felles = fs.readFileSync(path.join(R, 'kilde/felles.js'), 'utf8').split('/* v.11b')[0];
const portal = fs.readFileSync(path.join(R, 'kilde/portal.js'), 'utf8');
const sm = portal.slice(portal.indexOf('const SmsMerge = {'), portal.indexOf('/* Filer når portalen bare lagrer'));
const { SmsMerge, LppSync } = new Function(felles + '\n' + sm + '\nreturn { SmsMerge, LppSync };')();
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const pick = a => a[rnd(a.length)], C = x => JSON.parse(JSON.stringify(x));
const rec = i => ({ id: 'RAP-2026-' + String(i).padStart(3, '0'), title: 'Sak ' + i, status: pick(['Tiltak', 'Evaluering', 'Lukket']), n: rnd(5), capa: Array.from({ length: rnd(3) }, (_, j) => ({ id: 'c' + j, action: 'Tiltak ' + j, status: 'Åpen' })), jc: { cls: '', note: '', q: {} } });
const base = () => ({ reports: Array.from({ length: 3 + rnd(4) }, (_, i) => rec(i + 1)), seq: { RAP: 6 }, log: [{ ts: 't0', msg: 'start' }], tasks: [], opStatus: { state: 'open' }, tom: {}, liste: [] });
function endre(d, hvem) {
  const x = C(d);
  for (let k = 0; k < 1 + rnd(3); k++) switch (rnd(7)) {
    case 0: { const r = pick(x.reports); if (r) { r.title += ' ' + hvem; r.n = rnd(9); } break; }
    case 1: { const n = (x.seq.RAP || 0) + 1; x.seq.RAP = n; x.reports.push(rec(n)); break; }
    case 2: { if (x.reports.length > 1) x.reports.splice(rnd(x.reports.length), 1); break; }
    case 3: { const r = pick(x.reports); if (r) r.capa.push({ id: 'c' + hvem + rnd(99), action: 'Nytt ' + hvem, status: 'Åpen' }); break; }
    case 4: x.log.unshift({ ts: 't' + rnd(999), msg: hvem }); break;
    case 5: x.opStatus = { state: pick(['open', 'limited', 'closed']), by: hvem }; break;
    case 6: { const r = pick(x.reports); if (r) r.jc.q = { q1: hvem }; break; }
  }
  return x;
}
const saker = [];
for (let i = 0; i < 400; i++) {
  const b = base(), a1 = endre(b, 'A'), a2 = endre(b, 'B');
  const p1 = LppSync.diff(b, a1), p2 = LppSync.diff(b, a2); if (!p1 || !p2) continue;
  const remote = SmsMerge.apply(b, p1); saker.push([remote, p2]);
}
const js = saker.map(([r, p]) => SmsMerge.apply(r, p));
const php = JSON.parse(execFileSync('php', [path.join(__dirname, 'fletting-php.php')], { input: JSON.stringify(saker), maxBuffer: 1 << 28 }).toString());
let feil = 0; js.forEach((x, i) => { if (JSON.stringify(x) !== JSON.stringify(php[i])) { if (feil < 3) console.log('Avvik i sak', i, '\nJS: ', JSON.stringify(x).slice(0, 400), '\nPHP:', JSON.stringify(php[i]).slice(0, 400)); feil++; } });
console.log(feil ? `  FEIL ${feil} av ${js.length} samtidige endringer ga ulikt resultat` : `  OK  ${js.length} samtidige endringer gir samme resultat i PHP og JavaScript`);
process.exit(feil ? 1 : 0);
