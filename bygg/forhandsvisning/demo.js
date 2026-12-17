/* Kundedemo: velkomstvindu der den besøkende velger en oppdiktet rolle. Bare i demoen (forhandsvisning.py --demo). Ikke en del av portalen. */
(function () {
  const F = window.LUBAS_FORH; if (!F || !window.LUBAS_DEMO) return;
  const e = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const OM = {
    'u-sm': ['Safety Manager', 'Eier SMS på tre plasser. Saker, risiko, tiltak, indikatorer og rapporter.'],
    'u-lps': ['Landingsplassjef', 'Leder Fjellheim (militær) og Nordvik (BSL). Ser status, beslutninger og samsvar.'],
    'u-am': ['Ansvarlig leder (Accountable Manager)', 'Ledelsens oversikt for den EASA-sertifiserte plassen og BSL-plassen.'],
    'u-cmm': ['Leder for samsvarsovervåking (Compliance Monitoring Manager)', 'Kravregister, revisjoner og avvik på den EASA-sertifiserte plassen.'],
    'u-br': ['Bruker', 'Melder hendelser, utfører kontroller og signerer oppgaver.'],
    'u-les': ['Lesetilgang', 'Ser dokumentasjonen, men endrer ingenting.']
  };
  const valg = F.users().filter(u => OM[u.id] && !u.disabled);
  function vis() {
    if (document.getElementById('demoVelkommen')) return;
    const d = document.createElement('div'); d.id = 'demoVelkommen'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'demoTittel');
    d.innerHTML = `<div class="dv-k">
      <h2 id="demoTittel">Prøv LuBaS</h2>
      <p>Dette er en demo med oppdiktede landingsplasser, personer og saker. Du trenger ikke passord. Ingenting du gjør her, sendes noe sted. Alt forsvinner når du lukker fanen.</p>
      <p class="dv-p">Plassene i demoen: <b>Fjellheim</b> (militær), <b>Kystnes lufthavn</b> (EASA-sertifisert) og <b>Nordvik helikopterplass</b> (nasjonal godkjenning, BSL).</p>
      <h3>Velg rolle</h3>
      <div class="dv-l">${valg.map(u => `<button type="button" data-id="${e(u.id)}"><b>${e(OM[u.id][0])}</b><span>${e(u.navn)}. ${e(OM[u.id][1])}</span></button>`).join('')}</div>
      <p class="dv-f">Du bytter rolle når som helst i linjen nederst. Mobilappen står til høyre med de samme dataene.</p>
      <div class="dv-b"><a href="../">Gå tilbake til eitlandgruppen.no</a><button type="button" id="demoLukk">Lukk og se innloggingen</button></div></div>`;
    document.body.appendChild(d);
    /* Appen ved siden av viser samme person, så portalen og mobilen henger sammen. */
    const velg = id => { const DELT = window.LUBAS_FORH_DELT, u = F.users().find(x => x.id === id);
      if (DELT && u) DELT.D().appSession = { uid: id, stage: 'ok' }; F.as(id); };
    d.querySelectorAll('.dv-l button').forEach(b => b.addEventListener('click', () => velg(b.dataset.id)));
    d.querySelector('#demoLukk').addEventListener('click', () => d.remove());
    const f = d.querySelector('.dv-l button'); if (f) f.focus();
    d.addEventListener('keydown', ev => { if (ev.key === 'Escape') d.remove(); });
  }
  if (!(F.me() && F.stage() === 'ok')) vis();
  const bar = document.getElementById('forhBar');
  if (bar) { const k = document.createElement('button'); k.type = 'button'; k.textContent = 'Velg rolle'; k.addEventListener('click', vis); bar.insertBefore(k, document.getElementById('forhReset')); }
})();
