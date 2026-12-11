<?php
/* Migrasjon 5, del 2: dagens ledelsesroller (brukere.funcs) kopieres til hver plass brukeren har tilgang til.
   Ingenting endres for brukeren: rollene gjelder de samme plassene som før. Kjøres etter SQL-filen med samme nummer.
   Kan kjøres på nytt: rader som finnes, blir stående. */
declare(strict_types=1);
foreach (Db::rader('SELECT id, rolle, funcs FROM brukere') as $b) {
  $f = Brukere::rensFuncs((string)$b['rolle'], JD((string)$b['funcs']) ?: []);
  if (!$f) continue;
  foreach (Db::rader('SELECT landingsplass_id FROM tilgang WHERE bruker_id=?', [$b['id']]) as $t)
    foreach ($f as $x) Db::q('INSERT IGNORE INTO roller (bruker_id, landingsplass_id, funksjon, henvisning, registrert_av, registrert_at) VALUES (?,?,?,?,?,?)',
      [$b['id'], $t['landingsplass_id'], $x, 'Overført fra tidligere versjon', null, naa()]);
}
