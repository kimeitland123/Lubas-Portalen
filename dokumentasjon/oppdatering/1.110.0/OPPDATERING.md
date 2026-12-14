# Oppdater til LuBaS 1.110.0

Pakken har alt fra 1.16.0 til 1.110.0, også 1.107.0, 1.108.0 og 1.109.0. Den virker uansett hvilken versjon fra 1.14.0 som ligger på serveren nå. Ingen data slettes. Databasen får bare nye kolonner og tabeller (migrasjon 12, 14, 15 og 16), og serveren tar en sikkerhetskopi før den endrer noe.

Det tar rundt 15 minutter. **Ikke rør** `config.php`, `oppsett.php` eller mappen `data`.

## Før du starter

1. Logg inn som Master Admin. Skriv ned versjonsnummeret nederst i menyen.
2. Gå til **Sikkerhetskopi og lagring** og trykk **Ta sikkerhetskopi nå**. Kopien vises i listen.
3. Ta vare på det som ligger der nå. I WinSCP drar du mappene `lpp-app` og `www/intern` fra høyre side over til en ny mappe på PC-en, for eksempel `LuBaS-før-1.110`. Dette er veien tilbake.

## Last opp med WinSCP

1. Pakk ut `LuBaS-1.110.0-oppdatering.zip` på PC-en. Du bruker mappen `ny`, og ett trinn bruker mappen `ekstra`.
2. **Venstre side:** gå til `ny/lpp-app`. **Høyre side:** gå til `lpp-app` (ved siden av `www`).
3. Merk alt på venstre side (`Ctrl + A`) og dra det over. Trykk **Ja til alle** når WinSCP spør om å overskrive.
4. **Venstre side:** gå til `ny/intern`. **Høyre side:** gå til `www/intern`.
5. Merk alt på venstre side og dra det over. Trykk **Ja til alle**.
6. **Venstre side:** gå til `ekstra/intern`. **Høyre side:** `www/intern`. Dra `.htaccess` over og trykk **Ja**. Ser du ikke filen, trykker du `Ctrl + Alt + H` i WinSCP for å vise skjulte filer.

Trinn 6 gjør at `lubas.eitlandgruppen.no` fortsatt sender videre, at `heli.eitlandgruppen.no` er tatt bort (beslutning 12.12.2026), og at siden for å legge tilbake en sikkerhetskopi virker den dagen du trenger den. Har du endret `.htaccess` selv, hopper du over trinnet og sier fra.

## Sjekk at det virker

1. Åpne `https://eitlandgruppen.no/intern/` og trykk `Ctrl + F5`. Logg inn.
2. Første gang tar serveren en sikkerhetskopi og oppdaterer databasen. Står det «Portalen oppdateres», venter du et halvt minutt og prøver igjen.
3. Nederst i menyen står det **LuBaS 1.110.0 (testfase)**.
4. Åpne en sak og en risikovurdering du laget før oppdateringen. De er der som før.
5. Gå til **Brukere** og trykk **Ny bruker**. Kompetansekravene i avdelingen og rollene vises (fra 1.102.0).
6. Åpne `https://eitlandgruppen.no/intern/app/` på telefonen og logg inn. Under **Mer** står **LuBaS APP 1.110.0**. Står det et eldre nummer, lukker du appen helt og åpner den igjen.
7. Legg appen i bakgrunnen. Legg inn en oppgave til deg selv i portalen på PC-en. Åpne appen igjen. Oppgaven står under «Venter på deg».
8. Velg en plass og trykk **Opplæring** i menyen (fra 1.103.0). Trykk **Start opplæringen** på en av dem, svar på spørsmålene og trykk **Send svar**. Med alle svar riktige vises kvitteringen.
9. I appen: trykk **Mer** → **Opplæring**. Den samme listen vises, og kvitteringen fra portalen er med.
10. Som Safety Manager: åpne en sak i SMS med et tiltak du har fullført selv, og velg **Verifisert** (fra 1.105.0). Dialogen «Samme person fullfører og verifiserer» vises. Skriv en begrunnelse og trykk **Fortsett likevel**. Feltet kan ikke stå tomt, men det er ingen minste lengde.
11. Trykk **Bevisste avvik** i menyen. Overstyringen står der med begrunnelsen. Logg inn som en annen i ledelsen og trykk **Vurder overstyringen** → **Godta**.
12. Som Safety Manager: åpne en sak som ikke er ferdig behandlet, og trykk **Lukk saken** eller sett status til **Lukket** (fra 1.109.0). Dialogen «Lukk saken likevel» viser det som mangler. Trykk **Avbryt**. Saken er ikke lukket.
13. Gå til **Endringer** og åpne en godkjent endring med dokumenter som ikke er revidert. Trykk **Registrer at endringen er innført**. Skjemaet viser det som mangler og ber om begrunnelse. Trykk **Avbryt**.
14. Steng plassen med **Endre status** når en påkrevd kontroll er forfalt. Velg **I drift** igjen (fra 1.109.0). Skjemaet viser kontrollen og ber om begrunnelse. Trykk **Avbryt**.
15. Gå til **Kontroller** → **Utstyr** og trykk **Registrer utstyr** (fra 1.110.0). Registrer et utstyr med neste kontroll i går. Velg utstyret i en kontroll og trykk **Registrer** på kontrollen. Skjemaet sier at utstyret er forfalt og ber om begrunnelse. Trykk **Avbryt**.
16. I appen: trykk **Logg ut** under **Mer** med et utkast i **Meld fra** (fra 1.107.0). Appen spør før utkastet slettes. Trykk **Avbryt**.

Virker alt, går du videre med testlisten for piloten (`TESTLISTE-PILOT.md`).

## Hvis noe går galt

- **Hvit side eller «Oppsettet mangler»:** `config.php` er borte eller overskrevet. Legg tilbake `config.php` fra kopien på PC-en.
- **«Sikkerhetskopien feilet»:** Serveren stopper oppdateringen før den endrer databasen. Sjekk at det er ledig plass på webhotellet, og prøv igjen.
- **«Siden finnes ikke»:** Du har lagt inn en kundefil i `lpp-app/kunder/`, men `config.php` mangler adressene for testmiljøet. Legg inn linjen `'felles_verter' => ['eitlandgruppen.no', 'www.eitlandgruppen.no'],` i `config.php`. Uten kundefiler trengs ikke linjen.

## Veien tilbake

Spør før du går tilbake. Fra 1.16.0 er sakene lagret i egne tabeller, så den gamle koden og den nye databasen passer ikke alltid sammen.

1. Last opp `lpp-app` og `www/intern` fra mappen `LuBaS-før-1.110` på PC-en, på samme måte som over. Hopp over `data` og `config.php`.
2. Legg tilbake sikkerhetskopien fra før oppdateringen etter `DRIFT.md`, avsnittet «Når det gjelder: legg tilbake en kopi i drift».

Data som er lagt inn etter oppdateringen, går tapt ved tilbakeføring. Ta derfor en ny kopi før du går tilbake.
