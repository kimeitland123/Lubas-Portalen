# LuBaS 1.79.0: endringer

Grunnlag i EAR: ADR.OPS.B.035 (a)(1), (a)(2) og (b)(3), med AMC1 ADR.OPS.B.035(a)(1), AMC1 ADR.OPS.B.035(a)(2) og GM1 ADR.OPS.B.035(b)(3).

## Snøplan

- **Hvor:** SMS → Sikring → Vinter. Bare EASA-plasser.
- Tre nye punkter: bestemmelser for materialer mot is og rim (a)(1) og AMC1 (a)(1)(a), skadelige virkninger av kjemikalier (AMC1 (a)(1)(b)), og fjerning av snø, sludd og is fra bane, taksebaner og oppstillingsplass (a)(2) og AMC1 (a)(2). Snøplanen har nå 17 punkter.
- Nytt valg av materialer på flatene med forkortelsene i GM1 (b)(3): KAC, KFOR, GAC, NAFO, NAAC, EG, PG, UREA og SAND.
- Ny dato for når materialene er sendt til AIS for AIP (b)(3). Oppgave til datoen er registrert.
- Når materialene endres, fjernes datoen, og LuBaS ber om ny sending.
- GM1 ADR.OPS.B.035(a)(2) om samordning av avising gjelder fra 27. mars 2028 og er ikke tatt med.
- ADR.OPS.B.035 er satt til «Støttet».

## Data

Nye felt `mat` og `matAip` i `snowPlan`, og nye punkter `m1`, `m2` og `r` i `snowPlan.items`. Punktene som er lagret fra før, beholdes. Ingen migrering. Ingen data endres eller slettes.
