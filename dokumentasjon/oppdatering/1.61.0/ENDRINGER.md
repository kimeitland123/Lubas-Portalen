# LuBaS 1.61.0: endringer

Grunnlag i EAR: ADR.OPS.B.020 med AMC1, GM1, GM2, GM3 og GM4 ADR.OPS.B.020.

## Viltlogg

- **Hvor:** SMS → Sikring → Fugl og vilt. Alle profiler. Henvisningene til regelverket vises bare på EASA-plasser.
- Knappen «Registrer observasjon» fører art, antall, sted, tiltak, resultat og merknad (GM4 (a)).
- En innførsel kan ikke endres eller slettes. Serveren stopper det med 409, også for Safety Manager. Ved feil registreres en ny observasjon.
- Alle som kan skrive, kan registrere. Lesetilgang kan ikke.

## Analyse per art

- Tabellen «Per art» viser de siste 12 månedene: observasjoner, antall dyr, kollisjoner, tidsrom på døgnet og måneder med flest observasjoner, og sist sett (GM1 (a), GM4 (c)).
- Kollisjoner telles fra sakene når arten er skrevet likt i saken og i loggen.
- Saker med fagområdet fugl og vilt har nytt felt «Art». Feltet vises i saken og i listen over kollisjoner.

## Viltprogram

- **Hvor:** SMS → Sikring → Prosedyrer. Bare EASA-plasser.
- Ny kontroll med 16 punkter: ADR.OPS.B.020 (a)–(c), AMC1 (a)–(c), GM1 (a), GM2 (a)(1)–(3) og (b)–(f) med området om lag 13 km fra referansepunktet, og opplæring etter GM3.
- AMC1 (d) dekkes av punktene for programmet i GM2.

## Data

Ny liste `wildLog` og nytt felt `species` i saker. Ny nøkkel `b020` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
