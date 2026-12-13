# LuBaS 1.71.0: endringer

Grunnlag i EAR: ADR.OPS.C.005 med AMC1 og GM1, ADR.OPS.C.010 med AMC1, og ADR.OPS.C.015 med AMC1 (a);(f), (b);(f), (d) og (d);(f).

## Lysstatus

- **Hvor:** SMS → Sikring → Lysstatus. Bare EASA-plasser.
- Ledelsen setter opp banene, hvilke operasjoner hver bane brukes til, og antall lys i hvert lyselement.
- Kravet til hvor mange lys som virker, hentes fra ADR.OPS.C.015 (b)(1) og (b)(6)–(b)(8). Er banen brukt til flere operasjoner, gjelder det strengeste kravet.
- Stoppskranker: høyst to lys virker ikke, og ikke to ved siden av hverandre (b)(4). Senterlinjelys på taksebane: ikke to ved siden av hverandre (b)(5).
- To lys ved siden av hverandre som ikke virker, er avvik. For CAT II og III er to lys i samme tverrbjelke tillatt (b)(3).
- Hver lyskontroll føres med antall lys som ikke virker. Siste kontroll for hver bane vises med status. Avvik gir oppgave om å utbedre og vurdere å begrense operasjonene.
- En registrert kontroll kan ikke endres eller slettes. Serveren stopper det med 409 (g).
- Vanlige brukere kan registrere kontroller, men ikke endre oppsettet.

## Vedlikeholdsprogram

- **Hvor:** SMS → Sikring → Prosedyrer. Bare EASA-plasser.
- Tre nye kontroller: vedlikeholdsprogram (4 punkter, ADR.OPS.C.005), dekker, flater og drenering (6 punkter, ADR.OPS.C.010), og visuelle hjelpemidler og elektriske anlegg (8 punkter, ADR.OPS.C.015).

## Data

Nye `lightCfg` og `lightChk`. Nye nøkler `c005`, `c010` og `c015` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
