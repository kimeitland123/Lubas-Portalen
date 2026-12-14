# Oppdater til LuBaS 1.101.0

Pakken har alt fra 1.16.0 til 1.101.0. Har du ikke lastet opp 1.99.0 eller 1.99.1 ennå, bruker du denne pakken i stedet. Den virker uansett hvilken versjon fra 1.14.0 som ligger på serveren nå. Ingen data slettes. Databasen får bare nye kolonner og tabeller (migrasjon 12, 14 og 15), og serveren tar en sikkerhetskopi før den endrer noe.

Det tar rundt 15 minutter. **Ikke rør** `config.php`, `oppsett.php` eller mappen `data`.

## Før du starter

1. Logg inn som Master Admin. Skriv ned versjonsnummeret nederst i menyen.
2. Gå til **Sikkerhetskopi og lagring** og trykk **Ta sikkerhetskopi nå**. Kopien vises i listen.
3. Ta vare på det som ligger der nå. I WinSCP drar du mappene `lpp-app` og `www/intern` fra høyre side over til en ny mappe på PC-en, for eksempel `LuBaS-før-1.101.0`. Dette er veien tilbake.

## Last opp med WinSCP

1. Pakk ut `LuBaS-1.101.0-oppdatering.zip` på PC-en. Du bruker mappen `ny`, og ett trinn bruker mappen `ekstra`.
2. **Venstre side:** gå til `ny/lpp-app`. **Høyre side:** gå til `lpp-app` (ved siden av `www`).
3. Merk alt på venstre side (`Ctrl + A`) og dra det over. Trykk **Ja til alle** når WinSCP spør om å overskrive.
4. **Venstre side:** gå til `ny/intern`. **Høyre side:** gå til `www/intern`.
5. Merk alt på venstre side og dra det over. Trykk **Ja til alle**.
6. **Venstre side:** gå til `ekstra/intern`. **Høyre side:** `www/intern`. Dra `.htaccess` over og trykk **Ja**. Ser du ikke filen, trykker du `Ctrl + Alt + H` i WinSCP for å vise skjulte filer.

Trinn 6 gjør at `lubas.eitlandgruppen.no` fortsatt sender videre, at `heli.eitlandgruppen.no` svarer «Gone» (410) i stedet for å vise portalen (tatt bort 12.12.2026), og at siden for å legge tilbake en sikkerhetskopi virker den dagen du trenger den. Har du endret `.htaccess` selv, hopper du over trinnet og sier fra.

## Sjekk at det virker

1. Åpne `https://eitlandgruppen.no/intern/` og trykk `Ctrl + F5`. Logg inn.
2. Første gang tar serveren en sikkerhetskopi og oppdaterer databasen. Står det «Portalen oppdateres», venter du et halvt minutt og prøver igjen.
   Står det «Oppdateringen av databasen stoppet», ble portalen åpnet før alle filene var lastet opp. Vent et minutt og last siden på nytt. Ingenting er endret, og oppdateringen går gjennom når alle filene er på plass.
3. Nederst i menyen står det **LuBaS 1.101.0 (testfase)**.
4. Åpne en sak og en risikovurdering du laget før oppdateringen. De er der som før.
5. Åpne SMS på en plass og trykk `Ctrl + K`. Søket åpner. Skriv et ord fra en sak, og saken vises.
6. Gå til **Min oversikt**. Listen «Venter på deg» er gruppert etter frist.
7. Åpne `https://eitlandgruppen.no/intern/app/` på telefonen og trykk **Oppdater** i nettleseren (eller lukk appen helt og åpne den igjen). Nederst under **Mer** står **LuBaS APP 1.101.0**.
8. I appen viser «Venter på deg» de samme oppgavene som **Min oversikt** i portalen, gruppert etter frist. Fanen **Inspeksjon** vises også på flyplass.
9. Trykk **Veiledning** nederst i menyen i portalen. Skriv «tofaktor» i søkefeltet. Treffene vises, og et trykk åpner kapitlet.
10. Logg inn som en vanlig bruker. Veiledningen viser bare veiledningene for bruker og app, og bare det som gjelder plassens profil.
11. I appen: trykk **Mer** → **Veiledning**. Søk og veiledningen for appen vises.
12. Velg en plass og trykk **Opplæring** i menyen. Fanen **Min opplæring** viser opplæringene for rollen din.
13. Trykk **Start opplæringen** på en av dem. Svar på spørsmålene og trykk **Send svar**. Med alle svar riktige vises kvitteringen.
14. Gå til **SMS** → **Kompetanse**. Kravet «SMS-opplæring for alt personell» viser bevis fra opplæringen (bare EASA-plasser).
15. Som Safety Manager: åpne fanen **Lokale opplæringer** og trykk **Opprett opplæring**. Lagre den. Den vises for dem den gjelder.
16. I appen: trykk **Mer** → **Opplæring**. Den samme listen vises, og kvitteringer fra portalen er med.

Opplæringsvideoer legges senere i mappen `lpp-app/video` med navnet på kapitlet, for eksempel `meld-fra.mp4`. Mappen er ikke med i pakken og røres ikke ved oppdatering.

Virker alt, går du videre med testlisten for piloten (`TESTLISTE-PILOT.md`).

## Hvis noe går galt

- **Hvit side eller «Oppsettet mangler»:** `config.php` er borte eller overskrevet. Legg tilbake `config.php` fra kopien på PC-en.
- **«Sikkerhetskopien feilet»:** Serveren stopper oppdateringen før den endrer databasen. Sjekk at det er ledig plass på webhotellet, og prøv igjen.
- **«Siden finnes ikke»:** Du har lagt inn en kundefil i `lpp-app/kunder/`, men `config.php` mangler adressene for testmiljøet. Legg inn linjen `'felles_verter' => ['eitlandgruppen.no', 'www.eitlandgruppen.no'],` i `config.php`. Uten kundefiler trengs ikke linjen.

## Veien tilbake

Spør før du går tilbake. Fra 1.16.0 er sakene lagret i egne tabeller, så den gamle koden og den nye databasen passer ikke alltid sammen.

1. Last opp `lpp-app` og `www/intern` fra mappen `LuBaS-før-1.101.0` på PC-en, på samme måte som over. Hopp over `data` og `config.php`.
2. Legg tilbake sikkerhetskopien fra før oppdateringen etter `DRIFT.md`, avsnittet «Når det gjelder: legg tilbake en kopi i drift».

Data som er lagt inn etter oppdateringen, går tapt ved tilbakeføring. Ta derfor en ny kopi før du går tilbake.
