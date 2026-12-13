# LuBaS 1.73.0: endringer

Grunnlag i EAR: ADR.OPS.B.095 med GM1 ADR.OPS.B.095(b).

## Hot spots

- **Hvor:** SMS → Sikring → Hot spots. Bare EASA-plasser. Ledelsen registrerer.
- Et hot spot har kode, dato det ble utpekt, sted, fare og eventuelt en risikovurdering.
- Tiltakene velges etter GM1 (b): ny taksebane, visuelle hjelpemidler, alternative ruter, blindsoner fra tårnet, kampanje og publisering i AIP.
- Til faren er fjernet eller dataene er sendt til AIS, får Safety Manager en oppgave (b).
- Koden må være unik. Vanlige brukere kan ikke registrere. Serveren ignorerer endringen.

## Data

Ny liste `hotspots`. Ingen migrering. Ingen data endres eller slettes.
