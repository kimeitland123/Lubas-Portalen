'use strict';
/* =====================================================================
   LuBaS-portalen – sikkerhetsstyring (SMS) for landingsplasser, med dokumentasjonen som en del av SMS.
   Nettversjonen: data lagres på serveren (kilde/web.js og server/app). 
   Deler: 1 Util · 2 Faste lister · 4 Lagring (server, brukere, innlogging) · SMS-rammen · Visninger · Hendelser · Oppstart
   ===================================================================== */

/* ---------- 1. Util ---------- */
const fsName = id => String(id).replace(/[^\w.-]/g, '_');
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const nowIso = () => new Date().toISOString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtDate = iso => { if (!iso) return '–'; const d = new Date(iso); return isNaN(d) ? '–' : d.toLocaleDateString('nb-NO', { day: '2-digit', month: 'short', year: 'numeric' }); };
/* Ingen nettleserlagring: alt lagres på serveren. Småvalg (landingsplass, språk) lever bare i minnet til siden lukkes. */
const MEM = {};
const lsGet = (k, d) => (k in MEM ? MEM[k] : d);
const lsSet = (k, v) => { MEM[k] = v; return true; };
const clone = o => JSON.parse(JSON.stringify(o));
function setPath(obj, path, val) { const ks = path.split('.'); let o = obj; for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null) return; o = o[ks[i]]; } o[ks[ks.length - 1]] = val; }

/* ---------- 2. Faste lister ---------- */
const TAX = { airportTypes: ['Militær', 'Sivil', 'Kombinert'] };

/* ---------- 4. Store ----------
   Grensesnitt for en backend: kind, start(onData)->unsub, put, del, putMany, delMany, modGet, modPatch, modWatch, filePut, fileGet
   Samlinger: airports og meta. Modulene (sms, adm) lagres per landingsplass. */
/* Portalen kjører alltid mot serveren (api.php). Lagringen er definert i web.js (ServerBackend). */
const SERVER = true;
const COLLS = ['airports', 'meta'];

/* ---------- 4d. SMS: fletting av endringer ----------
   En endring (patch) inneholder bare det brukeren har endret, per toppnivånøkkel:
   set (hele verdien), arr (poster med id: oppdaterte, fjernede, nye og rekkefølge), log (nye logglinjer) og seq (tellere, største vinner).
   Nye poster som har fått samme id som en post en annen bruker nettopp har lagret, får ny id. */
/* Flettes felt for felt når to brukere har endret samme post: felt jeg ikke rørte, beholdes fra den andre; lister med id (tiltak, flyt, farer)
   flettes så begge sine nye poster blir med. b = posten slik den var da jeg begynte (base). */
/* mergeRec kommer fra src/common/merge.js. */
const SmsMerge = {
  apply(remote, patch) {
    if (!patch || patch.v !== 1 || !patch.keys || typeof patch.keys !== 'object') throw { code: 'invalid', message: 'Ugyldig SMS-endring.' };
    const r = remote && typeof remote === 'object' ? JSON.parse(JSON.stringify(remote)) : {};
    const J = JSON.stringify, ren = [];
    for (const [k, op] of Object.entries(patch.keys)) {
      if (!op || op.t !== 'arr' || !Array.isArray(r[k])) continue;
      const have = new Map(r[k].map(x => [x && x[op.id], J(x)]));
      for (const nid of op.nw || []) {
        const mine = (op.up || []).find(x => x && x[op.id] === nid);
        if (have.has(nid) && have.get(nid) !== J(mine)) { const nn = SmsMerge.freshId(r, nid, have); ren.push([nid, nn]); have.set(nn, ''); }
      }
    }
    let txt = J(patch.keys); ren.forEach(([a, b]) => { txt = txt.split(J(a)).join(J(b)); });
    const keys = JSON.parse(txt);
    for (const [k, op] of Object.entries(keys)) {
      if (!op || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (op.t === 'set') { if (op.del) delete r[k]; else r[k] = op.v; }
      else if (op.t === 'seq') { const s = r[k] && typeof r[k] === 'object' && !Array.isArray(r[k]) ? r[k] : {}; for (const [a, n] of Object.entries(op.v || {})) if (typeof n === 'number' && a !== '__proto__') s[a] = Math.max(Number(s[a]) || 0, n); r[k] = s; }
      else if (op.t === 'log') { r[k] = [...(Array.isArray(op.add) ? op.add : []), ...(Array.isArray(r[k]) ? r[k] : [])].slice(0, 1500); }
      else if (op.t === 'arr') {
        const id = op.id, cur = (Array.isArray(r[k]) ? r[k] : []).filter(x => x && typeof x === 'object'), rm = new Set(op.rm || []);
        const map = new Map(cur.filter(x => !rm.has(x[id])).map(x => [x[id], x]));
        (op.up || []).forEach(x => { if (x && typeof x === 'object') { const b = op.bs && op.bs[x[id]]; map.set(x[id], b && map.has(x[id]) ? mergeRec(map.get(x[id]), x, b) : x); } });
        const order = [...new Set((op.order || []).filter(i => map.has(i)))], inOrder = new Set(order);
        const extra = cur.map(x => x[id]).filter(i => map.has(i) && !inOrder.has(i));
        const res = extra.length && cur.length && extra[0] === cur[0][id] ? [...extra, ...order] : [...order, ...extra];
        r[k] = res.map(i => map.get(i));
      }
    }
    return r;
  },
  freshId(r, id, have) {
    const m = /^([A-Z]+)-(\d{4})-(\d+)$/.exec(String(id));
    let c;
    if (m) {
      r.seq = r.seq && typeof r.seq === 'object' ? r.seq : {};
      let n = Math.max(Number(r.seq[m[1]]) || 0, Number(m[3]));
      do { n++; c = `${m[1]}-${m[2]}-${String(n).padStart(m[3].length, '0')}`; } while (have.has(c));
      r.seq[m[1]] = n; return c;
    }
    do { c = id + '-' + Math.random().toString(36).slice(2, 6); } while (have.has(c));
    return c;
  },
  /* Hele datasettet som én endring (brukes ved import). */
  full(data) { return { v: 1, keys: Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, { t: 'set', v }])) }; }
};
/* Filer når portalen bare lagrer i nettleseren (IndexedDB). */
function dbMsg(e) {
  const m = {
    invalid_argument: 'Du har ikke skrivetilgang til denne delen av databasen, eller dataene er ugyldige.',
    quota_exceeded: 'Databasen er full. Slett gamle krav eller dokumenter og prøv igjen.',
    resource_exhausted: 'For mange skriveoperasjoner på kort tid. Vent litt og prøv igjen.',
    revoked: 'Tilgangen til den delte databasen ble trukket tilbake.',
    unavailable: 'Databasen svarte ikke. Prøv igjen.'
  };
  return m[e && e.code] || (e && e.message) || 'Ukjent lagringsfeil.';
}
/* ---------- 4c. Innlogget bruker ---------- */
let AUTHUSER = null;
/* antall aktive Driftsadministrator. Under 2 gir varsel om å lage en reserve (glemt passord kan bare nullstilles av en annen Driftsadministrator). */
let ADMIN_N = 0;
const reserveWarn = () => S.role.canAdmin && ADMIN_N > 0 && ADMIN_N < 2 ? `<section class="card p-4 mb-4 flex flex-wrap items-center justify-between gap-3" style="border-color:rgb(var(--warn))"><span class="text-sm"><b>Bare én Driftsadministrator.</b> Glemmer du passordet, kan ingen sette et nytt. Opprett en reserve-Driftsadministrator under Brukere og organisasjon, og oppbevar innloggingen etter rutinen for passord på stedet. Se Veiledning → Driftsadministrator → Reserve og glemt passord.</span><a class="btn btn-sm" href="#brukere">Brukere og organisasjon</a></section>` : '';
/* Revisjonsloggen føres på serveren. Nettleseren leser den bare (Driftsadministrator). */
const AuditLog = {
  add() { return Promise.resolve(); },
  list(n) { return Api.call('logList', { limit: n || 100 }); }
};
/* Funksjoner (nominerte roller) gis i tillegg til tilgangsrollen. Safety Manager er tilgangsrollen «sm». */
const FUNC_LABEL = { smgr: 'Safety Manager', lpsjef: 'Landingsplassjef', am: 'Ansvarlig leder (Accountable Manager)', cmm: 'Leder for samsvarsovervåking (Compliance Monitoring Manager)', opadm: 'Administrator',
  ops: 'Leder for operative tjenester (Operational Services Manager)', mnt: 'Leder for vedlikehold (Maintenance Manager)', trm: 'Opplæringsleder (Training Manager)',
  lpt: 'Leder for plasstjenesten', el: 'Leder for elektrotjenesten', lbr: 'Leder for brann og redning' };
/* Ansvarlig leder og leder for samsvarsovervåking finnes bare på EASA-sertifiserte landingsplasser. */
const EASA_FUNCS = ['am', 'cmm', 'ops', 'mnt', 'trm'];
/* Rollemodellen 14.12.2026 (Liam): lederne for plasstjenesten, elektrotjenesten og brann og redning er BSL-roller. På EASA-plasser kan de velges som plassens egne roller. */
const TJENESTE_FUNCS = ['lpt', 'el', 'lbr'];
const anyEasa = () => Object.values(S.data.airports || {}).some(a => apProf(a).easa);
const anyBsl = () => Object.values(S.data.airports || {}).some(a => apProf(a).bsl);
/* BSL-plass: flyplassjef bruker funksjonen landingsplassjef, og ansvarlig leder bruker samme funksjon som på EASA-plass. */
/* 1.26.0: Administrator gis av Driftsadministrator eller av en administrator på plassen (Liam 12.12.2026). Serveren kontrollerer det samme. */
/* Funksjonene på én plass følger plassens profil (punkt 3): militær har landingsplassjef, EASA ansvarlig leder og CMM, BSL flyplassjef og ansvarlig leder.
   Safety Manager finnes overalt. En funksjon personen allerede har, vises alltid, så den kan tas bort. */
const funcEntriesAt = (sel, aid) => { const a = (S.data.airports || {})[aid]; if (!a) return funcEntries(sel); const p = apProf(a), has = k => (sel || []).includes(k);
  const ok = { smgr: true, lpsjef: p.mil || p.bsl, am: p.easa || p.bsl, cmm: p.easa, ops: p.easa, mnt: p.easa, trm: p.easa, lpt: p.easa || p.bsl, el: p.easa || p.bsl, lbr: p.easa || p.bsl, opadm: S.role.canAdmin || effFuncs(ME(), aid).includes('opadm') };
  return Object.entries(FUNC_LABEL).filter(([k]) => ok[k] || has(k))
    .map(([k, l]) => k === 'lpsjef' && p.bsl ? [k, p.mil ? 'Landingsplassjef / flyplassjef' : 'Flyplassjef'] : k === 'am' && p.bsl && !p.easa ? [k, 'Ansvarlig leder'] : [k, l]); };
const funcEntries = sel => Object.entries(FUNC_LABEL).filter(([k]) => (k !== 'opadm' || S.role.canAdmin || (ME() && (ME().airportIds || []).some(x => effFuncs(ME(), x).includes('opadm'))) || (sel || []).includes(k))).filter(([k]) => !EASA_FUNCS.includes(k) || anyEasa() || (k === 'am' && anyBsl()) || (sel || []).includes(k)).filter(([k]) => !TJENESTE_FUNCS.includes(k) || anyEasa() || anyBsl() || (sel || []).includes(k))
  .map(([k, l]) => anyBsl() && k === 'lpsjef' ? [k, l + ' / flyplassjef'] : anyBsl() && k === 'am' ? [k, anyEasa() ? l : 'Ansvarlig leder'] : [k, l]);
/* Rollen «sm» heter nå Lokal administrator, og Safety Manager er en funksjon. Brukere fra før endringen (uten fv) som hadde rollen, får funksjonen. */
/* Rollene gjelder per landingsplass (funcsAt). Uten landingsplass gis alle rollene personen har et sted, til menyer og visning. Serveren sjekker rollen på plassen. */
const funcsOn = (u, aid) => !u ? [] : aid && u.funcsAt && typeof u.funcsAt === 'object' ? (Array.isArray(u.funcsAt[aid]) ? u.funcsAt[aid] : []) : (u.funcs || []);
const effFuncs = (u, aid) => !u ? [] : (!u.fv && u.role === 'sm' ? [...funcsOn(u, aid), 'smgr'] : funcsOn(u, aid));
/* tilgangen «lokal administrator» finnes ikke lenger. Safety Manager (funksjonen smgr, eller stedfortrederen i perioden) har oppgavene.
   «Full SMS-meny» (u.full = {on, from, to}) gis av Safety Manager og gir det samme i SMS, men ikke tilganger, deaktivering og sletting. */
const inPeriod = p => { const t = lppDay(); return !p || ((!p.from || p.from <= t) && (!p.to || p.to >= t)); };
const hasFull = u => !!u && !!u.full && u.full.on !== false && inPeriod(u.full);
/* Stedfortreder for Safety Manager (satt under Avdelinger og roller, med periode) har Safety Managers rettigheter i perioden, også i portalen. */
const smDepNow = (u, only) => { try { return !!u && (u.airportIds || []).filter(x => !only || x === only).some(aid => { const a = S.data.airports[aid], mc = a && ModCache.get(a), st = mc && mc.sms; if (!st) return false; const per = (st.deputiesP || {}).smgr || {}; return (st.deputies || {}).smgr === u.id && inPeriod(per); }); } catch { return false; } };
/* K10 og rollemodellen (1.111.0): Administrator er en fullmakt på plassen. Den gir brukere, avdelinger, roller og innstillinger, men ikke Safety Managers innsyn i fortrolige felt.
   Safety Manager har bare SMS-oppgavene, med mindre personen også er Administrator. Serveren sjekker det samme (Tilgang::adminAt). */
const isUserAdm = (u, aid) => !!u && (u.role === 'topadm' ? (aid ? (u.kundePlasser || []).includes(aid) : (u.kundePlasser || []).length > 0) : u.role === 'mgmt' && (aid ? effFuncs(u, aid).includes('opadm') : (u.airportIds || []).some(a => effFuncs(u, a).includes('opadm'))));
/* 1.115.0 (SaaS-modellen): Top-administrator er kundens øverste administrator. Brukere og roller på alle kundens plasser, uten innholdet.
   Serveren sjekker det samme (Tilgang::topAt). */
const isTop = u => !!u && u.role === 'topadm';
const myAids = u => !u ? [] : isTop(u) ? (u.kundePlasser || []) : (u.airportIds || []);
const isSmUser = (u, aid) => !!u && ((u.role === 'admin' && MA_AS_SM) || (u.role !== 'admin' && (effFuncs(u, aid).includes('smgr') || smDepNow(u, aid))));
const isMgmt = u => !!u && (u.role === 'mgmt' || effFuncs(u).length > 0);
/* Avdelinger brukeren leder (eller er stedfortreder for nå) på landingsplassen, fra SMS-dataene i ModCache. */
function ledDeptsOf(u, aid) { const a = S.data.airports[aid]; const mc = a && ModCache.get(a); const L = (typeof UserOrg !== 'undefined' && UserOrg.depts && UserOrg.depts[aid]) || (mc && mc.sms && Array.isArray(mc.sms.depts) ? mc.sms.depts : []); const t = lppDay(); return L.filter(d => !d.mgmt && (d.leader === u.id || (d.deputy === u.id && (!d.deputyFrom || d.deputyFrom <= t) && (!d.deputyTo || d.deputyTo >= t)))); }
const isLeader = u => !!u && (u.airportIds || []).some(a => ledDeptsOf(u, a).length);
/* Kan sette opp organisasjonen på alle avdelinger: ledelsen og de med full SMS-meny. */
const orgAll = u => !!u && (u.role === 'admin' || isMgmt(u) || hasFull(u));
/* Driftsadministrator har alle rettighetene til Safety Manager på alle landingsplassene fram til v.1.0. Settes til false i v.1.0. */
const MA_AS_SM = false; /* Driftsadministrator har ikke lenger Safety Managers rettigheter (firøyneprinsippet) */
const cleanFuncs = (role, f) => role !== 'mgmt' ? [] : [...new Set((Array.isArray(f) ? f : []).filter(x => FUNC_LABEL[x]))];
const myFuncs = aid => { const me = ME(); return !me ? [] : me.role === 'admin' && MA_AS_SM ? ['smgr'] : cleanFuncs(me.role, funcsOn(me, aid)); };
/* Hvem kan endre: SMS og dokumentasjonen alle unntatt lesetilgang. Driftsadministrator endrer ikke SMS (firøyneprinsippet). */
function modCanEdit(mod, role, funcs) { if (role === 'reader') return false; if (mod === 'sms') return role !== 'admin' || MA_AS_SM; /* Driftsadministrator er systemeier og endrer ikke SMS på landingsplassene */ return true; }
/* Safety Manager per landingsplass (navn), til visning på landingsplassene. */
function staffOf(users) {
  const out = {}; Object.values(users || {}).filter(u => !u.disabled && u.role !== 'admin').forEach(u => (u.airportIds || []).forEach(a => { (out[a] = out[a] || []).push({ id: u.id, name: u.name || u.username, username: u.username || '', role: u.role, funcs: cleanFuncs(u.role, effFuncs(u, a)), full: hasFull(u) }); }));
  return out;
}
function smContacts(users) {
  const out = {}; Object.values(users || {}).filter(u => !u.disabled).forEach(u => (u.airportIds || []).forEach(a => { if (effFuncs(u, a).includes('smgr')) (out[a] = out[a] || []).push(u.name || u.username); }));
  return out;
}
/* Brukeradministrasjonen går mot serveren (ServerUsers i web.js). */
let UserSvc = null;
const ME = () => AUTHUSER || null;
/* Safety Manager administrerer brukere på egne landingsplasser: kan gi rollene Safety Manager, Landingsplassbruker og Lesetilgang,
   og bare tilgang til landingsplasser han selv har. Driftsadministrator administrerer alle. */
const UserScope = {
  within: (me, ids) => Array.isArray(ids) && ids.length > 0 && ids.every(a => myAids(me).includes(a)),
  /* Administrator eier brukerregisteret på sine landingsplasser (rollemodellen 1.111.0). Ingen andre på plassen oppretter brukere. */
  manageable(me, t) { return !!me && (me.role === 'admin' || (isUserAdm(me) && !['admin', 'topadm'].includes(t.role) && this.within(me, t.airportIds) && (t.airportIds || []).every(a => isUserAdm(me, a)))); },
  canCreate(me) { return !!me && (me.role === 'admin' || isUserAdm(me)); },
  roles: me => me && me.role === 'admin' ? ['admin', 'topadm', 'mgmt', 'user', 'reader'] : isUserAdm(me) ? ['mgmt', 'user', 'reader'] : [],
  check(me, role, airportIds) {
    if (!this.canCreate(me)) throw { code: 'forbidden', message: 'Du har ikke tilgang til brukeradministrasjon.' };
    if (!this.roles(me).includes(role)) throw { code: 'forbidden', message: 'Du kan ikke tildele denne tilgangen.' };
    if (me.role !== 'admin' && !this.within(me, airportIds)) throw { code: 'forbidden', message: 'Velg minst én landingsplass. Du kan bare gi tilgang til dine egne landingsplasser.' };
  }
};
/* Avdelingsledere kommer bare inn på fanen «Avdelinger og roller», der de endrer sin egen avdeling. Brukere, innstillinger og forslag er for Administrator. */
const canUsers = () => { const me = ME(); return S.role.canAdmin || (!!me && (isUserAdm(me) || isLeader(me))); };
/* Bare Administrator (og Driftsadministrator) endrer tilgang, deaktiverer og sletter. */
const canUsersFull = () => { const me = ME(); return S.role.canAdmin || (!!me && isUserAdm(me)); };
/* Driftsadministrator har ikke innsyn i innholdet på landingsplassene (UI-punkt 1): ingen SMS, dokumentasjon eller samsvar. */
const AP_ROUTES = ['sms', 'adm', 'samsvar', 'kalender', 'opplaering', 'overstyring'];
const routeOk = id => (S.role.canAdmin ? !AP_ROUTES.includes(id) : isTop(ME()) ? id === 'brukere' || id === 'om' : !ROUTES[id] || ROUTES[id].group !== 'admin' || (id === 'brukere' && canUsers()));
/* Siden brukeren sendes til når en side ikke er tillatt. Top-administrator har bare brukerne. */
const homeView = () => (isTop(ME()) ? 'brukere' : 'hub');
/* Skjermene før innlogging. Innloggingen (e-post, passord og tofaktor) ligger i WebGate i web.js. */
const PW_MIN = 12;
const Gate = {
  shell(inner) {
    $('#rail').innerHTML = `<div class="rail-inner">${BRAND(false)}<div class="nav-spacer"></div><div class="rail-foot"><div>LuBaS-portalen</div><div class="lpp-version">${esc(VER)}</div></div></div>`;
    $('#main').className = 'main m-none'; $('#main').innerHTML = `<div class="main-inner"><section class="card p-6 flex flex-col gap-4 max-w-[560px] w-full mx-auto mt-6">${inner}</section></div>`;
    const f = document.querySelector('#main input'); f && f.focus();
  },
  /* Passordfelt med «Vis passord» og varsel når Caps Lock er på (1.15.0). Hendelsene ligger i web.js (Actions.pwToggle og capsSjekk). */
  pw: (id, label, ac) => `<div><label class="label" for="${id}">${label}</label>
    <div class="flex gap-2 items-center"><input id="${id}" class="input" style="flex:1" type="password" autocomplete="${ac}" data-pw="1" required><button type="button" class="btn btn-ghost" data-act="pwToggle" data-for="${id}" aria-controls="${id}" aria-pressed="false">Vis passord</button></div>
    <p class="text-xs" id="${id}-caps" role="status" hidden>Caps Lock er på. Passordet skiller mellom store og små bokstaver.</p></div>`,
  err: m => m ? (m.html ? `<div class="card tone-bad p-3 text-sm self-start" style="max-width:640px;line-height:1.5">${m.html}</div>` : `<div class="chip tone-bad whitespace-normal self-start">${esc(m)}</div>`) : '',
  change(msg, forced) {
    Gate.shell(`<div><div class="eyebrow">${esc(AUTHUSER ? AUTHUSER.name || AUTHUSER.username : '')}</div><h1 class="h-display text-[30px] mt-1">Bytt passord</h1></div>
      ${forced ? '<p>Du har fått et midlertidig passord. Velg ditt eget passord før du fortsetter.</p>' : ''}${Gate.err(msg)}
      <form data-submit="gateChange" class="flex flex-col gap-3">
        ${Gate.pw('gCur', forced ? 'Midlertidig passord (det du nettopp logget inn med)' : 'Nåværende passord', 'current-password')}
        ${Gate.pw('gPw1', 'Nytt passord (minst ' + PW_MIN + ' tegn)', 'new-password')}
        ${Gate.pw('gPw2', 'Gjenta nytt passord', 'new-password')}
        <div class="flex gap-2"><button class="btn btn-primary" type="submit">Lagre nytt passord</button>${forced ? '' : '<button type="button" class="btn" data-act="gateCancel">Avbryt</button>'}</div>
      </form>`);
  }
};
/* ---------- 4e. SMS-modulen ----------
   SMS (sikkerhetsstyring) er en egen app som vises i en innebygd ramme for valgt landingsplass. Den får landingsplass, innlogget bruker,
   rolle og lagring fra portalen gjennom window.LPP_SMS. Kildekoden ligger som tekst i elementet med id «lpp-sms-src»
   (der «<script» er skrevet som «<\script», slik at den ikke tolkes som skript i portalen). */
const SmsHost = {
  frame: null, aid: null, view: 'oversikt', views: null, status: '', unwatch: null, _src: null, pendingOpen: null,
  src() { if (this._src == null) { const el = document.getElementById('lpp-sms-src'); this._src = el ? el.textContent.replace(/<\\(\/?)script/gi, '<$1script') : ''; } return this._src; },
  role() { const me = ME(); if (me) return me.role; return S.role.canAdmin ? 'admin' : S.role.readOnly ? 'reader' : 'user'; },
  /* Master-innstillingene (Driftsadministrator) åpnes i samme ramme, men uten landingsplass. De lagres i meta/smsmaster. */
  MASTER_VIEWS: { m_atm: 'Saker: fagområder', m_frist: 'Saker: frister og eskalering', m_fare: 'Risiko: farebibliotek', m_krit: 'Risiko: kriterier', m_kontroller: 'Kontroller og øvelser', m_forum: 'Møter: forum', m_rev: 'Revisjoner', m_avd: 'Organisasjon: avdelinger', m_roller: 'Organisasjon: roller og kompetansekrav', m_ind: 'Indikatorer', m_rapp: 'Rapporter' },
  mview: 'm_krit',
  master() { const m = S.data.meta.smsmaster; if (!m) return null; const { id, updatedAt, updatedBy, ...rest } = m; return clone(rest); },
  mountMaster(main) {
    if (this.frame && this.aid === '__master' && main.contains(this.frame)) return;
    this.unmount(); this.aid = '__master'; const host = this;
    window.LPP_SMS = {
      ctx: () => { const me = ME(); return { masterMode: true, airportId: '', airportName: 'Alle landingsplasser', user: { name: me ? (me.name || me.username) : 'Driftsadministrator', username: me ? me.username : '', role: 'admin', roleLabel: 'Driftsadministrator' }, canEdit: true, canManage: true, isAdmin: true }; },
      load: () => Promise.resolve(host.master()),
      saveMaster: async m => { const me = ME(), doc = { id: 'smsmaster', ...clone(m), updatedAt: nowIso(), updatedBy: me ? (me.name || me.username) : '' }; await Store.put('meta', doc); S.data.meta.smsmaster = doc; return doc; },
      view: v => { if (host.aid !== '__master') return; if (host.mview !== v) { host.mview = v; renderRail(); } },
      status: () => {},
      initialView: () => host.mview
    };
    main.innerHTML = '<div class="sms-wrap"><iframe class="sms-frame" title="SMS – master-innstillinger"></iframe></div>';
    this.frame = main.querySelector('iframe'); this.frame.srcdoc = this.src();
  },
  /* Broen lages per landingsplass, så en ramme aldri kan lagre til en annen landingsplass enn den ble åpnet for. key skiller SMS-siden fra
     organisasjonsfanene under Brukere og organisasjon (samme data, egen ramme). */
  bridge(aid, key, extraCtx) {
    const host = this;
    return {
      ctx: () => { const role = host.role(), a = S.data.airports[aid] || {}; return { master: host.master(), airportId: aid, airportName: a.name || aid, icao: a.icao || '', oppstart: a.oppstart || null, prevLogin: (AUTHUSER && AUTHUSER.prevLogin) || null, firstLogin: !!(AUTHUSER && !AUTHUSER.prevLogin), user: modUser(role, aid), people: modPeople(aid), funcLabels: FUNC_LABEL, canEdit: modCanEdit('sms', role), canManage: isSmUser(ME(), aid) || hasFull(ME()), isAdmin: role === 'admin', ...(extraCtx || {}) }; },
      load: () => Store.smsGet(aid),
      patch: p => Store.smsPatch(aid, p),
      subscribe: cb => { if (host.aid !== key) return; host.unwatch && host.unwatch(); host.unwatch = Store.smsWatch(aid, cb); },
      view: (v, views) => { if (host.aid !== key || extraCtx) return; const changed = host.view !== v || !host.views; host.view = v; host.views = views; if (changed) renderRail(); },
      status: t => { host.status = t; },
      initialView: () => extraCtx ? extraCtx.orgMode === 'innst' ? 'org_innst' : 'org_avd' : host.view,
      /* Varsler: antall uleste vises ved navnet nederst i menyen. */
      badge: (n, over) => { if (host.aid !== key || extraCtx) return; n = +n || 0; over = !!over && n > 0; if (host.badge !== n || host.badgeOver !== over) { host.badge = n; host.badgeOver = over; renderRail(); } },
      /* Dokumenter i dokumentasjonen som den innloggede må lese («lest og forstått»), eller har ansvaret for å revidere innen 30 dager. */
      docs: async () => {
        if (!modOn('adm')) return [];
        await Ads.load(aid, true); if (Ads.aid !== aid) return [];
        const soon = lppDay((30));
        return Ads.docs().filter(d => !d.archived).map(d => { const v = Ads.cur(d), mine = d.owner === 'dept' ? !!d.dept && Ads.leads().includes(d.dept) : Ads.hasF(d.owner);
          const pv = Ads.pending(d); return { id: d.id, title: d.title, v: v ? v.v : '', vid: v ? v.id : '', read: Ads.mustRead(d), review: mine && v && d.review && d.review <= soon ? d.review : '', approve: pv && Ads.canApprove(d) ? pv.v : '' }; }).filter(x => x.read || x.review || x.approve);
      },
      /* Sikkerhetsmeldinger til andre landingsplasser */
      airports: async () => (await Store.airportNames()).filter(a => a.id !== aid),
      sendTo: (to, msg) => Store.smsInbox(to, { ...msg, fromAid: aid, fromName: (S.data.airports[aid] || {}).name || aid }),
      /* Sikkerhetspolicy: dokument i dokumentasjonen med typen «Sikkerhetspolicy» */
      policy: async () => {
        if (!modOn('adm')) return null;
        await Ads.load(aid); if (Ads.aid !== aid) return null;
        const d = Ads.docs().find(x => x.type === 'Sikkerhetspolicy' && !x.archived); if (!d) return { exists: false };
        const rd = Ads.readers(d), n = rd.filter(p => Ads.hasRead(d, p.id)).length;
        return { exists: true, id: d.id, title: d.title, review: d.review || '', readReq: !!d.readReq, read: n, readers: rd.length };
      },
      /* alle dokumenter med gjeldende versjon og om de er trukket tilbake, så SMS kan varsle når grunnlaget endres. */
      docState: async () => { if (!modOn('adm')) return null; await Ads.load(aid, true); if (Ads.aid !== aid) return null; return Ads.docs().map(d => { const v = Ads.cur(d); return { id: d.id, title: d.title, vid: v ? v.id : '', v: v ? v.v : '', archived: !!d.archived }; }); },
      docList: async () => {
        if (!modOn('adm')) return [];
        await Ads.load(aid); if (Ads.aid !== aid) return [];
        return Ads.docs().filter(d => !d.archived).map(d => { const v = Ads.cur(d), rd = d.readReq ? Ads.readers(d) : [];
          return { id: d.id, title: d.title, type: d.type, v: v ? v.v : '', review: d.review || '', readReq: !!d.readReq, read: rd.filter(p => Ads.hasRead(d, p.id)).length, readers: rd.length }; });
      },
      download: (name, data, mime) => offerDownload(name, data, mime),
      /* Bilder til «Meld fra» (D2): lagres som filer på landingsplassen. Serveren sjekker skrivetilgang ved opplasting og lesetilgang ved henting. */
      photoPut: (blob, name) => Store.filePut(aid, new File([blob], name || 'bilde.jpg', { type: 'image/jpeg' })),
      photoUrl: async ref => URL.createObjectURL(await Store.fileGet(aid, ref)),
      /* Startsiden (Liam 11.12.2026): brukerens valg av felt og rekkefølge. Lagres per bruker på serveren, ellers i nettleseren. */
      startGet: () => { if (SERVER) return (AUTHUSER && AUTHUSER.start) || null; try { return JSON.parse(localStorage.getItem('lubas-start') || 'null'); } catch (e) { return null; } },
      startSet: async start => { if (SERVER) { const r = await Api.call('startSet', { start }); if (AUTHUSER) AUTHUSER.start = r.start; return r.start; } localStorage.setItem('lubas-start', JSON.stringify(start)); return start; },
      /* Oppgaver fra portalen (forslag til Safety Manager) til Min oversikt i SMS, og hopp til en side i portalen */
      modTasks: async () => { const a = S.data.airports[aid]; if (!a) return []; let mc = ModCache.get(a); if (!mc) { await new Promise(r => setTimeout(r, 800)); mc = ModCache.get(a); } const l = airportTasks(a, mc || { sms: null, app: null }).filter(t => t.src !== 'SMS').map(t => ({ ...t, mod: (MODULES.find(m => m.id === t.to) || {}).short || t.src }));
        /* lokal administrator ser nye forslag fra brukerne som oppgave på Min oversikt. */
        if (isSmUser(ME())) { if (!S.ui.feedback.at) { try { S.feedback = await Store.feedbackList(); S.ui.feedback.at = Date.now(); } catch (e) { /* ingen tilgang */ } } const n = fbWaiting(); if (n) l.unshift({ text: `${n} ${n === 1 ? 'nytt forslag' : 'nye forslag'} fra brukerne venter på svar`, mod: 'Forslag', to: 'brukere:forslag', ref: '', due: '', owner: '' }); }
        return l; },
      goModule: v => { if (host.aid !== key) return; if (v === 'brukere:forslag') { S.ui.users.tab = 'forslag'; return go('brukere'); } go(v); },
      openDoc: id => { S.ui.ads = S.ui.ads || { q: '', type: '', dept: '', open: null, form: null, confirm: null }; S.ui.ads.open = id; go('adm'); },
      /* 1.21.0: en post som skal åpnes når SMS er lastet (bevis fra samsvarsovervåkingen). Brukes én gang. */
      takeOpen: () => { if (host.aid !== key || extraCtx) return null; const r = host.pendingOpen || null; host.pendingOpen = null; return r; },
      /* Rapporter fra SMS lagres i dokumentasjonen som HTML-dokumenter med typen «SMS-rapport». Samme tittel samme dag = ny versjon. */
      saveDoc: async ({ title, html, type }) => { type = type || 'SMS-rapport';
        if (!modOn('adm')) throw { message: 'Dokumentasjonen er ikke slått på.' };
        await Ads.load(aid, true); if (Ads.aid !== aid) throw { message: 'Dokumentasjonen er ikke klar.' };
        const me = ME(), by = me ? me.id : '', byName = me ? (me.name || me.username) : '';
        const file = new File([html], fsName(title).slice(0, 60) + '.html', { type: 'text/html' }), fr = await Store.filePut(aid, file);
        const old = Ads.docs().find(d => (d.type === type || d.type === 'SMS-rapport') && d.title === title && !d.archived);
        if (old) { const d = clone(old); d.versions = [...(d.versions || []), { id: 'v' + Date.now().toString(36), v: String((d.versions || []).length + 1), date: lppDay(), note: 'Laget på nytt fra SMS', by, byName, file: fr }]; d.updatedAt = nowIso(); await Ads.save(d); return { updated: true, id: d.id }; }
        const d = { id: 'doc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title, type, dept: '', owner: 'smgr', review: '', readReq: false, readDepts: [], reads: {}, createdAt: nowIso(), updatedAt: nowIso(), versions: [{ id: 'v' + Date.now().toString(36), v: '1', date: lppDay(), note: 'Laget fra SMS', by, byName, file: fr }] };
        await Ads.save(d); return { updated: false, id: d.id };
      },
      /* Fra SMS til Brukere og organisasjon (organisasjonen settes opp der) */
      openUsers: tab => { S.ui.users.tab = tab || 'avd'; S.ui.users.orgAid = aid; go('brukere'); }
    };
  },
  mount(main) {
    const ap = curAirport();
    if (!ap) { this.unmount(); main.innerHTML = `<div class="main-inner">${viewHub()}</div>`; return; }
    if (!this.src()) { this.unmount(); main.innerHTML = `<div class="main-inner"><section class="card empty"><h3>SMS er ikke med i denne versjonen</h3></section></div>`; return; }
    if (this.frame && this.aid === ap.id && main.contains(this.frame)) return;
    this.unmount(); if (this.aid !== ap.id) { this.badge = 0; this.badgeOver = false; } this.aid = ap.id;
    window.LPP_SMS = this.bridge(ap.id, ap.id, null);
    main.innerHTML = '<div class="sms-wrap"><iframe class="sms-frame" title="SMS – sikkerhetsstyring for landingsplassen"></iframe></div>';
    this.frame = main.querySelector('iframe'); this.frame.srcdoc = this.src();
  },
  /* Avdelinger og roller / Innstillinger for landingsplassen under Brukere og organisasjon: SMS-registeret for landingsplassen i en egen ramme under fanene. */
  mountOrg(main, tab) {
    const ap = orgAirport();
    if (!ap) { this.unmount(); main.innerHTML = `<div class="main-inner">${usersHead()}<section class="card empty"><h3>Ingen landingsplass</h3><p>Opprett landingsplassen i flyplassregisteret først.</p></section></div>`; return; }
    const key = `__org:${ap.id}:${tab}`;
    if (this.frame && this.aid === key && main.contains(this.frame)) { const h = main.querySelector('.org-head'); if (h) h.innerHTML = usersHead(); return; }
    this.unmount(); this.aid = key;
    window.LPP_SMS = this.bridge(ap.id, key, { orgMode: tab });
    main.innerHTML = `<div class="main-inner org-head" style="padding-bottom:12px">${usersHead()}</div><div class="sms-wrap" style="height:calc(100vh - 40px)"><iframe class="sms-frame" title="SMS – ${tab === 'innst' ? 'innstillinger for landingsplassen' : 'avdelinger og roller'}"></iframe></div>`;
    this.frame = main.querySelector('iframe'); this.frame.srcdoc = this.src();
  },
  unmount() { this.unwatch && this.unwatch(); this.unwatch = null; this.frame = null; this.aid = null; this.views = null; },
  win() { try { return this.frame && this.frame.contentWindow; } catch { return null; } }
};
/* Innlogget bruker og brukerne på landingsplassen, slik SMS får dem. */
function modUser(role, aid) { const me = ME(), mf = myFuncs(aid); return { full: hasFull(me), id: me ? me.id : '', name: me ? (me.name || me.username) : 'Bruker', username: me ? me.username : '', role, roleLabel: [...(['user', 'mgmt'].includes(role) && mf.length ? [] : [ROLE_LABEL[role] || role]), ...mf.map(f => FUNC_LABEL[f])].join(', '), funcs: mf }; }
function modPeople(aid) { return clone((S.staff || {})[aid] || []); }
const Store = {
  b: null, unsub: null,
  use(backend) {
    this.unsub && this.unsub();
    this.b = backend; S.storage = backend.kind;
    this.unsub = backend.start((data, complete) => {
      S.data = { airports: data.airports || {}, meta: data.meta || {} };
      if (data.contacts) S.contacts = data.contacts;
      if (data.staff) S.staff = data.staff;
      if (complete) S.loading = false; ensureAirport();
      if (complete && S.landPending) { S.landPending = false; applyLanding(); }
      scheduleRender();
    });
  },
  watchAirport() { /* ingen compliance-data å følge (ACM er fjernet) */ },
  put(c, o) { return this.b.put(c, o); }, del(c, id) { return this.b.del(c, id); },
  putMany(c, a, p) { return this.b.putMany(c, a, p); }, delMany(c, a, p) { return this.b.delMany(c, a, p); },
  modGet(mod, aid) { return this.b.modGet ? this.b.modGet(mod, aid) : Promise.resolve(null); },
  filePut(aid, file) { if (!this.b.filePut) return Promise.reject({ code: 'unsupported', message: 'Filer kan ikke lastes opp her.' }); return this.b.filePut(aid, file); },
  fileGet(aid, ref) { if (!this.b.fileGet) return Promise.reject({ code: 'unsupported', message: 'Filer kan ikke åpnes her.' }); return this.b.fileGet(aid, ref); },
  modPatch(mod, aid, p, opts) { if (!this.b.modPatch) return Promise.reject({ code: 'unsupported', message: 'Kan ikke lagres her.' }); return this.b.modPatch(mod, aid, p, opts); },
  modWatch(mod, aid, cb) { return this.b.modWatch ? this.b.modWatch(mod, aid, cb) : () => {}; },
  /* Tøm brukerdata før ny versjon. Serveren tar sikkerhetskopi selv; andre lagringer tømmer moduldataene per landingsplass. */
  async clearUserData() {
    if (this.b.clearUserData) return this.b.clearUserData();
    let moduler = 0;
    for (const a of Object.values(S.data.airports)) for (const mod of ['sms', 'adm']) { const d = await this.modGet(mod, a.id); if (d && Object.keys(d).length) { await this.modPatch(mod, a.id, { v: 1, keys: Object.fromEntries(Object.keys(d).map(k => [k, { t: 'set', del: true }])) }, { adminOp: true }); moduler++; } }
    return { ok: true, moduler, vurderinger: null, filer: null };
  },
  smsInbox(aid, msg) { if (this.b.smsInbox) return this.b.smsInbox(aid, msg); const me = ME(), m0 = { ...msg, by: me ? (me.name || me.username) : '', at: lppStamp(), status: 'Ny' }; return this.modPatch('sms', aid, { v: 1, keys: { inbox: { t: 'arr', id: 'id', up: [m0], rm: [], nw: [m0.id], order: [m0.id] } } }); },
  airportNames() { return this.b.airportNames ? this.b.airportNames() : Promise.resolve(Object.values(S.data.airports).filter(a => !a.archived).map(a => ({ id: a.id, name: a.name || a.id }))); },
  smsGet(aid) { return this.modGet('sms', aid); }, smsPatch(aid, p) { return this.modPatch('sms', aid, p); }, smsWatch(aid, cb) { return this.modWatch('sms', aid, cb); },
  feedbackList() { return this.b.feedbackList ? this.b.feedbackList() : Promise.resolve([]); }, feedbackAdd(f) { return this.b.feedbackAdd ? this.b.feedbackAdd(f) : Promise.reject({ code: 'unsupported', message: 'Tilbakemeldinger kan ikke lagres her.' }); }, feedbackSet(id, p) { return this.b.feedbackSet ? this.b.feedbackSet(id, p) : Promise.resolve(); },
  /* 1.100.0: veiledningene og opplæringsvideoene hentes fra serveren. */
  veiledning() { return this.b.veiledning ? this.b.veiledning() : Promise.reject({ code: 'unsupported', message: 'Veiledningene kan ikke hentes her.' }); },
  veiledningVideo(id) { return this.b.veiledningVideo ? this.b.veiledningVideo(id) : Promise.reject({ code: 'unsupported', message: 'Videoen kan ikke hentes her.' }); },
  backupList() { return this.b.backupList ? this.b.backupList() : Promise.resolve([]); }, backupRead(n) { return this.b.backupRead ? this.b.backupRead(n) : Promise.resolve(null); },
};

/* Hvor brukeren lander etter innlogging: rett i SMS Min oversikt for sin landingsplass. Med flere landingsplasser velges landingsplass først.
   Driftsadministrator lander på landingsplassoversikten. Settes bare ved innlogging (S.landPending), ikke ved oppfrisking. */
function applyLanding() {
  const me = ME(); if (!me) return;
  if (me.role === 'admin') { S.view = 'hub'; history.replaceState(null, '', '#hub'); return; }
  if (isTop(me)) { S.view = 'brukere'; history.replaceState(null, '', '#brukere'); return; }
  const as = airportList();
  if (as.length === 1 && modOn('sms')) { selectAirport(as[0].id); S.ui.rail.ap = as[0].id; S.ui.rail.lp = true; SmsHost.view = 'oversikt'; S.view = 'sms'; history.replaceState(null, '', '#sms'); return; }
  S.view = 'hub'; history.replaceState(null, '', '#hub');
}

/* ---------- 9. Tilstand ---------- */
const S = {
  contacts: {}, staff: {},
  view: 'hub', loading: false, storage: 'server',
  data: { airports: {}, meta: {} },
  airportId: lsGet('lpp.airport', null),
  role: { canAdmin: true, readOnly: false },
  ui: {
    rail: { admin: null, lp: null, ap: undefined },
    airports: { editing: null, draft: null, confirmDel: null },
    settings: { busy: null },
    users: { list: null, audit: null, loading: false, drafts: {}, error: null, form: null, secret: null, confirmDel: null },
    feedback: { loading: false, at: 0, filter: 'nye', error: null }, compare: { rows: null, loading: false, at: 0 },
    modal: null
  },
  pendingRender: false
};
const allAirports = () => Object.values(S.data.airports).sort((a, b) => String(a.name).localeCompare(String(b.name), 'nb'));
const airportList = () => Object.values(S.data.airports).filter(a => !a.archived).sort((a, b) => String(a.name).localeCompare(String(b.name), 'nb'));
const curAirport = () => S.data.airports[S.airportId] || null;
function ensureAirport() {
  const as = airportList();
  if (!as.length) { S.airportId = null; Store.watchAirport(null); return; }
  if (!S.data.airports[S.airportId] || S.data.airports[S.airportId].archived) { S.airportId = as[0].id; lsSet('lpp.airport', S.airportId); }
  Store.watchAirport(S.airportId);
}
function scheduleRender() {
  const a = document.activeElement;
  if (a && a.closest && a.closest('#main') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !['checkbox', 'radio', 'file'].includes(a.type)) { S.pendingRender = true; return; }
  renderAll();
}
document.addEventListener('focusout', () => { setTimeout(() => { if (S.pendingRender) { const a = document.activeElement; if (!(a && a.closest && a.closest('#main') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { S.pendingRender = false; renderAll(); } } }, 0); });

const Toast = {
  show(msg, tone = 'info', ms = 4500) { const el = document.createElement('div'); el.className = 'toast tone-' + tone; el.setAttribute('role', tone === 'bad' ? 'alert' : 'status'); el.textContent = msg; $('#toasts').appendChild(el); setTimeout(() => el.remove(), ms); },
  ok(m) { this.show(m, 'ok'); }, warn(m) { this.show(m, 'warn', 7000); }, err(m) { this.show(m, 'bad', 9000); }
};
/* 1.18.0: kopien utenfor webhotellet. Tre steg for Driftsadministrator: e-postadresse, kopinøkkel, test. */
function kopiKort(u) {
  if (u.copy == null && !u.copyLoading) { u.copyLoading = true; Api.call('copyStatus').then(r => { u.copy = r; }).catch(() => { u.copy = { feil: true }; }).finally(() => { u.copyLoading = false; if (S.view === 'innstillinger') renderMain(); }); }
  const c = u.copy; if (!c) return '<p class="text-xs text-muted">Henter status …</p>';
  if (c.feil) return '<p class="text-sm">Statusen kunne ikke hentes. Last siden på nytt.</p>';
  const s = c.siste, ok = t => `<span style="color:rgb(var(--ok))">✓</span> ${t}`, ikke = t => `<span class="text-muted">○</span> ${t}`;
  const sist = !s ? 'Ingen kopi er laget ennå.' : s.ok ? `Siste kopi: ${esc(fmtTid(s.at))}, ${esc(s.status)}.` : `Siste forsøk feilet ${esc(fmtTid(s.at))}: ${esc(s.feil || '')}`;
  return `<ol class="text-sm flex flex-col gap-1" style="list-style:none;padding:0;margin:0">
      <li>${c.epost ? ok('E-post: <b>' + esc(c.epost) + '</b>') : ikke('Velg e-postadresse for kopien')}</li>
      <li>${c.paa ? ok(c.iConfig ? 'Kopinøkkel står i config.php' : 'Kopinøkkel laget ' + esc(fmtTid(c.nokkelLaget))) : ikke('Lag kopinøkkel og lagre filen')}</li>
      <li>${s && s.ok ? ok('Kopien er sendt') : ikke('Send en kopi for å teste')}</li></ol>
    ${c.smtp ? '' : '<p class="text-sm" style="color:rgb(var(--bad))">E-post er ikke satt opp på serveren ennå. Kopien kan ikke sendes før det er gjort.</p>'}
    <p class="text-xs text-muted">${sist}</p>
    <div class="grid gap-2 sm:grid-cols-2">
      <label class="text-sm">E-postadresse for kopien<input class="input mt-1" type="email" data-bind="ui.settings.copyMail" value="${esc(u.copyMail ?? c.epost ?? '')}" autocomplete="off"></label>
      <label class="text-sm">Ditt passord (for å bekrefte)<input class="input mt-1" type="password" data-bind="ui.settings.copyPw" value="${esc(u.copyPw || '')}" autocomplete="current-password"></label>
    </div>
    <div class="flex flex-wrap gap-2"><button class="btn" data-act="copyMail">Lagre e-postadresse</button>${c.iConfig ? '' : `<button class="btn ${c.paa ? '' : 'btn-primary'}" data-act="copyKey">${c.paa ? 'Lag ny kopinøkkel' : 'Lag kopinøkkel'}</button>`}<button class="btn" data-act="copyNow"${c.paa && c.epost ? '' : ' disabled'}>Send kopi nå</button></div>
    ${c.paa && !c.iConfig ? '<p class="text-xs text-muted">Lager du en ny kopinøkkel, trenger du fortsatt den gamle filen for å åpne kopier som er sendt før.</p>' : ''}
    ${u.copyKeyDone ? `<div class="text-sm" style="color:rgb(var(--ok))">${esc(u.copyKeyDone)}</div>` : ''}
    ${u.copyRes ? `<div class="text-sm" style="color:rgb(var(--${u.copyRes.ok ? 'ok' : 'bad'}))">${esc(u.copyRes.txt)}</div>` : ''}
    <details class="text-sm"><summary>Kontroller loggen mot en e-post</summary>
      <p class="text-xs text-muted mt-1">Hver e-post med kopien har en linje og en kontrollsum for loggen. Skriv dem inn for å se at loggen ikke er endret i ettertid.</p>
      <div class="grid gap-2 sm:grid-cols-3 mt-1"><label class="text-sm">Linje<input class="input mt-1" inputmode="numeric" data-bind="ui.settings.ankNr" value="${esc(u.ankNr || '')}" autocomplete="off"></label>
      <label class="text-sm sm:col-span-2">Kontrollsum<input class="input mt-1" data-bind="ui.settings.ankHash" value="${esc(u.ankHash || '')}" autocomplete="off"></label></div>
      <div class="mt-2"><button class="btn" data-act="logAnchor">Kontroller kontrollsum</button></div>
      ${u.ankRes ? `<div class="text-sm mt-1" style="color:rgb(var(--${u.ankRes.ok ? 'ok' : 'bad'}))">${esc(u.ankRes.txt)}</div>` : ''}
    </details>`;
}
const fmtTid = iso => iso ? new Date(iso).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }) : '—';
async function offerDownload(filename, data, mime) {
  const url = URL.createObjectURL(new Blob([data], { type: mime })); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- 10. Views ---------- */
const ROUTES = {
  flyplasser: { group: 'admin', label: 'Landingsplassregister' }, smsdata: { group: 'admin', label: 'Data per landingsplass', parent: 'smsinnst' }, brukere: { group: 'admin', label: 'Brukere og organisasjon' }, logg: { group: 'admin', label: 'Logg' }, tilbakemeldinger: { group: 'admin', label: 'Tilbakemeldinger' }, sammenligning: { group: 'admin', label: 'Sammenligning' }, smsinnst: { group: 'admin', label: 'SMS – innstillinger og data' }, adminnst: { group: 'admin', label: 'Dokumentasjon', parent: 'smsinnst' }, innstillinger: { group: 'admin', label: 'Sikkerhetskopi og lagring' }, om: { group: 'client', label: 'Om portalen' },
  hub: { group: 'client', label: 'Landingsplasser' },
  sms: { group: 'client', label: 'SMS' }, adm: { group: 'client', label: 'SMS – Dokumentasjon' }
};
/* Merket og logoen deles med modulene til utskrift (window.LPP_MERKE, window.LPP_LOGO). */
window.LPP_MERKE = null; /* settes etter at MERKE er definert */
/* ---------- Versjon ----------
   Versjonsnummeret vises nederst i menyen og under Sikkerhetskopi og lagring, så det aldri er tvil om hvilken fil som testes. */

/* Versjonen følger oppdateringspakkene (taggen i repoet, for eksempel v1.1.0). */
const VER = 'LuBaS 1.117.0 (testfase)';
/* Merket fra designprofilen (eget design, ikke Luftforsvarets offisielle våpenmerke). Brukes i menyen, på innloggingen og som fanikon.
   Brukes også på utskrifter fra modulene. */
/* Logoene (SVG i kilde/logo) settes inn av bygg/bygg.py. App-ikonet er fanikon og merke på utskrifter. */
const LOGO_STD = { merke: '__LOGO_IKON__', lys: '__LOGO_LYS__', mork: '__LOGO_MORK__', meny: '__LOGO_MORK_MENY__' };
let MERKE = LOGO_STD.merke, LOGO_LYS = LOGO_STD.lys, LOGO_MORK = LOGO_STD.mork, LOGO_MORK_MENY = LOGO_STD.meny, LOGO_EGEN = { lys: null, mork: null };
window.LPP_MERKE = MERKE; window.LPP_LOGO = LOGO_LYS;
/* Driftsadministrator kan bytte logoen (PNG fra serveren). Den lyse brukes på lys bakgrunn og utskrift, den mørke i menyen og i mørk modus. */
function applyLogo(l) {
  l = l || {}; LOGO_EGEN = { lys: l.lys || null, mork: l.mork || null };
  LOGO_LYS = l.lys || l.mork || LOGO_STD.lys; LOGO_MORK = l.mork || l.lys || LOGO_STD.mork; LOGO_MORK_MENY = l.mork || l.lys || LOGO_STD.meny; MERKE = l.lys || l.mork || LOGO_STD.merke;
  window.LPP_MERKE = MERKE; window.LPP_LOGO = LOGO_LYS;
  try { let k = document.querySelector('link[rel="icon"]'); if (!k) { k = document.createElement('link'); k.rel = 'icon'; document.head.appendChild(k); } k.href = MERKE; } catch { /* uten fanikon */ }
}
/* Den lyse logoen på innloggingen og Om-siden (mørk i mørk modus), den mørke i sidemenyen. */
const BRAND = (lg) => lg ? `<div class="brand brand-lg"><img class="lb-logo lb-lys" src="${LOGO_LYS}" alt="LuBaS – Luft- og bakke sikkerhetsstyringssystem"><img class="lb-logo lb-mork" src="${LOGO_MORK}" alt="LuBaS – Luft- og bakke sikkerhetsstyringssystem"></div>`
  : `<div class="brand"><img class="lb-meny" src="${LOGO_MORK_MENY}" alt="LuBaS"></div>`;
/* Modulens fargeklasse (CSS: .m-sms). Rutene under Driftsadministrator får modulens farge også. */
const MOD_CLS = { sms: 'm-sms', adm: 'm-sms' };
const ROUTE_MOD = { sms: 'sms', smsinnst: 'sms', smsdata: 'sms', adm: 'sms', adminnst: 'sms' };
const modClsOf = id => MOD_CLS[ROUTE_MOD[id] || id] || '';
applyLogo(null);
/* én modul per landingsplass, SMS. Dokumentasjonen (ADM) er en del av SMS og vises i SMS-menyen. ACM og AAM er fjernet. */
const MODULES = [
  { id: 'sms', short: 'SMS', name: 'SMS – Safety Management System', status: 'aktiv', admin: 'smsinnst', desc: 'Sikkerhetsstyring for landingsplassen: Min oversikt, sikkerhetsbilde, saker, risiko, endringer, kontroller, møter, arbeid, journal, revisjoner, sikkerhetsmeldinger, dokumentasjon, organisasjon og kompetanse, og rapporter.' },
  { id: 'adm', short: 'SMS', name: 'SMS – Dokumentasjon', status: 'aktiv', admin: 'adminnst', inSms: true, desc: 'Landingsplassens dokumenter: flyplasshåndbok, prosedyrer, instrukser og kart, med versjoner, godkjenning, revisjonsfrister og «lest og forstått».' }
];
const NAV_MODULES = MODULES.filter(m => !m.inSms);

/* Tilgjengelig for alle landingsplasser (Driftsadministrator → Moduler). */
const modAvail = m => { if (typeof m === 'string') m = MODULES.find(x => x.id === m) || {}; return m.status === 'aktiv'; };
/* SMS og dokumentasjonen er alltid på. */
const modOn = m => modAvail(m);
/* Regelverkets egen betegnelse, utledet av regelverk, paragraf og nivå. */
const head = (eyebrow, title, lede, right = '') => `<header class="flex flex-wrap items-end justify-between gap-4"><div class="min-w-0"><div class="eyebrow">${esc(eyebrow)}</div><h1 class="h-display text-[34px] sm:text-[40px] mt-1">${esc(title)}</h1>${lede ? `<p class="lede mt-2">${lede}</p>` : ''}</div>${right ? `<div class="flex flex-wrap items-center gap-2">${right}</div>` : ''}</header>`;

document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('#rail .nav-item, #rail .mob-sub button'); if (t && S.ui.mobMenu) setTimeout(() => { S.ui.mobMenu = false; renderRail(); }, 0); });
/* CSV fra Excel: skilletegn ; , eller tabulator, og anførselstegn rundt felt. */
function csvRows(t) {
  t = String(t || '').replace(/^﻿/, ''); const first = t.split('\n')[0] || '', sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === sep) { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(x => x !== ''));
}
function renderRail() {
  const R = S.ui.rail, me = ME();
  const modIds = MODULES.map(m => m.id), inMod = modIds.includes(S.view), inAp = inMod;
  const ap = inAp ? curAirport() : null, curMod = inMod ? MODULES.find(m => m.id === 'sms') : null;
  const isAdminRoute = (ROUTES[S.view] || {}).group === 'admin';
  /* Menyen viser bare det nivået du står på: Driftsadministrator, landingsplassene, én landingsplass med modulene, eller én modul med sidene sine.
     En tilbakeknapp tar deg ett nivå opp. */
  const adminOpen = R.admin != null ? R.admin : isAdminRoute;
  const GEN = ['flyplasser', 'brukere', 'sammenligning', 'logg', 'tilbakemeldinger', 'innstillinger'];
  const nav = (id, cls = '', label = '') => { const r = ROUTES[id]; const count = id === 'flyplasser' ? Object.keys(S.data.airports).length : id === 'tilbakemeldinger' ? ((S.feedback || []).filter(f => f.status !== 'behandlet').length || null) : null; return `<a href="#${id}" class="nav-item ${cls} ${S.view === id ? 'is-active' : ''}">${cls ? '<span class="nav-dot"></span>' : ''}<span class="flex-1 min-w-0 truncate">${esc(label || r.label)}</span>${count != null ? `<span class="nav-count tabnum">${count}</span>` : ''}</a>`; };
  const back = (href, label, act = '') => `<a href="${href}" class="nav-item nav-back" ${act ? `data-act="${act}"` : ''}><span class="chev">‹</span><span class="flex-1 min-w-0 truncate">${esc(label)}</span></a>`;
  /* Driftsadministrator: Generelt (register, brukere, logg, sikkerhetskopi) og Moduler (av/på og innstillingene for hver modul). Hver gruppe åpnes for seg. */
  const adminMenu = () => {
    if (!S.role.canAdmin) return '';
    if (!adminOpen) return `<button type="button" class="nav-group nav-toggle" data-act="railToggle" data-g="admin" aria-expanded="false">Driftsadministrator<span class="chev">▸</span></button>`;
    const modRoute = MODULES.some(m => m.admin === S.view || (ROUTES[S.view] || {}).parent === m.admin);
    const genOpen = R.gen != null ? R.gen : GEN.includes(S.view), modsOpen = R.mods != null ? R.mods : modRoute;
    const mods = NAV_MODULES.filter(m => m.admin && m.status === 'aktiv').map(m => nav(m.admin, MOD_CLS[m.id], 'Innstillinger') + ((S.view === m.admin || (ROUTES[S.view] || {}).parent === m.admin) ? (() => { const kids = Object.keys(ROUTES).filter(k => ROUTES[k].parent === m.admin); const mv = m.admin === 'smsinnst' ? Object.entries(SmsHost.MASTER_VIEWS).map(([k, l]) => `<button type="button" class="nav-item ${S.view === 'smsinnst' && SmsHost.mview === k ? 'is-active' : ''}" data-act="smsMasterGo" data-v="${k}">${esc(l)}</button>`).join('') : ''; return kids.length || mv ? `<div class="nav-sub nav-sub3">${mv}${kids.map(k => nav(k)).join('')}</div>` : ''; })() : '')).join('');
    return `<button type="button" class="nav-group nav-toggle" data-act="railToggle" data-g="admin" aria-expanded="true">Driftsadministrator<span class="chev">▾</span></button>
      <button type="button" class="nav-item nav-sec ${genOpen ? 'is-open' : ''}" data-act="railToggle" data-g="gen" aria-expanded="${genOpen}"><span class="flex-1">Generelt</span><span class="chev">${genOpen ? '▾' : '▸'}</span></button>
      ${genOpen ? `<div class="nav-sub">${GEN.map(k => nav(k, '', k === 'brukere' ? 'Brukere' : '')).join('')}</div>` : ''}
      <button type="button" class="nav-item nav-sec ${modsOpen ? 'is-open' : ''}" data-act="railToggle" data-g="mods" aria-expanded="${modsOpen}"><span class="flex-1">SMS</span><span class="chev">${modsOpen ? '▾' : '▸'}</span></button>
      ${modsOpen ? `<div class="nav-sub">${mods}</div>` : ''}`;
  };
  /* Nivå 3: én modul med sidene sine, og en tilbakeknapp til landingsplassen. */
  const moduleMenu = () => {
    /* dokumentasjonen (tidligere ADM) er en side i SMS-menyen, etter Sikkerhetsmeldinger. */
    const h = SmsHost, inDocs = S.view === 'adm';
    const docBtn = `<a href="#adm" class="nav-item ${inDocs ? 'is-active' : ''}">${lppIco('doc', 'nav-ico')}<span>Dokumentasjon</span></a>`;
    const entries = h.views ? Object.entries(h.views).filter(([k]) => k !== 'oversikt') : [];
    const at = entries.findIndex(([k]) => k === 'laering');
    const items = entries.map(([k, v]) => `<button type="button" class="nav-item ${!inDocs && h.view === k ? 'is-active' : ''}" data-act="smsGo" data-v="${esc(k)}">${lppIco(LPP_VIEW_ICONS[k], 'nav-ico')}<span>${esc(v[0])}</span></button>`);
    items.splice(at >= 0 ? at + 1 : items.length, 0, docBtn);
    /* Nettversjonen: samsvarsovervåking på alle landingsplasser, med kravregister for hvert regelverk */
    const cap = curAirport(); if (cap && ROUTES.samsvar) items.push(`<a href="#samsvar" class="nav-item ${S.view === 'samsvar' ? 'is-active' : ''}">${lppIco('check', 'nav-ico')}<span>Samsvarsovervåking</span></a>`);
    /* 1.103.0: opplæring i styringssystemet, for alle med tilgang til plassen */
    if (cap && ROUTES.opplaering) items.push(`<a href="#opplaering" class="nav-item ${S.view === 'opplaering' ? 'is-active' : ''}">${lppIco('cap', 'nav-ico')}<span>Opplæring</span></a>`);
    /* 1.105.0: bevisste avvik fra systemet (overstyringer med begrunnelse) */
    if (cap && ROUTES.overstyring) items.push(`<a href="#overstyring" class="nav-item ${S.view === 'overstyring' ? 'is-active' : ''}">${lppIco('flag', 'nav-ico')}<span>Bevisste avvik</span></a>`);
    /* Samme deling som #nav i SMS (MENU_DAILY): Daglig og Styring. */
    const DAG = ['kalender', 'rapporter', 'sikring', 'arbeid', 'journal'];
    const dagN = entries.filter(([k]) => DAG.includes(k)).length;
    const dagSet = new Set(entries.filter(([k]) => DAG.includes(k)).map(([k]) => `data-v="${esc(k)}"`));
    const isDag = html => [...dagSet].some(a => html.includes(a));
    const dag = items.filter(isDag), sty = items.filter(x => !isDag(x));
    const pages = dagN && sty.length ? `<div class="nav-sub-head nav-grp-rail" role="presentation">Daglig</div>${dag.join('')}<div class="nav-sub-head nav-grp-rail" role="presentation">Styring</div>${sty.join('')}` : items.join('');
    const many = S.role.canAdmin || airportList().length > 1;
    return `${many ? back('#hub', 'Landingsplasser') : ''}
      ${(() => { const sa = curAirport() || {}, inner = `<span class="nav-dot"></span><span class="nav-mod-code">${esc(sa.icao || curMod.short)}</span><span class="nav-mod-name truncate">${esc(sa.name || curMod.name.replace(/^[A-Z]+ – /, ''))}</span>`;
        /* Bytt plass rett fra navnet (som i appen). Listen er plassene serveren har gitt brukeren tilgang til. */
        const andre = airportList().filter(a => a.id !== sa.id);
        if (!andre.length) return `<div class="nav-mod ${MOD_CLS[curMod.id] || ''}">${inner}</div>`;
        return `<details class="nav-mod-sw"><summary class="nav-mod ${MOD_CLS[curMod.id] || ''}" aria-label="Bytt landingsplass. Du er på ${esc(sa.name || '')}">${inner}<span class="nav-mod-chev" aria-hidden="true">▾</span></summary>
          <div class="nav-mod-list" role="group" aria-label="Bytt landingsplass">${andre.map(a => `<button type="button" class="nav-item nav-ap" data-act="hubOpen" data-id="${esc(a.id)}">${a.icao ? `<span class="nav-mod-code" style="font-size:13px">${esc(a.icao)}</span>` : ''}<span class="truncate">${esc(a.name)}</span></button>`).join('')}</div></details>`; })()}
      ${pages ? `<div class="nav-sub nav-pages">${pages}</div>` : ''}`;
  };
  /* Nivå 1: landingsplassene (og Driftsadministrator for systemeier). */
  const topMenu = () => `${adminMenu()}
      <a href="#hub" class="nav-item nav-top ${S.view === 'hub' ? 'is-active' : ''}">Landingsplasser<span class="nav-count tabnum">${airportList().length}</span></a>
      ${typeof minKalPaa === 'function' && minKalPaa() ? `<a href="#kalender" class="nav-item nav-top ${S.view === 'kalender' ? 'is-active' : ''}">Min kalender</a>` : ''}
      ${S.view === 'hub' || !isAdminRoute ? `<div class="nav-sub">${airportList().map(a => `<button type="button" class="nav-item nav-ap" data-act="hubOpen" data-id="${esc(a.id)}"><span class="truncate">${esc(a.name)}</span></button>`).join('') || '<div class="nav-empty">Ingen landingsplasser</div>'}</div>` : ''}`;
  const body = isTop(me) ? '' : ap && curMod ? moduleMenu() : topMenu();
  /* «Min oversikt» øverst på alle nivåer for alle med en landingsplass: SMS-oversikten med oppgaver fra alle modulene. Tallet er uleste varsler. */
  const mineAp = ap || (me && me.role !== 'admin' && !isTop(me) && airportList().length === 1 ? airportList()[0] : null);
  const mine = mineAp && modAvail('sms') && me && me.role !== 'admin' && !isTop(me) ? `<button type="button" class="nav-item nav-mine ${S.view === 'sms' && SmsHost.view === 'oversikt' ? 'is-active' : ''}" data-act="mineOpen" data-id="${esc(mineAp.id)}">${lppIco('home', 'nav-ico')}<span class="flex-1">Min oversikt</span>${SmsHost.badge > 0 ? `<span class="nav-badge${SmsHost.badgeOver ? '' : ' is-calm'}" aria-label="${SmsHost.badge} uleste varsler${SmsHost.badgeOver ? ', noe er over frist' : ''}">${SmsHost.badge}</span>` : ''}</button>` : '';
  const mobAp = ap ? curAirport() : null;
  $('#rail').innerHTML = `<div class="rail-inner${S.ui.mobMenu ? ' mob-open' : ''}">
    ${BRAND(false)}
    ${me ? `<span class="mob-site">${mobAp ? `<b>${esc(mobAp.icao || '')}</b> <span class="truncate">${esc(mobAp.name || '')}</span>` : ''}</span><button type="button" class="mob-menu" data-act="mobMenu" aria-expanded="${S.ui.mobMenu ? 'true' : 'false'}" aria-controls="rail">${S.ui.mobMenu ? 'Lukk' : 'Meny'}</button>` : ''}
    <nav class="nav" aria-label="Hovedmeny">
      ${mine}
      ${body}
      <div class="nav-spacer"></div>${!S.role.canAdmin && canUsers() ? `<div class="nav-group">Verktøy</div>${nav('brukere')}` : ''}
      ${me ? '<button type="button" class="nav-item nav-feedback nav-help" data-act="helpOpen">' + lppIco('help', 'nav-ico') + '<span class="flex-1">Veiledning</span></button>' : ''}
      ${me && Store.b && Store.b.feedbackAdd ? '<button type="button" class="nav-item nav-feedback" data-act="feedbackOpen">' + lppIco('flag', 'nav-ico') + '<span class="flex-1">Meld feil eller forslag</span></button>' : ''}
      ${me ? '<button type="button" class="nav-item nav-logout" data-act="logout">Logg ut</button>' : ''}
    </nav>
    ${(() => { /* På mobil vises sidene i SMS som en egen rad under menyen, i stedet for en lang liste. */
      if (!['sms', 'adm'].includes(S.view) || !SmsHost.views || !Object.keys(SmsHost.views).length) return '';
      return `<div class="mob-sub" role="navigation" aria-label="Sider for landingsplassen">${Object.entries(SmsHost.views).map(([k, v]) => `<button type="button" class="${S.view === 'sms' && SmsHost.view === k ? 'is-active' : ''}" data-act="smsGo" data-v="${esc(k)}">${esc(v[0])}</button>`).join('')}<button type="button" class="${S.view === 'adm' ? 'is-active' : ''}" data-act="admGo">Dokumentasjon</button></div>`; })()}
    <div class="rail-foot">
      ${me ? `<div class="flex items-center justify-between gap-2"><span class="min-w-0"><b class="block truncate">${esc(me.name || me.username || me.email)}</b><span>${esc(ROLE_LABEL[me.role] || me.role)}</span>${SERVER ? ' · <a class="underline" href="#" data-act="profileOpen">Min profil</a>' : ''} · <a class="underline" href="#" data-act="gateChangeOpen">Bytt passord</a> · <a class="underline" href="#" data-act="myData">Last ned mine data</a>${SERVER && me.role !== 'admin' && !isTop(me) ? ` · <a class="underline" href="#" data-act="profileOpen" title="Velg hvilke varsler du får på e-post. E-posten sier ikke noe om innholdet.">Varsler på e-post</a>` : ''}</span><button type="button" class="btn btn-sm rail-btn" data-act="logout">Logg ut</button></div>` : ''}
      <div class="flex items-center justify-between gap-2"><a href="#om" class="text-xs" style="color:inherit">Om portalen</a><span class="lpp-version" title="Versjon av LuBaS-portalen">${esc(VER)}</span></div>
    </div>
  </div>`;
}

/* ===== Flyplasser: oversikt (hver flyplass er en egen modul) ===== */
function viewHub() {
  const as = airportList();
  if (!as.length) return `${head('LuBaS-portalen', 'Landingsplasser', '')}${reserveWarn()}<section class="card empty"><h3>${SERVER && !S.role.canAdmin ? 'Ingen landingsplass er tildelt deg' : 'Ingen landingsplasser registrert'}</h3><p>${S.role.canAdmin ? 'Legg til landingsplasser i landingsplassregisteret.' : 'Be en administrator om tilgang.'}</p>${S.role.canAdmin ? '<a class="btn btn-primary mt-4" href="#flyplasser">Til landingsplassregisteret</a>' : ''}</section>`;
  const fbCard = S.role.canAdmin && Store.b && Store.b.feedbackList ? (() => { if (!S.ui.feedback.at && !S.ui.feedback.loading) setTimeout(loadFeedback, 0); const n = fbWaiting(); return `<a class="card p-4 mb-4 flex items-center justify-between gap-3" href="#tilbakemeldinger" style="text-decoration:none"><span><b>Tilbakemeldinger</b><span class="block text-sm text-muted">${n ? `${n} ${n === 1 ? 'ny melding' : 'nye meldinger'} venter` : 'Ingen nye meldinger'}</span></span><span class="btn btn-sm">Åpne</span></a>`; })() : '';
  if (S.role.canAdmin) return viewHubAdmin(as, fbCard);
  const u = S.ui.compare; if (!u.loading && (!u.at || Date.now() - u.at > 20000)) setTimeout(loadCompare, 0);
  const rad = {}; (u.rows || []).forEach(x => { rad[x.aid] = x; });
  const tall = (l, v, bad) => `<div class="text-sm flex items-baseline justify-between gap-3"><span class="text-muted">${esc(l)}</span><b class="tabnum ${bad && v > 0 ? 'text-bad' : ''}">${v == null ? '—' : v}</b></div>`;
  return `${head('LuBaS-portalen', 'Landingsplasser', 'Hver landingsplass har sitt eget SMS med dokumentasjonen. Velg en landingsplass for å åpne den.', '')}${reserveWarn()}${fbCard}
  ${isMgmt(ME()) ? leaderStart(as, rad) : ''}
  <section class="hub-grid">${as.map(a => { const r = rad[a.id]; return `<article class="card hub-tile">
    <button type="button" class="hub-hit" data-act="hubOpen" data-id="${esc(a.id)}" aria-label="Åpne ${esc(a.name)}"></button>
    <div class="flex items-start justify-between gap-3"><div class="min-w-0"><h2 class="h-display text-2xl leading-tight">${esc(a.name)}</h2><div class="text-sm text-muted mt-0.5">${esc(apProfileLabel(a))}</div></div>${a.icao ? `<span class="sign sign-lg">${esc(a.icao)}</span>` : ''}</div>
    <div>${statusChip(r)}</div>
    ${ME() ? staffLine(a, false) : ''}
    ${r && r.inUse ? `<div class="flex flex-col gap-1">${r.venter ? tall('Venter på din beslutning', r.venter, true) : ''}${tall('Åpne saker', r.open)}${tall('Tiltak over frist', r.overdue, true)}${tall('Risiko høy eller intolerabel, ikke akseptert', r.risikoHoy, true)}${tall('Møter forfalt', r.meetings, true)}</div>` : ''}
    <div class="relative flex flex-wrap gap-2 mt-auto"><button class="btn btn-primary btn-sm" data-act="hubOpen" data-id="${esc(a.id)}">Åpne ${esc(a.name)}</button>${isUserAdm(ME(), a.id) ? `<button class="btn btn-sm" data-act="apExport" data-id="${esc(a.id)}">Last ned alle data</button>` : ''}</div>
  </article>`; }).join('')}</section>`;
}
/* Startside for ledelsen (D11): svarer på «Er vi trygge, og hva må jeg beslutte?» på én side. Bare egne plasser. */
function leaderStart(as, rad) {
  const IND = indDefs(), rows = as.map(a => ({ a, r: rad[a.id] })).filter(x => x.r && x.r.inUse);
  if (!rows.length) return '';
  const venter = rows.reduce((n, x) => n + (+x.r.venter || 0), 0);
  const pil = (d, v, p) => v == null || p == null || v === p ? '' : ((d.dir === 'hi') === (v > p) ? ' <span class="text-ok" title="Bedre enn forrige måned">↗</span>' : ' <span class="text-bad" title="Dårligere enn forrige måned">↘</span>');
  return `<section class="card min-w-0 mb-4"><div class="p-4"><h2 class="h-display text-xl">Ledelsens oversikt</h2>
    <p class="text-sm ${venter ? '' : 'text-muted'}">${venter ? `<b>${venter} risikovurdering${venter === 1 ? '' : 'er'} venter på din beslutning.</b> Åpne plassen og gå til Risiko.` : 'Ingenting venter på din beslutning nå.'}</p></div>
    <div class="tbl-wrap divider"><table class="tbl"><thead><tr><th>Landingsplass</th><th>Status</th><th>Venter på deg</th><th>Risiko over akseptnivå</th><th>Tiltak over frist</th>${IND.map(d => `<th>${esc(d.n)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(({ a, r }) => `<tr><td class="font-semibold"><button type="button" class="link" data-act="hubOpen" data-id="${esc(a.id)}">${esc(a.name)}</button></td><td>${statusChip(r)}</td><td class="tabnum">${r.venter || 0}</td><td class="tabnum ${r.risikoHoy > 0 ? 'text-bad' : ''}">${r.risikoHoy ?? '—'}</td><td class="tabnum ${r.overdue > 0 ? 'text-bad' : ''}">${r.overdue ?? '—'}</td>
      ${IND.map(d => { const v = r.ind ? r.ind[d.k] : null, p = r.indPrev ? r.indPrev[d.k] : null; return `<td>${v == null ? '<span class="text-muted">—</span>' : `<span class="chip tone-${indTone(d, v)}">${v}</span>${pil(d, v, p)}`}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div><p class="p-3 text-xs text-muted">Indikatorene er fra siste månedlige øyeblikksbilde. Pilen viser endring fra måneden før.</p></section>${compareOwn(rows)}`;
}
/* 1.34.0: sammenligning mellom egne plasser (to eller flere). Serveren gir bare plasser brukeren har tilgang til, og hver kunde har egen database,
   så tall fra andre kunder kan aldri komme med. Bare tall, ingen innhold. */
const SPARK = '▁▂▃▄▅▆▇█';
function spark(vals) {
  const v = vals.filter(x => x != null); if (v.length < 2) return '<span class="text-muted">—</span>';
  const lo = Math.min(...v), hi = Math.max(...v);
  return `<span class="font-mono" aria-hidden="true">${vals.map(x => x == null ? ' ' : SPARK[hi === lo ? 3 : Math.round((x - lo) / (hi - lo) * 7)]).join('')}</span>`;
}
function compareOwn(rows) {
  if (rows.length < 2) return '';
  const u = S.ui.compare, IND = indDefs(), d = IND.find(x => x.k === u.ind) || IND[0];
  const best = (key, hi) => { const v = rows.map(x => x.r[key]).filter(x => typeof x === 'number'); return v.length > 1 ? (hi ? Math.max(...v) : Math.min(...v)) : null; };
  const B = { samsvar: best('samsvar', true), kravAvvik: best('kravAvvik'), funn: best('funn'), svakeBarrierer: best('svakeBarrierer') };
  const kb = rows.map(x => x.r.kultur && x.r.kultur.snitt).filter(x => typeof x === 'number'), kBest = kb.length > 1 ? Math.max(...kb) : null;
  const c = (v, b, fmt) => v == null ? '<span class="text-muted">—</span>' : `<span class="${b != null && v === b ? 'font-semibold text-ok' : ''}">${fmt ? fmt(v) : v}</span>`;
  const trend = r => { const h = r.hist || {}, ms = Object.keys(h).sort(); if (!d) return '—'; const vals = ms.map(m => (h[m] || {})[d.k] ?? null); const last = vals.filter(x => x != null).at(-1);
    return `${spark(vals)} <span class="sr-only">${esc(d.n)}: ${vals.filter(x => x != null).join(', ')}</span>${last != null ? ` <span class="chip tone-${indTone(d, last)}">${last}</span>` : ''}`; };
  return `<section class="card min-w-0 mb-4"><div class="p-4 flex flex-wrap items-center justify-between gap-3"><div><h2 class="h-display text-xl">Sammenlign plassene</h2>
    <p class="text-sm text-muted">Bare plassene du har tilgang til. Beste verdi er uthevet. Bruk den til å lære av hverandre.</p></div>
    ${d ? `<label class="text-sm flex items-center gap-2">Trend siste 12 måneder <select class="select !w-auto text-sm" data-change="compareInd" aria-label="Indikator for trenden">${IND.map(x => `<option value="${esc(x.k)}" ${x.k === d.k ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select></label>` : ''}</div>
    <div class="tbl-wrap divider"><table class="tbl"><thead><tr><th>Landingsplass</th><th title="Andel av vurderte krav med samsvar">Samsvar</th><th>Krav med avvik</th><th>Åpne avvik fra revisjoner</th><th>Farer med svake barrierer</th><th>Sikkerhetskultur (1–5)</th><th>${d ? esc(d.n) : 'Trend'}</th></tr></thead><tbody>
    ${rows.map(({ a, r }) => `<tr><td class="font-semibold"><button type="button" class="link" data-act="hubOpen" data-id="${esc(a.id)}">${esc(a.name)}</button></td>
      <td class="tabnum">${c(r.samsvar, B.samsvar, v => v + ' %')}${r.vurdert ? `<div class="text-xs text-muted">${r.vurdert} vurdert</div>` : ''}</td><td class="tabnum">${c(r.kravAvvik, B.kravAvvik)}</td><td class="tabnum">${c(r.funn, B.funn)}</td><td class="tabnum">${c(r.svakeBarrierer, B.svakeBarrierer)}</td>
      <td class="tabnum">${r.kultur ? `${c(r.kultur.snitt, kBest, v => v.toFixed(1))} <span class="text-xs text-muted">${esc(r.kultur.aar)}</span>` : '<span class="text-muted">—</span>'}</td><td style="white-space:nowrap">${trend(r)}</td></tr>`).join('')}
    </tbody></table></div></section>`;
}
/* Driftsadministrator: status og anonymiserte tall per landingsplass, uten navn og uten å åpne SMS (UI-punkt 1). Tallene kommer fra sammenligningen på serveren. */
function viewHubAdmin(as, fbCard) {
  const u = S.ui.compare; if (!u.loading && (!u.at || Date.now() - u.at > 20000)) setTimeout(loadCompare, 0);
  const rad = {}; (u.rows || []).forEach(r => { rad[r.aid] = r; });
  const tall = (l, v, bad) => `<div class="text-sm flex items-baseline justify-between gap-3"><span class="text-muted">${esc(l)}</span><b class="tabnum ${bad && v > 0 ? 'text-bad' : ''}">${v == null ? '—' : v}</b></div>`;
  const forklaring = infoTip('Hva Driftsadministrator ser', 'Driftsadministrator har ikke innsyn i SMS og dokumentasjonen på landingsplassene. Du ser om SMS er tatt i bruk, om ledelsesfunksjonene er besatt, og antall saker. Ingen navn og ingen innhold.');
  return `${head('LuBaS-portalen', 'Landingsplasser', '', '<a class="btn" href="#flyplasser">Åpne landingsplassregisteret</a>')}${reserveWarn()}${fbCard}
  <p class="text-sm text-muted mb-3 flex items-center gap-2">Status og antall for hver landingsplass. ${forklaring}</p>
  <section class="hub-grid">${as.map(a => { const r = rad[a.id]; return `<article class="card hub-tile">
    <div class="flex items-start justify-between gap-3"><div class="min-w-0"><h2 class="h-display text-2xl leading-tight">${esc(a.name)}</h2><div class="text-sm text-muted mt-0.5">${esc(apProfileLabel(a))}</div></div>${a.icao ? `<span class="sign sign-lg">${esc(a.icao)}</span>` : ''}</div>
    <div>${statusChip(r)}</div>
    ${staffLine(a, false)}
    ${r && r.inUse ? `<div class="flex flex-col gap-1">${tall('Åpne saker', r.open)}${tall('Rapporter siste 30 dager', r.reports30)}${tall('Tiltak over frist', r.overdue, true)}${tall('Møter forfalt', r.meetings, true)}</div>` : ''}
  </article>`; }).join('')}</section>`;
}
/* ---------- Oppgaver og frister ----------
   SMS hentes ved behov (bufres i 20 s) for valgt landingsplass. */
const ModCache = {
  aid: null, t: 0, sms: null, busy: false,
  get(a) {
    if (!a || S.role.canAdmin || isTop(ME())) return null; /* Driftsadministrator og Top-administrator leser ikke SMS-registrene */
    if ((this.aid !== a.id || Date.now() - this.t > 20000) && !this.busy) {
      this.busy = true; const aid = a.id;
      Store.modGet('sms', aid).catch(() => null).then(sms => {
        this.aid = aid; this.t = Date.now(); this.sms = sms; this.busy = false;
        if (S.view === 'brukere') renderMain();
      });
    }
    return this.aid === a.id ? this : null;
  }
};
function airportTasks(a, mc) {
  const out = [], push = (src, text, owner, due, ref, to, tone) => out.push({ src, text, owner: owner || '', due: due || '', ref: ref || '', to, tone });
  const sms = mc && mc.sms;
  if (sms) {
    const done = st => st === 'Fullført' || st === 'Verifisert';
    (sms.reports || []).forEach(r => (r.capa || []).forEach(c => { if (!done(c.status)) push('SMS', c.action, c.owner, c.due, r.id, 'sms'); }));
    (sms.meetings || []).forEach(m => (m.actions || []).forEach(x => { if (!x.done) push('SMS', x.text, x.owner, x.due, m.id, 'sms'); }));
  }
  return out.sort((x, y) => (x.due ? 0 : 1) - (y.due ? 0 : 1) || String(x.due).localeCompare(String(y.due)));
}
/* ===== Dokumentasjon (tidligere ADM) – en del av SMS =====
   Landingsplassens egne dokumenter (meta i modulen «ads» per landingsplass, filene i lagringen). Hvert dokument har type, avdeling, ansvarlig,
   revisjonsdato og versjoner. «Lest og forstått» kan kreves for hele landingsplassen eller valgte avdelinger.
   Endres av lokal administrator, Safety Manager (og stedfortrederen)  og lederne for avdelingene (egne dokumenter). Alle kan lese. */
const adsToday = () => lppDay();
const ADS_TYPES = ['Flyplasshåndbok', 'AIP', 'Prosedyre', 'Instruks', 'Håndbok', 'Beredskapsplan', 'Kart', 'Sikkerhetsrapport', 'Ledelsens gjennomgang', 'Årsrapport', 'SMS-rapport', 'Godkjenning (MLFM)', 'Tilsynsrapport', 'Annet'];
/* AIP: landingsplassdata skal kunngjøres og til enhver tid ajourføres i AIP Norge. Portalen minner om revisjonen. Militært supplement støttes ikke (beslutning 11.12.2026). */
const ADS_AIP = 'AIP';
const adsAipRef = a => { const p = apProf(a || curAirport()); return p.mil ? 'forskriften § 14' : p.easa ? 'ADR.OPS.A.005' : ''; };
/* dokumenter som bare landingsplassjef godkjenner (uten landingsplassjef: Safety Manager). Andre godkjennes av landingsplassjef eller Safety Manager. */
const ADS_LPS_TYPES = ['Flyplasshåndbok', 'AIP', 'Standing Orders Flying (SOF)', 'Sikkerhetspolicy', 'Beredskapsplan'];
const adsVOk = v => !!v && (!v.status || v.status === 'Godkjent');
const ADS_OWN = { dept: 'Lederen for avdelingen', lpsjef: 'Landingsplassjef', smgr: 'Safety Manager' };
/* LPOS er tatt ut (1.13.0). Dokumenter som hadde LPOS som ansvarlig, vises med Safety Manager. */
const adsOwner = o => o === 'opsjef' ? 'smgr' : o;
/* tekstdokumenter skrevet i portalen er gyldige i N dager (Driftsadministrator → SMS → Dokumentasjon; standard 7). */
const adsTextDays = () => { const m = S.data.meta.admmaster || {}; const n = parseInt(m.textValidDays, 10); return n > 0 ? n : 7; };
const adsTypes = () => { const m = S.data.meta.admmaster || S.data.meta.adsmaster, t = m && Array.isArray(m.types) && m.types.length ? m.types : ADS_TYPES; const loc = Ads.sms && Array.isArray(Ads.sms.docTypesLocal) ? Ads.sms.docTypesLocal : []; const all = [...new Set([...t, ...loc])]; const out0 = all.includes('Sikkerhetspolicy') ? all : [...all, 'Sikkerhetspolicy']; const used = new Set(Ads.docs().map(d => d.type).filter(Boolean)); const out = [...out0, ...[...used].filter(t => !out0.includes(t))]; /* typer som dokumenter allerede har, beholdes */ if (apProf(curAirport()).mil) return [...out.filter(t => t !== 'Annet'), ...ADS_MIL_TYPES.filter(t => !out.includes(t)), ...(out.includes('Annet') ? ['Annet'] : [])]; return out.filter(t => !ADS_MIL_TYPES.includes(t) || used.has(t)); };
/* dokumenttyper som bare gjelder militær plass. På plass med bare EASA vises de bare hvis et dokument allerede har typen. */
/* 1.30.0: dokumenttyper fra forskriften om militære landingsplasser (FOR-2025-11-25-2328): avtale med sivil flyplass (§ 8) og prosedyre for særbestemmelse (§ 18). */
const ADS_MIL_TYPES = ['Godkjenning (MLFM)', 'Avtale med sivil flyplass (§ 8)', 'Prosedyre for særbestemmelse (§ 18)'];
const Ads = {
  aid: null, data: null, sms: null, busy: false, err: '',
  async load(aid, force) {
    if (this.busy || (!force && this.aid === aid && this.data)) return; this.busy = true; this.err = '';
    try { const [d, m] = await Promise.all([Store.modGet('adm', aid), Store.modGet('sms', aid)]); /* lesefeil stopper – godkjenningsrettighetene bygger på SMS-dataene */ this.aid = aid; this.data = d || {}; this.sms = m || {}; }
    catch (e) { this.err = dbMsg(e); } finally { this.busy = false; if (S.view === 'adm') renderMain(); }
  },
  docs() { return Array.isArray((this.data || {}).docs) ? this.data.docs : []; },
  depts() { return Array.isArray((this.sms || {}).depts) ? this.sms.depts : []; },
  deptName(id) { return (this.depts().find(d => d.id === id) || {}).name || ''; },
  me() { const m = ME(); return m ? m.id : ''; },
  /* 1.19.0: stedfortreder bare i perioden, som på serveren (Tilgang::stedfortreder). */
  isDep(f) { const s = this.sms || {}; return (s.deputies || {})[f] === this.me() && inPeriod((s.deputiesP || {})[f]); },
  hasF(f) { return myFuncs(this.aid).includes(f) || this.isDep(f); },
  manager() { const m = ME(); return S.role.canAdmin || isSmUser(m, this.aid) || hasFull(m) || this.hasF('smgr'); },
  leads() { const id = this.me(); return this.depts().filter(d => id && (d.leader === id || d.deputy === id)).map(d => d.id); },
  canNew() { return !S.role.readOnly && (this.manager() || this.leads().length > 0); },
  canEdit(doc) { return !S.role.readOnly && (this.manager() || (!!doc.dept && this.leads().includes(doc.dept))); },
  inDept(uid, did) { const d = this.depts().find(x => x.id === did); return !!d && ((d.members || []).includes(uid) || d.leader === uid || d.deputy === uid || (d.duties || []).some(u => (u.holders || []).includes(uid))); },
  readers(doc) { const all = (S.staff || {})[this.aid] || []; return (doc.readDepts || []).length ? all.filter(p => doc.readDepts.some(did => this.inDept(p.id, did))) : all; },
  /* godkjenning. En versjon er gjeldende først når den er godkjent. Eldre versjoner uten status regnes som godkjent. */
  cur(doc) { const l = (doc.versions || []).filter(adsVOk); return l[l.length - 1] || null; },
  pending(doc) { const l = doc.versions || [], v = l[l.length - 1]; return v && v.status === 'Til godkjenning' ? v : null; },
  /* 1.50.0: flyplasshåndboken på EASA-plass signeres av ansvarlig leder (ADR.OR.E.005(j)(1)), når plassen har en. Samme regel på serveren. */
  easa() { return !!apProf((S.data.airports || {})[this.aid]).easa; },
  amDoc(doc) { return doc.type === 'Flyplasshåndbok' && this.easa(); },
  approverF(doc) { return this.amDoc(doc) && this.hasHolder('am') ? 'am' : ADS_LPS_TYPES.includes(doc.type) ? 'lpsjef' : 'any'; },
  approverName(doc) { return this.approverF(doc) === 'am' ? 'Ansvarlig leder' : this.approverF(doc) === 'lpsjef' ? (this.hasHolder('lpsjef') ? 'Landingsplassjef' : 'Safety Manager (ingen landingsplassjef)') : 'Landingsplassjef eller Safety Manager'; },
  hasHolder(f) { return ((S.staff || {})[this.aid] || []).some(p => (p.funcs || []).includes(f)) || !!(((this.sms || {}).deputies) || {})[f]; },
  canApproveRaw(doc) { if (S.role.readOnly || !this.me()) return false; if (this.approverF(doc) === 'am') return this.hasF('am'); return this.approverF(doc) === 'lpsjef' ? (this.hasF('lpsjef') || (!this.hasHolder('lpsjef') && this.hasF('smgr'))) : ['lpsjef', 'smgr'].some(f => this.hasF(f)); },
  /* firøyneprinsippet. Den som laster opp en versjon, kan ikke godkjenne den selv, så lenge det finnes en annen som kan godkjenne. */
  otherApprovers(doc) { const me = this.me(), fs = this.approverF(doc) === 'am' ? ['am'] : this.approverF(doc) === 'lpsjef' ? (this.hasHolder('lpsjef') ? ['lpsjef'] : ['smgr']) : ['lpsjef', 'smgr'], dep = ((this.sms || {}).deputies) || {};
    return ((S.staff || {})[this.aid] || []).filter(p => p.id !== me && ((p.funcs || []).some(f => fs.includes(f)) || fs.some(f => dep[f] === p.id))); },
  canApprove(doc) { if (!this.canApproveRaw(doc)) return false; const pv = this.pending(doc); return !(pv && pv.by === this.me() && this.otherApprovers(doc).length); },
  visible(doc) { return !!this.cur(doc) || this.canEdit(doc) || this.canApprove(doc); },
  hasRead(doc, uid) { const v = this.cur(doc); return !!(v && ((doc.reads || {})[v.id] || {})[uid]); },
  mustRead(doc) { const id = this.me(); return !!doc.readReq && !!id && this.readers(doc).some(p => p.id === id) && !this.hasRead(doc, id); },
  reviewTone(doc) { if (!doc.review) return doc.type === ADS_AIP ? ['bad', 'AIP mangler revisjonsdato'] : ['na', 'Ingen revisjonsdato']; const t = adsToday(), soon = lppDay((30)); return doc.review < t ? ['bad', 'Revisjon forfalt ' + fmtDate(doc.review)] : doc.review <= soon ? ['warn', 'Revideres ' + fmtDate(doc.review)] : ['ok', 'Revideres ' + fmtDate(doc.review)]; },
  async save(doc, msg, remove) {
    if (!remove && doc.type === 'Sikkerhetspolicy') { doc.readReq = true; doc.readDepts = []; } /* Sikkerhetspolicyen skal leses av alle */
    const order = this.docs().map(d => d.id); if (!remove && !order.includes(doc.id)) order.unshift(doc.id);
    this.data = await Store.modPatch('adm', this.aid, { v: 1, keys: { docs: { t: 'arr', id: 'id', up: remove ? [] : [doc], rm: remove ? [doc.id] : [], nw: [], order: order.filter(i => !remove || i !== doc.id) } } });
    if (msg) Toast.ok(msg); renderMain();
  },
  /* «Prosedyren innfører» kobler til det som finnes fra før. Er linjen koblet til en eksisterende kontroll, et krav eller et møte
     (eller har den samme navn som noe som finnes), merkes det eksisterende med prosedyren i stedet for at det lages et nytt. */
  async introApply(doc) {
    if (doc.type !== 'Prosedyre' || !this.cur(doc)) return; /* først når prosedyren er godkjent */
    const L = (doc.intro || []).filter(x => (String(x.title || '').trim() || x.link) && !x.done); if (!L.length) return;
    const sms = (await Store.modGet('sms', this.aid)) || {}, src = /* lesefeil stopper i stedet for å skrive videre på tom data */ `${doc.title} (dokumentasjonen)`, ref = { id: doc.id, title: doc.title, vid: (this.cur(doc) || {}).id || '' }; /* versjonen som ble koblet */
    const nrm = t => String(t || '').trim().toLowerCase().replace(/\s+/g, ' '), addRef = o => ({ ...o, docRefs: [...(o.docRefs || []).filter(r => r.id !== doc.id), ref] });
    const upC = new Map(), newC = [], upB = new Map(), newB = [], depts = new Map(), made = new Map(), allChecks = sms.checks || [], allBoards = sms.boards || [], tasks = [], me = ME();
    const task = (x, text, owner) => { const due = x.due || lppDay((14)); tasks.push({ id: 'tk-' + x.id, text, what: x.kind, owner: owner || 'f:smgr', due, done: false, src: { kind: 'doc', id: doc.id, title: doc.title }, createdAt: adsToday(), createdBy: me ? (me.name || me.username) : '' }); made.set(x.id, { task: true, to: text, owner: owner || 'f:smgr' }); };
    const reqIdx = [...(sms.roles || []).flatMap(r => (r.reqs || []).map(q => ({ key: `role:${r.id}:${q.id}`, q, where: r.title }))), ...(sms.depts || []).flatMap(d => (d.reqs || []).map(q => ({ key: `dept:${d.id}:${q.id}`, q, where: 'Alle i ' + d.name, dept: d.id })))];
    const deptGet = id => depts.get(id) || clone((sms.depts || []).find(y => y.id === id));
    for (const x of L) {
      const t = String(x.title || '').trim(), n = +x.n || 0;
      if (x.link === '__task') { if (t) task(x, `${INTRO_KIND[x.kind]}: ${t}`, x.owner); continue; }
      if (INTRO_CHECK.includes(x.kind)) {
        const ex = x.link ? allChecks.find(c => c.id === x.link) : allChecks.find(c => nrm(c.title) === nrm(t));
        if (ex) { upC.set(ex.id, { ...addRef(upC.get(ex.id) || ex), active: true }); made.set(x.id, { linked: true, to: ex.title + (ex.active ? '' : ' (tatt i bruk)') }); continue; }
        const d = n || 30; newC.push({ id: 'adm-' + x.id, records: [], source: 'lokal', title: t, service: x.service || (x.kind === 'drill' ? 'Brann og redning' : 'Plasstjeneste'), ref: src, intervalDays: d, freq: d === 1 ? 'Daglig' : d === 7 ? 'Ukentlig' : d === 30 ? 'Månedlig' : d === 365 ? 'Årlig' : `Hver ${String(d).replace('.', ',')}. dag`, debrief: x.kind === 'drill', owner: '', docWhere: '', dept: x.dept || '', active: true, fromDoc: doc.id, docRefs: [ref] }); made.set(x.id, { linked: false, to: t });
      }
      if (x.kind === 'board') {
        const ex = x.link ? allBoards.find(b => b.code === x.link) : allBoards.find(b => nrm(b.name) === nrm(t));
        if (ex) { upB.set(ex.code, addRef(upB.get(ex.code) || ex)); made.set(x.id, { linked: true, to: ex.name }); continue; }
        newB.push({ code: 'P-' + x.id.slice(-6).toUpperCase(), name: t, no: 'Innført av ' + doc.title, freqMonths: n || 3, chair: '', source: 'lokal', ref: src, mr: false, topics: [], invitees: [], mandate: ['Følge opp ' + doc.title], active: true, fromDoc: doc.id, docRefs: [ref] }); made.set(x.id, { linked: false, to: t });
      }
      if (x.kind === 'req') {
        const ex = x.link ? reqIdx.find(r => r.key === x.link) : reqIdx.find(r => nrm(r.q.name) === nrm(t));
        if (ex) { if (ex.dept) { const d = deptGet(ex.dept); d.reqs = (d.reqs || []).map(q => q.id === ex.q.id ? addRef(q) : q); depts.set(d.id, d); } made.set(x.id, { linked: true, to: `${ex.q.name} (${ex.where})` }); continue; }
        const tgt = x.dept ? (sms.depts || []).filter(y => y.id === x.dept) : (sms.depts || []); if (!tgt.length) { task(x, `Kompetansekrav: ${t} – legg inn kravet (avdelingen finnes ikke i SMS)`, 'f:smgr'); continue; }
        tgt.forEach(d0 => { const d = deptGet(d0.id); d.reqs = [...(d.reqs || []).filter(q => q.id !== 'adm-' + x.id), { id: 'adm-' + x.id, name: t, validMonths: n || 12, required: true, ref: src, fromDoc: doc.id, docRefs: [ref] }]; depts.set(d0.id, d); }); made.set(x.id, { linked: false, to: t });
      }
    }
    const keys = {};
    if (upC.size || newC.length) keys.checks = { t: 'arr', id: 'id', up: [...upC.values(), ...newC], rm: [], nw: newC.map(c => c.id), order: [...allChecks.map(c => c.id), ...newC.map(c => c.id)], bs: Object.fromEntries([...upC.keys()].map(id => [id, allChecks.find(c => c.id === id)])) };
    if (upB.size || newB.length) keys.boards = { t: 'arr', id: 'code', up: [...upB.values(), ...newB], rm: [], nw: newB.map(b => b.code), order: [...allBoards.map(b => b.code), ...newB.map(b => b.code)], bs: Object.fromEntries([...upB.keys()].map(id => [id, allBoards.find(b => b.code === id)])) };
    if (tasks.length) keys.tasks = { t: 'arr', id: 'id', up: tasks, rm: [], nw: tasks.map(x => x.id), order: [...(sms.tasks || []).map(x => x.id), ...tasks.map(x => x.id)] };
    if (depts.size) keys.depts = { t: 'arr', id: 'id', up: [...depts.values()], rm: [], nw: [], order: (sms.depts || []).map(d => d.id), bs: Object.fromEntries([...depts.keys()].map(id => [id, (sms.depts || []).find(y => y.id === id)])) };
    if (Object.keys(keys).length) this.sms = await Store.modPatch('sms', this.aid, { v: 1, keys });
    if (!made.size) return;
    const d2 = clone(this.docs().find(x => x.id === doc.id) || doc); d2.intro = (d2.intro || []).map(x => made.has(x.id) ? { ...x, done: true, doneAt: adsToday(), linked: !!made.get(x.id).linked, task: !!made.get(x.id).task, owner: made.get(x.id).owner || x.owner, linkedTo: made.get(x.id).to } : x);
    const vals = [...made.values()], nTask = vals.filter(m => m.task).length, nLink = vals.filter(m => m.linked).length, nNew = vals.length - nTask - nLink;
    await this.save(d2, `Prosedyren er koblet i SMS: ${[nNew && `${nNew} nye`, nLink && `${nLink} koblet til det som fantes`, nTask && `${nTask} oppgave${nTask > 1 ? 'r' : ''} med frist`].filter(Boolean).join(', ')}.`);
  },
  async open(doc, v) { try { const blob = await Store.fileGet(this.aid, v.file.ref), url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = v.file.name || 'dokument'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); } catch (e) { Toast.err('Filen kunne ikke åpnes: ' + dbMsg(e)); } }
};
const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB';
function viewAds() {
  const a = curAirport(); if (!a) return `${head('SMS', 'Dokumentasjon', '')}<section class="card empty"><p>Velg en landingsplass.</p></section>`;
  if (Ads.aid !== a.id || !Ads.data) { setTimeout(() => Ads.load(a.id), 0); return `${head('Landingsplass · ' + a.name, 'SMS – Dokumentasjon', '')}<section class="card empty"><p>${Ads.err ? esc(Ads.err) : 'Henter dokumenter …'}</p></section>`; }
  const u = S.ui.ads = S.ui.ads || { q: '', type: '', dept: '', open: null, form: null, confirm: null };
  const q = (u.q || '').toLowerCase(), stF = u.st || '', sortK = u.sort || 'tittel';
  const docs = Ads.docs().filter(d => Ads.visible(d) && (!u.type || d.type === u.type) && (!u.dept || (u.dept === '-' ? !d.dept : d.dept === u.dept)) && (!q || [d.title, d.type, Ads.deptName(d.dept), (Ads.cur(d) || {}).v, (Ads.cur(d) || {}).text, ...(Ads.pending(d) && (Ads.canEdit(d) || Ads.canApprove(d)) ? [Ads.pending(d).v, Ads.pending(d).text] : [])].join(' ').toLowerCase().includes(q))
    && (!stF || (stF === 'les' ? Ads.mustRead(d) : stF === 'rev' ? (Ads.reviewTone(d)[0] !== 'ok' && !!d.review) : stF === 'tekst' ? !!(Ads.cur(d) || {}).text : true)))
    .sort((a, b) => sortK === 'rev' ? String(a.review || '9').localeCompare(String(b.review || '9')) : sortK === 'ny' ? String((Ads.cur(b) || {}).date || '').localeCompare(String((Ads.cur(a) || {}).date || '')) : sortK === 'type' ? (a.type.localeCompare(b.type, 'nb') || a.title.localeCompare(b.title, 'nb')) : a.title.localeCompare(b.title, 'nb'));
  const toRead = Ads.docs().filter(d => Ads.mustRead(d)), toRev = Ads.docs().filter(d => Ads.canEdit(d) && Ads.cur(d) && Ads.reviewTone(d)[0] !== 'ok' && (d.review || d.type === ADS_AIP)), toAppr = Ads.docs().filter(d => Ads.pending(d) && Ads.canApprove(d));
  const row = d => { const v = Ads.cur(d), pv = Ads.pending(d), lastRej = [...(d.versions || [])].reverse().find(x => x.status === 'Avvist'), rt = Ads.reviewTone(d), rd = d.readReq ? Ads.readers(d) : [], nRead = rd.filter(p => Ads.hasRead(d, p.id)).length, open = u.open === d.id;
    return `<article class="card p-4 flex flex-col gap-2 min-w-0" id="ads-${esc(d.id)}">
      <div class="flex flex-wrap items-start justify-between gap-2"><div class="min-w-0"><button type="button" class="text-left font-semibold text-[15px]" data-act="adsToggle" data-id="${esc(d.id)}" aria-expanded="${open}">${esc(d.title)}</button>
        <div class="text-xs text-muted mt-0.5">${esc(d.type)} · ${esc(Ads.deptName(d.dept) || 'Hele landingsplassen')} · Ansvarlig: ${esc(ADS_OWN[adsOwner(d.owner)] || '–')}${v ? ` · Versjon ${esc(v.v)} (${fmtDate(v.date)})` : ''}</div></div>
        <div class="flex flex-wrap items-center gap-1.5">${pv && (Ads.canEdit(d) || Ads.canApprove(d)) ? `<span class="chip tone-warn">Til godkjenning: ${esc(pv.v)}</span>` : ''}${!v ? '<span class="chip tone-na">Ikke godkjent ennå</span>' : ''}${d.archived ? `<span class="chip tone-bad">Trukket tilbake ${fmtDate(String(d.archivedAt || '').slice(0, 10))}</span>` : ''}${v && v.text ? '<span class="chip tone-info" title="Skrevet i portalen – gyldig til revisjonsdatoen">Tekst</span>' : ''}<span class="chip tone-${rt[0]}">${esc(rt[1])}</span>${d.readReq ? `<span class="chip ${nRead === rd.length ? 'tone-ok' : 'tone-warn'}">Lest: ${nRead} av ${rd.length}</span>` : ''}${v ? `<button class="btn btn-sm" data-act="adsOpen" data-id="${esc(d.id)}">Åpne</button>` : ''}</div></div>
      ${Ads.mustRead(d) ? `<div class="flex flex-wrap items-center gap-2 text-sm"><span class="chip tone-warn">Du må lese denne versjonen</span><button class="btn btn-sm btn-primary" data-act="adsRead" data-id="${esc(d.id)}">Jeg har lest og forstått</button></div>` : ''}
      ${pv && (Ads.canEdit(d) || Ads.canApprove(d)) ? `<div class="card p-3 flex flex-col gap-2 text-sm" style="border-color:rgb(var(--warn))" data-pending="${esc(d.id)}"><div class="flex flex-wrap items-center gap-2"><b>Versjon ${esc(pv.v)} venter på godkjenning</b><span class="text-muted">lastet opp ${fmtDate(pv.date)} av ${esc(pv.byName || '')}${pv.note ? ' · ' + esc(pv.note) : ''} · godkjennes av ${esc(Ads.approverName(d))}${adsAuthTxt(pv)}</span><button class="btn btn-sm" data-act="adsOpenV" data-id="${esc(d.id)}" data-v="${esc(pv.id)}">Åpne</button></div>
        ${Ads.canApprove(d) ? (u.rej === d.id ? `<div class="flex flex-wrap items-center gap-2"><input class="input !w-auto flex-1" data-bind="ui.ads.rejNote" placeholder="Hvorfor avvises versjonen?" aria-label="Grunn for avvisning"><button class="btn btn-sm btn-danger-solid" data-act="adsReject" data-id="${esc(d.id)}">Avvis</button><button class="btn btn-sm" data-act="adsRejectNo">Avbryt</button></div>` : `<div class="flex flex-wrap items-center gap-2">${adsAuthWait(pv) ? `<label class="text-sm" for="adAa-${esc(d.id)}">Godkjent av myndigheten</label><input id="adAa-${esc(d.id)}" type="date" class="input !w-auto" data-bind="ui.ads.authAppr" value="${esc(u.authAppr || '')}">` : ''}<button class="btn btn-sm btn-primary" data-act="adsApprove" data-id="${esc(d.id)}">Godkjenn versjon ${esc(pv.v)}</button><button class="btn btn-sm" data-act="adsRejectAsk" data-id="${esc(d.id)}">Avvis</button></div>`) : ''}</div>` : ''}
      ${!pv && lastRej && Ads.canEdit(d) && (d.versions || []).slice(-1)[0] === lastRej ? `<div class="notice text-sm" style="border-color:rgb(var(--bad))">Versjon ${esc(lastRej.v)} ble avvist av ${esc(lastRej.rejected.byName || '')} ${fmtDate(String(lastRej.rejected.at).slice(0, 10))}: ${esc(lastRej.rejected.note)}. Last opp en ny versjon.</div>` : ''}
      ${open ? `<div class="flex flex-col gap-3 pt-2 divider">
        ${v && v.text ? `<div class="card p-4" style="white-space:pre-wrap;font-size:14px;line-height:1.55">${esc(v.text)}</div>` : ''}
        <div><div class="text-xs text-muted mb-1">Versjoner</div><ul class="flex flex-col gap-1">${[...(d.versions || [])].reverse().map((x, i) => `<li class="flex flex-wrap items-center gap-2 text-sm"><b>${esc(x.v)}</b><span class="text-muted">${fmtDate(x.date)} · ${esc(x.byName || '')}${x.note ? ' · ' + esc(x.note) : ''} · ${x.file ? `${esc(x.file.name)} (${fmtSize(x.file.size || 0)})` : 'skrevet i portalen'}${x.approved ? ` · godkjent av ${esc(x.approved.byName || '')}${x.approved.self ? ' ved opplasting' : ''}` : ''}${adsAuthTxt(x)}</span>${v && x.id === v.id ? '<span class="chip tone-ok">Gjeldende</span>' : x.status === 'Til godkjenning' ? '<span class="chip tone-warn">Til godkjenning</span>' : x.status === 'Avvist' ? '<span class="chip tone-bad">Avvist</span>' : x.status === 'Erstattet' ? '<span class="chip tone-na">Erstattet før godkjenning</span>' : '<span class="chip tone-na">Utgått</span>'}<button class="btn btn-sm btn-ghost" data-act="adsOpenV" data-id="${esc(d.id)}" data-v="${esc(x.id)}">Åpne</button></li>`).join('')}</ul></div>
        ${d.readReq ? `<div><div class="text-xs text-muted mb-1">Lest og forstått, versjon ${esc(v ? v.v : '')} (${(d.readDepts || []).length ? esc(d.readDepts.map(x => Ads.deptName(x)).join(', ')) : 'alle'})</div><div class="flex flex-wrap gap-1">${rd.map(p => `<span class="chip ${Ads.hasRead(d, p.id) ? 'tone-ok' : 'tone-na'}">${esc(p.name)}</span>`).join('') || '<span class="text-sm text-muted">Ingen brukere i avdelingene.</span>'}</div></div>` : ''}
        ${introSum(d) ? `<p class="text-sm"><span class="text-muted">Prosedyren innfører:</span> ${esc(introSum(d))}${(d.intro || []).some(x => !x.done && (String(x.title || '').trim() || x.link)) ? ' <span class="chip tone-warn">Ikke lagt inn i SMS ennå (venter på godkjenning)</span>' : ' <span class="chip tone-ok">I SMS</span>'}</p>${(d.intro || []).some(x => x.done) ? `<ul class="text-xs text-muted">${d.intro.filter(x => x.done).map(x => `<li>${x.task ? `${esc(x.linkedTo || '')} (oppgave til ${esc(introOwnerName(x.owner))})` : `${esc(INTRO_KIND[x.kind] || '')}: ${esc(x.linkedTo || x.title || '')}${x.linked ? ' (fantes fra før)' : ' (ny)'}`}</li>`).join('')}</ul>` : ''}` : ''}
        ${Ads.canEdit(d) ? `<div class="flex flex-wrap gap-2"><button class="btn btn-sm" data-act="adsNewVer" data-id="${esc(d.id)}">Ny versjon</button><button class="btn btn-sm" data-act="adsEdit" data-id="${esc(d.id)}">Endre</button>${d.archived ? `<button class="btn btn-sm" data-act="adsRestore" data-id="${esc(d.id)}">Gjeninnfør</button>` : `<button class="btn btn-sm" data-act="adsWithdraw" data-id="${esc(d.id)}" title="Dokumentet gjelder ikke lenger. Det som er koblet til det i SMS, blir rødt.">Trekk tilbake</button>`}${u.confirm === d.id ? `<span class="text-sm">Slette dokumentet og alle versjonene?</span><button class="btn btn-sm btn-danger-solid" data-act="adsDel" data-id="${esc(d.id)}">Ja, slett</button><button class="btn btn-sm" data-act="adsDelNo">Avbryt</button>` : `<button class="btn btn-sm btn-danger" data-act="adsDelAsk" data-id="${esc(d.id)}">Slett</button>`}</div>` : ''}
      </div>` : ''}</article>`; };
  return `${head('Landingsplass · ' + a.name, 'SMS – Dokumentasjon', `Landingsplassens gjeldende dokumenter: flyplasshåndbok, AIP, avdelingenes prosedyrer, instrukser og kart. Alle kan lese. Bare gjeldende, godkjent versjon brukes; nye versjoner gjelder fra de er godkjent, og eldre versjoner beholdes som historikk.`, Ads.canNew() && !u.form ? '<button class="btn btn-primary" data-act="adsNew">Legg til dokument</button>' + (Ads.manager() ? '<label class="btn">Les inn dokumentliste (CSV)<input type="file" accept=".csv,.txt,text/csv" data-change="adsImport" hidden></label>' : '') : '')}
  ${u.form ? adsForm(u.form) : ''}
  ${toAppr.length ? `<section class="card p-4 mb-4" style="border-color:rgb(var(--warn))" id="adsAppr"><h2 class="h-display text-lg">Til godkjenning: ${toAppr.length} dokument${toAppr.length === 1 ? '' : 'er'}</h2><div class="flex flex-wrap gap-2 mt-2">${toAppr.map(d => `<button class="btn btn-sm" data-act="adsJump" data-id="${esc(d.id)}">${esc(d.title)} · versjon ${esc(Ads.pending(d).v)}</button>`).join('')}</div></section>` : ''}
  ${toRead.length ? `<section class="card p-4 mb-4" style="border-color:rgb(var(--warn))"><h2 class="h-display text-lg">Du må lese ${toRead.length} dokument${toRead.length === 1 ? '' : 'er'}</h2><div class="flex flex-wrap gap-2 mt-2">${toRead.map(d => `<button class="btn btn-sm" data-act="adsJump" data-id="${esc(d.id)}">${esc(d.title)}</button>`).join('')}</div></section>` : ''}
  ${toRev.length ? `<section class="card p-4 mb-4"><h2 class="h-display text-lg">Til revisjon</h2><div class="flex flex-wrap gap-2 mt-2">${toRev.map(d => `<button class="btn btn-sm" data-act="adsJump" data-id="${esc(d.id)}">${esc(d.title)} · ${esc(Ads.reviewTone(d)[1])}</button>`).join('')}</div></section>` : ''}
  <section class="card p-3 mb-3"><div class="grid gap-2 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_1fr]"><input class="input" type="search" placeholder="Søk i tittel, type, avdeling, versjon og tekst …" data-bind="ui.ads.q" data-input="adsFilter" value="${esc(u.q || '')}" aria-label="Søk i dokumenter">
    <select class="select" data-bind="ui.ads.type" data-change="adsFilter" aria-label="Type"><option value="">Alle typer</option>${adsTypes().map(t => `<option ${u.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
    <select class="select" data-bind="ui.ads.st" data-change="adsFilter" aria-label="Status"><option value="">Alle</option>${[['les', 'Må leses av meg'], ['rev', 'Til revisjon'], ['tekst', 'Skrevet i portalen']].map(([k, l]) => `<option value="${k}" ${stF === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select class="select" data-bind="ui.ads.sort" data-change="adsFilter" aria-label="Sortering">${[['tittel', 'Sorter: tittel'], ['type', 'Sorter: type'], ['rev', 'Sorter: revisjonsdato'], ['ny', 'Sorter: nyeste versjon']].map(([k, l]) => `<option value="${k}" ${sortK === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select class="select w-auto" data-bind="ui.ads.dept" data-change="adsFilter" aria-label="Avdeling"><option value="">Alle avdelinger</option><option value="-" ${u.dept === '-' ? 'selected' : ''}>Hele landingsplassen</option>${Ads.depts().map(d => `<option value="${esc(d.id)}" ${u.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div><p class="text-xs text-muted mt-2">Viser ${docs.length} av ${Ads.docs().length} dokumenter.</p></section>
  <section class="flex flex-col gap-2">${docs.map(row).join('') || `<div class="card empty"><p>${Ads.docs().length ? 'Ingen dokumenter matcher filteret.' : 'Ingen dokumenter ennå.' + (Ads.canNew() ? (apProf(a).mil ? ' Start med flyplasshåndboken og AIP.' : ' Start med flyplasshåndboken.') : '')}</p></div>`}</section>`;
}
/* et dokument kan være en fil eller skrives rett i portalen (tekst). Tekstdokumenter er gyldige i adsTextDays() dager. */
/* 1.50.0: en endring i flyplasshåndboken på EASA-plass som krever forhåndsgodkjenning, gjelder ikke før myndigheten har godkjent den (ADR.OR.E.005(e)(1)), med unntak for endringer av hensyn til sikkerheten (f). */
const adsAuthWait = v => !!v && v.auth === 'forhand' && !v.urgent && !v.authAppr;
const adsAuthTxt = v => !v || !v.auth ? '' : ` · ${v.auth === 'forhand' ? 'forhåndsgodkjenning' : 'varsling'}, sendt til myndigheten ${fmtDate(v.authSent)}${v.authAppr ? ', godkjent av myndigheten ' + fmtDate(v.authAppr) : ''}${v.urgent ? ', tatt i bruk straks av hensyn til sikkerheten' : ''}`;
const ADS_AUTH = [['forhand', 'Krever forhåndsgodkjenning fra myndigheten (ADR.OR.B.040)'], ['varsel', 'Krever bare varsling til myndigheten (ADR.OR.B.040(d))']];
function adsStamp(doc, v, me) { const ok = Ads.canApproveRaw(doc) && !Ads.otherApprovers(doc).length && !adsAuthWait(v); /* egengodkjenning bare når ingen andre kan godkjenne */ v.status = ok ? 'Godkjent' : 'Til godkjenning'; if (ok) v.approved = { by: me ? me.id : '', byName: me ? (me.name || me.username) : '', at: nowIso(), self: true }; return ok; }
function adsSrcBlock(f) {
  const txt = f.src === 'text';
  return `<div class="flex flex-col gap-2"><div class="flex flex-wrap gap-4"><label class="flex items-center gap-2 text-sm"><input type="radio" name="adSrc" value="file" data-change="adsSrc" ${txt ? '' : 'checked'}> Last opp fil</label><label class="flex items-center gap-2 text-sm"><input type="radio" name="adSrc" value="text" data-change="adsSrc" ${txt ? 'checked' : ''}> Skriv i portalen</label></div>
    ${txt ? `<textarea class="input" rows="10" data-bind="ui.ads.form.text" placeholder="Skriv dokumentet her. Overskrifter, avsnitt og lister skrives som vanlig tekst." aria-label="Dokumenttekst">${esc(f.text || '')}</textarea><p class="text-xs text-muted">Tekstdokumenter er gyldige i <b>${adsTextDays()} dager</b> (revisjonsdatoen settes automatisk). Innen da må dokumentet revideres eller erstattes av en fil. Bruk det til notater, midlertidige instrukser og utkast, f.eks. et utkast til sikkerhetspolicy.</p>` : `<label class="label" for="adF">Fil</label><input id="adF" type="file" class="text-sm" data-change="adsFile">`}</div>`;
}
/* «Prosedyren innfører» (etter Heliportal). En prosedyre kan innføre kontroller, kompetansekrav og møter.
   De opprettes i SMS når prosedyren lagres, med prosedyren som kilde, og merkes «I SMS». Fjernes de senere i SMS, opprettes de ikke på nytt. */
const INTRO_KIND = { insp: 'Inspeksjon', check: 'Kontroll', drill: 'Øvelse', req: 'Kompetansekrav', board: 'Møte' };
const INTRO_CHECK = ['insp', 'check', 'drill'];
const INTRO_N = { insp: 'Intervall i dager', check: 'Intervall i dager', drill: 'Intervall i dager', req: 'Gyldighet i måneder', board: 'Hvor ofte, i måneder' };
const INTRO_SERVICES = ['Landingsplassledelse', 'Plasstjeneste', 'Brann og redning', 'Elektro', 'Lufttrafikktjeneste', 'Drivstoff'];
const introSum = d => { const L = (d.intro || []).filter(x => String(x.title || '').trim() || x.link); if (!L.length) return ''; const c = {}; L.forEach(x => { c[x.kind] = (c[x.kind] || 0) + 1; });
  return Object.entries(INTRO_KIND).filter(([k]) => c[k]).map(([k, l]) => `${c[k]} ${l.toLowerCase()}${c[k] > 1 ? (k === 'req' ? '' : k === 'board' ? 'r' : 'er') : ''}`).join(', '); };
/* Det som finnes i SMS fra før, per type, til valget «Koble til eksisterende». */
function introExisting(kind) {
  const m = Ads.sms || {};
  if (INTRO_CHECK.includes(kind)) return (m.checks || []).map(c => [c.id, `${c.title} (${c.service || ''}, ${c.freq || ''})${c.active ? '' : ' – ikke i bruk, tas i bruk'}`]).sort((a, b) => a[1].localeCompare(b[1], 'nb'));
  if (kind === 'board') return (m.boards || []).map(b => [b.code, `${b.name}${b.freqMonths ? ` (hver ${b.freqMonths}. mnd)` : ''}`]).sort((a, b) => a[1].localeCompare(b[1], 'nb'));
  if (kind === 'req') return [...(m.roles || []).flatMap(r => (r.reqs || []).map(q => [`role:${r.id}:${q.id}`, `${q.name} (${r.title})`])), ...(m.depts || []).flatMap(d => (d.reqs || []).map(q => [`dept:${d.id}:${q.id}`, `${q.name} (alle i ${d.name})`]))].sort((a, b) => a[1].localeCompare(b[1], 'nb'));
  return [];
}
/* Hvem en oppgave fra prosedyren kan gå til: ledelsesfunksjonene, lederen for en avdeling eller en person på landingsplassen. */
function introOwners() {
  const m = Ads.sms || {}, ppl = ((S.staff || {})[Ads.aid] || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'nb'));
  return [['f:smgr', 'Safety Manager'], ['f:lpsjef', 'Landingsplassjef'], ...(m.depts || []).filter(d => !d.mgmt).map(d => ['l:' + d.id, 'Leder ' + d.name]), ...ppl.map(p => ['u:' + p.id, p.name])];
}
const introOwnerName = v => (introOwners().find(o => o[0] === v) || [v, v])[1];
function adsIntroBlock(f) {
  const L = f.intro = f.intro || [], depts = Ads.depts();
  const row = (x, i) => { const ex = introExisting(x.kind), dis = x.done ? 'disabled' : '', lk = !!x.link, isC = INTRO_CHECK.includes(x.kind);
    return `<div class="grid gap-2 sm:grid-cols-[110px_minmax(0,1.4fr)_minmax(0,2fr)_100px_minmax(0,1fr)_auto] items-center" data-intro="${esc(x.kind)}">
    <span class="chip">${INTRO_KIND[x.kind]}</span>
    <select class="select" data-bind="ui.ads.form.intro.${i}.link" data-change="adsFilter" aria-label="Ny, oppgave eller eksisterende" ${dis}><option value="" ${!lk ? 'selected' : ''}>Ny i SMS</option><option value="__task" ${x.link === '__task' ? 'selected' : ''}>Oppgave: noen må sette det opp</option>${ex.map(([v, l]) => `<option value="${esc(v)}" ${x.link === v ? 'selected' : ''}>Koble til: ${esc(l)}</option>`).join('')}</select>
    ${x.done ? `<span class="text-sm sm:col-span-3">${x.task ? 'Oppgave til ' + esc(introOwnerName(x.owner)) + ': ' : x.linked ? 'Koblet til eksisterende: ' : 'Ny: '}<b>${esc(x.linkedTo || x.title || '')}</b></span>`
      : x.link === '__task' ? `<input class="input" data-bind="ui.ads.form.intro.${i}.title" value="${esc(x.title || '')}" placeholder="Hva må settes opp, f.eks. Inspeksjon av lysanlegg etter snøfall" aria-label="Hva oppgaven gjelder">
    <select class="select" data-bind="ui.ads.form.intro.${i}.owner" aria-label="Hvem skal gjøre det">${introOwners().map(([v, l]) => `<option value="${esc(v)}" ${(x.owner || 'f:smgr') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    <input class="input" type="date" data-bind="ui.ads.form.intro.${i}.due" value="${esc(x.due || '')}" aria-label="Frist" title="Frist">`
      : lk ? `<span class="text-sm text-muted sm:col-span-3">Kobles til det som finnes i SMS. Det merkes med prosedyren.</span>`
      : `<input class="input" data-bind="ui.ads.form.intro.${i}.title" value="${esc(x.title || '')}" placeholder="${{ insp: 'F.eks. Inspeksjon av lysanlegg', check: 'F.eks. Kontroll av hinderlys', drill: 'F.eks. Øvelse med strømbrudd', req: 'F.eks. Kurs i lysanlegg', board: 'F.eks. Driftsmøte lys' }[x.kind]}" aria-label="${INTRO_KIND[x.kind]}: navn">
    <input class="input" type="number" min="${isC ? '0.25' : '1'}" step="${isC ? '0.25' : '1'}" data-bind="ui.ads.form.intro.${i}.n" value="${esc(x.n || '')}" aria-label="${INTRO_N[x.kind]}" title="${INTRO_N[x.kind]}">
    ${isC ? `<select class="select" data-bind="ui.ads.form.intro.${i}.service" aria-label="Tjeneste">${INTRO_SERVICES.map(v => `<option ${((x.service || (x.kind === 'drill' ? 'Brann og redning' : 'Plasstjeneste')) === v) ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`
      : `<select class="select" data-bind="ui.ads.form.intro.${i}.dept" aria-label="Avdeling"><option value="" ${!x.dept ? 'selected' : ''}>${x.kind === 'board' ? 'Hele landingsplassen' : 'Alle avdelinger'}</option>${depts.map(d => `<option value="${esc(d.id)}" ${x.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>`}`}
    <span>${x.done ? `<span class="chip tone-ok" title="Lagt inn i SMS ${esc(x.doneAt || '')}">I SMS</span>` : `<button type="button" class="btn btn-sm btn-ghost" data-act="adsIntroDel" data-i="${i}">Fjern</button>`}</span></div>`; };
  return `<fieldset class="card p-3 flex flex-col gap-2" id="adsIntro"><legend class="label px-1">Prosedyren innfører</legend>
    <p class="text-xs text-muted">Inspeksjoner, kontroller, øvelser, kompetansekrav og møter som prosedyren krever. Velg <b>Koble til</b> når det finnes i SMS fra før, <b>Oppgave</b> når noen må vurdere og sette det opp selv (de får en oppgave med frist på Min oversikt), ellers lages det nytt. Har en ny linje samme navn som noe som finnes, kobles den til det. Det skjer når prosedyren er godkjent. Tallet er intervall i dager (inspeksjon, kontroll, øvelse), gyldighet i måneder (kompetansekrav) eller hvor ofte i måneder (møte).</p>
    ${L.map(row).join('')}
    <div class="flex flex-wrap gap-2">${Object.entries(INTRO_KIND).map(([k, l]) => `<button type="button" class="btn btn-sm" data-act="adsIntroAdd" data-k="${k}">Legg til ${l.toLowerCase()}</button>`).join('')}</div></fieldset>`;
}
function adsForm(f) {
  const own = Ads.manager() ? Ads.depts() : Ads.depts().filter(d => Ads.leads().includes(d.id)), isNew = !f.id, nv = f.mode === 'ver';
  if (nv) { const d = Ads.docs().find(x => x.id === f.id) || {}; return `<section class="card p-5 flex flex-col gap-3 mb-4"><h2 class="h-display text-xl">Ny versjon: ${esc(d.title)}</h2>
    <div class="grid gap-3 sm:grid-cols-3"><div><label class="label" for="adV">Versjon</label><input id="adV" class="input" data-bind="ui.ads.form.v" value="${esc(f.v || '')}"></div><div><label class="label" for="adR">Neste revisjon</label><input id="adR" type="date" class="input" data-bind="ui.ads.form.review" value="${esc(f.review || '')}"></div><div><label class="label" for="adN">Hva er endret</label><input id="adN" class="input" data-bind="ui.ads.form.note" value="${esc(f.note || '')}"></div></div>
    ${adsSrcBlock(f)}
    ${Ads.amDoc(d) ? `<fieldset class="flex flex-col gap-2"><legend class="label">Myndigheten (ADR.OR.E.005(e))</legend>
      <div class="grid gap-3 sm:grid-cols-2"><div><label class="label" for="adAu">Endringen</label><select id="adAu" class="select" data-bind="ui.ads.form.auth"><option value="">Velg</option>${ADS_AUTH.map(([k, l]) => `<option value="${k}" ${f.auth === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div><div><label class="label" for="adAs">Sendt til myndigheten</label><input id="adAs" type="date" class="input" data-bind="ui.ads.form.authSent" value="${esc(f.authSent || '')}"></div></div>
      <label class="flex items-center gap-2"><input type="checkbox" data-bind="ui.ads.form.urgent" ${f.urgent ? 'checked' : ''}><span>Endringen er nødvendig av hensyn til sikkerheten og tas i bruk straks. Godkjenning er søkt (ADR.OR.E.005(f)).</span></label>
      <p class="text-xs text-muted">Endringen sendes til myndigheten før den skal gjelde. Krever den forhåndsgodkjenning, gjelder den ikke før myndigheten har godkjent den. Gjør personellet kjent med endringer som gjelder dem (ADR.OR.E.005(g)(3)).</p></fieldset>` : ''}
    ${d.readReq ? '<p class="text-sm text-muted">Dokumentet krever «lest og forstått». Alle må bekrefte den nye versjonen.</p>' : ''}
    <div class="flex gap-2"><button class="btn btn-primary" data-act="adsSave">Last opp versjon</button><button class="btn" data-act="adsCancel">Avbryt</button></div></section>`; }
  return `<section class="card p-5 flex flex-col gap-3 mb-4"><h2 class="h-display text-xl">${isNew ? 'Nytt dokument' : 'Endre dokument'}</h2>
    <div class="grid gap-3 sm:grid-cols-2"><div class="sm:col-span-2"><label class="label" for="adT">Tittel</label><input id="adT" class="input" data-bind="ui.ads.form.title" value="${esc(f.title || '')}" placeholder="F.eks. Flyplasshåndbok"></div>
      <div><label class="label" for="adTy">Type</label><select id="adTy" class="select" data-bind="ui.ads.form.type" data-change="adsFilter">${adsTypes().map(t => `<option ${f.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${f.type === ADS_AIP ? `<p class="text-xs text-muted mt-1">Landingsplassdata skal kunngjøres og holdes oppdatert i AIP Norge${adsAipRef() ? ' (' + esc(adsAipRef()) + ')' : ''}. Sett neste revisjon, så minner portalen deg på det.</p>` : ''}</div>
      <div><label class="label" for="adD">Avdeling</label><select id="adD" class="select" data-bind="ui.ads.form.dept">${Ads.manager() ? `<option value="" ${!f.dept ? 'selected' : ''}>Hele landingsplassen</option>` : ''}${own.map(d => `<option value="${esc(d.id)}" ${f.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      <div><label class="label" for="adO">Ansvarlig for revisjon</label><select id="adO" class="select" data-bind="ui.ads.form.owner">${Object.entries(ADS_OWN).map(([k, l]) => `<option value="${k}" ${f.owner === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><label class="label" for="adR">Neste revisjon</label><input id="adR" type="date" class="input" data-bind="ui.ads.form.review" value="${esc(f.review || '')}" ${f.src === 'text' ? 'disabled title="Settes automatisk for tekstdokumenter"' : ''}>${f.src === 'text' ? `<p class="text-xs text-muted mt-1">Tekstdokument: settes til ${adsTextDays()} dager fram.</p>` : ''}</div></div>
    
    ${isNew ? `<div class="grid gap-3 sm:grid-cols-[1fr_2fr]"><div><label class="label" for="adV">Versjon</label><input id="adV" class="input" data-bind="ui.ads.form.v" value="${esc(f.v || '1.0')}"></div><div>${adsSrcBlock(f)}</div></div>` : ''}
    ${f.type === 'Prosedyre' ? adsIntroBlock(f) : ''}
    <label class="flex items-center gap-2"><input type="checkbox" data-bind="ui.ads.form.readReq" data-change="adsFilter" ${f.readReq ? 'checked' : ''}><span>Krever «lest og forstått»</span></label>
    ${f.readReq ? `<div><div class="text-xs text-muted mb-1">Hvem skal lese (ingen valgt = alle på landingsplassen)</div><div class="flex flex-wrap gap-1">${Ads.depts().map(d => `<button type="button" class="ctog" aria-pressed="${(f.readDepts || []).includes(d.id)}" data-act="adsReadDept" data-v="${esc(d.id)}">${esc(d.name)}</button>`).join('')}</div></div>` : ''}
    <div class="flex gap-2"><button class="btn btn-primary" data-act="adsSave">${isNew ? 'Last opp' : 'Lagre'}</button><button class="btn" data-act="adsCancel">Avbryt</button></div></section>`;
}
function viewAdsSettings() {
  const t = S.ui.adsTypes != null ? S.ui.adsTypes : adsTypes().join('\n');
  const tv = S.ui.adsTextDays != null ? S.ui.adsTextDays : adsTextDays();
  return `${head('Driftsadministrator', 'SMS – dokumentasjon', 'Dokumenttypene som kan velges på alle landingsplasser, og hvor lenge et dokument skrevet rett i portalen er gyldig.')}
  <section class="card p-5 flex flex-col gap-3 max-w-[640px]"><label class="label" for="adsTy">Dokumenttyper (én per linje)</label><textarea id="adsTy" class="input" rows="9" data-bind="ui.adsTypes">${esc(t)}</textarea>
    <label class="label" for="adsTv">Gyldighet for tekstdokumenter skrevet i portalen (dager)</label><div class="flex flex-wrap items-center gap-2"><input id="adsTv" class="input !w-28" type="number" min="1" max="3650" data-bind="ui.adsTextDays" value="${esc(String(tv))}"><span class="text-sm text-muted">Et tekstdokument (f.eks. et notat eller en midlertidig instruks) får revisjonsdato ${esc(String(tv))} dager fram, og må revideres eller erstattes av en fil innen da. Standard 7.</span></div>
    <div><button class="btn btn-primary" data-act="adsTypesSave">Lagre</button></div></section>`;
}
/* Driftsadministrator: innstillinger og data for SMS per landingsplass (risikokriterier, admin-modus for sentrale krav, eksport, import og nullstilling). */
/* Driftsadministrator: SMS-registrene per landingsplass. Tømming fjerner registeret helt, og landingsplassen starter på nytt med «Ta i bruk SMS».
   Sentrale innstillinger (master) ligger for seg og berøres ikke. */
/* Driftsadministrator: status per landingsplass fra sammenligningen på serveren (bare antall). Driftsadministrator leser ikke SMS-registrene og tømmer dem ikke. */
const SmsAdmin = {
  info: null, busy: false,
  async load() {
    if (this.busy) return; this.busy = true; const out = {};
    try { for (const r of await Api.call('compare')) out[r.aid] = { used: !!r.inUse, open: r.open, reports30: r.reports30 }; } catch { for (const a of allAirports()) out[a.id] = { error: true }; }
    this.info = out; this.busy = false; if (['smsdata', 'smsinnst'].includes(S.view)) renderMain();
  }
};
function viewSmsSettings() {
  const as = airportList(), I = SmsAdmin.info;
  if (!I && !SmsAdmin.busy) setTimeout(() => SmsAdmin.load(), 0);
  const st = a => !I ? '<span class="text-muted text-sm">Henter …</span>' : !I[a.id] ? '<span class="chip tone-na">Ikke tatt i bruk</span>' : I[a.id].error ? '<span class="chip tone-bad">Kunne ikke hente status</span>' : !I[a.id].used ? '<span class="chip tone-na">Ikke tatt i bruk</span>' : `<span class="text-sm">${I[a.id].open} åpne saker · ${I[a.id].reports30} rapporter siste 30 dager</span>`;
  const sm = a => (S.contacts || {})[a.id] && S.contacts[a.id].length ? '<span class="chip tone-ok">Satt</span>' : '<span class="chip tone-warn">Mangler</span>';
  return `${head('Driftsadministrator · SMS', 'Data per landingsplass', 'Status for SMS på hver landingsplass. Risikokriterier, roller, møteforum, kontroller og farebibliotek endres i master-innstillingene og gjelder alle landingsplasser.', '')}
  <p class="text-sm text-muted mb-3 flex items-center gap-2">Bare status og antall. ${infoTip('Hvorfor Driftsadministrator ikke ser innholdet', 'Driftsadministrator har ikke innsyn i SMS-dataene på landingsplassene. Data slettes aldri herfra. Safety Manager på landingsplassen eier innholdet.')}</p>
  <section class="card min-w-0">${as.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Landingsplass</th><th>Safety Manager</th><th>Status</th></tr></thead><tbody>${as.map(a => `<tr><td class="font-semibold">${esc(a.name)}</td><td>${sm(a)}</td><td>${st(a)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><p>Ingen landingsplasser registrert.</p></div>'}</section>`;
}

/* ===== Admin: Flyplasser ===== */
/* Ved ny landingsplass velges bare lokal administrator (blant brukerne, eller en ny bruker). Lokal administrator lager resten av brukerne
   og gir funksjonene Landingsplassjef og Safety Manager under Brukere og organisasjon. */
const KEY_PEOPLE = [['admin', 'Administrator', 'Kundens administrator. Bygger systemet, lager brukerne og registrerer rollene, også Safety Manager, med henvisning til dokumentet de er utpekt i. Kan gi funksjonen Administrator videre, for eksempel til Landingsplassjef. Det må alltid være minst én.']];
function keyPeopleForm(d) {
  const list = (S.ui.users.list || []).filter(x => !x.disabled && x.role !== 'admin'), kp = d.keyPeople || {};
  return `<fieldset><legend class="label">Administrator</legend>
    <p class="text-xs text-muted mb-2">Landingsplassen trenger bare kundens administrator for å komme i gang. Administratoren lager resten av brukerne og registrerer rollene, også Safety Manager, med henvisning til dokumentet de er utpekt i. Velg «+ Ny bruker …» for å opprette brukeren her. Den får et midlertidig passord som vises etter lagring.</p>
    ${!S.ui.users.list ? '<p class="text-sm text-muted">Henter brukere …</p>' : `<div class="grid gap-3 sm:grid-cols-2">${KEY_PEOPLE.map(([k, l, h]) => `<div><label class="label" for="apKey-${k}">${l}</label><select id="apKey-${k}" class="select" data-change="apKey" data-k="${k}"><option value="">Ingen valgt</option><option value="new" ${kp[k] === 'new' ? 'selected' : ''}>Opprett bruker …</option>${list.map(x => `<option value="${esc(x.id)}" ${kp[k] === x.id ? 'selected' : ''}>${esc(x.name || x.username || x.email)}</option>`).join('')}</select>
      ${kp[k] === 'new' ? `<div class="flex flex-col gap-2 mt-2"><input id="apNewU-${k}" class="input font-mono" placeholder="${UNL()}, f.eks. ola.nordmann@eksempel.no" autocomplete="off" autocapitalize="none" spellcheck="false" data-bind="ui.airports.draft.newUsers.${k}.username" value="${esc(((d.newUsers || {})[k] || {}).username || '')}" aria-label="Brukernavn for ny ${l.toLowerCase()}"><input class="input" placeholder="Fullt navn" data-bind="ui.airports.draft.newUsers.${k}.name" value="${esc(((d.newUsers || {})[k] || {}).name || '')}" aria-label="Navn for ny ${l.toLowerCase()}"></div>` : ''}
      ${h ? `<p class="text-xs text-muted mt-1">${h}</p>` : ''}${k === 'admin' && kp.admin ? `<label class="check mt-2"><input type="checkbox" data-bind="ui.airports.draft.keyPeople.adminIsSm" ${kp.adminIsSm ? 'checked' : ''}><span>Er også Safety Manager</span></label>` : ''}</div>`).join('')}</div>`}
  </fieldset>`;
}
async function applyKeyPeople(aid, kp, nu, henv) {
  const kpSm = !!(kp || {}).adminIsSm; kp = { ...(kp || {}) }; delete kp.adminIsSm; const secrets = [], made = {};
  /* Nye brukere opprettes først. Samme brukernavn i flere felt gir én bruker med alle funksjonene. */
  for (const [k] of KEY_PEOPLE) {
    if (kp[k] !== 'new') continue;
    const x = (nu || {})[k] || {}, un = String(x.username).trim().toLowerCase();
    if (made[un]) { kp[k] = made[un]; continue; }
    const funcs = KEY_PEOPLE.filter(([f]) => f !== 'admin' && kp[f] === 'new' && String(((nu || {})[f] || {}).username || '').trim().toLowerCase() === un).map(([f]) => f);
    const isAdm = kp.admin === 'new' && String(((nu || {}).admin || {}).username || '').trim().toLowerCase() === un;
    if (isAdm && !funcs.includes('opadm')) funcs.push('opadm');
    if (isAdm && kpSm && !funcs.includes('smgr')) funcs.push('smgr');
    try { const j = await UserSvc.create({ username: un, name: String(x.name).trim(), email: '', role: isAdm || funcs.length ? 'mgmt' : 'user', airportIds: [aid], funcsAt: { [aid]: funcs }, henvisning: henv || '' });
      made[un] = j.user.id; kp[k] = j.user.id; S.ui.users.list = [...(S.ui.users.list || []), j.user]; secrets.push({ name: j.user.name, username: j.user.username, pw: j.tempPassword }); }
    catch (e) { kp[k] = ''; Toast.err(`${un} ble ikke opprettet: ${dbMsg(e)}`); }
  }
  if (secrets.length) { S.ui.airports.secrets = secrets; renderMain(); }
  const newIds = new Set(Object.values(made));
  const ids = [...new Set(Object.values(kp).filter(v => v && v !== 'new' && !newIds.has(v)))]; if (!ids.length) { await refreshStaff(); return; }
  const done = [];
  for (const id of ids) {
    const x = (S.ui.users.list || []).find(y => y.id === id); if (!x) continue;
    const funcs = new Set(funcsOn(x, aid)); ['lpsjef', 'smgr'].forEach(f => { if (kp[f] === id) funcs.add(f); }); if (kp.admin === id) { funcs.add('opadm'); if (kpSm) funcs.add('smgr'); }
    const role = funcs.size && ['user', 'reader'].includes(x.role) ? 'mgmt' : x.role;
    try { const j = await UserSvc.update(id, { role, airportIds: [...new Set([...(x.airportIds || []), aid])], funcsAirport: aid, funcs: [...funcs], henvisning: henv || '' }); S.ui.users.list = S.ui.users.list.map(y => y.id === id ? j.user : y); done.push(x.name || x.username); }
    catch (e) { Toast.err(`${x.name || x.username} ble ikke oppdatert: ${dbMsg(e)}`); }
  }
  await refreshStaff();
  if (done.length) Toast.ok(`Tilgang til landingsplassen er gitt: ${done.join(', ')}.`);
}
/* Oppstartsliste for en landingsplass. Brukes på landingsplass-siden og i landingsplassregisteret til alt er på plass. */
function setupSteps(a, sms) {
  const st = (S.staff || {})[a.id] || [], has = f => st.some(p => (p.funcs || []).includes(f));
  const depts = sms && Array.isArray(sms.depts) ? sms.depts.filter(d => !d.mgmt) : [];
  const steps = [
    ...keyFuncs(a).map(([f, l]) => [l, has(f), 'brukere'])];
  if (modOn('sms')) steps.push(
    ['SMS tatt i bruk', !!(sms && Object.keys(sms).length), 'sms'],
    ['Avdelingsledere satt', depts.length > 0 && depts.some(d => d.leader), 'avd'],
    ['Medlemmer i avdelingene', depts.some(d => (d.members || []).length), 'avd'],
    ['Alle fagområder har en avdeling', (() => { const m = S.data.meta.smsmaster, L = (sms && Array.isArray(sms.atmLocal) && sms.atmLocal.length ? sms.atmLocal : m && Array.isArray(m.atm) && m.atm.length ? m.atm : null);
      const owned = new Set(depts.flatMap(d => d.areas || [])); return L ? L.filter(x => !x[3] && x[0] !== 'other').every(x => owned.has(x[0])) : owned.size > 0; })(), 'avd'],
    ['Roller fordelt', depts.some(d => (d.duties || []).some(u => (u.holders || []).length)), 'avd']);
  return steps;
}
/* Ledelsen på landingsplassen: Safety Manager og Landingsplassjef (pluss lokal administrator), med «Mangler» der ingen er satt. */
const KEY_FUNCS = [['smgr', 'Safety Manager', 'SM'], ['lpsjef', 'Landingsplassjef', 'Landingsplassjef'], ['am', 'Ansvarlig leder (Accountable Manager)', 'AM'], ['cmm', 'Leder for samsvarsovervåking (Compliance Monitoring Manager)', 'CMM']];
/* Rollene på kortene følger plasstypen (UI-punkt 3): militær viser Safety Manager og landingsplassjef, EASA viser Safety Manager, ansvarlig leder og CMM. Begge viser alle fire. */
/* Profilen kommer fra regelverkssettet (profileOf i web.js). Ingen plass betyr militær, som før. */
const apProf = a => profileOf(a || {});
const keyFuncs = a => { const p = apProf(a);
  return KEY_FUNCS.filter(([f]) => f === 'smgr' || (p.mil && f === 'lpsjef') || (p.easa && ['am', 'cmm'].includes(f)) || (p.bsl && ['lpsjef', 'am'].includes(f)))
    .map(([f, l, sh]) => p.bsl && !p.mil && f === 'lpsjef' ? [f, 'Flyplassjef', 'Flyplassjef'] : p.bsl && f === 'am' ? [f, 'Ansvarlig leder', 'AL'] : [f, l, sh]); };
/* (i)-symbolet: forklaringen åpnes med klikk eller trykk, lukkes med Esc eller nytt klikk, og leses av skjermleser (aria-expanded, aria-controls). */
let INFO_N = 0;
const infoTip = (label, text) => { const id = 'info-' + (++INFO_N); return `<span class="info-wrap"><button type="button" class="info-btn" data-act="infoToggle" aria-expanded="false" aria-controls="${id}" aria-label="Forklaring: ${esc(label)}">i</button><span id="${id}" class="info-pop" role="note" hidden>${esc(text)}</span></span>`; };
function infoClose(except) { document.querySelectorAll('.info-btn[aria-expanded="true"]').forEach(b => { if (b === except) return; b.setAttribute('aria-expanded', 'false'); const p = document.getElementById(b.getAttribute('aria-controls')); if (p) p.hidden = true; }); }
function staffLine(a, compact) {
  const st = (S.staff || {})[a.id] || [];
  const who = f => st.filter(p => (p.funcs || []).includes(f)).map(p => p.name);
  const adm = [];
  /* label over navnet, ingen avkorting – lange navn og lange titler brytes i stedet for å gå ut av kortet. */
  const row = (label, names) => `<div class="text-sm" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);column-gap:12px;align-items:baseline"><span class="text-muted">${esc(label)}</span>${names.length ? `<b class="text-right" style="overflow-wrap:anywhere">${esc(names.join(', '))}</b>` : '<span class="chip tone-warn justify-self-end">Mangler</span>'}</div>`;
  /* Driftsadministrator ser ikke navn, bare om funksjonen er besatt. */
  if (S.role.canAdmin) return `<div class="flex flex-col gap-1">${keyFuncs(a).map(([f, l, sh]) => `<div class="text-sm flex items-baseline justify-between gap-3"><span class="text-muted">${esc(compact ? sh : l)}</span>${who(f).length ? '<span class="chip tone-ok">Satt</span>' : '<span class="chip tone-warn">Mangler</span>'}</div>`).join('')}</div>`;
  return `<div class="flex flex-col gap-1">${keyFuncs(a).map(([f, l, sh]) => row(compact ? sh : l, who(f))).join('')}</div>`;
}
const setupLine = a => staffLine(a, true);
function setupSection(a, mc) {
  if (!(S.role.canAdmin || isSmUser(ME()))) return '';
  const steps = setupSteps(a, mc && mc.sms); if (mc === null && modOn('sms')) return '';
  const left = steps.filter(x => !x[1]).length; if (!left) return '';
  return `<section class="card p-4 flex flex-col gap-3 min-w-0" style="border-color:rgb(var(--warn) / .6)"><div class="flex flex-wrap items-baseline justify-between gap-2"><h2 class="h-display text-xl">Oppstart av landingsplassen</h2><span class="text-sm text-muted">${steps.length - left} av ${steps.length} er på plass</span></div>
    <ol class="flex flex-col gap-1.5 text-sm">${steps.map(([l, ok, to]) => `<li class="flex flex-wrap items-center gap-2"><span class="chip ${ok ? 'tone-ok' : 'tone-na'}">${ok ? 'Ferdig' : 'Gjenstår'}</span><span>${esc(l)}</span>${ok ? '' : to === 'avd' ? `<button type="button" class="link text-muted" data-act="openOrg" data-id="${esc(a.id)}">Brukere og organisasjon → Avdelinger og roller</button>` : `<a class="underline text-muted" href="#${to}">${to === 'brukere' ? 'Brukere og organisasjon' : 'Åpne landingsplassen'}</a>`}</li>`).join('')}</ol>
    ${copySetupForm(a)}
    <p class="text-xs text-muted">Landingsplassjef og Safety Manager settes som ledelsesfunksjoner på brukeren. Avdelinger, ledere, stedfortredere og roller settes av Safety Manager under Brukere og organisasjon → Avdelinger og roller.</p></section>`;
}
/* K19 (1.8.0): kopier oppsettet fra en annen plass. Bare for Safety Manager på begge plassene, og bare til en plass som er under oppsett.
   Det kopieres innstillinger uten personer: avdelinger (navn og områder), lokale forum, kontroller og farer, hvilke kontroller som er i bruk,
   frister, eskalering, indikatorer og områder. Akseptkriterier kopieres ikke: de skal vise til manualen på plassen. */
const COPY_KEYS = ['atmLocal', 'esk', 'indLocal', 'indCustom'];
const copySources = a => S.role.canAdmin ? [] : airportList().filter(x => x.id !== a.id && isSmUser(ME(), x.id) && isSmUser(ME(), a.id));
function copySetupForm(a) {
  const src = copySources(a); if (!src.length) return '';
  return `<div class="flex flex-wrap items-end gap-2"><div><label class="label" for="cpFra">Kopier oppsettet fra</label><select id="cpFra" class="select">${src.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></div>
    <button type="button" class="btn" data-act="copySetup" data-id="${esc(a.id)}">Kopier oppsett</button>
    <p class="text-xs text-muted basis-full">Kopierer avdelinger uten personer, lokale forum, kontroller og farer, hvilke kontroller som er i bruk, eskalering, indikatorer og fagområder. Akseptkriterier og personer kopieres ikke. Bare mulig mens plassen er under oppsett.</p></div>`;
}
async function copySetup(fraId, tilId) {
  const [fra, til] = await Promise.all([Store.smsGet(fraId), Store.smsGet(tilId)]);
  if (!fra || !Object.keys(fra).length) throw { message: 'Plassen du kopierer fra, har ikke tatt systemet i bruk.' };
  if (til && til.onboard && til.onboard.doneAt) throw { message: 'Plassen er tatt i bruk. Oppsettet kan bare kopieres mens plassen er under oppsett.' };
  const keys = {}, cl = x => JSON.parse(JSON.stringify(x)), set = (k, v) => { keys[k] = { t: 'set', v }; };
  COPY_KEYS.forEach(k => { if (fra[k] !== undefined) set(k, cl(fra[k])); });
  if (Array.isArray(fra.depts)) set('depts', fra.depts.map(d => ({ id: d.id, name: d.name, mgmt: !!d.mgmt, leader: '', deputy: '', members: [], areas: cl(d.areas || []), canClose: !!d.canClose, duties: cl(d.duties || []) })));
  const lokal = (k, id) => { const egne = (fra[k] || []).filter(x => x && x.source === 'lokal'); if (!egne.length && !(k === 'checks')) return;
    const cur = (til && til[k]) || [], ids = new Set(egne.map(x => x[id]));
    let liste = [...cur.filter(x => !ids.has(x[id])), ...egne.map(x => { const y = cl(x); if (k === 'checks') { y.records = []; y.owner = ''; } return y; })];
    if (k === 'checks') { const pa = new Map((fra.checks || []).map(c => [c.id, c.active])); liste = liste.map(c => pa.has(c.id) ? { ...c, active: pa.get(c.id) } : c); }
    set(k, liste); };
  lokal('boards', 'code'); lokal('checks', 'id'); lokal('hazLib', 'id');
  keys.log = { t: 'log', add: [{ ts: nowIso().slice(0, 19), user: (ME() || {}).name || '', msg: 'Oppsett kopiert fra ' + ((S.data.airports[fraId] || {}).name || fraId), ref: '' }] };
  await Store.smsPatch(tilId, { v: 1, keys });
}


/* Regelverksprofil: militær landingsplass, EASA-sertifisert eller begge. Profilen styrer roller, kontroller, farer, myndighet, samsvarsovervåking og rapporter. */
/* Felles plassprofil med ICAO-begreper (fra 1.4.0). Gjelder alle plasser. BSL bruker de samme feltene. */
const PROFIL_FELT = ['plasstype', 'codeNumber', 'kodebokstav', 'ifr', 'drift', 'rffKategori', 'dVerdi', 'fatoTlof', 'baner'];
const EASA_PROFIL = ['lavsikt', 'vinterbane', 'ams', 'heliPaaFlyplass'];
const MIL_PROFIL = ['sivilFlyplass'];
const BSL_FELT = ['godkjenning', 'lysanlegg', 'allmenn', 'ats', 'rute', 'bygning', 'flytyper', 'konsesjonTil', 'godkjenningTil'];
const INNFLYGING = [['ikke-instrument', 'Ikke-instrument'], ['ikke-presisjon', 'Ikke-presisjon'], ['cat1', 'Presisjon CAT I'], ['cat2', 'Presisjon CAT II'], ['cat3', 'Presisjon CAT III']];
const RFF_VALG = { fly: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], heli: ['H1', 'H2', 'H3'] };
const lavsiktKrevd = d => (d.baner || []).some(b => b.innflyging === 'cat2' || b.innflyging === 'cat3');
function apIcaoForm(d) {
  const heli = d.plasstype === 'heli', baner = d.baner || [];
  const sel = (k, opts, lab, id, tom) => `<div><label class="label" for="${id}">${lab}</label><select id="${id}" class="select" data-bind="ui.airports.draft.${k}" data-change="apProfile">${tom ? `<option value="">${tom}</option>` : ''}${opts.map(([v, l]) => `<option value="${v}" ${String(d[k] ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  const chk = (k, txt) => `<label class="check"><input type="checkbox" data-bind="ui.airports.draft.${k}" data-change="apProfile" ${d[k] ? 'checked' : ''}><span>${txt}</span></label>`;
  const rad = (b, i) => `<tr><td><input class="input text-sm" data-bind="ui.airports.draft.baner.${i}.navn" value="${esc(b.navn || '')}" placeholder="${heli ? 'F.eks. FATO 1' : 'F.eks. 18/36'}" aria-label="Bane eller FATO" maxlength="20"></td>
    <td><select class="select text-sm" data-bind="ui.airports.draft.baner.${i}.innflyging" data-change="apProfile" aria-label="Innflyging">${INNFLYGING.map(([v, l]) => `<option value="${v}" ${b.innflyging === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
    <td><button type="button" class="btn btn-sm" data-act="apBaneDel" data-i="${i}" aria-label="Fjern ${esc(b.navn || 'banen')}">Fjern</button></td></tr>`;
  return `<fieldset class="flex flex-col gap-3 mt-2"><legend class="label">Plassprofil (ICAO)</legend>
    <div class="grid gap-3 sm:grid-cols-3">
      ${sel('plasstype', d.easa ? [['fly', 'Flyplass']] : [['fly', 'Flyplass'], ['heli', 'Helikopterplass']], 'Plasstype', 'apPt', d.bsl || d.easa ? '' : 'Velg …')}
      ${heli ? sel('fatoTlof', [['samlet', 'TLOF ligger i FATO'], ['skilt', 'Egen FATO og egen TLOF']], 'FATO og TLOF', 'apFato', d.bsl ? '' : 'Velg …') + `<div><label class="label" for="apD">D-verdi (m)</label><input id="apD" class="input" type="number" min="0" step="0.1" data-bind="ui.airports.draft.dVerdi" value="${esc(d.dVerdi ?? '')}"></div>`
        : sel('codeNumber', [1, 2, 3, 4].map(n => [String(n), String(n)]), 'Kodetall', 'apCode', 'Velg …') + sel('kodebokstav', ['A', 'B', 'C', 'D', 'E', 'F'].map(n => [n, n]), 'Kodebokstav', 'apKb', 'Velg …')}
      ${sel('ifr', [['VFR', 'VFR'], ['IFR', 'IFR']], 'Flygeregler', 'apIfr', d.bsl ? '' : 'Velg …')}
      ${sel('drift', [['dag', 'Bare dag'], ['dagnatt', 'Dag og natt']], 'Drift', 'apDrift', 'Velg …')}
      ${d.bsl ? '' : sel('rffKategori', (RFF_VALG[heli ? 'heli' : 'fly']).map(v => [v, v]), 'Brann- og redningskategori', 'apRff', 'Velg …')}
    </div>
    <div><div class="flex flex-wrap items-center justify-between gap-2"><span class="label">${heli ? 'FATO og innflyging' : 'Baner og innflyging'}</span><button type="button" class="btn btn-sm" data-act="apBaneAdd">Legg til ${heli ? 'FATO' : 'bane'}</button></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>${heli ? 'FATO' : 'Bane'}</th><th>Innflyging</th><th></th></tr></thead><tbody>${baner.map(rad).join('') || `<tr><td colspan="3" class="text-muted">Ingen ${heli ? 'FATO' : 'baner'} lagt inn.</td></tr>`}</tbody></table></div></div>
    ${d.easa ? `<div class="flex flex-wrap gap-x-6 gap-y-1">${chk('lavsikt', 'Lavsiktsprosedyrer (ADR.OPS.B.045)')}${chk('vinterbane', 'Spesielt preparert vinterbane (ADR.OPS.B.036)')}${chk('ams', 'Forplasstjeneste, apron management service (ADR.OR.F.015)')}${chk('heliPaaFlyplass', 'Helikopterplass på flyplassen')}</div>
      <p class="text-xs text-muted">Kravene for lavsikt, natt, vinterbane og forplasstjeneste vises bare når plassen har dem. Lavsikt følger av CAT II og CAT III.</p>` : ''}
    ${d.mil ? `<div>${chk('sivilFlyplass', 'Knyttet til sivil flyplass (forskriften § 8: avtaler med sivile aktører)')}</div>` : ''}
  </fieldset>`;
}
const REG_LABEL = { mil: 'Militær landingsplass', easa: 'EASA-sertifisert', bsl: 'Nasjonal godkjenning (BSL)' };
const regsOfDraft = d => ['mil', 'easa', 'bsl'].filter(r => d[r]);
const apProfileLabel = a => apProf(a).regs.map(r => REG_LABEL[r]).join(' · ');
/* Nasjonal godkjenning (BSL) vises når Driftsadministrator har slått den på, eller når plassen alt har BSL. */
const bslOn = () => !!(S.data.meta && S.data.meta.bsl && S.data.meta.bsl.paa);
/* 1.94.0: sertifikatet på EASA-plass (ADR.OR.B.005, B.030 og B.035). */
const CERT_ST = [['gyldig', 'Gyldig'], ['overgitt', 'Overgitt'], ['tilbakekalt', 'Tilbakekalt']];
function apBslForm(d) {
  const b = bslInfo(d), typer = d.flytyper || [], heli = d.plasstype === 'heli';
  const sel = (k, opts, lab, id) => `<div><label class="label" for="${id}">${lab}</label><select id="${id}" class="select" data-bind="ui.airports.draft.${k}" data-change="apProfile">${opts.map(([v, l]) => `<option value="${v}" ${(d[k] || '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  const rad = (t, i) => `<tr><td><select class="select text-sm" style="min-width:130px" data-bind="ui.airports.draft.flytyper.${i}.slag" data-change="apProfile" aria-label="Fly eller helikopter">${[['fly', 'Fly'], ['heli', 'Helikopter']].map(([v, l]) => `<option value="${v}" ${t.slag === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
    <td><input class="input text-sm" data-bind="ui.airports.draft.flytyper.${i}.navn" value="${esc(t.navn || '')}" placeholder="F.eks. AW169" aria-label="Type" maxlength="60"></td>
    <td><input class="input text-sm" type="number" min="0" step="0.1" data-bind="ui.airports.draft.flytyper.${i}.lengde" data-change="apTypeNum" value="${esc(t.lengde ?? '')}" aria-label="Total lengde i meter"></td>
    <td>${t.slag === 'heli' ? '<span class="text-xs text-muted">–</span>' : `<input class="input text-sm" type="number" min="0" step="0.1" data-bind="ui.airports.draft.flytyper.${i}.skrog" data-change="apTypeNum" value="${esc(t.skrog ?? '')}" aria-label="Skrogbredde i meter">`}</td>
    <td><input class="input text-sm" type="number" min="0" step="1" data-bind="ui.airports.draft.flytyper.${i}.seter" data-change="apTypeNum" value="${esc(t.seter ?? '')}" aria-label="Passasjerseter"></td>
    <td>${t.slag === 'heli' ? '<span class="text-xs text-muted">–</span>' : `<input class="input text-sm" type="number" min="0" step="1" data-bind="ui.airports.draft.flytyper.${i}.masse" data-change="apTypeNum" value="${esc(t.masse ?? '')}" aria-label="Største tillatte startmasse i kg">`}</td>
    <td class="font-mono text-sm">${esc(rffKat(t).txt)}</td><td><button type="button" class="btn btn-sm" data-act="apTypeDel" data-i="${i}" aria-label="Fjern ${esc(t.navn || 'typen')}">Fjern</button></td></tr>`;
  return `<div class="flex flex-col gap-3 mt-1 p-3" style="border-left:3px solid rgb(var(--line))">
    <div class="grid gap-3 sm:grid-cols-3">
      ${sel('godkjenning', [['konsesjon', 'Bare konsesjon (BSL E 1-1)'], ['tog', 'Konsesjon og teknisk/operativ godkjenning (BSL E 1-1 og E 1-2)']], 'Godkjenning', 'apGodk')}
      <div><label class="label" for="apKonsTil">Konsesjonen gjelder til</label><input id="apKonsTil" class="input" type="date" data-bind="ui.airports.draft.konsesjonTil" value="${esc(d.konsesjonTil || '')}"></div>
      ${d.godkjenning === 'tog' ? `<div><label class="label" for="apGodkTil">Teknisk/operativ godkjenning gjelder til</label><input id="apGodkTil" class="input" type="date" data-bind="ui.airports.draft.godkjenningTil" value="${esc(d.godkjenningTil || '')}"></div>` : ''}
    </div>
    <div class="flex flex-wrap gap-x-6 gap-y-1"><label class="check"><input type="checkbox" data-bind="ui.airports.draft.lysanlegg" data-change="apProfile" ${d.lysanlegg ? 'checked' : ''}><span>Plassen har lysanlegg</span></label>
      <label class="check"><input type="checkbox" data-bind="ui.airports.draft.allmenn" data-change="apProfile" ${d.allmenn ? 'checked' : ''}><span>Landingsplass til allmenn bruk</span></label>
      <label class="check"><input type="checkbox" data-bind="ui.airports.draft.ats" data-change="apProfile" ${d.ats ? 'checked' : ''}><span>Plassen har lufttrafikktjeneste</span></label>
      <label class="check"><input type="checkbox" data-bind="ui.airports.draft.rute" data-change="apProfile" ${d.rute ? 'checked' : ''}><span>Plassen har luftrutetrafikk</span></label>
      ${heli ? `<label class="check"><input type="checkbox" data-bind="ui.airports.draft.bygning" data-change="apProfile" ${d.bygning ? 'checked' : ''}><span>Helikopterplass på bygning</span></label>` : ''}</div>
    <div><div class="flex flex-wrap items-center justify-between gap-2"><span class="label">Fly- og helikoptertyper som bruker plassen</span><button type="button" class="btn btn-sm" data-act="apTypeAdd">Legg til type</button></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Slag</th><th>Type</th><th>Lengde (m)</th><th>Skrogbredde (m)</th><th>Passasjerseter</th><th>Startmasse (kg)</th><th>Kategori</th><th></th></tr></thead><tbody>${typer.map(rad).join('') || '<tr><td colspan="8" class="text-muted">Ingen typer lagt inn.</td></tr>'}</tbody></table></div></div>
    <dl class="grid gap-2 sm:grid-cols-3 text-sm"><div><dt class="text-muted">Brann- og redningskategori</dt><dd><b>${esc(b.kat || '–')}</b></dd></div>
      <div><dt class="text-muted">Størrelse</dt><dd><b>${b.antall ? (b.stor ? (heli ? 'Stor helikopterplass' : 'Stor flyplass') : (heli ? 'Liten helikopterplass' : 'Liten flyplass')) : '–'}</b></dd></div>
      <div><dt class="text-muted">Utformingsforskrift</dt><dd><b>${esc(UTFORMING[b.utforming] || (b.tog ? '–' : 'Ingen (bare konsesjon)'))}</b></dd></div></dl>
    <p class="text-xs text-muted">Kategorien regnes ut fra de største typene etter tabell 1 og 2 i BSL E 4-4 § 8, og kan ikke settes for hånd. Stor flyplass: fly over 5700 kg eller med 10 eller flere passasjerseter. Stor helikopterplass: helikopter med 10 eller flere passasjerseter (BSL E 4-4 § 3).</p></div>`;
}
function apProfileForm(d, isNew) {
  const was = !isNew && (S.data.airports[S.ui.airports.editing] || {}).easa;
  const visBsl = bslOn() || d.bsl;
  return `<fieldset class="flex flex-col gap-2"><legend class="label">Regelverk (kryss av for ett eller flere)</legend>
    <label class="check"><input type="checkbox" data-bind="ui.airports.draft.mil" data-change="apProfile" ${d.mil ? 'checked' : ''}><span><b>Militær landingsplass</b>: forskrift om militære landingsplasser (FOR-2025-11-25-2328). Myndighet: MLFM.</span></label>
    <label class="check"><input type="checkbox" data-bind="ui.airports.draft.easa" data-change="apProfile" ${d.easa ? 'checked' : ''} ${d.bsl ? 'disabled' : ''}><span><b>EASA-sertifisert</b>: forordning (EU) 139/2014. Myndighet: Luftfartstilsynet.</span></label>
    ${visBsl ? `<label class="check"><input type="checkbox" data-bind="ui.airports.draft.bsl" data-change="apProfile" ${d.bsl ? 'checked' : ''} ${d.easa ? 'disabled' : ''}><span><b>Nasjonal godkjenning (BSL)</b>: nasjonale forskrifter. Myndighet: Luftfartstilsynet. Kan ikke kombineres med EASA.</span></label>${d.bsl ? apBslForm(d) : ''}` : ''}
    ${d.easa ? `<div class="grid gap-3 sm:grid-cols-3 mt-1">
      <div><label class="label" for="apCert">Sertifikatnummer</label><input id="apCert" class="input font-mono" maxlength="60" data-bind="ui.airports.draft.certNo" value="${esc(d.certNo || '')}"></div>
      <div><label class="label" for="apCertFra">Sertifikatet utstedt</label><input id="apCertFra" class="input" type="date" data-bind="ui.airports.draft.certIssued" value="${esc(d.certIssued || '')}"></div>
      <div><label class="label" for="apCertSt">Sertifikatet</label><select id="apCertSt" class="select" data-bind="ui.airports.draft.certStatus" data-change="apProfile">${CERT_ST.map(([v, l]) => `<option value="${v}" ${(d.certStatus || 'gyldig') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
    </div>
    <div><label class="label" for="apCertTerms">Vilkår og rettigheter i sertifikatet (ADR.OR.B.030)</label><textarea id="apCertTerms" class="input" rows="3" maxlength="1000" data-bind="ui.airports.draft.certTerms" placeholder="F.eks. drift, kodenummer og -bokstav, instrumentinnflyging, unntak og vilkår">${esc(d.certTerms || '')}</textarea></div>
    ${(d.certStatus || 'gyldig') !== 'gyldig' ? `<div class="grid gap-3 sm:grid-cols-3"><div><label class="label" for="apCertSlutt">${d.certStatus === 'overgitt' ? 'Overgitt' : 'Tilbakekalt'} dato</label><input id="apCertSlutt" class="input" type="date" data-bind="ui.airports.draft.certEnd" value="${esc(d.certEnd || '')}"></div>
      <div><label class="label" for="apCertRet">Returnert til myndigheten</label><input id="apCertRet" class="input" type="date" data-bind="ui.airports.draft.certReturned" value="${esc(d.certReturned || '')}"></div></div>
      <p class="text-xs text-muted">Sertifikatet skal returneres til myndigheten uten opphold (ADR.OR.B.035(b)).</p>` : ''}
    <label class="check"><input type="checkbox" data-bind="ui.airports.draft.lessComplex" data-change="apProfile" ${d.lessComplex ? 'checked' : ''}><span><b>Mindre kompleks organisasjon</b>: settes etter avklaring med Luftfartstilsynet. Styrer hvilke roller én person kan ha samtidig.</span></label>
    ${d.lessComplex ? `<div><label class="label" for="apLcRef">Hvor avklaringen er dokumentert</label><input id="apLcRef" class="input" maxlength="300" data-bind="ui.airports.draft.lessComplexRef" value="${esc(d.lessComplexRef || '')}" placeholder="F.eks. brev fra Luftfartstilsynet, dato og referanse"></div>` : ''}
    ${!isNew && !was ? '<p class="text-xs text-muted">Landingsplassen er i drift. Når EASA krysses av nå, kommer EASA-innholdet som forslag. Safety Manager tar det i bruk.</p>' : ''}` : ''}
  </fieldset>${d.mil || d.easa || d.bsl ? apIcaoForm(d) : ''}`;
}
/* Kunder (K8): hvem som eier landingsplassene og har bestilt dem. Driftsadministrator registrerer kundene. */
function loadKunder(force) { const k = S.ui.kunder || (S.ui.kunder = { list: null, loading: false, form: null }); if ((k.list && !force) || k.loading) return; k.loading = true; Api.call('kunder').then(l => { k.list = l || []; }).catch(e => { k.list = []; Toast.err(dbMsg(e)); }).finally(() => { k.loading = false; if (S.view === 'flyplasser' || S.view === 'brukere') renderMain(); }); }
const kundeNavn = id => (((S.ui.kunder || {}).list || []).find(k => k.id === id) || {}).navn || id || '–';
/* Hva i skjemaet som krever kundens bestilling: ny plass, endret regelverk, endret kunde eller mindre kompleks organisasjon. */
function apOrderWhy(d, isNew) {
  if (isNew) return ['ny plass'];
  const prev = S.data.airports[S.ui.airports.editing] || {}, out = [];
  if (JSON.stringify([...(prev.regelverk || [])].sort()) !== JSON.stringify([...regsOfDraft(d)].sort())) out.push('regelverk');
  if ((prev.kunde || 'k1') !== (d.kunde || 'k1')) out.push('kunde');
  if (!!prev.lessComplex !== !!(d.easa && d.lessComplex)) out.push('mindre kompleks organisasjon');
  return out;
}
function apKundeForm(d, isNew) {
  const k = S.ui.kunder || {}, list = k.list || [], why = apOrderWhy(d, isNew);
  return `<fieldset class="flex flex-col gap-2"><legend class="label">Kunde og bestilling</legend>
    <div class="grid gap-3 sm:grid-cols-2"><div><label class="label" for="apKunde">Kunde</label>${list.length ? `<select id="apKunde" class="select" data-bind="ui.airports.draft.kunde" data-change="apProfile">${list.map(x => `<option value="${esc(x.id)}" ${(d.kunde || 'k1') === x.id ? 'selected' : ''}>${esc(x.navn)}</option>`).join('')}</select>` : '<p class="text-sm text-muted">Henter kunder …</p>'}</div></div>
    ${why.length ? `<p class="text-xs text-muted">Kunden må ha bedt om dette (${esc(why.join(', '))}). Skriv hvem som ba om det, og henvis til bestillingen eller avtalen.</p>
    <div class="grid gap-3 sm:grid-cols-2"><div><label class="label" for="apBestAv">Bestilt av</label><input id="apBestAv" class="input" maxlength="190" data-bind="ui.airports.draft.bestAv" value="${esc(d.bestAv || '')}" placeholder="Navn og stilling hos kunden"></div>
      <div><label class="label" for="apBestRef">Henvisning til bestillingen</label><input id="apBestRef" class="input" maxlength="300" data-bind="ui.airports.draft.bestRef" value="${esc(d.bestRef || '')}" placeholder="F.eks. avtale, e-post eller brev med dato"></div></div>` : ''}
    ${!isNew && (S.data.airports[S.ui.airports.editing] || {}).bestillinger && (S.data.airports[S.ui.airports.editing] || {}).bestillinger.length ? `<details class="text-sm"><summary class="cursor-pointer">Tidligere bestillinger</summary><ul class="mt-1 text-xs">${(S.data.airports[S.ui.airports.editing].bestillinger || []).slice().reverse().map(b => `<li>${esc(fmtDate(b.registrert))}: ${esc((b.hva || []).join(', '))}. Bestilt av ${esc(b.av)} (${esc(b.henvisning)}). Registrert av ${esc(b.registrertAv || '')}.</li>`).join('')}</ul></details>` : ''}
  </fieldset>`;
}
function kunderSection() {
  const k = S.ui.kunder || {}, list = k.list || [], f = k.form;
  const tall = id => allAirports().filter(a => (a.kunde || 'k1') === id).length;
  return `<section class="card min-w-0"><div class="p-4 flex flex-wrap items-start justify-between gap-3"><div><h2 class="h-display text-xl">Kunder</h2><p class="text-sm text-muted max-w-[70ch]">Hver landingsplass hører til en kunde. Kunden bestiller nye plasser og endringer i regelverk. Avtale og databehandleravtale føres her.</p></div>${f ? '' : '<button class="btn" data-act="kundeNew">Legg til kunde</button>'}</div>
    ${f ? `<div class="p-4 pt-0 grid gap-3 sm:grid-cols-2">
      <div><label class="label" for="kuNavn">Navn</label><input id="kuNavn" class="input" maxlength="190" data-bind="ui.kunder.form.navn" value="${esc(f.navn || '')}"></div>
      <div><label class="label" for="kuOrg">Organisasjonsnummer</label><input id="kuOrg" class="input font-mono" maxlength="20" data-bind="ui.kunder.form.orgnr" value="${esc(f.orgnr || '')}"></div>
      <div><label class="label" for="kuAvt">Avtale</label><input id="kuAvt" class="input" maxlength="300" data-bind="ui.kunder.form.avtale" value="${esc(f.avtale || '')}" placeholder="Avtale, dato og referanse"></div>
      <div><label class="label" for="kuDba">Databehandleravtale</label><input id="kuDba" class="input" maxlength="300" data-bind="ui.kunder.form.dba" value="${esc(f.dba || '')}" placeholder="Dato og referanse"></div>
      <div><label class="label" for="kuKon">Kontaktperson</label><input id="kuKon" class="input" maxlength="190" data-bind="ui.kunder.form.kontakt" value="${esc(f.kontakt || '')}"></div>
      <div><label class="label" for="kuKonE">E-post til kontaktpersonen</label><input id="kuKonE" class="input" type="email" maxlength="190" data-bind="ui.kunder.form.kontaktEpost" value="${esc(f.kontaktEpost || '')}"></div>
      <label class="check sm:col-span-2"><input type="checkbox" data-bind="ui.kunder.form.militaer" ${f.militaer ? 'checked' : ''}><span>Militær kunde (får eget driftsmiljø)</span></label>
      ${f.militaer ? `<div class="sm:col-span-2"><label class="label" for="kuSkj">Bekreftelse om skjerming</label><input id="kuSkj" class="input" maxlength="300" data-bind="ui.kunder.form.skjerming" value="${esc(f.skjerming || '')}" placeholder="Dato og henvisning til brev eller e-post">
        <p class="text-xs text-muted mt-1">Kunden bekrefter skriftlig at den selv vurderer skjerming etter § 7 i sikkerhetsloven, og at portalen bare brukes til ugradert informasjon. Kunden kan ikke lagres som militær uten bekreftelsen.</p></div>` : ''}
      <div class="sm:col-span-2"><label class="label" for="kuNot">Notat</label><textarea id="kuNot" class="textarea" rows="2" maxlength="1000" data-bind="ui.kunder.form.notat">${esc(f.notat || '')}</textarea></div>
      <div class="flex gap-2 sm:col-span-2"><button class="btn btn-primary" data-act="kundeSave">Lagre kunde</button><button class="btn" data-act="kundeCancel">Avbryt</button></div></div>` : ''}
    ${list.length ? `<div class="tbl-wrap divider"><table class="tbl"><thead><tr><th>Kunde</th><th>Avtale</th><th>Databehandleravtale</th><th>Kontakt</th><th>Plasser</th><th><span class="sr-only">Handling</span></th></tr></thead><tbody>${list.map(x => `<tr><td class="font-semibold">${esc(x.navn)}${x.orgnr ? ` <span class="text-xs text-muted font-mono">${esc(x.orgnr)}</span>` : ''}${x.militaer && !x.skjerming ? ' <span class="chip-plain" style="color:rgb(var(--bad))">Mangler bekreftelse om skjerming</span>' : ''}</td><td class="text-sm">${esc(x.avtale || '–')}</td><td class="text-sm">${esc(x.dba || '–')}</td><td class="text-sm">${esc([x.kontakt, x.kontaktEpost].filter(Boolean).join(', ') || '–')}</td><td class="tabnum">${tall(x.id)}</td><td><button class="btn btn-sm" data-act="kundeEdit" data-id="${esc(x.id)}">Endre</button></td></tr>`).join('')}</tbody></table></div>` : k.loading ? '<div class="empty divider"><p>Henter kunder …</p></div>' : ''}
  </section>`;
}
/* Oppstartsskjema (Excel): Driftsadministrator laster ned malen, plassen fyller den ut, og Driftsadministrator laster den inn. Serveren kontrollerer alt.
   Oversikten vises før noe lagres. «Opprett landingsplass» sender filen på nytt, og serveren kontrollerer den igjen før den lagrer. */
function oppstartSection(o) {
  const r = o.res || {}, v = r.oversikt, feil = r.feil || [], varsler = r.varsler || [];
  const rad = (l, x) => x ? `<div><dt class="text-muted">${esc(l)}</dt><dd>${esc(x)}</dd></div>` : '';
  const tabell = (hode, rader, tom) => `<div class="tbl-wrap"><table class="tbl"><thead><tr>${hode.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rader.join('') || `<tr><td colspan="${hode.length}" class="text-muted">${esc(tom)}</td></tr>`}</tbody></table></div>`;
  return `<section class="card p-5 flex flex-col gap-4 min-w-0" aria-live="polite">
    <div class="flex flex-wrap items-start justify-between gap-3"><div class="min-w-0"><h2 class="h-display text-xl">Oppstartsskjema</h2><p class="text-sm text-muted">${esc(o.navn || '')}. Ingenting er lagret ennå.</p></div></div>
    ${o.busy ? `<p class="text-sm text-muted">${esc(o.busy)}</p>` : ''}
    ${feil.length ? `<div class="notice warn text-sm" role="alert" style="border-color:rgb(var(--bad))"><b>Rett dette i skjemaet og last det inn på nytt (${feil.length}):</b><ul class="list-disc pl-5 mt-1">${feil.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>` : v ? '<div class="notice text-sm"><b>Skjemaet er kontrollert uten feil.</b> Se over oversikten og trykk «Opprett landingsplass».</div>' : ''}
    ${varsler.length ? `<div class="notice text-sm"><b>Til orientering:</b><ul class="list-disc pl-5 mt-1">${varsler.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}
    ${v ? `<div><h3 class="font-semibold mb-1">Landingsplass</h3><dl class="grid gap-2 sm:grid-cols-3 text-sm">${rad('Navn', v.plass.navn)}${rad('ICAO', v.plass.icao)}${rad('Regelverk', v.plass.regelverk)}${rad('Plasstype', v.plass.plasstype)}${rad('Kodetall', v.plass.kodetall)}${rad('Kodebokstav', v.plass.kodebokstav)}${rad('Sertifikatnummer', v.plass.sertifikat)}${rad('Mindre kompleks organisasjon', v.plass.mindre)}${rad('Kunde', v.plass.kunde)}${rad('Bestilt av', v.plass.bestiltAv)}${rad('Bestilling', v.plass.bestilling)}${rad('Rollene er utpekt i', v.plass.utpekt)}</dl></div>
    <div><h3 class="font-semibold mb-1">Roller</h3>${tabell(['Rolle', 'Person', 'Stedfortreder'], v.roller.map(x => `<tr><td>${esc(x.rolle)}</td><td>${esc(x.navn || '–')}</td><td>${esc(x.stedfortreder || '–')}</td></tr>`), '')}</div>
    <div><h3 class="font-semibold mb-1">Avdelinger</h3>${tabell(['Avdeling', 'Brukes', 'Leder', 'Stedfortreder', 'Personer'], v.avdelinger.map(x => `<tr${x.brukes ? '' : ' class="text-muted"'}><td>${esc(x.navn)}</td><td>${x.brukes ? 'Ja' : 'Nei'}</td><td>${esc(x.leder || '–')}</td><td>${esc(x.stedfortreder || '–')}</td><td class="tabnum">${x.ledelse ? 'Tilgang Ledelse' : x.medlemmer}</td></tr>`), '')}</div>
    <div><h3 class="font-semibold mb-1">Personer (${v.personer.length})</h3>${tabell(['Navn', 'E-post', 'Telefon', 'Tilgang', 'Avdeling', 'Roller', ''], v.personer.map(x => `<tr><td class="font-semibold">${esc(x.navn)}</td><td class="font-mono text-sm">${esc(x.epost)}</td><td class="text-sm">${esc(x.telefon || '–')}</td><td>${esc(x.tilgang)}</td><td>${esc(x.avdeling || '–')}</td><td class="text-sm">${esc((x.roller || []).join(', ') || '–')}</td><td class="text-xs text-muted">${x.finnes ? 'Finnes fra før. Får tilgang til plassen.' : 'Ny person.'}</td></tr>`), 'Ingen personer.')}</div>` : ''}
    <div class="flex flex-wrap gap-2">${v && !feil.length ? `<button class="btn btn-primary" data-act="oppOpprett" ${o.busy ? 'disabled' : ''}>Opprett landingsplass</button>` : ''}<button class="btn" data-act="oppLast" ${o.busy ? 'disabled' : ''}>Last inn ny fil</button><button class="btn" data-act="oppAvbryt" ${o.busy ? 'disabled' : ''}>Avbryt</button></div>
  </section>`;
}
function viewAirports() {
  if (!S.ui.kunder || (!S.ui.kunder.list && !S.ui.kunder.loading)) setTimeout(loadKunder, 0);
  const as = airportList(), arch = allAirports().filter(a => a.archived), u = S.ui.airports, d = u.draft;
  const form = d ? `<section class="card p-5 flex flex-col gap-3 min-w-0">
      <h2 class="h-display text-xl">${u.editing === 'new' ? 'Ny landingsplass' : 'Rediger landingsplass'}</h2>
      <div class="grid gap-3 sm:grid-cols-[minmax(0,2fr)_120px]">
        <div><label class="label" for="apName">Navn</label><input id="apName" class="input" data-bind="ui.airports.draft.name" value="${esc(d.name)}" placeholder="F.eks. Nordfjord lufthavn"></div>
        <div><label class="label" for="apIcao">ICAO</label><input id="apIcao" class="input font-mono uppercase" maxlength="4" data-bind="ui.airports.draft.icao" value="${esc(d.icao)}" placeholder="ENXX"></div>
      </div>
      ${apKundeForm(d, u.editing === 'new')}
      ${apProfileForm(d, u.editing === 'new')}
      ${u.editing === 'new' ? keyPeopleForm(d) : ''}
      <div class="flex gap-2"><button class="btn btn-primary" data-act="apSave">Lagre landingsplass</button><button class="btn" data-act="apCancel">Avbryt</button></div>
    </section>` : '';
  return `${head('Driftsadministrator', 'Landingsplassregister', `Landingsplassene i portalen. Organisasjonen (avdelinger, roller og kompetanse) settes opp av Safety Manager på hver landingsplass.`, d || u.opp ? '' : `<button class="btn" data-act="oppMal">Last ned oppstartsskjema</button><button class="btn" data-act="oppLast">Last inn oppstartsskjema</button><button class="btn btn-primary" data-act="apNew">Legg til landingsplass</button>`)}
  ${u.secrets ? `<section class="card p-5 flex flex-col gap-2 min-w-0" style="border-color:rgb(var(--warn))"><h2 class="h-display text-xl">Nye brukere</h2>
    <p class="text-sm">Gi brukernavn og midlertidig passord til hver person på en sikker måte. Passordene vises bare nå, og må byttes ved første innlogging.</p>
    ${u.secrets.map(x => `<div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px]"><b>${esc(x.name)}</b><span>${UNL()}: <b class="font-mono">${esc(x.username)}</b></span><span>Passord: <b class="font-mono select-all" style="letter-spacing:.04em">${(x.pw ? esc(x.pw) : 'Invitasjon sendt på e-post')}</b></span></div>`).join('')}
    <div><button class="btn btn-sm" data-act="apSecretsClose">Jeg har notert passordene</button></div></section>` : ''}
  ${form}
  ${u.opp ? oppstartSection(u.opp) : ''}
  <section class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    ${as.length ? as.map(a => `<article class="card p-4 flex flex-col gap-3 min-w-0">
      <div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="font-semibold text-[15px] truncate">${esc(a.name)}</div><div class="text-xs text-muted">${esc(apProfileLabel(a))} · ${esc(kundeNavn(a.kunde || 'k1'))}</div></div>${a.icao ? `<span class="sign">${esc(a.icao)}</span>` : ''}</div>
      ${setupLine(a)}
      ${u.confirmDel === a.id
        ? `<div class="flex flex-wrap items-center gap-2"><span class="text-sm">Arkivere landingsplassen? Den skjules for alle brukere, men SMS og dokumentasjonen beholdes. Du kan gjenopprette den her.</span><button class="btn btn-sm btn-danger-solid" data-act="apArchive" data-id="${a.id}">Ja, arkiver</button><button class="btn btn-sm" data-act="apCancelDel">Avbryt</button></div>`
        : `<div class="flex flex-wrap gap-1.5"><button class="btn btn-sm" data-act="apEdit" data-id="${a.id}">✏️ Endre</button><button class="btn btn-sm btn-danger" data-act="apAskDel" data-id="${a.id}">Arkiver</button></div>`}
    </article>`).join('') : `<div class="card empty sm:col-span-2 xl:col-span-3"><h3>Ingen landingsplasser</h3><p>Legg til landingsplassene som skal bruke portalen.</p></div>`}
  </section>
  ${kunderSection()}
  ${arch.length ? `<section class="card min-w-0"><div class="p-4 pb-2"><h2 class="h-display text-xl">Arkiverte landingsplasser</h2><p class="text-sm text-muted">Skjult for alle brukere. SMS og dokumentasjonen er tatt vare på og kommer tilbake ved gjenoppretting.</p></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Landingsplass</th><th>Arkivert</th><th><span class="sr-only">Handling</span></th></tr></thead><tbody>${arch.map(a => `<tr><td class="font-semibold">${esc(a.name)}${a.icao ? ` <span class="font-mono text-xs">${esc(a.icao)}</span>` : ''}</td><td class="text-sm">${esc(fmtDate(a.archived))}${a.archivedBy ? ' av ' + esc(a.archivedBy) : ''}</td>
      <td><div class="flex flex-wrap gap-1.5 justify-end">${u.confirmDel === a.id ? (!a.eksportert || !(a.slettBekreftet || {}).ref ? `<div class="flex flex-col gap-1.5 text-sm" style="max-width:34rem"><span>Før sletting: ${a.eksportert ? `${chipT('Eksportert', 'ok')} ${esc(fmtDate(a.eksportert.at))} av ${esc(a.eksportert.av || '')}` : `${chipT('Ikke eksportert', 'warn')} Safety Manager eller administratoren for operatøren laster ned alle data fra kortet for plassen. Gjenopprett plassen så de ser den.`}</span>
          <span class="flex flex-wrap items-end gap-1.5"><label class="sr-only" for="sb-${a.id}">Kundens bekreftelse</label><input id="sb-${a.id}" class="input" style="max-width:18rem" placeholder="Kundens bekreftelse, f.eks. e-post 12.12.2026" value="${esc((a.slettBekreftet || {}).ref || '')}"><button class="btn btn-sm" data-act="apDelConfirm" data-id="${a.id}">Lagre bekreftelsen</button><button class="btn btn-sm" data-act="apCancelDel">Avbryt</button></span></div>`
          : `<span class="text-sm">Slette for godt fra registeret? Eksportert ${esc(fmtDate(a.eksportert.at))}. Kunden bekreftet: ${esc(a.slettBekreftet.ref)}. Dette kan ikke angres.</span><button class="btn btn-sm btn-danger-solid" data-act="apDelete" data-id="${a.id}">Ja, slett for godt</button><button class="btn btn-sm" data-act="apCancelDel">Avbryt</button>`) : `<button class="btn btn-sm" data-act="apRestore" data-id="${a.id}">Gjenopprett</button><button class="btn btn-sm btn-danger" data-act="apAskDel" data-id="${a.id}">Slett for godt</button>`}</div></td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
}

/* Hvilke tilbakemeldinger lokal administrator ser: forslag til egne landingsplasser, og det hen selv har sendt videre. */
function fbWaiting() { const me = ME() || {}; return (S.feedback || []).filter(f => !['behandlet', 'avvist'].includes(f.status) && (S.role.canAdmin ? (f.to || 'master') === 'master' : fbMine(f, me) && f.to === 'sm')).length; }
function fbMine(x, me) { const ids = (me && me.airportIds) || []; return (x.to === 'sm' && ids.includes(x.airportId)) || (x.forwardedById && x.forwardedById === me.id); }
/* ===== Tilbakemeldinger: «Meld feil eller forslag» nederst i menyen. Siden og landingsplassen følger med. Driftsadministrator ser alt under Generelt → Tilbakemeldinger. ===== */
function pageLabel() {
  const v = S.view, r = ROUTES[v] || {}; let label = r.label || v;
  if (v === 'sms' && SmsHost.views && SmsHost.views[SmsHost.view]) label = 'SMS → ' + SmsHost.views[SmsHost.view][0];
  if (v === 'brukere') label = 'Brukere og organisasjon → ' + (USERS_TABS.find(t => t[0] === usersTab()) || ['', ''])[1];
  return label;
}
/* Feil går til Driftsadministrator. Forslag går til lokal administrator på landingsplassen – unntatt når avsenderen selv er lokal administrator eller Driftsadministrator, eller ingen landingsplass er valgt. */
function fbTarget(kind) { const me = ME() || {}, a = curAirport(); return kind === 'forslag' && a && me.role !== 'admin' && !isSmUser(me) ? 'sm' : 'master'; }
function viewFeedbackHandleModal(m) {
  const f = (S.feedback || []).find(x => x.id === m.id) || {};
  return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-4" role="dialog" aria-modal="true" aria-labelledby="fbhTitle" style="width:min(600px,100%)">
    <div class="flex items-start justify-between gap-3"><h2 class="h-display text-2xl" id="fbhTitle">Behandle forslag</h2><button class="btn btn-sm btn-ghost" data-act="closeModal" aria-label="Lukk">✕</button></div>
    <div class="card p-3 text-sm" style="white-space:pre-wrap">${esc(f.text || '')}</div><p class="text-xs text-muted">Fra ${esc(f.by || '')} · ${esc(f.page || '')} · ${esc(f.at ? new Date(f.at).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }) : '')}</p>
    <div><label class="label" for="fbAnswer">Svar eller begrunnelse</label><textarea id="fbAnswer" class="textarea" rows="4" data-input="feedbackAnswer" placeholder="Hva gjør dere med forslaget? Begrunnelsen følger med hvis du sender det videre.">${esc(m.answer || '')}</textarea></div>
    <div class="flex flex-wrap items-center justify-end gap-2"><button class="btn" data-act="closeModal">Avbryt</button><button class="btn" data-act="feedbackDecide" data-v="reject">Avvis</button><button class="btn" data-act="feedbackDecide" data-v="forward">Send til Driftsadministrator</button><button class="btn btn-primary" data-act="feedbackDecide" data-v="done">Merk behandlet</button></div>
  </div></div>`;
}
/* ===== Veiledning (1.100.0). Serveren gir veiledningene og kapitlene for rollene og plassprofilene til brukeren (api: veiledning).
   Søk på tvers av veiledningene, innholdsliste og opplæringsvideo i kapitlene som har en. Felles kode med appen: kilde/veiledning.js. ===== */
async function helpLoad() {
  if (Veiledning.lastet()) return true;
  try { Veiledning.sett(await Store.veiledning()); return true; }
  catch (e) { Toast.err((e && e.message) || 'Veiledningen kunne ikke hentes.'); return false; }
}
const helpShort = g => g.id === 'bruker-en' ? 'English' : g.id === 'oppstart' ? 'Oppstart' : g.tittel.replace(/^Veiledning for /, '').replace(/^./, c => c.toUpperCase());
function viewHelpModal(m) {
  const g = Veiledning.guide(m.guide) || Veiledning.guide(Veiledning.standard()); if (!g) return '';
  return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-3" role="dialog" aria-modal="true" aria-labelledby="helpTitle" style="width:min(900px,100%);max-height:92vh">
    <div class="flex items-start justify-between gap-3"><div><img class="help-logo" src="${LOGO_LYS}" alt="LuBaS" style="height:36px;width:auto;margin-bottom:6px"><div class="eyebrow">Veiledning · LuBaS-portalen ${esc(VER)}</div><h2 class="h-display text-2xl" id="helpTitle">${esc(g.tittel)}</h2></div><span class="flex gap-2"><button class="btn btn-sm" data-act="helpPrint">Skriv ut veiledningen</button><button class="btn btn-sm btn-ghost" id="helpClose" data-act="closeModal" aria-label="Lukk">✕</button></span></div>
    <input class="input" type="search" id="helpSok" data-input="veilSok" placeholder="Søk i veiledningene, for eksempel «meld fra» eller «flytt frist»" aria-label="Søk i veiledningene" autocomplete="off">
    ${Veiledning.guider().length > 1 ? `<div class="seg seg-plain" role="tablist" aria-label="Veiledninger" style="flex-wrap:wrap">${Veiledning.guider().map(x => `<button type="button" role="tab" aria-selected="${x.id === g.id}" aria-pressed="${x.id === g.id}" data-act="helpPick" data-v="${esc(x.id)}">${esc(helpShort(x))}</button>`).join('')}</div>` : ''}
    <div id="helpTreff" class="help-body card p-3" style="overflow:auto;min-height:0" hidden aria-live="polite"></div>
    <div id="helpBody" class="help-body card p-5" style="overflow:auto;min-height:0"${g.id === 'bruker-en' ? ' lang="en"' : ''}>${Veiledning.html(g.id, { visProfil: ME() && ME().role === 'admin' })}</div>
    <p class="text-xs text-muted">Finner du feil i veiledningen, bruk «Meld feil eller forslag».</p>
  </div></div>`;
}
function helpTreffHtml(q) {
  const t = Veiledning.sok(q);
  return t.length ? `<p class="text-xs text-muted mb-2">${t.length === 1 ? 'Ett treff' : t.length + ' treff'}${t.length >= 25 ? ' (de 25 beste)' : ''}</p><ul class="veil-treff">${t.map(x => `<li><button type="button" class="veil-treff-knapp" data-act="veilGaTil" data-g="${esc(x.guide)}" data-kap="${esc(x.kap)}"><span class="font-semibold">${esc(x.tittel)}</span><span class="block text-xs text-muted">${esc(x.guideTittel)}</span><span class="block text-sm">${x.utdrag}</span></button></li>`).join('')}</ul>`
    : `<p class="text-sm">Ingen treff på «${esc(q)}». Prøv et annet ord, eller bruk «Meld feil eller forslag» og si hva du lette etter.</p>`;
}
function viewFeedbackModal(m) {
  const d = m.draft, a = curAirport();
  return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-4" role="dialog" aria-modal="true" aria-labelledby="fbTitle" style="width:min(560px,100%)">
    <div class="flex items-start justify-between gap-3"><h2 class="h-display text-2xl" id="fbTitle">Meld feil eller forslag</h2><button class="btn btn-sm btn-ghost" data-act="closeModal" aria-label="Lukk">✕</button></div>
    <p class="text-sm text-muted">Siden du står på (<b>${esc(pageLabel())}</b>)${a ? ` og landingsplassen (<b>${esc(a.name)}</b>)` : ''} følger med automatisk. ${fbTarget(d.kind) === 'sm' ? 'Forslag går til Safety Manager, som svarer eller sender det videre til Driftsadministrator.' : 'Feil går rett til Driftsadministrator.'}</p>
    <div class="grid gap-2 sm:grid-cols-2">${[['feil', 'Feil', 'Noe virker ikke'], ['forslag', 'Forslag', 'Noe kan bli bedre']].map(([k, l, h]) => `<label class="radio-card"><input type="radio" name="fbKind" value="${k}" data-bind="ui.modal.draft.kind" data-change="feedbackKind" ${d.kind === k ? 'checked' : ''}><span><span class="font-semibold text-sm">${l}</span><span class="block text-xs text-muted mt-0.5">${h}</span></span></label>`).join('')}</div>
    <div><label class="label" for="fbText">Hva gjorde du, hva skjedde, og hva forventet du?</label><textarea id="fbText" class="textarea" rows="5" data-bind="ui.modal.draft.text" data-input="feedbackText" placeholder="F.eks. L3: Trykket «Opprett 3 brukere», fikk feilmelding …">${esc(d.text)}</textarea></div>
    <div class="flex items-center justify-between gap-2"><span class="text-xs text-muted">Skriv gjerne scenarionummeret fra testplanen (f.eks. L3).</span><span class="flex gap-2"><button class="btn" data-act="closeModal">Avbryt</button><button class="btn btn-primary" data-act="feedbackSend" ${d.text.trim().length < 3 ? 'disabled' : ''}>Send</button></span></div>
  </div></div>`;
}
async function loadFeedback() { const u = S.ui.feedback; if (u.loading) return; u.loading = true; try { S.feedback = await Store.feedbackList(); u.error = null; } catch (e) { u.error = dbMsg(e); } finally { u.loading = false; u.at = Date.now(); if (S.view === 'tilbakemeldinger' || S.view === 'brukere') renderAll(); else renderRail(); } }
function viewFeedback(local) {
  const u = S.ui.feedback; if (!u.at || Date.now() - u.at > 15000) setTimeout(loadFeedback, 0);
  const me = ME() || {}, done = f => ['behandlet', 'avvist'].includes(f.status), fl = u.filter || 'nye';
  const base = (S.feedback || []).filter(f => local ? fbMine(f, me) : (f.to || 'master') === 'master' || fl === 'lokal');
  const list = base.filter(f => fl === 'alle' || (fl === 'behandlet' ? done(f) : fl === 'lokal' ? (f.to === 'sm' && !done(f)) : !done(f) && (local ? f.to === 'sm' : true)));
  const stat = f => f.status === 'behandlet' ? '<span class="chip tone-ok">Behandlet</span>' : f.status === 'avvist' ? '<span class="chip tone-na">Avvist</span>' : f.to === 'sm' ? '<span class="chip tone-warn">Hos Safety Manager</span>' : '';
  const via = f => f.forwardedBy ? `<div class="text-xs mt-1"><b>Via Safety Manager ${esc(f.forwardedBy)}:</b> ${esc(f.forwardNote || '')}</div>` : '';
  const ans = f => f.answer && !f.forwardedBy ? `<div class="text-xs mt-1 text-muted"><b>Svar:</b> ${esc(f.answer)}</div>` : '';
  const act = f => done(f) ? stat(f) : local ? (f.to === 'sm' ? `<button class="btn btn-sm" data-act="feedbackHandle" data-id="${esc(f.id)}">Behandle</button>` : '<span class="chip tone-info">Sendt til Driftsadministrator</span>')
    : f.to === 'sm' ? stat(f) : `<button class="btn btn-sm" data-act="feedbackDone" data-id="${esc(f.id)}">Merk behandlet</button>`;
  const row = f => `<tr class="${done(f) ? 'is-muted' : ''}"><td class="whitespace-nowrap tabnum text-sm">${esc(new Date(f.at).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }))}</td><td><span class="chip ${f.kind === 'feil' ? 'tone-bad' : 'tone-info'}">${f.kind === 'feil' ? 'Feil' : 'Forslag'}</span></td>
    <td class="text-sm" style="min-width:260px"><div style="white-space:pre-wrap">${esc(f.text)}</div>${via(f)}${ans(f)}</td><td class="text-xs text-muted">${esc(f.page || '')}${f.airport ? '<br>' + esc(f.airport) : ''}</td><td class="text-xs">${esc(f.by || '')}<br><span class="text-muted">${esc(f.role || '')} · v${esc(String(f.version || ''))}</span></td>
    <td>${act(f)}</td></tr>`;
  const filters = local ? [['nye', 'Nye'], ['behandlet', 'Behandlet'], ['alle', 'Alle']] : [['nye', 'Nye'], ['lokal', 'Hos Safety Manager'], ['behandlet', 'Behandlet'], ['alle', 'Alle']];
  const seg = `<div class="seg seg-plain" role="group">${filters.map(([k, l]) => `<button type="button" aria-pressed="${fl === k}" data-act="feedbackFilter" data-v="${k}">${l}</button>`).join('')}</div>`;
  const bar = `<div class="flex flex-wrap items-center gap-2">${seg}<button class="btn" data-act="feedbackReload">Oppdater</button>${local ? '' : '<button class="btn" data-act="feedbackCsv">Last ned CSV</button>'}</div>`;
  const table = `${u.error ? `<div class="card p-4 text-sm" style="border-color:rgb(var(--bad))">${esc(u.error)}</div>` : ''}
  <section class="card min-w-0">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Tid</th><th>Type</th><th>Melding</th><th>Side</th><th>Fra</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : `<div class="empty"><p>${u.loading ? 'Henter …' : (local ? 'Ingen forslag' : 'Ingen tilbakemeldinger') + (fl === 'nye' ? ' som venter' : '') + '.'}</p></div>`}</section>`;
  if (local) return `<section class="card p-4 mb-4 flex flex-wrap items-center justify-between gap-3"><p class="text-sm text-muted max-w-[70ch]">Forslag fra brukerne på landingsplassen. Safety Manager svarer og merker behandlet, avviser, eller sender videre til Driftsadministrator med en begrunnelse. Feil går rett til Driftsadministrator.</p>${bar}</section>${table}`;
  return `${head('Driftsadministrator', 'Tilbakemeldinger', 'Feil meldt med «Meld feil eller forslag», og forslag Safety Manager har sendt videre. Listen hentes på nytt hver gang siden åpnes.', bar)}${table}`;
}
/* Gjennomgang 13.12.2026: en celle som begynner med =, +, -, @ eller tabulator, får en apostrof foran, så regnearket viser teksten og ikke regner den ut som en formel. */
const csvCell = v => { let t = String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; t = t.replace(/"/g, '""'); return /[";\n\r]/.test(t) ? `"${t}"` : t; };
function feedbackCsv() {
  const rows = [['Tid', 'Type', 'Status', 'Melding', 'Side', 'Landingsplass', 'Fra', 'Tilgang', 'Versjon', 'Via Safety Manager', 'Begrunnelse/svar']].concat((S.feedback || []).map(f => [new Date(f.at).toLocaleString('nb-NO'), f.kind, f.status || 'ny', f.text, f.page, f.airport, f.by, f.role, f.version, f.forwardedBy || '', f.forwardNote || f.answer || '']));
  return '﻿' + [...rows].map(r => r.map(csvCell).join(';')).join('\r\n');
}

/* Sikkerhetsindikatorene med grensene fra Driftsadministrator. Brukes i sammenligningen og på startsiden for ledelsen. */
function indDefs() {
  const m = (S.data.meta.smsmaster && S.data.meta.smsmaster.ind) || {};
  return [['tid', 'Saksbehandlingstid', 'lo', 30, 60], ['alv', 'Alvorlige hendelser', 'lo', 0, 1], ['tof', 'Andel tiltak over frist (%)', 'lo', 10, 20], ['kon', 'Kontroller utført i tide', 'hi', 95, 85], ['kom', 'Kompetansekrav oppfylt', 'hi', 100, 90], ['dok', 'Dokumenter lest', 'hi', 95, 80]]
    .map(([k, n, dir, g, y]) => ({ k, n, dir, g: (m[k] || {}).g ?? g, y: (m[k] || {}).y ?? y, on: (m[k] || {}).on !== false })).filter(x => x.on);
}
const indTone = (d, v) => v == null ? 'na' : d.dir === 'hi' ? (v >= d.g ? 'ok' : v >= d.y ? 'warn' : 'bad') : (v <= d.g ? 'ok' : v <= d.y ? 'warn' : 'bad');
/* Systemstatus (K9): Ikke tatt i bruk, Under oppsett eller I bruk. */
const statusChip = r => !r ? '<span class="text-sm text-muted">Henter status …</span>' : r.status === 'oppsett' ? '<span class="chip tone-warn">Under oppsett</span>' : r.status === 'ikke' || !r.inUse ? '<span class="chip tone-na">Ikke tatt i bruk</span>' : '<span class="chip tone-ok">I bruk</span>';
/* ===== Sammenligning: alle landingsplassene med nøkkeltall fra SMS, og indikatorene fra siste øyeblikksbilde. ===== */
async function loadCompare() {
  const u = S.ui.compare; if (u.loading) return; u.loading = true;
  try { u.rows = (await Api.call('compare')).filter(r => S.data.airports[r.aid]).map(r => ({ ...r, a: S.data.airports[r.aid] })); } catch (e) { u.rows = []; Toast.err(dbMsg(e)); }
  u.loading = false; u.at = Date.now(); if (S.view === 'sammenligning' || S.view === 'hub') renderMain();
};
function viewCompare() {
  const u = S.ui.compare; if (!u.at || Date.now() - u.at > 20000) setTimeout(loadCompare, 0);
  const IND = indDefs(), tone = indTone;
  const rows = u.rows || [];
  return `${head('Driftsadministrator', 'Sammenligning', 'Alle landingsplassene side om side: nøkkeltall fra sakene nå, og sikkerhetsindikatorene fra siste månedlige øyeblikksbilde i SMS.', '<button class="btn" data-act="compareReload">Oppdater</button>')}
  <section class="card min-w-0">${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Landingsplass</th><th>SMS</th><th>Rapporter 30 d</th><th>Åpne saker</th><th>Tiltak over frist</th><th>Risikovurderinger til aksept</th><th>Møter forfalt</th>${IND.map(d => `<th>${esc(d.n)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(r => `<tr><td class="font-semibold">${esc(r.a.name)}${r.a.icao ? ` <span class="font-mono text-xs">${esc(r.a.icao)}</span>` : ''}</td><td>${statusChip(r)}</td><td class="tabnum">${r.reports30}</td><td class="tabnum">${r.open}</td><td class="tabnum">${r.overdue ? `<span class="chip tone-bad">${r.overdue}</span>` : 0}</td><td class="tabnum">${r.orm}</td><td class="tabnum">${r.meetings ? `<span class="chip tone-bad">${r.meetings}</span>` : 0}</td>
      ${IND.map(d => { const v = r.ind ? r.ind[d.k] : null; return `<td>${v == null ? '<span class="text-muted">—</span>' : `<span class="chip tone-${tone(d, v)}">${v}</span>`}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div><p class="p-3 text-xs text-muted">Indikatorene er fra ${[...new Set(rows.map(r => r.indAt).filter(Boolean))].join(', ') || 'ingen øyeblikksbilder ennå'}. Grensene er standardgrensene fra Driftsadministrator; landingsplassene kan ha justert sine egne.</p>` : `<div class="empty"><p>${u.loading ? 'Henter …' : 'Ingen landingsplasser.'}</p></div>`}</section>`;
}

/* ===== Admin: Innstillinger ===== */
async function kundeDriftKjor(f, tekst) {
  const u = S.ui.settings; u.driftBusy = tekst; u.driftRes = null; renderMain();
  try { const r = await Api.call(f); u.drift = r; u.driftRes = r.resultat || []; } catch (e) { Toast.err(dbMsg(e)); } finally { u.driftBusy = null; renderMain(); }
}
/* 1.29.0: Drift av kunder. Vises bare for Driftsadministrator i testmiljøet når det finnes kunder med egen database.
   Bare driftsdata: versjon, siste kopi og feil. Ingen kundedata. */
function kundeDriftKort(u) {
  if (u.drift == null && !u.driftLoading) { u.driftLoading = true; Api.call('kundeDrift').then(r => { u.drift = r; }).catch(() => { u.drift = { aktiv: false }; }).finally(() => { u.driftLoading = false; if (S.view === 'innstillinger') renderMain(); }); }
  const d = u.drift || {}; if (!d.aktiv) return '';
  const tid = t => t ? new Date(t).toLocaleString('nb-NO', { timeZone: 'Europe/Oslo', dateStyle: 'short', timeStyle: 'short' }) : '–';
  const status = k => k.feil ? `<span class="chip tone-bad">${esc(k.feil)}</span>` : k.vedlikehold ? '<span class="chip tone-warn">Oppdateres</span>' : k.versjon < k.nyeste ? `<span class="chip tone-warn">Mangler ${k.nyeste - k.versjon} oppdateringer</span>` : '<span class="chip tone-ok">Oppdatert</span>';
  const kunder = d.kunder || [];
  return `<section class="card p-5 mb-4 flex flex-col gap-3 min-w-0" id="kundeDriftCard"><h2 class="h-display text-xl">Drift av kunder</h2>
    <p class="text-sm leading-relaxed">Hver kunde har egen database og egne filer. Her ser du versjon, siste sikkerhetskopi og feil per kunde. Kundenes saker og dokumenter vises ikke.</p>
    ${kunder.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Kunde</th><th>Adresse</th><th>Databaseversjon</th><th>Siste kopi</th><th>Status</th></tr></thead><tbody>
      ${kunder.map(k => `<tr><td class="font-mono">${esc(k.kode)}</td><td class="font-mono text-xs">${(k.verter || []).map(esc).join('<br>')}</td><td class="tabnum">${k.versjon == null ? '–' : `${k.versjon} av ${k.nyeste}`}</td><td class="text-xs">${k.kopi ? esc(tid(k.kopi.tid)) : 'Ingen'}</td><td>${status(k)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="text-sm text-muted">Ingen kunder i mappen kunder/.</p>'}
    <div class="flex flex-wrap gap-2"><button class="btn btn-primary" data-act="kundeDriftOppdater" ${u.driftBusy ? 'disabled' : ''}>Oppdater alle kunder</button><button class="btn" data-act="kundeDriftKopi" ${u.driftBusy ? 'disabled' : ''}>Ta kopi av alle kunder</button><button class="btn" data-act="kundeDriftLes" ${u.driftBusy ? 'disabled' : ''}>Les status på nytt</button></div>
    ${u.driftBusy ? `<p class="text-sm text-muted">${esc(u.driftBusy)}</p>` : ''}
    ${u.driftRes ? `<ul class="text-sm flex flex-col gap-1">${u.driftRes.map(r => `<li style="color:rgb(var(--${r.ok ? 'ok' : 'bad'}))"><b class="font-mono">${esc(r.kode)}</b>: ${(r.linjer || []).map(esc).join(' ')}</li>`).join('')}</ul>` : ''}
  </section>`;
}
function viewSettings() {
  const u = S.ui.settings;
  if (u.backups == null && !u.backupsLoading) { u.backupsLoading = true; Store.backupList().then(l => { u.backups = l; }).catch(() => { u.backups = []; }).finally(() => { u.backupsLoading = false; if (S.view === 'innstillinger') renderMain(); }); }
  const list = u.backups || [];
  if (u.testdata == null && !u.testdataLoading) { u.testdataLoading = true; Api.call('testdataStatus').then(r => { u.testdata = r; }).catch(() => { u.testdata = { open: false }; }).finally(() => { u.testdataLoading = false; if (S.view === 'innstillinger') renderMain(); }); }
  const td = u.testdata || {};
  return `${td.open && td.airports > 0 ? `<section class="card p-5 mb-4 flex flex-col gap-3" id="testdataCard" style="border-color:rgb(var(--warn))">
    <h2 class="h-display text-xl">Testdata fra testfasen</h2>
    <p class="text-sm leading-relaxed">Portalen har ${td.airports} landingsplasser fra testfasen. Før portalen tas i bruk, kan du slette landingsplassene og alt som er registrert på dem: saker, kontroller, arbeid, dokumenter og samsvar. Journalen kan ikke slettes, men vises ikke lenger. Brukerne, de sentrale innstillingene, logoen og loggen beholdes. Serveren tar sikkerhetskopi først. Dette kan gjøres én gang.</p>
    ${u.tdAsk ? `<label class="text-sm">Skriv <b>SLETT TESTDATA</b> for å bekrefte<input class="input mt-1" data-bind="ui.settings.tdTxt" value="${esc(u.tdTxt || '')}" autocomplete="off"></label>
      <div class="flex flex-wrap gap-2"><button class="btn btn-danger-solid" data-act="testdataGo">Slett testdataene nå</button><button class="btn" data-act="testdataCancel">Avbryt</button></div>`
      : `<div class="flex flex-wrap gap-2"><button class="btn btn-danger" data-act="testdataAsk">Slett testdataene …</button><button class="btn" data-act="testdataKeep">Behold dataene</button></div>`}
  </section>` : ''}${u.tdDone ? `<div class="card p-4 mb-4 text-sm" style="color:rgb(var(--ok))">${esc(u.tdDone)}</div>` : ''}
  ${kundeDriftKort(u)}
  ${head('Driftsadministrator', 'Sikkerhetskopi og lagring', 'Portalen lagrer alt i databasen på serveren. Opplastede filer ligger i en egen mappe utenfor den offentlige delen av nettstedet.', `<span class="chip-plain">${esc(VER)}</span>`)}
  <section class="card p-5 mb-4 flex flex-col gap-2 min-w-0" id="bslCard"><h2 class="h-display text-xl">Nasjonal godkjenning (BSL)</h2>
    <p class="text-sm leading-relaxed">${bslOn() ? 'Slått på. Landingsplasser kan registreres med «Nasjonal godkjenning (BSL)» i landingsplassregisteret.' : 'Slått av. Slå på for å registrere plasser med nasjonal godkjenning.'} Kravregisteret for BSL er kontrollert mot ordrett tekst og godkjent av systemeier 11.12.2026.</p>
    <p class="text-xs text-muted">Gå ikke tilbake til en eldre versjon etter at en BSL-plass er opprettet. Eldre versjoner viser plassen uten innhold. BSL kan bare slås av når ingen plass har BSL.</p>
    <div><button class="btn ${bslOn() ? '' : 'btn-primary'}" data-act="bslToggle">${bslOn() ? 'Slå av BSL' : 'Slå på BSL'}</button></div></section>
  <section class="grid gap-4 lg:grid-cols-3">
    <div class="card p-5 flex flex-col gap-3 min-w-0">
      <h2 class="h-display text-xl">Ta sikkerhetskopi</h2>
      <p class="text-sm leading-relaxed">Serveren tar en kopi hver natt og beholder de 30 siste. Her kan du ta en ekstra kopi nå. Kopien ligger på serveren, ikke i nettleseren.</p>
      <div><button class="btn btn-primary" data-act="backupNow">Ta sikkerhetskopi nå</button></div>
      ${u.backupDone ? `<div class="text-sm" style="color:rgb(var(--ok))">${esc(u.backupDone)}</div>` : ''}
      <p class="text-xs text-muted">${u.backupsLoading ? 'Henter listen …' : `${list.length} kopier på serveren.${list[0] ? ' Siste: ' + esc(list[0].replace(/^LPP-/, '').replace(/\.json$/, '')) + '.' : ''}`}</p>
    </div>
    <div class="card p-5 flex flex-col gap-3 min-w-0" id="mailLogCard">
      <h2 class="h-display text-xl">E-post og logg</h2>
      <p class="text-sm leading-relaxed">Portalen sender invitasjoner og varsler på e-post. Send en testmelding til deg selv for å se at e-posten virker. Loggen er lenket sammen, slik at endringer i ettertid kan oppdages.</p>
      <div class="flex flex-wrap gap-2"><button class="btn" data-act="mailTest">Send testmelding</button><button class="btn" data-act="logVerify">Sjekk loggen</button></div>
      ${u.mailRes ? `<div class="text-sm" style="color:rgb(var(--${u.mailRes.ok ? 'ok' : 'bad'}))">${esc(u.mailRes.txt)}</div>` : ''}
      ${u.logRes ? `<div class="text-sm" style="color:rgb(var(--${u.logRes.ok ? 'ok' : 'bad'}))">${esc(u.logRes.txt)}</div>` : ''}
    </div>
    <div class="card p-5 flex flex-col gap-3 min-w-0 lg:col-span-2" id="copyCard">
      <h2 class="h-display text-xl">Kopi utenfor webhotellet</h2>
      <p class="text-sm leading-relaxed">Én gang i døgnet sendes en kryptert kopi av hele portalen på e-post. Velg en adresse som ikke ligger hos Domeneshop, for eksempel Gmail. Kopien kan bare åpnes med kopinøkkelen, som bare du har.</p>
      ${kopiKort(u)}
    </div>
    <div class="card p-5 flex flex-col gap-3 min-w-0" id="logoCard">
      <h2 class="h-display text-xl">Logo</h2>
      <p class="text-sm leading-relaxed">Logoen står i menyen, på innloggingen, som fanikon, i veiledningene og på utskrifter og rapporter. Bruk PNG, høyst 500 kB og 2000 × 2000 piksler.</p>
      <div class="flex flex-wrap gap-3 items-center">${[['lys', 'Lys', '#fff'], ['mork', 'Mørk', '#0B1626']].map(([k, l, bg]) => `<div class="text-xs text-muted flex flex-col gap-1">${l}<img src="${k === 'lys' ? LOGO_LYS : LOGO_MORK}" alt="${l} logo" style="height:40px;max-width:160px;object-fit:contain;background:${bg};padding:4px;border:1px solid rgb(var(--line))"></div>`).join('')}</div>
      <p class="text-xs text-muted">${LOGO_EGEN.lys || LOGO_EGEN.mork ? 'Egen logo er i bruk.' : 'LuBaS-logoen er i bruk.'}</p>
      <div class="flex flex-wrap gap-2"><button class="btn" data-act="logoPick" data-v="lys">Last opp lys logo</button><button class="btn" data-act="logoPick" data-v="mork">Last opp mørk logo</button>${LOGO_EGEN.lys || LOGO_EGEN.mork ? '<button class="btn" data-act="logoReset">Gå tilbake til LuBaS-logoen</button>' : ''}</div>
    </div>
    <div class="card p-5 flex flex-col gap-3 min-w-0">
      <h2 class="h-display text-xl">Gjenopprett</h2>
      <p class="text-sm leading-relaxed">Gjenoppretting gjøres på serveren av den som drifter portalen, etter DRIFT.md. Da kan ingen tilbakestille dataene ved en feil i nettleseren.</p>
    </div>
    <div class="card p-5 flex flex-col gap-3 min-w-0" style="border-color:rgb(var(--bad) / .5)">
      <h2 class="h-display text-xl">Tøm før ny versjon</h2>
      <p class="text-sm leading-relaxed">Sletter alt som er lagt inn på landingsplassene. Brukere, landingsplasser og innstillinger beholdes. Serveren tar sikkerhetskopi først. Tømming er sperret til den som drifter portalen, slår den på.</p>
      ${u.clearUser ? `<label class="text-sm">Skriv <b>TØM BRUKERDATA</b> for å bekrefte<input class="input mt-1" data-bind="ui.settings.clearUserTxt" value="${esc(u.clearUserTxt || '')}" autocomplete="off"></label>
        <div class="flex flex-wrap gap-2"><button class="btn btn-danger-solid" data-act="clearUserGo">Tøm brukerdata nå</button><button class="btn" data-act="clearUserCancel">Avbryt</button></div>`
        : `<div><button class="btn btn-danger" data-act="clearUserAsk">Tøm brukerdata …</button></div>`}
      ${u.clearUserDone ? `<div class="text-sm" style="color:rgb(var(--ok))">${esc(u.clearUserDone)}</div>` : ''}
    </div>
  </section>
  <details class="card p-5 mt-4"><summary class="h-display text-xl" style="cursor:pointer">Avansert: eksport og versjoner</summary>
    <div class="flex flex-col gap-3 mt-3">
      <p class="text-sm leading-relaxed"><b>Eksport</b> gir én JSON-fil med landingsplasser, innstillinger, SMS og dokumentregisteret. Brukere, passord og opplastede filer er ikke med.</p>
      <div class="flex flex-wrap gap-2"><button class="btn" data-act="exportJson">Eksporter alt (JSON)</button></div>
      <p class="text-sm leading-relaxed"><b>SMS i egne tabeller.</b> Fra 1.16.0 har hver sak, risiko, kontroll og oppgave sin egen rad. Kontrollen sjekker at alle landingsplassene er flyttet, og flytter dem som mangler. Ingenting slettes.</p>
      <div class="flex flex-wrap gap-2"><button class="btn" data-act="postsRebuild">Kontroller tabellene</button></div>
      ${u.busy ? `<div class="text-sm font-semibold">${esc(u.busy)}</div>` : ''}
      <h3 class="font-semibold mt-2">${esc(VER)}</h3>
      ${changelogHtml()}
    </div>
  </details>`;
};

/* ===== Admin: Brukere og organisasjon (kun servermodus) ===== */
async function loadUsers() {
  const u = S.ui.users; u.loading = true; u.error = null;
  try { const a = await UserSvc.list(); u.list = a.users; u.authMode = a.authMode; u.minLength = a.minLength; u.audit = a.audit; u.drafts = {}; }
  catch (e) { u.error = dbMsg(e); }
  finally { u.loading = false; if (S.view === 'brukere') renderMain(); }
}
const ROLE_LABEL = { admin: 'Driftsadministrator', topadm: 'Top-administrator', sm: 'Lokal administrator (utgått)', mgmt: 'Ledelse', user: 'Bruker', reader: 'Lesetilgang' };
/* ledelsesfunksjonene kan bare gis til Landingsplassledelse (og lokal administrator, som normalt er Safety Manager). */
const FUNC_ROLES = ['mgmt'];
const ROLE_DESC = { admin: 'Driftsadministrator i EitlandGruppen: landingsplassregister, kunder, brukere, sentrale innstillinger for SMS og sikkerhetskopi. Ser ikke innholdet på landingsplassene.', topadm: 'Kundens øverste administrator: brukere, funksjonen Administrator og rollene på alle kundens landingsplasser. Ser ikke innholdet på landingsplassene.', mgmt: 'Ledelse: Safety Manager, landingsplassjef, ansvarlig leder og CMM. Settes automatisk når en ledelsesfunksjon velges.', user: 'Vanlig bruker på landingsplassen: Min oversikt, rapporter, oppgaver og kontroller. Avdelingsleder og roller settes under Avdelinger og roller.', reader: 'Kan lese, men ikke endre.' };
const AUDIT_LABEL = { login: 'Logget inn', 'login.failed': 'Mislykket innlogging', put: 'Lagret', bulk_put: 'Lagret flere', delete: 'Slettet', 'codes.reserve': 'Reserverte kravkoder', clear_all: 'Tømte databasen', 'user.update': 'Endret bruker', 'user.create': 'Opprettet bruker', 'user.delete': 'Slettet bruker', 'user.bootstrap': 'Første administrator opprettet', 'password.change': 'Byttet passord', 'password.reset': 'Nytt midlertidig passord', 'compliance.set': 'Compliance-vurdering' };
/* Funksjoner (nominerte roller) for Safety Manager og landingsplassbrukere. */
/* Avdeling og roller ligger i SMS-registeret for hver landingsplass (depts). Brukerskjemaet leser dem og skriver medlemskap og roller dit. */
/* Brukerlisten for modulene (ansvarlig-valg, avdelinger) oppdateres straks etter endringer i brukere. */
async function refreshStaff() { if (Store.b && Store.b.refresh) return Store.b.refresh(); }
const UserOrg = {
  depts: {}, roles: {}, loading: false, loaded: false,
  async load(force) {
    if (this.loading) return; if (!force && Object.keys(this.depts).length) return; this.loading = true; const out = {};
    /* Driftsadministrator leser ikke SMS-registrene. Avdeling settes av Safety Manager på landingsplassen. */
    const rl = {};
    if (!S.role.canAdmin && !isTop(ME())) for (const a of airportList()) { try { const d = await Store.modGet('sms', a.id); out[a.id] = d && Array.isArray(d.depts) ? d.depts : null; rl[a.id] = d && Array.isArray(d.roles) ? d.roles : []; } catch { out[a.id] = null; } }
    this.depts = out; this.roles = rl; this.loaded = true; this.loading = false; if (S.view === 'brukere') renderMain();
  },
  of(uid, aid) { const L = this.depts[aid]; if (!L) return null; const d = L.find(x => (x.members || []).includes(uid) || x.leader === uid || x.deputy === uid); if (!d) return null;
    const roles = [...(d.leader === uid ? ['Leder'] : []), ...(d.deputy === uid ? ['Stedfortreder'] : []), ...(d.duties || []).filter(u => (u.holders || []).includes(uid)).map(u => u.title)]; return { name: d.name, roles }; },
  summary(x) { if (!['mgmt', 'user'].includes(x.role)) return ''; const parts = (x.airportIds || []).map(a => { const o = this.of(x.id, a); return o ? `${esc(o.name)}${o.roles.length ? ' · ' + esc(o.roles.join(', ')) : ''}` : ''; }).filter(Boolean);
    return parts.length ? `<div class="text-xs text-muted mt-1">Avdeling: ${parts.join(' | ')}</div>` : ''; },
  /* Avdeling på brukerraden: lokal administrator velger avdeling per landingsplass; medlemskap i andre avdelinger fjernes. Leder/stedfortreder/roller settes under Avdelinger og roller. */
  picker(x, can) {
    if (!['mgmt', 'user'].includes(x.role) || !can) return '';
    if (x.role === 'mgmt') return ''; /* ledelsen: avdelingen vises allerede i sammendraget over */
    return (x.airportIds || []).map(aid => { const L = this.depts[aid]; if (!L) return ''; const a = S.data.airports[aid] || {}; const cur = L.find(d => (d.members || []).includes(x.id)) || null;
      return `<label class="flex items-center gap-2 text-xs mt-1"><span class="text-muted">${(x.airportIds || []).length > 1 ? esc(a.name || aid) + ': ' : 'Avdeling: '}</span><select class="select !w-auto text-xs" data-change="userDept" data-id="${esc(x.id)}" data-a="${esc(aid)}" aria-label="Avdeling for ${esc(x.name || x.username)}"><option value="">Ingen avdeling</option>${L.filter(d => !d.mgmt).map(d => `<option value="${esc(d.id)}" ${cur && cur.id === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select><button type="button" class="btn btn-sm btn-ghost text-xs" data-act="usersTab" data-v="avd" title="Leder, stedfortreder og roller settes under Avdelinger og roller">Leder og roller: endre under Avdelinger og roller ›</button></label>`; }).join('');
  },
  async move(uid, aid, deptId) {
    const d0 = await Store.modGet('sms', aid); if (!d0 || !Array.isArray(d0.depts)) throw { message: 'SMS er ikke tatt i bruk på landingsplassen.' };
    const up = [];
    d0.depts.forEach(d => { if (d.mgmt) return; const has = (d.members || []).includes(uid); if (d.id === deptId && !has) { d.members = [...(d.members || []), uid]; up.push(d); } else if (d.id !== deptId && has) { d.members = d.members.filter(m => m !== uid); up.push(d); } });
    if (up.length) await Store.modPatch('sms', aid, { v: 1, keys: { depts: { t: 'arr', id: 'id', up, rm: [], nw: [], order: d0.depts.map(x => x.id) } } });
    await this.load(true);
  },
  formBlock(f) {
    if (!f.airportIds.length) return '';
    if (S.role.canAdmin) return '<p class="text-sm text-muted">Avdeling og roller settes av Safety Manager på landingsplassen.</p>';
    if (!this.loaded) { if (!this.loading) setTimeout(() => this.load(), 0); return '<p class="text-sm text-muted">Henter avdelinger …</p>'; }
    f.org = f.org || {};
    return `<fieldset class="flex flex-col gap-3"><legend class="label">Avdeling og roller</legend>${f.airportIds.map(aid => { const a = S.data.airports[aid] || {}, L = this.depts[aid], o = f.org[aid] || {};
      if (!L) return `<p class="text-sm text-muted">${esc(a.name || aid)}: SMS er ikke tatt i bruk ennå. Avdelingen settes på Avdelinger-siden i SMS når SMS er startet.</p>`;
      const d = L.find(x => x.id === o.dept);
      return `<div class="card p-3 flex flex-col gap-2"><b class="text-sm">${esc(a.name || aid)}</b>
        <select class="select" data-change="userNewDept" data-a="${esc(aid)}" aria-label="Avdeling på ${esc(a.name || aid)}"><option value="">Velg avdeling …</option>${L.map(x => `<option value="${esc(x.id)}" ${o.dept === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        ${d ? `<div class="flex flex-wrap gap-1">${(d.duties || []).map(u => [u.id, u.title]).map(([k, l]) => `<button type="button" class="ctog" aria-pressed="${(o.roles || []).includes(k)}" data-act="userNewOrgRole" data-a="${esc(aid)}" data-r="${esc(k)}">${esc(l)}</button>`).join('')}</div>
          ${this.compBlock(aid, o)}
          <p class="text-xs text-muted">${d.mgmt ? 'Landingsplassjef er alltid leder for denne avdelingen (settes med funksjonen over). ' : ''}Roller i avdelingen. Kompetansekrav, møter og kontroller følger rollene. Leder og stedfortreder settes under Avdelinger og roller.</p>` : ''}</div>`; }).join('')}</fieldset>`;
  },
  /* 1.102.0: kompetansekravene personen får i avdelingen og rollene som er valgt (som userRoles i SMS): rollene personen har, alt personell (EASA),
     ferdsel på flyoperative flater i avdelinger merket airside, og krav til alle i avdelingen. */
  reqsFrom(depts, roles, o) {
    const d = (depts || []).find(x => x.id === (o || {}).dept); if (!d) return [];
    const sel = o.roles || [], out = new Map(), add = (q, t) => { if (q && q.id && !out.has(q.id)) out.set(q.id, { q, t }); };
    (roles || []).forEach(r => { if (r.id === 'c-e-alle' || (r.id === 'c-airside' && d.airside) || sel.includes(r.id)) (r.reqs || []).forEach(q => add(q, r.title)); });
    (d.reqs || []).forEach(q => add(q, 'Alle i ' + d.name));
    return [...out.values()];
  },
  /* Kompetanse som allerede er tatt, registreres når brukeren opprettes, med grunnlag. Krav uten dato får oppfølging (gult), ikke «Mangler» (rødt). */
  compBlock(aid, o) {
    const L = this.reqsFrom(this.depts[aid], this.roles[aid], o); if (!L.length) return '<p class="text-xs text-muted">Avdelingen og rollene som er valgt, har ingen kompetansekrav.</p>';
    const c = o.comp || {}, t = lppDay(), ar = `data-a="${esc(aid)}"`, lvl = [['', 'Velg nivå'], ['3', 'Under operativt nivå (1–3)'], ['4', 'Operativt nivå (4)'], ['5', 'Utvidet nivå (5)'], ['6', 'Ekspertnivå (6)']];
    const isLang = q => q.lang === true || q.id === 'kp-lang';
    return `<fieldset class="flex flex-col gap-2"><legend class="label">Kompetanse personen allerede har</legend>
      <p class="text-xs text-muted">Fyll inn dato tatt for det personen har fra før. Utløpet regnes fra gyldigheten når feltet står tomt. Krav uten dato får oppfølging. Står oppfølging tom, settes den til 30 dager fra i dag. Det vises gult til da, ikke som avvik.</p>
      ${L.map(({ q, t: rt }) => { const e = c[q.id] || {}, qa = `${ar} data-q="${esc(q.id)}"`, nm = esc(q.name || q.id);
        return `<div class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_140px_140px_140px] items-end" style="border-top:1px dashed rgb(var(--line));padding-top:6px">
          <div class="text-sm min-w-0"><div>${nm}${q.required === false ? ' <span class="text-xs text-muted">(anbefalt)</span>' : ''}</div><div class="text-xs text-muted">${esc(rt)}${q.ref ? ' · ' + esc(q.ref) : ''}${q.validMonths ? ` · gyldig ${esc(String(q.validMonths))} mnd` : ' · ingen utløp'}</div></div>
          <label class="text-xs">Dato tatt<input class="input" type="date" max="${t}" data-change="userNewComp" data-f="date" ${qa} value="${esc(e.date || '')}" aria-label="Dato tatt: ${nm}"></label>
          ${q.validMonths || isLang(q) ? `<label class="text-xs">Utløper<input class="input" type="date" data-change="userNewComp" data-f="exp" ${qa} value="${esc(e.exp || '')}" aria-label="Utløper: ${nm}"></label>` : '<span></span>'}
          ${q.required === false ? '<span></span>' : `<label class="text-xs">Ellers oppfølging innen<input class="input" type="date" min="${t}" data-change="userNewComp" data-f="due" ${qa} value="${esc(e.due || '')}" aria-label="Oppfølging innen: ${nm}"></label>`}
          ${isLang(q) ? `<div class="grid gap-2 sm:grid-cols-3 sm:col-span-4"><label class="text-xs">Nivå på sertifikatet<select class="select" data-change="userNewComp" data-f="level" ${qa} aria-label="Nivå: ${nm}">${lvl.map(([k, l]) => `<option value="${k}" ${String(e.level || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="text-xs">Språk<input class="input" data-change="userNewComp" data-f="lang" ${qa} value="${esc(e.lang || 'Engelsk')}" maxlength="120" aria-label="Språk: ${nm}"></label><label class="text-xs">Vurdert av<input class="input" data-change="userNewComp" data-f="issuer" ${qa} value="${esc(e.issuer || '')}" maxlength="160" aria-label="Vurdert av: ${nm}"></label></div>` : ''}</div>`; }).join('')}
      <label class="text-sm">Grunnlag for datoene<input class="input" data-change="userNewCompBasis" ${ar} value="${esc(o.basis || '')}" maxlength="500" placeholder="F.eks. kursbevis sett 14.12.2026, kopi i personalmappen"></label>
      <p class="text-xs text-muted">Grunnlaget kreves når en dato er fylt inn. Det lagres med registreringen og føres i journalen.</p></fieldset>`;
  },
  /* Feil i kompetansen i skjemaet. Sjekkes før brukeren opprettes, så ingenting blir halvveis. */
  compProblems(org) {
    const t = lppDay();
    for (const [aid, o] of Object.entries(org || {})) {
      const a = (S.data.airports[aid] || {}).name || aid, L = this.reqsFrom(this.depts[aid], this.roles[aid], o), c = o.comp || {}; let dato = false;
      for (const { q } of L) { const e = c[q.id] || {}, n = q.name || q.id;
        if (e.date && e.date > t) return `${a}: dato tatt for «${n}» kan ikke være frem i tid.`;
        if (e.date && e.exp && e.exp < e.date) return `${a}: utløpet for «${n}» kan ikke være før dato tatt.`;
        if (e.date && (q.lang === true || q.id === 'kp-lang') && !e.level) return `${a}: velg nivået på sertifikatet for «${n}».`;
        if (!e.date && e.due && e.due < t) return `${a}: oppfølgingen for «${n}» kan ikke være tilbake i tid.`;
        if (e.date) dato = true; }
      if (dato && String(o.basis || '').trim().length < 3) return `${a}: skriv grunnlaget for kompetansen som er registrert, for eksempel «Kursbevis sett».`;
    }
    return '';
  },
  async apply(uid, org) {
    for (const [aid, o] of Object.entries(org || {})) {
      if (!o.dept) continue;
      const d0 = await Store.modGet('sms', aid); if (!d0 || !Array.isArray(d0.depts)) continue;
      const dept = d0.depts.find(x => x.id === o.dept); if (!dept) continue;
      const roles = o.roles || [];
      dept.members = [...new Set([...(dept.members || []), uid])];
      if (roles.includes('__lead') && !dept.mgmt) dept.leader = uid;
      if (roles.includes('__dep') && !dept.mgmt) dept.deputy = uid;
      (dept.duties || []).forEach(u => { if (roles.includes(u.id)) u.holders = [...new Set([...(u.holders || []), uid])]; });
      const keys = { depts: { t: 'arr', id: 'id', up: [dept], rm: [], nw: [], order: d0.depts.map(x => x.id) } };
      /* 1.102.0: kompetansen registreres når brukeren opprettes. Med dato: grunnlaget følger med, og serveren stempler og fører journal.
         Uten dato: oppfølging innen datoen som er valgt, ellers 30 dager. Det gamle feltet for flyoperative flater skrev til et krav som ikke finnes, og er tatt bort. */
      const me = ME() || {}, who = me.name || me.username || '', recs = [], basis = String(o.basis || '').trim(), c = o.comp || {};
      for (const { q } of this.reqsFrom(d0.depts, d0.roles, o)) { const e = c[q.id] || {}, id = uid + ':' + q.id, lang = q.lang === true || q.id === 'kp-lang';
        if (e.date) recs.push({ id, user: uid, req: q.id, date: e.date, exp: lang && ['3', '6'].includes(String(e.level)) ? '' : (e.exp || ''), due: '', by: who, via: 'opprettelse', at: lppDay(), prior: { basis },
          ...(lang ? { level: +e.level, lang: String(e.lang || 'Engelsk').trim().slice(0, 120), issuer: String(e.issuer || '').trim().slice(0, 160) } : {}) });
        else if (q.required !== false) recs.push({ id, user: uid, req: q.id, date: '', exp: '', due: e.due || lppDay(30), by: who, via: 'opprettelse', at: lppDay() }); }
      if (recs.length) { const ids = new Set(recs.map(r => r.id)); keys.comps = { t: 'arr', id: 'id', up: recs, rm: [], nw: recs.map(r => r.id).filter(i => !(d0.comps || []).some(x => x.id === i)), order: [...(d0.comps || []).map(x => x.id).filter(i => !ids.has(i)), ...ids] };
        const p = (S.staff[aid] || []).find(x => x.id === uid) || {}, n = recs.filter(r => r.date).length, m = recs.length - n;
        keys.log = { t: 'log', add: [{ ts: new Date().toISOString().slice(0, 19), user: who, msg: `${p.name || uid} opprettet: ${n} kompetanse${n === 1 ? '' : 'r'} registrert, ${m} med oppfølging`, ref: p.name || '' }] }; }
      await Store.modPatch('sms', aid, { v: 1, keys });
    }
    await this.load(true);
  }
};
function funcToggles(role, selected, act, extra, aid) {
  if (!FUNC_ROLES.includes(role)) return '';
  return `<div class="mt-2"><div class="text-xs text-muted mb-1">Funksjoner</div><div class="flex flex-wrap gap-1">${(aid ? funcEntriesAt(selected, aid) : funcEntries(selected)).map(([k, l]) => `<button type="button" class="ctog" aria-pressed="${(selected || []).includes(k)}" data-act="${act}" ${extra} data-f="${k}">${esc(l)}</button>`).join('')}</div></div>`;
}
function airportToggles(selected, act, extra) {
  const as = airportList();
  return as.length ? `<div class="flex flex-wrap gap-1">${as.map(a => `<button type="button" class="ctog" aria-pressed="${selected.includes(a.id)}" data-act="${act}" ${extra} data-a="${esc(a.id)}" title="${esc(a.name)}">${esc(a.name)}</button>`).join('')}</div>` : '<span class="text-sm text-muted">Ingen landingsplasser registrert</span>';
}
/* Roller per landingsplass (K2): ett sett funksjoner for hver plass brukeren har tilgang til. */
const funcsAtOf = x => Object.fromEntries((x.airportIds || []).map(a => [a, [...funcsOn(x, a)]]));
const userDraft = x => ({ role: x.role, airportIds: [...x.airportIds], funcsAt: funcsAtOf(x), henvisning: '', kunde: x.kunde || '' });
const anyFuncs = fa => Object.values(fa || {}).some(f => (f || []).length);
function funcsPerAirport(d, act, extra, canA) {
  const aids = (d.airportIds || []).filter(a => !canA || canA(a));
  if (!aids.length) return '';
  return aids.map(a => `<div class="mt-2"><div class="text-xs font-semibold">${esc((S.data.airports[a] || {}).name || a)}</div>${funcToggles('mgmt', (d.funcsAt || {})[a] || [], act, `${extra} data-a="${esc(a)}"`, a)}</div>`).join('');
}
function funcsText(x) { return (x.airportIds || []).map(a => { const f = funcsOn(x, a); return f.length ? `${(S.data.airports[a] || {}).name || a}: ${f.map(k => FUNC_LABEL[k]).join(', ')}` : ''; }).filter(Boolean).join(' · '); }
/* K10: en ny rolle registreres med henvisning til dokumentet der personen er utpekt. Feltet vises når en rolle legges til. */
function henvField(d, id, orig) {
  const ny = Object.entries(d.funcsAt || {}).some(([a, f]) => (f || []).some(k => !funcsOn(orig || {}, a).includes(k)));
  if (!ny) return '';
  return henvInput(d, id);
}
function henvInput(d, id) {
  return `<label class="label mt-2" for="henv-${esc(id)}">Henvisning til dokumentet rollen er utpekt i</label><input id="henv-${esc(id)}" class="input" data-change="userHenv" data-id="${esc(id)}" value="${esc(d.henvisning || '')}" placeholder="f.eks. Flyplassmanual kap. 1.3">`;
}
/* Loggen: hvem som gjorde hva. Driftsadministrator ser alt under Generelt → Logg; lokal administrator ser loggen for sine brukere under Brukere og organisasjon. */
function auditSection(u) {
  /* forklaring og filter på bruker og type hendelse. */
  const f = S.ui.audit || (S.ui.audit = { user: '', action: '' }), all = u.audit || [];
  const users = [...new Set(all.map(a => a.userEmail || (a.detail && a.detail.username) || ''))].filter(Boolean).sort(), actions = [...new Set(all.map(a => a.action))].sort((x, y) => String(AUDIT_LABEL[x] || x).localeCompare(String(AUDIT_LABEL[y] || y), 'nb'));
  const rows = all.filter(a => (!f.user || (a.userEmail || (a.detail && a.detail.username) || '') === f.user) && (!f.action || a.action === f.action));
  return `<section class="card min-w-0"><div class="p-4 flex flex-wrap items-center justify-between gap-3"><div><h2 class="h-display text-xl">Endringslogg</h2><p class="text-sm text-muted max-w-[70ch]">Loggen viser hvem som gjorde hva i portalen, og når: innlogginger, brukere som er opprettet eller endret, innstillinger og endringer i modulene. Den brukes ved feilsøking og tilsyn, og kan ikke endres.</p></div>
    <span class="flex flex-wrap items-center gap-2"><select class="select !w-auto text-sm" data-change="auditFilter" data-k="user" aria-label="Filtrer på bruker"><option value="">Alle brukere</option>${users.map(x => `<option value="${esc(x)}" ${f.user === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select><select class="select !w-auto text-sm" data-change="auditFilter" data-k="action" aria-label="Filtrer på hendelse"><option value="">Alle hendelser</option>${actions.map(x => `<option value="${esc(x)}" ${f.action === x ? 'selected' : ''}>${esc(AUDIT_LABEL[x] || x)}</option>`).join('')}</select><span class="text-xs text-muted">${rows.length} av ${all.length} (siste 100)</span></span></div>
    ${rows.length ? `<div class="tbl-wrap divider"><table class="tbl"><thead><tr><th>Tid</th><th>Bruker</th><th>Hendelse</th><th>Objekt</th></tr></thead><tbody>${rows.map(a => `<tr><td class="whitespace-nowrap tabnum text-sm">${esc(new Date(a.at).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }))}</td><td class="text-sm">${esc(a.userEmail || (a.detail && a.detail.username) || '–')}</td><td class="text-sm">${esc(AUDIT_LABEL[a.action] || a.action)}</td><td class="text-xs text-muted">${esc([a.coll, a.detail && (a.detail.username || (a.detail.codes || []).slice(0, 3).join(', '))].filter(Boolean).join(' · '))}</td></tr>`).join('')}</tbody></table></div>` : u.loading ? '<div class="empty divider"><p>Henter loggen …</p></div>' : '<div class="empty divider"><p>Ingen hendelser ennå.</p></div>'}
  </section>`;
}
function viewLogg() {
  const u = S.ui.users;
  if (!u.list && !u.loading && !u.error) setTimeout(loadUsers, 0);
  return `${head('Driftsadministrator', 'Logg', 'Hvem som gjorde hva i portalen: innlogginger, brukere, landingsplasser, innstillinger og endringer i modulene.', '<button class="btn" data-act="usersReload">Oppdater</button>')}${auditSection(u)}`;
}
/* Brukere og organisasjon: fire faner. Brukere (opprette én eller flere, tilgang, funksjoner, deaktivere og slette flere), Avdelinger og roller (SMS-registeret
   for landingsplassen, vises i SMS-rammen), Innstillinger for landingsplassen (indikatorgrenser og egne indikatorer) og Logg. */
const USERS_TABS = [['brukere', 'Brukere'], ['avd', 'Avdelinger og roller'], ['innst', 'Innstillinger'], ['forslag', 'Forslag']];
const usersTab = () => { if (isTop(ME())) return 'brukere'; const t = S.ui.users.tab || (canUsersFull() ? 'brukere' : 'avd'); return canUsersFull() || t === 'avd' ? t : 'avd'; };
/* Landingsplassen fanene Avdelinger og Innstillinger gjelder: lokal administrator har normalt én. */
function orgAirport() { const u = S.ui.users, as = airportList(); if (u.orgAid && as.some(a => a.id === u.orgAid)) return as.find(a => a.id === u.orgAid); return as[0] || null; }
function usersHead() {
  const isAdm = S.role.canAdmin, u = S.ui.users, f = u.form, local = true, tab = usersTab(), as = airportList(), ap = orgAirport();
  const top = isTop(ME());
  const lede = isAdm ? 'Brukere, tilgang og ledelsesfunksjoner for alle landingsplasser. Avdelinger, roller og innstillinger settes per landingsplass.'
    : top ? 'Brukere, tilgang og roller på alle kundens landingsplasser. Avdelinger og innstillingene for SMS settes av Administrator på hver plass.'
    : canUsersFull() ? 'Her setter Administrator opp organisasjonen: brukere med tilgang og roller, avdelinger med ledere, stedfortredere og fagområder, og innstillingene for landingsplassen.' : 'Her oppretter du brukere i din avdeling, setter stedfortreder og gir rollene i avdelingen. Resten gjøres av Safety Manager.';
  const right = tab === 'brukere' ? `${local && !f && !u.rows ? '<button class="btn btn-primary" data-act="userNew">Ny bruker</button><button class="btn" data-act="userRowsStart">Flere brukere</button>' : ''}<button class="btn" data-act="usersReload">Oppdater</button>`
    : (tab === 'avd' || tab === 'innst') && as.length > 1 ? `<label class="sr-only" for="orgAidSel">Landingsplass</label><select id="orgAidSel" class="select !w-auto font-semibold" data-change="orgAid">${as.map(a => `<option value="${esc(a.id)}" ${ap && a.id === ap.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>` : '';
  return `${head(isAdm ? 'Driftsadministrator' : top ? 'Top-administrator' : canUsersFull() ? 'Administrator' : 'Avdelingsleder', 'Brukere og organisasjon', lede, right)}
  ${(() => { const ap0 = orgAirport(); return ap0 && canUsersFull() && !top ? setupSection(ap0, ModCache.get(ap0)) : ''; })()}
  ${top ? '' : `<div class="seg seg-plain" role="tablist" aria-label="Brukere og organisasjon">${USERS_TABS.filter(([k]) => canUsersFull() || k === 'avd').map(([k, l]) => `<button type="button" role="tab" aria-pressed="${tab === k}" aria-selected="${tab === k}" data-act="usersTab" data-v="${k}">${l}${k === 'forslag' && fbWaiting() ? ` <span class="nav-count tabnum">${fbWaiting()}</span>` : ''}</button>`).join('')}</div>`}`;
}
/* Nettversjonen: brukeren logger inn med e-post. */
const UNL = () => 'E-post';
const USERNAME_RX = { test: s => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(String(s)) && String(s).length <= 190 };
/* «Full SMS-meny» på brukerraden: fases ut (rollemodellen steg 2). Før satt av Safety Manager, med valgfri fra–til. Gjelder landingsplassbrukere og ledelsen, ikke Driftsadministrator eller lesetilgang. */
function fullLine(x) {
  if (!['user', 'mgmt'].includes(x.role)) return '';
  const me = ME() || {}, can = canUsersFull() && x.id !== me.id, f = x.full || {}, on = hasFull(x);
  if (!can) return on ? `<div class="text-xs mt-1"><span class="chip tone-info">Full SMS-meny</span>${f.to ? ` <span class="text-muted">til ${esc(fmtDate(f.to))}</span>` : ''}</div>` : '';
  /* Rollemodellen steg 2 (Liam 14.12.2026): Full SMS-meny fases ut. Den gis ikke på nytt og kan ikke forlenges. Administrator velger en rolle og tar den bort. */
  if (!f.on) return '';
  return `<div class="flex flex-wrap items-center gap-2 text-xs mt-1"><span class="chip tone-warn">Full SMS-meny fases ut</span>${f.to ? `<span class="text-muted">til ${esc(fmtDate(f.to))}</span>` : ''}${on ? '' : '<span class="chip tone-na">ikke aktiv nå</span>'}<button type="button" class="btn btn-sm" data-act="userFullOff" data-id="${esc(x.id)}">Fjern Full SMS-meny</button></div>`;
}
/* 1.115.0: kunden en Top-administrator hører til. Bare Driftsadministrator velger den. */
function kundeSelect(val, act, extra) {
  const l = (S.ui.kunder || {}).list || [];
  return `<select class="select" data-change="${act}" ${extra} aria-label="Kunde"><option value="">Velg kunde</option>${l.map(k => `<option value="${esc(k.id)}" ${k.id === val ? 'selected' : ''}>${esc(k.navn)}</option>`).join('')}</select>`;
}
function viewUsers() {
  const u = S.ui.users, local = u.authMode === 'local', tab = usersTab();
  if (!u.list && !u.loading && !u.error) setTimeout(loadUsers, 0);
  const topV = isTop(ME());
  if (!topV && !S.ui.feedback.at && !S.ui.feedback.loading && Store.b && Store.b.feedbackList) setTimeout(loadFeedback, 0);
  if (!topV && !UserOrg.loaded && !UserOrg.loading) setTimeout(() => UserOrg.load(), 0);
  if ((S.role.canAdmin || topV) && (!S.ui.kunder || (!S.ui.kunder.list && !S.ui.kunder.loading))) setTimeout(loadKunder, 0);
  /* avdelingsleder: listen hentes på nytt når organisasjonen er lastet, så egen avdeling vises. */
  if (UserOrg.loaded && u.list && u.list.length <= 1 && !u.reloaded && !S.role.canAdmin && isLeader(ME())) { u.reloaded = true; setTimeout(loadUsers, 0); }
  const auditTable = () => auditSection(u);
  if (tab === 'forslag') return usersHead() + viewFeedback(true);
  const f = u.form, sc = u.secret, isAdm = S.role.canAdmin, roles = UserScope.roles(ME()), me = ME() || {};
  /* to nivåer (rollemodellen 1.111.0). Administrator (smFull): alt. Avdelingsleder: egen avdeling, under Avdelinger og roller. */
  const smFull = canUsersFull(), orgWide = smFull && !topV, ap0u = !isAdm && !topV && orgAirport(), myDepts = !orgWide && ap0u ? ledDeptsOf(me, ap0u.id) : null;
  const status = x => x.disabled ? '<span class="chip tone-na">Deaktivert</span>' : x.lockedUntil > Date.now() ? '<span class="chip tone-bad">Låst etter feil passord</span>' : x.mustChange ? '<span class="chip tone-warn">Må bytte passord</span>' : '<span class="chip tone-ok">Aktiv</span>';
  u.picked = u.picked || [];
  /* brukerne grupperes etter avdeling med ledelsen øverst, og kan søkes i. Driftsadministrator (alle landingsplasser) ser den flate listen. */
  const q = (u.q || '').trim().toLowerCase(), ap0 = !isAdm && !topV && orgAirport(), grpOf = x => { if (!ap0) return ''; if (x.role === 'admin') return 'Driftsadministrator'; if (x.role === 'mgmt' || x.role === 'sm' || funcsOn(x, ap0.id).length) return 'Landingsplassledelse'; const o = UserOrg.of(x.id, ap0.id); return o ? o.name : 'Uten avdeling'; };
  const inMine = x => !myDepts || x.id === me.id || myDepts.some(d => (d.members || []).includes(x.id) || d.leader === x.id || d.deputy === x.id || (d.duties || []).some(dd => (dd.holders || []).includes(x.id)));
  const listed = (u.list || []).filter(x => inMine(x) && (!q || [x.name, x.username, x.email, ROLE_LABEL[x.role], grpOf(x)].some(v => String(v || '').toLowerCase().includes(q))));
  const order = g => g === 'Landingsplassledelse' ? '0' : g === 'Uten avdeling' ? '2' : g === 'Driftsadministrator' ? '3' : '1' + g;
  const sorted = ap0 ? [...listed].sort((a, b) => order(grpOf(a)).localeCompare(order(grpOf(b)), 'nb') || String(a.name || a.username).localeCompare(String(b.name || b.username), 'nb')) : listed;
  let lastG = null;
  const rows = sorted.map(x => {
    const g = grpOf(x), gh = ap0 && g !== lastG ? `<tr class="is-group"><td colspan="5" class="text-xs font-semibold text-muted" style="letter-spacing:.06em;text-transform:uppercase;background:rgb(var(--surface2))">${esc(g)}</td></tr>` : ''; lastG = g;
    const d = u.drafts[x.id] || userDraft(x); const dirty = !!u.drafts[x.id], isMe = x.id === me.id, locked = (isMe && !isAdm) || !smFull;
    return `${gh}<tr class="${x.disabled ? 'is-muted' : ''}"><td class="w-4">${isMe || !smFull ? '' : `<input type="checkbox" data-change="userPick" data-id="${esc(x.id)}" ${u.picked.includes(x.id) ? 'checked' : ''} aria-label="Velg ${esc(x.name || x.username)}">`}</td><td class="min-w-[14rem]"><div class="font-semibold">${esc(x.name || x.username || x.email)}</div><div class="text-xs text-muted">${x.username ? UNL() + ': <b class="font-mono">' + esc(x.username) + '</b>' : esc(x.email || '')}${isMe ? ' · deg' : ''}</div><div class="mt-1">${status(x)}</div>${UserOrg.summary(x)}${UserOrg.picker(x, orgWide && local && !(isMe && !isAdm))}${fullLine(x)}<div class="text-xs text-muted mt-1">${x.lastLogin ? 'Sist innlogget ' + fmtDate(x.lastLogin) : 'Har ikke logget inn ennå'}</div></td>
      <td style="min-width:10rem">${locked ? `<span class="text-sm">${esc(ROLE_LABEL[x.role] || x.role)}</span>` : `<select class="select" data-change="userRole" data-id="${esc(x.id)}" aria-label="Tilgang for ${esc(x.username || x.email || x.name)}">${roles.filter(k => k !== 'mgmt' || d.role === 'mgmt' || anyFuncs(d.funcsAt)).map(k => `<option value="${k}" ${d.role === k ? 'selected' : ''}>${ROLE_LABEL[k]}</option>`).join('')}</select>`}</td>
      <td class="min-w-[16rem]">${d.role === 'admin' ? '<span class="text-sm text-muted">Har tilgang til alle landingsplasser</span>' : d.role === 'topadm' ? (isAdm && !locked ? kundeSelect(d.kunde, 'userKunde', `data-id="${esc(x.id)}"`) : `<span class="text-sm">Kunde: ${esc(kundeNavn(x.kunde))}. Brukere og roller på alle kundens landingsplasser.</span>`) + (isAdm && !locked && d.role !== x.role ? henvInput(d, x.id) : '') : locked ? `<span class="text-sm">${esc(x.airportIds.map(a => (S.data.airports[a] || {}).name || a).join(', ') || '–')}${funcsText(x) ? ' · ' + esc(funcsText(x)) : ''}</span>${isMe && isSmUser(me) && d.role === 'mgmt' ? funcsPerAirport(d, 'userFunc', `data-id="${esc(x.id)}"`, a => isSmUser(me, a)) + henvField(d, x.id, x) + '<p class="text-xs text-muted mt-1">Tilgang og landingsplasser endres av Driftsadministrator.</p>' : ''}` : airportToggles(d.airportIds, 'userAirport', `data-id="${esc(x.id)}"`) + (['user', 'mgmt'].includes(d.role) ? funcsPerAirport(d, 'userFunc', `data-id="${esc(x.id)}"`, isAdm ? null : a => isUserAdm(me, a)) + henvField(d, x.id, x) : '')}</td>
      <td class="min-w-[11rem]">${dirty ? `<div class="flex gap-1.5"><button class="btn btn-sm btn-primary" data-act="userSave" data-id="${esc(x.id)}">Lagre</button><button class="btn btn-sm" data-act="userReset" data-id="${esc(x.id)}">Angre</button></div>`
        : u.confirmAnon === x.id ? `<div class="flex flex-col gap-1.5"><span class="text-sm">Anonymisere ${esc(x.name || x.username)}? Navnet og e-posten byttes ut med «Tidligere ansatt» i saker, tiltak, dokumenter og samsvar på alle landingsplasser. Sakene blir liggende. Det tas en sikkerhetskopi først. Dette kan ikke angres i portalen.</span><span class="text-xs text-muted">Opplæring, kompetanse og kjøretillatelser skal kunne knyttes til personen i minst fire år etter at arbeidsforholdet sluttet (EASA: ADR.OR.D.035(d)(5) og (7)). Vent med å anonymisere til tiden er ute, eller til området er revidert av myndigheten.</span><label class="text-xs" for="anon-${esc(x.id)}">Skriv ANONYMISER for å bekrefte</label><input id="anon-${esc(x.id)}" class="input font-mono" autocomplete="off" autocapitalize="characters" spellcheck="false"><div class="flex gap-1.5"><button class="btn btn-sm btn-danger-solid" data-act="userAnon" data-id="${esc(x.id)}">Anonymiser brukeren</button><button class="btn btn-sm" data-act="userAnonCancel">Avbryt</button></div></div>`
        : u.confirmDel === x.id ? `<div class="flex flex-col gap-1.5"><span class="text-sm">Slette ${esc(x.username || x.name)} for godt? Loggen beholdes, men brukeren forsvinner fra avdelinger og roller. Navnet blir stående i sakene. Anonymiser i stedet når en person har sluttet.</span><div class="flex gap-1.5"><button class="btn btn-sm btn-danger-solid" data-act="userDelete" data-id="${esc(x.id)}">Ja, slett</button><button class="btn btn-sm" data-act="userCancelDel">Avbryt</button></div></div>`
        : `<div class="flex flex-wrap gap-1.5">${SERVER && smFull && (!isMe || isAdm) ? `<button class="btn btn-sm" data-act="identityOpen" data-id="${esc(x.id)}">Endre navn og e-post</button>` : ''}${x.local && !isMe && smFull ? `<button class="btn btn-sm" data-act="userResetPw" data-id="${esc(x.id)}">Lag nytt passord</button>` : ''}${x.totp && !isMe && smFull ? `<button class="btn btn-sm" data-act="userResetTotp" data-id="${esc(x.id)}">Nullstill tofaktor</button>` : ''}${SERVER && smFull && !isMe ? `<button class="btn btn-sm" data-act="personData" data-id="${esc(x.id)}">Hent personopplysninger</button>` : ''}${SERVER && smFull && !isMe && x.disabled && !x.owner && x.name !== 'Tidligere ansatt' ? `<button class="btn btn-sm" data-act="userAnonAsk" data-id="${esc(x.id)}">Anonymiser</button>` : ''}${isMe || !smFull ? '' : `<button class="btn btn-sm" data-act="userToggle" data-id="${esc(x.id)}">${x.disabled ? 'Aktiver' : 'Deaktiver'}</button>`}</div>`}</td></tr>`;
  }).join('');
  const own = isAdm ? airportList() : airportList().filter(a => myAids(me).includes(a.id));
  const form = f ? `<section class="card p-5 flex flex-col gap-3 min-w-0">
    <h2 class="h-display text-xl">Ny bruker</h2>
    <div class="grid gap-3 sm:grid-cols-2">
      <div><label class="label" for="nuUser">${UNL()}</label><input id="nuUser" class="input font-mono" data-bind="ui.users.form.username" value="${esc(f.username)}" placeholder="f.eks. ola.nordmann@eksempel.no" autocomplete="off" autocapitalize="none" spellcheck="false"></div>
      <div><label class="label" for="nuName">Navn</label><input id="nuName" class="input" data-bind="ui.users.form.name" value="${esc(f.name)}" placeholder="Ola Nordmann"></div>
    </div>
    <fieldset><legend class="label">Tilgang</legend><div class="grid gap-2 sm:grid-cols-2 ${roles.length > 3 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}">${roles.filter(k => k !== 'mgmt').map(k => [k, ROLE_LABEL[k]]).map(([k, l]) => `<label class="radio-card"><input type="radio" name="nuRole" value="${k}" data-bind="ui.users.form.role" data-change="userFormRole" ${f.role === k ? 'checked' : ''}><span><span class="font-semibold text-sm">${l}</span><span class="block text-xs text-muted mt-0.5">${ROLE_DESC[k]}</span></span></label>`).join('')}</div></fieldset>
    ${f.role === 'admin' ? '' : f.role === 'topadm' ? `<fieldset><legend class="label">Kunden Top-administratoren hører til</legend>${kundeSelect(f.kunde, 'userNewKunde', '')}<label class="label mt-2" for="henv-ny">Henvisning til bestillingen eller utnevnelsen</label><input id="henv-ny" class="input" data-bind="ui.users.form.henvisning" value="${esc(f.henvisning || '')}" placeholder="f.eks. Kundens bestilling 2026-02"></fieldset>` : `<fieldset><legend class="label">Landingsplasser (velg én eller flere${isAdm ? '' : topV ? ' av kundens' : ' av dine'})</legend>${airportToggles(f.airportIds, 'userNewAirport', '')}${roles.includes('mgmt') && f.role !== 'reader' ? funcsPerAirport(f, 'userNewFunc', '', isAdm ? null : a => isUserAdm(me, a)) + henvField(f, 'ny', null) + '<p class="text-xs text-muted mt-1">Velges en ledelsesfunksjon, får brukeren tilgangen Landingsplassledelse på den plassen.</p>' : ''}</fieldset>${f.role === 'reader' ? '' : UserOrg.formBlock(f)}`}
    <p class="text-xs text-muted">Brukeren får et midlertidig passord som vises én gang etter at du har trykket «Opprett». Gi det til brukeren på en sikker måte. Passordet må byttes ved første innlogging (minst ${u.minLength || 12} tegn).</p>
    <div class="flex gap-2"><button class="btn btn-primary" data-act="userCreate">Opprett bruker</button><button class="btn" data-act="userNewCancel">Avbryt</button></div>
  </section>` : '';
  /* Flere brukere i ett skjema: én rad per person. Feil vises før noe opprettes. */
  const rowsForm = u.rows ? (() => {
    const aid = u.rowsAid || (own[0] || {}).id, L = UserOrg.depts[aid], probs = userRowsProblems(u.rows, aid);
    const roleOpts = roles.filter(k => k !== 'admin' && k !== 'mgmt'), canFunc = roles.includes('mgmt');
    return `<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-end justify-between gap-3"><h2 class="h-display text-xl">Flere brukere</h2>${own.length > 1 ? `<label class="text-sm">Landingsplass <select class="select !w-auto" data-change="userRowsAid">${own.map(a => `<option value="${esc(a.id)}" ${a.id === aid ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : `<span class="text-sm text-muted">${esc((own[0] || {}).name || '')}</span>`}</div>
    <p class="text-sm text-muted">Fyll inn én rad per person. Alle feil vises før noen opprettes. Etter opprettelsen får du en passordliste til utskrift.</p>
    ${canFunc && u.rows.some(r => r.func) ? `<div class="max-w-xl"><label class="label" for="rowsHenv">Henvisning til dokumentet ledelsesfunksjonene er utpekt i</label><input id="rowsHenv" class="input" data-bind="ui.users.rowsHenv" value="${esc(u.rowsHenv || '')}" placeholder="f.eks. Flyplassmanual kap. 1.3"></div>` : ''}
    ${!L ? '<p class="text-sm"><span class="chip tone-warn">SMS er ikke tatt i bruk på landingsplassen</span> Avdelingen kan settes etterpå under Avdelinger og roller.</p>' : ''}
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Navn</th><th>${UNL()}</th><th>Avdeling</th><th>Tilgang</th><th>Ledelsesfunksjon</th><th></th></tr></thead><tbody>
      ${u.rows.map((r, i) => `<tr><td><input class="input" data-bind="ui.users.rows.${i}.name" data-input="userRows" value="${esc(r.name)}" placeholder="Ola Nordmann" aria-label="Navn rad ${i + 1}"></td>
        <td><input class="input font-mono" data-bind="ui.users.rows.${i}.username" data-input="userRows" data-change="userRowsChk" value="${esc(r.username)}" placeholder="ola.nordmann" autocapitalize="none" spellcheck="false" aria-label="${UNL()} rad ${i + 1}"></td>
        <td><select class="select" data-bind="ui.users.rows.${i}.dept" aria-label="Avdeling rad ${i + 1}"><option value="">Ingen</option>${(L || []).filter(d => !d.mgmt).map(d => `<option value="${esc(d.id)}" ${r.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></td>
        <td><select class="select" data-bind="ui.users.rows.${i}.role" aria-label="Tilgang rad ${i + 1}">${roleOpts.map(k => `<option value="${k}" ${r.role === k ? 'selected' : ''}>${ROLE_LABEL[k]}</option>`).join('')}</select></td>
        <td>${canFunc ? `<select class="select" data-bind="ui.users.rows.${i}.func" aria-label="Ledelsesfunksjon rad ${i + 1}"><option value="">Ingen</option>${funcEntries([r.func]).map(([k, l]) => `<option value="${k}" ${r.func === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : '<span class="text-xs text-muted">—</span>'}</td>
        <td><button class="btn btn-sm btn-ghost" data-act="userRowDel" data-i="${i}" aria-label="Fjern rad ${i + 1}">×</button></td></tr>`).join('')}
    </tbody></table></div>
    <p class="text-xs text-muted">Kompetansekravene i avdelingen får oppfølging om 30 dager. Det vises gult, ikke som avvik. Registrer datoene for det personene har fra før under Kompetanse i SMS, eller bruk «Ny bruker» for én og én.</p>
    <div class="flex flex-wrap gap-2"><button class="btn btn-sm" data-act="userRowAdd">Legg til rad</button></div>
    <div id="rowsProbs">${userRowsProbsHtml(probs)}</div>
    <div class="flex gap-2"><button class="btn btn-primary" id="rowsCreate" data-act="userRowsCreate" ${probs.length || !u.rows.some(r => r.username.trim()) ? 'disabled' : ''}>Opprett ${u.rows.filter(r => r.username.trim()).length} brukere</button><button class="btn" data-act="userRowsCancel">Avbryt</button></div>
  </section>`; })() : '';
  const secret = sc ? `<section class="card p-5 flex flex-col gap-2 min-w-0" style="border-color:rgb(var(--warn))">
    <h2 class="h-display text-xl">${sc.kind === 'ny' ? 'Brukeren er opprettet' : 'Nytt midlertidig passord'}</h2>
    <p class="text-sm">Gi dette til <b>${esc(sc.name || sc.username)}</b>. Passordet vises bare nå, og må byttes ved første innlogging.</p>
    <div class="flex flex-wrap items-center gap-3 text-[15px]"><span>${UNL()}: <b class="font-mono">${esc(sc.username)}</b></span><span>Passord: <b class="font-mono select-all" style="letter-spacing:.04em">${(sc.pw ? esc(sc.pw) : 'Invitasjon sendt på e-post. Lenken virker i 48 timer.')}</b></span><button class="btn btn-sm" data-act="userSecretCopy">Kopier passord</button></div>
    <div><button class="btn btn-sm" data-act="userSecretClose">Jeg har notert passordet</button></div>
  </section>` : '';
  const secrets = u.secrets && u.secrets.length ? `<section class="card p-5 flex flex-col gap-2 min-w-0 report" style="border-color:rgb(var(--warn))"><h2 class="h-display text-xl">Nye brukere – passordliste</h2>
    <p class="text-sm">Gi brukernavn og midlertidig passord til hver person på en sikker måte. Passordene vises bare nå, og må byttes ved første innlogging.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Navn</th><th>${UNL()}</th><th>Midlertidig passord</th></tr></thead><tbody>${u.secrets.map(x => `<tr><td>${esc(x.name)}</td><td class="font-mono">${esc(x.username)}</td><td class="font-mono select-all" style="letter-spacing:.04em">${(x.pw ? esc(x.pw) : 'Invitasjon sendt på e-post')}</td></tr>`).join('')}</tbody></table></div>
    <div class="flex gap-2 no-print"><button class="btn" data-act="printReport">Skriv ut passordlisten</button><button class="btn btn-sm" data-act="userSecretsClose">Jeg har notert passordene</button></div></section>` : '';
  /* verktøylinjen vises alltid; knappene er grå til noen er avkrysset. */
  const nP = u.picked.length, dis = nP ? '' : 'disabled';
  const bulk = !smFull ? '' : `<div class="p-3 flex flex-wrap items-center gap-2 divider"><span class="text-sm">${nP ? `<b>${nP}</b> valgt` : 'Kryss av brukere for å deaktivere eller aktivere flere samtidig. Brukere slettes ikke. Anonymiser en deaktivert bruker når personen har sluttet.'}</span><button class="btn btn-sm" data-act="userBulk" data-v="off" ${dis}>Deaktiver valgte</button><button class="btn btn-sm" data-act="userBulk" data-v="on" ${dis}>Aktiver valgte</button>${nP ? '<button class="btn btn-sm btn-ghost" data-act="userPickNone">Fjern valg</button>' : ''}</div>`;
  const search = `<div class="p-3 flex items-center gap-2 divider"><input class="input" style="max-width:320px" data-input="usersSearch" value="${esc(u.q || '')}" placeholder="Søk på navn, ${UNL().toLowerCase()} eller avdeling" aria-label="Søk i brukerlisten"><span class="text-xs text-muted">${listed.length} av ${(u.list || []).length}</span></div>`;
  const usersTable = () => `<section class="card min-w-0">${search}${u.error ? `<div class="empty"><h3>Kunne ikke hente brukere</h3><p>${esc(u.error)}</p></div>` : !u.list ? '<div class="empty"><p>Henter brukere …</p></div>' : `<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="w-4"><span class="sr-only">Velg</span></th><th>Bruker</th><th class="w-[190px]">Tilgang</th><th>Landingsplasser og ledelsesfunksjon</th><th class="w-[180px]"><span class="sr-only">Handlinger</span></th></tr></thead><tbody>${rows}</tbody></table></div>${bulk}`}</section>`;
  const warn = isAdm && local && u.list && u.list.filter(x => x.role === 'admin' && !x.disabled).length < 2 ? '<section class="card p-4 text-sm" style="border-color:rgb(var(--warn))"><b>Bare én Driftsadministrator.</b> Opprett minst én Driftsadministrator til. Hvis den eneste Driftsadministrator glemmer passordet, kan ingen gi nytt passord.</section>' : '';
  /* lokal administrator ser loggen nederst under Brukere; fanen Logg er borte. */
  const logBelow = !isAdm ? `<div class="mt-4">${auditSection(u)}</div>` : '';
  /* Rollemodellen steg 2 (Liam 14.12.2026): listen over dem som fortsatt har Full SMS-meny. Administrator gir dem en rolle og fjerner den. */
  const fullOld = smFull ? (u.list || []).filter(x => x.full && x.full.on) : [];
  const fullWarn = fullOld.length ? `<div class="card p-4 text-sm"><b>Full SMS-meny fases ut.</b> ${fullOld.length === 1 ? 'Én person har' : fullOld.length + ' personer har'} den fortsatt: ${fullOld.map(x => esc(x.name || x.username || x.email)).join(', ')}. Gi hver av dem en rolle, og trykk «Fjern Full SMS-meny» på raden. Ingen data slettes.</div>` : '';
  return `${usersHead()}${reserveWarn()}${warn}${fullWarn}${secret}${secrets}${form}${rowsForm}${usersTable()}${logBelow}`;
}
const userRowsProbsHtml = probs => probs.length ? `<div class="flex flex-col gap-1">${probs.map(p => `<span class="chip tone-bad whitespace-normal self-start">${esc(p)}</span>`).join('')}</div>` : '';
/* Feilene oppdateres mens du skriver, uten at skjemaet tegnes på nytt (da ville markøren forsvinne). */
function userRowsRefresh() {
  const u = S.ui.users; if (!u.rows) return; const probs = userRowsProblems(u.rows, u.rowsAid);
  const pe = $('#rowsProbs'); if (pe) pe.innerHTML = userRowsProbsHtml(probs);
  const b = $('#rowsCreate'); if (b) { const n = u.rows.filter(r => String(r.username || '').trim()).length; b.disabled = !!probs.length || !n; b.textContent = `Opprett ${n} brukere`; }
}
/* Feil i radskjemaet, vist før noe opprettes. */
function userRowsProblems(rows, aid) {
  const out = [], seen = new Set(), have = new Set((S.ui.users.list || []).map(x => String(x.username || '').toLowerCase()));
  rows.forEach((r, i) => {
    const un = String(r.username || '').trim().toLowerCase(), nm = String(r.name || '').trim(); if (!un && !nm) return;
    if (!nm) out.push(`Rad ${i + 1}: navn mangler.`);
    if (r.func && !String(S.ui.users.rowsHenv || '').trim()) out.push(`Rad ${i + 1}: skriv hvilket dokument ledelsesfunksjonen er utpekt i.`);
    if (!un) out.push(`Rad ${i + 1}: brukernavn mangler.`);
    else if (!USERNAME_RX.test(un)) out.push(`Rad ${i + 1}: «${un}» er ikke en gyldig e-postadresse.`);
    else if (have.has(un)) out.push(`Rad ${i + 1}: brukernavnet «${un}» er allerede i bruk.`);
    else if (seen.has(un)) out.push(`Rad ${i + 1}: brukernavnet «${un}» står på flere rader.`);
    seen.add(un);
  });
  if (!aid) out.push('Velg en landingsplass.');
  return out;
}

/* ===== Modal ===== */
/* Min profil (1.15.0): navn og telefon endres selv. E-post med passord og en kode til den nye adressen. */
function viewProfileModal(m) {
  const me = AUTHUSER || {}, mb = '<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-4" role="dialog" aria-modal="true" aria-labelledby="pfTitle" style="width:min(560px,100%);max-height:92vh;overflow:auto">';
  return `${mb}<div class="flex items-start justify-between gap-3"><h2 class="h-display text-xl" id="pfTitle">Min profil</h2><button class="btn btn-sm btn-ghost" data-act="closeModal" aria-label="Lukk">✕</button></div>
    <div class="grid gap-3"><div><label class="label" for="pfName">Navn</label><input id="pfName" class="input" maxlength="190" value="${esc(me.name || '')}" autocomplete="name"></div>
      <div><label class="label" for="pfPhone">Telefon</label><input id="pfPhone" class="input" maxlength="30" value="${esc(me.phone || '')}" autocomplete="tel" inputmode="tel" placeholder="+47 900 00 000"></div>
      <div><button class="btn btn-primary" data-act="profileSave">Lagre profil</button></div>
      <p class="text-sm text-muted">Saker og journal beholder navnet slik det var da de ble skrevet.</p></div>
    <hr style="border:0;border-top:1px solid rgb(var(--line))">
    <div class="grid gap-3"><h3 class="font-semibold">E-post</h3><p class="text-sm">Du logger inn med <b>${esc(me.email || me.username || '')}</b>.</p>
      ${m.sent ? `<p class="text-sm">${m.avAdmin ? `En administrator har bedt om at du logger inn med <b>${esc(m.sent)}</b>. Skriv inn koden som er sendt dit. Adressen endres ikke før du gjør det.` : `Vi har sendt en kode til <b>${esc(m.sent)}</b>. Den gjelder i ${esc(String(m.minutes || 15))} minutter.`}</p>
        <div><label class="label" for="pfCode">Kode fra e-posten</label><input id="pfCode" class="input font-mono" inputmode="numeric" autocomplete="one-time-code" maxlength="8"></div>
        <div class="flex flex-wrap gap-2"><button class="btn btn-primary" data-act="emailConfirm">Bekreft ny e-post</button><button class="btn" data-act="emailRestart">Bruk en annen adresse</button></div>`
      : `<div><label class="label" for="pfEmail">Ny e-postadresse</label><input id="pfEmail" class="input" type="email" maxlength="190" autocomplete="email"></div>
        <div><label class="label" for="pfPw">Passordet ditt</label><input id="pfPw" class="input" type="password" autocomplete="current-password"></div>
        <div><button class="btn" data-act="emailStart">Send kode til ny adresse</button></div>`}
      ${m.err ? `<div class="notice warn text-sm" role="alert">${esc(m.err)}</div>` : ''}</div>${viewMailPrefs(me)}</div></div>`;
}
/* Varsler på e-post (1.28.0): brukeren velger typene. Høyst én e-post om dagen, uten innhold fra sakene. Konsesjon og oppbevaringstid gjelder bare ledelsen. */
const MAIL_PREFS = [['frist', 'Frister i morgen'], ['forfalt', 'Tiltak, oppgaver og kontroller som har passert fristen'], ['kompetanse', 'Kompetanse som utløper innen 30 dager eller har utløpt, også for dem i avdelingen du leder'],
  ['godkjenning', 'Noe venter på din godkjenning: risiko, endring, arbeid eller dokument'], ['lese', 'Dokumenter du skal lese og bekrefte'],
  ['plass', 'Konsesjon eller godkjenning for landingsplassen utløper (BSL)', true], ['oppbevaring', 'Poster når oppbevaringstiden på fem år', true]];
function viewMailPrefs(me) {
  if (!SERVER || !me || me.role === 'admin' || !me.mailPrefs) return '';
  const p = me.mailPrefs, rows = MAIL_PREFS.filter(x => !x[2] || me.role === 'mgmt');
  return `<hr style="border:0;border-top:1px solid rgb(var(--line))">
    <div class="grid gap-3"><h3 class="font-semibold">Varsler på e-post</h3>
      <p class="text-sm">Du får høyst én e-post om dagen, og bare når noe er nytt. E-posten sier ikke hva saken gjelder.</p>
      <ul class="grid gap-2" style="list-style:none;margin:0;padding:0">${rows.map(([k, t]) => { const on = p[k] !== false; return `<li class="flex items-center justify-between gap-3"><span class="text-sm">${esc(t)}</span><span class="flex items-center gap-2 shrink-0"><span class="chip ${on ? 'tone-ok' : 'tone-na'}">${on ? 'På' : 'Av'}</span><button type="button" class="btn btn-sm" data-act="mailPref" data-t="${esc(k)}" aria-label="${on ? 'Slå av' : 'Slå på'}: ${esc(t)}">${on ? 'Slå av' : 'Slå på'}</button></span></li>`; }).join('')}</ul></div>`;
}
function viewIdentityModal(m) {
  const x = (S.ui.users.list || []).find(y => y.id === m.userId) || {};
  return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-4" role="dialog" aria-modal="true" aria-labelledby="idTitle" style="width:min(520px,100%)">
    <div class="flex items-start justify-between gap-3"><h2 class="h-display text-xl" id="idTitle">Endre navn og e-post</h2><button class="btn btn-sm btn-ghost" data-act="closeModal" aria-label="Lukk">✕</button></div>
    <div><label class="label" for="idName">Navn</label><input id="idName" class="input" maxlength="190" value="${esc(x.name || '')}"></div>
    <div><label class="label" for="idEmail">E-post (brukes til innlogging)</label><input id="idEmail" class="input" type="email" maxlength="190" value="${esc(x.email || x.username || '')}"></div>
    <p class="text-sm text-muted">Endringen står i loggen. ${S.role.canAdmin ? 'Endrer du e-posten, får den gamle adressen beskjed når e-post er satt opp.' : 'Endrer du e-posten, sendes en kode til den nye adressen. Adressen endres først når brukeren har skrevet inn koden under Min profil.'}</p>
    <div class="flex gap-2"><button class="btn btn-primary" data-act="identitySave" data-id="${esc(x.id || '')}">Lagre</button><button class="btn" data-act="closeModal">Avbryt</button></div></div></div>`;
}

function viewModal() {
  const m = S.ui.modal; if (!m) return '';
  if (m.kind === 'feedback') return viewFeedbackModal(m);
  if (m.kind === 'help') return viewHelpModal(m);
  if (m.kind === 'text') return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-3" role="dialog" aria-modal="true" style="width:min(760px,100%);max-height:90vh"><div class="flex items-start justify-between gap-3"><h2 class="h-display text-xl">${esc(m.title)}</h2><button class="btn btn-sm btn-ghost" data-act="closeModal" aria-label="Lukk">✕</button></div><div class="card p-4" style="overflow:auto;white-space:pre-wrap;font-size:14px;line-height:1.55">${esc(m.text)}</div></div></div>`;
  if (m.kind === 'profile') return viewProfileModal(m);
  if (m.kind === 'identity') return viewIdentityModal(m);
  if (m.kind === 'feedbackHandle') return viewFeedbackHandleModal(m);
  if (m.kind === 'reassign') { const x = (S.ui.users.list || []).find(y => y.id === m.userId) || {}, opts = aid => [...((S.staff || {})[aid] || []).filter(p => p.id !== x.id).map(p => ['u:' + p.id, p.name]), ['f:smgr', 'Safety Manager (funksjonen)'], ['f:lpsjef', 'Landingsplassjef (funksjonen)']];
    return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-4" role="dialog" aria-modal="true" aria-labelledby="raTitle" style="width:min(720px,100%);max-height:90vh;overflow:auto">
      <h2 class="h-display text-xl" id="raTitle">${esc(x.name || x.username || '')} har åpne oppgaver</h2><p class="text-sm">Velg hvem som overtar dem, før brukeren deaktiveres. Ingen oppgaver skal stå uten eier.</p>
      ${m.groups.map((g, i) => `<section class="panel p-4 flex flex-col gap-2"><h3 class="font-semibold">${esc(g.name)} · ${g.count != null ? g.count : g.items.length} åpne</h3><ul class="text-sm list-disc pl-5">${g.items.slice(0, 12).map(t => `<li>${esc(t)}</li>`).join('')}${g.items.length > 12 ? `<li>… og ${g.items.length - 12} til</li>` : ''}</ul>
        <label class="label" for="ra-${i}">Ny eier</label><select id="ra-${i}" class="select" data-bind="ui.modal.groups.${i}.to"><option value="">Velg …</option>${opts(g.aid).map(([v, l]) => `<option value="${esc(v)}" ${g.to === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></section>`).join('')}
      <div class="flex justify-end gap-2"><button class="btn" data-act="closeModal">Avbryt</button><button class="btn btn-primary" data-act="reassignGo">Flytt oppgavene og deaktiver</button></div></div></div>`; }
  return '';
}

/* ===== Rendering ===== */
/* Om portalen – hva den er og prinsippene for innhold. Åpen for alle innloggede. */
function viewAbout() {
  if (!window.LPP_WEB) return viewAbout0();
  return `${head('LuBaS-portalen', 'Om portalen', '', `<span class="chip-plain">${esc(VER)}</span>`)}
  <section class="card p-5 flex flex-col gap-3 max-w-[78ch]">
    <h2 class="h-display text-xl">Innhold</h2>
    <ul class="text-sm leading-relaxed" style="list-style:disc;padding-left:20px">
      <li>Militære plasser følger forskrift om militære landingsplasser (FOR-2025-11-25-2328). EASA-innhold er hentet fra Easy Access Rules for Aerodromes (EU) 139/2014. BSL-innhold er hentet fra ordrett tekst fra Lovdata. Hyppigheter fra AMC og GM; der regelverket ikke fastsetter en hyppighet, settes den lokalt.</li>
      <li>Det som gjelder på en landingsplass, legges inn av Driftsadministrator og Safety Manager.</li>
    </ul>
    <h2 class="h-display text-xl mt-2">Sikkerhet</h2>
    <ul class="text-sm leading-relaxed" style="list-style:disc;padding-left:20px">
      <li>Innlogging med e-post, passord og tofaktor. Kontoen låses en stund etter fem feil forsøk. Økten avsluttes etter en time uten aktivitet.</li>
      <li>Tilgangen avgjøres på serveren. Nettleseren får bare data fra landingsplassene brukeren har tilgang til.</li>
      <li>Siden har en sikkerhetsregel (Content-Security-Policy) som nettleseren håndhever: den kan bare snakke med sin egen server, og bare skriptene som er bygget inn, kan kjøre. De er låst med kontrollsum (SHA-256).</li>
      <li>Journal og logg kan ikke endres eller slettes fra portalen.</li>
      <li>Navnet i en konfidensiell melding er kryptert i databasen. Bare Safety Manager og stedfortreder kan se det.</li>
    </ul>
    <h2 class="h-display text-xl mt-2">Faste regler</h2>
    <p class="text-sm">Reglene ligger fast i portalen og kan ikke slås av.</p>
    <ul class="text-sm leading-relaxed" style="list-style:disc;padding-left:20px">
      <li>Driftsadministrator og Eitland Gruppen ser ikke innholdet i meldingene. Oversikten viser bare status og antall, og tall fra 1 til 4 vises som «under 5».</li>
      <li>Navnet i en konfidensiell melding er kryptert. Bare Safety Manager og stedfortreder kan åpne det.</li>
      <li>Myndigheten får aldri navnet på den som meldte.</li>
      <li>LuBaS gir aldri klarering. Fartøysjefen avgjør.</li>
      <li>Stengt går alltid foran.</li>
      <li>Loggen og journalen kan ikke endres eller slettes.</li>
    </ul>
    <h2 class="h-display text-xl mt-2">Versjon</h2>
    ${changelogHtml()}
  </section>`;
};

function renderMain() {
  const main = $('#main');
  main.className = 'main ' + (modClsOf(S.view) || 'm-none');
  if (!S.loading && S.view === 'sms') return SmsHost.mount(main);
  if (!S.loading && S.view === 'brukere' && ['avd', 'innst'].includes(usersTab()) ) return SmsHost.mountOrg(main, usersTab());
  if (!S.loading && S.view === 'smsinnst' && S.role.canAdmin) { if (!SmsHost.src()) { main.innerHTML = '<div class="main-inner"><section class="card empty"><h3>SMS er ikke med i denne versjonen</h3></section></div>'; return; } return SmsHost.mountMaster(main); }
  if (SmsHost.frame) SmsHost.unmount();
  if (S.loading) { main.innerHTML = `<div class="main-inner"><div class="card empty"><h3>Kobler til serveren</h3><p>Henter data …</p><div class="progress indeterminate mt-4 max-w-xs mx-auto"><span></span></div></div></div>`; return; }
  const v = { logg: viewLogg, tilbakemeldinger: viewFeedback, sammenligning: viewCompare, hub: viewHub, flyplasser: viewAirports, innstillinger: viewSettings, samsvar: () => (typeof viewSamsvar === 'function' ? viewSamsvar() : viewHub()), kalender: () => (typeof viewMinKalender === 'function' ? viewMinKalender() : viewHub()), opplaering: () => (typeof viewOpplaering === 'function' ? viewOpplaering() : viewHub()), overstyring: () => (typeof viewOverstyring === 'function' ? viewOverstyring() : viewHub()), adm: viewAds, adminnst: viewAdsSettings, brukere: viewUsers, smsdata: viewSmsSettings, om: viewAbout }[S.view] || viewHub;
  const keep = ['.sec-list'].map(q => { const e = main.querySelector(q); return e ? [q, e.scrollTop] : null; }).filter(Boolean);
  const wy = window.scrollY;
  /* Feltet som har fokus, får det tilbake etter tegning, så skriving ikke avbrytes når data kommer inn fra serveren. */
  const ae = document.activeElement, fk = ae && main.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) ? (ae.dataset.bind ? `[data-bind="${ae.dataset.bind}"]` : ae.id ? '#' + CSS.escape(ae.id) : '') : '';
  const sel = fk && ae.tagName !== 'SELECT' && ae.type !== 'date' ? [ae.selectionStart, ae.selectionEnd] : null;
  main.innerHTML = `<div class="main-inner">${v()}</div>`;
  keep.forEach(([q, t]) => { const e = main.querySelector(q); if (e) e.scrollTop = t; });
  if (fk) { const e = main.querySelector(fk); if (e) { try { e.focus({ preventScroll: true }); if (sel && e.setSelectionRange) e.setSelectionRange(sel[0], sel[1]); } catch { /* ok */ } } }
  if (window.scrollY !== wy) window.scrollTo(0, wy);
}
function renderModal() { $('#modal-root').innerHTML = viewModal(); }
function renderAll() { S.pendingRender = false; renderRail(); renderMain(); renderModal(); }

/* ---------- 11. Actions ---------- */
function go(view) { if (location.hash.slice(1) !== view) location.hash = view; else { S.view = view; renderAll(); } }

/* en bruker med åpne oppgaver kan ikke deaktiveres før oppgavene har fått ny eier. */
const Reassign = {
  async collect(user) {
    /* Driftsadministrator får bare antall per type fra serveren, og serveren flytter oppgavene. */
    if (S.role.canAdmin || isTop(ME())) return (await Api.call('userOpenWork', { id: user.id })).map(g => ({ aid: g.aid, name: g.name, items: g.items, count: g.count, to: '' }));
    const ref = 'u:' + user.id, out = [], open = st => !['Fullført', 'Verifisert'].includes(st);
    for (const aid of user.airportIds || []) {
      const m = await Store.modGet('sms', aid); if (!m) continue; const a = S.data.airports[aid] || {}, items = []; /* lesefeil stopper deaktiveringen */
      (m.reports || []).forEach(r => (r.capa || []).forEach(c => { if (c.owner === ref && open(c.status)) items.push(`Tiltak i ${r.id}: ${c.action}`); }));
      (m.tasks || []).forEach(t => { if (t.owner === ref && !t.done) items.push(`Oppgave: ${t.text}`); });
      (m.checks || []).forEach(c => { if (c.active && c.owner === ref) items.push(`Kontroll: ${c.title}`); });
      (m.risks || []).forEach(k => { if (k.owner === ref && !['Avsluttet', 'Avvist'].includes(k.status)) items.push(`Risikovurdering ${k.id}: ${k.title}`); });
      (m.meetings || []).forEach(x => [...(x.actions || []), ...(x.goals || [])].forEach(g => { if (g.owner === ref && !g.done) items.push(`Fra møte ${x.id}: ${g.text}`); }));
      (m.changes || []).forEach(c => { if (c.owner === ref && !['Evaluert', 'Avvist'].includes(c.step)) items.push(`Endring ${c.id}: ${c.title}`); });
      (m.depts || []).forEach(d => { if (d.leader === user.id) items.push(`Leder for avdelingen ${d.name}`); if (d.deputy === user.id) items.push(`Stedfortreder i ${d.name}`); (d.duties || []).forEach(u => { if ((u.holders || []).includes(user.id)) items.push(`Rollen ${u.title} i ${d.name} (fjernes)`); }); });
      if (items.length) out.push({ aid, name: a.name || aid, items, to: '' });
    }
    return out;
  },
  async move(user, aid, to) {
    if (S.role.canAdmin) return Api.call('userMoveWork', { id: user.id, aid, to });
    const ref = 'u:' + user.id, m = await Store.modGet('sms', aid); if (!m) return; const keys = {}, open = st => !['Fullført', 'Verifisert'].includes(st);
    const put = (k, list, changed) => { if (changed.length) keys[k] = { t: 'arr', id: 'id', up: changed, rm: [], nw: [], order: list.map(x => x.id) }; };
    const fix = (k, fn) => { const list = m[k] || [], ch = []; list.forEach(x => { const y = clone(x); if (fn(y)) ch.push(y); }); put(k, list, ch); };
    fix('reports', r => { let c = false; (r.capa || []).forEach(t => { if (t.owner === ref && open(t.status)) { t.owner = to; c = true; } }); return c; });
    fix('tasks', t => { if (t.owner === ref && !t.done) { t.owner = to; return true; } return false; });
    fix('checks', c => { if (c.active && c.owner === ref) { c.owner = to; return true; } return false; });
    fix('risks', k => { if (k.owner === ref && !['Avsluttet', 'Avvist'].includes(k.status)) { k.owner = to; return true; } return false; });
    fix('meetings', x => { let c = false; [...(x.actions || []), ...(x.goals || [])].forEach(g => { if (g.owner === ref && !g.done) { g.owner = to; c = true; } }); return c; });
    fix('changes', c => { if (c.owner === ref && !['Evaluert', 'Avvist'].includes(c.step)) { c.owner = to; return true; } return false; });
    /* også ledelse av avdelinger og roller. En person (u:) blir ny leder; ellers står avdelingen uten leder og vises i helsesjekken. Rollene fjernes – de krever kompetanse og gis på nytt. */
    fix('depts', d => { let c = false; if (d.leader === user.id) { d.leader = to.startsWith('u:') ? to.slice(2) : ''; c = true; } if (d.deputy === user.id) { d.deputy = ''; c = true; } (d.duties || []).forEach(u => { if ((u.holders || []).includes(user.id)) { u.holders = u.holders.filter(h => h !== user.id); c = true; } }); return c; });
    if (Object.keys(keys).length) await Store.modPatch('sms', aid, { v: 1, keys }, { adminOp: true });
  }
};
const Actions = {
  async mailNotify(el, ev) { ev && ev.preventDefault && ev.preventDefault(); const me = ME(); if (!me) return; const on = me.mailNotify === false;
    try { const r = await Api.call('mailNotifySet', { on }); AUTHUSER.mailNotify = r.mailNotify; Toast.ok(on ? 'Du får e-post dagen før en frist.' : 'Du får ikke lenger e-post før frister.'); renderRail(); } catch (e) { Toast.err(dbMsg(e)); } },
  mobMenu() { S.ui.mobMenu = !S.ui.mobMenu; renderRail(); },
  async apExport(el) { const aid = el.dataset.id, a = S.data.airports[aid] || {};
    try { const d = await Api.call('airportExport', { aid }); const blob = new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }), url = URL.createObjectURL(blob), l = document.createElement('a');
      l.href = url; l.download = `LuBaS-${(a.icao || a.name || aid).replace(/[^A-Za-z0-9æøåÆØÅ_-]+/g, '-')}-${lppDay()}.json`; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      Toast.ok('Alle data for plassen er lastet ned. Opplastede filer er ikke med.'); } catch (e) { Toast.err(dbMsg(e)); } },
  async apDelConfirm(el) { const a = S.data.airports[el.dataset.id]; if (!a) return; const v = ((document.getElementById('sb-' + a.id) || {}).value || '').trim(); if (!v) return Toast.warn('Skriv hvor kunden bekreftet slettingen.');
    try { const [ny] = await Api.call('airportsPut', { items: [{ ...a, slettBekreftet: { ref: v } }] }); if (ny) S.data.airports[a.id] = ny; Toast.ok('Kundens bekreftelse er lagret.'); renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  async copySetup(el) { const til = el.dataset.id, fra = (document.getElementById('cpFra') || {}).value; if (!fra) return;
    try { await copySetup(fra, til); Toast.ok('Oppsettet er kopiert. Sjekk avdelingene og sett inn personer.'); renderMain(); } catch (e) { Toast.err(e && e.message ? e.message : dbMsg(e)); } },
  openOrg(el) { S.ui.users.tab = 'avd'; S.ui.users.orgAid = el.dataset.id; go('brukere'); },
  async userToggle(el) {
    const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id);
    if (!x.disabled && !el.dataset.moved) { let open; try { open = await Reassign.collect(x); } catch (e) { return Toast.err('Kunne ikke lese oppgavene til brukeren, så brukeren er ikke deaktivert: ' + dbMsg(e)); } if (open.length) { S.ui.modal = { kind: 'reassign', userId: x.id, groups: open }; renderModal(); return; } }
    try { const j = await UserSvc.update(x.id, { role: x.role, airportIds: x.airportIds, disabled: !x.disabled }); u.list = u.list.map(y => y.id === x.id ? j.user : y); Toast.ok(`${x.username || x.name} er ${j.user.disabled ? 'deaktivert' : 'aktivert'}.`); renderMain(); }
    catch (e) { Toast.err(dbMsg(e)); }
  },
  async reassignGo() { const m = S.ui.modal, x = (S.ui.users.list || []).find(y => y.id === m.userId); if (!x) return;
    m.groups.forEach((g, i) => { const v = (document.getElementById('ra-' + i) || {}).value; if (v) g.to = v; });
    if (m.groups.some(g => !g.to)) return Toast.warn('Velg ny eier for hver landingsplass.');
    try { for (const g of m.groups) await Reassign.move(x, g.aid, g.to); AuditLog.add('user.reassign', 'users', x.id, { to: m.groups.map(g => g.to) }); S.ui.modal = null; renderModal(); Toast.ok('Oppgavene har fått ny eier.'); await Actions.userToggle({ dataset: { id: x.id, moved: '1' } }); }
    catch (e) { Toast.err('Kunne ikke flytte oppgavene: ' + dbMsg(e)); } },
  gateCancel() { Gate.enter(); },
  gateChangeOpen() { Store.unsub && Store.unsub(); Store.unsub = null; Gate.change('', false); },
  usersReload() { S.ui.users.list = null; S.ui.users.error = null; UserOrg.depts = {}; UserOrg.loaded = false; renderMain(); },
  async userFullOff(el) { const x = (S.ui.users.list || []).find(y => y.id === el.dataset.id); if (!x) return; try { const j = await UserSvc.update(x.id, { full: { on: false } }); S.ui.users.list = S.ui.users.list.map(y => y.id === x.id ? j.user : y); Toast.ok('Full SMS-meny fjernet. Personen har nå tilgangen fra rollen sin.'); await refreshStaff(); renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  usersTab(el) { S.ui.users.tab = el.dataset.v; if (el.dataset.v === 'avd' || el.dataset.v === 'innst') { UserOrg.depts = {}; UserOrg.loaded = false; } renderAll(); },
  userPickNone() { S.ui.users.picked = []; S.ui.users.confirmBulk = false; renderMain(); },
  userBulkAsk() { S.ui.users.confirmBulk = true; renderMain(); },
  userBulkCancel() { S.ui.users.confirmBulk = false; renderMain(); },
  /* Deaktivere, aktivere eller slette flere brukere samtidig. Sletting fjerner brukeren fra avdelinger og roller; deaktivering beholder alt. */
  async userBulk(el) {
    const u = S.ui.users, v = el.dataset.v, ids = [...u.picked]; let n = 0, err = null;
    for (const id of ids) { const x = (u.list || []).find(y => y.id === id); if (!x) continue;
      try { if (v === 'del') { await UserSvc.remove(id); u.list = u.list.filter(y => y.id !== id); } else { const j = await UserSvc.update(id, { role: x.role, airportIds: x.airportIds, disabled: v === 'off' }); u.list = u.list.map(y => y.id === id ? j.user : y); } n++; }
      catch (e) { err = dbMsg(e); } }
    u.picked = []; u.confirmBulk = false; await refreshStaff();
    if (err) Toast.warn(`${n} av ${ids.length} ble ${v === 'del' ? 'slettet' : v === 'off' ? 'deaktivert' : 'aktivert'}. Siste feil: ${err}`); else Toast.ok(`${n} brukere er ${v === 'del' ? 'slettet' : v === 'off' ? 'deaktivert' : 'aktivert'}.`);
    renderMain();
  },
  userRowsStart() { const u = S.ui.users, me = ME() || {}, own = S.role.canAdmin ? airportList() : airportList().filter(a => (me.airportIds || []).includes(a.id)); u.form = null; u.rowsAid = (own[0] || {}).id || ''; u.rows = [0, 1, 2].map(() => ({ name: '', username: '', dept: '', role: 'user', func: '' })); if (!Object.keys(UserOrg.depts).length) UserOrg.load(true); renderMain(); },
  userRowAdd() { S.ui.users.rows.push({ name: '', username: '', dept: '', role: 'user', func: '' }); renderMain(); },
  userRowDel(el) { S.ui.users.rows.splice(+el.dataset.i, 1); if (!S.ui.users.rows.length) S.ui.users.rows.push({ name: '', username: '', dept: '', role: 'user', func: '' }); renderMain(); },
  userRowsCancel() { S.ui.users.rows = null; renderMain(); },
  async userRowsCreate() {
    const u = S.ui.users, aid = u.rowsAid, rows = u.rows.filter(r => String(r.username || '').trim()), probs = userRowsProblems(u.rows, aid);
    if (probs.length) { Toast.err(probs[0]); return; }
    const made = []; let err = null;
    for (const r of rows) {
      try { const j = await UserSvc.create({ username: r.username.trim().toLowerCase(), name: r.name.trim(), role: r.func && (r.role || 'user') === 'user' ? 'mgmt' : (r.role || 'user'), airportIds: [aid], funcsAt: { [aid]: r.func ? [r.func] : [] }, henvisning: r.func ? String(u.rowsHenv || '').trim() : '' });
        made.push({ name: j.user.name, username: j.user.username, pw: j.tempPassword, id: j.user.id, dept: r.dept });
        u.list = [...(u.list || []), j.user]; }
      catch (e) { err = `${r.username}: ${dbMsg(e)}`; break; }
    }
    await refreshStaff();
    for (const m of made) { if (m.dept) { try { await UserOrg.apply(m.id, { [aid]: { dept: m.dept, roles: [] } }); } catch (e) { Toast.warn(`${m.name}: avdelingen ble ikke lagret.`); } } }
    u.list = (u.list || []).sort((a, b) => String(a.name || a.username).localeCompare(String(b.name || b.username), 'nb'));
    u.secrets = made; u.rows = null;
    if (err) Toast.err(`${made.length} av ${rows.length} ble opprettet. Stoppet ved ${err}`); else Toast.ok(`${made.length} brukere er opprettet.`);
    renderMain(); window.scrollTo({ top: 0, behavior: 'smooth' });
  },
  userSecretsClose() { S.ui.users.secrets = null; renderMain(); },
  userAirport(el) { const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id); const d = u.drafts[x.id] || (u.drafts[x.id] = userDraft(x)); const a = el.dataset.a; d.airportIds = d.airportIds.includes(a) ? d.airportIds.filter(v => v !== a) : [...d.airportIds, a]; if (!d.airportIds.includes(a) && d.funcsAt) delete d.funcsAt[a]; renderMain(); },
  userReset(el) { delete S.ui.users.drafts[el.dataset.id]; renderMain(); },
  userFunc(el) { const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id); const d = u.drafts[x.id] || (u.drafts[x.id] = userDraft(x)); const f = el.dataset.f, a = el.dataset.a, cur = (d.funcsAt = d.funcsAt || {})[a] || []; d.funcsAt[a] = cur.includes(f) ? cur.filter(y => y !== f) : [...cur, f]; d.role = anyFuncs(d.funcsAt) ? 'mgmt' : (d.role === 'mgmt' ? 'user' : d.role); renderMain(); },
  userHenv(el) { const id = el.dataset.id, d = id === 'ny' ? S.ui.users.form : S.ui.users.drafts[id]; if (d) d.henvisning = el.value; },
  userNewFunc(el) { const f = S.ui.users.form, k = el.dataset.f, a = el.dataset.a, cur = (f.funcsAt = f.funcsAt || {})[a] || []; f.funcsAt[a] = cur.includes(k) ? cur.filter(y => y !== k) : [...cur, k]; if (anyFuncs(f.funcsAt) && f.role === 'user') f.role = 'mgmt'; else if (!anyFuncs(f.funcsAt) && f.role === 'mgmt') f.role = 'user'; renderMain(); },
  userNew() { const own = S.role.canAdmin ? [] : airportList().map(a => a.id); S.ui.users.form = { username: '', name: '', email: '', role: 'user', airportIds: own.length === 1 ? own : [], funcsAt: {}, henvisning: '' }; renderMain(); const i = $('#nuUser'); i && i.focus(); },
  userNewCancel() { S.ui.users.form = null; renderMain(); },
  userNewOrgRole(el) { const f = S.ui.users.form, o = (f.org = f.org || {})[el.dataset.a] || {}, r = el.dataset.r; o.roles = (o.roles || []).includes(r) ? o.roles.filter(x => x !== r) : [...(o.roles || []), r]; f.org[el.dataset.a] = o; renderMain(); },
  userNewAirport(el) { const f = S.ui.users.form, a = el.dataset.a; f.airportIds = f.airportIds.includes(a) ? f.airportIds.filter(x => x !== a) : [...f.airportIds, a]; if (!f.airportIds.includes(a) && f.funcsAt) delete f.funcsAt[a]; renderMain(); },
  async userCreate() {
    const u = S.ui.users, f = u.form;
    if (anyFuncs(f.funcsAt) && f.role === 'user') f.role = 'mgmt';
    const fa = Object.fromEntries((f.airportIds || []).map(a => [a, (f.funcsAt || {})[a] || []]));
    const kp = UserOrg.compProblems(Object.fromEntries(Object.entries(f.org || {}).filter(([a, o]) => (f.airportIds || []).includes(a) && o.dept))); if (kp) return Toast.warn(kp);
    try { const j = await UserSvc.create({ ...f, funcsAt: fa }); await refreshStaff(); try { await UserOrg.apply(j.user.id, f.org); } catch (e) { Toast.err('Brukeren er opprettet, men avdelingen ble ikke lagret: ' + dbMsg(e)); } u.list = [...(u.list || []), j.user].sort((a, b) => String(a.name || a.username).localeCompare(String(b.name || b.username), 'nb')); u.form = null; u.secret = { name: j.user.name, username: j.user.username, pw: j.tempPassword, kind: 'ny' }; Toast.ok(`${j.user.username} er opprettet.`); renderMain(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (e) { Toast.err(dbMsg(e)); }
  },
  async userResetPw(el) {
    const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id);
    try { const j = await UserSvc.resetPw(x.id); u.secret = { name: x.name, username: x.username, pw: j.tempPassword, kind: 'reset' }; u.list = u.list.map(y => y.id === x.id ? { ...y, mustChange: true, lockedUntil: 0 } : y); Toast.ok(`Nytt midlertidig passord for ${x.username}.`); renderMain(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (e) { Toast.err(dbMsg(e)); }
  },
  userAskDel(el) { S.ui.users.confirmDel = el.dataset.id; renderMain(); },
  userCancelDel() { S.ui.users.confirmDel = null; renderMain(); },
  async userDelete(el) {
    const u = S.ui.users, id = el.dataset.id;
    try { await UserSvc.remove(id); u.list = u.list.filter(y => y.id !== id); u.confirmDel = null; Toast.ok('Brukeren er slettet.'); renderMain(); }
    catch (e) { Toast.err(dbMsg(e)); }
  },
  userSecretClose() { S.ui.users.secret = null; renderMain(); },
  async userSecretCopy() { const sc = S.ui.users.secret; try { await navigator.clipboard.writeText(sc.pw); Toast.ok('Passordet er kopiert.'); } catch { Toast.warn('Kunne ikke kopiere automatisk. Merk teksten og kopier den.'); } },
  async userSave(el) {
    const u = S.ui.users, id = el.dataset.id, d = u.drafts[id];
    const body = d.role === 'topadm' ? { role: d.role, kunde: d.kunde || '', henvisning: d.henvisning || '' } : { role: d.role, airportIds: d.airportIds, funcsAt: Object.fromEntries((d.airportIds || []).map(a => [a, (d.funcsAt || {})[a] || []])), henvisning: d.henvisning || '' };
    try { const j = await UserSvc.update(id, body); await refreshStaff(); u.list = u.list.map(x => x.id === id ? j.user : x); delete u.drafts[id]; Toast.ok(`${j.user.name || j.user.email} er oppdatert.`); renderMain(); }
    catch (e) { Toast.err(dbMsg(e)); }
  },
  apNew() { S.ui.airports.editing = 'new'; S.ui.airports.draft = { name: '', icao: '', mil: true, easa: false, certNo: '', certIssued: '', certTerms: '', certStatus: 'gyldig', certEnd: '', certReturned: '', codeNumber: '', lessComplex: false, lessComplexRef: '', kunde: (((S.ui.kunder || {}).list || [])[0] || { id: 'k1' }).id, bestAv: '', bestRef: '', keyPeople: {}, newUsers: {} }; if (!S.ui.users.list && !S.ui.users.loading) loadUsers().then(() => S.view === 'flyplasser' && renderMain()); renderMain(); const n = $('#apName'); n && n.focus(); },
  apEdit(el) { if (el.dataset.go && S.view !== 'flyplasser') { location.hash = 'flyplasser'; } const a = S.data.airports[el.dataset.id]; S.ui.airports.editing = a.id; const ap = apProf(a), pr = { mil: ap.mil, easa: ap.easa, bsl: ap.bsl, ...clone(Object.fromEntries([...PROFIL_FELT, ...EASA_PROFIL, ...MIL_PROFIL, ...BSL_FELT].filter(k => a[k] !== undefined && a[k] !== null).map(k => [k, a[k]]))) };
    /* Plass fra før 1.4.0: lavsikt, vinterbane og forplasstjeneste står på til noen tar dem av. Da vises alle kravene som før. */
    if (ap.easa) ['lavsikt', 'vinterbane', 'ams'].forEach(k => { if (a[k] === undefined) pr[k] = true; });
    /* 1.99.1: verdiene fra et regelverk som er tatt bort (hvilende), fylles inn igjen hvis det krysses av på nytt. Plasstypen kommer tilbake når EASA tas bort. */
    const hv = a.hvilende || {}; [...EASA_PROFIL, ...MIL_PROFIL, ...BSL_FELT, 'rffKategori'].forEach(k => { if (pr[k] === undefined && hv[k] !== undefined && hv[k] !== null) pr[k] = clone(hv[k]); });
    if (hv.plasstype) pr.hvPlasstype = hv.plasstype;
    S.ui.airports.draft = { name: a.name, icao: a.icao || '', ...pr, certNo: a.certNo || '', certIssued: a.certIssued || '', certTerms: a.certTerms || '', certStatus: a.certStatus || 'gyldig', certEnd: a.certEnd || '', certReturned: a.certReturned || '', codeNumber: a.codeNumber ? String(a.codeNumber) : '', lessComplex: !!a.lessComplex, lessComplexRef: a.lessComplexRef || '', kunde: a.kunde || 'k1', bestAv: '', bestRef: '' }; renderMain(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  kundeNew() { S.ui.kunder.form = { navn: '', militaer: false }; renderMain(); const n = $('#kuNavn'); n && n.focus(); },
  kundeEdit(el) { const x = (S.ui.kunder.list || []).find(k => k.id === el.dataset.id); if (!x) return; S.ui.kunder.form = clone(x); renderMain(); const n = $('#kuNavn'); n && n.focus(); },
  kundeCancel() { S.ui.kunder.form = null; renderMain(); },
  async kundeSave() { const k = S.ui.kunder, f = k.form; if (!String(f.navn || '').trim()) return Toast.warn('Kunden må ha et navn.');
    try { await Api.call('kundePut', { k: f }); k.form = null; Toast.ok(`${f.navn.trim()} lagret.`); loadKunder(true); } catch (e) { Toast.err(dbMsg(e)); } },
  apSecretsClose() { S.ui.airports.secrets = null; renderMain(); },
  apCancel() { S.ui.airports.editing = null; S.ui.airports.draft = null; renderMain(); },
  apTypeAdd() { const d = S.ui.airports.draft; d.flytyper = d.flytyper || []; d.flytyper.push({ slag: d.plasstype === 'fly' ? 'fly' : 'heli', navn: '', lengde: '', skrog: '', seter: '', masse: '' }); renderMain(); },
  apTypeDel(el) { const d = S.ui.airports.draft; (d.flytyper || []).splice(+el.dataset.i, 1); renderMain(); },
  apBaneAdd() { const d = S.ui.airports.draft; d.baner = d.baner || []; if (d.baner.length >= 12) return Toast.warn('Høyst 12 baner.'); d.baner.push({ navn: '', innflyging: 'ikke-instrument' }); renderMain(); },
  apBaneDel(el) { const d = S.ui.airports.draft; (d.baner || []).splice(+el.dataset.i, 1); renderMain(); },
  async oppMal() { try { const r = await Api.call('oppstartMal'); const b = Uint8Array.from(atob(r.data), c => c.charCodeAt(0)); await offerDownload(r.navn, b, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); Toast.ok('Oppstartsskjemaet er lastet ned. Send det til landingsplassen.'); } catch (e) { Toast.err(dbMsg(e)); } },
  oppLast() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return;
      if (!/\.xlsx$/i.test(f.name)) return Toast.warn('Velg en Excel-fil (.xlsx).');
      if (f.size > 2000000) return Toast.warn('Filen er for stor. Største størrelse er 2 MB.');
      const rd = new FileReader(); rd.onload = () => Actions.oppSjekk(f.name, String(rd.result).replace(/^data:[^,]*,/, '')); rd.readAsDataURL(f); };
    inp.click();
  },
  async oppSjekk(navn, fil) {
    const u = S.ui.airports; u.editing = null; u.draft = null; u.opp = { navn, fil, res: null, busy: 'Kontrollerer skjemaet …' }; renderMain();
    try { u.opp.res = await Api.call('oppstartSjekk', { fil }); } catch (e) { u.opp.res = { feil: [dbMsg(e)], varsler: [] }; }
    u.opp.busy = ''; renderMain();
  },
  oppAvbryt() { S.ui.airports.opp = null; renderMain(); },
  async oppOpprett() {
    const u = S.ui.airports, o = u.opp; if (!o || !o.res || !o.res.oversikt || (o.res.feil || []).length || o.busy) return;
    o.busy = 'Oppretter landingsplassen …'; renderMain();
    try { const r = await Api.call('oppstartOpprett', { fil: o.fil });
      u.opp = null; if (r.nye && r.nye.length) u.secrets = r.nye.map(x => ({ name: x.name, username: x.username, pw: x.pw }));
      S.ui.users.list = null; await refreshStaff(); ensureAirport();
      Toast.ok(`${r.name} er opprettet med ${r.nye.length} nye personer${r.tilgang ? ` og ${r.tilgang} som fikk tilgang` : ''}.`); renderAll(); }
    catch (e) { o.busy = ''; o.res = { ...o.res, feil: [dbMsg(e)] }; renderMain(); }
  },
  async apSave() {
    const u = S.ui.airports, d = u.draft;
    if (!d.name.trim()) return Toast.warn('Landingsplassen må ha et navn.');
    if (!d.mil && !d.easa && !d.bsl) return Toast.warn('Kryss av for minst ett regelverk.');
    if (d.bsl && d.easa) return Toast.warn('En plass kan ikke være både EASA-sertifisert og ha nasjonal godkjenning (BSL).');
    if (d.easa && d.lessComplex && !String(d.lessComplexRef || '').trim()) return Toast.warn('Før opp hvor avklaringen med Luftfartstilsynet er dokumentert.');
    if (d.easa && (d.certStatus || 'gyldig') !== 'gyldig' && !d.certEnd) return Toast.warn('Skriv datoen sertifikatet ble overgitt eller tilbakekalt.');
    if (d.easa && [d.certIssued, d.certEnd, d.certReturned].some(x => x && x > lppDay())) return Toast.warn('Datoene for sertifikatet kan ikke være frem i tid.');
    if (d.easa && d.certReturned && d.certEnd && d.certReturned < d.certEnd) return Toast.warn('Sertifikatet kan ikke være returnert før det ble overgitt eller tilbakekalt.');
    const why = apOrderWhy(d, u.editing === 'new');
    if (why.length && (!String(d.bestAv || '').trim() || !String(d.bestRef || '').trim())) return Toast.warn('Skriv hvem hos kunden som ba om dette, og henvis til bestillingen.');
    const id = u.editing === 'new' ? uid('a') : u.editing; const prev = S.data.airports[id] || {};
    const a = { ...prev, id, name: d.name.trim(), icao: d.icao.trim().toUpperCase(), regelverk: regsOfDraft(d), mil: !!d.mil, easa: !!d.easa, updatedAt: nowIso(), createdAt: prev.createdAt || nowIso() };
    if (d.easa) { const st = CERT_ST.some(([v]) => v === d.certStatus) ? d.certStatus : 'gyldig';
      Object.assign(a, { certNo: String(d.certNo || '').trim(), certIssued: d.certIssued || '', certTerms: String(d.certTerms || '').trim().slice(0, 1000), certStatus: st, certEnd: st === 'gyldig' ? '' : d.certEnd || '', certReturned: st === 'gyldig' ? '' : d.certReturned || '', lessComplex: !!d.lessComplex, lessComplexRef: d.lessComplex ? String(d.lessComplexRef || '').trim() : '' }); }
    else { delete a.certNo; delete a.lessComplex; delete a.lessComplexRef; } /* Sertifikatfeltene blir liggende når EASA tas bort (ingen data slettes). */
    /* Felles plassprofil (ICAO). Tomme felt lagres ikke. */
    PROFIL_FELT.forEach(k => delete a[k]);
    PROFIL_FELT.forEach(k => { if (d[k] !== undefined && d[k] !== null && d[k] !== '') a[k] = clone(d[k]); });
    a.codeNumber = d.plasstype !== 'heli' && +d.codeNumber ? +d.codeNumber : null;
    if (a.dVerdi !== undefined) a.dVerdi = +a.dVerdi || undefined;
    a.baner = (d.baner || []).filter(b => String(b.navn || '').trim()).map(b => ({ navn: String(b.navn).trim(), innflyging: INNFLYGING.some(([v]) => v === b.innflyging) ? b.innflyging : 'ikke-instrument' }));
    EASA_PROFIL.forEach(k => delete a[k]); if (d.easa) EASA_PROFIL.forEach(k => { a[k] = !!d[k]; });
    if (d.easa && lavsiktKrevd(a)) a.lavsikt = true;
    MIL_PROFIL.forEach(k => delete a[k]); if (d.mil) MIL_PROFIL.forEach(k => { a[k] = !!d[k]; });
    BSL_FELT.forEach(k => delete a[k]);
    if (d.bsl) { BSL_FELT.forEach(k => { if (d[k] !== undefined && d[k] !== '') a[k] = clone(d[k]); }); a.flytyper = (d.flytyper || []).filter(t => String(t.navn || '').trim() || +t.lengde).map(t => ({ slag: t.slag === 'heli' ? 'heli' : 'fly', navn: String(t.navn || '').trim(), lengde: +t.lengde || 0, skrog: +t.skrog || 0, seter: +t.seter || 0, masse: +t.masse || 0 })); }
    if (d.easa && !prev.easa && u.editing !== 'new') a.easaAuto = false; else if (d.easa && u.editing === 'new') a.easaAuto = true;
    a.kunde = d.kunde || 'k1';
    if (why.length) a.bestilling = { av: String(d.bestAv).trim(), henvisning: String(d.bestRef).trim() }; else delete a.bestilling;
    const isNew = u.editing === 'new', kp = d.keyPeople || {}, nu = d.newUsers || {}, henv = why.length ? 'Bestilling: ' + String(d.bestRef).trim() : '';
    for (const [k, l] of KEY_PEOPLE) if (isNew && kp[k] === 'new') { const x = nu[k] || {}; if (!USERNAME_RX.test(String(x.username || '').trim().toLowerCase())) return Toast.warn(`Skriv e-postadressen til ny ${l.toLowerCase()}.`); if (!String(x.name || '').trim()) return Toast.warn(`Skriv navnet på ny ${l.toLowerCase()}.`); }
    try { await Store.put('airports', a); delete a.bestilling; S.data.airports[id] = S.data.airports[id] || a; u.editing = null; u.draft = null; ensureAirport(); Toast.ok(`${a.name} lagret.`); renderAll(); }
    catch (e) { return Toast.err('Lagring feilet: ' + dbMsg(e)); }
    if (isNew) await applyKeyPeople(id, kp, nu, henv);
  },
  async helpOpen(el) {
    if (!await helpLoad()) return;
    const me = ME(), std = Veiledning.standard();
    S.ui.modal = { kind: 'help', guide: (el && el.dataset.v && Veiledning.guide(el.dataset.v) ? el.dataset.v : std) }; renderModal();
    setTimeout(() => { const h = $('#helpBody'); if (!h) return;
      /* Landingsplassjefen åpner Safety Manager-veiledningen på sitt eget kapittel. */
      const lps = S.ui.modal.guide === 'sm' && me && me.role === 'mgmt' && (me.funcs || []).includes('lpsjef') && !isSmUser(me) ? h.querySelector('[data-kap="landingsplassjef"]') : null;
      if (lps) lps.scrollIntoView({ block: 'start' }); else h.scrollTop = 0; const c = $('#helpSok'); c && c.focus(); }, 0); },
  helpPick(el) { Actions.helpOpen(el); },
  veilGaTil(el, ev) {
    ev && ev.preventDefault && ev.preventDefault();
    const m = S.ui.modal; if (!m || m.kind !== 'help') return;
    if (m.guide !== el.dataset.g) { m.guide = el.dataset.g; renderModal(); }
    const sok = $('#helpSok'); if (sok && sok.value) { sok.value = ''; }
    const tr = $('#helpTreff'), body = $('#helpBody'); if (tr) tr.hidden = true; if (body) body.hidden = false;
    setTimeout(() => { const k = $('#' + Veiledning.kapId(el.dataset.g, el.dataset.kap)); if (!k) return; k.scrollIntoView({ block: 'start' }); k.classList.add('veil-fokus'); setTimeout(() => k.classList.remove('veil-fokus'), 1600); const h = k.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }, 0); },
  veilVideo(el) { Veiledning.spill(el, id => Store.veiledningVideo(id)); },
  helpPrint() { const m = S.ui.modal; if (!m || m.kind !== 'help') return; const g = Veiledning.guide(m.guide); if (!g) return; const w = window.open('', '_blank'); if (!w) { Toast.err('Nettleseren blokkerte utskriftsvinduet.'); return; }
    w.document.write(`<!doctype html><html lang="${g.id === 'bruker-en' ? 'en' : 'nb'}"><head><meta charset="utf-8"><title>${esc(g.tittel)}</title><style>body{font-family:Segoe UI,Arial,sans-serif;font-size:11pt;line-height:1.45;max-width:820px;margin:24px auto;padding:0 16px;color:#0B1626}h1{font-size:20pt;border-bottom:2px solid #0B1626;padding-bottom:6px}h2{font-size:14pt;margin-top:18pt}h3{font-size:12pt}table{border-collapse:collapse;width:100%;font-size:10pt;margin:8px 0}th,td{border:1px solid #c9d0d8;padding:4px 6px;vertical-align:top;text-align:left}th{background:#e8ecef}code{background:#eef1f4;padding:0 3px}.veil-profil{font-size:8pt;border:1px solid #c9d0d8;border-radius:4px;padding:0 4px;margin-left:6px;font-weight:400}@media print{body{margin:0}}</style></head><body><img src="${LOGO_LYS}" alt="LuBaS" style="height:40pt;width:auto"><h1>${esc(g.tittel)}</h1><p><i>LuBaS-portalen ${esc(VER)}</i></p>${Veiledning.html(g.id, { utskrift: true, visProfil: ME() && ME().role === 'admin' })}</body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 300); },
  feedbackOpen() { S.ui.modal = { kind: 'feedback', draft: { kind: 'feil', text: '' } }; renderModal(); setTimeout(() => { const t = $('#fbText'); t && t.focus(); }, 0); },
  async feedbackSend() {
    const m = S.ui.modal; if (!m || m.kind !== 'feedback') return; const d = m.draft, me = ME() || {}, a = curAirport();
    const to = fbTarget(d.kind);
    const f = { id: uid('fb'), at: nowIso(), kind: d.kind || 'feil', text: d.text.trim(), page: pageLabel(), hash: location.hash, airport: a ? a.name : '', airportId: a ? a.id : '', by: me.name || me.username || '', userId: me.id || '', role: ROLE_LABEL[me.role] || me.role || '', version: VER, status: 'ny', to };
    try { await Store.feedbackAdd(f); S.ui.modal = null; renderModal(); Toast.ok(to === 'sm' ? 'Takk! Forslaget er sendt til Safety Manager.' : 'Takk! Tilbakemeldingen er sendt til Driftsadministrator.'); } catch (e) { Toast.err(dbMsg(e)); }
  },
  feedbackFilter(el) { S.ui.feedback.filter = el.dataset.v; renderMain(); },
  feedbackHandle(el) { const f = (S.feedback || []).find(x => x.id === el.dataset.id); if (!f) return; S.ui.modal = { kind: 'feedbackHandle', id: f.id, answer: f.answer || '' }; renderModal(); setTimeout(() => { const t = $('#fbAnswer'); t && t.focus(); }, 0); },
  async feedbackDecide(el) {
    const m = S.ui.modal; if (!m || m.kind !== 'feedbackHandle') return; const me = ME() || {}, act = el.dataset.v, f = (S.feedback || []).find(x => x.id === m.id); if (!f) return;
    const answer = (m.answer || '').trim();
    if (act === 'forward' && !answer) return Toast.warn('Skriv en kort begrunnelse før du sender videre.');
    const patch = act === 'forward' ? { to: 'master', status: 'ny', forwardedAt: nowIso(), forwardedBy: me.name || me.username || '', forwardedById: me.id || '', forwardNote: answer }
      : { status: act === 'reject' ? 'avvist' : 'behandlet', doneAt: nowIso(), doneBy: me.username || '', answer };
    try { await Store.feedbackSet(f.id, patch); Object.assign(f, patch); S.ui.modal = null; renderModal(); Toast.ok(act === 'forward' ? 'Sendt videre til Driftsadministrator.' : act === 'reject' ? 'Forslaget er avvist.' : 'Merket som behandlet.'); renderAll(); } catch (e) { Toast.err(dbMsg(e)); }
  },
  feedbackReload() { S.ui.feedback.at = 0; loadFeedback(); },
  async feedbackDone(el) { try { await Store.feedbackSet(el.dataset.id, { status: 'behandlet', doneAt: nowIso(), doneBy: (ME() || {}).username || '' }); const f = (S.feedback || []).find(x => x.id === el.dataset.id); if (f) f.status = 'behandlet'; renderAll(); } catch (e) { Toast.err(dbMsg(e)); } },
  feedbackCsv() { offerDownload(`tilbakemeldinger-${lppDay()}.csv`, feedbackCsv(), 'text/csv;charset=utf-8'); },
  compareReload() { S.ui.compare.at = 0; loadCompare(); renderMain(); },
  apAskDel(el) { S.ui.airports.confirmDel = el.dataset.id; renderMain(); },
  apCancelDel() { S.ui.airports.confirmDel = null; renderMain(); },
  async apArchive(el) { const a = S.data.airports[el.dataset.id]; if (!a) return; const me = ME(); const next = { ...a, archived: nowIso(), archivedBy: me ? (me.name || me.username) : '' };
    try { await Store.put('airports', next); S.data.airports[a.id] = next; S.ui.airports.confirmDel = null; ensureAirport(); Toast.ok(`${a.name} er arkivert.`); renderAll(); } catch (e) { Toast.err('Arkivering feilet: ' + dbMsg(e)); } },
  async apRestore(el) { const a = S.data.airports[el.dataset.id]; if (!a) return; const { archived, archivedBy, ...next } = a;
    try { await Store.put('airports', next); S.data.airports[a.id] = next; ensureAirport(); Toast.ok(`${a.name} er gjenopprettet.`); renderAll(); } catch (e) { Toast.err('Gjenoppretting feilet: ' + dbMsg(e)); } },
  async apDelete(el) { const id = el.dataset.id; try { await Store.del('airports', id); delete S.data.airports[id]; S.ui.airports.confirmDel = null; ensureAirport(); Toast.ok('Flyplassen er slettet.'); renderAll(); } catch (e) { Toast.err('Sletting feilet: ' + dbMsg(e)); } },
  /* Personvern (1.22.0): innsyn for én person, og anonymisering når en person har sluttet. Serveren avgjør hva som er med. */
  async personData(el) { try { const d = await Api.call('personData', { id: el.dataset.id }); offerDownload('LuBaS-personopplysninger-' + fsName((d.bruker && d.bruker.name) || el.dataset.id) + '.json', JSON.stringify(d, null, 2), 'application/json'); Toast.ok('Personopplysningene er lastet ned.'); } catch (err) { Toast.err(dbMsg(err)); } },
  userAnonAsk(el) { S.ui.users.confirmAnon = el.dataset.id; S.ui.users.confirmDel = null; renderMain(); setTimeout(() => { const i = document.getElementById('anon-' + el.dataset.id); i && i.focus(); }, 0); },
  userAnonCancel() { S.ui.users.confirmAnon = null; renderMain(); },
  async userAnon(el) {
    const id = el.dataset.id, v = ((document.getElementById('anon-' + id) || {}).value || '').trim();
    if (v !== 'ANONYMISER') return Toast.warn('Skriv ANONYMISER for å bekrefte.');
    try { const r = await Api.call('personAnonymize', { id, confirm: v }); S.ui.users.confirmAnon = null; Toast.ok(`Brukeren er anonymisert. ${r.endret} forekomster av navnet er byttet ut. Sikkerhetskopi: ${r.kopi}.`); await loadUsers(); } catch (err) { Toast.err(dbMsg(err)); }
    renderMain();
  },
  async myData(el, e) { if (e && e.preventDefault) e.preventDefault(); try { const d = await Api.call('myData'); const b = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }), u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = 'LuBaS-mine-data.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); Toast.ok('Dataene dine er lastet ned.'); } catch (err) { Toast.err(dbMsg(err)); } },
  testdataAsk() { S.ui.settings.tdAsk = true; S.ui.settings.tdTxt = ''; renderMain(); },
  testdataCancel() { S.ui.settings.tdAsk = false; renderMain(); },
  async testdataGo() { const u = S.ui.settings; if ((u.tdTxt || '').trim() !== 'SLETT TESTDATA') return Toast.warn('Skriv SLETT TESTDATA for å bekrefte.');
    try { const r = await Api.call('testdataDelete', { confirm: 'SLETT TESTDATA' }); u.tdAsk = false; u.testdata = { open: false }; u.tdDone = `Testdataene er slettet. Sikkerhetskopien heter ${r.kopi}.`; location.reload(); } catch (e) { Toast.err(dbMsg(e)); } },
  async bslToggle() { const on = !bslOn(); try { const r = await Api.call('bslSet', { on }); S.data.meta.bsl = { id: 'bsl', paa: !!r.paa }; Toast.ok(r.paa ? 'BSL er slått på.' : 'BSL er slått av.'); renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  async testdataKeep() { try { await Api.call('testdataKeep'); S.ui.settings.testdata = { open: false }; Toast.ok('Dataene beholdes.'); renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  async postsRebuild() { try { const r = await Api.call('postsRebuild'); Toast.ok(r.flyttet ? `${r.flyttet} av ${r.plasser} landingsplasser er flyttet til egne tabeller.` : `Alle ${r.plasser} landingsplasser ligger i egne tabeller.`); } catch (e) { Toast.err(dbMsg(e)); } },
  logoPick(el) {
    const v = el.dataset.v, inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png';
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return;
      if (f.type !== 'image/png') return Toast.warn('Bare PNG kan brukes.');
      if (f.size > 512000) return Toast.warn('Filen er for stor. Største størrelse er 500 kB.');
      const r = new FileReader(); r.onload = () => Actions.logoSend(v, String(r.result)); r.readAsDataURL(f); };
    inp.click();
  },
  async logoSend(v, data) { try { applyLogo(await Api.call('logoPut', { variant: v, data })); Toast.ok('Logoen er byttet.'); renderAll(); } catch (e) { Toast.err(dbMsg(e)); } },
  async logoReset() { try { applyLogo(await Api.call('logoReset')); Toast.ok('LuBaS-logoen er tilbake.'); renderAll(); } catch (e) { Toast.err(dbMsg(e)); } },
  async mailTest() { const u = S.ui.settings; try { const r = await Api.call('mailTest'); u.mailRes = { ok: true, txt: `Testmeldingen er sendt til ${r.til}. Sjekk innboksen og søppelpost.` }; } catch (e) { u.mailRes = { ok: false, txt: dbMsg(e) }; } renderMain(); },
  async logVerify() { const u = S.ui.settings; try { const r = await Api.call('logVerify');
    u.logRes = r.ok ? { ok: true, txt: `Loggen er hel. ${r.linjer} linjer er sjekket${r.fra ? ' fra ' + r.fra : ''}.` } : { ok: false, txt: `Loggen er brutt ved linje ${r.brudd ? r.brudd.nr : "?"}${r.brudd && r.brudd.at ? " (" + r.brudd.at + ")" : ""}. Noen kan ha endret eller slettet linjer i databasen. Ta kontakt med systemeier.` }; }
    catch (e) { u.logRes = { ok: false, txt: dbMsg(e) }; } renderMain(); },
  async copyMail() { const u = S.ui.settings; try { u.copy = await Api.call('copyMail', { email: u.copyMail ?? (u.copy && u.copy.epost) ?? '', password: u.copyPw || '' }); u.copyPw = ''; u.copyMail = null; u.copyRes = { ok: true, txt: 'E-postadressen er lagret.' }; } catch (e) { u.copyRes = { ok: false, txt: dbMsg(e) }; } renderMain(); },
  async copyKey() { const u = S.ui.settings;
    try { const r = await Api.call('copyKey', { password: u.copyPw || '' }); u.copyPw = ''; u.copy = r.status; await offerDownload(r.navn, r.fil, 'text/plain');
      u.copyKeyDone = `Kopinøkkelen er lastet ned som ${r.navn}. Lagre filen på PC-en og på en minnepinne. Uten filen kan ingen åpne kopiene, og den kan ikke lastes ned igjen.`; u.copyRes = null; }
    catch (e) { u.copyRes = { ok: false, txt: dbMsg(e) }; } renderMain(); },
  async copyNow(el) { const u = S.ui.settings; el.disabled = true; el.textContent = 'Lager kopien …';
    try { u.copy = await Api.call('copyNow'); const s = u.copy.siste || {}; u.copyRes = s.ok ? { ok: true, txt: `Kopien er ${s.status}. Sjekk innboksen til ${u.copy.epost}.` } : { ok: false, txt: s.feil || 'Kopien ble ikke sendt.' }; }
    catch (e) { u.copyRes = { ok: false, txt: dbMsg(e) }; } renderMain(); },
  async logAnchor() { const u = S.ui.settings; try { const r = await Api.call('logAnchor', { nr: Number(u.ankNr || 0), hash: String(u.ankHash || '').trim() });
    u.ankRes = !r.funnet ? { ok: false, txt: 'Linjen finnes ikke i loggen lenger. Loggen kan være endret. Ta kontakt med systemeier.' } : !r.lik ? { ok: false, txt: 'Kontrollsummen stemmer ikke. Sjekk at du skrev den riktig. Stemmer den med e-posten, kan loggen være endret. Ta kontakt med systemeier.' } : r.kjede && r.kjede.ok ? { ok: true, txt: 'Kontrollsummen stemmer, og loggen er hel.' } : { ok: false, txt: 'Kontrollsummen stemmer, men loggen er brutt senere. Ta kontakt med systemeier.' }; }
    catch (e) { u.ankRes = { ok: false, txt: dbMsg(e) }; } renderMain(); },
  async kundeDriftOppdater() { await kundeDriftKjor('kundeDriftOppdater', 'Oppdaterer kundene etter tur. Det kan ta noen minutter.'); },
  async kundeDriftKopi() { await kundeDriftKjor('kundeDriftKopi', 'Tar kopi av kundene etter tur.'); },
  kundeDriftLes() { const u = S.ui.settings; u.drift = null; u.driftRes = null; renderMain(); },
  async backupNow() { const u = S.ui.settings; try { const n = (await Api.call('backupNow')).name; u.backups = null; u.backupDone = `Kopien ${n} er lagret.`; renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  railToggle(el) { const R = S.ui.rail, g = el.dataset.g; R[g] = el.getAttribute('aria-expanded') !== 'true'; renderRail(); },
  smsGo(el) { const w = SmsHost.win(); if (w && w.LPP_go) w.LPP_go(el.dataset.v); },
  mineOpen(el) { if (!curAirport() || curAirport().id !== el.dataset.id) { selectAirport(el.dataset.id); S.ui.rail.ap = el.dataset.id; S.ui.rail.lp = true; } SmsHost.view = 'oversikt'; const w = SmsHost.win(); if (S.view === 'sms' && w && w.LPP_go) w.LPP_go('oversikt'); else go('sms'); },
  smsMasterGo(el) { SmsHost.mview = el.dataset.v; if (S.view === 'smsinnst' && SmsHost.aid === '__master') { const w = SmsHost.win(); if (w && w.LPP_go) w.LPP_go(el.dataset.v); renderRail(); } else go('smsinnst'); },
  adsNew() { S.ui.ads.form = { type: adsTypes()[0], dept: Ads.manager() ? '' : Ads.leads()[0], owner: Ads.manager() ? 'smgr' : 'dept', review: lppDay((365)), v: '1.0', readReq: false, readDepts: [] }; S.ui.ads.file = null; renderMain(); },
  adsCancel() { S.ui.ads.form = null; S.ui.ads.file = null; renderMain(); },
  adsIntroAdd(el) { const f = S.ui.ads.form, k = el.dataset.k; (f.intro = f.intro || []).push({ id: 'in' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind: k, title: '', n: { insp: 1, check: 30, drill: 30, req: 12, board: 3 }[k], link: '', dept: k === 'board' ? '' : (f.dept || '') }); renderMain(); },
  adsIntroDel(el) { S.ui.ads.form.intro.splice(+el.dataset.i, 1); renderMain(); },
  async adsApprove(el) { const d = clone(Ads.docs().find(x => x.id === el.dataset.id)), v = Ads.pending(d), me = ME(); if (!v || !Ads.canApprove(d)) return;
    if (adsAuthWait(v)) { const a = String(S.ui.ads.authAppr || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(a)) return Toast.err('Skriv datoen myndigheten godkjente endringen. Den kan ikke gjelde før det (ADR.OR.E.005(e)(1)).'); if (a > adsToday()) return Toast.err('Datoen for godkjenningen kan ikke være frem i tid.'); v.authAppr = a; S.ui.ads.authAppr = ''; }
    v.status = 'Godkjent'; v.approved = { by: me ? me.id : '', byName: me ? (me.name || me.username) : '', at: nowIso() }; if (v.review) { d.review = v.review; delete v.review; } d.updatedAt = nowIso();
    try { await Ads.save(d, `${d.title} versjon ${v.v} er godkjent og gjelder nå.`); await Ads.introApply(d); } catch (e) { Toast.err(dbMsg(e)); } },
  adsRejectAsk(el) { S.ui.ads.rej = el.dataset.id; S.ui.ads.rejNote = ''; renderMain(); },
  adsRejectNo() { S.ui.ads.rej = null; renderMain(); },
  async adsReject(el) { const note = String(S.ui.ads.rejNote || '').trim(); if (!note) return Toast.err('Skriv hvorfor versjonen avvises.');
    const d = clone(Ads.docs().find(x => x.id === el.dataset.id)), v = Ads.pending(d), me = ME(); if (!v || !Ads.canApprove(d)) return;
    v.status = 'Avvist'; v.rejected = { by: me ? me.id : '', byName: me ? (me.name || me.username) : '', at: nowIso(), note }; S.ui.ads.rej = null;
    try { await Ads.save(d, `${d.title} versjon ${v.v} er avvist. ${v.byName || 'Den som lastet opp'} ser grunnen i dokumentet.`); } catch (e) { Toast.err(dbMsg(e)); } },
  adsToggle(el) { S.ui.ads.open = S.ui.ads.open === el.dataset.id ? null : el.dataset.id; renderMain(); },
  adsJump(el) { S.ui.ads.open = el.dataset.id; renderMain(); const n = document.getElementById('ads-' + el.dataset.id); if (n) n.scrollIntoView({ block: 'center' }); },
  adsReadDept(el) { const f = S.ui.ads.form, v = el.dataset.v; f.readDepts = (f.readDepts || []).includes(v) ? f.readDepts.filter(x => x !== v) : [...(f.readDepts || []), v]; renderMain(); },
  adsEdit(el) { const d = Ads.docs().find(x => x.id === el.dataset.id); S.ui.ads.form = { id: d.id, title: d.title, type: d.type, dept: d.dept, owner: adsOwner(d.owner), review: d.review, readReq: !!d.readReq, readDepts: [...(d.readDepts || [])], intro: clone(d.intro || []) }; renderMain(); window.scrollTo({ top: 0 }); },
  adsNewVer(el) { const d = Ads.docs().find(x => x.id === el.dataset.id), v = Ads.cur(d); const n = v ? String(v.v).replace(/(\d+)(?!.*\d)/, m => String(+m + 1)) : '1.0'; S.ui.ads.form = { id: d.id, mode: 'ver', v: n, review: d.review, note: '' }; S.ui.ads.file = null; renderMain(); window.scrollTo({ top: 0 }); },
  async adsSave() {
    const f = S.ui.ads.form, file = S.ui.ads.file, me = ME(), by = me ? me.id : '', byName = me ? (me.name || me.username) : '';
    try {
      const isText = f.src === 'text', text = String(f.text || '').trim();
      if (isText && !text) return Toast.err('Skriv teksten til dokumentet, eller velg «Last opp fil».');
      const textReview = () => lppDay((adsTextDays()));
      if (f.mode === 'ver') { if (!isText && !file) return Toast.err('Velg filen for den nye versjonen.'); const d0 = Ads.docs().find(x => x.id === f.id), am = !!d0 && Ads.amDoc(d0);
        if (am && (!f.auth || !f.authSent)) return Toast.err('Velg om endringen krever forhåndsgodkjenning eller bare varsling, og skriv når den er sendt til myndigheten (ADR.OR.E.005(e)).');
        if (am && f.authSent > adsToday()) return Toast.err('Datoen den er sendt til myndigheten, kan ikke være frem i tid.');
        const d = clone(d0); const fr = isText ? null : await Store.filePut(Ads.aid, file);
        const nv = { id: 'v' + Date.now().toString(36), v: f.v || String((d.versions || []).length + 1), date: adsToday(), note: f.note || '', by, byName, ...(isText ? { text } : { file: fr }), ...(am ? { auth: f.auth, authSent: f.authSent, urgent: !!f.urgent } : {}) }, ok = adsStamp(d, nv, me);
        d.versions = [...(d.versions || []).map(x => x.status === 'Til godkjenning' ? { ...x, status: 'Erstattet' } : x), nv]; if (ok) d.review = isText ? textReview() : (f.review || d.review); else nv.review = isText ? textReview() : (f.review || d.review); d.updatedAt = nowIso();
        S.ui.ads.form = null; S.ui.ads.file = null; S.ui.ads.open = d.id; await Ads.save(d, ok ? `Ny versjon av ${d.title} er lastet opp og gjelder nå.` : `Ny versjon av ${d.title} er sendt til godkjenning (${Ads.approverName(d)}).`); return ok ? Ads.introApply(d) : null; }
      if (!String(f.title || '').trim()) return Toast.err('Skriv en tittel.');
      if (!f.id) { if (!isText && !file) return Toast.err('Velg filen som skal lastes opp.'); const fr = isText ? null : await Store.filePut(Ads.aid, file);
        const d = { id: 'doc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: f.title.trim(), type: f.type, dept: f.dept || '', owner: f.owner, review: f.review || '', readReq: !!f.readReq, readDepts: f.readReq ? f.readDepts || [] : [], reads: {}, createdAt: nowIso(), updatedAt: nowIso(), ...(f.type === 'Prosedyre' && (f.intro || []).length ? { intro: clone(f.intro) } : {}),
          versions: [{ id: 'v' + Date.now().toString(36), v: f.v || '1.0', date: adsToday(), note: 'Første versjon', by, byName, ...(isText ? { text } : { file: fr }) }] };
        if (isText) d.review = textReview();
        const ok = adsStamp(d, d.versions[0], me);
        S.ui.ads.form = null; S.ui.ads.file = null; await Ads.save(d, !ok ? `${d.title} er sendt til godkjenning (${Ads.approverName(d)}).` : isText ? `${d.title} er lagret. Gyldig til ${fmtDate(d.review)}.` : `${d.title} er lastet opp.`); return ok ? Ads.introApply(d) : null; }
      const d = clone(Ads.docs().find(x => x.id === f.id)); Object.assign(d, { title: f.title.trim(), type: f.type, dept: f.dept || '', owner: f.owner, review: f.review || '', readReq: !!f.readReq, readDepts: f.readReq ? f.readDepts || [] : [], updatedAt: nowIso(), ...(f.type === 'Prosedyre' ? { intro: clone(f.intro || []) } : {}) });
      S.ui.ads.form = null; await Ads.save(d, 'Dokumentet er lagret.'); return Ads.introApply(d);
    } catch (e) { Toast.err('Ikke lagret: ' + dbMsg(e)); }
  },
  async adsRead(el) { const d = clone(Ads.docs().find(x => x.id === el.dataset.id)), v = Ads.cur(d), me = ME(); if (!v || !me) return; d.reads = d.reads || {}; d.reads[v.id] = { ...(d.reads[v.id] || {}), [me.id]: adsToday() }; try { await Ads.save(d, 'Registrert som lest og forstått.'); } catch (e) { Toast.err(dbMsg(e)); } },
  adsOpen(el) { const d = Ads.docs().find(x => x.id === el.dataset.id), v = Ads.cur(d); if (v && v.text) { S.ui.ads.open = d.id; renderMain(); return; } Ads.open(d, v); },
  adsOpenV(el) { const d = Ads.docs().find(x => x.id === el.dataset.id), v = (d.versions || []).find(x => x.id === el.dataset.v); if (v && v.text) { S.ui.modal = { kind: 'text', title: `${d.title} · versjon ${v.v}`, text: v.text }; renderModal(); return; } Ads.open(d, v); },
  async adsWithdraw(el) { const d = clone(Ads.docs().find(x => x.id === el.dataset.id)); if (!d) return; const me = ME(); Object.assign(d, { archived: true, archivedAt: nowIso(), archivedBy: me ? (me.name || me.username) : '', updatedAt: nowIso() }); try { await Ads.save(d, `${d.title} er trukket tilbake. Det som er koblet til dokumentet i SMS, blir rødt til ledelsen har tatt stilling.`); } catch (e) { Toast.err(dbMsg(e)); } },
  async adsRestore(el) { const d = clone(Ads.docs().find(x => x.id === el.dataset.id)); if (!d) return; Object.assign(d, { archived: false, archivedAt: '', updatedAt: nowIso() }); try { await Ads.save(d, `${d.title} gjelder igjen.`); } catch (e) { Toast.err(dbMsg(e)); } },
  adsDelAsk(el) { S.ui.ads.confirm = el.dataset.id; renderMain(); },
  adsDelNo() { S.ui.ads.confirm = null; renderMain(); },
  async adsDel(el) { const d = Ads.docs().find(x => x.id === el.dataset.id); S.ui.ads.confirm = null; try { await Ads.save(d, `${d.title} er slettet.`, true); } catch (e) { Toast.err(dbMsg(e)); } },
  async adsTypesSave() { const types = String(S.ui.adsTypes != null ? S.ui.adsTypes : adsTypes().join('\n')).split('\n').map(x => x.trim()).filter(Boolean); const me = ME();
    const textValidDays = Math.max(1, Math.min(3650, parseInt(S.ui.adsTextDays != null ? S.ui.adsTextDays : adsTextDays(), 10) || 7));
    try { const doc = { id: 'admmaster', types, textValidDays, updatedAt: nowIso(), updatedBy: me ? (me.name || me.username) : '' }; await Store.put('meta', doc); S.data.meta.admmaster = doc; S.ui.adsTypes = null; S.ui.adsTextDays = null; Toast.ok('ADM-innstillingene er lagret.'); renderMain(); } catch (e) { Toast.err('Ikke lagret: ' + dbMsg(e)); } },
  infoToggle(el) { const p = document.getElementById(el.getAttribute('aria-controls')); if (!p) return; const open = el.getAttribute('aria-expanded') !== 'true'; infoClose(el); el.setAttribute('aria-expanded', String(open)); p.hidden = !open; },
  hubOpen(el) { selectAirport(el.dataset.id); S.ui.rail.ap = el.dataset.id; S.ui.rail.lp = true; const me = ME(); go(el.dataset.to || 'sms'); },

  /* Innstillinger */

  clearUserAsk() { Object.assign(S.ui.settings, { clearUser: true, clearUserTxt: '', clearUserDone: '' }); renderMain(); },
  clearUserCancel() { S.ui.settings.clearUser = false; renderMain(); },
  async clearUserGo() {
    const u = S.ui.settings; if ((u.clearUserTxt || '').trim() !== 'TØM BRUKERDATA') return Toast.warn('Skriv TØM BRUKERDATA for å bekrefte.');
    u.busy = 'Tømmer brukerdata …'; renderMain();
    try { const r = await Store.clearUserData(); UserOrg.depts = {}; UserOrg.loaded = false; Ads.data = null; Ads.aid = null; SmsHost.unmount(); SmsHost.badge = 0; SmsHost.badgeOver = false;
      u.clearUserDone = `Brukerdata er tømt (${r.moduler} moduldatasett${r.vurderinger != null ? `, ${r.vurderinger} vurderinger` : ''}${r.filer != null ? `, filer for ${r.filer} landingsplasser flyttet` : ''}).${r.backup ? ' Sikkerhetskopi: ' + r.backup : ''}`;
      Toast.ok('Brukerdata er tømt.'); }
    catch (e) { Toast.err('Tømming feilet: ' + dbMsg(e)); }
    finally { u.busy = ''; u.clearUser = false; renderAll(); }
  },
  printReport() { window.print(); },
  closeModal(el, ev) { if (el.dataset.self && ev.target !== el) return; S.ui.modal = null; renderModal(); },
  
};
function selectAirport(id) { S.airportId = id; lsSet('lpp.airport', id); }

const Changes = {
  /* K12: dokumentliste fra tidligere system. Hvert dokument blir et tekstdokument som sier hvor filen ligger. Filen lastes opp som ny versjon etterpå. */
  async adsImport(el) {
    const f = el.files && el.files[0]; el.value = ''; if (!f) return;
    const rows = csvRows(await f.text()); if (rows.length < 2) return Toast.err('Filen har ingen rader under overskriftene.');
    const h = rows[0].map(x => x.toLowerCase()), col = n => h.indexOf(n), iT = col('tittel'); if (iT < 0) return Toast.err('Fant ikke kolonnen Tittel. Overskriftene skal være: Tittel; Type; Versjon; Gyldig til; Plassering');
    const types = adsTypes(), dato = t => { const m = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/.exec(String(t || '').trim()); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}$/.test(String(t || '').trim()) ? String(t).trim() : ''; };
    const get = (r, n) => col(n) >= 0 ? String(r[col(n)] || '').trim() : '';
    const list = rows.slice(1).filter(r => String(r[iT] || '').trim()); if (!list.length) return Toast.err('Ingen rader med tittel.');
    const me = ME(), by = me ? me.id : '', byName = me ? me.name || me.username : ''; let n = 0;
    for (const r of list) { const typ = types.find(t => t.toLowerCase() === get(r, 'type').toLowerCase()) || 'Annet', pl = get(r, 'plassering');
      const text = `Dette dokumentet er lest inn fra dokumentlisten i tidligere system ${fmtDate(adsToday())}.${pl ? ' Filen ligger her: ' + pl + '.' : ''} Last opp filen som ny versjon.`;
      const d = { id: 'doc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: get(r, 'tittel').slice(0, 190), type: typ, dept: '', owner: 'smgr', review: dato(get(r, 'gyldig til')), readReq: false, readDepts: [], reads: {}, createdAt: nowIso(), updatedAt: nowIso(), imported: true,
        versions: [{ id: 'v' + Date.now().toString(36) + n, v: get(r, 'versjon') || '1.0', date: adsToday(), note: 'Lest inn fra tidligere system', by, byName, text }] };
      adsStamp(d, d.versions[0], me); try { await Ads.save(d, null); n++; } catch (e) { Toast.err(`Stoppet etter ${n} dokumenter: ${dbMsg(e)}`); break; } }
    Toast.ok(`${n} dokumenter er lest inn. Last opp filene som ny versjon.`); renderMain();
  },
  apTypeNum() { setTimeout(() => { if (S.view === 'flyplasser') renderMain(); }, 0); },
  apProfile() { const d = S.ui.airports.draft; if (d && !d.easa && d.hvPlasstype) { d.plasstype = d.hvPlasstype; delete d.hvPlasstype; }
    if (d && d.bsl && !d.plasstype) Object.assign(d, { plasstype: 'heli', godkjenning: 'konsesjon', ifr: 'VFR', fatoTlof: 'samlet', flytyper: d.flytyper || [] }); renderMain(); },
  adsSrc(el) { S.ui.ads.form.src = el.value; renderMain(); },
  feedbackKind(el) { const m = S.ui.modal; if (m && m.kind === 'feedback') { m.draft.kind = el.value; renderModal(); } },
  userRole(el) { const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id); const d = u.drafts[x.id] || (u.drafts[x.id] = userDraft(x)); d.role = el.value; renderMain(); },
  userFormRole() { renderMain(); },
  userNewKunde(el) { S.ui.users.form.kunde = el.value; },
  userKunde(el) { const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id); const d = u.drafts[x.id] || (u.drafts[x.id] = userDraft(x)); d.kunde = el.value; renderMain(); },
  adsFilter() { renderMain(); },
  adsFile(el) { S.ui.ads.file = el.files && el.files[0] || null; },
  async userFull(el) { const x = (S.ui.users.list || []).find(y => y.id === el.dataset.id); if (!x) return; const f = { ...(x.full || {}) }; if (el.dataset.k === 'on') f.on = el.checked; else f[el.dataset.k] = el.value; try { const j = await UserSvc.update(x.id, { full: f }); S.ui.users.list = S.ui.users.list.map(y => y.id === x.id ? j.user : y); Toast.ok(f.on ? 'Full SMS-meny lagret.' : 'Full SMS-meny fjernet.'); await refreshStaff(); renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  auditFilter(el) { S.ui.audit = S.ui.audit || { user: '', action: '' }; S.ui.audit[el.dataset.k] = el.value; renderMain(); },
  async userDept(el) { try { await UserOrg.move(el.dataset.id, el.dataset.a, el.value); Toast.ok('Avdeling lagret.'); renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  userNewDept(el) { const f = S.ui.users.form; f.org = f.org || {}; f.org[el.dataset.a] = { dept: el.value, roles: [], comp: (f.org[el.dataset.a] || {}).comp || {}, basis: (f.org[el.dataset.a] || {}).basis || '' }; renderMain(); },
  userNewComp(el) { const f = S.ui.users.form; f.org = f.org || {}; const o = f.org[el.dataset.a] || (f.org[el.dataset.a] = {}); o.comp = o.comp || {}; const e = o.comp[el.dataset.q] || (o.comp[el.dataset.q] = {}); e[el.dataset.f] = el.value; },
  userNewCompBasis(el) { const f = S.ui.users.form; f.org = f.org || {}; const o = f.org[el.dataset.a] || (f.org[el.dataset.a] = {}); o.basis = el.value; },
  userPick(el) { const u = S.ui.users, id = el.dataset.id; u.picked = el.checked ? [...new Set([...(u.picked || []), id])] : (u.picked || []).filter(x => x !== id); renderMain(); },
  userRowsAid(el) { S.ui.users.rowsAid = el.value; renderMain(); },
  userRowsChk() { userRowsRefresh(); },
  orgAid(el) { S.ui.users.orgAid = el.value; renderAll(); },
  apKey(el) { const d = S.ui.airports.draft, k = el.dataset.k; (d.keyPeople = d.keyPeople || {})[k] = el.value; if (el.value === 'new') { d.newUsers = d.newUsers || {}; d.newUsers[k] = d.newUsers[k] || { username: '', name: '' }; } renderMain(); const i = $('#apNewU-' + k); i && i.focus(); },
  selectAirport(el) { selectAirport(el.value); renderAll(); },
  compareInd(el) { S.ui.compare.ind = el.value; renderMain(); }
};
const Inputs = {
  adsFilter() { renderMain(); },
  usersSearch(el) { S.ui.users.q = el.value; const t = document.querySelector('[data-input="usersSearch"]'); const pos = t ? t.selectionStart : null; renderMain(); const t2 = document.querySelector('[data-input="usersSearch"]'); if (t2) { t2.focus(); if (pos != null) t2.setSelectionRange(pos, pos); } },
  userRows() { userRowsRefresh(); },
  veilSok(el) { const q = el.value.trim(), tr = $('#helpTreff'), body = $('#helpBody'); if (!tr || !body) return; tr.hidden = !q; body.hidden = !!q; if (q) tr.innerHTML = helpTreffHtml(q); },
  feedbackText(el) { const b = document.querySelector('[data-act="feedbackSend"]'); if (b) b.disabled = el.value.trim().length < 3; },
  feedbackAnswer(el) { const m = S.ui.modal; if (m && m.kind === 'feedbackHandle') m.answer = el.value; },
  
};

/* Hendelser */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = Actions[el.dataset.act]; if (!fn) return;
  /* Bakgrunnen i dialoger lukker bare ved klikk direkte på den; klikk inni (f.eks. avkrysningsbokser) skal virke normalt. */
  if (el.dataset.self && e.target !== el) return;
  if (el.tagName !== 'A') e.preventDefault();
  fn(el, e);
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.bind && el.type !== 'checkbox' && el.type !== 'radio') setPath(S, el.dataset.bind, el.value);
  if (el.dataset.input && Inputs[el.dataset.input]) Inputs[el.dataset.input](el, e);
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.bind) { if (el.type === 'checkbox') setPath(S, el.dataset.bind, el.checked); else if (el.type === 'radio') { if (el.checked) setPath(S, el.dataset.bind, el.value); } else setPath(S, el.dataset.bind, el.value); }
  if (el.dataset.change && Changes[el.dataset.change]) Changes[el.dataset.change](el, e);
});
document.addEventListener('submit', e => { const k = e.target.dataset.submit; if (k && GateForms[k]) { e.preventDefault(); GateForms[k](e.target); } });
/* Skjemaene på innloggingssidene. Knappen sperres mens passordet sjekkes. */
const GateForms = {
  async run(form, fn) { const b = form.querySelector('[type=submit]'); if (b) { if (b.disabled) return; b.disabled = true; b.textContent = 'Vent …'; } try { await fn(); } catch (e) { WebGate.login(dbMsg(e)); } },
};
document.addEventListener('keydown', e => {
  /* 1.97.0: Ctrl+K (Cmd+K) åpner hurtigsøket i SMS også når markøren står i portalen rundt. */
  if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 'k' && S.view === 'sms') { const w = SmsHost.win(); if (w && w.LPP_search) { e.preventDefault(); w.focus(); w.LPP_search(); return; } }
  if (e.key === 'Escape') { const b = document.querySelector('.info-btn[aria-expanded="true"]'); if (b) { infoClose(); b.focus(); return; } }
  if (e.key === 'Escape' && S.ui.modal) { S.ui.modal = null; renderModal(); }
});
window.addEventListener('hashchange', () => { if (!AUTHUSER) return; const h = location.hash.slice(1); if (ROUTES[h]) { if (!routeOk(h)) { location.hash = homeView(); return; } S.view = h; window.scrollTo(0, 0); renderAll(); } });

/* ---------- 13. Oppstart: web.js starter portalen (WebGate). ---------- */
