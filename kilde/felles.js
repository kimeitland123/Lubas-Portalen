/* ===== Felles flettelogikk for portalen, SMS og AAM =====
   Endringer lagres som «patch» ({v:1, keys:{nøkkel:{t:'set'|'arr'|'log'|'seq'}}}). diff() lager en patch fra BASE til nåværende data,
   apply() legger en patch oppå et datasett, adopt() tar inn lagret versjon uten å bytte ut uendrede objekter. mergeRec() fletter én post felt for felt
   når to brukere har endret samme post samtidig (bs = posten slik den var før endringen). Bygges inn i alle tre skriptene av build.js. */
function mergeRec(r, x, b) {
  if (!r || !b || typeof r !== 'object' || typeof b !== 'object') return x;
  const J = JSON.stringify, out = {...r};
  for (const k of new Set([...Object.keys(x), ...Object.keys(b)])) {
    if (k === '__proto__') continue;
    const mv = x[k], bv = b[k], rv = r[k];
    if (J(mv) === J(bv)) continue;
    if (J(rv) === J(bv) || !(k in r)) { if (mv === undefined) delete out[k]; else out[k] = mv; continue; }
    const hasId = a => Array.isArray(a) && a.every(o => o && typeof o === 'object' && typeof o.id === 'string');
    if (hasId(mv) && hasId(rv) && hasId(bv)) {
      const bm = new Map(bv.map(o => [o.id, J(o)])), rm = new Map(rv.map(o => [o.id, o])), mm = new Map(mv.map(o => [o.id, o])), res = [];
      for (const o of rv) { const m = mm.get(o.id); if (m) res.push(J(m) !== bm.get(o.id) ? m : o); else if (!bm.has(o.id)) res.push(o); }
      for (const o of mv) if (!rm.has(o.id) && !bm.has(o.id)) res.push(o);
      out[k] = res;
    } else if (mv === undefined) delete out[k]; else out[k] = mv;
  }
  return out;
}
const LppSync = {
  idKey(a) { if (!Array.isArray(a) || !a.length) return null; if (a.every(x => x && typeof x === 'object' && !Array.isArray(x) && typeof x.id === 'string')) return 'id'; if (a.every(x => x && typeof x === 'object' && typeof x.code === 'string')) return 'code'; return null; },
  diff(base, next) {
    base = base || {}; const keys = {}, J = JSON.stringify;
    for (const k of new Set([...Object.keys(base), ...Object.keys(next)])) {
      const a = base[k], b = next[k];
      if (J(a) === J(b)) continue;
      if (b === undefined) { keys[k] = {t:'set', del:true}; continue; }
      if (k === 'log' && Array.isArray(b)) {
        const first = Array.isArray(a) && a.length ? J(a[0]) : null; let j = first ? b.findIndex(x => J(x) === first) : b.length;
        if (j < 0) { const old = new Set((a || []).map(x => J(x))); keys[k] = {t:'log', add:b.filter(x => !old.has(J(x)))}; } else if (j > 0) keys[k] = {t:'log', add:b.slice(0, j)};
        continue;
      }
      if (k === 'seq' && b && typeof b === 'object') { keys[k] = Object.keys(b).length ? {t:'seq', v:b} : {t:'set', v:b}; continue; } /* tomt = registeret er tømt, nummereringen starter på nytt */
      const id = Array.isArray(b) && (this.idKey(b) || (!b.length && Array.isArray(a) && this.idKey(a))) || null;
      if (id && Array.isArray(a) && (!a.length || this.idKey(a) === id)) {
        const am = new Map(a.map(x => [x[id], J(x)])), bm = new Set(b.map(x => x[id]));
        const up = b.filter(x => am.get(x[id]) !== J(x));
        keys[k] = {t:'arr', id, up, rm:a.map(x => x[id]).filter(x => !bm.has(x)), nw:b.filter(x => !am.has(x[id])).map(x => x[id]), order:b.map(x => x[id]), bs:Object.fromEntries(up.filter(x => am.has(x[id])).map(x => [x[id], JSON.parse(am.get(x[id]))]))};
        continue;
      }
      keys[k] = {t:'set', v:b};
    }
    return Object.keys(keys).length ? {v:1, keys} : null;
  },
  /* Legger en endring (samme format som diff) oppå T. */
  apply(T, patch) {
    const C = x => JSON.parse(JSON.stringify(x));
    for (const [k, op] of Object.entries((patch && patch.keys) || {})) {
      if (op.t === 'set') { if (op.del) delete T[k]; else T[k] = C(op.v); }
      else if (op.t === 'log') T[k] = [...C(op.add || []), ...(Array.isArray(T[k]) ? T[k] : [])];
      else if (op.t === 'seq') { const o = T[k] && typeof T[k] === 'object' ? T[k] : {}; for (const [a, n] of Object.entries(op.v || {})) o[a] = Math.max(Number(o[a]) || 0, n); T[k] = o; }
      else if (op.t === 'arr') {
        const id = op.id, rm = new Set(op.rm || []), map = new Map((Array.isArray(T[k]) ? T[k] : []).filter(x => !rm.has(x[id])).map(x => [x[id], x]));
        (op.up || []).forEach(x => { const b = op.bs && op.bs[x[id]]; map.set(x[id], b && map.has(x[id]) ? mergeRec(map.get(x[id]), C(x), b) : C(x)); });
        const order = [...new Set((op.order || []).filter(i => map.has(i)))], inO = new Set(order);
        T[k] = [...order, ...[...map.keys()].filter(i => !inO.has(i))].map(i => map.get(i));
      }
    }
  },
  /* Tar inn lagret versjon i T uten å bytte ut objekter som er uendret, så åpne skjemaer fortsatt peker på riktige poster. Kalleren setter BASE. */
  adopt(T, merged) {
    const J = JSON.stringify; let changed = false;
    for (const k of new Set([...Object.keys(T), ...Object.keys(merged)])) {
      const a = T[k], b = merged[k];
      if (J(a) === J(b)) continue; changed = true;
      if (b === undefined) { delete T[k]; continue; }
      const id = Array.isArray(a) && Array.isArray(b) && (this.idKey(b) || this.idKey(a));
      if (id) { const am = new Map(a.map(x => [x[id], x])); T[k] = b.map(x => { const o = am.get(x[id]); return o && J(o) === J(x) ? o : x; }); }
      else T[k] = b;
    }
    return changed;
  }
};

/* v.11b: skjemaer sendes uten nettleserens innsending. I lukkede visninger (sandkasse uten «allow-forms», f.eks. lenkevisningen av testutgaven)
   stopper nettleseren innsendingen før skjemaets submit-hendelse. Her fanges trykket på send-knappen (også Enter i et felt), feltene kontrolleres,
   og submit-hendelsen sendes direkte til skjemaet. Den vanlige innsendingen skjer aldri, så det virker likt overalt. */
(function () {
  if (typeof document === 'undefined' || window.__lppForms) return; window.__lppForms = true;
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented) return;
    var b = e.target && e.target.closest ? e.target.closest('button, input[type=submit]') : null; if (!b || !b.form || b.disabled) return;
    var t = String(b.getAttribute('type') || 'submit').toLowerCase(); if (t !== 'submit') return;
    e.preventDefault(); var f = b.form;
    if (!f.noValidate && !b.formNoValidate && !f.reportValidity()) return;
    var ev; try { ev = new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: b }); } catch (x) { ev = new Event('submit', { bubbles: true, cancelable: true }); }
    f.dispatchEvent(ev);
  });
  /* Enter i et skjema uten send-knapp: nettleseren sender da skjemaet uten klikk, så det fanges her. */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing) return; var el = e.target; if (!el || el.tagName !== 'INPUT' || !el.form) return;
    var f = el.form; if (f.querySelector('button:not([type]), button[type=submit], input[type=submit]')) return;
    e.preventDefault(); if (!f.noValidate && !f.reportValidity()) return;
    var ev; try { ev = new SubmitEvent('submit', { bubbles: true, cancelable: true }); } catch (x) { ev = new Event('submit', { bubbles: true, cancelable: true }); } f.dispatchEvent(ev);
  });
})();
/* v.17: felles dato og klokkeslett i lokal tid for portalen, SMS og AAM. Bruk alltid disse for «i dag», frister og datofelt –
   aldri toISOString().slice(0, 10), som gir UTC-dato og bommer med én dag mellom midnatt og kl. 01/02. */
function lppIso(d) { const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return x.toISOString().slice(0, 10); }
function lppDay(offsetDays) { const d = new Date(); if (offsetDays) d.setDate(d.getDate() + Number(offsetDays)); return lppIso(d); }
function lppAddDays(iso, n) { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() + Number(n || 0)); return lppIso(d); }
function lppTime() { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function lppDateOf(ts) { if (!ts) return ''; const s = String(ts); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s; const d = new Date(s); return isNaN(d) ? s.slice(0, 10) : lppIso(d); }
function lppStamp() { return lppDay() + 'T' + lppTime(); } /* lokal tid «ÅÅÅÅ-MM-DDTtt:mm» for historikk */
/* v.18: ikoner. Samme sett i portalen og SMS, tegnet som strek (24×24), så de følger fargen på teksten. */
const LPP_ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/><circle cx="12" cy="16" r="1"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  check: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12l3 3 5-6"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.5c3 0 5.5 1.5 5.5 4.5"/>',
  tool: '<path d="M14 6a4 4 0 0 0 5 5l-9 9-3-3 9-9a4 4 0 0 0-2-2z"/>',
  book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  megaphone: '<path d="M3 10v4h4l9 5V5L7 10z"/><path d="M19 9a4 4 0 0 1 0 6"/>',
  cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  report: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M12 10v5M12 18h.01"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c1 1 1 2 1 2.5h6c0-.5 0-1.5 1-2.5A6 6 0 0 0 12 3z"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h7"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  hard: '<path d="M4 18h16M6 18v-3a6 6 0 0 1 12 0v3M12 6v3"/>',
  journal: '<path d="M6 3h12v18H6z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>'
};
function lppIco(name, cls) { const p = LPP_ICONS[name]; return p ? `<svg class="${cls || 'ico'}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>` : ''; }
/* Ikon per side i SMS (brukes i menyen i portalen og i SMS). */
const LPP_VIEW_ICONS = { oversikt: 'home', kalender: 'calendar', bilde: 'gauge', rapporter: 'alert', risiko: 'shield', endringer: 'swap', sikring: 'check', komiteer: 'users', arbeid: 'hard', journal: 'journal', revisjoner: 'search', laering: 'megaphone', organisasjon: 'cap', produkter: 'chart' };
