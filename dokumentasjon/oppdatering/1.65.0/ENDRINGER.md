# LuBaS 1.65.0: endringer

Grunnlag i EAR: ADR.OPS.B.003 med AMC1 ADR.OPS.B.003(a) og GM1 ADR.OPS.B.003(b).

## Vaktskifte

- **Hvor:** SMS → Journal → «Registrer vaktskifte». Alle profiler. Henvisningene til regelverket vises bare på EASA-plasser.
- Type: vaktskifte i samme funksjon, overlevering i samme vakt eller mellom funksjoner (AMC1 (a)(a)(1)).
- Skjemaet viser det som gjelder nå: status for plassen, arbeid som pågår, kjøretøy ute av drift, og på EASA-plass lavsikt og siste rapport om baneforhold.
- Den som går av, fyller ut bane i bruk, stoppskranker som ikke virker, arbeid som ikke er ferdig, og annet (AMC1 (a)(a)(2) og (c)).
- Gjennomgangen er muntlig og skriftlig, eller skriftlig der stillingen ikke er fast bemannet (AMC1 (a)(b)). Det kan krysses av for at organisasjonene på plassen er informert (b).
- Vaktskiftet føres i journalen som type «Vaktskifte», og kan ikke endres eller slettes.

## Overlevering og operativ informasjon

- **Hvor:** SMS → Sikring → Prosedyrer. Bare EASA-plasser.
- Ny kontroll med 6 punkter etter AMC1 (a) og GM1 (b).

## Data

Ny type `vaktskifte` i `journal`, med feltet `ho`. Ny nøkkel `b003` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
