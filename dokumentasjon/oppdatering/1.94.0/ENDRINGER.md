# LuBaS 1.94.0: endringer

Grunnlag: ADR.OR.B.005, ADR.OR.B.030 og ADR.OR.B.035 (EAR-filen).

## Sertifikatet på EASA-plass

- **Hvor:** Landingsplassregisteret → Endre plass → EASA-sertifisert. Bare Master Admin.
- Nye felt: dato sertifikatet ble utstedt, vilkår og rettigheter i sertifikatet (ADR.OR.B.030), og status: gyldig, overgitt eller tilbakekalt.
- Overgitt eller tilbakekalt: dato for det, og dato sertifikatet ble returnert til myndigheten (ADR.OR.B.035(b)).
- Samsvarsovervåkingen viser hva registeret mangler: sertifikatnummer, utstedelsesdato, vilkår og rettigheter (ADR.OR.B.005).
- Et sertifikat som er overgitt eller tilbakekalt og ikke returnert, gir et rødt varsel i samsvarsovervåkingen og kalenderen.
- Serveren sjekker status og datoene. Datoer frem i tid stoppes.
- ADR.OR.B.005, ADR.OR.B.030 og ADR.OR.B.035 er satt til «Støttet».

## Data

Nye felt `certIssued`, `certTerms`, `certStatus`, `certEnd` og `certReturned` på landingsplassen. Eksisterende plasser får status «Gyldig». Feltene blir liggende hvis EASA tas bort. Ingen data slettes.
