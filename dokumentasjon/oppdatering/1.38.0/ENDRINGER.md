# LuBaS 1.38.0: endringer

Fra gjennomgang 2 (`lubas/gjennomgang-2-1.34.0.md`): språkferdighet. Grunnlag i EAR: ADR.OPS.B.029 med AMC1 ADR.OPS.B.029(b).

## Språkferdighet med nivå

- **Hvor:** SMS → Organisasjon og kompetanse → Kompetanse. Åpne personen. Kravet «Språkferdighet for førere på manøvreringsområdet» ligger i rollen «Ferdsel på flyoperative flater» på EASA-plasser.
- **Hva registreres (punkt (c)):** dato for vurderingen, nivå på sertifikatet, språk og hvem som vurderte.
- **Nivå og ny vurdering (punkt (d)):**
  - operativt nivå (4): ny vurdering etter 4 år;
  - utvidet nivå (5): ny vurdering etter 6 år;
  - ekspertnivå (6): ingen ny vurdering;
  - under operativt nivå (1–3): kravet er ikke oppfylt og vises som mangel.
- Utløpsdatoen fylles ut fra nivået. Den kan justeres.
- Står flere språk på sertifikatet, skrives alle, og det laveste nivået velges.
- Varsel om utløp går som for annen kompetanse. Ekspertnivå gir ikke varsel.
- Et krav kan merkes som språkkrav med `lang: true`. Kravet fra innholdet (`kp-lang`) er merket.

## Kravregisteret

ADR.OPS.B.029 har nå dekningen «Delvis». Metoden for vurdering (e) og språkopplæringen (f) dokumenteres med bevis.

## Data

Nye felt `level`, `lang` og `issuer` på kompetanseregistreringer for språkkrav. Registreringer uten nivå beholder 48 måneder som før. Ingen migrering. Ingen data endres eller slettes.
