/* ---------- Nettversjonen ----------
   Kobler portalen til serveren (api.php) i stedet for fellesmappen. Lastes etter portal.js og bytter ut lagring, innlogging
   og brukeradministrasjon.
   Nettversjonen har ingen demo. Siden inneholder bare innloggingen; SMS, innhold og veiledninger hentes fra serveren etter innlogging.
   Tilgangen avgjøres på serveren. Det som står her, er bare visning: nettleseren får aldri data fra andre landingsplasser enn brukerens egne.
   Utviklet ved bruk av kunstig intelligens (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk. */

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
    if (['login', 'totp', 'changePassword', 'logout'].includes(f) && j.r && j.r.csrf) this.csrf = j.r.csrf; /* ny nøkkel etter innlogging */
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
    const before = AUTHUSER ? JSON.stringify([AUTHUSER.role, AUTHUSER.airportIds, AUTHUSER.funcs]) : '';
    AUTHUSER = { ...(AUTHUSER || {}), ...r.user, local: true };
    if (r.admins != null) ADMIN_N = r.admins;
    if (before && before !== JSON.stringify([AUTHUSER.role, AUTHUSER.airportIds, AUTHUSER.funcs])) { S.role.canAdmin = AUTHUSER.role === 'admin'; S.role.readOnly = AUTHUSER.role === 'reader' || AUTHUSER.role === 'mlfm'; }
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
    async modGet(mod, aid) { const r = await Api.call('modGet', { mod, aid }); ver[key(mod, aid)] = r.versjon; const d = r.data; return d && typeof d === 'object' && Object.keys(d).length ? d : null; },
    async modPatch(mod, aid, p, opts) { const r = await Api.call('modPatch', { mod, aid, patch: p, adminOp: !!(opts && opts.adminOp) }); ver[key(mod, aid)] = r.versjon; return r.data; },
    modWatch(mod, aid, cb) {
      const k = key(mod, aid);
      const t = setInterval(async () => {
        if (document.visibilityState !== 'visible') return;
        try { const r = await Api.call('modVersion', { mod, aid }); if (ver[k] === undefined) { ver[k] = r.versjon; return; }
          if (r.versjon !== ver[k]) { const g = await Api.call('modGet', { mod, aid }); ver[k] = g.versjon; cb(g.data || {}); } } catch { /* prøver igjen */ }
      }, 6000);
      return () => clearInterval(t);
    },
    smsInbox: (aid, msg) => Api.call('smsInbox', { from: msg.fromAid || '', to: aid, msg }),
    clearUserData: () => Api.call('clearUserData'),
    feedbackList: () => Api.call('fbList'), feedbackAdd: x => Api.call('fbAdd', { x }), feedbackSet: (id, patch) => Api.call('fbSet', { id, patch }),
    mlfmList: aid => Api.call('mlfmList', { aid: aid || '' }), mlfmAdd: x => Api.call('mlfmAdd', { x }), mlfmSet: (id, patch, entry) => Api.call('mlfmSet', { id, patch, entry: entry || null }),
    backupList: () => Api.call('backupList'),
    async backupRead() { throw { code: 'unsupported', message: 'Gjenoppretting fra sikkerhetskopi gjøres på serveren. Se driftsveiledningen.' }; }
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
['list', 'create', 'update', 'resetPw', 'remove'].forEach(k => { const folder = UserSvc[k]; UserSvc[k] = (...a) => (webLogin() ? ServerUsers[k] : folder)(...a); });
refreshStaff = async function () { if (!webLogin()) { if (!FOLDER) return; try { const all = await FolderAuth.all(); S.staff = staffOf(all); S.contacts = smContacts(all); } catch { /* neste gang */ } return; } if (Store.b && Store.b.refresh) return Store.b.refresh(); };

/* ---- Innlogging: e-post og passord, så tofaktor (TOTP). Første gang settes tofaktor opp med QR-kode. ---- */
const WebGate = {
  inside: false,
  note: () => `<div class="card p-3 text-xs text-muted" style="line-height:1.5">Landingsplassportalen på nett er for ugradert informasjon. Registrer ikke gradert informasjon her. ${esc(VER)}.<br>${esc(KI_MARK)}</div>`,
  login(msg) {
    Gate.shell(`${BRAND(true)}<div><h1 class="h-display text-[30px] mt-1">Logg inn</h1></div>${Gate.err(msg)}
      <form data-submit="webLogin" class="flex flex-col gap-3">
        <div><label class="label" for="gUser">E-post</label><input id="gUser" class="input" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
        <div><label class="label" for="gPw">Passord</label><input id="gPw" class="input" type="password" autocomplete="current-password" required></div>
        <div><button class="btn btn-primary" type="submit">Logg inn</button></div>
      </form>
      <p class="text-xs text-muted">Glemt passordet eller mistet telefonen med autentiseringsappen? Kontakt Safety Manager eller Master Admin. De kan gi deg et nytt midlertidig passord eller nullstille tofaktor.</p>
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
    try { this.route(await Api.status()); } catch (e) { this.login(dbMsg(e)); }
  }
};

/* Skjermene for oppstart i nettversjonen. Fellesmappe og «Opprett systemeier» finnes ikke her: første Master Admin lages på serveren. */
const gateShell0 = Gate.shell;
Gate.shell = function (inner) {
  if (!webLogin()) return gateShell0(inner);
  $('#rail').innerHTML = `<div class="rail-inner">${BRAND(false)}<div class="nav-spacer"></div><div class="rail-foot"><div>Landingsplassportalen på nett</div><div class="lpp-version">${esc(VER)}</div></div></div>`;
  $('#main').className = 'main m-none'; $('#main').innerHTML = `<div class="main-inner"><section class="card p-6 flex flex-col gap-4 max-w-[560px] w-full mx-auto mt-6">${inner}</section></div>`;
  const f = document.querySelector('#main input'); f && f.focus();
};
const gateEnter0 = Gate.enter;
Gate.enter = function (fresh = true) {
  if (!webLogin()) return gateEnter0.call(Gate, fresh);
  if (!Klient.ok) { Gate.shell('<p class="text-sm">Henter portalen …</p>'); Klient.hent().then(() => Gate.enter(fresh), e => WebGate.login(dbMsg(e))); return; }
  S.role.canAdmin = AUTHUSER.role === 'admin'; S.role.readOnly = AUTHUSER.role === 'reader' || AUTHUSER.role === 'mlfm';
  if (!routeOk(S.view)) { S.view = isMlfm() ? 'mlfm' : 'hub'; history.replaceState(null, '', '#' + S.view); }
  S.loading = true; S.landPending = fresh; Store.use(ServerBackend()); renderAll();
};
const gateFolder0 = Gate.folder;
Gate.folder = function (msg, remembered) { if (!webLogin()) return gateFolder0.call(Gate, msg, remembered); WebGate.login(msg); };

const webForm = (form, fn) => GateForms.run(form, async () => { try { await fn(); } catch (e) { throw e; } });
GateForms.webLogin = f => webForm(f, async () => { try { WebGate.route(await Api.call('login', { email: $('#gUser').value, password: $('#gPw').value })); } catch (e) { WebGate.login(dbMsg(e)); } });
GateForms.webTotp = f => webForm(f, async () => {
  const code = $('#gCode').value.replace(/\s+/g, '');
  try { WebGate.route(await Api.call('totp', { code })); }
  catch (e) { let st = null; try { st = await Api.status(); } catch { /* vis innlogging */ } if (st && ['totp', 'totp_oppsett'].includes(st.stage)) WebGate.route(st, dbMsg(e)); else WebGate.login(dbMsg(e)); }
});
const gateChange0 = GateForms.gateChange;
GateForms.gateChange = function (f) {
  if (!webLogin()) return gateChange0.call(GateForms, f);
  return this.run(f, async () => {
    const forced = !WebGate.inside;
    try { const st = await Api.call('changePassword', { current: $('#gCur').value, pw1: $('#gPw1').value, pw2: $('#gPw2').value }); Toast.ok('Passordet er byttet.');
      if (st.user) AUTHUSER = { ...st.user, local: true }; WebGate.inside = true; Gate.enter(forced); }
    catch (e) { Gate.change(dbMsg(e), forced); }
  });
};
const logout0 = Actions.logout, cancel0 = Actions.gateCancel;
Actions.logout = async function () { if (!webLogin()) return logout0.call(Actions); WebGate.inside = false; try { await Api.call('logout'); } catch { /* lastes på nytt uansett */ } location.hash = ''; location.reload(); };
Actions.webCancel = async () => { try { await Api.call('logout'); } catch { /* ok */ } WebGate.start(); };
Actions.gateCancel = function () { if (!webLogin()) return cancel0.call(Actions); Gate.enter(false); };
Actions.userResetTotp = async el => {
  const u = S.ui.users, x = (u.list || []).find(y => y.id === el.dataset.id); if (!x) return;
  try { await ServerUsers.resetTotp(x.id); u.list = u.list.map(y => y.id === x.id ? { ...y, totp: false } : y); Toast.ok(`Tofaktor er nullstilt for ${x.name || x.username}. Brukeren setter den opp på nytt ved neste innlogging.`); renderMain(); }
  catch (e) { Toast.err(dbMsg(e)); }
};

/* ---- Sikkerhetskopi: tas på serveren (daglig med cron, og med knappen under) ---- */
const backupNow0 = AutoBackup.now, backupRun0 = AutoBackup.run;
AutoBackup.now = function () { return webLogin() ? Api.call('backupNow').then(r => r.name) : backupNow0.call(AutoBackup); };
AutoBackup.run = function () { return webLogin() ? undefined : backupRun0.call(AutoBackup); };
const viewSettings0 = viewSettings;
viewSettings = function () {
  if (!webLogin()) return viewSettings0();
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

/* ---- MLFM og Master Admin: oversiktene regnes ut på serveren, så nettleseren ikke henter hele registrene ---- */
const loadMlfm0 = loadMlfm, loadCompare0 = loadCompare, loadMlfmReports0 = loadMlfmReports;
loadMlfm = async function () {
  if (!webLogin()) return loadMlfm0();
  const u = S.ui.mlfm; if (u.loading) return; u.loading = true;
  try { u.items = (await Store.mlfmList()).filter(x => x.authority !== 'LT'); u.error = null; } catch (e) { u.error = dbMsg(e); }
  try { u.sms = (await Api.call('mlfmOverview')).map(r => ({ a: S.data.airports[r.aid] || { id: r.aid, name: r.aid }, revs: r.revs, avvik: r.avvik })).filter(r => S.data.airports[r.a.id]); } catch (e) { u.sms = []; u.error = u.error || dbMsg(e); }
  u.loading = false; u.at = Date.now(); if (S.view === 'mlfm') renderAll(); else renderRail();
};
loadCompare = async function () {
  if (!webLogin()) return loadCompare0();
  const u = S.ui.compare; if (u.loading) return; u.loading = true;
  try { u.rows = (await Api.call('compare')).filter(r => S.data.airports[r.aid]).map(r => ({ ...r, a: S.data.airports[r.aid] })); } catch (e) { u.rows = []; Toast.err(dbMsg(e)); }
  u.loading = false; u.at = Date.now(); if (S.view === 'sammenligning') renderMain();
};
loadMlfmReports = async function () {
  if (!webLogin()) return loadMlfmReports0();
  const u = S.ui.mlfmrep || (S.ui.mlfmrep = { rows: null, loading: false, at: 0 }); if (u.loading) return; u.loading = true;
  try { u.rows = await Api.call('mlfmReports'); } catch (e) { u.rows = []; Toast.err(dbMsg(e)); }
  u.loading = false; u.at = Date.now(); if (S.view === 'mlfmrapporter') renderMain();
};

/* Logg (Master Admin) fra serveren */
const FolderLogList0 = FolderLog.list;
FolderLog.list = function (n) { return webLogin() ? Api.call('logList', { limit: n || 100 }) : FolderLogList0.call(FolderLog, n); };
const FolderLogAdd0 = FolderLog.add;
FolderLog.add = function (...a) { return webLogin() ? Promise.resolve() : FolderLogAdd0.apply(FolderLog, a); }; /* serveren logger selv */

/* ---- Regelverksprofil: sentralt innhold per landingsplass ----
   Innholdssettet (innhold.json) har militære punkter, EASA-punkter og felles punkter med to henvisninger.
   Landingsplassen får punktene for sin profil. På plass med begge regelverk gjelder den strengeste hyppigheten.
   Etter at Master Admin har lagret sentrale SMS-innstillinger, er de lagrede listene grunnlaget. */
/* Innholdssettet, SMS-kildekoden og veiledningene ligger ikke i siden. De hentes fra serveren etter innlogging med tofaktor. */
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
    Object.entries(j.hjelp || {}).forEach(([k, html]) => { let t = document.getElementById('help-' + k); if (!t) { t = document.createElement('template'); t.id = 'help-' + k; document.body.appendChild(t); } t.innerHTML = html; });
    this.ok = true;
  }
};
const profileOf = a => {
  a = a || {}; const t = a.type;
  const mil = a.mil !== undefined ? !!a.mil : t ? t !== 'Sivil' : true, easa = a.easa !== undefined ? !!a.easa : t === 'Sivil' || t === 'Kombinert';
  return { mil, easa, codeNumber: +a.codeNumber || null, lessComplex: !!a.lessComplex, easaAuto: a.easaAuto !== false };
};
const VARIANT = { roles: ['title', 'duties'], checks: ['title', 'freq', 'intervalDays', 'owner', 'service', 'eventDriven'], boards: ['name', 'freq', 'freqMonths', 'mandate', 'chair'], hazLib: ['title', 'controls', 'cause'] };
const easaDays = (x, prof) => { const e = x.easa || {}; if (e.kodetall && prof.codeNumber && e.kodetall[prof.codeNumber] != null) return e.kodetall[prof.codeNumber]; return e.intervalDays === undefined ? x.intervalDays : e.intervalDays; };
const forProfile = (rg, prof) => (prof.mil && rg.includes('mil')) || (prof.easa && rg.includes('easa'));
function composeItem(kind, x, prof) {
  const rg = Array.isArray(x.regelverk) && x.regelverk.length ? x.regelverk : ['mil', 'easa'];
  if (!forProfile(rg, prof)) return null;
  const both = rg.includes('mil') && rg.includes('easa'), y = clone(x), e = y.easa || {};
  delete y.easa; delete y.utdrag; delete y.innhold;
  if (both && x.easa && prof.easa && !prof.mil) { /* bare EASA: EASA-varianten */
    VARIANT[kind].forEach(f => { if (e[f] !== undefined) y[f] = clone(e[f]); });
    if (kind === 'checks') y.intervalDays = easaDays(x, prof);
    y.ref = e.ref || y.ref; y.henvisning = e.henvisning || y.henvisning; y.kilde = e.kilde || y.kilde; y.regelverk = ['easa'];
  } else if (both && x.easa && prof.easa) { /* begge: militært innhold, to henvisninger, strengeste hyppighet */
    if (e.ref && e.ref !== y.ref) y.ref = `${y.ref} · ${e.ref}`; y.refEasa = e.ref || '';
    if (kind === 'checks') { const ed = easaDays(x, prof), md = y.intervalDays; if (md == null || (ed != null && ed < md)) { y.intervalDays = ed; if (e.freq) y.freq = e.freq; } }
    if (kind === 'boards') { const em = e.freqMonths; if (em != null && (y.freqMonths == null || em < y.freqMonths)) { y.freqMonths = em; if (e.freq) y.freq = e.freq; } }
  } else if (both && !prof.easa) y.regelverk = ['mil'];
  else if (kind === 'checks' && x.easa && x.easa.kodetall) y.intervalDays = easaDays(x, prof);
  if (!rg.includes('mil')) VARIANT[kind].forEach(f => { if (y[f] === undefined && e[f] !== undefined) y[f] = clone(e[f]); });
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
  const r = { id: 'c-airside', key: 'airside', title: 'Ferdsel på flyoperative flater', ref: prof.mil ? 'Landingsplassbestemmelsen 5.4' : 'ADR.OPS.B.024; ADR.OPS.B.025', auto: 'airside', dept: '', boards: [], duties: ['Ferdes på manøvrerings- og oppstillingsområdet'], source: 'sentral',
    note: 'Gis automatisk til alle i avdelinger som Safety Manager har merket «ferdes på flyoperative flater».', reqs: [] };
  const old = (base || []).find(x => x.id === 'c-airside'); if (old) Object.assign(r, clone(old), { auto: 'airside' });
  r.reqs = (r.reqs || []).filter(q => (q.regelverk ? forProfile(q.regelverk, prof) : prof.mil));
  if (prof.mil && !r.reqs.some(q => q.id === 'asf')) r.reqs.unshift({ id: 'asf', name: 'Airside Safety', ref: 'Landingsplassbestemmelsen 5.4', source: 'sentral', required: true, validMonths: null, regelverk: ['mil'] });
  if (prof.easa && INNHOLD) (INNHOLD.airsideEasa || []).forEach(q => { if (!r.reqs.some(x => x.id === q.id)) r.reqs.push({ ...clone(q), required: prof.easaAuto ? q.required !== false : false }); });
  return r;
}
/* Risikomatrise og akseptansemyndighet for plass med bare EASA: ICAO-matrisen. Myndighetene må kvalitetssikres av systemeier. */
const EASA_AUTHORITY = { Intolerabel: 'Accountable manager (aktiviteten stanses til risikoen er redusert)', Tolerabel: 'Accountable manager etter råd fra Safety Manager', Akseptabel: 'Leder for avdelingen' };
function composeLists(src, prof) {
  const out = {};
  LISTS.forEach(k => { out[k] = (src[k] || []).map(x => composeItem(k, x, prof)).filter(Boolean); });
  out.roles = [...out.roles.filter(r => r.id !== 'c-airside'), airsideFor(prof, src.roles)];
  return out;
}
function contentFor(a) {
  if (!INNHOLD) return null; const prof = profileOf(a), c = composeLists(INNHOLD, prof);
  if (!prof.mil) { c.matrix = { scale: 'ICAO', ref: 'ICAO Doc 9859; GM1 ADR.OR.D.005(b)(3)' }; c.authority = clone(EASA_AUTHORITY); }
  return c;
}
function masterFor(a) {
  const prof = profileOf(a), m = SmsHost.master(), src = m && LISTS.some(k => Array.isArray(m[k])) ? m : INNHOLD; if (!src) return m;
  const out = { ...(m ? clone(m) : {}), ...composeLists(src, prof) };
  if (!prof.mil) { delete out.matrix; delete out.authority; }
  return out;
}
const bridge0 = SmsHost.bridge;
SmsHost.bridge = function (aid, key, extraCtx) {
  const br = bridge0.call(SmsHost, aid, key, extraCtx), ctx0 = br.ctx;
  br.ctx = () => { const c = ctx0(), a = S.data.airports[aid] || {}; return { ...c, profile: profileOf(a), content: contentFor(a), master: masterFor(a) }; };
  return br;
};
const mountMaster0 = SmsHost.mountMaster;
SmsHost.mountMaster = function (main) {
  const fresh = !(this.frame && this.aid === '__master' && main.contains(this.frame));
  mountMaster0.call(SmsHost, main);
  if (fresh && window.LPP_SMS && INNHOLD) { const c0 = window.LPP_SMS.ctx; window.LPP_SMS.ctx = () => ({ ...c0(), content: { roles: clone(INNHOLD.roles), boards: clone(INNHOLD.boards), checks: clone(INNHOLD.checks), hazLib: clone(INNHOLD.hazLib) } }); }
};

/* ---- Samsvarsovervåking (EASA) ----
   For EASA-sertifiserte landingsplasser: kravregisteret punkt for punkt, funn til accountable manager, revisjonsprogram,
   vilkår for rollekombinasjoner og rapporter til Luftfartstilsynet. Grunnlag: ADR.OR.D.005(b)(11) og AMC/GM til den.
   Ledelsen (Safety Manager, accountable manager, compliance monitoring manager, LPS, LPOS) endrer. Andre på landingsplassen leser. */
const SAM_ST = { '': ['Ikke vurdert', 'muted'], ok: ['Samsvar', 'ok'], delvis: ['Delvis', 'warn'], avvik: ['Avvik', 'bad'], na: ['Ikke relevant', 'muted'] };
const SAM_TABS = [['krav', 'Kravregister'], ['funn', 'Funn'], ['program', 'Revisjonsprogram'], ['roller', 'Rollekombinasjoner'], ['lt', 'Luftfartstilsynet']];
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
      try { this.lt = (await Store.mlfmList(aid)).filter(x => x.authority === 'LT'); } catch { this.lt = []; }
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
function viewSamsvar() {
  const a = curAirport();
  if (!a) return viewHub();
  if (!profileOf(a).easa) return `${head('SMS', 'Samsvarsovervåking', 'Samsvarsovervåking gjelder EASA-sertifiserte landingsplasser.')}<section class="card empty"><h3>${esc(a.name)} er ikke merket som EASA-sertifisert</h3></section>`;
  if (Sam.aid !== a.id || (!Sam.data && !Sam.loading && !Sam.err)) Sam.load(a.id);
  const u = Sam.ui, ed = Sam.canEdit();
  const tabs = `<div class="seg seg-plain mt-4" role="tablist" aria-label="Samsvarsovervåking">${SAM_TABS.map(([k, l]) => `<button type="button" role="tab" aria-pressed="${u.tab === k}" aria-selected="${u.tab === k}" data-act="samTab" data-v="${k}">${l}</button>`).join('')}</div>`;
  const top = `${head(`${a.name} · EASA`, 'Samsvarsovervåking', 'Overvåker at landingsplassen følger kravene i forordning (EU) 139/2014 (ADR.OR.D.005(b)(11)). Funn rapporteres til accountable manager.', ed ? '' : '<span class="chip">Lesetilgang</span>')}${tabs}`;
  if (Sam.err) return `${top}<section class="card p-5 mt-4"><p>${esc(Sam.err)}</p></section>`;
  if (!Sam.data) return `${top}<section class="card empty mt-4"><h3>Henter …</h3></section>`;
  const body = { krav: samKrav, funn: samFunn, program: samProgram, roller: samRoller, lt: samLt }[u.tab] || samKrav;
  return `${top}<div class="flex flex-col gap-4 mt-4">${body(ed)}</div>`;
}
function samKrav(ed) {
  const u = Sam.ui, V = new Map(Sam.arr('vurd').map(x => [x.id, x])), q = u.q.trim().toLowerCase();
  const all = (INNHOLD && INNHOLD.kravregister) || [];
  const cnt = st => all.filter(k => ((V.get(k.punkt) || {}).status || '') === st).length;
  const rows = all.filter(k => (!u.st || ((V.get(k.punkt) || {}).status || '') === u.st) && (!q || [k.punkt, k.tittel, k.portal, k.modul].join(' ').toLowerCase().includes(q)));
  const sum = `<div class="flex flex-wrap gap-2">${Object.entries(SAM_ST).map(([k, [l, t]]) => `<button type="button" class="ctog" aria-pressed="${u.st === k && u.stOn ? 'true' : 'false'}" data-act="samFilter" data-v="${k}">${esc(l)} <b class="tabnum">${cnt(k)}</b></button>`).join('')}</div>`;
  return `<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Kravregister (${all.length} punkter)</h2><input class="input !w-auto" style="min-width:260px" placeholder="Søk på punkt eller tekst" data-bind="ui.samq" data-input="samSearch" value="${esc(u.q)}" aria-label="Søk i kravregisteret"></div>
    ${sum}
    <p class="text-xs text-muted">«Dekning i portalen» viser hva portalen støtter. Vurderingen gjelder landingsplassen. Kravteksten er hentet fra Easy Access Rules for Aerodromes (mars 2026). Kontroller teksten der før vurderingen brukes.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Punkt</th><th>Krav</th><th>Dekning i portalen</th><th>Vurdering</th><th>Dokumentasjon og merknad</th></tr></thead><tbody>
    ${rows.map(k => { const v = V.get(k.punkt) || {}; return `<tr><td class="font-mono text-xs" style="white-space:nowrap">${esc(k.punkt)}</td><td style="min-width:200px">${esc(k.tittel)}${k.gjelderFra ? `<div class="text-xs text-muted">Gjelder fra ${esc(k.gjelderFra)}</div>` : ''}</td>
      <td class="text-xs" style="min-width:160px">${esc(k.dekning)}${k.modul && k.modul !== '–' ? ` · ${esc(k.modul)}` : ''}</td>
      <td>${ed ? `<select class="select !w-auto text-sm" data-change="samSt" data-id="${esc(k.punkt)}" aria-label="Vurdering ${esc(k.punkt)}">${Object.entries(SAM_ST).map(([s, [l]]) => `<option value="${s}" ${(v.status || '') === s ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : chipT(...SAM_ST[v.status || ''])}${v.at ? `<div class="text-xs text-muted mt-1">${esc(v.by || '')} ${esc(String(v.at).slice(0, 10))}</div>` : ''}</td>
      <td style="min-width:220px">${ed ? `<input class="input text-sm" data-change="samNote" data-id="${esc(k.punkt)}" value="${esc(v.note || '')}" placeholder="Hvor det er dokumentert" aria-label="Merknad ${esc(k.punkt)}">` : esc(v.note || '')}</td></tr>`; }).join('') || '<tr><td colspan="5" class="text-muted">Ingen punkter.</td></tr>'}
    </tbody></table></div></section>`;
}
const FUNN_ST = ['Åpen', 'Tiltak planlagt', 'Lukket'];
function samFunn(ed) {
  const u = Sam.ui, f = u.form && u.form.kind === 'funn' ? u.form : null, L = Sam.arr('funn');
  const open = L.filter(x => x.status !== 'Lukket').length, toAm = L.filter(x => !x.amAt && x.status !== 'Lukket').length;
  const krav = (INNHOLD && INNHOLD.kravregister) || [];
  const form = f ? `<section class="card p-5 flex flex-col gap-3 min-w-0"><h2 class="h-display text-xl">${f.id ? 'Rediger funn' : 'Nytt funn'}</h2>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="sm:col-span-2"><label class="label" for="sfT">Funn</label><input id="sfT" class="input" data-bind="ui.samf.title" value="${esc(f.title || '')}" maxlength="300"></div>
      <div><label class="label" for="sfP">Krav</label><select id="sfP" class="select" data-bind="ui.samf.punkt"><option value="">Velg …</option>${krav.map(k => `<option value="${esc(k.punkt)}" ${f.punkt === k.punkt ? 'selected' : ''}>${esc(k.punkt)} ${esc(k.tittel)}</option>`).join('')}</select></div>
      <div><label class="label" for="sfK">Type</label><select id="sfK" class="select" data-bind="ui.samf.level">${['Avvik', 'Observasjon'].map(x => `<option ${f.level === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div><label class="label" for="sfS">Status</label><select id="sfS" class="select" data-bind="ui.samf.status">${FUNN_ST.map(x => `<option ${f.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div><label class="label" for="sfD">Frist for tiltak</label><input id="sfD" type="date" class="input" data-bind="ui.samf.due" value="${esc(f.due || '')}"></div>
      <div class="sm:col-span-2"><label class="label" for="sfA">Tiltak og merknad</label><textarea id="sfA" class="input" rows="3" data-bind="ui.samf.note">${esc(f.note || '')}</textarea></div>
    </div>
    <div class="flex gap-2"><button class="btn btn-primary" data-act="samFunnSave">Lagre funn</button><button class="btn" data-act="samFormCancel">Avbryt</button></div></section>` : '';
  return `${form}<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Funn (${open} åpne)</h2>${ed && !f ? '<button class="btn btn-primary" data-act="samFunnNew">Registrer funn</button>' : ''}</div>
    ${toAm ? `<p class="text-sm" style="color:rgb(var(--warn))">${toAm} åpne funn er ikke rapportert til accountable manager ennå.</p>` : ''}
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Funn</th><th>Krav</th><th>Status</th><th>Frist</th><th>Accountable manager</th><th></th></tr></thead><tbody>
    ${L.map(x => `<tr><td style="min-width:220px"><b>${esc(x.title)}</b> ${chipT(x.level || 'Avvik', x.level === 'Observasjon' ? '' : 'warn')}${x.note ? `<div class="text-xs text-muted">${esc(x.note)}</div>` : ''}<div class="text-xs text-muted">${esc(x.by || '')} ${esc(String(x.at || '').slice(0, 10))}</div></td>
      <td class="font-mono text-xs">${esc(x.punkt || '')}</td><td>${chipT(x.status, x.status === 'Lukket' ? 'ok' : x.status === 'Åpen' ? 'bad' : 'warn')}</td>
      <td class="font-mono text-xs">${x.due ? `<span ${x.status !== 'Lukket' && x.due < lppDay() ? 'style="color:rgb(var(--bad))"' : ''}>${esc(x.due)}</span>` : '–'}</td>
      <td class="text-sm">${x.amAt ? `Rapportert ${esc(String(x.amAt).slice(0, 10))}` : ed ? `<button class="btn btn-sm" data-act="samFunnAm" data-id="${esc(x.id)}">Marker som rapportert</button>` : 'Ikke rapportert'}</td>
      <td>${ed ? `<button class="btn btn-sm" data-act="samFunnEdit" data-id="${esc(x.id)}">Rediger</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="text-muted">Ingen funn.</td></tr>'}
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
  return `${form}<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Revisjonsprogram</h2>${ed && !f ? '<button class="btn btn-primary" data-act="samProgNew">Planlegg revisjon</button>' : ''}</div>
    <p class="text-xs text-muted">Alle krav skal revideres innenfor syklusen landingsplassen har avtalt med Luftfartstilsynet. Revisor skal være uavhengig av det som revideres.</p>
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
  const form = f ? `<section class="card p-5 flex flex-col gap-3 min-w-0"><h2 class="h-display text-xl">Registrer rapport til Luftfartstilsynet</h2>
    <p class="text-sm">Selve rapporten sendes på den måten Luftfartstilsynet krever. Her registreres det som er sendt, så det kan følges opp.</p>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="sm:col-span-2"><label class="label" for="slT">Tittel</label><input id="slT" class="input" data-bind="ui.samf.title" value="${esc(f.title || '')}" maxlength="300"></div>
      <div><label class="label" for="slK">Type</label><select id="slK" class="select" data-bind="ui.samf.kind2">${LT_KINDS.map(x => `<option ${f.kind2 === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      <div><label class="label" for="slR">Sak i SMS (valgfritt)</label><input id="slR" class="input font-mono" data-bind="ui.samf.reportId" value="${esc(f.reportId || '')}" placeholder="F.eks. SAK-2026-014"></div>
      <div><label class="label" for="slD">Sendt dato</label><input id="slD" type="date" class="input" data-bind="ui.samf.ltDate" value="${esc(f.ltDate || '')}"></div>
      <div><label class="label" for="slF">Svarfrist eller oppfølging</label><input id="slF" type="date" class="input" data-bind="ui.samf.ltDue" value="${esc(f.ltDue || '')}"></div>
      <div><label class="label" for="slL">Referanse hos Luftfartstilsynet</label><input id="slL" class="input" data-bind="ui.samf.ltRef" value="${esc(f.ltRef || '')}"></div>
      <div><label class="label" for="slN">Merknad</label><input id="slN" class="input" data-bind="ui.samf.note" value="${esc(f.note || '')}"></div>
    </div>
    <div class="flex gap-2"><button class="btn btn-primary" data-act="samLtSave">Registrer</button><button class="btn" data-act="samFormCancel">Avbryt</button></div></section>` : '';
  return `${form}<section class="card p-5 flex flex-col gap-3 min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="h-display text-xl">Rapporter til Luftfartstilsynet</h2>${sm && !f ? '<button class="btn btn-primary" data-act="samLtNew">Registrer rapport</button>' : ''}</div>
    <p class="text-xs text-muted">Hendelser rapporteres etter ADR.OR.C.030. Endringer som krever forhåndsgodkjenning, skal godkjennes før de gjennomføres (ADR.OR.B.040). Safety Manager registrerer.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Rapport</th><th>Sendt</th><th>Referanse</th><th>Frist</th><th>Status</th><th></th></tr></thead><tbody>
    ${L.map(x => `<tr><td style="min-width:220px"><b>${esc(x.title || '')}</b><div class="text-xs text-muted">${esc(x.kind || '')}${x.reportId ? ' · ' + esc(x.reportId) : ''}</div></td><td class="font-mono text-xs">${esc(x.ltDate || String(x.sentAt || '').slice(0, 10))}</td><td class="text-sm">${esc(x.ltRef || '–')}</td>
      <td class="font-mono text-xs">${x.ltDue ? `<span ${x.status !== 'lukket' && x.ltDue < lppDay() ? 'style="color:rgb(var(--bad))"' : ''}>${esc(x.ltDue)}</span>` : '–'}</td>
      <td>${chipT(x.status === 'lukket' ? 'Lukket' : 'Rapportert', x.status === 'lukket' ? 'ok' : 'warn')}</td><td>${sm && x.status !== 'lukket' ? `<button class="btn btn-sm" data-act="samLtClose" data-id="${esc(x.id)}">Lukk</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="text-muted">Ingen rapporter registrert.</td></tr>'}
    </tbody></table></div></section>`;
}
Object.assign(Actions, {
  samTab(el) { Sam.ui.tab = el.dataset.v; Sam.ui.form = null; renderMain(); },
  samFilter(el) { const v = el.dataset.v; if (Sam.ui.stOn && Sam.ui.st === v) { Sam.ui.stOn = false; Sam.ui.st = ''; } else { Sam.ui.stOn = true; Sam.ui.st = v; } renderMain(); },
  samFormCancel() { Sam.ui.form = null; renderMain(); },
  samFunnNew() { Sam.ui.form = { kind: 'funn', title: '', punkt: '', level: 'Avvik', status: 'Åpen', due: '', note: '' }; S.ui.samf = Sam.ui.form; renderMain(); },
  samFunnEdit(el) { const x = Sam.arr('funn').find(y => y.id === el.dataset.id); if (!x) return; Sam.ui.form = { kind: 'funn', ...clone(x) }; S.ui.samf = Sam.ui.form; renderMain(); },
  async samFunnSave() { const f = Sam.ui.form; if (!String(f.title || '').trim()) return Toast.warn('Beskriv funnet.'); const L = Sam.arr('funn'), { kind, ...rest } = f;
    if (f.id) { const i = L.findIndex(y => y.id === f.id); if (i >= 0) L[i] = { ...L[i], ...rest, title: f.title.trim() }; } else L.unshift({ ...rest, id: uid('funn'), title: f.title.trim(), ...Sam.stamp() });
    Sam.ui.form = null; await Sam.save('Funnet er lagret.'); },
  async samFunnAm(el) { const x = Sam.arr('funn').find(y => y.id === el.dataset.id); if (!x) return; x.amAt = lppStamp(); x.amBy = (ME() || {}).name || ''; await Sam.save('Markert som rapportert til accountable manager.'); },
  samProgNew() { Sam.ui.form = { kind: 'program', area: '', date: '', status: 'Planlagt', who: '', note: '' }; S.ui.samf = Sam.ui.form; renderMain(); },
  samProgEdit(el) { const x = Sam.arr('program').find(y => y.id === el.dataset.id); if (!x) return; Sam.ui.form = { kind: 'program', ...clone(x) }; S.ui.samf = Sam.ui.form; renderMain(); },
  async samProgSave() { const f = Sam.ui.form; if (!String(f.area || '').trim() || !f.date) return Toast.warn('Fyll ut område og dato.'); const L = Sam.arr('program'), { kind, ...rest } = f;
    if (f.id) { const i = L.findIndex(y => y.id === f.id); if (i >= 0) L[i] = { ...L[i], ...rest }; } else L.push({ ...rest, id: uid('rev'), ...Sam.stamp() });
    Sam.ui.form = null; await Sam.save('Revisjonsprogrammet er lagret.'); },
  async samVilkar(el) { const id = el.dataset.id, inp = document.getElementById('vk-' + id), note = inp ? inp.value.trim() : ''; if (!note) return Toast.warn('Før opp hvor vurderingen er dokumentert.');
    const L = Sam.arr('vilkar'), i = L.findIndex(y => y.id === id), x = { id, ok: true, note, ...Sam.stamp() }; if (i >= 0) L[i] = x; else L.push(x); await Sam.save('Vilkåret er bekreftet.'); },
  samLtNew() { Sam.ui.form = { kind: 'lt', title: '', kind2: LT_KINDS[0], reportId: '', ltDate: lppDay(), ltDue: '', ltRef: '', note: '' }; S.ui.samf = Sam.ui.form; renderMain(); },
  async samLtSave() { const f = Sam.ui.form; if (!String(f.title || '').trim()) return Toast.warn('Skriv en tittel.');
    try { await Store.mlfmAdd({ airportId: Sam.aid, authority: 'LT', title: f.title.trim(), kind: f.kind2, reportId: f.reportId.trim(), ltDate: f.ltDate, ltDue: f.ltDue, ltRef: f.ltRef.trim(), note: f.note.trim() }); Sam.ui.form = null; Toast.ok('Rapporten er registrert.'); await Sam.load(Sam.aid, true); }
    catch (e) { Toast.err(dbMsg(e)); } },
  async samLtClose(el) { try { await Store.mlfmSet(el.dataset.id, { status: 'lukket', updatedAt: nowIso() }, { what: 'Lukket av landingsplassen' }); await Sam.load(Sam.aid, true); Toast.ok('Rapporten er lukket.'); } catch (e) { Toast.err(dbMsg(e)); } }
});
Object.assign(Changes, {
  async samSt(el) { const L = Sam.arr('vurd'), id = el.dataset.id, i = L.findIndex(y => y.id === id), x = { ...(i >= 0 ? L[i] : { id }), status: el.value, ...Sam.stamp() }; if (i >= 0) L[i] = x; else L.push(x); await Sam.save(); },
  async samNote(el) { const L = Sam.arr('vurd'), id = el.dataset.id, i = L.findIndex(y => y.id === id), x = { ...(i >= 0 ? L[i] : { id, status: '' }), note: el.value.trim(), ...Sam.stamp() }; if (i >= 0) L[i] = x; else L.push(x); await Sam.save(); }
});
Inputs.samSearch = el => { Sam.ui.q = el.value; const pos = el.selectionStart; renderMain(); const t = document.querySelector('[data-input="samSearch"]'); if (t) { t.focus(); t.setSelectionRange(pos, pos); } };
MODULES.push({ id: 'samsvar', short: 'SMS', name: 'SMS – Samsvarsovervåking', status: 'aktiv', inSms: true, desc: 'Samsvarsovervåking for EASA-sertifiserte landingsplasser.' });
ROUTES.samsvar = { group: 'client', label: 'SMS – Samsvarsovervåking' };
MOD_CLS.samsvar = 'm-sms'; ROUTE_MOD.samsvar = 'sms';

/* ---- Om portalen og endringslogg for nettversjonen ---- */
const WEB_CHANGELOG = [{ v: 'Nettversjon 1.0 (testfase)', date: '10.12.2026', items: [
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
const viewAbout0 = viewAbout;
viewAbout = function () {
  if (!window.LPP_WEB) return viewAbout0();
  return `${head('Landingsplassportalen', 'Om portalen', '', `<span class="chip-plain">${esc(VER)}</span>`)}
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

/* ---- Oppstart ---- */
window.addEventListener('hashchange', () => { if (webLogin() && !WebGate.inside) history.replaceState(null, '', location.pathname); });
(function webBoot() {
  const h = location.hash.slice(1); if (ROUTES[h]) S.view = h;
  WebGate.start();
})();
