# LuBaS 1.16.0: endringer

K18: SMS i egne tabeller, og dobbel lagring avsluttes (Liam 11.12.2026).

| Hva | Hvor |
|---|---|
| SMS-et for hver plass ligger i `sms_plass` (versjon og innstillinger) og `sms_poster` (én rad per sak, risiko, kontroll, oppgave, møte, avdeling osv.) | `server/app/lib/data.php` (`SmsLager`) |
| En liste lagres som rader når hver post har en unik id. Ellers ligger den i innstillingene, så ingenting går tapt. Rekkefølgen på nøkler og poster beholdes | `SmsLager::del`, `SmsLager::settSammen` |
| Ved lagring skrives bare postene som er nye eller endret | `SmsLager::skriv` |
| Tilgangssjekkene (Safety Manager, stedfortreder, avdelingsleder) leser bare innstillingene og avdelingene | `server/app/lib/tilgang.php` |
| Migrasjon 11 flytter hver plass i egen transaksjon, og kontrollerer at SMS-et settes sammen helt likt. Er noe ulikt, stopper oppdateringen | `server/app/migrasjoner/011-sms-egne-tabeller.*` |
| `sms_register` blir liggende urørt som kopi fra før 1.16.0. Den skrives ikke lenger | |
| Master Admin: «Bygg tabellene på nytt» er byttet med «Kontroller tabellene», som flytter plasser som mangler, uten å slette noe | `kilde/portal.js`, `Tjenester::posterBygg` |
| Sikkerhetskopien (eksport) har med `sms_plass` og `sms_poster` | `Tjenester::eksport` |

Grensesnittet mot nettleseren er uendret. Dokumentasjon og samsvar ligger fortsatt som JSON og kan flyttes på samme måte senere.

## Vei tilbake

Etter 1.16.0 virker ikke 1.15.0 med databasen, fordi endringer ikke lenger skrives til `sms_register` (K18). Veien tilbake er forrige kodepakke og sikkerhetskopien som serveren tar før migrasjonen (7a). Data lagt inn etter oppdateringen går da tapt ved tilbakeføring.
