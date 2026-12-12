# LuBaS 1.23.0: endringer

Gjennomgang av fart med mye data (punkt 5 i gjennomgangen, Liam 12.12.2026).

## Hvordan det ble målt

Én landingsplass med omtrent ti års data: 3000 saker, 300 risikovurderinger, 500 møter, 40 kontroller (10 daglige med 3650 utførelser hver) og 10 000 innførsler i journalen. SMS-et for plassen er 6,5 MB. I tillegg en hendelseslogg med 300 000 linjer.

Webhoteller gir ofte PHP en minnegrense per forespørsel. Målingene er gjort med 128 MB.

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
- **Minne.** Gir webhotellet mindre enn 256 MB, ber portalen om 256 MB. Webhotellet kan si nei; da gjelder grensen der.
- **Ny test:** `test/stor-data.php` bygger ti års data og sjekker lagring, logg og kopier med fast minnegrense. Testen feiler på 1.22.0.

Ingen endring i databasen. Ingen data slettes ved oppdateringen.

## Ikke med ennå

- Etter hver lagring sender serveren hele SMS-et tilbake til nettleseren. Med ti års data er det omtrent 4 MB. Svar fra serveren komprimeres ikke (beslutning D9). Det går greit på vanlig nett, men kan bli tregt på mobil. Kan forbedres ved å sende bare det som er endret.
- Oppbevaringstid (fem år) med varsel til kunden før data blir borte, slik Liam har bestemt. Det holder også SMS-et mindre.
