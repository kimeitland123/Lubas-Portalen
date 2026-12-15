
/* Forhåndsvisning: verktøylinje nederst for å bytte oppdiktet bruker. Ikke en del av portalen. */
(function () {
  const F = window.LUBAS_FORH, cur = F.me();
  const ROLLE = { admin: 'Driftsadministrator', mgmt: 'Ledelse', user: 'Bruker', reader: 'Lesetilgang' };
  const FUNK = { smgr: 'Safety Manager', lpsjef: 'Landingsplassjef', am: 'Ansvarlig leder', cmm: 'Leder for samsvarsovervåking' };
  const lab = u => u.navn + ' – ' + (u.funcs.map(f => FUNK[f]).filter(Boolean).join(', ') || ROLLE[u.rolle] || u.rolle);
  const e = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const bar = document.createElement('div'); bar.id = 'forhBar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Forhåndsvisning');
  const DEMO = !!window.LUBAS_DEMO; /* Kundedemoen viser ikke Driftsadministrator. */
  bar.innerHTML = `<b>${DEMO ? 'Demo' : 'Forhåndsvisning'}</b><span class="fb-t">Oppdiktede data. Lagres bare i denne fanen.</span>
    <label>Vis som <select id="forhWho"><option value="">Ikke innlogget (innloggingssiden)</option>${F.users().filter(u => !DEMO || u.rolle !== 'admin').map(u => `<option value="${e(u.id)}"${cur && cur.id === u.id ? ' selected' : ''}>${e(lab(u))}</option>`).join('')}</select></label>
    <button type="button" id="forhReset">Start på nytt</button><button type="button" id="forhHide" aria-label="Skjul linjen">Skjul</button>`;
  document.body.appendChild(bar);
  document.getElementById('forhWho').addEventListener('change', ev => ev.target.value ? F.as(ev.target.value) : F.out());
  document.getElementById('forhReset').addEventListener('click', () => F.reset());
  setInterval(() => { const s = document.getElementById('forhWho'), u = F.me(); if (s && document.activeElement !== s) s.value = u && F.stage() === 'ok' ? u.id : ''; }, 1500);
  document.getElementById('forhHide').addEventListener('click', () => { bar.remove(); });
})();


/* 1.99.0: LuBaS APP ved siden av portalen, i en ramme med samme oppdiktede datalager. Brukeren i appen velges her, uavhengig av portalen. */
(function () {
  const F = window.LUBAS_FORH, DELT = window.LUBAS_FORH_DELT, src = document.getElementById('forh-app'); if (!F || !DELT || !src) return;
  const html = JSON.parse(src.textContent), D = DELT.D();
  const ROLLE = { mgmt: 'Ledelse', user: 'Bruker', reader: 'Lesetilgang' };
  const FUNK = { smgr: 'Safety Manager', lpsjef: 'Landingsplassjef', am: 'Ansvarlig leder', cmm: 'Leder for samsvarsovervåking' };
  const e = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const lab = u => u.navn + ' – ' + ((u.funcs || []).map(f => FUNK[f]).filter(Boolean).join(', ') || ROLLE[u.rolle] || u.rolle);
  let vis = true; try { vis = sessionStorage.getItem('lubas-forh-app') !== '0'; } catch { /* ok */ }
  const knapp = document.createElement('button'); knapp.id = 'forhAppVis'; knapp.type = 'button'; knapp.textContent = 'Vis mobilappen';
  const rute = document.createElement('aside'); rute.id = 'forhApp'; rute.setAttribute('aria-label', 'LuBaS APP');
  const tegn = () => {
    const cur = (D.appSession || {}).uid || '';
    rute.innerHTML = `<div class="fa-h"><div class="fa-t"><b>LuBaS APP på mobil</b><span>Slik ser appen ut på telefonen. Samme data som portalen${window.LUBAS_DEMO ? ' til venstre' : ''}.</span></div>
      <label>Vis som <select id="forhAppWho"><option value="">Ikke innlogget</option>${D.users.filter(u => u.rolle !== 'admin' && !u.disabled).map(u => `<option value="${e(u.id)}"${cur === u.id ? ' selected' : ''}>${e(lab(u))}</option>`).join('')}</select></label>
      <button type="button" id="forhAppNy">Last appen på nytt</button><button type="button" id="forhAppSkjul">Skjul appen</button></div>
      <div class="fa-tlf"><div class="fa-mob" aria-label="Mobiltelefon"><iframe id="forhAppF" title="LuBaS APP på mobil"></iframe></div></div>`;
    rute.querySelector('#forhAppF').srcdoc = html;
    rute.querySelector('#forhAppWho').addEventListener('change', ev => { D.appSession = ev.target.value ? { uid: ev.target.value, stage: 'ok' } : { uid: null, stage: 'ute' }; DELT.save('velg'); tegn(); });
    rute.querySelector('#forhAppNy').addEventListener('click', () => tegn());
    rute.querySelector('#forhAppSkjul').addEventListener('click', () => sett(false));
  };
  function sett(on) { vis = on; try { sessionStorage.setItem('lubas-forh-app', on ? '1' : '0'); } catch { /* ok */ }
    document.documentElement.classList.toggle('forh-med-app', on); rute.hidden = !on; knapp.hidden = on; if (on && !rute.firstChild) tegn(); }
  knapp.addEventListener('click', () => sett(true));
  document.body.appendChild(rute); document.body.appendChild(knapp); sett(vis);
})();
