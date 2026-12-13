# LuBaS 1.48.0: endringer

Grunnlag i EAR: ADR.OPS.B.010(e), AMC1 ADR.OPS.B.010(a), AMC2 ADR.OPS.B.010(a)(2) og GM1 ADR.OPS.A.005.

## Brann og redning

- **Hvor:** SMS → Sikring → Brann og redning. Bare EASA-plasser.
- **Beredskapsnivå:** kategorien for plassen og nivået plassen normalt har (AMC2 (a)(1)–(3)). Nivået kan være likt kategorien eller én kategori lavere.
- **Planlagt redusert nivå** i perioder med lav aktivitet, med dato for publisering i AIP eller NOTAM (AMC2 (b)).
- **Perioder uten brann og redning**, med dato for når de er sendt til AIS for AIP (AMC1 ADR.OPS.B.010(a)).
- **Logg over redusert nivå:** fra-dato, ny kategori, årsak, kompenserende tiltak, varsling til lufttrafikktjenesten og AIS, gjenoppretting og ny varsling (GM1 ADR.OPS.A.005). Uforutsette forhold krever ikke forhåndsgodkjenning (ADR.OPS.B.010(e)).
- Valgfritt: opprett sak om hendelsen etter lagring.
- **Oppgaver:** fastsett kategori, send perioder til AIP, varsle om redusert nivå og registrer gjenoppretting.
- Opplæring, ferdighetssjekk hver 12. måned og medisinsk skikkethet følges som før under Kompetanse.
- Ledelsen endrer beredskapsnivået. Alle med skrivetilgang kan registrere redusert nivå.

## Data

Nye felt `rffs` og `rffsRed` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
