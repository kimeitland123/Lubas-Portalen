# LuBaS 1.1.4 (testfase) – endringer

Dato: 11.12.2026. Forrige versjon på serveren: 1.0.0 (nettversjonen med PHP 8.3, uten demo). Pakken har med alt fra 1.1.0, 1.1.1, 1.1.2 og 1.1.3. Last opp bare denne.

## Nytt i 1.1.4

- Plass med bare EASA får ikke militært innhold. Under Rapporter er årsrapporten og endringsmeldingen til MLFM borte. Under Saker rapporteres betydelige saker til Luftfartstilsynet (ADR.OR.C.030 og forordning (EU) 376/2014), ikke i kommandolinjen. Under Risiko heter det risikovurdering etter ADR.OR.D.005 (b)(3) og (4), ikke ORM. Under Dokumentasjon vises ikke Standing Orders Flying og MLFM-typene, med mindre et dokument allerede har typen.
- Plass med begge regelverk beholder det militære innholdet. Betydelige saker rapporteres i kommandolinjen og til Luftfartstilsynet.
- Statusen for landingsplassen heter I drift, I drift med restriksjoner eller Stengt, på alle plasser. Lagret status leses som før.
- Fanene under Rapporter brytes over flere linjer i stedet for å kuttes.

## Fra 1.1.3

- Endringsflyten i SMS sier «myndigheten» i stedet for «MLFM»: «Sendt til myndigheten» og lukkedato fra myndigheten. Landingsplassen registrerer statusene selv. Eldre statuser med «Sendt til MLFM» leses som før.
- Feltet Gradering er fjernet fra dokumentene. Lagrede data røres ikke.
- Menyen på smal skjerm: sidemenyen vises ned til 768 px. Under det ligger en kort rad øverst, og sidene i modulen vises som knapper under. Før gikk menyen både bortover og nedover mellom 640 og 900 px.
- Veiledningene sier nå riktig at Master Admin bare ser status og antall for hver landingsplass, ikke SMS.

## Fra 1.1.2

- Påminnelsene om gradering er fjernet: på innloggingen, utskrifter, rapporter, CSV, eksport, opplasting, Om-siden og i veiledningene.
- Myndighetene bruker ikke portalen. Ingen MLFM-funksjoner er igjen. Endringsmelding og årsrapport til MLFM lastes ned og sendes utenfor portalen. Rapporter til Luftfartstilsynet registreres som før, som landingsplassens eget register.
- Eldre saker til MLFM blir liggende i databasen, men vises ikke.

## Fra 1.1.1

- Merkingen nederst i menyen, på innloggingen, Om-siden, i veiledningene, på utskrifter, rapporter, CSV og eksport er fjernet. Teksten om at dokumenteier kvalitetssikrer det som tas ut, er også fjernet.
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

- Alle 236 tester grønne på PHP 8.3 og PHP 8.4 med MariaDB: fletting, tilgang mot PHP-laget, nettleseren, første oppsett og oppdatering uten tap av data.
