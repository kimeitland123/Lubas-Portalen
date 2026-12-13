# LuBaS 1.51.0: endringer

Grunnlag i EAR: ADR.OPS.C.011 med AMC1 og GM1 ADR.OPS.C.011.

## Overlastoperasjoner

- **Hvor:** SMS → Sikring → Overlast. Bare EASA-plasser.
- **Kriterier:** om plassen jevnlig brukes av fly som kan skade dekket, PCN, type dekke, bevegelser siste 12 måneder, hvor kriteriene står, og gjennomgang.
- **Grense uten detaljert analyse (AMC1 (a)):** ACN høyst 10 % over PCN på fleksibelt dekke. 5 % på stivt eller sammensatt dekke, og når oppbyggingen ikke er kjent.
- **Registrering av overlast:** dato, fly, ACN og antall bevegelser. Prosent over PCN regnes ut. Over grensen må merknaden si hvilken detaljert analyse som ligger til grunn.
- **Før overlast (AMC1 (b)):** bekreft at dekket ikke viser tegn til skade eller svikt, og at det ikke er teleløsning eller dekket er svekket av vann.
- **Andel:** overlast siste 12 måneder mot bevegelsene. Over om lag 5 % gir oppgave (AMC1 (a)(4)).
- **Oppgaver:** registrer PCN og dekke, gjennomgå kriteriene, og andel over 5 %.
- Ledelsen setter kriteriene. Alle med skrivetilgang registrerer overlast.

## Data

Nye felt `overload` og `overloadOps` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
