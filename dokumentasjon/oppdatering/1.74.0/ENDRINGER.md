# LuBaS 1.74.0: endringer

Grunnlag i EAR: ADR.OPS.B.090 (a) og (b), med GM1 og GM3.

## Fly som overskrider plassens sertifiserte egenskaper

- **Hvor:** SMS → Endringer → en endring. Bare EASA-plasser.
- Når «Fly som overskrider flyplassens sertifiserte egenskaper» er krysset av, vises flytypen og de 18 egenskapene i ADR.OPS.B.090(b): vingespenn, OMGWS, hjulbase, mål på flykroppen, nese, halehøyde, klaring under vingespissen, utsyn, øyeposisjon, understell, styring, masse, dekktrykk og ACR, motorer, kapasitet og flygeytelser.
- Endringen kan ikke sendes til godkjenning før alle egenskapene er vurdert. Meldingen sier hvor mange som gjenstår.
- Selve vurderingen dokumenteres i risikovurderingen eller i dokumentasjonen.

## Data

Nye felt `b090` og `b090ac` i endringer. Ingen migrering. Ingen data endres eller slettes.

## Nattoperasjoner

- **Hvor:** SMS → Sikring → Prosedyrer. Bare EASA-plasser.
- Ny kontroll med 2 punkter etter ADR.OPS.B.040 og AMC1. Den kan merkes «Plassen brukes ikke om natten», og gir da ingen oppgave.
- Ny nøkkel `b040` i `procChecks`.
