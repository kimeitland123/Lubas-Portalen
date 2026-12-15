
/* Forhåndsvisning av LuBaS-portalen: liksom-server i nettleseren. Svarer på api.php med oppdiktede data.
   Ingen nettverkskall. Data lagres bare i denne fanen (sessionStorage).
   1.99.0: LuBaS APP vises ved siden av portalen i en egen ramme. Rammen bruker samme datalager som portalen (LUBAS_FORH_DELT),
   så en endring i appen vises i portalen og omvendt. Portalen og appen har hver sin innlogging. */
(function () {
  const KEY = 'lubas-forh-199';
  const DELT = (() => { try { return window.parent !== window && window.parent.LUBAS_FORH_DELT ? window.parent.LUBAS_FORH_DELT : null; } catch { return null; } })();
  const SK = DELT ? 'appSession' : 'session';
  const blokkTekst = id => { const el = document.getElementById(id) || (DELT ? DELT.doc.getElementById(id) : null); return el ? el.textContent : ''; };
  const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const KLIENT = JSON.parse(blokkTekst('forh-klient') || '{}');
  /* Veiledningene. Den ekte serveren velger etter rolle, funksjon og plassprofil. Forhåndsvisningen velger etter rolle og funksjon og viser alle profilene. */
  const VEIL = JSON.parse(blokkTekst('forh-veil') || '{}');
  const VEIL_TITLER = { bruker: 'Veiledning for bruker', 'bruker-en': 'User guide (English)', app: 'Veiledning for LuBaS APP', leder: 'Veiledning for avdelingsleder', sm: 'Veiledning for Safety Manager og landingsplassjef', ledelse: 'Veiledning for ansvarlig leder og leder for samsvarsovervåking', les: 'Veiledning for lesetilgang', oppstart: 'Sett opp systemet klart til bruk', admin: 'Veiledning for Driftsadministrator' };
  const veilRoller = u => {
    if (u.rolle === 'admin') return { guider: Object.keys(VEIL_TITLER), standard: 'admin' };
    if (u.rolle === 'reader') return { guider: ['app', 'les'], standard: 'les' };
    const f = u.funcs || [], sm = f.includes('smgr'), led = sm || f.includes('lpsjef') || f.includes('am') || f.includes('cmm') || !!u.full_meny, amc = f.includes('am') || f.includes('cmm');
    const g = ['bruker', 'bruker-en', 'app'].concat(led ? ['leder', 'sm'] : [], amc ? ['ledelse'] : [], sm || u.rolle === 'mgmt' ? ['les', 'oppstart'] : []);
    return { guider: g, standard: amc && !sm && !f.includes('lpsjef') ? 'ledelse' : sm || u.full_meny ? 'sm' : 'bruker' };
  };
  const REGLER = JSON.parse(blokkTekst('forh-regler') || '[]');
  /* Demodataene er laget på en bestemt dato («dato»). Alle datoer flyttes like mye, så dataene alltid ser ferske ut: kontroller i rute, frister foran. */
  const START = (() => { try { let t = blokkTekst('forh-start') || '{}'; const g = (t.match(/"dato":"(\d{4}-\d\d-\d\d)"/) || [])[1];
    if (g) { const off = Math.round((Date.parse(day(0) + 'T12:00:00Z') - Date.parse(g + 'T12:00:00Z')) / 864e5);
      if (off) t = t.replace(/(?<![\w-])(20\d\d-\d\d-\d\d)(?![\d-])/g, s => { const x = new Date(s + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + off); return x.toISOString().slice(0, 10); }); }
    return JSON.parse(t); } catch { return {}; } })();
  const OVING = !(START.mods && Object.keys(START.mods).length);
  const U = (id, epost, navn, rolle, funcs, aids, extra) => Object.assign({ id, epost, navn, rolle, funcs, airportIds: aids, full_meny: null, created_at: day(-40) + ' 09:00:00',
    last_login: day(-1) + ' 08:12:00', prev_login: day(-3) + ' 07:55:00', must_change: false, disabled: false, locked_until: 0, totp: true, owner: false }, extra || {});
  function fresh() {
    const A = 'a-fjh', B = 'a-kyn', C = 'a-nvh';
    return {
      seq: 1, session: { uid: null, stage: 'ute' }, appSession: { uid: 'u-br', stage: 'ok' },
      users: [
        U('u-ma', 'mari.admin@eksempel.no', 'Mari Aas', 'admin', [], [], { owner: true }),
        U('u-sm', 'kari.fjell@eksempel.no', 'Kari Fjell', 'mgmt', ['smgr'], [A, B, C]),
        U('u-lps', 'per.heim@eksempel.no', 'Per Heim', 'mgmt', ['lpsjef'], [A, C]),
        U('u-am', 'jon.nes@eksempel.no', 'Jon Nes', 'mgmt', ['am'], [B, C]),
        U('u-cmm', 'anne.dal@eksempel.no', 'Anne Dal', 'mgmt', ['cmm'], [B]),
        U('u-br', 'eva.lund@eksempel.no', 'Eva Lund', 'user', [], [A, B, C]),
        U('u-les', 'tor.vik@eksempel.no', 'Tor Vik', 'reader', [], [A]),
        /* Personell på plassene: avdelingsledere og rolleinnehavere, så organisasjonen er komplett i demoen. */
        U('u-pt', 'ola.bakke@eksempel.no', 'Ola Bakke', 'user', [], [A, B, C], { funcsAt: { [A]: [], [B]: ['ops'], [C]: ['lpt'] } }),
        U('u-el', 'siri.moen@eksempel.no', 'Siri Moen', 'user', [], [A, B, C], { funcsAt: { [A]: [], [B]: ['mnt'], [C]: ['el'] } }),
        U('u-brl', 'lars.berg@eksempel.no', 'Lars Berg', 'user', [], [A, B, C], { funcsAt: { [A]: [], [B]: [], [C]: ['lbr'] } }),
        U('u-ins', 'nina.holm@eksempel.no', 'Nina Holm', 'user', [], [A, B, C], { funcsAt: { [A]: [], [B]: ['trm'], [C]: [] } })],
      airports: {
        [A]: { id: A, name: 'Fjellheim', icao: 'ZZFH', mil: true, easa: false, training: OVING, createdAt: day(-40), updatedAt: day(-40) },
        [B]: { id: B, name: 'Kystnes lufthavn', icao: 'ZZKN', mil: false, easa: true, codeNumber: 3, cert: 'NO.ADR.999', training: OVING, createdAt: day(-30), updatedAt: day(-30) },
        [C]: { id: C, name: 'Nordvik helikopterplass', icao: 'ZZNV', mil: false, easa: false, bsl: true, regelverk: ['bsl'], training: OVING, createdAt: day(-20), updatedAt: day(-20) }},
      meta: { bsl: { id: 'bsl', paa: true } }, kunder: [{ id: 'k1', navn: 'Eksempel Lufthavner AS', orgnr: '999 999 999', avtale: 'Avtale 2026-01', dba: 'DBA 2026-01', kontakt: 'Kari Fjell', kontaktEpost: 'kari.fjell@eksempel.no', militaer: false, skjerming: '' }], mods: START.mods || {}, ver: START.ver || {}, fb: [], mlfm: [],
      log: [{ at: day(-1) + ' 08:12:00', userId: 'u-sm', userEmail: 'kari.fjell@eksempel.no', action: 'login', coll: null, docId: null, detail: { method: 'passord+totp' } }]
    };
  }
  let D; if (DELT) D = DELT.D(); else { try { D = JSON.parse(sessionStorage.getItem(KEY)) || fresh(); } catch { D = fresh(); } }
  if (!D.appSession) D.appSession = { uid: 'u-br', stage: 'ok' };
  const save = () => { if (DELT) return DELT.save(SK); try { sessionStorage.setItem(KEY, JSON.stringify(D)); } catch { /* bare i minnet */ } if (window.LUBAS_FORH_DELT) window.LUBAS_FORH_DELT.endret('session'); };
  if (!DELT) { const lytt = []; window.LUBAS_FORH_DELT = { doc: document, D: () => D, sync: () => LppSync, lytt: f => lytt.push(f),
    save(fra) { try { sessionStorage.setItem(KEY, JSON.stringify(D)); } catch { /* bare i minnet */ } this.endret(fra); },
    endret(fra) { lytt.forEach(f => { try { f(fra); } catch { /* rammen er lukket */ } }); } }; }
  window.LUBAS_FORH = {
    users: () => D.users, stage: () => D[SK].stage, me: () => D.users.find(u => u.id === D[SK].uid) || null,
    delt: !!DELT, as(id) { D[SK] = { uid: id, stage: 'ok' }; save(); location.reload(); },
    out() { D[SK] = { uid: null, stage: 'ute' }; save(); location.reload(); },
    reset() { try { sessionStorage.removeItem(KEY); } catch { /* ok */ } location.reload(); }
  };
  const err = (code, message) => { throw { code, message }; };
  const me = () => { const u = window.LUBAS_FORH.me(); if (!u || D[SK].stage !== 'ok') err('auth', 'Du er ikke logget inn.'); return u; };
  const pub = u => ({ id: u.id, username: u.epost, name: u.navn, email: u.epost, role: u.rolle, airportIds: u.airportIds, funcs: u.funcs, funcsAt: u.funcsAt || Object.fromEntries((u.airportIds || []).map(a => [a, u.funcs || []])), full: u.full_meny,
    createdAt: u.created_at, lastLogin: u.last_login, prevLogin: u.prev_login, mustChange: u.must_change, disabled: u.disabled, lockedUntil: u.locked_until, totp: u.totp, owner: u.owner, mailNotify: u.varsel !== false, start: u.start || null });
  const logg = (u, action, coll, docId, detail) => { D.log.unshift({ at: now(), userId: u ? u.id : null, userEmail: u ? u.epost : null, action, coll: coll || null, docId: docId || null, detail: detail || null }); };
  const synlige = u => u.rolle === 'admin' ? D.airports : Object.fromEntries(Object.entries(D.airports).filter(([id]) => u.airportIds.includes(id)));
  function stab(m) {
    const staff = {}, contacts = {}; let admins = 0;
    D.users.forEach(u => {
      if (u.rolle === 'admin' && !u.disabled) admins++;
      if (u.disabled || u.rolle === 'admin' || u.rolle === 'mlfm') return;
      u.airportIds.forEach(a => { if (m.rolle !== 'admin' && !m.airportIds.includes(a)) return;
        const fa = (u.funcsAt && u.funcsAt[a]) || (u.funcsAt ? [] : u.funcs); (staff[a] = staff[a] || []).push({ id: u.id, name: u.navn, username: u.epost, role: u.rolle, funcs: fa, full: false });
        if (fa.includes('smgr')) (contacts[a] = contacts[a] || []).push(u.navn); });
    });
    return { staff, contacts, admins: m.rolle === 'admin' ? admins : null };
  }
  const status = () => { const o = { csrf: 'forh', stage: D[SK].stage || 'ute' }; const u = window.LUBAS_FORH.me(); if (u && ['ok', 'bytt'].includes(o.stage)) o.user = pub(u); return o; };
  const k = (m, a) => m + ':' + a;
  const F = {
    status, logout() { D[SK] = { uid: null, stage: 'ute' }; save(); return { csrf: 'forh', stage: 'ute' }; },
    login(a) { const u = D.users.find(x => x.epost === String(a.email || '').trim().toLowerCase() && !x.disabled);
      if (!u) err('login', 'Feil e-post eller passord. I forhåndsvisningen bruker du en av de oppdiktede e-postadressene, med hvilket som helst passord.');
      D[SK] = { uid: u.id, stage: 'totp' }; save(); return status(); },
    totp(a) { if (!/^\d{6}$/.test(String(a.code || '').replace(/\s/g, ''))) err('totp', 'Feil kode. I forhåndsvisningen godtas alle seks sifre.');
      D[SK].stage = 'ok'; save(); logg(me(), 'login', null, null, { method: 'passord+totp' }); save(); return status(); },
    changePassword() { D[SK].stage = 'ok'; save(); return status(); },
    klient() { me(); return KLIENT; },
    veiledning() { const r = veilRoller(me());
      return { guider: r.guider.filter(k => VEIL[k]).map(k => ({ id: k, tittel: VEIL_TITLER[k], intro: VEIL[k].intro, kapitler: VEIL[k].kapitler.map(c => ({ id: c.id, tittel: c.tittel, profil: c.profil || [], html: c.deler.map(d => d.html).join(''), video: false })) })),
        standard: r.standard, profiler: ['mil', 'easa', 'bsl'] }; },
    start() { const u = me(); return Object.assign({ user: pub(u), airports: synlige(u), meta: D.meta }, stab(u)); },
    airportsPut(a) { const u = me(); if (u.rolle !== 'admin') err('forbidden', 'Bare Driftsadministrator.');
      const out = (a.items || []).map(o => { const x = Object.assign({}, D.airports[o.id] || {}, o, { updatedAt: now() }); if (!x.createdAt) x.createdAt = now(); D.airports[x.id] = x; return x; });
      logg(u, 'put', 'airports', out[0] && out[0].id); save(); return out; },
    airportsDel(a) { const u = me(); (a.ids || []).forEach(id => delete D.airports[id]); logg(u, 'delete', 'airports'); save(); return { ok: true }; },
    airportMods(a) { const u = me(); const x = D.airports[a.aid]; x.mods = Object.assign({}, x.mods || {}, a.mods || {}); logg(u, 'airport.mods', 'airports', a.aid, a.mods); save(); return x; },
    airportNames() { me(); return Object.values(D.airports).filter(x => !x.archived).map(x => ({ id: x.id, name: x.name })); },
    metaPut(a) { const u = me(); (a.items || []).forEach(o => { D.meta[o.id] = o; }); logg(u, 'put', 'meta'); save(); return { ok: true }; },
    modGet(a) { me(); return { data: D.mods[k(a.mod, a.aid)] || null, versjon: D.ver[k(a.mod, a.aid)] || 0 }; },
    modVersion(a) { me(); return { versjon: D.ver[k(a.mod, a.aid)] || 0 }; },
    modPatch(a) { const u = me(); const key = k(a.mod, a.aid); const cur = D.mods[key] || {};
      if (u.rolle === 'reader') err('forbidden', 'Du har bare lesetilgang.');
      const T = JSON.parse(JSON.stringify(cur)); const ny = (typeof LppSync !== "undefined" ? LppSync : DELT.sync()).apply(T, a.patch) || T; D.mods[key] = ny; D.ver[key] = (D.ver[key] || 0) + 1;
      logg(u, 'patch', a.mod, a.aid, { keys: Object.keys((a.patch && a.patch.keys) || {}) }); save(); return { data: ny, versjon: D.ver[key] }; },
    smsInbox() { me(); return { ok: true }; },
    clearUserData() { err('forbidden', 'Tømming er sperret.'); },
    mlfmList() { me(); return D.mlfm; }, mlfmHtml() { return { html: '' }; }, mlfmAdd(a) { const u = me(); const x = Object.assign({ id: 'mlfm-' + (++D.seq), at: now() }, a.x || {}); D.mlfm.unshift(x); save(); return x; },
    mlfmSet() { me(); return { ok: true }; }, logo() { return { lys: null, mork: null }; }, logoPut() { me(); return { lys: null, mork: null }; }, logoReset() { me(); return { lys: null, mork: null }; },
    weather(a) { me(); const ap = D.airports[a.aid] || {}; const z = new Date().toISOString().slice(8, 10) + '0950Z'; return { icao: ap.icao || null, metar: [`METAR ${ap.icao} ${z} 24008KT 9999 FEW030 04/M01 Q1012 (oppdiktet)`], taf: [`TAF ${ap.icao} ${z} 1012/1112 24010KT 9999 SCT035 (oppdiktet)`], hentet: new Date().toISOString(), feil: null, kilde: 'Oppdiktet i forhåndsvisningen' }; },
    myData() { const u = me(); return { bruker: { navn: u.navn, epost: u.epost }, oppdiktet: true }; },
    testdataStatus() { me(); return { open: false, airports: Object.keys(D.airports).length, sms: Object.keys(D.mods).length }; }, testdataKeep() { me(); return { ok: true }; }, testdataDelete() { me(); return { ok: true }; },
    userOpenWork() { me(); return { antall: {} }; }, userMoveWork() { me(); return { ok: true }; }, postsRebuild() { me(); return { ok: true }; }, ltList(a) { me(); return D.mlfm.filter(x => !a.aid || x.airportId === a.aid); }, ltAdd(a) { me(); const x = Object.assign({ id: 'lt-' + (++D.seq), at: now(), status: 'åpen' }, a.x || {}); D.mlfm.unshift(x); save(); return x; },
    ltSet(a) { me(); const x = D.mlfm.find(y => y.id === a.id); if (x) Object.assign(x, a.patch || {}); save(); return { ok: true }; }, mlfmOverview() { me(); return []; }, compare() { me(); const t = day(0), f30 = day(-30); return Object.keys(D.airports).map(aid => { const s = D.mods[k('sms', aid)] || {}; const reps = s.reports || [];
      const capa = []; reps.forEach(r => (r.capa || []).forEach(c => { if (!['Fullført', 'Verifisert'].includes(c.status)) capa.push(c); }));
      return { aid, inUse: Object.keys(s).length > 0, reports30: reps.filter(r => r.type !== 'Forbedringsforslag' && String(r.date || '') >= f30).length,
        open: reps.filter(r => r.status !== 'Lukket').length, overdue: capa.filter(c => c.due && c.due < t).length,
        orm: (s.risks || []).filter(x => x.status === 'Til akseptanse').length, meetings: (s.meetings || []).filter(m => m.status === 'Planlagt' && String(m.date || '') < t).length, ind: null, indAt: null }; }); }, mlfmReports() { me(); return []; },
    fbList() { me(); return D.fb; }, fbAdd(a) { const u = me(); const x = Object.assign({ id: 'fb-' + (++D.seq), at: now(), byId: u.id, byName: u.navn }, a.x || {}); D.fb.unshift(x); save(); return x; },
    fbSet(a) { me(); const x = D.fb.find(f => f.id === a.id); if (x) Object.assign(x, a.patch || {}); save(); return { ok: true }; },
    usersList() { const u = me(); return { users: D.users.filter(x => u.rolle === 'admin' || x.id === u.id || (x.rolle !== 'admin' && x.airportIds.some(i => u.airportIds.includes(i)))).map(pub), authMode: 'local', minLength: 12, audit: D.log.slice(0, 100) }; },
    userCreate(a) { const u = me(); const b = a.b || {}; const x = U('u-' + (++D.seq), String(b.email || b.username || '').toLowerCase(), b.name || b.email, b.role || 'user', b.funcs || [], b.airportIds || [], { must_change: true, totp: false, last_login: null, prev_login: null, created_at: now() });
      if (b.funcsAt) { x.funcsAt = b.funcsAt; x.funcs = [...new Set(Object.values(b.funcsAt).flat())]; } D.users.push(x); logg(u, 'user.create', 'users', x.id); save(); return { user: pub(x), tempPassword: 'Forhåndsvisning-ingen-passord' }; },
    userUpdate(a) { const u = me(); const x = D.users.find(y => y.id === a.id); const b = a.b || {};
      if (b.name != null) x.navn = b.name; if (b.role) x.rolle = b.role; if (b.funcs) x.funcs = b.funcs; if (b.airportIds) x.airportIds = b.airportIds; if (b.disabled != null) x.disabled = !!b.disabled; if (b.funcsAt) { x.funcsAt = b.funcsAt; x.funcs = [...new Set(Object.values(b.funcsAt).flat())]; }
      logg(u, 'user.update', 'users', x.id); save(); return { user: pub(x) }; },
    userResetPw() { return { tempPassword: 'Forhåndsvisning-ingen-passord' }; }, userResetTotp() { return { ok: true }; },
    userDelete(a) { const u = me(); D.users = D.users.filter(y => y.id !== a.id); logg(u, 'user.delete', 'users', a.id); save(); return { ok: true }; },
    staff() { return stab(me()); }, logList(a) { me(); return D.log.slice(0, a.limit || 100); },
    comboStatus() { me(); return { rules: REGLER, breaches: [] }; },
    kunder() { me(); D.kunder = D.kunder || []; return D.kunder; },
    kundePut(a) { const u = me(); const k = a.k || {}; D.kunder = D.kunder || [];
      if (k.militaer && !String(k.skjerming || '').trim()) err('invalid', 'En militær kunde må ha skriftlig bekreftelse på at den selv vurderer skjerming. Skriv dato og henvisning til bekreftelsen.');
      let x = k.id && D.kunder.find(y => y.id === k.id); if (!x) { x = { id: 'k' + (++D.seq) }; D.kunder.push(x); } Object.assign(x, k, { id: x.id }); logg(u, 'kunde.update', 'kunder', x.id); save(); return x; },
    airportExport(a) { me(); return { landingsplass: D.airports[a.aid] || null, sms: D.mods[k('sms', a.aid)] || null, oppdiktet: true }; },
    bslSet(a) { me(); D.meta.bsl = { id: 'bsl', paa: !!a.on }; save(); return D.meta.bsl; },
    myCalendar() { me(); return []; },
    mailNotifySet(a) { const u = me(); u.varsel = !!a.on; save(); return { mailNotify: u.varsel }; },
    startSet(a) { const u = me(), ok = ['vaer', 'kalender', 'meldinger', 'inspeksjon', 'ledelse'], l = Array.isArray(a.start) ? a.start : [];
      if (l.some(x => !x || !ok.includes(x.id))) err('invalid', 'Ukjent felt på startsiden.'); u.start = l.map(x => ({ id: x.id, on: !!x.on })); save(); return { start: u.start }; },
    inviteCheck() { err('invalid', 'Invitasjoner virker ikke i forhåndsvisningen.'); }, inviteAccept() { err('invalid', 'Invitasjoner virker ikke i forhåndsvisningen.'); },
    mailTest() { me(); err('unavailable', 'E-post sendes ikke fra forhåndsvisningen.'); },
    logVerify() { me(); return { ok: true, linjer: D.log.length, fra: (D.log[D.log.length - 1] || {}).at || null, brudd: null }; },
    kulturList() { const u = me(); return Object.assign({ items: [], min: 5, canManage: u.rolle === 'mgmt' || u.rolle === 'admin' }, KULTUR); },
    kulturNew() { me(); err('invalid', 'Måling av sikkerhetskultur virker ikke i forhåndsvisningen.'); },
    profileSet(a) { const u = me(); if (a.name) u.navn = String(a.name).slice(0, 120); if (a.phone !== undefined) u.telefon = String(a.phone).slice(0, 40); save(); return { user: pub(u) }; },
    mailPrefsSet(a) { const u = me(); u.varselValg = a.prefs || {}; save(); return { ok: true }; },
    copyStatus() { me(); return { paa: false, iConfig: false, nokkelLaget: null }; },
    personData() { me(); err('invalid', 'Innsyn virker ikke i forhåndsvisningen.'); },
    emailStart() { me(); err('unavailable', 'E-post sendes ikke fra forhåndsvisningen.'); },
    backupNow() { me(); return { name: 'LPP-forhandsvisning-' + day(0) + '.json' }; }, backupList() { me(); return []; }
  };
  const KULTUR = {"questions":[{"id":"rap1","area":"rap","text":"Jeg melder fra om farlige forhold og hendelser, også når ingen andre ville merket det."},{"id":"rap2","area":"rap","text":"Det er enkelt å melde fra."},{"id":"rk1","area":"rk","text":"Jeg blir ikke straffet for ærlige feil som jeg melder fra om."},{"id":"rk2","area":"rk","text":"Det er tydelig hva som er uakseptabel atferd."},{"id":"lae1","area":"lae","text":"Vi lærer av hendelser, og jeg ser at tiltakene blir gjennomført."},{"id":"lae2","area":"lae","text":"Jeg får tilbakemelding når jeg har meldt fra."},{"id":"inf1","area":"inf","text":"Jeg får informasjonen jeg trenger om farer og endringer i arbeidet mitt."},{"id":"inf2","area":"inf","text":"Sikkerhetsmeldingene er nyttige for meg."},{"id":"led1","area":"led","text":"Ledelsen prioriterer sikkerhet foran tidspress og kostnader."},{"id":"led2","area":"led","text":"Ledelsen er synlig og følger opp sikkerhetsarbeidet."},{"id":"prak1","area":"prak","text":"Jeg stopper arbeidet når jeg mener det ikke er trygt."},{"id":"prak2","area":"prak","text":"Kollegene mine følger prosedyrene, også når det tar tid."}],"areas":{"rap":"Rapportering","rk":"Rettferdig kultur","lae":"Læring","inf":"Informasjon","led":"Ledelsens engasjement","prak":"Egen praksis"}};
  const realFetch = window.fetch;
  window.fetch = async function (url, opt) {
    if (!/api\.php/.test(String(url))) return realFetch ? realFetch.apply(this, arguments) : Promise.reject(new Error('blokkert'));
    let f = (String(url).match(/[?&]f=(\w+)/) || [])[1], a = {};
    if (opt && typeof opt.body === 'string') { try { const j = JSON.parse(opt.body); f = j.f || f; a = j.a || {}; } catch { /* tom */ } }
    const json = (s, o) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
    if (f === 'filePut') return json(200, { ok: false, code: 'unsupported', message: 'Opplasting av filer virker ikke i forhåndsvisningen.' });
    if (f === 'fileGet') return json(404, { ok: false, code: 'not_found', message: 'Filer finnes ikke i forhåndsvisningen.' });
    try { if (!F[f]) err('invalid', 'Ukjent funksjon i forhåndsvisningen: ' + f); return json(200, { ok: true, r: F[f](a) }); }
    catch (e) { if (e && e.code) return json(e.code === 'auth' ? 401 : 400, { ok: false, code: e.code, message: e.message }); console.error(e); return json(500, { ok: false, code: 'unavailable', message: 'Feil i forhåndsvisningen.' }); }
  };
})();

