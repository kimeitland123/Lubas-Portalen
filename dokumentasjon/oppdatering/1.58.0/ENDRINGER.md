# LuBaS 1.58.0: endringer

Grunnlag i EAR: ADR.OR.D.007 med GM1 (a) og AMC1 (b).

## Luftfartsdata og luftfartsinformasjon

- **Hvor:** SMS → Sikring → Prosedyrer. Bare EASA-plasser.
- Ny kontroll med 7 punkter: kvalitetsstyring av luftfartsdata og av formidlingen (a), sikring av operative data (b), prosedyrer, varsling og gjenoppretting ved brudd (c), og sikkerhetsklarering av personell (d).
- Samsvarsovervåkingen kan brukes til kvalitetsstyringen (GM1 (a)).
- Punkt (e) viser til Part-IS (ADR.OR.D.005A). Den teksten er ikke i EAR-filen, og venter på at filen lastes opp.

## Data

Ny nøkkel `d007` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
