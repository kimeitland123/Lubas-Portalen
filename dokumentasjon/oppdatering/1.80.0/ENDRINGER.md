# LuBaS 1.80.0: endringer

Grunnlag i EAR: ADR.OPS.B.071 (b), (c) og (e), med AMC1 ADR.OPS.B.071(d).

## Permanent stenging

- **Hvor:** status for landingsplassen, når en bane, taksebane eller del av dem er stengt. Bare EASA-plasser.
- Nytt valg: «Stengingen er permanent».
- Ved permanent stenging må det bekreftes at alle bane- og taksebanemerker er fysisk fjernet (c).
- En permanent stengt taksebane kan bruke merking og lys for utilgjengelig område ved inngangen i stedet for stengt-merking (b). Unntaket kan ikke brukes ved midlertidig stenging.
- Punktet om lys for utilgjengelig område har fått kravet om høyst 3 m mellom lysene (AMC1 (d)).
- ADR.OPS.B.071 er satt til «Støttet».

## Data

Nye nøkler `cperm`, `cremove` og `cderog` i `opStatus.checks`. Ingen migrering. Ingen data endres eller slettes.
