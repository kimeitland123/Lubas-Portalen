<?php
/* Migrasjon 9, del 2: tofaktornøklene som ligger ukryptert, krypteres med nøkkelen i datamappen (nokler/anonym.key).
   Nøkler som alt er kryptert, blir stående. Kan kjøres på nytt. Kjøres etter SQL-filen med samme nummer. */
declare(strict_types=1);
foreach (Db::rader("SELECT id, totp_secret FROM brukere WHERE totp_secret IS NOT NULL AND totp_secret <> ''") as $b) {
  if (Krypto::kryptert((string)$b['totp_secret'])) continue;
  Db::q('UPDATE brukere SET totp_secret=? WHERE id=? AND totp_secret=?', [Krypto::lag((string)$b['totp_secret']), $b['id'], $b['totp_secret']]);
}
