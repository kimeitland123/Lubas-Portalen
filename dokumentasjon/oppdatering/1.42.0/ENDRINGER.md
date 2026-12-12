# LuBaS 1.42.0: endringer

Grunnlag i EAR: ADR.OPS.B.100 med AMC1 ADR.OPS.B.100(b)(5). Gjelder EASA-plasser.

## Stenging og gjenåpning av banen

- **Hvor:** Endre status øverst på SMS-sidene.
- **Ved stenging** kan ledelsen krysse av for at lufttrafikktjenesten er varslet (b)(1), og at NOTAM er publisert eller at stengingen er ventet å bli kortvarig (b)(4).
- **Før banen tas i bruk igjen** etter stenging må alle seks tiltakene i AMC1 ADR.OPS.B.100(b)(5) krysses av:
  1. utbedringen er ferdig;
  2. alle kjøretøy og personer har forlatt banen og meldt fra til lufttrafikktjenesten;
  3. baneinspeksjon er gjennomført etter klarering;
  4. lufttrafikktjenesten har fått bekreftet at banen er tilgjengelig;
  5. NOTAM er kansellert, hvis det var publisert;
  6. lufttrafikktjenesten kunngjør at banen er tilgjengelig.
- Avkryssingen lagres i statusen og står i journalen.
- Militære og nasjonale plasser har samme skjema som før.

## Data

Nytt felt `checks` i statusen. Ingen migrering. Ingen data endres eller slettes.
