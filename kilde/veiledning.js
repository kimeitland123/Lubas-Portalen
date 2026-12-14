/* Veiledningene (1.100.0): felles for portalen og LuBaS APP.
   Serveren velger veiledningene og kapitlene for brukerens roller og plassprofiler (lib/veiledning.php). Her vises de, med søk
   på tvers av veiledningene og opplæringsvideo i kapitlene som har en. Teksten bygges fra kilde/veiledninger/*.html. */
const Veiledning = (() => {
  const PROFIL = { mil: 'Militær', easa: 'EASA', bsl: 'BSL' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const norm = s => String(s || '').toLocaleLowerCase('nb').replace(/\s+/g, ' ');
  /* Ren tekst til søket. DOMParser lager et dokument som ikke kjører noe. */
  const tekst = html => { try { return (new DOMParser().parseFromString('<body>' + html, 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim(); } catch { return String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); } };
  let data = null, indeks = [];
  const videoer = {};

  function sett(d) {
    data = d && Array.isArray(d.guider) ? d : { guider: [], standard: 'bruker', profiler: [] };
    indeks = [];
    data.guider.forEach(g => g.kapitler.forEach(c => {
      const t = tekst(c.tittel), b = tekst(c.html);
      indeks.push({ g, c, tittel: t, tekst: b, nt: norm(t), nb: norm(b) });
    }));
    return data;
  }
  const guider = () => (data ? data.guider : []);
  const guide = id => guider().find(g => g.id === id) || null;
  const standard = () => (data && guide(data.standard) ? data.standard : (guider()[0] || {}).id || '');

  /* Alle ordene må finnes, i hvilken som helst rekkefølge. Treff i overskriften kommer først. */
  function sok(q, maks) {
    const ord = norm(q).trim().split(' ').filter(w => w.length > 1 || /\d/.test(w));
    if (!ord.length) return [];
    const treff = [];
    indeks.forEach(x => {
      const hay = x.nt + ' ' + x.nb;
      if (!ord.every(w => hay.includes(w))) return;
      const iTittel = ord.filter(w => x.nt.includes(w)).length;
      let antall = 0; ord.forEach(w => { let i = -1; while ((i = x.nb.indexOf(w, i + 1)) >= 0 && antall < 50) antall++; });
      treff.push({ guide: x.g.id, guideTittel: x.g.tittel, kap: x.c.id, tittel: x.tittel, utdrag: utdrag(x, ord), poeng: iTittel * 100 + antall });
    });
    return treff.sort((a, b) => b.poeng - a.poeng || a.tittel.localeCompare(b.tittel, 'nb')).slice(0, maks || 25);
  }
  function merk(s, ord) {
    let h = esc(s);
    ord.map(w => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).forEach(w => { h = h.replace(new RegExp('(' + w + ')(?![^<]*>)', 'gi'), '<mark>$1</mark>'); });
    return h;
  }
  function utdrag(x, ord) {
    const i = Math.min(...ord.map(w => x.nb.indexOf(w)).filter(n => n >= 0).concat([x.nb.length]));
    if (i >= x.nb.length) return merk(x.tekst.slice(0, 160) + (x.tekst.length > 160 ? ' …' : ''), ord);
    const fra = Math.max(0, i - 60), til = Math.min(x.tekst.length, i + 140);
    return merk((fra ? '… ' : '') + x.tekst.slice(fra, til) + (til < x.tekst.length ? ' …' : ''), ord);
  }

  const kapId = (g, c) => 'veil-' + g + '-' + c;
  const merker = p => (p || []).map(k => `<span class="veil-profil">${esc(PROFIL[k] || k)}</span>`).join('');
  /* Én veiledning som HTML: innholdsliste og kapitler. utskrift = uten knapper og video. */
  function html(id, opt) {
    const g = guide(id); if (!g) return '<p>Veiledningen finnes ikke for rollen din.</p>';
    const o = opt || {}, admin = !!o.visProfil;
    const inn = g.kapitler.length > 3 && !o.utskrift ? `<nav class="veil-innhold" aria-label="Innhold"><p class="veil-innhold-t">Innhold</p><ol>${g.kapitler.map(c => `<li><a href="#${kapId(g.id, c.id)}" data-act="veilGaTil" data-g="${esc(g.id)}" data-kap="${esc(c.id)}">${c.tittel}</a>${c.video ? ' <span class="veil-har-video">video</span>' : ''}</li>`).join('')}</ol></nav>` : '';
    return g.intro + inn + g.kapitler.map(c => `<section class="veil-kap" id="${kapId(g.id, c.id)}" data-kap="${esc(c.id)}">
      <h2>${c.tittel}${admin ? merker(c.profil) : ''}</h2>
      ${c.video && !o.utskrift ? `<div class="veil-video"><button type="button" class="veil-videoknapp" data-act="veilVideo" data-kap="${esc(c.id)}">Se opplæringsvideo</button></div>` : ''}
      ${c.html}</section>`).join('');
  }

  /* Videoen hentes først når brukeren trykker, og vises i kapitlet. hent(id) gir en Blob fra serveren. */
  async function spill(knapp, hent) {
    const id = knapp.dataset.kap, boks = knapp.closest('.veil-video'); if (!id || !boks) return;
    knapp.disabled = true; knapp.textContent = 'Henter videoen …';
    try {
      if (!videoer[id]) videoer[id] = URL.createObjectURL(await hent(id));
      boks.innerHTML = `<video controls autoplay playsinline preload="auto" src="${videoer[id]}" aria-label="Opplæringsvideo"></video>`;
    } catch (e) {
      knapp.disabled = false; knapp.textContent = 'Se opplæringsvideo';
      boks.insertAdjacentHTML('beforeend', `<p class="veil-feil" role="alert">${esc((e && e.message) || 'Videoen kunne ikke hentes.')}</p>`);
    }
  }
  return { sett, guider, guide, standard, sok, html, spill, kapId, lastet: () => !!data };
})();
