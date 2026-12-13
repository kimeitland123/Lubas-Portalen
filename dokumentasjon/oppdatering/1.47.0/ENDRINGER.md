# LuBaS 1.47.0: endringer

Grunnlag i EAR: ADR.OR.D.017(f)(1), og ADR.OPS.B.024(d) med AMC1 og GM1 ADR.OPS.B.024(d).

## Utløpsdato når kompetanse fornyes

- **Før:** når en ny dato ble skrevet inn på en kompetanse som allerede hadde utløpsdato, ble den gamle utløpsdatoen stående.
- **Nå:** utløpsdatoen regnes ut på nytt når datoen endres. Den kan fortsatt justeres.
- **Gjentaksopplæring (ADR.OR.D.017(f)(1)):** tas opplæringen i løpet av de siste tre kalendermånedene før utløpet, regnes det nye intervallet fra den opprinnelige utløpsdatoen. Gjelder kravet «Gjentaksopplæring» og andre krav med henvisning til ADR.OR.D.017(f)(1).
- Den gamle registreringen tas vare på under Tidligere registreringer (fra 1.40.0).

## Midlertidige kjøretillatelser

- **Hvor:** SMS → Organisasjon og kompetanse → Organisasjoner på plassen.
- For førere som bare skal kjøre på plassen en kort periode, for eksempel en entreprenør (GM1 ADR.OPS.B.024(d)).
- **Registreres:** fører, organisasjon og kjøretøy, områder, periode og hvem som følger kjøretøyet (AMC1 ADR.OPS.B.024(d)).
- Tillatelser som gjelder i dag, er merket.
- Ledelsen registrerer. Alle på plassen leser.

## Data

Nytt felt `tempDrive` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
