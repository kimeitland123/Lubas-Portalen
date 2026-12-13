# LuBaS 1.78.0: endringer

Grunnlag i EAR: ADR.OPS.B.010(a), med AMC1, AMC3, AMC4, AMC5 og AMC6 ADR.OPS.B.010(a)(2).

## Responstidsprøver

- **Hvor:** SMS → Sikring → Brann og redning. Bare EASA-plasser.
- Ny logg over responstidsprøver: dato, hvor prøven gikk til, sekunder for første kjøretøy, sekunder for neste kjøretøy og om første kjøretøy kunne legge på skum med minst halvparten av raten.
- LuBaS viser resultatet: «Innenfor målet» (høyst to minutter), «Innenfor kravet, over målet» (høyst tre minutter) eller «Oppfyller ikke kravet» (AMC5 (a) og (c)).
- Oppgave når den siste prøven ikke oppfyller kravet, til en ny prøve er registrert.
- Hyppigheten står ikke i AMC og settes lokalt under Beredskapsnivå. Oppgave 30 dager før neste prøve.
- En registrert prøve kan ikke endres eller slettes. Serveren avviser det.

## Prosedyrer

- **Hvor:** SMS → Sikring → Prosedyrer.
- Ny kontroll med 9 punkter: samband og alarm (AMC1), kjøretøy og redningsutstyr (AMC3), slokkemidler (AMC4), responstider i beredskapsplanen og i dårlig sikt (AMC5 (b) og (d)) og personell (AMC6).
- ADR.OPS.B.010 er satt til «Støttet».

## Data

Ny liste `rffsTime`, nytt felt `rtMonths` i `rffs` og ny nøkkel `b010` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
