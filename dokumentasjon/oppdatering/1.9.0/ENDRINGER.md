# LuBaS 1.9.0: endringer

Sikkerhet og drift før piloten. Beslutningene står i prosjektgrunnlaget, avsnitt 2a og 2b.

| Punkt | Hva | Hvor |
|---|---|---|
| D6 | E-post via SMTP med STARTTLS fra portalens egen konto. Uten `smtp_host` brukes `mail()` som før | `lib/sikkerhet.php` (Epost), `lib/tjenester.php` |
| K14 | Invitasjon med engangslenke i stedet for midlertidig passord. Lenken virker i 48 timer og én gang. Databasen har bare hashen. Uten SMTP får brukeren midlertidig passord som før | `lib/sikkerhet.php` (Invitasjon), `lib/brukeradmin.php`, `lib/api.php`, `kilde/web.js` |
| K14 | Loggen er lenket med SHA-256. Master Admin kan sjekke kjeden. Endrede linjer oppdages | `lib/kjerne.php` (Logg), `kilde/portal.js` |
| K14 | Etter fem feil passord må brukeren vente 30 sekunder. Ventetiden dobles ved hver ny feil, høyst 15 minutter | `lib/innlogging.php` |
| K13 | Nattlig kopi pakkes med fillager og nøkler, krypteres med offentlig nøkkel (libsodium) og lastes opp til S3-kompatibel lagring. Den private nøkkelen ligger bare hos eieren | `cli/sikkerhetskopi.php`, `cli/lag-kopinokkel.php`, `cli/dekrypter-kopi.php` |
| K17 | En militær kunde må ha skriftlig bekreftelse på at den selv vurderer skjerming etter § 7 | `lib/data.php` (Kunder), `kilde/portal.js` |
| D9 | Siden og programteksten sendes komprimert. Siden mellomlagres med ETag. Svar med øktdata komprimeres ikke | `public/index.php`, `public/api.php`, `public/.htaccess` |

Migrasjon `006-invitasjoner-og-loggkjede.sql` legger til tabellen `invitasjoner` og kolonnen `logg.hash`. Den sletter ingenting.

## Målt

Tid til «Meld fra» på mobil, 4 Mbit/s og 100 ms, uten mellomlager: 3,2 sekunder (lokal testserver). Siden er 567 kB, komprimert 156 kB. Programteksten er 972 kB, komprimert 241 kB.

## Tester

Nye tester i `test/tilgang.php`: invitasjon (lenke, ulike passord, én gang, utløpt, bare hash), testmelding og loggkjede (bare Master Admin, sperre i databasen, endret linje oppdages), og gradvis venting. `test/nett.js` sjekker komprimering, ETag og tid til «Meld fra».
