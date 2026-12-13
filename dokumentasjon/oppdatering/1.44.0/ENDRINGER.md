# LuBaS 1.44.0: endringer

Grunnlag i EAR: ADR.OPS.B.035 med AMC1 og AMC2 ADR.OPS.B.035(a). Gjelder EASA-plasser.

## Snøplan

- **Hvor:** SMS → Kontroller → Snøplan.
- Listen har de tolv punktene snøplanen skal dekke etter AMC1 ADR.OPS.B.035(a), for eksempel snøkomiteen og kommandolinjen, utstyr, prioritet for flatene, RCR, varsling, bemanning og kriterier for å stenge banen.
- I tillegg: prioriteten er fastsatt i samråd med lufttrafikktjenesten, brann og redning og flyoperatørene (AMC2), og informasjonen til AIP (ADR.OPS.B.035(b)).
- For hvert punkt krysser ledelsen av at det er dekket, og skriver hvilket avsnitt i snøplanen det står i.
- Dato for gjennomgang med snøkomiteen og neste gjennomgang registreres. Safety Manager får oppgave 30 dager før neste gjennomgang.
- Ledelsen endrer. Alle på plassen kan lese. Serveren ignorerer endringer fra andre.
- LuBaS regner ikke ut RWYCC. Vurderingen av baneforhold gjøres som før med kontrollen «Vurdering av baneforhold og RWYCC».

## Data

Nytt felt `snowPlan` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
