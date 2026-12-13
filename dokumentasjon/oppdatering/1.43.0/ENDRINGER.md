# LuBaS 1.43.0: endringer

Grunnlag i EAR: ADR.OPS.B.016 med AMC1 og GM1 ADR.OPS.B.016(c), og ADR.OPS.B.020 med AMC1 ADR.OPS.B.020.

## FOD-funn

- **Hvor:** SMS → Kontroller → FOD-funn.
- Alle som kan skrive i SMS, registrerer et funn med dato, område, sted, type, beskrivelse og mulig kilde.
- Typene følger listen i GM1 ADR.OPS.B.016(c), for eksempel festemidler, deler fra fly, verktøy, byggeavfall og naturlig materiale.
- **Oversikt:** antall per type og per område de siste 12 månedene, mot året før. Økning er merket.
- **Deler fra fly:** Safety Manager får en oppgave om å varsle flyoperatøren så snart som mulig (ADR.OPS.B.016(b)(3)(iii)). Datoen for varselet registreres på funnet.
- Den som registrerte, og ledelsen, kan endre funnet.

## Fugl og vilt

- **Hvor:** SMS → Kontroller → Fugl og vilt.
- Kollisjonene hentes fra sakene med hendelseskategori «Kollisjon med fugl» eller «Kollisjon med vilt», eller fagområdet Fugl og vilt.
- Antall per måned de siste 24 månedene, og siste 12 måneder mot året før.
- Knappen «Meld fugle- eller viltkollisjon» åpner en ny sak med fagområdet Fugl og vilt.

## Data

Nytt felt `fod` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
