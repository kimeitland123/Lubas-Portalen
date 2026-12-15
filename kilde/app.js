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
  /* 1.100.0: opplæringsvideo til et kapittel i veiledningen. */
  async video(id) {
    let res; try { res = await fetch(this.url(), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-LPP-CSRF': this.csrf }, body: JSON.stringify({ f: 'veiledningVideo', a: { id } }) }); }
    catch { throw { code: 'offline', message: 'Ingen nettforbindelse.' }; }
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw { code: j.code || 'error', message: j.message || 'Videoen kunne ikke hentes.' }; }
    return res.blob();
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
  drop() { try { localStorage.removeItem(this.key()); } catch { /* ok */ } },
  /* 1.107.0: utkastene ligger ukryptert på telefonen. nokler(uid) gir brukerens utkast på alle plasser. rydd() fjerner utkast som er for gamle til å vises. */
  nokler(uid) { const ut = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('lubas-app-utkast-') && (!uid || k.endsWith('-' + uid))) ut.push(k); } } catch { /* ok */ } return ut; },
  mine(uid) { return this.nokler(uid).filter(k => { try { const d = JSON.parse(localStorage.getItem(k) || 'null'); return !!d && Date.now() - d.at < UTKAST_DAGER * 864e5; } catch { return false; } }); },
  rydd() { this.nokler('').forEach(k => { let d = null; try { d = JSON.parse(localStorage.getItem(k) || 'null'); } catch { /* ødelagt */ } if (!d || !(Date.now() - d.at < UTKAST_DAGER * 864e5)) { try { localStorage.removeItem(k); } catch { /* ok */ } } }); },
  slettAlle(uid) { this.nokler(uid).forEach(k => { try { localStorage.removeItem(k); } catch { /* ok */ } }); }
};

/* ---------- Tilstand ---------- */
const S = { user: null, airports: {}, staff: {}, meta: {}, aid: '', sms: null, smsVer: null, ver: '', view: 'start', cal: null, docs: null, weather: null, ko: 0, msg: '', loading: false };
/* Samme liste som Skrivetilgang::LED_FUNK på serveren (rollemodellen 14.12.2026). */
const FUNC_LED = ['smgr', 'lpsjef', 'am', 'cmm', 'ops', 'mnt', 'lpt', 'el', 'lbr'];
const FUNC_ROLLE = { smgr: 'c-sm', lpsjef: 'c-lps', am: 'c-am', cmm: 'c-cmm', ops: 'c-ops', mnt: 'c-mnt', trm: 'c-trm', lpt: 'c-lpt', el: 'c-el', lbr: 'c-lbr' };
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
  oppd: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
  start: '<path d="M3 11l9-7 9 7v9H3z"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/>',
  mer: '<path d="M4 6h16M4 12h16M4 18h16"/>', pluss: '<path d="M12 5v14M5 12h14"/>', ned: '<path d="M6 9l6 6 6-6"/>', kamera: '<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  pos: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', ok: '<path d="M5 12l5 5 9-10"/>', sky: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 18z"/>'
};

/* ---------- Tekst på engelsk i «Meld fra» (stored values stay Norwegian) ---------- */
let EN = false; try { EN = localStorage.getItem('lubas-spraak') === 'en'; } catch { /* ok */ }
const T = (nb, en) => EN ? en : nb;
const TYPER = [['Hendelse', 'Occurrence'], ['Nestenulykke', 'Near miss'], ['Farlig forhold/avvik', 'Hazard / non-conformity'], ['Forbedringsforslag', 'Improvement proposal']];
/* 1.99.1 (Liam 14.12.2026): «Meld fra» i appen krever det samme som i portalen: tittel, fagområde, dato, beskrivelse og alvorlighet. Bilde og resten er valgfritt.
   Fagområdene er de samme som i SMS: plassens egen liste, ellers listen fra Driftsadministrator, ellers standarden. Saken går til avdelingen som har fagområdet. */
const OMRADER_STD = [['surf', 'Bevegelsesområdet'], ['winter', 'Vinterdrift'], ['wild', 'Fugl og vilt'], ['obst', 'Hinder'], ['light', 'Plassbelysning og strøm'], ['infra', 'Dekker, bygg og infrastruktur'],
  ['atc', 'Lufttrafikktjeneste'], ['cns', 'Navigasjon og overvåking'], ['cfr', 'Brann og redning'], ['apron', 'Oppstillingsplass og bakketjenester'], ['fuel', 'Tanking og drivstoff'], ['sec', 'Sikring og adgang'],
  ['contract', 'Anleggsarbeid og kontraktert aktivitet'], ['other', 'Annet / usikker']];
const omrader = () => { const lok = S.sms && Array.isArray(S.sms.atmLocal) && S.sms.atmLocal.length ? S.sms.atmLocal : null, m = ((S.meta || {}).smsmaster || {}).atm;
  return (lok || (Array.isArray(m) && m.length ? m : OMRADER_STD)).filter(a => Array.isArray(a) && a[0] && !a[3] && a[0] !== 'rag').map(a => [String(a[0]), String(a[1] || a[0])]); };
/* Alvorlighet A–E med navnene fra plassens risikomatrise, som i portalen. Den som melder, gir sin vurdering. Safety Manager kan endre den. */
const ALV = { LF: ['Svært alvorlig', 'Alvorlig', 'Moderat', 'Mindre', 'Ubetydelig'], TRE: ['Katastrofal', 'Alvorlig', 'Moderat', 'Mindre', 'Ubetydelig'], ICAO: ['Katastrofal', 'Farlig', 'Betydelig', 'Mindre', 'Ubetydelig'] };
const alvorligheter = () => { const sk = ((S.sms || {}).matrix || {}).scale, n = ALV[sk === 'A' + 'ATMP' ? 'TRE' : sk] || ALV.ICAO; return 'ABCDE'.split('').map((k, i) => [k, `${k} – ${n[i]}`]); };
const avdFor = (d, omr) => omr ? ((d && d.depts) || []).find(x => (x.areas || []).includes(omr)) || null : null;

/* ---------- Visning ---------- */
let toastT;
function toast(m) { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500); }
const errMsg = e => (e && e.message) || 'Noe gikk galt.';

function header() {
  const st = opSt(), o = OPS[st.state] || OPS.open, flere = sites().length > 1;
  return `<header class="top"><div class="top-row"><img src="${LOGO}" alt="LuBaS">
    ${heli() ? '<span class="heli-tag">Heli</span>' : ''}<button type="button" class="site" data-act="pickSite" ${flere ? '' : 'disabled'} aria-label="${flere ? 'Bytt landingsplass. Nå: ' : 'Landingsplass: '}${esc(site().name || S.aid)}"><span>${esc(site().name || S.aid)}</span>${flere ? ico(I.ned, '#C9CED4', 14) : ''}</button>
    <button type="button" class="oppd" data-act="oppdater" aria-label="Oppdater" title="Oppdater">${ico(I.oppd, '#C9CED4', 20)}</button>
    <button type="button" class="me" data-go="mer" aria-label="Min side: ${esc(S.user.name || '')}">${esc(initials(S.user.name || S.user.email))}</button></div>
    ${S.sms ? `<span class="chip ${o[1]}"><i></i>${esc(o[0])}${st.state !== 'open' && st.reason ? ' · ' + esc(st.reason) : ''}</span>` : ''}</header>`;
}
function footer() {
  const tab = (v, l, p) => `<button type="button" class="tab" data-go="${v}" ${S.view === v ? 'aria-current="page"' : ''}>${ico(p)}${l}</button>`;
  return `<div class="foot">${canWrite() ? `<button type="button" class="big" data-act="meld">${ico(I.pluss, 'var(--accent)')}Meld fra</button>` : ''}
    <nav class="tabs" aria-label="Hovedmeny">${tab('start', 'Start', I.start)}${tab('inspeksjon', 'Inspeksjon', I.ok)}${tab('kalender', 'Kalender', I.cal)}${tab('dok', 'Dokumenter', I.doc)}${tab('mer', 'Mer', I.mer)}</nav></div>`;
}
function render() {
  if (!S.user) return;
  const v = { start: viewStart, kalender: viewKalender, dok: viewDok, mer: viewMer, inspeksjon: viewInspeksjon, sektorer: viewSektorer, forflyging: viewForFlyging, hjelp: viewHjelp, opplaering: viewOpplaering }[S.view] || viewStart;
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
  const t = today(), xs = calHere().filter(x => x.date > t && x.date <= addDays(t, 14));
  return `<h2>Kalender · neste 14 dager</h2>${xs.length ? xs.map(calCard).join('') : '<p class="empty">Ingenting de neste 14 dagene.</p>'}`;
}
function wMeldinger() {
  const xs = mineRapporter().filter(r => r.status !== 'Lukket'), q = S.ko;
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
  const W = { vaer: wVaer, kalender: wKalender, meldinger: wMeldinger, inspeksjon: wInspeksjon, ledelse: wLedelse };
  return (u && canWrite() ? `<button type="button" class="note" data-act="meld" style="border:0;text-align:left;cursor:pointer">${ico(I.doc, '#1D3447', 18)}Du har et utkast fra ${fmtD(new Date(u.at).toISOString())}. Trykk for å fortsette.</button>` : '')
    + (heli() ? heliStart() : '')
    + wlHtml()
    + oplStartNote()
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
    ${heli() ? `<h2 class="gh">Heli</h2><div class="grp"><button type="button" class="ln" data-act="natt" role="switch" aria-checked="${NATT}">Nattmodus<div class="sw ${NATT ? '' : 'off'}"></div></button><button type="button" class="ln" data-go="sektorer">Sektorer</button></div>` : ''}
    <h2 class="gh">Konto</h2><div class="grp"><button type="button" class="ln" data-act="spraak">Språk i «Meld fra»<span>${EN ? 'English' : 'Norsk'}</span></button><a class="ln" href="../index.php">Åpne hele portalen<span>Bytt passord</span></a></div>
    <h2 class="gh">Hjelp</h2><div class="grp"><button type="button" class="ln" data-go="opplaering">Opplæring<span>${OPL.data && OPL.aid === S.aid ? (Opplaering.igjen(OPL.data) ? Opplaering.igjen(OPL.data) + ' igjen' : 'Fullført') : 'Video og kontrollspørsmål'}</span></button><button type="button" class="ln" data-go="hjelp">Veiledning<span>Søk og opplæringsvideo</span></button><button type="button" class="ln red" data-act="logout">Logg ut</button></div>
    <p class="hint" style="margin-top:12px">LuBaS APP __VER__</p>`;
}

/* ---------- Opplæring i styringssystemet (1.103.0): samme opplæring som i portalen, med kvittering som registreres som kanal «app».
   Serveren velger modulene for rollene og plassprofilen og retter kontrollspørsmålene. ---------- */
const OPL = { aid: '', data: null, feil: '', aktiv: '', svar: {}, galt: [], sender: false };
const OPL_UI = { knapp: 'ghost', hoved: 'big opl-hoved', kort: 'card', chip: (t, tone) => `<span class="chip ${tone === 'ok' ? 'c-ok' : tone === 'crit' ? 'c-crit' : tone === 'warn' ? 'c-warn' : 'c-muted'}"><i></i>${esc(t)}</span>` };
async function lastOpl() {
  try { OPL.data = await Api.call('oplMine', { aid: S.aid }); OPL.aid = S.aid; OPL.feil = ''; } catch (e) { OPL.feil = errMsg(e); }
  if (S.view === 'opplaering' || S.view === 'start' || S.view === 'mer') render();
}
function oplStartNote() {
  if (OPL.aid !== S.aid) { if (!OPL.henter) { OPL.henter = true; setTimeout(() => lastOpl().finally(() => { OPL.henter = false; }), 0); } return ''; }
  const n = OPL.data ? Opplaering.igjen(OPL.data) : 0;
  return n ? `<button type="button" class="note warn" data-go="opplaering" style="border:0;text-align:left;cursor:pointer;width:100%">${ico(I.doc, '#5C3B00', 18)}Du har ${n} ${n === 1 ? 'opplæring' : 'opplæringer'} igjen. Trykk for å ta ${n === 1 ? 'den' : 'dem'}.</button>` : '';
}
function viewOpplaering() {
  if (OPL.aid !== S.aid || !OPL.data) return `<h2>Opplæring</h2>${OPL.feil ? `<p class="empty">${esc(OPL.feil)}</p>` : '<p class="empty">Henter …</p>'}`;
  const m = OPL.aktiv && OPL.data.moduler.find(x => x.id === OPL.aktiv);
  if (m) return `<h2>${esc(m.tittel)}</h2><div class="opl">${Opplaering.skjema(m, OPL_UI, OPL.galt, OPL.svar)}</div>`;
  return `<h2>Opplæring</h2><p class="hint">Se videoen eller les kapitlet, og svar på kontrollspørsmålene. Bestått opplæring registreres med kvittering og teller som kompetanse.</p>
    <div class="opl">${Opplaering.liste(OPL.data, OPL_UI, { kapittel: kap => Veiledning.lastet() && Veiledning.guider().some(g => g.kapitler.some(c => c.id === kap)) })}</div>`;
}
document.addEventListener('change', e => { const t = e.target; if (t && t.matches && t.matches('#oplSkjema input[type=radio]')) OPL.svar[t.name] = Number(t.value); });
async function oplHandling(act, el) {
  if (act === 'oplStart') { OPL.aktiv = el.dataset.id; OPL.svar = {}; OPL.galt = []; render(); return window.scrollTo(0, 0); }
  if (act === 'oplAvbryt') { OPL.aktiv = ''; return render(); }
  if (act === 'oplKapittel') { const kap = el.dataset.kap, g = Veiledning.guider().find(x => x.kapitler.some(c => c.id === kap)); if (!g) return; S.view = 'hjelp'; HJ.guide = g.id; render(); return hjGaTil(g.id, kap); }
  if (act === 'oplKvittering') { try { const k = await Api.call('oplKvittering', { id: el.dataset.id }); if (!Opplaering.skrivUt(Opplaering.kvitteringDok(k, LOGO))) toast('Telefonen blokkerte kvitteringen. Åpne den i portalen.'); } catch (e) { toast(errMsg(e)); } return; }
  if (act === 'oplVideo') {
    const kap = el.dataset.kap, m = OPL.data.moduler.find(x => x.id === OPL.aktiv) || OPL.data.moduler.find(x => x.kapittel === kap) || {};
    const boks = el.closest('.opl-video') || (el.closest('.opl-modul') || document).querySelector('.opl-video'); if (!boks) return;
    el.disabled = true; el.textContent = 'Henter videoen …';
    try {
      let blob; if (m.videoRef) blob = await Api.download(S.aid, m.videoRef);
      else blob = await Api.video(kap);
      boks.innerHTML = `<video controls autoplay playsinline preload="auto" src="${URL.createObjectURL(blob)}" aria-label="Opplæringsvideo" style="width:100%;border-radius:12px;background:#000"></video>`;
    } catch (e) { el.disabled = false; el.textContent = 'Se videoen'; toast(errMsg(e)); }
    return;
  }
  if (act === 'oplSend') {
    const m = OPL.data.moduler.find(x => x.id === OPL.aktiv), f = $('#oplSkjema'); if (!m || !f || OPL.sender) return;
    const svar = Opplaering.svar(f, m); if (!svar) return toast('Svar på alle spørsmålene.');
    OPL.sender = true; el.disabled = true;
    try {
      const r = await Api.call('oplFullfor', { aid: S.aid, modul: m.id, svar, kanal: 'app' });
      if (r.bestatt) { toast(`Bestått: ${r.riktige} av ${r.antall} riktige. Opplæringen er registrert.`); OPL.aktiv = ''; OPL.svar = {}; OPL.galt = []; await lastOpl(); }
      else { OPL.galt = r.feil; toast(`${r.riktige} av ${r.antall} riktige. Les teksten igjen og svar på spørsmålene som er merket.`); render(); }
    } catch (e) { toast(errMsg(e)); el.disabled = false; }
    OPL.sender = false;
  }
}

/* ---------- Veiledning (1.100.0): samme veiledninger som i portalen, valgt på serveren for rollene og plassprofilene. ---------- */
const HJ = { guide: '', feil: '' };
async function lastHjelp() {
  if (Veiledning.lastet()) return;
  try { Veiledning.sett(await Api.call('veiledning')); HJ.feil = ''; } catch (e) { HJ.feil = errMsg(e); }
  if (S.view === 'hjelp') render();
}
function viewHjelp() {
  if (!Veiledning.lastet()) return `<h2>Veiledning</h2>${HJ.feil ? `<p class="empty">${esc(HJ.feil)}</p><button type="button" class="ghost" data-act="hjPrøv" style="align-self:flex-start">Prøv igjen</button>` : '<p class="empty">Henter veiledningen …</p>'}`;
  const gs = Veiledning.guider(), g = Veiledning.guide(HJ.guide) || Veiledning.guide('app') || Veiledning.guide(Veiledning.standard());
  if (!g) return '<h2>Veiledning</h2><p class="empty">Ingen veiledning for rollen din.</p>';
  HJ.guide = g.id;
  return `<h2>Veiledning</h2>
    <input type="search" id="hjSok" class="fld" placeholder="Søk, for eksempel «meld fra»" aria-label="Søk i veiledningene" autocomplete="off" enterkeyhint="search">
    ${gs.length > 1 ? `<label class="lbl" for="hjGuide" style="margin-top:4px">Veiledning</label><select id="hjGuide" class="fld">${gs.map(x => `<option value="${esc(x.id)}" ${x.id === g.id ? 'selected' : ''}>${esc(x.tittel.replace(/^Veiledning for /, '').replace(/^./, c => c.toUpperCase()))}</option>`).join('')}</select>` : ''}
    <div id="hjTreff" hidden aria-live="polite"></div>
    <div id="hjBody" class="veil"${g.id === 'bruker-en' ? ' lang="en"' : ''}>${Veiledning.html(g.id)}</div>`;
}
function hjTreff(q) {
  const t = Veiledning.sok(q);
  return t.length ? `<ul class="veil-treff">${t.map(x => `<li><button type="button" class="card" data-act="veilGaTil" data-g="${esc(x.guide)}" data-kap="${esc(x.kap)}"><strong>${esc(x.tittel)}</strong><span class="meta">${esc(x.guideTittel)}</span><span class="veil">${x.utdrag}</span></button></li>`).join('')}</ul>`
    : `<p class="empty">Ingen treff på «${esc(q)}». Prøv et annet ord.</p>`;
}
function hjGaTil(g, kap) {
  if (HJ.guide !== g) { HJ.guide = g; render(); }
  const sok = $('#hjSok'), tr = $('#hjTreff'), body = $('#hjBody'); if (sok) sok.value = ''; if (tr) tr.hidden = true; if (body) body.hidden = false;
  const k = document.getElementById(Veiledning.kapId(g, kap)); if (!k) return;
  k.scrollIntoView({ block: 'start' }); k.classList.add('veil-fokus'); setTimeout(() => k.classList.remove('veil-fokus'), 1600);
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
    <div class="f"><label class="lbl" for="mfTitle">${T('Kort tittel', 'Short title')}</label><input id="mfTitle" name="title" class="fld" maxlength="140" value="${esc(u.title || '')}" placeholder="${T('For eksempel «Fugl nær bane 19»', 'For example «Bird near runway 19»')}"></div>
    <div class="f"><label class="lbl" for="mfDesc">${T('Hva skjedde?', 'What happened?')}</label><textarea id="mfDesc" name="desc" class="fld" rows="4" required placeholder="${T('Beskriv det du så. Skriv fakta, ikke skyld.', 'Describe what you saw. Facts, not blame.')}">${esc(u.desc || '')}</textarea></div>
    <div class="f"><label class="lbl" for="mfArea">${T('Fagområde', 'Area')}</label><select id="mfArea" name="area" class="fld"><option value="">${T('Velg fagområde …', 'Choose area …')}</option>${omrader().map(([k, n]) => `<option value="${esc(k)}" ${u.area === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <p class="hint" id="mfTo">${T('Saken går til avdelingen som har fagområdet. Velg «Annet / usikker» hvis du ikke vet.', 'The case goes to the department that owns the area. Choose «Annet / usikker» (other / unsure) if you do not know.')}</p></div>
    <div class="f"><label class="lbl" for="mfSev">${T('Alvorlighet', 'Severity')}</label><select id="mfSev" name="severity" class="fld"><option value="">${T('Velg alvorlighet …', 'Choose severity …')}</option>${alvorligheter().map(([k, n]) => `<option value="${k}" ${u.severity === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <p class="hint">${T('Slik du opplever det: verste troverdige utfall. Safety Manager kan endre den.', 'As you see it: worst credible outcome. The Safety Manager can change it.')}</p></div>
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
  const lagre = () => { clearTimeout(tm); tm = setTimeout(() => { if (!f.isConnected) return; const v = Object.fromEntries(new FormData(f)); v.anonymous = !!v.anonymous; if ((v.desc || '').trim() || (v.title || '').trim() || (v.location || '').trim()) { Utkast.put(v); $('#mfDrop').hidden = false; } }, 400); };
  f.addEventListener('input', lagre); f.addEventListener('change', lagre);
  const tilAvd = () => { const a = $('#mfArea').value, d = avdFor(S.sms, a); $('#mfTo').textContent = !a ? T('Saken går til avdelingen som har fagområdet. Velg «Annet / usikker» hvis du ikke vet.', 'The case goes to the department that owns the area. Choose «Annet / usikker» (other / unsure) if you do not know.')
    : d ? T(`Saken går til ${d.name}.`, `The case goes to ${d.name}.`) : T('Saken går til Safety Manager. Ingen avdeling har fagområdet.', 'The case goes to the Safety Manager. No department owns the area.'); };
  $('#mfArea').addEventListener('change', tilAvd); tilAvd();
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
  const tittel = prop ? '' : String(v.title || '').trim().slice(0, 140);
  return { type: v.type || 'Hendelse', title: tittel || (desc.split('\n')[0] || (prop ? 'Forbedringsforslag' : 'Hendelse')).slice(0, 90), desc, area: prop ? '' : String(v.area || ''), severity: prop ? '' : String(v.severity || ''), significant: false, anonymous: prop ? false : !!v.anonymous,
    date: v.date || today(), time: v.time || '', location: prop ? '' : String(v.location || '').trim(), immediate: prop ? '' : String(v.immediate || '').trim(), pos: null, aid };
}
async function sendMeld() {
  const f = $('#mf'), v = Object.fromEntries(new FormData(f)); v.anonymous = !!v.anonymous;
  const prop = v.type === 'Forbedringsforslag', mangler = [];
  if (!prop && !String(v.title || '').trim()) mangler.push(['#mfTitle', T('kort tittel', 'short title')]);
  if (!String(v.desc || '').trim()) mangler.push(['#mfDesc', T('hva som skjedde', 'what happened')]);
  if (!prop && !v.area) mangler.push(['#mfArea', T('fagområde', 'area')]);
  if (!prop && !v.severity) mangler.push(['#mfSev', T('alvorlighet', 'severity')]);
  if (!prop && !v.date) mangler.push(['input[name="date"]', T('dato', 'date')]);
  if (mangler.length) { toast(T('Fyll ut ', 'Fill in ') + mangler.map(m => m[1]).join(', ') + '.'); const el = $(mangler[0][0]); if (el) el.focus(); return; }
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
    const nr = { id, ...job.r, source: 'Operativt personell', status: prop ? 'Evaluering' : 'Tiltak', dept: prop ? '' : ((avdFor(d, job.r.area) || {}).id || ''), reporter: job.name, reporterId: job.uid, createdBy: job.uid,
      jc: { cls: '', note: '', q: {} }, capa: [], riskIds: [], inv: {}, feedback: {}, flow: [{ at: stamp, by: job.name, what: (prop ? 'Forbedringsforslag sendt til Safety Manager' : 'Rapportert') + ' fra LuBaS APP' }] };
    delete nr.aid; if (bilder.length) nr.photos = bilder; if (['A', 'B'].includes(nr.severity)) nr.significant = true;
    const patch = { v: 1, keys: { reports: { t: 'arr', id: 'id', up: [nr], rm: [], nw: [id], order: [...d.reports.map(x => x.id), id], bs: {} }, seq: { t: 'seq', v: { RAP: seq.RAP } } } };
    try { const r = await Api.call('modPatch', { mod: 'sms', aid: job.aid, patch }); if (job.aid === S.aid) { S.sms = r.data || S.sms; S.smsVer = r.versjon ?? null; } return id; }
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
/* 1.109.0: bevisst overstyring i appen. Svarer serveren at handlingen krever en begrunnelse, vises det som mangler. Brukeren kan avbryte,
   eller sende handlingen på nytt med begrunnelsen. Serveren sjekker regelen igjen, logger overstyringen og gir Safety Manager en oppgave. */
function ovArk(er, igjen) {
  if (!er || er.code !== 'krever_overstyring') return false;
  ark(`<h2 style="margin:0">Fortsett likevel?</h2><div class="note warn" role="alert">${esc(er.message || '')}</div>
    <form id="ovF" class="f" style="gap:12px"><div class="f"><label class="lbl" for="ovW">Begrunnelse</label><textarea id="ovW" class="fld" rows="3" required placeholder="Hvorfor er dette riktig nå?"></textarea>
    <p class="hint" style="margin:0">Overstyringen logges med navnet ditt, og Safety Manager får en oppgave.</p></div>
    <button type="submit" class="big">Fortsett likevel</button><button type="button" class="ghost" data-lukk>Avbryt</button></form>`, (b, lukk) => {
    const f = $('#ovF', b); f.addEventListener('submit', async e => { e.preventDefault(); const why = $('#ovW', b).value.trim(); if (!why) return toast('Skriv en begrunnelse.'); lukk(); await igjen(why); }); });
  return true;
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
const kanStatus = () => canWrite() && heli() && (isLed() || harVakt()); /* Flyplass: status endres i portalen, med sjekklistene for EASA og BSL */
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
    try { const r = await Api.call('modPatch', { mod: 'sms', aid, patch }); if (aid === S.aid) { S.sms = r.data || d; S.smsVer = r.versjon ?? null; } return r; }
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
/* 1.99.0: sjekkpunktene (1.84.0) og avvikene fra forrige gjennomføring (1.85.0) også i appen, på alle profiler. Samme regel som i SMS:
   hvert punkt vurderes, og avvik på et punkt gir avvik på kontrollen og en sak, med punktene i merknaden. */
const CK_PT = [['', 'Velg'], ['ok', 'I orden'], ['avvik', 'Avvik'], ['na', 'Ikke aktuelt']];
const ckPoints = c => [...((c && c.points) || []), ...((c && c.localPts) || [])].filter(p => Array.isArray(p) && p[0] && p[1]);
function registrer(cid) {
  const c = kontroller().find(x => x.id === cid); if (!c || !canWrite()) return;
  const pts = ckPoints(c), L = [...(c.records || [])].filter(r => r.pts).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0], bad0 = L ? pts.filter(([k]) => L.pts[k] === 'avvik').map(([, l]) => l) : [];
  ark(`<h2 style="margin:0">${esc(c.title)}</h2><form id="rgF" class="f" style="gap:12px">
    <div class="f"><label class="lbl" for="rgD">Dato</label><input id="rgD" name="date" type="date" class="fld" value="${today()}" max="${today()}" required></div>
    ${bad0.length ? `<div class="note warn">Forrige gjennomføring ${fmtD(L.date)} hadde avvik på: ${esc(bad0.join('; '))}. Se om det er rettet.</div>` : ''}
    ${pts.length ? `<fieldset class="f box" id="rgPts" style="gap:10px"><legend class="lbl">Sjekkpunkter</legend>${pts.map(([k, l], i) => `<div class="f" style="gap:4px"><label class="lbl" style="font-weight:400" for="rgP${i}">${esc(l)}</label><select id="rgP${i}" class="fld" name="pt:${esc(k)}" required>${CK_PT.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>`).join('')}</fieldset>` : ''}
    <div class="f"><span class="lbl">Resultat</span><label class="box chk"><input type="radio" name="result" value="Utført" checked>Utført uten avvik</label><label class="box chk"><input type="radio" name="result" value="Avvik">Utført med avvik</label></div>
    <div class="note warn" id="rgAv" hidden>Avviket blir en sak automatisk. Skriv hva du fant.</div>
    <div class="f"><label class="lbl" for="rgN">Merknad</label><textarea id="rgN" name="note" class="fld" rows="3"></textarea></div>
    ${c.debrief ? '<div class="f"><label class="lbl" for="rgDb">Evaluering og debrief</label><textarea id="rgDb" name="debrief" class="fld" rows="3" required></textarea></div>' : ''}
    <button type="submit" class="big">Registrer</button><button type="button" class="ghost" data-lukk>Avbryt</button></form>`, (b, lukk) => {
    const f = $('#rgF', b); f.addEventListener('change', e => { if (e.target.name && e.target.name.startsWith('pt:') && e.target.value === 'avvik') f.result.value = 'Avvik';
      const av = f.result.value === 'Avvik'; $('#rgAv', b).hidden = !av; $('#rgN', b).required = av && !$$('#rgPts select', b).some(x => x.value === 'avvik'); });
    f.addEventListener('submit', async e => { e.preventDefault(); if (!f.reportValidity()) return; const v = Object.fromEntries(new FormData(f)), knapp = f.querySelector('[type=submit]'); let sak = '';
      const vp = {}, bad = []; pts.forEach(([k, l]) => { const x = v['pt:' + k]; vp[k] = CK_PT.some(([y]) => y && y === x) ? x : ''; if (vp[k] === 'avvik') bad.push(l); });
      if (pts.length && Object.values(vp).some(x => !x)) return toast('Vurder alle sjekkpunktene.');
      if (bad.length) { v.result = 'Avvik'; v.note = `Avvik på: ${bad.join('; ')}.${String(v.note || '').trim() ? ' ' + String(v.note).trim() : ''}`; }
      knapp.disabled = true;
      const kjor = async why => { try {
        await lagreSms(d => { const k = (d.checks || []).find(x => x.id === c.id); if (!k) throw { code: 'error', message: 'Kontrollen finnes ikke lenger.' }; k.records = k.records || [];
          const due0 = checkStatus(k).due || '', note = String(v.note || '').trim();
          k.records.push({ id: nyId().slice(-6), ...(pts.length ? { pts: vp } : {}), date: v.date, by: navn(), result: v.result === 'Utført' ? 'Utført' : 'Avvik', note, debrief: String(v.debrief || '').trim(), due: due0, onTime: !due0 || v.date <= due0, ...(why ? { ov: { why } } : {}) });
          if (v.result !== 'Utført') { const dep = (d.depts || []).find(x => x.id === k.dept) || null, id = nesteRap(d); sak = id;
            d.reports.push({ id, type: 'Farlig forhold/avvik', title: `Avvik ved ${String(k.title).toLowerCase()}`.slice(0, 90), desc: note || `Avvik funnet ved ${k.title} ${fmtD(v.date)}.`, area: dep && (dep.areas || [])[0] || 'other', date: v.date, time: new Date().toTimeString().slice(0, 5), location: '', immediate: '', severity: 'C', anonymous: false, significant: false,
              source: 'Kontroll', check: k.id, status: 'Tiltak', dept: dep ? dep.id : (((d.depts || []).find(x => (x.areas || []).includes('other'))) || {}).id || '', reporter: navn(), reporterId: S.user.id, createdBy: S.user.id, jc: { cls: '', note: '', q: {} }, capa: [], riskIds: [], inv: {}, feedback: {}, flow: [{ at: new Date().toISOString().slice(0, 16), by: navn(), what: `Avvik ved kontrollen ${k.title} (LuBaS APP)` }] }); }
          jPost(d, 'kontroll', `${k.title}: ${v.result === 'Utført' ? 'utført uten avvik' : 'utført med avvik'}`, k.id);
        }, `${c.title}: gjennomføring registrert`, c.id);
        lukk(); toast(sak ? `${c.title} er registrert. Avviket er sak ${sak}.` : `${c.title} er registrert.`); render();
      } catch (er) { knapp.disabled = false; if (!why && ovArk(er, kjor)) return; toast(errMsg(er)); } };
      await kjor(''); });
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
      const kjor = async why => { try { await lagreSms(d => { const prev = (d.opStatus || { state: 'open' }).state, reason = String(v.reason || '').trim(), inv = String(v.inv || '').trim(), act = String(v.act || '').trim();
          d.opStatus = { state: v.state, reason: v.state === 'open' ? '' : reason, since: new Date().toISOString(), by: navn(), src: null, ...(v.state === 'open' && prev !== 'open' ? { inv, act } : {}), ...(why ? { ov: { why } } : {}) };
          jPost(d, 'status', (v.state === 'open' ? `I drift${prev !== 'open' ? `. Undersøkelse: ${inv}. Tiltak: ${act}` : ''}` : `${OPS[v.state][0]}: ${reason}`) + (why ? ` Bevisst overstyring: ${why}` : ''), ''); }, 'Status for landingsplassen: ' + OPS[v.state][0]);
        lukk(); toast('Status er lagret.'); render(); } catch (er) { if (!why && ovArk(er, kjor)) return; toast(errMsg(er)); } };
      await kjor(''); });
  });
}
/* 1.103.0 (Liam 14.12.2026): lokale opplæringer kan kreves for vakten. Mangler bestått opplæring, advarer appen. Vakten kan likevel startes;
   serveren logger det og gir Safety Manager en oppgave. */
async function vaktStartSjekk(knapp, likevel) {
  /* 1.105.0: bevisst overstyring. Vakten kan startes uten bestått opplæring, men bare med begrunnelse. Serveren sjekker regelen,
     logger overstyringen og gir Safety Manager en oppgave. Er regelen satt som sperre på plassen, kan vakten ikke startes. */
  const why = likevel ? (($('#vaktWhy') || {}).value || '').trim() : '';
  if (likevel && !why) { const f = $('#vaktWhy'); if (f) f.focus(); return toast('Skriv en begrunnelse.'); }
  knapp.disabled = true;
  try {
    const r = await Api.call('oplVakt', { aid: S.aid, start: likevel, begrunnelse: why });
    if (r.mangler.length && !likevel) {
      const boks = $('#heliVakt'); knapp.disabled = false; if (!boks) return;
      const gml = $('#vaktAdv'); if (gml) gml.remove();
      boks.insertAdjacentHTML('beforeend', r.sperret
        ? `<div id="vaktAdv" class="note crit" role="alert" style="flex-direction:column;align-items:flex-start">Du har ikke bestått opplæringen som kreves for vakten: ${esc(r.mangler.join(', '))}. Safety Manager har satt dette som sperre, så vakten kan ikke startes før opplæringen er bestått.
        <span class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="ghost" data-go="opplaering">Ta opplæringen</button></span></div>`
        : `<div id="vaktAdv" class="note warn" role="alert" style="flex-direction:column;align-items:stretch">Du har ikke bestått opplæringen som kreves for vakten: ${esc(r.mangler.join(', '))}. Starter du likevel, er det en bevisst overstyring. Den logges, og Safety Manager får en oppgave.
        <label class="lbl" for="vaktWhy">Begrunnelse</label><textarea id="vaktWhy" class="fld" rows="2" required placeholder="Hvorfor må du ta vakten nå?"></textarea>
        <span class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="ghost" data-go="opplaering">Ta opplæringen</button><button type="button" class="ghost" data-act="vaktLikevel">Start vakten likevel</button></span></div>`);
      return;
    }
  } catch (e) {
    knapp.disabled = false;
    if (!likevel || e.code === 'krever_overstyring' || e.code === 'sperret' || e.code === 'forbidden') return toast(errMsg(e));
  }
  return vaktEndre(true);
}
async function vaktEndre(start) {
  try { await lagreSms(d => { const for0 = d.heliVakt && d.heliVakt.uid ? d.heliVakt : null;
      if (start) { d.heliVakt = { uid: S.user.id, name: navn(), since: new Date().toISOString() }; jPost(d, 'vakt', for0 && for0.uid !== S.user.id ? `${navn()} tok over vakten fra ${for0.name}` : `${navn()} startet vakten`, ''); }
      else { if (!for0 || for0.uid !== S.user.id) return false; d.heliVakt = { uid: '', name: '', since: '' }; jPost(d, 'vakt', `${navn()} avsluttet vakten`, ''); } }, start ? 'Vakten er startet' : 'Vakten er avsluttet');
    toast(start ? 'Du har vakten.' : 'Vakten er avsluttet.'); render(); } catch (er) { toast(errMsg(er)); }
}

/* ---------- Arbeidslisten «Venter på deg» (1.99.0): samme liste som Min oversikt i portalen (1.97.0 og 1.98.0) ----------
   Samme kilder, nøkler, områder, grupper etter frist og rekkefølge som i SMS (waitingForMe, myTasks og varslene i kilde/sms.html).
   Listen bygges av dataene serveren sender for den åpne plassen med brukerens egen tilgang. Endringer lagres med modPatch, og serveren sjekker tilgangen.
   Oppgavene som bare gjelder ledelsens drift (NOTAM, kjøretøy, FOD, fullmakter, prosedyrer, oppgaver i andre moduler og lignende) vises i portalen. */
const WL_CATS = [['sak', 'Saker'], ['risiko', 'Risiko'], ['drift', 'Drift og kontroller'], ['dok', 'Dokumenter'], ['mote', 'Møter og revisjoner'], ['modul', 'Andre moduler'], ['annet', 'Øvrige']];
const WL_GROUPS = ['Over frist', 'Neste 7 dager', 'Neste 30 dager', 'Senere', 'Uten frist'];
const WL_PREFIX = { step: 'sak', capa: 'sak', fb: 'sak', eff: 'sak', inbox: 'sak', closed: 'sak', deleted: 'sak', ctl: 'risiko', rmove: 'risiko', rrev: 'risiko', orm: 'risiko',
  ck: 'drift', drill: 'drift', doc: 'dok', rev: 'dok', msg: 'dok', goal: 'mote', mact: 'mote', revf: 'mote', meet: 'mote' };
const wlCat = key => WL_PREFIX[String(key || '').split(/[:-]/)[0]] || 'annet';
const wlGroup = (it, t = today()) => !it.due ? (it.tone === 'crit' ? 0 : 4) : it.due < t ? 0 : it.due <= addDays(t, 7) ? 1 : it.due <= addDays(t, 30) ? 2 : 3;
const FRIST_STD = { mottak: 2, tiltak: 30, eval: 14, close: 14, chain: 1, propEval: 30, propClose: 14, feedback: 14, effect: 90 };
const FB_FRA = '2026-12-11', MOTTAK_FRA = '2026-12-12';
const LPS_KINDS = /godkjenning|Sikkerhetsmål|Fullmakt|Varslingsøvelse|Risiko|aksept|Prosedyre trukket|Ny versjon/i;
const T_NAME = { I: 'Intolerabel', H: 'Høy', T: 'Tolerabel', A: 'Akseptabel' };
const stamp = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const inPer = p => { const t = today(); return !p || ((!p.from || p.from <= t) && (!p.to || p.to >= t)); };
let WL_UI = { cat: '', sel: [] };

/* Bygger listen av ett SMS-register (D). Brukes både til visning og på nyeste data rett før lagring. */
function arbeid(D, docs) {
  D = D || {}; const U = S.user || {}, uid = U.id || '', t = today(), out = [], ppl = ((S.staff || {})[S.aid]) || [], UF = funcsHere();
  const reports = D.reports || [], depts = D.depts || [];
  const depOn = (id, per) => !!id && inPer(per);
  const deptDep = d => d && depOn(d.deputy, { from: d.deputyFrom, to: d.deputyTo }) ? d.deputy : '';
  const funcDep = f => { const id = (D.deputies || {})[f]; return depOn(id, (D.deputiesP || {})[f]) ? id : ''; };
  const isDep = f => !!uid && funcDep(f) === uid;
  const ledDepts = () => depts.filter(d => uid && (d.leader === uid || deptDep(d) === uid));
  const myDepts = () => depts.filter(d => uid && ((d.members || []).includes(uid) || d.leader === uid || d.deputy === uid || (d.duties || []).some(u => (u.holders || []).includes(uid))));
  const inDeptU = (d, id) => !!d && ((d.members || []).includes(id) || d.leader === id || d.deputy === id || (d.duties || []).some(u => (u.holders || []).includes(id)));
  const fu = U.full, full = !!fu && fu.on !== false && inPer(fu);
  const sm = UF.includes('smgr') || isDep('smgr'), lps = UF.includes('lpsjef') || isDep('lpsjef'), am = UF.includes('am') || isDep('am'), cmm = UF.includes('cmm') || isDep('cmm'), dlead = ledDepts().length > 0;
  const ops = UF.includes('ops') || isDep('ops'), mnt = UF.includes('mnt') || isDep('mnt');
  const P = { sm, lps, am, cmm, ops, mnt, dlead, full, adm: sm, lead: sm || lps || am || cmm || ops || mnt || dlead || full };
  const deptById = id => depts.find(d => d.id === id);
  const airside = () => [...new Set(depts.filter(d => d.airside).flatMap(d => [d.leader, d.deputy, ...(d.members || []), ...(d.duties || []).flatMap(u => u.holders || [])]).filter(Boolean))];
  const funcHolders = id => { const f = Object.keys(FUNC_ROLLE).find(k => FUNC_ROLLE[k] === id); if (!f) return []; const o = ppl.filter(p => (p.funcs || []).includes(f)).map(p => p.id); return funcDep(f) ? [...o, funcDep(f)] : o; };
  const holdersOf = id => id === 'c-airside' ? airside() : id === 'c-e-alle' ? ppl.map(p => p.id) : [...new Set([...depts.flatMap(d => (d.duties || []).filter(u => u.id === id).flatMap(u => u.holders || [])), ...funcHolders(id)])];
  const isRef = v => /^[urfld]:./.test(String(v || ''));
  function whoUsers(v) {
    if (!isRef(v)) return []; const k = v[0], id = v === 'f:opsjef' ? 'smgr' : v.slice(2), o = new Set();
    const addUser = u => { if (!u) return; o.add(u); depts.forEach(d => { if (d.leader === u && deptDep(d)) o.add(deptDep(d)); }); const p = ppl.find(x => x.id === u); (p && p.funcs || []).forEach(f => { if (funcDep(f)) o.add(funcDep(f)); }); };
    if (k === 'u') addUser(id);
    else if (k === 'r') holdersOf(id).forEach(u => o.add(u));
    else if (k === 'f') { ppl.filter(p => (p.funcs || []).includes(id)).forEach(p => o.add(p.id)); if (funcDep(id)) o.add(funcDep(id)); }
    else if (k === 'd') { const d = deptById(id); if (d) [d.leader, deptDep(d), ...(d.members || []), ...(d.duties || []).flatMap(u => u.holders || [])].filter(Boolean).forEach(u => o.add(u)); }
    else (id === '*' ? depts.filter(d => !d.mgmt) : [deptById(id)]).forEach(d => { if (d) { if (d.leader) o.add(d.leader); if (deptDep(d)) o.add(deptDep(d)); } });
    return [...o];
  }
  const isMineOwner = o => !!o && !!uid && isRef(o) && whoUsers(o).includes(uid);
  const isMyReport = r => !!((uid && (r.reporterId === uid || r.createdBy === uid)) || (!r.reporterId && U.name && r.reporter === U.name));
  const hasFunc = f => ppl.some(p => (p.funcs || []).includes(f)) || !!(D.deputies || {})[f];
  const isLead = d => !!d && !!uid && (d.leader === uid || deptDep(d) === uid);
  const isProp = r => r.type === 'Forbedringsforslag';
  const repDept = r => r.dept ? deptById(r.dept) : null;
  const takenByMe = r => !!uid && r.takenBy === uid;
  const tol = (p, s) => T_NAME[((D.matrix || {}).cells || {})[p + s]] || 'Tolerabel';
  const isHigh = r => !!(r.res && r.res.p && r.res.s) && ['Høy', 'Intolerabel'].includes(tol(r.res.p, r.res.s));
  const isTop = () => !!(P.lps || P.am);
  const canTiltak = r => { if (takenByMe(r)) return true; const d = repDept(r); return isLead(d) || (P.sm && !(d && d.leader)); };
  const canCloseR = r => { if (isHigh(r)) return isTop(); if (takenByMe(r) || isTop()) return true; if (!hasFunc('lpsjef') && P.sm) return true; const d = repDept(r); return !isProp(r) && !!d && d.canClose && isLead(d); };
  const needsMottak = r => !r.mottak && !isProp(r) && r.status !== 'Lukket' && String(r.date || '') >= MOTTAK_FRA;
  const frister = () => ({ ...FRIST_STD, ...(((S.meta || {}).smsmaster || {}).frist || {}) });
  const stepInfo = r => { if (r.status === 'Lukket') return null; const fl = r.flow || [], at0 = [...fl].reverse().find(x => x.status) || fl[0] || {}, f = frister(), at = String(at0.at || r.date || t).slice(0, 10), prop = isProp(r);
    const days = r.status === 'Mottak' ? f.mottak : r.status === 'Tiltak' ? f.tiltak : r.status === 'Evaluering' ? (prop ? f.propEval : f.eval) : (prop ? f.propClose : f.close); let due = addDays(at, days);
    if (r.status === 'Tiltak') { const late = (r.capa || []).map(c => c.due).filter(Boolean).sort().at(-1); if (late && late > due) due = late; } return { due, over: due < t }; };
  const moveDue = (o, d, why, r) => { const fra = o.due || ''; o.due = d; (o.dueLog = o.dueLog || []).push({ from: fra, to: d, at: stamp(), by: navn(), why });
    if (r) (r.flow = r.flow || []).push({ at: stamp(), by: navn(), what: `Frist for tiltaket «${o.action || o.text || ''}» flyttet fra ${fra ? fmtD(fra) : 'ingen frist'} til ${fmtD(d)}. Begrunnelse: ${why}` }); };

  /* Saker som venter på mitt steg i rapportflyten. */
  reports.filter(r => ((r.status === 'Mottak' || needsMottak(r)) && P.sm) || (r.status === 'Tiltak' && canTiltak(r)) || (r.status === 'Evaluering' && P.sm) || (r.status === 'Til lukking' && canCloseR(r)))
    .sort((a, b) => String(a.date + a.time).localeCompare(String(b.date + b.time)))
    .forEach(r => { const si = stepInfo(r) || {}; out.push({ key: 'step:' + r.id, due: si.due || '', tone: si.over ? 'crit' : '', text: `${r.id} ${r.title || ''}`, kind: 'Sak i ditt steg: ' + r.status, ref: r.id }); });

  /* Oppgaver der jeg er ansvarlig. */
  const tasks = [], done = st => st === 'Fullført' || st === 'Verifisert';
  /* 1.108.0: tredje gang fristen for et tiltak i en sak flyttes, er en bevisst overstyring. Serveren teller (dueN). */
  const flyttet = c => typeof c.dueN === 'number' ? c.dueN : (c.dueLog || []).filter(x => x && x.from).length;
  reports.forEach(r => (r.capa || []).forEach(c => { if (!done(c.status) && isMineOwner(c.owner)) tasks.push({ key: 'capa:' + c.id, kind: 'Tiltak i sak', text: c.action, due: c.due, ref: r.id, ov: c.due && flyttet(c) + 1 >= 3 ? flyttet(c) + 1 : 0, set: () => { c.status = 'Fullført'; c.doneBy = navn(); c.doneAt = today(); }, move: (d, w) => moveDue(c, d, w, r) }); }));
  (D.meetings || []).forEach(m => (m.goals || []).forEach(x => { if (!x.done && isMineOwner(x.owner)) tasks.push({ key: 'goal:' + x.id, kind: 'Mål fra møte ' + m.board, text: x.text, due: x.due, ref: m.id, set: () => { x.done = true; }, move: (d, w) => moveDue(x, d, w) }); }));
  (D.meetings || []).forEach(m => (m.actions || []).forEach(x => { if (!x.done && isMineOwner(x.owner)) tasks.push({ key: 'mact:' + x.id, kind: 'Oppgave fra møte ' + m.board, text: x.text, due: x.due, ref: m.id, set: () => { x.done = true; }, move: (d, w) => moveDue(x, d, w) }); }));
  (D.risks || []).forEach(k => (k.hazards || []).forEach(h => (h.controls || []).forEach(c => { if (!['Implementert', 'Verifisert', 'Ineffektiv', 'Foreslått'].includes(c.status) && isMineOwner(c.owner)) tasks.push({ key: 'ctl:' + k.id + ':' + c.id, kind: 'Tiltak i risikovurdering', text: c.text, due: c.due || '', ref: k.id, set: null, move: (d, w) => moveDue(c, d, w) }); })));
  (D.inbox || []).forEach(m => { if (m.status === 'Oppgave' && m.task && !m.task.done && isMineOwner(m.task.owner)) tasks.push({ key: 'inbox:' + m.id, kind: 'Sikkerhetsmelding fra ' + (m.fromName || 'annen landingsplass'), text: m.title, due: m.task.due, ref: '', set: () => { m.task.done = true; }, move: (d, w) => moveDue(m.task, d, w) }); });
  (D.revs || []).forEach(v => (v.findings || []).forEach(f => { if (f.kind === 'Observasjon' && f.owner && !f.done && isMineOwner(f.owner)) tasks.push({ key: 'revf:' + f.id, kind: 'Oppgave fra revisjon', text: f.text, due: f.due, ref: v.id, set: () => { f.done = true; }, move: (d, w) => moveDue(f, d, w) }); }));
  (D.tasks || []).forEach(x => { if (!x.done && isMineOwner(x.owner)) tasks.push({ key: 'task:' + x.id, kind: x.src ? 'Fra prosedyre ' + x.src.title : 'Oppgave', text: x.text, due: x.due, ref: x.id, set: () => { x.done = true; x.doneAt = today(); x.doneBy = U.name || ''; }, move: (d, w) => moveDue(x, d, w) }); });
  if (P.sm) { const f = frister();
    reports.forEach(r => { if (r.date >= FB_FRA && !(r.feedback || {}).date && (r.reporter || r.reporterId)) tasks.push({ key: 'fb:' + r.id, kind: 'Gi tilbakemelding til den som meldte', text: r.title, due: addDays(r.date, f.feedback), ref: r.id });
      (r.capa || []).forEach(c => { if (c.status === 'Fullført' && c.doneAt && c.doneAt >= FB_FRA) tasks.push({ key: 'eff:' + c.id, kind: 'Vurder om tiltaket virket', text: c.action, due: addDays(c.doneAt, f.effect), ref: r.id, set: () => { c.status = 'Verifisert'; c.verifiedBy = navn(); c.verifiedAt = today(); } }); }); }); }
  /* Varslingsøvelse: alle som er med, bekrefter at de mottar oppgaver. */
  const drill = (D.notifyDrills || []).find(x => !x.closed && x.until >= t);
  if (drill && uid && (drill.targets || []).some(g => (g.users || []).includes(uid)) && !(drill.acks || {})[uid]) tasks.push({ key: 'drill:' + drill.id, kind: 'Varslingsøvelse', text: `Øvelse: bekreft at du mottar oppgaver som ${drill.targets.filter(g => (g.users || []).includes(uid)).map(g => g.label).join(', ')}`, due: drill.until, ref: drill.id, btn: 'Bekreft mottatt', set: () => { drill.acks = drill.acks || {}; drill.acks[uid] = stamp(); } });
  (D.risks || []).forEach(k => { if (k.temp || ['Avsluttet', 'Avvist'].includes(k.status)) return; const mine = (k.owner && isMineOwner(k.owner)) || (!k.owner && P.sm);
    if (k.movePend && (mine || P.sm)) tasks.push({ key: 'rmove:' + k.id, kind: 'Risiko: bekreft ny plassering', text: `Tiltakene i ${k.movePend.from} er verifisert. Vurder om ${k.id} skal flyttes i matrisen.`, due: k.movePend.at, ref: k.id, portal: true });
    else if (k.reviewDate && k.reviewDate < t && mine) tasks.push({ key: 'rrev:' + k.id, kind: 'Risiko: revurdering forfalt', text: k.title, due: k.reviewDate, ref: k.id }); });
  const lpsOnly = !!(P.lps && !P.sm && !P.full && !ledDepts().some(d => !d.mgmt));
  tasks.sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).filter(a => !lpsOnly || LPS_KINDS.test(a.kind)).forEach(a => out.push({ ...a, tone: '' }));

  /* Varsler som ikke er lest (samme nøkler som i SMS, «lest» lagres i S.seen). */
  const seen = new Set((D.seen || []).map(x => x.id)), note = (key, text, kind, tone = 'info', due = '', extra = {}) => { if (!seen.has(uid + '|' + key)) out.push({ key, text, kind, tone, due, ref: '', note: true, ...extra }); };
  const ids = new Set(myDepts().map(d => d.id));
  (D.checks || []).filter(c => c.active && ((c.dept && ids.has(c.dept)) || isMineOwner(c.owner))).forEach(c => { const st = checkStatus(c); if (st.tone === 'ok' || c.intervalDays < 7) return;
    note(`ck:${c.id}:${st.due}:${st.tone}`, c.title, st.tone === 'crit' ? `Kontrollen har forfalt (${st.label.toLowerCase()})` : `Kontrollen forfaller ${fmtD(st.due)}`, st.tone, st.due || '', { ck: c.id }); });
  const curV = d => { const l = (d.versions || []).filter(v => v && (!v.status || v.status === 'Godkjent')); return l[l.length - 1] || null; };
  const hasF = f => UF.includes(f) || isDep(f), leads = depts.filter(d => uid && (d.leader === uid || d.deputy === uid)).map(d => d.id);
  (Array.isArray(docs) ? docs : []).filter(d => !d.archived).forEach(d => { const v = curV(d); if (!v) return;
    const readers = (d.readDepts || []).length ? ppl.filter(p => d.readDepts.some(did => inDeptU(deptById(did), p.id))) : ppl;
    if (d.readReq && uid && readers.some(p => p.id === uid) && !((d.reads || {})[v.id] || {})[uid]) note(`doc:${d.id}:${v.id}`, d.title, `Dokumentet må leses (lest og forstått), versjon ${v.v}`, 'warn', '', { doc: d.id });
    const mine = d.owner === 'dept' ? !!d.dept && leads.includes(d.dept) : hasF(d.owner === 'opsjef' ? 'smgr' : d.owner);
    if (mine && d.review && d.review <= addDays(t, 30)) note(`rev:${d.id}:${d.review}`, d.title, `Du er ansvarlig for revisjon av dokumentet, frist ${fmtD(d.review)}`, d.review < t ? 'crit' : 'warn', d.review, { doc: d.id }); });
  reports.filter(r => r.status === 'Lukket' && isMyReport(r)).forEach(r => { const at = ((r.flow || []).slice(-1)[0] || {}).at || r.date; if (String(at).slice(0, 10) < addDays(t, -30)) return;
    note(`closed:${r.id}`, `${r.id} ${r.title || ''}`, `Saken din er lukket${r.decision ? ' – ' + String(r.decision).toLowerCase() : ''}${r.closedBy ? ' av ' + r.closedBy : ''}${r.closeNote ? ': ' + r.closeNote : r.evaluation ? ': ' + r.evaluation : ''}. Den ligger nå i arkivet.`, 'ok'); });
  (D.deletedReports || []).filter(r => isMyReport(r) && String((r.deleted || {}).at || '').slice(0, 10) >= addDays(t, -30)).forEach(r => note(`deleted:${r.id}`, `${r.id} ${r.title || ''}`, `Saken din er slettet av ${(r.deleted || {}).byName || 'Safety Manager'}. Den telles fortsatt i statistikken.`, 'warn'));
  (D.meetings || []).filter(m => m.status === 'Planlagt' && m.date >= t && (m.parts || []).includes(uid)).forEach(m => note(`meet:${m.id}:${m.date}`, `${((D.boards || []).find(b => b.code === m.board) || {}).name || m.board} ${fmtD(m.date)}`, 'Møteinnkalling: du er innkalt', 'info', m.date));
  if (P.sm) (D.inbox || []).filter(m => m.status === 'Ny').forEach(m => note(`inbox:${m.id}`, m.title, `Sikkerhetsmelding fra ${m.fromName || 'annen landingsplass'}: avvis, videresend eller registrer som oppgave`, 'warn'));
  (D.lessons || []).filter(l => { if (!l.readReq || !uid) return false; const rd = (l.depts || []).length ? ppl.filter(p => l.depts.some(d => inDeptU(deptById(d), p.id))) : ppl;
    return rd.some(p => p.id === uid) && !(D.msgReads || []).some(x => x.id === l.id + '|' + uid); }).forEach(l => note(`msg:${l.id}`, l.title, 'Sikkerhetsmelding: les og bekreft «lest og forstått» i portalen', 'warn'));
  if (P.lps) (D.risks || []).filter(k => k.status === 'Til akseptanse').forEach(k => note(`orm:${k.id}:${(k.revisions || []).length}`, `${k.id} ${k.title}`, 'Risikovurdering venter på aksept', 'warn'));

  out.forEach(it => { it.cat = wlCat(it.key); it.grp = wlGroup(it, t); });
  out.sort((x, y) => x.grp - y.grp || (x.due || '9').localeCompare(y.due || '9') || (x.cat === 'sak' ? -1 : 0) - (y.cat === 'sak' ? -1 : 0));
  return { items: out, P };
}
const wlDone = a => !!a.set && !a.btn;
const wlMove = (a, P) => !!a.move && P.lead;
const wlPick = (a, P) => canWrite() && (wlDone(a) || wlMove(a, P));
function wlHtml() {
  if (!S.sms) return '';
  const { items, P } = arbeid(S.sms, S.docs), n = items.length, cat = WL_CATS.some(([k]) => k === WL_UI.cat) && items.some(i => i.cat === WL_UI.cat) ? WL_UI.cat : '';
  const vis = items.filter(i => !cat || i.cat === cat), over = items.filter(i => i.grp === 0).length, uke = items.filter(i => i.grp === 1).length, cnt = k => items.filter(i => i.cat === k).length;
  const sel = new Set(WL_UI.sel), pick = vis.filter(a => wlPick(a, P)), valgt = pick.filter(a => sel.has(a.key)), nD = valgt.filter(wlDone).length, nM = valgt.filter(a => wlMove(a, P)).length;
  const tone = { crit: 'c-crit', warn: 'c-warn', ok: 'c-ok', info: 'c-muted', '': 'c-muted' };
  const rad = a => `<div class="card wl" data-wl="${esc(a.key)}"><div class="t">${wlPick(a, P) ? `<label class="chk" style="flex:none"><input type="checkbox" data-wlsel="${esc(a.key)}" ${sel.has(a.key) ? 'checked' : ''} aria-label="Velg ${esc(a.text)}"></label>` : ''}
      <strong style="flex:1;min-width:0">${esc(a.text || '')}</strong>${a.due ? `<span class="chip ${a.due < today() ? 'c-crit' : a.grp === 1 ? 'c-warn' : 'c-muted'}">${a.due < today() ? 'Over frist' : fmtD(a.due)}</span>` : a.tone && a.tone !== 'info' ? `<span class="chip ${tone[a.tone]}">${a.tone === 'crit' ? 'Haster' : a.tone === 'ok' ? 'Ferdig' : 'Varsel'}</span>` : ''}</div>
    <div class="meta">${esc(a.kind || '')}${a.ref ? ' · ' + esc(a.ref) : ''}${a.due && a.due < today() ? ' · frist ' + fmtD(a.due) : ''}</div>
    ${canWrite() && a.set ? `<button type="button" class="ghost" data-wldone="${esc(a.key)}" style="align-self:flex-start">${esc(a.btn || 'Meld fullført')}</button>` : a.ck && canWrite() ? `<button type="button" class="ghost" data-reg="${esc(a.ck)}" style="align-self:flex-start">Registrer inspeksjon</button>` : a.doc ? '<button type="button" class="ghost" data-go="dok" style="align-self:flex-start">Åpne dokumenter</button>' : ''}</div>`;
  return `<h2>Venter på deg${n ? ` (${n})` : ''}</h2>${n ? `<div class="row" style="flex-wrap:wrap;gap:6px">${over ? `<span class="chip c-crit">${over} over frist</span>` : '<span class="chip c-ok">Ingen over frist</span>'}${uke ? `<span class="chip c-warn">${uke} de neste 7 dagene</span>` : ''}</div>
    <div class="row" style="flex-wrap:wrap;gap:6px"><button type="button" class="ghost${cat ? '' : ' on'}" data-wlcat="" aria-pressed="${!cat}" style="min-height:36px">Alle ${n}</button>${WL_CATS.filter(([k]) => cnt(k)).map(([k, l]) => `<button type="button" class="ghost${cat === k ? ' on' : ''}" data-wlcat="${k}" aria-pressed="${cat === k}" style="min-height:36px">${esc(l)} ${cnt(k)}</button>`).join('')}</div>
    ${pick.length ? `<div class="box f" style="gap:8px"><label class="chk"><input type="checkbox" id="wlAll" ${pick.every(a => sel.has(a.key)) ? 'checked' : ''}>Velg alle ${cat ? 'oppgavene som vises' : 'oppgaver'} (${pick.length})</label>
      ${valgt.length ? `<div class="row" style="flex-wrap:wrap;gap:8px"><strong>${valgt.length} valgt</strong>${nD ? `<button type="button" class="ghost" id="wlDoneSel">Meld ${nD} fullført</button>` : ''}${nM ? `<button type="button" class="ghost" id="wlMoveSel">Flytt frist for ${nM}</button>` : ''}<button type="button" class="ghost" id="wlClear">Fjern valget</button></div>` : '<p class="hint" style="margin:0">Velg oppgaver for å melde dem fullført eller flytte fristen for flere samtidig.</p>'}</div>` : ''}
    ${WL_GROUPS.map((g, i) => { const xs = vis.filter(a => a.grp === i); return xs.length ? `<p class="cal-d" style="color:var(--${i === 0 ? 'crit' : i === 1 ? 'warn' : 'muted'})">${g} (${xs.length})</p>${xs.map(rad).join('')}` : ''; }).join('')}`
    : '<p class="empty">Ingenting venter på deg nå.</p>'}
    ${P.lead ? '<p class="hint">Oppgaver i andre moduler og ledelsens driftsoppgaver (for eksempel NOTAM, kjøretøy og fullmakter) står i arbeidslisten i portalen. <a href="../index.php">Åpne portalen</a></p>' : ''}`;
}
/* Meld fullført eller flytt frist: gjøres på nyeste data fra serveren, med linje i saksloggen per oppgave, som i SMS. */
async function wlKjor(keys, hva, dato, why) {
  let n = 0;
  await lagreSms(d => { const { items, P } = arbeid(d, S.docs), L = items.filter(a => keys.includes(a.key) && (hva === 'done' ? !!a.set : wlMove(a, P)));
    if (!L.length) return false; n = L.length;
    L.forEach(a => { if (hva === 'done') { a.set(); d.log = [{ ts: new Date().toISOString().slice(0, 19), user: navn(), msg: `Oppgave meldt fullført: ${a.text}`, ref: a.ref || '' }, ...(d.log || [])]; }
      else { const fra = a.due; a.move(dato, why); d.log = [{ ts: new Date().toISOString().slice(0, 19), user: navn(), msg: `Frist flyttet fra ${fra ? fmtD(fra) : 'ingen frist'} til ${fmtD(dato)}: ${a.text}. Begrunnelse: ${why}`, ref: a.ref || '' }, ...(d.log || [])]; } });
  }, hva === 'done' ? (keys.length === 1 ? '' : `${keys.length} oppgaver meldt fullført`) : `Frist flyttet for ${keys.length} oppgaver`);
  WL_UI.sel = []; return n;
}
function wlFlytt(keys) {
  const { items } = arbeid(S.sms, S.docs), L = items.filter(a => keys.includes(a.key)), sen = L.map(a => a.due).filter(Boolean).sort().at(-1) || today(), forslag = addDays(sen < today() ? today() : sen, 14);
  ark(`<h2 style="margin:0">Flytt frist for ${L.length} ${L.length === 1 ? 'oppgave' : 'oppgaver'}</h2><ul style="margin:0;padding-left:18px">${L.map(a => `<li>${esc(a.text)} <span class="meta">(${a.due ? 'frist ' + fmtD(a.due) : 'ingen frist'})</span></li>`).join('')}</ul>
    ${L.some(a => a.ov) ? `<p class="note warn">Bevisst overstyring: fristen flyttes for tredje gang eller mer for ${L.filter(a => a.ov).map(a => `«${esc(a.text)}» (${a.ov}. gang)`).join(', ')}. Begrunnelsen logges med navnet ditt, og Safety Manager får en oppgave.</p>` : ''}
    <form id="wmF" class="f" style="gap:12px"><div class="f"><label class="lbl" for="wmD">Ny frist</label><input id="wmD" name="due" type="date" class="fld" min="${today()}" value="${forslag}" required></div>
    <div class="f"><label class="lbl" for="wmW">Begrunnelse</label><textarea id="wmW" name="why" class="fld" rows="3" minlength="3" required placeholder="Hvorfor flyttes fristen? Begrunnelsen lagres i historikken."></textarea></div>
    <button type="submit" class="big">Flytt fristen</button><button type="button" class="ghost" data-lukk>Avbryt</button></form>`, (b, lukk) => {
    const f = $('#wmF', b); f.addEventListener('submit', async e => { e.preventDefault(); if (!f.reportValidity()) return; const d = f.due.value, w = f.why.value.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < today()) return toast('Velg en ny frist fra i dag eller senere.');
      try { const n = await wlKjor(keys, 'move', d, w); lukk(); toast(n ? `Fristen er flyttet for ${n} ${n === 1 ? 'oppgave' : 'oppgaver'}.` : 'Ingenting å flytte.'); render(); } catch (er) { toast(errMsg(er)); } }); });
}

/* ---------- Data ---------- */
async function lastPlass() {
  if (!S.aid) return; S.loading = true; S.msg = ''; const aid = S.aid;
  try { const g = await Api.call('modGet', { mod: 'sms', aid }); if (aid !== S.aid) return; S.smsVer = g.versjon; S.sms = g.data && typeof g.data === 'object' && Object.keys(g.data).length ? g.data : null; if (!S.sms) S.msg = 'SMS er ikke tatt i bruk på denne plassen ennå.'; }
  catch (e) { S.msg = errMsg(e); }
  S.loading = false; render();
  const t = today();
  kalHentet = Date.now(); Api.call('myCalendar', { from: addDays(t, -365), to: addDays(t, 60) }).then(c => { S.cal = c || []; render(); }).catch(() => { S.cal = []; });
  S.weather = null; Api.call('weather', { aid }).then(w => { if (aid === S.aid) { S.weather = w; render(); } }).catch(() => { S.weather = { feil: 'Været kunne ikke hentes.' }; });
  S.docs = null; lastDok();
}
/* Henter nye data når appen åpnes eller kommer fram på skjermen igjen, og når brukeren trykker «Oppdater» øverst (1.106.0, Liam 14.12.2026).
   Ingen jevnlig sjekk mens den står åpen. Appen spør bare om versjonsnummeret. Hele registeret hentes når noe er endret.
   Er et skjema, et ark eller et felt i bruk, venter appen til neste gang. Trykk på «Oppdater» henter alltid kalenderen og sier fra om resultatet. */
const KALENDER_MS = 5 * 60000;
let oppdPagar = false, kalHentet = 0;
const kanTegne = () => { const m = $('#main'), a = document.activeElement;
  return !!m && !$('.sheet') && !(a && a !== document.body && m.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
async function oppdater(trykk) {
  if (trykk && !navigator.onLine) return toast('Telefonen har ikke nett nå.');
  if (oppdPagar || !S.user || !S.aid || document.visibilityState !== 'visible' || !navigator.onLine) return;
  oppdPagar = true; const aid = S.aid;
  try {
    const v = await Api.call('modVersion', { mod: 'sms', aid });
    const ny = aid === S.aid && v.versjon !== S.smsVer;
    if (ny && kanTegne()) {
      const g = await Api.call('modGet', { mod: 'sms', aid });
      if (aid === S.aid && kanTegne()) { S.smsVer = g.versjon; S.sms = g.data && typeof g.data === 'object' && Object.keys(g.data).length ? g.data : null; S.msg = S.sms ? '' : 'SMS er ikke tatt i bruk på denne plassen ennå.';
        const y = window.scrollY; render(); window.scrollTo(0, y); }
    }
    if (trykk) toast(ny ? 'Oppdatert.' : 'Alt er oppdatert.');
    if (trykk || Date.now() - kalHentet > KALENDER_MS) { const t = today(); kalHentet = Date.now();
      Api.call('myCalendar', { from: addDays(t, -365), to: addDays(t, 60) }).then(c => { S.cal = c || []; if (kanTegne()) { const y = window.scrollY; render(); window.scrollTo(0, y); } }).catch(() => { /* prøver igjen */ }); }
  } catch (e) { if (trykk) toast(errMsg(e)); }
  finally { oppdPagar = false; }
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
  Utkast.rydd();
  let st; try { st = await Api.status(); } catch (e) { $('#app').innerHTML = `<div class="login"><img src="${LOGO}" alt="LuBaS"><div class="err">${esc(errMsg(e))}</div><button class="big" type="button" data-act="retry">Prøv igjen</button></div>`; return; }
  if (st.stage === 'ute' || !st.stage) return loginSide('ute');
  if (st.stage === 'totp') return loginSide('totp');
  if (st.stage !== 'ok') { $('#app').innerHTML = `<div class="login"><img src="${LOGO}" alt="LuBaS"><h1 style="margin:0;font:700 28px/1.1 var(--fd)">Fullfør i portalen</h1><p>Du må sette opp tofaktor eller lage nytt passord først. Det gjør du i portalen. Kom tilbake hit etterpå.</p><a class="big" href="../index.php">Åpne portalen</a></div>`; return; }
  const r = await Api.call('start');
  S.user = r.user; S.airports = r.airports || {}; S.staff = r.staff || {}; S.meta = r.meta || {};
  if (S.user.role === 'admin') { $('#app').innerHTML = `<div class="login"><img src="${LOGO}" alt="LuBaS"><h1 style="margin:0;font:700 28px/1.1 var(--fd)">Driftsadministrator bruker portalen</h1><p>Appen er for dem som jobber på en landingsplass. Driftsadministrator har ikke innsyn i innholdet.</p><a class="big" href="../index.php">Åpne portalen</a><button type="button" class="ghost" data-act="logout">Logg ut</button></div>`; return; }
  let lagret = ''; try { lagret = localStorage.getItem('lubas-app-plass') || ''; } catch { /* ok */ }
  const ss = sites(), hs = HELI_HOST ? ss.filter(a => a.plasstype === 'heli') : ss; S.aid = S.airports[lagret] && !S.airports[lagret].archived && (!HELI_HOST || !hs.length || S.airports[lagret].plasstype === 'heli') ? lagret : ((hs[0] || ss[0]) || {}).id || '';
  if (!S.aid) { $('#app').innerHTML = `<div class="login"><img src="${LOGO}" alt="LuBaS"><p>Du har ikke tilgang til noen landingsplass ennå. Spør Safety Manager.</p><button type="button" class="ghost" data-act="logout">Logg ut</button></div>`; return; }
  S.ko = (await Ko.all()).filter(j => j.uid === S.user.id).length;
  render(); await lastPlass(); sendKo();
}
/* Logg ut (1.107.0): det som ikke er sendt, ligger ukryptert på telefonen. Appen prøver å sende først. Er noe igjen, spør den før den sletter det,
   så neste person på en delt telefon ikke får det. Ved utløpt økt (App.lost) slettes ingenting, fordi brukeren logger inn igjen og sender. */
async function loggUt() {
  const u = S.user; if (!u) return loginSide('ute');
  if (navigator.onLine) { try { await sendKo(); } catch { /* prøv uansett */ } }
  const ko = (await Ko.all()).filter(j => j.uid === u.id), ut = Utkast.mine(u.id);
  const ferdig = async () => { for (const j of ko) { try { await Ko.del(j.key); } catch { /* ok */ } } Utkast.slettAlle(u.id); S.ko = 0;
    try { await Api.call('logout'); } catch { /* ok */ } S.user = null; S.sms = null; loginSide('ute'); };
  if (!ko.length && !ut.length) return ferdig();
  const linjer = [ko.length ? (ko.length === 1 ? 'Én melding er ikke sendt, fordi telefonen ikke har nett.' : `${ko.length} meldinger er ikke sendt, fordi telefonen ikke har nett.`) : '',
    ut.length ? (ut.length === 1 ? 'Du har et utkast som ikke er sendt.' : `Du har ${ut.length} utkast som ikke er sendt.`) : ''].filter(Boolean);
  ark(`<h2 style="margin:0">Logg ut?</h2>${linjer.map(l => `<p class="hint" style="font-size:16px;margin:0">${esc(l)}</p>`).join('')}
    <p class="hint" style="font-size:16px;margin:0">Logger du ut, slettes det fra telefonen. Vil du beholde det, avbryter du og sender ${ko.length ? 'når du har nett' : 'utkastet først'}.</p>
    <button type="button" class="big" id="luSlett" style="background:var(--crit)">Logg ut og slett fra telefonen</button><button type="button" class="ghost" data-lukk>Avbryt</button>`,
    (b, lukk) => $('#luSlett', b).addEventListener('click', () => { lukk(); ferdig(); }));
}
const App = { lost() { S.user = null; loginSide('ute', 'Du er logget ut. Logg inn igjen.'); } };

/* ---------- Hendelser ---------- */
document.addEventListener('click', async e => {
  const go = e.target.closest('[data-go]'); if (go) { S.view = go.dataset.go; if (S.view === 'opplaering') OPL.aktiv = ''; render(); window.scrollTo(0, 0); if (S.view === 'dok') lastDok(); if (S.view === 'hjelp') lastHjelp(); if (S.view === 'opplaering') { lastOpl(); lastHjelp(); } return; }
  const doc = e.target.closest('[data-doc]'); if (doc) { const d = (S.docs || []).find(x => x.id === doc.dataset.doc); const l = d ? (d.versions || []).filter(v => !v.status || v.status === 'Godkjent') : []; const v = l[l.length - 1];
    if (!v || !v.file) return toast('Dokumentet har ingen fil. Åpne det i portalen.');
    try { const f = await Api.download(S.aid, v.file.ref || v.file); const u = URL.createObjectURL(f); const a = document.createElement('a'); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (er) { toast(errMsg(er)); } return; }
  const rg = e.target.closest('[data-reg]'); if (rg) return registrer(rg.dataset.reg);
  const wc = e.target.closest('[data-wlcat]'); if (wc) { WL_UI.cat = wc.dataset.wlcat; WL_UI.sel = []; return render(); }
  const wd = e.target.closest('[data-wldone]'); if (wd) { wd.disabled = true; try { const n = await wlKjor([wd.dataset.wldone], 'done'); toast(n ? 'Oppgaven er meldt fullført.' : 'Oppgaven er allerede endret.'); } catch (er) { toast(errMsg(er)); } return render(); }
  if (e.target.closest('#wlClear')) { WL_UI.sel = []; return render(); }
  if (e.target.closest('#wlMoveSel')) return wlFlytt([...WL_UI.sel]);
  const wds = e.target.closest('#wlDoneSel'); if (wds) { if (wds.dataset.armed !== '1') { wds.dataset.armed = '1'; wds.textContent = 'Trykk igjen for å bekrefte'; return; }
    wds.disabled = true; try { const n = await wlKjor([...WL_UI.sel], 'done'); toast(`${n} ${n === 1 ? 'oppgave er' : 'oppgaver er'} meldt fullført.`); } catch (er) { toast(errMsg(er)); } return render(); }
  const sk = e.target.closest('[data-sek]'); if (sk) return endreSektor(sk.dataset.sek);
  const a = e.target.closest('[data-act]'); if (!a) return; const act = a.dataset.act;
  if (act === 'meld') return meldFra([]);
  if (act.startsWith('opl')) return oplHandling(act, a);
  if (act === 'veilGaTil') { e.preventDefault(); return hjGaTil(a.dataset.g, a.dataset.kap); }
  if (act === 'veilVideo') return Veiledning.spill(a, id => Api.video(id));
  if (act === 'hjPrøv') { HJ.feil = ''; render(); return lastHjelp(); }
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
  if (act === 'logout') return loggUt();
  if (act === 'oppdater') return oppdater(true);
  if (act === 'retry') return boot();
  if (act === 'status') return settStatus();
  if (act === 'vaktStart') return vaktStartSjekk(a, false);
  if (act === 'vaktLikevel') return vaktStartSjekk(a, true);
  if (act === 'vaktSlutt') return vaktEndre(false);
  if (act === 'natt') { NATT = !NATT; try { localStorage.setItem('lubas-natt', NATT ? '1' : '0'); } catch { /* ok */ } settNatt(); return render(); }
});
document.addEventListener('input', e => {
  if (e.target.id !== 'hjSok') return;
  const q = e.target.value.trim(), tr = $('#hjTreff'), body = $('#hjBody'); if (!tr || !body) return;
  tr.hidden = !q; body.hidden = !!q; if (q) tr.innerHTML = hjTreff(q);
});
document.addEventListener('change', e => {
  if (e.target.id === 'hjGuide') { HJ.guide = e.target.value; render(); window.scrollTo(0, 0); return; }
  const c = e.target.closest && e.target.closest('[data-wlsel]');
  if (c) { const s = new Set(WL_UI.sel); c.checked ? s.add(c.dataset.wlsel) : s.delete(c.dataset.wlsel); WL_UI.sel = [...s]; return render(); }
  if (e.target.id === 'wlAll') { WL_UI.sel = e.target.checked ? $$('[data-wlsel]').map(x => x.dataset.wlsel) : []; render(); }
});
window.addEventListener('online', () => sendKo());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.user) { sendKo(); oppdater(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* appen virker uten */ });
settNatt();
boot();
