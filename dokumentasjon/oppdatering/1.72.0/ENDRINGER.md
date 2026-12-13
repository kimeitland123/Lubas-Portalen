# LuBaS 1.72.0: endringer

Grunnlag i EAR: ADR.OPS.B.055 med AMC1 og GM1.

## Drivstoffkvalitet

- **Hvor:** SMS → Organisasjon → Organisasjoner → en organisasjon av typen «Drivstoffleverandør». Bare EASA-plasser.
- Ledelsen krysser av for at prosedyrene dekker AMC1 (a)–(d): anlegg og utstyr i stand, merking etter type drivstoff, prøver med registrering, og kvalifisert personell.
- Måten det er verifisert på (revisjonsrapport, nasjonale prosedyrer eller egen revisjon, GM1) og datoen registreres.
- Til alt er verifisert, står det som mangel i listen over organisasjoner, og Safety Manager får en oppgave.

## Data

Nytt felt `fuel` på organisasjoner av typen `fuel`. Ingen migrering. Ingen data endres eller slettes.
