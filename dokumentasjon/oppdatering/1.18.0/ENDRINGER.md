# LuBaS 1.18.0: endringer

Kopi utenfor webhotellet, den enkle måten (Liam 11.12.2026). Liams del er tre steg i portalen. Veiledning: `dokumentasjon/KOPI-UTENFOR.md`.

| Hva | Hvor |
|---|---|
| Kopien har hele databasen (alle tabeller, også passord-hasher, tofaktornøkler og loggen), opplastede filer, nøklene og loggens anker. Den pakkes og komprimeres | `Nattkopi::kjor` i `server/app/lib/sikkerhet.php` |
| Kopien krypteres med den offentlige nøkkelen (libsodium). Ukrypterte mellomfiler slettes. De tre siste krypterte kopiene beholdes på serveren | `Fjernkopi::krypter`, `Nattkopi::kjor` |
| Kopien sendes som vedlegg på e-post til adressen Master Admin velger (høyst 15 MB, `kopi_epost_maks_mb`). E-posten har loggens linje og kontrollsum | `Epost::send` med vedlegg, `Nattkopi::tekst` |
| Ingen cron: kopien lages etter svaret første gang portalen brukes hvert døgn. Feiler den, prøves den igjen etter seks timer. En lås hindrer to kopier samtidig | `Nattkopi::hvisTid`, `api.php` (`start`) |
| Master Admin lager kopinøkkelen med en knapp. Nøkkelparet lages på serveren og lastes ned én gang. Bare den offentlige delen lagres. Den private delen skrives aldri til disk eller database | `Nattkopi::lagNokkel` |
| E-postadresse og ny nøkkel krever passordet. Byttes adressen, får den gamle adressen beskjed | `Nattkopi::settEpost` |
| «Send kopi nå» og status for siste kopi | `copyNow`, `copyStatus`, kortet «Kopi utenfor webhotellet» i `kilde/portal.js` |
| Kontroll av loggen mot kontrollsummen i e-posten | `Logg::anker`, `Logg::sjekkAnker`, `logAnchor` |
| `cli/sikkerhetskopi.php` (cron) bruker samme kopi. `cli/dekrypter-kopi.php` leser den nye nøkkelfilen | |
| Nøkkel, adresse og status kan ikke endres via de sentrale innstillingene | `Tjenester::lagreSentralt` |

`backup_public_key` i `config.php` virker som før og går foran knappen. Opplasting til S3-kompatibel lagring (`offsite_*`) virker som før, i tillegg til e-posten. Eget lagringssted er planlagt som neste steg.

Ingen endring i databasen. Nøkkel, adresse og status ligger i `sentralt`.

## Logg

`kopi.nokkel`, `kopi.epost`, `kopi.passordfeil`, `kopi.ekstern`, `kopi.ekstern.feil`, `kopi.manuell`.
