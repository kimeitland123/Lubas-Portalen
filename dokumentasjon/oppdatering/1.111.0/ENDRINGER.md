# LuBaS 1.111.0: endringer

Mål: én rød tråd i roller og tilganger (rollemodellen, godkjent av Liam 14.12.2026). Ingen brukere eller data går tapt. Databasen får bare nye rader i tabellen `roller` (migrasjon 17).

## To lag

- **Tilgang** sier hvem som kan logge inn og om de kan skrive: Master Admin, Ledelse, Bruker og Lesetilgang. Uendret.
- **Ansvar på plassen:** rollene etter regelverket (Safety Manager, landingsplassjef eller flyplassjef, ansvarlig leder, leder for samsvarsovervåking) og plassens egne roller i avdelingene (avdelingsleder, stedfortreder, særskilt ansvar).
- **Administrator** er en fullmakt på plassen, ikke en rolle i SMS. Den krever tilgangen Ledelse.

## Administrator

- Bare Master Admin og Administrator oppretter brukere, gir tilgang og roller og deaktiverer brukere. Før kunne også Safety Manager, ledelsen, de med Full SMS-meny og avdelingsledere opprette brukere.
- Administrator styrer avdelingene, fagområdene (også de lokale), stedfortrederne for ledelsesrollene, listen «Se alle saker» og standardavdelingene. Serveren sjekker det.
- Safety Manager har bare SMS-oppgavene, med mindre personen også er Administrator.
- **Migrasjon 17:** alle som er Safety Manager i dag, får fullmakten Administrator på de samme plassene. Rollen registreres med henvisningen «Overgang til rollemodellen 14.12.2026» og føres i loggen. Ingen mister noe. Administrator kan ta fullmakten bort etterpå.

## Safety Manager og Administrator har hvert sitt oppsett

- **Administrator** har oppsettet av LuBaS på plassen under Brukere og organisasjon → Innstillinger: moduler, kart, import, fagområder og dokumenttyper.
- **Safety Manager** har oppsettet av styringssystemet under Styring → **SMS-oppsett**: saksfrister, eskalering, grenser for sikkerhetsindikatorene og egne indikatorer. Andre i ledelsen ser siden, men endrer den ikke.

## Avdelingsleder

- En avdelingsleder endrer bare medlemmer og roller (særskilt ansvar) i sin egen avdeling. Navn, leder, stedfortreder, fagområder og kompetansekrav endres av Administrator.
- **Sikkerhetsfunn rettet:** før kunne en avdelingsleder endre alle avdelingene gjennom API-et, også hvem som ledet dem. Serveren stopper det nå før noe lagres, og forsøket føres i loggen.
- Avdelingslederen kommer bare inn på fanen «Avdelinger og roller» under Brukere og organisasjon.

## Menyen følger rollen

- Safety Manager, ledelse uten rolle, Full SMS-meny og lesetilgang ser hele SMS, som før.
- Landingsplassjef: Min oversikt, Kalender, Sikkerhetsbilde, Saker, Risiko, Endringer, Møter og Rapporter.
- Ansvarlig leder: Min oversikt, Kalender, Sikkerhetsbilde, Risiko, Endringer, Møter og Rapporter.
- Leder for samsvarsovervåking: Min oversikt, Kalender, Revisjoner, Saker og Rapporter.
- Avdelingsleder: Min oversikt, Kalender, Saker, Kontroller og Organisasjon og kompetanse.
- Bruker: Min oversikt og Kalender, som før.
- Har en person flere roller, vises alle sidene. Serveren sjekker fortsatt hva hver rolle kan lese og endre.

## Neste steg (ikke i denne versjonen)

Full SMS-meny og listen «Se alle saker» fases ut. Personene vises i en liste for Administrator, som velger Ledelse, Bruker eller Lesetilgang. Til det er gjort, beholder de innsynet de har.
