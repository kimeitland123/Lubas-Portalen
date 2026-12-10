'use strict';
/* =====================================================================
   LuBaS-portalen – sikkerhetsstyring (SMS) for landingsplasser, med dokumentasjonen som en del av SMS.
   Énfilsversjon for lukket nett: all lagring i fellesmappen brukeren velger. Ingen nettverkskall, ingen KI-tjeneste.
   Utviklet ved bruk av kunstig intelligens (Claude) og kvalitetssikret av systemeier.
   Deler: 1 Util · 2 Faste lister · 4 Lagring (fellesmappe, brukere, innlogging) · SMS-rammen · Visninger · Hendelser · Oppstart
   ===================================================================== */

/* ---------- 1. Util ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const nowIso = () => new Date().toISOString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtDate = iso => { if (!iso) return '–'; const d = new Date(iso); return isNaN(d) ? '–' : d.toLocaleDateString('nb-NO', { day: '2-digit', month: 'short', year: 'numeric' }); };
/* Ingen nettleserlagring: det eneste lageret er fellesmappen. Småvalg (landingsplass, språk) lever bare i minnet til siden lukkes. */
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
/* v.19: antall aktive Master Admin. Under 2 gir varsel om å lage en reserve (glemt passord kan bare nullstilles av en annen Master Admin). */
let ADMIN_N = 0;
const reserveWarn = () => S.role.canAdmin && ADMIN_N > 0 && ADMIN_N < 2 ? `<section class="card p-4 mb-4 flex flex-wrap items-center justify-between gap-3" style="border-color:rgb(var(--warn))"><span class="text-sm"><b>Bare én Master Admin.</b> Glemmer du passordet, kan ingen sette et nytt. Opprett en reserve-Master Admin under Brukere og organisasjon, og oppbevar innloggingen etter rutinen for passord på stedet. Se Veiledning → Master Admin → Reserve og glemt passord.</span><a class="btn btn-sm" href="#brukere">Brukere og organisasjon</a></section>` : '';
/* Revisjonsloggen føres på serveren. Nettleseren leser den bare (Master Admin). */
const AuditLog = {
  add() { return Promise.resolve(); },
  list(n) { return Api.call('logList', { limit: n || 100 }); }
};
/* Funksjoner (nominerte roller) gis i tillegg til tilgangsrollen. Safety Manager er tilgangsrollen «sm». */
const FUNC_LABEL = { smgr: 'Safety Manager', lpsjef: 'Landingsplassjef', opsjef: 'Landingsplassoperativ sjef', am: 'Accountable manager', cmm: 'Compliance monitoring manager' };
/* Accountable manager og compliance monitoring manager finnes bare på EASA-sertifiserte landingsplasser. */
const EASA_FUNCS = ['am', 'cmm'];
const anyEasa = () => Object.values(S.data.airports || {}).some(a => a.easa || a.type === 'Sivil' || a.type === 'Kombinert');
const funcEntries = sel => Object.entries(FUNC_LABEL).filter(([k]) => !EASA_FUNCS.includes(k) || anyEasa() || (sel || []).includes(k));
/* Rollen «sm» heter nå Lokal administrator, og Safety Manager er en funksjon. Brukere fra før endringen (uten fv) som hadde rollen, får funksjonen. */
const effFuncs = u => !u ? [] : (!u.fv && u.role === 'sm' ? [...(u.funcs || []), 'smgr'] : (u.funcs || []));
/* v78: tilgangen «lokal administrator» finnes ikke lenger. Safety Manager (funksjonen smgr, eller stedfortrederen i perioden) har oppgavene.
   «Full SMS-meny» (u.full = {on, from, to}) gis av Safety Manager og gir det samme i SMS, men ikke tilganger, deaktivering og sletting. */
const inPeriod = p => { const t = lppDay(); return !p || ((!p.from || p.from <= t) && (!p.to || p.to >= t)); };
const hasFull = u => !!u && !!u.full && u.full.on !== false && inPeriod(u.full);
/* Stedfortreder for Safety Manager (satt under Avdelinger og roller, med periode) har Safety Managers rettigheter i perioden, også i portalen. */
const smDepNow = u => { try { return !!u && (u.airportIds || []).some(aid => { const a = S.data.airports[aid], mc = a && ModCache.get(a), st = mc && mc.sms; if (!st) return false; const per = (st.deputiesP || {}).smgr || {}; return (st.deputies || {}).smgr === u.id && inPeriod(per); }); } catch { return false; } };
const isSmUser = u => !!u && ((u.role === 'admin' && MA_AS_SM) || (u.role !== 'admin' && (effFuncs(u).includes('smgr') || smDepNow(u))));
const isMgmt = u => !!u && (u.role === 'mgmt' || effFuncs(u).length > 0);
/* Avdelinger brukeren leder (eller er stedfortreder for nå) på landingsplassen, fra SMS-dataene i ModCache. */
function ledDeptsOf(u, aid) { const a = S.data.airports[aid]; const mc = a && ModCache.get(a); const L = (typeof UserOrg !== 'undefined' && UserOrg.depts && UserOrg.depts[aid]) || (mc && mc.sms && Array.isArray(mc.sms.depts) ? mc.sms.depts : []); const t = lppDay(); return L.filter(d => !d.mgmt && (d.leader === u.id || (d.deputy === u.id && (!d.deputyFrom || d.deputyFrom <= t) && (!d.deputyTo || d.deputyTo >= t)))); }
const isLeader = u => !!u && (u.airportIds || []).some(a => ledDeptsOf(u, a).length);
/* Kan sette opp organisasjonen på alle avdelinger: ledelsen og de med full SMS-meny. */
const orgAll = u => !!u && (u.role === 'admin' || isMgmt(u) || hasFull(u));
/* v.09: Master Admin har alle rettighetene til Safety Manager på alle landingsplassene fram til v.1.0. Settes til false i v.1.0. */
const MA_AS_SM = false; /* v.17: Master Admin har ikke lenger Safety Managers rettigheter (firøyneprinsippet) */
const cleanFuncs = (role, f) => role !== 'mgmt' ? [] : [...new Set((Array.isArray(f) ? f : []).filter(x => FUNC_LABEL[x]))];
const myFuncs = () => { const me = ME(); return !me ? [] : me.role === 'admin' && MA_AS_SM ? ['smgr'] : cleanFuncs(me.role, me.funcs); };
/* Hvem kan endre: SMS og dokumentasjonen alle unntatt lesetilgang og MLFM. Master Admin endrer ikke SMS (firøyneprinsippet). */
function modCanEdit(mod, role, funcs) { if (role === 'reader' || role === 'mlfm') return false; if (mod === 'sms') return role !== 'admin' || MA_AS_SM; /* Master Admin er systemeier og endrer ikke SMS på landingsplassene */ return true; }
/* Safety Manager per landingsplass (navn), til visning på landingsplassene. */
function staffOf(users) {
  const out = {}; Object.values(users || {}).filter(u => !u.disabled && u.role !== 'admin' && u.role !== 'mlfm').forEach(u => (u.airportIds || []).forEach(a => { (out[a] = out[a] || []).push({ id: u.id, name: u.name || u.username, username: u.username || '', role: u.role, funcs: cleanFuncs(u.role, effFuncs(u)), full: hasFull(u) }); }));
  return out;
}
function smContacts(users) {
  const out = {}; Object.values(users || {}).filter(u => effFuncs(u).includes('smgr') && !u.disabled).forEach(u => (u.airportIds || []).forEach(a => { (out[a] = out[a] || []).push(u.name || u.username); }));
  return out;
}
/* Brukeradministrasjonen går mot serveren (ServerUsers i web.js). */
let UserSvc = null;
const ME = () => AUTHUSER || null;
/* Safety Manager administrerer brukere på egne landingsplasser: kan gi rollene Safety Manager, Landingsplassbruker og Lesetilgang,
   og bare tilgang til landingsplasser han selv har. Master Admin administrerer alle. */
const UserScope = {
  within: (me, ids) => Array.isArray(ids) && ids.length > 0 && ids.every(a => (me.airportIds || []).includes(a)),
  /* v78: Safety Manager eier brukerregisteret på sine landingsplasser. Ledelsen, de med full SMS-meny og avdelingsledere kan opprette brukere og endre organisasjon, men ikke tilgang, deaktivering og sletting. */
  manageable(me, t) { return !!me && (me.role === 'admin' || (isSmUser(me) && t.role !== 'admin' && this.within(me, t.airportIds))); },
  canCreate(me) { return !!me && (me.role === 'admin' || isSmUser(me) || orgAll(me) || isLeader(me)); },
  roles: me => me && me.role === 'admin' ? ['admin', 'mgmt', 'user', 'reader', 'mlfm'] : isSmUser(me) || orgAll(me) ? ['mgmt', 'user', 'reader'] : ['user'],
  check(me, role, airportIds) {
    if (!this.canCreate(me)) throw { code: 'forbidden', message: 'Du har ikke tilgang til brukeradministrasjon.' };
    if (!this.roles(me).includes(role)) throw { code: 'forbidden', message: 'Du kan ikke tildele denne tilgangen.' };
    if (me.role !== 'admin' && !this.within(me, airportIds)) throw { code: 'forbidden', message: 'Velg minst én landingsplass. Du kan bare gi tilgang til dine egne landingsplasser.' };
  }
};
const canUsers = () => { const me = ME(); return S.role.canAdmin || (!!me && (isSmUser(me) || orgAll(me) || isLeader(me))); };
/* Bare Safety Manager (og Master Admin) endrer tilgang, deaktiverer og sletter. */
const canUsersFull = () => { const me = ME(); return S.role.canAdmin || (!!me && isSmUser(me)); };
/* v77: MLFM har egen meny (Tilsynsoversikt, Sammenligning, Rapporter) og ingen adgang til landingsplassene og modulene. */
const MLFM_ROUTES = ['mlfm', 'sammenligning', 'mlfmrapporter'];
const isMlfm = () => { const me = ME(); return !!me && me.role === 'mlfm'; };
const routeOk = id => (!ROUTES[id] || ROUTES[id].group !== 'admin' || S.role.canAdmin || (id === 'brukere' && canUsers()) || (MLFM_ROUTES.includes(id) && mlfmOk())) && !(MLFM_ROUTES.includes(id) && !mlfmOk()) && !(isMlfm() && !MLFM_ROUTES.includes(id) && id !== 'om');
const mlfmOk = () => { const me = ME(); return !!me && (me.role === 'admin' || me.role === 'mlfm'); };
/* Skjermene før innlogging. Innloggingen (e-post, passord og tofaktor) ligger i WebGate i web.js. */
const PW_MIN = 12;
const Gate = {
  shell(inner) {
    $('#rail').innerHTML = `<div class="rail-inner">${BRAND(false)}<div class="nav-spacer"></div><div class="rail-foot"><div>LuBaS-portalen</div><div class="lpp-version">${esc(VER)}</div></div></div>`;
    $('#main').className = 'main m-none'; $('#main').innerHTML = `<div class="main-inner"><section class="card p-6 flex flex-col gap-4 max-w-[560px] w-full mx-auto mt-6">${inner}</section></div>`;
    const f = document.querySelector('#main input'); f && f.focus();
  },
  err: m => m ? (m.html ? `<div class="card tone-bad p-3 text-sm self-start" style="max-width:640px;line-height:1.5">${m.html}</div>` : `<div class="chip tone-bad whitespace-normal self-start">${esc(m)}</div>`) : '',
  change(msg, forced) {
    Gate.shell(`<div><div class="eyebrow">${esc(AUTHUSER ? AUTHUSER.name || AUTHUSER.username : '')}</div><h1 class="h-display text-[30px] mt-1">Bytt passord</h1></div>
      ${forced ? '<p>Du har fått et midlertidig passord. Velg ditt eget passord før du fortsetter.</p>' : ''}${Gate.err(msg)}
      <form data-submit="gateChange" class="flex flex-col gap-3">
        <div><label class="label" for="gCur">Nåværende passord</label><input id="gCur" class="input" type="password" autocomplete="current-password" required></div>
        <div><label class="label" for="gPw1">Nytt passord (minst ${PW_MIN} tegn)</label><input id="gPw1" class="input" type="password" autocomplete="new-password" required></div>
        <div><label class="label" for="gPw2">Gjenta nytt passord</label><input id="gPw2" class="input" type="password" autocomplete="new-password" required></div>
        <div class="flex gap-2"><button class="btn btn-primary" type="submit">Lagre nytt passord</button>${forced ? '' : '<button type="button" class="btn" data-act="gateCancel">Avbryt</button>'}</div>
      </form>`);
  }
};
/* ---------- 4e. SMS-modulen ----------
   SMS (sikkerhetsstyring) er en egen app som vises i en innebygd ramme for valgt landingsplass. Den får landingsplass, innlogget bruker,
   rolle og lagring fra portalen gjennom window.LPP_SMS. Kildekoden ligger som tekst i elementet med id «lpp-sms-src»
   (der «<script» er skrevet som «<\script», slik at den ikke tolkes som skript i portalen). */
const SmsHost = {
  frame: null, aid: null, view: 'oversikt', views: null, status: '', unwatch: null, _src: null,
  src() { if (this._src == null) { const el = document.getElementById('lpp-sms-src'); this._src = el ? el.textContent.replace(/<\\(\/?)script/gi, '<$1script') : ''; } return this._src; },
  role() { const me = ME(); if (me) return me.role; return S.role.canAdmin ? 'admin' : S.role.readOnly ? 'reader' : 'user'; },
  /* Master-innstillingene (Master Admin) åpnes i samme ramme, men uten landingsplass. De lagres i meta/smsmaster. */
  MASTER_VIEWS: { m_atm: 'Saker: ATM-områder', m_frist: 'Saker: frister og eskalering', m_fare: 'Risiko: farebibliotek', m_krit: 'Risiko: kriterier', m_kontroller: 'Kontroller og øvelser', m_forum: 'Møter: forum', m_rev: 'Revisjoner', m_avd: 'Organisasjon: avdelinger', m_roller: 'Organisasjon: roller og kompetansekrav', m_ind: 'Indikatorer', m_rapp: 'Rapporter' },
  mview: 'm_krit',
  master() { const m = S.data.meta.smsmaster; if (!m) return null; const { id, updatedAt, updatedBy, ...rest } = m; return clone(rest); },
  mountMaster(main) {
    if (this.frame && this.aid === '__master' && main.contains(this.frame)) return;
    this.unmount(); this.aid = '__master'; const host = this;
    window.LPP_SMS = {
      ctx: () => { const me = ME(); return { masterMode: true, airportId: '', airportName: 'Alle landingsplasser', user: { name: me ? (me.name || me.username) : 'Master Admin', username: me ? me.username : '', role: 'admin', roleLabel: 'Master Admin' }, canEdit: true, canManage: true, isAdmin: true }; },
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
      ctx: () => { const role = host.role(), a = S.data.airports[aid] || {}; return { master: host.master(), airportId: aid, airportName: a.name || aid, icao: a.icao || '', prevLogin: (AUTHUSER && AUTHUSER.prevLogin) || null, firstLogin: !!(AUTHUSER && !AUTHUSER.prevLogin), user: modUser(role), people: modPeople(aid), funcLabels: FUNC_LABEL, canEdit: modCanEdit('sms', role), canManage: isSmUser(ME()) || hasFull(ME()), isAdmin: role === 'admin', training: !!a.training, ...(extraCtx || {}) }; },
      load: () => Store.smsGet(aid),
      patch: p => Store.smsPatch(aid, p),
      subscribe: cb => { if (host.aid !== key) return; host.unwatch && host.unwatch(); host.unwatch = Store.smsWatch(aid, cb); },
      view: (v, views) => { if (host.aid !== key || extraCtx) return; const changed = host.view !== v || !host.views; host.view = v; host.views = views; if (changed) renderRail(); },
      status: t => { host.status = t; },
      initialView: () => extraCtx ? extraCtx.orgMode === 'innst' ? 'org_innst' : 'org_avd' : host.view,
      /* Varsler: antall uleste vises ved navnet nederst i menyen. */
      badge: n => { if (host.aid !== key || extraCtx) return; n = +n || 0; if (host.badge !== n) { host.badge = n; renderRail(); } },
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
      /* v.19: ACM og AAM er fjernet. SMS kaller fortsatt disse; de gjør ingenting. */
      aamChange: async () => {},
      acmCover: async () => [],
      /* v.16: alle dokumenter med gjeldende versjon og om de er trukket tilbake, så SMS kan varsle når grunnlaget endres. */
      docState: async () => { if (!modOn('adm')) return null; await Ads.load(aid, true); if (Ads.aid !== aid) return null; return Ads.docs().map(d => { const v = Ads.cur(d); return { id: d.id, title: d.title, vid: v ? v.id : '', v: v ? v.v : '', archived: !!d.archived }; }); },
      docList: async () => {
        if (!modOn('adm')) return [];
        await Ads.load(aid); if (Ads.aid !== aid) return [];
        return Ads.docs().filter(d => !d.archived).map(d => { const v = Ads.cur(d), rd = d.readReq ? Ads.readers(d) : [];
          return { id: d.id, title: d.title, type: d.type, v: v ? v.v : '', review: d.review || '', grade: d.grade || 'ugradert', readReq: !!d.readReq, read: rd.filter(p => Ads.hasRead(d, p.id)).length, readers: rd.length }; });
      },
      download: (name, data, mime) => offerDownload(name, data, mime),
      /* Oppgaver fra portalen (forslag til Safety Manager) til Min oversikt i SMS, og hopp til en side i portalen */
      modTasks: async () => { const a = S.data.airports[aid]; if (!a) return []; let mc = ModCache.get(a); if (!mc) { await new Promise(r => setTimeout(r, 800)); mc = ModCache.get(a); } const l = airportTasks(a, mc || { sms: null, app: null }).filter(t => t.src !== 'SMS').map(t => ({ ...t, mod: (MODULES.find(m => m.id === t.to) || {}).short || t.src }));
        /* v76: lokal administrator ser nye forslag fra brukerne som oppgave på Min oversikt. */
        if (isSmUser(ME())) { if (!S.ui.feedback.at) { try { S.feedback = await Store.feedbackList(); S.ui.feedback.at = Date.now(); } catch (e) { /* ingen tilgang */ } } const n = fbWaiting(); if (n) l.unshift({ text: `${n} ${n === 1 ? 'nytt forslag' : 'nye forslag'} fra brukerne venter på svar`, mod: 'Forslag', to: 'brukere:forslag', ref: '', due: '', owner: '' }); }
        return l; },
      goModule: v => { if (host.aid !== key) return; if (v === 'brukere:forslag') { S.ui.users.tab = 'forslag'; return go('brukere'); } go(v); },
      /* Oversendelse til MLFM: Safety Manager sender saken med rapporten som HTML; MLFM svarer i portalen. */
      mlfm: () => Store.mlfmList(aid),
      mlfmSend: async x => { const me = ME() || {}; const a = S.data.airports[aid] || {}; const stamp = lppDay();
        const item = { id: uid('mlfm'), airportId: aid, airport: a.name || aid, icao: a.icao || '', reportId: x.reportId, title: x.title, kind: x.kind || '', severity: x.severity || '', note: x.note || '', html: x.html || '', file: `${(a.icao || fsName(a.name || aid)).toUpperCase()}-${x.reportId}-${stamp}`, sentAt: nowIso(), sentBy: me.name || me.username || '', sentById: me.id || '', status: 'sendt', log: [{ at: nowIso(), by: me.name || me.username || '', what: 'Sendt til MLFM', text: x.note || '' }] };
        await Store.mlfmAdd(item); return item; },
      mlfmReply: async (id, text) => { const me = ME() || {}; const entry = { at: nowIso(), by: me.name || me.username || '', what: 'Svar fra landingsplassen', text }; await Store.mlfmSet(id, { status: 'besvart', updatedAt: nowIso() }, entry); return entry; },
      openDoc: id => { S.ui.ads = S.ui.ads || { q: '', type: '', dept: '', open: null, form: null, confirm: null }; S.ui.ads.open = id; go('adm'); },
      /* Rapporter fra SMS lagres i dokumentasjonen som HTML-dokumenter med typen «SMS-rapport». Samme tittel samme dag = ny versjon. */
      saveDoc: async ({ title, html, type }) => { type = type || 'SMS-rapport';
        if (!modOn('adm')) throw { message: 'Dokumentasjonen er ikke slått på.' };
        await Ads.load(aid, true); if (Ads.aid !== aid) throw { message: 'Dokumentasjonen er ikke klar.' };
        const me = ME(), by = me ? me.id : '', byName = me ? (me.name || me.username) : '';
        const file = new File([html], fsName(title).slice(0, 60) + '.html', { type: 'text/html' }), fr = await Store.filePut(aid, file);
        const old = Ads.docs().find(d => (d.type === type || d.type === 'SMS-rapport') && d.title === title && !d.archived);
        if (old) { const d = clone(old); d.versions = [...(d.versions || []), { id: 'v' + Date.now().toString(36), v: String((d.versions || []).length + 1), date: lppDay(), note: 'Laget på nytt fra SMS', by, byName, file: fr }]; d.updatedAt = nowIso(); await Ads.save(d); return { updated: true, id: d.id }; }
        const d = { id: 'doc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title, type, dept: '', owner: 'smgr', grade: 'ugradert', review: '', readReq: false, readDepts: [], reads: {}, createdAt: nowIso(), updatedAt: nowIso(), versions: [{ id: 'v' + Date.now().toString(36), v: '1', date: lppDay(), note: 'Laget fra SMS', by, byName, file: fr }] };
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
    this.unmount(); if (this.aid !== ap.id) this.badge = 0; this.aid = ap.id;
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
function modUser(role) { const me = ME(); return { full: hasFull(me), id: me ? me.id : '', name: me ? (me.name || me.username) : 'Bruker', username: me ? me.username : '', role, roleLabel: [...(['user', 'mgmt'].includes(role) && myFuncs().length ? [] : [ROLE_LABEL[role] || role]), ...myFuncs().map(f => FUNC_LABEL[f])].join(', '), funcs: myFuncs() }; }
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
  watchAirport() { /* v.19: ingen compliance-data å følge (ACM er fjernet) */ },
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
  mlfmList(aid) { return this.b.mlfmList ? this.b.mlfmList(aid) : Promise.resolve([]); }, mlfmAdd(x) { if (!this.b.mlfmAdd) throw { message: 'Oversendelse til MLFM finnes ikke i denne lagringen.' }; return this.b.mlfmAdd(x); }, mlfmSet(id, p, e) { return this.b.mlfmSet(id, p, e); },
  feedbackList() { return this.b.feedbackList ? this.b.feedbackList() : Promise.resolve([]); }, feedbackAdd(f) { return this.b.feedbackAdd ? this.b.feedbackAdd(f) : Promise.reject({ code: 'unsupported', message: 'Tilbakemeldinger kan ikke lagres her.' }); }, feedbackSet(id, p) { return this.b.feedbackSet ? this.b.feedbackSet(id, p) : Promise.resolve(); },
  backupList() { return this.b.backupList ? this.b.backupList() : Promise.resolve([]); }, backupRead(n) { return this.b.backupRead ? this.b.backupRead(n) : Promise.resolve(null); },
};

/* Hvor brukeren lander etter innlogging: rett i SMS Min oversikt for sin landingsplass. Med flere landingsplasser velges landingsplass først.
   Master Admin og MLFM lander på landingsplassoversikten. Settes bare ved innlogging (S.landPending), ikke ved oppfrisking. */
function applyLanding() {
  const me = ME(); if (!me) return;
  if (me.role === 'mlfm') { S.view = 'mlfm'; history.replaceState(null, '', '#mlfm'); return; }
  if (me.role === 'admin') { S.view = 'hub'; history.replaceState(null, '', '#hub'); return; }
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
    feedback: { loading: false, at: 0, filter: 'nye', error: null }, compare: { rows: null, loading: false, at: 0 }, mlfm: { items: null, loading: false, at: 0, filter: 'oppgaver', open: null, note: '', sms: null, error: null },
    modal: null
  },
  pendingRender: false
};
/* Hele portalen som én JSON-fil: landingsplasser (også arkiverte), innstillinger, SMS og dokumentasjonen (dokumentregisteret; selve filene
   ligger i undermappen «filer» og er ikke med). Brukere og passord er ikke med.
   v.19: dokumentasjonen (modulen «adm») er med. I v.18 manglet den i eksporten og i den daglige sikkerhetskopien. */
async function buildExport() {
  const mods = { sms: [], adm: [] };
  for (const a of allAirports()) for (const m of Object.keys(mods)) { try { const d = await Store.modGet(m, a.id); if (d) mods[m].push({ airportId: a.id, data: d }); } catch { /* uten data for denne */ } }
  return { format: 'lpp-export', version: 6, exportedAt: nowIso(), merknad: docMark() + ' ' + GRAD_NOTE, airports: allAirports(), meta: Object.values(S.data.meta), sms: mods.sms, adm: mods.adm };
}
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
async function offerDownload(filename, data, mime) {
  const url = URL.createObjectURL(new Blob([data], { type: mime })); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- 10. Views ---------- */
const ROUTES = {
  flyplasser: { group: 'admin', label: 'Landingsplassregister' }, smsdata: { group: 'admin', label: 'Data per landingsplass', parent: 'smsinnst' }, brukere: { group: 'admin', label: 'Brukere og organisasjon' }, logg: { group: 'admin', label: 'Logg' }, tilbakemeldinger: { group: 'admin', label: 'Tilbakemeldinger' }, sammenligning: { group: 'admin', label: 'Sammenligning' }, smsinnst: { group: 'admin', label: 'SMS – innstillinger og data' }, adminnst: { group: 'admin', label: 'Dokumentasjon', parent: 'smsinnst' }, innstillinger: { group: 'admin', label: 'Sikkerhetskopi og lagring' }, om: { group: 'client', label: 'Om portalen' },
  hub: { group: 'client', label: 'Landingsplasser' }, mlfm: { group: 'client', label: 'Tilsynsoversikt' }, mlfmrapporter: { group: 'client', label: 'Rapporter fra landingsplassene' },
  sms: { group: 'client', label: 'SMS' }, adm: { group: 'client', label: 'SMS – Dokumentasjon' }
};
/* Merket og logoen deles med modulene til utskrift (window.LPP_MERKE, window.LPP_LOGO). */
window.LPP_MERKE = null; /* settes etter at MERKE er definert */
/* ---------- Versjon ----------
   Versjonsnummeret vises nederst i menyen og under Sikkerhetskopi og lagring, så det aldri er tvil om hvilken fil som testes. */
/* Versjonering fra pilotprosjektet: v.00 er testversjonen; hver oppdatering teller opp (v.01, v.02 …). Utviklingsversjonene 66–78 ligger i loggen under. */
const LPP_VERSION = 19, LPP_STAGE = 'testversjon';
/* v.04: koden som kreves for å velge (eller bytte) fellesmappe. Gis til Master Admin og Safety Manager. */

const verLabel = n => n >= 60 ? `utviklingsversjon ${n}` : `v.${String(n).padStart(2, '0')}`;
const VER = window.LPP_WEB ? 'nettversjon 1.0 (testfase)' : verLabel(LPP_VERSION) + (LPP_VERSION === 0 && LPP_STAGE ? ` (${LPP_STAGE})` : '');
/* Merking etter KI-policyen. Står på innloggingen, oppstarten, Om-siden, i bunnen av menyen, på utskrifter og i veiledningene. */
const KI_MARK = 'Utviklet ved bruk av kunstig intelligens (Claude) og kvalitetssikret av systemeier.';
const GRAD_NOTE = window.LPP_WEB ? 'Portalen er for ugradert informasjon. Den som tar ut informasjon, vurderer selv om den sammen med annet blir skjermingsverdig.' : 'Den som tar ut informasjon fra portalen, vurderer selv graderingen før den brukes til noe annet.';
window.LPP_GRAD_NOTE = GRAD_NOTE;
/* v.19: merking på alt som hentes ut av portalen (rapporter, statistikk, utskrifter, CSV, eksport og maler). Innholdet er registrert av brukerne;
   KI er brukt til å lage portalen som setter det sammen. */
const DOC_MARK = 'Dette dokumentet er laget ved hjelp av kunstig intelligens: det er satt sammen av LuBaS-portalen, som er utviklet med KI (Claude). Innholdet er registrert av brukerne og må kvalitetssikres av dokumenteier før det brukes.';
/* I demoen merkes alt som hentes ut, også som demo med fiktive data. */
const docMark = () => DOC_MARK;
window.LPP_DOC_MARK = DOC_MARK;
window.LPP_KI_MARK = KI_MARK;
const LPP_CHANGELOG = [
  { v: 19, date: '2026-11-30', items: [
    'Én modul: SMS. ACM (compliance) og AAM (godkjenning) er fjernet, med masterdatabasen, importen, flygruppene og PDF-leseren. Filen er rundt 60 prosent mindre',
    'Dokumentasjonen (tidligere ADM) er en del av SMS og ligger i SMS-menyen, etter Sikkerhetsmeldinger. Innholdet og funksjonene er de samme',
    'Ingen innebygd systemeier og ingen passord i filen. Første gang en tom datamappe tas i bruk, oppretter systemeieren kontoen sin og lager passordet selv',
    'Den ekte portalen har ikke lenger øvingslandingsplass eller øvingsdata',
    'Ingen ekte navn, baser eller avdelinger i filen',
    'Landingsplassen åpner rett i SMS. Mellomsiden «Hovedmeny» og statusrapporten på den er fjernet; rapportene ligger under Rapporter i SMS',
    'Varsel når det bare finnes én Master Admin, og fremgangsmåte for reserve og glemt passord i veiledningen',
    '«Bruk uten fellesmappe» er fjernet. Portalen lagrer bare i fellesmappen, aldri i nettleseren på PC-en',
    'Eksempelroller, -kontroller og -møteforum i SMS er generelle eksempler fra åpne kilder (ICAO, EASA). Det ekte innholdet legger Master Admin og Safety Manager inn på det lukkede nettet',
    'Merking: «Utviklet ved bruk av kunstig intelligens …» på innloggingen, i menyen, på Om-siden og i veiledningene',
    'Alt som hentes ut – rapporter, statistikk, utskrifter, CSV, eksport, sikkerhetskopier og maler – merkes «Dette dokumentet er laget ved hjelp av kunstig intelligens …», med at innholdet må kvalitetssikres av dokumenteier, og påminnelsen om gradering',
    'Sikkerhetsregel (Content-Security-Policy): nettleseren stopper all kontakt med andre maskiner, og bare de innebygde skriptene kan kjøre. Forklart på Om-siden',
    'Veiledningene finnes bare i portalen. Separate PDF-, Word- og videoveiledninger fra tidligere versjoner gjelder ikke lenger',
    'Om-siden sier at den som henter informasjon ut av portalen (utskrifter, rapporter, eksport), selv må vurdere graderingen før den brukes til noe annet. Samme påminnelse står på utskrifter og ved eksport',
    'Sikkerhetskopi og eksport tar med dokumentasjonen. I v.18 manglet den',
    'Gjenoppretting fra sikkerhetskopi virker for SMS når Master Admin gjør den, og melder feil i stedet for «gjenopprettet» når noe feiler',
    'Endringsloggen for v.00–v.18 er tatt ut av filen, fordi den beskrev moduler som er fjernet og inneholdt navn'] }
];
/* Merket fra designprofilen (eget design, ikke Luftforsvarets offisielle våpenmerke). Brukes i menyen, på innloggingen og som fanikon.
   Brukes også på utskrifter fra modulene. */
/* Logoene (SVG i kilde/logo) settes inn av bygg/bygg.py. App-ikonet er fanikon og merke på utskrifter. */
const MERKE = '__LOGO_IKON__', LOGO_LYS = '__LOGO_LYS__', LOGO_MORK = '__LOGO_MORK__', LOGO_MORK_MENY = '__LOGO_MORK_MENY__';
window.LPP_MERKE = MERKE; window.LPP_LOGO = LOGO_LYS;
/* Den lyse logoen på innloggingen og Om-siden (mørk i mørk modus), den mørke i sidemenyen. */
const BRAND = (lg) => lg ? `<div class="brand brand-lg"><img class="lb-logo lb-lys" src="${LOGO_LYS}" alt="LuBaS – Luft- og bakke sikkerhetsstyringssystem"><img class="lb-logo lb-mork" src="${LOGO_MORK}" alt="LuBaS – Luft- og bakke sikkerhetsstyringssystem"></div>`
  : `<div class="brand"><img class="lb-meny" src="${LOGO_MORK_MENY}" alt="LuBaS"></div>`;
/* Modulens fargeklasse (CSS: .m-acm …). Rutene under Master Admin får modulens farge også. */
const MOD_CLS = { sms: 'm-sms', adm: 'm-sms' };
const ROUTE_MOD = { sms: 'sms', smsinnst: 'sms', smsdata: 'sms', adm: 'sms', adminnst: 'sms' };
const modClsOf = id => MOD_CLS[ROUTE_MOD[id] || id] || '';
(() => { try { const l = document.createElement('link'); l.rel = 'icon'; l.href = MERKE; document.head.appendChild(l); } catch { /* uten fanikon */ } })();
/* v.19: én modul per landingsplass, SMS. Dokumentasjonen (ADM) er en del av SMS og vises i SMS-menyen. ACM og AAM er fjernet. */
const MODULES = [
  { id: 'sms', short: 'SMS', name: 'SMS – Safety Management System', status: 'aktiv', admin: 'smsinnst', desc: 'Sikkerhetsstyring for landingsplassen: Min oversikt, sikkerhetsbilde, saker, risiko (ORM), endringer, kontroller, møter, arbeid, journal, revisjoner, sikkerhetsmeldinger, dokumentasjon, organisasjon og kompetanse, og rapporter.' },
  { id: 'adm', short: 'SMS', name: 'SMS – Dokumentasjon', status: 'aktiv', admin: 'adminnst', inSms: true, desc: 'Landingsplassens dokumenter: flyplasshåndbok, prosedyrer, instrukser og kart, med versjoner, godkjenning, revisjonsfrister og «lest og forstått».' }
];
const NAV_MODULES = MODULES.filter(m => !m.inSms);

/* Tilgjengelig for alle landingsplasser (Master Admin → Moduler). */
const modAvail = m => { if (typeof m === 'string') m = MODULES.find(x => x.id === m) || {}; return m.status === 'aktiv'; };
/* SMS og dokumentasjonen er alltid på. */
const modOn = m => modAvail(m);
/* Regelverkets egen betegnelse, utledet av regelverk, paragraf og nivå. */
const head = (eyebrow, title, lede, right = '') => `<header class="flex flex-wrap items-end justify-between gap-4"><div class="min-w-0"><div class="eyebrow">${esc(eyebrow)}</div><h1 class="h-display text-[34px] sm:text-[40px] mt-1">${esc(title)}</h1>${lede ? `<p class="lede mt-2">${lede}</p>` : ''}</div>${right ? `<div class="flex flex-wrap items-center gap-2">${right}</div>` : ''}</header>`;

function renderRail() {
  const R = S.ui.rail, me = ME();
  const modIds = MODULES.map(m => m.id), inMod = modIds.includes(S.view), inAp = inMod;
  const ap = inAp ? curAirport() : null, curMod = inMod ? MODULES.find(m => m.id === 'sms') : null;
  const isAdminRoute = (ROUTES[S.view] || {}).group === 'admin';
  /* Menyen viser bare det nivået du står på: Master Admin, landingsplassene, én landingsplass med modulene, eller én modul med sidene sine.
     En tilbakeknapp tar deg ett nivå opp. */
  const adminOpen = R.admin != null ? R.admin : isAdminRoute;
  const GEN = ['flyplasser', 'brukere', 'logg', 'tilbakemeldinger', 'innstillinger'], MLFMG = ['mlfm', 'sammenligning', 'mlfmrapporter'];
  const nav = (id, cls = '', label = '') => { const r = ROUTES[id]; const count = id === 'flyplasser' ? Object.keys(S.data.airports).length : id === 'tilbakemeldinger' ? ((S.feedback || []).filter(f => f.status !== 'behandlet').length || null) : null; return `<a href="#${id}" class="nav-item ${cls} ${S.view === id ? 'is-active' : ''}">${cls ? '<span class="nav-dot"></span>' : ''}<span class="flex-1 min-w-0 truncate">${esc(label || r.label)}</span>${count != null ? `<span class="nav-count tabnum">${count}</span>` : ''}</a>`; };
  const back = (href, label, act = '') => `<a href="${href}" class="nav-item nav-back" ${act ? `data-act="${act}"` : ''}><span class="chev">‹</span><span class="flex-1 min-w-0 truncate">${esc(label)}</span></a>`;
  /* Master Admin: Generelt (register, brukere, logg, sikkerhetskopi) og Moduler (av/på og innstillingene for hver modul). Hver gruppe åpnes for seg. */
  const adminMenu = () => {
    if (!S.role.canAdmin) return '';
    if (!adminOpen) return `<button type="button" class="nav-group nav-toggle" data-act="railToggle" data-g="admin" aria-expanded="false">Master Admin<span class="chev">▸</span></button>`;
    const modRoute = MODULES.some(m => m.admin === S.view || (ROUTES[S.view] || {}).parent === m.admin);
    const genOpen = R.gen != null ? R.gen : GEN.includes(S.view), modsOpen = R.mods != null ? R.mods : modRoute, mlfmOpen = R.mlfmg != null ? R.mlfmg : MLFMG.includes(S.view);
    const mods = NAV_MODULES.filter(m => m.admin && m.status === 'aktiv').map(m => nav(m.admin, MOD_CLS[m.id], m.short) + ((S.view === m.admin || (ROUTES[S.view] || {}).parent === m.admin) ? (() => { const kids = Object.keys(ROUTES).filter(k => ROUTES[k].parent === m.admin); const mv = m.admin === 'smsinnst' ? Object.entries(SmsHost.MASTER_VIEWS).map(([k, l]) => `<button type="button" class="nav-item ${S.view === 'smsinnst' && SmsHost.mview === k ? 'is-active' : ''}" data-act="smsMasterGo" data-v="${k}">${esc(l)}</button>`).join('') : ''; return kids.length || mv ? `<div class="nav-sub nav-sub3">${mv}${kids.map(k => nav(k)).join('')}</div>` : ''; })() : '')).join('');
    return `<button type="button" class="nav-group nav-toggle" data-act="railToggle" data-g="admin" aria-expanded="true">Master Admin<span class="chev">▾</span></button>
      <button type="button" class="nav-item nav-sec ${genOpen ? 'is-open' : ''}" data-act="railToggle" data-g="gen" aria-expanded="${genOpen}"><span class="flex-1">Generelt</span><span class="chev">${genOpen ? '▾' : '▸'}</span></button>
      ${genOpen ? `<div class="nav-sub">${GEN.map(k => nav(k, '', k === 'brukere' ? 'Brukere' : '')).join('')}</div>` : ''}
      <button type="button" class="nav-item nav-sec ${modsOpen ? 'is-open' : ''}" data-act="railToggle" data-g="mods" aria-expanded="${modsOpen}"><span class="flex-1">SMS</span><span class="chev">${modsOpen ? '▾' : '▸'}</span></button>
      ${modsOpen ? `<div class="nav-sub">${mods}</div>` : ''}
      <button type="button" class="nav-item nav-sec ${mlfmOpen ? 'is-open' : ''}" data-act="railToggle" data-g="mlfmg" aria-expanded="${mlfmOpen}"><span class="flex-1">MLFM</span><span class="chev">${mlfmOpen ? '▾' : '▸'}</span></button>
      ${mlfmOpen ? `<div class="nav-sub">${MLFMG.map(k => nav(k)).join('')}</div>` : ''}`;
  };
  /* v77: MLFM-brukerens meny. */
  const mlfmMenu = () => `<div class="nav-group">MLFM</div>${MLFMG.map(k => nav(k)).join('')}`;
  /* Nivå 3: én modul med sidene sine, og en tilbakeknapp til landingsplassen. */
  const moduleMenu = () => {
    /* v.19: dokumentasjonen (tidligere ADM) er en side i SMS-menyen, etter Sikkerhetsmeldinger. */
    const h = SmsHost, inDocs = S.view === 'adm';
    const docBtn = `<a href="#adm" class="nav-item ${inDocs ? 'is-active' : ''}">${lppIco('doc', 'nav-ico')}<span>Dokumentasjon</span></a>`;
    const entries = h.views ? Object.entries(h.views).filter(([k]) => k !== 'oversikt') : [];
    const at = entries.findIndex(([k]) => k === 'laering');
    const items = entries.map(([k, v]) => `<button type="button" class="nav-item ${!inDocs && h.view === k ? 'is-active' : ''}" data-act="smsGo" data-v="${esc(k)}">${lppIco(LPP_VIEW_ICONS[k], 'nav-ico')}<span>${esc(v[0])}</span></button>`);
    items.splice(at >= 0 ? at + 1 : items.length, 0, docBtn);
    /* Nettversjonen: samsvarsovervåking på EASA-sertifiserte landingsplasser */
    const cap = curAirport(); if (cap && (cap.easa || cap.type === 'Sivil' || cap.type === 'Kombinert') && ROUTES.samsvar) items.push(`<a href="#samsvar" class="nav-item ${S.view === 'samsvar' ? 'is-active' : ''}">${lppIco('check', 'nav-ico')}<span>Samsvarsovervåking</span></a>`);
    const pages = items.join('');
    const many = S.role.canAdmin || (me && me.role === 'mlfm') || airportList().length > 1;
    return `${many ? back('#hub', 'Landingsplasser') : ''}
      <div class="nav-mod ${MOD_CLS[curMod.id] || ''}"><span class="nav-dot"></span><span class="nav-mod-code">${esc(curMod.short)}</span><span class="nav-mod-name truncate">${esc(curMod.name.replace(/^[A-Z]+ – /, ''))}</span></div>
      ${pages ? `<div class="nav-sub nav-pages">${pages}</div>` : ''}`;
  };
  /* Nivå 1: landingsplassene (og Master Admin for systemeier). */
  const topMenu = () => isMlfm() ? mlfmMenu() : `${adminMenu()}
      <a href="#hub" class="nav-item nav-top ${S.view === 'hub' ? 'is-active' : ''}">Landingsplasser<span class="nav-count tabnum">${airportList().length}</span></a>
      ${S.view === 'hub' || !isAdminRoute ? `<div class="nav-sub">${airportList().map(a => `<button type="button" class="nav-item nav-ap" data-act="hubOpen" data-id="${esc(a.id)}"><span class="truncate">${esc(a.name)}</span></button>`).join('') || '<div class="nav-empty">Ingen landingsplasser</div>'}</div>` : ''}`;
  const body = ap && curMod ? moduleMenu() : topMenu();
  /* «Min oversikt» øverst på alle nivåer for alle med en landingsplass: SMS-oversikten med oppgaver fra alle modulene. Tallet er uleste varsler. */
  const mineAp = ap || (me && !['admin', 'mlfm'].includes(me.role) && airportList().length === 1 ? airportList()[0] : null);
  const mine = mineAp && modAvail('sms') && me && !['admin', 'mlfm'].includes(me.role) ? `<button type="button" class="nav-item nav-mine ${S.view === 'sms' && SmsHost.view === 'oversikt' ? 'is-active' : ''}" data-act="mineOpen" data-id="${esc(mineAp.id)}">${lppIco('home', 'nav-ico')}<span class="flex-1">Min oversikt</span>${SmsHost.badge > 0 ? `<span class="nav-badge" aria-label="${SmsHost.badge} uleste varsler">${SmsHost.badge}</span>` : ''}</button>` : '';
  $('#rail').innerHTML = `<div class="rail-inner">
    ${BRAND(false)}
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
      return `<div class="mob-sub" role="navigation" aria-label="Sider i SMS">${Object.entries(SmsHost.views).map(([k, v]) => `<button type="button" class="${S.view === 'sms' && SmsHost.view === k ? 'is-active' : ''}" data-act="smsGo" data-v="${esc(k)}">${esc(v[0])}</button>`).join('')}<button type="button" class="${S.view === 'adm' ? 'is-active' : ''}" data-act="admGo">Dokumentasjon</button></div>`; })()}
    <div class="rail-foot">
      ${me ? `<div class="flex items-center justify-between gap-2"><span class="min-w-0"><b class="block truncate">${esc(me.name || me.username || me.email)}</b><span>${esc(ROLE_LABEL[me.role] || me.role)}</span> · <a class="underline" href="#" data-act="gateChangeOpen">Bytt passord</a></span><button type="button" class="btn btn-sm rail-btn" data-act="logout">Logg ut</button></div>` : ''}
      <div class="flex items-center justify-between gap-2"><a href="#om" class="ki-badge" title="Om portalen, KI-merking og sikkerhetsregel"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" opacity=".75"/></svg><span>Laget med KI</span></a><span class="lpp-version" title="Versjon av LuBaS-portalen">${esc(VER)}</span></div>
    </div>
  </div>`;
}

/* ===== Flyplasser: oversikt (hver flyplass er en egen modul) ===== */
function viewHub() {
  const as = airportList();
  if (!as.length) return `${head('LuBaS-portalen', 'Landingsplasser', '')}${reserveWarn()}<section class="card empty"><h3>${SERVER && !S.role.canAdmin ? 'Ingen landingsplass er tildelt deg' : 'Ingen landingsplasser registrert'}</h3><p>${S.role.canAdmin ? 'Legg til landingsplasser i landingsplassregisteret.' : 'Be en administrator om tilgang.'}</p>${S.role.canAdmin ? '<a class="btn btn-primary mt-4" href="#flyplasser">Til landingsplassregisteret</a>' : ''}</section>`;
  const fbCard = S.role.canAdmin && Store.b && Store.b.feedbackList ? (() => { if (!S.ui.feedback.at && !S.ui.feedback.loading) setTimeout(loadFeedback, 0); const n = fbWaiting(); return `<a class="card p-4 mb-4 flex items-center justify-between gap-3" href="#tilbakemeldinger" style="text-decoration:none"><span><b>Tilbakemeldinger</b><span class="block text-sm text-muted">${n ? `${n} ${n === 1 ? 'ny melding' : 'nye meldinger'} venter` : 'Ingen nye meldinger'}</span></span><span class="btn btn-sm">Åpne</span></a>`; })() : '';
  return `${head('LuBaS-portalen', 'Landingsplasser', 'Hver landingsplass har sitt eget SMS med dokumentasjonen. Velg en landingsplass for å åpne den.', S.role.canAdmin ? '<a class="btn" href="#flyplasser">Landingsplassregister</a>' : '')}${reserveWarn()}${fbCard}
  <section class="hub-grid">${as.map(a => `<article class="card hub-tile">
    <button type="button" class="hub-hit" data-act="hubOpen" data-id="${esc(a.id)}" aria-label="Åpne ${esc(a.name)}"></button>
    <div class="flex items-start justify-between gap-3"><div class="min-w-0"><h2 class="h-display text-2xl leading-tight">${esc(a.name)}</h2><div class="text-sm text-muted mt-0.5">${esc(apProfileLabel(a))}${a.training ? ' · Øving' : ''}</div></div>${a.icao ? `<span class="sign sign-lg">${esc(a.icao)}</span>` : ''}</div>
    ${ME() ? staffLine(a, false) : ''}
    <div class="relative flex flex-wrap gap-2 mt-auto"><button class="btn btn-primary btn-sm" data-act="hubOpen" data-id="${esc(a.id)}">Åpne SMS</button></div>
  </article>`).join('')}</section>`;
}
/* ---------- Oppgaver og frister ----------
   SMS hentes ved behov (bufres i 20 s) for valgt landingsplass. */
const ModCache = {
  aid: null, t: 0, sms: null, busy: false,
  get(a) {
    if (!a) return null;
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
   gradering, revisjonsdato og versjoner. «Lest og forstått» kan kreves for hele landingsplassen eller valgte avdelinger.
   Endres av lokal administrator, LPOS, Safety Manager (og stedfortrederne deres) og lederne for avdelingene (egne dokumenter). Alle kan lese. */
const adsToday = () => lppDay();
const ADS_TYPES = ['Flyplasshåndbok', 'Standing Orders Flying (SOF)', 'Prosedyre', 'Instruks', 'Håndbok', 'Beredskapsplan', 'Kart', 'Sikkerhetsrapport', 'Ledelsens gjennomgang', 'Årsrapport til MLFM', 'SMS-rapport', 'Godkjenning (MLFM)', 'Tilsynsrapport', 'Annet'];
/* v.08: dokumenter som bare landingsplassjef godkjenner (uten landingsplassjef: Safety Manager). Andre godkjennes av LPS, LPOS eller Safety Manager. */
const ADS_LPS_TYPES = ['Flyplasshåndbok', 'Standing Orders Flying (SOF)', 'Sikkerhetspolicy', 'Beredskapsplan'];
const adsVOk = v => !!v && (!v.status || v.status === 'Godkjent');
const ADS_OWN = { dept: 'Lederen for avdelingen', lpsjef: 'Landingsplassjef', opsjef: 'Landingsplassoperativ sjef', smgr: 'Safety Manager' };
/* v.02: tekstdokumenter skrevet i portalen er gyldige i N dager (Master Admin → SMS → Dokumentasjon; standard 7). */
const adsTextDays = () => { const m = S.data.meta.admmaster || {}; const n = parseInt(m.textValidDays, 10); return n > 0 ? n : 7; };
const adsTypes = () => { const m = S.data.meta.admmaster || S.data.meta.adsmaster, t = m && Array.isArray(m.types) && m.types.length ? m.types : ADS_TYPES; const loc = Ads.sms && Array.isArray(Ads.sms.docTypesLocal) ? Ads.sms.docTypesLocal : []; const all = [...new Set([...t, ...loc])]; return all.includes('Sikkerhetspolicy') ? all : [...all, 'Sikkerhetspolicy']; };
const Ads = {
  aid: null, data: null, sms: null, busy: false, err: '',
  async load(aid, force) {
    if (this.busy || (!force && this.aid === aid && this.data)) return; this.busy = true; this.err = '';
    try { const [d, m] = await Promise.all([Store.modGet('adm', aid), Store.modGet('sms', aid)]); /* v.17: lesefeil stopper – godkjenningsrettighetene bygger på SMS-dataene */ this.aid = aid; this.data = d || {}; this.sms = m || {}; }
    catch (e) { this.err = dbMsg(e); } finally { this.busy = false; if (S.view === 'adm') renderMain(); }
  },
  docs() { return Array.isArray((this.data || {}).docs) ? this.data.docs : []; },
  depts() { return Array.isArray((this.sms || {}).depts) ? this.sms.depts : []; },
  deptName(id) { return (this.depts().find(d => d.id === id) || {}).name || ''; },
  me() { const m = ME(); return m ? m.id : ''; },
  isDep(f) { return (((this.sms || {}).deputies) || {})[f] === this.me(); },
  hasF(f) { return myFuncs().includes(f) || this.isDep(f); },
  manager() { const m = ME(); return S.role.canAdmin || isSmUser(m) || hasFull(m) || this.hasF('opsjef') || this.hasF('smgr'); },
  leads() { const id = this.me(); return this.depts().filter(d => id && (d.leader === id || d.deputy === id)).map(d => d.id); },
  canNew() { return !S.role.readOnly && (this.manager() || this.leads().length > 0); },
  canEdit(doc) { return !S.role.readOnly && (this.manager() || (!!doc.dept && this.leads().includes(doc.dept))); },
  inDept(uid, did) { const d = this.depts().find(x => x.id === did); return !!d && ((d.members || []).includes(uid) || d.leader === uid || d.deputy === uid || (d.duties || []).some(u => (u.holders || []).includes(uid))); },
  readers(doc) { const all = (S.staff || {})[this.aid] || []; return (doc.readDepts || []).length ? all.filter(p => doc.readDepts.some(did => this.inDept(p.id, did))) : all; },
  /* v.08: godkjenning. En versjon er gjeldende først når den er godkjent. Eldre versjoner uten status regnes som godkjent. */
  cur(doc) { const l = (doc.versions || []).filter(adsVOk); return l[l.length - 1] || null; },
  pending(doc) { const l = doc.versions || [], v = l[l.length - 1]; return v && v.status === 'Til godkjenning' ? v : null; },
  approverF(doc) { return ADS_LPS_TYPES.includes(doc.type) ? 'lpsjef' : 'any'; },
  approverName(doc) { return this.approverF(doc) === 'lpsjef' ? (this.hasHolder('lpsjef') ? 'Landingsplassjef' : 'Safety Manager (ingen landingsplassjef)') : 'Landingsplassjef, landingsplassoperativ sjef eller Safety Manager'; },
  hasHolder(f) { return ((S.staff || {})[this.aid] || []).some(p => (p.funcs || []).includes(f)) || !!(((this.sms || {}).deputies) || {})[f]; },
  canApproveRaw(doc) { if (S.role.readOnly || !this.me()) return false; return this.approverF(doc) === 'lpsjef' ? (this.hasF('lpsjef') || (!this.hasHolder('lpsjef') && this.hasF('smgr'))) : ['lpsjef', 'opsjef', 'smgr'].some(f => this.hasF(f)); },
  /* v.17: firøyneprinsippet. Den som laster opp en versjon, kan ikke godkjenne den selv, så lenge det finnes en annen som kan godkjenne. */
  otherApprovers(doc) { const me = this.me(), fs = this.approverF(doc) === 'lpsjef' ? (this.hasHolder('lpsjef') ? ['lpsjef'] : ['smgr']) : ['lpsjef', 'opsjef', 'smgr'], dep = ((this.sms || {}).deputies) || {};
    return ((S.staff || {})[this.aid] || []).filter(p => p.id !== me && ((p.funcs || []).some(f => fs.includes(f)) || fs.some(f => dep[f] === p.id))); },
  canApprove(doc) { if (!this.canApproveRaw(doc)) return false; const pv = this.pending(doc); return !(pv && pv.by === this.me() && this.otherApprovers(doc).length); },
  visible(doc) { return !!this.cur(doc) || this.canEdit(doc) || this.canApprove(doc); },
  hasRead(doc, uid) { const v = this.cur(doc); return !!(v && ((doc.reads || {})[v.id] || {})[uid]); },
  mustRead(doc) { const id = this.me(); return !!doc.readReq && !!id && this.readers(doc).some(p => p.id === id) && !this.hasRead(doc, id); },
  reviewTone(doc) { if (!doc.review) return ['na', 'Ingen revisjonsdato']; const t = adsToday(), soon = lppDay((30)); return doc.review < t ? ['bad', 'Revisjon forfalt ' + fmtDate(doc.review)] : doc.review <= soon ? ['warn', 'Revideres ' + fmtDate(doc.review)] : ['ok', 'Revideres ' + fmtDate(doc.review)]; },
  async save(doc, msg, remove) {
    if (!remove && doc.type === 'Sikkerhetspolicy') { doc.readReq = true; doc.readDepts = []; } /* Sikkerhetspolicyen skal leses av alle */
    const order = this.docs().map(d => d.id); if (!remove && !order.includes(doc.id)) order.unshift(doc.id);
    this.data = await Store.modPatch('adm', this.aid, { v: 1, keys: { docs: { t: 'arr', id: 'id', up: remove ? [] : [doc], rm: remove ? [doc.id] : [], nw: [], order: order.filter(i => !remove || i !== doc.id) } } });
    if (msg) Toast.ok(msg); renderMain();
  },
  /* v.12: «Prosedyren innfører» kobler til det som finnes fra før. Er linjen koblet til en eksisterende kontroll, et krav eller et møte
     (eller har den samme navn som noe som finnes), merkes det eksisterende med prosedyren i stedet for at det lages et nytt. */
  async introApply(doc) {
    if (doc.type !== 'Prosedyre' || !this.cur(doc)) return; /* v.08: først når prosedyren er godkjent */
    const L = (doc.intro || []).filter(x => (String(x.title || '').trim() || x.link) && !x.done); if (!L.length) return;
    const sms = (await Store.modGet('sms', this.aid)) || {}, src = /* v.17: lesefeil stopper i stedet for å skrive videre på tom data */ `${doc.title} (dokumentasjonen)`, ref = { id: doc.id, title: doc.title, vid: (this.cur(doc) || {}).id || '' }; /* v.16: versjonen som ble koblet */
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
const gradeChip = g => g === 'begrenset' ? '<span class="chip tone-bad">BEGRENSET</span>' : '<span class="chip tone-ok">UGRADERT</span>';
const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB';
function viewAds() {
  const a = curAirport(); if (!a) return `${head('SMS', 'Dokumentasjon', '')}<section class="card empty"><p>Velg en landingsplass.</p></section>`;
  if (Ads.aid !== a.id || !Ads.data) { setTimeout(() => Ads.load(a.id), 0); return `${head('Landingsplass · ' + a.name, 'SMS – Dokumentasjon', '')}<section class="card empty"><p>${Ads.err ? esc(Ads.err) : 'Henter dokumenter …'}</p></section>`; }
  const u = S.ui.ads = S.ui.ads || { q: '', type: '', dept: '', open: null, form: null, confirm: null };
  const q = (u.q || '').toLowerCase(), stF = u.st || '', sortK = u.sort || 'tittel';
  const docs = Ads.docs().filter(d => Ads.visible(d) && (!u.type || d.type === u.type) && (!u.dept || (u.dept === '-' ? !d.dept : d.dept === u.dept)) && (!q || [d.title, d.type, Ads.deptName(d.dept), (Ads.cur(d) || {}).v, (Ads.cur(d) || {}).text, ...(Ads.pending(d) && (Ads.canEdit(d) || Ads.canApprove(d)) ? [Ads.pending(d).v, Ads.pending(d).text] : [])].join(' ').toLowerCase().includes(q))
    && (!stF || (stF === 'les' ? Ads.mustRead(d) : stF === 'rev' ? (Ads.reviewTone(d)[0] !== 'ok' && !!d.review) : stF === 'tekst' ? !!(Ads.cur(d) || {}).text : stF === 'begrenset' ? d.grade === 'begrenset' : true)))
    .sort((a, b) => sortK === 'rev' ? String(a.review || '9').localeCompare(String(b.review || '9')) : sortK === 'ny' ? String((Ads.cur(b) || {}).date || '').localeCompare(String((Ads.cur(a) || {}).date || '')) : sortK === 'type' ? (a.type.localeCompare(b.type, 'nb') || a.title.localeCompare(b.title, 'nb')) : a.title.localeCompare(b.title, 'nb'));
  const toRead = Ads.docs().filter(d => Ads.mustRead(d)), toRev = Ads.docs().filter(d => Ads.canEdit(d) && Ads.cur(d) && Ads.reviewTone(d)[0] !== 'ok' && d.review), toAppr = Ads.docs().filter(d => Ads.pending(d) && Ads.canApprove(d));
  const row = d => { const v = Ads.cur(d), pv = Ads.pending(d), lastRej = [...(d.versions || [])].reverse().find(x => x.status === 'Avvist'), rt = Ads.reviewTone(d), rd = d.readReq ? Ads.readers(d) : [], nRead = rd.filter(p => Ads.hasRead(d, p.id)).length, open = u.open === d.id;
    return `<article class="card p-4 flex flex-col gap-2 min-w-0" id="ads-${esc(d.id)}">
      <div class="flex flex-wrap items-start justify-between gap-2"><div class="min-w-0"><button type="button" class="text-left font-semibold text-[15px]" data-act="adsToggle" data-id="${esc(d.id)}" aria-expanded="${open}">${esc(d.title)}</button>
        <div class="text-xs text-muted mt-0.5">${esc(d.type)} · ${esc(Ads.deptName(d.dept) || 'Hele landingsplassen')} · Ansvarlig: ${esc(ADS_OWN[d.owner] || '–')}${v ? ` · Versjon ${esc(v.v)} (${fmtDate(v.date)})` : ''}</div></div>
        <div class="flex flex-wrap items-center gap-1.5">${pv && (Ads.canEdit(d) || Ads.canApprove(d)) ? `<span class="chip tone-warn">Til godkjenning: ${esc(pv.v)}</span>` : ''}${!v ? '<span class="chip tone-na">Ikke godkjent ennå</span>' : ''}${d.archived ? `<span class="chip tone-bad">Trukket tilbake ${fmtDate(String(d.archivedAt || '').slice(0, 10))}</span>` : ''}${gradeChip(d.grade)}${v && v.text ? '<span class="chip tone-info" title="Skrevet i portalen – gyldig til revisjonsdatoen">Tekst</span>' : ''}<span class="chip tone-${rt[0]}">${esc(rt[1])}</span>${d.readReq ? `<span class="chip ${nRead === rd.length ? 'tone-ok' : 'tone-warn'}">Lest: ${nRead} av ${rd.length}</span>` : ''}${v ? `<button class="btn btn-sm" data-act="adsOpen" data-id="${esc(d.id)}">Åpne</button>` : ''}</div></div>
      ${Ads.mustRead(d) ? `<div class="flex flex-wrap items-center gap-2 text-sm"><span class="chip tone-warn">Du må lese denne versjonen</span><button class="btn btn-sm btn-primary" data-act="adsRead" data-id="${esc(d.id)}">Jeg har lest og forstått</button></div>` : ''}
      ${pv && (Ads.canEdit(d) || Ads.canApprove(d)) ? `<div class="card p-3 flex flex-col gap-2 text-sm" style="border-color:rgb(var(--warn))" data-pending="${esc(d.id)}"><div class="flex flex-wrap items-center gap-2"><b>Versjon ${esc(pv.v)} venter på godkjenning</b><span class="text-muted">lastet opp ${fmtDate(pv.date)} av ${esc(pv.byName || '')}${pv.note ? ' · ' + esc(pv.note) : ''} · godkjennes av ${esc(Ads.approverName(d))}</span><button class="btn btn-sm" data-act="adsOpenV" data-id="${esc(d.id)}" data-v="${esc(pv.id)}">Åpne</button></div>
        ${Ads.canApprove(d) ? (u.rej === d.id ? `<div class="flex flex-wrap items-center gap-2"><input class="input !w-auto flex-1" data-bind="ui.ads.rejNote" placeholder="Hvorfor avvises versjonen?" aria-label="Grunn for avvisning"><button class="btn btn-sm btn-danger-solid" data-act="adsReject" data-id="${esc(d.id)}">Avvis</button><button class="btn btn-sm" data-act="adsRejectNo">Avbryt</button></div>` : `<div class="flex flex-wrap gap-2"><button class="btn btn-sm btn-primary" data-act="adsApprove" data-id="${esc(d.id)}">Godkjenn versjon ${esc(pv.v)}</button><button class="btn btn-sm" data-act="adsRejectAsk" data-id="${esc(d.id)}">Avvis</button></div>`) : ''}</div>` : ''}
      ${!pv && lastRej && Ads.canEdit(d) && (d.versions || []).slice(-1)[0] === lastRej ? `<div class="notice text-sm" style="border-color:rgb(var(--bad))">Versjon ${esc(lastRej.v)} ble avvist av ${esc(lastRej.rejected.byName || '')} ${fmtDate(String(lastRej.rejected.at).slice(0, 10))}: ${esc(lastRej.rejected.note)}. Last opp en ny versjon.</div>` : ''}
      ${open ? `<div class="flex flex-col gap-3 pt-2 divider">
        ${v && v.text ? `<div class="card p-4" style="white-space:pre-wrap;font-size:14px;line-height:1.55">${esc(v.text)}</div>` : ''}
        <div><div class="text-xs text-muted mb-1">Versjoner</div><ul class="flex flex-col gap-1">${[...(d.versions || [])].reverse().map((x, i) => `<li class="flex flex-wrap items-center gap-2 text-sm"><b>${esc(x.v)}</b><span class="text-muted">${fmtDate(x.date)} · ${esc(x.byName || '')}${x.note ? ' · ' + esc(x.note) : ''} · ${x.file ? `${esc(x.file.name)} (${fmtSize(x.file.size || 0)})` : 'skrevet i portalen'}${x.approved ? ` · godkjent av ${esc(x.approved.byName || '')}${x.approved.self ? ' ved opplasting' : ''}` : ''}</span>${v && x.id === v.id ? '<span class="chip tone-ok">Gjeldende</span>' : x.status === 'Til godkjenning' ? '<span class="chip tone-warn">Til godkjenning</span>' : x.status === 'Avvist' ? '<span class="chip tone-bad">Avvist</span>' : x.status === 'Erstattet' ? '<span class="chip tone-na">Erstattet før godkjenning</span>' : '<span class="chip tone-na">Utgått</span>'}<button class="btn btn-sm btn-ghost" data-act="adsOpenV" data-id="${esc(d.id)}" data-v="${esc(x.id)}">Åpne</button></li>`).join('')}</ul></div>
        ${d.readReq ? `<div><div class="text-xs text-muted mb-1">Lest og forstått, versjon ${esc(v ? v.v : '')} (${(d.readDepts || []).length ? esc(d.readDepts.map(x => Ads.deptName(x)).join(', ')) : 'alle'})</div><div class="flex flex-wrap gap-1">${rd.map(p => `<span class="chip ${Ads.hasRead(d, p.id) ? 'tone-ok' : 'tone-na'}">${esc(p.name)}</span>`).join('') || '<span class="text-sm text-muted">Ingen brukere i avdelingene.</span>'}</div></div>` : ''}
        ${introSum(d) ? `<p class="text-sm"><span class="text-muted">Prosedyren innfører:</span> ${esc(introSum(d))}${(d.intro || []).some(x => !x.done && (String(x.title || '').trim() || x.link)) ? ' <span class="chip tone-warn">Ikke lagt inn i SMS ennå (venter på godkjenning)</span>' : ' <span class="chip tone-ok">I SMS</span>'}</p>${(d.intro || []).some(x => x.done) ? `<ul class="text-xs text-muted">${d.intro.filter(x => x.done).map(x => `<li>${x.task ? `${esc(x.linkedTo || '')} (oppgave til ${esc(introOwnerName(x.owner))})` : `${esc(INTRO_KIND[x.kind] || '')}: ${esc(x.linkedTo || x.title || '')}${x.linked ? ' (fantes fra før)' : ' (ny)'}`}</li>`).join('')}</ul>` : ''}` : ''}
        ${Ads.canEdit(d) ? `<div class="flex flex-wrap gap-2"><button class="btn btn-sm" data-act="adsNewVer" data-id="${esc(d.id)}">Ny versjon</button><button class="btn btn-sm" data-act="adsEdit" data-id="${esc(d.id)}">Endre</button>${d.archived ? `<button class="btn btn-sm" data-act="adsRestore" data-id="${esc(d.id)}">Gjeninnfør</button>` : `<button class="btn btn-sm" data-act="adsWithdraw" data-id="${esc(d.id)}" title="Dokumentet gjelder ikke lenger. Det som er koblet til det i SMS, blir rødt.">Trekk tilbake</button>`}${u.confirm === d.id ? `<span class="text-sm">Slette dokumentet og alle versjonene?</span><button class="btn btn-sm btn-danger-solid" data-act="adsDel" data-id="${esc(d.id)}">Ja, slett</button><button class="btn btn-sm" data-act="adsDelNo">Avbryt</button>` : `<button class="btn btn-sm btn-danger" data-act="adsDelAsk" data-id="${esc(d.id)}">Slett</button>`}</div>` : ''}
      </div>` : ''}</article>`; };
  return `${head('Landingsplass · ' + a.name, 'SMS – Dokumentasjon', 'Landingsplassens gjeldende dokumenter: flyplasshåndbok, Standing Orders Flying, avdelingenes prosedyrer, instrukser og kart. Alle kan lese. Bare gjeldende, godkjent versjon brukes; nye versjoner gjelder fra de er godkjent, og eldre versjoner beholdes som historikk.', Ads.canNew() && !u.form ? '<button class="btn btn-primary" data-act="adsNew">+ Nytt dokument</button>' : '')}
  ${u.form ? adsForm(u.form) : ''}
  ${toAppr.length ? `<section class="card p-4 mb-4" style="border-color:rgb(var(--warn))" id="adsAppr"><h2 class="h-display text-lg">Til godkjenning: ${toAppr.length} dokument${toAppr.length === 1 ? '' : 'er'}</h2><div class="flex flex-wrap gap-2 mt-2">${toAppr.map(d => `<button class="btn btn-sm" data-act="adsJump" data-id="${esc(d.id)}">${esc(d.title)} · versjon ${esc(Ads.pending(d).v)}</button>`).join('')}</div></section>` : ''}
  ${toRead.length ? `<section class="card p-4 mb-4" style="border-color:rgb(var(--warn))"><h2 class="h-display text-lg">Du må lese ${toRead.length} dokument${toRead.length === 1 ? '' : 'er'}</h2><div class="flex flex-wrap gap-2 mt-2">${toRead.map(d => `<button class="btn btn-sm" data-act="adsJump" data-id="${esc(d.id)}">${esc(d.title)}</button>`).join('')}</div></section>` : ''}
  ${toRev.length ? `<section class="card p-4 mb-4"><h2 class="h-display text-lg">Til revisjon</h2><div class="flex flex-wrap gap-2 mt-2">${toRev.map(d => `<button class="btn btn-sm" data-act="adsJump" data-id="${esc(d.id)}">${esc(d.title)} · ${esc(Ads.reviewTone(d)[1])}</button>`).join('')}</div></section>` : ''}
  <section class="card p-3 mb-3"><div class="grid gap-2 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_1fr]"><input class="input" type="search" placeholder="Søk i tittel, type, avdeling, versjon og tekst …" data-bind="ui.ads.q" data-input="adsFilter" value="${esc(u.q || '')}" aria-label="Søk i dokumenter">
    <select class="select" data-bind="ui.ads.type" data-change="adsFilter" aria-label="Type"><option value="">Alle typer</option>${adsTypes().map(t => `<option ${u.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
    <select class="select" data-bind="ui.ads.st" data-change="adsFilter" aria-label="Status"><option value="">Alle</option>${[['les', 'Må leses av meg'], ['rev', 'Til revisjon'], ['tekst', 'Skrevet i portalen'], ['begrenset', 'BEGRENSET']].map(([k, l]) => `<option value="${k}" ${stF === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select class="select" data-bind="ui.ads.sort" data-change="adsFilter" aria-label="Sortering">${[['tittel', 'Sorter: tittel'], ['type', 'Sorter: type'], ['rev', 'Sorter: revisjonsdato'], ['ny', 'Sorter: nyeste versjon']].map(([k, l]) => `<option value="${k}" ${sortK === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select class="select w-auto" data-bind="ui.ads.dept" data-change="adsFilter" aria-label="Avdeling"><option value="">Alle avdelinger</option><option value="-" ${u.dept === '-' ? 'selected' : ''}>Hele landingsplassen</option>${Ads.depts().map(d => `<option value="${esc(d.id)}" ${u.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div><p class="text-xs text-muted mt-2">Viser ${docs.length} av ${Ads.docs().length} dokumenter.</p></section>
  <section class="flex flex-col gap-2">${docs.map(row).join('') || `<div class="card empty"><p>${Ads.docs().length ? 'Ingen dokumenter matcher filteret.' : 'Ingen dokumenter ennå.' + (Ads.canNew() ? ' Start med flyplasshåndboken og Standing Orders Flying.' : '')}</p></div>`}</section>
  <p class="text-xs text-muted mt-4 max-w-[90ch]">${window.LPP_WEB ? 'Portalen på nett er for ugradert informasjon. Last ikke opp graderte dokumenter.' : `Graderingen er en merking. Portalen beskytter ikke graderte dokumenter: følg reglene for hvor dokumenter merket BEGRENSET kan lagres.${S.storage === 'folder' ? ' Filene ligger i fellesmappen under LPP-data/filer.' : ''}`}</p>`;
}
/* v.02: et dokument kan være en fil eller skrives rett i portalen (tekst). Tekstdokumenter er gyldige i adsTextDays() dager. */
function adsStamp(doc, v, me) { const ok = Ads.canApproveRaw(doc) && !Ads.otherApprovers(doc).length; /* v.17: egengodkjenning bare når ingen andre kan godkjenne */ v.status = ok ? 'Godkjent' : 'Til godkjenning'; if (ok) v.approved = { by: me ? me.id : '', byName: me ? (me.name || me.username) : '', at: nowIso(), self: true }; return ok; }
function adsSrcBlock(f) {
  const txt = f.src === 'text';
  return `<div class="flex flex-col gap-2"><div class="flex flex-wrap gap-4"><label class="flex items-center gap-2 text-sm"><input type="radio" name="adSrc" value="file" data-change="adsSrc" ${txt ? '' : 'checked'}> Last opp fil</label><label class="flex items-center gap-2 text-sm"><input type="radio" name="adSrc" value="text" data-change="adsSrc" ${txt ? 'checked' : ''}> Skriv i portalen</label></div>
    ${txt ? `<textarea class="input" rows="10" data-bind="ui.ads.form.text" placeholder="Skriv dokumentet her. Overskrifter, avsnitt og lister skrives som vanlig tekst." aria-label="Dokumenttekst">${esc(f.text || '')}</textarea><p class="text-xs text-muted">Tekstdokumenter er gyldige i <b>${adsTextDays()} dager</b> (revisjonsdatoen settes automatisk). Innen da må dokumentet revideres eller erstattes av en fil. Bruk det til notater, midlertidige instrukser og utkast, f.eks. et utkast til sikkerhetspolicy.</p>` : `<label class="label" for="adF">Fil</label><input id="adF" type="file" class="text-sm" data-change="adsFile">`}</div>`;
}
/* v.07: «Prosedyren innfører» (etter Heliportal). En prosedyre kan innføre kontroller, kompetansekrav og møter.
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
  return [['f:smgr', 'Safety Manager'], ['f:lpsjef', 'Landingsplassjef'], ['f:opsjef', 'Landingsplassoperativ sjef'], ...(m.depts || []).filter(d => !d.mgmt).map(d => ['l:' + d.id, 'Leder ' + d.name]), ...ppl.map(p => ['u:' + p.id, p.name])];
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
    <div class="flex flex-wrap gap-2">${Object.entries(INTRO_KIND).map(([k, l]) => `<button type="button" class="btn btn-sm" data-act="adsIntroAdd" data-k="${k}">+ ${l}</button>`).join('')}</div></fieldset>`;
}
function adsForm(f) {
  const own = Ads.manager() ? Ads.depts() : Ads.depts().filter(d => Ads.leads().includes(d.id)), isNew = !f.id, nv = f.mode === 'ver';
  if (nv) { const d = Ads.docs().find(x => x.id === f.id) || {}; return `<section class="card p-5 flex flex-col gap-3 mb-4"><h2 class="h-display text-xl">Ny versjon: ${esc(d.title)}</h2>
    <div class="grid gap-3 sm:grid-cols-3"><div><label class="label" for="adV">Versjon</label><input id="adV" class="input" data-bind="ui.ads.form.v" value="${esc(f.v || '')}"></div><div><label class="label" for="adR">Neste revisjon</label><input id="adR" type="date" class="input" data-bind="ui.ads.form.review" value="${esc(f.review || '')}"></div><div><label class="label" for="adN">Hva er endret</label><input id="adN" class="input" data-bind="ui.ads.form.note" value="${esc(f.note || '')}"></div></div>
    ${adsSrcBlock(f)}
    ${d.readReq ? '<p class="text-sm text-muted">Dokumentet krever «lest og forstått». Alle må bekrefte den nye versjonen.</p>' : ''}
    <div class="flex gap-2"><button class="btn btn-primary" data-act="adsSave">Last opp versjon</button><button class="btn" data-act="adsCancel">Avbryt</button></div></section>`; }
  return `<section class="card p-5 flex flex-col gap-3 mb-4"><h2 class="h-display text-xl">${isNew ? 'Nytt dokument' : 'Endre dokument'}</h2>
    <div class="grid gap-3 sm:grid-cols-2"><div class="sm:col-span-2"><label class="label" for="adT">Tittel</label><input id="adT" class="input" data-bind="ui.ads.form.title" value="${esc(f.title || '')}" placeholder="F.eks. Flyplasshåndbok"></div>
      <div><label class="label" for="adTy">Type</label><select id="adTy" class="select" data-bind="ui.ads.form.type" data-change="adsFilter">${adsTypes().map(t => `<option ${f.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div><label class="label" for="adD">Avdeling</label><select id="adD" class="select" data-bind="ui.ads.form.dept">${Ads.manager() ? `<option value="" ${!f.dept ? 'selected' : ''}>Hele landingsplassen</option>` : ''}${own.map(d => `<option value="${esc(d.id)}" ${f.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      <div><label class="label" for="adO">Ansvarlig for revisjon</label><select id="adO" class="select" data-bind="ui.ads.form.owner">${Object.entries(ADS_OWN).map(([k, l]) => `<option value="${k}" ${f.owner === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><label class="label" for="adR">Neste revisjon</label><input id="adR" type="date" class="input" data-bind="ui.ads.form.review" value="${esc(f.review || '')}" ${f.src === 'text' ? 'disabled title="Settes automatisk for tekstdokumenter"' : ''}>${f.src === 'text' ? `<p class="text-xs text-muted mt-1">Tekstdokument: settes til ${adsTextDays()} dager fram.</p>` : ''}</div></div>
    ${window.LPP_WEB ? '<p class="text-sm"><b>Bare ugraderte dokumenter.</b> Portalen på nett er for ugradert informasjon.</p>' : ''}<fieldset ${window.LPP_WEB ? 'hidden' : ''}><legend class="label">Gradering</legend><div class="flex gap-4"><label class="flex items-center gap-2"><input type="radio" name="adG" value="ugradert" data-bind="ui.ads.form.grade" ${f.grade !== 'begrenset' ? 'checked' : ''}>${gradeChip('ugradert')}</label><label class="flex items-center gap-2"><input type="radio" name="adG" value="begrenset" data-bind="ui.ads.form.grade" ${f.grade === 'begrenset' ? 'checked' : ''}>${gradeChip('begrenset')}</label></div></fieldset>
    ${isNew ? `<div class="grid gap-3 sm:grid-cols-[1fr_2fr]"><div><label class="label" for="adV">Versjon</label><input id="adV" class="input" data-bind="ui.ads.form.v" value="${esc(f.v || '1.0')}"></div><div>${adsSrcBlock(f)}</div></div>` : ''}
    ${f.type === 'Prosedyre' ? adsIntroBlock(f) : ''}
    <label class="flex items-center gap-2"><input type="checkbox" data-bind="ui.ads.form.readReq" data-change="adsFilter" ${f.readReq ? 'checked' : ''}><span>Krever «lest og forstått»</span></label>
    ${f.readReq ? `<div><div class="text-xs text-muted mb-1">Hvem skal lese (ingen valgt = alle på landingsplassen)</div><div class="flex flex-wrap gap-1">${Ads.depts().map(d => `<button type="button" class="ctog" aria-pressed="${(f.readDepts || []).includes(d.id)}" data-act="adsReadDept" data-v="${esc(d.id)}">${esc(d.name)}</button>`).join('')}</div></div>` : ''}
    <div class="flex gap-2"><button class="btn btn-primary" data-act="adsSave">${isNew ? 'Last opp' : 'Lagre'}</button><button class="btn" data-act="adsCancel">Avbryt</button></div></section>`;
}
function viewAdsSettings() {
  const t = S.ui.adsTypes != null ? S.ui.adsTypes : adsTypes().join('\n');
  const tv = S.ui.adsTextDays != null ? S.ui.adsTextDays : adsTextDays();
  return `${head('Master Admin', 'SMS – dokumentasjon', 'Dokumenttypene som kan velges på alle landingsplasser, og hvor lenge et dokument skrevet rett i portalen er gyldig.')}
  <section class="card p-5 flex flex-col gap-3 max-w-[640px]"><label class="label" for="adsTy">Dokumenttyper (én per linje)</label><textarea id="adsTy" class="input" rows="9" data-bind="ui.adsTypes">${esc(t)}</textarea>
    <label class="label" for="adsTv">Gyldighet for tekstdokumenter skrevet i portalen (dager)</label><div class="flex flex-wrap items-center gap-2"><input id="adsTv" class="input !w-28" type="number" min="1" max="3650" data-bind="ui.adsTextDays" value="${esc(String(tv))}"><span class="text-sm text-muted">Et tekstdokument (f.eks. et notat eller en midlertidig instruks) får revisjonsdato ${esc(String(tv))} dager fram, og må revideres eller erstattes av en fil innen da. Standard 7.</span></div>
    <div><button class="btn btn-primary" data-act="adsTypesSave">Lagre</button></div></section>`;
}
/* Master Admin: innstillinger og data for SMS per landingsplass (risikokriterier, admin-modus for sentrale krav, eksport, import og nullstilling). */
/* Master Admin: SMS-registrene per landingsplass. Tømming fjerner registeret helt, og landingsplassen starter på nytt med «Ta i bruk SMS».
   Sentrale innstillinger (master) ligger for seg og berøres ikke. */
const SmsAdmin = {
  info: null, busy: false, confirm: null,
  async load() {
    if (this.busy) return; this.busy = true; const out = {};
    for (const a of allAirports()) { try { const d = await Store.modGet('sms', a.id); out[a.id] = d && Object.keys(d).length ? { used: true, reports: (d.reports || []).length, risks: (d.risks || []).length } : { used: false }; } catch { out[a.id] = { error: true }; } }
    this.info = out; this.busy = false; if (['smsdata', 'smsinnst'].includes(S.view)) renderMain();
  },
  async clear(ids, what) {
    let n = 0;
    for (const aid of ids) {
      const d = await Store.modGet('sms', aid); if (!d || !Object.keys(d).length) continue;
      await Store.modPatch('sms', aid, { v: 1, keys: Object.fromEntries(Object.keys(d).map(k => [k, { t: 'set', del: true }])) }); n++;
    }
    Toast.ok(`${what}: ${n} SMS-register${n === 1 ? '' : 'e'} er tømt.`); this.confirm = null; this.info = null; this.load();
  }
};
function viewSmsSettings() {
  const as = airportList(), I = SmsAdmin.info, c = SmsAdmin.confirm;
  if (!I && !SmsAdmin.busy) setTimeout(() => SmsAdmin.load(), 0);
  const used = I ? as.filter(a => I[a.id] && I[a.id].used) : [];
  const st = a => !I ? '<span class="text-muted text-sm">Henter …</span>' : !I[a.id] ? '' : I[a.id].error ? '<span class="chip tone-bad">Kunne ikke lese</span>' : !I[a.id].used ? '<span class="chip tone-na">Ikke tatt i bruk</span>' : `<span class="text-sm">${I[a.id].reports} rapporter · ${I[a.id].risks} ORM</span>`;
  const conf = (key, text, act, extra = '') => c === key ? `<div class="flex flex-wrap items-center gap-2"><span class="text-sm">${text} Dette kan ikke angres. Ta gjerne en sikkerhetskopi først.</span><button class="btn btn-sm btn-danger-solid" data-act="${act}" ${extra}>Ja, tøm</button><button class="btn btn-sm" data-act="smsClearCancel">Avbryt</button></div>` : null;
  return `${head('Master Admin · SMS', 'Data per landingsplass', 'SMS-registeret for hver landingsplass: status og tømming. Risikokriterier, roller, møteforum, kontroller og farebibliotek endres i master-innstillingene og gjelder alle landingsplasser.', '')}
  <section class="card p-5 flex flex-col gap-3 min-w-0">
    <h2 class="h-display text-xl">Tøm SMS-data</h2>
    <p class="text-sm text-muted max-w-[80ch]">Tømming fjerner hele SMS-registeret for landingsplassen: saker, ORM, møter, kontroller, revisjoner, sikkerhetsmeldinger, organisasjon, kompetanse og logg. Neste gang SMS åpnes, starter landingsplassen på nytt med «Ta i bruk SMS». Master-innstillingene og de andre modulene berøres ikke.</p>
    <div class="flex flex-col gap-2">
      ${conf('all', `Tømme SMS for alle ${used.length} landingsplasser som har tatt SMS i bruk?`, 'smsClearAll') || `<div><button class="btn btn-danger" data-act="smsAsk" data-v="all" ${used.length ? '' : 'disabled'}>Tøm SMS for alle landingsplasser</button></div>`}
    </div>
  </section>
  <section class="card min-w-0">${as.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Landingsplass</th><th>Safety Manager</th><th>Status</th><th class="w-[300px]"><span class="sr-only">Handling</span></th></tr></thead><tbody>${as.map(a => `<tr><td class="font-semibold">${esc(a.name)}</td><td class="text-sm">${(S.contacts || {})[a.id] ? esc(S.contacts[a.id].join(', ')) : '<span class="chip tone-warn">Mangler Safety Manager</span>'}</td><td>${st(a)}</td>
    <td>${conf('one:' + a.id, `Tømme SMS for ${esc(a.name)}?`, 'smsClearOne', `data-id="${esc(a.id)}"`) || `<div class="flex flex-wrap gap-1.5">${I && I[a.id] && I[a.id].used ? `<button class="btn btn-sm btn-danger" data-act="smsAsk" data-v="one:${esc(a.id)}">Tøm</button>` : ''}</div>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><p>Ingen landingsplasser registrert.</p></div>'}</section>`;
}

/* ===== Admin: Flyplasser ===== */
/* Ved ny landingsplass velges bare lokal administrator (blant brukerne, eller en ny bruker). Lokal administrator lager resten av brukerne
   og gir funksjonene Landingsplassjef, LPOS og Safety Manager under Brukere og organisasjon. */
const KEY_PEOPLE = [['admin', 'Safety Manager', 'Ansvarlig for styringssystemet. Lager brukerne og setter opp avdelinger, roller og ledelsesfunksjoner på landingsplassen.']];
function keyPeopleForm(d) {
  const list = (S.ui.users.list || []).filter(x => !x.disabled && x.role !== 'admin' && x.role !== 'mlfm'), kp = d.keyPeople || {};
  return `<fieldset><legend class="label">Safety Manager</legend>
    <p class="text-xs text-muted mb-2">Landingsplassen trenger bare en Safety Manager for å komme i gang. Safety Manager lager resten av brukerne og gir funksjonene Landingsplassjef og LPOS, og setter opp avdelinger og roller under Brukere og organisasjon. Velg «+ Ny bruker …» for å opprette brukeren her. Den får et midlertidig passord som vises etter lagring.</p>
    ${!S.ui.users.list ? '<p class="text-sm text-muted">Henter brukere …</p>' : `<div class="grid gap-3 sm:grid-cols-2">${KEY_PEOPLE.map(([k, l, h]) => `<div><label class="label" for="apKey-${k}">${l}</label><select id="apKey-${k}" class="select" data-change="apKey" data-k="${k}"><option value="">Ingen valgt</option><option value="new" ${kp[k] === 'new' ? 'selected' : ''}>+ Ny bruker …</option>${list.map(x => `<option value="${esc(x.id)}" ${kp[k] === x.id ? 'selected' : ''}>${esc(x.name || x.username || x.email)}</option>`).join('')}</select>
      ${kp[k] === 'new' ? `<div class="flex flex-col gap-2 mt-2"><input id="apNewU-${k}" class="input font-mono" placeholder="${UNL()}, f.eks. ola.nordmann@eksempel.no" autocomplete="off" autocapitalize="none" spellcheck="false" data-bind="ui.airports.draft.newUsers.${k}.username" value="${esc(((d.newUsers || {})[k] || {}).username || '')}" aria-label="Brukernavn for ny ${l.toLowerCase()}"><input class="input" placeholder="Fullt navn" data-bind="ui.airports.draft.newUsers.${k}.name" value="${esc(((d.newUsers || {})[k] || {}).name || '')}" aria-label="Navn for ny ${l.toLowerCase()}"></div>` : ''}
      ${h ? `<p class="text-xs text-muted mt-1">${h}</p>` : ''}</div>`).join('')}</div>`}
  </fieldset>`;
}
async function applyKeyPeople(aid, kp, nu) {
  kp = { ...(kp || {}) }; const secrets = [], made = {};
  /* Nye brukere opprettes først. Samme brukernavn i flere felt gir én bruker med alle funksjonene. */
  for (const [k] of KEY_PEOPLE) {
    if (kp[k] !== 'new') continue;
    const x = (nu || {})[k] || {}, un = String(x.username).trim().toLowerCase();
    if (made[un]) { kp[k] = made[un]; continue; }
    const funcs = KEY_PEOPLE.filter(([f]) => f !== 'admin' && kp[f] === 'new' && String(((nu || {})[f] || {}).username || '').trim().toLowerCase() === un).map(([f]) => f);
    const isAdm = kp.admin === 'new' && String(((nu || {}).admin || {}).username || '').trim().toLowerCase() === un;
    if (isAdm && !funcs.includes('smgr')) funcs.push('smgr');
    try { const j = await UserSvc.create({ username: un, name: String(x.name).trim(), email: '', role: isAdm || funcs.length ? 'mgmt' : 'user', airportIds: [aid], funcs });
      made[un] = j.user.id; kp[k] = j.user.id; S.ui.users.list = [...(S.ui.users.list || []), j.user]; secrets.push({ name: j.user.name, username: j.user.username, pw: j.tempPassword }); }
    catch (e) { kp[k] = ''; Toast.err(`${un} ble ikke opprettet: ${dbMsg(e)}`); }
  }
  if (secrets.length) { S.ui.airports.secrets = secrets; renderMain(); }
  const newIds = new Set(Object.values(made));
  const ids = [...new Set(Object.values(kp).filter(v => v && v !== 'new' && !newIds.has(v)))]; if (!ids.length) { await refreshStaff(); return; }
  const done = [];
  for (const id of ids) {
    const x = (S.ui.users.list || []).find(y => y.id === id); if (!x) continue;
    const funcs = new Set(x.funcs || []); ['lpsjef', 'smgr'].forEach(f => { if (kp[f] === id) funcs.add(f); }); if (kp.admin === id) funcs.add('smgr');
    const role = funcs.size && ['user', 'reader'].includes(x.role) ? 'mgmt' : x.role;
    try { const j = await UserSvc.update(id, { role, airportIds: [...new Set([...(x.airportIds || []), aid])], funcs: [...funcs] }); S.ui.users.list = S.ui.users.list.map(y => y.id === id ? j.user : y); done.push(x.name || x.username); }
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
    ['Safety Manager', st.some(p => (p.funcs || []).includes('smgr')), 'brukere'],
    ['Landingsplassjef', has('lpsjef'), 'brukere'],
    ['Safety Manager', has('smgr'), 'brukere']];
  if (modOn('sms')) steps.push(
    ['SMS tatt i bruk', !!(sms && Object.keys(sms).length), 'sms'],
    ['Avdelingsledere satt', depts.length > 0 && depts.some(d => d.leader), 'avd'],
    ['Roller fordelt', depts.some(d => (d.duties || []).some(u => (u.holders || []).length)), 'avd']);
  return steps;
}
/* Ledelsen på landingsplassen: Safety Manager, LPOS og Landingsplassjef (pluss lokal administrator), med «Mangler» der ingen er satt. */
const KEY_FUNCS = [['smgr', 'Safety Manager', 'SM'], ['opsjef', 'Landingsplassoperativ sjef', 'LPOS'], ['lpsjef', 'Landingsplassjef', 'LPS']];
function staffLine(a, compact) {
  const st = (S.staff || {})[a.id] || [];
  const who = f => st.filter(p => (p.funcs || []).includes(f)).map(p => p.name);
  const adm = [];
  /* v76: label over navnet, ingen avkorting – lange navn og lange titler brytes i stedet for å gå ut av kortet. */
  const row = (label, names) => `<div class="text-sm" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);column-gap:12px;align-items:baseline"><span class="text-muted">${esc(label)}</span>${names.length ? `<b class="text-right" style="overflow-wrap:anywhere">${esc(names.join(', '))}</b>` : '<span class="chip tone-warn justify-self-end">Mangler</span>'}</div>`;
  return `<div class="flex flex-col gap-1">${KEY_FUNCS.map(([f, l, sh]) => row(compact ? sh : l, who(f))).join('')}</div>`;
}
const setupLine = a => staffLine(a, true);
function setupSection(a, mc) {
  if (!(S.role.canAdmin || isSmUser(ME()))) return '';
  const steps = setupSteps(a, mc && mc.sms); if (mc === null && modOn('sms')) return '';
  const left = steps.filter(x => !x[1]).length; if (!left) return '';
  return `<section class="card p-4 flex flex-col gap-3 min-w-0" style="border-color:rgb(var(--warn) / .6)"><div class="flex flex-wrap items-baseline justify-between gap-2"><h2 class="h-display text-xl">Oppstart av landingsplassen</h2><span class="text-sm text-muted">${steps.length - left} av ${steps.length} er på plass</span></div>
    <ol class="flex flex-col gap-1.5 text-sm">${steps.map(([l, ok, to]) => `<li class="flex flex-wrap items-center gap-2"><span class="chip ${ok ? 'tone-ok' : 'tone-na'}">${ok ? 'Ferdig' : 'Gjenstår'}</span><span>${esc(l)}</span>${ok ? '' : to === 'avd' ? `<button type="button" class="link text-muted" data-act="openOrg" data-id="${esc(a.id)}">Brukere og organisasjon → Avdelinger og roller</button>` : `<a class="underline text-muted" href="#${to}">${to === 'brukere' ? 'Brukere og organisasjon' : 'Åpne SMS'}</a>`}</li>`).join('')}</ol>
    <p class="text-xs text-muted">Landingsplassjef og Safety Manager settes som ledelsesfunksjoner på brukeren. Avdelinger, ledere, stedfortredere og roller settes av Safety Manager under Brukere og organisasjon → Avdelinger og roller.</p></section>`;
}

/* Regelverksprofil: militær landingsplass, EASA-sertifisert eller begge. Profilen styrer roller, kontroller, farer, myndighet, samsvarsovervåking og rapporter. */
const apTypeOf = d => d.mil && d.easa ? 'Kombinert' : d.easa ? 'Sivil' : 'Militær';
const apProfileLabel = a => { const p = a ? (a.mil !== undefined || a.easa !== undefined ? { mil: !!a.mil, easa: !!a.easa } : { mil: a.type !== 'Sivil', easa: a.type === 'Sivil' || a.type === 'Kombinert' }) : { mil: true, easa: false }; return [p.mil ? 'Militær landingsplass' : '', p.easa ? 'EASA-sertifisert' : ''].filter(Boolean).join(' · '); };
function apProfileForm(d, isNew) {
  const was = !isNew && (S.data.airports[S.ui.airports.editing] || {}).easa;
  return `<fieldset class="flex flex-col gap-2"><legend class="label">Regelverk (kryss av for ett eller begge)</legend>
    <label class="check"><input type="checkbox" data-bind="ui.airports.draft.mil" data-change="apProfile" ${d.mil ? 'checked' : ''}><span><b>Militær landingsplass</b>: Luftforsvarets bestemmelser. Myndighet: MLFM.</span></label>
    <label class="check"><input type="checkbox" data-bind="ui.airports.draft.easa" data-change="apProfile" ${d.easa ? 'checked' : ''}><span><b>EASA-sertifisert</b>: forordning (EU) 139/2014. Myndighet: Luftfartstilsynet.</span></label>
    ${d.easa ? `<div class="grid gap-3 sm:grid-cols-3 mt-1">
      <div><label class="label" for="apCert">Sertifikatnummer</label><input id="apCert" class="input font-mono" maxlength="60" data-bind="ui.airports.draft.certNo" value="${esc(d.certNo || '')}"></div>
      <div><label class="label" for="apCode">Kodetall</label><select id="apCode" class="select" data-bind="ui.airports.draft.codeNumber"><option value="">Velg …</option>${[1, 2, 3, 4].map(n => `<option value="${n}" ${+d.codeNumber === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    </div>
    <label class="check"><input type="checkbox" data-bind="ui.airports.draft.lessComplex" data-change="apProfile" ${d.lessComplex ? 'checked' : ''}><span><b>Mindre kompleks organisasjon</b>: settes etter avklaring med Luftfartstilsynet. Styrer hvilke roller én person kan ha samtidig.</span></label>
    ${d.lessComplex ? `<div><label class="label" for="apLcRef">Hvor avklaringen er dokumentert</label><input id="apLcRef" class="input" maxlength="300" data-bind="ui.airports.draft.lessComplexRef" value="${esc(d.lessComplexRef || '')}" placeholder="F.eks. brev fra Luftfartstilsynet, dato og referanse"></div>` : ''}
    ${!isNew && !was ? '<p class="text-xs text-muted">Landingsplassen er i drift. Når EASA krysses av nå, kommer EASA-innholdet som forslag. Safety Manager tar det i bruk.</p>' : ''}` : ''}
  </fieldset>`;
}
function viewAirports() {
  const as = airportList(), arch = allAirports().filter(a => a.archived), u = S.ui.airports, d = u.draft;
  const form = d ? `<section class="card p-5 flex flex-col gap-3 min-w-0">
      <h2 class="h-display text-xl">${u.editing === 'new' ? 'Ny landingsplass' : 'Rediger landingsplass'}</h2>
      <div class="grid gap-3 sm:grid-cols-[minmax(0,2fr)_120px]">
        <div><label class="label" for="apName">Navn</label><input id="apName" class="input" data-bind="ui.airports.draft.name" value="${esc(d.name)}" placeholder="F.eks. Flystasjon Nord"></div>
        <div><label class="label" for="apIcao">ICAO</label><input id="apIcao" class="input font-mono uppercase" maxlength="4" data-bind="ui.airports.draft.icao" value="${esc(d.icao)}" placeholder="ENXX"></div>
      </div>
      ${apProfileForm(d, u.editing === 'new')}
      ${u.editing === 'new' ? keyPeopleForm(d) : ''}
      <div class="flex gap-2"><button class="btn btn-primary" data-act="apSave">Lagre landingsplass</button><button class="btn" data-act="apCancel">Avbryt</button></div>
    </section>` : '';
  return `${head('Master Admin', 'Landingsplassregister', `Landingsplassene i portalen. Organisasjonen (avdelinger, roller og kompetanse) settes opp av Safety Manager på hver landingsplass.`, d ? '' : `<button class="btn btn-primary" data-act="apNew">Legg til landingsplass</button>`)}
  ${u.secrets ? `<section class="card p-5 flex flex-col gap-2 min-w-0" style="border-color:rgb(var(--warn))"><h2 class="h-display text-xl">Nye brukere</h2>
    <p class="text-sm">Gi brukernavn og midlertidig passord til hver person på en sikker måte. Passordene vises bare nå, og må byttes ved første innlogging.</p>
    ${u.secrets.map(x => `<div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px]"><b>${esc(x.name)}</b><span>${UNL()}: <b class="font-mono">${esc(x.username)}</b></span><span>Passord: <b class="font-mono select-all" style="letter-spacing:.04em">${esc(x.pw)}</b></span></div>`).join('')}
    <div><button class="btn btn-sm" data-act="apSecretsClose">Jeg har notert passordene</button></div></section>` : ''}
  ${form}
  <section class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    ${as.length ? as.map(a => `<article class="card p-4 flex flex-col gap-3 min-w-0">
      <div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="font-semibold text-[15px] truncate">${esc(a.name)}</div><div class="text-xs text-muted">${esc(apProfileLabel(a))}${a.demo ? ' · Eksempel' : ''}</div></div>${a.icao ? `<span class="sign">${esc(a.icao)}</span>` : ''}</div>
      ${setupLine(a)}
      ${u.confirmDel === a.id
        ? `<div class="flex flex-wrap items-center gap-2"><span class="text-sm">Arkivere landingsplassen? Den skjules for alle brukere, men SMS og dokumentasjonen beholdes. Du kan gjenopprette den her.</span><button class="btn btn-sm btn-danger-solid" data-act="apArchive" data-id="${a.id}">Ja, arkiver</button><button class="btn btn-sm" data-act="apCancelDel">Avbryt</button></div>`
        : `<div class="flex flex-wrap gap-1.5"><button class="btn btn-sm" data-act="apEdit" data-id="${a.id}">✏️ Endre</button><button class="btn btn-sm" data-act="apOpen" data-id="${a.id}">Åpne SMS</button><button class="btn btn-sm btn-danger" data-act="apAskDel" data-id="${a.id}">Arkiver</button></div>`}
    </article>`).join('') : `<div class="card empty sm:col-span-2 xl:col-span-3"><h3>Ingen landingsplasser</h3><p>Legg til landingsplassene som skal bruke portalen.</p></div>`}
  </section>
  ${arch.length ? `<section class="card min-w-0"><div class="p-4 pb-2"><h2 class="h-display text-xl">Arkiverte landingsplasser</h2><p class="text-sm text-muted">Skjult for alle brukere. SMS og dokumentasjonen er tatt vare på og kommer tilbake ved gjenoppretting.</p></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Landingsplass</th><th>Arkivert</th><th><span class="sr-only">Handling</span></th></tr></thead><tbody>${arch.map(a => `<tr><td class="font-semibold">${esc(a.name)}${a.icao ? ` <span class="font-mono text-xs">${esc(a.icao)}</span>` : ''}</td><td class="text-sm">${esc(fmtDate(a.archived))}${a.archivedBy ? ' av ' + esc(a.archivedBy) : ''}</td>
      <td><div class="flex flex-wrap gap-1.5 justify-end">${u.confirmDel === a.id ? `<span class="text-sm">Slette for godt fra registeret? Dette kan ikke angres. Ta en sikkerhetskopi først.</span><button class="btn btn-sm btn-danger-solid" data-act="apDelete" data-id="${a.id}">Ja, slett for godt</button><button class="btn btn-sm" data-act="apCancelDel">Avbryt</button>` : `<button class="btn btn-sm" data-act="apRestore" data-id="${a.id}">Gjenopprett</button><button class="btn btn-sm btn-danger" data-act="apAskDel" data-id="${a.id}">Slett for godt</button>`}</div></td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
}

/* Hvilke tilbakemeldinger lokal administrator ser: forslag til egne landingsplasser, og det hen selv har sendt videre. */
function fbWaiting() { const me = ME() || {}; return (S.feedback || []).filter(f => !['behandlet', 'avvist'].includes(f.status) && (S.role.canAdmin ? (f.to || 'master') === 'master' : fbMine(f, me) && f.to === 'sm')).length; }
function fbMine(x, me) { const ids = (me && me.airportIds) || []; return (x.to === 'sm' && ids.includes(x.airportId)) || (x.forwardedById && x.forwardedById === me.id); }
/* ===== Tilbakemeldinger: «Meld feil eller forslag» nederst i menyen. Siden og landingsplassen følger med. Master Admin ser alt under Generelt → Tilbakemeldinger. ===== */
function pageLabel() {
  const v = S.view, r = ROUTES[v] || {}; let label = r.label || v;
  if (v === 'sms' && SmsHost.views && SmsHost.views[SmsHost.view]) label = 'SMS → ' + SmsHost.views[SmsHost.view][0];
  if (v === 'brukere') label = 'Brukere og organisasjon → ' + (USERS_TABS.find(t => t[0] === usersTab()) || ['', ''])[1];
  return label;
}
/* Feil går til Master Admin. Forslag går til lokal administrator på landingsplassen – unntatt når avsenderen selv er lokal administrator eller Master Admin, eller ingen landingsplass er valgt. */
function fbTarget(kind) { const me = ME() || {}, a = curAirport(); return kind === 'forslag' && a && !['admin', 'mlfm'].includes(me.role) && !isSmUser(me) ? 'sm' : 'master'; }
function viewFeedbackHandleModal(m) {
  const f = (S.feedback || []).find(x => x.id === m.id) || {};
  return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-4" role="dialog" aria-modal="true" aria-labelledby="fbhTitle" style="width:min(600px,100%)">
    <div class="flex items-start justify-between gap-3"><h2 class="h-display text-2xl" id="fbhTitle">Behandle forslag</h2><button class="btn btn-sm btn-ghost" data-act="closeModal" aria-label="Lukk">✕</button></div>
    <div class="card p-3 text-sm" style="white-space:pre-wrap">${esc(f.text || '')}</div><p class="text-xs text-muted">Fra ${esc(f.by || '')} · ${esc(f.page || '')} · ${esc(f.at ? new Date(f.at).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }) : '')}</p>
    <div><label class="label" for="fbAnswer">Svar eller begrunnelse</label><textarea id="fbAnswer" class="textarea" rows="4" data-input="feedbackAnswer" placeholder="Hva gjør dere med forslaget? Begrunnelsen følger med hvis du sender det videre.">${esc(m.answer || '')}</textarea></div>
    <div class="flex flex-wrap items-center justify-end gap-2"><button class="btn" data-act="closeModal">Avbryt</button><button class="btn" data-act="feedbackDecide" data-v="reject">Avvis</button><button class="btn" data-act="feedbackDecide" data-v="forward">Send til Master Admin</button><button class="btn btn-primary" data-act="feedbackDecide" data-v="done">Merk behandlet</button></div>
  </div></div>`;
}
/* ===== Hjelp: veiledningen for rollen. Teksten ligger i filen (template#help-*), bygget fra src/help/*.md. ===== */
const HELP_GUIDES = [['bruker', 'Veiledning for bruker'], ['leder', 'Veiledning for avdelingsleder'], ['sm', 'Veiledning for Safety Manager og ledelsen'], ['admin', 'Veiledning for Master Admin']];
const isLps = u => !!u && u.role === 'mgmt' && (u.funcs || []).includes('lpsjef');
function helpGuide() {
  const me = ME(); if (!me) return 'bruker';
  if (me.role === 'admin') return 'admin';
  if (me.role === 'mgmt' || isSmUser(me) || hasFull(me)) return 'sm';
  if (isLeader(me)) return 'leder';
  return 'bruker';
}
/* v.19: hver veiledning starter med KI-merkingen, både på skjermen og på utskriften. */
function helpHtml(k) { const t = document.getElementById('help-' + k); return `<p class="help-fig" style="font-style:normal">${esc(KI_MARK)}</p>` + (t ? t.innerHTML : '<p>Veiledningen mangler i denne filen.</p>'); }
function viewHelpModal(m) {
  const g = HELP_GUIDES.find(x => x[0] === m.guide) || HELP_GUIDES[0];
  return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-3" role="dialog" aria-modal="true" aria-labelledby="helpTitle" style="width:min(900px,100%);max-height:92vh">
    <div class="flex items-start justify-between gap-3"><div><div class="eyebrow">Veiledning · LuBaS-portalen ${esc(VER)}</div><h2 class="h-display text-2xl" id="helpTitle">${esc(g[1])}</h2></div><span class="flex gap-2"><button class="btn btn-sm" data-act="helpPrint">Skriv ut</button><button class="btn btn-sm btn-ghost" id="helpClose" data-act="closeModal" aria-label="Lukk">✕</button></span></div>
    <div class="seg seg-plain" role="tablist" aria-label="Veiledninger">${HELP_GUIDES.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === g[0]}" aria-pressed="${k === g[0]}" data-act="helpPick" data-v="${k}">${esc(l.replace('Veiledning for ', '').replace(/^./, c => c.toUpperCase()))}</button>`).join('')}</div>
    <div id="helpBody" class="help-body card p-5" style="overflow:auto;min-height:0">${helpHtml(g[0])}</div>
    <p class="text-xs text-muted">Finner du feil i veiledningen, bruk «Meld feil eller forslag».</p>
  </div></div>`;
}
function viewFeedbackModal(m) {
  const d = m.draft, a = curAirport();
  return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-4" role="dialog" aria-modal="true" aria-labelledby="fbTitle" style="width:min(560px,100%)">
    <div class="flex items-start justify-between gap-3"><h2 class="h-display text-2xl" id="fbTitle">Meld feil eller forslag</h2><button class="btn btn-sm btn-ghost" data-act="closeModal" aria-label="Lukk">✕</button></div>
    <p class="text-sm text-muted">Siden du står på (<b>${esc(pageLabel())}</b>)${a ? ` og landingsplassen (<b>${esc(a.name)}</b>)` : ''} følger med automatisk. ${fbTarget(d.kind) === 'sm' ? 'Forslag går til Safety Manager, som svarer eller sender det videre til Master Admin.' : 'Feil går rett til Master Admin.'}</p>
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
  const act = f => done(f) ? stat(f) : local ? (f.to === 'sm' ? `<button class="btn btn-sm" data-act="feedbackHandle" data-id="${esc(f.id)}">Behandle</button>` : '<span class="chip tone-info">Sendt til Master Admin</span>')
    : f.to === 'sm' ? stat(f) : `<button class="btn btn-sm" data-act="feedbackDone" data-id="${esc(f.id)}">Merk behandlet</button>`;
  const row = f => `<tr class="${done(f) ? 'is-muted' : ''}"><td class="whitespace-nowrap tabnum text-sm">${esc(new Date(f.at).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }))}</td><td><span class="chip ${f.kind === 'feil' ? 'tone-bad' : 'tone-info'}">${f.kind === 'feil' ? 'Feil' : 'Forslag'}</span></td>
    <td class="text-sm" style="min-width:260px"><div style="white-space:pre-wrap">${esc(f.text)}</div>${via(f)}${ans(f)}</td><td class="text-xs text-muted">${esc(f.page || '')}${f.airport ? '<br>' + esc(f.airport) : ''}</td><td class="text-xs">${esc(f.by || '')}<br><span class="text-muted">${esc(f.role || '')} · v${esc(String(f.version || ''))}</span></td>
    <td>${act(f)}</td></tr>`;
  const filters = local ? [['nye', 'Nye'], ['behandlet', 'Behandlet'], ['alle', 'Alle']] : [['nye', 'Nye'], ['lokal', 'Hos Safety Manager'], ['behandlet', 'Behandlet'], ['alle', 'Alle']];
  const seg = `<div class="seg seg-plain" role="group">${filters.map(([k, l]) => `<button type="button" aria-pressed="${fl === k}" data-act="feedbackFilter" data-v="${k}">${l}</button>`).join('')}</div>`;
  const bar = `<div class="flex flex-wrap items-center gap-2">${seg}<button class="btn" data-act="feedbackReload">Oppdater</button>${local ? '' : '<button class="btn" data-act="feedbackCsv">Last ned CSV</button>'}</div>`;
  const table = `${u.error ? `<div class="card p-4 text-sm" style="border-color:rgb(var(--bad))">${esc(u.error)}</div>` : ''}
  <section class="card min-w-0">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Tid</th><th>Type</th><th>Melding</th><th>Side</th><th>Fra</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : `<div class="empty"><p>${u.loading ? 'Henter …' : (local ? 'Ingen forslag' : 'Ingen tilbakemeldinger') + (fl === 'nye' ? ' som venter' : '') + '.'}</p></div>`}</section>`;
  if (local) return `<section class="card p-4 mb-4 flex flex-wrap items-center justify-between gap-3"><p class="text-sm text-muted max-w-[70ch]">Forslag fra brukerne på landingsplassen. Safety Manager svarer og merker behandlet, avviser, eller sender videre til Master Admin med en begrunnelse. Feil går rett til Master Admin.</p>${bar}</section>${table}`;
  return `${head('Master Admin', 'Tilbakemeldinger', 'Feil meldt med «Meld feil eller forslag», og forslag Safety Manager har sendt videre. Listen hentes på nytt hver gang siden åpnes.', bar)}${table}`;
}
const csvCell = v => { const t = String(v ?? '').replace(/"/g, '""'); return /[";\n\r]/.test(t) ? `"${t}"` : t; };
function feedbackCsv() {
  const rows = [['Tid', 'Type', 'Status', 'Melding', 'Side', 'Landingsplass', 'Fra', 'Tilgang', 'Versjon', 'Via Safety Manager', 'Begrunnelse/svar']].concat((S.feedback || []).map(f => [new Date(f.at).toLocaleString('nb-NO'), f.kind, f.status || 'ny', f.text, f.page, f.airport, f.by, f.role, f.version, f.forwardedBy || '', f.forwardNote || f.answer || '']));
  return '﻿' + [...rows, [], [docMark() + ' ' + GRAD_NOTE]].map(r => r.map(csvCell).join(';')).join('\r\n');
}

/* ===== MLFM: oversendte saker fra landingsplassene, tilsyn og avvik fra MLFM på tvers. MLFM-brukeren og Master Admin. ===== */
const MLFM_ST = { sendt: ['Ny oversendelse', 'tone-warn'], mottatt: ['Mottatt', 'tone-info'], behandling: ['Under behandling', 'tone-info'], info: ['Venter på landingsplassen', 'tone-warn'], besvart: ['Svar fra landingsplassen', 'tone-warn'], avsluttet: ['Avsluttet', 'tone-ok'] };
async function loadMlfm() {
  const u = S.ui.mlfm; if (u.loading) return; u.loading = true;
  try { u.items = (await Store.mlfmList()).filter(x => x.authority !== 'LT'); u.error = null; } catch (e) { u.error = dbMsg(e); }
  try { u.sms = (await Api.call('mlfmOverview')).map(r => ({ a: S.data.airports[r.aid] || { id: r.aid, name: r.aid }, revs: r.revs, avvik: r.avvik })).filter(r => S.data.airports[r.a.id]); } catch (e) { u.sms = []; u.error = u.error || dbMsg(e); }
  u.loading = false; u.at = Date.now(); if (S.view === 'mlfm') renderAll(); else renderRail();
};
function viewMlfm() {
  const u = S.ui.mlfm; if (!u.at || Date.now() - u.at > 20000) setTimeout(loadMlfm, 0);
  const items = u.items || [], fl = u.filter || 'oppgaver', isM = (ME() || {}).role === 'mlfm' || S.role.canAdmin;
  const list = items.filter(x => fl === 'alle' || (fl === 'oppgaver' ? ['sendt', 'mottatt', 'besvart', 'behandling'].includes(x.status || 'sendt') : fl === 'venter' ? x.status === 'info' : x.status === 'avsluttet'));
  const st = x => { const [l, c] = MLFM_ST[x.status || 'sendt'] || [x.status, 'tone-na']; return `<span class="chip ${c}">${esc(l)}</span>`; };
  const when = t => t ? new Date(t).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const cnt = k => items.filter(x => (x.status || 'sendt') === k).length;
  const tiles = `<section class="grid gap-3 mb-4" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${[['sendt', 'Nye oversendelser'], ['besvart', 'Svar mottatt'], ['behandling', 'Under behandling'], ['info', 'Venter på landingsplassen'], ['avsluttet', 'Avsluttet']].map(([k, l]) => `<div class="card p-3"><div class="text-xs text-muted">${l}</div><div class="h-display text-2xl tabnum">${cnt(k)}</div></div>`).join('')}</section>`;
  const open = x => x.id !== u.open ? '' : `<tr><td colspan="6" style="background:rgb(var(--surface-2,245 247 250))"><div class="grid gap-3 md:grid-cols-2 p-2">
      <div><div class="eyebrow mb-1">Hendelsesforløp</div><ul class="text-sm" style="list-style:disc;padding-left:18px">${(x.log || []).map(e => `<li><span class="text-muted tabnum">${esc(when(e.at))}</span> ${esc(e.by || '')}: ${esc(e.what || '')}${e.text ? ` – <i>${esc(e.text)}</i>` : ''}</li>`).join('')}</ul>
        <div class="flex flex-wrap gap-2 mt-3">${x.html ? `<button class="btn btn-sm" data-act="mlfmDownload" data-id="${esc(x.id)}">Last ned rapporten</button>` : ''}${S.role.canAdmin ? `<button class="btn btn-sm" data-act="hubOpen" data-id="${esc(x.airportId)}">Åpne SMS</button>` : ''}</div></div>
      ${isM ? `<div><label class="label" for="mlfmNote">Melding til landingsplassen</label><textarea id="mlfmNote" class="textarea" rows="3" data-input="mlfmNote" placeholder="Spørsmål, vurdering eller konklusjon. Følger med i hendelsesforløpet.">${esc(u.note || '')}</textarea>
        <div class="flex flex-wrap gap-2 mt-2">${(x.status || 'sendt') === 'sendt' || x.status === 'besvart' ? `<button class="btn btn-sm" data-act="mlfmSet" data-id="${esc(x.id)}" data-v="mottatt">Kvitter mottatt</button>` : ''}${x.status !== 'avsluttet' ? `<button class="btn btn-sm" data-act="mlfmSet" data-id="${esc(x.id)}" data-v="behandling">Under behandling</button><button class="btn btn-sm" data-act="mlfmSet" data-id="${esc(x.id)}" data-v="info">Be om mer informasjon</button><button class="btn btn-sm btn-primary" data-act="mlfmSet" data-id="${esc(x.id)}" data-v="avsluttet">Avslutt</button>` : `<button class="btn btn-sm" data-act="mlfmSet" data-id="${esc(x.id)}" data-v="behandling">Gjenåpne</button>`}</div>
        <p class="text-xs text-muted mt-1">«Be om mer informasjon» og «Avslutt» krever en melding. Safety Manager ser meldingen på saken i SMS.</p></div>` : ''}</div></td></tr>`;
  const row = x => `<tr class="${x.status === 'avsluttet' ? 'is-muted' : ''}"><td class="whitespace-nowrap tabnum text-sm">${esc(when(x.sentAt))}</td><td class="text-sm font-semibold">${esc(x.airport || '')}</td><td class="text-sm"><span class="font-mono">${esc(x.reportId)}</span><br><span class="text-xs text-muted">${esc(x.kind || '')}${x.severity ? ' · ' + esc(x.severity) : ''}</span></td>
    <td class="text-sm" style="min-width:220px">${esc(x.title || '')}<div class="text-xs text-muted">${esc(x.note || '')}</div></td><td>${st(x)}<div class="text-xs text-muted mt-1">${esc(((x.log || []).slice(-1)[0] || {}).what || '')}</div></td><td><button class="btn btn-sm" data-act="mlfmOpen" data-id="${esc(x.id)}">${u.open === x.id ? 'Lukk' : 'Åpne'}</button></td></tr>${open(x)}`;
  const seg = `<div class="seg seg-plain" role="group">${[['oppgaver', 'Oppgaver'], ['venter', 'Venter på landingsplassen'], ['avsluttet', 'Avsluttet'], ['alle', 'Alle']].map(([k, l]) => `<button type="button" aria-pressed="${fl === k}" data-act="mlfmFilter" data-v="${k}">${l}</button>`).join('')}</div>`;
  const tilsyn = (u.sms || []).flatMap(x => x.revs.map(v => ({ a: x.a, v }))).sort((p, q) => String(q.v.date).localeCompare(String(p.v.date)));
  const avvik = (u.sms || []).flatMap(x => x.avvik.map(r => ({ a: x.a, r })));
  return `${head('MLFM', 'Tilsynsoversikt', 'Saker landingsplassene har sendt til MLFM, med status og hendelsesforløp, og tilsyn og avvik fra MLFM på tvers av landingsplassene. Listen hentes på nytt hver gang siden åpnes.', `<div class="flex flex-wrap items-center gap-2">${seg}<button class="btn" data-act="mlfmReload">Oppdater</button></div>`)}
  ${u.error ? `<div class="card p-4 text-sm mb-4" style="border-color:rgb(var(--bad))">${esc(u.error)}</div>` : ''}${tiles}
  <section class="card min-w-0 mb-6"><div class="p-4 flex items-center justify-between"><h2 class="h-display text-xl">Oversendte saker</h2><span class="text-xs text-muted">${list.length} av ${items.length}</span></div>
    ${list.length ? `<div class="tbl-wrap divider"><table class="tbl"><thead><tr><th>Sendt</th><th>Landingsplass</th><th>Sak</th><th>Tittel</th><th>Status</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : `<div class="empty"><p>${u.loading && !u.items ? 'Henter …' : 'Ingen saker' + (fl === 'oppgaver' ? ' venter på MLFM' : '') + '.'}</p></div>`}</section>
  <div class="grid gap-4 lg:grid-cols-2">
    <section class="card min-w-0"><div class="p-4"><h2 class="h-display text-xl">Tilsyn fra MLFM</h2><p class="text-xs text-muted">Revisjoner av typen «Tilsyn fra MLFM» i landingsplassenes SMS</p></div>
      ${tilsyn.length ? `<div class="tbl-wrap divider"><table class="tbl"><thead><tr><th>Dato</th><th>Landingsplass</th><th>Tilsyn</th><th>Status</th></tr></thead><tbody>${tilsyn.map(({ a, v }) => `<tr><td class="tabnum text-sm whitespace-nowrap">${esc(fmtDate(v.date))}</td><td class="text-sm">${esc(a.name)}</td><td class="text-sm"><span class="font-mono">${esc(v.id)}</span> ${esc(v.title || v.scope || '')}<div class="text-xs text-muted">${(v.findings || []).length} funn</div></td><td class="text-sm">${esc(v.status || '')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><p>Ingen tilsyn registrert.</p></div>'}</section>
    <section class="card min-w-0"><div class="p-4"><h2 class="h-display text-xl">Åpne avvik fra MLFM</h2><p class="text-xs text-muted">Saker med kilde «Tilsyn fra militær luftfartsmyndighet» som ikke er lukket</p></div>
      ${avvik.length ? `<div class="tbl-wrap divider"><table class="tbl"><thead><tr><th>Sak</th><th>Landingsplass</th><th>Tittel</th><th>Steg</th></tr></thead><tbody>${avvik.map(({ a, r }) => `<tr><td class="font-mono text-sm">${esc(r.id)}</td><td class="text-sm">${esc(a.name)}</td><td class="text-sm">${esc(r.title)}</td><td class="text-sm">${esc(r.status)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><p>Ingen åpne avvik.</p></div>'}</section>
  </div>`;
}
/* ===== Sammenligning: alle landingsplassene med nøkkeltall fra SMS, og indikatorene fra siste øyeblikksbilde. ===== */
async function loadCompare() {
  const u = S.ui.compare; if (u.loading) return; u.loading = true;
  try { u.rows = (await Api.call('compare')).filter(r => S.data.airports[r.aid]).map(r => ({ ...r, a: S.data.airports[r.aid] })); } catch (e) { u.rows = []; Toast.err(dbMsg(e)); }
  u.loading = false; u.at = Date.now(); if (S.view === 'sammenligning') renderMain();
};
/* v77: MLFM (og Master Admin) ser rapportene landingsplassene har lagret i ADM: sikkerhetsrapport, ledelsens gjennomgang og årsrapport til MLFM. */
const REPORT_TYPES_ADM = ['Sikkerhetsrapport', 'Ledelsens gjennomgang', 'Årsrapport til MLFM', 'SMS-rapport'];
async function loadMlfmReports() {
  const u = S.ui.mlfmrep || (S.ui.mlfmrep = { rows: null, loading: false, at: 0 }); if (u.loading) return; u.loading = true;
  try { u.rows = await Api.call('mlfmReports'); } catch (e) { u.rows = []; Toast.err(dbMsg(e)); }
  u.loading = false; u.at = Date.now(); if (S.view === 'mlfmrapporter') renderMain();
};

function viewMlfmReports() {
  const u = S.ui.mlfmrep || (S.ui.mlfmrep = { rows: null, loading: false, at: 0 }); if (!u.at || Date.now() - u.at > 30000) setTimeout(loadMlfmReports, 0);
  const rows = u.rows || [];
  return `${head('MLFM', 'Rapporter fra landingsplassene', 'Sikkerhetsrapporter, ledelsens gjennomgang og årsrapporter til MLFM som landingsplassene har lagret i dokumentasjonen. Rapportene lages av systemet fra dataene på landingsplassen.', '<button class="btn" data-act="mlfmRepReload">Oppdater</button>')}
  <section class="card min-w-0">${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Landingsplass</th><th>Rapport</th><th>Type</th><th>Dato</th><th>Laget av</th><th></th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.airport)}</td><td class="text-sm">${esc(r.title)}</td><td class="text-sm">${esc(r.type)}</td><td class="tabnum text-sm">${esc(r.date)}</td><td class="text-sm">${esc(r.by)}</td><td>${r.ref ? `<button class="btn btn-sm" data-act="mlfmRepOpen" data-a="${esc(r.aid)}" data-ref="${esc(r.ref)}" data-name="${esc(r.name)}">Åpne</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : `<div class="empty"><p>${u.loading || !u.at ? 'Henter …' : 'Ingen rapporter er lagret i ADM ennå. Landingsplassen lagrer dem fra SMS → Rapporter → «Lagre i ADM».'}</p></div>`}</section>`;
}
function viewCompare() {
  const u = S.ui.compare; if (!u.at || Date.now() - u.at > 20000) setTimeout(loadCompare, 0);
  const m = (S.data.meta.smsmaster && S.data.meta.smsmaster.ind) || {};
  const IND = [['tid', 'Saksbehandlingstid', 'lo', 30, 60], ['alv', 'Alvorlige hendelser', 'lo', 0, 1], ['tof', 'Tiltak over frist', 'lo', 10, 20], ['kon', 'Kontroller utført i tide', 'hi', 95, 85], ['kom', 'Kompetansekrav oppfylt', 'hi', 100, 90], ['dok', 'Dokumenter lest', 'hi', 95, 80]]
    .map(([k, n, dir, g, y]) => ({ k, n, dir, g: (m[k] || {}).g ?? g, y: (m[k] || {}).y ?? y, on: (m[k] || {}).on !== false })).filter(x => x.on);
  const tone = (d, v) => v == null ? 'na' : d.dir === 'hi' ? (v >= d.g ? 'ok' : v >= d.y ? 'warn' : 'bad') : (v <= d.g ? 'ok' : v <= d.y ? 'warn' : 'bad');
  const rows = u.rows || [];
  return `${head(isMlfm() ? 'MLFM' : 'Master Admin', 'Sammenligning', 'Alle landingsplassene side om side: nøkkeltall fra sakene nå, og sikkerhetsindikatorene fra siste månedlige øyeblikksbilde i SMS.', '<button class="btn" data-act="compareReload">Oppdater</button>')}
  <section class="card min-w-0">${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Landingsplass</th><th>SMS</th><th>Rapporter 30 d</th><th>Åpne saker</th><th>Tiltak over frist</th><th>ORM til aksept</th><th>Møter forfalt</th>${IND.map(d => `<th>${esc(d.n)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(r => `<tr><td class="font-semibold">${esc(r.a.name)}${r.a.icao ? ` <span class="font-mono text-xs">${esc(r.a.icao)}</span>` : ''}</td><td>${r.inUse ? '<span class="chip tone-ok">I bruk</span>' : '<span class="chip tone-na">Ikke tatt i bruk</span>'}</td><td class="tabnum">${r.reports30}</td><td class="tabnum">${r.open}</td><td class="tabnum">${r.overdue ? `<span class="chip tone-bad">${r.overdue}</span>` : 0}</td><td class="tabnum">${r.orm}</td><td class="tabnum">${r.meetings ? `<span class="chip tone-bad">${r.meetings}</span>` : 0}</td>
      ${IND.map(d => { const v = r.ind ? r.ind[d.k] : null; return `<td>${v == null ? '<span class="text-muted">—</span>' : `<span class="chip tone-${tone(d, v)}">${v}</span>`}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div><p class="p-3 text-xs text-muted">Indikatorene er fra ${[...new Set(rows.map(r => r.indAt).filter(Boolean))].join(', ') || 'ingen øyeblikksbilder ennå'}. Grensene er standardgrensene fra Master Admin; landingsplassene kan ha justert sine egne.</p>` : `<div class="empty"><p>${u.loading ? 'Henter …' : 'Ingen landingsplasser.'}</p></div>`}</section>`;
}

/* ===== Admin: Innstillinger ===== */
function viewSettings() {
  const u = S.ui.settings;
  if (u.backups == null && !u.backupsLoading) { u.backupsLoading = true; Store.backupList().then(l => { u.backups = l; }).catch(() => { u.backups = []; }).finally(() => { u.backupsLoading = false; if (S.view === 'innstillinger') renderMain(); }); }
  const list = u.backups || [];
  return `${head('Master Admin', 'Sikkerhetskopi og lagring', 'Portalen lagrer alt i databasen på serveren. Opplastede filer ligger i en egen mappe utenfor den offentlige delen av nettstedet.', `<span class="chip-plain">${esc(VER)}</span>`)}
  <section class="grid gap-4 lg:grid-cols-3">
    <div class="card p-5 flex flex-col gap-3 min-w-0">
      <h2 class="h-display text-xl">Ta sikkerhetskopi</h2>
      <p class="text-sm leading-relaxed">Serveren tar en kopi hver natt og beholder de 30 siste. Her kan du ta en ekstra kopi nå. Kopien ligger på serveren, ikke i nettleseren.</p>
      <div><button class="btn btn-primary" data-act="backupNow">Ta sikkerhetskopi nå</button></div>
      ${u.backupDone ? `<div class="text-sm" style="color:rgb(var(--ok))">${esc(u.backupDone)}</div>` : ''}
      <p class="text-xs text-muted">${u.backupsLoading ? 'Henter listen …' : `${list.length} kopier på serveren.${list[0] ? ' Siste: ' + esc(list[0].replace(/^LPP-/, '').replace(/\.json$/, '')) + '.' : ''}`}</p>
    </div>
    <div class="card p-5 flex flex-col gap-3 min-w-0">
      <h2 class="h-display text-xl">Gjenopprett</h2>
      <p class="text-sm leading-relaxed">Gjenoppretting gjøres på serveren av den som drifter portalen, etter driftsveiledningen. Da kan ingen tilbakestille dataene ved en feil i nettleseren.</p>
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
      <p class="text-sm leading-relaxed" style="color:rgb(var(--warn))">${esc(GRAD_NOTE)}</p>
      <p class="text-sm leading-relaxed"><b>Eksport</b> gir én JSON-fil med landingsplasser, innstillinger, SMS og dokumentregisteret. Brukere, passord og opplastede filer er ikke med.</p>
      <div class="flex flex-wrap gap-2"><button class="btn" data-act="exportJson">Eksporter alt (JSON)</button></div>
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
const ROLE_LABEL = { admin: 'Master Admin', sm: 'Lokal administrator (utgått)', mgmt: 'Landingsplassledelse', user: 'Landingsplassbruker', reader: 'Lesetilgang', mlfm: 'MLFM (fagmyndighet)' };
/* v77: ledelsesfunksjonene SM, LPS og LPOS kan bare gis til Landingsplassledelse (og lokal administrator, som normalt er Safety Manager). */
const FUNC_ROLES = ['mgmt'];
const ROLE_DESC = { admin: 'Systemeier og Master Admin: landingsplassregister, brukere, sentrale innstillinger for SMS og sikkerhetskopi. Endrer ikke SMS på landingsplassene.', mgmt: 'Landingsplassledelse: Safety Manager, landingsplassjef og LPOS. Settes automatisk når en ledelsesfunksjon velges.', user: 'Vanlig bruker på landingsplassen: Min oversikt, rapporter, oppgaver og kontroller. Avdelingsleder og roller settes under Avdelinger og roller.', reader: 'Kan lese, men ikke endre.', mlfm: 'Fagmyndigheten: tilsynsoversikt, sammenligning og rapporter fra alle landingsplassene.' };
const AUDIT_LABEL = { login: 'Logget inn', 'login.failed': 'Mislykket innlogging', put: 'Lagret', bulk_put: 'Lagret flere', delete: 'Slettet', 'codes.reserve': 'Reserverte kravkoder', clear_all: 'Tømte databasen', 'user.update': 'Endret bruker', 'user.create': 'Opprettet bruker', 'user.delete': 'Slettet bruker', 'user.bootstrap': 'Første administrator opprettet', 'password.change': 'Byttet passord', 'password.reset': 'Nytt midlertidig passord', 'compliance.set': 'Compliance-vurdering' };
/* Funksjoner (nominerte roller) for Safety Manager og landingsplassbrukere. */
/* Avdeling og roller ligger i SMS-registeret for hver landingsplass (depts). Brukerskjemaet leser dem og skriver medlemskap og roller dit. */
/* Brukerlisten for modulene (ansvarlig-valg, avdelinger) oppdateres straks etter endringer i brukere (fellesmappe). */
async function refreshStaff() { if (Store.b && Store.b.refresh) return Store.b.refresh(); }
const UserOrg = {
  depts: {}, loading: false, loaded: false,
  async load(force) {
    if (this.loading) return; if (!force && Object.keys(this.depts).length) return; this.loading = true; const out = {};
    for (const a of airportList()) { try { const d = await Store.modGet('sms', a.id); out[a.id] = d && Array.isArray(d.depts) ? d.depts : null; } catch { out[a.id] = null; } }
    this.depts = out; this.loaded = true; this.loading = false; if (S.view === 'brukere') renderMain();
  },
  of(uid, aid) { const L = this.depts[aid]; if (!L) return null; const d = L.find(x => (x.members || []).includes(uid) || x.leader === uid || x.deputy === uid); if (!d) return null;
    const roles = [...(d.leader === uid ? ['Leder'] : []), ...(d.deputy === uid ? ['Stedfortreder'] : []), ...(d.duties || []).filter(u => (u.holders || []).includes(uid)).map(u => u.title)]; return { name: d.name, roles }; },
  summary(x) { if (!['mgmt', 'user'].includes(x.role)) return ''; const parts = (x.airportIds || []).map(a => { const o = this.of(x.id, a); return o ? `${esc(o.name)}${o.roles.length ? ' · ' + esc(o.roles.join(', ')) : ''}` : ''; }).filter(Boolean);
    return parts.length ? `<div class="text-xs text-muted mt-1">Avdeling: ${parts.join(' | ')}</div>` : ''; },
  /* Avdeling på brukerraden: lokal administrator velger avdeling per landingsplass; medlemskap i andre avdelinger fjernes. Leder/stedfortreder/roller settes under Avdelinger og roller. */
  picker(x, can) {
    if (!['mgmt', 'user'].includes(x.role) || !can) return '';
    if (x.role === 'mgmt') return '<div class="text-xs text-muted mt-1">Avdeling: Landingsplassledelse (følger tilgangen)</div>';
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
    if (!this.loaded) { if (!this.loading) setTimeout(() => this.load(), 0); return '<p class="text-sm text-muted">Henter avdelinger …</p>'; }
    f.org = f.org || {};
    return `<fieldset class="flex flex-col gap-3"><legend class="label">Avdeling og roller</legend>${f.airportIds.map(aid => { const a = S.data.airports[aid] || {}, L = this.depts[aid], o = f.org[aid] || {};
      if (!L) return `<p class="text-sm text-muted">${esc(a.name || aid)}: SMS er ikke tatt i bruk ennå. Avdelingen settes på Avdelinger-siden i SMS når SMS er startet.</p>`;
      const d = L.find(x => x.id === o.dept);
      return `<div class="card p-3 flex flex-col gap-2"><b class="text-sm">${esc(a.name || aid)}</b>
        <select class="select" data-change="userNewDept" data-a="${esc(aid)}" aria-label="Avdeling på ${esc(a.name || aid)}"><option value="">Velg avdeling …</option>${L.map(x => `<option value="${esc(x.id)}" ${o.dept === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        ${d ? `<div class="flex flex-wrap gap-1">${(d.duties || []).map(u => [u.id, u.title]).map(([k, l]) => `<button type="button" class="ctog" aria-pressed="${(o.roles || []).includes(k)}" data-act="userNewOrgRole" data-a="${esc(aid)}" data-r="${esc(k)}">${esc(l)}</button>`).join('')}</div>
          <div class="flex flex-wrap items-center gap-3 text-sm"><label class="flex items-center gap-2"><span>Airside Safety gjennomført</span><input class="input !w-auto" type="date" data-change="userNewAsf" data-a="${esc(aid)}" value="${esc(o.asf || '')}" aria-label="Airside Safety gjennomført, dato"></label><label class="flex items-center gap-2"><span>ellers oppfølging innen</span><input class="input !w-auto" type="date" data-change="userNewAsfDue" data-a="${esc(aid)}" value="${esc(o.asfDue || '')}" aria-label="Airside Safety oppfølging innen, dato"></label><span class="text-xs text-muted">Ikke gjennomført: sett en dato for oppfølging. Vises gult til da, rødt etter, og loggføres.</span></div>
          <p class="text-xs text-muted">${d.mgmt ? 'Landingsplassjef er alltid leder for denne avdelingen (settes med funksjonen over). ' : ''}Roller i avdelingen. Kompetansekrav, møter og kontroller følger rollene. Leder og stedfortreder settes under Avdelinger og roller.</p>` : ''}</div>`; }).join('')}</fieldset>`;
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
      /* v.02: Airside Safety kan registreres som gjennomført allerede når brukeren opprettes (engangskrav). */
      if (o.asf || o.asfDue) { const me = ME() || {}, who = me.name || me.username || '', rec = { id: uid + ':asf', user: uid, req: 'asf', date: o.asf || '', exp: '', due: o.asf ? '' : o.asfDue, by: who, via: 'opprettelse', at: lppDay() }; keys.comps = { t: 'arr', id: 'id', up: [rec], rm: [], nw: [rec.id], order: [...(d0.comps || []).map(x => x.id).filter(i => i !== rec.id), rec.id] };
        const p = (S.staff[aid] || []).find(x => x.id === uid) || {}, msg = o.asf ? `Airside Safety registrert gjennomført ${fmtDate(o.asf)} for ${p.name || uid} ved opprettelse` : `${p.name || uid} opprettet uten Airside Safety – oppfølging innen ${fmtDate(o.asfDue)}`;
        const le = { ts: new Date().toISOString().slice(0, 19), user: who, msg, ref: p.name || '' }; keys.log = { t: 'log', add: [le] }; }
      await Store.modPatch('sms', aid, { v: 1, keys });
    }
    await this.load(true);
  }
};
function funcToggles(role, selected, act, extra) {
  if (!FUNC_ROLES.includes(role)) return '';
  return `<div class="mt-2"><div class="text-xs text-muted mb-1">Funksjoner</div><div class="flex flex-wrap gap-1">${funcEntries(selected).map(([k, l]) => `<button type="button" class="ctog" aria-pressed="${(selected || []).includes(k)}" data-act="${act}" ${extra} data-f="${k}">${esc(l)}</button>`).join('')}</div></div>`;
}
function airportToggles(selected, act, extra) {
  const as = airportList();
  return as.length ? `<div class="flex flex-wrap gap-1">${as.map(a => `<button type="button" class="ctog" aria-pressed="${selected.includes(a.id)}" data-act="${act}" ${extra} data-a="${esc(a.id)}" title="${esc(a.name)}">${esc(a.name)}</button>`).join('')}</div>` : '<span class="text-sm text-muted">Ingen landingsplasser registrert</span>';
}
/* Loggen: hvem som gjorde hva. Master Admin ser alt under Generelt → Logg; lokal administrator ser loggen for sine brukere under Brukere og organisasjon. */
function auditSection(u) {
  /* v76: forklaring og filter på bruker og type hendelse. */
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
  return `${head('Master Admin', 'Logg', 'Hvem som gjorde hva i portalen: innlogginger, brukere, landingsplasser, innstillinger og endringer i modulene.', '<button class="btn" data-act="usersReload">Oppdater</button>')}${auditSection(u)}`;
}
/* Brukere og organisasjon: fire faner. Brukere (opprette én eller flere, tilgang, funksjoner, deaktivere og slette flere), Avdelinger og roller (SMS-registeret
   for landingsplassen, vises i SMS-rammen), Innstillinger for landingsplassen (indikatorgrenser og egne indikatorer) og Logg. */
const USERS_TABS = [['brukere', 'Brukere'], ['avd', 'Avdelinger og roller'], ['innst', 'Innstillinger'], ['forslag', 'Forslag']];
const usersTab = () => S.ui.users.tab || 'brukere';
/* Landingsplassen fanene Avdelinger og Innstillinger gjelder: lokal administrator har normalt én. */
function orgAirport() { const u = S.ui.users, as = airportList(); if (u.orgAid && as.some(a => a.id === u.orgAid)) return as.find(a => a.id === u.orgAid); return as[0] || null; }
function usersHead() {
  const isAdm = S.role.canAdmin, u = S.ui.users, f = u.form, local = true, tab = usersTab(), as = airportList(), ap = orgAirport();
  const lede = isAdm ? 'Brukere, tilgang og ledelsesfunksjoner for alle landingsplasser. Avdelinger, roller og innstillinger settes per landingsplass.'
    : canUsersFull() ? 'Her setter Safety Manager opp organisasjonen: brukere med tilgang og ledelsesfunksjon, avdelinger med ledere, stedfortredere og roller, og innstillingene for landingsplassen.' : orgAll(ME()) ? 'Her oppretter ledelsen brukere og setter opp avdelinger, ledere, stedfortredere og roller. Tilgang, deaktivering og sletting gjøres av Safety Manager.' : 'Her oppretter du brukere i din avdeling, setter stedfortreder og gir rollene i avdelingen. Resten gjøres av Safety Manager.';
  const right = tab === 'brukere' ? `${local && !f && !u.rows ? '<button class="btn btn-primary" data-act="userNew">Ny bruker</button><button class="btn" data-act="userRowsStart">Flere brukere</button>' : ''}<button class="btn" data-act="usersReload">Oppdater</button>`
    : (tab === 'avd' || tab === 'innst') && as.length > 1 ? `<label class="sr-only" for="orgAidSel">Landingsplass</label><select id="orgAidSel" class="select !w-auto font-semibold" data-change="orgAid">${as.map(a => `<option value="${esc(a.id)}" ${ap && a.id === ap.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>` : '';
  return `${head(isAdm ? 'Master Admin' : canUsersFull() ? 'Safety Manager' : orgAll(ME()) ? 'Landingsplassledelse' : 'Avdelingsleder', 'Brukere og organisasjon', lede, right)}
  ${(() => { const ap0 = orgAirport(); return ap0 && canUsersFull() ? setupSection(ap0, ModCache.get(ap0)) : ''; })()}
  <div class="seg seg-plain" role="tablist" aria-label="Brukere og organisasjon">${USERS_TABS.filter(([k]) => !(['innst', 'forslag'].includes(k) && !canUsersFull())).map(([k, l]) => `<button type="button" role="tab" aria-pressed="${tab === k}" aria-selected="${tab === k}" data-act="usersTab" data-v="${k}">${l}${k === 'forslag' && fbWaiting() ? ` <span class="nav-count tabnum">${fbWaiting()}</span>` : ''}</button>`).join('')}</div>`;
}
/* Nettversjonen: brukeren logger inn med e-post. Demoen og utgaven på Begrenset system bruker brukernavn. */
const UNL = () => 'E-post';
const USERNAME_RX = { test: s => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(String(s)) && String(s).length <= 190 };
/* v78: «Full SMS-meny» på brukerraden: settes av Safety Manager, med valgfri fra–til. Gjelder landingsplassbrukere og ledelsen, ikke Master Admin/MLFM/lesetilgang. */
function fullLine(x) {
  if (!['user', 'mgmt'].includes(x.role)) return '';
  const me = ME() || {}, can = canUsersFull() && x.id !== me.id, f = x.full || {}, on = hasFull(x);
  if (!can) return on ? `<div class="text-xs mt-1"><span class="chip tone-info">Full SMS-meny</span>${f.to ? ` <span class="text-muted">til ${esc(fmtDate(f.to))}</span>` : ''}</div>` : '';
  return `<div class="flex flex-wrap items-center gap-2 text-xs mt-1"><label class="flex items-center gap-1"><input type="checkbox" data-change="userFull" data-id="${esc(x.id)}" data-k="on" ${f.on ? 'checked' : ''}> Full SMS-meny</label>${f.on ? `<span class="text-muted">fra</span><input class="input !w-auto text-xs" type="date" data-change="userFull" data-id="${esc(x.id)}" data-k="from" value="${esc(f.from || '')}"><span class="text-muted">til</span><input class="input !w-auto text-xs" type="date" data-change="userFull" data-id="${esc(x.id)}" data-k="to" value="${esc(f.to || '')}">${on ? '' : '<span class="chip tone-na">ikke aktiv nå</span>'}` : ''}</div>`;
}
function viewUsers() {
  const u = S.ui.users, local = u.authMode === 'local', tab = usersTab();
  if (!u.list && !u.loading && !u.error) setTimeout(loadUsers, 0);
  if (!S.ui.feedback.at && !S.ui.feedback.loading && Store.b && Store.b.feedbackList) setTimeout(loadFeedback, 0);
  if (!UserOrg.loaded && !UserOrg.loading) setTimeout(() => UserOrg.load(), 0);
  /* v78: avdelingsleder: listen hentes på nytt når organisasjonen er lastet, så egen avdeling vises. */
  if (UserOrg.loaded && u.list && u.list.length <= 1 && !u.reloaded && !S.role.canAdmin && isLeader(ME())) { u.reloaded = true; setTimeout(loadUsers, 0); }
  const auditTable = () => auditSection(u);
  if (tab === 'forslag') return usersHead() + viewFeedback(true);
  const f = u.form, sc = u.secret, isAdm = S.role.canAdmin, roles = UserScope.roles(ME()), me = ME() || {};
  /* v78: tre nivåer. Safety Manager (smFull): alt. Ledelsen og de med full SMS-meny (orgAll): opprette brukere og endre organisasjon. Avdelingsleder: egen avdeling. */
  const smFull = canUsersFull(), orgWide = smFull || orgAll(me), ap0u = !isAdm && orgAirport(), myDepts = !orgWide && ap0u ? ledDeptsOf(me, ap0u.id) : null;
  const status = x => x.disabled ? '<span class="chip tone-na">Deaktivert</span>' : x.lockedUntil > Date.now() ? '<span class="chip tone-bad">Låst etter feil passord</span>' : x.mustChange ? '<span class="chip tone-warn">Må bytte passord</span>' : '<span class="chip tone-ok">Aktiv</span>';
  u.picked = u.picked || [];
  /* v77: brukerne grupperes etter avdeling med ledelsen øverst, og kan søkes i. Master Admin (alle landingsplasser) ser den flate listen. */
  const q = (u.q || '').trim().toLowerCase(), ap0 = !isAdm && orgAirport(), grpOf = x => { if (!ap0) return ''; if (x.role === 'admin') return 'Master Admin'; if (x.role === 'mlfm') return 'MLFM'; if (x.role === 'mgmt' || x.role === 'sm' || (x.funcs || []).length) return 'Landingsplassledelse'; const o = UserOrg.of(x.id, ap0.id); return o ? o.name : 'Uten avdeling'; };
  const inMine = x => !myDepts || x.id === me.id || myDepts.some(d => (d.members || []).includes(x.id) || d.leader === x.id || d.deputy === x.id || (d.duties || []).some(dd => (dd.holders || []).includes(x.id)));
  const listed = (u.list || []).filter(x => inMine(x) && (!q || [x.name, x.username, x.email, ROLE_LABEL[x.role], grpOf(x)].some(v => String(v || '').toLowerCase().includes(q))));
  const order = g => g === 'Landingsplassledelse' ? '0' : g === 'Uten avdeling' ? '2' : g === 'Master Admin' || g === 'MLFM' ? '3' : '1' + g;
  const sorted = ap0 ? [...listed].sort((a, b) => order(grpOf(a)).localeCompare(order(grpOf(b)), 'nb') || String(a.name || a.username).localeCompare(String(b.name || b.username), 'nb')) : listed;
  let lastG = null;
  const rows = sorted.map(x => {
    const g = grpOf(x), gh = ap0 && g !== lastG ? `<tr class="is-group"><td colspan="5" class="text-xs font-semibold text-muted" style="letter-spacing:.06em;text-transform:uppercase;background:rgb(var(--surface2))">${esc(g)}</td></tr>` : ''; lastG = g;
    const d = u.drafts[x.id] || { role: x.role, airportIds: [...x.airportIds], funcs: [...(x.funcs || [])] }; const dirty = !!u.drafts[x.id], isMe = x.id === me.id, locked = (isMe && !isAdm) || !smFull;
    return `${gh}<tr class="${x.disabled ? 'is-muted' : ''}"><td class="w-4">${isMe || !smFull ? '' : `<input type="checkbox" data-change="userPick" data-id="${esc(x.id)}" ${u.picked.includes(x.id) ? 'checked' : ''} aria-label="Velg ${esc(x.name || x.username)}">`}</td><td class="min-w-[14rem]"><div class="font-semibold">${esc(x.name || x.username || x.email)}</div><div class="text-xs text-muted">${x.username ? '${UNL()}: <b class="font-mono">' + esc(x.username) + '</b>' : esc(x.email || '')}${isMe ? ' · deg' : ''}</div><div class="mt-1">${status(x)}</div>${UserOrg.summary(x)}${UserOrg.picker(x, orgWide && local && !(isMe && !isAdm))}${fullLine(x)}<div class="text-xs text-muted mt-1">${x.lastLogin ? 'Sist innlogget ' + fmtDate(x.lastLogin) : 'Har ikke logget inn ennå'}</div></td>
      <td>${locked ? `<span class="text-sm">${esc(ROLE_LABEL[x.role] || x.role)}</span>` : `<select class="select" data-change="userRole" data-id="${esc(x.id)}" aria-label="Tilgang for ${esc(x.username || x.email || x.name)}">${roles.filter(k => k !== 'mgmt' || d.role === 'mgmt' || (d.funcs || []).length).map(k => `<option value="${k}" ${d.role === k ? 'selected' : ''}>${ROLE_LABEL[k]}</option>`).join('')}</select>`}</td>
      <td class="min-w-[16rem]">${d.role === 'admin' ? '<span class="text-sm text-muted">Har tilgang til alle landingsplasser</span>' : d.role === 'mlfm' ? '<span class="text-sm text-muted">Lesetilgang til alle landingsplasser</span>' : locked ? `<span class="text-sm">${esc(x.airportIds.map(a => (S.data.airports[a] || {}).name || a).join(', ') || '–')}${(x.funcs || []).length ? ' · ' + esc((x.funcs || []).map(k => FUNC_LABEL[k]).join(', ')) : ''}</span>${isMe && isSmUser(me) ? funcToggles(d.role, d.funcs, 'userFunc', `data-id="${esc(x.id)}"`) + '<p class="text-xs text-muted mt-1">Tilgang og landingsplasser endres av Master Admin.</p>' : ''}` : airportToggles(d.airportIds, 'userAirport', `data-id="${esc(x.id)}"`) + funcToggles(['user', 'mgmt'].includes(d.role) ? 'mgmt' : d.role, d.funcs, 'userFunc', `data-id="${esc(x.id)}"`)}</td>
      <td class="min-w-[11rem]">${dirty ? `<div class="flex gap-1.5"><button class="btn btn-sm btn-primary" data-act="userSave" data-id="${esc(x.id)}">Lagre</button><button class="btn btn-sm" data-act="userReset" data-id="${esc(x.id)}">Angre</button></div>`
        : u.confirmDel === x.id ? `<div class="flex flex-col gap-1.5"><span class="text-sm">Slette ${esc(x.username || x.name)} for godt? Loggen beholdes, men brukeren forsvinner fra avdelinger og roller. Deaktiver i stedet hvis brukeren har historikk.</span><div class="flex gap-1.5"><button class="btn btn-sm btn-danger-solid" data-act="userDelete" data-id="${esc(x.id)}">Ja, slett</button><button class="btn btn-sm" data-act="userCancelDel">Avbryt</button></div></div>`
        : `<div class="flex flex-wrap gap-1.5">${x.local && !isMe && smFull ? `<button class="btn btn-sm" data-act="userResetPw" data-id="${esc(x.id)}">Lag nytt passord</button>` : ''}${x.totp && !isMe && smFull ? `<button class="btn btn-sm" data-act="userResetTotp" data-id="${esc(x.id)}">Nullstill tofaktor</button>` : ''}${isMe || !smFull ? '' : `<button class="btn btn-sm" data-act="userToggle" data-id="${esc(x.id)}">${x.disabled ? 'Aktiver' : 'Deaktiver'}</button><button class="btn btn-sm btn-danger" data-act="userAskDel" data-id="${esc(x.id)}" title="Slett">🗑️</button>`}</div>`}</td></tr>`;
  }).join('');
  const own = isAdm ? airportList() : airportList().filter(a => (me.airportIds || []).includes(a.id));
  const form = f ? `<section class="card p-5 flex flex-col gap-3 min-w-0">
    <h2 class="h-display text-xl">Ny bruker</h2>
    <div class="grid gap-3 sm:grid-cols-2">
      <div><label class="label" for="nuUser">${UNL()}</label><input id="nuUser" class="input font-mono" data-bind="ui.users.form.username" value="${esc(f.username)}" placeholder="f.eks. ola.nordmann@eksempel.no" autocomplete="off" autocapitalize="none" spellcheck="false"></div>
      <div><label class="label" for="nuName">Navn</label><input id="nuName" class="input" data-bind="ui.users.form.name" value="${esc(f.name)}" placeholder="Ola Nordmann"></div>
    </div>
    <fieldset><legend class="label">Tilgang</legend><div class="grid gap-2 sm:grid-cols-2 ${roles.length > 3 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}">${roles.filter(k => k !== 'mgmt').map(k => [k, ROLE_LABEL[k]]).map(([k, l]) => `<label class="radio-card"><input type="radio" name="nuRole" value="${k}" data-bind="ui.users.form.role" data-change="userFormRole" ${f.role === k ? 'checked' : ''}><span><span class="font-semibold text-sm">${l}</span><span class="block text-xs text-muted mt-0.5">${ROLE_DESC[k]}</span></span></label>`).join('')}</div></fieldset>
    ${f.role === 'admin' || f.role === 'mlfm' ? '' : `<fieldset><legend class="label">Landingsplasser (velg én eller flere${isAdm ? '' : ' av dine'})</legend>${airportToggles(f.airportIds, 'userNewAirport', '')}${roles.includes('mgmt') && f.role !== 'reader' ? funcToggles('mgmt', f.funcs, 'userNewFunc', '') + '<p class="text-xs text-muted mt-1">Velges en ledelsesfunksjon, får brukeren tilgangen Landingsplassledelse.</p>' : ''}</fieldset>${f.role === 'reader' ? '' : UserOrg.formBlock(f)}`}
    <p class="text-xs text-muted">Brukeren får et midlertidig passord som vises én gang etter at du har trykket «Opprett». Gi det til brukeren på en sikker måte. Passordet må byttes ved første innlogging (minst ${u.minLength || 12} tegn).</p>
    <div class="flex gap-2"><button class="btn btn-primary" data-act="userCreate">Opprett bruker</button><button class="btn" data-act="userNewCancel">Avbryt</button></div>
  </section>` : '';
  /* Flere brukere i ett skjema: én rad per person. Feil vises før noe opprettes. */
  const rowsForm = u.rows ? (() => {
    const aid = u.rowsAid || (own[0] || {}).id, L = UserOrg.depts[aid], probs = userRowsProblems(u.rows, aid);
    const roleOpts = roles.filter(k => k !== 'admin' && k !== 'mlfm' && k !== 'mgmt'), canFunc = roles.includes('mgmt');
    return `<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-end justify-between gap-3"><h2 class="h-display text-xl">Flere brukere</h2>${own.length > 1 ? `<label class="text-sm">Landingsplass <select class="select !w-auto" data-change="userRowsAid">${own.map(a => `<option value="${esc(a.id)}" ${a.id === aid ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : `<span class="text-sm text-muted">${esc((own[0] || {}).name || '')}</span>`}</div>
    <p class="text-sm text-muted">Fyll inn én rad per person. Alle feil vises før noen opprettes. Etter opprettelsen får du en passordliste til utskrift.</p>
    ${!L ? '<p class="text-sm"><span class="chip tone-warn">SMS er ikke tatt i bruk på landingsplassen</span> Avdelingen kan settes etterpå under Avdelinger og roller.</p>' : ''}
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Navn</th><th>${UNL()}</th><th>Avdeling</th><th>Tilgang</th><th>Ledelsesfunksjon</th><th>Airside Safety gjennomført</th><th>ellers oppfølging innen</th><th></th></tr></thead><tbody>
      ${u.rows.map((r, i) => `<tr><td><input class="input" data-bind="ui.users.rows.${i}.name" data-input="userRows" value="${esc(r.name)}" placeholder="Ola Nordmann" aria-label="Navn rad ${i + 1}"></td>
        <td><input class="input font-mono" data-bind="ui.users.rows.${i}.username" data-input="userRows" data-change="userRowsChk" value="${esc(r.username)}" placeholder="ola.nordmann" autocapitalize="none" spellcheck="false" aria-label="${UNL()} rad ${i + 1}"></td>
        <td><select class="select" data-bind="ui.users.rows.${i}.dept" aria-label="Avdeling rad ${i + 1}"><option value="">Ingen</option>${(L || []).filter(d => !d.mgmt).map(d => `<option value="${esc(d.id)}" ${r.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></td>
        <td><select class="select" data-bind="ui.users.rows.${i}.role" aria-label="Tilgang rad ${i + 1}">${roleOpts.map(k => `<option value="${k}" ${r.role === k ? 'selected' : ''}>${ROLE_LABEL[k]}</option>`).join('')}</select></td>
        <td>${canFunc ? `<select class="select" data-bind="ui.users.rows.${i}.func" aria-label="Ledelsesfunksjon rad ${i + 1}"><option value="">Ingen</option>${funcEntries([r.func]).map(([k, l]) => `<option value="${k}" ${r.func === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : '<span class="text-xs text-muted">—</span>'}</td>
        <td><input class="input" type="date" data-bind="ui.users.rows.${i}.asf" value="${esc(r.asf || '')}" aria-label="Airside Safety gjennomført rad ${i + 1}" title="Dato gjennomført. Tom = ikke gjennomført."></td>
        <td><input class="input" type="date" data-bind="ui.users.rows.${i}.asfDue" value="${esc(r.asfDue || '')}" aria-label="Airside Safety oppfølging innen rad ${i + 1}" title="Brukes når Airside Safety ikke er gjennomført."></td>
        <td><button class="btn btn-sm btn-ghost" data-act="userRowDel" data-i="${i}" aria-label="Fjern rad ${i + 1}">×</button></td></tr>`).join('')}
    </tbody></table></div>
    <div class="flex flex-wrap gap-2"><button class="btn btn-sm" data-act="userRowAdd">+ Rad</button></div>
    <div id="rowsProbs">${userRowsProbsHtml(probs)}</div>
    <div class="flex gap-2"><button class="btn btn-primary" id="rowsCreate" data-act="userRowsCreate" ${probs.length || !u.rows.some(r => r.username.trim()) ? 'disabled' : ''}>Opprett ${u.rows.filter(r => r.username.trim()).length} brukere</button><button class="btn" data-act="userRowsCancel">Avbryt</button></div>
  </section>`; })() : '';
  const secret = sc ? `<section class="card p-5 flex flex-col gap-2 min-w-0" style="border-color:rgb(var(--warn))">
    <h2 class="h-display text-xl">${sc.kind === 'ny' ? 'Brukeren er opprettet' : 'Nytt midlertidig passord'}</h2>
    <p class="text-sm">Gi dette til <b>${esc(sc.name || sc.username)}</b>. Passordet vises bare nå, og må byttes ved første innlogging.</p>
    <div class="flex flex-wrap items-center gap-3 text-[15px]"><span>${UNL()}: <b class="font-mono">${esc(sc.username)}</b></span><span>Passord: <b class="font-mono select-all" style="letter-spacing:.04em">${esc(sc.pw)}</b></span><button class="btn btn-sm" data-act="userSecretCopy">Kopier passord</button></div>
    <div><button class="btn btn-sm" data-act="userSecretClose">Jeg har notert passordet</button></div>
  </section>` : '';
  const secrets = u.secrets && u.secrets.length ? `<section class="card p-5 flex flex-col gap-2 min-w-0 report" style="border-color:rgb(var(--warn))"><h2 class="h-display text-xl">Nye brukere – passordliste</h2>
    <p class="text-sm">Gi brukernavn og midlertidig passord til hver person på en sikker måte. Passordene vises bare nå, og må byttes ved første innlogging.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Navn</th><th>${UNL()}</th><th>Midlertidig passord</th></tr></thead><tbody>${u.secrets.map(x => `<tr><td>${esc(x.name)}</td><td class="font-mono">${esc(x.username)}</td><td class="font-mono select-all" style="letter-spacing:.04em">${esc(x.pw)}</td></tr>`).join('')}</tbody></table></div>
    <div class="flex gap-2 no-print"><button class="btn" data-act="printReport">Skriv ut passordlisten</button><button class="btn btn-sm" data-act="userSecretsClose">Jeg har notert passordene</button></div></section>` : '';
  /* v76: verktøylinjen vises alltid; knappene er grå til noen er avkrysset. */
  const nP = u.picked.length, dis = nP ? '' : 'disabled';
  const bulk = !smFull ? '' : `<div class="p-3 flex flex-wrap items-center gap-2 divider"><span class="text-sm">${nP ? `<b>${nP}</b> valgt` : 'Kryss av brukere for å deaktivere, aktivere eller slette flere samtidig'}</span><button class="btn btn-sm" data-act="userBulk" data-v="off" ${dis}>Deaktiver valgte</button><button class="btn btn-sm" data-act="userBulk" data-v="on" ${dis}>Aktiver valgte</button>${u.confirmBulk && nP ? `<span class="text-sm">Slette ${nP} brukere for godt?</span><button class="btn btn-sm btn-danger-solid" data-act="userBulk" data-v="del">Ja, slett</button><button class="btn btn-sm" data-act="userBulkCancel">Avbryt</button>` : `<button class="btn btn-sm btn-danger" data-act="userBulkAsk" ${dis}>Slett valgte …</button>`}${nP ? '<button class="btn btn-sm btn-ghost" data-act="userPickNone">Fjern valg</button>' : ''}</div>`;
  const search = `<div class="p-3 flex items-center gap-2 divider"><input class="input" style="max-width:320px" data-input="usersSearch" value="${esc(u.q || '')}" placeholder="Søk på navn, ${UNL().toLowerCase()} eller avdeling" aria-label="Søk i brukerlisten"><span class="text-xs text-muted">${listed.length} av ${(u.list || []).length}</span></div>`;
  const usersTable = () => `<section class="card min-w-0">${search}${u.error ? `<div class="empty"><h3>Kunne ikke hente brukere</h3><p>${esc(u.error)}</p></div>` : !u.list ? '<div class="empty"><p>Henter brukere …</p></div>' : `<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="w-4"><span class="sr-only">Velg</span></th><th>Bruker</th><th class="w-[190px]">Tilgang</th><th>Landingsplasser og ledelsesfunksjon</th><th class="w-[180px]"><span class="sr-only">Handlinger</span></th></tr></thead><tbody>${rows}</tbody></table></div>${bulk}`}</section>`;
  const warn = isAdm && local && u.list && u.list.filter(x => x.role === 'admin' && !x.disabled).length < 2 ? '<section class="card p-4 text-sm" style="border-color:rgb(var(--warn))"><b>Bare én Master Admin.</b> Opprett minst én Master Admin til. Hvis den eneste Master Admin glemmer passordet, kan ingen gi nytt passord.</section>' : '';
  /* v77: lokal administrator ser loggen nederst under Brukere; fanen Logg er borte. */
  const logBelow = !isAdm ? `<div class="mt-4">${auditSection(u)}</div>` : '';
  return `${usersHead()}${reserveWarn()}${warn}${secret}${secrets}${form}${rowsForm}${usersTable()}${logBelow}`;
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
function viewModal() {
  const m = S.ui.modal; if (!m) return '';
  if (m.kind === 'feedback') return viewFeedbackModal(m);
  if (m.kind === 'help') return viewHelpModal(m);
  if (m.kind === 'text') return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-3" role="dialog" aria-modal="true" style="width:min(760px,100%);max-height:90vh"><div class="flex items-start justify-between gap-3"><h2 class="h-display text-xl">${esc(m.title)}</h2><button class="btn btn-sm btn-ghost" data-act="closeModal" aria-label="Lukk">✕</button></div><div class="card p-4" style="overflow:auto;white-space:pre-wrap;font-size:14px;line-height:1.55">${esc(m.text)}</div></div></div>`;
  if (m.kind === 'feedbackHandle') return viewFeedbackHandleModal(m);
  if (m.kind === 'reassign') { const x = (S.ui.users.list || []).find(y => y.id === m.userId) || {}, opts = aid => [...((S.staff || {})[aid] || []).filter(p => p.id !== x.id).map(p => ['u:' + p.id, p.name]), ['f:smgr', 'Safety Manager (funksjonen)'], ['f:opsjef', 'Landingsplassoperativ sjef (funksjonen)'], ['f:lpsjef', 'Landingsplassjef (funksjonen)']];
    return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-4" role="dialog" aria-modal="true" aria-labelledby="raTitle" style="width:min(720px,100%);max-height:90vh;overflow:auto">
      <h2 class="h-display text-xl" id="raTitle">${esc(x.name || x.username || '')} har åpne oppgaver</h2><p class="text-sm">Velg hvem som overtar dem, før brukeren deaktiveres. Ingen oppgaver skal stå uten eier.</p>
      ${m.groups.map((g, i) => `<section class="panel p-4 flex flex-col gap-2"><h3 class="font-semibold">${esc(g.name)} · ${g.items.length} åpne</h3><ul class="text-sm list-disc pl-5">${g.items.slice(0, 12).map(t => `<li>${esc(t)}</li>`).join('')}${g.items.length > 12 ? `<li>… og ${g.items.length - 12} til</li>` : ''}</ul>
        <label class="label" for="ra-${i}">Ny eier</label><select id="ra-${i}" class="select" data-bind="ui.modal.groups.${i}.to"><option value="">Velg …</option>${opts(g.aid).map(([v, l]) => `<option value="${esc(v)}" ${g.to === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></section>`).join('')}
      <div class="flex justify-end gap-2"><button class="btn" data-act="closeModal">Avbryt</button><button class="btn btn-primary" data-act="reassignGo">Flytt oppgavene og deaktiver</button></div></div></div>`; }
  return '';
}

/* ===== Rendering ===== */
/* v.19: Om portalen – hva den er, KI-merkingen og prinsippene for innhold. Åpen for alle innloggede. */
function viewAbout() {
  if (!window.LPP_WEB) return viewAbout0();
  return `${head('LuBaS-portalen', 'Om portalen', '', `<span class="chip-plain">${esc(VER)}</span>`)}
  <section class="card p-5 flex flex-col gap-3 max-w-[78ch]">
    <h2 class="h-display text-xl">Laget med kunstig intelligens</h2>
    <p><b>${esc(KI_MARK)}</b></p>
    <p class="text-sm leading-relaxed">Koden, tekstene og veiledningene er skrevet med hjelp av en KI-modell. Systemeieren har bestemt hva portalen skal gjøre og kvalitetssikret resultatet. Portalen selv bruker ingen KI-tjeneste.</p>
    <h2 class="h-display text-xl mt-2">Innhold</h2>
    <ul class="text-sm leading-relaxed" style="list-style:disc;padding-left:20px">
      <li>Militært innhold er hentet fra Luftforsvarets bestemmelser og klarert for bruk. EASA-innhold er hentet fra Easy Access Rules for Aerodromes (EU) 139/2014. Hyppigheter fra AMC og GM; der regelverket ikke fastsetter en hyppighet, settes den lokalt.</li>
      <li>Det som gjelder på en landingsplass, legges inn av Master Admin og Safety Manager.</li>
      <li>Portalen på nett er for <b>ugradert informasjon</b>. Skriv ikke inn gradert informasjon.</li>
      <li><b>Rapporter, statistikk og annet som hentes ut</b> er satt sammen av portalen fra det brukerne har registrert. Systemeier kvalitetssikrer portalen, ikke innholdet: det må <b>dokumenteier</b> kvalitetssikre før det brukes. Alt som hentes ut, er merket med dette.</li>
      <li><b>Informasjon som hentes ut av portalen</b> – utskrifter, rapporter, eksporter og kopier av dokumenter – må den som tar den ut, selv vurdere før den brukes til noe annet. Sammen med annen informasjon kan den bli skjermingsverdig.</li>
    </ul>
    <h2 class="h-display text-xl mt-2">Sikkerhet</h2>
    <ul class="text-sm leading-relaxed" style="list-style:disc;padding-left:20px">
      <li>Innlogging med e-post, passord og tofaktor. Kontoen låses en stund etter fem feil forsøk. Økten avsluttes etter en time uten aktivitet.</li>
      <li>Tilgangen avgjøres på serveren. Nettleseren får bare data fra landingsplassene brukeren har tilgang til.</li>
      <li>Siden har en sikkerhetsregel (Content-Security-Policy) som nettleseren håndhever: den kan bare snakke med sin egen server, og bare skriptene som er bygget inn, kan kjøre. De er låst med kontrollsum (SHA-256).</li>
      <li>Journal og logg kan ikke endres eller slettes fra portalen.</li>
      <li>Regelen hindrer ikke at en bruker selv lagrer, skriver ut eller kopierer informasjon. Derfor gjelder påminnelsen over.</li>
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
  if (S.loading) { main.innerHTML = `<div class="main-inner"><div class="card empty"><h3>${window.LPP_WEB ? 'Kobler til serveren' : 'Kobler til fellesmappen'}</h3><p>Henter data …</p><div class="progress indeterminate mt-4 max-w-xs mx-auto"><span></span></div></div></div>`; return; }
  const v = { logg: viewLogg, tilbakemeldinger: viewFeedback, sammenligning: viewCompare, mlfm: viewMlfm, mlfmrapporter: viewMlfmReports, hub: viewHub, flyplasser: viewAirports, innstillinger: viewSettings, samsvar: () => (typeof viewSamsvar === 'function' ? viewSamsvar() : viewHub()), adm: viewAds, adminnst: viewAdsSettings, brukere: viewUsers, smsdata: viewSmsSettings, om: viewAbout }[S.view] || viewHub;
  const keep = ['.sec-list'].map(q => { const e = main.querySelector(q); return e ? [q, e.scrollTop] : null; }).filter(Boolean);
  const wy = window.scrollY;
  /* Feltet som har fokus, får det tilbake etter tegning, så skriving ikke avbrytes når data kommer inn fra fellesmappen. */
  const ae = document.activeElement, fk = ae && main.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) ? (ae.dataset.bind ? `[data-bind="${ae.dataset.bind}"]` : ae.id ? '#' + CSS.escape(ae.id) : '') : '';
  const sel = fk && ae.tagName !== 'SELECT' && ae.type !== 'date' ? [ae.selectionStart, ae.selectionEnd] : null;
  main.innerHTML = `<div class="main-inner">${v()}<p class="ki-print">${esc(docMark())} ${esc(GRAD_NOTE)}</p></div>`;
  keep.forEach(([q, t]) => { const e = main.querySelector(q); if (e) e.scrollTop = t; });
  if (fk) { const e = main.querySelector(fk); if (e) { try { e.focus({ preventScroll: true }); if (sel && e.setSelectionRange) e.setSelectionRange(sel[0], sel[1]); } catch { /* ok */ } } }
  if (window.scrollY !== wy) window.scrollTo(0, wy);
}
function renderModal() { $('#modal-root').innerHTML = viewModal(); }
function renderAll() { S.pendingRender = false; renderRail(); renderMain(); renderModal(); }

/* Leser inn en eksport (fra «Importer JSON» eller en sikkerhetskopi). Eksporter fra v.18 og eldre («acm-export») kan leses; kravdatabasen,
   compliance og AAM i dem hoppes over. */
/* ---------- 11. Actions ---------- */
function go(view) { if (location.hash.slice(1) !== view) location.hash = view; else { S.view = view; renderAll(); } }

/* v.15: en bruker med åpne oppgaver kan ikke deaktiveres før oppgavene har fått ny eier. */
const Reassign = {
  async collect(user) {
    const ref = 'u:' + user.id, out = [], open = st => !['Fullført', 'Verifisert'].includes(st);
    for (const aid of user.airportIds || []) {
      const m = await Store.modGet('sms', aid); if (!m) continue; const a = S.data.airports[aid] || {}, items = []; /* v.17: lesefeil stopper deaktiveringen */
      (m.reports || []).forEach(r => (r.capa || []).forEach(c => { if (c.owner === ref && open(c.status)) items.push(`Tiltak i ${r.id}: ${c.action}`); }));
      (m.tasks || []).forEach(t => { if (t.owner === ref && !t.done) items.push(`Oppgave: ${t.text}`); });
      (m.checks || []).forEach(c => { if (c.active && c.owner === ref) items.push(`Kontroll: ${c.title}`); });
      (m.risks || []).forEach(k => { if (k.owner === ref && !['Avsluttet', 'Avvist'].includes(k.status)) items.push(`ORM ${k.id}: ${k.title}`); });
      (m.meetings || []).forEach(x => [...(x.actions || []), ...(x.goals || [])].forEach(g => { if (g.owner === ref && !g.done) items.push(`Fra møte ${x.id}: ${g.text}`); }));
      (m.changes || []).forEach(c => { if (c.owner === ref && !['Evaluert', 'Avvist'].includes(c.step)) items.push(`Endring ${c.id}: ${c.title}`); });
      (m.depts || []).forEach(d => { if (d.leader === user.id) items.push(`Leder for avdelingen ${d.name}`); if (d.deputy === user.id) items.push(`Stedfortreder i ${d.name}`); (d.duties || []).forEach(u => { if ((u.holders || []).includes(user.id)) items.push(`Rollen ${u.title} i ${d.name} (fjernes)`); }); });
      if (items.length) out.push({ aid, name: a.name || aid, items, to: '' });
    }
    return out;
  },
  async move(user, aid, to) {
    const ref = 'u:' + user.id, m = await Store.modGet('sms', aid); if (!m) return; const keys = {}, open = st => !['Fullført', 'Verifisert'].includes(st);
    const put = (k, list, changed) => { if (changed.length) keys[k] = { t: 'arr', id: 'id', up: changed, rm: [], nw: [], order: list.map(x => x.id) }; };
    const fix = (k, fn) => { const list = m[k] || [], ch = []; list.forEach(x => { const y = clone(x); if (fn(y)) ch.push(y); }); put(k, list, ch); };
    fix('reports', r => { let c = false; (r.capa || []).forEach(t => { if (t.owner === ref && open(t.status)) { t.owner = to; c = true; } }); return c; });
    fix('tasks', t => { if (t.owner === ref && !t.done) { t.owner = to; return true; } return false; });
    fix('checks', c => { if (c.active && c.owner === ref) { c.owner = to; return true; } return false; });
    fix('risks', k => { if (k.owner === ref && !['Avsluttet', 'Avvist'].includes(k.status)) { k.owner = to; return true; } return false; });
    fix('meetings', x => { let c = false; [...(x.actions || []), ...(x.goals || [])].forEach(g => { if (g.owner === ref && !g.done) { g.owner = to; c = true; } }); return c; });
    fix('changes', c => { if (c.owner === ref && !['Evaluert', 'Avvist'].includes(c.step)) { c.owner = to; return true; } return false; });
    /* v.17: også ledelse av avdelinger og roller. En person (u:) blir ny leder; ellers står avdelingen uten leder og vises i helsesjekken. Rollene fjernes – de krever kompetanse og gis på nytt. */
    fix('depts', d => { let c = false; if (d.leader === user.id) { d.leader = to.startsWith('u:') ? to.slice(2) : ''; c = true; } if (d.deputy === user.id) { d.deputy = ''; c = true; } (d.duties || []).forEach(u => { if ((u.holders || []).includes(user.id)) { u.holders = u.holders.filter(h => h !== user.id); c = true; } }); return c; });
    if (Object.keys(keys).length) await Store.modPatch('sms', aid, { v: 1, keys }, { adminOp: true });
  }
};
const Actions = {
  openOrg(el) { S.ui.users.tab = 'avd'; S.ui.users.orgAid = el.dataset.id; go('brukere'); },
  async userToggle(el) {
    const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id);
    if (!x.disabled && !el.dataset.moved) { let open; try { open = await Reassign.collect(x); } catch (e) { return Toast.err('Kunne ikke lese oppgavene til brukeren, så brukeren er ikke deaktivert: ' + dbMsg(e)); } if (open.length) { S.ui.modal = { kind: 'reassign', userId: x.id, groups: open }; renderModal(); return; } }
    try { const j = await UserSvc.update(x.id, { role: x.role, airportIds: x.airportIds, funcs: x.funcs || [], disabled: !x.disabled }); u.list = u.list.map(y => y.id === x.id ? j.user : y); Toast.ok(`${x.username || x.name} er ${j.user.disabled ? 'deaktivert' : 'aktivert'}.`); renderMain(); }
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
  usersTab(el) { S.ui.users.tab = el.dataset.v; if (el.dataset.v === 'avd' || el.dataset.v === 'innst') { UserOrg.depts = {}; UserOrg.loaded = false; } renderAll(); },
  userPickNone() { S.ui.users.picked = []; S.ui.users.confirmBulk = false; renderMain(); },
  userBulkAsk() { S.ui.users.confirmBulk = true; renderMain(); },
  userBulkCancel() { S.ui.users.confirmBulk = false; renderMain(); },
  /* Deaktivere, aktivere eller slette flere brukere samtidig. Sletting fjerner brukeren fra avdelinger og roller; deaktivering beholder alt. */
  async userBulk(el) {
    const u = S.ui.users, v = el.dataset.v, ids = [...u.picked]; let n = 0, err = null;
    for (const id of ids) { const x = (u.list || []).find(y => y.id === id); if (!x) continue;
      try { if (v === 'del') { await UserSvc.remove(id); u.list = u.list.filter(y => y.id !== id); } else { const j = await UserSvc.update(id, { role: x.role, airportIds: x.airportIds, funcs: x.funcs || [], disabled: v === 'off' }); u.list = u.list.map(y => y.id === id ? j.user : y); } n++; }
      catch (e) { err = dbMsg(e); } }
    u.picked = []; u.confirmBulk = false; await refreshStaff();
    if (err) Toast.warn(`${n} av ${ids.length} ble ${v === 'del' ? 'slettet' : v === 'off' ? 'deaktivert' : 'aktivert'}. Siste feil: ${err}`); else Toast.ok(`${n} brukere er ${v === 'del' ? 'slettet' : v === 'off' ? 'deaktivert' : 'aktivert'}.`);
    renderMain();
  },
  userRowsStart() { const u = S.ui.users, me = ME() || {}, own = S.role.canAdmin ? airportList() : airportList().filter(a => (me.airportIds || []).includes(a.id)); u.form = null; u.rowsAid = (own[0] || {}).id || ''; u.rows = [0, 1, 2].map(() => ({ name: '', username: '', dept: '', role: 'user', func: '', asf: '', asfDue: '' })); if (!Object.keys(UserOrg.depts).length) UserOrg.load(true); renderMain(); },
  userRowAdd() { S.ui.users.rows.push({ name: '', username: '', dept: '', role: 'user', func: '', asf: '', asfDue: '' }); renderMain(); },
  userRowDel(el) { S.ui.users.rows.splice(+el.dataset.i, 1); if (!S.ui.users.rows.length) S.ui.users.rows.push({ name: '', username: '', dept: '', role: 'user', func: '' }); renderMain(); },
  userRowsCancel() { S.ui.users.rows = null; renderMain(); },
  async userRowsCreate() {
    const u = S.ui.users, aid = u.rowsAid, rows = u.rows.filter(r => String(r.username || '').trim()), probs = userRowsProblems(u.rows, aid);
    if (probs.length) { Toast.err(probs[0]); return; }
    const made = []; let err = null;
    for (const r of rows) {
      try { const j = await UserSvc.create({ username: r.username.trim().toLowerCase(), name: r.name.trim(), role: r.func && (r.role || 'user') === 'user' ? 'mgmt' : (r.role || 'user'), airportIds: [aid], funcs: r.func ? [r.func] : [] });
        made.push({ name: j.user.name, username: j.user.username, pw: j.tempPassword, id: j.user.id, dept: r.dept, asf: r.asf, asfDue: r.asfDue });
        u.list = [...(u.list || []), j.user]; }
      catch (e) { err = `${r.username}: ${dbMsg(e)}`; break; }
    }
    await refreshStaff();
    for (const m of made) { if (m.dept) { try { await UserOrg.apply(m.id, { [aid]: { dept: m.dept, roles: [], asf: m.asf || '', asfDue: m.asfDue || '' } }); } catch (e) { Toast.warn(`${m.name}: avdelingen ble ikke lagret.`); } } }
    u.list = (u.list || []).sort((a, b) => String(a.name || a.username).localeCompare(String(b.name || b.username), 'nb'));
    u.secrets = made; u.rows = null;
    if (err) Toast.err(`${made.length} av ${rows.length} ble opprettet. Stoppet ved ${err}`); else Toast.ok(`${made.length} brukere er opprettet.`);
    renderMain(); window.scrollTo({ top: 0, behavior: 'smooth' });
  },
  userSecretsClose() { S.ui.users.secrets = null; renderMain(); },
  userAirport(el) { const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id); const d = u.drafts[x.id] || (u.drafts[x.id] = { role: x.role, airportIds: [...x.airportIds], funcs: [...(x.funcs || [])] }); const a = el.dataset.a; d.airportIds = d.airportIds.includes(a) ? d.airportIds.filter(v => v !== a) : [...d.airportIds, a]; renderMain(); },
  userReset(el) { delete S.ui.users.drafts[el.dataset.id]; renderMain(); },
  userFunc(el) { const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id); const d = u.drafts[x.id] || (u.drafts[x.id] = { role: x.role, airportIds: [...x.airportIds], funcs: [...(x.funcs || [])] }); const f = el.dataset.f; d.funcs = (d.funcs || []).includes(f) ? d.funcs.filter(y => y !== f) : [...(d.funcs || []), f]; d.role = d.funcs.length ? 'mgmt' : (d.role === 'mgmt' ? 'user' : d.role); renderMain(); },
  userNewFunc(el) { const f = S.ui.users.form, k = el.dataset.f; f.funcs = (f.funcs || []).includes(k) ? f.funcs.filter(y => y !== k) : [...(f.funcs || []), k]; if (f.funcs.length && f.role === 'user') f.role = 'mgmt'; else if (!f.funcs.length && f.role === 'mgmt') f.role = 'user'; renderMain(); },
  userNew() { const own = S.role.canAdmin ? [] : airportList().map(a => a.id); S.ui.users.form = { username: '', name: '', email: '', role: 'user', airportIds: own.length === 1 ? own : [], funcs: [] }; renderMain(); const i = $('#nuUser'); i && i.focus(); },
  userNewCancel() { S.ui.users.form = null; renderMain(); },
  userNewOrgRole(el) { const f = S.ui.users.form, o = (f.org = f.org || {})[el.dataset.a] || {}, r = el.dataset.r; o.roles = (o.roles || []).includes(r) ? o.roles.filter(x => x !== r) : [...(o.roles || []), r]; f.org[el.dataset.a] = o; renderMain(); },
  userNewAirport(el) { const f = S.ui.users.form, a = el.dataset.a; f.airportIds = f.airportIds.includes(a) ? f.airportIds.filter(x => x !== a) : [...f.airportIds, a]; renderMain(); },
  async userCreate() {
    const u = S.ui.users, f = u.form;
    if ((f.funcs || []).length && f.role === 'user') f.role = 'mgmt';
    try { const j = await UserSvc.create(f); await refreshStaff(); try { await UserOrg.apply(j.user.id, f.org); } catch (e) { Toast.err('Brukeren er opprettet, men avdelingen ble ikke lagret: ' + dbMsg(e)); } u.list = [...(u.list || []), j.user].sort((a, b) => String(a.name || a.username).localeCompare(String(b.name || b.username), 'nb')); u.form = null; u.secret = { name: j.user.name, username: j.user.username, pw: j.tempPassword, kind: 'ny' }; Toast.ok(`${j.user.username} er opprettet.`); renderMain(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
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
    try { const j = await UserSvc.update(id, d); await refreshStaff(); u.list = u.list.map(x => x.id === id ? j.user : x); delete u.drafts[id]; Toast.ok(`${j.user.name || j.user.email} er oppdatert.`); renderMain(); }
    catch (e) { Toast.err(dbMsg(e)); }
  },
  apNew() { S.ui.airports.editing = 'new'; S.ui.airports.draft = { name: '', icao: '', mil: true, easa: false, certNo: '', codeNumber: '', lessComplex: false, lessComplexRef: '', keyPeople: {}, newUsers: {} }; if (!S.ui.users.list && !S.ui.users.loading) loadUsers().then(() => S.view === 'flyplasser' && renderMain()); renderMain(); const n = $('#apName'); n && n.focus(); },
  apEdit(el) { if (el.dataset.go && S.view !== 'flyplasser') { location.hash = 'flyplasser'; } const a = S.data.airports[el.dataset.id]; S.ui.airports.editing = a.id; const pr = a.mil !== undefined || a.easa !== undefined ? { mil: !!a.mil, easa: !!a.easa } : { mil: (a.type || 'Militær') !== 'Sivil', easa: a.type === 'Sivil' || a.type === 'Kombinert' }; S.ui.airports.draft = { name: a.name, icao: a.icao || '', ...pr, certNo: a.certNo || '', codeNumber: a.codeNumber || '', lessComplex: !!a.lessComplex, lessComplexRef: a.lessComplexRef || '' }; renderMain(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  apSecretsClose() { S.ui.airports.secrets = null; renderMain(); },
  apCancel() { S.ui.airports.editing = null; S.ui.airports.draft = null; renderMain(); },
  async apSave() {
    const u = S.ui.airports, d = u.draft;
    if (!d.name.trim()) return Toast.warn('Landingsplassen må ha et navn.');
    if (!d.mil && !d.easa) return Toast.warn('Kryss av for «Militær landingsplass», «EASA-sertifisert» eller begge.');
    if (d.easa && d.lessComplex && !String(d.lessComplexRef || '').trim()) return Toast.warn('Før opp hvor avklaringen med Luftfartstilsynet er dokumentert.');
    const id = u.editing === 'new' ? uid('a') : u.editing; const prev = S.data.airports[id] || {};
    const a = { ...prev, id, name: d.name.trim(), icao: d.icao.trim().toUpperCase(), type: apTypeOf(d), mil: !!d.mil, easa: !!d.easa, updatedAt: nowIso(), createdAt: prev.createdAt || nowIso() };
    if (d.easa) Object.assign(a, { certNo: String(d.certNo || '').trim(), codeNumber: +d.codeNumber || null, lessComplex: !!d.lessComplex, lessComplexRef: d.lessComplex ? String(d.lessComplexRef || '').trim() : '' }); else { delete a.certNo; delete a.codeNumber; delete a.lessComplex; delete a.lessComplexRef; }
    if (d.easa && !prev.easa && u.editing !== 'new') a.easaAuto = false; else if (d.easa && u.editing === 'new') a.easaAuto = true;
    const isNew = u.editing === 'new', kp = d.keyPeople || {}, nu = d.newUsers || {};
    for (const [k, l] of KEY_PEOPLE) if (isNew && kp[k] === 'new') { const x = nu[k] || {}; if (!USERNAME_RX.test(String(x.username || '').trim().toLowerCase())) return Toast.warn(`Skriv e-postadressen til ny ${l.toLowerCase()}.`); if (!String(x.name || '').trim()) return Toast.warn(`Skriv navnet på ny ${l.toLowerCase()}.`); }
    try { await Store.put('airports', a); S.data.airports[id] = a; u.editing = null; u.draft = null; ensureAirport(); Toast.ok(`${a.name} lagret.`); renderAll(); }
    catch (e) { return Toast.err('Lagring feilet: ' + dbMsg(e)); }
    if (isNew) await applyKeyPeople(id, kp, nu);
  },
  helpOpen(el) { S.ui.modal = { kind: 'help', guide: (el && el.dataset.v) || helpGuide() }; renderModal(); setTimeout(() => { const h = $('#helpBody'); if (!h) return; const lps = S.ui.modal.guide === 'sm' && isLps(ME()) && !isSmUser(ME()) ? [...h.querySelectorAll('h2')].find(x => /Landingsplassjef/.test(x.textContent)) : null; (lps || h).scrollIntoView({ block: 'start' }); const c = $('#helpClose'); c && c.focus(); }, 0); },
  helpPick(el) { Actions.helpOpen(el); },
  helpPrint() { const m = S.ui.modal; if (!m || m.kind !== 'help') return; const g = HELP_GUIDES.find(x => x[0] === m.guide); const w = window.open('', '_blank'); if (!w) { Toast.err('Nettleseren blokkerte utskriftsvinduet.'); return; }
    w.document.write(`<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>${esc(g[1])}</title><style>body{font-family:Segoe UI,Arial,sans-serif;font-size:11pt;line-height:1.45;max-width:820px;margin:24px auto;padding:0 16px;color:#0B1626}h1{font-size:20pt;border-bottom:2px solid #0B1626;padding-bottom:6px}h2{font-size:14pt;margin-top:18pt}h3{font-size:12pt}table{border-collapse:collapse;width:100%;font-size:10pt;margin:8px 0}th,td{border:1px solid #c9d0d8;padding:4px 6px;vertical-align:top;text-align:left}th{background:#e8ecef}code{background:#eef1f4;padding:0 3px}.help-fig{font-size:9pt;color:#4f5964;font-style:italic}@media print{body{margin:0}}</style></head><body><h1>${esc(g[1])}</h1><p><i>LuBaS-portalen ${esc(VER)}</i></p>${helpHtml(m.guide)}<p class="help-fig">${esc(docMark())} ${esc(GRAD_NOTE)}</p></body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 300); },
  feedbackOpen() { S.ui.modal = { kind: 'feedback', draft: { kind: 'feil', text: '' } }; renderModal(); setTimeout(() => { const t = $('#fbText'); t && t.focus(); }, 0); },
  async feedbackSend() {
    const m = S.ui.modal; if (!m || m.kind !== 'feedback') return; const d = m.draft, me = ME() || {}, a = curAirport();
    const to = fbTarget(d.kind);
    const f = { id: uid('fb'), at: nowIso(), kind: d.kind || 'feil', text: d.text.trim(), page: pageLabel(), hash: location.hash, airport: a ? a.name : '', airportId: a ? a.id : '', by: me.name || me.username || '', userId: me.id || '', role: ROLE_LABEL[me.role] || me.role || '', version: VER, status: 'ny', to };
    try { await Store.feedbackAdd(f); S.ui.modal = null; renderModal(); Toast.ok(to === 'sm' ? 'Takk! Forslaget er sendt til Safety Manager.' : 'Takk! Tilbakemeldingen er sendt til Master Admin.'); } catch (e) { Toast.err(dbMsg(e)); }
  },
  feedbackFilter(el) { S.ui.feedback.filter = el.dataset.v; renderMain(); },
  mlfmFilter(el) { S.ui.mlfm.filter = el.dataset.v; renderMain(); },
  mlfmReload() { S.ui.mlfm.at = 0; loadMlfm(); },
  mlfmOpen(el) { const u = S.ui.mlfm; u.open = u.open === el.dataset.id ? null : el.dataset.id; u.note = ''; renderMain(); },
  mlfmDownload(el) { const x = (S.ui.mlfm.items || []).find(y => y.id === el.dataset.id); if (x && x.html) offerDownload(`${fsName(x.file || x.id)}.html`, x.html, 'text/html;charset=utf-8'); },
  async mlfmSet(el) {
    const u = S.ui.mlfm, x = (u.items || []).find(y => y.id === el.dataset.id); if (!x) return; const v = el.dataset.v, me = ME() || {}, text = (u.note || '').trim();
    if ((v === 'info' || v === 'avsluttet') && !text) return Toast.warn('Skriv en melding til landingsplassen først.');
    const what = { mottatt: 'Mottatt av MLFM', behandling: x.status === 'avsluttet' ? 'Gjenåpnet av MLFM' : 'Under behandling hos MLFM', info: 'MLFM ber om mer informasjon', avsluttet: 'Avsluttet av MLFM' }[v];
    const entry = { at: nowIso(), by: me.name || me.username || 'MLFM', what, text };
    try { await Store.mlfmSet(x.id, { status: v, updatedAt: nowIso() }, entry); x.status = v; (x.log = x.log || []).push(entry); u.note = ''; Toast.ok(what + '.'); renderAll(); } catch (e) { Toast.err(dbMsg(e)); }
  },
  feedbackHandle(el) { const f = (S.feedback || []).find(x => x.id === el.dataset.id); if (!f) return; S.ui.modal = { kind: 'feedbackHandle', id: f.id, answer: f.answer || '' }; renderModal(); setTimeout(() => { const t = $('#fbAnswer'); t && t.focus(); }, 0); },
  async feedbackDecide(el) {
    const m = S.ui.modal; if (!m || m.kind !== 'feedbackHandle') return; const me = ME() || {}, act = el.dataset.v, f = (S.feedback || []).find(x => x.id === m.id); if (!f) return;
    const answer = (m.answer || '').trim();
    if (act === 'forward' && !answer) return Toast.warn('Skriv en kort begrunnelse før du sender videre.');
    const patch = act === 'forward' ? { to: 'master', status: 'ny', forwardedAt: nowIso(), forwardedBy: me.name || me.username || '', forwardedById: me.id || '', forwardNote: answer }
      : { status: act === 'reject' ? 'avvist' : 'behandlet', doneAt: nowIso(), doneBy: me.username || '', answer };
    try { await Store.feedbackSet(f.id, patch); Object.assign(f, patch); S.ui.modal = null; renderModal(); Toast.ok(act === 'forward' ? 'Sendt videre til Master Admin.' : act === 'reject' ? 'Forslaget er avvist.' : 'Merket som behandlet.'); renderAll(); } catch (e) { Toast.err(dbMsg(e)); }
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
  apOpen(el) { selectAirport(el.dataset.id); go('sms'); },
  async backupNow() { const u = S.ui.settings; try { const n = (await Api.call('backupNow')).name; u.backups = null; u.backupDone = `Kopien ${n} er lagret.`; renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  mlfmRepReload() { (S.ui.mlfmrep || {}).at = 0; loadMlfmReports(); },
  async mlfmRepOpen(el) { try { const blob = await Store.fileGet(el.dataset.a, el.dataset.ref), url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = el.dataset.name || 'rapport.html'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000); } catch (e) { Toast.err(dbMsg(e)); } },
  railToggle(el) { const R = S.ui.rail, g = el.dataset.g; R[g] = el.getAttribute('aria-expanded') !== 'true'; renderRail(); },
  smsGo(el) { const w = SmsHost.win(); if (w && w.LPP_go) w.LPP_go(el.dataset.v); },
  mineOpen(el) { if (!curAirport() || curAirport().id !== el.dataset.id) { selectAirport(el.dataset.id); S.ui.rail.ap = el.dataset.id; S.ui.rail.lp = true; } SmsHost.view = 'oversikt'; const w = SmsHost.win(); if (S.view === 'sms' && w && w.LPP_go) w.LPP_go('oversikt'); else go('sms'); },
  smsMasterGo(el) { SmsHost.mview = el.dataset.v; if (S.view === 'smsinnst' && SmsHost.aid === '__master') { const w = SmsHost.win(); if (w && w.LPP_go) w.LPP_go(el.dataset.v); renderRail(); } else go('smsinnst'); },
  smsAsk(el) { SmsAdmin.confirm = el.dataset.v; renderMain(); },
  adsNew() { S.ui.ads.form = { type: adsTypes()[0], dept: Ads.manager() ? '' : Ads.leads()[0], owner: Ads.manager() ? 'opsjef' : 'dept', grade: 'ugradert', review: lppDay((365)), v: '1.0', readReq: false, readDepts: [] }; S.ui.ads.file = null; renderMain(); },
  adsCancel() { S.ui.ads.form = null; S.ui.ads.file = null; renderMain(); },
  adsIntroAdd(el) { const f = S.ui.ads.form, k = el.dataset.k; (f.intro = f.intro || []).push({ id: 'in' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind: k, title: '', n: { insp: 1, check: 30, drill: 30, req: 12, board: 3 }[k], link: '', dept: k === 'board' ? '' : (f.dept || '') }); renderMain(); },
  adsIntroDel(el) { S.ui.ads.form.intro.splice(+el.dataset.i, 1); renderMain(); },
  async adsApprove(el) { const d = clone(Ads.docs().find(x => x.id === el.dataset.id)), v = Ads.pending(d), me = ME(); if (!v || !Ads.canApprove(d)) return;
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
  adsEdit(el) { const d = Ads.docs().find(x => x.id === el.dataset.id); S.ui.ads.form = { id: d.id, title: d.title, type: d.type, dept: d.dept, owner: d.owner, grade: d.grade, review: d.review, readReq: !!d.readReq, readDepts: [...(d.readDepts || [])], intro: clone(d.intro || []) }; renderMain(); window.scrollTo({ top: 0 }); },
  adsNewVer(el) { const d = Ads.docs().find(x => x.id === el.dataset.id), v = Ads.cur(d); const n = v ? String(v.v).replace(/(\d+)(?!.*\d)/, m => String(+m + 1)) : '1.0'; S.ui.ads.form = { id: d.id, mode: 'ver', v: n, review: d.review, note: '' }; S.ui.ads.file = null; renderMain(); window.scrollTo({ top: 0 }); },
  async adsSave() {
    const f = S.ui.ads.form, file = S.ui.ads.file, me = ME(), by = me ? me.id : '', byName = me ? (me.name || me.username) : '';
    try {
      const isText = f.src === 'text', text = String(f.text || '').trim();
      if (isText && !text) return Toast.err('Skriv teksten til dokumentet, eller velg «Last opp fil».');
      const textReview = () => lppDay((adsTextDays()));
      if (f.mode === 'ver') { if (!isText && !file) return Toast.err('Velg filen for den nye versjonen.'); const d = clone(Ads.docs().find(x => x.id === f.id)); const fr = isText ? null : await Store.filePut(Ads.aid, file);
        const nv = { id: 'v' + Date.now().toString(36), v: f.v || String((d.versions || []).length + 1), date: adsToday(), note: f.note || '', by, byName, ...(isText ? { text } : { file: fr }) }, ok = adsStamp(d, nv, me);
        d.versions = [...(d.versions || []).map(x => x.status === 'Til godkjenning' ? { ...x, status: 'Erstattet' } : x), nv]; if (ok) d.review = isText ? textReview() : (f.review || d.review); else nv.review = isText ? textReview() : (f.review || d.review); d.updatedAt = nowIso();
        S.ui.ads.form = null; S.ui.ads.file = null; S.ui.ads.open = d.id; await Ads.save(d, ok ? `Ny versjon av ${d.title} er lastet opp og gjelder nå.` : `Ny versjon av ${d.title} er sendt til godkjenning (${Ads.approverName(d)}).`); return ok ? Ads.introApply(d) : null; }
      if (!String(f.title || '').trim()) return Toast.err('Skriv en tittel.');
      if (!f.id) { if (!isText && !file) return Toast.err('Velg filen som skal lastes opp.'); const fr = isText ? null : await Store.filePut(Ads.aid, file);
        const d = { id: 'doc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: f.title.trim(), type: f.type, dept: f.dept || '', owner: f.owner, grade: f.grade || 'ugradert', review: f.review || '', readReq: !!f.readReq, readDepts: f.readReq ? f.readDepts || [] : [], reads: {}, createdAt: nowIso(), updatedAt: nowIso(), ...(f.type === 'Prosedyre' && (f.intro || []).length ? { intro: clone(f.intro) } : {}),
          versions: [{ id: 'v' + Date.now().toString(36), v: f.v || '1.0', date: adsToday(), note: 'Første versjon', by, byName, ...(isText ? { text } : { file: fr }) }] };
        if (isText) d.review = textReview();
        const ok = adsStamp(d, d.versions[0], me);
        S.ui.ads.form = null; S.ui.ads.file = null; await Ads.save(d, !ok ? `${d.title} er sendt til godkjenning (${Ads.approverName(d)}).` : isText ? `${d.title} er lagret. Gyldig til ${fmtDate(d.review)}.` : `${d.title} er lastet opp.`); return ok ? Ads.introApply(d) : null; }
      const d = clone(Ads.docs().find(x => x.id === f.id)); Object.assign(d, { title: f.title.trim(), type: f.type, dept: f.dept || '', owner: f.owner, grade: f.grade || 'ugradert', review: f.review || '', readReq: !!f.readReq, readDepts: f.readReq ? f.readDepts || [] : [], updatedAt: nowIso(), ...(f.type === 'Prosedyre' ? { intro: clone(f.intro || []) } : {}) });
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
  smsClearCancel() { SmsAdmin.confirm = null; renderMain(); },
  async smsClearAll() { try { await SmsAdmin.clear(allAirports().map(a => a.id), 'SMS tømt'); } catch (e) { Toast.err('Tømming feilet: ' + dbMsg(e)); } },
  async smsClearOne(el) { try { await SmsAdmin.clear([el.dataset.id], 'SMS tømt'); } catch (e) { Toast.err('Tømming feilet: ' + dbMsg(e)); } },
  hubOpen(el) { selectAirport(el.dataset.id); S.ui.rail.ap = el.dataset.id; S.ui.rail.lp = true; const me = ME(); go(el.dataset.to || 'sms'); },

  /* Innstillinger */

  clearUserAsk() { Object.assign(S.ui.settings, { clearUser: true, clearUserTxt: '', clearUserDone: '' }); renderMain(); },
  clearUserCancel() { S.ui.settings.clearUser = false; renderMain(); },
  async clearUserGo() {
    const u = S.ui.settings; if ((u.clearUserTxt || '').trim() !== 'TØM BRUKERDATA') return Toast.warn('Skriv TØM BRUKERDATA for å bekrefte.');
    u.busy = 'Tømmer brukerdata …'; renderMain();
    try { const r = await Store.clearUserData(); UserOrg.depts = {}; UserOrg.loaded = false; Ads.data = null; Ads.aid = null; SmsHost.unmount(); SmsHost.badge = 0;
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
  apProfile() { renderMain(); },
  adsSrc(el) { S.ui.ads.form.src = el.value; renderMain(); },
  feedbackKind(el) { const m = S.ui.modal; if (m && m.kind === 'feedback') { m.draft.kind = el.value; renderModal(); } },
  userRole(el) { const u = S.ui.users, x = u.list.find(y => y.id === el.dataset.id); const d = u.drafts[x.id] || (u.drafts[x.id] = { role: x.role, airportIds: [...x.airportIds], funcs: [...(x.funcs || [])] }); d.role = el.value; renderMain(); },
  userFormRole() { renderMain(); },
  adsFilter() { renderMain(); },
  adsFile(el) { S.ui.ads.file = el.files && el.files[0] || null; },
  async userFull(el) { const x = (S.ui.users.list || []).find(y => y.id === el.dataset.id); if (!x) return; const f = { ...(x.full || {}) }; if (el.dataset.k === 'on') f.on = el.checked; else f[el.dataset.k] = el.value; try { const j = await UserSvc.update(x.id, { full: f }); S.ui.users.list = S.ui.users.list.map(y => y.id === x.id ? j.user : y); Toast.ok(f.on ? 'Full SMS-meny lagret.' : 'Full SMS-meny fjernet.'); await refreshStaff(); renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  auditFilter(el) { S.ui.audit = S.ui.audit || { user: '', action: '' }; S.ui.audit[el.dataset.k] = el.value; renderMain(); },
  async userDept(el) { try { await UserOrg.move(el.dataset.id, el.dataset.a, el.value); Toast.ok('Avdeling lagret.'); renderMain(); } catch (e) { Toast.err(dbMsg(e)); } },
  userNewDept(el) { const f = S.ui.users.form; f.org = f.org || {}; f.org[el.dataset.a] = { dept: el.value, roles: [], asf: (f.org[el.dataset.a] || {}).asf || '', asfDue: (f.org[el.dataset.a] || {}).asfDue || '' }; renderMain(); },
  userNewAsf(el) { const f = S.ui.users.form; f.org = f.org || {}; const o = f.org[el.dataset.a] || (f.org[el.dataset.a] = {}); o.asf = el.value; },
  userNewAsfDue(el) { const f = S.ui.users.form; f.org = f.org || {}; const o = f.org[el.dataset.a] || (f.org[el.dataset.a] = {}); o.asfDue = el.value; },
  userPick(el) { const u = S.ui.users, id = el.dataset.id; u.picked = el.checked ? [...new Set([...(u.picked || []), id])] : (u.picked || []).filter(x => x !== id); renderMain(); },
  userRowsAid(el) { S.ui.users.rowsAid = el.value; renderMain(); },
  userRowsChk() { userRowsRefresh(); },
  orgAid(el) { S.ui.users.orgAid = el.value; renderAll(); },
  apKey(el) { const d = S.ui.airports.draft, k = el.dataset.k; (d.keyPeople = d.keyPeople || {})[k] = el.value; if (el.value === 'new') { d.newUsers = d.newUsers || {}; d.newUsers[k] = d.newUsers[k] || { username: '', name: '' }; } renderMain(); const i = $('#apNewU-' + k); i && i.focus(); },
  selectAirport(el) { selectAirport(el.value); renderAll(); }
};
const Inputs = {
  adsFilter() { renderMain(); },
  usersSearch(el) { S.ui.users.q = el.value; const t = document.querySelector('[data-input="usersSearch"]'); const pos = t ? t.selectionStart : null; renderMain(); const t2 = document.querySelector('[data-input="usersSearch"]'); if (t2) { t2.focus(); if (pos != null) t2.setSelectionRange(pos, pos); } },
  userRows() { userRowsRefresh(); },
  feedbackText(el) { const b = document.querySelector('[data-act="feedbackSend"]'); if (b) b.disabled = el.value.trim().length < 3; },
  feedbackAnswer(el) { const m = S.ui.modal; if (m && m.kind === 'feedbackHandle') m.answer = el.value; },
  mlfmNote(el) { S.ui.mlfm.note = el.value; },
  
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
/* Skjemaene på innloggingssidene i fellesmappeversjonen. Knappen sperres mens passordet sjekkes. */
const GateForms = {
  async run(form, fn) { const b = form.querySelector('[type=submit]'); if (b) { if (b.disabled) return; b.disabled = true; b.textContent = 'Vent …'; } try { await fn(); } catch (e) { WebGate.login(dbMsg(e)); } },
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.ui.modal) { S.ui.modal = null; renderModal(); }
});
window.addEventListener('hashchange', () => { if (!AUTHUSER) return; const h = location.hash.slice(1); if (ROUTES[h]) { if (!routeOk(h)) { location.hash = isMlfm() ? 'mlfm' : 'hub'; return; } S.view = h; window.scrollTo(0, 0); renderAll(); } });

/* ---------- 13. Oppstart: web.js starter portalen (WebGate). ---------- */
