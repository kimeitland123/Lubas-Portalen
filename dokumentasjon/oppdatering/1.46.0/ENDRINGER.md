# LuBaS 1.46.0: endringer

Grunnlag i EAR: ADR.OR.D.025 med GM1 og GM2, og ADR.OR.D.027.

## Organisasjoner på plassen

- **Hvor:** SMS → Organisasjon og kompetanse → Organisasjoner på plassen.
- Organisasjoner som opererer eller yter tjenester på plassen, for eksempel flyoperatører, flysikringstjeneste, bakketjenester og drivstoffleverandører (GM1 ADR.OR.D.025).
- **Registreres:** type, kontaktperson, grensesnittet mot plassens SMS (a), at organisasjonen har sikkerhetsprosedyrer (b), hvilke sikkerhetskomiteer den deltar i med representant (ADR.OR.D.027(b)(2)), og neste revisjon eller inspeksjon (GM2). Hyppigheten settes lokalt.
- **Mangler vises** på hver organisasjon.
- **Oppgave** til Safety Manager 30 dager før neste revisjon eller inspeksjon.
- Ledelsen registrerer. Alle på plassen leser. Serveren ignorerer endringer fra andre.
- Leverandører som plassen har avtale med, står fortsatt under Leverandører (fra 1.35.0).

## Sikkerhetsprogrammer (EASA)

- Øverst i samme fane: plassen vurderer minst én gang i året hvor godt sikkerhetsprogrammene virker (ADR.OR.D.027(a)).
- Dato og konklusjon registreres. Safety Manager får oppgave når det er mer enn ett år siden.
- Forslag og tiltak fra komiteene føres som oppgaver i møtene, som før (c)(2).

## Data

Nye felt `actors` og `progReview` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
