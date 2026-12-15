# Oppdater til LuBaS 1.116.0

Pakken har alt fra 1.16.0 til 1.116.0, også 1.107.0 til 1.115.0. Den virker uansett hvilken versjon fra 1.14.0 som ligger på serveren nå. Du trenger ikke laste opp 1.107.0 eller 1.110.0 først. Ingen data slettes. Databasen får bare nye kolonner, tabeller og rader (migrasjon 12 og 14 til 18), og serveren tar en sikkerhetskopi før den endrer noe.

Det tar rundt 15 minutter. **Ikke rør** `config.php`, `oppsett.php` eller mappen `data`.

## Før du starter

1. Logg inn som Master Admin. Skriv ned versjonsnummeret nederst i menyen.
2. Gå til **Sikkerhetskopi og lagring** og trykk **Ta sikkerhetskopi nå**. Kopien vises i listen.
3. Ta vare på det som ligger der nå. I WinSCP drar du mappene `lpp-app` og `www/intern` fra høyre side over til en ny mappe på PC-en, for eksempel `LuBaS-før-1.116`. Dette er veien tilbake.

## Last opp med WinSCP

1. Pakk ut `LuBaS-1.116.0-oppdatering.zip` på PC-en. Du bruker mappen `ny`, og ett trinn bruker mappen `ekstra`.
2. **Venstre side:** gå til `ny/lpp-app`. **Høyre side:** gå til `lpp-app` (ved siden av `www`).
3. Merk alt på venstre side (`Ctrl + A`) og dra det over. Trykk **Ja til alle** når WinSCP spør om å overskrive.
4. **Venstre side:** gå til `ny/intern`. **Høyre side:** gå til `www/intern`.
5. Merk alt på venstre side og dra det over. Trykk **Ja til alle**.
6. **Venstre side:** gå til `ekstra/intern`. **Høyre side:** `www/intern`. Dra `.htaccess` over og trykk **Ja**. Ser du ikke filen, trykker du `Ctrl + Alt + H` i WinSCP for å vise skjulte filer.

Trinn 6 gjør at `lubas.eitlandgruppen.no` fortsatt sender videre, at `heli.eitlandgruppen.no` er tatt bort (beslutning 12.12.2026), og at siden for å legge tilbake en sikkerhetskopi virker den dagen du trenger den. Har du endret `.htaccess` selv, hopper du over trinnet og sier fra.

## Sjekk at det virker

1. Åpne `https://eitlandgruppen.no/intern/` og trykk `Ctrl + F5`. Logg inn med den samme e-posten og det samme passordet som før.
2. Første gang tar serveren en sikkerhetskopi og oppdaterer databasen. Står det «Portalen oppdateres», venter du et halvt minutt og prøver igjen.
3. Nederst i menyen står det **LuBaS 1.116.0 (testfase)**. Tilgangsnivået ditt heter nå **Driftsadministrator** (fra 1.115.0). Det er det samme nivået som Master Admin.
4. Driftsadministrator ser ikke innholdet på plassene. Logg derfor inn som en Safety Manager i et annet nettleservindu (privat vindu) og åpne en sak og en risikovurdering fra før oppdateringen. De er der som før. Menyen viser oppgavene til rollen, også **SMS-oppsett** (fra 1.111.0 og 1.112.0).
5. Gå til **Brukere**. Alle brukerne er der. Den som var Safety Manager, har også fullmakten **Administrator** på den samme plassen (migrasjon 17, fra 1.111.0).
6. Trykk **Ny bruker**. Under tilgangsnivå finnes **Top-administrator**. Velger du det, må du velge kunde (fra 1.115.0). Trykk **Avbryt**.
7. Åpne en bruker. Knappen **Slett** finnes ikke lenger. Brukere deaktiveres og anonymiseres i stedet (fra 1.116.0).
8. Logg inn som en i ledelsen uten rolle på plassen. Alle saker vises, men bare det som er tildelt personen, kan endres (fra 1.116.0).
9. Som Safety Manager: gå til **Kontroller** → **Utstyr** og trykk **Registrer utstyr** (fra 1.110.0). Utstyret lagres og vises i listen.
10. Som Safety Manager: trykk **Bevisste avvik** i menyen. Overstyringer fra før oppdateringen står der med begrunnelsen.
11. Åpne `https://eitlandgruppen.no/intern/app/` på telefonen og logg inn. Under **Mer** står **LuBaS APP 1.116.0**. Står det et eldre nummer, lukker du appen helt og åpner den igjen.

Virker alt, går du videre med testlisten for piloten (`TESTLISTE-PILOT.md`).

## Sett opp e-post

Fra 1.116.0 bekrefter en bruker ny e-post med en kode som sendes til den nye adressen. Uten e-post satt opp kan bare Driftsadministrator endre e-postadresser. Er e-post ikke satt opp ennå, følger du `EPOST-OPPSETT.md` i denne pakken når oppdateringen virker. Det avsluttes med en testmelding.

## Hvis noe går galt

- **Hvit side eller «Oppsettet mangler»:** `config.php` er borte eller overskrevet. Legg tilbake `config.php` fra kopien på PC-en.
- **«Sikkerhetskopien feilet»:** Serveren stopper oppdateringen før den endrer databasen. Sjekk at det er ledig plass på webhotellet, og prøv igjen.
- **«Siden finnes ikke»:** Du har lagt inn en kundefil i `lpp-app/kunder/`, men `config.php` mangler adressene for testmiljøet. Legg inn linjen `'felles_verter' => ['eitlandgruppen.no', 'www.eitlandgruppen.no'],` i `config.php`. Uten kundefiler trengs ikke linjen.

## Veien tilbake

Spør før du går tilbake. Fra 1.16.0 er sakene lagret i egne tabeller, så den gamle koden og den nye databasen passer ikke alltid sammen.

1. Last opp `lpp-app` og `www/intern` fra mappen `LuBaS-før-1.116` på PC-en, på samme måte som over. Hopp over `data` og `config.php`.
2. Legg tilbake sikkerhetskopien fra før oppdateringen etter `DRIFT.md`, avsnittet «Når det gjelder: legg tilbake en kopi i drift».

Data som er lagt inn etter oppdateringen, går tapt ved tilbakeføring. Ta derfor en ny kopi før du går tilbake.
