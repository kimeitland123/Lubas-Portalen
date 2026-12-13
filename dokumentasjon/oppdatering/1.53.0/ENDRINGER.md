# LuBaS 1.53.0: endringer

Grunnlag i EAR: ADR.OPS.B.071 med AMC1 ADR.OPS.B.071(a) og (d).

## Stengte baner og taksebaner

- **Hvor:** statusskjemaet for landingsplassen, når status er begrenset eller stengt. Bare EASA-plasser.
- Kryss av når en bane, taksebane eller del av dem er stengt. Da bekreftes:
  - stengt-merking i hver ende, eller at stengingen er kortvarig og lufttrafikktjenesten varsler (ADR.OPS.B.071(a)(2), AMC1);
  - at lysene på det stengte området er slått av, utenom for vedlikehold (d).
- Lys for utilgjengelig område over inngangen krysses av der stengt område krysses av bane eller taksebane i bruk om natten (e).
- Bekreftelsene lagres i statusen og i journalen.

## Data

Nye nøkler i `opStatus.checks`. Ingen migrering. Ingen data endres eller slettes.
