/* Forhåndsvisning (1.99.0): LuBaS APP i rammen ved siden av portalen. Henter data på nytt når portalen har lagret noe. Ikke en del av appen. */
(function () {
  let DELT = null; try { DELT = window.parent.LUBAS_FORH_DELT; } catch { /* ok */ }
  if (!DELT) return;
  let t = null;
  DELT.lytt(fra => { if (fra === 'appSession' || fra === 'velg') return; clearTimeout(t);
    t = setTimeout(() => { try { if (S && S.user && S.aid && !document.querySelector('#mf,.sheet')) lastPlass(); } catch { /* appen er ikke klar */ } }, 300); });
  /* Lenkene til portalen åpner portalen ved siden av, ikke inne i rammen. */
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href^="../index.php"]'); if (!a) return; e.preventDefault();
    try { window.parent.focus(); window.parent.document.body.animate([{ outline: '4px solid #4ED39A' }, { outline: '0 solid transparent' }], { duration: 900 }); } catch { /* ok */ } }, true);
})();
