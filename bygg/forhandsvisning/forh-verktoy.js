
/* Forhåndsvisning: verktøylinje nederst for å bytte oppdiktet bruker. Ikke en del av portalen. */
(function () {
  const F = window.LUBAS_FORH, cur = F.me();
  const ROLLE = { admin: 'Master Admin', mgmt: 'Ledelse', user: 'Bruker', reader: 'Lesetilgang' };
  const FUNK = { smgr: 'Safety Manager', lpsjef: 'Landingsplassjef', am: 'Ansvarlig leder', cmm: 'Leder for samsvarsovervåking' };
  const lab = u => u.navn + ' – ' + (u.funcs.map(f => FUNK[f]).filter(Boolean).join(', ') || ROLLE[u.rolle] || u.rolle);
  const e = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const bar = document.createElement('div'); bar.id = 'forhBar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Forhåndsvisning');
  bar.innerHTML = `<b>Forhåndsvisning</b><span class="fb-t">Oppdiktede data. Lagres bare i denne fanen.</span>
    <label>Vis som <select id="forhWho"><option value="">Ikke innlogget (innloggingssiden)</option>${F.users().map(u => `<option value="${e(u.id)}"${cur && cur.id === u.id ? ' selected' : ''}>${e(lab(u))}</option>`).join('')}</select></label>
    <button type="button" id="forhReset">Start på nytt</button><button type="button" id="forhHide" aria-label="Skjul linjen">Skjul</button>`;
  document.body.appendChild(bar);
  document.getElementById('forhWho').addEventListener('change', ev => ev.target.value ? F.as(ev.target.value) : F.out());
  document.getElementById('forhReset').addEventListener('click', () => F.reset());
  setInterval(() => { const s = document.getElementById('forhWho'), u = F.me(); if (s && document.activeElement !== s) s.value = u && F.stage() === 'ok' ? u.id : ''; }, 1500);
  document.getElementById('forhHide').addEventListener('click', () => { bar.remove(); });
})();

