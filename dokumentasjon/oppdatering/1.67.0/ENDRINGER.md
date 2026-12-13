# LuBaS 1.67.0: endringer

Grunnlag i EAR: ADR.OPS.A.005 med AMC1, og ADR.OPS.A.015 med AMC1.

## Flyplassdata

- **Hvor:** SMS → Sikring → Prosedyrer. Bare EASA-plasser.
- Ny kontroll med 17 punkter: dataene i AMC1 (a)(1)–(11), hinder- og terrengdata (AMC1 (b)–(e)), avtaler om data utenfor plassen (AMC1 (f)) og at dataene er dokumentert og gitt videre (a) og (b).
- For hvert punkt skrives hvor dataene står.

## Rapportering til AIS

- **Hvor:** SMS → Sikring → Prosedyrer. Bare EASA-plasser.
- Ny kontroll med 6 punkter: (a)(1)–(3), hva som rapporteres (AMC1 (a)), endret kategori for brann og redning (AMC1 (b)) og AIRAC (b) og AMC1 (c).
- Selve rapportene føres som før: status, baneforhold (RCR), brann og redning og NOTAM.

## Data

Nye nøkler `a005` og `a015` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
