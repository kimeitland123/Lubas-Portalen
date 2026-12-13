# LuBaS 1.45.0: endringer

Grunnlag i EAR: ADR.OPS.B.045. Gjelder EASA-plasser.

## Lavsiktsprosedyrer

- **Hvor:** SMS → Kontroller → Lavsikt.
- Ledelsen krysser av for hvilke operasjoner plassen skal brukes til (a): avgang i lav sikt, innflyging og landing med RVR under 550 m eller DH under 200 ft, eller operasjoner med operasjonelle fordeler.
- Registreres:
  - hvor prosedyrene står;
  - kriteriene for forberedelse, iverksetting og avslutting, basert på RVR og skydekke (b);
  - dato for samordning med lufttrafikktjenesten (b);
  - dato sendt til AIP (d);
  - dato godkjent av myndigheten (e);
  - neste gjennomgang.
- **Oppgaver for Safety Manager:** registrer godkjenningen når den mangler, og gjennomgang 30 dager før neste dato.
- **Status for plassen:** når plassen bruker lavsiktsprosedyrer, kan ledelsen krysse av for at lufttrafikktjenesten og AIS er informert om utstyr som påvirker lavsiktsdrift (c). Det står i journalen.
- En endring av prosedyrene krever forhåndsgodkjenning. Den registreres under Endringer (fra 1.41.0).

## Kravregisteret

ADR.OPS.B.045 har nå dekningen «Delvis». Utstyr og selve prosedyrene dokumenteres med bevis.

## Data

Nytt felt `lvp` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
