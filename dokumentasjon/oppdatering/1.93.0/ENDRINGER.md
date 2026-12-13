# LuBaS 1.93.0: endringer

Grunnlag: ADR.OPS.B.020 (a)–(c), AMC1 ADR.OPS.B.020 (b) og (c), GM1 og GM2 ADR.OPS.B.020 (EAR-filen).

## Vurdering av viltfaren

- **Hvor:** SMS → Sikring → Fugl og vilt → «Vurder viltfaren». Alle profiler. Safety Manager, landingsplassjef og Master Admin.
- Skjemaet har én rad per art fra viltloggen siste 12 måneder, med antall observasjoner og kollisjoner. Tre tomme rader gir plass til andre arter.
- Sannsynlighet og alvorlighet velges med plassens risikomatrise. Risikoen vises med en gang.
- Arter med høy eller intolerabel risiko krever tiltak (GM1 (a)(3)).
- Feltene er dato, hvem som vurderte, kompetanse (AMC1 (c), GM1 (b)), området (GM2: om lag 13 km), konklusjon og neste vurdering.
- EASA: avkrysning for at forholdene rundt plassen gir et viltproblem (ADR.OPS.B.020(c)).
- Siste vurdering vises med artene sortert etter risiko. Tidligere vurderinger listes.
- En vurdering kan ikke endres eller slettes. Serveren stopper forsøket.
- Oppgaver: ingen vurdering, eller neste vurdering innen 30 dager.

## Rapport til myndigheten (EASA)

- **Hvor:** Fugl og vilt → «Registrer rapport til myndigheten».
- Type: rapport om kollisjoner (AMC1 (b)) eller varsel om viltproblem (ADR.OPS.B.020(c)). Samme logg som oversendt viltdata på BSL-plass.
- Viser vurderingen et viltproblem, får Safety Manager en oppgave til et varsel er registrert.
- ADR.OPS.B.020 er satt til «Støttet».

## Data

- Ny liste `wildAssess`. Nytt felt `type` på nye rader i `wildSent`. Ingen data slettes eller endres.
