<?php
/* Migrasjon 17, del 2: alle som er Safety Manager i dag, får fullmakten Administrator (opadm) på plassen der de er Safety Manager.
   Fra 1.111.0 gir Safety Manager ikke lenger brukeradministrasjon av seg selv (rollemodellen, Liam 14.12.2026). Slik beholder alle det de har.
   En Administrator-rad som finnes fra før, også en som er avsluttet med vilje, blir stående som den er. Kan kjøres på nytt. */
declare(strict_types=1);
$idag = idag(); $berort = [];
foreach (Db::rader("SELECT r.bruker_id, r.landingsplass_id, r.fra, r.til FROM roller r JOIN brukere b ON b.id = r.bruker_id WHERE r.funksjon = 'smgr' AND b.rolle = 'mgmt'") as $r) {
  if ((string)($r['fra'] ?? '') !== '' && $r['fra'] > $idag) continue;
  if ((string)($r['til'] ?? '') !== '' && $r['til'] < $idag) continue;
  if (!Db::verdi('SELECT 1 FROM tilgang WHERE bruker_id=? AND landingsplass_id=?', [$r['bruker_id'], $r['landingsplass_id']])) continue;
  $n = Db::q('INSERT IGNORE INTO roller (bruker_id, landingsplass_id, funksjon, fra, henvisning, registrert_av, registrert_at) VALUES (?,?,?,?,?,?,?)',
    [$r['bruker_id'], $r['landingsplass_id'], 'opadm', $idag, 'Overgang til rollemodellen 14.12.2026: Safety Manager beholder brukeradministrasjonen', null, naa()]);
  if ($n->rowCount() > 0) $berort[$r['bruker_id']][] = $r['landingsplass_id'];
}
foreach (array_keys($berort) as $uid) Roller::rydd((string)$uid);
if ($berort) Logg::skriv('roller.administrator', 'users', null, ['grunn' => 'Migrasjon 17: Safety Manager fikk fullmakten Administrator', 'plasser' => $berort], null);
