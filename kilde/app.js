/* LuBaS APP (1.11.0, Heli-utgaven 1.12.0): mobilappen for alle brukere. Samme server, database og innlogging som portalen.
   Design fra mobilskissen (Liam 11.12.2026) med portalens farger og skrift. Startside etter brukerens valg, «Venter på deg», «Meld fra»
   med bilder og utkast, kalender, dokumenter og Min side. Meldinger som ikke kommer fram, lagres på telefonen og sendes når det er nett.
   Nettleseren får bare data fra plassene brukeren har tilgang til. Det avgjøres i PHP på serveren (api.php). */
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LOGO = '__LOGO_IKON__';
/* Heli-utgaven først: eitlandgruppen.no/intern/heli/ (sendes hit med ?heli=1) eller heli.-adressen. Valget huskes, så appen på hjemskjermen åpner likt. */
const HELI_HOST = (() => { let h = /^heli\./i.test(location.hostname) || new URLSearchParams(location.search).has('heli');
  try { if (h) localStorage.setItem('lubas-app-heli', '1'); else h = localStorage.getItem('lubas-app-heli') === '1'; } catch { /* ok */ }
  if (location.search) history.replaceState(null, '', location.pathname); return h; })();

/* ---------- Server ---------- */
const Api = {
  csrf: '',
  url: () => new URL('../api.php', location.href).pathname,
  async call(f, a) {
    let res, j = null;
    for (let n = 0; ; n++) {
      try { res = await fetch(this.url(), { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-LPP-CSRF': this.csrf }, body: JSON.stringify({ f, a: a || {} }) }); }
      catch { throw { code: 'offline', message: 'Ingen nettforbindelse.' }; }
      try { j = await res.json(); } catch { throw { code: 'unavailable', message: 'Serveren svarte ikke som ventet. Prøv igjen.' }; }
      if (j.ok || j.code !== 'maintenance' || n >= 30) break;
      await new Promise(r => setTimeout(r, 5000));
    }
    if (!j.ok) { if (j.code === 'auth' && !['login', 'totp', 'status'].includes(f)) App.lost(); throw { code: j.code || 'error', message: j.message || 'Noe gikk galt.' }; }
    if (['login', 'totp', 'logout'].includes(f) && j.r && j.r.csrf) this.csrf = j.r.csrf;
    return j.r;
  },
  async status() { const r = await this.call('status'); this.csrf = r.csrf || this.csrf; return r; },
  async upload(aid, blob, name) {
    const fd = new FormData(); fd.append('aid', aid); fd.append('fil', blob, name);
    let res; try { res = await fetch(this.url() + '?f=filePut', { method: 'POST', credentials: 'same-origin', headers: { 'X-LPP-CSRF': this.csrf }, body: fd }); }
    catch { throw { code: 'offline', message: 'Ingen nettforbindelse.' }; }
    const j = await res.json().catch(() => ({ ok: false }));
    if (!j.ok) throw { code: j.code || 'error', message: j.message || 'Bildet kom ikke fram.' };
    return j.r;
  },
  async download(aid, ref) {
    let res; try { res = await fetch(this.url(), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-LPP-CSRF': this.csrf }, body: JSON.stringify({ f: 'fileGet', a: { aid, ref } }) }); }
    catch { throw { code: 'offline', message: 'Ingen nettforbindelse.' }; }
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw { code: j.code || 'error', message: j.message || 'Filen kunne ikke hentes.' }; }
    return new File([await res.blob()], decodeURIComponent(res.headers.get('X-LPP-Name') || 'fil'), { type: decodeURIComponent(res.headers.get('X-LPP-Type') || 'application/octet-stream') });
  }
};

/* ---------- Lager på telefonen: meldinger som venter på nett (IndexedDB, med bilder) ---------- */
const Ko = {
  db: null,
  open() { if (this.db) return Promise.resolve(this.db); return new Promise((ok, feil) => { if (!window.indexedDB) return feil(new Error('ingen indexedDB')); const r = indexedDB.open('lubas-app', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('ko', { keyPath: 'key' }); r.onsuccess = () => { this.db = r.result; ok(this.db); }; r.onerror = () => feil(r.error); }); },
  async tx(mode, f) { const db = await this.open(); return new Promise((ok, feil) => { const t = db.transaction('ko', mode), s = t.objectStore('ko'), r = f(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => feil(t.error); }); },
  put(x) { return this.tx('readwrite', s => s.put(x)); },
  del(key) { return this.tx('readwrite', s => s.delete(key)); },
  async all() { try { return (await this.tx('readonly', s => s.getAll())) || []; } catch { return []; } }
};
const UTKAST_DAGER = 14;
const Utkast = {
  key: () => 'lubas-app-utkast-' + (S.aid || '') + '-' + ((S.user || {}).id || ''),
  get() { try { const d = JSON.parse(localStorage.getItem(this.key()) || 'null'); if (d && Date.now() - d.at < UTKAST_DAGER * 864e5) return d; } catch { /* ingen */ } return null; },
  put(v) { try { localStorage.setItem(this.key(), JSON.stringify({ ...v, at: Date.now() })); } catch { /* fullt */ } },
  drop() { try { localStorage.removeItem(this.key()); } catch { /* ok */ } }
};

/* ---------- Tilstand ---------- */
const S = { user: null, airports: {}, aid: '', sms: null, ver: '', view: 'start', cal: null, docs: null, weather: null, ko: 0, msg: '', loading: false };
const FUNC_LED = ['smgr', 'lpsjef', 'am', 'cmm'];
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const fmtD = d => { if (!d) return ''; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}.${m}.${y}`; };
const dayName = d => { const t = today(); if (d === t) return 'I dag'; if (d === addDays(t, 1)) return 'I morgen'; if (d < t) return 'Over frist · ' + fmtD(d);
  return new Date(d + 'T12:00:00').toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase()); };
const funcsHere = () => { const u = S.user || {}; return u.funcsAt && typeof u.funcsAt === 'object' ? (u.funcsAt[S.aid] || []) : (u.funcs || []); };
const isLed = () => funcsHere().some(f => FUNC_LED.includes(f));
const canWrite = () => S.user && S.user.role !== 'reader';
const site = () => S.airports[S.aid] || {};
const sites = () => Object.entries(S.airports).filter(([, a]) => a && !a.archived).map(([id, a]) => ({ id, ...a })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'nb'));
const initials = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('');
const OPS = { open: ['I drift', 'c-ok'], limited: ['I drift med restriksjoner', 'c-warn'], closed: ['Stengt', 'c-crit'] };
const opSt = () => (S.sms && S.sms.opStatus) || { state: 'open' };
const ico = (p, c = 'currentColor', w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const I = {
  start: '<path d="M3 11l9-7 9 7v9H3z"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/>',
  mer: '<path d="M4 6h16M4 12h16M4 18h16"/>', pluss: '<path d="M12 5v14M5 12h14"/>', ned: '<path d="M6 9l6 6 6-6"/>', kamera: '<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  pos: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', ok: '<path d="M5 12l5 5 9-10"/>', sky: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 18z"/>'
};

/* ---------- Tekst på engelsk i «Meld fra» (stored values stay Norwegian) ---------- */
let EN = false; try { EN = localStorage.getItem('lubas-spraak') === 'en'; } catch { /* ok */ }
const T = (nb, en) => EN ? en : nb;
const TYPER = [['Hendelse', 'Occurrence'], ['Nestenulykke', 'Near miss'], ['Farlig forhold/avvik', 'Hazard / non-conformity'], ['Forbedringsforslag', 'Improvement proposal']];

/* ---------- Visning ---------- */
let toastT;
function toast(m) { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500); }
const errMsg = e => (e && e.message) || 'Noe gikk galt.';

function header() {
  const st = opSt(), o = OPS[st.state] || OPS.open, flere = sites().length > 1;
  return `<header class="top"><div class="top-row"><img src="${LOGO}" alt="LuBaS">
    ${heli() ? '<span class="heli-tag">Heli</span>' : ''}<button type="button" class="site" data-act="pickSite" ${flere ? '' : 'disabled'} aria-label="${flere ? 'Bytt landingsplass. Nå: ' : 'Landingsplass: '}${esc(site().name || S.aid)}"><span>${esc(site().name || S.aid)}</span>${flere ? ico(I.ned, '#C9CED4', 14) : ''}</button>
    <button type="button" class="me" data-go="mer" aria-label="Min side: ${esc(S.user.name || '')}">${esc(initials(S.user.name || S.user.email))}</button></div>
    ${S.sms ? `<span class="chip ${o[1]}"><i></i>${esc(o[0])}${st.state !== 'open' && st.reason ? ' · ' + esc(st.reason) : ''}</span>` : ''}</header>`;
}
function footer() {
  const tab = (v, l, p) => `<button type="button" class="tab" data-go="${v}" ${S.view === v ? 'aria-current="page"' : ''}>${ico(p)}${l}</button>`;
  return `<div class="foot">${canWrite() ? `<button type="button" class="big" data-act="meld">${ico(I.pluss, 'var(--accent)')}Meld fra</button>` : ''}
    <nav class="tabs" aria-label="Hovedmeny">${tab('start', 'Start', I.start)}${heli() ? tab('inspeksjon', 'Inspeksjon', I.ok) : ''}${tab('kalender', 'Kalender', I.cal)}${heli() ? '' : tab('dok', 'Dokumenter', I.doc)}${tab('mer', 'Mer', I.mer)}</nav></div>`;
}
function render() {
  if (!S.user) return;
  const v = { start: viewStart, kalender: viewKalender, dok: viewDok, mer: viewMer, inspeksjon: viewInspeksjon, sektorer: viewSektorer, forflyging: viewForFlyging }[S.view] || viewStart;
  $('#app').innerHTML = header() + `<main id="main">${v()}</main>` + footer();
}

/* Startsiden: status og «Venter på deg» alltid. Resten etter brukerens valg (samme som i portalen). */
const START_W = { vaer: 'Vær', kalender: 'Kalender, neste 14 dager', meldinger: 'Mine meldinger', inspeksjon: 'Siste inspeksjon', ledelse: 'Ledelsens tall' };
const START_STD = [{ id: 'vaer', on: true }, { id: 'kalender', on: true }, { id: 'meldinger', on: true }, { id: 'inspeksjon', on: false }, { id: 'ledelse', on: true }];
function startCfg() {
  const c = Array.isArray(S.user.start) && S.user.start.length ? S.user.start : START_STD, seen = new Set(), out = [];
  c.forEach(x => { if (x && START_W[x.id] && !seen.has(x.id)) { seen.add(x.id); out.push({ id: x.id, on: !!x.on }); } });
  START_STD.forEach(x => { if (!seen.has(x.id)) out.push({ ...x }); });
  return out.filter(x => x.id !== 'ledelse' || isLed());
}
const calHere = () => (S.cal || []).filter(x => x.aid === S.aid);
const calCard = x => `<div class="card"><div class="t"><strong>${esc(x.text)}</strong><span class="chip ${x.date < today() ? 'c-crit' : x.date === today() ? 'c-warn' : 'c-muted'}">${x.date < today() ? 'Over frist' : x.date === today() ? 'Frist i dag' : fmtD(x.date)}</span></div><div class="meta">${esc(x.kind)}</div></div>`;
const mineRapporter = () => (S.sms && S.sms.reports || []).filter(r => r.reporterId === S.user.id || r.createdBy === S.user.id).sort((a, b) => String(b.date + b.time).localeCompare(String(a.date + a.time)));
const RST = { Tiltak: ['Tiltak pågår', 'c-ok'], Evaluering: ['Til vurdering', 'c-muted'], 'Til lukking': ['Snart lukket', 'c-ok'], Lukket: ['Lukket', 'c-muted'] };
function wVaer() {
  const w = S.weather; if (!w) return `<h2>Vær</h2><p class="empty">Henter vær …</p>`;
  if (!w.icao) return `<h2>Vær</h2><p class="empty">${esc(w.feil || 'Ingen værdata.')}</p>`;
  return `<h2>Vær · ${esc(w.icao)}</h2><div class="card">${(w.metar || []).slice(-1).map(l => `<div class="mono">${esc(l)}</div>`).join('') || '<p class="empty">Ingen METAR nå.</p>'}${(w.taf || []).map(l => `<div class="mono meta">${esc(l)}</div>`).join('')}
    <div class="meta">Bare til orientering. Kilde: ${esc(w.kilde || 'Meteorologisk institutt')}</div></div>`;
}
function wKalender() {
  const t = today(), xs = calHere().filter(x => x.date > t && x.date <= addDays(t, 14)).slice(0, 6);
  return `<h2>Kalender · neste 14 dager</h2>${xs.length ? xs.map(calCard).join('') : '<p class="empty">Ingenting de neste 14 dagene.</p>'}`;
}
function wMeldinger() {
  const xs = mineRapporter().filter(r => r.status !== 'Lukket').slice(0, 5), q = S.ko;
  return `<h2>Mine meldinger</h2>${q ? `<div class="note warn">${q} ${q === 1 ? 'melding venter' : 'meldinger venter'} på nett. ${q === 1 ? 'Den sendes' : 'De sendes'} når telefonen har nett.</div>` : ''}
    ${xs.length ? xs.map(r => { const s = RST[r.status] || [r.status, 'c-muted']; return `<div class="card"><div class="t"><strong>${esc(r.title || r.type)}</strong><span class="chip ${s[1]}">${esc(s[0])}</span></div><div class="meta">${esc(r.id)} · meldt ${fmtD(r.date)}</div></div>`; }).join('') : '<p class="empty">Ingen meldinger under behandling.</p>'}`;
}
function wInspeksjon() {
  const rs = (S.sms && S.sms.checks || []).filter(c => c.active).flatMap(c => (c.records || []).map(r => ({ c, r }))).sort((a, b) => String(b.r.date).localeCompare(String(a.r.date))), x = rs[0];
  return `<h2>Siste inspeksjon</h2>${x ? `<div class="card"><strong>${esc(x.c.title)}</strong><div class="meta">${fmtD(x.r.date)}${x.r.by ? ' · ' + esc(x.r.by) : ''}${x.r.result ? ' · ' + esc(x.r.result) : ''}</div>${x.r.note ? `<div>${esc(x.r.note)}</div>` : ''}</div>` : '<p class="empty">Ingen kontroller er registrert ennå.</p>'}`;
}
function wLedelse() {
  const d = S.sms || {}, t = today(), done = s => ['Fullført', 'Verifisert'].includes(s);
  const open = (d.reports || []).filter(r => r.status !== 'Lukket').length;
  const over = (d.reports || []).flatMap(r => r.capa || []).filter(c => !done(c.status) && c.due && c.due < t).length + (d.tasks || []).filter(x => !x.done && x.due && x.due < t).length;
  const acc = (d.risks || []).filter(r => r.status === 'Til akseptanse').length;
  const tile = (v, l, tone) => `<div class="tile ${tone}"><b>${v}</b><span>${l}</span></div>`;
  return `<h2>Ledelsens tall</h2><div class="grid4">${tile(open, 'Åpne saker', open ? '' : 'ok')}${tile(over, 'Tiltak og oppgaver over frist', over ? 'crit' : 'ok')}${tile(acc, 'Til akseptanse', acc ? 'warn' : 'ok')}${tile(calHere().filter(x => /Kontroll|Øvelse/.test(x.kind) && x.date < t).length, 'Forfalte kontroller', '')}</div>`;
}
function viewStart() {
  if (!S.sms) return S.loading ? '<p class="empty">Henter …</p>' : `<p class="empty">${esc(S.msg || 'Ingen data for landingsplassen ennå.')}</p>`;
  const t = today(), u = Utkast.get();
  const venter = calHere().filter(x => x.date <= addDays(t, 2));
  const W = { vaer: wVaer, kalender: wKalender, meldinger: wMeldinger, inspeksjon: wInspeksjon, ledelse: wLedelse };
  return (u && canWrite() ? `<button type="button" class="note" data-act="meld" style="border:0;text-align:left;cursor:pointer">${ico(I.doc, '#1D3447', 18)}Du har et utkast fra ${fmtD(new Date(u.at).toISOString())}. Trykk for å fortsette.</button>` : '')
    + (heli() ? heliStart() : '')
    + `<h2>Venter på deg</h2>${venter.length ? venter.map(calCard).join('') : '<p class="empty">Ingenting venter på deg nå.</p>'}`
    + startCfg().filter(x => x.on && W[x.id]).map(x => W[x.id]()).join('')
    + `<button type="button" class="ghost" data-act="tilpass" style="align-self:flex-start;margin-top:8px">Tilpass startsiden</button>`;
}
function viewKalender() {
  const t = today(), xs = calHere().filter(x => x.date <= addDays(t, 60));
  if (!S.cal) return '<h2>Kalender</h2><p class="empty">Henter …</p>';
  let last = '', out = '<h2>Kalender</h2><p class="hint">Frister og møter for deg de neste 60 dagene, og det som er over frist.</p>';
  xs.forEach(x => { const d = x.date < t ? 'over' : x.date; if (d !== last) { out += `<p class="cal-d">${d === 'over' ? 'Over frist' : esc(dayName(x.date))}</p>`; last = d; } out += calCard(x); });
  return xs.length ? out : out + '<p class="empty">Ingenting i kalenderen.</p>';
}
function viewDok() {
  const ds = S.docs;
  if (ds === null) return '<h2>Dokumenter</h2><p class="empty">Henter …</p>';
  if (ds === false) return '<h2>Dokumenter</h2><p class="empty">Dokumentasjonen er ikke slått på for denne plassen.</p>';
  const cur = d => { const l = (d.versions || []).filter(v => !v.status || v.status === 'Godkjent'); return l[l.length - 1] || null; };
  const xs = ds.filter(d => !d.archived && cur(d)).sort((a, b) => String(a.title).localeCompare(String(b.title), 'nb'));
  return `<h2>Dokumenter</h2>${xs.length ? xs.map(d => { const v = cur(d); return `<button type="button" class="card" data-doc="${esc(d.id)}"><div class="t"><strong>${esc(d.title)}</strong><span class="chip c-muted">v${esc(v.v)}</span></div><div class="meta">${esc(d.type || '')}${v.file ? ' · trykk for å åpne' : ''}</div></button>`; }).join('') : '<p class="empty">Ingen dokumenter ennå.</p>'}`;
}
/* Varsler på e-post (1.28.0), samme typer som Min profil i portalen. */
const APP_MAIL_PREFS = [['frist', 'Frister i morgen'], ['forfalt', 'Frister som er passert'], ['kompetanse', 'Kompetanse som utløper'], ['godkjenning', 'Venter på din godkjenning'], ['lese', 'Dokumenter å lese'], ['plass', 'Konsesjon utløper (BSL)', true], ['oppbevaring', 'Oppbevaringstid nås', true]];
function viewMer() {
  const u = S.user, flere = sites().length > 1;
  return `<div class="row" style="gap:12px;padding:4px 0 6px"><div class="me" style="width:52px;height:52px;margin:0;cursor:default">${esc(initials(u.name || u.email))}</div><div><strong style="font-size:18px">${esc(u.name || u.email)}</strong><div class="meta">${esc(u.email || '')}</div></div></div>
    ${flere ? `<h2 class="gh">Plass</h2><div class="grp"><button type="button" class="ln" data-act="pickSite">Bytt plass<span>${esc(site().name || S.aid)}</span></button></div>` : ''}
    <h2 class="gh">Min profil</h2><div class="grp"><button type="button" class="ln" data-act="profil">Navn og telefon<span>${esc(u.phone || 'Ingen telefon')}</span></button><a class="ln" href="../index.php">Endre e-post<span>I portalen, under Min profil</span></a></div>
    <h2 class="gh">Startsiden</h2><div class="grp"><button type="button" class="ln" data-act="tilpass">Tilpass startsiden<span>${startCfg().filter(x => x.on).length} valgt</span></button></div>
    <h2 class="gh">Varsler på e-post</h2><div class="grp">${u.mailPrefs ? APP_MAIL_PREFS.filter(x => !x[2] || u.role === 'mgmt').map(([k, t]) => `<button type="button" class="ln" data-act="mailPref" data-t="${esc(k)}" role="switch" aria-checked="${u.mailPrefs[k] !== false}">${esc(t)}<div class="sw ${u.mailPrefs[k] === false ? 'off' : ''}"></div></button>`).join('') : `<button type="button" class="ln" data-act="mailNotify" role="switch" aria-checked="${u.mailNotify !== false}">E-post dagen før en frist<div class="sw ${u.mailNotify === false ? 'off' : ''}"></div></button>`}</div><p class="hint">Høyst én e-post om dagen. Den sier ikke hva saken gjelder.</p>
    ${heli() ? `<h2 class="gh">Heli</h2><div class="grp"><button type="button" class="ln" data-act="natt" role="switch" aria-checked="${NATT}">Nattmodus<div class="sw ${NATT ? '' : 'off'}"></div></button><button type="button" class="ln" data-go="dok">Dokumenter</button><button type="button" class="ln" data-go="sektorer">Sektorer</button></div>` : ''}
    <h2 class="gh">Konto</h2><div class="grp"><button type="button" class="ln" data-act="spraak">Språk i «Meld fra»<span>${EN ? 'English' : 'Norsk'}</span></button><a class="ln" href="../index.php">Åpne hele portalen<span>Bytt passord, veiledning</span></a></div>
    <h2 class="gh">Hjelp</h2><div class="grp"><a class="ln" href="../index.php#hjelp">Veiledning</a><button type="button" class="ln red" data-act="logout">Logg ut</button></div>
    <p class="hint" style="margin-top:12px">LuBaS APP __VER__</p>`;
}

/* ---------- Meld fra ---------- */
let MF = null; /* { photos: [{blob,url,name}] } */
function meldFra(photos) {
  if (!canWrite()) return;
  const u = Utkast.get() || {}; MF = { photos: photos || [] };
  const typ = u.type || 'Hendelse', now = new Date(), tid = u.time || now.toTimeString().slice(0, 5), dato = u.date || today();
  $('#app').innerHTML = `<header class="top"><div class="bar"><button type="button" class="lnk" data-act="avbryt">${T('Avbryt', 'Cancel')}</button><h1>${T('Meld fra', 'Report')}</h1><span class="sub">${esc(site().name || '')}</span></div></header>
  <main><form id="mf" class="f" style="gap:18px" novalidate>
    <div class="row" style="justify-content:flex-end"><button type="button" class="ghost" data-act="lang" style="min-height:36px;font-size:14px">${EN ? 'Norsk' : 'English'}</button></div>
    <div class="f"><label class="lbl" for="mfDesc">${T('Hva skjedde?', 'What happened?')}</label><textarea id="mfDesc" name="desc" class="fld" rows="4" required placeholder="${T('Beskriv det du så. Skriv fakta, ikke skyld.', 'Describe what you saw. Facts, not blame.')}">${esc(u.desc || '')}</textarea></div>
    <div class="f"><label class="lbl" for="mfLoc">${T('Hvor?', 'Where?')}</label><div class="row"><input id="mfLoc" name="location" class="fld" style="flex:1" value="${esc(u.location || '')}" placeholder="${T('For eksempel TWY A ved A2', 'For example TWY A at A2')}">
      <button type="button" class="ghost" data-act="pos" aria-label="${T('Bruk min posisjon', 'Use my position')}">${ico(I.pos, 'currentColor', 18)}</button></div></div>
    <div class="f"><span class="lbl">${T('Når?', 'When?')}</span><div class="row"><input name="date" type="date" class="fld" value="${esc(dato)}" max="${today()}" aria-label="${T('Dato', 'Date')}" style="flex:1.4"><input name="time" type="time" class="fld" value="${esc(tid)}" aria-label="${T('Klokkeslett', 'Time')}" style="flex:1"></div></div>
    <div class="f"><span class="lbl">${T('Bilde', 'Photo')} <span style="font-weight:400;color:var(--muted)">(${T('valgfritt', 'optional')})</span></span>
      <div class="photos" id="mfPhotos"></div>
      <label class="ghost" id="mfCam" style="align-self:flex-start;min-height:56px">${ico(I.kamera)}${T('Ta bilde', 'Take photo')}<input type="file" id="mfFile" accept="image/*" capture="environment" hidden></label>
      <p class="hint" id="mfPhH">${T('Høyst tre bilder. Bildene gjøres mindre, og posisjon og annen informasjon i bildet fjernes.', 'Up to three photos. They are made smaller, and location and other data in the photo are removed.')}</p></div>
    <label class="box chk"><input type="checkbox" name="anonymous" id="mfAnon" ${u.anonymous ? 'checked' : ''}><span class="f" style="gap:4px"><span class="lbl">${T('Meld konfidensielt', 'Report confidentially')}</span>
      <span class="hint">${T('Bare Safety Manager og stedfortreder kan se navnet ditt. Myndigheten får det aldri.', 'Only the Safety Manager and deputy can see your name. The authority never gets it.')}</span></span></label>
    <details class="box" ${u.type && u.type !== 'Hendelse' ? 'open' : ''}><summary>${T('Mer om saken', 'More about it')} <span style="font-weight:400;color:var(--muted)">(${T('valgfritt', 'optional')})</span></summary>
      <div class="f" style="margin-top:10px"><label class="lbl" for="mfType">${T('Type', 'Type')}</label><select id="mfType" name="type" class="fld">${TYPER.map(([n, e]) => `<option value="${esc(n)}" ${n === typ ? 'selected' : ''}>${esc(EN ? e : n)}</option>`).join('')}</select>
      <label class="lbl" for="mfImm" style="margin-top:8px">${T('Hva ble gjort med en gang?', 'What was done right away?')}</label><input id="mfImm" name="immediate" class="fld" value="${esc(u.immediate || '')}">
      <p class="hint">${T('Safety Manager fyller ut det du hopper over.', 'The Safety Manager fills in what you skip.')}</p></div></details>
    <div class="row"><button type="button" class="ghost" data-act="forkast" ${u.desc ? '' : 'hidden'} id="mfDrop">${T('Forkast utkastet', 'Discard draft')}</button></div>
  </form></main>
  <div class="foot"><button type="button" class="big" data-act="send" id="mfSend">${T('Send melding', 'Send report')}</button><p class="hint" style="text-align:center;font-size:13px">${T('Lagres på telefonen til den er sendt.', 'Kept on the phone until it is sent.')}</p></div>`;
  const f = $('#mf'); let tm;
  const lagre = () => { clearTimeout(tm); tm = setTimeout(() => { if (!f.isConnected) return; const v = Object.fromEntries(new FormData(f)); v.anonymous = !!v.anonymous; if ((v.desc || '').trim() || (v.location || '').trim()) { Utkast.put(v); $('#mfDrop').hidden = false; } }, 400); };
  f.addEventListener('input', lagre); f.addEventListener('change', lagre);
  const anon = $('#mfAnon'), cam = () => { const on = anon.checked; $('#mfFile').disabled = on || MF.photos.length >= 3; $('#mfCam').style.opacity = on ? .5 : 1; $('#mfCam').hidden = MF.photos.length >= 3;
    $('#mfPhH').textContent = on ? T('Bilder kan ikke legges ved en konfidensiell melding, fordi opplastingen lagres med navnet ditt.', 'A confidential report cannot have photos, because the upload is stored with your name.') : T('Høyst tre bilder. Bildene gjøres mindre, og posisjon og annen informasjon i bildet fjernes.', 'Up to three photos. They are made smaller, and location and other data in the photo are removed.'); };
  const vis = () => { $('#mfPhotos').innerHTML = MF.photos.map((p, i) => `<figure><img src="${p.url}" alt="${T('Bilde', 'Photo')} ${i + 1}"><button type="button" data-pdel="${i}" aria-label="${T('Fjern bilde', 'Remove photo')} ${i + 1}">×</button></figure>`).join(''); cam(); };
  anon.addEventListener('change', cam);
  $('#mfPhotos').addEventListener('click', e => { const d = e.target.closest('[data-pdel]'); if (d) { MF.photos.splice(+d.dataset.pdel, 1); vis(); } });
  $('#mfFile').addEventListener('change', async e => { const fl = e.target.files && e.target.files[0]; e.target.value = ''; if (!fl) return;
    try { const b = await krympBilde(fl); MF.photos.push({ blob: b, url: URL.createObjectURL(b), name: 'bilde-' + (MF.photos.length + 1) + '.jpg' }); vis(); } catch { toast(T('Bildet kunne ikke leses.', 'The photo could not be read.')); } });
  vis(); window.scrollTo(0, 0); setTimeout(() => $('#mfDesc').focus(), 50);
}
/* Gjør bildet mindre (lengste side 1600 px, JPEG). Lerretet tar bare med bildepunktene, så posisjon og annen informasjon i filen blir borte. */
function krympBilde(file) {
  return new Promise((ok, feil) => { const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const m = 1600, s = Math.min(1, m / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => b ? ok(b) : feil(new Error('tomt')), 'image/jpeg', .82); };
    img.onerror = () => { URL.revokeObjectURL(u); feil(new Error('les')); }; img.src = u; });
}
function nyRapport(v, aid) {
  const prop = v.type === 'Forbedringsforslag', desc = String(v.desc || '').trim();
  return { type: v.type || 'Hendelse', title: (desc.split('\n')[0] || (prop ? 'Forbedringsforslag' : 'Hendelse')).slice(0, 90), desc, area: '', severity: '', significant: false, anonymous: prop ? false : !!v.anonymous,
    date: v.date || today(), time: v.time || '', location: prop ? '' : String(v.location || '').trim(), immediate: prop ? '' : String(v.immediate || '').trim(), pos: null, aid };
}
async function sendMeld() {
  const f = $('#mf'), v = Object.fromEntries(new FormData(f)); v.anonymous = !!v.anonymous;
  if (!String(v.desc || '').trim()) { toast(T('Skriv hva som skjedde.', 'Describe what happened.')); $('#mfDesc').focus(); return; }
  const btn = $('#mfSend'); btn.disabled = true; btn.textContent = T('Sender …', 'Sending …');
  const job = { key: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), aid: S.aid, uid: S.user.id, name: S.user.name || S.user.email, r: nyRapport(v, S.aid), photos: v.anonymous ? [] : MF.photos.map(p => ({ blob: p.blob, name: p.name })), at: Date.now() };
  try { const id = await sendJobb(job); Utkast.drop(); sendt(id, false); }
  catch (e) {
    if (e && (e.code === 'offline' || e.code === 'unavailable')) { try { await Ko.put(job); Utkast.drop(); S.ko = (await Ko.all()).length; sendt('', true); } catch { btn.disabled = false; btn.textContent = T('Send melding', 'Send report'); toast(T('Meldingen kunne ikke lagres på telefonen. Utkastet er tatt vare på.', 'The report could not be stored. The draft is kept.')); } }
    else { btn.disabled = false; btn.textContent = T('Send melding', 'Send report'); toast(errMsg(e) + ' ' + T('Utkastet er tatt vare på.', 'The draft is kept.')); }
  }
}
/* Sender én melding: bilder først, så saken med neste ledige nummer. Serveren sjekker tilgangen og tar vare på konfidensialiteten. */
async function sendJobb(job) {
  const bilder = [];
  for (const p of job.photos || []) { const r = await Api.upload(job.aid, p.blob, p.name); bilder.push({ ref: r.ref, name: r.name || p.name }); }
  for (let forsok = 0; forsok < 3; forsok++) {
    const g = await Api.call('modGet', { mod: 'sms', aid: job.aid }), d = g.data || {};
    if (!d || !Array.isArray(d.reports)) throw { code: 'error', message: 'SMS er ikke tatt i bruk på denne plassen ennå.' };
    const used = new Set(['reports', 'risks', 'meetings', 'revs', 'lessons', 'changes', 'works'].flatMap(k => (d[k] || []).map(x => x.id)));
    const seq = { ...(d.seq || {}) }, aar = today().slice(0, 4); let id;
    do { seq.RAP = (seq.RAP || 0) + 1; id = `RAP-${aar}-${String(seq.RAP).padStart(3, '0')}`; } while (used.has(id));
    const prop = job.r.type === 'Forbedringsforslag', stamp = new Date().toISOString().slice(0, 16);
    const nr = { id, ...job.r, source: 'Operativt personell', status: prop ? 'Evaluering' : 'Tiltak', dept: '', reporter: job.name, reporterId: job.uid, createdBy: job.uid,
      jc: { cls: '', note: '', q: {} }, capa: [], riskIds: [], inv: {}, feedback: {}, flow: [{ at: stamp, by: job.name, what: (prop ? 'Forbedringsforslag sendt til Safety Manager' : 'Rapportert') + ' fra LuBaS APP' }] };
    delete nr.aid; if (bilder.length) nr.photos = bilder; if (['A', 'B'].includes(nr.severity)) nr.significant = true;
    const patch = { v: 1, keys: { reports: { t: 'arr', id: 'id', up: [nr], rm: [], nw: [id], order: [...d.reports.map(x => x.id), id], bs: {} }, seq: { t: 'seq', v: { RAP: seq.RAP } } } };
    try { const r = await Api.call('modPatch', { mod: 'sms', aid: job.aid, patch }); if (job.aid === S.aid) { S.sms = r.data || S.sms; } return id; }
    catch (e) { if (e && e.code === 'conflict') continue; throw e; }
  }
  throw { code: 'error', message: 'Saken kunne ikke lagres. Prøv igjen.' };
}
async function sendKo() {
  if (!navigator.onLine || !S.user) return; const xs = await Ko.all(); let n = 0;
  for (const j of xs) { if (j.uid !== S.user.id) continue; try { await sendJobb(j); await Ko.del(j.key); n++; } catch (e) { if (e && (e.code === 'offline' || e.code === 'unavailable')) break; } }
  S.ko = (await Ko.all()).filter(j => j.uid === S.user.id).length;
  if (n) { toast(n === 1 ? 'Meldingen som ventet, er sendt.' : `${n} meldinger som ventet, er sendt.`); await lastPlass(); }
}
function sendt(id, ventende) {
  $('#app').innerHTML = `<header class="top"><div class="bar"><span class="lnk"></span><h1>${T('Takk', 'Thank you')}</h1><span class="sub">${esc(site().name || '')}</span></div></header>
  <main><div class="ok-big"><div class="ring">${ico(I.ok, 'var(--ok)', 36)}</div><h2 style="margin:0">${ventende ? T('Lagret på telefonen', 'Saved on the phone') : T('Meldingen er sendt', 'The report is sent')}</h2>
    <p class="hint" style="font-size:16px">${ventende ? T('Telefonen har ikke nett nå. Meldingen sendes av seg selv når du har nett.', 'The phone is offline. The report is sent by itself when you are online.') : `${esc(id)}. ` + T('Du får se status under Mine meldinger.', 'You can follow it under My reports.')}</p></div></main>
  <div class="foot"><button type="button" class="big" data-go="start">${T('Tilbake til start', 'Back to start')}</button></div>`;
  window.scrollTo(0, 0);
}

/* ---------- Ark (velg plass, tilpass startsiden) ---------- */
function ark(html, onMount) {
  const s = document.createElement('div'); s.className = 'sheet'; s.innerHTML = `<div role="dialog" aria-modal="true">${html}</div>`; document.body.appendChild(s);
  const lukk = () => s.remove(); s.addEventListener('click', e => { if (e.target === s || e.target.closest('[data-lukk]')) lukk(); });
  onMount && onMount(s.firstElementChild, lukk); (s.querySelector('button,input') || s).focus(); return lukk;
}
function profil() {
  const u = S.user;
  ark(`<h2 style="margin:0">Min profil</h2><form id="pfF" class="f" style="gap:12px">
    <div class="f"><label class="lbl" for="pfN">Navn</label><input id="pfN" name="name" class="fld" maxlength="190" autocomplete="name" value="${esc(u.name || '')}" required></div>
    <div class="f"><label class="lbl" for="pfT">Telefon</label><input id="pfT" name="phone" class="fld" maxlength="30" inputmode="tel" autocomplete="tel" placeholder="+47 900 00 000" value="${esc(u.phone || '')}"></div>
    <p class="hint">Saker og journal beholder navnet slik det var da de ble skrevet.</p>
    <button type="submit" class="big">Lagre profil</button><button type="button" class="ghost" data-lukk>Avbryt</button></form>`, (b, lukk) => {
    const f = $('#pfF', b); f.addEventListener('submit', async e => { e.preventDefault(); if (!f.reportValidity()) return;
      try { const r = await Api.call('profileSet', { name: f.elements.name.value, phone: f.elements.phone.value }); S.user = { ...S.user, ...r.user }; lukk(); toast('Profilen er lagret.'); render(); } catch (er) { toast(errMsg(er)); } });
  });
}
function velgPlass() {
  ark(`<h2 style="margin:0">Bytt landingsplass</h2>${sites().map(a => `<button type="button" class="card" data-aid="${esc(a.id)}" ${a.id === S.aid ? 'aria-current="true"' : ''}><div class="t"><strong>${esc(a.name || a.id)}</strong>${a.id === S.aid ? '<span class="chip c-muted">Valgt</span>' : ''}</div>${a.icao ? `<div class="meta">${esc(a.icao)}</div>` : ''}</button>`).join('')}<button type="button" class="ghost" data-lukk>Lukk</button>`,
    (b, lukk) => b.addEventListener('click', e => { const x = e.target.closest('[data-aid]'); if (!x) return; lukk(); byttPlass(x.dataset.aid); }));
}
function tilpass() {
  const cfg = startCfg(), row = (x, i, n) => `<li class="row" data-sid="${x.id}" style="border-top:1px solid var(--line2);padding:6px 0"><label class="chk" style="flex:1;align-items:center"><input type="checkbox" ${x.on ? 'checked' : ''}>${esc(START_W[x.id])}</label>
    <button type="button" class="ghost" data-mv="-1" ${i === 0 ? 'disabled' : ''} aria-label="Flytt opp" style="padding:0 10px">Opp</button><button type="button" class="ghost" data-mv="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Flytt ned" style="padding:0 10px">Ned</button></li>`;
  ark(`<h2 style="margin:0">Tilpass startsiden</h2><p class="hint">Status og «Venter på deg» vises alltid. Velg hva mer du vil se, og i hvilken rekkefølge. Valget gjelder også i portalen.</p>
    <ol id="stL" style="list-style:none;margin:0;padding:0">${cfg.map((x, i) => row(x, i, cfg.length)).join('')}</ol><button type="button" class="big" id="stLagre">Lagre startsiden</button><button type="button" class="ghost" data-lukk>Avbryt</button>`,
    (b, lukk) => b.addEventListener('click', async e => {
      const mv = e.target.closest('[data-mv]');
      if (mv) { const li = mv.closest('li'), d = +mv.dataset.mv; if (d < 0 && li.previousElementSibling) li.parentNode.insertBefore(li, li.previousElementSibling); else if (d > 0 && li.nextElementSibling) li.parentNode.insertBefore(li.nextElementSibling, li);
        const l = $$('#stL li', b); l.forEach((x, i) => { x.querySelector('[data-mv="-1"]').disabled = i === 0; x.querySelector('[data-mv="1"]').disabled = i === l.length - 1; }); return; }
      if (e.target.id === 'stLagre') { const v = $$('#stL li', b).map(li => ({ id: li.dataset.sid, on: li.querySelector('input').checked }));
        try { const r = await Api.call('startSet', { start: v }); S.user.start = r.start; lukk(); toast('Startsiden er lagret.'); render(); } catch (er) { toast(errMsg(er)); } }
    }));
}

/* ---------- Heli-utgaven (1.12.0): gjelder på helikopterplasser (plasstype «heli»). eitlandgruppen.no/intern/heli/ åpner den først. ---------- */
const heli = () => site().plasstype === 'heli';
let NATT = false; try { NATT = localStorage.getItem('lubas-natt') === '1'; } catch { /* ok */ }
const settNatt = () => { document.documentElement.classList.toggle('natt', NATT); const m = $('meta[name="theme-color"]'); if (m) m.content = NATT ? '#05080D' : '#0B1626'; };
const navn = () => S.user.name || S.user.email;
const vakt = () => (S.sms && S.sms.heliVakt && S.sms.heliVakt.uid) ? S.sms.heliVakt : null;
const harVakt = () => { const v = vakt(); return !!v && v.uid === S.user.id; };
const kanStatus = () => canWrite() && (isLed() || harVakt());
const fmtDT = v => { if (!v) return ''; const d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleString('nb-NO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const daysSince = d => Math.round((new Date(today() + 'T12:00:00') - new Date(d + 'T12:00:00')) / 864e5);
const nyId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* Kontrollstatus: samme regel som i SMS (lokal hyppighet foran sentral, «Settes lokalt» når den mangler). */
const ckDays = c => +c.localDays > 0 ? +c.localDays : c.intervalDays == null || c.intervalDays === '' ? null : +c.intervalDays;
function checkStatus(c) {
  const recs = [...(c.records || [])].sort((a, b) => String(a.date).localeCompare(String(b.date))), last = (recs[recs.length - 1] || {}).date || '', days = ckDays(c);
  if (days == null) return c.eventDriven ? { last, due: '', tone: 'ok', label: 'Ved behov' } : { last, due: '', tone: 'warn', label: 'Hyppighet settes lokalt' };
  const iv = Math.max(1, Math.round(days)), from = c.onb && c.onb.state === 'on' ? c.onb.from : '';
  if (!last && from && from > today()) return { last, due: from, tone: 'ok', label: 'Starter ' + fmtD(from) };
  if (!last && from) { const d0 = addDays(from, iv); if (d0 >= today()) return { last, due: d0, tone: d0 === today() ? 'warn' : 'ok', label: d0 === today() ? 'Skal gjøres i dag' : 'Ikke registrert ennå' }; }
  if (!last) return { last, due: today(), tone: 'crit', label: 'Ikke registrert' };
  const due = addDays(last, iv);
  if (due < today()) return { last, due, tone: 'crit', label: `Forfalt for ${daysSince(due)} d siden` };
  if (days < 1) { const n = recs.filter(r => r.date === today()).length, need = Math.round(1 / days); return n < need ? { last, due: today(), tone: 'warn', label: `${n} av ${need} i dag` } : { last, due: addDays(today(), 1), tone: 'ok', label: 'I rute' }; }
  const lead = iv >= 90 ? 30 : iv >= 28 ? 7 : 0;
  if (due <= addDays(today(), lead)) return { last, due, tone: 'warn', label: due === today() ? 'Skal gjøres i dag' : 'Forfaller snart' };
  return { last, due, tone: 'ok', label: 'I rute' };
}
const kontroller = () => (S.sms && S.sms.checks || []).filter(c => c.active);
const finnKontroll = re => kontroller().find(c => re.test(c.title || ''));

/* Lagring i SMS: henter siste versjon, gjør endringen og sender bare forskjellen. Serveren sjekker tilgangen. Prøver igjen ved samtidig endring. */
function diffSms(base, next) {
  base = base || {}; const keys = {}, J = JSON.stringify, idKey = a => Array.isArray(a) && a.length && a.every(x => x && typeof x === 'object' && typeof x.id === 'string') ? 'id' : null;
  for (const k of new Set([...Object.keys(base), ...Object.keys(next)])) {
    const a = base[k], b = next[k]; if (J(a) === J(b)) continue;
    if (b === undefined) { keys[k] = { t: 'set', del: true }; continue; }
    if (k === 'log' && Array.isArray(b)) { const old = new Set((a || []).map(x => J(x))); keys[k] = { t: 'log', add: b.filter(x => !old.has(J(x))) }; continue; }
    if (k === 'seq' && b && typeof b === 'object') { keys[k] = { t: 'seq', v: b }; continue; }
    if (idKey(b) && Array.isArray(a) && (!a.length || idKey(a))) {
      const am = new Map(a.map(x => [x.id, J(x)])), bm = new Set(b.map(x => x.id)), up = b.filter(x => am.get(x.id) !== J(x));
      keys[k] = { t: 'arr', id: 'id', up, rm: a.map(x => x.id).filter(x => !bm.has(x)), nw: b.filter(x => !am.has(x.id)).map(x => x.id), order: b.map(x => x.id), bs: Object.fromEntries(up.filter(x => am.has(x.id)).map(x => [x.id, JSON.parse(am.get(x.id))])) };
      continue;
    }
    keys[k] = { t: 'set', v: b };
  }
  return Object.keys(keys).length ? { v: 1, keys } : null;
}
async function lagreSms(endre, msg, ref) {
  const aid = S.aid;
  for (let n = 0; n < 3; n++) {
    const g = await Api.call('modGet', { mod: 'sms', aid }), base = g.data || {};
    if (!Array.isArray(base.reports)) throw { code: 'error', message: 'SMS er ikke tatt i bruk på denne plassen ennå.' };
    const d = JSON.parse(JSON.stringify(base)); if (endre(d) === false) return null;
    if (msg) d.log = [{ ts: new Date().toISOString().slice(0, 19), user: navn(), msg, ref: ref || '' }, ...(d.log || [])];
    const patch = diffSms(base, d); if (!patch) return null;
    try { const r = await Api.call('modPatch', { mod: 'sms', aid, patch }); if (aid === S.aid) S.sms = r.data || d; return r; }
    catch (e) { if (e && e.code === 'conflict') continue; throw e; }
  }
  throw { code: 'error', message: 'Endringen kunne ikke lagres. Prøv igjen.' };
}
const jPost = (d, kind, text, ref) => { d.journal = [{ id: 'j' + nyId(), at: new Date().toISOString(), by: navn(), kind, text, ref: ref || '' }, ...(d.journal || [])]; };
const nesteRap = d => { const used = new Set(['reports', 'risks', 'meetings', 'revs', 'lessons', 'changes', 'works'].flatMap(k => (d[k] || []).map(x => x.id))), aar = today().slice(0, 4); d.seq = { ...(d.seq || {}) }; let id;
  do { d.seq.RAP = (d.seq.RAP || 0) + 1; id = `RAP-${aar}-${String(d.seq.RAP).padStart(3, '0')}`; } while (used.has(id)); return id; };

/* Startsiden for heli: stort statuskort, vakten, fliser og «Før flyging». */
function heliStart() {
  const st = opSt(), o = OPS[st.state] || OPS.open, v = vakt(), dag = finnKontroll(/daglig/i), lys = finnKontroll(/lys/i), sek = sektorer(), stengt = sek.filter(x => !x.open).length;
  const tone = { 'c-ok': '', 'c-warn': 'warn', 'c-crit': 'crit' }[o[1]];
  const kt = c => c ? checkStatus(c) : null, kd = kt(dag), kl = kt(lys);
  const tb = (act, tittel, under, t, extra = '') => `<button type="button" class="tbtn ${t || ''}" ${act}${extra}><strong>${tittel}</strong><small>${esc(under)}</small></button>`;
  return `<div class="stcard ${tone}" id="heliStatus"><span class="meta">Status nå</span><b>${esc(o[0])}</b>${st.state !== 'open' && st.reason ? `<div>${esc(st.reason)}</div>` : ''}${st.since ? `<div class="meta">Siden ${esc(fmtDT(st.since))}${st.by ? ' · ' + esc(st.by) : ''}</div>` : ''}</div>
    <div class="card" id="heliVakt"><div class="t"><strong>${v ? 'Vakt: ' + esc(v.name) : 'Ingen har vakten'}</strong>${v ? `<span class="chip c-ok">Siden ${esc(fmtDT(v.since))}</span>` : '<span class="chip c-warn">Ledig</span>'}</div>
      ${canWrite() ? (harVakt() ? '<button type="button" class="ghost" data-act="vaktSlutt" style="align-self:flex-start">Avslutt vakten</button>' : `<button type="button" class="big" data-act="vaktStart">${v ? 'Ta over vakten' : 'Start vakten'}</button>`) : ''}</div>
    <div class="tiles">${tb('data-go="inspeksjon"', 'Daglig inspeksjon', kd ? kd.label : 'Ikke satt opp', kd ? kd.tone : '', dag ? ` data-ck="${esc(dag.id)}"` : '')}
      ${tb('data-go="inspeksjon"', 'Lys før mørke', kl ? kl.label : 'Ikke satt opp', kl ? kl.tone : '', lys ? ` data-ck="${esc(lys.id)}"` : '')}
      ${tb('data-go="sektorer"', 'Sektorer', sek.length ? (stengt ? `${stengt} av ${sek.length} stengt` : `Alle ${sek.length} åpne`) : 'Ingen registrert', sek.length ? (stengt ? 'warn' : 'ok') : '')}
      ${tb('data-act="status"', 'Sett status', kanStatus() ? 'Endre status for plassen' : 'Ledelsen eller den som har vakten', '')}</div>
    <button type="button" class="card" data-go="forflyging"><div class="t"><strong>Før flyging</strong>${ico(I.ned, 'currentColor', 18).replace('<svg', '<svg style="transform:rotate(-90deg)"')}</div><div class="meta">Status, sektorer, siste inspeksjon og vær på ett sted.</div></button>`;
}

/* Inspeksjoner: alle aktive kontroller, med frist og knapp for å registrere. */
function viewInspeksjon() {
  if (!S.sms) return '<h2>Inspeksjon</h2><p class="empty">Henter …</p>';
  const xs = kontroller().map(c => ({ c, s: checkStatus(c) })).sort((a, b) => ({ crit: 0, warn: 1, ok: 2 }[a.s.tone] - { crit: 0, warn: 1, ok: 2 }[b.s.tone]) || String(a.c.title).localeCompare(String(b.c.title), 'nb'));
  const chip = { ok: 'c-ok', warn: 'c-warn', crit: 'c-crit' };
  return `<h2>Inspeksjon</h2><p class="hint">Kontrollene for plassen. Det som haster, står først.</p>${xs.length ? xs.map(({ c, s }) => `<div class="card"><div class="t"><strong>${esc(c.title)}</strong><span class="chip ${chip[s.tone]}">${esc(s.label)}</span></div>
    <div class="meta">${s.last ? 'Sist ' + fmtD(s.last) : 'Ikke registrert'}${s.due ? ' · frist ' + fmtD(s.due) : ''}</div>${canWrite() ? `<button type="button" class="ghost" data-reg="${esc(c.id)}" style="align-self:flex-start">Registrer inspeksjon</button>` : ''}</div>`).join('') : '<p class="empty">Ingen kontroller er satt opp ennå. Det gjøres i portalen.</p>'}`;
}
function registrer(cid) {
  const c = kontroller().find(x => x.id === cid); if (!c || !canWrite()) return;
  ark(`<h2 style="margin:0">${esc(c.title)}</h2><form id="rgF" class="f" style="gap:12px">
    <div class="f"><label class="lbl" for="rgD">Dato</label><input id="rgD" name="date" type="date" class="fld" value="${today()}" max="${today()}" required></div>
    <div class="f"><span class="lbl">Resultat</span><label class="box chk"><input type="radio" name="result" value="Utført" checked>Utført uten avvik</label><label class="box chk"><input type="radio" name="result" value="Avvik">Utført med avvik</label></div>
    <div class="note warn" id="rgAv" hidden>Avviket blir en sak automatisk. Skriv hva du fant.</div>
    <div class="f"><label class="lbl" for="rgN">Merknad</label><textarea id="rgN" name="note" class="fld" rows="3"></textarea></div>
    ${c.debrief ? '<div class="f"><label class="lbl" for="rgDb">Evaluering og debrief</label><textarea id="rgDb" name="debrief" class="fld" rows="3" required></textarea></div>' : ''}
    <button type="submit" class="big">Registrer</button><button type="button" class="ghost" data-lukk>Avbryt</button></form>`, (b, lukk) => {
    const f = $('#rgF', b); f.addEventListener('change', () => { const av = f.result.value === 'Avvik'; $('#rgAv', b).hidden = !av; $('#rgN', b).required = av; });
    f.addEventListener('submit', async e => { e.preventDefault(); if (!f.reportValidity()) return; const v = Object.fromEntries(new FormData(f)), knapp = f.querySelector('[type=submit]'); knapp.disabled = true; let sak = '';
      try {
        await lagreSms(d => { const k = (d.checks || []).find(x => x.id === c.id); if (!k) throw { code: 'error', message: 'Kontrollen finnes ikke lenger.' }; k.records = k.records || [];
          const due0 = checkStatus(k).due || '', note = String(v.note || '').trim();
          k.records.push({ id: nyId().slice(-6), date: v.date, by: navn(), result: v.result === 'Utført' ? 'Utført' : 'Avvik', note, debrief: String(v.debrief || '').trim(), due: due0, onTime: !due0 || v.date <= due0 });
          if (v.result !== 'Utført') { const dep = (d.depts || []).find(x => x.id === k.dept) || null, id = nesteRap(d); sak = id;
            d.reports.push({ id, type: 'Farlig forhold/avvik', title: `Avvik ved ${String(k.title).toLowerCase()}`.slice(0, 90), desc: note || `Avvik funnet ved ${k.title} ${fmtD(v.date)}.`, area: dep && (dep.areas || [])[0] || 'other', date: v.date, time: new Date().toTimeString().slice(0, 5), location: '', immediate: '', severity: 'C', anonymous: false, significant: false,
              source: 'Kontroll', check: k.id, status: 'Tiltak', dept: dep ? dep.id : '', reporter: navn(), reporterId: S.user.id, createdBy: S.user.id, jc: { cls: '', note: '', q: {} }, capa: [], riskIds: [], inv: {}, feedback: {}, flow: [{ at: new Date().toISOString().slice(0, 16), by: navn(), what: `Avvik ved kontrollen ${k.title} (LuBaS APP)` }] }); }
          jPost(d, 'kontroll', `${k.title}: ${v.result === 'Utført' ? 'utført uten avvik' : 'utført med avvik'}`, k.id);
        }, `${c.title}: gjennomføring registrert`, c.id);
        lukk(); toast(sak ? `${c.title} er registrert. Avviket er sak ${sak}.` : `${c.title} er registrert.`); render();
      } catch (er) { knapp.disabled = false; toast(errMsg(er)); } });
  });
}

/* Sektorer: inn- og utflygingssektorer med retning, åpen eller stengt, årsak og når de sist ble inspisert. Ledelsen endrer dem. */
const sektorer = () => (S.sms && Array.isArray(S.sms.heliSektorer) ? S.sms.heliSektorer : []).filter(x => x && x.id);
function kompass(xs) {
  const R = 120, C = 140, pt = (g, r) => { const a = (g - 90) * Math.PI / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const bue = x => { const f = +x.from || 0, t0 = +x.to || 0, t = t0 <= f ? t0 + 360 : t0, [x1, y1] = pt(f, R), [x2, y2] = pt(t, R); return `M${C},${C} L${x1.toFixed(1)},${y1.toFixed(1)} A${R},${R} 0 ${t - f > 180 ? 1 : 0} 1 ${x2.toFixed(1)},${y2.toFixed(1)} Z`; };
  const mid = x => { const f = +x.from || 0, t0 = +x.to || 0, t = t0 <= f ? t0 + 360 : t0; return pt((f + t) / 2, R * .66); };
  return `<svg class="kompass" viewBox="0 0 280 280" role="img" aria-label="Sektorer: ${esc(xs.map(x => `${x.name} ${x.open ? 'åpen' : 'stengt'}`).join(', ') || 'ingen')}">
    <circle cx="${C}" cy="${C}" r="${R}" fill="var(--surface)" stroke="var(--line)" stroke-width="2"/>
    ${xs.map(x => `<path d="${bue(x)}" fill="${x.open ? 'var(--ok)' : 'var(--crit)'}" fill-opacity=".28" stroke="${x.open ? 'var(--ok)' : 'var(--crit)'}" stroke-width="2"/>`).join('')}
    ${xs.map(x => { const [mx, my] = mid(x); return `<text x="${mx.toFixed(1)}" y="${my.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="13" font-weight="700" fill="var(--fg)">${esc(String(x.name).slice(0, 10))}</text>`; }).join('')}
    ${[['N', 0], ['Ø', 90], ['S', 180], ['V', 270]].map(([l, g]) => { const [x, y] = pt(g, R + 12); return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="13" font-weight="700" fill="var(--muted)">${l}</text>`; }).join('')}
    <circle cx="${C}" cy="${C}" r="5" fill="var(--fg)"/></svg>`;
}
function viewSektorer() {
  if (!S.sms) return '<h2>Sektorer</h2><p class="empty">Henter …</p>';
  const xs = sektorer(), led = canWrite() && isLed();
  return `<h2>Sektorer</h2>${kompass(xs)}${xs.length ? xs.map(x => `<div class="card"><div class="t"><strong>${esc(x.name)} · ${esc(String(x.from).padStart(3, '0'))}°–${esc(String(x.to).padStart(3, '0'))}°</strong><span class="chip ${x.open ? 'c-ok' : 'c-crit'}">${x.open ? 'Åpen' : 'Stengt'}</span></div>
      ${!x.open && x.reason ? `<div>${esc(x.reason)}${x.until ? ' · til ' + fmtD(x.until) : ''}</div>` : ''}<div class="meta">${x.inspected ? 'Inspisert ' + fmtD(x.inspected) : 'Ikke inspisert'}</div>
      ${led ? `<button type="button" class="ghost" data-sek="${esc(x.id)}" style="align-self:flex-start">Endre sektor</button>` : ''}</div>`).join('') : '<p class="empty">Ingen sektorer er registrert.</p>'}
    ${led ? '<button type="button" class="ghost" data-sek="" style="align-self:flex-start">Legg til sektor</button>' : '<p class="hint">Ledelsen endrer sektorene.</p>'}`;
}
function endreSektor(id) {
  if (!canWrite() || !isLed()) return;
  const x = sektorer().find(s => s.id === id) || { id: '', name: '', from: '', to: '', open: true, reason: '', until: '', inspected: '' };
  ark(`<h2 style="margin:0">${x.id ? 'Endre sektor' : 'Ny sektor'}</h2><form id="skF" class="f" style="gap:12px">
    <div class="f"><label class="lbl" for="skN">Navn</label><input id="skN" name="name" class="fld" value="${esc(x.name)}" maxlength="40" required></div>
    <div class="row"><div class="f" style="flex:1"><label class="lbl" for="skFr">Fra (grader)</label><input id="skFr" name="from" type="number" min="0" max="359" class="fld" value="${esc(x.from)}" required></div>
      <div class="f" style="flex:1"><label class="lbl" for="skTi">Til (grader)</label><input id="skTi" name="to" type="number" min="0" max="360" class="fld" value="${esc(x.to)}" required></div></div>
    <label class="box chk"><input type="checkbox" name="open" id="skO" ${x.open ? 'checked' : ''}>Sektoren er åpen</label>
    <div class="f" id="skSt"><label class="lbl" for="skR">Årsak til stengt</label><input id="skR" name="reason" class="fld" value="${esc(x.reason || '')}"><label class="lbl" for="skU">Stengt til</label><input id="skU" name="until" type="date" class="fld" value="${esc(x.until || '')}"></div>
    <div class="f"><label class="lbl" for="skI">Sist inspisert</label><input id="skI" name="inspected" type="date" class="fld" value="${esc(x.inspected || '')}" max="${today()}"></div>
    <button type="submit" class="big">Lagre sektor</button>${x.id ? '<button type="button" class="ghost" id="skDel" style="color:var(--crit)">Fjern sektoren</button>' : ''}<button type="button" class="ghost" data-lukk>Avbryt</button></form>`, (b, lukk) => {
    const f = $('#skF', b), vis = () => { $('#skSt', b).hidden = f.open.checked; $('#skR', b).required = !f.open.checked; }; f.open.addEventListener('change', vis); vis();
    const lagre = async (fjern) => { const v = Object.fromEntries(new FormData(f)), ny = { id: x.id || 's' + nyId(), name: String(v.name || '').trim(), from: Math.max(0, Math.min(359, Math.round(+v.from || 0))), to: Math.max(0, Math.min(360, Math.round(+v.to || 0))) % 360, open: !!v.open, reason: v.open ? '' : String(v.reason || '').trim(), until: v.open ? '' : (v.until || ''), inspected: v.inspected || '' };
      try { await lagreSms(d => { const l = Array.isArray(d.heliSektorer) ? d.heliSektorer : []; const i = l.findIndex(s => s.id === ny.id);
          if (fjern) { if (i >= 0) l.splice(i, 1); } else if (i >= 0) l[i] = ny; else l.push(ny); d.heliSektorer = l;
          jPost(d, 'sektor', fjern ? `Sektor ${x.name} er fjernet` : `Sektor ${ny.name} (${ny.from}°–${ny.to}°): ${ny.open ? 'åpen' : 'stengt. ' + ny.reason}`, ny.id); }, fjern ? `Sektor ${x.name} fjernet` : `Sektor ${ny.name} lagret`, ny.id);
        lukk(); toast(fjern ? 'Sektoren er fjernet.' : 'Sektoren er lagret.'); render(); } catch (er) { toast(errMsg(er)); } };
    f.addEventListener('submit', e => { e.preventDefault(); if (f.reportValidity()) lagre(false); });
    const del = $('#skDel', b); if (del) del.addEventListener('click', () => lagre(true));
  });
}

/* Før flyging: alt på ett sted. LuBaS gir aldri klarering. */
function viewForFlyging() {
  if (!S.sms) return '<h2>Før flyging</h2><p class="empty">Henter …</p>';
  const st = opSt(), o = OPS[st.state] || OPS.open, xs = sektorer(), dag = finnKontroll(/daglig/i);
  const siste = kontroller().flatMap(c => (c.records || []).map(r => ({ c, r }))).sort((a, b) => String(b.r.date).localeCompare(String(a.r.date)))[0];
  return `<h2>Før flyging</h2><div class="disclaim">LuBaS gir aldri klarering. Fartøysjefen avgjør.</div>
    <div class="card"><div class="t"><strong>Status</strong><span class="chip ${o[1]}"><i></i>${esc(o[0])}</span></div>${st.state !== 'open' && st.reason ? `<div>${esc(st.reason)}</div>` : ''}${vakt() ? `<div class="meta">Vakt: ${esc(vakt().name)}</div>` : ''}</div>
    <div class="card"><strong>Sektorer</strong>${xs.length ? xs.map(x => `<div class="t"><span>${esc(x.name)} ${esc(String(x.from).padStart(3, '0'))}°–${esc(String(x.to).padStart(3, '0'))}°</span><span class="chip ${x.open ? 'c-ok' : 'c-crit'}">${x.open ? 'Åpen' : 'Stengt' + (x.reason ? ': ' + esc(x.reason) : '')}</span></div>`).join('') : '<p class="empty">Ingen sektorer registrert.</p>'}</div>
    <div class="card"><strong>Siste inspeksjon</strong>${siste ? `<div>${esc(siste.c.title)} · ${fmtD(siste.r.date)}${siste.r.by ? ' · ' + esc(siste.r.by) : ''}</div><div class="meta">${esc(siste.r.result || '')}${siste.r.note ? ' · ' + esc(siste.r.note) : ''}</div>` : '<p class="empty">Ingen inspeksjon registrert.</p>'}
      ${dag ? `<div class="meta">Daglig inspeksjon: ${esc(checkStatus(dag).label)}</div>` : ''}</div>
    ${wVaer()}`;
}

/* Status for plassen: ledelsen eller den som har vakten. Journalen får en innførsel. */
function settStatus() {
  if (!kanStatus()) return toast('Bare ledelsen eller den som har vakten, kan endre status.');
  const cur = opSt().state;
  ark(`<h2 style="margin:0">Status for plassen</h2><p class="hint">Nå: ${esc((OPS[cur] || OPS.open)[0])}</p><form id="opF" class="f" style="gap:12px">
    <div class="f">${Object.entries(OPS).map(([k, v]) => `<label class="box chk"><input type="radio" name="state" value="${k}" ${k === (cur === 'open' ? 'limited' : 'open') ? 'checked' : ''}>${esc(v[0])}</label>`).join('')}</div>
    <div class="f" id="opR"><label class="lbl" for="opRe">Årsak</label><textarea id="opRe" name="reason" class="fld" rows="2" placeholder="Hvilke restriksjoner, eller hvorfor plassen er stengt"></textarea></div>
    <div class="f" id="opO"><label class="lbl" for="opIn">Undersøkelse</label><textarea id="opIn" name="inv" class="fld" rows="2" placeholder="Hva er undersøkt før plassen settes i drift igjen?"></textarea><label class="lbl" for="opAc">Tiltak</label><textarea id="opAc" name="act" class="fld" rows="2"></textarea></div>
    <button type="submit" class="big">Lagre status</button><button type="button" class="ghost" data-lukk>Avbryt</button></form>`, (b, lukk) => {
    const f = $('#opF', b), mode = () => { const op = f.state.value === 'open', fra = cur !== 'open'; $('#opR', b).hidden = op; $('#opO', b).hidden = !(op && fra); $('#opRe', b).required = !op; $('#opIn', b).required = op && fra; $('#opAc', b).required = op && fra; };
    f.addEventListener('change', mode); mode();
    f.addEventListener('submit', async e => { e.preventDefault(); if (!f.reportValidity()) return; const v = Object.fromEntries(new FormData(f));
      if (v.state === 'open' && cur === 'open') return toast('Plassen er allerede i drift.');
      try { await lagreSms(d => { const prev = (d.opStatus || { state: 'open' }).state, reason = String(v.reason || '').trim(), inv = String(v.inv || '').trim(), act = String(v.act || '').trim();
          d.opStatus = { state: v.state, reason: v.state === 'open' ? '' : reason, since: new Date().toISOString(), by: navn(), src: null, ...(v.state === 'open' && prev !== 'open' ? { inv, act } : {}) };
          jPost(d, 'status', v.state === 'open' ? `I drift${prev !== 'open' ? `. Undersøkelse: ${inv}. Tiltak: ${act}` : ''}` : `${OPS[v.state][0]}: ${reason}`, ''); }, 'Status for landingsplassen: ' + OPS[v.state][0]);
        lukk(); toast('Status er lagret.'); render(); } catch (er) { toast(errMsg(er)); } });
  });
}
async function vaktEndre(start) {
  try { await lagreSms(d => { const for0 = d.heliVakt && d.heliVakt.uid ? d.heliVakt : null;
      if (start) { d.heliVakt = { uid: S.user.id, name: navn(), since: new Date().toISOString() }; jPost(d, 'vakt', for0 && for0.uid !== S.user.id ? `${navn()} tok over vakten fra ${for0.name}` : `${navn()} startet vakten`, ''); }
      else { if (!for0 || for0.uid !== S.user.id) return false; d.heliVakt = { uid: '', name: '', since: '' }; jPost(d, 'vakt', `${navn()} avsluttet vakten`, ''); } }, start ? 'Vakten er startet' : 'Vakten er avsluttet');
    toast(start ? 'Du har vakten.' : 'Vakten er avsluttet.'); render(); } catch (er) { toast(errMsg(er)); }
}

/* ---------- Data ---------- */
async function lastPlass() {
  if (!S.aid) return; S.loading = true; S.msg = ''; const aid = S.aid;
  try { const g = await Api.call('modGet', { mod: 'sms', aid }); if (aid !== S.aid) return; S.sms = g.data && typeof g.data === 'object' && Object.keys(g.data).length ? g.data : null; if (!S.sms) S.msg = 'SMS er ikke tatt i bruk på denne plassen ennå.'; }
  catch (e) { S.msg = errMsg(e); }
  S.loading = false; render();
  const t = today();
  Api.call('myCalendar', { from: addDays(t, -365), to: addDays(t, 60) }).then(c => { S.cal = c || []; render(); }).catch(() => { S.cal = []; });
  S.weather = null; Api.call('weather', { aid }).then(w => { if (aid === S.aid) { S.weather = w; render(); } }).catch(() => { S.weather = { feil: 'Været kunne ikke hentes.' }; });
  S.docs = null;
}
async function lastDok() {
  if (S.docs) return; try { const g = await Api.call('modGet', { mod: 'adm', aid: S.aid }); const d = g.data; S.docs = d && Array.isArray(d.docs) ? d.docs : false; } catch { S.docs = false; } render();
}
async function byttPlass(aid) {
  if (!S.airports[aid] || aid === S.aid) return; S.aid = aid; S.sms = null; S.cal = S.cal; try { localStorage.setItem('lubas-app-plass', aid); } catch { /* ok */ }
  S.view = 'start'; render(); await lastPlass();
}

/* ---------- Innlogging ---------- */
/* epost: det brukeren skrev sist. Det står igjen etter en feil, og vises i feilmeldingen så en skrivefeil er lett å se (1.15.0). */
function loginSide(stage, msg, epost = '') {
  const totp = stage === 'totp';
  $('#app').innerHTML = `<div class="login"><img src="${LOGO}" alt="LuBaS"><h1 style="margin:0;font:700 28px/1.1 var(--fd)">${totp ? 'Tofaktorkode' : 'Logg inn i LuBaS'}</h1>
    ${msg ? `<div class="err" role="alert">${esc(msg)}</div>` : ''}
    <form id="lg" class="f" style="gap:14px">${totp ? `<div class="f"><label class="lbl" for="lgC">Koden fra autentiseringsappen</label><input id="lgC" name="code" class="fld" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" maxlength="8" required></div>`
      : `<div class="f"><label class="lbl" for="lgE">E-post</label><input id="lgE" name="email" type="email" class="fld" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(epost)}" required></div><div class="f"><label class="lbl" for="lgP">Passord</label><input id="lgP" name="password" type="password" class="fld" autocomplete="current-password" required></div>`}
      <button class="big" type="submit">${totp ? 'Bekreft kode' : 'Logg inn'}</button></form>
    <p class="hint">Første innlogging, nytt passord eller ny tofaktor gjøres i <a href="../index.php">portalen</a>.</p></div>`;
  $('#lg').addEventListener('submit', async e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)), b = e.target.querySelector('button'); b.disabled = true;
    try { if (totp) await Api.call('totp', { code: String(v.code).replace(/\s/g, '') }); else await Api.call('login', { email: v.email, password: v.password }); await boot(); }
    catch (er) { const ep = totp ? '' : String(v.email || '').trim();
      loginSide(totp ? 'totp' : 'ute', !totp && er && er.code === 'login' ? `Feil e-post eller passord. Du skrev e-posten ${ep}. Sjekk at den er stavet riktig, og at Caps Lock er av.` : errMsg(er), ep); } });
  setTimeout(() => { const i = epost ? $('#lgP') : $('#lg input'); if (i) i.focus(); }, 30);
}
async function boot() {
  let st; try { st = await Api.status(); } catch (e) { $('#app').innerHTML = `<div class="login"><img src="${LOGO}" alt="LuBaS"><div class="err">${esc(errMsg(e))}</div><button class="big" type="button" data-act="retry">Prøv igjen</button></div>`; return; }
  if (st.stage === 'ute' || !st.stage) return loginSide('ute');
  if (st.stage === 'totp') return loginSide('totp');
  if (st.stage !== 'ok') { $('#app').innerHTML = `<div class="login"><img src="${LOGO}" alt="LuBaS"><h1 style="margin:0;font:700 28px/1.1 var(--fd)">Fullfør i portalen</h1><p>Du må sette opp tofaktor eller lage nytt passord først. Det gjør du i portalen. Kom tilbake hit etterpå.</p><a class="big" href="../index.php">Åpne portalen</a></div>`; return; }
  const r = await Api.call('start');
  S.user = r.user; S.airports = r.airports || {};
  if (S.user.role === 'admin') { $('#app').innerHTML = `<div class="login"><img src="${LOGO}" alt="LuBaS"><h1 style="margin:0;font:700 28px/1.1 var(--fd)">Master Admin bruker portalen</h1><p>Appen er for dem som jobber på en landingsplass. Master Admin har ikke innsyn i innholdet.</p><a class="big" href="../index.php">Åpne portalen</a><button type="button" class="ghost" data-act="logout">Logg ut</button></div>`; return; }
  let lagret = ''; try { lagret = localStorage.getItem('lubas-app-plass') || ''; } catch { /* ok */ }
  const ss = sites(), hs = HELI_HOST ? ss.filter(a => a.plasstype === 'heli') : ss; S.aid = S.airports[lagret] && !S.airports[lagret].archived && (!HELI_HOST || !hs.length || S.airports[lagret].plasstype === 'heli') ? lagret : ((hs[0] || ss[0]) || {}).id || '';
  if (!S.aid) { $('#app').innerHTML = `<div class="login"><img src="${LOGO}" alt="LuBaS"><p>Du har ikke tilgang til noen landingsplass ennå. Spør Safety Manager.</p><button type="button" class="ghost" data-act="logout">Logg ut</button></div>`; return; }
  S.ko = (await Ko.all()).filter(j => j.uid === S.user.id).length;
  render(); await lastPlass(); sendKo();
}
const App = { lost() { S.user = null; loginSide('ute', 'Du er logget ut. Logg inn igjen.'); } };

/* ---------- Hendelser ---------- */
document.addEventListener('click', async e => {
  const go = e.target.closest('[data-go]'); if (go) { S.view = go.dataset.go; render(); window.scrollTo(0, 0); if (S.view === 'dok') lastDok(); return; }
  const doc = e.target.closest('[data-doc]'); if (doc) { const d = (S.docs || []).find(x => x.id === doc.dataset.doc); const l = d ? (d.versions || []).filter(v => !v.status || v.status === 'Godkjent') : []; const v = l[l.length - 1];
    if (!v || !v.file) return toast('Dokumentet har ingen fil. Åpne det i portalen.');
    try { const f = await Api.download(S.aid, v.file.ref || v.file); const u = URL.createObjectURL(f); const a = document.createElement('a'); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (er) { toast(errMsg(er)); } return; }
  const rg = e.target.closest('[data-reg]'); if (rg) return registrer(rg.dataset.reg);
  const sk = e.target.closest('[data-sek]'); if (sk) return endreSektor(sk.dataset.sek);
  const a = e.target.closest('[data-act]'); if (!a) return; const act = a.dataset.act;
  if (act === 'meld') return meldFra([]);
  if (act === 'avbryt') { render(); return; }
  if (act === 'send') return sendMeld();
  if (act === 'forkast') { Utkast.drop(); MF = null; return meldFra([]); }
  if (act === 'lang') { const v = Object.fromEntries(new FormData($('#mf'))); v.anonymous = !!v.anonymous; Utkast.put(v); EN = !EN; try { localStorage.setItem('lubas-spraak', EN ? 'en' : 'nb'); } catch { /* ok */ } meldFra(MF ? MF.photos : []); return; }
  if (act === 'spraak') { EN = !EN; try { localStorage.setItem('lubas-spraak', EN ? 'en' : 'nb'); } catch { /* ok */ } return render(); }
  if (act === 'pos') { if (!navigator.geolocation) return toast(T('Posisjon er ikke tilgjengelig.', 'Location is not available.'));
    navigator.geolocation.getCurrentPosition(p => { const i = $('#mfLoc'); if (i) { i.value = (i.value ? i.value + ' · ' : '') + p.coords.latitude.toFixed(5) + ', ' + p.coords.longitude.toFixed(5); i.dispatchEvent(new Event('input', { bubbles: true })); } },
      () => toast(T('Fikk ikke posisjonen.', 'Could not get the location.')), { enableHighAccuracy: true, timeout: 10000 }); return; }
  if (act === 'pickSite') return velgPlass();
  if (act === 'profil') return profil();
  if (act === 'tilpass') return tilpass();
  if (act === 'mailPref') { const t = a.dataset.t, on = (S.user.mailPrefs || {})[t] === false; try { const r = await Api.call('mailPrefsSet', { prefs: { [t]: on } }); S.user.mailPrefs = r.mailPrefs; S.user.mailNotify = r.mailNotify; render(); } catch (er) { toast(errMsg(er)); } return; }
  if (act === 'mailNotify') { const on = S.user.mailNotify === false; try { const r = await Api.call('mailNotifySet', { on }); S.user.mailNotify = r.mailNotify; render(); } catch (er) { toast(errMsg(er)); } return; }
  if (act === 'logout') { try { await Api.call('logout'); } catch { /* ok */ } S.user = null; S.sms = null; return loginSide('ute'); }
  if (act === 'retry') return boot();
  if (act === 'status') return settStatus();
  if (act === 'vaktStart') return vaktEndre(true);
  if (act === 'vaktSlutt') return vaktEndre(false);
  if (act === 'natt') { NATT = !NATT; try { localStorage.setItem('lubas-natt', NATT ? '1' : '0'); } catch { /* ok */ } settNatt(); return render(); }
});
window.addEventListener('online', () => sendKo());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.user) sendKo(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* appen virker uten */ });
settNatt();
boot();
