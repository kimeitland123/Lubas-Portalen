/* Opplæring i styringssystemet (1.103.0): felles for portalen og LuBaS APP.
   Serveren (lib/opplaering.php) velger modulene for rollene og plassprofilen, retter kontrollspørsmålene og lager kvitteringen.
   Nettleseren får aldri de riktige svarene. Her vises listen, kontrollspørsmålene, kvitteringen og oversikten for ledelsen.
   ui gir klassene for portalen eller appen: { knapp, hoved, kort, chip(tekst, tone) }. */
const Opplaering = (() => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const dato = d => { if (!d) return ''; const [y, m, x] = String(d).slice(0, 10).split('-'); return x ? `${x}.${m}.${y}` : String(d); };
  const tid = iso => { try { return new Date(iso).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }); } catch { return String(iso || ''); } };
  const KANAL = { portal: 'portalen', app: 'LuBaS APP' };
  const GJELDER = { alle: 'Alle', skriv: 'Alle som melder fra', les: 'Lesetilgang', leder: 'Avdelingsledere', ledelse: 'Ledelsen', sm: 'Safety Manager', lps: 'Landingsplassjef', am: 'Ansvarlig leder', cmm: 'Leder for samsvarsovervåking', ops: 'Leder for operative tjenester', mnt: 'Leder for vedlikehold', trm: 'Opplæringsleder', lpt: 'Leder for plasstjenesten', el: 'Leder for elektrotjenesten', lbr: 'Leder for brann og redning' };

  function statusTekst(s) {
    if (!s) return '';
    if (s.kode === 'ok') return 'Fullført ' + dato(s.dato) + (s.utloper ? ', fornyes innen ' + dato(s.utloper) : '');
    if (s.kode === 'snart') return 'Fornyes innen ' + dato(s.utloper);
    if (s.kode === 'utlopt') return 'Utløpt ' + dato(s.utloper);
    if (s.kode === 'ny') return 'Ny versjon. Fullført forrige gang ' + dato(s.dato);
    return 'Ikke fullført';
  }
  const igjen = d => (d && d.moduler || []).filter(m => m.status && m.status.kode !== 'ok').length;

  /* Listen over modulene for brukeren. o.kapittel(id) sier om kapitlet finnes i veiledningen brukeren får. */
  function liste(d, ui, o) {
    const L = (d && d.moduler) || [], opt = o || {};
    if (!L.length) return `<p>Det er ingen opplæring for rollen din på denne landingsplassen.</p>`;
    const n = L.length - igjen(d);
    return `<p class="opl-tall">${n} av ${L.length} fullført${d.intervall ? `. Opplæringen fornyes hvert ${d.intervall === 12 ? 'år' : d.intervall + '. måned'}` : ''}.</p>
      <ul class="opl-liste">${L.map(m => `<li class="${ui.kort} opl-modul">
        <div class="opl-topp"><h3 class="opl-tittel">${esc(m.tittel)}</h3>${ui.chip(m.status.kode === 'ok' ? 'Fullført' : m.status.tekst, m.status.tone)}</div>
        <p class="opl-meta">${[m.status.kode !== 'mangler' ? esc(statusTekst(m.status)) : '', m.minutter ? `ca. ${m.minutter} min` : '', m.lokal ? 'Lokal opplæring' : '', esc(m.henvisning || '')].filter(Boolean).join(' · ')}</p>
        <div class="opl-knapper">
          ${m.video ? `<button type="button" class="${ui.knapp}" data-act="oplVideo" data-kap="${esc(m.kapittel)}">Se videoen</button>` : ''}
          ${m.kapittel && opt.kapittel && opt.kapittel(m.kapittel) ? `<button type="button" class="${ui.knapp}" data-act="oplKapittel" data-kap="${esc(m.kapittel)}">Les kapitlet</button>` : ''}
          <button type="button" class="${m.status.kode === 'ok' ? ui.knapp : ui.hoved}" data-act="oplStart" data-id="${esc(m.id)}">${m.status.kode === 'ok' ? 'Ta opplæringen på nytt' : 'Start opplæringen'}</button>
          ${m.status.kvittering && m.status.kode !== 'mangler' ? `<button type="button" class="${ui.knapp}" data-act="oplKvittering" data-id="${esc(m.status.kvittering)}">Vis kvitteringen</button>` : ''}
        </div><div class="opl-video" data-kap="${esc(m.kapittel || '')}"></div></li>`).join('')}</ul>`;
  }

  /* Opplæringen: teksten, eventuelt videoen, og kontrollspørsmålene. feil = spørsmål som var feil forrige gang. */
  function skjema(m, ui, feil, valgt) {
    const f = new Set(feil || []), v0 = valgt || {};
    return `<form class="opl-skjema" id="oplSkjema" data-id="${esc(m.id)}">
      ${m.innhold ? `<div class="opl-innhold">${m.innhold.split(/\n\n+/).map(p => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
      ${m.video ? `<div class="opl-video" data-kap="${esc(m.kapittel)}"><button type="button" class="${ui.knapp}" data-act="oplVideo" data-kap="${esc(m.kapittel)}">Se videoen</button></div>` : ''}
      <h3 class="opl-tittel">Kontrollspørsmål</h3>
      <p class="opl-meta">Svar på alle spørsmålene. Alle svarene må være riktige for at opplæringen skal registreres som fullført.</p>
      ${m.sporsmal.map((q, i) => `<fieldset class="opl-q${f.has(q.id) ? ' opl-q-feil' : ''}"><legend>${i + 1}. ${esc(q.tekst)}</legend>
        ${f.has(q.id) ? '<p class="opl-feiltekst" role="alert">Feil svar forrige gang. Les teksten igjen og svar på nytt.</p>' : ''}
        ${q.valg.map((v, j) => `<label class="opl-valg"><input type="radio" name="${esc(q.id)}" value="${j}"${String(v0[q.id]) === String(j) ? ' checked' : ''}> <span>${esc(v)}</span></label>`).join('')}</fieldset>`).join('')}
      <div class="opl-knapper"><button type="button" class="${ui.knapp}" data-act="oplAvbryt">Avbryt</button><button type="button" class="${ui.hoved}" data-act="oplSend">Fullfør opplæringen</button></div></form>`;
  }
  /* Svarene fra skjemaet: { spørsmål: indeks }. null hvis noe mangler. */
  function svar(form, m) {
    const fd = new FormData(form), ut = {};
    for (const q of m.sporsmal) { const v = fd.get(q.id); if (v === null) return null; ut[q.id] = Number(v); }
    return ut;
  }

  /* Kvitteringen som eget dokument til utskrift. */
  function kvitteringDok(k, logo) {
    return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>Kvittering for opplæring</title><style>body{font-family:Segoe UI,Arial,sans-serif;font-size:11pt;line-height:1.45;max-width:760px;margin:24px auto;padding:0 16px;color:#0B1626}h1{font-size:18pt;border-bottom:2px solid #0B1626;padding-bottom:6px}table{border-collapse:collapse;width:100%;margin:10px 0}th,td{border:1px solid #c9d0d8;padding:5px 7px;text-align:left;vertical-align:top}th{background:#e8ecef;width:34%}.mono{font-family:Consolas,monospace;font-size:8.5pt;word-break:break-all}@media print{body{margin:0}}</style></head><body>
      ${logo ? `<img src="${logo}" alt="LuBaS" style="height:40pt;width:auto">` : ''}<h1>Kvittering for opplæring i styringssystemet</h1>
      <table><tbody>
      <tr><th>Navn</th><td>${esc(k.navn)}</td></tr>
      <tr><th>Landingsplass</th><td>${esc(k.landingsplass)}${k.icao ? ' (' + esc(k.icao) + ')' : ''}</td></tr>
      <tr><th>Opplæring</th><td>${esc(k.tittel)}, versjon ${esc(k.versjon)}</td></tr>
      ${k.henvisning ? `<tr><th>Krav</th><td>${esc(k.henvisning)}</td></tr>` : ''}
      <tr><th>Fullført</th><td>${esc(tid(k.tid))} i ${esc(KANAL[k.kanal] || k.kanal)}</td></tr>
      <tr><th>Kompetansevurdering</th><td>${esc(k.riktige)} av ${esc(k.antall)} kontrollspørsmål riktig${k.forsok ? `, etter ${esc(k.forsok)} ${k.forsok === 1 ? 'forsøk' : 'forsøk'} som ikke var bestått` : ''}</td></tr>
      <tr><th>Kvitteringsnummer</th><td>${esc(k.id)}</td></tr>
      <tr><th>Kontrollsum (SHA-256)</th><td class="mono">${esc(k.hash)}<br>${k.kjede ? 'Kjeden av kvitteringer på landingsplassen er hel.' : '<b>Kjeden av kvitteringer på landingsplassen er brutt. Kontakt Driftsadministrator.</b>'}</td></tr>
      </tbody></table>
      ${k.sporsmal && k.sporsmal.length ? `<h2 style="font-size:13pt">Kontrollspørsmålene</h2><ol>${k.sporsmal.map(q => `<li>${esc(q)}</li>`).join('')}</ol>` : ''}
      <p style="font-size:9pt;color:#4F5964">Kvitteringen er lagret i LuBaS og kan ikke endres eller slettes. Utskrevet ${esc(tid(new Date().toISOString()))}.</p></body></html>`;
  }
  function skrivUt(html) {
    const w = window.open('', '_blank'); if (!w) return false;
    w.document.write(html); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch { /* lukket */ } }, 300); return true;
  }

  /* Oversikten for ledelsen og avdelingsledere: én rad per person, én kolonne per modul. */
  function oversikt(d, ui) {
    const P = d.personer || [], aktive = (d.moduler || []).filter(m => !m.av), kravIds = [...new Set(P.flatMap(p => Object.keys(p.krav || {})))].sort();
    const celle = s => !s ? '<td class="opl-ingen" aria-label="Gjelder ikke">–</td>' : `<td>${ui.chip(s.kode === 'ok' ? 'Fullført' : s.tekst, s.tone)}${s.dato ? `<span class="opl-dato">${esc(dato(s.dato))}</span>` : ''}</td>`;
    const tall = P.reduce((a, p) => { Object.values(p.status || {}).forEach(s => { a.n++; if (s.kode === 'ok') a.ok++; else if (s.tone === 'crit') a.crit++; }); return a; }, { n: 0, ok: 0, crit: 0 });
    return `<p class="opl-tall">${tall.ok} av ${tall.n} opplæringer fullført${tall.crit ? `, ${tall.crit} utløpt` : ''}.${d.kjede ? (d.kjede.ok ? ` Kjeden av ${d.kjede.antall} kvitteringer er hel.` : ' <b>Kjeden av kvitteringer er brutt. Kontakt Driftsadministrator.</b>') : ''}</p>
      <div class="opl-tabell"><table><thead><tr><th>Navn</th>${aktive.map(m => `<th title="${esc(m.henvisning)}">${esc(m.tittel)}</th>`).join('')}${kravIds.map(k => `<th>Krav ${esc(k)}</th>`).join('')}</tr></thead><tbody>
      ${P.map(p => `<tr><th scope="row"><button type="button" class="opl-person" data-act="oplPerson" data-id="${esc(p.id)}">${esc(p.navn)}</button></th>${aktive.map(m => celle((p.status || {})[m.id])).join('')}${kravIds.map(k => { const x = (p.krav || {})[k]; return !x ? '<td class="opl-ingen">–</td>' : `<td>${ui.chip(x.fullfort ? 'Oppfylt' : `${x.ferdige} av ${x.moduler}`, x.fullfort ? 'ok' : 'warn')}</td>`; }).join('')}</tr>`).join('') || `<tr><td colspan="${1 + aktive.length + kravIds.length}">Ingen personer.</td></tr>`}
      </tbody></table></div>`;
  }
  function oversiktDok(d, plass, logo) {
    const ui = { chip: (t, tone) => `<span class="${tone === 'ok' ? 'ok' : tone === 'crit' ? 'crit' : 'warn'}">${esc(t)}</span>` };
    return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>Opplæring i styringssystemet</title><style>body{font-family:Segoe UI,Arial,sans-serif;font-size:9.5pt;margin:20px;color:#0B1626}h1{font-size:16pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #c9d0d8;padding:4px;text-align:left;vertical-align:top}th{background:#e8ecef}.ok{color:#0E5A36}.warn{color:#5C3B00}.crit{color:#A3123A;font-weight:700}.opl-dato{display:block;font-size:8pt;color:#4F5964}button{all:unset}@media print{body{margin:0}}</style></head><body>
      ${logo ? `<img src="${logo}" alt="LuBaS" style="height:34pt;width:auto">` : ''}<h1>Opplæring i styringssystemet: ${esc(plass)}</h1>
      <p>Intervall for fornyelse: ${d.oppsett && d.oppsett.intervall ? esc(d.oppsett.intervall) + ' måneder' : 'settes lokalt (ingen)'}. Utskrevet ${esc(tid(new Date().toISOString()))}.</p>
      ${oversikt(d, ui)}</body></html>`;
  }
  return { liste, skjema, svar, statusTekst, kvitteringDok, skrivUt, oversikt, oversiktDok, igjen, dato, esc, GJELDER };
})();
