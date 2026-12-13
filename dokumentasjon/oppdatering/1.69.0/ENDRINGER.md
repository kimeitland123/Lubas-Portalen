# LuBaS 1.69.0: endringer

Grunnlag i EAR: ADR.OR.D.035 med AMC1 og AMC2.

## Flybevegelser

- **Hvor:** SMS → Sikring → Flybevegelser. Alle profiler. Henvisningen til regelverket vises bare på EASA-plasser. Ledelsen registrerer.
- Én registrering per måned, flytype og type bevegelse, med antall bevegelser og passasjerer (AMC2). En dobbel registrering stoppes.
- Oversikten viser bevegelser per måned siste 24 måneder og per flytype siste 12 måneder.
- Saker per 10 000 bevegelser siste 12 hele måneder vises øverst.
- Andelen overlast regnes nå fra de registrerte bevegelsene. Er ingen registrert, brukes tallet i Overlast som før.
- Vanlige brukere kan ikke registrere. Serveren ignorerer endringen.

## Registre og oppbevaring

- **Hvor:** SMS → Sikring → Prosedyrer. Bare EASA-plasser.
- Ny kontroll med 7 punkter etter (a)–(e), AMC1 og AMC2.

## Data

Ny liste `movements`. Ny nøkkel `d035` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
