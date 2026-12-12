# LuBaS 1.23.0: endringer

Gjennomgang av fart med mye data og drift (punkt 5 og 6 i gjennomgangen, Liam 12.12.2026).

# Del 1: Fart med mye data

## Hvordan det ble målt

Én landingsplass med omtrent ti års data: 3000 saker, 300 risikovurderinger, 500 møter, 40 kontroller (10 daglige med 3650 utførelser hver) og 10 000 innførsler i journalen. SMS-et for plassen er 6,5 MB. I tillegg en hendelseslogg med 300 000 linjer.

Webhoteller gir PHP en minnegrense per forespørsel. Domeneshop gir 256 MB. Målingene er gjort med 128 MB, for å ha god margin.

## Resultat

| Hva | Før | Etter |
|---|---|---|
| Lagre én sak (ti års data) | 0,38 s, 203 MB. **Stopper** med 128 MB | 0,24 s, 116 MB |
| Åpne SMS | 0,14 s | 0,09 s |
| Kontroll av loggen (300 000 linjer) | **Stopper** (over 256 MB) | 1,1 s, 18 MB |
| Full kopi før oppdatering (141 MB) | **Stopper** (over 256 MB). Da stopper også oppdateringen | 0,7 s, 4 MB |
| Daglig kopi | Hele databasen i minnet | 4 MB, uansett størrelse |

Uten rettingen ville en plass med noen års data etter hvert ikke kunne lagre saker, og kopien før en oppdatering ville feile.

## Endringer

- **Lagring i SMS.** Serveren kopierer bare de listene endringen gjelder, ikke hele SMS-et. Radene som ble lest, brukes igjen når det lagres, i stedet for å leses en gang til. Visningen til nettleseren kopierer bare sakene. En løkke som ble treg med mange poster er rettet.
- **Sikkerhetskopiene** (daglig, natt, før oppdatering og kopien utenfor webhotellet) skrives rad for rad til fil, og ikke hele databasen i minnet først. Filen skrives under et midlertidig navn og får det riktige navnet først når den er hel. Formatet er det samme som før.
- **Gjenoppretting** leser en ny kopi linje for linje. Hele kopien kontrolleres først, så en skadet eller avkortet kopi stoppes før noe tømmes. Kopier fra før 1.23.0 leses som før.
- **Kontrollen av loggen** går gjennom 5000 linjer om gangen.
- **Minne.** Gir webhotellet mindre enn 256 MB, ber portalen om 256 MB. Hos Domeneshop er det allerede 256 MB.
- **Ny test:** `test/stor-data.php` bygger ti års data og sjekker lagring, logg og kopier med fast minnegrense. Testen feiler på 1.22.0.

# Del 2: Drift

## Hull som ble funnet

| Hva | Funn |
|---|---|
| Legge tilbake en kopi | Gikk bare med en kommando i skall. Skall krever Web Standard eller større hos Domeneshop. Uten skall kunne ingen kopi legges tilbake |
| Den daglige kopien | Manglet loggen og passord-hashene, og hadde et annet format. Verktøyet for å legge tilbake godtok den ikke |
| Driftsveiledning | Det ble vist til en «driftsveiledning» som ikke fantes |
| Oppbevaring av kopier | Kopier før oppdatering ble aldri ryddet. Liam har bestemt 90 dager |
| PHP-versjon | Domeneshop oppgir støtte for 8.3 til høsten 2026. Portalen var testet på 8.3 og 8.4, ikke 8.5 |

## Endringer

- **Ny side `gjenopprett.php`** legger tilbake en kopi uten skall. Den ligger ikke i `www/intern`, men i mappen `verktoy` i pakken, og lastes opp bare når den trengs. Den virker bare med en oppsettnøkkel i `config.php`, og hver nøkkel virker én gang. Den tar en ny kopi først, og kontrollerer hele kopien før noe endres. Mens den går, svarer portalen «oppdateres». Virker også på en tom database etter at webhotellet er borte.
- **Den daglige kopien er full** (samme format som kopien før oppdatering), og kan legges tilbake. Det samme gjelder kopien med knappen **Ta sikkerhetskopi nå**.
- **Rydding av kopier:** andre kopier enn de daglige slettes etter 90 dager. De tre nyeste beholdes alltid. Det står i loggen.
- **Gjenoppretting** skjer i én transaksjon per tabell: tabellen fylles helt, eller ikke i det hele tatt.
- **Øvingsmiljø:** `'ovelse' => true` i `config.php` stopper all e-post og kopien utenfor. Pakken har mappen `verktoy/ovelse`, som peker til `lpp-app-ovelse`.
- **PHP 8.5** er lagt til i testene. To funksjoner som tas bort i PHP 8.5 er fjernet. Testene feiler nå hvis PHP gir varsler.
- **Ny `dokumentasjon/DRIFT.md`:** sjekkliste (uke, måned, halvår), bytte av PHP-versjon, øvelse i å legge tilbake en kopi, og hva du gjør når det gjelder.

Ingen endring i databasen. Ingen data slettes ved oppdateringen.

## Ikke med ennå

- Etter hver lagring sender serveren hele SMS-et tilbake til nettleseren. Med ti års data er det omtrent 4 MB. Svar fra serveren komprimeres ikke (beslutning D9). Det går greit på vanlig nett, men kan bli tregt på mobil. Kan forbedres ved å sende bare det som er endret.
- Oppbevaringstid (fem år) med varsel til kunden før data blir borte, slik Liam har bestemt. Det holder også SMS-et mindre.
