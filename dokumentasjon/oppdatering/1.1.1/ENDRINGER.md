# LuBaS 1.1.1 (testfase) – endringer

Dato: 10.12.2026. Forrige versjon på serveren: 1.0.0 (nettversjonen med PHP 8.3, uten demo). Pakken har med alt fra 1.1.0. Har du ikke lastet opp 1.1.0, bruker du bare denne.

## Nytt i 1.1.1

- All merking som laget med KI er fjernet: innloggingen, menyen, Om-siden, veiledningene, utskrifter, rapporter, CSV og eksport. Teksten om at dokumenteier kvalitetssikrer det som tas ut, er også fjernet. Påminnelsen om gradering står fortsatt.
- Menyen for Master Admin: underpunktet under SMS heter Innstillinger.

## Fra 1.1.0

- Nytt navn og nye logoer: LuBaS-portalen.
- Oppdateringer uten tap av data. Før en endring i databasen tar serveren en full sikkerhetskopi. Feiler kopien, endres ingenting. Mens endringen går, står det «Portalen oppdateres», og det brukeren holdt på med, sendes når portalen er tilbake.
- Master Admin ser status og antall for hver landingsplass: om SMS er i bruk, om ledelsesfunksjonene er besatt, og antall saker. Ingen navn, ingen «Åpne SMS» og ingen innsyn i SMS, dokumentasjon eller filer. Serveren stopper det også.
- Deaktiverer Master Admin en bruker med åpne oppgaver, viser portalen bare antall per type. Oppgavene flyttes på serveren.
- (i)-symbolet: forklaringen åpnes med klikk eller trykk og lukkes med Esc. Skjermlesere leser den.
- Rollene på kortene følger plasstypen. Militær: SM, LPOS og LPS. EASA: SM, AM og CMM. Begge: alle fem.
- MLFM har ikke tilgang i portalen. Årsrapport og endringsmelding til MLFM lastes ned og sendes utenfor portalen. Rapporter til Luftfartstilsynet virker som før.

## Fjernet

- Koden for fellesmappe fra utgaven på Begrenset system, øvingsdata, rester av ACM og AAM, og gamle versjonsmerker.

## Data

- Ingen data slettes. Eldre MLFM-saker og eldre brukere med rollen MLFM blir liggende i databasen.
- Databaseversjon etter oppdateringen: 2. Endringen legger bare til tre kolonner i tabellen `skjemaversjon`.

## Testet

- Alle tester grønne på PHP 8.3 og PHP 8.4 med MariaDB: fletting, 110 tilgangstester mot PHP-laget, 85 tester i nettleseren, første oppsett og 17 tester for oppdatering uten tap av data.
