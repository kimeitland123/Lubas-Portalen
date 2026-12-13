# LuBaS 1.70.0: endringer

Grunnlag i EAR: ADR.OPS.B.080 med AMC1 ADR.OPS.B.080(a), og ADR.OPS.B.036 med AMC1 ADR.OPS.B.036(b)(1)(i).

## Merking og lys på kjøretøy

- **Hvor:** SMS → Sikring → Kjøretøy → kjøretøytillatelsen. Alle profiler. Henvisningene vises bare på EASA-plasser.
- Når «Merket og lyssatt» er krysset av, velges merking (farge, flagg eller unntak) og lys (blått, gult, type D, fast rødt, ingen, eller unntak).
- Brann og redning må ha blått blinkende lys, eller være uten lys når kjøretøyet ikke brukes om natten eller i dårlig sikt (ADR.OPS.B.080(a)(2)(i)).
- Unntaket for kjøretøy på oppstillingsplassen kan ikke brukes for kjøretøy på manøvreringsområdet (ADR.OPS.B.080(b)).
- Eldre tillatelser beholder avkrysningen. Merking og lys velges neste gang tillatelsen lagres.

## Spesialpreparerte vinterbaner

- **Hvor:** SMS → Sikring → Prosedyrer. Bare EASA-plasser.
- Ny kontroll med 7 punkter etter (a)–(d) og AMC1 (b)(1)(i).
- Punktet «Plassen bruker ikke spesialpreparerte vinterbaner» merker kontrollen som ikke aktuell. Da gir den ingen oppgave.

## Data

Nye felt `mk` og `lt` i `auth` på kjøretøy. Ny nøkkel `b036` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
