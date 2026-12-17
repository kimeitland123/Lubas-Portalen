/* ---------- Nettversjonen ----------
   Kobler portalen til serveren (api.php). Lastes etter portal.js og bytter ut lagring, innlogging
   og brukeradministrasjon.
   Nettversjonen har ingen demo. Siden inneholder bare innloggingen; SMS, innhold og veiledninger hentes fra serveren etter innlogging.
   Tilgangen avgjøres på serveren. Det som står her, er bare visning: nettleseren får aldri data fra andre landingsplasser enn brukerens egne. */

/* ---- API ---- */
const Api = {
  csrf: '',
  url: () => location.pathname.replace(/[^/]*$/, '') + 'api.php',
  onAuthLost: null,
  async raw(f, a, query) {
    let res;
    try {
      res = await fetch(this.url() + (query || ''), { method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-LPP-CSRF': this.csrf }, body: JSON.stringify({ f, a: a || {} }) });
    } catch { throw { code: 'unavailable', message: 'Får ikke kontakt med serveren. Sjekk nettforbindelsen og prøv igjen.' }; }
    return res;
  },
  /* Mens serveren oppdaterer databasen (svar 503 «maintenance»), venter kallet og sender det samme på nytt. Ingenting som er under arbeid, går tapt. */
  vent(on) {
    let el = document.getElementById('lpp-oppdateres');
    if (on && !el) { el = document.createElement('div'); el.id = 'lpp-oppdateres'; el.setAttribute('role', 'status'); el.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:9999;background:#1F2328;color:#fff;padding:10px 16px;border-radius:8px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)'; el.textContent = 'Portalen oppdateres. Det du holder på med, sendes straks den er tilbake.'; document.body.appendChild(el); }
    if (!on && el) el.remove();
  },
  async call(f, a) {
    let res, j = null;
    for (let forsok = 0; ; forsok++) {
      res = await this.raw(f, a);
      j = null; try { j = await res.json(); } catch { throw { code: 'unavailable', message: 'Serveren svarte ikke som ventet. Prøv igjen.' }; }
      if (j.ok || j.code !== 'maintenance' || forsok >= 60) break;
      this.vent(true); await new Promise(r => setTimeout(r, Math.min(10, Number(res.headers.get('Retry-After')) || 5) * 1000));
    }
    this.vent(false);
    if (!j.ok) {
      if (j.code === 'auth' && this.onAuthLost && !['login', 'totp', 'changePassword', 'status'].includes(f)) this.onAuthLost();
      throw { code: j.code || 'error', message: j.message || 'Noe gikk galt.' };
    }
    if (['login', 'totp', 'changePassword', 'logout', 'inviteAccept'].includes(f) && j.r && j.r.csrf) this.csrf = j.r.csrf; /* ny nøkkel etter innlogging */
    return j.r;
  },
  async status() { const r = await this.call('status'); this.csrf = r.csrf || this.csrf; return r; },
  async upload(aid, file) {
    const fd = new FormData(); fd.append('aid', aid); fd.append('fil', file, file.name);
    let res; try { res = await fetch(this.url() + '?f=filePut', { method: 'POST', credentials: 'same-origin', headers: { 'X-LPP-CSRF': this.csrf }, body: fd }); }
    catch { throw { code: 'unavailable', message: 'Får ikke kontakt med serveren.' }; }
    const j = await res.json().catch(() => ({ ok: false, message: 'Opplastingen feilet.' }));
    if (!j.ok) throw { code: j.code || 'error', message: j.message || 'Opplastingen feilet.' };
    return j.r;
  },
  async download(aid, ref) {
    const res = await this.raw('fileGet', { aid, ref });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw { code: j.code || 'error', message: j.message || 'Filen kunne ikke hentes.' }; }
    const name = decodeURIComponent(res.headers.get('X-LPP-Name') || 'fil'), type = decodeURIComponent(res.headers.get('X-LPP-Type') || 'application/octet-stream');
    return new File([await res.blob()], name, { type });
  }
};

/* ---- Lagring mot serveren, samme grensesnitt som FolderBackend ---- */
function ServerBackend() {
  let onDataCb = null, timer = null, sig = '';
  const ver = {}; /* siste kjente versjon per modul og landingsplass */
  const key = (m, a) => m + ':' + a;
  function take(r) {
    const before = AUTHUSER ? JSON.stringify([AUTHUSER.role, AUTHUSER.airportIds, AUTHUSER.funcs, AUTHUSER.funcsAt]) : '';
    AUTHUSER = { ...(AUTHUSER || {}), ...r.user, local: true };
    if (r.admins != null) ADMIN_N = r.admins;
    if (before && before !== JSON.stringify([AUTHUSER.role, AUTHUSER.airportIds, AUTHUSER.funcs, AUTHUSER.funcsAt])) { S.role.canAdmin = AUTHUSER.role === 'admin'; S.role.readOnly = AUTHUSER.role === 'reader'; }
    const s = JSON.stringify([r.airports, r.meta, r.staff, r.contacts, AUTHUSER]);
    if (s === sig) return; sig = s;
    onDataCb && onDataCb({ airports: r.airports || {}, meta: r.meta || {}, contacts: r.contacts || {}, staff: r.staff || {} }, true);
  }
  async function refresh(force) { if (force) sig = ''; take(await Api.call('start')); }
  const put = async (c, arr) => {
    if (c === 'airports') await Api.call('airportsPut', { items: arr });
    else if (c === 'meta') await Api.call('metaPut', { items: arr });
    else throw { code: 'invalid', message: 'Ukjent samling.' };
    await refresh(true);
  };
  const del = async (c, ids) => { if (c !== 'airports') throw { code: 'invalid', message: 'Kan ikke slettes her.' }; await Api.call('airportsDel', { ids }); await refresh(true); };
  return {
    kind: 'server', refresh: () => refresh(true),
    start(onData) {
      onDataCb = onData; refresh(true).catch(e => Toast.err(dbMsg(e)));
      timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(false).catch(() => {}); }, 15000);
      return () => clearInterval(timer);
    },
    put: (c, o) => put(c, [o]), del: (c, id) => del(c, [id]),
    async putMany(c, arr, onProg) { await put(c, arr); onProg && onProg(arr.length, arr.length); },
    async delMany(c, ids, onProg) { await del(c, ids); onProg && onProg(ids.length, ids.length); },
    async airportMods(aid, mods) { const a = await Api.call('airportMods', { aid, mods }); await refresh(true); return a; },
    airportNames: () => Api.call('airportNames'),
    filePut: (aid, file) => Api.upload(aid, file),
    fileGet: (aid, ref) => Api.download(aid, ref),
    /* 1.100.0: veiledningene for rollene og plassprofilene, og opplæringsvideo til et kapittel. */
    veiledning: () => Api.call('veiledning'),
    async veiledningVideo(id) {
      const res = await Api.raw('veiledningVideo', { id });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw { code: j.code || 'error', message: j.message || 'Videoen kunne ikke hentes.' }; }
      return res.blob();
    },
    async modGet(mod, aid) { const r = await Api.call('modGet', { mod, aid }); ver[key(mod, aid)] = r.versjon; const d = r.data; return d && typeof d === 'object' && Object.keys(d).length ? d : null; },
    async modPatch(mod, aid, p, opts) { const r = await Api.call('modPatch', { mod, aid, patch: p, adminOp: !!(opts && opts.adminOp) }); ver[key(mod, aid)] = r.versjon; return r.data; },
    modWatch(mod, aid, cb) {
      const k = key(mod, aid);
      /* 1.116.0 (gjennomgang 14.12.2026): hvert 20. sekund i stedet for hvert 6., og med en gang fanen vises igjen. Færre kall mot serveren. */
      const sjekk = async () => {
        if (document.visibilityState !== 'visible') return;
        try { const r = await Api.call('modVersion', { mod, aid }); if (ver[k] === undefined) { ver[k] = r.versjon; return; }
          if (r.versjon !== ver[k]) { const g = await Api.call('modGet', { mod, aid }); ver[k] = g.versjon; cb(g.data || {}); } } catch { /* prøver igjen */ }
      };
      const t = setInterval(sjekk, 20000);
      document.addEventListener('visibilitychange', sjekk);
      return () => { clearInterval(t); document.removeEventListener('visibilitychange', sjekk); };
    },
    smsInbox: (aid, msg) => Api.call('smsInbox', { from: msg.fromAid || '', to: aid, msg }),
    clearUserData: () => Api.call('clearUserData'),
    feedbackList: () => Api.call('fbList'), feedbackAdd: x => Api.call('fbAdd', { x }), feedbackSet: (id, patch) => Api.call('fbSet', { id, patch }),
    ltList: aid => Api.call('ltList', { aid: aid || '' }), ltAdd: x => Api.call('ltAdd', { x }), ltSet: (id, patch, entry) => Api.call('ltSet', { id, patch, entry: entry || null }),
    backupList: () => Api.call('backupList'),
    async backupRead() { throw { code: 'unsupported', message: 'Gjenoppretting fra sikkerhetskopi gjøres på serveren. Se DRIFT.md.' }; }
  };
}

/* ---- Brukeradministrasjon mot serveren ---- */
const ServerUsers = {
  async list() { const r = await Api.call('usersList'); r.users = r.users.map(u => ({ ...u, local: true })); return r; },
  create: b => Api.call('userCreate', { b: { ...b, email: String(b.username || b.email || '').trim().toLowerCase() } }).then(r => ({ ...r, user: { ...r.user, local: true } })),
  update: (id, b) => Api.call('userUpdate', { id, b }).then(r => ({ ...r, user: { ...r.user, local: true } })),
  resetPw: id => Api.call('userResetPw', { id }),
  resetTotp: id => Api.call('userResetTotp', { id }),
  remove: id => Api.call('userDelete', { id })
};
UserSvc = ServerUsers;
refreshStaff = async function () { if (Store.b && Store.b.refresh) return Store.b.refresh(); };

/* ---- Innlogging: e-post og passord, så tofaktor (TOTP). Første gang settes tofaktor opp med QR-kode. ---- */
const WebGate = {
  inside: false,
  note: () => `<div class="card p-3 text-xs text-muted" style="line-height:1.5">${esc(VER)}</div>`,
  /* epost: det brukeren skrev sist. Det står igjen i feltet etter en feil, så bare passordet må skrives på nytt. */
  login(msg, epost = '') {
    Gate.shell(`${BRAND(true)}<div><h1 class="h-display text-[30px] mt-1">Logg inn</h1></div>${Gate.err(msg)}
      <form data-submit="webLogin" class="flex flex-col gap-3">
        <div><label class="label" for="gUser">E-post</label><input id="gUser" class="input" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(epost)}" required></div>
        ${Gate.pw('gPw', 'Passord', 'current-password')}
        <div><button class="btn btn-primary" type="submit">Logg inn</button></div>
      </form>
      <p class="text-xs text-muted">Glemt passordet eller mistet telefonen med autentiseringsappen? Kontakt Safety Manager eller Driftsadministrator. De kan gi deg et nytt midlertidig passord eller nullstille tofaktor.</p>
      ${this.demoCard()}${this.note()}`);
  },
  demoCard: () => '', /* Nettversjonen har ingen demo. */
  qr(uri) {
    try { const q = qrcode(0, 'M'); q.addData(uri); q.make(); return `<img src="${q.createDataURL(5, 8)}" alt="QR-kode for autentiseringsappen" width="${(q.getModuleCount() + 16) * 5}" style="image-rendering:pixelated;background:#fff;border-radius:6px">`; }
    catch { return ''; }
  },
  setup(setup, msg) {
    Gate.shell(`${BRAND(true)}<div><div class="eyebrow">Første innlogging</div><h1 class="h-display text-[30px] mt-1">Sett opp tofaktor</h1></div>
      <p>Portalen krever en kode fra en autentiseringsapp på telefonen i tillegg til passordet. Bruk for eksempel Microsoft Authenticator eller Google Authenticator.</p>
      <ol class="text-sm" style="list-style:decimal;padding-left:20px;line-height:1.6"><li>Åpne appen og velg å legge til en konto.</li><li>Skann QR-koden, eller skriv inn nøkkelen under.</li><li>Skriv inn den sekssifrede koden appen viser.</li></ol>
      <div class="flex flex-wrap items-center gap-4">${setup ? this.qr(setup.uri) : ''}<div class="text-sm">Nøkkel:<br><b class="font-mono select-all" style="letter-spacing:.06em">${esc(setup ? setup.secret : '')}</b></div></div>
      ${Gate.err(msg)}
      <form data-submit="webTotp" class="flex flex-col gap-3">
        <div><label class="label" for="gCode">Kode fra appen</label><input id="gCode" class="input font-mono" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,8}" maxlength="8" required></div>
        <div class="flex flex-wrap gap-2"><button class="btn btn-primary" type="submit">Bekreft kode</button><button type="button" class="btn btn-ghost" data-act="webCancel">Avbryt</button></div>
      </form>
      <p class="text-xs text-muted">Nøkkelen vises bare nå. Den lagres kryptert på serveren og kan ikke hentes ut igjen.</p>`);
  },
  totp(msg) {
    Gate.shell(`${BRAND(true)}<div><h1 class="h-display text-[30px] mt-1">Tofaktor</h1></div>
      <p>Skriv inn den sekssifrede koden fra autentiseringsappen.</p>${Gate.err(msg)}
      <form data-submit="webTotp" class="flex flex-col gap-3">
        <div><label class="label" for="gCode">Kode fra appen</label><input id="gCode" class="input font-mono" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,8}" maxlength="8" required></div>
        <div class="flex flex-wrap gap-2"><button class="btn btn-primary" type="submit">Logg inn</button><button type="button" class="btn btn-ghost" data-act="webCancel">Avbryt</button></div>
      </form>`);
  },
  route(st, msg) {
    if (st.user) AUTHUSER = { ...st.user, local: true };
    if (st.stage === 'totp_oppsett') return this.setup(st.setup, msg);
    if (st.stage === 'totp') return this.totp(msg);
    if (st.stage === 'bytt') return Gate.change(msg || '', true);
    if (st.stage === 'ok') return this.enter();
    AUTHUSER = null; return this.login(msg);
  },
  enter() { this.inside = true; Gate.enter(true); },
  lost() { if (!WebGate.inside) return; WebGate.inside = false; Store.unsub && Store.unsub(); Store.unsub = null; SmsHost.unmount(); AUTHUSER = null; S.ui.modal = null; renderModal(); Api.status().then(st => WebGate.route(st, 'Økten er avsluttet. Logg inn på nytt.')).catch(() => WebGate.login('Økten er avsluttet. Logg inn på nytt.')); },
  async start() {
    S.loading = false; Api.onAuthLost = () => this.lost();
    try { applyLogo(await Api.call('logo')); } catch { /* LuBaS-logoen */ }
    const tok = new URLSearchParams(location.search).get('invitasjon');
    if (tok) { history.replaceState(null, '', location.pathname + location.hash); return this.invite(tok); }
    try { this.route(await Api.status()); } catch (e) { this.login(dbMsg(e)); }
  },
  /* Invitasjon på e-post: brukeren lager sitt eget passord og setter så opp tofaktor. */
  async invite(tok, msg) {
    this.tok = tok;
    let inv;
    try { inv = await Api.call('inviteCheck', { token: tok }); }
    catch (e) { return this.login('Lenken virker ikke lenger. Den gjelder i 48 timer og kan bare brukes én gang. Be administratoren sende en ny invitasjon.'); }
    Gate.shell(`${BRAND(true)}<div><div class="eyebrow">${esc(inv.email || '')}</div><h1 class="h-display text-[30px] mt-1">Lag passord</h1></div>
      <p>Velkommen${inv.name ? ', ' + esc(inv.name) : ''}. Velg passordet ditt. Etterpå setter du opp tofaktor med en app på telefonen.</p>${Gate.err(msg)}
      <form data-submit="webInvite" class="flex flex-col gap-3">
        ${Gate.pw('gPw1', 'Nytt passord (minst ' + PW_MIN + ' tegn)', 'new-password')}
        ${Gate.pw('gPw2', 'Gjenta passordet', 'new-password')}
        <div class="flex gap-2"><button class="btn btn-primary" type="submit">Lagre passord</button></div>
      </form>`);
  }
};
GateForms.webInvite = f => webForm(f, async () => {
  try { WebGate.route(await Api.call('inviteAccept', { token: WebGate.tok, pw1: $('#gPw1').value, pw2: $('#gPw2').value })); }
  catch (e) { WebGate.invite(WebGate.tok, dbMsg(e)); }
});

/* Skjermene for oppstart i nettversjonen. Første Driftsadministrator lages på serveren. */
Gate.enter = function (fresh = true) {
  if (!Klient.ok) { Gate.shell('<p class="text-sm">Henter portalen …</p>'); Klient.hent().then(() => Gate.enter(fresh), e => WebGate.login(dbMsg(e))); return; }
  S.role.canAdmin = AUTHUSER.role === 'admin'; S.role.readOnly = AUTHUSER.role === 'reader';
  if (!routeOk(S.view)) { S.view = homeView(); history.replaceState(null, '', '#' + S.view); }
  S.loading = true; S.landPending = fresh; Store.use(ServerBackend()); renderAll();
};

const webForm = (form, fn) => GateForms.run(form, async () => { try { await fn(); } catch (e) { throw e; } });
GateForms.webLogin = f => webForm(f, async () => {
  const epost = $('#gUser').value.trim();
  try { WebGate.route(await Api.call('login', { email: epost, password: $('#gPw').value })); }
  catch (e) { WebGate.login(loginFeil(e, epost), epost); if (epost && e && e.code === 'login') { const p = $('#gPw'); p && p.focus(); } }
});
/* Feil e-post eller passord: serveren sier ikke hvilken av dem som er feil, så ingen kan finne ut hvem som har konto.
   Siden viser derfor e-posten som ble skrevet, så brukeren lett ser en skrivefeil der. */
function loginFeil(e, epost) {
  if (!e || e.code !== 'login') return dbMsg(e);
  return { html: `<b>Feil e-post eller passord.</b><br>Du skrev e-posten <b>${esc(epost)}</b>. Sjekk at den er stavet riktig.<br>Passordet skiller mellom store og små bokstaver. Trykk «Vis passord» for å se hva du skriver.<br>Etter fem feil må du vente litt før du kan prøve igjen.` };
}
/* «Vis passord» og varsel om Caps Lock på alle passordfelt (Gate.pw). */
Actions.pwToggle = el => {
  const i = document.getElementById(el.dataset.for); if (!i) return;
  const vis = i.type === 'password'; i.type = vis ? 'text' : 'password';
  el.textContent = vis ? 'Skjul passord' : 'Vis passord'; el.setAttribute('aria-pressed', vis ? 'true' : 'false'); i.focus();
};
function capsSjekk(e) {
  const i = e.target; if (!i || !i.dataset || !i.dataset.pw || typeof e.getModifierState !== 'function') return;
  const p = document.getElementById(i.id + '-caps'); if (p) p.hidden = !e.getModifierState('CapsLock');
}
document.addEventListener('keydown', capsSjekk); document.addEventListener('keyup', capsSjekk);
GateForms.webTotp = f => webForm(f, async () => {
  const code = $('#gCode').value.replace(/\s+/g, '');
  try { WebGate.route(await Api.call('totp', { code })); }
  catch (e) { let st = null; try { st = await Api.status(); } catch { /* vis innlogging */ } if (st && ['totp', 'totp_oppsett'].includes(st.stage)) WebGate.route(st, dbMsg(e)); else WebGate.login(dbMsg(e)); }
});
GateForms.gateChange = function (f) {
  return this.run(f, async () => {
    const forced = !WebGate.inside;
    try { const st = await Api.call('changePassword', { current: $('#gCur').value, pw1: $('#gPw1').value, pw2: $('#gPw2').value }); Toast.ok('Passordet er byttet.');
      if (st.user) AUTHUSER = { ...st.user, local: true }; WebGate.inside = true; Gate.enter(forced); }
    catch (e) { Gate.change(dbMsg(e), forced); }
  });
};
Actions.logout = async function () { WebGate.inside = false; try { await Api.call('logout'); } catch { /* lastes på nytt uansett */ } location.hash = ''; location.reload(); };
Actions.webCancel = async () => { try { await Api.call('logout'); } catch { /* ok */ } WebGate.start(); };
Actions.gateCancel = function () { Gate.enter(false); };
/* Min profil (1.15.0) */
Actions.profileOpen = (el, e) => { if (e && e.preventDefault) e.preventDefault(); S.ui.modal = { kind: 'profile', ...(AUTHUSER && AUTHUSER.emailPending ? { sent: AUTHUSER.emailPending, avAdmin: true } : {}) }; renderModal(); setTimeout(() => { const i = $('#pfName'); i && i.focus(); }, 0); };
Actions.profileSave = async () => {
  try { const r = await Api.call('profileSet', { name: $('#pfName').value, phone: $('#pfPhone').value }); AUTHUSER = { ...AUTHUSER, ...r.user, local: true }; Toast.ok('Profilen er lagret.'); renderRail(); renderModal(); }
  catch (e) { Toast.err(dbMsg(e)); }
};
Actions.emailStart = async () => {
  const m = S.ui.modal; try { const r = await Api.call('emailStart', { email: $('#pfEmail').value, password: $('#pfPw').value }); Object.assign(m, { sent: r.sent, minutes: r.minutes, err: '' }); renderModal(); setTimeout(() => { const i = $('#pfCode'); i && i.focus(); }, 0); }
  catch (e) { m.err = dbMsg(e); renderModal(); }
};
Actions.emailRestart = () => { const m = S.ui.modal; delete m.sent; delete m.avAdmin; m.err = ''; renderModal(); };
Actions.emailConfirm = async () => {
  const m = S.ui.modal; try { const r = await Api.call('emailConfirm', { code: $('#pfCode').value }); AUTHUSER = { ...AUTHUSER, ...r.user, emailPending: null, local: true }; delete m.sent; delete m.avAdmin; m.err = ''; Toast.ok('E-postadressen er endret. Bruk den neste gang du logger inn.'); renderRail(); renderModal(); }
  catch (e) { m.err = dbMsg(e); renderModal(); }
};
/* Varsler på e-post (1.28.0): én type om gangen. */
Actions.mailPref = async el => {
  const t = el.dataset.t, p = (AUTHUSER && AUTHUSER.mailPrefs) || {}, on = p[t] === false;
  try { const r = await Api.call('mailPrefsSet', { prefs: { [t]: on } }); AUTHUSER = { ...AUTHUSER, mailPrefs: r.mailPrefs, mailNotify: r.mailNotify, local: true }; Toast.ok(on ? 'Varselet er slått på.' : 'Varselet er slått av.'); renderModal(); }
  catch (e) { Toast.err(dbMsg(e)); }
};
Actions.identityOpen = el => { S.ui.modal = { kind: 'identity', userId: el.dataset.id }; renderModal(); setTimeout(() => { const i = $('#idName'); i && i.focus(); }, 0); };
Actions.identitySave = async el => {
  const u = S.ui.users;
  try { const r = await Api.call('userIdentity', { id: el.dataset.id, name: $('#idName').value, email: $('#idEmail').value }); u.list = (u.list || []).map(y => y.id === r.user.id ? { ...y, ...r.user } : y);
    if (AUTHUSER && r.user.id === AUTHUSER.id) { AUTHUSER = { ...AUTHUSER, ...r.user, local: true }; renderRail(); }
    S.ui.modal = null; renderModal(); await refreshStaff(); Toast.ok(r.pendingEmail ? `Koden er sendt til ${r.pendingEmail}. Adressen endres når ${r.user.name} har skrevet inn koden under Min profil.` : `${r.user.name} er oppdatert.`); renderMain(); }
  catch (e) { Toast.err(dbMsg(e)); }
};
Actions.userResetTotp = async el => {
  const u = S.ui.users, x = (u.list || []).find(y => y.id === el.dataset.id); if (!x) return;
  try { await ServerUsers.resetTotp(x.id); u.list = u.list.map(y => y.id === x.id ? { ...y, totp: false } : y); Toast.ok(`Tofaktor er nullstilt for ${x.name || x.username}. Brukeren setter den opp på nytt ved neste innlogging.`); renderMain(); }
  catch (e) { Toast.err(dbMsg(e)); }
};

/* ---- Sikkerhetskopi: tas på serveren (daglig med cron, og med knappen under) ---- */
/* ---- Driftsadministrator: oversiktene regnes ut på serveren, så nettleseren ikke henter hele registrene ---- */

/* ---- Regelverksprofil: sentralt innhold per landingsplass ----
   Innholdssettet (innhold.json) har militære punkter, EASA-punkter og felles punkter med to henvisninger.
   Landingsplassen får punktene for sin profil. På plass med begge regelverk gjelder den strengeste hyppigheten.
   Etter at Driftsadministrator har lagret sentrale SMS-innstillinger, er de lagrede listene grunnlaget. */
/* Innholdssettet og SMS-kildekoden ligger ikke i siden. De hentes fra serveren etter innlogging med tofaktor. Veiledningene hentes når de åpnes (1.100.0). */
let INNHOLD = null;
const Klient = {
  ok: false,
  async hent() {
    if (this.ok) return;
    const j = await Api.call('klient');
    INNHOLD = j.innhold || null;
    let el = document.getElementById('lpp-sms-src');
    if (!el) { el = document.createElement('script'); el.type = 'text/plain'; el.id = 'lpp-sms-src'; document.body.appendChild(el); }
    el.textContent = j.sms || ''; SmsHost._src = null;
    this.ok = true;
  }
};
/* Regelverkssettene en plass kan ha. Plassen lagrer listen i feltet regelverk, og i tillegg mil, easa og type,
   slik at eldre versjoner leser det samme som før. «Ikke militær» betyr ikke «EASA»: bruk prof.civ for sivil myndighet. */
const REGS = ['mil', 'easa', 'bsl'];
const regsOf = a => {
  a = a || {};
  if (Array.isArray(a.regelverk)) { const r = REGS.filter(x => a.regelverk.includes(x)); if (r.length) return r; }
  const t = a.type;
  if (a.mil === undefined && a.easa === undefined && t === 'Nasjonal') return ['bsl'];
  const mil = a.mil !== undefined ? !!a.mil : t ? t !== 'Sivil' : true, easa = a.easa !== undefined ? !!a.easa : t === 'Sivil' || t === 'Kombinert';
  return REGS.filter(x => (x === 'mil' && mil) || (x === 'easa' && easa));
};
const profileOf = a => {
  a = a || {}; const regs = regsOf(a), mil = regs.includes('mil'), easa = regs.includes('easa'), bsl = regs.includes('bsl');
  return { mil, easa, bsl, civ: easa || bsl, regs, codeNumber: +a.codeNumber || null, lessComplex: !!a.lessComplex, easaAuto: a.easaAuto !== false };
};
/* Nasjonal godkjenning (BSL): dimensjonering ut fra flytypene som bruker plassen. Kategorien regnes ut og kan ikke settes for hånd.
   BSL E 4-4 § 3 og § 8: stor flyplass = fly over 5700 kg eller 10 eller flere passasjerseter. Stor helikopterplass = helikopter med 10 eller flere passasjerseter.
   Tabell 1 (fly: lengde og maksimal skrogbredde) og tabell 2 (helikopter: lengde inkludert rotorer). */
const RFF_FLY = [[9, 2], [12, 2], [18, 3], [24, 4], [28, 4], [39, 5], [49, 5], [61, 7], [76, 7], [90, 8]];
const RFF_HELI = [15, 24, 35];
const rffKat = t => {
  const L = +t.lengde || 0, B = +t.skrog || 0;
  if (t.slag === 'heli') { const i = RFF_HELI.findIndex(m => L < m); return i < 0 ? { kat: null, txt: 'Over H3' } : { kat: i + 1, txt: 'H' + (i + 1) }; }
  let i = RFF_FLY.findIndex(([m]) => L < m); if (i < 0) return { kat: null, txt: 'Over 10' };
  if (B > RFF_FLY[i][1]) i += 1; /* § 8 (4) b: bredere skrog gir ett trinn opp */
  return i >= RFF_FLY.length ? { kat: null, txt: 'Over 10' } : { kat: i + 1, txt: String(i + 1) };
};
const bslInfo = a => {
  a = a || {}; const heli = a.plasstype === 'heli', typer = Array.isArray(a.flytyper) ? a.flytyper : [];
  const relevante = typer.filter(t => (t.slag === 'heli') === heli);
  const stor = heli ? relevante.some(t => +t.seter >= 10) : relevante.some(t => +t.masse > 5700 || +t.seter >= 10);
  const k = relevante.map(rffKat), over = k.some(x => x.kat == null && (+relevante[k.indexOf(x)].lengde > 0));
  const maks = k.reduce((m, x) => x.kat != null && x.kat > m ? x.kat : m, 0);
  const kat = over ? (heli ? 'Over H3' : 'Over 10') : maks ? (heli ? 'H' + maks : String(maks)) : '';
  const tog = a.godkjenning === 'tog';
  const utforming = !tog ? '' : heli ? (a.ifr === 'IFR' || a.fatoTlof === 'skilt' ? 'e35' : 'e36') : (stor ? 'e32' : 'e33');
  const tung = relevante.some(t => +t.masse > 5700);
  return { heli, stor, tung, kat, tog, lys: !!a.lysanlegg, allmenn: !!a.allmenn, ats: !!a.ats, rute: !!a.rute, bygning: heli && !!a.bygning, utforming, antall: relevante.length };
};
/* Frister fra plassprofilen (fra 1.4.0). Konsesjon: søknad om fornyelse bør være inne 6 måneder før utløp (BSL E 1-1 § 14 (3)).
   Teknisk/operativ godkjenning: 6 måneder før for IFR, luftrutetrafikk, over 5700 kg eller 10 eller flere seter, ellers 3 måneder (BSL E 1-2 pkt. 4.2).
   Stor flyplass: flyplassrapport innen 1. februar (BSL E 4-1 § 4 (4) c). */
const mndFor = (iso, n) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); const x = new Date(Date.UTC(y, m - 1 - n, 1)); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(d, last)); return x.toISOString().slice(0, 10); };
function plassFrister(a) {
  const p = profileOf(a || {}), out = [], idag = lppDay(), tone = d => d < idag ? 'crit' : d <= lppDay(90) ? 'warn' : '';
  if (p.easa && a.certStatus && a.certStatus !== 'gyldig' && !a.certReturned) out.push({ date: a.certEnd || idag, kind: 'Sertifikat', text: `Returner sertifikatet til myndigheten. Det ble ${a.certStatus === 'overgitt' ? 'overgitt' : 'tilbakekalt'}${a.certEnd ? ' ' + a.certEnd : ''}`, ref: 'ADR.OR.B.035(b)', tone: 'crit' });
  if (!p.bsl) return out;
  const b = bslInfo(a);
  if (a.konsesjonTil) { const f = mndFor(a.konsesjonTil, 6); out.push({ date: f, kind: 'Konsesjon', text: `Søk om fornyet konsesjon (utløper ${a.konsesjonTil})`, ref: 'BSL E 1-1 § 14 (3)', tone: tone(f) }); }
  if (b.tog && a.godkjenningTil) { const n = a.ifr === 'IFR' || b.rute || b.stor || b.tung ? 6 : 3, f = mndFor(a.godkjenningTil, n); out.push({ date: f, kind: 'Godkjenning', text: `Søk om fornyet teknisk/operativ godkjenning (utløper ${a.godkjenningTil})`, ref: 'BSL E 1-2 pkt. 4.2', tone: tone(f) }); }
  if (b.tog && b.stor && !b.heli) { const y = +idag.slice(0, 4), f = (idag <= y + '-02-01' ? y : y + 1) + '-02-01'; out.push({ date: f, kind: 'Flyplassrapport', text: `Send flyplassrapport for ${+f.slice(0, 4) - 1} til Luftfartstilsynet`, ref: 'BSL E 4-1 § 4 (4) c', tone: tone(f) }); }
  return out;
}
const plassMangler = a => { const p = profileOf(a || {}), b = p.bsl ? bslInfo(a) : null, m = []; if (p.easa && !a.certNo) m.push('sertifikatnummer'); if (p.easa && !a.certIssued) m.push('dato sertifikatet ble utstedt'); if (p.easa && !String(a.certTerms || '').trim()) m.push('vilkår og rettigheter i sertifikatet'); if (p.bsl && !a.konsesjonTil) m.push('utløpsdato for konsesjonen'); if (b && b.tog && !a.godkjenningTil) m.push('utløpsdato for teknisk/operativ godkjenning'); return m; };
/* Frister til kalenderen i SMS: plassprofilen og dokumenter med revisjonsdato (AIP). Bare datoer og titler fra plassen selv. */
function kalFrister(a, aid) {
  const out = plassFrister(a).map(x => ({ date: x.date, kind: x.kind, text: x.text, tone: x.tone }));
  if (typeof Ads !== 'undefined' && Ads.aid === aid) Ads.docs().filter(d => d.review && Ads.cur(d)).forEach(d => out.push({ date: d.review, kind: d.type === ADS_AIP ? 'AIP' : 'Dokument', text: `Revider ${d.title}`, tone: d.review < lppDay() ? 'crit' : '' }));
  return out;
}
/* EASA-krav som bare gjelder når plassen har det. Ikke satt (plass fra før 1.4.0) betyr at kravet vises. */
const EASA_VILKAR = { 'ADR.OPS.B.036': a => a.vinterbane, 'ADR.OPS.B.040': a => a.drift ? a.drift !== 'dag' : undefined, 'ADR.OPS.B.045': a => a.lavsikt, 'ADR.OR.B.070': a => a.ams, 'ADR.OR.F.015': a => a.ams, 'ADR.OR.F.020': a => a.ams, 'ADR.OR.F.050': a => a.ams };
const easaGjelder = (k, a) => { const f = EASA_VILKAR[k.punkt]; return !f || f(a || {}) !== false; };
const UTFORMING = { e36: 'BSL E 3-6 (små helikopterplasser)', e35: 'BSL E 3-5 (store helikopterplasser)', e33: 'BSL E 3-3 (små flyplasser)', e32: 'BSL E 3-2 (store flyplasser)' };
/* Gjelder et BSL-krav for plassen? Alle vilkårene må være oppfylt. */
const bslGjelder = (k, a) => { const b = bslInfo(a); return (k.vilkar || []).every(v => v === 'tog' ? b.tog : v === 'stor' ? b.stor : v === 'lys' ? b.lys : v === 'allmenn' ? b.allmenn : v === 'heli' ? b.heli : v === 'fly' ? !b.heli : v === 'ats' ? b.ats : v === 'rute' ? b.rute : v === 'bygning' ? b.bygning : /^e3\d$/.test(v) ? b.utforming === v : true); };
const VARIANT = { roles: ['title', 'duties'], checks: ['title', 'freq', 'intervalDays', 'owner', 'service', 'eventDriven', 'krav', 'kravRef'], boards: ['name', 'freq', 'freqMonths', 'mandate', 'chair', 'krav', 'kravRef'], hazLib: ['title', 'controls', 'cause'] };
/* 1.24.0: hvor sterkt regelverket krever punktet (IR, AMC eller GM), fra innholdsfilen (innhold/krav_regelverk.py). Driftsadministrator endrer det ikke.
   Lister Driftsadministrator har lagret før 1.24.0, mangler feltet. Da hentes det fra innholdsfilen. */
function medKrav(kind, x) {
  if (!INNHOLD || !['checks', 'boards'].includes(kind)) return x;
  const key = kind === 'boards' ? 'code' : 'id', base = (INNHOLD[kind] || []).find(z => z[key] === x[key]); if (!base) return x;
  let y = x; ['easa', 'bsl'].forEach(r => { const b = base[r] || {}; if (b.krav && !(x[r] && x[r].krav)) { if (y === x) y = clone(x); y[r] = { ...(y[r] || {}), krav: b.krav, kravRef: b.kravRef }; } });
  return y;
}
const easaDays = (x, prof) => { const e = x.easa || {}; if (e.kodetall && prof.codeNumber && e.kodetall[prof.codeNumber] != null) return e.kodetall[prof.codeNumber]; return e.intervalDays === undefined ? x.intervalDays : e.intervalDays; };
const forProfile = (rg, prof) => rg.some(r => prof[r] === true && REGS.includes(r));
/* BSL-varianten (x.bsl). Militær og BSL på samme plass: militært innhold, to henvisninger, strengeste hyppighet. Bare BSL: BSL-varianten. */
function composeBsl(kind, x, prof, rg) {
  const y = clone(x), b = y.bsl || {}, milToo = prof.mil && rg.includes('mil');
  delete y.easa; delete y.bsl; delete y.utdrag; delete y.innhold;
  if (milToo) {
    if (b.ref && b.ref !== y.ref) y.ref = [y.ref, b.ref].filter(Boolean).join(' · '); y.refBsl = b.ref || '';
    if (kind === 'checks' && b.intervalDays != null && (y.intervalDays == null || b.intervalDays < y.intervalDays)) { y.intervalDays = b.intervalDays; if (b.freq) y.freq = b.freq; }
    if (kind === 'boards' && b.freqMonths != null && (y.freqMonths == null || b.freqMonths < y.freqMonths)) { y.freqMonths = b.freqMonths; if (b.freq) y.freq = b.freq; }
    y.regelverk = ['mil', 'bsl'];
  } else {
    VARIANT[kind].forEach(f => { if (b[f] !== undefined) y[f] = clone(b[f]); });
    y.ref = b.ref || y.ref; y.henvisning = b.henvisning || b.ref || y.henvisning; y.kilde = b.kilde || y.kilde; y.regelverk = ['bsl'];
    if (kind === 'roles') { y.boards = clone(b.boards || []); y.note = b.note || ''; }
    if (b.venter) y.venter = true;
  }
  return y;
}
function composeItem(kind, x, prof) {
  x = medKrav(kind, x);
  const rg = Array.isArray(x.regelverk) && x.regelverk.length ? x.regelverk : ['mil', 'easa'];
  if (!forProfile(rg, prof)) return null;
  if (prof.bsl && rg.includes('bsl')) return composeTail(kind, composeBsl(kind, x, prof, rg), prof, rg);
  const both = rg.includes('mil') && rg.includes('easa'), y = clone(x), e = y.easa || {};
  delete y.easa; delete y.bsl; delete y.utdrag; delete y.innhold;
  if (Array.isArray(y.regelverk) && y.regelverk.includes('bsl')) y.regelverk = y.regelverk.filter(r => r !== 'bsl'); /* plass uten BSL: som før */
  if (both && x.easa && prof.easa && !prof.mil) { /* bare EASA: EASA-varianten */
    VARIANT[kind].forEach(f => { if (e[f] !== undefined) y[f] = clone(e[f]); });
    if (kind === 'checks') y.intervalDays = easaDays(x, prof);
    y.ref = e.ref || y.ref; y.henvisning = e.henvisning || y.henvisning; y.kilde = e.kilde || y.kilde; y.regelverk = ['easa'];
  } else if (both && x.easa && prof.easa) { /* begge: militært innhold, to henvisninger, strengeste hyppighet */
    if (e.ref && e.ref !== y.ref) y.ref = [y.ref, e.ref].filter(Boolean).join(' · '); y.refEasa = e.ref || '';
    if (kind === 'checks') { const ed = easaDays(x, prof), md = y.intervalDays; if (md == null || (ed != null && ed < md)) { y.intervalDays = ed; if (e.freq) y.freq = e.freq; } }
    if (kind === 'boards') { const em = e.freqMonths; if (em != null && (y.freqMonths == null || em < y.freqMonths)) { y.freqMonths = em; if (e.freq) y.freq = e.freq; } }
  } else if (both && !prof.easa) y.regelverk = ['mil'];
  else if (kind === 'checks' && x.easa && x.easa.kodetall) y.intervalDays = easaDays(x, prof);
  if (!rg.includes('mil')) VARIANT[kind].forEach(f => { if (y[f] === undefined && e[f] !== undefined) y[f] = clone(e[f]); });
  return composeTail(kind, y, prof, rg);
}
function composeTail(kind, y, prof, rg) {
  if (kind === 'roles') {
    y.reqs = (y.reqs || []).filter(q => !Array.isArray(q.regelverk) || forProfile(q.regelverk, prof));
    if (prof.easa && !prof.easaAuto) y.reqs.forEach(q => { if (Array.isArray(q.regelverk) && !q.regelverk.includes('mil')) q.required = false; });
    if (y.dept == null) y.dept = ['c-am', 'c-cmm'].includes(y.id) ? 'd-led' : '';
    y.boards = y.boards || []; y.duties = y.duties || [];
  }
  if (kind === 'boards') { y.topics = y.topics || []; y.invitees = y.invitees || []; y.mandate = y.mandate || []; }
  /* EASA krysset av senere på en landingsplass i drift: EASA-punktene kommer som forslag, Safety Manager tar dem i bruk. */
  if (prof.easa && !prof.easaAuto && !rg.includes('mil') && y.required) { y.required = false; y.forslag = true; }
  return y;
}
const LISTS = ['roles', 'boards', 'checks', 'hazLib'];
function airsideFor(prof, base) {
  const r = { id: 'c-airside', key: 'airside', title: 'Ferdsel på flyoperative flater', ref: prof.easa ? 'ADR.OPS.B.024; ADR.OPS.B.027' : 'Settes lokalt', auto: 'airside', dept: '', boards: [], duties: ['Ferdes på manøvrerings- og oppstillingsområdet'], source: 'sentral',
    note: 'Gis automatisk til alle i avdelinger som Safety Manager har merket «ferdes på flyoperative flater».', reqs: [] };
  const old = (base || []).find(x => x.id === 'c-airside'); if (old) Object.assign(r, clone(old), { auto: 'airside' });
  r.reqs = (r.reqs || []).filter(q => q.regelverk && forProfile(q.regelverk, prof));
  if (prof.easa && INNHOLD) (INNHOLD.airsideEasa || []).forEach(q => { if (!r.reqs.some(x => x.id === q.id)) r.reqs.push({ ...clone(q), required: prof.easaAuto ? q.required !== false : false }); });
  return r;
}
/* Risikomatrise og akseptansemyndighet for plass med bare EASA: ICAO-matrisen. Myndighetene må kvalitetssikres av systemeier. */
const EASA_AUTHORITY = { Intolerabel: 'Ansvarlig leder (aktiviteten stanses til risikoen er redusert)', Tolerabel: 'Ansvarlig leder etter råd fra Safety Manager', Akseptabel: 'Leder for avdelingen' };
function composeLists(src, prof) {
  const out = {};
  LISTS.forEach(k => { out[k] = (src[k] || []).map(x => composeItem(k, x, prof)).filter(Boolean); });
  out.roles = [...out.roles.filter(r => r.id !== 'c-airside'), airsideFor(prof, src.roles)];
  return out;
}
/* BSL-plass: ICAO-matrisen, og ansvarlig leder som på EASA-plass. Må kvalitetssikres av systemeier. */
const BSL_AUTHORITY = { Intolerabel: 'Ansvarlig leder (aktiviteten stanses til risikoen er redusert)', Tolerabel: 'Ansvarlig leder etter råd fra Safety Manager', Akseptabel: 'Leder for avdelingen' };
/* Militær plass: akseptansenivåene settes lokalt (1.4.0). */
const MIL_AUTHORITY = { Intolerabel: 'Settes lokalt', Tolerabel: 'Settes lokalt', Akseptabel: 'Settes lokalt' };
/* ICAO-matrisen er standard på alle plasser fra 1.4.0. Landingsplassen kan sette sin egen. */
/* Tilpasning til plassprofilen på BSL-plass. Brukes både for innholdet (contentFor) og listene fra Driftsadministrator (masterFor), så SMS-en får det samme.
   1.89.0: BSL E 4-2 § 6 (4) og BSL E 4-3 § 6 (3). 1.92.0: vilkår på kontroller og sjekkpunkter. */
function bslTilpass(c, a) {
  /* 1.92.0: kontroller og sjekkpunkter med vilkår fra plassprofilen (stor, fly, heli, ats, lys). Plassen får bare det som gjelder den. */
  { const g = v => bslGjelder({ vilkar: v }, a); c.checks = (c.checks || []).filter(k => !Array.isArray(k.vilkar) || g(k.vilkar));
    c.checks.forEach(k => { delete k.vilkar; if (Array.isArray(k.points)) k.points = k.points.filter(p => !Array.isArray(p[2]) || g(p[2])).map(p => [p[0], p[1]]); }); }
  { const b = bslInfo(a); (c.checks || []).forEach(k => { if (k.atsRuteDays != null && b.ats && b.rute && (k.intervalDays == null || +k.atsRuteDays < +k.intervalDays)) { k.intervalDays = +k.atsRuteDays; if (k.atsRuteFreq) k.freq = k.atsRuteFreq; } delete k.atsRuteDays; delete k.atsRuteFreq; }); }
  return c;
}
function contentFor(a) {
  if (!INNHOLD) return null; const prof = profileOf(a), c = composeLists(INNHOLD, prof);
  if (prof.easa) { c.matrix = { scale: 'ICAO', ref: 'ICAO Doc 9859; GM1 ADR.OR.D.005(b)(3)' }; c.authority = clone(EASA_AUTHORITY); }
  else if (prof.bsl) { c.matrix = { scale: 'ICAO', ref: 'ICAO Doc 9859' }; c.authority = clone(BSL_AUTHORITY); }
  else { c.matrix = { scale: 'ICAO', ref: 'ICAO Doc 9859' }; c.authority = clone(MIL_AUTHORITY); }
  if (prof.bsl) bslTilpass(c, a);
  return c;
}
function masterFor(a) {
  /* Listene fra Driftsadministrator gjelder bare når de er lagret mot samme innholdsversjon. Ny innholdsversjon (som 1.4.0) går foran eldre lister. */
  const prof = profileOf(a), m = SmsHost.master(), egne = m && LISTS.some(k => Array.isArray(m[k])) && (!INNHOLD || m.innholdV === INNHOLD.versjon), src = egne ? m : INNHOLD; if (!src) return m;
  const out = { ...(m ? clone(m) : {}), ...composeLists(src, prof) };
  if (prof.bsl) bslTilpass(out, a);
  delete out.matrix; delete out.authority; /* matrisen kommer ikke lenger fra Driftsadministrator. Plassen beholder sin egen. */
  return out;
}
const bridge0 = SmsHost.bridge;
SmsHost.bridge = function (aid, key, extraCtx) {
  const br = bridge0.call(SmsHost, aid, key, extraCtx), ctx0 = br.ctx;
  br.ctx = () => { const c = ctx0(), a = S.data.airports[aid] || {}; return { ...c, profile: profileOf(a), bsl: profileOf(a).bsl ? bslInfo(a) : null, content: contentFor(a), master: masterFor(a), frister: kalFrister(a, aid), krav: samKravAlle(a).map(k => ({ id: k.id, punkt: k.punkt, tittel: k.tittel || '' })) }; };
  br.weather = () => Api.call('weather', { aid });
  /* 1.25.0: loggen «Til myndigheten». SMS leser hva som er registrert for en sak, og åpner skjemaet med saken fylt inn. */
  br.authList = () => Store.b.ltList(aid);
  /* 1.30.0: kravpunkter der posten er koblet som bevis i samsvarsovervåkingen (for sporing per fare). Bare punkt, status og id. */
  br.kravFor = async (t, id) => { let d = {}; try { d = (await Store.modGet('samsvar', aid)) || {}; } catch { return []; } const V = Array.isArray(d.vurd) ? d.vurd : [];
    return V.filter(v => Array.isArray(v.bevis) && v.bevis.some(b => b.t === t && b.id === id)).map(v => ({ id: v.id, status: v.status || '' })); };
  /* 1.96.0: alle krav med bevis av én type i ett kall (sporbarhetsrapporten). Bare id, status og bevis-id-ene for den åpne landingsplassen. */
  br.kravAll = async t => { let d = {}; try { d = (await Store.modGet('samsvar', aid)) || {}; } catch { return {}; } const V = Array.isArray(d.vurd) ? d.vurd : [], out = {};
    V.forEach(v => (Array.isArray(v.bevis) ? v.bevis : []).forEach(b => { if (b && b.t === t && typeof b.id === 'string') (out[b.id] = out[b.id] || []).push({ id: v.id, status: v.status || '' }); })); return out; };
  /* 1.31.0: tilsynsmappen i SMS henter kravregisteret med bevis, funn og avvik fra samsvarsovervåkingen for samme landingsplass.
     Dataene hentes fra serveren med brukerens egen tilgang. Bare den åpne landingsplassen. */
  br.tilsyn = async () => {
    const a = S.data.airports[aid]; if (!a || !curAirport() || curAirport().id !== aid) return null;
    const vent = async o => { for (let i = 0; o.loading && i < 200; i++) await new Promise(r => setTimeout(r, 50)); };
    await vent(Sam); await Sam.load(aid); await vent(Sam);
    await vent(Bevis); await Bevis.load(aid, true); await vent(Bevis);
    if (Sam.aid !== aid || !Sam.data || Sam.err) return null;
    const D = samDeler(), ned = h => String(h).replace(/<(\/?)h2>/g, '<$1h3>');
    return { regelverk: D.regs.map(r => SAM_REG[r].label).join(' og '), sum: ned(D.sum), revFunn: ned(D.revFunn), gamleFunn: Sam.arr('funn').some(x => x.status !== 'Lukket') ? ned(D.gamleFunn) : '', avvik: ned(D.avvik), krav: ned(D.krav) };
  };
  /* 1.103.0: opplæring i styringssystemet. Kompetanseoversikten i SMS viser fullført opplæring som bevis på kravene. Serveren sjekker tilgangen. */
  if (SERVER) br.opplaering = { mine: () => Api.call('oplMine', { aid }), oversikt: () => Api.call('oplOversikt', { aid }), apne: () => { location.hash = 'opplaering'; } };
  /* 1.33.0: måling av sikkerhetskultur. Bare på serveren: svarene lagres anonymt som summer, og serveren sjekker tilgangen. */
  if (SERVER) br.kultur = { list: () => Api.call('kulturList', { aid }), ny: x => Api.call('kulturNew', { aid, x }), lukk: id => Api.call('kulturClose', { id }), svar: (id, svar) => Api.call('kulturAnswer', { id, svar }) };
  br.authNew = x => { if (!isSmUser(ME(), aid)) return; Sam.pend = { aid, x: x || {} }; Sam.ui.tab = 'lt'; go('samsvar'); };
  return br;
};
const mountMaster0 = SmsHost.mountMaster;
SmsHost.mountMaster = function (main) {
  const fresh = !(this.frame && this.aid === '__master' && main.contains(this.frame));
  mountMaster0.call(SmsHost, main);
  if (fresh && window.LPP_SMS && INNHOLD) { const c0 = window.LPP_SMS.ctx; window.LPP_SMS.ctx = () => ({ ...c0(), content: { versjon: INNHOLD.versjon, roles: clone(INNHOLD.roles), boards: clone(INNHOLD.boards), checks: clone(INNHOLD.checks), hazLib: clone(INNHOLD.hazLib) } }); }
};

/* ---- Samsvarsovervåking (EASA) ----
   For EASA-sertifiserte landingsplasser: kravregisteret punkt for punkt, funn til ansvarlig leder, revisjonsprogram,
   vilkår for rollekombinasjoner og rapporter til Luftfartstilsynet. Grunnlag: ADR.OR.D.005(b)(11) og AMC/GM til den.
   Ledelsen (Safety Manager, landingsplassjef, ansvarlig leder og CMM) endrer. Andre på landingsplassen leser. */
const SAM_ST = { '': ['Ikke vurdert', 'muted'], ok: ['Samsvar', 'ok'], delvis: ['Delvis', 'warn'], avvik: ['Avvik', 'bad'], na: ['Ikke relevant', 'muted'] };
const SAM_TABS = [['krav', 'Kravregister'], ['funn', 'Funn'], ['avvik', 'Avvik fra krav'], ['program', 'Revisjonsprogram'], ['roller', 'Rollekombinasjoner'], ['lt', 'Til myndigheten']];
/* 1.24.0: én revisjonsmodul. Revisjoner planlegges og gjennomføres under Revisjoner i SMS. Avvik blir saker med årsak, tiltak og verifisering.
   Samsvarsovervåkingen viser revisjonene og funnene derfra, koblet til kravpunktene. Revisjonsprogram og funn som ble ført her før 1.24.0,
   beholdes og vises for seg (ingen data slettes). Et gammelt funn kan gjøres om til sak. */
const SamRev = {
  sms: () => Bevis.sms || {},
  revs() { const m = this.sms(); return Array.isArray(m.revs) ? m.revs : []; },
  reports() { const m = this.sms(); return Array.isArray(m.reports) ? m.reports : []; },
  rep(id) { return this.reports().find(r => r.id === id) || null; },
  /* Alle funn fra revisjonene i SMS, og saker koblet til et kravpunkt uten revisjon. */
  funn() {
    const out = [];
    this.revs().forEach(v => (v.findings || []).forEach(f => { const r = f.reportId ? this.rep(f.reportId) : null;
      out.push({ key: 'rf:' + f.id, title: f.text || '', level: f.kind || 'Avvik', krav: f.krav || (r && r.krav) || '', rev: v, sak: r,
        status: f.kind === 'Avvik' ? (r ? (r.status === 'Lukket' ? 'Lukket' : r.status) : 'Åpen') : (f.owner ? (f.done ? 'Lukket' : 'Oppgave') : 'Registrert'),
        due: f.kind === 'Avvik' ? ((r && (r.capa || []).map(c => c.due).filter(Boolean).sort().at(-1)) || '') : (f.due || ''), at: v.date || '' }); }));
    this.reports().filter(r => r.krav && !r.audit).forEach(r => out.push({ key: 'rp:' + r.id, title: r.title || '', level: 'Avvik', krav: r.krav, rev: null, sak: r,
      status: r.status === 'Lukket' ? 'Lukket' : r.status, due: (r.capa || []).map(c => c.due).filter(Boolean).sort().at(-1) || '', at: r.date || '' }));
    return out;
  },
  /* Rapportert til ansvarlig leder eller landingsplassjef (ADR.OR.D.005(b)(11)). Lagres i samsvar per funn. */
  am(key) { return Sam.arr('amRap').find(x => x.id === key) || null; }
};
/* Samsvarsovervåking for alle regelverk plassen har. Hvert regelverk har sitt kravregister. */
const SAM_REG = {
  mil: { label: 'Militær', reg: () => (INNHOLD && INNHOLD.kravregisterMil) || [], kilde: 'Forskrift om militær luftfartsmyndighets krav til militære landingsplasser (FOR-2025-11-25-2328), §§ 4–19.' },
  easa: { label: 'EASA', reg: () => ((INNHOLD && INNHOLD.kravregister) || []).map(k => k.id ? k : { ...k, id: k.punkt, regelverk: 'easa' }), kilde: 'Kravteksten er hentet fra Easy Access Rules for Aerodromes (mars 2026). Grunnlag: ADR.OR.D.005(b)(11).' },
  bsl: { label: 'BSL', reg: () => (INNHOLD && INNHOLD.kravregisterBsl) || [], kilde: 'Nasjonale forskrifter (BSL), ordrett tekst fra Lovdata.' }
};
const samRegs = a => profileOf(a).regs;
const samKravAlle = a => samRegs(a).flatMap(r => SAM_REG[r].reg().filter(k => r === 'bsl' ? bslGjelder(k, a) : r === 'easa' ? easaGjelder(k, a) : true));
/* Hvem funn rapporteres til: ansvarlig leder (EASA og BSL), landingsplassjef (militær). */
const samLeder = a => { const p = profileOf(a); return p.easa || p.bsl ? 'ansvarlig leder' : 'landingsplassjef'; };
/* Avvik fra krav: én felles vei for alle regelverk. Typen og hjemmelen følger regelverket. */
const AVVIK_TYPER = {
  mil: [['Dispensasjon', 'Forskrift om militære landingsplasser § 19', 'MLFM, etter søknad. Søknaden skal minst ha en risikovurdering og en vurdering av kompenserende tiltak.'],
        ['Særbestemmelse', 'Forskrift om militære landingsplasser § 18', 'Drift når militære operasjoner gjør det nødvendig. Krever prosedyre med risikovurdering og tiltak, godkjent av MLFM.']],
  easa: [['Alternativt samsvarsmiddel (AltMoC)', 'ADR.OR.A.015', 'Luftfartstilsynet, før det tas i bruk.'],
         ['Likeverdig sikkerhetsnivå (ELOS)', 'ADR.AR.C.020', 'Luftfartstilsynet, som del av sertifiseringsgrunnlaget.'],
         ['Spesielle vilkår (Special Conditions)', 'ADR.AR.C.025', 'Fastsettes av Luftfartstilsynet.'],
         ['DAAD', 'Artikkel 7 i (EU) 139/2014', 'Festet til sertifikatet. Vilkårene skal følges opp så lenge DAAD gjelder.'],
         ['Fly større enn sertifisert utforming', 'ADR.OPS.B.090', 'Luftfartstilsynet.']],
  bsl: [['Dispensasjon', 'BSL: paragrafen om dispensasjon i forskriften som gjelder', 'Luftfartstilsynet.'],
        ['Kompenserende tiltak', 'BSL: forskriften som gjelder', 'Fastsettes av Luftfartstilsynet.'],
        ['Særlige konsesjonsvilkår', 'BSL E 1-1', 'Luftfartstilsynet. Vilkår, ikke avvik, men følges opp likt.']]
};
const AVVIK_ST = ['Utkast', 'Sendt til myndigheten', 'Godkjent', 'Avslått', 'Utløpt', 'Trukket', 'Lukket'];
const avvikTyper = a => samRegs(a).flatMap(r => (AVVIK_TYPER[r] || []).map(([t, h, w]) => ({ reg: r, type: t, hjemmel: h, hvem: w })));
const avvikUtlopt = x => x.status === 'Godkjent' && x.to && x.to < lppDay();
/* Krav med godkjent avvik vises som «Avvik godkjent til …». Utløpt avvik vises som mangel. */
const avvikFor = id => Sam.arr('avvik').filter(x => (x.krav || []).includes(id) && x.status === 'Godkjent');
const LT_KINDS_BSL = ['Hendelse ((EU) 376/2014)', 'Endring som skal meldes Luftfartstilsynet', 'Svar på tilsyn fra Luftfartstilsynet', 'Annet'];
/* K6 (1.8.0): kanal, kvittering og frist på 72 timer for hendelser (ADR.OR.C.030(d)(1)). Serveren fører hvem som registrerte og når. */
const LT_KANAL = ['ECCAIRS / Altinn', 'E-post', 'Brev', 'Telefon, fulgt opp skriftlig', 'Annet'];
const ltHendelse = k => /^Hendelse/.test(k || '');
const ltFrist = x => { if (!ltHendelse(x.kind || x.kind2) || !x.kjent) return ''; const t = new Date(x.kjent); return isNaN(t) ? '' : new Date(t.getTime() + 72 * 3600e3).toISOString(); };
const ltFristTxt = iso => iso ? iso.slice(0, 10) + ' kl. ' + new Date(iso).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) : '';
const ltSent = x => { const f = ltFrist(x); return !!(f && x.ltDate && x.ltDate > f.slice(0, 10)); };
const ltKinds = () => profileOf(curAirport()).easa ? LT_KINDS : LT_KINDS_BSL;
/* 1.25.0: én logg for alle myndigheter. MIL = militær luftfartsmyndighet (FOR-2025-11-25-2328 § 16), LT = Luftfartstilsynet. Myndighetene bruker ikke portalen. */
const MIL_KINDS = ['Varsel om forhold som gir risiko for luftfartøy (forskriften § 16)', 'Endring som påvirker godkjenningsvilkårene (forskriften § 16)', 'Årsrapport (forskriften § 16)', 'Svar på tilsyn fra myndigheten', 'Annet'];
const AUTH_NAME = { MIL: 'Militær luftfartsmyndighet', LT: 'Luftfartstilsynet' };
const authFor = a => { const p = profileOf(a); return [...(p.mil ? ['MIL'] : []), ...(p.civ ? ['LT'] : [])]; };
const authKinds = k => k === 'MIL' ? MIL_KINDS : ltKinds();
const LT_KINDS = ['Hendelse (ADR.OR.C.030)', 'Endring som krever forhåndsgodkjenning (ADR.OR.B.040)', 'Endring som skal meldes (ADR.OR.B.040(f))', 'Svar på funn fra Luftfartstilsynet (ADR.OR.C.020)', 'Annet'];
const chipT = (l, t) => `<span class="chip ${t === 'ok' ? 'tone-ok' : t === 'warn' ? 'tone-warn' : t === 'bad' ? 'tone-bad' : ''}">${esc(l)}</span>`;
const Sam = {
  aid: null, data: null, base: null, combos: null, lt: null, loading: false, err: null, ui: { tab: 'krav', q: '', st: '', form: null },
  canEdit() { const me = ME(); return !!me && !S.role.readOnly && (isMgmt(me) || hasFull(me) || isSmUser(me)); },
  isSm() { return isSmUser(ME()); },
  async load(aid, force) {
    if (this.loading || (!force && this.aid === aid && this.data)) return; this.loading = true; this.err = null;
    if (this.aid !== aid) { this.data = null; this.combos = null; this.lt = null; this.ui.form = null; }
    this.aid = aid;
    try {
      const d = await Store.modGet('samsvar', aid); this.data = d && typeof d === 'object' ? d : {}; this.base = clone(this.data);
      try { this.combos = await Api.call('comboStatus', { aid }); } catch { this.combos = { rules: [], breaches: [] }; }
      try { this.lt = (await Store.b.ltList(aid)); } catch { this.lt = []; }
    } catch (e) { this.err = dbMsg(e); }
    this.loading = false; if (S.view === 'samsvar') renderMain();
  },
  async save(msg) {
    const p = LppSync.diff(this.base, this.data); if (!p) return;
    try { const r = await Store.modPatch('samsvar', this.aid, p); this.data = r && typeof r === 'object' ? r : this.data; this.base = clone(this.data); if (msg) Toast.ok(msg); }
    catch (e) { Toast.err('Ble ikke lagret: ' + dbMsg(e)); this.data = clone(this.base); }
    renderMain();
  },
  arr(k) { const d = this.data; if (!Array.isArray(d[k])) d[k] = []; return d[k]; },
  stamp() { const me = ME() || {}; return { by: me.name || me.username || '', at: lppStamp() }; },
  person(id) { const l = (S.staff || {})[this.aid] || []; const p = l.find(x => x.id === id); return p ? p.name : id; }
};
/* 1.21.0: bevis per krav. Hvert krav kan kobles til dokumenter, kontroller, risikovurderinger, møter og revisjoner.
   Bare type og id lagres i samsvar. Navnet hentes fra det brukeren selv har tilgang til, så samsvarsoversikten aldri viser
   titler fra dokumenter eller saker brukeren ikke kan åpne. Serveren sjekker formatet (Tjenester::sjekkBevis). */
const BEVIS_T = { doc: 'Dokument', check: 'Kontroll', risk: 'Risikovurdering', meeting: 'Møte', rev: 'Revisjon', supplier: 'Leverandør' };
const Bevis = {
  aid: null, docs: null, sms: null, loading: false,
  async load(aid, force) {
    if (this.loading || (!force && this.aid === aid && this.sms)) return; this.loading = true; if (this.aid !== aid) { this.docs = null; this.sms = null; } this.aid = aid;
    let docs = [], sms = {};
    try { if (modOn('adm')) { await Ads.load(aid); if (Ads.aid === aid) docs = Ads.docs(); } } catch { docs = []; }
    try { if (modOn('sms')) sms = (await Store.smsGet(aid)) || {}; } catch { sms = {}; }
    if (this.aid !== aid) { this.loading = false; return; }
    this.docs = docs; this.sms = sms; this.loading = false;
    if (S.view === 'samsvar') { renderMain(); if (S.ui.modal && S.ui.modal.kind === 'bevis') renderModal(); }
  },
  /* alle poster av en type, med navn og en kort forklaring. alle=true tar med arkiverte dokumenter (for visning av koblinger). */
  list(t, alle) {
    const m = this.sms || {}, arr = k => Array.isArray(m[k]) ? m[k] : [];
    if (t === 'doc') return (this.docs || []).filter(d => alle || !d.archived).map(d => { const v = Ads.cur(d); return { id: d.id, title: d.title || d.id, sub: [d.type, v ? 'versjon ' + v.v : 'ingen godkjent versjon', d.archived ? 'arkivert' : ''].filter(Boolean).join(' · ') }; });
    if (t === 'check') return arr('checks').filter(c => alle || c.active !== false).map(c => { const last = (c.records || []).map(r => r.date || '').sort().at(-1); return { id: c.id, title: c.title || c.id, sub: (c.debrief ? 'Øvelse' : 'Kontroll') + (last ? ' · sist utført ' + last : ' · ikke utført ennå') }; });
    if (t === 'risk') return arr('risks').map(k => ({ id: k.id, title: `${k.id} ${k.title || ''}`.trim(), sub: k.status || '' }));
    if (t === 'meeting') return arr('meetings').map(x => ({ id: x.id, title: `${x.id} · ${x.date || ''}`, sub: x.status || '' }));
    if (t === 'rev') return arr('revs').map(v => ({ id: v.id, title: `${v.id} ${v.name || ''}`.trim(), sub: [v.type, v.status, v.date].filter(Boolean).join(' · ') }));
    if (t === 'supplier') return arr('suppliers').filter(x => alle || x.active !== false).map(x => ({ id: x.id, title: x.name || x.id, sub: [x.service, x.active === false ? 'avsluttet' : ''].filter(Boolean).join(' · ') })); /* 1.35.0 */
    return [];
  },
  find(b) { return this.list(b.t, true).find(x => x.id === b.id) || null; },
  label(b) { const x = this.find(b); return x ? `${BEVIS_T[b.t]}: ${x.title}` : this.sms ? `${BEVIS_T[b.t] || 'Bevis'}: ikke tilgjengelig` : `${BEVIS_T[b.t] || 'Bevis'}: henter …`; },
  of(kravId) { const v = Sam.arr('vurd').find(y => y.id === kravId); return v && Array.isArray(v.bevis) ? v.bevis : []; }
};
function viewSamsvar() {
  const a = curAirport();
  if (!a) return viewHub();
  if (Sam.aid !== a.id || (!Sam.data && !Sam.loading && !Sam.err)) Sam.load(a.id);
  if (Bevis.aid !== a.id && !Bevis.loading) Bevis.load(a.id);
  if (Sam.pend && Sam.pend.aid === a.id && Sam.aid === a.id && Sam.data) { const x = Sam.pend.x; Sam.pend = null; Sam.ui.tab = 'lt'; Actions.samLtNew(); Object.assign(Sam.ui.form, { title: x.title || '', reportId: x.reportId || '', kjent: x.kjent || '', kind2: x.hendelse ? (authKinds(Sam.ui.form.auth).find(ltHendelse) || Sam.ui.form.kind2) : Sam.ui.form.kind2 }); }
  const u = Sam.ui, ed = Sam.canEdit(), p = profileOf(a);
  const vis = SAM_TABS; /* 1.30.0: rollekombinasjoner også for BSL (sikkerhetsstyringsforskriften § 6 (4)). */
  if (!vis.some(([k]) => k === u.tab)) u.tab = 'krav';
  const tabs = `<div class="seg seg-plain mt-4" role="tablist" aria-label="Samsvarsovervåking">${vis.map(([k, l]) => `<button type="button" role="tab" aria-pressed="${u.tab === k}" aria-selected="${u.tab === k}" data-act="samTab" data-v="${k}">${l}</button>`).join('')}</div>`;
  const regTxt = p.regs.map(r => SAM_REG[r].label).join(' og ');
  const fr = plassFrister(a).filter(x => x.tone), mg = plassMangler(a);
  const varsel = fr.length || mg.length ? `<section class="card p-4 mt-4 flex flex-col gap-1" style="border-color:rgb(var(--warn) / .6)">${fr.map(x => `<p class="text-sm"><b>${esc(x.kind)}:</b> ${esc(x.text)}. Frist ${esc(fmtDate(x.date))} (${esc(x.ref)}).</p>`).join('')}${mg.length ? `<p class="text-sm text-muted">Landingsplassregisteret mangler ${esc(mg.join(' og '))}. Driftsadministrator legger det inn.</p>` : ''}</section>` : '';
  const top = `${head(`${a.name} · ${regTxt}`, 'Samsvarsovervåking', `Overvåker at landingsplassen følger kravene i regelverkene den har (${regTxt}). Funn rapporteres til ${samLeder(a)}.`, ed ? '' : '<span class="chip">Lesetilgang</span>')}${varsel}${tabs}`;
  if (Sam.err) return `${top}<section class="card p-5 mt-4"><p>${esc(Sam.err)}</p></section>`;
  if (!Sam.data) return `${top}<section class="card empty mt-4"><h3>Henter …</h3></section>`;
  const body = { krav: samKrav, funn: samFunn, avvik: samAvvik, program: samProgram, roller: samRoller, lt: samLt }[u.tab] || samKrav;
  return `${top}<div class="flex flex-col gap-4 mt-4">${body(ed)}</div>`;
}
function samKrav(ed) {
  const u = Sam.ui, a = curAirport(), V = new Map(Sam.arr('vurd').map(x => [x.id, x])), q = u.q.trim().toLowerCase(), regs = samRegs(a), easaPaa = regs.includes('easa');
  if (u.reg && !regs.includes(u.reg)) u.reg = '';
  const all = samKravAlle(a).filter(k => !u.reg || k.regelverk === u.reg);
  const apneFunn = SamRev.funn().filter(x => x.status !== 'Lukket'); /* 1.24.0: åpne funn fra revisjonene per kravpunkt */
  const cnt = st => all.filter(k => ((V.get(k.id) || {}).status || '') === st).length;
  const utenBevis = k => { const v = V.get(k.id) || {}; return v.status === 'ok' && !(Array.isArray(v.bevis) && v.bevis.length); };
  const rows = all.filter(k => (!u.st || ((V.get(k.id) || {}).status || '') === u.st) && (!u.ub || utenBevis(k)) && (!q || [k.punkt, k.tittel, k.portal, k.modul, k.kilde].join(' ').toLowerCase().includes(q)));
  const regBtns = regs.length > 1 ? `<div class="flex flex-wrap gap-2" role="group" aria-label="Regelverk"><button type="button" class="ctog" aria-pressed="${!u.reg}" data-act="samReg" data-v="">Alle</button>${regs.map(r => `<button type="button" class="ctog" aria-pressed="${u.reg === r}" data-act="samReg" data-v="${r}">${esc(SAM_REG[r].label)} <b class="tabnum">${samKravAlle(a).filter(k => k.regelverk === r).length}</b></button>`).join('')}</div>` : '';
  const avChip = k => { const L = avvikFor(k.id); if (!L.length) return ''; const x = L[0]; return avvikUtlopt(x) ? `<div class="mt-1">${chipT('Avvik utløpt ' + x.to, 'bad')}</div>` : `<div class="mt-1">${chipT('Avvik godkjent' + (x.to ? ' til ' + x.to : ''), 'ok')}</div>`; };
  const sum = `<div class="flex flex-wrap gap-2">${Object.entries(SAM_ST).map(([k, [l, t]]) => `<button type="button" class="ctog" aria-pressed="${u.st === k && u.stOn ? 'true' : 'false'}" data-act="samFilter" data-v="${k}">${esc(l)} <b class="tabnum">${cnt(k)}</b></button>`).join('')}<button type="button" class="ctog" aria-pressed="${u.ub ? 'true' : 'false'}" data-act="samUtenBevis" title="Krav vurdert som samsvar, men uten koblet bevis">Samsvar uten bevis <b class="tabnum">${all.filter(utenBevis).length}</b></button></div>`;
  return `<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Kravregister (${all.length} punkter)</h2><div class="flex flex-wrap gap-2 items-start"><details class="relative"><summary class="btn btn-sm" style="list-style:none;cursor:pointer">Lag revisjonsrapport</summary><div class="card p-2 flex flex-col gap-1" style="position:absolute;z-index:20;min-width:200px;margin-top:4px"><button type="button" class="btn btn-sm" data-act="samRapport">Skriv ut eller lagre som PDF</button><button type="button" class="btn btn-sm" data-act="samRapportLast">Last ned som fil</button></div></details>${modOn('sms') ? '<button type="button" class="btn btn-sm btn-primary" data-act="samMappe" title="Samlet dokumentasjon til tilsyn og revisjon fra myndigheten">Lag tilsynsmappe</button>' : ''}</div><input class="input !w-auto" style="min-width:260px" placeholder="Søk på punkt eller tekst" data-bind="ui.samq" data-input="samSearch" value="${esc(u.q)}" aria-label="Søk i kravregisteret"></div>
    ${regBtns}${sum}
    <p class="text-xs text-muted">«Dekning i portalen» viser hva portalen støtter. Vurderingen gjelder landingsplassen. ${(u.reg ? [u.reg] : regs).map(r => esc(SAM_REG[r].kilde)).join(' ')} Kontroller teksten i kilden før vurderingen brukes.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Punkt</th><th>Krav</th><th>Dekning i portalen</th><th>Vurdering</th><th>Bevis og merknad</th></tr></thead><tbody>
    ${rows.map(k => { const v = V.get(k.id) || {}; return `<tr><td class="font-mono text-xs" style="white-space:nowrap">${regs.length > 1 ? `<span class="chip">${esc(SAM_REG[k.regelverk].label)}</span> ` : ''}${esc(k.punkt)}${easaPaa && k.easaRef ? `<div class="text-muted" title="Samme punkt i EASA">EASA: ${esc(k.easaRef)}</div>` : ''}${k.bslRef ? `<div class="text-muted">${esc(k.bslRef)}</div>` : ''}</td><td style="min-width:200px">${esc(k.tittel)}${k.ordrett ? `<details class="text-xs mt-1"><summary class="text-muted" style="cursor:pointer">Ordrett tekst</summary><p class="mt-1" style="white-space:pre-wrap">${esc(k.ordrett)}</p></details>` : ''}${k.gjelderFra ? `<div class="text-xs text-muted">Gjelder fra ${esc(k.gjelderFra)}</div>` : ''}${k.venter ? `<div class="mt-1">${chipT('Venter på kildetekst', 'warn')}</div>` : ''}${avChip(k)}</td>
      <td class="text-xs" style="min-width:160px">${esc(k.dekning)}${k.modul && k.modul !== '–' ? ` · ${esc(k.modul)}` : ''}</td>
      <td>${ed ? `<select class="select !w-auto text-sm" data-change="samSt" data-id="${esc(k.id)}" aria-label="Vurdering ${esc(k.punkt)}">${Object.entries(SAM_ST).map(([s, [l]]) => `<option value="${s}" ${(v.status || '') === s ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : chipT(...SAM_ST[v.status || ''])}${v.at ? `<div class="text-xs text-muted mt-1">${esc(v.by || '')} ${esc(String(v.at).slice(0, 10))}</div>` : ''}</td>
      <td style="min-width:240px">${(() => { const n = apneFunn.filter(x => x.krav === k.id).length; return n ? `<button class="chip" style="color:rgb(var(--warn))" data-act="samTab" data-v="funn">${n} åpne funn</button> ` : ''; })()}${bevisChips(k, v, ed)}${ed ? `<input class="input text-sm mt-1" data-change="samNote" data-id="${esc(k.id)}" value="${esc(v.note || '')}" placeholder="Merknad" aria-label="Merknad ${esc(k.punkt)}">` : v.note ? `<div class="text-sm mt-1">${esc(v.note)}</div>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="5" class="text-muted">Ingen punkter.</td></tr>'}
    </tbody></table></div></section>${samKravTidligere(a, V, regs)}`;
}
/* Vurderinger mot punkter som ikke finnes i dagens register (fra før 1.4.0). De slettes aldri og vises bare til lesing. */
const kravTidligere = id => ((INNHOLD && INNHOLD.kravTidligere) || []).find(k => k.id === id);
function samKravTidligere(a, V, regs) {
  const naa = new Set(regs.flatMap(r => SAM_REG[r].reg()).map(k => k.id));
  const L = [...V.values()].filter(v => !naa.has(v.id) && (v.status || (v.note || '').trim())).map(v => ({ v, k: kravTidligere(v.id) || { punkt: v.id, tittel: '' } }));
  if (!L.length) return '';
  return `<section class="card p-5 flex flex-col gap-3 min-w-0"><h2 class="h-display text-xl">Vurderinger fra tidligere register (${L.length})</h2>
    <p class="text-xs text-muted">Punktene finnes ikke i dagens kravregister. Vurderingene er tatt vare på. Bruk dem når dere vurderer de nye punktene.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Punkt</th><th>Krav</th><th>Vurdering</th><th>Merknad</th></tr></thead><tbody>
    ${L.map(({ v, k }) => `<tr><td class="font-mono text-xs">${esc(k.punkt)}</td><td>${esc(k.tittel)}</td><td>${chipT(...(SAM_ST[v.status || ''] || [v.status, '']))}</td><td class="text-sm">${esc(v.note || '')}</td></tr>`).join('')}
    </tbody></table></div></section>`;
}
/* Bevis i raden: knapper som åpner dokumentet eller posten i SMS. Ledelsen kan koble til og fjerne. */
function bevisChips(k, v, ed) {
  const L = Array.isArray(v.bevis) ? v.bevis : [];
  const chips = L.map(b => `<span class="chip" style="display:inline-flex;align-items:center;gap:4px;max-width:100%"><button type="button" class="underline text-left" style="background:none;border:0;padding:0;cursor:pointer;font:inherit;color:inherit" data-act="bevisOpen" data-t="${esc(b.t)}" data-id="${esc(b.id)}">${esc(Bevis.label(b))}</button>${ed ? `<button type="button" style="background:none;border:0;padding:0 2px;cursor:pointer;font:inherit;color:inherit" data-act="bevisRm" data-krav="${esc(k.id)}" data-t="${esc(b.t)}" data-id="${esc(b.id)}" aria-label="Fjern koblingen til ${esc(Bevis.label(b))}" title="Fjern koblingen">✕</button>` : ''}</span>`).join(' ');
  return `<div class="flex flex-wrap gap-1 items-center">${chips}${ed ? `<button type="button" class="btn btn-sm" data-act="bevisPick" data-id="${esc(k.id)}">Koble bevis</button>` : L.length ? '' : '<span class="text-xs text-muted">Ingen bevis koblet</span>'}</div>`;
}
function viewBevisModal(m) {
  const k = samKravAlle(curAirport()).find(x => x.id === m.krav) || { punkt: m.krav, tittel: '' }, har = new Set(Bevis.of(m.krav).map(b => b.t + ':' + b.id)), q = (m.q || '').trim().toLowerCase();
  const L = Bevis.list(m.t).filter(x => !q || (x.title + ' ' + x.sub + ' ' + x.id).toLowerCase().includes(q));
  const tom = { doc: 'Ingen dokumenter i dokumentasjonen.', check: 'Ingen kontroller i SMS.', risk: 'Ingen risikovurderinger i SMS.', meeting: 'Ingen møter i SMS.', rev: 'Ingen revisjoner i SMS.', supplier: 'Ingen leverandører i SMS. Registrer dem under Organisasjon og kompetanse → Leverandører.' };
  return `<div class="modal-back" data-act="closeModal" data-self="1"><div class="modal card p-6 flex flex-col gap-3" role="dialog" aria-modal="true" aria-labelledby="bvTitle" style="width:min(760px,100%);max-height:90vh">
    <div class="flex items-start justify-between gap-3"><div><h2 class="h-display text-xl" id="bvTitle">Koble bevis til ${esc(k.punkt)}</h2><p class="text-sm text-muted">${esc(k.tittel || '')}</p></div><button type="button" class="btn btn-sm btn-ghost" data-act="closeModal" aria-label="Lukk">✕</button></div>
    <div class="seg seg-plain" role="tablist" aria-label="Type bevis">${Object.entries(BEVIS_T).map(([t, l]) => `<button type="button" role="tab" aria-pressed="${m.t === t}" aria-selected="${m.t === t}" data-act="bevisT" data-v="${t}">${l}</button>`).join('')}</div>
    <input class="input" type="search" placeholder="Søk i navn og nummer" data-input="bevisQ" value="${esc(m.q || '')}" aria-label="Søk etter bevis">
    <div class="panel" style="overflow:auto;min-height:120px">${!Bevis.sms ? '<p class="panel-body muted">Henter …</p>' : L.length ? L.map(x => { const on = har.has(m.t + ':' + x.id); return `<div class="row" style="cursor:default"><span class="min-w-0 flex-1"><span class="title block">${esc(x.title)}</span><span class="text-xs muted">${esc(x.sub)}</span></span>${on ? '<span class="chip tone-ok">Koblet</span>' : `<button type="button" class="btn btn-sm" data-act="bevisAdd" data-id="${esc(x.id)}">Koble til</button>`}</div>`; }).join('') : `<p class="panel-body muted">${q ? 'Ingen treff.' : tom[m.t]}</p>`}</div>
    <div class="flex justify-end"><button type="button" class="btn btn-primary" data-act="closeModal">Lukk vinduet</button></div></div></div>`;
}
const viewModal0 = viewModal;
viewModal = function () { const m = S.ui.modal; if (m && m.kind === 'bevis') return viewBevisModal(m); return viewModal0(); };
/* Revisjonsrapport (1.21.0): hele kravregisteret med vurdering, bevis og merknad, og åpne funn, avvik fra krav og saker i SMS. Klar til utskrift. */
function samDeler() {
  const a = curAirport(), regs = samRegs(a), V = new Map(Sam.arr('vurd').map(x => [x.id, x])), me = ME() || {}, dag = lppDay();
  const krav = samKravAlle(a), kravNavn = id => { const k = krav.find(y => y.id === id) || kravTidligere(id); return k ? k.punkt : id; };
  const st = v => (SAM_ST[(v || {}).status || ''] || SAM_ST[''])[0];
  const sum = regs.map(r => { const L = krav.filter(k => k.regelverk === r); return `<tr><td>${esc(SAM_REG[r].label)}</td><td>${L.length}</td>${Object.keys(SAM_ST).map(s => `<td>${L.filter(k => ((V.get(k.id) || {}).status || '') === s).length}</td>`).join('')}<td>${L.filter(k => { const v = V.get(k.id) || {}; return v.status === 'ok' && !(v.bevis || []).length; }).length}</td></tr>`; }).join('');
  const tab = r => { const L = krav.filter(k => k.regelverk === r); return `<h2>${esc(SAM_REG[r].label)}: kravregister (${L.length} punkter)</h2><p style="font-size:9pt;color:#4F5964">${esc(SAM_REG[r].kilde)}</p><table><tr><th style="width:16%">Punkt</th><th>Krav</th><th style="width:12%">Vurdering</th><th style="width:28%">Bevis og merknad</th></tr>${L.map(k => { const v = V.get(k.id) || {}, B = Array.isArray(v.bevis) ? v.bevis : [], av = avvikFor(k.id);
    return `<tr><td>${esc(k.punkt)}</td><td>${esc(k.tittel)}${av.length ? `<br><i>${av.map(x => avvikUtlopt(x) ? 'Avvik utløpt ' + esc(x.to) : 'Avvik godkjent' + (x.to ? ' til ' + esc(x.to) : '')).join('; ')}</i>` : ''}</td><td>${esc(st(v))}${v.at ? `<br><span style="font-size:8pt;color:#4F5964">${esc(v.by || '')} ${esc(String(v.at).slice(0, 10))}</span>` : ''}</td><td>${B.map(b => esc(Bevis.label(b))).join('<br>')}${v.note ? `${B.length ? '<br>' : ''}<i>${esc(v.note)}</i>` : ''}${!B.length && !v.note ? '–' : ''}</td></tr>`; }).join('')}</table>`; };
  const funn = Sam.arr('funn').filter(x => x.status !== 'Lukket' && !SamRev.reports().some(r => r.fraSamsvar === x.id));
  const revFunn = SamRev.funn().filter(x => x.status !== 'Lukket'); /* 1.24.0: funn fra revisjonene i SMS */
  const avvik = Sam.arr('avvik').filter(x => !['Lukket', 'Trukket', 'Avslått'].includes(x.status));
  const m = Bevis.sms || {}, saker = (Array.isArray(m.reports) ? m.reports : []).filter(r => r.status !== 'Lukket');
  const apneTiltak = r => (r.capa || []).filter(c => !['Fullført', 'Verifisert'].includes(c.status)).length;
  const risk = (Array.isArray(m.risks) ? m.risks : []).filter(k => !['Avsluttet', 'Avvist'].includes(k.status));
  const em = window.LPP_LOGO || window.LPP_MERKE || '';
  /* 1.31.0: delene brukes også i tilsynsmappen (SMS → Rapporter). */
  return { a, regs, dag, me, logo: `<div style="display:flex;align-items:center;gap:10pt;border-bottom:2pt solid #0B1626;padding-bottom:8pt;margin-bottom:12pt">${em ? `<img src="${em}" alt="LuBaS" style="height:32pt;width:auto">` : ''}<div><div style="font:600 16pt 'Barlow Condensed','Arial Narrow',sans-serif;text-transform:uppercase;letter-spacing:1.5pt;line-height:1;color:#0B1626">Landingsplass</div><div style="font:500 10pt 'Barlow Condensed','Arial Narrow',sans-serif;text-transform:uppercase;letter-spacing:5pt;line-height:1.2;color:#4F5964">Portalen</div></div></div>`,
    hode: `<h1>Revisjonsrapport: samsvarsovervåking</h1><p>${esc(a.name)}${a.icao ? ' (' + esc(a.icao) + ')' : ''} · ${esc(regs.map(r => SAM_REG[r].label).join(' og '))} · ${esc(dag)} · laget av ${esc(me.name || me.username || '')}</p>`,
    sum: `<h2>Sammendrag</h2><table><tr><th>Regelverk</th><th>Punkter</th>${Object.values(SAM_ST).map(([l]) => `<th>${esc(l)}</th>`).join('')}<th>Samsvar uten bevis</th></tr>${sum}</table>`,
    revFunn: `<h2>Åpne funn fra revisjonene (${revFunn.length})</h2>${revFunn.length ? `<table><tr><th>Funn</th><th>Krav</th><th>Revisjon og sak</th><th>Status</th><th>Frist</th></tr>${revFunn.map(x => `<tr><td>${esc(x.title)}</td><td>${esc(x.krav ? kravNavn(x.krav) : '–')}</td><td>${esc([x.rev && x.rev.id, x.sak && x.sak.id].filter(Boolean).join(' · '))}</td><td>${esc(x.status)}</td><td>${esc(x.due || '–')}</td></tr>`).join('')}</table>` : '<p>Ingen.</p>'}`,
    gamleFunn: `<h2>Åpne funn ført før 1.24.0 (${funn.length})</h2>${funn.length ? `<table><tr><th>Funn</th><th>Krav</th><th>Type</th><th>Status</th><th>Frist</th></tr>${funn.map(x => `<tr><td>${esc(x.title || '')}${x.note ? `<br><i>${esc(x.note)}</i>` : ''}</td><td>${esc(kravNavn(x.punkt))}</td><td>${esc(x.level || '')}</td><td>${esc(x.status || '')}</td><td>${esc(x.due || '–')}</td></tr>`).join('')}</table>` : '<p>Ingen.</p>'}`,
    avvik: `<h2>Avvik fra krav (${avvik.length})</h2>${avvik.length ? `<table><tr><th>Avvik</th><th>Type og hjemmel</th><th>Krav</th><th>Status</th><th>Gyldig til</th></tr>${avvik.map(x => `<tr><td>${esc(x.title || '')}</td><td>${esc([x.type, x.hjemmel].filter(Boolean).join(' · '))}</td><td>${esc((x.krav || []).map(kravNavn).join(', '))}</td><td>${esc(avvikUtlopt(x) ? 'Utløpt' : x.status || '')}</td><td>${esc(x.to || '–')}</td></tr>`).join('')}</table>` : '<p>Ingen.</p>'}`,
    saker: `<h2>Åpne saker i SMS (${saker.length})</h2>${saker.length ? `<table><tr><th>Sak</th><th>Status</th><th>Åpne tiltak</th></tr>${saker.map(r => `<tr><td>${esc(r.id)} ${esc(r.title || '')}</td><td>${esc(r.status || '')}</td><td>${apneTiltak(r)}</td></tr>`).join('')}</table>` : `<p>${Bevis.sms ? 'Ingen.' : 'SMS er ikke tilgjengelig.'}</p>`}`,
    risk: `<h2>Åpne risikovurderinger (${risk.length})</h2>${risk.length ? `<table><tr><th>Risikovurdering</th><th>Status</th></tr>${risk.map(k => `<tr><td>${esc(k.id)} ${esc(k.title || '')}</td><td>${esc(k.status || '')}</td></tr>`).join('')}</table>` : `<p>${Bevis.sms ? 'Ingen.' : 'SMS er ikke tilgjengelig.'}</p>`}`,
    krav: regs.map(tab).join('') };
}
function samRapportHtml() {
  const D = samDeler(), { a, dag } = D;
  const body = D.logo + D.hode + D.sum + D.revFunn + D.gamleFunn + D.avvik + D.saker + D.risk + D.krav;
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>Revisjonsrapport ${esc(a.name)} ${esc(dag)}</title><style>body{font:10.5pt/1.4 Barlow,"Public Sans",system-ui,sans-serif;color:#000;max-width:190mm;margin:12mm auto;padding:0 8mm}h1{font:700 20pt "Barlow Condensed","Arial Narrow",sans-serif;margin:0 0 4pt;color:#0B1626}h2{font:700 13pt "Barlow Condensed","Arial Narrow",sans-serif;margin:14pt 0 4pt;text-transform:uppercase;color:#0B1626}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:3pt 5pt;text-align:left;vertical-align:top}th{background:#E8ECF2}tr{page-break-inside:avoid}@page{margin:12mm}</style></head><body>${body}</body></html>`;
}
const FUNN_ST = ['Åpen', 'Tiltak planlagt', 'Lukket'];
function samFunn(ed) {
  const u = Sam.ui, f = u.form && u.form.kind === 'funn' ? u.form : null, L = Sam.arr('funn');
  const nye = SamRev.funn(), lederN = samLeder(curAirport()), kravN = id => { const k = samKravAlle(curAirport()).find(y => y.id === id) || kravTidligere(id); return k ? k.punkt : id || '–'; };
  const apneNye = nye.filter(x => x.status !== 'Lukket'), ikkeRap = apneNye.filter(x => !SamRev.am(x.key)).length;
  const tone = st => st === 'Lukket' ? 'ok' : st === 'Åpen' ? 'bad' : 'warn';
  const ny = `<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Funn (${apneNye.length} åpne)</h2>${ed ? '<button class="btn btn-primary" data-act="samRevGo">Registrer funn i en revisjon</button>' : ''}</div>
    <p class="text-xs text-muted">Funn registreres i en revisjon under Revisjoner. Avvik blir saker med årsak, tiltak og verifisering, og lukkes når saken er lukket. Koble funnet til kravpunktet, så vises det her og på kravet.${Bevis.sms ? '' : ' Henter revisjonene …'}</p>
    ${ikkeRap ? `<p class="text-sm" style="color:rgb(var(--warn))">${ikkeRap} åpne funn er ikke rapportert til ${lederN} ennå.</p>` : ''}
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Funn</th><th>Krav</th><th>Revisjon og sak</th><th>Status</th><th>Frist</th><th>Rapportert til ${lederN}</th></tr></thead><tbody>
    ${nye.map(x => { const am = SamRev.am(x.key); return `<tr><td style="min-width:220px"><b>${esc(x.title)}</b> ${chipT(x.level, x.level === 'Observasjon' ? '' : 'warn')}</td>
      <td class="font-mono text-xs">${esc(x.krav ? kravN(x.krav) : '–')}</td>
      <td class="text-sm">${x.rev ? `<button class="link" data-act="bevisOpen" data-t="rev" data-id="${esc(x.rev.id)}">${esc(x.rev.id)}</button>` : ''}${x.sak ? ` <button class="link" data-act="samSakOpen" data-id="${esc(x.sak.id)}">${esc(x.sak.id)}</button>` : ''}</td>
      <td>${chipT(x.status, tone(x.status))}</td><td class="font-mono text-xs">${esc(x.due || '–')}</td>
      <td class="text-sm">${am ? `Rapportert ${esc(String(am.at || '').slice(0, 10))}` : x.status === 'Lukket' ? '–' : ed ? `<button class="btn btn-sm" data-act="samRevAm" data-id="${esc(x.key)}">Marker som rapportert</button>` : 'Ikke rapportert'}</td></tr>`; }).join('') || '<tr><td colspan="6" class="text-muted">Ingen funn fra revisjonene ennå.</td></tr>'}
    </tbody></table></div></section>`;
  if (!L.length) return ny;
  const linked = x => SamRev.reports().find(r => r.fraSamsvar === x.id) || null;
  const open = L.filter(x => x.status !== 'Lukket' && !linked(x)).length, toAm = L.filter(x => !x.amAt && x.status !== 'Lukket').length;
  const krav = samKravAlle(curAirport()), leder = samLeder(curAirport());
  const form = f ? `<section class="card p-5 flex flex-col gap-3 min-w-0"><h2 class="h-display text-xl">${f.id ? 'Rediger funn' : 'Nytt funn'}</h2>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="sm:col-span-2"><label class="label" for="sfT">Funn</label><input id="sfT" class="input" data-bind="ui.samf.title" value="${esc(f.title || '')}" maxlength="300"></div>
      <div><label class="label" for="sfP">Krav</label><select id="sfP" class="select" data-bind="ui.samf.punkt"><option value="">Velg …</option>${krav.map(k => `<option value="${esc(k.id)}" ${f.punkt === k.id ? 'selected' : ''}>${esc(k.punkt)} ${esc(k.tittel).slice(0, 90)}</option>`).join('')}</select></div>
      <div><label class="label" for="sfK">Type</label><select id="sfK" class="select" data-bind="ui.samf.level">${['Avvik', 'Observasjon'].map(x => `<option ${f.level === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div><label class="label" for="sfS">Status</label><select id="sfS" class="select" data-bind="ui.samf.status">${FUNN_ST.map(x => `<option ${f.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div><label class="label" for="sfD">Frist for tiltak</label><input id="sfD" type="date" class="input" data-bind="ui.samf.due" value="${esc(f.due || '')}"></div>
      <div class="sm:col-span-2"><label class="label" for="sfA">Tiltak og merknad</label><textarea id="sfA" class="input" rows="3" data-bind="ui.samf.note">${esc(f.note || '')}</textarea></div>
    </div>
    <div class="flex gap-2"><button class="btn btn-primary" data-act="samFunnSave">Lagre funn</button><button class="btn" data-act="samFormCancel">Avbryt</button></div></section>` : '';
  return `${ny}${form}<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Funn ført her før 1.24.0 (${open} åpne uten sak)</h2></div>
    <p class="text-xs text-muted">Disse funnene har ingen tiltak eller verifisering. Gjør et åpent funn om til sak, så følges det opp i saksflyten. Funnet beholdes.</p>
    ${toAm ? `<p class="text-sm" style="color:rgb(var(--warn))">${toAm} åpne funn er ikke rapportert til ${leder} ennå.</p>` : ''}
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Funn</th><th>Krav</th><th>Status</th><th>Frist</th><th>Rapportert til ${leder}</th><th></th></tr></thead><tbody>
    ${L.map(x => `<tr><td style="min-width:220px"><b>${esc(x.title)}</b> ${chipT(x.level || 'Avvik', x.level === 'Observasjon' ? '' : 'warn')}${x.note ? `<div class="text-xs text-muted">${esc(x.note)}</div>` : ''}<div class="text-xs text-muted">${esc(x.by || '')} ${esc(String(x.at || '').slice(0, 10))}</div></td>
      <td class="font-mono text-xs">${esc(((krav.find(k => k.id === x.punkt) || kravTidligere(x.punkt) || {}).punkt) || x.punkt || '')}</td><td>${chipT(x.status, x.status === 'Lukket' ? 'ok' : x.status === 'Åpen' ? 'bad' : 'warn')}</td>
      <td class="font-mono text-xs">${x.due ? `<span ${x.status !== 'Lukket' && x.due < lppDay() ? 'style="color:rgb(var(--bad))"' : ''}>${esc(x.due)}</span>` : '–'}</td>
      <td class="text-sm">${x.amAt ? `Rapportert ${esc(String(x.amAt).slice(0, 10))}` : ed ? `<button class="btn btn-sm" data-act="samFunnAm" data-id="${esc(x.id)}">Marker som rapportert</button>` : 'Ikke rapportert'}</td>
      <td>${(() => { const r = linked(x); return r ? `<button class="link" data-act="samSakOpen" data-id="${esc(r.id)}">${esc(r.id)} · ${esc(r.status || '')}</button>` : ed ? `${x.status !== 'Lukket' ? `<button class="btn btn-sm btn-primary" data-act="samFunnSak" data-id="${esc(x.id)}">Gjør om til sak</button> ` : ''}<button class="btn btn-sm" data-act="samFunnEdit" data-id="${esc(x.id)}">Rediger</button>` : ''; })()}</td></tr>`).join('') || '<tr><td colspan="6" class="text-muted">Ingen funn.</td></tr>'}
    </tbody></table></div></section>`;
}
function samAvvik(ed) {
  const u = Sam.ui, a = curAirport(), f = u.form && u.form.kind === 'avvik' ? u.form : null, L = Sam.arr('avvik'), T = avvikTyper(a), krav = samKravAlle(a), dag = lppDay();
  const snart = d => { if (!d) return false; const t = new Date(d + 'T00:00:00'); return (t - new Date(dag + 'T00:00:00')) / 864e5 <= 60; };
  const gjeld = L.filter(x => x.status === 'Godkjent' && !avvikUtlopt(x)), ut = L.filter(avvikUtlopt), varsel = gjeld.filter(x => snart(x.to)), opp = gjeld.filter(x => x.nextCheck && x.nextCheck <= dag);
  const tx = f ? T.find(t => t.reg + '|' + t.type === f.typeKey) : null;
  const kravNavn = id => { const k = krav.find(y => y.id === id) || kravTidligere(id); return k ? k.punkt : id; };
  const form = f ? `<section class="card p-5 flex flex-col gap-3 min-w-0"><h2 class="h-display text-xl">${f.id ? 'Rediger avvik fra krav' : 'Registrer avvik fra krav'}</h2>
    <p class="text-sm">Bruk registeret når et krav ikke kan oppfylles slik det står. Myndigheten bruker ikke LuBaS. Plassen registrerer søknaden og vedtaket selv.</p>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="sm:col-span-2"><label class="label" for="avT">Hva som ikke oppfylles</label><input id="avT" class="input" data-bind="ui.samf.title" value="${esc(f.title || '')}" maxlength="300"></div>
      <div><label class="label" for="avK">Type</label><select id="avK" class="select" data-bind="ui.samf.typeKey" data-change="samAvvikType">${T.map(t => `<option value="${esc(t.reg + '|' + t.type)}" ${f.typeKey === t.reg + '|' + t.type ? 'selected' : ''}>${esc(SAM_REG[t.reg].label + ': ' + t.type)}</option>`).join('')}</select>${tx ? `<p class="text-xs text-muted mt-1">${esc(tx.hjemmel)}. ${esc(tx.hvem)}</p>` : ''}</div>
      <div><label class="label" for="avH">Hjemmel</label><input id="avH" class="input" data-bind="ui.samf.hjemmel" value="${esc(f.hjemmel || '')}" maxlength="200"></div>
      <div><label class="label" for="avE">Plass og element</label><input id="avE" class="input" data-bind="ui.samf.element" value="${esc(f.element || '')}" placeholder="F.eks. rullebane 07/25, FATO, lys" maxlength="200"></div>
      <div><label class="label" for="avS">Status</label><select id="avS" class="select" data-bind="ui.samf.status">${AVVIK_ST.map(x => `<option ${f.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="sm:col-span-2"><label class="label" for="avKr">Krav (ett eller flere)</label><select id="avKr" class="select" multiple size="5" data-change="samAvvikKrav">${krav.map(k => `<option value="${esc(k.id)}" ${(f.krav || []).includes(k.id) ? 'selected' : ''}>${esc(SAM_REG[k.regelverk].label)} · ${esc(k.punkt)} ${esc(k.tittel).slice(0, 80)}</option>`).join('')}${(f.krav || []).filter(id => !krav.some(k => k.id === id)).map(id => `<option value="${esc(id)}" selected>Tidligere punkt · ${esc(kravNavn(id))}</option>`).join('')}</select><p class="text-xs text-muted mt-1">Hold Ctrl eller Cmd for å velge flere.</p></div>
      <div class="sm:col-span-2"><label class="label" for="avB">Beskrivelse og begrunnelse</label><textarea id="avB" class="input" rows="3" data-bind="ui.samf.desc">${esc(f.desc || '')}</textarea></div>
      <div><label class="label" for="avR">Sikkerhetsvurdering (risikovurdering i SMS)</label><input id="avR" class="input" data-bind="ui.samf.risk" value="${esc(f.risk || '')}" placeholder="Nummer eller tittel på risikovurderingen" maxlength="200"></div>
      <div><label class="label" for="avC">Kompenserende tiltak</label><input id="avC" class="input" data-bind="ui.samf.tiltak" value="${esc(f.tiltak || '')}" placeholder="Legg tiltakene inn som kontroller eller oppgaver i SMS" maxlength="500"></div>
      <div><label class="label" for="avV">Myndighetens vedtak: referanse</label><input id="avV" class="input" data-bind="ui.samf.vedtakRef" value="${esc(f.vedtakRef || '')}" maxlength="200"></div>
      <div><label class="label" for="avVd">Dato for vedtaket</label><input id="avVd" type="date" class="input" data-bind="ui.samf.vedtakDato" value="${esc(f.vedtakDato || '')}"></div>
      <div class="sm:col-span-2"><label class="label" for="avVk">Vilkår og begrensninger</label><textarea id="avVk" class="input" rows="2" data-bind="ui.samf.vilkar">${esc(f.vilkar || '')}</textarea></div>
      <div><label class="label" for="avF">Gyldig fra</label><input id="avF" type="date" class="input" data-bind="ui.samf.from" value="${esc(f.from || '')}"></div>
      <div><label class="label" for="avTo">Gyldig til</label><input id="avTo" type="date" class="input" data-bind="ui.samf.to" value="${esc(f.to || '')}"></div>
      <div><label class="label" for="avO">Sjekk vilkårene på nytt</label><input id="avO" type="date" class="input" data-bind="ui.samf.nextCheck" value="${esc(f.nextCheck || '')}"></div>
      <div class="flex flex-col gap-1"><span class="label">Kunngjort</span><label class="check"><input type="checkbox" data-bind="ui.samf.ihandbok" ${f.ihandbok ? 'checked' : ''}><span>Står i flyplasshåndboken</span></label><label class="check"><input type="checkbox" data-bind="ui.samf.iaip" ${f.iaip ? 'checked' : ''}><span>Står i AIP</span></label></div>
    </div>
    <div class="flex gap-2"><button class="btn btn-primary" data-act="samAvvikSave">Lagre avviket</button><button class="btn" data-act="samFormCancel">Avbryt</button></div></section>` : '';
  const st = x => avvikUtlopt(x) ? chipT('Utløpt', 'bad') : chipT(x.status, x.status === 'Godkjent' ? 'ok' : ['Avslått'].includes(x.status) ? 'bad' : ['Lukket', 'Trukket'].includes(x.status) ? '' : 'warn');
  return `${form}<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Avvik fra krav (${gjeld.length} gjeldende)</h2>${ed && !f ? '<button class="btn btn-primary" data-act="samAvvikNew">Registrer avvik</button>' : ''}</div>
    ${ut.length ? `<p class="text-sm" style="color:rgb(var(--bad))">${ut.length} avvik er utløpt. Kravet regnes som ikke oppfylt til et nytt vedtak er registrert.</p>` : ''}
    ${varsel.length ? `<p class="text-sm" style="color:rgb(var(--warn))">${varsel.length} avvik løper ut innen 60 dager.</p>` : ''}
    ${opp.length ? `<p class="text-sm" style="color:rgb(var(--warn))">${opp.length} avvik skal ha vilkårene sjekket på nytt.</p>` : ''}
    <p class="text-xs text-muted">Typene følger regelverkene plassen har. Sikkerhetsvurdering kreves for alle typer.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Avvik</th><th>Type</th><th>Krav</th><th>Vedtak</th><th>Gyldig til</th><th>Status</th><th></th></tr></thead><tbody>
    ${L.map(x => `<tr><td style="min-width:220px"><b>${esc(x.title)}</b>${x.element ? `<div class="text-xs text-muted">${esc(x.element)}</div>` : ''}${x.vilkar ? `<div class="text-xs">Vilkår: ${esc(x.vilkar)}</div>` : ''}</td>
      <td class="text-sm">${esc(x.type || '')}<div class="text-xs text-muted">${esc(x.hjemmel || '')}</div></td>
      <td class="font-mono text-xs">${(x.krav || []).map(k => esc(kravNavn(k))).join('<br>') || '–'}</td>
      <td class="text-sm">${x.vedtakRef ? esc(x.vedtakRef) + (x.vedtakDato ? `<div class="text-xs text-muted">${esc(x.vedtakDato)}</div>` : '') : '–'}</td>
      <td class="font-mono text-xs">${esc(x.to || '–')}</td><td>${st(x)}</td>
      <td>${ed ? `<button class="btn btn-sm" data-act="samAvvikEdit" data-id="${esc(x.id)}">Rediger</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="text-muted">Ingen avvik registrert.</td></tr>'}
    </tbody></table></div></section>`;
}
function samProgram(ed) {
  const u = Sam.ui, f = u.form && u.form.kind === 'program' ? u.form : null, L = Sam.arr('program').slice().sort((p, q) => String(p.date).localeCompare(String(q.date)));
  const form = f ? `<section class="card p-5 flex flex-col gap-3 min-w-0"><h2 class="h-display text-xl">${f.id ? 'Rediger revisjon' : 'Planlegg revisjon'}</h2>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="sm:col-span-2"><label class="label" for="spA">Område eller krav</label><input id="spA" class="input" data-bind="ui.samf.area" value="${esc(f.area || '')}" placeholder="F.eks. ADR.OPS.B (drift) eller SMS"></div>
      <div><label class="label" for="spD">Dato</label><input id="spD" type="date" class="input" data-bind="ui.samf.date" value="${esc(f.date || '')}"></div>
      <div><label class="label" for="spS">Status</label><select id="spS" class="select" data-bind="ui.samf.status">${['Planlagt', 'Gjennomført', 'Utsatt'].map(x => `<option ${f.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div><label class="label" for="spW">Revisor</label><input id="spW" class="input" data-bind="ui.samf.who" value="${esc(f.who || '')}" placeholder="Uavhengig av området som revideres"></div>
      <div><label class="label" for="spN">Merknad</label><input id="spN" class="input" data-bind="ui.samf.note" value="${esc(f.note || '')}"></div>
    </div>
    <div class="flex gap-2"><button class="btn btn-primary" data-act="samProgSave">Lagre</button><button class="btn" data-act="samFormCancel">Avbryt</button></div></section>` : '';
  const R = SamRev.revs().slice().sort((p, q) => String(q.date || '').localeCompare(String(p.date || ''))), pers = id => Sam.person(id) || '';
  const tgt = v => { const t = v.target || {}; return t.kind === 'dept' ? 'Avdeling' : t.kind === 'area' ? 'Fagområde' : 'Hele SMS'; };
  const fc = v => { const F = v.findings || []; return `${F.filter(x => x.kind === 'Avvik').length} avvik · ${F.filter(x => x.kind !== 'Avvik').length} observasjoner`; };
  const ny = `<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Revisjonsprogram (${R.length})</h2>${ed ? '<button class="btn btn-primary" data-act="samRevGo">Planlegg revisjon</button>' : ''}</div>
    <p class="text-xs text-muted">Revisjonene planlegges og gjennomføres under Revisjoner. ${profileOf(curAirport()).easa ? 'Alle krav skal revideres innenfor syklusen landingsplassen har avtalt med Luftfartstilsynet (AMC1 ADR.OR.D.005(b)(11)). ' : ''}Revisor skal være uavhengig av det som revideres, og serveren sjekker det.${Bevis.sms ? '' : ' Henter revisjonene …'}</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Dato</th><th>Revisjon</th><th>Hva revideres</th><th>Revisjonsleder</th><th>Funn</th><th>Status</th></tr></thead><tbody>
    ${R.map(v => `<tr><td class="font-mono text-xs">${esc(v.date ? fmtDate(v.date) : '')}</td><td><button class="link" data-act="bevisOpen" data-t="rev" data-id="${esc(v.id)}">${esc(v.id)}</button> ${esc(v.name || '')}<div class="text-xs text-muted">${esc(v.type || '')}</div></td><td class="text-sm">${esc(tgt(v))}</td><td class="text-sm">${esc(pers(v.lead) || v.leadText || '–')}</td><td class="text-xs">${esc(fc(v))}</td><td>${chipT(v.status || '', v.status === 'Gjennomført' ? 'ok' : v.status === 'Planlagt' && v.date && v.date < lppDay() ? 'bad' : 'warn')}</td></tr>`).join('') || '<tr><td colspan="6" class="text-muted">Ingen revisjoner ennå.</td></tr>'}
    </tbody></table></div></section>`;
  if (!L.length) return ny;
  return `${ny}${form}<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Revisjonsprogram ført her før 1.24.0</h2></div>
    <p class="text-xs text-muted">Beholdt slik det var. Nye revisjoner planlegges under Revisjoner.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Dato</th><th>Område</th><th>Revisor</th><th>Status</th><th></th></tr></thead><tbody>
    ${L.map(x => `<tr><td class="font-mono text-xs">${esc(x.date || '')}</td><td>${esc(x.area)}${x.note ? `<div class="text-xs text-muted">${esc(x.note)}</div>` : ''}</td><td>${esc(x.who || '')}</td><td>${chipT(x.status, x.status === 'Gjennomført' ? 'ok' : x.status === 'Planlagt' && x.date && x.date < lppDay() ? 'bad' : 'warn')}</td><td>${ed ? `<button class="btn btn-sm" data-act="samProgEdit" data-id="${esc(x.id)}">Rediger</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="text-muted">Ingen revisjoner planlagt.</td></tr>'}
    </tbody></table></div></section>`;
}
function samRoller(ed) {
  const c = Sam.combos || { breaches: [] }, V = new Map(Sam.arr('vilkar').map(x => [x.id, x]));
  const L = c.breaches || [];
  return `<section class="card p-5 flex flex-col gap-3 min-w-0"><h2 class="h-display text-xl">Rollekombinasjoner</h2>
    <p class="text-sm">Én person kan ha flere roller. Portalen stopper kombinasjoner som ikke er tillatt. Kombinasjoner med vilkår vises her. Bekreft at vilkåret er vurdert og oppfylt, og før opp hvor det er dokumentert. Grunnlag: ADR.OR.D.015 og AMC til ADR.OR.D.005(b)(11).</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Person</th><th>Roller</th><th>Vilkår</th><th>Vurdering</th></tr></thead><tbody>
    ${L.map(b => { const id = b.regel + ':' + b.person, v = V.get(id) || {}; return `<tr><td><b>${esc(Sam.person(b.person))}</b></td><td class="text-xs font-mono">${esc((b.roller || []).join(' + '))}</td>
      <td class="text-sm" style="min-width:240px">${b.stopp ? chipT('Ikke tillatt', 'bad') + ' ' : ''}${esc(b.tekst)}<div class="text-xs text-muted">${esc(b.henvisning || '')}</div></td>
      <td style="min-width:220px">${v.ok ? `${chipT('Vurdert og oppfylt', 'ok')}<div class="text-xs text-muted mt-1">${esc(v.note || '')} · ${esc(v.by || '')} ${esc(String(v.at || '').slice(0, 10))}</div>` : ed && !b.stopp ? `<input class="input text-sm" id="vk-${esc(id)}" placeholder="Hvor vurderingen er dokumentert"><button class="btn btn-sm mt-1" data-act="samVilkar" data-id="${esc(id)}">Bekreft vilkår</button>` : chipT('Ikke vurdert', 'warn')}</td></tr>`; }).join('') || '<tr><td colspan="4" class="text-muted">Ingen kombinasjoner med vilkår på landingsplassen.</td></tr>'}
    </tbody></table></div></section>`;
}
function samLt(ed) {
  const u = Sam.ui, f = u.form && u.form.kind === 'lt' ? u.form : null, L = Sam.lt || [], sm = Sam.isSm() && !S.role.readOnly;
  const auths = authFor(curAirport());
  const form = f ? `<section class="card p-5 flex flex-col gap-3 min-w-0"><h2 class="h-display text-xl">Registrer rapport til myndigheten</h2>
    <p class="text-sm">Selve rapporten sendes på den måten myndigheten krever. Her registreres det som er sendt, så det kan følges opp.</p>
    <div class="grid gap-3 sm:grid-cols-2">
      ${auths.length > 1 ? `<div class="sm:col-span-2"><label class="label" for="slA">Myndighet</label><select id="slA" class="select" data-change="samLtAuth">${auths.map(k => `<option value="${k}" ${f.auth === k ? 'selected' : ''}>${esc(AUTH_NAME[k])}</option>`).join('')}</select></div>` : ''}
      <div class="sm:col-span-2"><label class="label" for="slT">Tittel</label><input id="slT" class="input" data-bind="ui.samf.title" value="${esc(f.title || '')}" maxlength="300"></div>
      <div><label class="label" for="slK">Type</label><select id="slK" class="select" data-bind="ui.samf.kind2">${authKinds(f.auth).map(x => `<option ${f.kind2 === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      <div><label class="label" for="slR">Sak i SMS (valgfritt)</label><input id="slR" class="input font-mono" data-bind="ui.samf.reportId" value="${esc(f.reportId || '')}" placeholder="F.eks. SAK-2026-014"></div>
      ${ltHendelse(f.kind2) ? `<div><label class="label" for="slH">Når ble dere kjent med hendelsen?</label><input id="slH" type="datetime-local" class="input" data-bind="ui.samf.kjent" value="${esc(f.kjent || '')}"><p class="text-xs text-muted mt-1">Rapporten skal sendes innen 72 timer${profileOf(curAirport()).easa ? ' (ADR.OR.C.030(d)(1))' : ' ((EU) 376/2014 artikkel 4)'}.${f.kjent ? ' Frist: ' + esc(ltFristTxt(ltFrist(f))) + '.' : ''}</p></div>` : ''}
      <div><label class="label" for="slC">Kanal</label><select id="slC" class="select" data-bind="ui.samf.kanal">${LT_KANAL.map(x => `<option ${f.kanal === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      <div><label class="label" for="slD">Sendt dato</label><input id="slD" type="date" class="input" data-bind="ui.samf.ltDate" value="${esc(f.ltDate || '')}"></div>
      <div><label class="label" for="slF">Svarfrist eller oppfølging</label><input id="slF" type="date" class="input" data-bind="ui.samf.ltDue" value="${esc(f.ltDue || '')}"></div>
      <div><label class="label" for="slL">Referanse hos myndigheten</label><input id="slL" class="input" data-bind="ui.samf.ltRef" value="${esc(f.ltRef || '')}"></div>
      <div><label class="label" for="slQ">Kvittering</label><input id="slQ" class="input" data-bind="ui.samf.kvittering" value="${esc(f.kvittering || '')}" placeholder="F.eks. kvitteringsnummer eller e-post med bekreftelse"></div>
      <div><label class="label" for="slN">Merknad</label><input id="slN" class="input" data-bind="ui.samf.note" value="${esc(f.note || '')}"></div>
    </div>
    <div class="flex gap-2"><button class="btn btn-primary" data-act="samLtSave">Registrer</button><button class="btn" data-act="samFormCancel">Avbryt</button></div></section>` : '';
  return `${form}<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Til myndigheten</h2>${sm && !f ? '<button class="btn btn-primary" data-act="samLtNew">Registrer rapport</button>' : ''}</div>
    <p class="text-xs text-muted">${[auths.includes('MIL') ? 'Militær luftfartsmyndighet: varsel, endringer og årsrapport etter forskriften § 16.' : '', auths.includes('LT') ? (profileOf(curAirport()).easa ? 'Luftfartstilsynet: hendelser etter ADR.OR.C.030. Endringer som krever forhåndsgodkjenning, skal godkjennes før de gjennomføres (ADR.OR.B.040).' : 'Luftfartstilsynet: hendelser etter (EU) 376/2014. Endringer meldes Luftfartstilsynet.') : ''].filter(Boolean).join(' ')} Alt som sendes til myndigheten, registreres her. Safety Manager registrerer.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Rapport</th><th>Sendt</th><th>Referanse og kvittering</th><th>Frist</th><th>Status</th><th></th></tr></thead><tbody>
    ${L.map(x => `<tr><td style="min-width:220px"><b>${esc(x.title || '')}</b><div class="text-xs text-muted">${esc([auths.length > 1 || x.authority === 'MIL' ? AUTH_NAME[x.authority] || '' : '', x.kind || ''].filter(Boolean).join(' · '))}${x.reportId ? ' · ' + esc(x.reportId) : ''}</div></td><td class="text-xs"><span class="font-mono">${esc(x.ltDate || String(x.sentAt || '').slice(0, 10))}</span>${ltSent(x) ? ` ${chipT('Etter 72 timer', 'bad')}` : ''}<div class="text-muted">${esc([x.kanal, x.sentBy ? 'registrert av ' + x.sentBy : ''].filter(Boolean).join(' · '))}</div></td><td class="text-sm">${esc(x.ltRef || '–')}${x.kvittering ? `<div class="text-xs text-muted">Kvittering: ${esc(x.kvittering)}</div>` : x.status !== 'lukket' && sm ? `<div class="flex gap-1 mt-1"><input id="kv-${esc(x.id)}" class="input" style="max-width:14rem" aria-label="Kvittering for ${esc(x.title || '')}" placeholder="Kvittering"><button class="btn btn-sm" data-act="samLtKv" data-id="${esc(x.id)}">Lagre</button></div>` : ''}</td>
      <td class="font-mono text-xs">${ltFrist(x) ? `<div>72 t: ${esc(ltFristTxt(ltFrist(x)))}</div>` : ''}${x.ltDue ? `<span ${x.status !== 'lukket' && x.ltDue < lppDay() ? 'style="color:rgb(var(--bad))"' : ''}>${esc(x.ltDue)}</span>` : '–'}</td>
      <td>${chipT(x.status === 'lukket' ? 'Lukket' : 'Rapportert', x.status === 'lukket' ? 'ok' : 'warn')}</td><td>${sm && x.status !== 'lukket' ? `<button class="btn btn-sm" data-act="samLtClose" data-id="${esc(x.id)}">Lukk</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="text-muted">Ingen rapporter registrert.</td></tr>'}
    </tbody></table></div></section>`;
}
Object.assign(Actions, {
  samUtenBevis() { Sam.ui.ub = !Sam.ui.ub; renderMain(); },
  bevisPick(el) { if (!Sam.canEdit()) return; S.ui.modal = { kind: 'bevis', krav: el.dataset.id, t: 'doc', q: '' }; renderModal(); Bevis.load(Sam.aid, true); },
  bevisT(el) { const m = S.ui.modal; if (!m || m.kind !== 'bevis') return; m.t = el.dataset.v; m.q = ''; renderModal(); },
  async bevisAdd(el) {
    const m = S.ui.modal; if (!m || m.kind !== 'bevis' || !Sam.canEdit()) return;
    const L = Sam.arr('vurd'), i = L.findIndex(y => y.id === m.krav), x = { ...(i >= 0 ? L[i] : { id: m.krav, status: '' }) };
    const B = Array.isArray(x.bevis) ? [...x.bevis] : []; if (B.some(b => b.t === m.t && b.id === el.dataset.id)) return;
    if (B.length >= 50) return Toast.warn('Et krav kan ha høyst 50 bevis.');
    B.push({ t: m.t, id: el.dataset.id }); Object.assign(x, { bevis: B }, Sam.stamp()); if (i >= 0) L[i] = x; else L.push(x);
    await Sam.save('Beviset er koblet til kravet.'); renderModal();
  },
  async bevisRm(el) {
    if (!Sam.canEdit()) return; const L = Sam.arr('vurd'), i = L.findIndex(y => y.id === el.dataset.krav); if (i < 0) return;
    const x = { ...L[i], bevis: (L[i].bevis || []).filter(b => !(b.t === el.dataset.t && b.id === el.dataset.id)), ...Sam.stamp() }; L[i] = x;
    await Sam.save('Koblingen er fjernet.');
  },
  bevisOpen(el) {
    const t = el.dataset.t, id = el.dataset.id;
    if (!Bevis.find({ t, id })) return Toast.warn('Beviset finnes ikke lenger, eller du har ikke tilgang til det.');
    if (t === 'doc') { S.ui.ads = S.ui.ads || { q: '', type: '', dept: '', open: null, form: null, confirm: null }; S.ui.ads.open = id; return go('adm'); }
    SmsHost.pendingOpen = t + ':' + id; go('sms');
  },
  samRapport() {
    const html = samRapportHtml(), f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => f.remove(), 60000); } };
    document.body.appendChild(f); f.srcdoc = html;
  },
  /* 1.31.0: tilsynsmappen lages i SMS (Rapporter), der organisasjon, fareregister, kompetanse, ledelsens gjennomgang og mål ligger. */
  samMappe() { SmsHost.pendingOpen = 'mappe:print'; SmsHost.view = 'produkter'; go('sms'); },
  samRapportLast() { const a = curAirport(); offerDownload(fsName(`Revisjonsrapport ${a.name} ${lppDay()}`) + '.html', samRapportHtml(), 'text/html'); },
  samTab(el) { Sam.ui.tab = el.dataset.v; Sam.ui.form = null; renderMain(); },
  samFilter(el) { const v = el.dataset.v; if (Sam.ui.stOn && Sam.ui.st === v) { Sam.ui.stOn = false; Sam.ui.st = ''; } else { Sam.ui.stOn = true; Sam.ui.st = v; } renderMain(); },
  samFormCancel() { Sam.ui.form = null; renderMain(); },
  /* 1.24.0: én revisjonsmodul (SamRev). */
  samRevGo() { const w = SmsHost.win(); SmsHost.view = 'revisjoner'; go('sms'); if (w && w.LPP_go && S.view === 'sms') w.LPP_go('revisjoner'); },
  samSakOpen(el) { SmsHost.pendingOpen = 'report:' + el.dataset.id; go('sms'); },
  async samRevAm(el) { if (!Sam.canEdit()) return; const L = Sam.arr('amRap'); if (L.some(x => x.id === el.dataset.id)) return; L.push({ id: el.dataset.id, ...Sam.stamp() }); await Sam.save('Markert som rapportert til ' + samLeder(curAirport()) + '.'); },
  samFunnSak(el) {
    if (!Sam.canEdit()) return; const x = Sam.arr('funn').find(y => y.id === el.dataset.id); if (!x) return;
    const k = samKravAlle(curAirport()).find(y => y.id === x.punkt) || kravTidligere(x.punkt);
    SmsHost.pendingOpen = 'samfunn:' + encodeURIComponent(JSON.stringify({ id: x.id, title: x.title || '', note: x.note || '', krav: k && !kravTidligere(x.punkt) ? x.punkt : '', punkt: k ? k.punkt : '' })); go('sms');
  },
  samFunnNew() { Sam.ui.form = { kind: 'funn', title: '', punkt: '', level: 'Avvik', status: 'Åpen', due: '', note: '' }; S.ui.samf = Sam.ui.form; renderMain(); },
  samFunnEdit(el) { const x = Sam.arr('funn').find(y => y.id === el.dataset.id); if (!x) return; Sam.ui.form = { kind: 'funn', ...clone(x) }; S.ui.samf = Sam.ui.form; renderMain(); },
  async samFunnSave() { const f = Sam.ui.form; if (!String(f.title || '').trim()) return Toast.warn('Beskriv funnet.'); const L = Sam.arr('funn'), { kind, ...rest } = f;
    if (f.id) { const i = L.findIndex(y => y.id === f.id); if (i >= 0) L[i] = { ...L[i], ...rest, title: f.title.trim() }; } else L.unshift({ ...rest, id: uid('funn'), title: f.title.trim(), ...Sam.stamp() });
    Sam.ui.form = null; await Sam.save('Funnet er lagret.'); },
  async samFunnAm(el) { const x = Sam.arr('funn').find(y => y.id === el.dataset.id); if (!x) return; x.amAt = lppStamp(); x.amBy = (ME() || {}).name || ''; await Sam.save('Markert som rapportert til ' + samLeder(curAirport()) + '.'); },
  samReg(el) { Sam.ui.reg = el.dataset.v; renderMain(); },
  samAvvikNew() { const t = avvikTyper(curAirport())[0] || {}; Sam.ui.form = { kind: 'avvik', title: '', typeKey: t.reg + '|' + t.type, hjemmel: t.hjemmel || '', element: '', status: 'Utkast', krav: [], desc: '', risk: '', tiltak: '', vedtakRef: '', vedtakDato: '', vilkar: '', from: '', to: '', nextCheck: '', ihandbok: false, iaip: false }; S.ui.samf = Sam.ui.form; renderMain(); },
  samAvvikEdit(el) { const x = Sam.arr('avvik').find(y => y.id === el.dataset.id); if (!x) return; Sam.ui.form = { kind: 'avvik', ...clone(x), typeKey: x.reg + '|' + x.type }; S.ui.samf = Sam.ui.form; renderMain(); },
  async samAvvikSave() { const f = Sam.ui.form;
    if (!String(f.title || '').trim()) return Toast.warn('Beskriv hva som ikke oppfylles.');
    if (!(f.krav || []).length) return Toast.warn('Velg minst ett krav.');
    if (!String(f.risk || '').trim()) return Toast.warn('Før opp sikkerhetsvurderingen. Den kreves for alle typer avvik.');
    if (f.status === 'Godkjent' && (!String(f.vedtakRef || '').trim() || !f.vedtakDato)) return Toast.warn('Før opp referanse og dato for vedtaket før avviket settes som godkjent.');
    if (f.from && f.to && f.to < f.from) return Toast.warn('«Gyldig til» er før «Gyldig fra».');
    const [reg, ...tt] = String(f.typeKey || '').split('|'), L = Sam.arr('avvik'), { kind, typeKey, ...rest } = f, x = { ...rest, reg, type: tt.join('|'), title: f.title.trim() };
    if (f.id) { const i = L.findIndex(y => y.id === f.id); if (i >= 0) L[i] = { ...L[i], ...x, endret: Sam.stamp() }; } else L.unshift({ ...x, id: uid('avvik'), ...Sam.stamp() });
    Sam.ui.form = null; await Sam.save('Avviket er lagret.'); },
  samProgNew() { Sam.ui.form = { kind: 'program', area: '', date: '', status: 'Planlagt', who: '', note: '' }; S.ui.samf = Sam.ui.form; renderMain(); },
  samProgEdit(el) { const x = Sam.arr('program').find(y => y.id === el.dataset.id); if (!x) return; Sam.ui.form = { kind: 'program', ...clone(x) }; S.ui.samf = Sam.ui.form; renderMain(); },
  async samProgSave() { const f = Sam.ui.form; if (!String(f.area || '').trim() || !f.date) return Toast.warn('Fyll ut område og dato.'); const L = Sam.arr('program'), { kind, ...rest } = f;
    if (f.id) { const i = L.findIndex(y => y.id === f.id); if (i >= 0) L[i] = { ...L[i], ...rest }; } else L.push({ ...rest, id: uid('rev'), ...Sam.stamp() });
    Sam.ui.form = null; await Sam.save('Revisjonsprogrammet er lagret.'); },
  async samVilkar(el) { const id = el.dataset.id, inp = document.getElementById('vk-' + id), note = inp ? inp.value.trim() : ''; if (!note) return Toast.warn('Før opp hvor vurderingen er dokumentert.');
    const L = Sam.arr('vilkar'), i = L.findIndex(y => y.id === id), x = { id, ok: true, note, ...Sam.stamp() }; if (i >= 0) L[i] = x; else L.push(x); await Sam.save('Vilkåret er bekreftet.'); },
  samLtNew() { const au = authFor(curAirport())[0] || 'LT'; Sam.ui.form = { kind: 'lt', auth: au, title: '', kind2: authKinds(au)[0], reportId: '', kjent: '', kanal: LT_KANAL[0], ltDate: lppDay(), ltDue: '', ltRef: '', kvittering: '', note: '' }; S.ui.samf = Sam.ui.form; renderMain(); },
  async samLtSave() { const f = Sam.ui.form; if (!String(f.title || '').trim()) return Toast.warn('Skriv en tittel.');
    if (ltHendelse(f.kind2) && !f.kjent) return Toast.warn('Før opp når dere ble kjent med hendelsen. Fristen på 72 timer regnes fra da.');
    if (!f.ltDate) return Toast.warn('Før opp når rapporten ble sendt.');
    try { await Store.b.ltAdd({ airportId: Sam.aid, authority: f.auth || 'LT', title: f.title.trim(), kind: f.kind2, reportId: f.reportId.trim(), kjent: ltHendelse(f.kind2) ? f.kjent : '', kanal: f.kanal || '', ltDate: f.ltDate, ltDue: f.ltDue, ltRef: f.ltRef.trim(), kvittering: String(f.kvittering || '').trim(), note: f.note.trim() }); Sam.ui.form = null; Toast.ok('Rapporten er registrert.'); await Sam.load(Sam.aid, true); }
    catch (e) { Toast.err(dbMsg(e)); } },
  async samLtKv(el) { const inp = document.getElementById('kv-' + el.dataset.id), v = inp ? inp.value.trim() : ''; if (!v) return Toast.warn('Skriv kvitteringen først.');
    try { await Store.b.ltSet(el.dataset.id, { kvittering: v, updatedAt: nowIso() }, { what: 'Kvittering ført', text: v }); await Sam.load(Sam.aid, true); Toast.ok('Kvitteringen er lagret.'); } catch (e) { Toast.err(dbMsg(e)); } },
  async samLtClose(el) { try { await Store.b.ltSet(el.dataset.id, { status: 'lukket', updatedAt: nowIso() }, { what: 'Lukket av landingsplassen' }); await Sam.load(Sam.aid, true); Toast.ok('Rapporten er lukket.'); } catch (e) { Toast.err(dbMsg(e)); } }
});
Object.assign(Changes, {
  samLtAuth(el) { const f = Sam.ui.form; if (!f || !AUTH_NAME[el.value]) return; f.auth = el.value; f.kind2 = authKinds(f.auth)[0]; renderMain(); },
  async samSt(el) { const L = Sam.arr('vurd'), id = el.dataset.id, i = L.findIndex(y => y.id === id), x = { ...(i >= 0 ? L[i] : { id }), status: el.value, ...Sam.stamp() }; if (i >= 0) L[i] = x; else L.push(x); await Sam.save(); },
  async samNote(el) { const L = Sam.arr('vurd'), id = el.dataset.id, i = L.findIndex(y => y.id === id), x = { ...(i >= 0 ? L[i] : { id, status: '' }), note: el.value.trim(), ...Sam.stamp() }; if (i >= 0) L[i] = x; else L.push(x); await Sam.save(); }
});
Object.assign(Changes, {
  samAvvikType(el) { const f = Sam.ui.form; if (!f) return; const t = avvikTyper(curAirport()).find(x => x.reg + '|' + x.type === el.value); f.typeKey = el.value; if (t) f.hjemmel = t.hjemmel; renderMain(); },
  samAvvikKrav(el) { const f = Sam.ui.form; if (f) f.krav = [...el.selectedOptions].map(o => o.value); }
});
Inputs.bevisQ = el => { const m = S.ui.modal; if (!m || m.kind !== 'bevis') return; m.q = el.value; const pos = el.selectionStart; renderModal(); const t = document.querySelector('[data-input="bevisQ"]'); if (t) { t.focus(); t.setSelectionRange(pos, pos); } };
Inputs.samSearch = el => { Sam.ui.q = el.value; const pos = el.selectionStart; renderMain(); const t = document.querySelector('[data-input="samSearch"]'); if (t) { t.focus(); t.setSelectionRange(pos, pos); } };
MODULES.push({ id: 'samsvar', short: 'SMS', name: 'SMS – Samsvarsovervåking', status: 'aktiv', inSms: true, desc: 'Samsvarsovervåking med kravregister for hvert regelverk plassen har, og avvik fra krav.' });
ROUTES.samsvar = { group: 'client', label: 'SMS – Samsvarsovervåking' };
MOD_CLS.samsvar = 'm-sms'; ROUTE_MOD.samsvar = 'sms';

/* ---- Min kalender (fra 1.4.0): egne frister fra alle plassene brukeren har. Serveren leser bare plasser brukeren har tilgang til.
   Driftsadministrator har ingen kalender. Fristene fra plassprofilen (konsesjon, godkjenning, flyplassrapport) vises for Safety Manager og landingsplassjef. */
const MinKal = { mnd: '', data: null, mndHentet: '', loading: false, err: '' };
const minKalPaa = () => !!SERVER && !S.role.canAdmin && airportList().length > 1;
async function minKalLast(ym) {
  const [y, m] = ym.split('-').map(Number), til = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  MinKal.loading = true; MinKal.err = '';
  try { MinKal.data = await Api.call('myCalendar', { from: ym + '-01', to: til }); MinKal.mndHentet = ym; }
  catch (e) { MinKal.err = 'Kalenderen kunne ikke hentes: ' + dbMsg(e); MinKal.data = null; }
  MinKal.loading = false; if (S.view === 'kalender') renderMain();
}
function viewMinKalender() {
  if (!minKalPaa()) return viewHub();
  const ym = MinKal.mnd || lppDay().slice(0, 7), [y, mo] = ym.split('-').map(Number);
  if (MinKal.mndHentet !== ym && !MinKal.loading) setTimeout(() => minKalLast(ym), 0);
  const MN = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
  const skift = n => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const me = ME(), lederPaa = a => !!me && ['smgr', 'lpsjef'].some(f => funcsOn(me, a.id).includes(f)), leder = airportList().some(lederPaa);
  const profil = leder ? airportList().filter(lederPaa).flatMap(a => plassFrister(a).map(x => ({ ...x, aid: a.id, site: a.name, open: '' }))) : [];
  const L = [...(MinKal.mndHentet === ym ? MinKal.data || [] : []), ...profil].filter(x => String(x.date).slice(0, 7) === ym).sort((a, b) => a.date.localeCompare(b.date) || String(a.site).localeCompare(String(b.site), 'nb'));
  const tone = t => t === 'crit' ? 'bad' : t === 'warn' ? 'warn' : '';
  const nav = `<div class="flex flex-wrap gap-2"><button type="button" class="btn btn-sm" data-act="minKalMnd" data-v="${skift(-1)}">Vis ${MN[(mo + 10) % 12]}</button><button type="button" class="btn btn-sm" data-act="minKalMnd" data-v="${lppDay().slice(0, 7)}">Vis denne måneden</button><button type="button" class="btn btn-sm" data-act="minKalMnd" data-v="${skift(1)}">Vis ${MN[mo % 12]}</button></div>`;
  const body = MinKal.err ? `<p>${esc(MinKal.err)}</p>` : MinKal.loading && MinKal.mndHentet !== ym ? '<p class="text-muted">Henter …</p>'
    : `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Dato</th><th>Landingsplass</th><th>Type</th><th>Hva</th><th><span class="sr-only">Handling</span></th></tr></thead><tbody>${L.map(x => `<tr><td class="font-mono text-xs" style="white-space:nowrap">${tone(x.tone) ? chipT(fmtDate(x.date), tone(x.tone)) : esc(fmtDate(x.date))}</td><td>${esc(x.site || '')}</td><td class="text-sm">${esc(x.kind)}</td><td>${esc(x.text)}</td><td><button type="button" class="btn btn-sm" data-act="hubOpen" data-id="${esc(x.aid)}">Åpne plassen</button></td></tr>`).join('') || '<tr><td colspan="5" class="text-muted">Ingen frister denne måneden.</td></tr>'}</tbody></table></div>`;
  return `${head('LuBaS-portalen', 'Min kalender', `Dine frister for ${MN[mo - 1]} ${y} fra alle landingsplassene dine: tiltak, oppgaver, møter, kontroller, revisjoner, revurderinger og endringer.${leder ? ' Fristene for konsesjon, godkjenning og flyplassrapport er med.' : ''} Kalenderen på hver plass viser resten.`, '')}
  <section class="card p-5 flex flex-col gap-3 min-w-0">${nav}${body}</section>`;
}
Object.assign(Actions, { minKalMnd(el) { MinKal.mnd = el.dataset.v; renderMain(); } });
ROUTES.kalender = { group: 'client', label: 'Min kalender' };

/* ---- Om portalen og endringslogg for nettversjonen ---- */
const WEB_CHANGELOG = [{ v: 'LuBaS 1.117.0 (testfase)', date: '16.12.2026', items: [
  'Ansvarlig i kontrollene fra regelverket er koblet til rollen på plassen fra første dag. Oppstarten varsler ikke lenger om ansvarsfelt i fritekst.',
  'Tallet ved Min oversikt er rødt bare når noe er over frist. Ellers er det nøytralt.',
  'Skjemaet for en militær kunde ber ikke lenger om bekreftelse om skjerming. En bekreftelse som allerede er lagret, blir stående.'] },
{ v: 'LuBaS 1.116.0 (testfase)', date: '15.12.2026', items: [
  'Ledelse uten rolle på plassen leser alle saker, men endrer bare det som er tildelt. Skriving i SMS krever en rolle.',
  'Endrer en administrator e-posten til en annen bruker, sendes en kode til den nye adressen. Adressen endres først når brukeren har skrevet inn koden under Min profil.',
  'Brukere slettes ikke lenger. En person som har sluttet, deaktiveres og anonymiseres, og historikken blir stående.',
  'Portalen ser etter nye data hvert 20. sekund, og med en gang fanen vises igjen.'] },
{ v: 'LuBaS 1.115.0 (testfase)', date: '15.12.2026', items: [
  'Master Admin heter nå Driftsadministrator. Det er EitlandGruppen, som drifter LuBaS og ikke ser innholdet på landingsplassene.',
  'Nytt tilgangsnivå: Top-administrator. Kundens øverste administrator oppretter brukere og gir roller på alle kundens landingsplasser, uten å se innholdet i SMS.',
  'Versjonsnummeret nederst i menyen viser riktig versjon.'] },
{ v: 'LuBaS 1.114.0 (testfase)', date: '14.12.2026', items: [
  'SMS tas i bruk på en ny landingsplass av Safety Manager, ledelsen eller Administrator. En vanlig bruker kan ikke lagre i SMS før det er tatt i bruk.',
  'To brukere kan ikke ha samme navn. Det gjelder når brukeren endrer navnet sitt under Min profil, og når Administrator endrer navnet. Navn som er like fra før, får stå.'] },
{ v: 'LuBaS 1.113.0 (testfase)', date: '14.12.2026', items: [
  'Tidligere militære punkter i samsvarsovervåkingen vises uten tekst fra Luftforsvarets bestemmelser. Vurderingene mot dem står som før.',
  'Rollen «Ferdsel på flyoperative flater» på EASA-plass viser til ADR.OPS.B.024 og ADR.OPS.B.027. Før stod ADR.OPS.B.025, som ikke finnes i regelverket.',
  'Testene kjøres riktig også på en fersk kopi av koden.'] },
{ v: 'LuBaS 1.112.0 (testfase)', date: '14.12.2026', items: [
  'Nye roller på EASA-plasser: leder for operative tjenester, leder for vedlikehold og opplæringsleder. Hver rolle har egen meny med sine oppgaver.',
  'Nye roller på BSL-plasser: leder for plasstjenesten, leder for elektrotjenesten og leder for brann og redning. EASA-plasser kan velge dem som egne roller.',
  'Den som har en rolle, får oppgavene til rollen automatisk. Rollen trenger ikke settes som særskilt ansvar i en avdeling i tillegg.',
  'Opplæringslederen styrer opplæringen sammen med Safety Manager.',
  'Tilsynsmappen og organisasjonsoversikten viser de nye rollene.',
  'Full SMS-meny og «Se alle saker» fases ut. De gis ikke på nytt. Administrator ser hvem som har dem, gir dem en rolle og fjerner tilgangen. Ingen data slettes.'
] }, { v: 'LuBaS 1.111.0 (testfase)', date: '14.12.2026', items: [
  'Ny rollemodell: Administrator er en egen fullmakt på plassen. Administrator oppretter brukere, gir roller og styrer avdelinger, fagområder og stedfortredere. Alle som var Safety Manager, har fått fullmakten, så ingen har mistet noe.',
  'Safety Manager har bare SMS-oppgavene, med mindre personen også er Administrator. Frister, eskalering og indikatorer ligger under Styring → SMS-oppsett.',
  'Menyen følger rollen. Landingsplassjef, ansvarlig leder, leder for samsvarsovervåking og avdelingsleder ser sidene for sine oppgaver. Ledelse uten rolle ser hele SMS.',
  'En avdelingsleder endrer bare medlemmer og roller i sin egen avdeling. Serveren stopper endringer i andre avdelinger.',
  'Bare Driftsadministrator og Administrator oppretter brukere.'] },
{ v: 'LuBaS 1.110.0 (testfase)', date: '14.12.2026', items: [
  'Nytt register: Utstyr under Kontroller. Utstyr, anlegg og installasjoner får hyppighet, neste kontroll, ansvarlig og status. Kontrollene av utstyret kan ikke endres eller slettes.',
  'Utstyr som er forfalt for kontroll eller ute av drift, gir en oppgave til den ansvarlige på Min oversikt.',
  'Bevisst overstyring for utstyr: en kontroll som registreres med utstyr som er forfalt for kontroll eller ute av drift, krever en begrunnelse. Gjelder også i LuBaS APP.'] },
{ v: 'LuBaS 1.109.0 (testfase)', date: '14.12.2026', items: [
  'Bevisst overstyring for status: landingsplassen som settes i drift igjen mens en påkrevd kontroll er forfalt, eller et avvik fra en kontroll er åpent, krever en begrunnelse. Gjelder også i LuBaS APP og når et arbeid avsluttes.',
  'Bevisst overstyring for rapportering: en sak med rapportplikt som lukkes før den er registrert som rapportert til myndigheten, krever en begrunnelse.',
  'Bevisst overstyring for dokumenter: en kontroll som registreres etter en prosedyre som er utløpt for revisjon, ikke godkjent eller trukket tilbake, krever en begrunnelse. Gjelder også i LuBaS APP.'] },
{ v: 'LuBaS 1.108.0 (testfase)', date: '14.12.2026', items: [
  'Bevisst overstyring for risiko: et tiltak i en risikovurdering som settes som verifisert uten å være implementert, eller uten plan for å kontrollere effekten, krever en begrunnelse.',
  'Bevisst overstyring for saker: lukking uten årsak, med tiltak som ikke er verifisert, eller uten vurdert effekt krever en begrunnelse. Det samme gjør tredje gang fristen for et tiltak flyttes.',
  'Bevisst overstyring for endringer: en endring som innføres før risikovurderingen er akseptert, tiltakene er gjort, dokumentene er revidert eller arbeidet er ferdig, krever en begrunnelse.',
  'Sak fra myndigheten lukkes fortsatt ikke før lukkedatoen fra myndigheten er registrert. Det sjekkes nå også på serveren.'] },
{ v: 'LuBaS 1.107.0 (testfase)', date: '14.12.2026', items: [
  'Logg ut i LuBaS APP prøver først å sende meldinger som venter på nett. Er noe igjen, eller finnes et utkast, spør appen før det slettes fra telefonen.',
  'Utkast eldre enn 14 dager slettes fra telefonen når appen åpnes. Før ble de bare skjult.',
  'En skjermleser leser ikke lenger opp hele appen ved hver endring. Beskjeder leses som før.'] },
{ v: 'LuBaS 1.106.0 (testfase)', date: '14.12.2026', items: [
  'LuBaS APP henter nye data når den åpnes eller kommer fram på skjermen igjen. Knappen «Oppdater» øverst i appen henter dem med en gang.',
  'Appen spør bare om versjonsnummeret og henter registeret når noe er endret. Er et skjema, et ark eller et felt i bruk, venter appen til neste gang.',
  'Kalenderen i appen hentes på nytt når appen kommer fram på skjermen etter mer enn 5 minutter.',
  'Bevisst overstyring: verifiserer du et tiltak du selv fullførte, ber evalueringen av saken om en begrunnelse. Begrunnelsen har ingen minste lengde.'] },
{ v: 'LuBaS 1.105.0 (testfase)', date: '14.12.2026', items: [
  'Bevisst overstyring: LuBaS sier fra når noen gjør noe de ikke kan eller bør. Den som går videre likevel, skriver en begrunnelse. Det må stå noe, men det er ingen minste lengde.',
  'Overstyringen sjekkes på serveren og logges. Safety Manager får en oppgave med frist på 7 dager. Overstyrer Safety Manager selv, går oppgaven til landingsplassjefen (EASA: Accountable Manager).',
  'Gjelder nå: rolle gitt uten kompetansen rollen krever, vakt i HeliAPP uten bestått opplæring, og tiltak som fullføres og verifiseres av samme person.',
  'Ny side Bevisste avvik under landingsplassen: liste, oppsummering per regel og person, vurdering fra ledelsen, CSV og utskrift. Underlag for ledelsens gjennomgang.',
  'Safety Manager kan gjøre en regel om til sperre for egen plass. Sperrer som tilgang, journal og aksept av risiko over eget mandat kan aldri overstyres.'] },
{ v: 'LuBaS 1.103.0 (testfase)', date: '14.12.2026', items: [
  'Ny side Opplæring under landingsplassen, i portalen og i appen. Opplæringen velges etter rollen og plassprofilen.',
  'Hver opplæring har tekst, lenke til kapitlet i veiledningen, video når den finnes, og kontrollspørsmål. Alle svarene må være riktige.',
  'Bestått opplæring gir en kvittering som ikke kan endres eller slettes. Kvitteringene er lenket med kontrollsum, så endringer i databasen synes.',
  'Fullført opplæring er bevis på kompetansekravene den er koblet til, for eksempel SMS-opplæring for alt personell, og vises i kompetanseoversikten.',
  'Ledelsen ser oversikten per person og kan skrive den ut. Avdelingsledere ser egen avdeling. Safety Manager setter fornyelsen (EASA: høyst 24 måneder).',
  'Safety Manager kan lage lokale opplæringer med egen video og egne spørsmål, for eksempel vaktfunksjon på helipad.',
  'HeliAPP advarer når vakten startes uten bestått opplæring som kreves for vakten. Vakten kan startes likevel. Det logges, og Safety Manager får en oppgave.',
  'Appen minner om opplæring som gjenstår, på Start.'] },
{ v: 'LuBaS 1.102.0 (testfase)', date: '14.12.2026', items: [
  'Ny bruker: alle kompetansekravene i avdelingen og rollene vises. Fyll inn dato tatt og grunnlag for det personen har fra før. Krav uten dato får oppfølging innen en frist og vises gult, ikke som avvik.',
  'Ny rolle eller avdeling i SMS: krav som ikke er registrert, får oppfølging om 30 dager i stedet for «Mangler».',
  'Kontroller og møteforum som tas i bruk, får første frist fra dagen de ble tatt i bruk. Sist utført eller gjennomført før LuBaS kan registreres med dato og grunnlag.',
  'Registreringer fra før LuBaS sjekkes og stemples på serveren og føres i journalen. Grunnlaget kan ikke endres.',
  'Kompetanse lagres bare fra ledelsen og lederen for avdelingen personen er i, også når noen går utenom skjermbildet.'] },
{ v: 'LuBaS 1.100.0 (testfase)', date: '14.12.2026', items: [
  'Veiledningene er skrevet om for 1.99.1, med nye veiledninger for lesetilgang og for ansvarlig leder og leder for samsvarsovervåking.',
  'Søk i veiledningene i portalen og appen. Treffet åpner kapitlet.',
  'Hver bruker får bare veiledningene som gjelder rollen, og bare kapitler og avsnitt som gjelder profilen til plassene sine. Serveren velger.',
  'Hvert kapittel har plass til en opplæringsvideo. Knappen vises når videoen ligger på serveren.',
  'Appen har Veiledning under Mer.'] },
{ v: 'LuBaS 1.99.1 (testfase)', date: '14.12.2026', items: [
  'Rettelser fra gjennomgangen av testlisten for piloten.',
  'Serveren stopper ansvarlig leder på en ren militær plass, og leder for samsvarsovervåking på plasser uten EASA. Portalen viste dem ikke fra før.',
  'Serveren stopper en bruker med lesetilgang som avdelingsleder, stedfortreder i en avdeling eller stedfortreder for en ledelsesfunksjon. Valg som fantes fra før, får stå.',
  'En kontroll som tas i bruk mens oppstarten pågår, blir stående i bruk. Før ble den satt tilbake til «Ikke aktivert» neste gang SMS ble åpnet.',
  'Meld fra krever tittel, fagområde, dato, beskrivelse og alvorlighet, likt i portalen og appen. Saker fra appen går til avdelingen som har fagområdet.',
  'Feltene i plassprofilen blir tatt vare på når regelverket byttes, og kommer tilbake når det krysses av igjen.',
  'Bytte av regelverk gir en ny oppstartsrunde. Kontrollene fra det gamle regelverket settes til ikke i bruk, og Safety Manager velger kontrollene på nytt.',
  'Midlertidige kjøretillatelser viser ikke lenger en EASA-henvisning på plasser uten EASA.',
  'heli.eitlandgruppen.no svarer «borte» i stedet for å vise portalen, også om adressen fortsatt peker til webhotellet.',
  'Stopper oppdateringen av databasen fordi portalen ble åpnet før alle filene var lastet opp, sier meldingen nå at du skal vente et minutt og laste siden på nytt.'] },
{ v: 'LuBaS 1.99.0 (testfase)', date: '14.12.2026', items: [
  'LuBaS APP er klar for piloten på alle profiler: militær, EASA og nasjonal godkjenning (BSL), både flyplass og helikopterplass.',
  'Venter på deg i appen er samme arbeidsliste som på Min oversikt: gruppert etter frist, med filter per område. Velg flere oppgaver og meld dem fullført samtidig. Ledelsen kan flytte fristen, med begrunnelse.',
  'Fanen Inspeksjon og Dokumenter vises på alle plasser i appen. Sjekkpunktene vurderes ett for ett, og avvik fra forrige gjennomføring vises først.',
  'Status for plassen, vakten og sektorene sjekkes nå også på serveren. Bare ledelsen, eller den som har vakten på en helikopterplass, kan endre status. Den som har et arbeid, kan sette plassen i drift igjen når arbeidet er ferdig.',
  'Sidene i appen kan rulles. Startsiden viser alt i hvert felt, ikke bare de første.'] },
{ v: 'LuBaS 1.98.0 (testfase)', date: '14.12.2026', items: [
  'Arbeidslisten på Min oversikt: velg flere oppgaver og meld dem fullført samtidig. Ledelsen kan også flytte fristen for flere oppgaver samtidig. Begrunnelse er påkrevd, og den gamle fristen tas vare på i historikken.'] },
{ v: 'LuBaS 1.97.0 (testfase)', date: '13.12.2026', items: [
  'Venter på deg på Min oversikt er nå en arbeidsliste. Alt som venter på deg, også fra de andre modulene, er gruppert etter frist: over frist, neste 7 dager, neste 30 dager, senere og uten frist. Du kan vise ett område om gangen, for eksempel saker, risiko eller dokumenter, og eksportere listen som regneark.',
  'Nytt hurtigsøk: trykk Ctrl+K (Cmd+K på Mac) eller knappen Søk i SMS på alle sider. Søket finner også farer, tiltak i risikovurderinger og oppgaver. Alle ordene må finnes, i hvilken som helst rekkefølge, og treff på nummer kommer først. Piltastene velger, Enter åpner.'] },
{ v: 'LuBaS 1.96.0 (testfase)', date: '13.12.2026', items: [
  'Ny fane Sporbarhet under Risiko: én rad per fare i aktive risikovurderinger. Den viser risiko før og etter, tiltak med implementering og verifisering, saker, aksept og krav i samsvarsovervåkingen. Mangler i kjeden markeres, og du kan vise bare farene med mangler.',
  'Ny sporbarhetsrapport under Rapporter. Den kan skrives ut eller lagres i dokumentasjonen. Sporbarheten kan også eksporteres som regneark.'] },
{ v: 'LuBaS 1.95.0 (testfase)', date: '13.12.2026', items: [
  'EASA-plass: ny prosedyrekontroll for språkferdighet. Den kontrollerer metoden for vurdering, bedømmerne, klageordningen og språkopplæringen mot ADR.OPS.B.029(e) og (f). Sertifikatene for språkferdighet følges som før under Kompetanse.'] },
{ v: 'LuBaS 1.94.0 (testfase)', date: '13.12.2026', items: [
  'EASA-plass: Driftsadministrator registrerer når sertifikatet ble utstedt, vilkårene og rettighetene, og om det er gyldig, overgitt eller tilbakekalt. Samsvarsovervåkingen varsler hvis noe av dette mangler. Et sertifikat som er overgitt eller tilbakekalt, gir et rødt varsel til det er returnert til myndigheten.'] },
{ v: 'LuBaS 1.93.0 (testfase)', date: '13.12.2026', items: [
  'Fugl og vilt: ny vurdering av viltfaren per art med plassens risikomatrise. Tallene hentes fra viltloggen og sakene. Arter med høy eller intolerabel risiko krever tiltak. Neste vurdering gir en oppgave når den nærmer seg. En vurdering kan ikke endres eller slettes.',
  'EASA: registrer rapporter om kollisjoner og varsel om viltproblem til myndigheten. Viser vurderingen et viltproblem, får Safety Manager en oppgave om å varsle.'] },
{ v: 'LuBaS 1.92.0 (testfase)', date: '13.12.2026', items: [
  'Brann og redning på plass med nasjonal godkjenning (BSL): fem nye kontroller med sjekkpunkter. De gjelder slokkemidler og reservebeholdning, utrykningsveier, samband og alarmsystem, verneutstyr, og flyte- og førstehjelpsutstyr. Plassen får bare kontrollene og punktene som gjelder den etter plassprofilen. Under Brann og redning vises minste antall utrykningskjøretøyer etter tabell 3, sammenlignet med kjøretøyregisteret.',
  'Rettet: inspeksjonen to ganger i døgnet fra 1.89.0 gjaldt ikke på plasser der Driftsadministrator har lagret egne lister. Nå gjelder den alltid.'] },
{ v: 'LuBaS 1.91.0 (testfase)', date: '13.12.2026', items: [
  'Plass med nasjonal godkjenning (BSL): ny kontroll av fortøyningsmateriell, bremseklosser og forankringsblokker med to sjekkpunkter. Kjøretøytillatelsen krever batteridrevet lykt eller annen lysanordning for kjøretøy på manøvreringsområdet, til bruk hvis kjøretøyets lys svikter. Med lufttrafikktjeneste kreves radio med toveis forbindelse, eller at annet er avtalt med lufttrafikktjenesten.'] },
{ v: 'LuBaS 1.90.0 (testfase)', date: '13.12.2026', items: [
  'Fugl og vilt på plass med nasjonal godkjenning (BSL): med lufttrafikktjeneste i plassprofilen kan du krysse av for at lufttrafikktjenesten er underrettet om en observasjon. Eksporter viltdata henter observasjoner og kollisjoner som regneark. Stor flyplass kan registrere hver oversendelse av viltdata. En registrert oversendelse kan ikke endres eller slettes.'] },
{ v: 'LuBaS 1.89.0 (testfase)', date: '13.12.2026', items: [
  'Kontroller på plass med nasjonal godkjenning (BSL): har plassprofilen lufttrafikktjeneste og luftrutetrafikk, skal ferdselsområdet inspiseres minst to ganger i døgnet og lysanleggene minst én gang i døgnet. Hyppigheten settes automatisk fra plassprofilen. Kontrollen viser hvor mange inspeksjoner som er registrert i dag.'] },
{ v: 'LuBaS 1.88.0 (testfase)', date: '13.12.2026', items: [
  'Kontroller på plass med nasjonal godkjenning (BSL): to nye kontroller for lysanleggene etter BSL E 4-3. Inspeksjonen av lysanleggene har fem sjekkpunkter, og kontroll og tilsyn med lysanleggene og elektrisitetsforsyningen har fire. Hyppigheten settes lokalt.'] },
{ v: 'LuBaS 1.87.0 (testfase)', date: '13.12.2026', items: [
  'Kontroller på plass med nasjonal godkjenning (BSL): inspeksjonen som grunnlag for vedlikehold av ferdselsområdet har fått ni sjekkpunkter etter BSL E 4-2. Punktene gjelder friksjon og vannavrenning, overflatetekstur, sikkerhetsområdene, hinderfrihet, installasjoner, skilt og merking, flyttet terskel og snødekte områder.'] },
{ v: 'LuBaS 1.86.0 (testfase)', date: '13.12.2026', items: [
  'Status på plass med nasjonal godkjenning (BSL): når en bane eller et område stenges, bekreftes kryss, lys og merking etter BSL E 4-2 § 17–§ 19. Ved permanent stenging må merkingen være fjernet eller skjult.'] },
{ v: 'LuBaS 1.85.0 (testfase)', date: '13.12.2026', items: [
  'Kontroller på EASA-plass: den daglige inspeksjonen av bevegelsesområdet har fått åtte sjekkpunkter og den ukentlige inspeksjonen ni, etter AMC1 og GM1 ADR.OPS.B.015.',
  'Kontroller: avvikene fra forrige gjennomføring vises før en ny gjennomføring.'] },
{ v: 'LuBaS 1.84.0 (testfase)', date: '13.12.2026', items: [
  'Kontroller: sjekkpunkter. En kontroll kan ha punkter som vurderes hver for seg ved gjennomføringen: i orden, avvik eller ikke aktuelt. Avvik på et punkt gir avvik på kontrollen og en sak med punktene i merknaden. Landingsplassen kan legge til egne punkter.',
  'Inspeksjonen av ferdselsområdet på BSL-plass har fått ti sentrale sjekkpunkter etter BSL E 4-2 § 6–§ 13.'] },
{ v: 'LuBaS 1.83.0 (testfase)', date: '13.12.2026', items: [
  'Brann og redning på plass med nasjonal godkjenning (BSL): ny fane under Sikring. Kategorien og størrelsen hentes fra plassprofilen. Prøver av innsatstiden registreres for ferdselsområdet, oppstillingsplass og utrykningsbåt, og LuBaS viser om kravene i BSL E 4-4 § 11 er oppfylt. Kravene i forskriften vurderes med henvisning til hvor det er dokumentert, og bare kravene som gjelder plassen, vises.'] },
{ v: 'LuBaS 1.82.0 (testfase)', date: '13.12.2026', items: [
  'Omgivelser på plass med nasjonal godkjenning (BSL): ny fane under Sikring. Hindre og vegetasjon i hinderflatene, merking av hinder og farlige eller villedende lys registreres med tiltak. Når en hinderflate gjennomtrenges, gir LuBaS oppgave om å fjerne hinderet, og registreringen lukkes når hinderet er fjernet eller Luftfartstilsynet er kontaktet.'] },
{ v: 'LuBaS 1.81.0 (testfase)', date: '13.12.2026', items: [
  'Lysstatus på plass med nasjonal godkjenning (BSL): ny fane under Sikring. Banene settes opp med lyselementer og operasjoner etter BSL E 4-3 vedlegg 1, og hver lyskontroll viser om kravet til andel lys som virker er oppfylt. LuBaS gir oppgave når kravet ikke er oppfylt. En registrert kontroll kan ikke endres.'] },
{ v: 'LuBaS 1.80.0 (testfase)', date: '13.12.2026', items: [
  'Status på EASA-plass: når en bane eller taksebane stenges permanent, må det bekreftes at alle merkene er fysisk fjernet. En permanent stengt taksebane kan ha lys for utilgjengelig område ved inngangen i stedet for stengt-merking.'] },
{ v: 'LuBaS 1.79.0 (testfase)', date: '13.12.2026', items: [
  'Snøplan på EASA-plass: tre nye punkter for materialer mot is og rim, miljø og fjerning av snø fra bane, taksebaner og oppstillingsplass. Materialene plassen bruker, velges med forkortelsene som brukes i RCR og AIP, og LuBaS gir oppgave om å sende dem til AIS. Når materialene endres, må de sendes på nytt.'] },
{ v: 'LuBaS 1.78.0 (testfase)', date: '13.12.2026', items: [
  'Brann og redning på EASA-plass: responstidsprøver registreres med tid for første og neste kjøretøy og skum. LuBaS viser om kravet på tre minutter og målet på to minutter er nådd, og gir oppgave når en prøve ikke oppfyller kravet eller neste prøve nærmer seg. Hyppigheten settes lokalt.',
  'Prosedyrer på EASA-plass: samband, kjøretøy, slokkemidler, responstider og personell for brann og redning kontrolleres mot regelverket.'] },
{ v: 'LuBaS 1.77.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: lavsiktsprosedyrene kontrolleres mot regelverket, med vern av ILS-områdene, takseruter for lav sikt, omkoblingstider for lys og melding om feil på utstyret.'] },
{ v: 'LuBaS 1.76.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: prosedyrene for stans og stenging av rullebanen kontrolleres mot regelverket.'] },
{ v: 'LuBaS 1.75.0 (testfase)', date: '13.12.2026', items: [
  'Sikring på EASA-plass: ny fane for omgivelser. Hindre, merking og lys på hindre, blending, farlige lys, forstyrrelser og annen aktivitet rundt plassen registreres med tiltak. LuBaS gir oppgave om å varsle myndigheten når en hinderflate gjennomtrenges.',
  'Prosedyrer på EASA-plass: vernet av omgivelsene kontrolleres mot regelverket.'] },
{ v: 'LuBaS 1.74.0 (testfase)', date: '13.12.2026', items: [
  'Endringer på EASA-plass: når en endring gjelder fly som er større enn det plassen er sertifisert for, vises de 18 egenskapene som skal vurderes. Endringen kan ikke sendes til godkjenning før alle er vurdert.',
  'Prosedyrer på EASA-plass: nattoperasjoner kontrolleres mot regelverket.'] },
{ v: 'LuBaS 1.73.0 (testfase)', date: '13.12.2026', items: [
  'Sikring på EASA-plass: ny fane for hot spots med sted, fare, tiltak og risikovurdering. LuBaS gir oppgave til faren er fjernet eller dataene er sendt til AIS.'] },
{ v: 'LuBaS 1.72.0 (testfase)', date: '13.12.2026', items: [
  'Organisasjoner på EASA-plass: for drivstoffleverandører verifiseres det at prosedyrene sikrer rent drivstoff med riktig spesifikasjon. LuBaS gir oppgave til det er gjort.'] },
{ v: 'LuBaS 1.71.0 (testfase)', date: '13.12.2026', items: [
  'Sikring på EASA-plass: ny fane for lysstatus. Ledelsen setter opp lyselementene per bane, og hver lyskontroll viser om nok lys virker etter operasjonene banen brukes til. Avvik gir oppgave, og en kontroll kan ikke endres.',
  'Prosedyrer på EASA-plass: vedlikeholdsprogrammet, dekker og drenering, og visuelle hjelpemidler og elektriske anlegg kontrolleres mot regelverket.'] },
{ v: 'LuBaS 1.70.0 (testfase)', date: '13.12.2026', items: [
  'Kjøretøy: merking og lys velges i kjøretøytillatelsen. Brann og redning skal ha blått blinkende lys, og unntaket for kjøretøy på oppstillingsplassen gjelder ikke på manøvreringsområdet.',
  'Prosedyrer på EASA-plass: spesialpreparerte vinterbaner kontrolleres mot regelverket. En kontroll som ikke gjelder plassen, kan merkes slik og gir da ingen oppgave.'] },
{ v: 'LuBaS 1.69.0 (testfase)', date: '13.12.2026', items: [
  'Sikring: ny fane for flybevegelser per måned, flytype og type bevegelse, med passasjerer. Tallene gir saker per 10 000 bevegelser, og brukes i andelen overlast.',
  'Prosedyrer på EASA-plass: registrene og oppbevaringen kontrolleres mot regelverket.'] },
{ v: 'LuBaS 1.68.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: sikkerhetsprogrammene og sikkerhetskomiteene kontrolleres mot regelverket, med sammensetning av rullebaneteamet og komiteen for manøvreringsområdet og oppstillingsplassen, oppgaver, tiltaksplan og årlig vurdering.'] },
{ v: 'LuBaS 1.67.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: flyplassdataene kontrolleres mot regelverket, med referansepunkt, høyder, distanser, bæreevne, hinder- og terrengdata og avtaler om data utenfor plassen.',
  'Prosedyrer på EASA-plass: rapporteringen til AIS kontrolleres mot regelverket, med hva som rapporteres, endret kategori for brann og redning og AIRAC-datoer.'] },
{ v: 'LuBaS 1.66.0 (testfase)', date: '13.12.2026', items: [
  'Sikring på EASA-plass: nytt NOTAM-register med emne, tekst, periode, nummer og om NOTAM-en erstatter eller kansellerer en tidligere. En registrert NOTAM kan ikke slettes.',
  'NOTAM: oppgaver om å registrere nummeret, gå gjennom innholdet og informere personellet, ta informasjonen inn i AIP innen tre måneder, og erstatte en NOTAM som varer lenger enn ventet.',
  'Prosedyrer på EASA-plass: NOTAM-prosedyren og opplæringen kontrolleres mot regelverket.'] },
{ v: 'LuBaS 1.65.0 (testfase)', date: '13.12.2026', items: [
  'Journal: ny knapp for vaktskifte. Skjemaet viser status, arbeid som pågår og annet som gjelder nå. Den som går av, fyller ut bane i bruk, stoppskranker og arbeid som ikke er ferdig. Vaktskiftet føres i journalen.',
  'Prosedyrer på EASA-plass: overlevering og operativ informasjon til organisasjonene på plassen kontrolleres mot regelverket.'] },
{ v: 'LuBaS 1.64.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: kjøring på bevegelsesområdet kontrolleres mot regelverket, med vikeplikt, radiosamband, tvil om posisjon, fartsgrenser, parkering og forbud mot forstyrrende aktiviteter.',
  'Prosedyrer på EASA-plass: kommunikasjon på manøvreringsområdet kontrolleres mot regelverket, med frekvenser, språk, fotgjengere, lyssignaler og andre midler ved bortfall av radiosamband.'] },
{ v: 'LuBaS 1.63.0 (testfase)', date: '13.12.2026', items: [
  'Kompetanse på EASA-plass: nytt register for kjøretillatelser med områder og vilkår. Opplæring og språkferdighet hentes fra kompetansen, og LuBaS gir oppgave når et vilkår ikke lenger er oppfylt.',
  'Kjøretillatelser: brudd på kjørereglene registreres med alvor og tiltak, og gjentatte brudd gir oppgave. Tillatelsen kan suspenderes eller trekkes tilbake. Et registrert brudd kan ikke endres.'] },
{ v: 'LuBaS 1.62.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: FOD-programmet kontrolleres mot regelverket, med ledelse, opplæring, forebygging, søk og inspeksjoner, fjerning, varsling, beholdere, analyse og gjennomgang.'] },
{ v: 'LuBaS 1.61.0 (testfase)', date: '13.12.2026', items: [
  'Fugl og vilt: ny viltlogg med art, antall, sted, tiltak og resultat. Innførslene kan ikke endres eller slettes.',
  'Fugl og vilt: analyse per art viser observasjoner, antall dyr, kollisjoner og når på døgnet og året artene er der. Saker om kollisjon med fugl eller vilt har nytt felt for art.',
  'Prosedyrer på EASA-plass: viltprogrammet kontrolleres mot regelverket, med vurdering av viltfaren, risikovurdering per art, personell, prosesser og opplæring.'] },
{ v: 'LuBaS 1.60.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: beredskapsplanen kontrolleres mot regelverket, med typer nødsituasjoner, etater, ansvar, kontakter, kart, vurdering av områdene nær terskelen og øvelser.'] },
{ v: 'LuBaS 1.59.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: planen for fjerning av havarert fly kontrolleres mot regelverket, med koordinator, ansvar, utstyr og avtaler med andre flyplasser.'] },
{ v: 'LuBaS 1.58.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: kvalitetsstyring og sikring av luftfartsdata og luftfartsinformasjon kontrolleres mot regelverket.'] },
{ v: 'LuBaS 1.57.0 (testfase)', date: '13.12.2026', items: [
  'Endringer på EASA-plass: nye utgaver av sertifiseringsspesifikasjonene registreres. Hver utgave gir oppgave om gjennomgang, med hvilke spesifikasjoner som gjelder plassen, og kan starte en endring.'] },
{ v: 'LuBaS 1.56.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: SMGCS kontrolleres mot regelverket, med standard takseruter, transponder og samordning med lufttrafikktjenesten.'] },
{ v: 'LuBaS 1.55.0 (testfase)', date: '13.12.2026', items: [
  'Prosedyrer på EASA-plass: prosedyrene for slep av fly og kontroll av fotgjengere kontrolleres mot punktene i AMC, med hvor hvert punkt står og neste gjennomgang. Manglende punkter gir oppgave.'] },
{ v: 'LuBaS 1.54.0 (testfase)', date: '13.12.2026', items: [
  'Baneforhold på EASA-plass: logg over sendte rapporter om baneforhold (RCR) per tredjedel, med RWYCC slik den er vurdert, dekning, dybde og beskrivelse. Forurenset bane krever at rapporten er sendt til AIS, og SLIPPERY WET krever NOTAM. LuBaS regner ikke ut RWYCC, og friksjon føres ikke. Rapportene kan ikke endres eller slettes.'] },
{ v: 'LuBaS 1.53.0 (testfase)', date: '13.12.2026', items: [
  'Status på EASA-plass: når en bane, taksebane eller del av dem stenges, bekreftes stengt-merking og at lysene er slått av. Lys for utilgjengelig område bekreftes der det trengs. Bekreftelsene står i journalen.'] },
{ v: 'LuBaS 1.52.0 (testfase)', date: '13.12.2026', items: [
  'Kjøretøytillatelse i kjøretøyregisteret: gis når kjøretøyet er merket og lyssatt og har radio på manøvreringsområdet, med områder og kallesignal. Like kallesignaler stoppes. Kallesignal på manøvreringsområdet samordnes med lufttrafikktjenesten. Tillatelsen kan suspenderes eller trekkes tilbake, og gjelder ikke mens kjøretøyet er ute av drift.'] },
{ v: 'LuBaS 1.51.0 (testfase)', date: '13.12.2026', items: [
  'Overlast på EASA-plass: kriterier med PCN og type dekke, registrering av overlast med prosent over PCN, kontroll av dekket før overlast, og andel av de årlige bevegelsene.'] },
{ v: 'LuBaS 1.50.0 (testfase)', date: '13.12.2026', items: [
  'Flyplasshåndboken på EASA-plass: signeres av ansvarlig leder. En ny versjon registreres med om endringen krever forhåndsgodkjenning eller bare varsling, og når den er sendt til myndigheten. En endring som krever forhåndsgodkjenning, tas ikke i bruk før myndigheten har godkjent den, med unntak for endringer av hensyn til sikkerheten.'] },
{ v: 'LuBaS 1.49.0 (testfase)', date: '13.12.2026', items: [
  'Kjøretøy: register med vedlikeholdsprogram, daglig kontroll, neste vedlikehold og vedlikeholdsregistreringer som ikke kan endres. Kjøretøy ute av drift merkes og meldes til neste skift. Brannbil ute av drift gir oppgave om å vurdere beredskapsnivået.'] },
{ v: 'LuBaS 1.48.0 (testfase)', date: '13.12.2026', items: [
  'Brann og redning på EASA-plass: kategori og beredskapsnivå, planlagt redusert nivå, perioder uten brann og redning, og en logg over midlertidig redusert nivå med varsling til lufttrafikktjenesten og AIS.'] },
{ v: 'LuBaS 1.47.0 (testfase)', date: '13.12.2026', items: [
  'Kompetanse: utløpsdatoen regnes ut på nytt når kompetansen fornyes. Gjentaksopplæring tatt de siste tre kalendermånedene før utløpet gir nytt intervall fra utløpsdatoen. Midlertidige kjøretillatelser registreres med periode, områder og følge.'] },
{ v: 'LuBaS 1.46.0 (testfase)', date: '13.12.2026', items: [
  'Organisasjoner på plassen: flyoperatører, bakketjenester og andre registreres med grensesnitt mot SMS, sikkerhetsprosedyrer, komiteer og neste revisjon. Mangler vises. På EASA-plass registreres den årlige vurderingen av sikkerhetsprogrammene.'] },
{ v: 'LuBaS 1.45.0 (testfase)', date: '13.12.2026', items: [
  'Lavsiktsprosedyrer på EASA-plass: operasjonene plassen skal brukes til, kriterier for forberedelse, iverksetting og avslutting, samordning, AIP og godkjenning fra myndigheten registreres. Ved statusendring bekreftes informasjon til lufttrafikktjenesten og AIS.'] },
{ v: 'LuBaS 1.44.0 (testfase)', date: '13.12.2026', items: [
  'Snøplan på EASA-plass: punktene snøplanen skal dekke, krysses av med henvisning til avsnittet. Gjennomgang før vintersesongen registreres, og Safety Manager får oppgave før neste gjennomgang.'] },
{ v: 'LuBaS 1.43.0 (testfase)', date: '12.12.2026', items: [
  'FOD-funn: registreres med sted, type og kilde, med oversikt per type og område mot året før. Deler fra fly gir oppgave om å varsle flyoperatøren. Fugl og vilt: kollisjoner fra sakene vises per måned i to år.'] },
{ v: 'LuBaS 1.42.0 (testfase)', date: '12.12.2026', items: [
  'Stenging av banen på EASA-plass: ved stenging bekreftes varsel til lufttrafikktjenesten og NOTAM. Før banen tas i bruk igjen, må de seks tiltakene i AMC1 ADR.OPS.B.100(b)(5) krysses av. Det står i journalen.'] },
{ v: 'LuBaS 1.41.0 (testfase)', date: '12.12.2026', items: [
  'Endringer på EASA-plass: listen over endringer som krever forhåndsgodkjenning vises i skjemaet. Det som berøres i sertifikat og flyplasshåndbok, og hvilke sertifiseringsspesifikasjoner som gjelder, registreres. Søknadsgrunnlaget kan skrives ut.'] },
{ v: 'LuBaS 1.40.0 (testfase)', date: '12.12.2026', items: [
  'Kompetansehistorikk: når en kompetanse fornyes eller fjernes, tas den gamle registreringen vare på. Den vises under Tidligere registreringer og kan ikke endres eller slettes.'] },
{ v: 'LuBaS 1.39.0 (testfase)', date: '12.12.2026', items: [
  'Avvik fra tilsyn: fristen avtalt med myndigheten, når tiltaksplanen ble sendt og når gjennomføringen ble vist, registreres i saken. Safety Manager får oppgave før fristen, og passert frist vises rødt. På EASA-plasser registreres også når bakkeoperatører ble informert.'] },
{ v: 'LuBaS 1.38.0 (testfase)', date: '12.12.2026', items: [
  'Språkferdighet: sertifikatet registreres med nivå, språk og hvem som vurderte. Ny vurdering regnes fra nivået: operativt nivå hvert 4. år, utvidet nivå hvert 6. år, ekspertnivå ingen. Under operativt nivå vises som mangel.'] },
{ v: 'LuBaS 1.37.0 (testfase)', date: '12.12.2026', items: [
  'Forenklinger: nye ledelsesmøter har ikke lenger egne mål. Oppgaver og begrunnelser i møtet holder. Mål ført før 1.37.0 vises fortsatt. Sikkerhetsloggen heter nå Endringslogg. Revisjonsrapporten lages fra én knapp med valg for PDF eller fil. Fanen Revisjoner i Samsvar heter Revisjonsprogram. Ingen data er slettet.'] },
{ v: 'LuBaS 1.36.0 (testfase)', date: '12.12.2026', items: [
  'Sikkerhetsdirektiv fra myndigheten: registreres under Revisjoner som en egen type. Pålagte tiltak blir saker med frist og ansvarlig, resten føres til orientering. Typen kan ikke endres etter lagring.'] },
{ v: 'LuBaS 1.35.0 (testfase)', date: '12.12.2026', items: [
  'Leverandører: register over tjenester som leveres av andre, med avtale, godkjenning, revisjon før avtalen, ansvarlig og neste evaluering. Mangler vises, og den ansvarlige får oppgave før evalueringen. Leverandøren kan kobles som bevis i kravregisteret.'] },
{ v: 'LuBaS 1.34.0 (testfase)', date: '12.12.2026', items: [
  'Sammenlign plassene: ledelsen med flere plasser ser samsvar, avvik, åpne funn, svake barrierer, sikkerhetskultur og trend side om side på startsiden. Beste verdi er uthevet. Bare egne plasser, aldri andre kunder.'] },
{ v: 'LuBaS 1.33.0 (testfase)', date: '12.12.2026', items: [
  'Måling av sikkerhetskultur (valgfri): ledelsen starter en måling i Sikkerhetsbildet, og alle på landingsplassen svarer anonymt på tolv påstander fra Min oversikt. Resultatet vises per område med trend fra år til år, når målingen er lukket og minst fem har svart. Serveren lagrer bare summer, ikke enkeltsvar.'] },
{ v: 'LuBaS 1.32.0 (testfase)', date: '12.12.2026', items: [
  'Barrierer (bow-tie): risikovurderingen viser årsak, forebyggende barrierer, faren, begrensende barrierer og konsekvens. Plasser tiltakene under Rediger fare (valgfritt). Statusendringer lagres med dato, og fanen Risiko → Barrierer viser alle barrierene og farer med svake barrierer.'] },
{ v: 'LuBaS 1.31.0 (testfase)', date: '12.12.2026', items: [
  'Tilsynsmappe: ett dokument til tilsyn og revisjon med sikkerhetspolicy, organisasjon og roller, kompetanse, fareregister, sikkerhetsmål, siste ledelsens gjennomgang, åpne funn og avvik, kravregister med bevis og gjeldende dokumenter. Lag den under SMS → Rapporter eller i kravregisteret.'] },
{ v: 'LuBaS 1.30.0 (testfase)', date: '12.12.2026', items: [
  'Mottaket går parallelt med tiltak: en ny sak går rett til avdelingen, og Safety Manager klassifiserer den innen fristen. Saken står i «Venter på deg» til den er klassifisert.',
  'Sporing per fare: risikovurderingen viser farene, sakene, tiltakene, verifiseringen, aksepten og kravene i samsvarsovervåkingen på ett sted.',
  'Søket på Min oversikt er for alle, og finner også endringer, arbeid, kontroller, dokumenter og kravpunkter. Hver bruker ser bare det hen har tilgang til.',
  'Sikkerhetsmål: ledelsen setter mål og kobler dem til indikatorer. Målverdi og varslingsnivå er grensene på indikatoren. Når et mål ikke nås, kommer det en oppgave, og saken opprettes med ett trykk. Målene står i ledelsens gjennomgang.',
  'BSL: inspeksjoner etter E 4-2 § 6, praktiske øvelser etter E 4-4 § 16 og forebyggende vedlikehold etter E 4-4 § 9 er nye kontroller. Fanen Rollekombinasjoner vises også for BSL-plasser.',
  'Militær plass: nye dokumenttyper for avtale med sivil flyplass (forskriften § 8) og prosedyre for særbestemmelse (§ 18).'
] }, { v: 'LuBaS 1.29.0 (testfase)', date: '12.12.2026', items: [
  'Ny: «Drift av kunder» for Driftsadministrator i testmiljøet. Viser versjon, siste sikkerhetskopi og feil per kunde, uten kundedata.',
  '«Oppdater alle kunder» og «Ta kopi av alle kunder» går gjennom kundene etter tur. Feiler én, fortsetter de andre.'
] }, { v: 'LuBaS 1.28.0 (testfase)', date: '12.12.2026', items: [
  'Daglige varsler på e-post: frister i morgen, frister som er passert, kompetanse som utløper, ting som venter på din godkjenning og dokumenter du skal lese.',
  'Ledelsen får også varsel når konsesjon eller godkjenning for en BSL-plass utløper, og når poster når oppbevaringstiden på fem år.',
  'Høyst én e-post om dagen, og hver ting varsles bare én gang. E-posten sier ikke hva saken gjelder.',
  'Hver bruker velger typene under Min profil, og i appen under Mer.',
  'Uten cron sendes varslene første gang noen åpner portalen etter kl. 07, når e-post er satt opp.'
] }, { v: 'LuBaS 1.26.0 (testfase)', date: '12.12.2026', items: [
  'Hver kunde kan få egen adresse, egen database og egne filer. Innlogging hos én kunde gjelder ikke hos en annen.',
  'Ukjente adresser får «Siden finnes ikke».',
  'Administrator er en funksjon som kan gis videre av en administrator, for eksempel til Landingsplassjef. Det er alltid minst én. Driftsadministrator kan alltid hjelpe.',
  'heli.eitlandgruppen.no er fjernet. Heli-utgaven åpnes på /heli/ på kundens adresse.'
] }, { v: 'LuBaS 1.25.0 (testfase)', date: '12.12.2026', items: [
  'Nytt første steg «Mottak» i saksgangen. Safety Manager eller stedfortreder setter alvorlighet og avdeling, avgjør rapportplikt og granskning, og kan koble saken til en fare. Så går saken til tiltak.',
  'Rapportplikt vises i saken med frist. På EASA- og BSL-plass er fristen 72 timer fra dere ble kjent med hendelsen. Knappen «Registrer rapport til myndigheten» åpner loggen med saken fylt inn.',
  'Én logg «Til myndigheten» under Samsvarsovervåking, for både Luftfartstilsynet og militær luftfartsmyndighet. Militære plasser har typene i forskriften § 16.',
  'Serveren lar bare Safety Manager eller stedfortreder ta en sak ut av mottaket, og fører hvem som tok imot. Saker fra før 1.25.0 beholder steget sitt.'
] }, { v: 'LuBaS 1.24.0 (testfase)', date: '12.12.2026', items: [
  'Kontroller og møter viser om de er krevd av regelverket, anbefalt (AMC) eller veiledning. Det som er krevd av regelverket står først, og velges bare bort med begrunnelse.',
  'Endringer godkjennes av landingsplassjef, flyplassjef eller ansvarlig leder. Saker med høy restrisiko lukkes av den samme. Serveren stopper andre.',
  'Én revisjonsmodul: revisjoner og funn føres i SMS og vises i samsvarsovervåkingen. Et funn kan kobles til et kravpunkt, og avvik blir en sak med tiltak.',
  'Funn markeres som rapportert til ansvarlig leder eller landingsplassjef. Kravregisteret viser åpne funn per krav.',
  'Revisjonstypen «Tilsyn fra myndigheten» gjelder både MLFM og Luftfartstilsynet. Rapporteringsplikten viser henvisningen for regelverket plassen har.',
  'Rettet: Min oversikt manglet i menyen, forslag gikk ikke til Safety Manager, og lange menynavn ble kuttet.'
] }, { v: 'LuBaS 1.23.0 (testfase)', date: '12.12.2026', items: [
  'Raskere lagring i SMS når plassen har mange års data, og mye mindre minnebruk på serveren.',
  'Sikkerhetskopien og kontrollen av loggen fungerer også når databasen blir stor.',
  'Den daglige sikkerhetskopien er nå full og kan legges tilbake. Kopier eldre enn 90 dager ryddes bort, men de tre nyeste beholdes.',
  'Ny driftsveiledning med sjekkliste og øvelse i å legge tilbake en kopi, også uten skall på webhotellet.'
] }, { v: 'LuBaS 1.22.0 (testfase)', date: '12.12.2026', items: [
  'Hent personopplysninger: Safety Manager henter alt om én person på egne plasser, for å svare på en forespørsel om innsyn. Driftsadministrator får konto, tilgang og logg.',
  '«Last ned mine data» tar nå med postene på dine plasser der du er nevnt.',
  'Anonymiser: når en person har sluttet og er deaktivert, byttes navn og e-post ut med «Tidligere ansatt». Sakene blir liggende.',
  'Rettet: en bruker kunne gjøre seg selv til rapportør på en annen sak og få innsyn i den. Serveren stopper det nå.'
] }, { v: 'LuBaS 1.21.0 (testfase)', date: '11.12.2026', items: [
  'Bevis per krav i samsvarsoversikten: koble dokumenter, kontroller, risikovurderinger, møter og revisjoner til kravet. Trykk på beviset for å åpne det.',
  'Filteret «Samsvar uten bevis» viser krav som er vurdert som samsvar, men mangler bevis.',
  'Revisjonsrapport per landingsplass: alle krav med vurdering, bevis og merknad, og åpne funn, avvik fra krav, saker og risikovurderinger. Skriv ut eller last ned.',
  '«Dekning i portalen» er oppdatert i alle kravregistrene, med de samme ordene for alle regelverk.'
] }, { v: 'LuBaS 1.20.0 (testfase)', date: '11.12.2026', items: [
  'BSL-kravregisteret: 159 av 199 punkter viser nå den ordrette teksten fra forskriften under «Ordrett tekst». Punkter som gjelder hele kapitler eller vedlegg, viser henvisningen.',
  'Rollekombinasjonen «Safety Manager har ikke ansvar innenfor drift» (forskriften § 6) er godkjent av systemeier.'
] }, { v: 'LuBaS 1.19.0 (testfase)', date: '11.12.2026', items: [
  'Tilgang i dokumentasjonen på serveren: Safety Manager endrer alle dokumenter, avdelingsledere dokumentene i egen avdeling. Andre kan lese og registrere «lest og forstått».',
  'Godkjenning sjekkes på serveren. Den som lastet opp en versjon, godkjenner den ikke selv når noen andre kan.',
  'Utkast som venter på godkjenning, og filene i dem, vises bare for dem som kan endre eller godkjenne.'
] }, { v: 'LuBaS 1.18.0 (testfase)', date: '11.12.2026', items: [
  'Kopi utenfor webhotellet: én gang i døgnet sendes en kryptert kopi av hele portalen på e-post til en adresse Driftsadministrator velger.',
  'Driftsadministrator lager kopinøkkelen med én knapp og lagrer filen selv. Serveren kan lage kopien, men ikke åpne den.',
  'Hver e-post har en kontrollsum for loggen. Den kan kontrolleres hos Driftsadministrator.'
] }, { v: 'LuBaS 1.17.0 (testfase)', date: '11.12.2026', items: [
  'Tilgang på serveren, lesing: en vanlig bruker får bare sine egne saker, saker der hen har et tiltak, og saker i avdelingen hen leder.',
  'Tilgang på serveren, skriving: en vanlig bruker kan legge til nye poster, men bare endre sine egne. Forsøk på noe annet stoppes og logges.',
  'Alle kan fortsatt registrere en gjennomført kontroll, bekrefte at de har lest en sikkerhetsmelding og registrere at deltakerne er informert.',
  'Avdelingsledere ser ikke lenger knapper for å endre andres poster. Andres poster åpnes for lesing.'
] }, { v: 'LuBaS 1.16.0 (testfase)', date: '11.12.2026', items: [
  'Min profil: endre navn og telefon selv, i portalen og i appen. E-post endres med passord og en kode til den nye adressen.',
  'Driftsadministrator og Safety Manager kan endre navn og e-post på brukerne sine. Alt står i loggen med gammel og ny verdi.',
  'SMS i egne tabeller (K18): hver sak, risiko, kontroll og oppgave har sin egen rad. Bare det som er endret, skrives.',
  'Dobbel lagring er avsluttet. Registeret fra før blir liggende urørt som kopi.',
  'Tilgangssjekkene leser bare stedfortredere og avdelinger, ikke hele SMS-et.'
] }, { v: 'LuBaS 1.15.0 (testfase)', date: '11.12.2026', items: [
  'Tydeligere innlogging: e-posten står igjen etter en feil, og feilmeldingen viser hvilken e-post du skrev.',
  '«Vis passord» og varsel når Caps Lock er på, ved innlogging, passordbytte og invitasjon.',
  'Tofaktornøkkelen lagres kryptert i databasen. Nøkler som fantes fra før, krypteres ved oppdateringen.',
  'BSL-kravregisteret er kontrollert mot ordrett tekst (199 punkter). EASA-rollene har norsk navn først.'
] }, { v: 'LuBaS 1.14.0 (testfase)', date: '11.12.2026', items: [
  'Portalen og appene ligger på eitlandgruppen.no/intern. «Logg inn» på nettsiden åpner portalen.',
  'LuBaS APP på /intern/app/ og Heli-utgaven på /intern/heli/. Appen husker Heli-valget på telefonen.',
  'lubas.eitlandgruppen.no og heli.eitlandgruppen.no er snarveier som sender videre.'
] }, { v: 'LuBaS 1.13.0 (testfase)', date: '11.12.2026', items: [
  'Avdelinger og roller: hver avdeling vises som én linje med leder, medlemmer, fagområder og hva som mangler. Åpne den for å endre.',
  'Legg til og ta ut medlemmer og fagområder rett på avdelingen. Saker → Mottak per fagområde virker som før.',
  'Leder og stedfortreder velges blant medlemmene først. Personer med lesetilgang kan ikke velges.',
  'Samme rolle vises bare én gang i avdelingen, også når en gammel lokal kopi har samme navn.',
  '«Område» heter «Fagområde». «Apron, flymottak og bakkeutstyr» heter «Oppstillingsplass og bakketjenester». Fagområdet «Bremsesystem (RAG)» er tatt ut. Gamle saker beholder navnet.',
  'Ny: Hendelseskategori (ICAO) på saken. Fagområdet gir et forslag. Kategorien er med i eksporten.',
  'Norske navn først: ansvarlig leder (accountable manager), leder for samsvarsovervåking (CMM) og kurs for flyoperative flater.',
  'Tilgangsnivåene heter Ledelse og Bruker. Driftsadministrator ser rollene merket med regelverk. Leder plasstjeneste og Leder elektrotjeneste har fått plikter fra BSL E 4-2 og E 4-3.',
  'Knappene begynner med et verb («Legg til krav», «Slett»). Oppstartslisten viser også medlemmer og fagområder.',
  'Landingsplassoperativ sjef (LPOS) er tatt ut. Saker uten avdeling går til Safety Manager. Eskalering går fra avdelingsleder til Safety Manager og så til landingsplassjefen.',
  'Landingsplassjefen lukker saker og kan gi avdelingsledere lov til å lukke. «Landingsplassjef» skrives fullt ut.',
  'Ledelsesfunksjonene på brukeren følger plassens profil: militær plass viser landingsplassjef, EASA-plass viser ansvarlig leder og CMM.',
  'Militære ord er tatt ut av innholdet: snøkomiteen har nøytrale deltakere, og «Wildlife manager» heter «Ansvarlig for viltforebygging».'
] }, { v: 'LuBaS 1.12.0 (testfase)', date: '11.12.2026', items: [
  'Heli-utgaven av appen: gjelder på helikopterplasser. heli.eitlandgruppen.no åpner den direkte.',
  'Start vakten, sett status for plassen og registrer daglig inspeksjon og lys før mørke fra telefonen.',
  'Sektorer med kompass: hvilke sektorer som er åpne eller stengt, og når de sist ble inspisert. Ledelsen endrer dem.',
  '«Før flyging» viser status, sektorer, siste inspeksjon og vær på ett sted. LuBaS gir aldri klarering. Fartøysjefen avgjør.',
  'Nattmodus med mørke farger for bruk ute om kvelden.',
  'Nye navn på faste avdelinger for nye plasser: Operativ avdeling (før Flyplassdrift), Vakthold/Sikkerhet og Teknisk avdeling.'
] }, { v: 'LuBaS 1.11.0 (testfase)', date: '11.12.2026', items: [
  'LuBaS APP: egen app for mobil på adressen /app. Legg den på hjemskjermen fra nettleseren.',
  'Appen har startsiden du har valgt, «Venter på deg», «Meld fra» med bilder, kalender, dokumenter og Min side.',
  'Meldinger som ikke kommer fram, lagres på telefonen og sendes av seg selv når du har nett.',
  'Samme innlogging som portalen. Første innlogging gjøres i portalen.'
] }, { v: 'LuBaS 1.10.0 (testfase)', date: '11.12.2026', items: [
  'Bytt landingsplass i menyen til venstre, der navnet på plassen står. Listen viser bare plassene du har tilgang til.',
  'Lysere og roligere flater: hvite kort med tynn kant på lys bakgrunn, som i mobilskissen.',
  'Tilpass startsiden: velg vær, kalender, mine meldinger, siste inspeksjon og ledelsens tall, og flytt rekkefølgen. Status og «Venter på deg» vises alltid.',
  '«Meld fra» på mobil: egen side med store felt, fast knapp nederst, bilder fra kameraet, utkast som lagres mens du skriver, og engelsk skjema.',
  'Brukerveiledningen finnes på engelsk.',
  'E-post dagen før en frist. E-posten sier ikke noe om innholdet, og du kan slå den av selv.',
  'Les inn farer, tiltak, funn, avvik og kompetanse fra regneark (CSV), og en dokumentliste til dokumentasjonen.',
  'Kravregisteret for BSL-plasser har fem nye punkter fra BSL A 1-3 om rapportering og varsling. De venter på godkjenning fra systemeier.',
  'Rettet: nedlasting av maler feilet.'
] }, { v: 'LuBaS 1.9.0 (testfase)', date: '11.12.2026', items: [
  'Nye brukere får en invitasjon på e-post i stedet for midlertidig passord. Lenken virker i 48 timer og bare én gang. Brukeren lager eget passord og setter opp tofaktor.',
  'E-post sendes fra portalens egen konto via SMTP med kryptert forbindelse. Driftsadministrator kan sende en testmelding.',
  'Loggen er lenket sammen. Driftsadministrator kan sjekke at ingen linjer er endret eller slettet i ettertid.',
  'Etter fem feil passord må brukeren vente. Ventetiden dobles ved hver ny feil, høyst 15 minutter.',
  'Nattlig sikkerhetskopi kan krypteres og lastes opp til lagring utenfor webhotellet. Bare eieren av nøkkelen kan lese den.',
  'En militær kunde må ha skriftlig bekreftelse på at den selv vurderer skjerming.',
  'Siden og programteksten sendes komprimert. Portalen åpner raskere på mobil.'
] }, { v: 'LuBaS 1.8.0 (testfase)', date: '11.12.2026', items: [
  '«Anonymt» heter nå «Konfidensielt». Teksten sier hvem som ser navnet: bare Safety Manager og stedfortreder.',
  '«ATM-område» heter «Område». Menyen på plassen viser plassens navn og kode i stedet for «SMS».',
  'Årsaksgrupper i saker: menneske, teknikk og utstyr, prosedyre, organisasjon, miljø og vær, eksterne aktører. EASA-plasser har i tillegg de ni faktorene i GM1 ADR.OR.D.005(b)(3).',
  'Trinnene i risikovurderingen har nøytrale navn.',
  'Nytt felles forum «Ledelsens gjennomgang» for alle regelverk. Forumet LÅG fra før blir det nye forumet, med møtene.',
  'Rapporter til Luftfartstilsynet: kanal, kvittering, hvem som registrerte og frist på 72 timer for hendelser.',
  'Frister for tilbakemelding til den som meldte, og for å vurdere om et tiltak virket. Safety Manager ser dem under «Venter på deg».',
  'Det militære kravregisteret har den ordrette teksten fra forskriften.',
  'Safety Manager på flere plasser kan kopiere oppsettet til en plass som er under oppsett.',
  'Sletting av plass krever at plassen er eksportert, og at kundens bekreftelse er ført.'
] }, { v: 'LuBaS 1.7.0 (testfase)', date: '11.12.2026', items: [
  'Administrator for operatøren: Driftsadministrator oppretter kundens administrator, som lager brukerne og registrerer rollene, også Safety Manager. Administratoren ser ikke fortrolige felt.',
  'Systemstatus: «Under oppsett» med klarsjekk til ledelsen tar systemet i bruk. Kontroller og møteforum som ikke er tatt i bruk, står som «Ikke lagt inn i LuBaS», med planlagt dato.',
  'Safety Manager: tittelen etter regelverket står i utskrifter og dokumenter. Luftfartstilsynets aksept føres på BSL-plasser, og overlevering av rollen registreres i journalen.',
  'Ledelsens oversikt på forsiden: status per plass, risikovurderinger som venter på din beslutning, risiko over akseptnivå, tiltak over frist og trenden i sikkerhetsindikatorene.',
  'Kortene for landingsplassene viser status og antall for alle, ikke bare for Driftsadministrator.',
  'Min oversikt: varsler og «Gjør nå» er én liste, «Venter på deg». Mangler i oppsettet vises som ett tall, med listen under Sikkerhetsbilde.'
] }, { v: 'LuBaS 1.6.0 (testfase)', date: '11.12.2026', items: [
  'Akseptkriterier: ledelsen legger inn hvem som aksepterer hvert risikonivå, med henvisning til manualen og begrunnelse. Til det er gjort, kan ingen risikovurdering sendes til akseptanse.',
  'Den som kan akseptere et høyere nivå, kan også akseptere et lavere. Kriteriene kan peke på ledelsesfunksjoner, roller i Avdelinger og roller eller navngitte personer.',
  'Serveren sjekker hvem som aksepterer risiko, lukker saker og godkjenner arbeid. Navn og dato settes av systemet og kan ikke skrives om etterpå.',
  'Revisor velges blant brukerne på plassen. Den som leder avdelingen som revideres, eller er Safety Manager ved revisjon av hele SMS-et, kan ikke være revisor.',
  'Rollekombinasjoner sjekkes også på BSL-plasser: Safety Manager skal være uavhengig av linjen (sikkerhetsstyringsforskriften § 6 (4)).',
  'Overskrifter med vanlig skrift, ingen kuttet tekst i menyen, og språket i SMS-rammen er merket som norsk.'
] }, { v: 'LuBaS 1.5.0 (testfase)', date: '11.12.2026', items: [
  'Roller gjelder per landingsplass. En person kan være Safety Manager på én plass og landingsplassjef på en annen. Serveren sjekker rollen på plassen.',
  'En ny ledelsesrolle registreres med henvisning til dokumentet personen er utpekt i, for eksempel flyplassmanualen. Henvisningen står i loggen, og en rolle som tas bort, beholdes i historikken.',
  'Kunder: hver landingsplass hører til en kunde. Driftsadministrator fører avtale, databehandleravtale og kontaktperson under Landingsplassregister → Kunder.',
  'Ny plass, endret regelverk, endret kunde og «mindre kompleks organisasjon» krever at det står hvem hos kunden som ba om det, og en henvisning til bestillingen.',
  'Plasstype (flyplass eller helikopterplass) gjelder alle plasser. EASA-plasser er alltid flyplass.'
] }, { v: 'LuBaS 1.4.0 (testfase)', date: '11.12.2026', items: [
  'Militær landingsplass følger bare forskrift om militære landingsplasser (FOR-2025-11-25-2328). Innhold fra Luftforsvarets bestemmelser er tatt ut.',
  'Ingen data er slettet. Innhold fra før står som plassens eget, merket «Lokal · fra før 1.4.0». Vurderinger mot punkter som ikke finnes lenger, vises under «Vurderinger fra tidligere register».',
  'Generelt innhold: landingsplassjef og Safety Manager (§ 6), ledelsens gjennomgang med generell agenda (§ 7), årsrapport og endringsrapport til myndigheten (§ 16). Hyppigheter settes lokalt.',
  'Risikovurdering i fem trinn. ICAO-matrisen er standard, og plassen kan sette sin egen.',
  '5M og HFACS er fjernet fra skjemaene. Det som er lagret, beholdes.',
  'Dokumenttypen AIP med påminnelse om revisjon (forskriften § 14, ADR.OPS.A.005).',
  'Nye kravregistre: militært 24 punkter, BSL 188 punkter ordrett fra Lovdata. EASA som før.',
  'Felles plassprofil med ICAO-begreper: plasstype, kodetall og kodebokstav, baner med innflyging, dag eller natt, brann- og redningskategori, D-verdi og FATO/TLOF. EASA: lavsikt, vinterbane, forplasstjeneste og helikopterplass. Militær: knyttet til sivil flyplass (§ 8).',
  'BSL: utløpsdato for konsesjon og godkjenning, lufttrafikktjeneste, luftrutetrafikk og helikopterplass på bygning. Frister for fornyelse og flyplassrapport vises i Samsvarsovervåking og i kalenderen.',
  'Ansvarlig leder er egen rolle på BSL-plass. Safety Manager på militær plass kan ikke ha driftsroller.',
  'Min kalender: egne frister fra alle plassene for den som har flere. Kalenderen på plassen viser også revisjoner og dokumenter med revisjonsdato.'
] }, { v: 'LuBaS 1.3.0 (testfase)', date: '11.12.2026', items: [
  'Regelverket på en plass er nå et sett: militær, EASA og nasjonal godkjenning (BSL). Militære og EASA-plasser får nøyaktig samme innhold som før.',
  'Samsvarsovervåking på alle plasser, med eget kravregister for hvert regelverk. Det militære registeret har de klarerte punktene fra Luftforsvarets bestemmelser.',
  'Nytt register: Avvik fra krav. Dispensasjon og særbestemmelse (militær), AltMoC, ELOS, spesielle vilkår, DAAD og fly større enn sertifisert utforming (EASA), dispensasjon, kompenserende tiltak og særlige konsesjonsvilkår (BSL).',
  'Nasjonal godkjenning (BSL), bak en bryter for Driftsadministrator: plasstype, godkjenning, flygeregler, FATO og TLOF, D-verdi, kodetall og kodebokstav, lysanlegg, allmenn bruk og fly- og helikoptertyper. Brann- og redningskategori, størrelse og utformingsforskrift regnes ut.',
  'BSL-innhold fra BSL E 4-4: leder brann og redning, utrykningsleder, havariplanøvelse hvert halvår og katastrofeøvelse hvert annet år. Flyplassjef og ansvarlig leder på kortet.',
]}, { v: 'LuBaS 1.2.1 (testfase)', date: '11.12.2026', items: [
  'Sidemenyen i SMS er delt i Daglig og Styring, som menyen inne i SMS.',
]}, { v: 'LuBaS 1.2.0 (testfase)', date: '11.12.2026', items: [
  'Oppstartsveiviser for nye landingsplasser: alt starter som «Ikke aktivert», med startdato per punkt, begrunnelse ved bortvalg og påminnelse etter 30 dager.',
  'Ny veiledning: «Sett opp systemet klart til bruk».',
  'Plass med bare EASA: «risikovurdering» i stedet for ORM overalt. Endringer følger ADR.OR.B.040, og arbeid på bevegelsesområdet følger ADR.OPS.B.070.',
  'Driftsadministrator kan bytte logoen. Logoen står også i veiledningene.',
  'Min oversikt: «Gjør nå» samler saker og oppgaver, og hovedknappen heter «Meld fra». Vær (METAR og TAF) fra Meteorologisk institutt.',
  'Menyen er delt i Daglig og Styring. Safety Manager kan slå av Arbeid, Sikkerhetsmeldinger, Kalender og Vær.',
  'Driftsadministrator ser tall fra 1 til 4 som «under 5». Navnet i konfidensielle meldinger er kryptert i databasen.',
  'Safety Manager får e-post når det kommer en ny sak, uten innhold. Alle kan laste ned sine egne data.',
  'Saker, kontroller, arbeid, endringer og journal har egne tabeller. Testdataene fra testfasen kan slettes én gang.'] },
  { v: 'LuBaS 1.1.4 (testfase)', date: '11.12.2026', items: [
  'Plass med bare EASA får ikke militært innhold: ingen rapporter til MLFM, ingen militære dokumenttyper, og Risiko heter risikovurdering etter ADR.OR.D.005. Betydelige saker rapporteres til Luftfartstilsynet.',
  'Statusen for landingsplassen heter I drift, I drift med restriksjoner eller Stengt, på alle plasser. Lagret status leses som før.',
  'Fanene under Rapporter brytes over flere linjer i stedet for å kuttes.'] },
  { v: 'LuBaS 1.1.3 (testfase)', date: '10.12.2026', items: [
  'Endringsflyten i SMS sier «myndigheten» i stedet for «MLFM»: «Sendt til myndigheten» og lukkedato fra myndigheten. Eldre statuser leses som før.',
  'Feltet Gradering er fjernet fra dokumentene.',
  'Menyen på smal skjerm: sidemenyen vises ned til 768 px. Under det ligger en kort rad øverst, og sidene i modulen vises som knapper under.',
  'Veiledningene sier nå riktig at Driftsadministrator bare ser status og antall, ikke SMS.'] },
  { v: 'LuBaS 1.1.2 (testfase)', date: '10.12.2026', items: [
  'Påminnelsene om gradering er fjernet: på innloggingen, utskrifter, rapporter, CSV, eksport, opplasting, Om-siden og i veiledningene.',
  'Myndighetene bruker ikke portalen. Endringsmelding og årsrapport til MLFM lastes ned og sendes utenfor portalen. Rapporter til Luftfartstilsynet registreres som før.'] },
  { v: 'LuBaS 1.1.1 (testfase)', date: '10.12.2026', items: [
  'Teksten om kvalitetssikring på utskrifter og eksport er fjernet.',
  'Menyen for Driftsadministrator: underpunktet under SMS heter Innstillinger.'] },
  { v: 'LuBaS 1.1.0 (testfase)', date: '10.12.2026', items: [
  'Nytt navn og nye logoer: LuBaS-portalen.',
  'Oppdateringer kjøres uten tap av data: sikkerhetskopi først, nummererte databaseendringer og en vei tilbake.',
  'Driftsadministrator ser status og antall for landingsplassene, uten navn og uten innsyn i SMS.',
  'Rollene på kortene følger plasstypen: militær viser SM, LPOS og LPS, EASA viser SM, AM og CMM.',
  'MLFM har ikke lenger tilgang i portalen. Rapporter til MLFM lastes ned og sendes utenfor portalen.',
  'Død kode fjernet: den gamle lagringen fra utgaven på Begrenset system, øvingsdata og rester av ACM og AAM.'] },
  { v: 'LuBaS 1.0.0 (testfase)', date: '10.12.2026', items: [
  'Bygget fra utgaven på Begrenset system (v.19). Den utgaven er uendret.',
  'Data lagres i en database på serveren. Tilgangen avgjøres på serveren, og nettleseren får bare data fra brukerens egne landingsplasser.',
  'Innlogging med e-post, passord og tofaktor (TOTP). Ingen egenregistrering.',
  'Landingsplassen registreres som militær, EASA-sertifisert eller begge. Profilen styrer roller, kontroller, farer, møteforum og myndighet.',
  'EASA-innhold fra Easy Access Rules for Aerodromes (EU) 139/2014. Felles punkter har to henvisninger og den strengeste hyppigheten.',
  'Ingen demo på nett. SMS, innhold og veiledninger hentes først etter innlogging.',
  'Ny side for EASA-plasser: Samsvarsovervåking med kravregister, funn, revisjonsprogram, rollekombinasjoner og rapporter til Luftfartstilsynet.',
  'Lokal hyppighet i SMS for kontroller og møteforum, bare strengere enn det sentrale kravet.',
  'Daglig sikkerhetskopi på serveren.'] }];
const changelogHtml = () => WEB_CHANGELOG.map(c => `<div><div class="text-sm font-semibold">${esc(c.v)} · ${esc(c.date)}</div><ul class="text-sm mt-1" style="list-style:disc;padding-left:18px">${c.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('');
/* ---- Oppstart ---- */
window.addEventListener('hashchange', () => { if (!WebGate.inside) history.replaceState(null, '', location.pathname); });
/* 1.24.0: funn og revisjoner føres i SMS. Hent SMS på nytt hver gang samsvarsovervåkingen åpnes, så listene er oppdatert. */
window.addEventListener('hashchange', () => { if (location.hash === '#samsvar' && Bevis.aid) Bevis.load(Bevis.aid, true); });
(function webBoot() {
  const h = location.hash.slice(1); if (ROUTES[h]) S.view = h;
  WebGate.start();
})();

/* ---- Opplæring i styringssystemet (1.103.0, Liam 14.12.2026) ----
   Egen side under landingsplassen: opplæringen for rollene og plassprofilen, med video, kapittel i veiledningen og kontrollspørsmål.
   Bestått gir en kvittering som ikke kan endres, og er bevis på kompetansekravene opplæringen er koblet til.
   Ledelsen ser oversikten og setter fornyelse og krav. Safety Manager lager lokale opplæringer (for eksempel vaktfunksjon på helipad).
   Serveren avgjør alt (lib/opplaering.php). Tilstanden ligger i S.ui.opl, så skjemaene tåler at siden tegnes på nytt. */
S.ui.opl = { aid: '', data: null, laster: false, feil: '', fane: 'mine', aktiv: '', svar: {}, galt: [], ov: null, lok: null, red: null, sms: null, sender: false };
const OPL_UI = { knapp: 'btn btn-sm', hoved: 'btn btn-primary btn-sm', kort: 'card p-4', chip: (t, tone) => chipT(t, tone === 'crit' ? 'bad' : tone) };
const oplO = () => S.ui.opl;
async function oplLast(alt) {
  const o = oplO(), a = curAirport(); if (!a) return;
  if (o.aid !== a.id) Object.assign(o, { aid: a.id, data: null, ov: null, lok: null, sms: null, aktiv: '', svar: {}, galt: [], red: null, fane: 'mine' });
  o.laster = true; o.feil = '';
  if (!Veiledning.lastet()) Api.call('veiledning').then(v => { if (!Veiledning.lastet()) Veiledning.sett(v); if (S.view === 'opplaering') renderMain(); }).catch(() => { /* uten lenke til kapitlet */ });
  try {
    o.data = await Api.call('oplMine', { aid: a.id });
    if (alt && o.data.oversikt) o.ov = await Api.call('oplOversikt', { aid: a.id });
    if (alt && o.data.styrer) o.lok = await Api.call('oplLokale', { aid: a.id });
  } catch (e) { o.feil = 'Opplæringen kunne ikke hentes: ' + dbMsg(e); }
  o.laster = false; if (S.view === 'opplaering') renderMain();
}
/* Rollene, avdelingene og kompetansekravene i SMS, til valgene i oppsettet og de lokale opplæringene. */
async function oplSms() {
  const o = oplO(); if (o.sms) return o.sms;
  let d = {}; try { d = (await Store.modGet('sms', o.aid)) || {}; } catch { d = {}; }
  const krav = new Map(), roller = [], avd = [];
  (Array.isArray(d.roles) ? d.roles : []).forEach(r => (r.reqs || []).forEach(q => { if (q && q.id && !krav.has(q.id)) krav.set(q.id, q.name || q.id); }));
  (Array.isArray(d.depts) ? d.depts : []).forEach(dp => { if (!dp || !dp.id) return; avd.push([dp.id, dp.name || dp.id]); (dp.reqs || []).forEach(q => { if (q && q.id && !krav.has(q.id)) krav.set(q.id, q.name || q.id); }); (dp.duties || []).forEach(u => { if (u && u.id) roller.push([u.id, (u.title || u.id) + ' (' + (dp.name || '') + ')']); }); });
  o.sms = { krav: [...krav.entries()].sort((a, b) => a[1].localeCompare(b[1], 'nb')), roller, avd };
  if (S.view === 'opplaering') renderMain();
  return o.sms;
}
const oplKapFinnes = kap => Veiledning.lastet() && Veiledning.guider().some(g => g.kapitler.some(c => c.id === kap));
function viewOpplaering() {
  const a = curAirport(); if (!a) return viewHub();
  const o = oplO();
  if (o.aid !== a.id || (!o.data && !o.laster && !o.feil)) setTimeout(() => oplLast(true), 0);
  const d = o.data, faner = [['mine', 'Min opplæring']];
  if (d && d.oversikt) faner.push(['oversikt', 'Oversikt']);
  if (d && d.styrer) faner.push(['lokale', 'Lokale opplæringer'], ['oppsett', 'Oppsett']);
  if (!faner.some(f => f[0] === o.fane)) o.fane = 'mine';
  const tabs = faner.length > 1 ? `<div class="seg seg-plain" role="tablist" aria-label="Opplæring">${faner.map(([k, l]) => `<button type="button" role="tab" aria-selected="${o.fane === k}" aria-pressed="${o.fane === k}" data-act="oplFane" data-v="${k}">${esc(l)}</button>`).join('')}</div>` : '';
  let body;
  if (o.feil) body = `<p>${esc(o.feil)}</p><button type="button" class="btn btn-sm" data-act="oplLastPaaNytt">Prøv igjen</button>`;
  else if (!d) body = '<p class="text-muted">Henter …</p>';
  else if (o.fane === 'oversikt') body = oplOversiktHtml();
  else if (o.fane === 'lokale') body = oplLokaleHtml();
  else if (o.fane === 'oppsett') body = oplOppsettHtml();
  else if (o.aktiv) { const m = d.moduler.find(x => x.id === o.aktiv); body = m ? `<h2 class="h-display text-xl mb-2">${esc(m.tittel)}</h2>${Opplaering.skjema(m, OPL_UI, o.galt, o.svar)}` : ''; }
  else body = Opplaering.liste(d, OPL_UI, { kapittel: oplKapFinnes });
  return `${head(a.name, 'Opplæring', 'Opplæringen for rollen din på landingsplassen. Se videoen eller les kapitlet, og svar på kontrollspørsmålene. Bestått opplæring registreres med kvittering og teller som kompetanse.')}
    ${tabs ? `<div class="mt-4">${tabs}</div>` : ''}<section class="card p-5 mt-4 flex flex-col gap-3 min-w-0 opl">${body}</section>`;
}
function oplOversiktHtml() {
  const o = oplO(); if (!o.ov) return '<p class="text-muted">Henter oversikten …</p>';
  return `<div class="flex flex-wrap gap-2 justify-between items-center"><p class="text-sm text-muted m-0">${o.ov.alle ? 'Alle med tilgang til landingsplassen.' : 'Personene i avdelingene dine.'} Trykk på et navn for å se kvitteringene.</p><button type="button" class="btn btn-sm" data-act="oplSkrivOversikt">Skriv ut oversikten</button></div>${Opplaering.oversikt(o.ov, OPL_UI)}
    ${o.person ? `<section class="card p-4 mt-2"><h3 class="font-semibold">Kvitteringer: ${esc(o.person.navn)}</h3>${o.person.liste.length ? `<ul class="opl-hist">${o.person.liste.map(k => `<li>${esc(Opplaering.dato(k.dato))} · ${esc(k.tittel)} (versjon ${esc(k.versjon)}, ${k.kanal === 'app' ? 'LuBaS APP' : 'portalen'}) <button type="button" class="btn btn-sm btn-ghost" data-act="oplKvittering" data-id="${esc(k.id)}">Vis kvitteringen</button></li>`).join('')}</ul>` : '<p class="text-sm">Ingen kvitteringer ennå.</p>'}</section>` : ''}`;
}
function oplOppsettHtml() {
  const o = oplO(), d = o.ov; if (!d) return '<p class="text-muted">Henter …</p>';
  if (!o.sms) setTimeout(oplSms, 0);
  const s = d.oppsett, sms = o.sms || { krav: [] };
  if (!o.opps) o.opps = { intervall: String(s.intervall), av: [...s.av], krav: [...s.krav] };
  const p = o.opps;
  return `<div class="flex flex-col gap-4 max-w-3xl">
    <div><label class="label" for="oplIv">Fornyelse (måneder, 0 = ingen)</label><input id="oplIv" class="input" type="number" min="${s.easa ? 1 : 0}" max="${s.easa ? 24 : 60}" data-bind="ui.opl.opps.intervall" value="${esc(p.intervall)}" style="max-width:140px">
      <p class="text-xs text-muted mt-1">${s.easa ? 'EASA: høyst 24 måneder (ADR.OR.D.017(f)(1)). Fornyelse de siste tre kalendermånedene før utløpet gir nytt intervall fra utløpsdatoen.' : 'Settes lokalt. Fornyelse de siste tre kalendermånedene før utløpet gir nytt intervall fra utløpsdatoen.'}</p></div>
    <fieldset><legend class="label">Opplæringer som gjelder på landingsplassen</legend>${d.moduler.map(m => `<label class="flex gap-2 items-start text-sm mt-1"><input type="checkbox" data-act="oplAvTog" data-id="${esc(m.id)}" ${p.av.includes(m.id) ? '' : 'checked'}> <span>${esc(m.tittel)}${m.lokal ? ' <span class="text-muted">(lokal)</span>' : ''}<span class="block text-xs text-muted">${esc(m.gjelder.map(g => Opplaering.GJELDER[g] || 'Rolle eller avdeling i SMS').join(', '))}${m.henvisning ? ' · ' + esc(m.henvisning) : ''}</span></span></label>`).join('')}</fieldset>
    <fieldset><legend class="label">Kompetansekrav som hele opplæringen er bevis for</legend><p class="text-xs text-muted">I tillegg til kravene hver opplæring er koblet til (for eksempel SMS-opplæring for alt personell). Kravet er oppfylt når personen har fullført all opplæring som gjelder for henne eller ham.</p>
      ${sms.krav.length ? sms.krav.map(([id, navn]) => `<label class="flex gap-2 items-center text-sm mt-1"><input type="checkbox" data-act="oplKravTog" data-id="${esc(id)}" ${p.krav.includes(id) ? 'checked' : ''}> ${esc(navn)}</label>`).join('') : '<p class="text-sm">Ingen kompetansekrav i SMS ennå.</p>'}</fieldset>
    <div><button type="button" class="btn btn-primary" data-act="oplOppsettLagre">Lagre oppsettet</button>${s.endret ? `<span class="text-xs text-muted ml-2">Sist endret ${esc(fmtTid(s.endret))} av ${esc(s.endretAv || '')}</span>` : ''}</div></div>`;
}
function oplNyRed(m) {
  return m ? JSON.parse(JSON.stringify({ ...m, kreverNy: false })) : { id: null, tittel: '', innhold: '', gjelder: ['skriv'], krav: [], videoRef: '', vakt: false, arkivert: false, kreverNy: false, sporsmal: [{ tekst: '', valg: ['', ''], riktig: 0 }] };
}
function oplLokaleHtml() {
  const o = oplO(); if (!o.lok) return '<p class="text-muted">Henter …</p>';
  if (!o.sms) setTimeout(oplSms, 0);
  if (o.red) return oplRedHtml();
  return `<div class="flex justify-between items-center flex-wrap gap-2"><p class="text-sm text-muted m-0">Egne opplæringer for landingsplassen, for eksempel vaktfunksjon på helipad. De får egen video, egne kontrollspørsmål og kobling til et lokalt kompetansekrav.</p><button type="button" class="btn btn-primary btn-sm" data-act="oplLokNy">Opprett lokal opplæring</button></div>
    ${o.lok.length ? `<ul class="opl-liste">${o.lok.map(m => `<li class="card p-4 opl-modul"><div class="opl-topp"><h3 class="opl-tittel">${esc(m.tittel)}</h3>${m.arkivert ? chipT('Arkivert', '') : chipT('Versjon ' + m.versjon, 'ok')}</div>
      <p class="opl-meta">${m.sporsmal.length} kontrollspørsmål${m.videoRef ? ' · med video' : ''}</p><div class="opl-knapper"><button type="button" class="btn btn-sm" data-act="oplLokRed" data-id="${esc(m.id)}">Endre opplæringen</button></div></li>`).join('')}</ul>` : '<p class="text-sm">Ingen lokale opplæringer ennå.</p>'}`;
}
function oplRedHtml() {
  const o = oplO(), r = o.red, sms = o.sms || { krav: [], roller: [], avd: [] };
  const valg = [['alle', 'Alle med tilgang'], ['skriv', 'Alle som melder fra (ikke lesetilgang)'], ['leder', 'Avdelingsledere'], ['ledelse', 'Ledelsen'], ...sms.roller.map(([id, l]) => ['duty:' + id, 'Rolle: ' + l]), ...sms.avd.map(([id, l]) => ['dept:' + id, 'Avdeling: ' + l])];
  return `<div class="flex flex-col gap-4 max-w-3xl">
    <h2 class="h-display text-xl">${r.id ? 'Endre lokal opplæring' : 'Opprett lokal opplæring'}</h2>
    <div><label class="label" for="oplRT">Tittel</label><input id="oplRT" class="input" maxlength="120" data-bind="ui.opl.red.tittel" value="${esc(r.tittel)}" placeholder="For eksempel «Vaktfunksjon på helipad»"></div>
    <div><label class="label" for="oplRI">Opplæringen (tekst)</label><textarea id="oplRI" class="textarea" rows="6" maxlength="6000" data-bind="ui.opl.red.innhold">${esc(r.innhold)}</textarea><p class="text-xs text-muted">Tom linje gir nytt avsnitt.</p></div>
    <div><span class="label">Video</span>${r.videoRef ? `<p class="text-sm">Video er lastet opp. <button type="button" class="btn btn-sm btn-ghost" data-act="oplLokVideoFjern">Fjern videoen</button></p>` : ''}<label class="btn btn-sm">Last opp video (MP4)<input type="file" id="oplRV" accept="video/mp4" hidden data-change="oplLokVideo"></label></div>
    <fieldset><legend class="label">Gjelder for</legend>${valg.map(([v, l]) => `<label class="flex gap-2 items-center text-sm mt-1"><input type="checkbox" data-act="oplRedGj" data-v="${esc(v)}" ${r.gjelder.includes(v) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</fieldset>
    <fieldset><legend class="label">Bevis for kompetansekrav</legend>${sms.krav.length ? sms.krav.map(([id, navn]) => `<label class="flex gap-2 items-center text-sm mt-1"><input type="checkbox" data-act="oplRedKrav" data-v="${esc(id)}" ${r.krav.includes(id) ? 'checked' : ''}> ${esc(navn)}</label>`).join('') : '<p class="text-sm">Ingen kompetansekrav i SMS ennå. Lag kravet under Organisasjon og kompetanse først.</p>'}</fieldset>
    <fieldset class="flex flex-col gap-3"><legend class="label">Kontrollspørsmål (velg riktig svar)</legend>
      ${r.sporsmal.map((q, i) => `<div class="card p-3 flex flex-col gap-2"><label class="label" for="oplQ${i}">Spørsmål ${i + 1}</label><input id="oplQ${i}" class="input" maxlength="300" data-bind="ui.opl.red.sporsmal.${i}.tekst" value="${esc(q.tekst)}">
        ${q.valg.map((v, j) => `<div class="flex gap-2 items-center"><input type="radio" name="oplRk${i}" aria-label="Riktig svar" data-act="oplRedRiktig" data-i="${i}" data-j="${j}" ${q.riktig === j ? 'checked' : ''}><input class="input" maxlength="200" aria-label="Svar ${j + 1}" data-bind="ui.opl.red.sporsmal.${i}.valg.${j}" value="${esc(v)}"></div>`).join('')}
        <div class="flex gap-2">${q.valg.length < 5 ? `<button type="button" class="btn btn-sm" data-act="oplRedValg" data-i="${i}">Legg til svar</button>` : ''}${q.valg.length > 2 ? `<button type="button" class="btn btn-sm btn-ghost" data-act="oplRedValgUt" data-i="${i}">Fjern siste svar</button>` : ''}${r.sporsmal.length > 1 ? `<button type="button" class="btn btn-sm btn-ghost btn-danger" data-act="oplRedQUt" data-i="${i}">Fjern spørsmålet</button>` : ''}</div></div>`).join('')}
      ${r.sporsmal.length < 15 ? '<div><button type="button" class="btn btn-sm" data-act="oplRedQ">Legg til spørsmål</button></div>' : ''}</fieldset>
    <label class="flex gap-2 items-center text-sm"><input type="checkbox" data-bind="ui.opl.red.vakt" ${r.vakt ? 'checked' : ''}> Kreves for vakten i HeliAPP (advarsel når «Start vakten» trykkes uten bestått opplæring)</label>
    ${r.id ? `<label class="flex gap-2 items-center text-sm"><input type="checkbox" data-bind="ui.opl.red.kreverNy" ${r.kreverNy ? 'checked' : ''}> Alle må ta opplæringen på nytt når teksten, videoen eller spørsmålene er endret</label>
      <label class="flex gap-2 items-center text-sm"><input type="checkbox" data-bind="ui.opl.red.arkivert" ${r.arkivert ? 'checked' : ''}> Arkiver opplæringen (kvitteringene står)</label>` : ''}
    <div class="flex gap-2"><button type="button" class="btn" data-act="oplRedAvbryt">Avbryt</button><button type="button" class="btn btn-primary" data-act="oplRedLagre" ${o.sender ? 'disabled' : ''}>Lagre opplæringen</button></div></div>`;
}
async function oplVisKvittering(id) {
  try { const k = await Api.call('oplKvittering', { id }); if (!Opplaering.skrivUt(Opplaering.kvitteringDok(k, LOGO_LYS))) Toast.err('Nettleseren blokkerte utskriftsvinduet.'); }
  catch (e) { Toast.err(dbMsg(e)); }
}
async function oplSpillVideo(el) {
  const o = oplO(), kap = el.dataset.kap, m = (o.data && o.data.moduler || []).find(x => (x.kapittel && x.kapittel === kap) || x.id === o.aktiv) || {};
  const boks = el.closest('.opl-video') || (el.closest('.opl-modul') || document).querySelector('.opl-video'); if (!boks) return;
  el.disabled = true; el.textContent = 'Henter videoen …';
  try {
    let blob;
    if (m.videoRef) blob = await Api.download(o.aid, m.videoRef);
    else { const res = await Api.raw('veiledningVideo', { id: kap }); if (!res.ok) { const j = await res.json().catch(() => ({})); throw { code: j.code || 'error', message: j.message || 'Videoen kunne ikke hentes.' }; } blob = await res.blob(); }
    boks.innerHTML = `<video controls autoplay playsinline preload="auto" src="${URL.createObjectURL(blob)}" aria-label="Opplæringsvideo" style="width:100%;max-height:60vh;border-radius:6px;background:#000"></video>`;
  } catch (e) { el.disabled = false; el.textContent = 'Se videoen'; Toast.err(dbMsg(e)); }
}
document.addEventListener('change', e => { const t = e.target; if (t && t.matches && t.matches('#oplSkjema input[type=radio]')) oplO().svar[t.name] = Number(t.value); });
Object.assign(Changes, {
  async oplLokVideo(el) {
    const o = oplO(), f = el.files && el.files[0]; if (!f || !o.red) return;
    if (f.type && f.type !== 'video/mp4') { Toast.err('Velg en MP4-fil.'); return; }
    o.sender = true; renderMain();
    try { const r = await Api.upload(o.aid, f); o.red.videoRef = r.ref; Toast.ok('Videoen er lastet opp. Lagre opplæringen for å ta den i bruk.'); } catch (e) { Toast.err(dbMsg(e)); }
    o.sender = false; renderMain();
  }
});
Object.assign(Actions, {
  oplFane(el) { const o = oplO(); o.fane = el.dataset.v; o.aktiv = ''; o.person = null; o.opps = null; if (o.fane !== 'mine' && !o.ov && o.data && o.data.oversikt) oplLast(true); renderMain(); },
  oplLastPaaNytt() { oplLast(true); },
  oplStart(el) { const o = oplO(); o.aktiv = el.dataset.id; o.svar = {}; o.galt = []; renderMain(); window.scrollTo(0, 0); },
  oplAvbryt() { const o = oplO(); o.aktiv = ''; o.svar = {}; o.galt = []; renderMain(); },
  oplVideo(el) { oplSpillVideo(el); },
  oplKapittel(el) {
    const kap = el.dataset.kap, g = Veiledning.guider().find(x => x.kapitler.some(c => c.id === kap)); if (!g) return;
    S.ui.modal = { kind: 'help', guide: g.id }; renderModal(); Actions.veilGaTil({ dataset: { g: g.id, kap } });
  },
  async oplSend() {
    const o = oplO(), m = (o.data.moduler || []).find(x => x.id === o.aktiv), f = $('#oplSkjema'); if (!m || !f || o.sender) return;
    const svar = Opplaering.svar(f, m); if (!svar) { Toast.err('Svar på alle spørsmålene.'); return; }
    o.sender = true;
    try {
      const r = await Api.call('oplFullfor', { aid: o.aid, modul: m.id, svar, kanal: 'portal' });
      if (r.bestatt) { Toast.ok(`Bestått: ${r.riktige} av ${r.antall} riktige. Opplæringen er registrert.`); o.aktiv = ''; o.svar = {}; o.galt = []; await oplLast(o.fane !== 'mine'); }
      else { o.galt = r.feil; Toast.err(`${r.riktige} av ${r.antall} riktige. Les teksten igjen og svar på spørsmålene som er merket.`); renderMain(); }
    } catch (e) { Toast.err(dbMsg(e)); }
    o.sender = false;
  },
  oplKvittering(el) { oplVisKvittering(el.dataset.id); },
  async oplPerson(el) {
    const o = oplO(), p = (o.ov.personer || []).find(x => x.id === el.dataset.id); if (!p) return;
    try { o.person = { navn: p.navn, liste: await Api.call('oplHistorikk', { aid: o.aid, bruker: p.id }) }; renderMain(); } catch (e) { Toast.err(dbMsg(e)); }
  },
  oplSkrivOversikt() { const o = oplO(), a = curAirport(); if (!o.ov || !a) return; if (!Opplaering.skrivUt(Opplaering.oversiktDok(o.ov, a.name, LOGO_LYS))) Toast.err('Nettleseren blokkerte utskriftsvinduet.'); },
  oplAvTog(el) { const p = oplO().opps; if (!p) return; const id = el.dataset.id; p.av = el.checked ? p.av.filter(x => x !== id) : [...new Set([...p.av, id])]; },
  oplKravTog(el) { const p = oplO().opps; if (!p) return; const id = el.dataset.id; p.krav = el.checked ? [...new Set([...p.krav, id])] : p.krav.filter(x => x !== id); },
  async oplOppsettLagre() {
    const o = oplO(), p = o.opps; if (!p) return;
    const iv = Number(p.intervall); if (!Number.isInteger(iv)) { Toast.err('Skriv intervallet som et helt antall måneder.'); return; }
    try { await Api.call('oplOppsett', { aid: o.aid, intervall: iv, av: p.av, krav: p.krav }); o.opps = null; Toast.ok('Oppsettet for opplæringen er lagret.'); await oplLast(true); } catch (e) { Toast.err(dbMsg(e)); }
  },
  oplLokNy() { oplO().red = oplNyRed(null); renderMain(); },
  oplLokRed(el) { const o = oplO(); o.red = oplNyRed((o.lok || []).find(x => x.id === el.dataset.id)); renderMain(); },
  oplRedAvbryt() { oplO().red = null; renderMain(); },
  oplRedGj(el) { const r = oplO().red, v = el.dataset.v; r.gjelder = el.checked ? [...new Set([...r.gjelder, v])] : r.gjelder.filter(x => x !== v); },
  oplRedKrav(el) { const r = oplO().red, v = el.dataset.v; r.krav = el.checked ? [...new Set([...r.krav, v])] : r.krav.filter(x => x !== v); },
  oplRedRiktig(el) { const r = oplO().red; r.sporsmal[+el.dataset.i].riktig = +el.dataset.j; el.checked = true; },
  oplRedValg(el) { oplO().red.sporsmal[+el.dataset.i].valg.push(''); renderMain(); },
  oplRedValgUt(el) { const q = oplO().red.sporsmal[+el.dataset.i]; q.valg.pop(); if (q.riktig >= q.valg.length) q.riktig = 0; renderMain(); },
  oplRedQ() { oplO().red.sporsmal.push({ tekst: '', valg: ['', ''], riktig: 0 }); renderMain(); },
  oplRedQUt(el) { oplO().red.sporsmal.splice(+el.dataset.i, 1); renderMain(); },
  oplLokVideoFjern() { oplO().red.videoRef = ''; renderMain(); },
  async oplRedLagre() {
    const o = oplO(), r = o.red; if (!r || o.sender) return;
    if (!r.tittel.trim()) { Toast.err('Skriv en tittel.'); return; }
    if (!r.gjelder.length) { Toast.err('Velg hvem opplæringen gjelder for.'); return; }
    if (r.sporsmal.some(q => !q.tekst.trim() || q.valg.some(v => !String(v).trim()))) { Toast.err('Fyll ut alle spørsmålene og svarene.'); return; }
    o.sender = true;
    try {
      const x = { tittel: r.tittel, innhold: r.innhold, gjelder: r.gjelder, krav: r.krav, videoRef: r.videoRef || '', vakt: !!r.vakt, arkivert: !!r.arkivert, kreverNy: !!r.kreverNy, sporsmal: r.sporsmal.map(q => ({ tekst: q.tekst, valg: q.valg, riktig: q.riktig })) };
      if (r.id) x.id = r.id;
      await Api.call('oplLokalLagre', { aid: o.aid, x }); o.red = null; Toast.ok('Den lokale opplæringen er lagret.'); await oplLast(true);
    } catch (e) { Toast.err(dbMsg(e)); }
    o.sender = false; renderMain();
  }
});
MODULES.push({ id: 'opplaering', short: 'SMS', name: 'SMS – Opplæring', status: 'aktiv', inSms: true, desc: 'Opplæring i styringssystemet med video, kontrollspørsmål og kvittering. Bevis på kompetansekravene.' });
ROUTES.opplaering = { group: 'client', label: 'Opplæring' };
MOD_CLS.opplaering = 'm-sms'; ROUTE_MOD.opplaering = 'sms';

/* ---- Bevisste avvik fra systemet (1.105.0, Liam 14.12.2026) ----
   LuBaS sier fra når noen gjør noe de ikke kan eller bør. Personen kan gå videre med en begrunnelse (bevisst overstyring).
   Her ser ledelsen og lesetilgang alle overstyringene på plassen, og andre sine egne. Ledelsen vurderer dem (ikke sine egne),
   og Safety Manager kan gjøre en regel om til sperre. Serveren sjekker tilgangen og gir bare data fra plassen. */
S.ui.ov = { aid: '', data: null, laster: false, feil: '', fane: 'liste', regel: '', person: '', fra: '', til: '', vurder: null, sperrer: null, sender: false };
const ovO = () => S.ui.ov;
async function ovLast() {
  const o = ovO(), a = curAirport(); if (!a) return;
  if (o.aid !== a.id) Object.assign(o, { aid: a.id, data: null, fane: 'liste', regel: '', person: '', fra: '', til: '', vurder: null, sperrer: null });
  o.laster = true; o.feil = '';
  try { o.data = await Api.call('ovListe', { aid: a.id }); o.sperrer = null; }
  catch (e) { o.feil = 'Overstyringene kunne ikke hentes: ' + dbMsg(e); }
  o.laster = false; if (S.view === 'overstyring') renderMain();
}
function ovUtvalg() {
  const o = ovO(), d = o.data; if (!d) return [];
  return d.rader.filter(r => (!o.regel || r.regel === o.regel) && (!o.person || r.bruker === o.person) && (!o.fra || r.dato >= o.fra) && (!o.til || r.dato <= o.til));
}
const ovVurdChip = r => r.vurdering ? chipT(r.vurdering.tekst, r.vurdering.utfall === 'godtatt' ? 'ok' : 'warn') : chipT('Ikke vurdert', 'warn');
function viewOverstyring() {
  const a = curAirport(); if (!a) return viewHub();
  const o = ovO();
  if (o.aid !== a.id || (!o.data && !o.laster && !o.feil)) setTimeout(ovLast, 0);
  const d = o.data, faner = [['liste', 'Overstyringer'], ['oppsummering', 'Oppsummering']];
  if (d && d.styrer) faner.push(['oppsett', 'Oppsett']);
  if (!faner.some(f => f[0] === o.fane)) o.fane = 'liste';
  const tabs = `<div class="seg seg-plain" role="tablist" aria-label="Bevisste avvik">${faner.map(([k, l]) => `<button type="button" role="tab" aria-selected="${o.fane === k}" aria-pressed="${o.fane === k}" data-act="ovFane" data-v="${k}">${esc(l)}</button>`).join('')}</div>`;
  let body;
  if (o.feil) body = `<p>${esc(o.feil)}</p><button type="button" class="btn btn-sm" data-act="ovLastPaaNytt">Prøv igjen</button>`;
  else if (!d) body = '<p class="text-muted">Henter …</p>';
  else if (o.fane === 'oppsett') body = ovOppsettHtml();
  else if (o.fane === 'oppsummering') body = ovSumHtml();
  else body = ovListeHtml();
  return `${head(a.name, 'Bevisste avvik fra systemet', 'LuBaS sier fra når noen gjør noe de ikke kan eller bør. Den som går videre likevel, skriver en begrunnelse. Overstyringen logges, og ledelsen vurderer den. Oversikten er underlag for ledelsens gjennomgang.')}
    <div class="mt-4">${tabs}</div><section class="card p-5 mt-4 flex flex-col gap-3 min-w-0">${body}</section>`;
}
function ovListeHtml() {
  const o = ovO(), d = o.data, rader = ovUtvalg();
  const personer = [...new Map(d.rader.map(r => [r.bruker, r.navn])).entries()].sort((x, y) => x[1].localeCompare(y[1], 'nb'));
  const filter = `<div class="flex flex-wrap gap-3 items-end">
    <div><label class="label" for="ovRegel">Regel</label><select id="ovRegel" class="input" data-bind="ui.ov.regel" data-change="ovFilter"><option value="">Alle regler</option>${d.regler.map(r => `<option value="${esc(r.id)}" ${o.regel === r.id ? 'selected' : ''}>${esc(r.tittel)}</option>`).join('')}</select></div>
    ${d.alle ? `<div><label class="label" for="ovPerson">Person</label><select id="ovPerson" class="input" data-bind="ui.ov.person" data-change="ovFilter"><option value="">Alle</option>${personer.map(([id, n]) => `<option value="${esc(id)}" ${o.person === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>` : ''}
    <div><label class="label" for="ovFra">Fra</label><input id="ovFra" class="input" type="date" data-bind="ui.ov.fra" data-change="ovFilter" value="${esc(o.fra)}"></div>
    <div><label class="label" for="ovTil">Til</label><input id="ovTil" class="input" type="date" data-bind="ui.ov.til" data-change="ovFilter" value="${esc(o.til)}"></div>
    <button type="button" class="btn btn-sm" data-act="ovCsv" ${rader.length ? '' : 'disabled'}>Eksporter CSV</button>
    <button type="button" class="btn btn-sm" data-act="ovSkrivUt" ${rader.length ? '' : 'disabled'}>Skriv ut rapport</button></div>`;
  const forklaring = `<p class="text-sm text-muted m-0">${d.alle ? 'Alle overstyringene på landingsplassen.' : 'Dine egne overstyringer.'} ${rader.length} av ${d.rader.length} vises.</p>`;
  if (!rader.length) return `${filter}${forklaring}<p class="text-muted">${d.rader.length ? 'Ingen overstyringer i utvalget.' : 'Ingen bevisste overstyringer er registrert.'}</p>`;
  return `${filter}${forklaring}<ul class="flex flex-col gap-3">${rader.map(r => `<li class="card p-4 flex flex-col gap-1">
    <div class="flex flex-wrap gap-2 items-center justify-between"><span class="font-semibold">${esc(r.tittel)}</span>${ovVurdChip(r)}</div>
    <div class="text-sm">${esc(r.hva)}</div>
    <div class="text-sm"><b>Begrunnelse:</b> ${esc(r.begrunnelse)}</div>
    <div class="text-xs text-muted">${esc(fmtTid(r.at))} · ${esc(r.navn)} · ${esc(r.henvisning)}</div>
    ${r.vurdering ? `<div class="text-xs text-muted">Vurdert av ${esc(r.vurdering.av)} ${esc(fmtTid(r.vurdering.at))}${r.vurdering.merknad ? ': ' + esc(r.vurdering.merknad) : ''}</div>` : ''}
    ${!r.vurdering && d.kanVurdere && r.bruker !== (ME() || {}).id ? (o.vurder && o.vurder.id === r.id ? ovVurderHtml(r) : `<div><button type="button" class="btn btn-sm" data-act="ovVurderApne" data-id="${esc(r.id)}">Vurder overstyringen</button></div>`) : ''}
  </li>`).join('')}</ul>`;
}
function ovVurderHtml(r) {
  const v = ovO().vurder;
  return `<div class="flex flex-col gap-2 mt-2"><label class="label" for="ovMerk">Merknad</label><textarea id="ovMerk" class="input" rows="2" data-bind="ui.ov.vurder.merknad" placeholder="Hva er gjort, eller hva skal følges opp?">${esc(v.merknad || '')}</textarea>
    <div class="flex flex-wrap gap-2"><button type="button" class="btn btn-primary btn-sm" data-act="ovVurder" data-id="${esc(r.id)}" data-v="godtatt">Godta</button><button type="button" class="btn btn-sm" data-act="ovVurder" data-id="${esc(r.id)}" data-v="oppfolging">Følg opp</button><button type="button" class="btn btn-sm" data-act="ovVurderLukk">Avbryt</button></div>
    <p class="text-xs text-muted m-0">Følg opp krever en merknad. Trenger det en sak eller et tiltak, oppretter du det i SMS.</p></div>`;
}
/* Oppsummering per regel og per person: underlaget til ledelsens gjennomgang. */
function ovTellinger(rader) {
  const regel = new Map(), person = new Map();
  rader.forEach(r => { regel.set(r.tittel, (regel.get(r.tittel) || 0) + 1); person.set(r.navn, (person.get(r.navn) || 0) + 1); });
  const sort = m => [...m.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'nb'));
  return { regel: sort(regel), person: sort(person), ikke: rader.filter(r => !r.vurdering).length, folg: rader.filter(r => r.vurdering && r.vurdering.utfall === 'oppfolging').length };
}
function ovSumHtml() {
  const o = ovO(), rader = ovUtvalg(), t = ovTellinger(rader);
  const tab = (tittel, l) => `<div><h3 class="font-semibold">${esc(tittel)}</h3>${l.length ? `<table class="tbl text-sm"><thead><tr><th>${esc(tittel === 'Per regel' ? 'Regel' : 'Person')}</th><th>Antall</th></tr></thead><tbody>${l.map(([n, c]) => `<tr><td>${esc(n)}</td><td>${c}</td></tr>`).join('')}</tbody></table>` : '<p class="text-muted text-sm">Ingen.</p>'}</div>`;
  return `<p class="text-sm m-0">${rader.length} overstyringer i utvalget. ${t.ikke} er ikke vurdert. ${t.folg} følges opp.${o.fra || o.til ? ` Periode: ${esc(o.fra || 'start')} til ${esc(o.til || 'i dag')}.` : ''}</p>
    <div class="grid gap-4 md:grid-cols-2">${tab('Per regel', t.regel)}${o.data.alle ? tab('Per person', t.person) : ''}</div>`;
}
function ovOppsettHtml() {
  const o = ovO(), d = o.data;
  if (!o.sperrer) o.sperrer = [...d.sperrer];
  return `<div class="flex flex-col gap-3 max-w-3xl"><p class="text-sm m-0">Som standard advarer LuBaS og lar personen gå videre med en begrunnelse. En regel som gjøres om til sperre, kan ikke overstyres på denne plassen. Reglene kan ikke slås av.</p>
    <fieldset><legend class="label">Regler som er sperre</legend>${d.regler.map(r => `<label class="flex gap-2 items-start text-sm mt-1"><input type="checkbox" data-act="ovSperreTog" data-id="${esc(r.id)}" ${o.sperrer.includes(r.id) ? 'checked' : ''}><span>${esc(r.tittel)} <span class="text-xs text-muted">(område ${r.omrade}, ${esc(r.henvisning)})</span></span></label>`).join('')}</fieldset>
    <div><button type="button" class="btn btn-primary" data-act="ovOppsettLagre" ${o.sender ? 'disabled' : ''}>Lagre oppsettet</button></div></div>`;
}
function ovRapportDok(rader, a) {
  const o = ovO(), t = ovTellinger(rader), d = new Date().toLocaleDateString('nb-NO');
  const rad = r => `<tr><td>${esc(r.dato)}</td><td>${esc(r.navn)}</td><td>${esc(r.tittel)}</td><td>${esc(r.hva)}</td><td>${esc(r.begrunnelse)}</td><td>${esc(r.henvisning)}</td><td>${r.vurdering ? esc(r.vurdering.tekst + (r.vurdering.merknad ? ': ' + r.vurdering.merknad : '') + ' (' + r.vurdering.av + ')') : 'Ikke vurdert'}</td></tr>`;
  return `<!DOCTYPE html><html lang="nb"><head><meta charset="utf-8"><title>Bevisste avvik fra systemet – ${esc(a.name)}</title><style>body{font:12px/1.4 system-ui,sans-serif;margin:24px;color:#0B1626}h1{font-size:18px}table{border-collapse:collapse;width:100%;margin-top:12px}th,td{border:1px solid #D5DBE1;padding:4px 6px;text-align:left;vertical-align:top}th{background:#F3F5F7}img{height:36px}</style></head><body>
    <img src="${LOGO_LYS}" alt=""><h1>Bevisste avvik fra systemet</h1><p>${esc(a.name)} · utskrift ${esc(d)}${o.fra || o.til ? ` · periode ${esc(o.fra || 'start')} til ${esc(o.til || 'i dag')}` : ''}</p>
    <p>${rader.length} overstyringer. ${t.ikke} er ikke vurdert. ${t.folg} følges opp. Per regel: ${t.regel.map(([n, c]) => esc(n) + ' ' + c).join(', ') || 'ingen'}.</p>
    <table><thead><tr><th>Dato</th><th>Person</th><th>Regel</th><th>Hva</th><th>Begrunnelse</th><th>Henvisning</th><th>Vurdering</th></tr></thead><tbody>${rader.map(rad).join('')}</tbody></table></body></html>`;
}
Object.assign(Actions, {
  ovFane(el) { ovO().fane = el.dataset.v; renderMain(); },
  ovLastPaaNytt() { ovLast(); },
  ovVurderApne(el) { ovO().vurder = { id: el.dataset.id, merknad: '' }; renderMain(); },
  ovVurderLukk() { ovO().vurder = null; renderMain(); },
  async ovVurder(el) {
    const o = ovO(); if (o.sender) return; o.sender = true;
    try { o.data = await Api.call('ovVurder', { aid: o.aid, id: el.dataset.id, utfall: el.dataset.v, merknad: (o.vurder && o.vurder.merknad) || '' }); o.vurder = null; Toast.ok('Vurderingen er lagret. Oppgaven i SMS er satt som utført.'); }
    catch (e) { Toast.err(dbMsg(e)); }
    o.sender = false; renderMain();
  },
  ovSperreTog(el) { const o = ovO(), id = el.dataset.id; o.sperrer = o.sperrer.includes(id) ? o.sperrer.filter(x => x !== id) : [...o.sperrer, id]; },
  async ovOppsettLagre() {
    const o = ovO(); if (o.sender) return; o.sender = true;
    try { o.data = await Api.call('ovOppsett', { aid: o.aid, sperrer: o.sperrer || [] }); o.sperrer = null; Toast.ok('Oppsettet er lagret.'); }
    catch (e) { Toast.err(dbMsg(e)); }
    o.sender = false; renderMain();
  },
  ovCsv() {
    const a = curAirport(), rader = ovUtvalg(); if (!a || !rader.length) return;
    const rows = [['Dato', 'Tid', 'Person', 'Regel', 'Hva', 'Begrunnelse', 'Henvisning', 'Vurdering', 'Merknad', 'Vurdert av']].concat(rader.map(r => [r.dato, r.at, r.navn, r.tittel, r.hva, r.begrunnelse, r.henvisning, r.vurdering ? r.vurdering.tekst : 'Ikke vurdert', r.vurdering ? r.vurdering.merknad || '' : '', r.vurdering ? r.vurdering.av : '']));
    offerDownload(`bevisste-avvik-${lppDay()}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  },
  ovSkrivUt() { const a = curAirport(), rader = ovUtvalg(); if (!a || !rader.length) return; if (!Opplaering.skrivUt(ovRapportDok(rader, a))) Toast.err('Nettleseren blokkerte utskriftsvinduet.'); }
});
Changes.ovFilter = () => renderMain();
MODULES.push({ id: 'overstyring', short: 'SMS', name: 'SMS – Bevisste avvik', status: 'aktiv', inSms: true, desc: 'Bevisste overstyringer med begrunnelse, vurdering fra ledelsen og regler som er gjort om til sperre.' });
ROUTES.overstyring = { group: 'client', label: 'Bevisste avvik' };
MOD_CLS.overstyring = 'm-sms'; ROUTE_MOD.overstyring = 'sms';
