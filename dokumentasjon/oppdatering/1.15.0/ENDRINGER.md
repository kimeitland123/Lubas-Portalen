# LuBaS 1.15.0: endringer

Tydeligere innlogging og kryptert tofaktornøkkel (Liam 11.12.2026).

| Hva | Hvor |
|---|---|
| E-posten står igjen i feltet etter feil innlogging. Feilmeldingen viser e-posten som ble skrevet, så en skrivefeil er lett å se. Serveren svarer fortsatt likt for ukjent e-post og feil passord, så ingen kan finne ut hvem som har konto | `kilde/web.js`, `kilde/app.js` |
| «Vis passord» og varsel når Caps Lock er på, ved innlogging, passordbytte og invitasjon | `kilde/portal.js` (`Gate.pw`), `kilde/web.js` |
| Ved påkrevd passordbytte heter feltet «Midlertidig passord (det du nettopp logget inn med)» | `kilde/portal.js` |
| Passordbytte stopper mens kontoen er bremset etter for mange feil | `server/app/lib/innlogging.php` |
| Tofaktornøkkelen lagres kryptert i databasen (samme nøkkel som navnet i konfidensielle meldinger, `nokler/anonym.key`) | `server/app/lib/innlogging.php`, `server/app/lib/kjerne.php` |
| Migrasjon 9: kolonnen `totp_secret` gjøres lengre, og nøklene som finnes, krypteres | `server/app/migrasjoner/009-tofaktor-kryptert.*` |
| Min profil: brukeren endrer navn og telefon selv i portalen (menyen nederst) og i appen (Mer). Saker og journal beholder navnet slik det var | `kilde/portal.js`, `kilde/web.js`, `kilde/app.js`, `server/app/lib/brukeradmin.php` (`Profil`) |
| E-post endres med passordet og en sekssifret kode til den nye adressen (gjelder 15 minutter, høyst fem forsøk). Den gamle adressen får beskjed. Krever e-post på serveren, ellers gjør Master Admin det | `server/app/lib/brukeradmin.php` |
| Master Admin og Safety Manager kan endre navn og e-post på brukerne de administrerer: knappen «Endre navn og e-post» i brukerlisten | `kilde/portal.js`, `server/app/lib/brukeradmin.php` |
| Alle endringene står i loggen med gammel og ny verdi (`user.profile`, `user.email`, `user.identity`) | `server/app/lib/brukeradmin.php` |
| Migrasjon 10: kolonnen `telefon` og tabellen `epostbytte` (bare hash av koden). Brukte koder merkes, de slettes ikke | `server/app/migrasjoner/010-min-profil.sql` |
| BSL-kravregisteret kontrollert mot ordrett tekst (199 punkter), innholdsversjon 2026-12-11.3. EASA-roller og møter med norsk navn først | `kilde/innhold.json` (PR 11, 13 og 14) |

## Vei tilbake

Etter migrasjon 9 kan ikke 1.14.0 lese tofaktornøklene. Veien tilbake er forrige kodepakke og sikkerhetskopien som serveren tar før migrasjonen (7a). Kopien har nøklene slik de var. En bruker som har satt opp tofaktor etter oppdateringen, må få tofaktor nullstilt etter en tilbakeføring.

Mappen `nokler` må tas vare på sammen med sikkerhetskopiene. Uten den må alle sette opp tofaktor på nytt.
